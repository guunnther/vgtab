export type SupportedTimeSignature = '4/4' | '3/4' | '5/4' | '6/8' | '7/8';

export type TuningPresetId =
  | 'standard'
  | 'drop_d'
  | 'eb_standard'
  | 'd_standard'
  | 'bass_4';

export interface TuningPreset {
  id: TuningPresetId;
  label: string;
  tuningLabel: string;
  /** Top-to-bottom open-string MIDI pitches (index 0 = highest string). */
  tuningMidi: readonly number[];
  /** Top-to-bottom alphaTex pitch names matching `tuningMidi`. */
  tuningNames: readonly string[];
  /** Top-to-bottom ASCII staff labels matching `tuningMidi`. */
  stringLabels: readonly string[];
  /** Default GM MIDI instrument program (25 = Steel Guitar, 33 = Electric Bass). */
  defaultProgram: number;
}

export const TUNING_PRESETS: readonly TuningPreset[] = [
  {
    id: 'standard',
    label: 'Standard',
    tuningLabel: 'Standard (E A D G B E)',
    tuningMidi: [64, 59, 55, 50, 45, 40],
    tuningNames: ['E4', 'B3', 'G3', 'D3', 'A2', 'E2'],
    stringLabels: ['e', 'B', 'G', 'D', 'A', 'E'],
    defaultProgram: 25,
  },
  {
    id: 'drop_d',
    label: 'Drop D',
    tuningLabel: 'Drop D (D A D G B E)',
    tuningMidi: [64, 59, 55, 50, 45, 38],
    tuningNames: ['E4', 'B3', 'G3', 'D3', 'A2', 'D2'],
    stringLabels: ['e', 'B', 'G', 'D', 'A', 'D'],
    defaultProgram: 25,
  },
  {
    id: 'eb_standard',
    label: 'Eb Standard',
    tuningLabel: 'Eb Standard (Eb Ab Db Gb Bb Eb)',
    tuningMidi: [63, 58, 54, 49, 44, 39],
    tuningNames: ['Eb4', 'Bb3', 'Gb3', 'Db3', 'Ab2', 'Eb2'],
    stringLabels: ['eb', 'Bb', 'Gb', 'Db', 'Ab', 'Eb'],
    defaultProgram: 25,
  },
  {
    id: 'd_standard',
    label: 'D Standard',
    tuningLabel: 'D Standard (D G C F A D)',
    tuningMidi: [62, 57, 53, 48, 43, 38],
    tuningNames: ['D4', 'A3', 'F3', 'C3', 'G2', 'D2'],
    stringLabels: ['d', 'A', 'F', 'C', 'G', 'D'],
    defaultProgram: 25,
  },
  {
    id: 'bass_4',
    label: '4-String Bass',
    tuningLabel: '4-String Bass (E A D G)',
    tuningMidi: [43, 38, 33, 28],
    tuningNames: ['G2', 'D2', 'A1', 'E1'],
    stringLabels: ['G', 'D', 'A', 'E'],
    defaultProgram: 33,
  },
] as const;

export function getTuningPreset(id: TuningPresetId): TuningPreset {
  return TUNING_PRESETS.find((p) => p.id === id) ?? TUNING_PRESETS[0];
}

export interface BasicPitchPosteriorgrams {
  /** Row-major [numFrames, 88] note activations (MIDI 21..108). */
  note: Float32Array;
  /** Row-major [numFrames, 88] onset activations (MIDI 21..108). */
  onset: Float32Array;
  /** Row-major [numFrames, 264] pitch contour activations (3 bins/semitone). */
  contour: Float32Array;
  numFrames: number;
  durationSec: number;
}

export interface NeuralBeatData {
  /** Sorted beat timestamps in seconds. */
  beatTimesSec: number[];
  /** Sorted downbeat (bar 1) timestamps in seconds. */
  downbeatTimesSec: number[];
}

export interface TempoGridBar {
  barIndex: number;
  startSec: number;
  endSec: number;
  /** Sorted beat timestamps belonging to this bar (beat 0 == startSec). */
  beatTimesSec: number[];
  bpm: number;
  timeSignature: SupportedTimeSignature;
  beatsPerBar: number;
  sixteenthsPerBar: number;
}

export interface TranscribedNote {
  midi: number;
  startSec: number;
  endSec: number;
  amplitude: number;
  /** Bend height in quarter-tones (2 = half step, 4 = whole step). */
  bendQuarterTones?: number;
  /** True when the bent pitch returns downward after peaking. */
  bendRelease?: boolean;
  /** True when cyclical pitch oscillation (vibrato) is detected without a sustained bend. */
  vibrato?: boolean;
  /** Peak centered contour deviation in contour bins (3 bins = 1 semitone). */
  bendPeakBins?: number;
}

export interface NoteDecodeOptions {
  onsetThreshold?: number;
  frameThreshold?: number;
  minNoteDurationSec?: number;
  inferOnsets?: boolean;
  melodiaTrick?: boolean;
  /** Contour bin centering offset (default -1 to fix Basic Pitch's +33.3 cent sharp bias). */
  bendOffset?: number;
  /** Minimum contour rise (in bins) to emit a guitar bend (default 1.5). */
  bendThresholdBins?: number;
  /** Top-to-bottom open string MIDI pitches used for dynamic range filtering. */
  tuningMidi?: readonly number[];
  /** Capo fret offset (0..12). */
  capo?: number;
  /** Highest fret available on the instrument (default 22). */
  maxFret?: number;
  /** Override minimum MIDI pitch directly (defaults to tuning + capo). */
  minMidi?: number;
  /** Override maximum MIDI pitch directly (defaults to max(tuning) + maxFret). */
  maxMidi?: number;
}

export interface TempoGrid {
  bpm: number;
  timeSignature: SupportedTimeSignature;
  beatsPerBar: number;
  sixteenthsPerBar: number;
  downbeatOffsetSec: number;
  sixteenthDurationSec: number;
  source?: 'autocorrelation' | 'neural';
  /** Per-bar variable-tempo / mixed-meter grid when built from neural beat/downbeat data. */
  bars?: TempoGridBar[];
  /** Deduplicated consecutive meter transitions (e.g. ['4/4', '7/8', '3/4']). */
  meterSequence?: SupportedTimeSignature[];
}

export interface BeatTrackOptions {
  bpmOverride?: number;
  timeSignature?: SupportedTimeSignature;
  minBpm?: number;
  maxBpm?: number;
  priorBpm?: number;
  /** Optional neural beat/downbeat times (Phase 3 Beat This! small). */
  neuralBeats?: NeuralBeatData;
}

export type QuantizedDurationDenom = 1 | 2 | 4 | 8 | 16;

export interface QuantizedNoteEvent {
  midi: number;
  amplitude: number;
  bendQuarterTones?: number;
  bendRelease?: boolean;
  vibrato?: boolean;
}

export interface QuantizedNoteSlice {
  barIndex: number;
  offsetInBarSixteenths: number;
  durationSixteenths: number;
  durationDenom: QuantizedDurationDenom;
  dotted: boolean;
  isRest: boolean;
  notes: QuantizedNoteEvent[];
  /** Optional per-bar time signature override (used by Phase 3 neural meter detection). */
  timeSignature?: SupportedTimeSignature;
  /** Optional local bar tempo (quarter-note BPM) for rubato / tempo changes. */
  barBpm?: number;
  /** Optional bar length in 1/16th-note units (e.g. 16 for 4/4, 14 for 7/8, 20 for 5/4). */
  barSixteenths?: number;
}

export interface FingeringConfig {
  tuningMidi: readonly number[];
  capo: number;
  maxFret?: number;
  beamWidth?: number;
}

export interface FrettedNote {
  /** 0-based index into `tuningMidi` (0 = highest string). */
  stringIndex: number;
  /** 1-based alphaTab string number (1 = highest string). */
  alphaString: number;
  fret: number;
  midi: number;
  bendQuarterTones?: number;
  bendRelease?: boolean;
  vibrato?: boolean;
}

export interface FrettedSlice {
  barIndex: number;
  offsetInBarSixteenths: number;
  durationSixteenths: number;
  durationDenom: QuantizedDurationDenom;
  dotted: boolean;
  isRest: boolean;
  notes: FrettedNote[];
  /** Active hand position fret (carried across open-string and rest slices). */
  anchorFret: number;
  timeSignature?: SupportedTimeSignature;
  barBpm?: number;
  barSixteenths?: number;
}

/**
 * Pluggable guitar fingering solver interface so Phase 3 can swap in a neural
 * Fretting-Transformer solver with zero changes to upstream/downstream stages.
 */
export interface TabFingeringSolver {
  readonly name: string;
  solve(
    slices: QuantizedNoteSlice[],
    config: { tuningMidi: number[]; capo: number; maxFret?: number },
  ): Promise<FrettedSlice[]> | FrettedSlice[];
}

export interface AlphaTexEmitOptions {
  title?: string;
  tuningMidi: readonly number[];
  tuningNames?: readonly string[];
  stringLabels?: readonly string[];
  capo?: number;
  /** GM MIDI program number (defaults to 25 for 6+ strings, 33 for 4-string bass). */
  program?: number;
  barsPerLine?: number;
  /** Minimum BPM delta required to emit a mid-song `\tempo` change (default 3). */
  tempoChangeThresholdBpm?: number;
}

/* -------------------------------------------------------------------------- */
/*                  MuScriptor Phase 1 Types & Multi-Track                    */
/* -------------------------------------------------------------------------- */

export type MuScriptorModelTier = 'medium' | 'small';

export type MuScriptorMode = 'guitar_focus' | 'full_band';

export type MuScriptorInstrumentGroupName =
  | 'acoustic_piano'
  | 'electric_piano'
  | 'chromatic_percussion'
  | 'organ'
  | 'acoustic_guitar'
  | 'clean_electric_guitar'
  | 'distorted_electric_guitar'
  | 'acoustic_bass'
  | 'electric_bass'
  | 'violin'
  | 'viola'
  | 'cello'
  | 'contrabass'
  | 'orchestral_harp'
  | 'timpani'
  | 'string_ensemble'
  | 'synth_strings'
  | 'voice'
  | 'orchestra_hit'
  | 'trumpet'
  | 'trombone'
  | 'tuba'
  | 'french_horn'
  | 'brass_section'
  | 'soprano_and_alto_sax'
  | 'tenor_sax'
  | 'baritone_sax'
  | 'oboe'
  | 'english_horn'
  | 'bassoon'
  | 'clarinet'
  | 'flutes'
  | 'synth_lead'
  | 'synth_pad'
  | 'drums';

/** Raw note event emitted by `DamRsn/muscriptor.cpp` (`msl::Note`). */
export interface MuScriptorRawNote {
  onsetSec: number;
  offsetSec: number;
  midiPitch: number;
  /** GM program number, or `128` for drum hits (`96` is also routed to drums). */
  program: number;
  isDrum: boolean;
}

export type MuScriptorInstrumentTrackId = 'guitar' | 'bass' | 'keys' | 'drums' | 'other';

export interface GroupedInstrumentTrack {
  id: MuScriptorInstrumentTrackId;
  name: string;
  shortName: string;
  /** Representative GM MIDI program for playback (`0` for percussion track). */
  program: number;
  isDrum: boolean;
  notes: TranscribedNote[];
}

export interface QuantizedDrumSlice {
  barIndex: number;
  offsetInBarSixteenths: number;
  durationSixteenths: number;
  durationDenom: QuantizedDurationDenom;
  dotted: boolean;
  isRest: boolean;
  /** GM MIDI percussion note numbers sounding simultaneously on this step. */
  hits: number[];
  timeSignature?: SupportedTimeSignature;
  barBpm?: number;
  barSixteenths?: number;
}

export interface MultiTrackAlphaTexTrack {
  id: MuScriptorInstrumentTrackId;
  name: string;
  shortName: string;
  program: number;
  kind: 'tab' | 'pitched' | 'drums';
  tuningMidi?: readonly number[];
  tuningNames?: readonly string[];
  capo?: number;
  frettedSlices?: readonly FrettedSlice[];
  pitchedSlices?: readonly QuantizedNoteSlice[];
  drumSlices?: readonly QuantizedDrumSlice[];
}

export interface PitchContourData {
  /** Row-major `[numFrames * 264]` Basic Pitch contour activations (3 bins/semitone). */
  contour: Float32Array;
  numFrames: number;
  durationSec: number;
}

export interface BendEnrichOptions {
  /** Contour bin centering offset (default -1 to fix Basic Pitch's +33.3 cent sharp bias). */
  bendOffset?: number;
  /** Half-window search range around target MIDI pitch in semitones (default 6). */
  searchSemitones?: number;
  /** Minimum contour activation required to trust a frame peak (default 0.15). */
  minActivation?: number;
  /** Sustained rise in contour bins required to emit a bend (default 1.5 = 50 cents). */
  bendThresholdBins?: number;
  /** Return threshold in bins below which tail frames count as a bend-release (default 0.75). */
  releaseReturnBins?: number;
  /** Minimum directional reversals required for vibrato detection (default 2). */
  vibratoMinReversals?: number;
  /** Minimum peak-to-peak swing in contour bins for a vibrato reversal (default 0.8). */
  vibratoSwingBins?: number;
}
