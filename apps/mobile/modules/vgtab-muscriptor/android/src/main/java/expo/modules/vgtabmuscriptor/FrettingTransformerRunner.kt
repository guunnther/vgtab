package expo.modules.vgtabmuscriptor

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import java.io.File
import java.nio.LongBuffer
import java.util.concurrent.CancellationException
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.max
import kotlin.math.min

/**
 * Autoregressive greedy runner for optional `Fretting-Transformer` (3+3 T5-Tiny
 * ONNX exported via `scripts/export-open-fret-onnx.py`). Strictly CPU FP32;
 * sessions are released immediately on return/error/cancel.
 */
object FrettingTransformerRunner {
  private const val PAD_ID = 0L
  private const val EOS_ID = 1L

  fun runWindow(
    encoderPath: String,
    decoderPath: String,
    inputTokenIds: IntArray,
    maxNewTokens: Int,
    cancelFlag: AtomicBoolean,
  ): IntArray {
    if (cancelFlag.get()) throw CancellationException("Fretting inference cancelled")
    val encFile = File(encoderPath)
    val decFile = File(decoderPath)
    if (!encFile.exists() || !decFile.exists()) {
      throw IllegalArgumentException("Fretting-Transformer ONNX files are not installed.")
    }
    if (inputTokenIds.isEmpty()) return IntArray(0)

    val env = OrtEnvironment.getEnvironment()
    var encSession: OrtSession? = null
    var decSession: OrtSession? = null
    try {
      val cores = max(1, Runtime.getRuntime().availableProcessors())
      val opts = OrtSession.SessionOptions()
      try {
        opts.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
        opts.setIntraOpNumThreads(min(4, cores))
        encSession = env.createSession(encFile.absolutePath, opts)
        decSession = env.createSession(decFile.absolutePath, opts)
      } finally {
        opts.close()
      }

      val srcLen = inputTokenIds.size.toLong()
      val inputIdsLong = LongArray(inputTokenIds.size) { inputTokenIds[it].toLong() }
      val attnMaskLong = LongArray(inputTokenIds.size) { 1L }

      val encIdTensor = OnnxTensor.createTensor(env, LongBuffer.wrap(inputIdsLong), longArrayOf(1L, srcLen))
      val encMaskTensor = OnnxTensor.createTensor(env, LongBuffer.wrap(attnMaskLong), longArrayOf(1L, srcLen))
      val encInputs = LinkedHashMap<String, OnnxTensor>()
      for (name in encSession.inputNames) {
        if (name.contains("mask", ignoreCase = true)) {
          encInputs[name] = encMaskTensor
        } else {
          encInputs[name] = encIdTensor
        }
      }

      val hiddenShape: LongArray
      val hiddenData: FloatArray
      try {
        val encRes = encSession.run(encInputs)
        try {
          val hTensor = encRes.get(0) as OnnxTensor
          hiddenShape = hTensor.info.shape
          val fb = hTensor.floatBuffer
          fb.rewind()
          hiddenData = FloatArray(fb.remaining())
          fb.get(hiddenData)
        } finally {
          encRes.close()
        }
      } finally {
        encIdTensor.close()
        encMaskTensor.close()
      }

      // Free encoder before entering decoder loop.
      try { encSession.close() } catch (_: Throwable) {}
      encSession = null

      val hiddenTensor = OnnxTensor.createTensor(
        env,
        java.nio.FloatBuffer.wrap(hiddenData),
        hiddenShape,
      )
      val encMaskForDec = OnnxTensor.createTensor(env, LongBuffer.wrap(attnMaskLong), longArrayOf(1L, srcLen))

      val generated = ArrayList<Int>(max(16, maxNewTokens))
      val decTokens = ArrayList<Long>(max(16, maxNewTokens + 1))
      decTokens.add(PAD_ID) // T5 decoder start token

      try {
        val steps = max(1, min(512, maxNewTokens))
        for (step in 0 until steps) {
          if (cancelFlag.get()) throw CancellationException("Fretting inference cancelled")
          val decArr = decTokens.toLongArray()
          val decIdTensor = OnnxTensor.createTensor(
            env,
            LongBuffer.wrap(decArr),
            longArrayOf(1L, decArr.size.toLong()),
          )
          val decInputs = LinkedHashMap<String, OnnxTensor>()
          for (name in decSession.inputNames) {
            when {
              name.contains("hidden", ignoreCase = true) || name.contains("encoder_out", ignoreCase = true) -> {
                decInputs[name] = hiddenTensor
              }
              name.contains("mask", ignoreCase = true) -> {
                decInputs[name] = encMaskForDec
              }
              else -> {
                decInputs[name] = decIdTensor
              }
            }
          }

          val nextId: Long
          try {
            val decRes = decSession.run(decInputs)
            try {
              val logitsTensor = decRes.get(0) as OnnxTensor
              val lShape = logitsTensor.info.shape
              val vocabSize = lShape.last().toInt()
              val fb = logitsTensor.floatBuffer
              val total = fb.capacity()
              val lastRowOffset = max(0, total - vocabSize)
              var bestIdx = 0
              var bestVal = Float.NEGATIVE_INFINITY
              for (v in 0 until vocabSize) {
                val score = fb.get(lastRowOffset + v)
                if (score > bestVal) {
                  bestVal = score
                  bestIdx = v
                }
              }
              nextId = bestIdx.toLong()
            } finally {
              decRes.close()
            }
          } finally {
            decIdTensor.close()
          }

          if (nextId == EOS_ID) break
          generated.add(nextId.toInt())
          decTokens.add(nextId)
        }
      } finally {
        hiddenTensor.close()
        encMaskForDec.close()
      }

      return generated.toIntArray()
    } finally {
      try { encSession?.close() } catch (_: Throwable) {}
      try { decSession?.close() } catch (_: Throwable) {}
    }
  }
}
