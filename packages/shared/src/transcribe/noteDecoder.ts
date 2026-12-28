import type {
  BasicPitchPosteriorgrams,
  NoteDecodeOptions,
  TranscribedNote,
} from './types';

export const BP_SAMPLE_RATE = 22050;
export const BP_FFT_HOP = 256;
export const BP_WINDOW_SAMPLES = 43844;
export const BP_WINDOW_FRAMES = 172;
export const BP_TRIM_FRAMES = 15;
export const BP_KEEP_FRAMES = 142;
export const BP_LEADING_PAD_SAMPLES = BP_TRIM_FRAMES * BP_FFT_HOP; // 3840
export const BP_HOP_SIZE = BP_WINDOW_SAMPLES - 2 * BP_TRIM_FRAMES * BP_FFT_HOP; // 36164

export const BP_MIDI_OFFSET = 21; // A0
export const BP_N_NOTES = 88; // MIDI 21..108
export const BP_CONTOURS_PER_SEMITONE = 3;
export const BP_N_CONTOURS = BP_N_NOTES * BP_CONTOURS_PER_SEMITONE; // 264

const DEFAULT_ONSET_THRESHOLD = 0.50;
const DEFAULT_FRAME_THRESHOLD = 0.30;
const DEFAULT_MIN_NOTE_DURATION_SEC = 0.08;
const DEFAULT_BEND_OFFSET = -1; // Fixes Spotify Basic Pitch's +33.3 cent sharp contour bias
const DEFAULT_BEND_THRESHOLD_BINS = 1.5;
const DEFAULT_MAX_FRET = 22;
const ENERGY_TOL_FRAMES = 11;
const MAX_BEND_SEARCH_BINS = 12; // +/- 4 semitones around target pitch

/**
 * Sample-accurate mapping from a stitched Basic Pitch frame index to seconds.
 *
 * Eliminates the -188 sample/window temporal drift (spotify/basic-pitch#190)
 * caused by assuming `HOP_SIZE === KEEP_FRAMES * FFT_HOP`.
 */
export function stitchedFrameToSeconds(stitchedFrameIdx: number): number {
  const safeIdx = Math.max(0, Math.floor(stitchedFrameIdx));
  const windowIdx = Math.floor(safeIdx / BP_KEEP_FRAMES);
  const localFrame = safeIdx % BP_KEEP_FRAMES;
  const sampleIdx =
    windowIdx * BP_HOP_SIZE + (localFrame + BP_TRIM_FRAMES) * BP_FFT_HOP - BP_LEADING_PAD_SAMPLES;
  return Math.max(0, sampleIdx / BP_SAMPLE_RATE);
}

/**
 * Compute playable MIDI range from open-string tuning pitches, capo fret, and
 * highest fret number. Keeps decoded pitches strictly playable on the instrument.
 */
export function computeGuitarMidiRange(
  tuningMidi: readonly number[],
  capo = 0,
  maxFret = DEFAULT_MAX_FRET,
): { minMidi: number; maxMidi: number } {
  const clampedCapo = Math.max(0, Math.min(12, Math.round(capo)));
  const clampedMaxFret = Math.max(clampedCapo, Math.min(24, Math.round(maxFret)));
  const lowestOpen = Math.min(...tuningMidi);
  const highestOpen = Math.max(...tuningMidi);
  return {
    minMidi: Math.max(BP_MIDI_OFFSET, lowestOpen + clampedCapo),
    maxMidi: Math.min(BP_MIDI_OFFSET + BP_N_NOTES - 1, highestOpen + clampedMaxFret),
  };
}

/**
 * Spotify Basic Pitch's `infer_onsets`: supplements neural onset probabilities
 * with scaled minimum positive frame-energy differences across `1..nDiff` lags.
 */
export function inferOnsets(
  onset: Float32Array,
  note: Float32Array,
  numFrames: number,
  nDiff = 2,
): Float32Array {
  const size = numFrames * BP_N_NOTES;
  const out = new Float32Array(size);
  out.set(onset.subarray(0, size));

  if (numFrames <= nDiff || nDiff <= 0) return out;

  let maxOnset = 0;
  for (let i = 0; i < size; i++) {
    if (out[i] > maxOnset) maxOnset = out[i];
  }
  if (maxOnset <= 0) return out;

  const frameDiff = new Float32Array(size);
  let maxDiff = 0;

  for (let t = nDiff; t < numFrames; t++) {
    const row = t * BP_N_NOTES;
    for (let k = 0; k < BP_N_NOTES; k++) {
      const curr = note[row + k];
      let minDelta = Number.POSITIVE_INFINITY;
      for (let d = 1; d <= nDiff; d++) {
        const delta = curr - note[(t - d) * BP_N_NOTES + k];
        if (delta < minDelta) minDelta = delta;
      }
      if (minDelta > 0) {
        frameDiff[row + k] = minDelta;
        if (minDelta > maxDiff) maxDiff = minDelta;
      }
    }
  }

  if (maxDiff <= 0) return out;

  const scale = maxOnset / maxDiff;
  for (let i = 0; i < size; i++) {
    const scaled = frameDiff[i] * scale;
    if (scaled > out[i]) out[i] = scaled;
  }

  return out;
}

interface OnsetPeak {
  frame: number;
  pitchIdx: number;
  strength: number;
}

function findOnsetPeaks(
  onsets: Float32Array,
  numFrames: number,
  onsetThreshold: number,
  minPitchIdx: number,
  maxPitchIdx: number,
): OnsetPeak[] {
  const peaks: OnsetPeak[] = [];

  for (let t = 0; t < numFrames; t++) {
    const row = t * BP_N_NOTES;
    for (let k = minPitchIdx; k <= maxPitchIdx; k++) {
      const val = onsets[row + k];
      if (val < onsetThreshold) continue;

      const prev = t > 0 ? onsets[(t - 1) * BP_N_NOTES + k] : Number.NEGATIVE_INFINITY;
      const next = t + 1 < numFrames ? onsets[(t + 1) * BP_N_NOTES + k] : Number.NEGATIVE_INFINITY;

      // Accept strict temporal peaks, or the leading frame of a flat plateau peak.
      if (val > prev && val >= next) {
        if (val === next && t + 1 < numFrames) {
          let cursor = t + 1;
          while (cursor + 1 < numFrames && onsets[(cursor + 1) * BP_N_NOTES + k] === val) {
            cursor += 1;
          }
          const after =
            cursor + 1 < numFrames
              ? onsets[(cursor + 1) * BP_N_NOTES + k]
              : Number.NEGATIVE_INFINITY;
          if (after > val) continue;
        }
        peaks.push({ frame: t, pitchIdx: k, strength: val });
      }
    }
  }

  // Process reverse-chronologically (matching Spotify Basic Pitch) so later
  // re-articulations bound earlier sustains instead of being swallowed by them.
  peaks.sort((a, b) => b.frame - a.frame || b.strength - a.strength);
  return peaks;
}

function extractPitchBend(
  contour: Float32Array,
  numFrames: number,
  startFrame: number,
  endFrame: number,
  midi: number,
  bendOffset: number,
  bendThresholdBins: number,
): { bendQuarterTones?: number; bendRelease?: boolean; bendPeakBins: number } {
  if (contour.length < numFrames * BP_N_CONTOURS || endFrame <= startFrame) {
    return { bendPeakBins: 0 };
  }

  const baseBin = (midi - BP_MIDI_OFFSET) * BP_CONTOURS_PER_SEMITONE;
  const lo = Math.max(0, baseBin - MAX_BEND_SEARCH_BINS);
  const hi = Math.min(BP_N_CONTOURS - 1, baseBin + MAX_BEND_SEARCH_BINS);

  // Measure frame-by-frame peak contour bin with subtle 3-point parabolic refinement
  const shifts: number[] = [];
  const energies: number[] = [];
  let maxEnergy = 0;

  for (let t = startFrame; t <= endFrame && t < numFrames; t++) {
    const row = t * BP_N_CONTOURS;
    let bestBin = baseBin;
    let bestVal = Number.NEGATIVE_INFINITY;

    for (let b = lo; b <= hi; b++) {
      const val = contour[row + b];
      if (val > bestVal) {
        bestVal = val;
        bestBin = b;
      }
    }

    let refinedBin = bestBin;
    if (bestBin > lo && bestBin < hi && bestVal > 0) {
      const y0 = contour[row + bestBin - 1];
      const y1 = bestVal;
      const y2 = contour[row + bestBin + 1];
      const denom = y0 - 2 * y1 + y2;
      if (Math.abs(denom) > 1e-6) {
        const delta = Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / denom));
        refinedBin = bestBin + delta;
      }
    }

    // Apply `bendOffset = -1` bin centering to eliminate Basic Pitch's +33.3 cent bias
    const centeredShift = refinedBin - baseBin + bendOffset;
    shifts.push(centeredShift);
    energies.push(bestVal);
    if (bestVal > maxEnergy) maxEnergy = bestVal;
  }

  if (maxEnergy <= 0.01) {
    return { bendPeakBins: 0 };
  }

  const minContourEnergy = Math.max(0.02, maxEnergy * 0.2);
  let maxBendBins = Number.NEGATIVE_INFINITY;
  let maxBendIdx = -1;

  for (let i = 0; i < shifts.length; i++) {
    if (energies[i] < minContourEnergy) continue;
    if (shifts[i] > maxBendBins) {
      maxBendBins = shifts[i];
      maxBendIdx = i;
    }
  }

  if (maxBendIdx < 0) return { bendPeakBins: 0 };

  const roundedPeak = Math.round(maxBendBins * 100) / 100;
  if (maxBendBins < bendThresholdBins) {
    return { bendPeakBins: roundedPeak };
  }

  // 3 contour bins = 1 semitone = 2 quarter-tones; 6 bins = whole step = 4 quarter-tones
  const bendQuarterTones = Math.min(8, Math.max(1, Math.round((maxBendBins * 2) / 3)));

  // Detect bend release when pitch subsequently returns downward by >= 1.0 bin
  // or settles back within 0.8 bin of centered pitch (0).
  let bendRelease = false;
  for (let i = maxBendIdx + 1; i < shifts.length; i++) {
    if (energies[i] < minContourEnergy) continue;
    if (shifts[i] <= maxBendBins - 1.0 || shifts[i] <= 0.8) {
      bendRelease = true;
      break;
    }
  }

  return {
    bendQuarterTones,
    bendRelease,
    bendPeakBins: roundedPeak,
  };
}

/**
 * Decode Basic Pitch posteriorgrams (`note`, `onset`, `contour`) into guitar-filtered
 * `TranscribedNote[]` with sample-accurate timestamps and centered pitch bends.
 */
export function decodeBasicPitchPosteriorgrams(
  posteriorgrams: BasicPitchPosteriorgrams,
  options: NoteDecodeOptions = {},
): TranscribedNote[] {
  const { note, onset, contour, numFrames, durationSec } = posteriorgrams;
  if (numFrames <= 0 || note.length < numFrames * BP_N_NOTES) return [];

  const onsetThreshold = options.onsetThreshold ?? DEFAULT_ONSET_THRESHOLD;
  const frameThreshold = options.frameThreshold ?? DEFAULT_FRAME_THRESHOLD;
  const minNoteDurationSec = options.minNoteDurationSec ?? DEFAULT_MIN_NOTE_DURATION_SEC;
  const useInferOnsets = options.inferOnsets ?? true;
  const useMelodiaTrick = options.melodiaTrick ?? true;
  const bendOffset = options.bendOffset ?? DEFAULT_BEND_OFFSET;
  const bendThresholdBins = options.bendThresholdBins ?? DEFAULT_BEND_THRESHOLD_BINS;

  const derivedRange = options.tuningMidi?.length
    ? computeGuitarMidiRange(options.tuningMidi, options.capo ?? 0, options.maxFret ?? DEFAULT_MAX_FRET)
    : { minMidi: BP_MIDI_OFFSET, maxMidi: BP_MIDI_OFFSET + BP_N_NOTES - 1 };

  const minMidi = Math.max(BP_MIDI_OFFSET, options.minMidi ?? derivedRange.minMidi);
  const maxMidi = Math.min(BP_MIDI_OFFSET + BP_N_NOTES - 1, options.maxMidi ?? derivedRange.maxMidi);
  const minPitchIdx = minMidi - BP_MIDI_OFFSET;
  const maxPitchIdx = maxMidi - BP_MIDI_OFFSET;
  if (minPitchIdx > maxPitchIdx) return [];

  const effectiveOnsets = useInferOnsets ? inferOnsets(onset, note, numFrames, 2) : onset;
  const remainingEnergy = new Float32Array(note.subarray(0, numFrames * BP_N_NOTES));
  const rawNotes: Array<{
    startFrame: number;
    endFrame: number;
    pitchIdx: number;
    amplitude: number;
  }> = [];

  const traceForward = (startFrame: number, pitchIdx: number): number => {
    let i = startFrame + 1;
    let belowCount = 0;
    while (i < numFrames && belowCount < ENERGY_TOL_FRAMES) {
      if (remainingEnergy[i * BP_N_NOTES + pitchIdx] >= frameThreshold) {
        belowCount = 0;
      } else {
        belowCount += 1;
      }
      i += 1;
    }
    return Math.max(startFrame, i - belowCount - 1);
  };

  // Pass 1: Onset-peak seeded note tracking
  const peaks = findOnsetPeaks(
    effectiveOnsets,
    numFrames,
    onsetThreshold,
    minPitchIdx,
    maxPitchIdx,
  );

  for (const peak of peaks) {
    const startFrame = peak.frame;
    const k = peak.pitchIdx;
    const startVal = remainingEnergy[startFrame * BP_N_NOTES + k];
    const nextVal =
      startFrame + 1 < numFrames ? remainingEnergy[(startFrame + 1) * BP_N_NOTES + k] : 0;
    if (startVal < frameThreshold && nextVal < frameThreshold) continue;

    const endFrame = traceForward(startFrame, k);
    let ampSum = 0;
    let ampCount = 0;
    for (let t = startFrame; t <= endFrame; t++) {
      const idx = t * BP_N_NOTES + k;
      ampSum += note[idx];
      ampCount += 1;
      remainingEnergy[idx] = 0;
      // Gently attenuate adjacent semitones only when they are not themselves strong onsets
      if (k > 0 && effectiveOnsets[t * BP_N_NOTES + k - 1] < onsetThreshold) {
        remainingEnergy[t * BP_N_NOTES + k - 1] *= 0.5;
      }
      if (k + 1 < BP_N_NOTES && effectiveOnsets[t * BP_N_NOTES + k + 1] < onsetThreshold) {
        remainingEnergy[t * BP_N_NOTES + k + 1] *= 0.5;
      }
    }

    rawNotes.push({
      startFrame,
      endFrame,
      pitchIdx: k,
      amplitude: ampCount > 0 ? ampSum / ampCount : peak.strength,
    });
  }

  // Pass 2: Melodia trick for sustained/slurred notes without a crisp onset spike
  if (useMelodiaTrick) {
    const maxIterations = Math.min(2000, numFrames * 2);
    for (let iter = 0; iter < maxIterations; iter++) {
      let maxVal = 0;
      let maxFrame = -1;
      let maxPitch = -1;

      for (let t = 0; t < numFrames; t++) {
        const row = t * BP_N_NOTES;
        for (let k = minPitchIdx; k <= maxPitchIdx; k++) {
          const val = remainingEnergy[row + k];
          if (val > maxVal) {
            maxVal = val;
            maxFrame = t;
            maxPitch = k;
          }
        }
      }

      if (maxVal < frameThreshold || maxFrame < 0) break;

      // Trace forward
      let endCursor = maxFrame;
      let belowCount = 0;
      while (endCursor < numFrames && belowCount < ENERGY_TOL_FRAMES) {
        if (remainingEnergy[endCursor * BP_N_NOTES + maxPitch] >= frameThreshold) {
          belowCount = 0;
        } else {
          belowCount += 1;
        }
        endCursor += 1;
      }
      const endFrame = Math.max(maxFrame, endCursor - belowCount - 1);

      // Trace backward
      let startCursor = maxFrame - 1;
      belowCount = 0;
      while (startCursor >= 0 && belowCount < ENERGY_TOL_FRAMES) {
        if (remainingEnergy[startCursor * BP_N_NOTES + maxPitch] >= frameThreshold) {
          belowCount = 0;
        } else {
          belowCount += 1;
        }
        startCursor -= 1;
      }
      const startFrame = Math.min(maxFrame, startCursor + belowCount + 1);

      let ampSum = 0;
      let ampCount = 0;
      for (let t = startFrame; t <= endFrame; t++) {
        const idx = t * BP_N_NOTES + maxPitch;
        ampSum += note[idx];
        ampCount += 1;
        remainingEnergy[idx] = 0;
        if (maxPitch > 0) remainingEnergy[t * BP_N_NOTES + maxPitch - 1] = 0;
        if (maxPitch + 1 < BP_N_NOTES) remainingEnergy[t * BP_N_NOTES + maxPitch + 1] = 0;
      }

      rawNotes.push({
        startFrame,
        endFrame,
        pitchIdx: maxPitch,
        amplitude: ampCount > 0 ? ampSum / ampCount : maxVal,
      });
    }
  }

  // Convert frame spans to sample-accurate timestamps, apply duration & MIDI filters, extract bends
  const effectiveDurationSec =
    durationSec > 0 ? durationSec : stitchedFrameToSeconds(Math.max(0, numFrames - 1)) + BP_FFT_HOP / BP_SAMPLE_RATE;

  const decoded: TranscribedNote[] = [];
  for (const rn of rawNotes) {
    const midi = rn.pitchIdx + BP_MIDI_OFFSET;
    if (midi < minMidi || midi > maxMidi) continue;

    const startSec = Math.min(effectiveDurationSec, stitchedFrameToSeconds(rn.startFrame));
    // Include the duration of the final active frame (+1 hop) for exact note length
    const endRawSec = stitchedFrameToSeconds(rn.endFrame) + BP_FFT_HOP / BP_SAMPLE_RATE;
    const endSec = Math.min(effectiveDurationSec, endRawSec);
    if (endSec - startSec < minNoteDurationSec) continue;

    const bend = extractPitchBend(
      contour,
      numFrames,
      rn.startFrame,
      rn.endFrame,
      midi,
      bendOffset,
      bendThresholdBins,
    );

    const out: TranscribedNote = {
      midi,
      startSec,
      endSec,
      amplitude: Math.max(0, Math.min(1, rn.amplitude)),
    };
    if (bend.bendQuarterTones !== undefined) {
      out.bendQuarterTones = bend.bendQuarterTones;
      out.bendRelease = bend.bendRelease;
    }
    if (bend.bendPeakBins !== 0) {
      out.bendPeakBins = bend.bendPeakBins;
    }
    decoded.push(out);
  }

  decoded.sort((a, b) => a.startSec - b.startSec || a.midi - b.midi);
  return decoded;
}
