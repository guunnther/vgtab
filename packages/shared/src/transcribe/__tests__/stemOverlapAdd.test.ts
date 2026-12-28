import { describe, expect, it } from 'vitest';
import {
  HTDEMUCS_OVERLAP_SAMPLES,
  HTDEMUCS_STRIDE_SAMPLES,
  HTDEMUCS_WINDOW_SAMPLES,
  accumulateOverlapAddChunk,
  buildRaisedCosineCrossfadeWeights,
  computeOverlapAddWindows,
  finalizeOverlapAdd,
} from '../stemOverlapAdd';

describe('stemOverlapAdd', () => {
  it('computes single-window and multi-chunk windows matching exact stride', () => {
    // Shorter than 1 full window
    const shortWins = computeOverlapAddWindows(120_000);
    expect(shortWins).toEqual([
      { start: 0, validLen: 120_000, isFirst: true, isLast: true },
    ]);

    // Exact 1 window
    const exactWins = computeOverlapAddWindows(HTDEMUCS_WINDOW_SAMPLES);
    expect(exactWins).toEqual([
      { start: 0, validLen: HTDEMUCS_WINDOW_SAMPLES, isFirst: true, isLast: true },
    ]);

    // Multi-chunk (~20s @ 44.1 kHz = 882,000 samples)
    const multiWins = computeOverlapAddWindows(882_000);
    expect(multiWins.length).toBeGreaterThanOrEqual(3);
    expect(multiWins[0].start).toBe(0);
    expect(multiWins[0].isFirst).toBe(true);
    expect(multiWins[0].isLast).toBe(false);
    expect(multiWins[1].start).toBe(HTDEMUCS_STRIDE_SAMPLES);
    expect(multiWins[multiWins.length - 1].isLast).toBe(true);
    const last = multiWins[multiWins.length - 1];
    expect(last.start + last.validLen).toBe(882_000);
  });

  it('maintains constant unity gain (1.0) across every sample of every overlap boundary', () => {
    const windowSize = 1024;
    const overlapSize = 256; // 25% overlap
    const totalSamples = 2500;
    const wins = computeOverlapAddWindows(totalSamples, windowSize, overlapSize);

    const accL = new Float32Array(totalSamples);
    const accR = new Float32Array(totalSamples);
    const weightSum = new Float32Array(totalSamples);
    const ones = new Float32Array(windowSize).fill(1.0);

    for (const w of wins) {
      accumulateOverlapAddChunk(accL, accR, weightSum, ones, ones, w, windowSize, overlapSize);
    }

    for (let i = 0; i < totalSamples; i++) {
      expect(Math.abs(weightSum[i] - 1.0)).toBeLessThan(1e-5);
    }

    // Confirm individual crossfade ramp pair sums strictly to 1.0
    const prevWeights = buildRaisedCosineCrossfadeWeights(windowSize, overlapSize, true, false);
    const nextWeights = buildRaisedCosineCrossfadeWeights(windowSize, overlapSize, false, false);
    const tailStart = windowSize - overlapSize;
    for (let k = 0; k < overlapSize; k++) {
      expect(Math.abs(prevWeights[tailStart + k] + nextWeights[k] - 1.0)).toBeLessThan(1e-6);
    }
  });

  it('reconstructs stereo sine & constant signals with exact output length and unity amplitude', () => {
    // Use real HT-Demucs 25% overlap ratio scaled down and exact HT-Demucs multi-chunk test
    const totalSamples = HTDEMUCS_STRIDE_SAMPLES * 2 + 50_000;
    const srcL = new Float32Array(totalSamples);
    const srcR = new Float32Array(totalSamples);
    for (let i = 0; i < totalSamples; i++) {
      srcL[i] = 0.6 * Math.sin((2 * Math.PI * 440 * i) / 44_100);
      srcR[i] = -0.35;
    }

    const wins = computeOverlapAddWindows(
      totalSamples,
      HTDEMUCS_WINDOW_SAMPLES,
      HTDEMUCS_OVERLAP_SAMPLES,
    );
    const accL = new Float32Array(totalSamples);
    const accR = new Float32Array(totalSamples);
    const weightSum = new Float32Array(totalSamples);

    for (const w of wins) {
      const chunkL = srcL.subarray(w.start, w.start + w.validLen);
      const chunkR = srcR.subarray(w.start, w.start + w.validLen);
      accumulateOverlapAddChunk(
        accL,
        accR,
        weightSum,
        chunkL,
        chunkR,
        w,
        HTDEMUCS_WINDOW_SAMPLES,
        HTDEMUCS_OVERLAP_SAMPLES,
      );
    }

    const { left, right } = finalizeOverlapAdd(accL, accR, weightSum);
    expect(left.length).toBe(totalSamples);
    expect(right.length).toBe(totalSamples);

    let maxErrL = 0;
    let maxErrR = 0;
    for (let i = 0; i < totalSamples; i += 97) {
      maxErrL = Math.max(maxErrL, Math.abs(left[i] - srcL[i]));
      maxErrR = Math.max(maxErrR, Math.abs(right[i] - srcR[i]));
    }
    expect(maxErrL).toBeLessThan(1e-5);
    expect(maxErrR).toBeLessThan(1e-5);
  });
});
