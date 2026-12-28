#import "MuscriptorBridge.h"
#import <Metal/Metal.h>
#include <atomic>
#include <chrono>

#if defined(VGTAB_HAS_MUSCRIPTOR_CPP) && VGTAB_HAS_MUSCRIPTOR_CPP
#include <muscriptor/muscriptor.hpp>
#include <filesystem>
#include <optional>
#include <span>
#include <unordered_map>
#include <vector>
#endif

static std::atomic<bool> gIosCancel{false};

@implementation MuscriptorBridge

+ (BOOL)isMetalAvailable {
  id<MTLDevice> dev = MTLCreateSystemDefaultDevice();
  return dev != nil;
}

+ (void)cancel {
  gIosCancel.store(true, std::memory_order_release);
}

+ (nullable NSDictionary *)transcribeModelPath:(NSString *)modelPath
                                    pcmSamples:(const float *)pcmSamples
                                   sampleCount:(NSInteger)sampleCount
                              instrumentGroups:(NSArray<NSString *> *)instrumentGroups
                                preludeForcing:(BOOL)preludeForcing
                                        leadIn:(BOOL)leadIn
                                   silenceGate:(BOOL)silenceGate
                                     preferCpu:(BOOL)preferCpu
                                    onProgress:(MuscriptorProgressBlock)onProgress
                                         error:(NSError **)error {
  gIosCancel.store(false, std::memory_order_release);

#if defined(VGTAB_HAS_MUSCRIPTOR_CPP) && VGTAB_HAS_MUSCRIPTOR_CPP
  const auto tStart = std::chrono::steady_clock::now();
  auto shouldCancel = []() -> bool { return gIosCancel.load(std::memory_order_acquire); };

  msl::LoadOptions loadOpts;
  loadOpts.should_cancel = shouldCancel;
  loadOpts.on_progress = [&](float frac) {
    onProgress(@"loading", 0.02f + frac * 0.13f, 0, 0, 0.0, @"Loading MuScriptor weights…");
  };

  if (preferCpu) {
    const auto devs = ggs::availableDevices();
    for (std::size_t i = 0; i < devs.size(); ++i) {
      if (devs[i].backend == "CPU") {
        loadOpts.device = i;
        break;
      }
    }
  }

  std::vector<msl::Note> notes;
  std::string backendUsed = "CPU";
  std::string deviceName = "CPU";

  {
    auto loaded = msl::Transcriber::load(std::filesystem::path(modelPath.UTF8String), loadOpts);
    if (!loaded.has_value()) {
      if (error) {
        *error = [NSError errorWithDomain:@"VgTabMuscriptor"
                                     code:(loaded.error() == msl::Error::Cancelled ? -2 : -1)
                                 userInfo:@{NSLocalizedDescriptionKey: [NSString stringWithUTF8String:msl::describe(loaded.error())]}];
      }
      return nil;
    }

    msl::Transcriber &tx = *loaded;
    backendUsed = tx.device().backend;
    deviceName = tx.device().name;

    msl::TranscribeOptions txOpts;
    static const std::unordered_map<std::string, msl::InstrumentGroup> kGroups = {
      {"acoustic_piano", msl::InstrumentGroup::AcousticPiano},
      {"electric_piano", msl::InstrumentGroup::ElectricPiano},
      {"chromatic_percussion", msl::InstrumentGroup::ChromaticPercussion},
      {"organ", msl::InstrumentGroup::Organ},
      {"acoustic_guitar", msl::InstrumentGroup::AcousticGuitar},
      {"clean_electric_guitar", msl::InstrumentGroup::CleanElectricGuitar},
      {"distorted_electric_guitar", msl::InstrumentGroup::DistortedElectricGuitar},
      {"acoustic_bass", msl::InstrumentGroup::AcousticBass},
      {"electric_bass", msl::InstrumentGroup::ElectricBass},
      {"synth_lead", msl::InstrumentGroup::SynthLead},
      {"synth_pad", msl::InstrumentGroup::SynthPad},
      {"drums", msl::InstrumentGroup::Drums},
    };
    for (NSString *grp in instrumentGroups) {
      auto it = kGroups.find(std::string(grp.UTF8String));
      if (it != kGroups.end()) txOpts.instruments.push_back(it->second);
    }
    txOpts.prelude_forcing = preludeForcing;
    txOpts.lead_in.enabled = leadIn;
    txOpts.lead_in.duration = 0.2;
    txOpts.silence_gate.enabled = silenceGate;
    txOpts.should_cancel = shouldCancel;

    std::span<const float> pcm(pcmSamples, static_cast<std::size_t>(sampleCount));
    const int totalChunks = std::max(1, msl::Transcriber::chunkCount(pcm.size(), txOpts));
    __block int chunkIdx = 0;

    auto res = tx.transcribe(pcm, txOpts, [&](const msl::TranscriptionUpdate &update) -> bool {
      if (shouldCancel()) return false;
      chunkIdx = std::min(totalChunks, chunkIdx + 1);
      onProgress(@"transcribing",
                 0.15f + update.progress * 0.85f,
                 chunkIdx,
                 totalChunks,
                 update.finalized_through,
                 [NSString stringWithFormat:@"Chunk %d / %d (%s)", chunkIdx, totalChunks, backendUsed.c_str()]);
      return true;
    });

    if (!res.has_value()) {
      if (error) {
        *error = [NSError errorWithDomain:@"VgTabMuscriptor"
                                     code:(res.error() == msl::Error::Cancelled ? -2 : -1)
                                 userInfo:@{NSLocalizedDescriptionKey: [NSString stringWithUTF8String:msl::describe(res.error())]}];
      }
      return nil;
    }
    notes = std::move(*res);
    // `loaded` goes out of scope immediately here.
  }

  NSMutableArray *notesArr = [NSMutableArray arrayWithCapacity:notes.size()];
  for (const auto &n : notes) {
    [notesArr addObject:@{
      @"onsetSec": @(n.onset),
      @"offsetSec": @(n.offset),
      @"midiPitch": @(n.pitch),
      @"program": @(n.program),
      @"isDrum": @(n.is_drum)
    }];
  }
  const auto elapsed = std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - tStart).count();
  return @{
    @"notes": notesArr,
    @"backendUsed": [NSString stringWithUTF8String:backendUsed.c_str()],
    @"deviceName": [NSString stringWithUTF8String:deviceName.c_str()],
    @"elapsedMs": @(elapsed)
  };
#else
  if (error) {
    *error = [NSError errorWithDomain:@"VgTabMuscriptor"
                                 code:-10
                             userInfo:@{NSLocalizedDescriptionKey: @"iOS build must link DamRsn/muscriptor.cpp via Xcode/CMake (VGTAB_HAS_MUSCRIPTOR_CPP=1)."}];
  }
  return nil;
#endif
}

@end
