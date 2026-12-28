import { describe, expect, it } from 'vitest';
import {
  FrettingTransformerSolver,
  ViterbiFingeringSolver,
  isPlayableFretting,
  validateAndRepairFingering,
} from '../tabFingering';
import { OpenFretTokenizer } from '../openFretTokenizer';
import { getTuningPreset, type FrettedSlice, type QuantizedNoteSlice } from '../types';

function makeChordSlice(barIndex: number, offset: number, midis: number[]): QuantizedNoteSlice {
  return {
    barIndex,
    offsetInBarSixteenths: offset,
    durationSixteenths: 4,
    durationDenom: 4,
    dotted: false,
    isRest: false,
    notes: midis.map((midi) => ({ midi, amplitude: 0.85 })),
  };
}

function makeRestSlice(barIndex: number, offset: number, dur = 4): QuantizedNoteSlice {
  return {
    barIndex,
    offsetInBarSixteenths: offset,
    durationSixteenths: dur as 4,
    durationDenom: 4,
    dotted: false,
    isRest: true,
    notes: [],
  };
}

function frettedSpan(frets: number[]): number {
  const f = frets.filter((x) => x > 0);
  if (f.length <= 1) return 0;
  return Math.max(...f) - Math.min(...f);
}

describe('ViterbiFingeringSolver', () => {
  const solver = new ViterbiFingeringSolver(24);
  const std = getTuningPreset('standard');
  const dropD = getTuningPreset('drop_d');

  it('prefers open voicings for open guitar chords (Em, G, C)', () => {
    const slices: QuantizedNoteSlice[] = [
      makeChordSlice(0, 0, [40, 47, 52, 55, 59, 64]), // Open Em
      makeChordSlice(0, 4, [43, 47, 50, 55, 59, 67]), // Open G
      makeChordSlice(0, 8, [48, 52, 55, 60, 64]), // Open C
    ];

    const result = solver.solve(slices, { tuningMidi: [...std.tuningMidi], capo: 0 });
    expect(result.length).toBe(3);

    // Every chord must conserve exact pitches, avoid duplicate strings, and stay low-fret
    for (let i = 0; i < result.length; i++) {
      const s = result[i];
      expect(s.notes.length).toBe(slices[i].notes.length);
      const usedStrings = new Set(s.notes.map((n) => n.stringIndex));
      expect(usedStrings.size).toBe(s.notes.length);
      expect(frettedSpan(s.notes.map((n) => n.fret))).toBeLessThanOrEqual(4);
      expect(Math.max(...s.notes.map((n) => n.fret))).toBeLessThanOrEqual(4);
      for (const n of s.notes) {
        expect(std.tuningMidi[n.stringIndex] + n.fret).toBe(n.midi);
      }
    }
    // Em must use open strings throughout
    expect(result[0].notes.filter((n) => n.fret === 0).length).toBe(4);
  });

  it('keeps scalar runs in a compact hand position with no >5-fret leaps', () => {
    // A minor pentatonic box around fret 5..8 (A3=57, C4=60, D4=62, E4=64, G4=67, A4=69)
    const run = [57, 60, 62, 64, 67, 69, 67, 64, 62, 60, 57];
    const slices = run.map((m, idx) => ({
      barIndex: Math.floor(idx / 4),
      offsetInBarSixteenths: (idx % 4) * 2,
      durationSixteenths: 2,
      durationDenom: 8 as const,
      dotted: false,
      isRest: false,
      notes: [{ midi: m, amplitude: 0.8 }],
    }));

    const result = solver.solve(slices, { tuningMidi: [...std.tuningMidi], capo: 0 });
    const fretted = result.map((s) => s.notes[0].fret).filter((f) => f > 0);
    expect(Math.max(...fretted) - Math.min(...fretted)).toBeLessThanOrEqual(5);
  });

  it('handles Drop D riffs on the low D2 string without >4-fret stretches below fret 5', () => {
    const slices: QuantizedNoteSlice[] = [
      makeChordSlice(0, 0, [38, 45, 50]), // Open D5 power chord
      makeChordSlice(0, 4, [41, 48, 53]), // F5 power chord (fret 3)
      makeChordSlice(0, 8, [43, 50, 55]), // G5 power chord (fret 5)
      makeChordSlice(0, 12, [38, 45, 50]), // Back to open D5
    ];

    const result = solver.solve(slices, { tuningMidi: [...dropD.tuningMidi], capo: 0 });
    // Low D (MIDI 38) must be assigned to stringIndex 5 (lowest string), fret 0
    const lowDNote = result[0].notes.find((n) => n.midi === 38);
    expect(lowDNote?.stringIndex).toBe(5);
    expect(lowDNote?.fret).toBe(0);

    for (const s of result) {
      const frets = s.notes.map((n) => n.fret);
      const nonZero = frets.filter((f) => f > 0);
      const span = frettedSpan(frets);
      expect(span).toBeLessThanOrEqual(5);
      if (nonZero.length > 0 && Math.min(...nonZero) < 5) {
        expect(span).toBeLessThanOrEqual(4);
      }
    }
  });

  it('carries anchorFret across rests/open strings and preserves same-note string continuity', () => {
    const slices: QuantizedNoteSlice[] = [
      makeChordSlice(0, 0, [71]), // High B4 (fret 7 on high e or fret 12 on B)
      makeRestSlice(0, 4, 4),
      makeChordSlice(0, 8, [64]), // Open high E4 (all open)
      makeChordSlice(0, 12, [71]), // Repeated B4
    ];
    const result = solver.solve(slices, { tuningMidi: [...std.tuningMidi], capo: 0 });
    expect(result[1].anchorFret).toBe(result[0].anchorFret);
    expect(result[2].anchorFret).toBe(result[0].anchorFret);

    // Repeating exact MIDI 67 back-to-back must stay on the exact same string
    const repeats = [67, 67, 67].map((m, i) => makeChordSlice(0, i * 4, [m]));
    const repRes = solver.solve(repeats, { tuningMidi: [...std.tuningMidi], capo: 0 });
    expect(repRes[1].notes[0].stringIndex).toBe(repRes[0].notes[0].stringIndex);
    expect(repRes[2].notes[0].stringIndex).toBe(repRes[0].notes[0].stringIndex);
  });

  it('validateAndRepairFingering catches dup-string, out-of-range, pitch mismatch, and impossible stretch', () => {
    const source: QuantizedNoteSlice[] = [
      // 0: valid anchor (fret 5 on string 0 = A4=69)
      makeChordSlice(0, 0, [69]),
      // 1: adversarial duplicate string collision (both on stringIndex 2)
      makeChordSlice(0, 4, [60, 64]),
      // 2: adversarial impossible stretch (B2=47 @ E fret 5 + G4=67 @ D fret 15 -> span 10),
      // which has easy playable alternatives with capo 2 (e.g. A fret 0 + high e fret 1).
      makeChordSlice(0, 8, [47, 67]),
      // 3: adversarial out-of-range fret (fret 25 > 22 - capo 2 = 20)
      makeChordSlice(0, 12, [64]),
      // 4: adversarial pitch mismatch (says midi 64 on string 0 fret 5 -> actually 71 with capo 2)
      makeChordSlice(1, 0, [64]),
    ];

    const badCandidates: FrettedSlice[] = [
      {
        ...source[0],
        anchorFret: 3,
        notes: [{ stringIndex: 0, alphaString: 1, fret: 3, midi: 69 }], // 64+2+3=69 valid
      },
      {
        ...source[1],
        anchorFret: 5,
        notes: [
          { stringIndex: 2, alphaString: 3, fret: 3, midi: 60 },
          { stringIndex: 2, alphaString: 3, fret: 7, midi: 64 }, // duplicate string!
        ],
      },
      {
        ...source[2],
        anchorFret: 5,
        notes: [
          { stringIndex: 5, alphaString: 6, fret: 5, midi: 47 }, // 40+2+5=47
          { stringIndex: 3, alphaString: 4, fret: 15, midi: 67 }, // 50+2+15=67, stretch 10!
        ],
      },
      {
        ...source[3],
        anchorFret: 25,
        notes: [{ stringIndex: 5, alphaString: 6, fret: 22, midi: 64 }], // > maxFret 22 - capo 2 = 20!
      },
      {
        ...source[4],
        anchorFret: 5,
        notes: [{ stringIndex: 0, alphaString: 1, fret: 5, midi: 64 }], // pitch mismatch!
      },
    ];

    const repaired = validateAndRepairFingering(badCandidates, source, {
      tuningMidi: [...std.tuningMidi],
      capo: 2,
      maxFret: 22,
    });
    expect(repaired.totalActiveSlices).toBe(5);
    expect(repaired.repairedCount).toBe(4); // slices 1,2,3,4 repaired; slice 0 preserved

    // Slice 0 preserved untouched
    expect(repaired.slices[0].notes[0].fret).toBe(3);

    // Every single repaired slice must conserve pitch, distinct strings, bounds & stretch
    for (let i = 0; i < repaired.slices.length; i++) {
      const s = repaired.slices[i];
      const used = new Set(s.notes.map((n) => n.stringIndex));
      expect(used.size).toBe(s.notes.length);
      expect(isPlayableFretting(s.notes)).toBe(true);
      for (const n of s.notes) {
        expect(n.fret).toBeGreaterThanOrEqual(0);
        expect(n.fret).toBeLessThanOrEqual(20);
        expect(std.tuningMidi[n.stringIndex] + 2 + n.fret).toBe(n.midi);
      }
    }
  });

  it('FrettingTransformerSolver runs via OpenFretTokenizer and guards invalid mock predictions', async () => {
    const tokenizer = OpenFretTokenizer.fromJson({
      vocab: {
        '[PAD]': 0,
        '[UNK]': 1,
        '[BOS]': 2,
        '[EOS]': 3,
        CAPO_0: 4,
        TUNING_40: 5,
        TUNING_45: 6,
        TUNING_50: 7,
        TUNING_55: 8,
        TUNING_59: 9,
        TUNING_64: 10,
        NO_64: 11,
        NF_64: 12,
        NO_69: 13,
        NF_69: 14,
        TS_4: 15,
        TAB_1_0: 16, // valid open high E (MIDI 64)
        TAB_1_5: 17, // valid fret 5 high E (MIDI 69)
        TAB_6_24: 18, // invalid fret (> 22) -> repaired by Viterbi!
      },
    });

    const mockRunner = {
      runWindow: async () => [16, 15, 18, 3],
    };

    const neuralSolver = new FrettingTransformerSolver(mockRunner, tokenizer, 4);
    const slices = [
      makeChordSlice(0, 0, [64]),
      {
        ...makeChordSlice(0, 4, [69]),
        notes: [{ midi: 69, amplitude: 0.9, vibrato: true }],
      },
    ];
    const out = await neuralSolver.solve(slices, { tuningMidi: [...std.tuningMidi], capo: 0 });

    expect(out.length).toBe(2);
    expect(out[0].notes[0]).toMatchObject({ stringIndex: 0, fret: 0, midi: 64 });
    expect(out[1].notes[0].midi).toBe(69);
    expect(out[1].notes[0].fret).toBeLessThanOrEqual(22);
    expect(out[1].notes[0].vibrato).toBe(true);
    expect(neuralSolver.lastRepairStats?.repairedCount).toBe(1);
  });
});
