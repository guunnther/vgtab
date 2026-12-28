import AVFoundation
import Foundation

struct DecodedMono16k {
  let samples: [Float]
  let durationSec: Double
}

enum MuscriptorAudioDecodeError: LocalizedError {
  case noAudioTrack
  case readerFailed(String)
  case emptyAudio
  case cancelled

  var errorDescription: String? {
    switch self {
    case .noAudioTrack: return "No audio track found in selected file."
    case .readerFailed(let msg): return "Audio decode failed: \(msg)"
    case .emptyAudio: return "Decoded audio is empty in the selected range."
    case .cancelled: return "Transcription cancelled"
    }
  }
}

final class AudioDecoder {
  static func decodeToMono16k(
    uriString: String,
    startSec: Double,
    endSec: Double?,
    shouldCancel: () -> Bool,
    onProgress: (Double, String) -> Void
  ) throws -> DecodedMono16k {
    guard let url = URL(string: uriString) ?? Optional(URL(fileURLWithPath: uriString)) else {
      throw MuscriptorAudioDecodeError.readerFailed("Invalid audio URI.")
    }

    let asset = AVURLAsset(url: url)
    guard let track = asset.tracks(withMediaType: .audio).first else {
      throw MuscriptorAudioDecodeError.noAudioTrack
    }

    let totalDuration = CMTimeGetSeconds(asset.duration)
    let safeStart = max(0.0, startSec)
    let safeEnd = min(totalDuration.isFinite && totalDuration > 0 ? totalDuration : safeStart + 600.0,
                      endSec ?? (safeStart + 600.0))
    let reader = try AVAssetReader(asset: asset)
    if safeStart > 0.0 || safeEnd < totalDuration {
      reader.timeRange = CMTimeRange(
        start: CMTime(seconds: safeStart, preferredTimescale: 16_000),
        end: CMTime(seconds: max(safeStart + 0.1, safeEnd), preferredTimescale: 16_000)
      )
    }

    let outputSettings: [String: Any] = [
      AVFormatIDKey: kAudioFormatLinearPCM,
      AVSampleRateKey: 16_000,
      AVNumberOfChannelsKey: 1,
      AVLinearPCMBitDepthKey: 32,
      AVLinearPCMIsFloatKey: true,
      AVLinearPCMIsNonInterleaved: false,
      AVLinearPCMIsBigEndianKey: false,
    ]
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: outputSettings)
    guard reader.canAdd(output) else {
      throw MuscriptorAudioDecodeError.readerFailed("Cannot attach AVAssetReaderTrackOutput.")
    }
    reader.add(output)

    guard reader.startReading() else {
      throw MuscriptorAudioDecodeError.readerFailed(reader.error?.localizedDescription ?? "startReading failed")
    }

    onProgress(0.05, "Decoding & resampling to 16,000 Hz mono…")
    var pcm = [Float]()
    while let sampleBuffer = output.copyNextSampleBuffer() {
      if shouldCancel() {
        reader.cancelReading()
        throw MuscriptorAudioDecodeError.cancelled
      }
      if let block = CMSampleBufferGetDataBuffer(sampleBuffer) {
        let byteLen = CMBlockBufferGetDataLength(block)
        let floatCount = byteLen / MemoryLayout<Float>.size
        if floatCount > 0 {
          var chunk = [Float](repeating: 0, count: floatCount)
          chunk.withUnsafeMutableBytes { rawPtr in
            if let base = rawPtr.baseAddress {
              CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: byteLen, destination: base)
            }
          }
          pcm.append(contentsOf: chunk)
        }
      }
    }

    if reader.status == .failed {
      throw MuscriptorAudioDecodeError.readerFailed(reader.error?.localizedDescription ?? "AVAssetReader failed")
    }
    if pcm.isEmpty {
      throw MuscriptorAudioDecodeError.emptyAudio
    }

    return DecodedMono16k(samples: pcm, durationSec: Double(pcm.count) / 16_000.0)
  }
}
