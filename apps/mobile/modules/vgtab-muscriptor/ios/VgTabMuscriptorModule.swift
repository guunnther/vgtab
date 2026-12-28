import CryptoKit
import ExpoModulesCore
import Foundation
import os

public final class VgTabMuscriptorModule: Module {
  private var isCancelled = false

  public func definition() -> ModuleDefinition {
    Name("VgTabMuscriptor")
    Events("onTranscriptionProgress")

    Function("getDeviceInfo") { () -> [String: Any] in
      let hasMetal = MuscriptorBridge.isMetalAvailable()
      let availBytes = os_proc_available_memory()
      let availMb = Int(availBytes / (1024 * 1024))
      let totalMb = Int(ProcessInfo.processInfo.physicalMemory / (1024 * 1024))
      let recommendedTier = (availMb > 0 && availMb < 1536) ? "small" : "medium"
      return [
        "platform": "ios",
        "hasVulkan": false,
        "hasMetal": hasMetal,
        "availableRamMb": availMb,
        "totalRamMb": totalMb,
        "recommendedTier": recommendedTier,
        "recommendedBackend": hasMetal ? "Metal" : "CPU",
      ]
    }

    AsyncFunction("computeFileSha256") { (fileUri: String) throws -> String in
      let url = URL(string: fileUri) ?? URL(fileURLWithPath: fileUri)
      let handle = try FileHandle(forReadingFrom: url)
      defer { try? handle.close() }
      var hasher = SHA256()
      while autoreleasepool(invoking: {
        let data = handle.readData(ofLength: 1024 * 1024)
        if data.isEmpty { return false }
        hasher.update(data: data)
        return true
      }) {}
      return hasher.finalize().map { String(format: "%02x", $0) }.joined()
    }

    AsyncFunction("cancelTranscription") {
      self.isCancelled = true
      MuscriptorBridge.cancel()
    }

    AsyncFunction("transcribeAudio") { (uri: String, options: [String: Any], promise: Promise) in
      self.isCancelled = false
      DispatchQueue.global(qos: .userInitiated).async {
        do {
          guard let rawPath = options["modelPath"] as? String else {
            throw NSError(domain: "VgTabMuscriptor", code: -1, userInfo: [NSLocalizedDescriptionKey: "Missing modelPath option."])
          }
          let modelPath = URL(string: rawPath)?.path ?? rawPath
          let startSec = (options["startSec"] as? NSNumber)?.doubleValue ?? 0.0
          let endSec = (options["endSec"] as? NSNumber)?.doubleValue
          let groups = (options["instrumentGroups"] as? [String]) ?? []
          let preludeForcing = (options["preludeForcing"] as? Bool) ?? true
          let leadIn = (options["leadIn"] as? Bool) ?? true
          let silenceGate = (options["silenceGate"] as? Bool) ?? true
          let preferCpu = (options["preferCpu"] as? Bool) ?? false

          let decoded = try AudioDecoder.decodeToMono16k(
            uriString: uri,
            startSec: startSec,
            endSec: endSec,
            shouldCancel: { self.isCancelled },
            onProgress: { p, msg in
              self.sendEvent("onTranscriptionProgress", [
                "stage": "decoding",
                "progress": p * 0.2,
                "message": msg,
              ])
            }
          )

          var bridgeError: NSError?
          let result = decoded.samples.withUnsafeBufferPointer { ptr in
            MuscriptorBridge.transcribeModelPath(
              modelPath,
              pcmSamples: ptr.baseAddress!,
              sampleCount: ptr.count,
              instrumentGroups: groups,
              preludeForcing: preludeForcing,
              leadIn: leadIn,
              silenceGate: silenceGate,
              preferCpu: preferCpu,
              onProgress: { stage, p, chunkIdx, chunkCount, finThrough, msg in
                self.sendEvent("onTranscriptionProgress", [
                  "stage": stage,
                  "progress": 0.2 + Double(p) * 0.8,
                  "chunkIndex": chunkIdx,
                  "chunkCount": chunkCount,
                  "finalizedThroughSec": finThrough,
                  "message": msg,
                ])
              },
              error: &bridgeError
            )
          }

          if let err = bridgeError {
            promise.reject(err)
            return
          }
          guard var payload = result as? [String: Any] else {
            promise.reject(NSError(domain: "VgTabMuscriptor", code: -1, userInfo: [NSLocalizedDescriptionKey: "Empty native transcription result."]))
            return
          }
          payload["durationSec"] = decoded.durationSec
          promise.resolve(payload)
        } catch {
          promise.reject(error)
        }
      }
    }

    AsyncFunction("extractPitchContour") { (_: String, _: [String: Any], promise: Promise) in
      promise.reject(
        NSError(
          domain: "VgTabMuscriptor",
          code: -10,
          userInfo: [NSLocalizedDescriptionKey: "iOS contour extraction requires linking onnxruntime-c in Xcode (macOS)."]
        )
      )
    }

    AsyncFunction("trackBeats") { (_: String, _: [String: Any], promise: Promise) in
      promise.reject(
        NSError(
          domain: "VgTabMuscriptor",
          code: -10,
          userInfo: [NSLocalizedDescriptionKey: "iOS neural beat tracking requires linking onnxruntime-c in Xcode (macOS)."]
        )
      )
    }

    AsyncFunction("runFrettingWindow") { (_: String, _: String, _: [Int], _: Int, promise: Promise) in
      promise.reject(
        NSError(
          domain: "VgTabMuscriptor",
          code: -10,
          userInfo: [NSLocalizedDescriptionKey: "iOS Fretting-Transformer requires linking onnxruntime-c in Xcode (macOS)."]
        )
      )
    }
  }
}
