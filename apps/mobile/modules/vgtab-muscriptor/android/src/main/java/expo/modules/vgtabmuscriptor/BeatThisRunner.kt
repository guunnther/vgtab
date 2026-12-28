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
import kotlin.math.max
import kotlin.math.min

data class BeatThisLogitsResult(
  val beatLogitsBytes: ByteArray,
  val downbeatLogitsBytes: ByteArray,
  val numFrames: Int,
  val fps: Double,
  val durationSec: Double,
)

/**
 * Runs optional `Beat This! Small` (`logmel.onnx` + `beat_this_small0.onnx`,
 * `nilsbc/beat-this-onnx`, MIT) strictly on ORT CPU FP32 (`intraOpNumThreads <= 4`).
 *
 * Returns raw 50 fps IEEE-754 little-endian `beatLogits` and `downbeatLogits`
 * so pure-TS `decodeBeatThisLogits()` handles peak-picking and `+/- 70 ms`
 * downbeat snapping identically across Android, iOS, and Web.
 */
object BeatThisRunner {
  const val SAMPLE_RATE = 22_050
  private const val FPS = 50.0

  private fun floatsToLeBytes(values: FloatArray): ByteArray {
    val buf = ByteBuffer.allocate(values.size * 4).order(ByteOrder.LITTLE_ENDIAN)
    buf.asFloatBuffer().put(values)
    return buf.array()
  }

  private fun extractAllFloats(tensor: OnnxTensor): FloatArray {
    val fb = tensor.floatBuffer
    fb.rewind()
    val out = FloatArray(fb.remaining())
    fb.get(out)
    return out
  }

  fun run(
    logmelModelPath: String,
    beatModelPath: String,
    pcmMono22k: FloatArray,
    durationSec: Double,
    cancelFlag: AtomicBoolean,
    onProgress: (Float, String) -> Unit,
  ): BeatThisLogitsResult {
    if (cancelFlag.get()) throw CancellationException("Beat tracking cancelled")
    val logmelFile = File(logmelModelPath)
    val beatFile = File(beatModelPath)
    if (!logmelFile.exists() || !beatFile.exists()) {
      throw IllegalArgumentException("Beat This! Small model files are not installed.")
    }
    if (pcmMono22k.isEmpty()) {
      return BeatThisLogitsResult(ByteArray(0), ByteArray(0), 0, FPS, durationSec)
    }

    val env = OrtEnvironment.getEnvironment()
    var logmelSession: OrtSession? = null
    var beatSession: OrtSession? = null
    try {
      val cores = max(1, Runtime.getRuntime().availableProcessors())
      val opts = OrtSession.SessionOptions()
      try {
        opts.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
        opts.setIntraOpNumThreads(min(4, cores))
        logmelSession = env.createSession(logmelFile.absolutePath, opts)
        beatSession = env.createSession(beatFile.absolutePath, opts)
      } finally {
        opts.close()
      }

      onProgress(0.35f, "Computing mel spectrogram (Beat This!)…")
      val logmelInputName = logmelSession.inputNames.firstOrNull()
        ?: throw IllegalStateException("logmel.onnx has no input tensor.")

      val pcmTensor = OnnxTensor.createTensor(
        env,
        FloatBuffer.wrap(pcmMono22k),
        longArrayOf(1L, pcmMono22k.size.toLong()),
      )
      val melShape: LongArray
      val melData: FloatArray
      try {
        val logmelRes = logmelSession.run(Collections.singletonMap(logmelInputName, pcmTensor))
        try {
          val melTensor = logmelRes.get(0) as OnnxTensor
          melShape = melTensor.info.shape
          melData = extractAllFloats(melTensor)
        } finally {
          logmelRes.close()
        }
      } finally {
        pcmTensor.close()
      }

      // Free logmel session immediately before running beat transformer.
      try {
        logmelSession.close()
      } catch (_: Throwable) {
      }
      logmelSession = null

      if (cancelFlag.get()) throw CancellationException("Beat tracking cancelled")
      onProgress(0.65f, "Tracking beats & downbeats (Beat This!)…")

      val beatInputName = beatSession.inputNames.firstOrNull()
        ?: throw IllegalStateException("beat_this_small0.onnx has no input tensor.")
      val expectedRank = (beatSession.inputInfo[beatInputName]?.info as? ai.onnxruntime.TensorInfo)
        ?.shape?.size ?: melShape.size
      val finalShape = if (expectedRank == 3 && melShape.size == 2) {
        longArrayOf(1L, melShape[0], melShape[1])
      } else {
        melShape
      }

      val melTensor = OnnxTensor.createTensor(env, FloatBuffer.wrap(melData), finalShape)
      try {
        val beatRes = beatSession.run(Collections.singletonMap(beatInputName, melTensor))
        try {
          val outputs = beatSession.outputNames.toList()
          val beatKey = outputs.find { it.contains("beat", ignoreCase = true) && !it.contains("down", ignoreCase = true) }
            ?: outputs.getOrNull(0)
          val downKey = outputs.find { it.contains("down", ignoreCase = true) }
            ?: outputs.getOrNull(1)

          if (beatKey != null && downKey != null && beatKey != downKey) {
            val beatArr = extractAllFloats(beatRes.get(beatKey).get() as OnnxTensor)
            val downArr = extractAllFloats(beatRes.get(downKey).get() as OnnxTensor)
            val frames = min(beatArr.size, downArr.size)
            val bTrim = if (beatArr.size == frames) beatArr else beatArr.copyOf(frames)
            val dTrim = if (downArr.size == frames) downArr else downArr.copyOf(frames)
            onProgress(1f, "Neural beat grid ready.")
            return BeatThisLogitsResult(
              floatsToLeBytes(bTrim),
              floatsToLeBytes(dTrim),
              frames,
              FPS,
              durationSec,
            )
          }

          // Fallback for combined [1, T, 2] or [T, 2] output tensor.
          val combined = extractAllFloats(beatRes.get(0) as OnnxTensor)
          val frames = combined.size / 2
          val bOut = FloatArray(frames)
          val dOut = FloatArray(frames)
          for (i in 0 until frames) {
            bOut[i] = combined[i * 2]
            dOut[i] = combined[i * 2 + 1]
          }
          onProgress(1f, "Neural beat grid ready.")
          return BeatThisLogitsResult(
            floatsToLeBytes(bOut),
            floatsToLeBytes(dOut),
            frames,
            FPS,
            durationSec,
          )
        } finally {
          beatRes.close()
        }
      } finally {
        melTensor.close()
      }
    } finally {
      try { logmelSession?.close() } catch (_: Throwable) {}
      try { beatSession?.close() } catch (_: Throwable) {}
    }
  }
}
