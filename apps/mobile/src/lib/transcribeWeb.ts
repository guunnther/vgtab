import {
  BP_FFT_HOP,
  BP_HOP_SIZE,
  BP_KEEP_FRAMES,
  BP_LEADING_PAD_SAMPLES,
  BP_N_CONTOURS,
  BP_SAMPLE_RATE,
  BP_TRIM_FRAMES,
  BP_WINDOW_SAMPLES,
  decodeBeatThisLogits,
  type FrettingModelRunner,
  type NeuralBeatData,
  type PitchContourData,
} from '@vgtab/shared';

/**
 * Expo Web audio helper for MuScriptor Phase 1 & Phase 2.
 *
 * Keeps zero bundled AI model weights (`public/models/` stays empty) and does
 * NOT silently download the 412 MB FP32 `unifolia/muscriptor-small-onnx`
 * browser weights. Supports 16 kHz mono decoding and optional contour-only
 * `nmp.onnx` inference via `/ort/ort.wasm.min.js` when a caller supplies the
 * verified model `ArrayBuffer` (never fetched from a bundled asset).
 */

export const MUSCRIPTOR_WEB_SAMPLE_RATE = 16_000;

const INPUT_NAME = 'serving_default_input_2:0';
const OUTPUT_CONTOUR = 'StatefulPartitionedCall:0';
const BATCH_SIZE = 4;

let ortScriptPromise: Promise<any> | null = null;

function loadOrtBrowserScript(): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Web ONNX Runtime requires a browser environment.'));
  }
  const existing = (window as any).ort;
  if (existing?.InferenceSession) return Promise.resolve(existing);
  if (ortScriptPromise) return ortScriptPromise;

  ortScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/ort/ort.wasm.min.js';
    script.async = true;
    script.onload = () => {
      const ort = (window as any).ort;
      if (!ort?.InferenceSession) {
        ortScriptPromise = null;
        reject(new Error('ONNX Runtime Web loaded without exposing window.ort.'));
        return;
      }
      ort.env.wasm.wasmPaths = '/ort/';
      const isolated = typeof self !== 'undefined' && Boolean((self as any).crossOriginIsolated);
      const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 1 : 1;
      ort.env.wasm.numThreads = isolated ? Math.min(4, cores) : 1;
      resolve(ort);
    };
    script.onerror = () => {
      ortScriptPromise = null;
      reject(new Error('Failed to load /ort/ort.wasm.min.js.'));
    };
    document.head.appendChild(script);
  });

  return ortScriptPromise;
}

async function decodeAndResampleMonoWeb(
  input: { uri: string; file?: File; startSec?: number; endSec?: number; signal?: AbortSignal },
  targetSampleRate: number,
): Promise<{ pcm: Float32Array; durationSec: number }> {
  const arrayBuffer = input.file
    ? await input.file.arrayBuffer()
    : await (await fetch(input.uri, { signal: input.signal })).arrayBuffer();

  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      : undefined;
  if (!AudioCtx) {
    throw new Error('AudioContext is unavailable in this browser.');
  }

  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const startSec = Math.max(0, input.startSec ?? 0);
    const endSec =
      input.endSec !== undefined && input.endSec > startSec
        ? Math.min(decoded.duration, input.endSec)
        : decoded.duration;
    const startIdx = Math.floor(startSec * decoded.sampleRate);
    const endIdx = Math.max(startIdx + 1, Math.floor(endSec * decoded.sampleRate));
    const length = endIdx - startIdx;

    const mono = new Float32Array(length);
    const numChannels = decoded.numberOfChannels;
    for (let ch = 0; ch < numChannels; ch++) {
      const data = decoded.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        mono[i] += data[startIdx + i] / numChannels;
      }
    }

    if (decoded.sampleRate === targetSampleRate) {
      return { pcm: mono, durationSec: mono.length / targetSampleRate };
    }

    const durationSec = mono.length / decoded.sampleRate;
    const targetLen = Math.max(1, Math.round(durationSec * targetSampleRate));
    const offline = new OfflineAudioContext(1, targetLen, targetSampleRate);
    const buf = offline.createBuffer(1, mono.length, decoded.sampleRate);
    buf.copyToChannel(mono, 0);
    const src = offline.createBufferSource();
    src.buffer = buf;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    const out = rendered.getChannelData(0);
    return { pcm: new Float32Array(out), durationSec: out.length / targetSampleRate };
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

export async function decodeAudioTo16kMonoWeb(
  input: { uri: string; file?: File; startSec?: number; endSec?: number; signal?: AbortSignal },
): Promise<{ pcm: Float32Array; durationSec: number }> {
  return decodeAndResampleMonoWeb(input, MUSCRIPTOR_WEB_SAMPLE_RATE);
}

/**
 * Optional contour-only Basic Pitch `nmp.onnx` runner for Expo Web.
 * Caller must supply `modelBytes` (zero weights are bundled in `public/models/`).
 */
export async function extractPitchContourWeb(
  input: {
    uri: string;
    file?: File;
    startSec?: number;
    endSec?: number;
    signal?: AbortSignal;
    modelBytes: ArrayBuffer;
  },
): Promise<PitchContourData> {
  const { pcm, durationSec } = await decodeAndResampleMonoWeb(input, BP_SAMPLE_RATE);
  if (pcm.length === 0) {
    return { contour: new Float32Array(0), numFrames: 0, durationSec };
  }

  const padded = new Float32Array(BP_LEADING_PAD_SAMPLES + pcm.length);
  padded.set(pcm, BP_LEADING_PAD_SAMPLES);

  const numWindows = Math.max(
    1,
    Math.ceil((padded.length - BP_WINDOW_SAMPLES) / BP_HOP_SIZE) + 1,
  );
  const maxStitchedFrames = numWindows * BP_KEEP_FRAMES;
  const trueFrames = Math.max(
    1,
    Math.min(maxStitchedFrames, Math.floor((durationSec * BP_SAMPLE_RATE) / BP_FFT_HOP) + 1),
  );

  const ort = await loadOrtBrowserScript();
  const session = await ort.InferenceSession.create(new Uint8Array(input.modelBytes), {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });

  try {
    const out = new Float32Array(trueFrames * BP_N_CONTOURS);
    let framesWritten = 0;

    for (let wStart = 0; wStart < numWindows; wStart += BATCH_SIZE) {
      if (input.signal?.aborted) {
        const err = new Error('Contour extraction cancelled');
        err.name = 'AbortError';
        throw err;
      }
      const batchCount = Math.min(BATCH_SIZE, numWindows - wStart);
      const batchData = new Float32Array(batchCount * BP_WINDOW_SAMPLES);
      for (let b = 0; b < batchCount; b++) {
        const srcOff = (wStart + b) * BP_HOP_SIZE;
        const avail = Math.max(0, Math.min(BP_WINDOW_SAMPLES, padded.length - srcOff));
        if (avail > 0) {
          batchData.set(padded.subarray(srcOff, srcOff + avail), b * BP_WINDOW_SAMPLES);
        }
      }

      const tensor = new ort.Tensor('float32', batchData, [batchCount, BP_WINDOW_SAMPLES, 1]);
      const results = await session.run({ [INPUT_NAME]: tensor }, [OUTPUT_CONTOUR]);
      const raw = results[OUTPUT_CONTOUR].data as Float32Array;
      const windowStride = (BP_KEEP_FRAMES + 2 * BP_TRIM_FRAMES) * BP_N_CONTOURS;

      for (let b = 0; b < batchCount && framesWritten < trueFrames; b++) {
        const keepCount = Math.min(BP_KEEP_FRAMES, trueFrames - framesWritten);
        const srcPos = b * windowStride + BP_TRIM_FRAMES * BP_N_CONTOURS;
        out.set(
          raw.subarray(srcPos, srcPos + keepCount * BP_N_CONTOURS),
          framesWritten * BP_N_CONTOURS,
        );
        framesWritten += keepCount;
      }
    }

    return { contour: out, numFrames: framesWritten, durationSec };
  } finally {
    await session.release?.().catch(() => undefined);
  }
}

export async function trackBeatsWeb(
  input: {
    uri: string;
    file?: File;
    startSec?: number;
    endSec?: number;
    signal?: AbortSignal;
    logmelModelBytes: ArrayBuffer;
    beatModelBytes: ArrayBuffer;
  },
): Promise<NeuralBeatData> {
  const { pcm } = await decodeAndResampleMonoWeb(input, BP_SAMPLE_RATE);
  if (pcm.length === 0) return { beatTimesSec: [], downbeatTimesSec: [] };

  const ort = await loadOrtBrowserScript();
  const logmelSession = await ort.InferenceSession.create(new Uint8Array(input.logmelModelBytes), {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });
  let melTensor: any;
  try {
    const inName = logmelSession.inputNames[0];
    const pcmTensor = new ort.Tensor('float32', pcm, [1, pcm.length]);
    const res = await logmelSession.run({ [inName]: pcmTensor });
    melTensor = res[logmelSession.outputNames[0]];
  } finally {
    await logmelSession.release?.().catch(() => undefined);
  }

  const beatSession = await ort.InferenceSession.create(new Uint8Array(input.beatModelBytes), {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });
  try {
    const inName = beatSession.inputNames[0];
    const shape = melTensor.dims.length === 2 ? [1, melTensor.dims[0], melTensor.dims[1]] : melTensor.dims;
    const wrapped = new ort.Tensor('float32', melTensor.data, shape);
    const out = await beatSession.run({ [inName]: wrapped });
    const names: string[] = beatSession.outputNames;
    const beatName = names.find((n) => /beat/i.test(n) && !/down/i.test(n)) ?? names[0];
    const downName = names.find((n) => /down/i.test(n)) ?? names[1];
    if (beatName && downName && beatName !== downName) {
      return decodeBeatThisLogits(
        out[beatName].data as Float32Array,
        out[downName].data as Float32Array,
        50,
      );
    }
    const combined = out[names[0]].data as Float32Array;
    const frames = Math.floor(combined.length / 2);
    const beatLogits = new Float32Array(frames);
    const downLogits = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
      beatLogits[i] = combined[i * 2];
      downLogits[i] = combined[i * 2 + 1];
    }
    return decodeBeatThisLogits(beatLogits, downLogits, 50);
  } finally {
    await beatSession.release?.().catch(() => undefined);
  }
}

export function createWebFrettingRunner(models: {
  encoderBytes: ArrayBuffer;
  decoderBytes: ArrayBuffer;
}): FrettingModelRunner {
  return {
    async runWindow(inputTokenIds: number[], maxNewTokens: number): Promise<number[]> {
      const ort = await loadOrtBrowserScript();
      const encSession = await ort.InferenceSession.create(new Uint8Array(models.encoderBytes), {
        executionProviders: ['wasm'],
      });
      let hidden: any;
      const srcLen = inputTokenIds.length;
      const idsArr = BigInt64Array.from(inputTokenIds.map((id) => BigInt(id)));
      const maskArr = new BigInt64Array(srcLen).fill(1n);
      try {
        const encInputs: Record<string, any> = {};
        for (const n of encSession.inputNames as string[]) {
          encInputs[n] = /mask/i.test(n)
            ? new ort.Tensor('int64', maskArr, [1, srcLen])
            : new ort.Tensor('int64', idsArr, [1, srcLen]);
        }
        const res = await encSession.run(encInputs);
        hidden = res[encSession.outputNames[0]];
      } finally {
        await encSession.release?.().catch(() => undefined);
      }

      const decSession = await ort.InferenceSession.create(new Uint8Array(models.decoderBytes), {
        executionProviders: ['wasm'],
      });
      try {
        const decTokens = [0n];
        const generated: number[] = [];
        for (let step = 0; step < Math.min(512, Math.max(1, maxNewTokens)); step++) {
          const decArr = BigInt64Array.from(decTokens);
          const decInputs: Record<string, any> = {};
          for (const n of decSession.inputNames as string[]) {
            if (/hidden|encoder_out/i.test(n)) decInputs[n] = hidden;
            else if (/mask/i.test(n)) decInputs[n] = new ort.Tensor('int64', maskArr, [1, srcLen]);
            else decInputs[n] = new ort.Tensor('int64', decArr, [1, decArr.length]);
          }
          const res = await decSession.run(decInputs);
          const logitsTensor = res[decSession.outputNames[0]];
          const data = logitsTensor.data as Float32Array;
          const vocab = logitsTensor.dims[logitsTensor.dims.length - 1];
          const off = Math.max(0, data.length - vocab);
          let bestIdx = 0;
          let bestScore = -Infinity;
          for (let v = 0; v < vocab; v++) {
            if (data[off + v] > bestScore) {
              bestScore = data[off + v];
              bestIdx = v;
            }
          }
          if (bestIdx === 1) break;
          generated.push(bestIdx);
          decTokens.push(BigInt(bestIdx));
        }
        return generated;
      } finally {
        await decSession.release?.().catch(() => undefined);
      }
    },
  };
}

export function getWebTranscriptionUnavailableMessage(): string {
  return 'Offline MuScriptor transcription runs natively on Android/iOS via muscriptor.cpp (0 bytes bundled on Web to avoid a 412 MB browser download). Install the VGTab mobile app to download MuScriptor Medium (590 MiB) or Small (200 MiB).';
}
