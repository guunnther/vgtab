import { parseAsciiTab } from './asciiParser';

/**
 * Increment whenever scoring weights or parsing logic change so cached
 * estimated ratings automatically recompute (community ratings are never touched).
 */
export const DIFFICULTY_ESTIMATOR_VERSION = 2;

export interface DifficultyEstimateDetails {
  /** Estimated difficulty on a 1.0–5.0 scale rounded to 0.1 */
  score: number;
  version: number;
  noteCount: number;
  measureCount: number;
  avgNotesPerMeasure: number;
  chordRatio: number;
  maxStretch: number;
  largeShiftRatio: number;
  techniqueRatio: number;
}

// Case-insensitive technique markers (dead notes x/X tracked separately)
const TECHNIQUE_REGEX = /[hpbrstHPBRST/\\~^<>[\]]/g;
const DEAD_NOTE_REGEX = /[xX]/g;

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
  deadHits: number;
  width: number;
} {
  const numStrings = measure.length;
  const width = Math.max(...measure.map((r) => r.length), 0);
  if (numStrings === 0 || width === 0) {
    return { columns: [], techniqueHits: 0, deadHits: 0, width: 0 };
  }

  let techniqueHits = 0;
  let deadHits = 0;
  for (const row of measure) {
    const matches = row.match(TECHNIQUE_REGEX);
    if (matches) techniqueHits += matches.length;
    const deadMatches = row.match(DEAD_NOTE_REGEX);
    if (deadMatches) deadHits += deadMatches.length;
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

  return { columns, techniqueHits, deadHits, width };
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx];
}

/**
 * Pure-TS heuristic difficulty estimator for ASCII guitar/mandolin/bass tablature (1.0–5.0).
 * Uses parsed staves only (headers/lyrics are ignored).
 * Calibrated against real gametabs.net community ratings so scores span 1.0–5.0
 * rather than clustering tightly in 1.5–3.0.
 */
export function estimateAsciiDifficultyDetails(
  rawContent: string | null | undefined,
): DifficultyEstimateDetails | null {
  if (!rawContent || !rawContent.trim()) return null;

  const blocks = parseAsciiTab(rawContent);
  const staves = blocks.filter((b) => b.type === 'staff');
  if (staves.length === 0) return null;

  let activeMeasureCount = 0;
  let totalNoteColumns = 0;
  let totalNotes = 0;
  let chordColumns = 0;
  let richChordColumns = 0;
  let maxStretch = 0;
  const stretchSamples: number[] = [];
  const activeNotesPerMeasure: number[] = [];
  let shiftCount = 0;
  let largeShifts = 0;
  let totalTechniques = 0;
  let totalDeadNotes = 0;
  let totalActiveWidth = 0;
  let prevAvgFret: number | null = null;
  let highFretNotes = 0;

  for (const staff of staves) {
    for (const measure of staff.measures) {
      const analyzed = analyzeMeasure(measure);
      const measureNotes = analyzed.columns.reduce((acc, c) => acc + c.noteCount, 0);
      if (measureNotes === 0) continue;

      activeMeasureCount += 1;
      activeNotesPerMeasure.push(measureNotes);
      totalActiveWidth += analyzed.width;
      totalTechniques += analyzed.techniqueHits;
      totalDeadNotes += analyzed.deadHits;

      for (const col of analyzed.columns) {
        totalNoteColumns += 1;
        totalNotes += col.noteCount;
        if (col.noteCount >= 2) chordColumns += 1;
        if (col.noteCount >= 3) richChordColumns += 1;

        if (col.frettedFrets.length > 0) {
          const minF = Math.min(...col.frettedFrets);
          const maxF = Math.max(...col.frettedFrets);
          if (maxF >= 10) highFretNotes += 1;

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

  if (totalNotes < 6 || activeMeasureCount === 0) return null;

  activeNotesPerMeasure.sort((a, b) => a - b);
  stretchSamples.sort((a, b) => a - b);

  const avgNotesPerMeasure = totalNotes / activeMeasureCount;
  const p90NotesPerMeasure = percentile(activeNotesPerMeasure, 0.9);
  const chordRatio = chordColumns / Math.max(1, totalNoteColumns);
  const richChordRatio = richChordColumns / Math.max(1, totalNoteColumns);
  const largeShiftRatio = shiftCount > 0 ? largeShifts / shiftCount : 0;
  const techniqueRatio = totalTechniques / Math.max(1, totalNotes);
  const deadRatio = totalDeadNotes / Math.max(1, totalNotes);
  const highFretRatio = highFretNotes / Math.max(1, totalNoteColumns);
  const avgDensityPerChar = totalNotes / Math.max(1, totalActiveWidth);
  const p90Stretch = percentile(stretchSamples, 0.9);

  // Measure active musical demand (avoiding sparse bar-padding dilution)
  const densityScore = clamp01(
    Math.max(
      (avgNotesPerMeasure - 2) / 9,
      (p90NotesPerMeasure - 3.5) / 13,
    ),
  );
  const charDensityScore = clamp01((avgDensityPerChar - 0.08) / 0.34);
  const polyphonyScore = clamp01(chordRatio * 1.25 + richChordRatio * 0.7);
  const stretchScore = clamp01(Math.max(p90Stretch / 4.5, maxStretch / 6));
  const shiftScore = clamp01(largeShiftRatio * 2.4);
  const techScore = clamp01(techniqueRatio * 2.2 + deadRatio * 0.35);
  const upperNeckScore = clamp01(highFretRatio * 2.0);

  // Distinct difficulty archetypes:
  //  1) Fingerstyle / chord-melody complexity (polyphony + wide stretches)
  //  2) Technical lead / shred complexity (speed + techniques + upper neck + shifts)
  const fingerstylePeak =
    polyphonyScore * 0.55 + stretchScore * 0.35 + densityScore * 0.1;
  const leadPeak =
    techScore * 0.4 + upperNeckScore * 0.25 + shiftScore * 0.25 + densityScore * 0.1;
  const peakStyleScore = Math.max(fingerstylePeak, leadPeak);

  const composite =
    densityScore * 0.18 +
    charDensityScore * 0.1 +
    peakStyleScore * 0.46 +
    polyphonyScore * 0.08 +
    stretchScore * 0.08 +
    shiftScore * 0.05 +
    techScore * 0.05;

  // Slightly convex curve (power 0.88) spreads intermediate/advanced tabs cleanly into 2.5–4.9
  const curved = Math.pow(clamp01(composite), 0.88);
  const rawScore = 1.0 + curved * 4.0;
  const score = Math.round(Math.min(5.0, Math.max(1.0, rawScore)) * 10) / 10;

  return {
    score,
    version: DIFFICULTY_ESTIMATOR_VERSION,
    noteCount: totalNotes,
    measureCount: activeMeasureCount,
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
