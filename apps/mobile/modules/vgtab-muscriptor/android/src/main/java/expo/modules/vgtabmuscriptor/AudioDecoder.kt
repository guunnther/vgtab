package expo.modules.vgtabmuscriptor

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import android.os.Build
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.CancellationException
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.max
import kotlin.math.min

private const val MAX_DURATION_SEC = 600.0
private const val CODEC_TIMEOUT_US = 10_000L

data class DecodedMonoAudio(
  val pcmMono: FloatArray,
  val sampleRate: Int,
  val durationSec: Double,
)

/**
 * Decodes `.mp3`, `.m4a`, `.aac`, `.wav`, `.ogg`, and `.mp4` natively via
 * Android `MediaExtractor` + `MediaCodec` (zero bundled FFmpeg), trims to
 * `[startSec, endSec]`, and anti-aliased resamples to 16,000 Hz mono Float32.
 */
object AudioDecoder {
  private const val PCM_24BIT_PACKED = 21
  private const val PCM_32BIT = 22

  fun decodeToMono16k(
    context: Context,
    uriString: String,
    startSec: Double,
    endSec: Double?,
    cancelFlag: AtomicBoolean,
    onProgress: (Float, String) -> Unit,
  ): DecodedMonoAudio = decodeToMono(
    context = context,
    uriString = uriString,
    targetSampleRate = 16_000,
    startSec = startSec,
    endSec = endSec,
    cancelFlag = cancelFlag,
    onProgress = onProgress,
  )

  fun decodeToMono(
    context: Context,
    uriString: String,
    targetSampleRate: Int,
    startSec: Double,
    endSec: Double?,
    cancelFlag: AtomicBoolean,
    onProgress: (Float, String) -> Unit,
  ): DecodedMonoAudio {
    if (cancelFlag.get()) throw CancellationException("Transcription cancelled")

    val extractor = MediaExtractor()
    try {
      setDataSourceCompat(context, extractor, uriString)

      var audioTrackIdx = -1
      var trackFormat: MediaFormat? = null
      for (i in 0 until extractor.trackCount) {
        val fmt = extractor.getTrackFormat(i)
        val mime = fmt.getString(MediaFormat.KEY_MIME) ?: continue
        if (mime.startsWith("audio/")) {
          audioTrackIdx = i
          trackFormat = fmt
          break
        }
      }
      if (audioTrackIdx < 0 || trackFormat == null) {
        throw IllegalArgumentException("No audio track found in selected file.")
      }

      extractor.selectTrack(audioTrackIdx)

      val mime = trackFormat.getString(MediaFormat.KEY_MIME) ?: "audio/raw"
      val sourceRate = trackFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE)
      val sourceChannels = max(1, trackFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT))
      val fileDurationUs = if (trackFormat.containsKey(MediaFormat.KEY_DURATION)) {
        trackFormat.getLong(MediaFormat.KEY_DURATION)
      } else {
        0L
      }
      val fileDurationSec = max(0.0, fileDurationUs / 1_000_000.0)

      val safeStartSec = max(0.0, startSec)
      val requestedEndSec = if (endSec != null && endSec > safeStartSec) {
        endSec
      } else if (fileDurationSec > safeStartSec) {
        fileDurationSec
      } else {
        safeStartSec + MAX_DURATION_SEC
      }
      val safeEndSec = min(safeStartSec + MAX_DURATION_SEC, requestedEndSec)
      val startUs = (safeStartSec * 1_000_000.0).toLong()
      val endUs = (safeEndSec * 1_000_000.0).toLong()
      val spanUs = max(1L, endUs - startUs)

      if (startUs > 0L) {
        extractor.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
      }

      val defaultEncoding = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N &&
        trackFormat.containsKey(MediaFormat.KEY_PCM_ENCODING)
      ) {
        trackFormat.getInteger(MediaFormat.KEY_PCM_ENCODING)
      } else {
        AudioFormat.ENCODING_PCM_16BIT
      }

      onProgress(0.02f, "Decoding audio…")

      val (rawMono, decodedRate) = if (mime == "audio/raw") {
        decodeRawTrack(
          extractor,
          sourceRate,
          sourceChannels,
          defaultEncoding,
          startUs,
          endUs,
          spanUs,
          cancelFlag,
          onProgress,
        )
      } else {
        decodeCompressedTrack(
          extractor,
          trackFormat,
          mime,
          sourceRate,
          sourceChannels,
          defaultEncoding,
          startUs,
          endUs,
          spanUs,
          cancelFlag,
          onProgress,
        )
      }

      if (cancelFlag.get()) throw CancellationException("Transcription cancelled")
      if (rawMono.isEmpty()) {
        throw IllegalStateException("Decoded audio is empty in the selected range.")
      }

      onProgress(0.82f, "Resampling to $targetSampleRate Hz mono…")
      val resampled = AudioResampler.resampleToTarget(rawMono, decodedRate, targetSampleRate)
      val durationSec = resampled.size.toDouble() / targetSampleRate.toDouble()
      return DecodedMonoAudio(resampled, targetSampleRate, durationSec)
    } finally {
      try {
        extractor.release()
      } catch (_: Throwable) {
      }
    }
  }

  private fun setDataSourceCompat(context: Context, extractor: MediaExtractor, uriString: String) {
    val parsed = Uri.parse(uriString)
    when (parsed.scheme?.lowercase()) {
      "content" -> {
        context.contentResolver.openFileDescriptor(parsed, "r")?.use { pfd ->
          extractor.setDataSource(pfd.fileDescriptor)
        } ?: throw IllegalArgumentException("Unable to open selected content URI.")
      }
      "file" -> {
        val path = parsed.path ?: throw IllegalArgumentException("Invalid file URI.")
        extractor.setDataSource(path)
      }
      else -> {
        if (File(uriString).exists()) {
          extractor.setDataSource(uriString)
        } else {
          extractor.setDataSource(context, parsed, null)
        }
      }
    }
  }

  private fun decodeRawTrack(
    extractor: MediaExtractor,
    sampleRate: Int,
    channels: Int,
    pcmEncoding: Int,
    startUs: Long,
    endUs: Long,
    spanUs: Long,
    cancelFlag: AtomicBoolean,
    onProgress: (Float, String) -> Unit,
  ): Pair<FloatArray, Int> {
    val buffer = ByteBuffer.allocate(64 * 1024).order(ByteOrder.LITTLE_ENDIAN)
    val monoAcc = FloatChunkAccumulator()
    var lastReported = -1f

    while (true) {
      if (cancelFlag.get()) throw CancellationException("Transcription cancelled")
      buffer.clear()
      val readBytes = extractor.readSampleData(buffer, 0)
      if (readBytes < 0) break

      val ptsUs = extractor.sampleTime
      if (ptsUs >= endUs) break

      buffer.limit(readBytes)
      buffer.position(0)
      val skipFrames = computeSkipFrames(ptsUs, startUs, sampleRate)
      val maxFrames = computeMaxFrames(ptsUs, endUs, sampleRate)
      appendDecodedPcmMono(buffer, channels, pcmEncoding, skipFrames, maxFrames, monoAcc)

      if (ptsUs >= startUs) {
        val frac = min(1f, (ptsUs - startUs).toFloat() / spanUs.toFloat())
        if (frac - lastReported >= 0.08f) {
          lastReported = frac
          onProgress(0.05f + frac * 0.72f, "Decoding audio…")
        }
      }
      if (!extractor.advance()) break
    }
    return monoAcc.toFloatArray() to sampleRate
  }

  private fun decodeCompressedTrack(
    extractor: MediaExtractor,
    trackFormat: MediaFormat,
    mime: String,
    initialRate: Int,
    initialChannels: Int,
    initialEncoding: Int,
    startUs: Long,
    endUs: Long,
    spanUs: Long,
    cancelFlag: AtomicBoolean,
    onProgress: (Float, String) -> Unit,
  ): Pair<FloatArray, Int> {
    val codec = MediaCodec.createDecoderByType(mime)
    val monoAcc = FloatChunkAccumulator()
    val info = MediaCodec.BufferInfo()
    var sampleRate = initialRate
    var channels = initialChannels
    var pcmEncoding = initialEncoding
    var inputDone = false
    var outputDone = false
    var lastReported = -1f

    try {
      codec.configure(trackFormat, null, null, 0)
      codec.start()

      while (!outputDone) {
        if (cancelFlag.get()) throw CancellationException("Transcription cancelled")

        if (!inputDone) {
          val inIdx = codec.dequeueInputBuffer(CODEC_TIMEOUT_US)
          if (inIdx >= 0) {
            val inBuf = codec.getInputBuffer(inIdx)
            if (inBuf != null) {
              inBuf.clear()
              val sampleSize = extractor.readSampleData(inBuf, 0)
              val sampleTime = extractor.sampleTime
              if (sampleSize < 0 || (sampleTime >= endUs + 500_000L && sampleTime > startUs)) {
                codec.queueInputBuffer(inIdx, 0, 0, max(0L, sampleTime), MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                inputDone = true
              } else {
                codec.queueInputBuffer(inIdx, 0, sampleSize, max(0L, sampleTime), 0)
                extractor.advance()
              }
            }
          }
        }

        val outIdx = codec.dequeueOutputBuffer(info, CODEC_TIMEOUT_US)
        when {
          outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
            val outFmt = codec.outputFormat
            if (outFmt.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
              sampleRate = outFmt.getInteger(MediaFormat.KEY_SAMPLE_RATE)
            }
            if (outFmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
              channels = max(1, outFmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT))
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N &&
              outFmt.containsKey(MediaFormat.KEY_PCM_ENCODING)
            ) {
              pcmEncoding = outFmt.getInteger(MediaFormat.KEY_PCM_ENCODING)
            }
          }
          outIdx >= 0 -> {
            val outBuf = codec.getOutputBuffer(outIdx)
            if (outBuf != null && info.size > 0) {
              val ptsUs = info.presentationTimeUs
              outBuf.position(info.offset)
              outBuf.limit(info.offset + info.size)
              outBuf.order(ByteOrder.LITTLE_ENDIAN)

              val skipFrames = computeSkipFrames(ptsUs, startUs, sampleRate)
              val maxFrames = computeMaxFrames(ptsUs, endUs, sampleRate)
              appendDecodedPcmMono(outBuf, channels, pcmEncoding, skipFrames, maxFrames, monoAcc)

              if (ptsUs >= startUs) {
                val frac = min(1f, (ptsUs - startUs).toFloat() / spanUs.toFloat())
                if (frac - lastReported >= 0.08f) {
                  lastReported = frac
                  onProgress(0.05f + frac * 0.72f, "Decoding audio…")
                }
              }
              if (ptsUs >= endUs) outputDone = true
            }
            codec.releaseOutputBuffer(outIdx, false)
            if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
              outputDone = true
            }
          }
        }
      }
      return monoAcc.toFloatArray() to sampleRate
    } finally {
      try { codec.stop() } catch (_: Throwable) {}
      try { codec.release() } catch (_: Throwable) {}
    }
  }

  private fun computeSkipFrames(ptsUs: Long, startUs: Long, sampleRate: Int): Int {
    if (ptsUs >= startUs) return 0
    return (((startUs - ptsUs).toDouble() / 1_000_000.0) * sampleRate.toDouble()).toInt()
  }

  private fun computeMaxFrames(ptsUs: Long, endUs: Long, sampleRate: Int): Int {
    if (ptsUs >= endUs) return 0
    return (((endUs - ptsUs).toDouble() / 1_000_000.0) * sampleRate.toDouble()).toInt() + 1
  }

  private fun appendDecodedPcmMono(
    buffer: ByteBuffer,
    channels: Int,
    pcmEncoding: Int,
    skipFrames: Int,
    maxFrames: Int,
    out: FloatChunkAccumulator,
  ) {
    if (maxFrames <= 0) return
    val bytesPerSample = when (pcmEncoding) {
      AudioFormat.ENCODING_PCM_FLOAT, PCM_32BIT -> 4
      PCM_24BIT_PACKED -> 3
      AudioFormat.ENCODING_PCM_8BIT -> 1
      else -> 2
    }
    val frameBytes = bytesPerSample * channels
    val totalFrames = buffer.remaining() / frameBytes
    if (totalFrames <= skipFrames) return

    val framesToWrite = min(totalFrames - skipFrames, maxFrames)
    buffer.position(buffer.position() + skipFrames * frameBytes)
    val chunk = FloatArray(framesToWrite)

    for (f in 0 until framesToWrite) {
      var sum = 0.0f
      for (c in 0 until channels) {
        sum += when (pcmEncoding) {
          AudioFormat.ENCODING_PCM_FLOAT -> buffer.float
          AudioFormat.ENCODING_PCM_8BIT -> ((buffer.get().toInt() and 0xFF) - 128) / 128.0f
          PCM_24BIT_PACKED -> {
            val b0 = buffer.get().toInt() and 0xFF
            val b1 = buffer.get().toInt() and 0xFF
            val b2 = buffer.get().toInt()
            ((b2 shl 16) or (b1 shl 8) or b0) / 8_388_608.0f
          }
          PCM_32BIT -> buffer.int / 2_147_483_648.0f
          else -> buffer.short / 32_768.0f
        }
      }
      chunk[f] = (sum / channels.toFloat()).coerceIn(-1.0f, 1.0f)
    }
    out.add(chunk)
  }

  private class FloatChunkAccumulator {
    private val chunks = ArrayList<FloatArray>()
    private var totalSize = 0

    fun add(chunk: FloatArray) {
      if (chunk.isEmpty()) return
      chunks.add(chunk)
      totalSize += chunk.size
    }

    fun toFloatArray(): FloatArray {
      val result = FloatArray(totalSize)
      var offset = 0
      for (chunk in chunks) {
        System.arraycopy(chunk, 0, result, offset, chunk.size)
        offset += chunk.size
      }
      chunks.clear()
      totalSize = 0
      return result
    }
  }
}
