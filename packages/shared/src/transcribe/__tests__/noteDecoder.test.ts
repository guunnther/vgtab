import { describe, expect, it } from 'vitest';
import {
  BP_CONTOURS_PER_SEMITONE,
  BP_FFT_HOP,
  BP_HOP_SIZE,
  BP_KEEP_FRAMES,
  BP_LEADING_PAD_SAMPLES,
  BP_MIDI_OFFSET,
  BP_N_CONTOURS,
  BP_N_NOTES,
  BP_SAMPLE_RATE,
  BP_TRIM_FRAMES,
  computeGuitarMidiRange,
  decodeBasicPitchPosteriorgrams,
  inferOnsets,
  stitchedFrameToSeconds,
} from '../noteDecoder';
import { getTuningPreset, type BasicPitchPosteriorgrams } from '../types';

function makeEmptyPosteriorgrams(numFrames: number): BasicPitchPosteriorgrams {
  return {
    note: new Float32Array(numFrames * BP_N_NOTES),
    onset: new Float32Array(numFrames * BP_N_NOTES),
    contour: new Float32Array(numFrames * BP_N_CONTOURS),
    numFrames,
    durationSec: (numFrames * BP_FFT_HOP) / BP_SAMPLE_RATE,
  };
}

function paintNote(
  p: BasicPitchPosteriorgrams,
  midi: number,
  startFrame: number,
  endFrame: number,
  opts: { onsetVal?: number; frameVal?: number; contourShiftFn?: (offset: number, len: number) => number } = {},
) {
  const k = midi - BP_MIDI_OFFSET;
  const onsetVal = opts.onsetVal ?? 0.85;
  const frameVal = opts.frameVal ?? 0.8;
  const baseBin = k * BP_CONTOURS_PER_SEMITONE;

  if (onsetVal > 0 && startFrame >= 0 && startFrame < p.numFrames) {
    p.onset[startFrame * BP_N_NOTES + k] = onsetVal;
  }
  const len = endFrame - startFrame + 1;
  for (let t = startFrame; t <= endFrame && t < p.numFrames; t++) {
    p.note[t * BP_N_NOTES + k] = frameVal;
    // Simulate Basic Pitch's raw +1 bin sharp contour bias unless overridden
    const rawShift = opts.contourShiftFn ? opts.contourShiftFn(t - startFrame, len) : 1;
    const bin = Math.max(0, Math.min(BP_N_CONTOURS - 1, Math.round(baseBin + rawShift)));
    p.contour[t * BP_N_CONTOURS + bin] = 0.9;
  }
}

describe('noteDecoder', () => {
  it('eliminates Basic Pitch -188 sample/window temporal drift (< 1 ms error at 500s)', () => {
    // At ~500s, windowIdx = 304 -> 304 * 142 = 43,168 stitched frames
    const windowIdx = 304;
    const localFrame = 73;
    const stitchedIdx = windowIdx * BP_KEEP_FRAMES + localFrame;
    const exactSample =
      windowIdx * BP_HOP_SIZE + (localFrame + BP_TRIM_FRAMES) * BP_FFT_HOP - BP_LEADING_PAD_SAMPLES;
    const exactSec = exactSample / BP_SAMPLE_RATE;

    expect(exactSec).toBeGreaterThan(498);
    expect(exactSec).toBeLessThan(502);

    const mappedSec = stitchedFrameToSeconds(stitchedIdx);
    const errorMs = Math.abs(mappedSec - exactSec) * 1000;
    expect(errorMs).toBeLessThan(1.0);

    // Confirm naive formula drifts massively (> 2 seconds)
    const naiveSec = (stitchedIdx * BP_FFT_HOP) / BP_SAMPLE_RATE;
    expect(Math.abs(naiveSec - exactSec)).toBeGreaterThan(2.0);
  });

  it('centers Basic Pitch +33.3 cent contour bias using bendOffset = -1', () => {
    const p = makeEmptyPosteriorgrams(60);
    // Pure unbent A4 (MIDI 69) whose raw contour peaks at baseBin + 1
    paintNote(p, 69, 10, 35, { contourShiftFn: () => 1 });

    const notes = decodeBasicPitchPosteriorgrams(p);
    expect(notes.length).toBe(1);
    expect(notes[0].midi).toBe(69);
    expect(notes[0].bendQuarterTones).toBeUndefined();
    expect(notes[0].bendRelease).toBeUndefined();
    expect(notes[0].bendPeakBins ?? 0).toBe(0);
  });

  it('detects half-step bends (2), whole-step bends (4), and bend releases', () => {
    const p = makeEmptyPosteriorgrams(120);
    // Half-step bend: rises +3 bins above centered baseline (+4 raw with +1 bias)
    paintNote(p, 64, 5, 25, {
      contourShiftFn: (i, len) => (i >= len / 3 ? 1 + 3 : 1),
    });
    // Whole-step bend + release: rises +6 bins (+7 raw), then drops back to centered (1 raw)
    paintNote(p, 67, 40, 75, {
      contourShiftFn: (i, len) => {
        if (i < len * 0.25) return 1;
        if (i < len * 0.65) return 1 + 6;
        return 1;
      },
    });
    // Sub-threshold +1.0 bin wiggle (2 raw) must NOT trigger a bend
    paintNote(p, 69, 85, 110, {
      contourShiftFn: (i, len) => (i > len / 2 ? 1 + 1 : 1),
    });

    const notes = decodeBasicPitchPosteriorgrams(p);
    expect(notes.length).toBe(3);

    expect(notes[0].midi).toBe(64);
    expect(notes[0].bendQuarterTones).toBe(2);
    expect(notes[0].bendRelease).toBe(false);

    expect(notes[1].midi).toBe(67);
    expect(notes[1].bendQuarterTones).toBe(4);
    expect(notes[1].bendRelease).toBe(true);

    expect(notes[2].midi).toBe(69);
    expect(notes[2].bendQuarterTones).toBeUndefined();
  });

  it('supports inferOnsets, melodiaTrick, minNoteDurationSec, and dynamic tuning/capo MIDI ranges', () => {
    const p = makeEmptyPosteriorgrams(100);
    // Steep frame rise without neural onset -> caught by inferOnsets
    paintNote(p, 55, 10, 25, { onsetVal: 0, frameVal: 0.85 });
    // Soft onset peak for a tiny 3-frame (~35ms) blip -> filtered out by 0.08s default
    paintNote(p, 60, 40, 42, { onsetVal: 0.9, frameVal: 0.8 });
    // Sub-bass MIDI 36 (below Standard E2=40) -> filtered in Standard, kept in 4-String Bass
    paintNote(p, 36, 55, 75, { onsetVal: 0.9, frameVal: 0.85 });
    // Low D2 (MIDI 38) -> filtered in Standard, kept in Drop D
    paintNote(p, 38, 78, 95, { onsetVal: 0.9, frameVal: 0.85 });

    // Confirm inferOnsets elevates the onset probability at frame 10 for MIDI 55
    const baseOnsets = p.onset.slice();
    baseOnsets[55 - BP_MIDI_OFFSET] = 0; // keep nonzero overall via note 60
    const enhanced = inferOnsets(p.onset, p.note, p.numFrames, 2);
    expect(enhanced[10 * BP_N_NOTES + (55 - BP_MIDI_OFFSET)]).toBeGreaterThan(0.5);

    const std = getTuningPreset('standard');
    const dropD = getTuningPreset('drop_d');
    const bass = getTuningPreset('bass_4');

    expect(computeGuitarMidiRange(std.tuningMidi, 0, 24)).toEqual({ minMidi: 40, maxMidi: 88 });
    expect(computeGuitarMidiRange(dropD.tuningMidi, 0, 24)).toEqual({ minMidi: 38, maxMidi: 88 });
    expect(computeGuitarMidiRange(std.tuningMidi, 2, 22)).toEqual({ minMidi: 42, maxMidi: 86 });

    const stdNotes = decodeBasicPitchPosteriorgrams(p, {
      tuningMidi: std.tuningMidi,
      capo: 0,
    });
    expect(stdNotes.map((n) => n.midi)).toEqual([55]);

    const dropDNotes = decodeBasicPitchPosteriorgrams(p, {
      tuningMidi: dropD.tuningMidi,
      capo: 0,
    });
    expect(dropDNotes.map((n) => n.midi)).toEqual([55, 38]);

    const bassNotes = decodeBasicPitchPosteriorgrams(p, {
      tuningMidi: bass.tuningMidi,
      capo: 0,
    });
    expect(bassNotes.map((n) => n.midi)).toEqual([55, 36, 38]);
  });

  it('recovers sustained notes via melodiaTrick when inferOnsets is disabled', () => {
    const p = makeEmptyPosteriorgrams(60);
    // Gradual sustain with zero onset spikes
    const k = 62 - BP_MIDI_OFFSET;
    for (let t = 15; t <= 40; t++) {
      p.note[t * BP_N_NOTES + k] = 0.72;
    }

    const withMelodia = decodeBasicPitchPosteriorgrams(p, {
      inferOnsets: false,
      melodiaTrick: true,
    });
    expect(withMelodia.length).toBe(1);
    expect(withMelodia[0].midi).toBe(62);

    const withoutMelodia = decodeBasicPitchPosteriorgrams(p, {
      inferOnsets: false,
      melodiaTrick: false,
    });
    expect(withoutMelodia.length).toBe(0);
  });
});
