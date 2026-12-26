import { parseAsciiTab } from './asciiParser';

export interface DifficultyEstimateDetails {
  /** Estimated difficulty on a 1.0–5.0 scale rounded to 0.1 */
  score: number;
  noteCount: number;
  measureCount: number;
  avgNotesPerMeasure: number;
  chordRatio: number;
  maxStretch: number;
  largeShiftRatio: number;
  techniqueRatio: number;
}

const TECHNIQUE_REGEX = /[hpbrs/\\~^tT<>xX]/g;

interface ColumnAnalysis {
  frettedFrets: number[];
  hasOpen: boolean;
  noteCount: number;
}

/**
 * Analyze a single measure slice across all strings, extracting note positions
 * and technique markers while keeping multi-digit frets (e.g. "12") intact.
 */
function analyzeMeasure(measure: string[]): {
  columns: ColumnAnalysis[];
  techniqueHits: number;
  width: number;
} {
  const numStrings = measure.length;
  const width = Math.max(...measure.map((r) => r.length), 0);
  if (numStrings === 0 || width === 0) {
    return { columns: [], techniqueHits: 0, width: 0 };
  }

  let techniqueHits = 0;
  for (const row of measure) {
    const matches = row.match(TECHNIQUE_REGEX);
    if (matches) techniqueHits += matches.length;
  }

  const columns: ColumnAnalysis[] = [];
  let col = 0;
  while (col < width) {
    const frettedFrets: number[] = [];
    let hasOpen = false;
    let noteCount = 0;
    let maxTokenLen = 1;

    for (let s = 0; s < numStrings; s++) {
      const row = measure[s];
      const ch = row[col] ?? '-';
      if (ch >= '0' && ch <= '9') {
        // Check if this digit starts a multi-digit fret (ignore continuation digits)
        const prev = col > 0 ? row[col - 1] ?? '-' : '-';
        if (prev >= '0' && prev <= '9') continue;

        let end = col + 1;
        while (end < row.length && row[end] >= '0' && row[end] <= '9') {
          end += 1;
        }
        const fret = Number(row.slice(col, end));
        if (Number.isFinite(fret) && fret <= 28) {
          noteCount += 1;
          if (fret === 0) hasOpen = true;
          else frettedFrets.push(fret);
          if (end - col > maxTokenLen) maxTokenLen = end - col;
        }
      }
    }

    if (noteCount > 0) {
      columns.push({ frettedFrets, hasOpen, noteCount });
    }
    col += maxTokenLen;
  }

  return { columns, techniqueHits, width };
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/**
 * Pure-TS heuristic difficulty estimator for ASCII guitar tablature (1.0–5.0).
 * Uses parsed staves only (headers/lyrics are ignored).
 * Returns `null` when fewer than 6 playable notes are detected.
 */
export function estimateAsciiDifficultyDetails(
  rawContent: string | null | undefined,
): DifficultyEstimateDetails | null {
  if (!rawContent || !rawContent.trim()) return null;

  const blocks = parseAsciiTab(rawContent);
  const staves = blocks.filter((b) => b.type === 'staff');
  if (staves.length === 0) return null;

  let measureCount = 0;
  let totalNoteColumns = 0;
  let totalNotes = 0;
  let chordColumns = 0;
  let fullChordColumns = 0;
  let maxStretch = 0;
  let stretchSamples: number[] = [];
  let shiftCount = 0;
  let largeShifts = 0;
  let totalTechniques = 0;
  let totalColumnsWidth = 0;
  let prevAvgFret: number | null = null;
  let highFretNotes = 0;

  for (const staff of staves) {
    for (const measure of staff.measures) {
      const analyzed = analyzeMeasure(measure);
      // Treat wide barless measures as roughly 16-char virtual measures so density stays fair
      const virtualMeasures = Math.max(1, analyzed.width / 16);
      measureCount += virtualMeasures;
      totalColumnsWidth += analyzed.width;
      totalTechniques += analyzed.techniqueHits;

      for (const col of analyzed.columns) {
        totalNoteColumns += 1;
        totalNotes += col.noteCount;
        if (col.noteCount >= 2) chordColumns += 1;
        if (col.noteCount >= 4) fullChordColumns += 1;

        if (col.frettedFrets.length > 0) {
          const minF = Math.min(...col.frettedFrets);
          const maxF = Math.max(...col.frettedFrets);
          if (maxF >= 12) highFretNotes += 1;

          if (col.frettedFrets.length >= 2) {
            const span = maxF - minF;
            stretchSamples.push(span);
            if (span > maxStretch) maxStretch = span;
          }

          const avgF =
            col.frettedFrets.reduce((a, b) => a + b, 0) / col.frettedFrets.length;
          if (prevAvgFret !== null) {
            const jump = Math.abs(avgF - prevAvgFret);
            shiftCount += 1;
            if (jump >= 4) largeShifts += 1;
          }
          prevAvgFret = avgF;
        }
      }
    }
  }

  if (totalNotes < 6 || measureCount === 0) return null;

  const avgNotesPerMeasure = totalNotes / measureCount;
  const chordRatio = chordColumns / Math.max(1, totalNoteColumns);
  const fullChordRatio = fullChordColumns / Math.max(1, totalNoteColumns);
  const largeShiftRatio = shiftCount > 0 ? largeShifts / shiftCount : 0;
  const techniqueRatio = totalTechniques / Math.max(1, totalNotes);
  const highFretRatio = highFretNotes / Math.max(1, totalNoteColumns);
  const avgDensityPerChar = totalNotes / Math.max(1, totalColumnsWidth);

  stretchSamples.sort((a, b) => a - b);
  const p90Stretch =
    stretchSamples.length > 0
      ? stretchSamples[Math.floor(stretchSamples.length * 0.9)]
      : 0;

  // Normalize each dimension onto 0..1 with musical benchmarks
  const densityScore = clamp01((avgNotesPerMeasure - 2) / 11);
  const charDensityScore = clamp01((avgDensityPerChar - 0.1) / 0.38);
  const polyphonyScore = clamp01(chordRatio * 1.1 + fullChordRatio * 0.6);
  const stretchScore = clamp01(Math.max(p90Stretch / 5, maxStretch / 7));
  const shiftScore = clamp01(largeShiftRatio * 2.1);
  const techScore = clamp01(techniqueRatio * 2.5);
  const upperNeckScore = clamp01(highFretRatio * 1.8);

  // Two distinct paths to high guitar difficulty:
  //   - Chord-melody / fingerstyle complexity (polyphony + wide stretches)
  //   - Technical lead / shred complexity (speed + techniques + upper neck + big shifts)
  const fingerstylePeak = polyphonyScore * 0.6 + stretchScore * 0.4;
  const leadPeak = techScore * 0.45 + upperNeckScore * 0.25 + shiftScore * 0.3;
  const peakStyleScore = Math.max(fingerstylePeak, leadPeak);

  const composite =
    densityScore * 0.22 +
    charDensityScore * 0.12 +
    peakStyleScore * 0.34 +
    polyphonyScore * 0.1 +
    stretchScore * 0.08 +
    shiftScore * 0.07 +
    techScore * 0.07;

  // Map 0..1 composite cleanly into 1.0..5.0 rounded to 1 decimal place
  const rawScore = 1.0 + composite * 4.0;
  const score = Math.round(Math.min(5.0, Math.max(1.0, rawScore)) * 10) / 10;

  return {
    score,
    noteCount: totalNotes,
    measureCount: Math.round(measureCount * 10) / 10,
    avgNotesPerMeasure: Math.round(avgNotesPerMeasure * 10) / 10,
    chordRatio: Math.round(chordRatio * 100) / 100,
    maxStretch,
    largeShiftRatio: Math.round(largeShiftRatio * 100) / 100,
    techniqueRatio: Math.round(techniqueRatio * 100) / 100,
  };
}

/**
 * Convenience helper returning just the 1.0–5.0 estimated score (or null).
 */
export function estimateAsciiDifficulty(
  rawContent: string | null | undefined,
): number | null {
  return estimateAsciiDifficultyDetails(rawContent)?.score ?? null;
}
