import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import { parseAsciiTab } from '../../asciiParser';
import { compileAsciiToAlphaTex } from '../../asciiPlayback';
import {
  DEFAULT_TEMPO_CHANGE_THRESHOLD_BPM,
  emitAlphaTex,
  emitMultiTrackAlphaTex,
  frettedBarsToAsciiTab,
} from '../alphaTexEmitter';
import { getTuningPreset, type FrettedSlice, type TempoGrid } from '../types';

function makeGrid(bpm: number, timeSignature: '4/4' | '3/4' | '6/8'): TempoGrid {
  const sixteenthsPerBar = timeSignature === '4/4' ? 16 : 12;
  return {
    bpm,
    timeSignature,
    beatsPerBar: timeSignature === '3/4' ? 3 : timeSignature === '6/8' ? 6 : 4,
    sixteenthsPerBar,
    downbeatOffsetSec: 0,
    sixteenthDurationSec: 60 / bpm / 4,
  };
}

describe('alphaTexEmitter', () => {
  const std = getTuningPreset('standard');
  const dropD = getTuningPreset('drop_d');
  const bass = getTuningPreset('bass_4');

  const sampleSlices: FrettedSlice[] = [
    // Bar 0 (4/4 = 16 sixteenths): dotted quarter + eighth + chord quarter + rest + quarter bend-release
    {
      barIndex: 0,
      offsetInBarSixteenths: 0,
      durationSixteenths: 6,
      durationDenom: 4,
      dotted: true,
      isRest: false,
      anchorFret: 5,
      notes: [{ stringIndex: 2, alphaString: 3, fret: 5, midi: 60 }],
    },
    {
      barIndex: 0,
      offsetInBarSixteenths: 6,
      durationSixteenths: 2,
      durationDenom: 8,
      dotted: false,
      isRest: false,
      anchorFret: 7,
      notes: [{ stringIndex: 2, alphaString: 3, fret: 7, midi: 62, bendQuarterTones: 2 }],
    },
    {
      barIndex: 0,
      offsetInBarSixteenths: 8,
      durationSixteenths: 4,
      durationDenom: 4,
      dotted: false,
      isRest: false,
      anchorFret: 5,
      notes: [
        { stringIndex: 3, alphaString: 4, fret: 7, midi: 57 },
        { stringIndex: 4, alphaString: 5, fret: 7, midi: 52 },
        { stringIndex: 5, alphaString: 6, fret: 5, midi: 45 },
      ],
    },
    {
      barIndex: 0,
      offsetInBarSixteenths: 12,
      durationSixteenths: 4,
      durationDenom: 4,
      dotted: false,
      isRest: false,
      anchorFret: 7,
      notes: [
        {
          stringIndex: 1,
          alphaString: 2,
          fret: 8,
          midi: 67,
          bendQuarterTones: 4,
          bendRelease: true,
        },
      ],
    },
    // Bar 1 (4/4 = 16 sixteenths): rest + dotted half
    {
      barIndex: 1,
      offsetInBarSixteenths: 0,
      durationSixteenths: 4,
      durationDenom: 4,
      dotted: false,
      isRest: true,
      anchorFret: 7,
      notes: [],
    },
    {
      barIndex: 1,
      offsetInBarSixteenths: 4,
      durationSixteenths: 12,
      durationDenom: 2,
      dotted: true,
      isRest: false,
      anchorFret: 5,
      notes: [
        { stringIndex: 0, alphaString: 1, fret: 5, midi: 69 },
        { stringIndex: 1, alphaString: 2, fret: 5, midi: 64 },
      ],
    },
  ];

  it('round-trips emitted alphaTex through AlphaTexImporter + Gp7Exporter with zero errors', () => {
    const tex = emitAlphaTex(sampleSlices, makeGrid(124, '4/4'), {
      title: 'Hero Solo Test',
      tuningMidi: std.tuningMidi,
      tuningNames: std.tuningNames,
      capo: 2,
    });

    expect(tex).toContain('\\title "Hero Solo Test"');
    expect(tex).toContain('\\tempo 124');
    expect(tex).toContain('\\instrument 25');
    expect(tex).toContain('\\tuning (E4 B3 G3 D3 A2 E2)');
    expect(tex).toContain('\\capo 2');
    expect(tex).toContain('{d}');
    expect(tex).toContain('{b (0 2)}');
    expect(tex).toContain('{b (0 4 0)}');
    expect(tex).toContain(':4 r');

    const settings = new alphaTab.Settings();
    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(tex, settings);
    const score = importer.readScore();

    expect(score.masterBars.length).toBe(2);
    expect(score.tracks.length).toBe(1);

    const gpBytes = new alphaTab.exporter.Gp7Exporter().export(score, settings);
    expect(gpBytes.byteLength).toBeGreaterThan(150);
    const reimported = alphaTab.importer.ScoreLoader.loadScoreFromBytes(gpBytes);
    expect(reimported.masterBars.length).toBe(2);
  });

  it('emits valid alphaTex for Drop D, 4-String Bass, 3/4, and 6/8', () => {
    const waltzSlices: FrettedSlice[] = [
      {
        barIndex: 0,
        offsetInBarSixteenths: 0,
        durationSixteenths: 12,
        durationDenom: 2,
        dotted: true,
        isRest: false,
        anchorFret: 0,
        notes: [{ stringIndex: 3, alphaString: 4, fret: 0, midi: 28 }],
      },
    ];
    const bassTex = emitAlphaTex(waltzSlices, makeGrid(96, '3/4'), {
      title: 'Bass Waltz',
      tuningMidi: bass.tuningMidi,
      tuningNames: bass.tuningNames,
    });
    expect(bassTex).toContain('\\instrument 33');
    expect(bassTex).toContain('\\tuning (G2 D2 A1 E1)');
    expect(bassTex).toContain('\\ts 3 4');

    const imp1 = new alphaTab.importer.AlphaTexImporter();
    imp1.initFromString(bassTex, new alphaTab.Settings());
    expect(imp1.readScore().masterBars.length).toBe(1);

    const dropDTex = emitAlphaTex(
      [
        {
          barIndex: 0,
          offsetInBarSixteenths: 0,
          durationSixteenths: 12,
          durationDenom: 2,
          dotted: true,
          isRest: false,
          anchorFret: 0,
          notes: [{ stringIndex: 5, alphaString: 6, fret: 0, midi: 38 }],
        },
      ],
      makeGrid(138, '6/8'),
      {
        title: 'Drop D Jig',
        tuningMidi: dropD.tuningMidi,
        tuningNames: dropD.tuningNames,
      },
    );
    expect(dropDTex).toContain('\\ts 6 8');
    expect(dropDTex).toContain('\\tuning (E4 B3 G3 D3 A2 D2)');

    const imp2 = new alphaTab.importer.AlphaTexImporter();
    imp2.initFromString(dropDTex, new alphaTab.Settings());
    expect(imp2.readScore().masterBars.length).toBe(1);
  });

  it('emits aligned 6-string ASCII tab that parses back cleanly with parseAsciiTab()', () => {
    const ascii = frettedBarsToAsciiTab(sampleSlices, makeGrid(124, '4/4'), {
      title: 'Hero Solo Test',
      tuningMidi: std.tuningMidi,
      tuningNames: std.tuningNames,
      stringLabels: std.stringLabels,
      capo: 2,
    });

    expect(ascii).toContain('Song: Hero Solo Test');
    expect(ascii).toContain('Tempo: 124 BPM');
    expect(ascii).toContain('Capo: 2');
    expect(ascii).toContain('7b8');
    expect(ascii).toContain('8b10r8');

    const blocks = parseAsciiTab(ascii);
    const staves = blocks.filter((b) => b.type === 'staff');
    expect(staves.length).toBe(1);
    expect(staves[0].strings.length).toBe(6);
    expect(staves[0].measures.length).toBe(2);

    // Every string row inside each bar must have exact identical character width
    for (const measure of staves[0].measures) {
      const widths = measure.map((r) => r.length);
      expect(new Set(widths).size).toBe(1);
    }

    // Round-trip ASCII back through VGTab's existing playback compiler
    const compiled = compileAsciiToAlphaTex(ascii, { title: 'Hero Solo Test' });
    expect(compiled.alphaTex).not.toBeNull();
    expect(compiled.totalBars).toBe(2);
  });

  it('compiles mixed meters (4/4 -> 7/8 -> 3/4) and mid-song tempo shifts through AlphaTexImporter + Gp7Exporter + MidiFileGenerator', () => {
    const mixedSlices: FrettedSlice[] = [
      // Bar 0: 4/4 @ 120 BPM (16 sixteenths)
      { barIndex: 0, offsetInBarSixteenths: 0, durationSixteenths: 4, durationDenom: 4, dotted: false, isRest: false, anchorFret: 5, timeSignature: '4/4', barBpm: 120, barSixteenths: 16, notes: [{ stringIndex: 0, alphaString: 1, fret: 5, midi: 69 }] },
      { barIndex: 0, offsetInBarSixteenths: 4, durationSixteenths: 4, durationDenom: 4, dotted: false, isRest: false, anchorFret: 5, timeSignature: '4/4', barBpm: 120, barSixteenths: 16, notes: [{ stringIndex: 0, alphaString: 1, fret: 7, midi: 71 }] },
      { barIndex: 0, offsetInBarSixteenths: 8, durationSixteenths: 8, durationDenom: 2, dotted: false, isRest: false, anchorFret: 5, timeSignature: '4/4', barBpm: 120, barSixteenths: 16, notes: [{ stringIndex: 0, alphaString: 1, fret: 8, midi: 72 }] },
      // Bar 1: 7/8 @ 144 BPM (14 sixteenths)
      { barIndex: 1, offsetInBarSixteenths: 0, durationSixteenths: 4, durationDenom: 4, dotted: false, isRest: false, anchorFret: 7, timeSignature: '7/8', barBpm: 144, barSixteenths: 14, notes: [{ stringIndex: 1, alphaString: 2, fret: 8, midi: 67 }] },
      { barIndex: 1, offsetInBarSixteenths: 4, durationSixteenths: 4, durationDenom: 4, dotted: false, isRest: false, anchorFret: 7, timeSignature: '7/8', barBpm: 144, barSixteenths: 14, notes: [{ stringIndex: 1, alphaString: 2, fret: 10, midi: 69 }] },
      { barIndex: 1, offsetInBarSixteenths: 8, durationSixteenths: 6, durationDenom: 4, dotted: true, isRest: false, anchorFret: 7, timeSignature: '7/8', barBpm: 144, barSixteenths: 14, notes: [{ stringIndex: 1, alphaString: 2, fret: 12, midi: 71 }] },
      // Bar 2: 3/4 @ 98 BPM (12 sixteenths)
      { barIndex: 2, offsetInBarSixteenths: 0, durationSixteenths: 4, durationDenom: 4, dotted: false, isRest: false, anchorFret: 5, timeSignature: '3/4', barBpm: 98, barSixteenths: 12, notes: [{ stringIndex: 2, alphaString: 3, fret: 5, midi: 60 }] },
      { barIndex: 2, offsetInBarSixteenths: 4, durationSixteenths: 8, durationDenom: 2, dotted: false, isRest: false, anchorFret: 5, timeSignature: '3/4', barBpm: 98, barSixteenths: 12, notes: [{ stringIndex: 2, alphaString: 3, fret: 7, midi: 62 }] },
    ];

    const grid: TempoGrid = {
      bpm: 120,
      timeSignature: '4/4',
      beatsPerBar: 4,
      sixteenthsPerBar: 16,
      downbeatOffsetSec: 0,
      sixteenthDurationSec: 0.125,
      source: 'neural',
      meterSequence: ['4/4', '7/8', '3/4'],
    };

    const tex = emitAlphaTex(mixedSlices, grid, {
      title: 'Odd Meter Boss Theme',
      tuningMidi: std.tuningMidi,
      tuningNames: std.tuningNames,
    });
    expect(tex).toContain('\\ts 4 4');
    expect(tex).toContain('\\ts 7 8');
    expect(tex).toContain('\\ts 3 4');
    expect(tex).toContain('\\tempo 144');
    expect(tex).toContain('\\tempo 98');

    const settings = new alphaTab.Settings();
    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(tex, settings);
    const score = importer.readScore();
    expect(score.masterBars.length).toBe(3);

    const gpBytes = new alphaTab.exporter.Gp7Exporter().export(score, settings);
    expect(gpBytes.byteLength).toBeGreaterThan(150);

    const midiFile = new alphaTab.midi.MidiFile();
    const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile);
    new alphaTab.midi.MidiFileGenerator(score, settings, handler).generate();
    const noteOns = midiFile.events.filter(
      (ev) => ev.type === alphaTab.midi.MidiEventType.NoteOn,
    ) as alphaTab.midi.NoteOnEvent[];
    expect(noteOns.length).toBe(8);
    // All 8 monophonic notes must fire at strictly distinct MIDI ticks (zero collisions!)
    const ticks = new Set(noteOns.map((e) => e.tick));
    expect(ticks.size).toBe(8);

    // ASCII emitter splits cleanly at meter/tempo changes and parses back cleanly
    const ascii = frettedBarsToAsciiTab(mixedSlices, grid, {
      title: 'Odd Meter Boss Theme',
      tuningMidi: std.tuningMidi,
      tuningNames: std.tuningNames,
      stringLabels: std.stringLabels,
    });
    expect(ascii).toContain('[Bar 2 - 7/8, 144 BPM]');
    expect(ascii).toContain('[Bar 3 - 3/4, 98 BPM]');
    const parsed = parseAsciiTab(ascii);
    const staves = parsed.filter((b) => b.type === 'staff');
    expect(staves.length).toBe(3);
  });

  it('round-trips multi-track band alphaTex (Guitar, Bass, Keys, Drums) through AlphaTexImporter + Gp7Exporter + MidiFileGenerator', () => {
    const grid = makeGrid(120, '4/4');
    const tex = emitMultiTrackAlphaTex(
      [
        {
          id: 'guitar',
          name: 'Guitar',
          shortName: 'Gtr',
          program: 25,
          kind: 'tab',
          tuningMidi: std.tuningMidi,
          tuningNames: std.tuningNames,
          frettedSlices: [
            {
              barIndex: 0,
              offsetInBarSixteenths: 0,
              durationSixteenths: 8,
              durationDenom: 2,
              dotted: false,
              isRest: false,
              anchorFret: 5,
              notes: [{ stringIndex: 5, alphaString: 6, fret: 5, midi: 45 }],
            },
            {
              barIndex: 0,
              offsetInBarSixteenths: 8,
              durationSixteenths: 8,
              durationDenom: 2,
              dotted: false,
              isRest: false,
              anchorFret: 5,
              notes: [{ stringIndex: 4, alphaString: 5, fret: 7, midi: 52 }],
            },
          ],
        },
        {
          id: 'bass',
          name: 'Bass',
          shortName: 'Bs',
          program: 33,
          kind: 'tab',
          tuningMidi: bass.tuningMidi,
          tuningNames: bass.tuningNames,
          frettedSlices: [
            {
              barIndex: 0,
              offsetInBarSixteenths: 0,
              durationSixteenths: 16,
              durationDenom: 1,
              dotted: false,
              isRest: false,
              anchorFret: 5,
              notes: [{ stringIndex: 3, alphaString: 4, fret: 5, midi: 33 }],
            },
          ],
        },
        {
          id: 'keys',
          name: 'Keys / Synth',
          shortName: 'Keys',
          program: 0,
          kind: 'pitched',
          pitchedSlices: [
            {
              barIndex: 0,
              offsetInBarSixteenths: 0,
              durationSixteenths: 16,
              durationDenom: 1,
              dotted: false,
              isRest: false,
              notes: [
                { midi: 60, amplitude: 0.85 },
                { midi: 64, amplitude: 0.85 },
                { midi: 67, amplitude: 0.85 },
              ],
            },
          ],
        },
        {
          id: 'drums',
          name: 'Drums',
          shortName: 'Drm',
          program: 0,
          kind: 'drums',
          drumSlices: [
            {
              barIndex: 0,
              offsetInBarSixteenths: 0,
              durationSixteenths: 4,
              durationDenom: 4,
              dotted: false,
              isRest: false,
              hits: [36, 42],
            },
            {
              barIndex: 0,
              offsetInBarSixteenths: 4,
              durationSixteenths: 4,
              durationDenom: 4,
              dotted: false,
              isRest: false,
              hits: [38, 42],
            },
            {
              barIndex: 0,
              offsetInBarSixteenths: 8,
              durationSixteenths: 8,
              durationDenom: 2,
              dotted: false,
              isRest: true,
              hits: [],
            },
          ],
        },
      ],
      grid,
      { title: 'Band Demo' },
    );

    const settings = new alphaTab.Settings();
    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(tex, settings);
    const score = importer.readScore();
    expect(score.tracks.length).toBe(4);
    expect(score.tracks[3].staves[0].isPercussion).toBe(true);

    const gpBytes = new alphaTab.exporter.Gp7Exporter().export(score, settings);
    expect(gpBytes.byteLength).toBeGreaterThan(200);

    const midiFile = new alphaTab.midi.MidiFile();
    const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile, true);
    new alphaTab.midi.MidiFileGenerator(score, settings, handler).generate();
    expect(midiFile.toBinary().byteLength).toBeGreaterThan(100);
  });

  it('emits vibrato ({v}, ~) and bend+vibrato ({b (0 N 0) v}, 7b9r7~) cleanly across alphaTex, GP7, MIDI, and ASCII', () => {
    const grid = makeGrid(120, '4/4');
    const exprSlices: FrettedSlice[] = [
      {
        barIndex: 0,
        offsetInBarSixteenths: 0,
        durationSixteenths: 4,
        durationDenom: 4,
        dotted: false,
        isRest: false,
        anchorFret: 7,
        notes: [{ stringIndex: 2, alphaString: 3, fret: 7, midi: 62, bendQuarterTones: 2 }],
      },
      {
        barIndex: 0,
        offsetInBarSixteenths: 4,
        durationSixteenths: 4,
        durationDenom: 4,
        dotted: false,
        isRest: false,
        anchorFret: 7,
        notes: [{ stringIndex: 2, alphaString: 3, fret: 7, midi: 62, bendQuarterTones: 4, bendRelease: true }],
      },
      {
        barIndex: 0,
        offsetInBarSixteenths: 8,
        durationSixteenths: 4,
        durationDenom: 4,
        dotted: false,
        isRest: false,
        anchorFret: 7,
        notes: [{ stringIndex: 2, alphaString: 3, fret: 7, midi: 62, vibrato: true }],
      },
      {
        barIndex: 0,
        offsetInBarSixteenths: 12,
        durationSixteenths: 4,
        durationDenom: 4,
        dotted: false,
        isRest: false,
        anchorFret: 7,
        notes: [
          {
            stringIndex: 2,
            alphaString: 3,
            fret: 7,
            midi: 62,
            bendQuarterTones: 4,
            bendRelease: true,
            vibrato: true,
          },
        ],
      },
    ];

    const tex = emitAlphaTex(exprSlices, grid, {
      title: 'Expressive Lead',
      tuningMidi: std.tuningMidi,
      tuningNames: std.tuningNames,
    });
    expect(tex).toContain('7.3{b (0 2)}');
    expect(tex).toContain('7.3{b (0 4 0)}');
    expect(tex).toContain('7.3{v}');
    expect(tex).toContain('7.3{b (0 4 0) v}');

    const settings = new alphaTab.Settings();
    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(tex, settings);
    const score = importer.readScore();
    expect(new alphaTab.exporter.Gp7Exporter().export(score, settings).byteLength).toBeGreaterThan(150);

    const ascii = frettedBarsToAsciiTab(exprSlices, grid, {
      title: 'Expressive Lead',
      tuningMidi: std.tuningMidi,
      tuningNames: std.tuningNames,
      stringLabels: std.stringLabels,
    });
    expect(ascii).toContain('7b8');
    expect(ascii).toContain('7b9r7');
    expect(ascii).toContain('7~');
    expect(ascii).toContain('7b9r7~');
    expect(parseAsciiTab(ascii).filter((b) => b.type === 'staff').length).toBe(1);
  });

  it('uses >= 4 BPM default threshold for local mid-song \\tempo directives', () => {
    expect(DEFAULT_TEMPO_CHANGE_THRESHOLD_BPM).toBe(4);
    const grid = makeGrid(120, '4/4');
    const bars: FrettedSlice[] = [
      {
        barIndex: 0,
        offsetInBarSixteenths: 0,
        durationSixteenths: 16,
        durationDenom: 1,
        dotted: false,
        isRest: false,
        anchorFret: 0,
        barBpm: 120,
        notes: [{ stringIndex: 0, alphaString: 1, fret: 0, midi: 64 }],
      },
      {
        barIndex: 1,
        offsetInBarSixteenths: 0,
        durationSixteenths: 16,
        durationDenom: 1,
        dotted: false,
        isRest: false,
        anchorFret: 0,
        barBpm: 123, // delta 3 < 4 -> suppressed
        notes: [{ stringIndex: 0, alphaString: 1, fret: 0, midi: 64 }],
      },
      {
        barIndex: 2,
        offsetInBarSixteenths: 0,
        durationSixteenths: 16,
        durationDenom: 1,
        dotted: false,
        isRest: false,
        anchorFret: 0,
        barBpm: 124, // delta 4 >= 4 -> emitted
        notes: [{ stringIndex: 0, alphaString: 1, fret: 0, midi: 64 }],
      },
    ];
    const tex = emitAlphaTex(bars, grid, {
      title: 'Tempo Delta Gate',
      tuningMidi: std.tuningMidi,
      tuningNames: std.tuningNames,
    });
    expect(tex).not.toContain('\\tempo 123');
    expect(tex).toContain('\\tempo 124');
  });
});
