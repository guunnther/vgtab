/**
 * Canonical HT-Demucs 6-stem (`htdemucs_6s_fp16weights.onnx`) overlap-add math.
 *
 * Pure TypeScript (zero DOM/Node deps). Mirrored identically inside native
 * Android (`HtDemucsRunner.kt`) and iOS (`HtDemucsBridge.mm`) so unit tests
 * directly validate the exact windowing and unity-gain crossfade invariants.
 */

export const HTDEMUCS_SAMPLE_RATE = 44_100;
export const HTDEMUCS_WINDOW_SAMPLES = 343_980; // 7.8 s at 44.1 kHz
export const HTDEMUCS_OVERLAP_SAMPLES = 85_995; // 25% overlap
export const HTDEMUCS_STRIDE_SAMPLES = HTDEMUCS_WINDOW_SAMPLES - HTDEMUCS_OVERLAP_SAMPLES; // 257,985
export const HTDEMUCS_NUM_STEMS = 6;
/** Stem order: 0=drums, 1=bass, 2=other, 3=vocals, 4=guitar, 5=piano */
export const HTDEMUCS_GUITAR_STEM_INDEX = 4;

export interface OverlapAddWindow {
  /** Inclusive start sample index in the full track. */
  start: number;
  /** Number of real (non-padded) samples inside this window (`<= windowSize`). */
  validLen: number;
  isFirst: boolean;
  isLast: boolean;
}

/**
 * Partition `[0, totalSamples)` into overlapping HT-Demucs windows advancing by
 * `stride = windowSize - overlapSize`. Always emits at least one window for
 * positive `totalSamples` (zero-padding tail when shorter than `windowSize`).
 */
export function computeOverlapAddWindows(
  totalSamples: number,
  windowSize = HTDEMUCS_WINDOW_SAMPLES,
  overlapSize = HTDEMUCS_OVERLAP_SAMPLES,
): OverlapAddWindow[] {
  if (totalSamples <= 0 || windowSize <= 0) return [];
  const safeOverlap = Math.max(0, Math.min(Math.floor(windowSize / 2), overlapSize));
  const stride = Math.max(1, windowSize - safeOverlap);

  if (totalSamples <= windowSize) {
    return [{ start: 0, validLen: totalSamples, isFirst: true, isLast: true }];
  }

  const windows: OverlapAddWindow[] = [];
  let start = 0;
  while (start < totalSamples) {
    const validLen = Math.min(windowSize, totalSamples - start);
    const isLast = start + windowSize >= totalSamples;
    windows.push({
      start,
      validLen,
      isFirst: start === 0,
      isLast,
    });
    if (isLast) break;
    start += stride;
  }

  return windows;
}

/**
 * Flat-top Tukey / raised-cosine^2 crossfade weights guaranteeing **exact 1.0
 * unity gain** across 25% overlap boundaries:
 * - Leading ramp (non-first windows):  `0.5 * (1 - cos(pi * (i + 0.5) / overlap))`
 * - Middle flat region:                 `1.0`
 * - Trailing ramp (non-last windows):   `0.5 * (1 + cos(pi * (k + 0.5) / overlap))`
 */
export function buildRaisedCosineCrossfadeWeights(
  windowSize: number,
  overlapSize: number,
  isFirst: boolean,
  isLast: boolean,
): Float32Array {
  const weights = new Float32Array(windowSize);
  weights.fill(1.0);

  const safeOverlap = Math.max(0, Math.min(Math.floor(windowSize / 2), overlapSize));
  if (safeOverlap === 0) return weights;

  if (!isFirst) {
    for (let i = 0; i < safeOverlap; i++) {
      weights[i] = 0.5 * (1.0 - Math.cos((Math.PI * (i + 0.5)) / safeOverlap));
    }
  }
  if (!isLast) {
    const tailStart = windowSize - safeOverlap;
    for (let k = 0; k < safeOverlap; k++) {
      weights[tailStart + k] = 0.5 * (1.0 + Math.cos((Math.PI * (k + 0.5)) / safeOverlap));
    }
  }

  return weights;
}

/**
 * Accumulate one HT-Demucs stereo chunk into full-length output buffers using
 * unity-gain raised-cosine crossfade weights.
 */
export function accumulateOverlapAddChunk(
  accL: Float32Array,
  accR: Float32Array,
  weightSum: Float32Array,
  chunkL: Float32Array,
  chunkR: Float32Array,
  win: OverlapAddWindow,
  windowSize = HTDEMUCS_WINDOW_SAMPLES,
  overlapSize = HTDEMUCS_OVERLAP_SAMPLES,
): void {
  const weights = buildRaisedCosineCrossfadeWeights(
    windowSize,
    overlapSize,
    win.isFirst,
    win.isLast,
  );
  const count = Math.min(win.validLen, accL.length - win.start, chunkL.length, chunkR.length);
  for (let i = 0; i < count; i++) {
    const w = weights[i];
    const dst = win.start + i;
    accL[dst] += chunkL[i] * w;
    accR[dst] += chunkR[i] * w;
    weightSum[dst] += w;
  }
}

/**
 * Normalize accumulated overlap-add buffers by `weightSum`, preserving exact
 * original sample count.
 */
export function finalizeOverlapAdd(
  accL: Float32Array,
  accR: Float32Array,
  weightSum: Float32Array,
): { left: Float32Array; right: Float32Array } {
  const len = Math.min(accL.length, accR.length, weightSum.length);
  const left = new Float32Array(len);
  const right = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const w = weightSum[i];
    if (w > 1e-6) {
      const inv = 1.0 / w;
      left[i] = accL[i] * inv;
      right[i] = accR[i] * inv;
    }
  }
  return { left, right };
}
