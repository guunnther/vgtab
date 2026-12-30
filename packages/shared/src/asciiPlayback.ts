import { parseAsciiTab } from './asciiParser';
import type { StaffBlock } from './types';

export type PlaybackFeel = 'half' | 'normal' | 'double';

export type ToneProfileId =
  | 'acoustic-room'
  | 'clean-amp'
  | 'overdrive-cab'
  | 'lead-gain'
  | 'bass-amp'
  | 'bypass';

export interface ToneProfileOption {
  id: ToneProfileId;
  label: string;
}

export const TONE_PROFILE_OPTIONS: readonly ToneProfileOption[] = [
  { id: 'acoustic-room', label: 'Room' },
  { id: 'clean-amp', label: 'Clean Amp' },
  { id: 'overdrive-cab', label: 'Overdrive' },
  { id: 'lead-gain', label: 'Lead' },
  { id: 'bass-amp', label: 'Bass Amp' },
  { id: 'bypass', label: 'Dry' },
] as const;

export interface GuitarVoiceOption {
  id:
    | 'steel'
    | 'nylon'
    | 'clean'
    | 'jazz'
    | 'overdrive'
    | 'lead'
    | 'bass-finger'
    | 'bass-pick';
  label: string;
  program: number;
  defaultTone: ToneProfileId;
}

export const GUITAR_VOICES: readonly GuitarVoiceOption[] = [
  { id: 'steel', label: 'Steel', program: 25, defaultTone: 'acoustic-room' },
  { id: 'nylon', label: 'Nylon', program: 24, defaultTone: 'acoustic-room' },
  { id: 'clean', label: 'Clean', program: 27, defaultTone: 'clean-amp' },
  { id: 'jazz', label: 'Jazz', program: 26, defaultTone: 'clean-amp' },
  { id: 'overdrive', label: 'Overdrive', program: 29, defaultTone: 'overdrive-cab' },
  { id: 'lead', label: 'Lead', program: 30, defaultTone: 'lead-gain' },
  { id: 'bass-finger', label: 'Bass', program: 33, defaultTone: 'bass-amp' },
  { id: 'bass-pick', label: 'Pick Bass', program: 34, defaultTone: 'bass-amp' },
] as const;

/**
 * Upgrade persisted legacy voice IDs (e.g. `'bass'` -> `'bass-finger'`) so
 * existing user preferences keep working across the expanded voice catalog.
 */
export function normalizeGuitarVoiceId(raw?: string | null): GuitarVoiceOption['id'] {
  if (raw === 'bass') return 'bass-finger';
  const match = GUITAR_VOICES.find((v) => v.id === raw);
  return match ? match.id : 'steel';
}

/**
 * Choose a safe default DSP tone profile for a Guitar Pro / alphaTab score.
 * Multi-track and percussion scores always default to `'acoustic-room'` so
 * drums and bass never run through overdrive or guitar cabinet clipping.
 */
export function autoToneProfileForScore(
  tracks: ReadonlyArray<{ isPercussion: boolean; program: number }>,
): ToneProfileId {
  if (tracks.length === 0) return 'acoustic-room';
  if (tracks.length > 1 || tracks.some((t) => t.isPercussion)) {
    return 'acoustic-room';
  }
  const program = tracks[0].program;
  if (program === 29) return 'overdrive-cab';
  if (program === 30) return 'lead-gain';
  if (program >= 32 && program <= 39) return 'bass-amp';
  if (program >= 26 && program <= 28) return 'clean-amp';
  return 'acoustic-room';
}

export type PlaybackTechnique =
  | 'normal'
  | 'hammer'
  | 'pull'
  | 'slide'
  | 'tap'
  | 'bend'
  | 'bend_release'
  | 'harmonic'
  | 'pinch_harmonic'
  | 'dead'
  | 'vibrato'
  | 'ghost';

export interface PlaybackNote {
  /** 0-based index into staff.strings (0 = top/highest string e.g. high e) */
  stringIndex: number;
  /** 1-based alphaTab string number (1 = highest string, 6 = lowest E) */
  alphaString: number;
  fret: number;
  technique: PlaybackTechnique;
  /** Quarter-tones for bend/release targets (e.g. whole step = 4, half step = 2) */
  bendValue?: number;
  /** True when palm-muted (from `PM---|` annotation row above staff) */
  palmMute?: boolean;
  /** True when allowed to ring (from `L` / `let ring---|` marker) */
  letRing?: boolean;
}

export type DynamicLevel = 'p' | 'mp' | 'mf' | 'f' | 'ff';

export interface PlaybackEvent {
  columnIndex: number;
  /** Quantized alphaTex duration denominator: 1, 2, 4, 8, 16, or 32 */
  durationDenom: 1 | 2 | 4 | 8 | 16 | 32;
  /** True when event is a dotted duration (e.g. :4 r{d} = 3 eighth notes) */
  dotted?: boolean;
  /** Duration in exact 1/16th-note units (1..16) */
  sixteenthUnits?: number;
  /** True when event is a rest (leading dash gap before first note in a bar) */
  isRest: boolean;
  notes: PlaybackNote[];
  /** Humanized beat-level brush/strum effect emitted on chords (`bd` down, `bu` up) */
  brush?: { direction: 'bd' | 'bu'; durationTicks: number };
  /** Humanized beat-level dynamic marking (`dy p|mp|mf|f|ff`) */
  dynamic?: DynamicLevel;
}

export interface PlaybackMeasure {
  staffIndex: number;
  measureIndex: number;
  width: number;
  events: PlaybackEvent[];
}

export interface PlaybackMetadata {
  bpm: number;
  capo: number;
  tuning: string[];
}

export interface BarCursorAnchor {
  /** Normalized progress within the bar (0..1) */
  progress: number;
  /** Exact character column in the original measure */
  col: number;
}

export interface BarStaffMapping {
  staffIndex: number;
  measureIndex: number;
  /** Inclusive start column within the original measure */
  startCol: number;
  /** Exclusive end column within the original measure */
  endCol: number;
  /** Exact event-synced tick-to-column anchors preventing jumps across blank space */
  anchors: BarCursorAnchor[];
  /** Cumulative start time in milliseconds from score start at the compiled BPM */
  startMs: number;
  /** Bar duration in milliseconds at the compiled BPM */
  durationMs: number;
}

export interface CompiledAsciiPlayback {
  alphaTex: string | null;
  measures: PlaybackMeasure[];
  /** Maps alphaTex 0-based bar index -> { staffIndex, measureIndex, startCol, endCol } */
  barToStaffMap: BarStaffMapping[];
  totalBars: number;
  detectedBpm: number;
  detectedCapo: number;
  tuning: string[];
  estimatedDurationSec: number;
}

export interface CompileAsciiOptions {
  title?: string;
  tuningHint?: string;
  bpmOverride?: number;
  program?: number;
  feel?: PlaybackFeel;
  /** Adds subtle chord strum spread, beat-accent dynamics, and cross-string arpeggio sustain (default `true`). */
  humanize?: boolean;
}

const STANDARD_6_TUNING = ['E4', 'B3', 'G3', 'D3', 'A2', 'E2'];
const DROP_D_TUNING = ['E4', 'B3', 'G3', 'D3', 'A2', 'D2'];
const HALF_STEP_DOWN_TUNING = ['Eb4', 'Bb3', 'Gb3', 'Db3', 'Ab2', 'Eb2'];
const D_STANDARD_TUNING = ['D4', 'A3', 'F3', 'C3', 'G2', 'D2'];
const STANDARD_4_BASS_TUNING = ['G2', 'D2', 'A1', 'E1'];
const STANDARD_4_MANDOLIN_TUNING = ['E5', 'A4', 'D4', 'G3'];
const STANDARD_4_UKULELE_TUNING = ['A4', 'E4', 'C4', 'G4'];
const STANDARD_5_BASS_TUNING = ['G2', 'D2', 'A1', 'E1', 'B0'];
const STANDARD_7_TUNING = ['E4', 'B3', 'G3', 'D3', 'A2', 'E2', 'B1'];
const STANDARD_8_TUNING = ['E4', 'B3', 'G3', 'D3', 'A2', 'E2', 'B1', 'F#1'];

/**
 * Extract BPM tempo, capo fret, and guitar tuning from ASCII tab headers.
 */
export function extractPlaybackMetadata(
  rawContent: string,
  tuningHint?: string,
  stringCount = 6,
): PlaybackMetadata {
  const combinedHeader = `${tuningHint ?? ''}\n${rawContent.slice(0, 1200)}`;

  // 1. Tempo / BPM
  let bpm = 110;
  const tempoMatch =
    combinedHeader.match(/(?:tempo|bpm)\s*[:=≈~]?\s*(\d{2,3})/i) ??
    combinedHeader.match(/(\d{2,3})\s*bpm\b/i);
  if (tempoMatch) {
    const parsed = Number(tempoMatch[1]);
    if (Number.isFinite(parsed) && parsed >= 40 && parsed <= 240) {
      bpm = parsed;
    }
  }

  // 2. Capo
  let capo = 0;
  const capoMatch =
    combinedHeader.match(/capo\s+(?:on\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?/i) ??
    combinedHeader.match(/capo\s*[:=]\s*(\d{1,2})/i);
  if (capoMatch) {
    const parsed = Number(capoMatch[1]);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 12) {
      capo = parsed;
    }
  }

  // 3. Tuning (always guarantee tuning.length === stringCount)
  const lower = combinedHeader.toLowerCase();
  let tuning: string[];
  if (stringCount === 4) {
    if (/mandolin/i.test(lower)) tuning = [...STANDARD_4_MANDOLIN_TUNING];
    else if (/ukulele|uke\b/i.test(lower)) tuning = [...STANDARD_4_UKULELE_TUNING];
    else tuning = [...STANDARD_4_BASS_TUNING];
  } else if (stringCount === 5) {
    tuning = [...STANDARD_5_BASS_TUNING];
  } else if (stringCount === 7) {
    tuning = [...STANDARD_7_TUNING];
  } else if (stringCount === 8) {
    tuning = [...STANDARD_8_TUNING];
  } else if (/drop\s*d\b|d\s*a\s*d\s*g\s*b\s*e/i.test(lower)) {
    tuning = [...DROP_D_TUNING];
  } else if (/eb\s*standard|half[\s-]*step\s*down|d#\s*standard/i.test(lower)) {
    tuning = [...HALF_STEP_DOWN_TUNING];
  } else if (/d\s*standard|whole[\s-]*step\s*down/i.test(lower)) {
    tuning = [...D_STANDARD_TUNING];
  } else {
    tuning = [...STANDARD_6_TUNING];
  }

  while (tuning.length < stringCount) tuning.push('E2');
  if (tuning.length > stringCount) tuning = tuning.slice(0, stringCount);

  return { bpm, capo, tuning };
}

interface RawMeasureEvent {
  columnIndex: number;
  notes: PlaybackNote[];
}

interface ParsedFullMeasure {
  staffIndex: number;
  staff: StaffBlock;
  measureIndex: number;
  width: number;
  rawEvents: RawMeasureEvent[];
}

/**
 * Supported single-token durations expressed in exact 1/16th-note units:
 * 1 (:16), 2 (:8), 3 (:8{d}), 4 (:4), 6 (:4{d}), 8 (:2), 12 (:2{d}), 16 (:1)
 */
const SUPPORTED_SIXTEENTH_UNITS: ReadonlyArray<{
  units: number;
  denom: 1 | 2 | 4 | 8 | 16;
  dotted: boolean;
}> = [
  { units: 1, denom: 16, dotted: false },
  { units: 2, denom: 8, dotted: false },
  { units: 3, denom: 8, dotted: true },
  { units: 4, denom: 4, dotted: false },
  { units: 6, denom: 4, dotted: true },
  { units: 8, denom: 2, dotted: false },
  { units: 12, denom: 2, dotted: true },
  { units: 16, denom: 1, dotted: false },
];

const MAX_BAR_UNITS = 16;
const MAX_ALPHA_TS_NUMERATOR = 32;

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return Math.max(1, x);
}

/**
 * Reduce a bar's total 1/16th-note units to an exact alphaTex time signature
 * `num / denom` that alphaTab guarantees will neither overflow nor pad silence.
 */
function exactTimeSignatureForUnits(totalUnits: number): { num: number; denom: number } {
  const safeUnits = Math.max(1, Math.round(totalUnits));
  const divisor = gcd(safeUnits, 16);
  let num = safeUnits / divisor;
  let denom = 16 / divisor;
  // alphaTab supports time signature numerators up to 32
  while (num > MAX_ALPHA_TS_NUMERATOR && denom > 1 && num % 2 === 0) {
    num /= 2;
    denom /= 2;
  }
  // Keep at least quarter-note beat subdivision so metronome & count-in click naturally (4/4 instead of 1/1)
  while (denom < 4 && num * 2 <= MAX_ALPHA_TS_NUMERATOR) {
    num *= 2;
    denom *= 2;
  }
  if (num > MAX_ALPHA_TS_NUMERATOR) {
    num = MAX_ALPHA_TS_NUMERATOR;
  }
  return { num, denom };
}

function quantizeToSixteenthUnits(
  deltaCols: number,
  colsPerBeat: number,
  feel: PlaybackFeel,
): { units: number; denom: 1 | 2 | 4 | 8 | 16; dotted: boolean } {
  // feel = 'double' plays 2x faster (half the beat value); 'half' plays 2x slower (double the beat value)
  const feelDivisor = feel === 'half' ? 0.5 : feel === 'double' ? 2 : 1;
  const beats = deltaCols / Math.max(1, colsPerBeat) / feelDivisor;
  const targetUnits = Math.max(1, Math.min(16, beats * 4));

  let best = SUPPORTED_SIXTEENTH_UNITS[0];
  let bestDiff = Math.abs(targetUnits - best.units);
  for (let i = 1; i < SUPPORTED_SIXTEENTH_UNITS.length; i++) {
    const candidate = SUPPORTED_SIXTEENTH_UNITS[i];
    const diff = Math.abs(targetUnits - candidate.units);
    if (diff < bestDiff) {
      best = candidate;
      bestDiff = diff;
    }
  }
  return best;
}

interface StaffAnnotationSpans {
  palmMute: Array<[number, number]>;
  letRing: Array<[number, number]>;
  naturalHarmonic: Array<[number, number]>;
  pinchHarmonic: Array<[number, number]>;
}

function emptyAnnotations(): StaffAnnotationSpans {
  return { palmMute: [], letRing: [], naturalHarmonic: [], pinchHarmonic: [] };
}

function isColumnInSpans(col: number, spans: Array<[number, number]>): boolean {
  return spans.some(([s, e]) => col >= s && col < e);
}

/**
 * Scan prose lines immediately above a staff block for aligned expression spans
 * such as `PM------|`, `P.M.----|`, `let ring----|`, `L------|`, `NH---|`, `PH---|`.
 */
function parseAnnotationLine(
  line: string,
  target: StaffAnnotationSpans,
  prefixWidth = 2,
): void {
  // Don't mistake prose lines like "Tempo: 128 BPM" for palm-mute/harmonic rows
  if (/^\s*(tempo|bpm|tuning|capo|song|game|artist|composer|arranged|transcribed|tabbed|title)\s*[:=]/i.test(line)) {
    return;
  }
  const pipeIdx = line.indexOf('|');
  const isStaffAligned = pipeIdx >= 0 && pipeIdx <= 4;
  const startShift = isStaffAligned ? -(pipeIdx + 1) : -prefixWidth;

  const patterns: Array<{ regex: RegExp; bucket: keyof StaffAnnotationSpans }> = [
    { regex: /(?:^|[\s|])(P\.?M\.?[-_~=.]{1,}\|?)/gi, bucket: 'palmMute' },
    { regex: /(?:^|[\s|])(let\s+ring[-_~=.]{0,}\|?)/gi, bucket: 'letRing' },
    { regex: /(?:^|[\s|])(L[-_~=.]{2,}\|?)/g, bucket: 'letRing' },
    { regex: /(?:^|[\s|])(N\.?H\.?[-_~=.]{1,}\|?)/gi, bucket: 'naturalHarmonic' },
    { regex: /(?:^|[\s|])((?:P\.?H\.?|A\.?H\.?)[-_~=.]{1,}\|?)/gi, bucket: 'pinchHarmonic' },
  ];
  for (const { regex, bucket } of patterns) {
    let m: RegExpExecArray | null;
    while ((m = regex.exec(line)) !== null) {
      const token = m[1];
      const tokenOffset = m.index + m[0].indexOf(token);
      const start = Math.max(0, tokenOffset + startShift);
      const end = Math.max(start + 1, tokenOffset + token.length + startShift);
      target[bucket].push([start, end]);
    }
  }
}

function detectTechnique(
  row: string,
  startCol: number,
  endCol: number,
  fret: number,
): { technique: PlaybackTechnique; bendValue?: number; letRing?: boolean; skipEndCol?: number } {
  const before = startCol > 0 ? row[startCol - 1] ?? '' : '';
  const before2 = startCol > 1 ? row[startCol - 2] ?? '' : '';
  const after = row[endCol] ?? '';
  const afterRest = row.slice(endCol);

  const letRing = after === 'L' || after === 'l' || (afterRest.length >= 2 && afterRest.startsWith('~L'));

  // Harmonics: natural `<12>` or pinch/artificial `[5]` / `*`
  if (before === '<' && after === '>') return { technique: 'harmonic', letRing };
  if (before === '[' && after === ']') return { technique: 'pinch_harmonic', letRing };
  if (after === '*') return { technique: 'pinch_harmonic', letRing };

  // Right-hand tapping: `t12` or `5t12`
  if (before === 't' || before === 'T') return { technique: 'tap', letRing };

  // Ghost / grace note: `g5` or `(5)`
  if (before === 'g' || before === 'G' || (before === '(' && after === ')' && before2 !== ' ')) {
    return { technique: 'ghost', letRing };
  }

  // Bend & optional target / release: `7b9r7`, `7b9`, `7b`
  // Return `skipEndCol` so consumed target/release digits are never re-plucked as separate notes!
  if (after === 'b' || after === 'B') {
    const targetMatch = afterRest.match(/^[bB](\d{1,2})(r\d{1,2})?/i);
    if (targetMatch) {
      const targetFret = Number(targetMatch[1]);
      const diff = Number.isFinite(targetFret) ? targetFret - fret : 2;
      const bendValue = Math.max(1, Math.min(8, Math.abs(diff) * 2 || 4));
      const skipEndCol = endCol + targetMatch[0].length;
      if (targetMatch[2]) {
        return { technique: 'bend_release', bendValue, letRing, skipEndCol };
      }
      return { technique: 'bend', bendValue, letRing, skipEndCol };
    }
    return { technique: 'bend', bendValue: 4, letRing };
  }

  if (after === 'h' || after === 'H') return { technique: 'hammer', letRing };
  if (after === 'p' || after === 'P') return { technique: 'pull', letRing };
  if (after === '/' || after === '\\' || after === 's' || after === 'S') {
    return { technique: 'slide', letRing };
  }
  if (after === 't' || after === 'T') return { technique: 'tap', letRing };
  if (after === '~' || after === 'v' || after === 'V') return { technique: 'vibrato', letRing };
  return { technique: 'normal', letRing };
}

function extractRawMeasureEvents(
  staff: StaffBlock,
  measure: string[],
  annotations: StaffAnnotationSpans,
  measureOffsetCols: number,
): { rawEvents: RawMeasureEvent[]; width: number } {
  const numStrings = staff.strings.length;
  const width = Math.max(...measure.map((r) => r.length), 0);
  if (numStrings === 0 || width === 0) return { rawEvents: [], width: 0 };

  const rawEvents: RawMeasureEvent[] = [];
  // Per-string skip watermark so bend target/release digits (`7b9r7`) are not re-plucked
  const skipUntilCol = new Array<number>(numStrings).fill(0);

  for (let col = 0; col < width; col += 1) {
    const notes: PlaybackNote[] = [];
    const globalCol = measureOffsetCols + col;
    const isPalmMuted = isColumnInSpans(globalCol, annotations.palmMute);
    const isLetRingSpan = isColumnInSpans(globalCol, annotations.letRing);
    const isNhSpan = isColumnInSpans(globalCol, annotations.naturalHarmonic);
    const isPhSpan = isColumnInSpans(globalCol, annotations.pinchHarmonic);

    for (let s = 0; s < numStrings; s++) {
      if (col < skipUntilCol[s]) continue;
      const row = measure[s] ?? '';
      const ch = row[col] ?? '-';

      // Dead / muted note ('x' or 'X')
      if (ch === 'x' || ch === 'X') {
        notes.push({
          stringIndex: s,
          alphaString: s + 1,
          fret: 0,
          technique: 'dead',
          palmMute: isPalmMuted || undefined,
        });
        continue;
      }

      // Fret number (ignore continuation digits of a multi-digit fret)
      if (ch >= '0' && ch <= '9') {
        const prev = col > 0 ? row[col - 1] ?? '-' : '-';
        if (prev >= '0' && prev <= '9') continue;

        let end = col + 1;
        while (end < row.length && row[end] >= '0' && row[end] <= '9') {
          end += 1;
        }
        const fret = Number(row.slice(col, end));
        if (Number.isFinite(fret) && fret >= 0 && fret <= 24) {
          const detected = detectTechnique(row, col, end, fret);
          if (detected.skipEndCol && detected.skipEndCol > skipUntilCol[s]) {
            skipUntilCol[s] = detected.skipEndCol;
          }
          const technique =
            detected.technique === 'normal' && isNhSpan
              ? 'harmonic'
              : detected.technique === 'normal' && isPhSpan
                ? 'pinch_harmonic'
                : detected.technique;
          notes.push({
            stringIndex: s,
            alphaString: s + 1,
            fret,
            technique,
            bendValue: detected.bendValue,
            palmMute: isPalmMuted || undefined,
            letRing: detected.letRing || isLetRingSpan || undefined,
          });
        }
      }
    }

    if (notes.length > 0) {
      rawEvents.push({ columnIndex: col, notes });
    }
  }

  return { rawEvents, width };
}

/**
 * Estimate a single consistent column-to-beat scale across the whole tab
 * from median inter-note spacing so sparse bars don't crawl and dense riffs
 * don't race.
 */
function estimateGlobalTiming(measures: ParsedFullMeasure[]): {
  colsPerBeat: number;
  medianGap: number;
} {
  const gaps: number[] = [];
  for (const m of measures) {
    for (let i = 1; i < m.rawEvents.length; i++) {
      const delta = m.rawEvents[i].columnIndex - m.rawEvents[i - 1].columnIndex;
      if (delta >= 1 && delta <= 16) {
        gaps.push(delta);
      }
    }
  }
  if (gaps.length === 0) return { colsPerBeat: 4, medianGap: 2 };
  gaps.sort((a, b) => a - b);
  const medianGap = gaps[Math.floor(gaps.length / 2)];
  // Dense tabs (typical gap 2–5 cols) treat median gap as an 8th note (0.5 beat).
  // Sparse chord tabs (median gap >= 6 cols) treat it as a quarter note (1 beat).
  const rawColsPerBeat = medianGap >= 6 ? medianGap : medianGap * 2;
  return {
    colsPerBeat: Math.max(3, Math.min(10, rawColsPerBeat)),
    medianGap,
  };
}

function buildMeasureEvents(
  parsed: ParsedFullMeasure,
  colsPerBeat: number,
  medianGap: number,
  nextMeasureFirstCol: number | null,
  feel: PlaybackFeel,
): PlaybackEvent[] {
  const { rawEvents, width } = parsed;
  if (rawEvents.length === 0) return [];

  const events: PlaybackEvent[] = [];
  const marginThreshold = Math.max(3, medianGap + 2);

  // Only emit a leading rest when opening dash space is unmistakably wider
  // than standard ASCII tab padding (`e|---0`), preventing pauses at line wraps.
  const firstCol = rawEvents[0].columnIndex;
  if (firstCol > marginThreshold) {
    const trimmedLeading = Math.max(1, firstCol - Math.min(2, medianGap));
    const restQ = quantizeToSixteenthUnits(
      Math.min(trimmedLeading, colsPerBeat * 1.5),
      colsPerBeat,
      feel,
    );
    events.push({
      columnIndex: 0,
      durationDenom: restQ.denom,
      dotted: restQ.dotted,
      sixteenthUnits: restQ.units,
      isRest: true,
      notes: [],
    });
  }

  let maxInternalGap = medianGap;
  for (let i = 1; i < rawEvents.length; i++) {
    const g = rawEvents[i].columnIndex - rawEvents[i - 1].columnIndex;
    if (g > maxInternalGap) maxInternalGap = g;
  }

  for (let i = 0; i < rawEvents.length; i++) {
    const curr = rawEvents[i];
    const hasNext = i + 1 < rawEvents.length;
    const rawDelta = hasNext
      ? rawEvents[i + 1].columnIndex - curr.columnIndex
      : width - curr.columnIndex;

    let delta: number;
    if (hasNext) {
      delta = Math.max(1, rawDelta);
    } else {
      const prevDelta =
        i > 0 ? curr.columnIndex - rawEvents[i - 1].columnIndex : medianGap;
      const nextStartsImmediately =
        nextMeasureFirstCol !== null && nextMeasureFirstCol <= marginThreshold;
      const isModestTrailingPadding = rawDelta <= Math.round(medianGap * 2.2);
      const hasBigInternalHold = maxInternalGap >= Math.max(6, Math.round(medianGap * 2.5));

      if (isModestTrailingPadding) {
        // Normal bar/line wrap margin: snap cleanly to the measure's rhythmic pulse
        // so the last note doesn't drag before the next line's downbeat.
        delta = Math.max(1, Math.min(rawDelta, Math.max(medianGap, prevDelta)));
      } else if (nextStartsImmediately && !hasBigInternalHold && rawEvents.length > 1) {
        // Uniform phrase padded out to a right margin before an immediate continuation
        delta = Math.max(1, Math.min(colsPerBeat, Math.max(medianGap, prevDelta)));
      } else {
        // Genuine held note at the end of a phrase (capped so transitions stay responsive)
        delta = Math.max(1, Math.min(rawDelta, Math.round(colsPerBeat * 1.5)));
      }
    }
    const q = quantizeToSixteenthUnits(delta, colsPerBeat, feel);

    const nextNotes = hasNext ? rawEvents[i + 1].notes : [];
    const notes: PlaybackNote[] = curr.notes.map((n) => {
      if (n.technique === 'hammer' || n.technique === 'pull') {
        const sameStringFollows =
          hasNext &&
          rawDelta <= colsPerBeat * 1.1 &&
          nextNotes.some((nn) => nn.alphaString === n.alphaString);
        if (!sameStringFollows) {
          return { ...n, technique: 'normal' };
        }
      }
      return n;
    });

    events.push({
      columnIndex: curr.columnIndex,
      durationDenom: q.denom,
      dotted: q.dotted,
      sixteenthUnits: q.units,
      isRest: false,
      notes,
    });
  }

  return events;
}

/**
 * Partition a measure's quantized events into one or more bars without ever
 * slicing inside a note sustain or exceeding alphaTab's bar-length limits.
 */
function partitionMeasureIntoBars(
  events: PlaybackEvent[],
  measureWidth: number,
): Array<{ events: PlaybackEvent[]; startCol: number; endCol: number; totalUnits: number }> {
  if (events.length === 0) return [];

  const totalMeasureUnits = events.reduce((sum, ev) => sum + (ev.sixteenthUnits ?? 4), 0);
  // Keep normal measures (up to 24 sixteenth units = 6 beats) together as a single exact-duration bar
  if (totalMeasureUnits <= 24) {
    return [{ events, startCol: 0, endCol: measureWidth, totalUnits: totalMeasureUnits }];
  }

  const bars: Array<{ events: PlaybackEvent[]; startCol: number; endCol: number; totalUnits: number }> = [];
  let current: PlaybackEvent[] = [];
  let currentUnits = 0;
  let barStartCol = 0;

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const units = ev.sixteenthUnits ?? 4;

    if (current.length > 0 && currentUnits + units > MAX_BAR_UNITS) {
      // Clear dangling hammer-on/pull-off across the bar split boundary
      const lastEv = current[current.length - 1];
      const cleanedLast: PlaybackEvent = {
        ...lastEv,
        notes: lastEv.notes.map((n) =>
          n.technique === 'hammer' || n.technique === 'pull' ? { ...n, technique: 'normal' } : n,
        ),
      };
      current[current.length - 1] = cleanedLast;

      bars.push({
        events: current,
        startCol: barStartCol,
        endCol: ev.columnIndex,
        totalUnits: currentUnits,
      });
      barStartCol = ev.columnIndex;
      current = [];
      currentUnits = 0;
    }

    current.push(ev);
    currentUnits += units;
  }

  if (current.length > 0) {
    bars.push({
      events: current,
      startCol: barStartCol,
      endCol: measureWidth,
      totalUnits: currentUnits,
    });
  }

  return bars;
}

function formatNoteToken(note: PlaybackNote): string {
  const fretToken = note.technique === 'dead' ? 'x' : String(note.fret);
  const base = `${fretToken}.${note.alphaString}`;
  const effects: string[] = [];

  if (note.technique === 'hammer' || note.technique === 'pull') effects.push('h');
  else if (note.technique === 'slide') effects.push('sl');
  else if (note.technique === 'tap') effects.push('tt');
  else if (note.technique === 'harmonic') effects.push('nh');
  else if (note.technique === 'pinch_harmonic') effects.push('ph');
  else if (note.technique === 'vibrato') effects.push('v');
  else if (note.technique === 'ghost') effects.push('g');
  else if (note.technique === 'bend') effects.push(`b (0 ${note.bendValue ?? 4})`);
  else if (note.technique === 'bend_release') effects.push(`b (0 ${note.bendValue ?? 4} 0)`);

  if (note.palmMute) effects.push('pm');
  if (note.letRing) effects.push('lr');

  if (effects.length === 0) return base;
  return `${base}{${effects.join(' ')}}`;
}

function applyBarHumanization(
  events: PlaybackEvent[],
  stringCount: number,
): PlaybackEvent[] {
  let offsetUnits = 0;
  let prevSingleString: number | null = null;
  let prevWasSlur = false;

  return events.map((ev, i) => {
    const units = ev.sixteenthUnits ?? 4;
    const currOffset = offsetUnits;
    offsetUnits += units;

    if (ev.isRest || ev.notes.length === 0) {
      prevSingleString = null;
      prevWasSlur = false;
      return ev;
    }

    // 1. Chord strum spread for >= 3 simultaneous non-dead notes
    let brush: PlaybackEvent['brush'] | undefined;
    const pitchedNotes = ev.notes.filter((n) => n.technique !== 'dead');
    if (pitchedNotes.length >= 3) {
      const isDownbeat = currOffset === 0 || currOffset % 4 === 0;
      const maxSpread = units <= 1 ? 16 : units === 2 ? 28 : pitchedNotes.length >= 4 ? 40 : 32;
      brush = {
        direction: isDownbeat ? 'bd' : 'bu',
        durationTicks: maxSpread,
      };
    }

    // 2. Beat-position dynamic accents (brings multi-velocity SoundFont layers to life)
    const hasBassRoot = ev.notes.some((n) => n.alphaString >= Math.max(1, stringCount - 1));
    const allGhost = ev.notes.every((n) => n.technique === 'ghost');
    let dynamic: DynamicLevel;
    if (allGhost) {
      dynamic = 'p';
    } else if (currOffset === 0) {
      dynamic = prevWasSlur ? 'mf' : 'f';
    } else if (currOffset % 4 === 0 || hasBassRoot) {
      dynamic = prevWasSlur ? 'mp' : 'mf';
    } else {
      dynamic = prevWasSlur ? 'p' : 'mp';
    }

    // 3. Smart cross-string arpeggio sustain (`{lr}`) on unmuted single-note runs
    let notes = ev.notes;
    if (ev.notes.length === 1) {
      const n = ev.notes[0];
      const nextEv = i + 1 < events.length ? events[i + 1] : null;
      const nextSingleString =
        nextEv && !nextEv.isRest && nextEv.notes.length === 1
          ? nextEv.notes[0].alphaString
          : null;
      const differsFromPrev = prevSingleString !== null && prevSingleString !== n.alphaString;
      const differsFromNext = nextSingleString !== null && nextSingleString !== n.alphaString;
      if (
        !n.palmMute &&
        !n.letRing &&
        n.technique !== 'dead' &&
        (differsFromPrev || differsFromNext)
      ) {
        notes = [{ ...n, letRing: true }];
      }
      prevSingleString = n.alphaString;
      prevWasSlur = n.technique === 'hammer' || n.technique === 'pull';
    } else {
      prevSingleString = null;
      prevWasSlur = false;
    }

    return {
      ...ev,
      notes,
      brush,
      dynamic,
    };
  });
}

function formatEventToken(ev: PlaybackEvent): string {
  const durPrefix = `:${ev.durationDenom}`;
  const beatEffects: string[] = [];
  if (ev.dotted) beatEffects.push('d');
  if (ev.brush) beatEffects.push(`${ev.brush.direction} ${ev.brush.durationTicks}`);
  if (ev.dynamic) beatEffects.push(`dy ${ev.dynamic}`);
  const beatSuffix = beatEffects.length > 0 ? `{${beatEffects.join(' ')}}` : '';

  if (ev.isRest) return `${durPrefix} r${ev.dotted ? '{d}' : ''}`;
  if (ev.notes.length === 1) {
    return `${durPrefix} ${formatNoteToken(ev.notes[0])}${beatSuffix}`;
  }
  // Chord group :dur (note.string{effects} note.string{effects} ...){beatEffects?}
  const inside = ev.notes.map((n) => formatNoteToken(n)).join(' ');
  return `${durPrefix} (${inside})${beatSuffix}`;
}

/**
 * Pure-TS compiler converting raw ASCII guitar tablature into an alphaTex
 * score playable by alphaTab's AlphaSynth + `sonivox.sf3` SoundFont.
 */
export function compileAsciiToAlphaTex(
  rawContent: string | null | undefined,
  options: CompileAsciiOptions = {},
): CompiledAsciiPlayback {
  const empty: CompiledAsciiPlayback = {
    alphaTex: null,
    measures: [],
    barToStaffMap: [],
    totalBars: 0,
    detectedBpm: options.bpmOverride ?? 110,
    detectedCapo: 0,
    tuning: [...STANDARD_6_TUNING],
    estimatedDurationSec: 0,
  };

  if (!rawContent || !rawContent.trim()) return empty;

  const blocks = parseAsciiTab(rawContent);
  const staves: Array<{ staffIndex: number; staff: StaffBlock; annotations: StaffAnnotationSpans }> = [];
  blocks.forEach((b, idx) => {
    if (b.type === 'staff') {
      const annotations = emptyAnnotations();
      const prev = idx > 0 ? blocks[idx - 1] : null;
      if (prev && prev.type === 'text') {
        const prefixWidth = Math.max(...b.strings.map((s) => s.length), 1) + 1;
        // Inspect the last 2 text lines immediately above the staff for aligned markers
        for (const line of prev.lines.slice(-2)) {
          parseAnnotationLine(line, annotations, prefixWidth);
        }
      }
      staves.push({ staffIndex: idx, staff: b, annotations });
    }
  });

  if (staves.length === 0) return empty;

  const firstStringCount = staves[0].staff.strings.length;
  const meta = extractPlaybackMetadata(rawContent, options.tuningHint, firstStringCount);
  const bpm = options.bpmOverride ?? meta.bpm;
  const feel = options.feel ?? 'normal';
  const program = options.program ?? GUITAR_VOICES[0].program;
  const humanize = options.humanize ?? true;

  const parsedMeasures: ParsedFullMeasure[] = [];
  for (const { staffIndex, staff, annotations } of staves) {
    // Only compile staves matching primary string count so alphaTex stays valid
    if (staff.strings.length !== firstStringCount) continue;

    let runningOffset = 0;
    for (let mIdx = 0; mIdx < staff.measures.length; mIdx++) {
      const { rawEvents, width } = extractRawMeasureEvents(
        staff,
        staff.measures[mIdx],
        annotations,
        runningOffset,
      );
      runningOffset += width + 1; // +1 for '|' bar separator
      if (rawEvents.length === 0) continue;
      parsedMeasures.push({
        staffIndex,
        staff,
        measureIndex: mIdx,
        width,
        rawEvents,
      });
    }
  }

  if (parsedMeasures.length === 0) return empty;

  const { colsPerBeat, medianGap } = estimateGlobalTiming(parsedMeasures);
  const playbackMeasures: PlaybackMeasure[] = [];
  const barToStaffMap: BarStaffMapping[] = [];
  const barStrings: string[] = [];
  let totalBeats = 0;
  let lastTsKey = '4/4';

  for (let pmIdx = 0; pmIdx < parsedMeasures.length; pmIdx++) {
    const pm = parsedMeasures[pmIdx];
    const nextMeasureFirstCol =
      pmIdx + 1 < parsedMeasures.length
        ? parsedMeasures[pmIdx + 1].rawEvents[0].columnIndex
        : null;
    const events = buildMeasureEvents(pm, colsPerBeat, medianGap, nextMeasureFirstCol, feel);
    const bars = partitionMeasureIntoBars(events, pm.width);

    for (const bar of bars) {
      const barEvents = humanize
        ? applyBarHumanization(bar.events, firstStringCount)
        : bar.events;
      const ts = exactTimeSignatureForUnits(bar.totalUnits);
      const tsKey = `${ts.num}/${ts.denom}`;
      const tsPrefix = tsKey !== lastTsKey ? `\\ts ${ts.num} ${ts.denom} ` : '';
      lastTsKey = tsKey;

      // Build exact tick-to-column anchors so the playhead locks onto each note
      // and never rockets across trailing blank space at the end of a sparse line.
      const totalUnitsSafe = Math.max(1, bar.totalUnits);
      const anchors: BarCursorAnchor[] = [];
      let cumUnits = 0;
      for (const ev of barEvents) {
        anchors.push({
          progress: cumUnits / totalUnitsSafe,
          col: ev.columnIndex,
        });
        cumUnits += ev.sixteenthUnits ?? 4;
      }
      const lastEventCol = barEvents[barEvents.length - 1]?.columnIndex ?? bar.startCol;
      const activeEndCol = Math.min(
        bar.endCol,
        Math.max(lastEventCol + 1, lastEventCol + Math.max(2, medianGap * 2)),
      );
      anchors.push({ progress: 1, col: activeEndCol });

      const barBeats = bar.totalUnits / 4;
      const startMs = (totalBeats / bpm) * 60_000;
      const durationMs = (barBeats / bpm) * 60_000;

      playbackMeasures.push({
        staffIndex: pm.staffIndex,
        measureIndex: pm.measureIndex,
        width: Math.max(1, bar.endCol - bar.startCol),
        events: barEvents,
      });
      barToStaffMap.push({
        staffIndex: pm.staffIndex,
        measureIndex: pm.measureIndex,
        startCol: bar.startCol,
        endCol: bar.endCol,
        anchors,
        startMs,
        durationMs,
      });

      const tokens = barEvents.map(formatEventToken).join(' ');
      barStrings.push(`${tsPrefix}${tokens}`);
      totalBeats += barBeats;
    }
  }

  if (barStrings.length === 0) return empty;

  const safeTitle = (options.title ?? 'VGTab ASCII Preview').replace(/["\\\r\n]/g, ' ').trim();
  const headerLines = [
    `\\title "${safeTitle}"`,
    `\\tempo ${Math.round(Math.min(240, Math.max(40, bpm)))}`,
    `\\instrument ${program}`,
    `\\tuning (${meta.tuning.join(' ')})`,
  ];
  if (meta.capo > 0) {
    headerLines.push(`\\capo ${meta.capo}`);
  }

  // Group into readable lines (trailing barline optional in alphaTex 1.6)
  const formattedBars = barStrings.join(' |\n');
  const alphaTex = `${headerLines.join('\n')}\n${formattedBars}\n`;

  const estimatedDurationSec = Math.round(((totalBeats / bpm) * 60) * 10) / 10;

  return {
    alphaTex,
    measures: playbackMeasures,
    barToStaffMap,
    totalBars: barStrings.length,
    detectedBpm: meta.bpm,
    detectedCapo: meta.capo,
    tuning: meta.tuning,
    estimatedDurationSec,
  };
}

/**
 * Piecewise-linear interpolation of the playhead column inside a bar using
 * event-derived `(progress, col)` anchors so trailing empty space never races.
 */
export function interpolateAnchorCol(anchors: BarCursorAnchor[], progress: number): number {
  if (anchors.length === 0) return 0;
  if (progress <= anchors[0].progress) return anchors[0].col;
  for (let i = 1; i < anchors.length; i++) {
    const prev = anchors[i - 1];
    const curr = anchors[i];
    if (progress <= curr.progress) {
      const span = Math.max(0.0001, curr.progress - prev.progress);
      return prev.col + ((progress - prev.progress) / span) * (curr.col - prev.col);
    }
  }
  return anchors[anchors.length - 1].col;
}

/**
 * Inverse of `interpolateAnchorCol`: converts an original measure column
 * back into normalized bar progress (0..1) for accurate ASCII tap-to-seek.
 */
export function interpolateAnchorProgress(
  anchors: BarCursorAnchor[],
  origCol: number,
  fallbackStartCol = 0,
  fallbackEndCol = 1,
): number {
  if (anchors.length === 0) {
    const span = Math.max(1, fallbackEndCol - fallbackStartCol);
    return Math.max(0, Math.min(1, (origCol - fallbackStartCol) / span));
  }
  if (origCol <= anchors[0].col) return Math.max(0, Math.min(1, anchors[0].progress));
  for (let i = 1; i < anchors.length; i++) {
    const prev = anchors[i - 1];
    const curr = anchors[i];
    if (origCol <= curr.col) {
      const span = curr.col - prev.col;
      if (span <= 0) return Math.max(0, Math.min(1, prev.progress));
      const p = prev.progress + ((origCol - prev.col) / span) * (curr.progress - prev.progress);
      return Math.max(0, Math.min(1, p));
    }
  }
  return Math.max(0, Math.min(1, anchors[anchors.length - 1].progress));
}

/**
 * Returns the notes sounding at normalized bar progress (0..1) within a compiled
 * ASCII PlaybackMeasure, or an empty array when resting or out of bounds.
 */
export function getSoundingNotesAtBarProgress(
  measure: PlaybackMeasure | undefined,
  progress: number,
): PlaybackNote[] {
  if (!measure || measure.events.length === 0) return [];
  const p = Math.max(0, Math.min(1, progress));
  const totalUnits = measure.events.reduce((sum, ev) => sum + (ev.sixteenthUnits ?? 4), 0);
  if (totalUnits <= 0) return [];

  const targetUnits = p * totalUnits;
  let acc = 0;
  for (let i = 0; i < measure.events.length; i++) {
    const ev = measure.events[i];
    const dur = ev.sixteenthUnits ?? 4;
    const isLast = i === measure.events.length - 1;
    if (targetUnits < acc + dur || isLast) {
      return ev.isRest ? [] : ev.notes;
    }
    acc += dur;
  }
  return [];
}
