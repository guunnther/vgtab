package expo.modules.vgtabmuscriptor

import android.app.ActivityManager
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.roundToInt

/** Returned directly from JNI `MuscriptorBridge.cpp`. */
class NativeTranscribePayload(
  val packedNotes: DoubleArray,
  val backendUsed: String,
  val deviceName: String,
  val elapsedMs: Long,
)

interface NativeProgressListener {
  fun onProgress(
    stage: String,
    progress: Float,
    chunkIndex: Int,
    chunkCount: Int,
    finalizedThroughSec: Double,
    message: String,
    resumePoint: String,
    chunkNewNotesPacked: DoubleArray,
  )
}

internal object MuscriptorNative {
  init {
    System.loadLibrary("vgtab_muscriptor")
  }

  external fun nativeCancel()
  external fun nativeIsVulkanCompiled(): Boolean
  external fun nativeTranscribe(
    modelPath: String,
    pcmSamples: FloatArray,
    instrumentGroups: Array<String>,
    preludeForcing: Boolean,
    leadIn: Boolean,
    silenceGate: Boolean,
    preferCpu: Boolean,
    resumeFrom: String,
    listener: NativeProgressListener,
  ): NativeTranscribePayload
}

class VgTabMuscriptorModule : Module() {
  private val cancelFlag = AtomicBoolean(false)

  override fun definition() = ModuleDefinition {
    Name("VgTabMuscriptor")
    Events("onTranscriptionProgress")

    Function("getDeviceInfo") {
      val context = appContext.reactContext ?: return@Function mapOf(
        "platform" to "android",
        "hasVulkan" to false,
        "hasMetal" to false,
        "availableRamMb" to 0,
        "totalRamMb" to 0,
        "recommendedTier" to "small",
        "recommendedBackend" to "CPU",
      )

      val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
      val memInfo = ActivityManager.MemoryInfo()
      am?.getMemoryInfo(memInfo)
      val availMb = (memInfo.availMem / (1024L * 1024L)).toInt()
      val totalMb = (memInfo.totalMem / (1024L * 1024L)).toInt()

      val deviceHasVulkan = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N &&
        context.packageManager.hasSystemFeature(PackageManager.FEATURE_VULKAN_HARDWARE_LEVEL)
      val vulkanReady = try {
        deviceHasVulkan && MuscriptorNative.nativeIsVulkanCompiled()
      } catch (_: Throwable) {
        false
      }

      mapOf(
        "platform" to "android",
        "hasVulkan" to vulkanReady,
        "hasMetal" to false,
        "availableRamMb" to availMb,
        "totalRamMb" to totalMb,
        "recommendedTier" to if (availMb in 1..1535) "small" else "medium",
        "recommendedBackend" to if (vulkanReady) "Vulkan" else "CPU",
      )
    }

    AsyncFunction("computeFileSha256") Coroutine { fileUri: String ->
      withContext(Dispatchers.IO) {
        FileHasher.sha256Hex(fileUri)
      }
    }

    AsyncFunction("cancelTranscription") {
      cancelFlag.set(true)
      try {
        MuscriptorNative.nativeCancel()
      } catch (_: Throwable) {
      }
    }

    AsyncFunction("transcribeAudio") Coroutine { uri: String, options: Map<String, Any?> ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context is unavailable.")

      cancelFlag.set(false)
      val rawModelPath = (options["modelPath"] as? String)
        ?: throw IllegalArgumentException("Missing modelPath option.")
      val modelPath = if (rawModelPath.startsWith("file://")) {
        Uri.parse(rawModelPath).path ?: rawModelPath
      } else {
        rawModelPath
      }
      val startSec = (options["startSec"] as? Number)?.toDouble() ?: 0.0
      val endSec = (options["endSec"] as? Number)?.toDouble()
      @Suppress("UNCHECKED_CAST")
      val groupsList = (options["instrumentGroups"] as? List<*>)
        ?.filterIsInstance<String>()
        ?.toTypedArray() ?: emptyArray()
      val preludeForcing = (options["preludeForcing"] as? Boolean) ?: true
      val leadIn = (options["leadIn"] as? Boolean) ?: true
      val silenceGate = (options["silenceGate"] as? Boolean) ?: true
      val preferCpu = (options["preferCpu"] as? Boolean) ?: false
      val resumeFrom = (options["resumeFrom"] as? String) ?: ""

      withContext(Dispatchers.IO) {
        MuscriptorForegroundService.start(context, "Decoding audio…")
        try {
          val decoded = AudioDecoder.decodeToMono16k(
            context = context,
            uriString = uri,
            startSec = startSec,
            endSec = endSec,
            cancelFlag = cancelFlag,
          ) { p, msg ->
            val scaled = (p * 0.2f).coerceIn(0f, 0.2f)
            MuscriptorForegroundService.update(context, msg, (scaled * 100f).roundToInt())
            sendEvent(
              "onTranscriptionProgress",
              mapOf(
                "stage" to "decoding",
                "progress" to scaled,
                "message" to msg,
              ),
            )
          }

          val listener = object : NativeProgressListener {
            override fun onProgress(
              stage: String,
              progress: Float,
              chunkIndex: Int,
              chunkCount: Int,
              finalizedThroughSec: Double,
              message: String,
              resumePoint: String,
              chunkNewNotesPacked: DoubleArray,
            ) {
              val scaled = (0.2f + progress.coerceIn(0f, 1f) * 0.8f).coerceIn(0f, 1f)
              MuscriptorForegroundService.update(context, message, (scaled * 100f).roundToInt())

              val chunkNotes = ArrayList<Map<String, Any>>(chunkNewNotesPacked.size / 5)
              var idx = 0
              while (idx + 4 < chunkNewNotesPacked.size) {
                chunkNotes.add(
                  mapOf(
                    "onsetSec" to chunkNewNotesPacked[idx],
                    "offsetSec" to chunkNewNotesPacked[idx + 1],
                    "midiPitch" to chunkNewNotesPacked[idx + 2].roundToInt(),
                    "program" to chunkNewNotesPacked[idx + 3].roundToInt(),
                    "isDrum" to (chunkNewNotesPacked[idx + 4] >= 0.5),
                  ),
                )
                idx += 5
              }

              sendEvent(
                "onTranscriptionProgress",
                mapOf(
                  "stage" to stage,
                  "progress" to scaled,
                  "chunkIndex" to chunkIndex,
                  "chunkCount" to chunkCount,
                  "finalizedThroughSec" to finalizedThroughSec,
                  "message" to message,
                  "resumePoint" to resumePoint,
                  "chunkNewNotes" to chunkNotes,
                ),
              )
            }
          }

          val payload = MuscriptorNative.nativeTranscribe(
            modelPath = modelPath,
            pcmSamples = decoded.pcmMono,
            instrumentGroups = groupsList,
            preludeForcing = preludeForcing,
            leadIn = leadIn,
            silenceGate = silenceGate,
            preferCpu = preferCpu,
            resumeFrom = resumeFrom,
            listener = listener,
          )

          val packed = payload.packedNotes
          val noteCount = packed.size / 5
          val notesOut = ArrayList<Map<String, Any>>(noteCount)
          for (i in 0 until noteCount) {
            val base = i * 5
            notesOut.add(
              mapOf(
                "onsetSec" to packed[base],
                "offsetSec" to packed[base + 1],
                "midiPitch" to packed[base + 2].roundToInt(),
                "program" to packed[base + 3].roundToInt(),
                "isDrum" to (packed[base + 4] >= 0.5),
              ),
            )
          }

          mapOf(
            "notes" to notesOut,
            "backendUsed" to payload.backendUsed,
            "deviceName" to payload.deviceName,
            "elapsedMs" to payload.elapsedMs,
            "durationSec" to decoded.durationSec,
          )
        } finally {
          MuscriptorForegroundService.stop(context)
        }
      }
    }

    AsyncFunction("extractPitchContour") Coroutine { uri: String, options: Map<String, Any?> ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context is unavailable.")

      cancelFlag.set(false)
      val rawModelPath = (options["modelPath"] as? String)
        ?: throw IllegalArgumentException("Missing modelPath option for nmp.onnx.")
      val modelPath = if (rawModelPath.startsWith("file://")) {
        Uri.parse(rawModelPath).path ?: rawModelPath
      } else {
        rawModelPath
      }
      val startSec = (options["startSec"] as? Number)?.toDouble() ?: 0.0
      val endSec = (options["endSec"] as? Number)?.toDouble()

      withContext(Dispatchers.IO) {
        val decoded = AudioDecoder.decodeToMono(
          context = context,
          uriString = uri,
          targetSampleRate = BasicPitchContourRunner.SAMPLE_RATE,
          startSec = startSec,
          endSec = endSec,
          cancelFlag = cancelFlag,
        ) { p, msg ->
          sendEvent(
            "onTranscriptionProgress",
            mapOf(
              "stage" to "contour",
              "progress" to (p * 0.25f).coerceIn(0f, 0.25f),
              "message" to msg,
            ),
          )
        }

        val res = BasicPitchContourRunner.extractContour(
          modelPath = modelPath,
          pcmMono22k = decoded.pcmMono,
          durationSec = decoded.durationSec,
          cancelFlag = cancelFlag,
        ) { p, msg ->
          sendEvent(
            "onTranscriptionProgress",
            mapOf(
              "stage" to "contour",
              "progress" to (0.25f + p * 0.75f).coerceIn(0.25f, 1f),
              "message" to msg,
            ),
          )
        }

        mapOf(
          "contourBytes" to res.contourBytes,
          "numFrames" to res.numFrames,
          "durationSec" to res.durationSec,
          "elapsedMs" to res.elapsedMs,
        )
      }
    }

    AsyncFunction("trackBeats") Coroutine { uri: String, options: Map<String, Any?> ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context is unavailable.")

      cancelFlag.set(false)
      val rawBeatPath = (options["beatModelPath"] as? String)
        ?: throw IllegalArgumentException("Missing beatModelPath option.")
      val rawLogmelPath = (options["logmelModelPath"] as? String)
        ?: throw IllegalArgumentException("Missing logmelModelPath option.")
      val beatPath = if (rawBeatPath.startsWith("file://")) Uri.parse(rawBeatPath).path ?: rawBeatPath else rawBeatPath
      val logmelPath = if (rawLogmelPath.startsWith("file://")) Uri.parse(rawLogmelPath).path ?: rawLogmelPath else rawLogmelPath
      val startSec = (options["startSec"] as? Number)?.toDouble() ?: 0.0
      val endSec = (options["endSec"] as? Number)?.toDouble()

      withContext(Dispatchers.IO) {
        val decoded = AudioDecoder.decodeToMono(
          context = context,
          uriString = uri,
          targetSampleRate = BeatThisRunner.SAMPLE_RATE,
          startSec = startSec,
          endSec = endSec,
          cancelFlag = cancelFlag,
        ) { p, msg ->
          sendEvent(
            "onTranscriptionProgress",
            mapOf(
              "stage" to "beats",
              "progress" to (p * 0.3f).coerceIn(0f, 0.3f),
              "message" to msg,
            ),
          )
        }

        val res = BeatThisRunner.run(
          logmelModelPath = logmelPath,
          beatModelPath = beatPath,
          pcmMono22k = decoded.pcmMono,
          durationSec = decoded.durationSec,
          cancelFlag = cancelFlag,
        ) { p, msg ->
          sendEvent(
            "onTranscriptionProgress",
            mapOf(
              "stage" to "beats",
              "progress" to (0.3f + p * 0.7f).coerceIn(0.3f, 1f),
              "message" to msg,
            ),
          )
        }

        mapOf(
          "beatLogitsBytes" to res.beatLogitsBytes,
          "downbeatLogitsBytes" to res.downbeatLogitsBytes,
          "numFrames" to res.numFrames,
          "fps" to res.fps,
          "durationSec" to res.durationSec,
        )
      }
    }

    AsyncFunction("runFrettingWindow") Coroutine { encoderPath: String, decoderPath: String, inputTokenIds: List<Int>, maxNewTokens: Int ->
      val enc = if (encoderPath.startsWith("file://")) Uri.parse(encoderPath).path ?: encoderPath else encoderPath
      val dec = if (decoderPath.startsWith("file://")) Uri.parse(decoderPath).path ?: decoderPath else decoderPath
      withContext(Dispatchers.IO) {
        val out = FrettingTransformerRunner.runWindow(
          encoderPath = enc,
          decoderPath = dec,
          inputTokenIds = inputTokenIds.toIntArray(),
          maxNewTokens = maxNewTokens,
          cancelFlag = cancelFlag,
        )
        mapOf("outputTokenIds" to out.toList())
      }
    }
  }
}
