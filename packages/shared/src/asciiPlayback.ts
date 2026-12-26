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

function quantizeDuration(
  deltaCols: number,
  avgColsPerBeat: number,
  feel: PlaybackFeel,
): 1 | 2 | 4 | 8 | 16 | 32 {
  const feelScale = feel === 'half' ? 0.5 : feel === 'double' ? 2 : 1;
  const beats = (deltaCols / Math.max(1, avgColsPerBeat)) * feelScale;
  // beats = 4 -> whole (1), 2 -> half (2), 1 -> quarter (4), 0.5 -> eighth (8), 0.25 -> 16th (16)
  if (beats >= 3.0) return 1;
  if (beats >= 1.5) return 2;
  if (beats >= 0.72) return 4;
  if (beats >= 0.36) return 8;
  if (beats >= 0.17) return 16;
  return 32;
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

function parseMeasureColumns(
  staff: StaffBlock,
  measure: string[],
  feel: PlaybackFeel,
): { events: PlaybackEvent[]; width: number } {
  const numStrings = staff.strings.length;
  const width = Math.max(...measure.map((r) => r.length), 0);
  if (numStrings === 0 || width === 0) return { events: [], width: 0 };

  const rawEvents: Array<{ columnIndex: number; notes: PlaybackNote[] }> = [];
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

  if (rawEvents.length === 0) {
    return { events: [], width };
  }

  // Estimate column density per beat: treat a typical ~16-char ASCII measure as 4 beats
  const avgColsPerBeat = Math.max(2.5, Math.min(8, width / 4));
  const events: PlaybackEvent[] = [];

  // Optional leading rest if measure starts with noticeable dash space
  const firstCol = rawEvents[0].columnIndex;
  if (firstCol >= Math.round(avgColsPerBeat * 0.6)) {
    events.push({
      columnIndex: 0,
      durationDenom: quantizeDuration(firstCol, avgColsPerBeat, feel),
      isRest: true,
      notes: [],
    });
  }

  for (let i = 0; i < rawEvents.length; i++) {
    const curr = rawEvents[i];
    const nextCol = i + 1 < rawEvents.length ? rawEvents[i + 1].columnIndex : width;
    const delta = Math.max(1, nextCol - curr.columnIndex);
    events.push({
      columnIndex: curr.columnIndex,
      durationDenom: quantizeDuration(delta, avgColsPerBeat, feel),
      isRest: false,
      notes: curr.notes,
    });
  }

  return { events, width };
}

function splitLongBarlessMeasure(
  measure: string[],
  chunkCols = 16,
): Array<{ rows: string[]; startCol: number; endCol: number }> {
  const width = Math.max(...measure.map((r) => r.length), 0);
  if (width <= 32) {
    return [{ rows: measure, startCol: 0, endCol: width }];
  }

  const chunks: Array<{ rows: string[]; startCol: number; endCol: number }> = [];
  let cursor = 0;
  while (cursor < width) {
    let end = Math.min(width, cursor + chunkCols);
    // Avoid slicing across a multi-digit fret
    while (
      end < width &&
      measure.some(
        (row) =>
          row[end - 1] >= '0' &&
          row[end - 1] <= '9' &&
          row[end] >= '0' &&
          row[end] <= '9',
      )
    ) {
      end += 1;
    }
    chunks.push({
      rows: measure.map((row) => row.slice(cursor, end)),
      startCol: cursor,
      endCol: end,
    });
    cursor = end;
  }
  return chunks;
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
  if (ev.isRest) return `${durPrefix} r`;
  if (ev.notes.length === 1) {
    return `${durPrefix} ${formatNoteToken(ev.notes[0])}`;
  }
  // Chord group :dur (note.string note.string ...)
  const inside = ev.notes
    .map((n) => (n.technique === 'dead' ? `x.${n.alphaString}` : `${n.fret}.${n.alphaString}`))
    .join(' ');
  return `${durPrefix} (${inside})`;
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

  const playbackMeasures: PlaybackMeasure[] = [];
  const barToStaffMap: BarStaffMapping[] = [];
  const barStrings: string[] = [];
  let totalBeats = 0;

  for (const { staffIndex, staff } of staves) {
    // Only compile staves matching primary string count so alphaTex stays valid
    if (staff.strings.length !== firstStringCount) continue;

    for (let mIdx = 0; mIdx < staff.measures.length; mIdx++) {
      const subMeasures = splitLongBarlessMeasure(staff.measures[mIdx], 16);
      for (const sub of subMeasures) {
        const parsed = parseMeasureColumns(staff, sub.rows, feel);
        if (parsed.events.length === 0) continue;

        playbackMeasures.push({
          staffIndex,
          measureIndex: mIdx,
          width: parsed.width,
          events: parsed.events,
        });
        barToStaffMap.push({
          staffIndex,
          measureIndex: mIdx,
          startCol: sub.startCol,
          endCol: sub.endCol,
        });

        const tokens = parsed.events.map(formatEventToken).join(' ');
        barStrings.push(tokens);

        for (const ev of parsed.events) {
          totalBeats += 4 / ev.durationDenom;
        }
      }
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
