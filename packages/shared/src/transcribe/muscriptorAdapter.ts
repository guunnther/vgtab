import type {
  GroupedInstrumentTrack,
  MuScriptorInstrumentGroupName,
  MuScriptorInstrumentTrackId,
  MuScriptorMode,
  MuScriptorRawNote,
  TranscribedNote,
  TuningPresetId,
} from './types';

/** Default fallback note amplitude because MuScriptor does not predict MIDI velocity. */
const DEFAULT_MUSCRIPTOR_AMPLITUDE = 0.85;
/** Minimum duration enforced on malformed notes (matches `msl::MINIMUM_NOTE_DURATION_SECONDS`). */
const MIN_NOTE_DURATION_SEC = 0.01;
/** Adjacent same-pitch gap below which overlapping/touching duplicates are merged. */
const MERGE_OVERLAP_TOLERANCE_SEC = 0.015;
/** Default highest fret used when filtering playable guitar/bass ranges. */
const DEFAULT_MAX_FRET = 22;

/**
 * Representative GM MIDI program -> MT3_FULL_PLUS track bucket, mirroring
 * `DamRsn/muscriptor.cpp`'s `cpp/src/instrument_groups.inc`.
 */
const GUITAR_PROGRAMS = new Set([24, 25, 26, 27, 28, 29, 30, 31]);
const BASS_PROGRAMS = new Set([32, 33, 34, 35, 36, 37, 38, 39]);
const KEYS_PROGRAMS = new Set([
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
  16, 17, 18, 19, 20, 21, 22, 23,
  80, 81, 82, 83, 84, 85, 86, 87,
  88, 89, 90, 91, 92, 93, 94, 95,
]);

export const MUSCRIPTOR_DRUM_PROGRAM = 128;

export interface GroupMuScriptorOptions {
  /** Top-to-bottom open string MIDI pitches for Guitar track range filtering. */
  tuningMidi?: readonly number[];
  /** Capo offset (0..12) applied to Guitar track minimum pitch. */
  capo?: number;
  /** Highest fret available on Guitar/Bass (default 22). */
  maxFret?: number;
  /** Optional explicit tuning MIDI pitches for Bass track filtering. */
  bassTuningMidi?: readonly number[];
  /** When true, fold `other` melodic tracks into `keys` instead of emitting a 5th track. */
  foldOtherIntoKeys?: boolean;
  /** When true, drop tracks outside playable guitar/bass range instead of keeping raw notes. */
  filterPlayableRange?: boolean;
}

const DEFAULT_BASS_TUNING_MIDI: readonly number[] = [43, 38, 33, 28];

/** Classify a `MuScriptorRawNote` into one of VGTab's symbolic instrument track buckets. */
export function classifyMuScriptorTrack(note: MuScriptorRawNote): MuScriptorInstrumentTrackId {
  // Match `msl::instrumentGroupFor`: program 96 and DRUM_PROGRAM (128) route to Drums.
  if (note.isDrum || note.program === MUSCRIPTOR_DRUM_PROGRAM || note.program === 96) {
    return 'drums';
  }
  if (GUITAR_PROGRAMS.has(note.program)) return 'guitar';
  if (BASS_PROGRAMS.has(note.program)) return 'bass';
  if (KEYS_PROGRAMS.has(note.program)) return 'keys';
  return 'other';
}

/**
 * Compute playable MIDI bounds `[minMidi, maxMidi]` derived from open-string
 * tuning, capo, and max fret.
 */
export function computePlayableMidiBounds(
  tuningMidi: readonly number[],
  capo: number = 0,
  maxFret: number = DEFAULT_MAX_FRET,
): { minMidi: number; maxMidi: number } {
  const safeCapo = Math.max(0, Math.min(12, Math.round(capo)));
  const safeMaxFret = Math.max(12, Math.min(24, Math.round(maxFret)));
  const minOpen = Math.min(...tuningMidi);
  const maxOpen = Math.max(...tuningMidi);
  return {
    minMidi: minOpen + safeCapo,
    maxMidi: maxOpen + safeMaxFret,
  };
}

/**
 * Deduplicate overlapping same-pitch notes within a single track:
 * - Identical or nearly identical onsets (`<= 0.015s` apart) keep the longer offset.
 * - Re-articulated overlaps trim the earlier note's offset to the next onset (min 10 ms).
 */
export function deduplicateOverlappingNotes(
  notes: readonly TranscribedNote[],
  toleranceSec: number = MERGE_OVERLAP_TOLERANCE_SEC,
): TranscribedNote[] {
  if (notes.length <= 1) return notes.map((n) => ({ ...n }));

  const sorted = [...notes].sort(
    (a, b) => a.midi - b.midi || a.startSec - b.startSec || a.endSec - b.endSec,
  );

  const out: TranscribedNote[] = [];
  for (const note of sorted) {
    const prev = out.length > 0 ? out[out.length - 1] : null;
    if (!prev || prev.midi !== note.midi) {
      out.push({ ...note });
      continue;
    }

    if (note.startSec - prev.startSec <= toleranceSec) {
      prev.endSec = Math.max(prev.endSec, note.endSec);
      prev.amplitude = Math.max(prev.amplitude, note.amplitude);
      continue;
    }

    if (prev.endSec > note.startSec) {
      prev.endSec = Math.max(prev.startSec + MIN_NOTE_DURATION_SEC, note.startSec);
    }
    out.push({ ...note });
  }

  out.sort((a, b) => a.startSec - b.startSec || a.midi - b.midi);
  return out;
}

function pickRepresentativeProgram(
  rawPrograms: readonly number[],
  fallback: number,
): number {
  if (rawPrograms.length === 0) return fallback;
  const counts = new Map<number, number>();
  for (const p of rawPrograms) {
    if (p >= 0 && p <= 127) counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  if (counts.size === 0) return fallback;
  let bestProg = fallback;
  let bestCount = -1;
  for (const [prog, count] of counts) {
    if (count > bestCount) {
      bestProg = prog;
      bestCount = count;
    }
  }
  return bestProg;
}

const TRACK_META: Record<
  MuScriptorInstrumentTrackId,
  { name: string; shortName: string; defaultProgram: number; isDrum: boolean }
> = {
  guitar: { name: 'Guitar', shortName: 'Gtr', defaultProgram: 25, isDrum: false },
  bass: { name: 'Bass', shortName: 'Bs', defaultProgram: 33, isDrum: false },
  keys: { name: 'Keys / Synth', shortName: 'Keys', defaultProgram: 0, isDrum: false },
  drums: { name: 'Drums', shortName: 'Drm', defaultProgram: 0, isDrum: true },
  other: { name: 'Other', shortName: 'Oth', defaultProgram: 48, isDrum: false },
};

const TRACK_ORDER: readonly MuScriptorInstrumentTrackId[] = [
  'guitar',
  'bass',
  'keys',
  'other',
  'drums',
];

/**
 * Group `DamRsn/muscriptor.cpp` raw note events into clean VGTab tracks
 * (`guitar`, `bass`, `keys`, `other`, `drums`), deduplicate same-pitch overlaps,
 * and filter Guitar / Bass tracks to playable MIDI bounds derived from tuning + capo.
 */
export function groupMuScriptorNotes(
  rawNotes: readonly MuScriptorRawNote[],
  options: GroupMuScriptorOptions = {},
): GroupedInstrumentTrack[] {
  const buckets = new Map<
    MuScriptorInstrumentTrackId,
    { notes: TranscribedNote[]; programs: number[] }
  >();
  const foldOther = options.foldOtherIntoKeys ?? false;
  const shouldFilter = options.filterPlayableRange ?? true;

  for (const raw of rawNotes) {
    if (!Number.isFinite(raw.onsetSec) || !Number.isFinite(raw.midiPitch)) continue;
    const startSec = Math.max(0, raw.onsetSec);
    const rawEnd = Number.isFinite(raw.offsetSec) ? raw.offsetSec : startSec + MIN_NOTE_DURATION_SEC;
    const endSec = Math.max(startSec + MIN_NOTE_DURATION_SEC, rawEnd);
    const midi = Math.max(0, Math.min(127, Math.round(raw.midiPitch)));

    let trackId = classifyMuScriptorTrack(raw);
    if (foldOther && trackId === 'other') {
      trackId = 'keys';
    }

    let bucket = buckets.get(trackId);
    if (!bucket) {
      bucket = { notes: [], programs: [] };
      buckets.set(trackId, bucket);
    }

    bucket.notes.push({
      midi,
      startSec,
      endSec,
      amplitude: DEFAULT_MUSCRIPTOR_AMPLITUDE,
    });
    if (trackId !== 'drums' && raw.program >= 0 && raw.program <= 127) {
      bucket.programs.push(Math.round(raw.program));
    }
  }

  const guitarBounds =
    shouldFilter && options.tuningMidi && options.tuningMidi.length > 0
      ? computePlayableMidiBounds(options.tuningMidi, options.capo ?? 0, options.maxFret)
      : null;

  const bassBounds = shouldFilter
    ? computePlayableMidiBounds(
        options.bassTuningMidi && options.bassTuningMidi.length > 0
          ? options.bassTuningMidi
          : DEFAULT_BASS_TUNING_MIDI,
        0,
        options.maxFret,
      )
    : null;

  const tracks: GroupedInstrumentTrack[] = [];
  for (const id of TRACK_ORDER) {
    const bucket = buckets.get(id);
    if (!bucket || bucket.notes.length === 0) continue;

    let notes = deduplicateOverlappingNotes(bucket.notes);

    if (id === 'guitar' && guitarBounds) {
      notes = notes.filter(
        (n) => n.midi >= guitarBounds.minMidi && n.midi <= guitarBounds.maxMidi,
      );
    } else if (id === 'bass' && bassBounds) {
      notes = notes.filter(
        (n) => n.midi >= bassBounds.minMidi && n.midi <= bassBounds.maxMidi,
      );
    }

    if (notes.length === 0) continue;

    const meta = TRACK_META[id];
    tracks.push({
      id,
      name: meta.name,
      shortName: meta.shortName,
      program: meta.isDrum ? 0 : pickRepresentativeProgram(bucket.programs, meta.defaultProgram),
      isDrum: meta.isDrum,
      notes,
    });
  }

  return tracks;
}

/**
 * Combine notes across tracks to feed a unified onset-envelope BPM/phase tracker.
 * Prefers non-drum tracks when available so pitched harmony guides tempo cleanly,
 * falling back to all tracks (including drums) for pure percussion clips.
 */
export function mergeNotesForBeatTracking(
  tracks: readonly GroupedInstrumentTrack[],
): TranscribedNote[] {
  const melodic = tracks.filter((t) => !t.isDrum).flatMap((t) => t.notes);
  if (melodic.length >= 2) {
    return melodic.sort((a, b) => a.startSec - b.startSec || a.midi - b.midi);
  }
  return tracks
    .flatMap((t) => t.notes)
    .sort((a, b) => a.startSec - b.startSec || a.midi - b.midi);
}

/**
 * Map VGTab's UI mode & tuning preset to exact `DamRsn/muscriptor.cpp`
 * `InstrumentGroup` names for native conditioning prefix + token masking.
 * Empty array selects the unconditional full-band path.
 */
export function getMuScriptorInstrumentGroupsForMode(
  mode: MuScriptorMode,
  tuningPresetId: TuningPresetId,
): MuScriptorInstrumentGroupName[] {
  if (mode === 'full_band') return [];
  if (tuningPresetId === 'bass_4') {
    return ['acoustic_bass', 'electric_bass'];
  }
  return ['acoustic_guitar', 'clean_electric_guitar', 'distorted_electric_guitar'];
}
