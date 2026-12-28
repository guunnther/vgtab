import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import {
  computeFileSha256Native,
  isNativeMuscriptorAvailable,
} from '../../modules/vgtab-muscriptor';
import {
  ACTIVE_MUSCRIPTOR_MODEL_KEY,
  BASIC_PITCH_CONTOUR_MODEL,
  BEAT_THIS_MODEL_FILES,
  BEAT_THIS_PACK_BYTES,
  FRETTING_REQUIRED_FILES,
  INITIAL_BEAT_PACK_STATE,
  INITIAL_BEND_MODEL_STATE,
  INITIAL_FRETTING_PACK_STATE,
  MUSCRIPTOR_MODELS,
  MUSCRIPTOR_TIER_ORDER,
  createInitialModelPackState,
  isValidSha256Checksum,
  reduceModelPackState,
  resolveEffectiveActiveTier,
  validateFrettingPackFilenames,
  type FrettingPackState,
  type ModelPackState,
  type MuScriptorTier,
} from './modelManagerHelpers';

export * from './modelManagerHelpers';

const MODELS_DIR_NAME = 'vgtab-models/';
const BEAT_SUBDIR = 'beat-this/';
const FRETTING_SUBDIR = 'open-fret/';
const META_KEY_PREFIX = 'vgtab:muscriptor-meta:v1:';
const BEND_META_KEY = 'vgtab:basic-pitch-contour-meta:v1';
const BEAT_PACK_META_KEY = 'vgtab:beat-this-meta:v1';
const FRETTING_PACK_META_KEY = 'vgtab:open-fret-meta:v1';

interface PersistedBeatPackMeta {
  files: Record<string, { bytes: number; sha256: string }>;
  installedAt: number;
}

interface PersistedFrettingMeta {
  totalBytes: number;
  installedAt: number;
}

let activeBeatDownload: FileSystem.DownloadResumable | null = null;
let beatDownloadCancelled = false;

interface PersistedModelMeta {
  filename: string;
  bytes: number;
  sha256: string;
  installedAt: number;
}

export interface MuScriptorModelsSnapshot {
  models: Record<MuScriptorTier, ModelPackState>;
  activeTier: MuScriptorTier | null;
}

const activeDownloads = new Map<MuScriptorTier, FileSystem.DownloadResumable>();
const downloadCancelled = new Map<MuScriptorTier, boolean>();

function getModelsDir(): string {
  const base = FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? '';
  return `${base}${MODELS_DIR_NAME}`;
}

function getModelUri(tier: MuScriptorTier): string {
  return `${getModelsDir()}${MUSCRIPTOR_MODELS[tier].filename}`;
}

function getPartUri(tier: MuScriptorTier): string {
  return `${getModelUri(tier)}.part`;
}

function getMetaKey(tier: MuScriptorTier): string {
  return `${META_KEY_PREFIX}${tier}`;
}

export function isMuScriptorDownloadSupportedOnPlatform(): boolean {
  return Platform.OS !== 'web' && isNativeMuscriptorAvailable;
}

async function ensureModelsDir(): Promise<void> {
  const dir = getModelsDir();
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
}

export async function getMuScriptorModelStatus(tier: MuScriptorTier): Promise<ModelPackState> {
  const initial = createInitialModelPackState(tier);
  if (Platform.OS === 'web') return initial;

  const spec = MUSCRIPTOR_MODELS[tier];
  try {
    const info = await FileSystem.getInfoAsync(getModelUri(tier));
    if (!info.exists || typeof info.size !== 'number' || info.size !== spec.bytes) {
      return initial;
    }
    const rawMeta = await AsyncStorage.getItem(getMetaKey(tier));
    if (!rawMeta) return initial;
    const meta = JSON.parse(rawMeta) as PersistedModelMeta;
    if (
      meta.filename !== spec.filename ||
      meta.bytes !== spec.bytes ||
      !isValidSha256Checksum(meta.sha256, spec.sha256)
    ) {
      return initial;
    }
    return {
      status: 'installed',
      bytesWritten: info.size,
      totalBytes: spec.bytes,
      progress: 1,
      sha256: meta.sha256,
      error: null,
    };
  } catch {
    return initial;
  }
}

export async function getPreferredMuScriptorTier(): Promise<MuScriptorTier | null> {
  try {
    const val = await AsyncStorage.getItem(ACTIVE_MUSCRIPTOR_MODEL_KEY);
    if (val === 'medium' || val === 'small') return val;
    return null;
  } catch {
    return null;
  }
}

export async function setActiveMuScriptorModel(tier: MuScriptorTier): Promise<void> {
  await AsyncStorage.setItem(ACTIVE_MUSCRIPTOR_MODEL_KEY, tier);
}

export async function getMuScriptorModelsSnapshot(): Promise<MuScriptorModelsSnapshot> {
  const [medium, small, preferred] = await Promise.all([
    getMuScriptorModelStatus('medium'),
    getMuScriptorModelStatus('small'),
    getPreferredMuScriptorTier(),
  ]);
  const activeTier = resolveEffectiveActiveTier(
    {
      medium: medium.status === 'installed',
      small: small.status === 'installed',
    },
    preferred,
  );
  return {
    models: { medium, small },
    activeTier,
  };
}

export async function getActiveMuScriptorModelInfo(): Promise<{
  tier: MuScriptorTier;
  uri: string;
} | null> {
  const snap = await getMuScriptorModelsSnapshot();
  if (!snap.activeTier) return null;
  return {
    tier: snap.activeTier,
    uri: getModelUri(snap.activeTier),
  };
}

export async function downloadMuScriptorModel(
  tier: MuScriptorTier,
  onStateChange?: (state: ModelPackState) => void,
): Promise<ModelPackState> {
  const spec = MUSCRIPTOR_MODELS[tier];
  let state = createInitialModelPackState(tier);

  if (!isMuScriptorDownloadSupportedOnPlatform()) {
    const errState = reduceModelPackState(
      state,
      {
        type: 'error',
        message: 'On-demand MuScriptor downloads require the Android or iOS native app.',
      },
      tier,
    );
    onStateChange?.(errState);
    return errState;
  }

  downloadCancelled.set(tier, false);
  state = reduceModelPackState(state, { type: 'start_download', totalBytes: spec.bytes }, tier);
  onStateChange?.(state);

  const partUri = getPartUri(tier);
  const finalUri = getModelUri(tier);

  try {
    await ensureModelsDir();
    await FileSystem.deleteAsync(partUri, { idempotent: true }).catch(() => undefined);

    let lastEmit = 0;
    const resumable = FileSystem.createDownloadResumable(
      spec.url,
      partUri,
      {},
      (progressData) => {
        if (downloadCancelled.get(tier)) return;
        const now = Date.now();
        const total =
          progressData.totalBytesExpectedToWrite > 0
            ? progressData.totalBytesExpectedToWrite
            : spec.bytes;
        if (now - lastEmit < 120 && progressData.totalBytesWritten < total) return;
        lastEmit = now;
        state = reduceModelPackState(
          state,
          {
            type: 'progress',
            bytesWritten: progressData.totalBytesWritten,
            totalBytes: total,
          },
          tier,
        );
        onStateChange?.(state);
      },
    );
    activeDownloads.set(tier, resumable);

    const downloadRes = await resumable.downloadAsync();
    activeDownloads.delete(tier);

    if (downloadCancelled.get(tier) || !downloadRes) {
      await FileSystem.deleteAsync(partUri, { idempotent: true }).catch(() => undefined);
      const cancelled = reduceModelPackState(state, { type: 'cancel' }, tier);
      onStateChange?.(cancelled);
      return cancelled;
    }

    if (downloadRes.status !== 200 && downloadRes.status !== 206) {
      await FileSystem.deleteAsync(partUri, { idempotent: true }).catch(() => undefined);
      const errState = reduceModelPackState(
        state,
        { type: 'error', message: `Download failed (HTTP ${downloadRes.status}).` },
        tier,
      );
      onStateChange?.(errState);
      return errState;
    }

    state = reduceModelPackState(state, { type: 'start_verify' }, tier);
    onStateChange?.(state);

    const fileInfo = await FileSystem.getInfoAsync(partUri);
    const actualSize = fileInfo.exists && typeof fileInfo.size === 'number' ? fileInfo.size : 0;
    if (actualSize !== spec.bytes) {
      await FileSystem.deleteAsync(partUri, { idempotent: true }).catch(() => undefined);
      const errState = reduceModelPackState(
        state,
        {
          type: 'error',
          message: `Downloaded file size mismatch (${actualSize} vs ${spec.bytes} bytes). Partial file deleted.`,
        },
        tier,
      );
      onStateChange?.(errState);
      return errState;
    }

    const digest = await computeFileSha256Native(partUri);
    if (!isValidSha256Checksum(digest, spec.sha256)) {
      await FileSystem.deleteAsync(partUri, { idempotent: true }).catch(() => undefined);
      const errState = reduceModelPackState(
        state,
        {
          type: 'error',
          message: 'SHA-256 checksum mismatch. Downloaded file was discarded for safety.',
        },
        tier,
      );
      onStateChange?.(errState);
      return errState;
    }

    if (downloadCancelled.get(tier)) {
      await FileSystem.deleteAsync(partUri, { idempotent: true }).catch(() => undefined);
      const cancelled = reduceModelPackState(state, { type: 'cancel' }, tier);
      onStateChange?.(cancelled);
      return cancelled;
    }

    // Atomic rename after verification succeeds.
    await FileSystem.deleteAsync(finalUri, { idempotent: true }).catch(() => undefined);
    await FileSystem.moveAsync({ from: partUri, to: finalUri });

    const meta: PersistedModelMeta = {
      filename: spec.filename,
      bytes: actualSize,
      sha256: spec.sha256,
      installedAt: Date.now(),
    };
    await AsyncStorage.setItem(getMetaKey(tier), JSON.stringify(meta));

    // Default active model to 'medium' when installed, or 'small' if nothing is active yet.
    const preferred = await getPreferredMuScriptorTier();
    if (!preferred || (tier === 'medium' && preferred !== 'medium')) {
      const otherTier: MuScriptorTier = tier === 'medium' ? 'small' : 'medium';
      const otherInstalled = (await getMuScriptorModelStatus(otherTier)).status === 'installed';
      if (!otherInstalled || (!preferred && tier === 'medium')) {
        await setActiveMuScriptorModel(tier);
      }
    }

    state = reduceModelPackState(
      state,
      { type: 'installed', bytesWritten: actualSize, sha256: spec.sha256 },
      tier,
    );
    onStateChange?.(state);

    // Auto-fetch the tiny optional 230 KB nmp.onnx contour enricher alongside the
    // user's first MuScriptor model download (verified via SHA-256; separately deletable).
    void getBendModelStatus().then((bendStatus) => {
      if (bendStatus.status !== 'installed') {
        void downloadBendModel().catch(() => undefined);
      }
    });

    return state;
  } catch (err) {
    activeDownloads.delete(tier);
    await FileSystem.deleteAsync(partUri, { idempotent: true }).catch(() => undefined);
    if (downloadCancelled.get(tier)) {
      const cancelled = reduceModelPackState(state, { type: 'cancel' }, tier);
      onStateChange?.(cancelled);
      return cancelled;
    }
    const errState = reduceModelPackState(
      state,
      {
        type: 'error',
        message: err instanceof Error ? err.message : `Failed to download ${spec.label}.`,
      },
      tier,
    );
    onStateChange?.(errState);
    return errState;
  }
}

export async function cancelMuScriptorDownload(tier: MuScriptorTier): Promise<void> {
  downloadCancelled.set(tier, true);
  const existing = activeDownloads.get(tier);
  if (existing) {
    try {
      await existing.pauseAsync();
    } catch {
      // Ignore pause errors
    }
    activeDownloads.delete(tier);
  }
  await FileSystem.deleteAsync(getPartUri(tier), { idempotent: true }).catch(() => undefined);
}

export async function deleteMuScriptorModel(tier: MuScriptorTier): Promise<ModelPackState> {
  await cancelMuScriptorDownload(tier);
  if (Platform.OS !== 'web') {
    await FileSystem.deleteAsync(getModelUri(tier), { idempotent: true }).catch(() => undefined);
    await FileSystem.deleteAsync(getPartUri(tier), { idempotent: true }).catch(() => undefined);
  }
  await AsyncStorage.removeItem(getMetaKey(tier)).catch(() => undefined);

  const preferred = await getPreferredMuScriptorTier();
  if (preferred === tier) {
    const fallbackTier = MUSCRIPTOR_TIER_ORDER.find((t) => t !== tier) ?? null;
    if (fallbackTier && (await getMuScriptorModelStatus(fallbackTier)).status === 'installed') {
      await setActiveMuScriptorModel(fallbackTier);
    } else {
      await AsyncStorage.removeItem(ACTIVE_MUSCRIPTOR_MODEL_KEY).catch(() => undefined);
    }
  }

  return createInitialModelPackState(tier);
}

/* -------------------------------------------------------------------------- */
/*          Phase 2: Optional 230 KB Basic Pitch Bend/Vibrato Model           */
/* -------------------------------------------------------------------------- */

function getBendModelUri(): string {
  return `${getModelsDir()}${BASIC_PITCH_CONTOUR_MODEL.filename}`;
}

function getBendPartUri(): string {
  return `${getBendModelUri()}.part`;
}

export async function getBendModelStatus(): Promise<ModelPackState> {
  if (Platform.OS === 'web') return { ...INITIAL_BEND_MODEL_STATE };

  try {
    const info = await FileSystem.getInfoAsync(getBendModelUri());
    if (
      !info.exists ||
      typeof info.size !== 'number' ||
      info.size !== BASIC_PITCH_CONTOUR_MODEL.bytes
    ) {
      return { ...INITIAL_BEND_MODEL_STATE };
    }
    const rawMeta = await AsyncStorage.getItem(BEND_META_KEY);
    if (!rawMeta) return { ...INITIAL_BEND_MODEL_STATE };
    const meta = JSON.parse(rawMeta) as PersistedModelMeta;
    if (
      meta.filename !== BASIC_PITCH_CONTOUR_MODEL.filename ||
      meta.bytes !== BASIC_PITCH_CONTOUR_MODEL.bytes ||
      !isValidSha256Checksum(meta.sha256, BASIC_PITCH_CONTOUR_MODEL.sha256)
    ) {
      return { ...INITIAL_BEND_MODEL_STATE };
    }
    return {
      status: 'installed',
      bytesWritten: info.size,
      totalBytes: BASIC_PITCH_CONTOUR_MODEL.bytes,
      progress: 1,
      sha256: meta.sha256,
      error: null,
    };
  } catch {
    return { ...INITIAL_BEND_MODEL_STATE };
  }
}

export async function getBendModelLocalUri(): Promise<string | null> {
  const status = await getBendModelStatus();
  return status.status === 'installed' ? getBendModelUri() : null;
}

export async function downloadBendModel(
  onStateChange?: (state: ModelPackState) => void,
): Promise<ModelPackState> {
  let state: ModelPackState = { ...INITIAL_BEND_MODEL_STATE };
  if (!isMuScriptorDownloadSupportedOnPlatform()) {
    const errState = reduceModelPackState(state, {
      type: 'error',
      message: 'Bend/Vibrato contour model download requires the Android or iOS native app.',
    });
    onStateChange?.(errState);
    return errState;
  }

  state = reduceModelPackState(state, {
    type: 'start_download',
    totalBytes: BASIC_PITCH_CONTOUR_MODEL.bytes,
  });
  onStateChange?.(state);

  const partUri = getBendPartUri();
  const finalUri = getBendModelUri();

  try {
    await ensureModelsDir();
    await FileSystem.deleteAsync(partUri, { idempotent: true }).catch(() => undefined);

    const res = await FileSystem.downloadAsync(BASIC_PITCH_CONTOUR_MODEL.url, partUri);
    if (res.status !== 200) {
      await FileSystem.deleteAsync(partUri, { idempotent: true }).catch(() => undefined);
      const errState = reduceModelPackState(state, {
        type: 'error',
        message: `Download failed (HTTP ${res.status}).`,
      });
      onStateChange?.(errState);
      return errState;
    }

    state = reduceModelPackState(state, { type: 'start_verify' });
    onStateChange?.(state);

    const info = await FileSystem.getInfoAsync(partUri);
    const actualSize = info.exists && typeof info.size === 'number' ? info.size : 0;
    if (actualSize !== BASIC_PITCH_CONTOUR_MODEL.bytes) {
      await FileSystem.deleteAsync(partUri, { idempotent: true }).catch(() => undefined);
      const errState = reduceModelPackState(state, {
        type: 'error',
        message: `Size mismatch (${actualSize} vs ${BASIC_PITCH_CONTOUR_MODEL.bytes} bytes).`,
      });
      onStateChange?.(errState);
      return errState;
    }

    const digest = await computeFileSha256Native(partUri);
    if (!isValidSha256Checksum(digest, BASIC_PITCH_CONTOUR_MODEL.sha256)) {
      await FileSystem.deleteAsync(partUri, { idempotent: true }).catch(() => undefined);
      const errState = reduceModelPackState(state, {
        type: 'error',
        message: 'SHA-256 checksum mismatch for nmp.onnx. File discarded.',
      });
      onStateChange?.(errState);
      return errState;
    }

    await FileSystem.deleteAsync(finalUri, { idempotent: true }).catch(() => undefined);
    await FileSystem.moveAsync({ from: partUri, to: finalUri });

    const meta: PersistedModelMeta = {
      filename: BASIC_PITCH_CONTOUR_MODEL.filename,
      bytes: actualSize,
      sha256: BASIC_PITCH_CONTOUR_MODEL.sha256,
      installedAt: Date.now(),
    };
    await AsyncStorage.setItem(BEND_META_KEY, JSON.stringify(meta));

    state = reduceModelPackState(state, {
      type: 'installed',
      bytesWritten: actualSize,
      sha256: BASIC_PITCH_CONTOUR_MODEL.sha256,
    });
    onStateChange?.(state);
    return state;
  } catch (err) {
    await FileSystem.deleteAsync(partUri, { idempotent: true }).catch(() => undefined);
    const errState = reduceModelPackState(state, {
      type: 'error',
      message: err instanceof Error ? err.message : 'Failed to download nmp.onnx.',
    });
    onStateChange?.(errState);
    return errState;
  }
}

export async function deleteBendModel(): Promise<ModelPackState> {
  if (Platform.OS !== 'web') {
    await FileSystem.deleteAsync(getBendModelUri(), { idempotent: true }).catch(() => undefined);
    await FileSystem.deleteAsync(getBendPartUri(), { idempotent: true }).catch(() => undefined);
  }
  await AsyncStorage.removeItem(BEND_META_KEY).catch(() => undefined);
  return { ...INITIAL_BEND_MODEL_STATE };
}

/* -------------------------------------------------------------------------- */
/*              Phase 3: Beat This! Small ONNX Pack (14.3 MiB, MIT)           */
/* -------------------------------------------------------------------------- */

function getBeatPackDir(): string {
  return `${getModelsDir()}${BEAT_SUBDIR}`;
}

export async function getBeatPackStatus(): Promise<ModelPackState> {
  if (Platform.OS === 'web') return { ...INITIAL_BEAT_PACK_STATE };

  try {
    const dir = getBeatPackDir();
    const rawMeta = await AsyncStorage.getItem(BEAT_PACK_META_KEY);
    if (!rawMeta) return { ...INITIAL_BEAT_PACK_STATE };
    const meta = JSON.parse(rawMeta) as PersistedBeatPackMeta;

    let totalBytes = 0;
    for (const spec of BEAT_THIS_MODEL_FILES) {
      const info = await FileSystem.getInfoAsync(`${dir}${spec.filename}`);
      const stored = meta.files?.[spec.filename];
      if (
        !info.exists ||
        typeof info.size !== 'number' ||
        info.size !== spec.bytes ||
        !stored ||
        !isValidSha256Checksum(stored.sha256, spec.sha256)
      ) {
        return { ...INITIAL_BEAT_PACK_STATE };
      }
      totalBytes += info.size;
    }

    return {
      status: 'installed',
      bytesWritten: totalBytes,
      totalBytes,
      progress: 1,
      sha256: meta.files[BEAT_THIS_MODEL_FILES[0].filename]?.sha256 ?? null,
      error: null,
    };
  } catch {
    return { ...INITIAL_BEAT_PACK_STATE };
  }
}

export async function getBeatPackLocalPaths(): Promise<{
  beatModelUri: string;
  logmelModelUri: string;
} | null> {
  const status = await getBeatPackStatus();
  if (status.status !== 'installed') return null;
  const dir = getBeatPackDir();
  return {
    beatModelUri: `${dir}beat_this_small0.onnx`,
    logmelModelUri: `${dir}logmel.onnx`,
  };
}

export async function downloadBeatPack(
  onStateChange?: (state: ModelPackState) => void,
): Promise<ModelPackState> {
  let state: ModelPackState = { ...INITIAL_BEAT_PACK_STATE };
  if (!isMuScriptorDownloadSupportedOnPlatform()) {
    const errState = reduceModelPackState(state, {
      type: 'error',
      message: 'Beat This! Small download requires the Android or iOS native app.',
    });
    onStateChange?.(errState);
    return errState;
  }

  beatDownloadCancelled = false;
  state = reduceModelPackState(state, {
    type: 'start_download',
    totalBytes: BEAT_THIS_PACK_BYTES,
  });
  onStateChange?.(state);

  const dir = getBeatPackDir();
  try {
    const dirInfo = await FileSystem.getInfoAsync(dir);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    }

    const fileMeta: Record<string, { bytes: number; sha256: string }> = {};
    let priorBytes = 0;

    for (const spec of BEAT_THIS_MODEL_FILES) {
      if (beatDownloadCancelled) {
        const cancelled = reduceModelPackState(state, { type: 'cancel' });
        onStateChange?.(cancelled);
        return cancelled;
      }

      const partUri = `${dir}${spec.filename}.part`;
      const finalUri = `${dir}${spec.filename}`;
      await FileSystem.deleteAsync(partUri, { idempotent: true }).catch(() => undefined);

      let lastEmit = 0;
      const resumable = FileSystem.createDownloadResumable(
        spec.url,
        partUri,
        {},
        (p) => {
          if (beatDownloadCancelled) return;
          const now = Date.now();
          if (now - lastEmit < 120 && p.totalBytesWritten < spec.bytes) return;
          lastEmit = now;
          state = reduceModelPackState(state, {
            type: 'progress',
            bytesWritten: priorBytes + p.totalBytesWritten,
            totalBytes: BEAT_THIS_PACK_BYTES,
          });
          onStateChange?.(state);
        },
      );
      activeBeatDownload = resumable;
      const res = await resumable.downloadAsync();
      activeBeatDownload = null;

      if (beatDownloadCancelled || !res || (res.status !== 200 && res.status !== 206)) {
        await FileSystem.deleteAsync(partUri, { idempotent: true }).catch(() => undefined);
        if (beatDownloadCancelled) {
          const cancelled = reduceModelPackState(state, { type: 'cancel' });
          onStateChange?.(cancelled);
          return cancelled;
        }
        const errState = reduceModelPackState(state, {
          type: 'error',
          message: `Beat This! download failed (HTTP ${res?.status ?? 'error'}).`,
        });
        onStateChange?.(errState);
        return errState;
      }

      state = reduceModelPackState(state, { type: 'start_verify' });
      onStateChange?.(state);

      const info = await FileSystem.getInfoAsync(partUri);
      const actualSize = info.exists && typeof info.size === 'number' ? info.size : 0;
      if (actualSize !== spec.bytes) {
        await FileSystem.deleteAsync(partUri, { idempotent: true }).catch(() => undefined);
        const errState = reduceModelPackState(state, {
          type: 'error',
          message: `Size mismatch for ${spec.filename} (${actualSize} vs ${spec.bytes}).`,
        });
        onStateChange?.(errState);
        return errState;
      }

      const digest = await computeFileSha256Native(partUri);
      if (!isValidSha256Checksum(digest, spec.sha256)) {
        await FileSystem.deleteAsync(partUri, { idempotent: true }).catch(() => undefined);
        const errState = reduceModelPackState(state, {
          type: 'error',
          message: `SHA-256 mismatch for ${spec.filename}. Partial file deleted.`,
        });
        onStateChange?.(errState);
        return errState;
      }

      await FileSystem.deleteAsync(finalUri, { idempotent: true }).catch(() => undefined);
      await FileSystem.moveAsync({ from: partUri, to: finalUri });
      fileMeta[spec.filename] = { bytes: actualSize, sha256: spec.sha256 };
      priorBytes += actualSize;
    }

    const persisted: PersistedBeatPackMeta = {
      files: fileMeta,
      installedAt: Date.now(),
    };
    await AsyncStorage.setItem(BEAT_PACK_META_KEY, JSON.stringify(persisted));

    state = reduceModelPackState(state, {
      type: 'installed',
      bytesWritten: priorBytes,
      sha256: BEAT_THIS_MODEL_FILES[0].sha256,
    });
    onStateChange?.(state);
    return state;
  } catch (err) {
    activeBeatDownload = null;
    if (beatDownloadCancelled) {
      const cancelled = reduceModelPackState(state, { type: 'cancel' });
      onStateChange?.(cancelled);
      return cancelled;
    }
    const errState = reduceModelPackState(state, {
      type: 'error',
      message: err instanceof Error ? err.message : 'Failed to download Beat This! Pack.',
    });
    onStateChange?.(errState);
    return errState;
  }
}

export async function cancelBeatPackDownload(): Promise<void> {
  beatDownloadCancelled = true;
  if (activeBeatDownload) {
    try {
      await activeBeatDownload.pauseAsync();
    } catch {
      // Ignore pause errors
    }
    activeBeatDownload = null;
  }
  const dir = getBeatPackDir();
  for (const spec of BEAT_THIS_MODEL_FILES) {
    await FileSystem.deleteAsync(`${dir}${spec.filename}.part`, { idempotent: true }).catch(
      () => undefined,
    );
  }
}

export async function deleteBeatPack(): Promise<ModelPackState> {
  await cancelBeatPackDownload();
  if (Platform.OS !== 'web') {
    await FileSystem.deleteAsync(getBeatPackDir(), { idempotent: true }).catch(() => undefined);
  }
  await AsyncStorage.removeItem(BEAT_PACK_META_KEY).catch(() => undefined);
  return { ...INITIAL_BEAT_PACK_STATE };
}

/* -------------------------------------------------------------------------- */
/*          Phase 3: Fretting-Transformer / Open-Fret Local ONNX Pack         */
/* -------------------------------------------------------------------------- */

function getFrettingPackDir(): string {
  return `${getModelsDir()}${FRETTING_SUBDIR}`;
}

export async function getFrettingPackStatus(): Promise<FrettingPackState> {
  if (Platform.OS === 'web') return { ...INITIAL_FRETTING_PACK_STATE };
  try {
    const dir = getFrettingPackDir();
    let totalBytes = 0;
    for (const name of FRETTING_REQUIRED_FILES) {
      const info = await FileSystem.getInfoAsync(`${dir}${name}`);
      if (!info.exists || typeof info.size !== 'number' || info.size <= 0) {
        return { ...INITIAL_FRETTING_PACK_STATE };
      }
      totalBytes += info.size;
    }
    return { status: 'installed', totalBytes, error: null };
  } catch {
    return { ...INITIAL_FRETTING_PACK_STATE };
  }
}

export async function getFrettingPackPaths(): Promise<{
  encoderUri: string;
  decoderUri: string;
  tokenizerUri: string;
} | null> {
  const status = await getFrettingPackStatus();
  if (status.status !== 'installed') return null;
  const dir = getFrettingPackDir();
  return {
    encoderUri: `${dir}fretting_t5_encoder.onnx`,
    decoderUri: `${dir}fretting_t5_decoder.onnx`,
    tokenizerUri: `${dir}tokenizer.json`,
  };
}

export async function importFrettingPackAssets(
  assets: ReadonlyArray<{ uri: string; name: string }>,
): Promise<FrettingPackState> {
  const check = validateFrettingPackFilenames(assets.map((a) => a.name));
  if (!check.valid) {
    return {
      status: 'error',
      totalBytes: 0,
      error: `Missing required file(s): ${check.missing.join(', ')}`,
    };
  }

  const dir = getFrettingPackDir();
  try {
    await FileSystem.deleteAsync(dir, { idempotent: true }).catch(() => undefined);
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });

    let totalBytes = 0;
    for (const reqName of FRETTING_REQUIRED_FILES) {
      const asset = assets.find((a) => a.name.trim().toLowerCase() === reqName.toLowerCase());
      if (!asset) {
        throw new Error(`Missing ${reqName}`);
      }
      const dest = `${dir}${reqName}`;
      await FileSystem.copyAsync({ from: asset.uri, to: dest });
      const info = await FileSystem.getInfoAsync(dest);
      if (info.exists && typeof info.size === 'number') {
        totalBytes += info.size;
      }
    }

    const meta: PersistedFrettingMeta = { totalBytes, installedAt: Date.now() };
    await AsyncStorage.setItem(FRETTING_PACK_META_KEY, JSON.stringify(meta));
    return { status: 'installed', totalBytes, error: null };
  } catch (err) {
    await FileSystem.deleteAsync(dir, { idempotent: true }).catch(() => undefined);
    return {
      status: 'error',
      totalBytes: 0,
      error: err instanceof Error ? err.message : 'Failed to import Fretting-Transformer files.',
    };
  }
}

export async function deleteFrettingPack(): Promise<FrettingPackState> {
  if (Platform.OS !== 'web') {
    await FileSystem.deleteAsync(getFrettingPackDir(), { idempotent: true }).catch(() => undefined);
  }
  await AsyncStorage.removeItem(FRETTING_PACK_META_KEY).catch(() => undefined);
  return { ...INITIAL_FRETTING_PACK_STATE };
}
