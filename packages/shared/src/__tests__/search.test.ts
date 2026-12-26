import { describe, expect, it } from 'vitest';
import {
  damerauLevenshtein,
  normalizeSearchText,
  scoreSearchMatch,
} from '../search';

describe('lenient & fuzzy search', () => {
  it('strips apostrophes, smart quotes, accents, and punctuation', () => {
    expect(normalizeSearchText("Majora's Mask")).toBe('majoras mask');
    expect(normalizeSearchText("Link’s Awakening")).toBe('links awakening');
    expect(normalizeSearchText('Pokémon Ruby/Sapphire')).toBe('pokemon ruby sapphire');
    expect(normalizeSearchText('Zelda: Ocarina - Gerudo!')).toBe('zelda ocarina gerudo');
  });

  it('computes Damerau-Levenshtein distance including transpositions', () => {
    expect(damerauLevenshtein('zelda', 'zleda', 2)).toBe(1);
    expect(damerauLevenshtein('majoras', 'majroas', 2)).toBe(1);
    expect(damerauLevenshtein('castlevania', 'castelvaina', 2)).toBe(2);
    expect(damerauLevenshtein('mario', 'sonic', 2)).toBeGreaterThan(2);
  });

  it('matches "majoras mask" against "Majora\'s Mask" and tolerates typos', () => {
    const songOfHealing = {
      songTitle: 'Song of Healing',
      game: "The Legend of Zelda: Majora's Mask",
      author: 'LinkFan',
      console: 'N64',
    };

    expect(scoreSearchMatch('majoras mask', songOfHealing)).toBeGreaterThan(0);
    expect(scoreSearchMatch('majroas mask', songOfHealing)).toBeGreaterThan(0);
    expect(scoreSearchMatch('majora mask', songOfHealing)).toBeGreaterThan(0);
    expect(scoreSearchMatch('healing zleda', songOfHealing)).toBeGreaterThan(0);
    expect(scoreSearchMatch('metroid prime', songOfHealing)).toBe(0);
  });

  it('matches accented titles and merged words', () => {
    const pokemon = {
      songTitle: 'Littleroot Town',
      game: 'Pokémon Ruby/Sapphire/Emerald',
      author: 'birdbard',
      console: 'GBA',
    };

    expect(scoreSearchMatch('pokemon ruby', pokemon)).toBeGreaterThan(0);
    expect(scoreSearchMatch('littleroot', pokemon)).toBeGreaterThan(0);
    expect(scoreSearchMatch('litleroot twn', pokemon)).toBeGreaterThan(0);
  });

  it('ranks exact phrase matches above fuzzy matches', () => {
    const exact = {
      songTitle: 'Gerudo Valley',
      game: 'The Legend of Zelda: Ocarina of Time',
      author: 'Arranger',
      console: 'N64',
    };
    const loose = {
      songTitle: 'Gerudo Town',
      game: 'Breath of the Wild',
      author: 'Arranger',
      console: 'Switch',
    };

    expect(scoreSearchMatch('gerudo valley', exact)).toBeGreaterThan(
      scoreSearchMatch('gerudo', loose),
    );
  });
});
