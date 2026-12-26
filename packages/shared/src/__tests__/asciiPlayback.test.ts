import { describe, expect, it } from 'vitest';
import {
  compileAsciiToAlphaTex,
  extractPlaybackMetadata,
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
    expect(compiled.totalBars).toBeGreaterThanOrEqual(3);
    expect(compiled.alphaTex).not.toBeNull();
    expect(compiled.barToStaffMap[0].startCol).toBe(0);
    for (let i = 1; i < compiled.barToStaffMap.length; i++) {
      expect(compiled.barToStaffMap[i].startCol).toBe(compiled.barToStaffMap[i - 1].endCol);
      expect(compiled.barToStaffMap[i].endCol).toBeGreaterThan(compiled.barToStaffMap[i].startCol);
    }
  });
});
