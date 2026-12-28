import { describe, expect, it } from 'vitest';
import {
  SUPPORTED_SIXTEENTH_UNITS,
  buildTempoGrid,
  computeSharedBarShiftSixteenths,
  decodeBeatThisLogits,
  decomposeSixteenthUnits,
  estimateTempoGrid,
  quantizeDrumNotesToSlices,
  quantizeNotesToSlices,
} from '../beatTracker';
import type { TranscribedNote } from '../types';

function makePulseNotes(bpm: number, count: number, offsetSec = 0): TranscribedNote[] {
  const beatSec = 60 / bpm;
  const notes: TranscribedNote[] = [];
  for (let i = 0; i < count; i++) {
    const startSec = offsetSec + i * beatSec;
    notes.push({
      midi: 64 + (i % 4),
      startSec,
      endSec: startSec + beatSec * 0.8,
      amplitude: i % 4 === 0 ? 1.0 : 0.65,
    });
  }
  return notes;
}

describe('beatTracker', () => {
  it('recovers BPM accurately across slow, medium, and fast tempos', () => {
    for (const targetBpm of [90, 120, 155]) {
      const notes = makePulseNotes(targetBpm, 16, 0.25);
      const grid = estimateTempoGrid(notes);
      expect(Math.abs(grid.bpm - targetBpm)).toBeLessThanOrEqual(2);
    }
  });

  it('honors user BPM override and aligns downbeat phase for 4/4, 3/4, and 6/8', () => {
    const offsetSec = 0.4;
    const notes44 = makePulseNotes(120, 16, offsetSec);
    const grid44 = estimateTempoGrid(notes44, { timeSignature: '4/4' });
    expect(grid44.beatsPerBar).toBe(4);
    expect(grid44.sixteenthsPerBar).toBe(16);
    expect(Math.abs((grid44.downbeatOffsetSec - offsetSec) % (60 / 120 * 4))).toBeLessThan(0.05);

    // Accent every 3 beats for 3/4 waltz
    const beatSec = 60 / 110;
    const notes34: TranscribedNote[] = Array.from({ length: 12 }, (_, i) => ({
      midi: 60 + (i % 3),
      startSec: 0.2 + i * beatSec,
      endSec: 0.2 + i * beatSec + beatSec * 0.75,
      amplitude: i % 3 === 0 ? 1.0 : 0.5,
    }));
    const grid34 = estimateTempoGrid(notes34, { bpmOverride: 110, timeSignature: '3/4' });
    expect(grid34.bpm).toBe(110);
    expect(grid34.sixteenthsPerBar).toBe(12);
    expect(Math.abs(grid34.downbeatOffsetSec - 0.2)).toBeLessThan(0.05);

    const grid68 = estimateTempoGrid(notes34, { bpmOverride: 110, timeSignature: '6/8' });
    expect(grid68.beatsPerBar).toBe(6);
    expect(grid68.sixteenthsPerBar).toBe(12);
  });

  it('decomposes every sixteenth count 1..16 onto VGTab supported durations', () => {
    const valid = new Set(SUPPORTED_SIXTEENTH_UNITS.map((u) => u.units));
    for (let n = 1; n <= 16; n++) {
      const parts = decomposeSixteenthUnits(n);
      const sum = parts.reduce((acc, p) => acc + p.units, 0);
      expect(sum).toBe(n);
      for (const p of parts) {
        expect(valid.has(p.units)).toBe(true);
      }
    }
  });

  it('quantizes notes into bars summing strictly to sixteenthsPerBar with supported tokens only', () => {
    const valid = new Set(SUPPORTED_SIXTEENTH_UNITS.map((u) => u.units));
    const notes: TranscribedNote[] = [
      { midi: 64, startSec: 0.0, endSec: 0.37, amplitude: 0.9 }, // dotted 8th
      { midi: 67, startSec: 0.375, endSec: 0.62, amplitude: 0.8 },
      { midi: 69, startSec: 0.75, endSec: 1.0, amplitude: 0.85 },
      { midi: 71, startSec: 1.125, endSec: 1.25, amplitude: 0.75 },
      { midi: 72, startSec: 1.5, endSec: 2.25, amplitude: 0.9 },
    ];

    for (const ts of ['4/4', '3/4', '6/8'] as const) {
      const grid = estimateTempoGrid(notes, { bpmOverride: 120, timeSignature: ts });
      const slices = quantizeNotesToSlices(notes, grid);
      expect(slices.length).toBeGreaterThan(0);

      const barTotals = new Map<number, number>();
      for (const s of slices) {
        expect(valid.has(s.durationSixteenths)).toBe(true);
        barTotals.set(s.barIndex, (barTotals.get(s.barIndex) ?? 0) + s.durationSixteenths);
      }
      for (const total of barTotals.values()) {
        expect(total).toBe(grid.sixteenthsPerBar);
      }
    }
  });

  it('decodes Beat This! 50 fps logits and snaps downbeats within 70 ms', () => {
    const fps = 50;
    const totalFrames = 250; // 5 seconds
    const beatLogits = new Float32Array(totalFrames).fill(-5);
    const downbeatLogits = new Float32Array(totalFrames).fill(-5);

    // Beats at 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0s
    for (let k = 1; k <= 8; k++) {
      beatLogits[k * 25] = 4.5;
    }
    // Downbeat slightly offset (+2 frames = +40 ms) -> must snap to beat 1 (0.5s) and beat 5 (2.5s)
    downbeatLogits[27] = 4.0;
    downbeatLogits[123] = 4.0;

    const decoded = decodeBeatThisLogits(beatLogits, downbeatLogits, fps, 0.5);
    expect(decoded.beatTimesSec.length).toBe(8);
    expect(decoded.downbeatTimesSec.length).toBe(2);
    expect(Math.abs(decoded.downbeatTimesSec[0] - 0.5)).toBeLessThan(0.01);
    expect(Math.abs(decoded.downbeatTimesSec[1] - 2.5)).toBeLessThan(0.01);
  });

  it('segments 5/4, 7/8, 6/8, and rubato/accelerando neural beat grids accurately', () => {
    // Bar 0: 5/4 (5 beats @ 0.5s = 2.5s -> 120 BPM)
    // Bar 1: 7/8 (7 eighth-beats @ 0.25s = 1.75s -> 120 BPM)
    // Bar 2: 6/8 accelerando (6 eighth-beats @ 0.20s = 1.20s -> 150 BPM)
    const beatTimesSec: number[] = [
      0.0, 0.5, 1.0, 1.5, 2.0,
      2.5, 2.75, 3.0, 3.25, 3.5, 3.75, 4.0,
      4.25, 4.45, 4.65, 4.85, 5.05, 5.25,
      5.45,
    ];
    const downbeatTimesSec = [0.0, 2.5, 4.25, 5.45];
    const notes: TranscribedNote[] = [
      { midi: 64, startSec: 0.0, endSec: 0.45, amplitude: 0.9 },
      { midi: 67, startSec: 2.0, endSec: 2.45, amplitude: 0.9 },
      { midi: 69, startSec: 2.5, endSec: 2.72, amplitude: 0.9 },
      { midi: 71, startSec: 4.25, endSec: 4.44, amplitude: 0.9 },
      { midi: 72, startSec: 4.85, endSec: 5.04, amplitude: 0.9 },
    ];

    const grid = buildTempoGrid(notes, {
      neuralBeats: { beatTimesSec, downbeatTimesSec },
    });
    expect(grid.source).toBe('neural');
    expect(grid.bars?.length).toBe(3);
    expect(grid.meterSequence).toEqual(['5/4', '7/8', '6/8']);
    expect(grid.bars![0].sixteenthsPerBar).toBe(20);
    expect(grid.bars![1].sixteenthsPerBar).toBe(14);
    expect(grid.bars![2].sixteenthsPerBar).toBe(12);
    expect(grid.bars![0].bpm).toBe(120);
    expect(grid.bars![2].bpm).toBe(150);

    const slices = quantizeNotesToSlices(notes, grid);
    const barTotals = new Map<number, number>();
    const barExpected = new Map(grid.bars!.map((b) => [b.barIndex, b.sixteenthsPerBar]));
    for (const s of slices) {
      barTotals.set(s.barIndex, (barTotals.get(s.barIndex) ?? 0) + s.durationSixteenths);
    }
    for (const [bIdx, total] of barTotals) {
      expect(total).toBe(barExpected.get(bIdx));
    }

    // Confirm local beat quantization places 4.85s (beat 3 of rubato bar 2) at offset 6 sixteenths
    const note72 = slices.find((s) => !s.isRest && s.notes.some((n) => n.midi === 72));
    expect(note72?.barIndex).toBe(2);
    expect(note72?.offsetInBarSixteenths).toBe(6);
  });

  it('falls back gracefully to Phase 1 autocorrelation when neural beats are omitted or sparse', () => {
    const notes = makePulseNotes(120, 12, 0.1);
    const g1 = buildTempoGrid(notes);
    expect(g1.source).toBe('autocorrelation');
    expect(Math.abs(g1.bpm - 120)).toBeLessThanOrEqual(2);

    const g2 = buildTempoGrid(notes, {
      neuralBeats: { beatTimesSec: [0.1], downbeatTimesSec: [] },
    });
    expect(g2.source).toBe('autocorrelation');
  });

  it('quantizes drum hits aligned to shared bar shift and uniform bar counts', () => {
    const grid = estimateTempoGrid(makePulseNotes(120, 8, 0), {
      bpmOverride: 120,
      timeSignature: '4/4',
    });
    const drumNotes: TranscribedNote[] = [
      { midi: 36, startSec: 0.0, endSec: 0.01, amplitude: 0.9 },
      { midi: 42, startSec: 0.0, endSec: 0.01, amplitude: 0.9 },
      { midi: 38, startSec: 0.5, endSec: 0.51, amplitude: 0.9 },
      { midi: 42, startSec: 0.5, endSec: 0.51, amplitude: 0.9 },
    ];
    const sharedShift = computeSharedBarShiftSixteenths(drumNotes, grid);
    const drums = quantizeDrumNotesToSlices(drumNotes, grid, {
      barShiftSixteenths: sharedShift,
      minBars: 2,
    });
    const barTotals = new Map<number, number>();
    for (const d of drums) {
      barTotals.set(d.barIndex, (barTotals.get(d.barIndex) ?? 0) + d.durationSixteenths);
    }
    expect(barTotals.get(0)).toBe(16);
    expect(barTotals.get(1)).toBe(16);
    const beat0 = drums.find((d) => d.barIndex === 0 && d.offsetInBarSixteenths === 0);
    expect(beat0?.hits).toContain(36);
    expect(beat0?.hits).toContain(42);
  });
});
