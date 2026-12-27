import { describe, expect, it } from 'vitest';
import { interpolateAnchorCol } from '../asciiPlayback';

describe('interpolateAnchorCol', () => {
  it('returns 0 when anchors are empty', () => {
    expect(interpolateAnchorCol([], 0.5)).toBe(0);
  });

  it('clamps to first and last anchor outside bounds', () => {
    const anchors = [
      { progress: 0.1, col: 4 },
      { progress: 0.9, col: 20 },
    ];
    expect(interpolateAnchorCol(anchors, 0)).toBe(4);
    expect(interpolateAnchorCol(anchors, 1)).toBe(20);
  });

  it('linearly interpolates between adjacent anchors', () => {
    const anchors = [
      { progress: 0, col: 0 },
      { progress: 0.25, col: 8 },
      { progress: 1, col: 20 },
    ];
    expect(interpolateAnchorCol(anchors, 0.125)).toBeCloseTo(4, 4);
    expect(interpolateAnchorCol(anchors, 0.5)).toBeCloseTo(12, 4);
    expect(interpolateAnchorCol(anchors, 0.75)).toBeCloseTo(16, 4);
  });
});
