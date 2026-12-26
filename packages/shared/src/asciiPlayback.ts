import { parseAsciiTab } from './asciiParser';
import type { StaffBlock } from './types';

export type PlaybackFeel = 'half' | 'normal' | 'double';

export interface GuitarVoiceOption {
  id: 'steel' | 'nylon' | 'clean' | 'overdrive' | 'bass';
  label: string;
  program: number;
}

export const GUITAR_VOICES: readonly GuitarVoiceOption[] = [
  { id: 'steel', label: 'Steel', program: 25 },
  { id: 'nylon', label: 'Nylon', program: 24 },
  { id: 'clean', label: 'Clean', program: 27 },
  { id: 'overdrive', label: 'Overdrive', program: 29 },
  { id: 'bass', label: 'Bass', program: 33 },
] as const;

export type PlaybackTechnique =
  | 'normal'
  | 'hammer'
  | 'pull'
  | 'slide'
  | 'bend'
  | 'harmonic'
  | 'dead'
  | 'vibrato';

export interface PlaybackNote {
  /** 0-based index into staff.strings (0 = top/highest string e.g. high e) */
  stringIndex: number;
  /** 1-based alphaTab string number (1 = highest string, 6 = lowest E) */
  alphaString: number;
  fret: number;
  technique: PlaybackTechnique;
}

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

export interface BarStaffMapping {
  staffIndex: number;
  measureIndex: number;
  /** Inclusive start column within the original measure */
  startCol: number;
  /** Exclusive end column within the original measure */
  endCol: number;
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
}

const STANDARD_6_TUNING = ['E4', 'B3', 'G3', 'D3', 'A2', 'E2'];
const DROP_D_TUNING = ['E4', 'B3', 'G3', 'D3', 'A2', 'D2'];
const HALF_STEP_DOWN_TUNING = ['Eb4', 'Bb3', 'Gb3', 'Db3', 'Ab2', 'Eb2'];
const D_STANDARD_TUNING = ['D4', 'A3', 'F3', 'C3', 'G2', 'D2'];
const STANDARD_4_BASS_TUNING = ['G2', 'D2', 'A1', 'E1'];
const STANDARD_7_TUNING = ['E4', 'B3', 'G3', 'D3', 'A2', 'E2', 'B1'];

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

  // 3. Tuning
  const lower = combinedHeader.toLowerCase();
  let tuning: string[];
  if (stringCount === 4) {
    tuning = [...STANDARD_4_BASS_TUNING];
  } else if (stringCount === 7) {
    tuning = [...STANDARD_7_TUNING];
  } else if (/drop\s*d\b|d\s*a\s*d\s*g\s*b\s*e/i.test(lower)) {
    tuning = [...DROP_D_TUNING];
  } else if (/eb\s*standard|half[\s-]*step\s*down|d#\s*standard/i.test(lower)) {
    tuning = [...HALF_STEP_DOWN_TUNING];
  } else if (/d\s*standard|whole[\s-]*step\s*down/i.test(lower)) {
    tuning = [...D_STANDARD_TUNING];
  } else {
    tuning = [...STANDARD_6_TUNING];
  }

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

function detectTechnique(row: string, startCol: number, endCol: number): PlaybackTechnique {
  const before = startCol > 0 ? row[startCol - 1] ?? '' : '';
  const after = row[endCol] ?? '';

  if (before === '<' && after === '>') return 'harmonic';
  if (after === 'h' || after === 'H') return 'hammer';
  if (after === 'p' || after === 'P') return 'pull';
  if (after === '/' || after === '\\') return 'slide';
  if (after === 'b' || after === 'B') return 'bend';
  if (after === '~') return 'vibrato';
  return 'normal';
}

function extractRawMeasureEvents(
  staff: StaffBlock,
  measure: string[],
): { rawEvents: RawMeasureEvent[]; width: number } {
  const numStrings = staff.strings.length;
  const width = Math.max(...measure.map((r) => r.length), 0);
  if (numStrings === 0 || width === 0) return { rawEvents: [], width: 0 };

  const rawEvents: RawMeasureEvent[] = [];
  let col = 0;

  while (col < width) {
    const notes: PlaybackNote[] = [];
    let maxStep = 1;

    for (let s = 0; s < numStrings; s++) {
      const row = measure[s] ?? '';
      const ch = row[col] ?? '-';

      // Dead / muted note ('x' or 'X')
      if (ch === 'x' || ch === 'X') {
        notes.push({
          stringIndex: s,
          alphaString: s + 1,
          fret: 0,
          technique: 'dead',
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
          notes.push({
            stringIndex: s,
            alphaString: s + 1,
            fret,
            technique: detectTechnique(row, col, end),
          });
          if (end - col > maxStep) maxStep = end - col;
        }
      }
    }

    if (notes.length > 0) {
      rawEvents.push({ columnIndex: col, notes });
    }
    col += maxStep;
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
  else if (note.technique === 'harmonic') effects.push('nh');
  else if (note.technique === 'vibrato') effects.push('v');
  else if (note.technique === 'bend') effects.push('b (0 4)');

  if (effects.length === 0) return base;
  return `${base}{${effects.join(' ')}}`;
}

function formatEventToken(ev: PlaybackEvent): string {
  const durPrefix = `:${ev.durationDenom}`;
  const dotSuffix = ev.dotted ? '{d}' : '';
  if (ev.isRest) return `${durPrefix} r${dotSuffix}`;
  if (ev.notes.length === 1) {
    return `${durPrefix} ${formatNoteToken(ev.notes[0])}${dotSuffix}`;
  }
  // Chord group :dur (note.string note.string ...){d?}
  const inside = ev.notes
    .map((n) => (n.technique === 'dead' ? `x.${n.alphaString}` : `${n.fret}.${n.alphaString}`))
    .join(' ');
  return `${durPrefix} (${inside})${dotSuffix}`;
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
  const staves: Array<{ staffIndex: number; staff: StaffBlock }> = [];
  blocks.forEach((b, idx) => {
    if (b.type === 'staff') {
      staves.push({ staffIndex: idx, staff: b });
    }
  });

  if (staves.length === 0) return empty;

  const firstStringCount = staves[0].staff.strings.length;
  const meta = extractPlaybackMetadata(rawContent, options.tuningHint, firstStringCount);
  const bpm = options.bpmOverride ?? meta.bpm;
  const feel = options.feel ?? 'normal';
  const program = options.program ?? GUITAR_VOICES[0].program;

  const parsedMeasures: ParsedFullMeasure[] = [];
  for (const { staffIndex, staff } of staves) {
    // Only compile staves matching primary string count so alphaTex stays valid
    if (staff.strings.length !== firstStringCount) continue;

    for (let mIdx = 0; mIdx < staff.measures.length; mIdx++) {
      const { rawEvents, width } = extractRawMeasureEvents(staff, staff.measures[mIdx]);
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
      const ts = exactTimeSignatureForUnits(bar.totalUnits);
      const tsKey = `${ts.num}/${ts.denom}`;
      const tsPrefix = tsKey !== lastTsKey ? `\\ts ${ts.num} ${ts.denom} ` : '';
      lastTsKey = tsKey;

      playbackMeasures.push({
        staffIndex: pm.staffIndex,
        measureIndex: pm.measureIndex,
        width: Math.max(1, bar.endCol - bar.startCol),
        events: bar.events,
      });
      barToStaffMap.push({
        staffIndex: pm.staffIndex,
        measureIndex: pm.measureIndex,
        startCol: bar.startCol,
        endCol: bar.endCol,
      });

      const tokens = bar.events.map(formatEventToken).join(' ');
      barStrings.push(`${tsPrefix}${tokens}`);
      totalBeats += bar.totalUnits / 4;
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
