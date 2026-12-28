import { describe, expect, it } from 'vitest';
import {
  BP_CONTOURS_PER_SEMITONE,
  BP_KEEP_FRAMES,
  BP_MIDI_OFFSET,
  BP_N_CONTOURS,
  stitchedFrameToSeconds,
} from '../noteDecoder';
import {
  enrichNotesWithBends,
  secondsToStitchedFrameRange,
} from '../bendEnricher';
import type { TranscribedNote } from '../types';

function makeContour(numFrames: number): Float32Array {
  return new Float32Array(numFrames * BP_N_CONTOURS);
}

function paintContourBin(
  contour: Float32Array,
  frame: number,
  rawBin: number,
  activation = 0.9,
): void {
  if (rawBin >= 0 && rawBin < BP_N_CONTOURS) {
    contour[frame * BP_N_CONTOURS + rawBin] = activation;
  }
}

describe('bendEnricher', () => {
  it('aligns timestamps to < 1 ms at 500s eliminating Basic Pitch -188 sample/window drift', () => {
    const targetSec = 500.0;
    const totalFrames = 45_000; // > 520s at 22,050 / 256
    const { startFrame } = secondsToStitchedFrameRange(targetSec, targetSec + 0.5, totalFrames);
    const mappedSec = stitchedFrameToSeconds(startFrame);
    // Single frame step is ~11.6 ms (256/22050); verify exact inverse match against nearest frame
    const roundTrip = secondsToStitchedFrameRange(mappedSec, mappedSec + 0.2, totalFrames);
    expect(roundTrip.startFrame).toBe(startFrame);
    expect(Math.abs(stitchedFrameToSeconds(roundTrip.startFrame) - mappedSec)).toBeLessThan(0.001);

    // Check window boundary frame strictly > 300 windows in
    const boundaryFrame = 305 * BP_KEEP_FRAMES;
    const boundarySec = stitchedFrameToSeconds(boundaryFrame);
    const inv = secondsToStitchedFrameRange(boundarySec, boundarySec + 0.1, totalFrames);
    expect(Math.abs(stitchedFrameToSeconds(inv.startFrame) - boundarySec)).toBeLessThan(0.001);
  });

  it('applies bendOffset = -1 so in-tune notes peaking at raw bin base+1 emit no false bends', () => {
    const numFrames = 80;
    const contour = makeContour(numFrames);
    const midi = 64; // E4
    // Raw Basic Pitch in-tune bin is shifted +1 sharp: (midi - 21) * 3 + 1
    const rawInTuneBin = (midi - BP_MIDI_OFFSET) * BP_CONTOURS_PER_SEMITONE + 1;
    for (let f = 0; f < numFrames; f++) {
      paintContourBin(contour, f, rawInTuneBin, 0.92);
    }

    const input: TranscribedNote[] = [
      { midi, startSec: stitchedFrameToSeconds(5), endSec: stitchedFrameToSeconds(45), amplitude: 0.85 },
    ];
    const enriched = enrichNotesWithBends(input, contour, numFrames);

    // MuScriptor pitch and boundaries remain untouched
    expect(enriched[0].midi).toBe(midi);
    expect(enriched[0].startSec).toBe(input[0].startSec);
    expect(enriched[0].endSec).toBe(input[0].endSec);
    expect(enriched[0].bendQuarterTones).toBeUndefined();
    expect(enriched[0].bendRelease).toBeUndefined();
    expect(enriched[0].vibrato).toBeUndefined();
  });

  it('detects half-step bends, whole-step bends, and bend-release without altering MuScriptor notes', () => {
    const numFrames = 140;
    const contour = makeContour(numFrames);
    const midi = 62; // D4
    const center = (midi - BP_MIDI_OFFSET) * BP_CONTOURS_PER_SEMITONE + 1; // raw in-tune bin

    // Note 1 (frames 5..35): half-step bend (+3 contour bins = +1 semitone = 2 quarter-tones)
    for (let f = 5; f < 15; f++) paintContourBin(contour, f, center);
    for (let f = 15; f < 35; f++) paintContourBin(contour, f, center + 3);

    // Note 2 (frames 45..80): whole-step bend (+6 contour bins = +2 semitones = 4 quarter-tones)
    for (let f = 45; f < 55; f++) paintContourBin(contour, f, center);
    for (let f = 55; f < 80; f++) paintContourBin(contour, f, center + 6);

    // Note 3 (frames 90..130): whole-step bend + release back to 0 (7b9r7)
    for (let f = 90; f < 100; f++) paintContourBin(contour, f, center);
    for (let f = 100; f < 115; f++) paintContourBin(contour, f, center + 6);
    for (let f = 115; f < 130; f++) paintContourBin(contour, f, center);

    const input: TranscribedNote[] = [
      { midi, startSec: stitchedFrameToSeconds(5), endSec: stitchedFrameToSeconds(35), amplitude: 0.85 },
      { midi, startSec: stitchedFrameToSeconds(45), endSec: stitchedFrameToSeconds(80), amplitude: 0.85 },
      { midi, startSec: stitchedFrameToSeconds(90), endSec: stitchedFrameToSeconds(130), amplitude: 0.85 },
    ];
    const out = enrichNotesWithBends(input, contour, numFrames);

    expect(out[0].bendQuarterTones).toBe(2);
    expect(out[0].bendRelease).toBeUndefined();
    expect(out[0].midi).toBe(midi);

    expect(out[1].bendQuarterTones).toBe(4);
    expect(out[1].bendRelease).toBeUndefined();

    expect(out[2].bendQuarterTones).toBe(4);
    expect(out[2].bendRelease).toBe(true);
    expect(out[2].startSec).toBe(input[2].startSec);
    expect(out[2].endSec).toBe(input[2].endSec);
  });

  it('detects cyclical vibrato (>= 2 reversals of >= 0.8 bins) without false bend tags', () => {
    const numFrames = 80;
    const contour = makeContour(numFrames);
    const midi = 67; // G4
    const center = (midi - BP_MIDI_OFFSET) * BP_CONTOURS_PER_SEMITONE + 1;
    // Oscillate -1, +1, -1, +1, -1, +1 bins (swing = 2 bins >= 0.8)
    const pattern = [0, 1, 0, -1, 0, 1, 0, -1, 0, 1, 0, -1, 0, 1, 0, -1, 0, 1, 0, -1];
    for (let i = 0; i < pattern.length; i++) {
      paintContourBin(contour, 10 + i, center + pattern[i], 0.9);
      paintContourBin(contour, 10 + i, center + pattern[i] + (pattern[i] >= 0 ? 1 : -1), 0.1);
    }

    const input: TranscribedNote[] = [
      { midi, startSec: stitchedFrameToSeconds(10), endSec: stitchedFrameToSeconds(30), amplitude: 0.85 },
    ];
    const out = enrichNotesWithBends(input, contour, numFrames);
    expect(out[0].vibrato).toBe(true);
    expect(out[0].bendQuarterTones).toBeUndefined();
  });
});
