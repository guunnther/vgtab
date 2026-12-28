package expo.modules.vgtabmuscriptor

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.Collections
import java.util.concurrent.CancellationException
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

data class ContourExtractionResult(
  val contourBytes: ByteArray,
  val numFrames: Int,
  val durationSec: Double,
  val elapsedMs: Long,
)

/**
 * Runs Spotify Basic Pitch's 230 KB `nmp.onnx` strictly on ONNX Runtime
 * **CPUExecutionProvider (FP32, intraOpNumThreads = min(4, cores))**.
 *
 * Reads ONLY the `contour` output (`StatefulPartitionedCall:0`, `[numFrames * 264]`)
 * so MuScriptor's note onsets, offsets, and MIDI pitches are never overwritten.
 * Releases the `OrtSession` immediately upon completion, error, or cancellation.
 */
object BasicPitchContourRunner {
  private const val INPUT_NAME = "serving_default_input_2:0"
  private const val OUTPUT_CONTOUR = "StatefulPartitionedCall:0"

  const val SAMPLE_RATE = 22_050
  private const val FFT_HOP = 256
  private const val WINDOW_SAMPLES = 43_844
  private const val TRIM_FRAMES = 15
  private const val KEEP_FRAMES = 142
  private const val LEADING_PAD_SAMPLES = TRIM_FRAMES * FFT_HOP // 3,840
  private const val HOP_SIZE = WINDOW_SAMPLES - 2 * TRIM_FRAMES * FFT_HOP // 36,164
  private const val BATCH_SIZE = 4
  private const val N_CONTOURS = 264

  fun extractContour(
    modelPath: String,
    pcmMono22k: FloatArray,
    durationSec: Double,
    cancelFlag: AtomicBoolean,
    onProgress: (Float, String) -> Unit,
  ): ContourExtractionResult {
    val tStart = System.currentTimeMillis()
    val modelFile = File(modelPath)
    if (!modelFile.exists()) {
      throw IllegalArgumentException("Basic Pitch contour model not found at $modelPath")
    }
    if (pcmMono22k.isEmpty()) {
      return ContourExtractionResult(ByteArray(0), 0, durationSec, 0L)
    }

    val padded = FloatArray(LEADING_PAD_SAMPLES + pcmMono22k.size)
    System.arraycopy(pcmMono22k, 0, padded, LEADING_PAD_SAMPLES, pcmMono22k.size)

    val numWindows = max(
      1,
      ceil((padded.size - WINDOW_SAMPLES).toDouble() / HOP_SIZE.toDouble()).toInt() + 1,
    )
    val maxStitchedFrames = numWindows * KEEP_FRAMES
    val trueDurationFrames = max(
      1,
      min(
        maxStitchedFrames,
        floor((durationSec * SAMPLE_RATE.toDouble()) / FFT_HOP.toDouble()).toInt() + 1,
      ),
    )

    val env = OrtEnvironment.getEnvironment()
    var session: OrtSession? = null
    try {
      val opts = OrtSession.SessionOptions()
      try {
        opts.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
        val cores = max(1, Runtime.getRuntime().availableProcessors())
        opts.setIntraOpNumThreads(min(4, cores))
        // Strictly CPU FP32 — never register QNN, NNAPI, or quantized providers for nmp.onnx.
        session = env.createSession(modelFile.absolutePath, opts)
      } finally {
        opts.close()
      }

      val outputNames = Collections.singleton(OUTPUT_CONTOUR)
      val outBytes = ByteBuffer.allocate(trueDurationFrames * N_CONTOURS * 4)
        .order(ByteOrder.LITTLE_ENDIAN)
      val outFloatView = outBytes.asFloatBuffer()
      var framesWritten = 0

      var wStart = 0
      while (wStart < numWindows) {
        if (cancelFlag.get()) throw CancellationException("Contour extraction cancelled")

        val batchCount = min(BATCH_SIZE, numWindows - wStart)
        val batchData = FloatBuffer.allocate(batchCount * WINDOW_SAMPLES)
        for (b in 0 until batchCount) {
          val wIdx = wStart + b
          val srcOffset = wIdx * HOP_SIZE
          val dstBase = b * WINDOW_SAMPLES
          val avail = max(0, min(WINDOW_SAMPLES, padded.size - srcOffset))
          if (avail > 0) {
            batchData.position(dstBase)
            batchData.put(padded, srcOffset, avail)
          }
        }
        batchData.rewind()

        val shape = longArrayOf(batchCount.toLong(), WINDOW_SAMPLES.toLong(), 1L)
        val inputTensor = OnnxTensor.createTensor(env, batchData, shape)
        try {
          val results = session.run(Collections.singletonMap(INPUT_NAME, inputTensor), outputNames)
          try {
            val contourVal = results.get(OUTPUT_CONTOUR)
              ?: throw IllegalStateException("nmp.onnx did not return contour output tensor.")
            val contourTensor = contourVal as OnnxTensor
            val fb = contourTensor.floatBuffer
            val windowStride = (KEEP_FRAMES + 2 * TRIM_FRAMES) * N_CONTOURS

            for (b in 0 until batchCount) {
              if (framesWritten >= trueDurationFrames) break
              val keepCount = min(KEEP_FRAMES, trueDurationFrames - framesWritten)
              val srcPos = b * windowStride + TRIM_FRAMES * N_CONTOURS
              val floatsToCopy = keepCount * N_CONTOURS
              fb.position(srcPos)
              val tmp = FloatArray(floatsToCopy)
              fb.get(tmp, 0, floatsToCopy)
              outFloatView.put(tmp, 0, floatsToCopy)
              framesWritten += keepCount
            }
          } finally {
            results.close()
          }
        } finally {
          inputTensor.close()
        }

        wStart += batchCount
        val frac = min(1f, wStart.toFloat() / numWindows.toFloat())
        onProgress(frac, "Extracting guitar pitch contour (${Math.round(frac * 100f)}%)…")
      }

      return ContourExtractionResult(
        contourBytes = outBytes.array(),
        numFrames = framesWritten,
        durationSec = durationSec,
        elapsedMs = System.currentTimeMillis() - tStart,
      )
    } finally {
      try {
        session?.close()
      } catch (_: Throwable) {
      }
    }
  }
}
