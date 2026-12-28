import {
  BP_CONTOURS_PER_SEMITONE,
  BP_MIDI_OFFSET,
  BP_N_CONTOURS,
  stitchedFrameToSeconds,
} from './noteDecoder';
import type { BendEnrichOptions, TranscribedNote } from './types';

const DEFAULT_BEND_OFFSET = -1; // Fixes Basic Pitch's +33.3 cent sharp contour bias
const DEFAULT_SEARCH_SEMITONES = 6;
const DEFAULT_MIN_ACTIVATION = 0.15;
const DEFAULT_BEND_THRESHOLD_BINS = 1.5; // >= 50 cents
const DEFAULT_RELEASE_RETURN_BINS = 0.75; // <= 25 cents
const DEFAULT_VIBRATO_MIN_REVERSALS = 2;
const DEFAULT_VIBRATO_SWING_BINS = 0.8;

/**
 * Sample-accurate inverse lookup over `stitchedFrameToSeconds()`, finding the
 * stitched frame range `[startFrame, endFrame)` overlapping `[startSec, endSec]`
 * with `< 1 ms` alignment error even at `500s+` (eliminating Basic Pitch's
 * `-188` sample/window temporal drift).
 */
export function secondsToStitchedFrameRange(
  startSec: number,
  endSec: number,
  numFrames: number,
): { startFrame: number; endFrame: number } {
  if (numFrames <= 0) return { startFrame: 0, endFrame: 0 };

  const safeStart = Math.max(0, startSec);
  const safeEnd = Math.max(safeStart, endSec);

  const lowerBound = (targetSec: number): number => {
    let lo = 0;
    let hi = numFrames;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (stitchedFrameToSeconds(mid) < targetSec) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return lo;
  };

  let startFrame = lowerBound(safeStart);
  if (startFrame > 0 && startFrame < numFrames) {
    const prevErr = Math.abs(stitchedFrameToSeconds(startFrame - 1) - safeStart);
    const currErr = Math.abs(stitchedFrameToSeconds(startFrame) - safeStart);
    if (prevErr <= currErr) startFrame -= 1;
  }
  startFrame = Math.max(0, Math.min(numFrames - 1, startFrame));

  let endFrame = lowerBound(safeEnd);
  if (endFrame <= startFrame) {
    endFrame = Math.min(numFrames, startFrame + 1);
  }
  if (endFrame > numFrames) endFrame = numFrames;

  return { startFrame, endFrame };
}

function findFrameDeviationBins(
  contour: Float32Array,
  frameIdx: number,
  baseBin: number,
  halfSearchBins: number,
  minActivation: number,
): number | null {
  const rowOffset = frameIdx * BP_N_CONTOURS;
  const lo = Math.max(0, baseBin - halfSearchBins);
  const hi = Math.min(BP_N_CONTOURS - 1, baseBin + halfSearchBins);

  let bestBin = -1;
  let bestVal = minActivation;

  for (let b = lo; b <= hi; b++) {
    const v = contour[rowOffset + b];
    if (v > bestVal) {
      bestVal = v;
      bestBin = b;
    }
  }
  if (bestBin < 0) return null;

  // Parabolic interpolation across immediate neighbors for sub-bin precision.
  let refinedBin = bestBin;
  if (bestBin > lo && bestBin < hi) {
    const left = contour[rowOffset + bestBin - 1];
    const center = contour[rowOffset + bestBin];
    const right = contour[rowOffset + bestBin + 1];
    const denom = left - 2 * center + right;
    if (Math.abs(denom) > 1e-6) {
      const delta = (0.5 * (left - right)) / denom;
      if (delta > -0.5 && delta < 0.5) {
        refinedBin = bestBin + delta;
      }
    }
  }

  return refinedBin - baseBin;
}

function countVibratoReversals(
  deviations: readonly number[],
  minSwingBins: number,
): number {
  if (deviations.length < 4) return 0;

  let reversals = 0;
  let trend: -1 | 0 | 1 = 0;
  let extremeVal = deviations[0];

  for (let i = 1; i < deviations.length; i++) {
    const val = deviations[i];
    if (trend === 0) {
      const delta = val - extremeVal;
      if (delta >= minSwingBins) {
        trend = 1;
        extremeVal = val;
      } else if (delta <= -minSwingBins) {
        trend = -1;
        extremeVal = val;
      }
      continue;
    }

    if (trend === 1) {
      if (val > extremeVal) {
        extremeVal = val;
      } else if (extremeVal - val >= minSwingBins) {
        reversals += 1;
        trend = -1;
        extremeVal = val;
      }
    } else {
      if (val < extremeVal) {
        extremeVal = val;
      } else if (val - extremeVal >= minSwingBins) {
        reversals += 1;
        trend = 1;
        extremeVal = val;
      }
    }
  }

  return reversals;
}

/**
 * Enrich MuScriptor guitar/bass notes with Basic Pitch pitch-bend and vibrato
 * tags using **only** the `contour` tensor (`[numFrames * 264]`, 3 bins/semitone).
 *
 * Strictly read-only on `midi`, `startSec`, `endSec`, and `amplitude` — never
 * overwrites MuScriptor's note boundaries or pitches.
 */
export function enrichNotesWithBends(
  notes: readonly TranscribedNote[],
  contour: Float32Array,
  numFrames: number,
  options: BendEnrichOptions = {},
): TranscribedNote[] {
  if (notes.length === 0) return [];
  if (numFrames <= 0 || contour.length < numFrames * BP_N_CONTOURS) {
    return notes.map((n) => ({ ...n }));
  }

  const bendOffset = options.bendOffset ?? DEFAULT_BEND_OFFSET;
  const searchSemitones = options.searchSemitones ?? DEFAULT_SEARCH_SEMITONES;
  const minActivation = options.minActivation ?? DEFAULT_MIN_ACTIVATION;
  const bendThresholdBins = options.bendThresholdBins ?? DEFAULT_BEND_THRESHOLD_BINS;
  const releaseReturnBins = options.releaseReturnBins ?? DEFAULT_RELEASE_RETURN_BINS;
  const vibratoMinReversals = options.vibratoMinReversals ?? DEFAULT_VIBRATO_MIN_REVERSALS;
  const vibratoSwingBins = options.vibratoSwingBins ?? DEFAULT_VIBRATO_SWING_BINS;
  const halfSearchBins = Math.max(1, Math.round(searchSemitones * BP_CONTOURS_PER_SEMITONE));

  return notes.map((note) => {
    const out: TranscribedNote = {
      midi: note.midi,
      startSec: note.startSec,
      endSec: note.endSec,
      amplitude: note.amplitude,
    };

    const { startFrame, endFrame } = secondsToStitchedFrameRange(
      note.startSec,
      note.endSec,
      numFrames,
    );
    if (endFrame - startFrame < 2) return out;

    // Raw Basic Pitch contour bins are shifted +1 bin sharp (+33.3 cents).
    // Applying `bendOffset = -1` places in-tune bin `(midi - 21) * 3 + 1` at 0.
    const baseBin = (note.midi - BP_MIDI_OFFSET) * BP_CONTOURS_PER_SEMITONE - bendOffset;
    if (baseBin < 0 || baseBin >= BP_N_CONTOURS) return out;

    const devs: number[] = [];
    for (let f = startFrame; f < endFrame; f++) {
      const dev = findFrameDeviationBins(contour, f, baseBin, halfSearchBins, minActivation);
      if (dev !== null) {
        devs.push(dev);
      }
    }
    if (devs.length < 3) return out;

    // Opening baseline (first ~3 frames / ~35 ms), clamped gently so a note that
    // begins slightly sharp/flat still anchors properly to the fretted pitch.
    const baselineCount = Math.min(3, Math.max(1, Math.floor(devs.length * 0.25)));
    let baselineSum = 0;
    for (let i = 0; i < baselineCount; i++) baselineSum += devs[i];
    const baselineRaw = baselineSum / baselineCount;
    const baseline = Math.abs(baselineRaw) <= 0.65 ? baselineRaw : 0;

    const rel = devs.map((d) => d - baseline);

    // Find sustained peak above `bendThresholdBins` (must hold >= 2 frames or be >= 2x threshold).
    let peakVal = Number.NEGATIVE_INFINITY;
    let peakIdx = -1;
    let sustainedAboveCount = 0;
    for (let i = 0; i < rel.length; i++) {
      if (rel[i] >= bendThresholdBins) {
        sustainedAboveCount += 1;
      }
      if (rel[i] > peakVal) {
        peakVal = rel[i];
        peakIdx = i;
      }
    }

    const reversals = countVibratoReversals(rel, vibratoSwingBins);

    if (
      peakIdx >= 0 &&
      peakVal >= bendThresholdBins &&
      (sustainedAboveCount >= 2 || peakVal >= bendThresholdBins * 1.5)
    ) {
      // Distinguish pure vibrato oscillation from an intentional upward pitch bend.
      let minVal = Number.POSITIVE_INFINITY;
      for (const v of rel) {
        if (v < minVal) minVal = v;
      }
      const looksLikePureVibrato =
        reversals >= vibratoMinReversals &&
        minVal <= -vibratoSwingBins * 0.5 &&
        peakVal < 2.2;

      if (looksLikePureVibrato) {
        out.vibrato = true;
        return out;
      }

      // Convert contour bins (3 bins/semitone) to quarter-tones (2 quarter-tones/semitone), clamped 2..8.
      const rawQuarterTones = Math.round((peakVal / BP_CONTOURS_PER_SEMITONE) * 2);
      const quarterTones = Math.max(2, Math.min(8, rawQuarterTones));
      out.bendQuarterTones = quarterTones;
      out.bendPeakBins = Math.round(peakVal * 100) / 100;

      // Release detection: pitch returns close to 0 after peaking.
      if (peakIdx < rel.length - 1) {
        let minAfterPeak = Number.POSITIVE_INFINITY;
        for (let i = peakIdx + 1; i < rel.length; i++) {
          if (rel[i] < minAfterPeak) minAfterPeak = rel[i];
        }
        if (minAfterPeak <= releaseReturnBins) {
          out.bendRelease = true;
        }
      }
      return out;
    }

    if (reversals >= vibratoMinReversals) {
      out.vibrato = true;
    }

    return out;
  });
}
