import { describe, expect, it } from 'vitest';
import type { MuScriptorRawNote } from '@vgtab/shared';
import {
  TRANSCRIBE_CHECKPOINT_VERSION,
  isCheckpointCompatible,
  mergeResumedNotes,
  parseTranscribeCheckpoint,
  type TranscribeResumeCheckpoint,
} from '../../mobile/src/lib/transcribeCheckpointHelpers';

describe('transcribeCheckpointHelpers', () => {
  it('merges resumed chunk notes with zero duplicates across boundary and preserves sort order', () => {
    const prior: MuScriptorRawNote[] = [
      { onsetSec: 0.5, offsetSec: 1.0, midiPitch: 64, program: 29, isDrum: false },
      { onsetSec: 4.8, offsetSec: 5.2, midiPitch: 67, program: 29, isDrum: false },
    ];
    const remaining: MuScriptorRawNote[] = [
      // Duplicate boundary note from overlap (within 1 ms)
      { onsetSec: 4.8002, offsetSec: 5.2001, midiPitch: 67, program: 29, isDrum: false },
      // New notes after chunk boundary
      { onsetSec: 5.5, offsetSec: 6.0, midiPitch: 69, program: 29, isDrum: false },
      { onsetSec: 0.5, offsetSec: 0.51, midiPitch: 36, program: 128, isDrum: true },
    ];

    const merged = mergeResumedNotes(prior, remaining);
    expect(merged.length).toBe(4);
    expect(merged.filter((n) => n.midiPitch === 67).length).toBe(1);
    // Ordered by onset, then non-drum before drum
    expect(merged[0].midiPitch).toBe(64);
    expect(merged[1].isDrum).toBe(true);
    expect(merged[2].midiPitch).toBe(67);
    expect(merged[3].midiPitch).toBe(69);
  });

  it('validates checkpoint compatibility strictly against uri, trim, tier, mode, and tuning', () => {
    const cp: TranscribeResumeCheckpoint = {
      version: TRANSCRIBE_CHECKPOINT_VERSION,
      audioUri: 'file:///cache/song.mp3',
      audioName: 'song.mp3',
      startSec: 10,
      endSec: 70,
      modelTier: 'medium',
      mode: 'full_band',
      tuningPresetId: 'standard',
      instrumentGroups: [],
      resumePoint: 'opaque-token-123',
      finalizedThroughSec: 25,
      progress: 0.42,
      chunkIndex: 5,
      chunkCount: 12,
      accumulatedNotes: [],
      updatedAt: 1700000000000,
    };

    expect(
      isCheckpointCompatible(cp, {
        audioUri: 'file:///cache/song.mp3',
        startSec: 10,
        endSec: 70,
        modelTier: 'medium',
        mode: 'full_band',
        tuningPresetId: 'standard',
      }),
    ).toBe(true);

    // Mismatched trim, model tier, or mode must reject resume
    expect(
      isCheckpointCompatible(cp, {
        audioUri: 'file:///cache/song.mp3',
        startSec: 12,
        endSec: 70,
        modelTier: 'medium',
        mode: 'full_band',
        tuningPresetId: 'standard',
      }),
    ).toBe(false);
    expect(
      isCheckpointCompatible(cp, {
        audioUri: 'file:///cache/song.mp3',
        startSec: 10,
        endSec: 70,
        modelTier: 'small',
        mode: 'full_band',
        tuningPresetId: 'standard',
      }),
    ).toBe(false);
    expect(
      isCheckpointCompatible(cp, {
        audioUri: 'file:///cache/song.mp3',
        startSec: 10,
        endSec: 70,
        modelTier: 'medium',
        mode: 'guitar_focus',
        tuningPresetId: 'standard',
      }),
    ).toBe(false);

    expect(parseTranscribeCheckpoint(JSON.stringify(cp))?.resumePoint).toBe('opaque-token-123');
    expect(parseTranscribeCheckpoint('{bad json')).toBeNull();
  });
});
