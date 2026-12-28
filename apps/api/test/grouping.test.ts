import { describe, expect, it } from 'vitest';
import {
  COMPOSER_CATALOG,
  getComposerById,
  groupTabsBySong,
  matchesComposer,
  normalizeSongGroupKey,
  type TabSummary,
} from '@vgtab/shared';

function makeSummary(overrides: Partial<TabSummary> & Pick<TabSummary, 'id' | 'game' | 'songTitle'>): TabSummary {
  return {
    source: 'gametabs.net',
    sourceUrl: 'https://example.com',
    console: 'SNES',
    author: 'Tester',
    tuning: 'Standard',
    format: 'ascii',
    difficulty: null,
    qualityRating: null,
    fileUrl: null,
    hasContent: false,
    ...overrides,
  };
}

describe('grouping & composer catalog', () => {
  it('normalizes song keys by stripping common version suffixes', () => {
    expect(normalizeSongGroupKey('Zelda: Ocarina of Time', 'Gerudo Valley (Acoustic)')).toBe(
      normalizeSongGroupKey('Zelda: Ocarina of Time', 'Gerudo Valley (Ver 2)'),
    );
    expect(normalizeSongGroupKey('Chrono Trigger', "Frog's Theme [GP5]")).toBe(
      normalizeSongGroupKey('Chrono Trigger', "Frog's Theme v1"),
    );
  });

  it('groups versions preserving first-seen order and summarizing formats/ratings', () => {
    const grouped = groupTabsBySong([
      makeSummary({ id: '1', game: 'Chrono Trigger', songTitle: 'Wind Scene', format: 'ascii', difficulty: 2.5, qualityRating: 4.0 }),
      makeSummary({ id: '2', game: 'Sonic', songTitle: 'Green Hill Zone', format: 'ascii', difficulty: 2.0 }),
      makeSummary({ id: '3', game: 'Chrono Trigger', songTitle: 'Wind Scene (GP5)', format: 'gp5', difficulty: 4.0, qualityRating: 4.8 }),
    ]);

    expect(grouped).toHaveLength(2);
    expect(grouped[0].versions).toHaveLength(2);
    expect(grouped[0].formats).toEqual(['ascii', 'gp5']);
    expect(grouped[0].minDifficulty).toBe(2.5);
    expect(grouped[0].maxDifficulty).toBe(4.0);
    expect(grouped[0].bestQuality).toBe(4.8);
    expect(grouped[1].versions).toHaveLength(1);
  });

  it('matches composers by explicit composer metadata or fallback game match', () => {
    expect(COMPOSER_CATALOG.length).toBeGreaterThanOrEqual(15);
    const kondo = getComposerById('koji-kondo')!;
    const mitsuda = getComposerById('yasunori-mitsuda')!;

    expect(
      matchesComposer(
        makeSummary({ id: 'a', game: 'Original Demo', songTitle: 'Mystery', composer: 'Koji Kondo' }),
        kondo,
      ),
    ).toBe(true);
    expect(
      matchesComposer(
        makeSummary({ id: 'b', game: 'Chrono Trigger', songTitle: 'Wind Scene', composer: null }),
        mitsuda,
      ),
    ).toBe(true);
    expect(
      matchesComposer(
        makeSummary({ id: 'c', game: 'Chrono Trigger', songTitle: 'Wind Scene', composer: 'Yasunori Mitsuda' }),
        kondo,
      ),
    ).toBe(false);
  });
});
