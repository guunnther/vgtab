/**
 * Pure-TS checkpoint matching and resume-boundary note merging helpers.
 * Free of React Native / Expo imports so Vitest can test them directly.
 */
import type {
  MuScriptorInstrumentGroupName,
  MuScriptorMode,
  MuScriptorRawNote,
  TuningPresetId,
} from '@vgtab/shared';
import type { MuScriptorTier } from './modelManagerHelpers';

export const TRANSCRIBE_CHECKPOINT_VERSION = 1;

export interface TranscribeResumeCheckpoint {
  version: typeof TRANSCRIBE_CHECKPOINT_VERSION;
  audioUri: string;
  audioName: string;
  startSec: number;
  endSec?: number;
  modelTier: MuScriptorTier;
  mode: MuScriptorMode;
  tuningPresetId: TuningPresetId;
  instrumentGroups: MuScriptorInstrumentGroupName[];
  resumePoint: string;
  finalizedThroughSec: number;
  progress: number;
  chunkIndex: number;
  chunkCount: number;
  accumulatedNotes: MuScriptorRawNote[];
  updatedAt: number;
}

export interface CheckpointMatchQuery {
  audioUri: string;
  startSec: number;
  endSec?: number;
  modelTier: MuScriptorTier;
  mode: MuScriptorMode;
  tuningPresetId: TuningPresetId;
}

function noteIdentityKey(n: MuScriptorRawNote): string {
  // 1 ms buckets cleanly reject accidental duplicates across resume boundaries
  // while preserving distinct fast re-articulated hits and different instruments.
  const onsetMs = Math.round(n.onsetSec * 1000);
  const offsetMs = Math.round(n.offsetSec * 1000);
  return `${n.isDrum ? 1 : 0}:${n.program}:${n.midiPitch}:${onsetMs}:${offsetMs}`;
}

/**
 * Merge finalized notes accumulated before a checkpoint with notes returned
 * by a resumed `muscriptor.cpp` run, guaranteeing zero duplicates across the
 * resume boundary and canonical sort order matching `msl::Transcriber`.
 */
export function mergeResumedNotes(
  priorNotes: readonly MuScriptorRawNote[],
  remainingNotes: readonly MuScriptorRawNote[],
): MuScriptorRawNote[] {
  const seen = new Set<string>();
  const out: MuScriptorRawNote[] = [];

  for (const n of priorNotes) {
    const key = noteIdentityKey(n);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...n });
  }
  for (const n of remainingNotes) {
    const key = noteIdentityKey(n);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...n });
  }

  out.sort(
    (a, b) =>
      a.onsetSec - b.onsetSec ||
      Number(a.isDrum) - Number(b.isDrum) ||
      a.program - b.program ||
      a.midiPitch - b.midiPitch ||
      a.offsetSec - b.offsetSec,
  );
  return out;
}

export function isCheckpointCompatible(
  cp: TranscribeResumeCheckpoint | null | undefined,
  query: CheckpointMatchQuery,
): cp is TranscribeResumeCheckpoint {
  if (!cp || cp.version !== TRANSCRIBE_CHECKPOINT_VERSION) return false;
  if (!cp.resumePoint || cp.resumePoint.trim().length === 0) return false;
  if (cp.audioUri !== query.audioUri) return false;
  if (Math.abs(cp.startSec - query.startSec) > 0.01) return false;
  const cpEnd = cp.endSec ?? null;
  const qEnd = query.endSec ?? null;
  if (cpEnd !== qEnd && (cpEnd === null || qEnd === null || Math.abs(cpEnd - qEnd) > 0.01)) {
    return false;
  }
  if (cp.modelTier !== query.modelTier) return false;
  if (cp.mode !== query.mode) return false;
  if (cp.tuningPresetId !== query.tuningPresetId) return false;
  return true;
}

export function parseTranscribeCheckpoint(rawJson: string | null | undefined): TranscribeResumeCheckpoint | null {
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson) as Partial<TranscribeResumeCheckpoint>;
    if (
      parsed.version !== TRANSCRIBE_CHECKPOINT_VERSION ||
      typeof parsed.audioUri !== 'string' ||
      typeof parsed.resumePoint !== 'string' ||
      parsed.resumePoint.length === 0 ||
      !Array.isArray(parsed.accumulatedNotes)
    ) {
      return null;
    }
    return parsed as TranscribeResumeCheckpoint;
  } catch {
    return null;
  }
}
