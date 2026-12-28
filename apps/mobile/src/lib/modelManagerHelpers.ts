/**
 * Pure-TS MuScriptor model pack metadata, checksum validation, verbatim
 * CC BY-NC 4.0 licensing notice, and state transition helpers.
 * Kept free of React Native / Expo imports so Vitest can test them directly.
 */

export type MuScriptorTier = 'medium' | 'small';

export const MUSCRIPTOR_GGUF_REPO = 'DamRsn/muscriptor-gguf';
export const MUSCRIPTOR_GGUF_REVISION = '13a851294c5b5701966e850c7eba326f9da97e8d';
export const ACTIVE_MUSCRIPTOR_MODEL_KEY = 'vgtab:active-muscriptor-model:v1';
export const LOW_MEMORY_WARNING_MB = 1536; // Suggest Small when free RAM < 1.5 GB

export interface MuScriptorModelSpec {
  tier: MuScriptorTier;
  filename: string;
  url: string;
  bytes: number;
  sizeLabel: string;
  sha256: string;
  label: string;
  badge: string;
  description: string;
  runtimeRamLabel: string;
  recommended: boolean;
}

export const MUSCRIPTOR_MODELS: Readonly<Record<MuScriptorTier, MuScriptorModelSpec>> = {
  medium: {
    tier: 'medium',
    filename: 'muscriptor-medium-f16.gguf',
    url: `https://huggingface.co/${MUSCRIPTOR_GGUF_REPO}/resolve/${MUSCRIPTOR_GGUF_REVISION}/v1/muscriptor-medium-f16.gguf`,
    bytes: 618_442_496,
    sizeLabel: '590 MiB',
    sha256: '3850cc9e5b436b17a09bd25b8f2615cb3366ab96a71e7b50f73a793a917fdf03',
    label: 'MuScriptor Medium',
    badge: 'Recommended',
    description: 'Best transcription accuracy for modern phones (2023+ / 8+ GB RAM).',
    runtimeRamLabel: '~1.12 GB RAM',
    recommended: true,
  },
  small: {
    tier: 'small',
    filename: 'muscriptor-small-f16.gguf',
    url: `https://huggingface.co/${MUSCRIPTOR_GGUF_REPO}/resolve/${MUSCRIPTOR_GGUF_REVISION}/v1/muscriptor-small-f16.gguf`,
    bytes: 209_425_152,
    sizeLabel: '200 MiB',
    sha256: '925f55af65a20ebc4f8b45ceaf095a12b72493d436cb112623cd0041a1af23d4',
    label: 'MuScriptor Small',
    badge: 'Older phones (2022 & earlier)',
    description: 'Lighter & faster option for older phones (2022 & earlier) or lower-RAM devices.',
    runtimeRamLabel: '~430 MB RAM',
    recommended: false,
  },
} as const;

export const MUSCRIPTOR_TIER_ORDER: readonly MuScriptorTier[] = ['medium', 'small'] as const;

/* -------------------------------------------------------------------------- */
/*          Phase 2: Optional Basic Pitch Bend/Vibrato Contour Model          */
/* -------------------------------------------------------------------------- */

export const BASIC_PITCH_CONTOUR_COMMIT = 'dfb20ef559dff1792e11e022f3f0c7008c1dee6d';
export const BASIC_PITCH_CONTOUR_MODEL = {
  filename: 'nmp.onnx',
  url: `https://raw.githubusercontent.com/spotify/basic-pitch/${BASIC_PITCH_CONTOUR_COMMIT}/basic_pitch/saved_models/icassp_2022/nmp.onnx`,
  bytes: 230_444,
  sizeLabel: '230 KB',
  sha256: '2c3c1d144bfa61ad236e92e169c13535c880469a12a047d4e73451f2c059a0ec',
  label: 'Guitar Bend & Vibrato Enricher',
  runtimeLabel: 'CPU FP32 · Contour only',
} as const;

export const BASIC_PITCH_APACHE_NOTICE = `Basic Pitch (nmp.onnx) — Apache License 2.0
Copyright 2022 Spotify AB (http://www.spotify.com/)

Includes software from Librosa (ISC), mir_eval (MIT), NumPy (BSD), pretty-midi (MIT),
resampy (ISC), SciPy (BSD), and TensorFlow (Apache 2.0).

VGTab downloads nmp.onnx on demand (0 bytes bundled) and runs it strictly on ONNX Runtime
CPUExecutionProvider (FP32) to read ONLY the pitch contour tensor for guitar bend/vibrato
enrichment without altering MuScriptor's note onsets, offsets, or MIDI pitches.`;

export const INITIAL_BEND_MODEL_STATE: ModelPackState = {
  status: 'not_installed',
  bytesWritten: 0,
  totalBytes: BASIC_PITCH_CONTOUR_MODEL.bytes,
  progress: 0,
  sha256: null,
  error: null,
};

/* -------------------------------------------------------------------------- */
/*          Phase 3: Optional Neural Beat/Downbeat & Fingering Packs          */
/* -------------------------------------------------------------------------- */

export interface PackFileSpec {
  filename: string;
  url: string;
  bytes: number;
  sha256: string;
}

export const BEAT_THIS_REVISION = '0d66b58ee1b3b42ec5e82334949626295f3ed82b';
export const BEAT_THIS_MODEL_FILES: readonly PackFileSpec[] = [
  {
    filename: 'beat_this_small0.onnx',
    url: `https://huggingface.co/nilsbc/beat-this-onnx/resolve/${BEAT_THIS_REVISION}/beat_this_small0.onnx`,
    bytes: 10_555_642,
    sha256: '53fda6e96afae7f44d898fa5f020272eda967a92839306bf7a3d0898fb8a0d9a',
  },
  {
    filename: 'logmel.onnx',
    url: `https://huggingface.co/nilsbc/beat-this-onnx/resolve/${BEAT_THIS_REVISION}/logmel.onnx`,
    bytes: 4_468_830,
    sha256: 'f5afa499f5a42b05ea89a214561170cd4b76f92d67d3227f7c9833e8d79bbb43',
  },
] as const;

export const BEAT_THIS_PACK_BYTES = BEAT_THIS_MODEL_FILES.reduce((acc, f) => acc + f.bytes, 0);

export const INITIAL_BEAT_PACK_STATE: ModelPackState = {
  status: 'not_installed',
  bytesWritten: 0,
  totalBytes: BEAT_THIS_PACK_BYTES,
  progress: 0,
  sha256: null,
  error: null,
};

export const FRETTING_REQUIRED_FILES = [
  'fretting_t5_encoder.onnx',
  'fretting_t5_decoder.onnx',
  'tokenizer.json',
] as const;

export interface FrettingPackState {
  status: 'not_installed' | 'installed' | 'error';
  totalBytes: number;
  error: string | null;
}

export const INITIAL_FRETTING_PACK_STATE: FrettingPackState = {
  status: 'not_installed',
  totalBytes: 0,
  error: null,
};

export function validateFrettingPackFilenames(
  filenames: readonly string[],
): { valid: boolean; missing: string[] } {
  const lowerSet = new Set(filenames.map((n) => n.trim().toLowerCase()));
  const missing = FRETTING_REQUIRED_FILES.filter((req) => !lowerSet.has(req.toLowerCase()));
  return { valid: missing.length === 0, missing };
}

export function computeTotalInstalledModelBytes(input: {
  medium: ModelPackState;
  small: ModelPackState;
  bend: ModelPackState;
  beat: ModelPackState;
  fretting: FrettingPackState;
}): number {
  let total = 0;
  if (input.medium.status === 'installed') total += input.medium.bytesWritten;
  if (input.small.status === 'installed') total += input.small.bytesWritten;
  if (input.bend.status === 'installed') total += input.bend.bytesWritten;
  if (input.beat.status === 'installed') total += input.beat.bytesWritten;
  if (input.fretting.status === 'installed') total += input.fretting.totalBytes;
  return total;
}

/**
 * Verbatim attribution and CC BY-NC 4.0 conditions of use from
 * `DamRsn/muscriptor-gguf/NOTICE.md` (pinned revision `13a85129...`).
 */
export const MUSCRIPTOR_CC_BY_NC_NOTICE = `MuScriptor — a multi-instrument automatic music transcription model by Mirelo and Kyutai.
Weights: https://huggingface.co/MuScriptor
Code: https://github.com/muscriptor/muscriptor
Paper: https://arxiv.org/abs/2607.08168v1
Licence: CC BY-NC 4.0, https://creativecommons.org/licenses/by-nc/4.0/

MuScriptor is the result of a research collaboration between Mirelo and Kyutai whose purpose is to transcribe audio to MIDI/music sheet. It is provided primarily for research purposes under the CC BY-NC 4.0 licence supplemented by the below specific conditions of use.

Specific conditions of use: MuScriptor and any generated content by MuScriptor are provided as is without any warranty of any kind, including but not limited to any warranty of non-infringement. Use of MuScriptor and its output must comply with all applicable laws and must not result in, involve, or facilitate any illegal or unauthorized activity. Prohibited uses include, without limitation, inputting music files and transcribing them to MIDI/music sheet without having all the necessary rights, including intellectual property rights, under applicable laws. Accordingly, users of MuScriptor undertake and warrant to have all the necessary rights, including intellectual property rights, in connection with their use of MuScriptor and its output. We disclaim all liability for any non-compliant use and users of MuScriptor shall indemnify, defend, and hold harmless Mirelo and Kyutai from and against any and all claims, damages, losses, liabilities, and expenses (including reasonable attorneys' fees) incurred by Mirelo and/or Kyutai arising out of or resulting from their failure to comply with the terms of the CC BY-NC 4.0 licence and/or these specific conditions of use.

GGUF conversion by DamRsn/muscriptor.cpp (bulk weights cast to float16; no retraining, fine-tuning, or pruning). This app is not affiliated with or endorsed by Mirelo or Kyutai.`;

export type ModelPackStatus =
  | 'not_installed'
  | 'downloading'
  | 'verifying'
  | 'installed'
  | 'error';

export interface ModelPackState {
  status: ModelPackStatus;
  bytesWritten: number;
  totalBytes: number;
  progress: number;
  sha256: string | null;
  error: string | null;
}

export type ModelPackAction =
  | { type: 'start_download'; totalBytes?: number }
  | { type: 'progress'; bytesWritten: number; totalBytes: number }
  | { type: 'start_verify' }
  | { type: 'installed'; bytesWritten: number; sha256: string }
  | { type: 'error'; message: string }
  | { type: 'cancel' }
  | { type: 'deleted' };

export function createInitialModelPackState(tier: MuScriptorTier): ModelPackState {
  return {
    status: 'not_installed',
    bytesWritten: 0,
    totalBytes: MUSCRIPTOR_MODELS[tier].bytes,
    progress: 0,
    sha256: null,
    error: null,
  };
}

export function normalizeSha256(hash: string | null | undefined): string {
  return (hash ?? '').trim().toLowerCase().replace(/[^a-f0-9]/g, '');
}

export function isValidSha256Checksum(
  actual: string | null | undefined,
  expected: string,
): boolean {
  const normActual = normalizeSha256(actual);
  const normExpected = normalizeSha256(expected);
  return normExpected.length === 64 && normActual.length === 64 && normActual === normExpected;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatMuscriptorBackendLabel(info: {
  hasVulkan?: boolean;
  hasMetal?: boolean;
  recommendedBackend?: 'Vulkan' | 'Metal' | 'CPU';
}): 'Vulkan GPU' | 'Metal GPU' | 'CPU' {
  if (info.recommendedBackend === 'Vulkan' || info.hasVulkan) return 'Vulkan GPU';
  if (info.recommendedBackend === 'Metal' || info.hasMetal) return 'Metal GPU';
  return 'CPU';
}

export function reduceModelPackState(
  prev: ModelPackState,
  action: ModelPackAction,
  tier?: MuScriptorTier,
): ModelPackState {
  const resetBytes = tier ? MUSCRIPTOR_MODELS[tier].bytes : prev.totalBytes;
  switch (action.type) {
    case 'start_download':
      return {
        status: 'downloading',
        bytesWritten: 0,
        totalBytes: action.totalBytes ?? resetBytes,
        progress: 0,
        sha256: null,
        error: null,
      };
    case 'progress': {
      const total = Math.max(1, action.totalBytes || prev.totalBytes);
      const written = Math.max(0, Math.min(total, action.bytesWritten));
      return {
        ...prev,
        status: 'downloading',
        bytesWritten: written,
        totalBytes: total,
        progress: Math.max(0, Math.min(1, written / total)),
        error: null,
      };
    }
    case 'start_verify':
      return {
        ...prev,
        status: 'verifying',
        progress: 1,
        error: null,
      };
    case 'installed':
      return {
        status: 'installed',
        bytesWritten: action.bytesWritten,
        totalBytes: action.bytesWritten,
        progress: 1,
        sha256: normalizeSha256(action.sha256),
        error: null,
      };
    case 'error':
      return {
        ...prev,
        status: 'error',
        error: action.message,
      };
    case 'cancel':
    case 'deleted':
      return {
        status: 'not_installed',
        bytesWritten: 0,
        totalBytes: resetBytes,
        progress: 0,
        sha256: null,
        error: null,
      };
  }
}

/**
 * Determine which installed tier should be active:
 * - Honors `preferred` when that tier is installed.
 * - Defaults to `'medium'` whenever installed.
 * - Falls back to `'small'` if only small is installed.
 * - Returns `null` if neither model is installed.
 */
export function resolveEffectiveActiveTier(
  installed: Readonly<Record<MuScriptorTier, boolean>>,
  preferred: MuScriptorTier | null | undefined,
): MuScriptorTier | null {
  if (preferred && installed[preferred]) return preferred;
  if (installed.medium) return 'medium';
  if (installed.small) return 'small';
  return null;
}
