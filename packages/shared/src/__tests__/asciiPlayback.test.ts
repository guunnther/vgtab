import { describe, expect, it } from 'vitest';
import {
  GUITAR_VOICES,
  TONE_PROFILE_OPTIONS,
  autoToneProfileForScore,
  compileAsciiToAlphaTex,
  extractPlaybackMetadata,
  getSoundingNotesAtBarProgress,
  interpolateAnchorProgress,
  normalizeGuitarVoiceId,
} from '../asciiPlayback';

describe('asciiPlayback compiler', () => {
  it('extracts tempo, capo, and tuning from ASCII headers', () => {
    const meta = extractPlaybackMetadata(
      'Tempo: 152 BPM\nCapo on 3rd fret\nDrop D tuning\n',
    );
    expect(meta.bpm).toBe(152);
    expect(meta.capo).toBe(3);
    expect(meta.tuning[5]).toBe('D2');

    const defaults = extractPlaybackMetadata('Just a tab');
    expect(defaults.bpm).toBe(110);
    expect(defaults.capo).toBe(0);
    expect(defaults.tuning).toEqual(['E4', 'B3', 'G3', 'D3', 'A2', 'E2']);
  });

  it('returns null alphaTex for empty or prose-only content', () => {
    expect(compileAsciiToAlphaTex('').alphaTex).toBeNull();
    expect(compileAsciiToAlphaTex('No staves here, just chords G D C').alphaTex).toBeNull();
  });

  it('compiles chords, multi-digit frets, harmonics, dead notes, and techniques', () => {
    const raw = [
      'Tempo: 128 BPM',
      'e|---0-5h7p5-<12>-x-|--10/12---7b9---|',
      'B|---1--------------|----------------|',
      'G|---0--------------|----------------|',
      'D|---2--------------|----------------|',
      'A|-3----------------|----------------|',
      'E|------------------|----------------|',
    ].join('\n');

    const compiled = compileAsciiToAlphaTex(raw, {
      title: 'Test Song',
      program: 29,
    });

    expect(compiled.alphaTex).not.toBeNull();
    expect(compiled.detectedBpm).toBe(128);
    expect(compiled.totalBars).toBe(2);
    expect(compiled.barToStaffMap).toHaveLength(2);
    expect(compiled.estimatedDurationSec).toBeGreaterThan(0);

    const tex = compiled.alphaTex!;
    expect(tex).toContain('\\tempo 128');
    expect(tex).toContain('\\instrument 29');
    expect(tex).toContain('{h}');
    expect(tex).toContain('{nh}');
    expect(tex).toContain('x.1');
    expect(tex).toContain('{sl}');
    expect(tex).toContain('{b (0 4)}');
    expect(tex).toContain('10.1');
    expect(tex).toContain('12.1');
  });

  it('splits long barless runs into multiple alphaTex bars with contiguous column ranges', () => {
    const raw = [
      'e|-2-3-5-7-9-10-12-10-9-7-5-3-2-3-5-7-9-10-12-14-12-10-9-7-5-3-2-0',
      'B|----------------------------------------------------------------',
      'G|----------------------------------------------------------------',
      'D|----------------------------------------------------------------',
      'A|----------------------------------------------------------------',
      'E|----------------------------------------------------------------',
    ].join('\n');

    const compiled = compileAsciiToAlphaTex(raw);
    expect(compiled.totalBars).toBeGreaterThanOrEqual(2);
    expect(compiled.alphaTex).not.toBeNull();
    expect(compiled.barToStaffMap[0].startCol).toBe(0);
    for (let i = 1; i < compiled.barToStaffMap.length; i++) {
      expect(compiled.barToStaffMap[i].startCol).toBe(compiled.barToStaffMap[i - 1].endCol);
      expect(compiled.barToStaffMap[i].endCol).toBeGreaterThan(compiled.barToStaffMap[i].startCol);
    }
  });

  it('computes contiguous BarStaffMapping startMs and durationMs timestamps matching BPM', () => {
    const raw = [
      'Tempo: 120 BPM',
      'e|---0--2--3--5--|---7--5--3--2--|',
      'B|---------------|---------------|',
      'G|---------------|---------------|',
      'D|---------------|---------------|',
      'A|---------------|---------------|',
      'E|---------------|---------------|',
    ].join('\n');

    const at120 = compileAsciiToAlphaTex(raw, { bpmOverride: 120 });
    const at60 = compileAsciiToAlphaTex(raw, { bpmOverride: 60 });

    expect(at120.barToStaffMap.length).toBeGreaterThanOrEqual(2);
    expect(at120.barToStaffMap[0].startMs).toBe(0);

    let sumMs120 = 0;
    for (let i = 0; i < at120.barToStaffMap.length; i++) {
      const m = at120.barToStaffMap[i];
      expect(m.durationMs).toBeGreaterThan(0);
      expect(m.startMs).toBeCloseTo(sumMs120, 6);
      sumMs120 += m.durationMs;
    }
    expect(sumMs120).toBeCloseTo(at120.estimatedDurationSec * 1000, -2);

    // Halving BPM must double every bar's startMs and durationMs exactly
    expect(at60.barToStaffMap.length).toBe(at120.barToStaffMap.length);
    for (let i = 0; i < at120.barToStaffMap.length; i++) {
      expect(at60.barToStaffMap[i].startMs).toBeCloseTo(at120.barToStaffMap[i].startMs * 2, 6);
      expect(at60.barToStaffMap[i].durationMs).toBeCloseTo(at120.barToStaffMap[i].durationMs * 2, 6);
    }
  });

  it('inverts anchors with interpolateAnchorProgress and looks up sounding notes', () => {
    const anchors = [
      { progress: 0, col: 2 },
      { progress: 0.5, col: 10 },
      { progress: 1, col: 18 },
    ];
    expect(interpolateAnchorProgress(anchors, 0)).toBe(0);
    expect(interpolateAnchorProgress(anchors, 6)).toBeCloseTo(0.25, 4);
    expect(interpolateAnchorProgress(anchors, 14)).toBeCloseTo(0.75, 4);
    expect(interpolateAnchorProgress(anchors, 30)).toBe(1);
    expect(
      interpolateAnchorProgress(
        [
          { progress: 0.2, col: 5 },
          { progress: 0.8, col: 5 },
        ],
        5,
      ),
    ).toBeCloseTo(0.2, 4);

    const measure = {
      staffIndex: 0,
      measureIndex: 0,
      width: 16,
      events: [
        {
          columnIndex: 0,
          durationDenom: 4 as const,
          sixteenthUnits: 4,
          isRest: true,
          notes: [],
        },
        {
          columnIndex: 4,
          durationDenom: 4 as const,
          sixteenthUnits: 4,
          isRest: false,
          notes: [{ stringIndex: 0, alphaString: 1, fret: 5, technique: 'normal' as const }],
        },
        {
          columnIndex: 8,
          durationDenom: 2 as const,
          sixteenthUnits: 8,
          isRest: false,
          notes: [{ stringIndex: 1, alphaString: 2, fret: 7, technique: 'harmonic' as const }],
        },
      ],
    };

    expect(getSoundingNotesAtBarProgress(undefined, 0.5)).toEqual([]);
    expect(getSoundingNotesAtBarProgress(measure, 0.1)).toEqual([]);
    expect(getSoundingNotesAtBarProgress(measure, 0.3)[0]?.fret).toBe(5);
    expect(getSoundingNotesAtBarProgress(measure, 0.8)[0]?.fret).toBe(7);
    expect(getSoundingNotesAtBarProgress(measure, 1.0)[0]?.fret).toBe(7);
  });

  it('exposes 8 guitar/bass voices with valid tone defaults and migrates legacy bass id', () => {
    expect(GUITAR_VOICES).toHaveLength(8);
    expect(GUITAR_VOICES.map((v) => v.id)).toEqual([
      'steel',
      'nylon',
      'clean',
      'jazz',
      'overdrive',
      'lead',
      'bass-finger',
      'bass-pick',
    ]);
    const validTones = new Set(TONE_PROFILE_OPTIONS.map((t) => t.id));
    for (const voice of GUITAR_VOICES) {
      expect(validTones.has(voice.defaultTone)).toBe(true);
      expect(voice.program).toBeGreaterThanOrEqual(24);
      expect(voice.program).toBeLessThanOrEqual(34);
    }

    expect(normalizeGuitarVoiceId('bass')).toBe('bass-finger');
    expect(normalizeGuitarVoiceId('lead')).toBe('lead');
    expect(normalizeGuitarVoiceId('unknown')).toBe('steel');

    // Multi-track / percussion safety rule always defaults to acoustic-room
    expect(
      autoToneProfileForScore([
        { isPercussion: false, program: 30 },
        { isPercussion: true, program: 0 },
      ]),
    ).toBe('acoustic-room');
    expect(
      autoToneProfileForScore([
        { isPercussion: false, program: 29 },
        { isPercussion: false, program: 33 },
      ]),
    ).toBe('acoustic-room');
    expect(autoToneProfileForScore([{ isPercussion: false, program: 29 }])).toBe('overdrive-cab');
    expect(autoToneProfileForScore([{ isPercussion: false, program: 30 }])).toBe('lead-gain');
    expect(autoToneProfileForScore([{ isPercussion: false, program: 33 }])).toBe('bass-amp');
    expect(autoToneProfileForScore([{ isPercussion: false, program: 27 }])).toBe('clean-amp');
    expect(autoToneProfileForScore([{ isPercussion: false, program: 25 }])).toBe('acoustic-room');
  });

  it('adds strum, dynamics, and cross-string arpeggio sustain when humanize is true', () => {
    const raw = [
      'e|--0-------0-------3-------|',
      'B|--1---1-------------------|',
      'G|--0-----------0-------0---|',
      'D|--2-----------------------|',
      'A|--3-----------------------|',
      'E|--------------------------|',
    ].join('\n');

    const humanized = compileAsciiToAlphaTex(raw, { title: 'Humanize On' });
    const dry = compileAsciiToAlphaTex(raw, { title: 'Humanize Off', humanize: false });

    expect(humanized.alphaTex).toMatch(/\{[^}]*bd\s+\d+/);
    expect(humanized.alphaTex).toMatch(/\{[^}]*dy\s+(p|mp|mf|f|ff)/);
    expect(humanized.alphaTex).toContain('{lr}');

    expect(dry.alphaTex).not.toMatch(/\bbd\s+\d+/);
    expect(dry.alphaTex).not.toMatch(/\bbu\s+\d+/);
    expect(dry.alphaTex).not.toMatch(/\bdy\s+(p|mp|mf|f|ff)/);
    expect(dry.alphaTex).not.toContain('{lr}');
  });
});
