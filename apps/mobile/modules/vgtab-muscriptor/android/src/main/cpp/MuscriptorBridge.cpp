#include <jni.h>
#include <android/log.h>

#include <muscriptor/muscriptor.hpp>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <filesystem>
#include <optional>
#include <span>
#include <string>
#include <unordered_map>
#include <vector>

namespace {

constexpr const char* kTag = "VgTabMuscriptor";
std::atomic<bool> gCancelRequested{false};

std::optional<msl::InstrumentGroup> parseInstrumentGroupName(const std::string& name) {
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
        {"violin", msl::InstrumentGroup::Violin},
        {"viola", msl::InstrumentGroup::Viola},
        {"cello", msl::InstrumentGroup::Cello},
        {"contrabass", msl::InstrumentGroup::Contrabass},
        {"orchestral_harp", msl::InstrumentGroup::OrchestralHarp},
        {"timpani", msl::InstrumentGroup::Timpani},
        {"string_ensemble", msl::InstrumentGroup::StringEnsemble},
        {"synth_strings", msl::InstrumentGroup::SynthStrings},
        {"voice", msl::InstrumentGroup::Voice},
        {"orchestra_hit", msl::InstrumentGroup::OrchestraHit},
        {"trumpet", msl::InstrumentGroup::Trumpet},
        {"trombone", msl::InstrumentGroup::Trombone},
        {"tuba", msl::InstrumentGroup::Tuba},
        {"french_horn", msl::InstrumentGroup::FrenchHorn},
        {"brass_section", msl::InstrumentGroup::BrassSection},
        {"soprano_and_alto_sax", msl::InstrumentGroup::SopranoAndAltoSax},
        {"tenor_sax", msl::InstrumentGroup::TenorSax},
        {"baritone_sax", msl::InstrumentGroup::BaritoneSax},
        {"oboe", msl::InstrumentGroup::Oboe},
        {"english_horn", msl::InstrumentGroup::EnglishHorn},
        {"bassoon", msl::InstrumentGroup::Bassoon},
        {"clarinet", msl::InstrumentGroup::Clarinet},
        {"flutes", msl::InstrumentGroup::Flutes},
        {"synth_lead", msl::InstrumentGroup::SynthLead},
        {"synth_pad", msl::InstrumentGroup::SynthPad},
        {"drums", msl::InstrumentGroup::Drums},
    };
    auto it = kGroups.find(name);
    if (it == kGroups.end()) return std::nullopt;
    return it->second;
}

std::string jstringToStd(JNIEnv* env, jstring str) {
    if (!str) return {};
    const char* chars = env->GetStringUTFChars(str, nullptr);
    if (!chars) return {};
    std::string out(chars);
    env->ReleaseStringUTFChars(str, chars);
    return out;
}

void throwJavaError(JNIEnv* env, const char* className, const std::string& msg) {
    jclass cls = env->FindClass(className);
    if (!cls) cls = env->FindClass("java/lang/RuntimeException");
    if (cls) {
        env->ThrowNew(cls, msg.c_str());
        env->DeleteLocalRef(cls);
    }
}

void emitProgress(
    JNIEnv* env,
    jobject callbackObj,
    jmethodID methodId,
    const char* stage,
    float progress,
    int chunkIndex,
    int chunkCount,
    double finalizedThroughSec,
    const std::string& message,
    const std::string& resumePoint,
    const std::vector<double>& chunkNewNotesPacked
) {
    if (!callbackObj || !methodId) return;
    jstring jStage = env->NewStringUTF(stage);
    jstring jMsg = env->NewStringUTF(message.c_str());
    jstring jResume = env->NewStringUTF(resumePoint.c_str());
    jdoubleArray jNotes = env->NewDoubleArray(static_cast<jsize>(chunkNewNotesPacked.size()));
    if (jNotes && !chunkNewNotesPacked.empty()) {
        env->SetDoubleArrayRegion(
            jNotes,
            0,
            static_cast<jsize>(chunkNewNotesPacked.size()),
            chunkNewNotesPacked.data()
        );
    }
    env->CallVoidMethod(
        callbackObj,
        methodId,
        jStage,
        static_cast<jfloat>(progress),
        static_cast<jint>(chunkIndex),
        static_cast<jint>(chunkCount),
        static_cast<jdouble>(finalizedThroughSec),
        jMsg,
        jResume,
        jNotes
    );
    env->DeleteLocalRef(jStage);
    env->DeleteLocalRef(jMsg);
    env->DeleteLocalRef(jResume);
    if (jNotes) env->DeleteLocalRef(jNotes);
    if (env->ExceptionCheck()) {
        env->ExceptionClear();
    }
}

std::optional<std::size_t> findCpuDeviceIndex(const std::vector<ggs::Device>& devices) {
    for (std::size_t i = 0; i < devices.size(); ++i) {
        if (devices[i].backend == "CPU") return i;
    }
    return std::nullopt;
}

} // namespace

extern "C" JNIEXPORT void JNICALL
Java_expo_modules_vgtabmuscriptor_MuscriptorNative_nativeCancel(
    JNIEnv* /* env */,
    jobject /* thiz */
) {
    gCancelRequested.store(true, std::memory_order_release);
}

extern "C" JNIEXPORT jboolean JNICALL
Java_expo_modules_vgtabmuscriptor_MuscriptorNative_nativeIsVulkanCompiled(
    JNIEnv* /* env */,
    jobject /* thiz */
) {
#ifdef GGS_HAS_VULKAN
    return JNI_TRUE;
#else
    return JNI_FALSE;
#endif
}

/**
 * Loads `modelPath` via `msl::Transcriber::load()`, runs transcription over
 * 16,000 Hz mono float32 PCM, immediately destroys `msl::Transcriber` before
 * returning, and invokes `listener.onProgress(...)` + returns a Kotlin
 * `NativeTranscribePayload(double[] packedNotes, String backend, String deviceName, long elapsedMs)`.
 *
 * `packedNotes` contains 5 doubles per note: `[onset, offset, pitch, program, isDrum]`.
 */
extern "C" JNIEXPORT jobject JNICALL
Java_expo_modules_vgtabmuscriptor_MuscriptorNative_nativeTranscribe(
    JNIEnv* env,
    jobject /* thiz */,
    jstring jModelPath,
    jfloatArray jPcmSamples,
    jobjectArray jInstrumentGroups,
    jboolean jPreludeForcing,
    jboolean jLeadIn,
    jboolean jSilenceGate,
    jboolean jPreferCpu,
    jstring jResumeFrom,
    jobject jListener
) {
    gCancelRequested.store(false, std::memory_order_release);
    const auto tStart = std::chrono::steady_clock::now();

    const std::string modelPath = jstringToStd(env, jModelPath);
    const std::string resumeFrom = jstringToStd(env, jResumeFrom);
    if (modelPath.empty()) {
        throwJavaError(env, "java/lang/IllegalArgumentException", "Model path is empty.");
        return nullptr;
    }

    jmethodID onProgressMid = nullptr;
    if (jListener) {
        jclass listenerCls = env->GetObjectClass(jListener);
        onProgressMid = env->GetMethodID(
            listenerCls,
            "onProgress",
            "(Ljava/lang/String;FIIDLjava/lang/String;Ljava/lang/String;[D)V"
        );
        env->DeleteLocalRef(listenerCls);
    }

    const jsize sampleCount = jPcmSamples ? env->GetArrayLength(jPcmSamples) : 0;
    if (sampleCount <= 0) {
        throwJavaError(env, "java/lang/IllegalArgumentException", "PCM audio buffer is empty.");
        return nullptr;
    }

    std::vector<float> pcm(static_cast<std::size_t>(sampleCount));
    env->GetFloatArrayRegion(jPcmSamples, 0, sampleCount, pcm.data());

    std::vector<msl::InstrumentGroup> groups;
    if (jInstrumentGroups) {
        const jsize groupCount = env->GetArrayLength(jInstrumentGroups);
        for (jsize i = 0; i < groupCount; ++i) {
            auto jName = static_cast<jstring>(env->GetObjectArrayElement(jInstrumentGroups, i));
            std::string name = jstringToStd(env, jName);
            if (jName) env->DeleteLocalRef(jName);
            auto parsed = parseInstrumentGroupName(name);
            if (parsed.has_value()) {
                groups.push_back(*parsed);
            }
        }
    }

    auto shouldCancel = []() -> bool {
        return gCancelRequested.load(std::memory_order_acquire);
    };

    const std::vector<double> emptyNotes;
    emitProgress(env, jListener, onProgressMid, "loading", 0.02f, 0, 0, 0.0, "Loading MuScriptor model…", "", emptyNotes);

    msl::LoadOptions loadOpts;
    loadOpts.should_cancel = shouldCancel;
    loadOpts.on_progress = [&](float frac) {
        const float clamped = std::max(0.0f, std::min(1.0f, frac));
        emitProgress(
            env,
            jListener,
            onProgressMid,
            "loading",
            0.02f + clamped * 0.13f,
            0,
            0,
            0.0,
            "Loading MuScriptor weights…",
            "",
            emptyNotes
        );
    };

    if (jPreferCpu) {
        const auto devices = ggs::availableDevices();
        loadOpts.device = findCpuDeviceIndex(devices);
    }

    std::string backendUsed = "CPU";
    std::string deviceName = "CPU";
    std::vector<msl::Note> notes;
    std::string errorMsg;
    bool wasCancelled = false;

    // Explicit inner scope guarantees `msl::Transcriber` is destroyed immediately
    // after transcription (or on error/cancel), freeing ~430 MB–1.12 GB RAM.
    {
        auto loaded = msl::Transcriber::load(std::filesystem::path(modelPath), loadOpts);
        if (!loaded.has_value()) {
            wasCancelled = (loaded.error() == msl::Error::Cancelled);
            errorMsg = std::string("Failed to load MuScriptor model: ") + msl::describe(loaded.error());
        } else {
            msl::Transcriber& transcriber = *loaded;
            const auto& dev = transcriber.device();
            backendUsed = dev.backend.empty() ? "CPU" : dev.backend;
            deviceName = dev.name.empty() ? backendUsed : dev.name;

            __android_log_print(
                ANDROID_LOG_INFO,
                kTag,
                "Loaded model %s on %s (%s)",
                modelPath.c_str(),
                deviceName.c_str(),
                backendUsed.c_str()
            );

            msl::TranscribeOptions txOpts;
            txOpts.instruments = groups;
            txOpts.prelude_forcing = (jPreludeForcing == JNI_TRUE);
            txOpts.lead_in.enabled = (jLeadIn == JNI_TRUE);
            txOpts.lead_in.duration = 0.2;
            txOpts.silence_gate.enabled = (jSilenceGate == JNI_TRUE);
            txOpts.resume_from = resumeFrom;
            txOpts.should_cancel = shouldCancel;

            const int totalChunks = std::max(1, msl::Transcriber::chunkCount(pcm.size(), txOpts));
            int chunkIdx = 0;

            emitProgress(
                env,
                jListener,
                onProgressMid,
                "transcribing",
                0.15f,
                0,
                totalChunks,
                0.0,
                resumeFrom.empty()
                    ? "Transcribing audio on " + backendUsed + "…"
                    : "Resuming transcription on " + backendUsed + "…",
                "",
                emptyNotes
            );

            auto result = transcriber.transcribe(
                std::span<const float>(pcm),
                txOpts,
                [&](const msl::TranscriptionUpdate& update) -> bool {
                    if (shouldCancel()) return false;
                    chunkIdx = std::min(totalChunks, chunkIdx + 1);
                    const float p = 0.15f + std::max(0.0f, std::min(1.0f, update.progress)) * 0.85f;
                    std::vector<double> chunkPacked;
                    chunkPacked.reserve(update.new_notes.size() * 5);
                    for (const auto& n : update.new_notes) {
                        chunkPacked.push_back(n.onset);
                        chunkPacked.push_back(n.offset);
                        chunkPacked.push_back(static_cast<double>(n.pitch));
                        chunkPacked.push_back(static_cast<double>(n.program));
                        chunkPacked.push_back(n.is_drum ? 1.0 : 0.0);
                    }
                    emitProgress(
                        env,
                        jListener,
                        onProgressMid,
                        "transcribing",
                        p,
                        chunkIdx,
                        totalChunks,
                        update.finalized_through,
                        "Chunk " + std::to_string(chunkIdx) + " / " + std::to_string(totalChunks) +
                            " (" + backendUsed + ")",
                        update.resume_point,
                        chunkPacked
                    );
                    return true;
                }
            );

            if (!result.has_value()) {
                wasCancelled = (result.error() == msl::Error::Cancelled);
                errorMsg = std::string("Transcription failed: ") + msl::describe(result.error());
            } else {
                notes = std::move(*result);
            }
        }
        // `loaded` goes out of scope right here -> weights & KV cache freed immediately.
    }

    if (wasCancelled) {
        throwJavaError(env, "java/util/concurrent/CancellationException", "Transcription cancelled");
        return nullptr;
    }
    if (!errorMsg.empty()) {
        throwJavaError(env, "java/lang/RuntimeException", errorMsg);
        return nullptr;
    }

    const auto tEnd = std::chrono::steady_clock::now();
    const long long elapsedMs = std::chrono::duration_cast<std::chrono::milliseconds>(tEnd - tStart).count();

    std::vector<double> packed;
    packed.reserve(notes.size() * 5);
    for (const auto& n : notes) {
        packed.push_back(n.onset);
        packed.push_back(n.offset);
        packed.push_back(static_cast<double>(n.pitch));
        packed.push_back(static_cast<double>(n.program));
        packed.push_back(n.is_drum ? 1.0 : 0.0);
    }

    jdoubleArray jPacked = env->NewDoubleArray(static_cast<jsize>(packed.size()));
    if (!jPacked) {
        throwJavaError(env, "java/lang/OutOfMemoryError", "Failed to allocate notes buffer.");
        return nullptr;
    }
    if (!packed.empty()) {
        env->SetDoubleArrayRegion(jPacked, 0, static_cast<jsize>(packed.size()), packed.data());
    }

    jclass payloadCls = env->FindClass("expo/modules/vgtabmuscriptor/NativeTranscribePayload");
    jmethodID ctor = env->GetMethodID(payloadCls, "<init>", "([DLjava/lang/String;Ljava/lang/String;J)V");
    jstring jBackend = env->NewStringUTF(backendUsed.c_str());
    jstring jDeviceName = env->NewStringUTF(deviceName.c_str());
    jobject payload = env->NewObject(
        payloadCls,
        ctor,
        jPacked,
        jBackend,
        jDeviceName,
        static_cast<jlong>(elapsedMs)
    );

    env->DeleteLocalRef(jPacked);
    env->DeleteLocalRef(jBackend);
    env->DeleteLocalRef(jDeviceName);
    env->DeleteLocalRef(payloadCls);

    return payload;
}
