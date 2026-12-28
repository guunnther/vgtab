import { requireOptionalNativeModule } from 'expo-modules-core';
import type {
  MuScriptorInstrumentGroupName,
  MuScriptorRawNote,
  PitchContourData,
} from '@vgtab/shared';

export type MuscriptorBackendLabel = 'Vulkan' | 'Metal' | 'CPU';

export interface MuscriptorDeviceInfo {
  platform: 'android' | 'ios' | 'web';
  hasVulkan: boolean;
  hasMetal: boolean;
  availableRamMb: number;
  totalRamMb: number;
  recommendedTier: 'medium' | 'small';
  recommendedBackend: MuscriptorBackendLabel;
}

export interface MuscriptorProgressEvent {
  stage: 'decoding' | 'loading' | 'transcribing' | 'contour' | 'beats';
  progress: number;
  chunkIndex?: number;
  chunkCount?: number;
  finalizedThroughSec?: number;
  message: string;
  /** Opaque `muscriptor.cpp` checkpoint string; empty on final/non-chunk updates. */
  resumePoint?: string;
  /** Notes finalized by this chunk (disjoint across updates). */
  chunkNewNotes?: MuScriptorRawNote[];
}

export interface NativeMuscriptorTranscribeOptions {
  modelPath: string;
  startSec?: number;
  endSec?: number;
  instrumentGroups?: MuScriptorInstrumentGroupName[];
  preludeForcing?: boolean;
  leadIn?: boolean;
  silenceGate?: boolean;
  preferCpu?: boolean;
  resumeFrom?: string;
}

export interface NativeMuscriptorTranscribeResult {
  notes: MuScriptorRawNote[];
  backendUsed: MuscriptorBackendLabel;
  deviceName: string;
  elapsedMs: number;
  durationSec: number;
}

export interface NativeExtractContourResult extends PitchContourData {
  elapsedMs: number;
}

type VgTabMuscriptorNativeModule = {
  getDeviceInfo(): MuscriptorDeviceInfo;
  computeFileSha256(fileUri: string): Promise<string>;
  transcribeAudio(
    uri: string,
    options: {
      modelPath: string;
      startSec: number;
      endSec: number | null;
      instrumentGroups: string[];
      preludeForcing: boolean;
      leadIn: boolean;
      silenceGate: boolean;
      preferCpu: boolean;
      resumeFrom: string;
    },
  ): Promise<{
    notes: Array<{
      onsetSec: number;
      offsetSec: number;
      midiPitch: number;
      program: number;
      isDrum: boolean;
    }>;
    backendUsed: MuscriptorBackendLabel;
    deviceName: string;
    elapsedMs: number;
    durationSec: number;
  }>;
  extractPitchContour(
    uri: string,
    options: {
      modelPath: string;
      startSec: number;
      endSec: number | null;
    },
  ): Promise<{
    contourBytes: Uint8Array;
    numFrames: number;
    durationSec: number;
    elapsedMs: number;
  }>;
  trackBeats(
    uri: string,
    options: {
      beatModelPath: string;
      logmelModelPath: string;
      startSec: number;
      endSec: number | null;
    },
  ): Promise<{
    beatLogitsBytes: Uint8Array;
    downbeatLogitsBytes: Uint8Array;
    numFrames: number;
    fps: number;
    durationSec: number;
  }>;
  runFrettingWindow(
    encoderPath: string,
    decoderPath: string,
    inputTokenIds: number[],
    maxNewTokens: number,
  ): Promise<{
    outputTokenIds: number[];
  }>;
  cancelTranscription(): Promise<void>;
  addListener(
    eventName: 'onTranscriptionProgress',
    listener: (event: MuscriptorProgressEvent) => void,
  ): { remove: () => void };
};

const nativeModule =
  requireOptionalNativeModule<VgTabMuscriptorNativeModule>('VgTabMuscriptor');

export const isNativeMuscriptorAvailable = nativeModule !== null;

const FALLBACK_DEVICE_INFO: MuscriptorDeviceInfo = {
  platform: 'web',
  hasVulkan: false,
  hasMetal: false,
  availableRamMb: 0,
  totalRamMb: 0,
  recommendedTier: 'small',
  recommendedBackend: 'CPU',
};

function uint8ToFloat32ZeroCopy(bytes: Uint8Array): Float32Array {
  if (bytes.byteLength === 0) return new Float32Array(0);
  if (bytes.byteOffset % 4 === 0 && bytes.byteLength % 4 === 0) {
    return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  }
  const copy = bytes.slice();
  return new Float32Array(copy.buffer, 0, Math.floor(copy.byteLength / 4));
}

export function getDeviceInfo(): MuscriptorDeviceInfo {
  if (!nativeModule?.getDeviceInfo) return FALLBACK_DEVICE_INFO;
  try {
    return nativeModule.getDeviceInfo();
  } catch {
    return FALLBACK_DEVICE_INFO;
  }
}

export async function computeFileSha256Native(fileUri: string): Promise<string> {
  if (!nativeModule?.computeFileSha256) {
    throw new Error('Native SHA-256 verification is unavailable on this platform.');
  }
  return nativeModule.computeFileSha256(fileUri);
}

export function addMuscriptorProgressListener(
  listener: (event: MuscriptorProgressEvent) => void,
): { remove: () => void } {
  if (!nativeModule?.addListener) {
    return { remove: () => undefined };
  }
  return nativeModule.addListener('onTranscriptionProgress', listener);
}

export async function transcribeAudioNative(
  uri: string,
  options: NativeMuscriptorTranscribeOptions,
): Promise<NativeMuscriptorTranscribeResult> {
  if (!nativeModule?.transcribeAudio) {
    throw new Error(
      'Native MuScriptor transcription is unavailable. Build the Android or iOS app to run offline transcription.',
    );
  }
  const result = await nativeModule.transcribeAudio(uri, {
    modelPath: options.modelPath,
    startSec: options.startSec ?? 0,
    endSec: options.endSec ?? null,
    instrumentGroups: options.instrumentGroups ?? [],
    preludeForcing: options.preludeForcing ?? true,
    leadIn: options.leadIn ?? true,
    silenceGate: options.silenceGate ?? true,
    preferCpu: options.preferCpu ?? false,
    resumeFrom: options.resumeFrom ?? '',
  });
  return {
    notes: result.notes ?? [],
    backendUsed: result.backendUsed ?? 'CPU',
    deviceName: result.deviceName ?? 'CPU',
    elapsedMs: result.elapsedMs ?? 0,
    durationSec: result.durationSec ?? 0,
  };
}

export async function extractPitchContourNative(
  uri: string,
  options: { modelPath: string; startSec?: number; endSec?: number },
): Promise<NativeExtractContourResult> {
  if (!nativeModule?.extractPitchContour) {
    throw new Error('Native Basic Pitch contour extraction is unavailable on this platform.');
  }
  const result = await nativeModule.extractPitchContour(uri, {
    modelPath: options.modelPath,
    startSec: options.startSec ?? 0,
    endSec: options.endSec ?? null,
  });
  return {
    contour: uint8ToFloat32ZeroCopy(result.contourBytes ?? new Uint8Array(0)),
    numFrames: result.numFrames ?? 0,
    durationSec: result.durationSec ?? 0,
    elapsedMs: result.elapsedMs ?? 0,
  };
}

export async function trackBeatsNative(
  uri: string,
  options: { beatModelPath: string; logmelModelPath: string; startSec?: number; endSec?: number },
): Promise<{
  beatLogits: Float32Array;
  downbeatLogits: Float32Array;
  numFrames: number;
  fps: number;
  durationSec: number;
}> {
  if (!nativeModule?.trackBeats) {
    throw new Error('Native neural beat tracking is unavailable on this platform.');
  }
  const res = await nativeModule.trackBeats(uri, {
    beatModelPath: options.beatModelPath,
    logmelModelPath: options.logmelModelPath,
    startSec: options.startSec ?? 0,
    endSec: options.endSec ?? null,
  });
  return {
    beatLogits: uint8ToFloat32ZeroCopy(res.beatLogitsBytes ?? new Uint8Array(0)),
    downbeatLogits: uint8ToFloat32ZeroCopy(res.downbeatLogitsBytes ?? new Uint8Array(0)),
    numFrames: res.numFrames ?? 0,
    fps: res.fps ?? 50,
    durationSec: res.durationSec ?? 0,
  };
}

export async function runFrettingWindowNative(
  encoderPath: string,
  decoderPath: string,
  inputTokenIds: number[],
  maxNewTokens: number,
): Promise<number[]> {
  if (!nativeModule?.runFrettingWindow) {
    throw new Error('Native Fretting-Transformer inference is unavailable on this platform.');
  }
  const res = await nativeModule.runFrettingWindow(
    encoderPath,
    decoderPath,
    inputTokenIds,
    maxNewTokens,
  );
  return res.outputTokenIds ?? [];
}

export async function cancelNativeMuscriptorTranscription(): Promise<void> {
  if (!nativeModule?.cancelTranscription) return;
  await nativeModule.cancelTranscription();
}
