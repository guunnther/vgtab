#include <jni.h>
#include <algorithm>
#include <cmath>
#include <vector>

namespace {

constexpr double kPi = 3.14159265358979323846;

double besselI0(double x) {
    double sum = 1.0;
    double y = (x * x) / 4.0;
    double term = y;
    for (int k = 1; k <= 30; ++k) {
        sum += term;
        if (term < sum * 1e-12) break;
        term *= y / (static_cast<double>(k + 1) * static_cast<double>(k + 1));
    }
    return sum;
}

double sinc(double x) {
    if (std::abs(x) < 1e-12) return 1.0;
    const double px = kPi * x;
    return std::sin(px) / px;
}

/**
 * Anti-aliased Kaiser-windowed FIR lowpass + polyphase sinc resampler.
 *
 * Uses 32 taps per phase across 512 sub-sample phases with beta = 6.5
 * (~68 dB stopband attenuation) so high harmonics never alias into
 * MuScriptor's 16,000 Hz STFT / mel front-end during downsampling.
 */
std::vector<float> resampleWindowedSinc(
    const float* input,
    int inputLen,
    int inputRate,
    int targetRate
) {
    if (inputLen <= 0 || inputRate <= 0 || targetRate <= 0) {
        return {};
    }
    if (inputRate == targetRate) {
        return std::vector<float>(input, input + inputLen);
    }

    constexpr int kTapsPerPhase = 32;
    constexpr int kHalfTaps = kTapsPerPhase / 2;
    constexpr int kNumPhases = 512;
    constexpr double kBeta = 6.5;

    const double ratio = static_cast<double>(targetRate) / static_cast<double>(inputRate);
    const double cutoff = (ratio < 1.0) ? (0.45 * ratio) : 0.45;
    const double invI0Beta = 1.0 / besselI0(kBeta);

    std::vector<float> bank(kNumPhases * kTapsPerPhase, 0.0f);
    for (int p = 0; p < kNumPhases; ++p) {
        const double frac = static_cast<double>(p) / static_cast<double>(kNumPhases);
        double tapSum = 0.0;
        double coeffs[kTapsPerPhase];

        for (int t = 0; t < kTapsPerPhase; ++t) {
            const double tapPos = static_cast<double>(t - kHalfTaps + 1) - frac;
            const double normDist = tapPos / static_cast<double>(kHalfTaps);
            double w = 0.0;
            if (std::abs(normDist) <= 1.0) {
                const double rad = std::sqrt(std::max(0.0, 1.0 - normDist * normDist));
                w = besselI0(kBeta * rad) * invI0Beta;
            }
            const double h = 2.0 * cutoff * sinc(2.0 * cutoff * tapPos) * w;
            coeffs[t] = h;
            tapSum += h;
        }

        const double gain = (std::abs(tapSum) > 1e-12) ? (1.0 / tapSum) : 1.0;
        float* row = &bank[p * kTapsPerPhase];
        for (int t = 0; t < kTapsPerPhase; ++t) {
            row[t] = static_cast<float>(coeffs[t] * gain);
        }
    }

    const int outputLen = std::max(
        1,
        static_cast<int>(std::llround(static_cast<double>(inputLen) * ratio))
    );
    std::vector<float> output(outputLen, 0.0f);
    const double step = static_cast<double>(inputRate) / static_cast<double>(targetRate);

    for (int i = 0; i < outputLen; ++i) {
        const double srcPos = static_cast<double>(i) * step;
        const int baseIdx = static_cast<int>(std::floor(srcPos));
        const double frac = srcPos - static_cast<double>(baseIdx);

        int phase = static_cast<int>(std::llround(frac * static_cast<double>(kNumPhases)));
        int adjBase = baseIdx;
        if (phase >= kNumPhases) {
            phase = 0;
            adjBase += 1;
        }

        const float* row = &bank[phase * kTapsPerPhase];
        float acc = 0.0f;

        for (int t = 0; t < kTapsPerPhase; ++t) {
            const int idx = adjBase + (t - kHalfTaps + 1);
            if (idx >= 0 && idx < inputLen) {
                acc += input[idx] * row[t];
            }
        }
        output[i] = acc;
    }

    return output;
}

} // namespace

extern "C" JNIEXPORT jfloatArray JNICALL
Java_expo_modules_vgtabmuscriptor_AudioResampler_nativeResample(
    JNIEnv* env,
    jobject /* thiz */,
    jfloatArray inputArray,
    jint inputRate,
    jint targetRate
) {
    if (inputArray == nullptr) {
        return env->NewFloatArray(0);
    }
    const jsize inputLen = env->GetArrayLength(inputArray);
    if (inputLen <= 0) {
        return env->NewFloatArray(0);
    }
    jfloat* inputPtr = env->GetFloatArrayElements(inputArray, nullptr);
    if (inputPtr == nullptr) {
        return env->NewFloatArray(0);
    }
    std::vector<float> resampled = resampleWindowedSinc(
        inputPtr,
        static_cast<int>(inputLen),
        static_cast<int>(inputRate),
        static_cast<int>(targetRate)
    );
    env->ReleaseFloatArrayElements(inputArray, inputPtr, JNI_ABORT);

    jfloatArray outArray = env->NewFloatArray(static_cast<jsize>(resampled.size()));
    if (outArray == nullptr) {
        return env->NewFloatArray(0);
    }
    if (!resampled.empty()) {
        env->SetFloatArrayRegion(
            outArray,
            0,
            static_cast<jsize>(resampled.size()),
            resampled.data()
        );
    }
    return outArray;
}
