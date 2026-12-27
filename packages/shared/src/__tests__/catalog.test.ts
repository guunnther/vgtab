import { describe, expect, it } from 'vitest';
import {
  CONSOLE_CATALOG,
  GENRE_CATALOG,
  SERIES_CATALOG,
  getGenreById,
  getSeriesById,
  matchesGenre,
  matchesSeries,
  resolveConsoleAlias,
} from '../catalog';
import { filterFuzzyGameMatches, scoreSearchMatch } from '../search';

describe('catalog and fuzzy discovery helpers', () => {
  it('includes all major VGM consoles with platform metadata', () => {
    const names = CONSOLE_CATALOG.map((c) => c.name);
    expect(names).toContain('NES');
    expect(names).toContain('SNES');
    expect(names).toContain('N64');
    expect(names).toContain('GameCube');
    expect(names).toContain('Wii');
    expect(names).toContain('Switch');
    expect(names).toContain('PS1');
    expect(names).toContain('PS2');
    expect(names).toContain('Dreamcast');
    expect(names).toContain('Genesis');
    expect(names).toContain('PC');
  });

  it('resolves common system aliases and matches them in search', () => {
    expect(resolveConsoleAlias('game cube')).toBe('GameCube');
    expect(resolveConsoleAlias('gc')).toBe('GameCube');
    expect(resolveConsoleAlias('psx')).toBe('PS1');
    expect(resolveConsoleAlias('mega drive')).toBe('Genesis');
    expect(resolveConsoleAlias('sfc')).toBe('SNES');

    const gcTab = {
      songTitle: 'The True Mirror',
      game: 'Baten Kaitos',
      author: 'Arranger',
      console: 'GameCube',
    };
    expect(scoreSearchMatch('game cube', gcTab)).toBeGreaterThan(0);
    expect(scoreSearchMatch('gcn', gcTab)).toBeGreaterThan(0);
  });

  it('filters fuzzy game API candidates cleanly (baiten katos -> Baten Kaitos)', () => {
    const candidates = [
      { id: 233, slug: 'baten-kaitos', name: 'Baten Kaitos' },
      { id: 231, slug: 'bartender', name: 'Bartender' },
      { id: 777, slug: 'kill-me-baby', name: 'Kill Me Baby' },
      { id: 227, slug: 'banjo-kazooie', name: 'Banjo-Kazooie' },
    ];
    const matched = filterFuzzyGameMatches('baiten katos', candidates);
    expect(matched.map((g) => g.slug)).toEqual(['baten-kaitos']);
  });

  it('matches game series and genres cleanly', () => {
    const zelda = getSeriesById('zelda')!;
    const rpg = getGenreById('rpg')!;
    expect(SERIES_CATALOG.length).toBeGreaterThanOrEqual(15);
    expect(GENRE_CATALOG.length).toBeGreaterThanOrEqual(6);

    expect(
      matchesSeries(
        { game: 'The Legend of Zelda: Ocarina of Time', songTitle: 'Gerudo Valley' },
        zelda,
      ),
    ).toBe(true);
    expect(
      matchesGenre(
        { game: 'Baten Kaitos', songTitle: 'The True Mirror' },
        rpg,
      ),
    ).toBe(true);

    // Regression: substring 'ori' must NOT tag Corridors/Story/Original/Memories as Indie
    const indie = getGenreById('indie')!;
    expect(
      matchesGenre({ game: 'Chrono Trigger', songTitle: 'Corridors of Time' }, indie),
    ).toBe(false);
    expect(
      matchesGenre({ game: 'Cave Story', songTitle: 'Original Theme' }, indie),
    ).toBe(true);
    expect(
      matchesGenre({ game: 'Final Fantasy X', songTitle: 'Memories of Light' }, indie),
    ).toBe(false);

    // Smart-quoted game titles must normalize cleanly
    const horror = getGenreById('horror-gothic')!;
    expect(
      matchesGenre({ game: 'Luigi’s Mansion', songTitle: 'Main Theme' }, horror),
    ).toBe(true);
  });
});
