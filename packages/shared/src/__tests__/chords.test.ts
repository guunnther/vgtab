import { describe, expect, it } from 'vitest';
import { parseAsciiTab } from '../asciiParser';
import {
  CHORD_VOICINGS,
  extractChordsFromBlocks,
  lookupChordVoicing,
  normalizeChordSymbol,
} from '../chords';

describe('chords dictionary & extraction', () => {
  it('extracts Gerudo Valley chord header accurately in appearance order', () => {
    const raw = [
      'Game: The Legend of Zelda: Ocarina of Time',
      'Song: Gerudo Valley (Acoustic Fingerstyle Arrangement)',
      'Tuning: Standard (E A D G B E) | Tempo: 128 BPM',
      '',
      '[Intro — Rasgueado Strum]',
      'Chords: F#m -> D -> E -> C#7',
      '',
      'e|---2-----2-2---|---2-----2-2---|---0-----0-0---|---4-----4-4---|',
      'B|---2-----2-2---|---3-----3-3---|---0-----0-0---|---2-----2-2---|',
      'G|---2-----2-2---|---2-----2-2---|---1-----1-1---|---4-----4-4---|',
      'D|---4-----4-4---|-0-------0-0---|---2-----2-2---|---3-----3-3---|',
      'A|---4-----4-4---|---------------|---2-----2-2---|-4-------4-4---|',
      'E|-2-------2-2---|---------------|-0-------0-0---|---------------|',
    ].join('\n');

    const blocks = parseAsciiTab(raw);
    expect(extractChordsFromBlocks(blocks)).toEqual(['F#m', 'D', 'E', 'C#7']);
  });

  it('extracts chord-only lines delimited by whitespace/pipes/arrows and deduplicates', () => {
    const raw = [
      'G | D | Em | C',
      'G   D   C   Am7',
      'Em -> G -> D -> C',
    ].join('\n');

    const blocks = parseAsciiTab(raw);
    expect(extractChordsFromBlocks(blocks)).toEqual(['G', 'D', 'Em', 'C', 'Am7']);
  });

  it('rejects prose sentences containing words like A, Am, or E', () => {
    const raw = [
      'A nice intro to play slowly.',
      'I am tuning down to E standard today.',
      'Play brightly near the bridge for flamenco attack.',
      'Tempo: 128 BPM',
      '[Main Theme]',
    ].join('\n');

    const blocks = parseAsciiTab(raw);
    expect(extractChordsFromBlocks(blocks)).toEqual([]);
  });

  it('provides 120 valid 6-string voicings across all 12 roots and 10 qualities', () => {
    const roots = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
    const qualities = ['', 'm', '7', 'm7', 'maj7', '5', 'sus2', 'sus4', 'dim', 'add9'];

    expect(Object.keys(CHORD_VOICINGS).length).toBe(120);
    for (const r of roots) {
      for (const q of qualities) {
        const key = `${r}${q}`;
        const v = CHORD_VOICINGS[key];
        expect(v, `missing voicing for ${key}`).toBeDefined();
        expect(v.frets).toHaveLength(6);
        expect(v.baseFret).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('resolves enharmonic flats/sharps, quality aliases, and slash chords', () => {
    expect(normalizeChordSymbol('Dbmin7')).toBe('C#m7');
    expect(normalizeChordSymbol('GM7')).toBe('Gmaj7');
    expect(lookupChordVoicing('Gb')).toEqual(CHORD_VOICINGS['F#']);
    expect(lookupChordVoicing('D/F#')).toEqual(CHORD_VOICINGS.D);
    expect(lookupChordVoicing('A#m')).toEqual(CHORD_VOICINGS.Bbm);
    expect(lookupChordVoicing('NotAChord')).toBeNull();
  });
});
