import { describe, expect, it, vi } from 'vitest';
import type { TabSummary } from '@vgtab/shared';
import { TabCacheDB } from '../src/db';
import { CatalogIndexer } from '../src/indexer';

function makeTab(overrides: Partial<TabSummary> & { id: string }): TabSummary {
  return {
    source: 'gametabs.net',
    sourceUrl: `https://gametabs.net/tabs/${overrides.id}`,
    game: 'Test Game',
    console: 'SNES',
    songTitle: overrides.id,
    author: 'Tester',
    tuning: 'Standard (E A D G B E)',
    format: 'ascii',
    difficulty: 3.0,
    qualityRating: 4.5,
    fileUrl: null,
    hasContent: false,
    ...overrides,
  };
}

describe('CatalogIndexer & SQLite catalog queries', () => {
  it('runs initial full metadata index then stops immediately on incremental sync when nothing is new', async () => {
    const db = new TabCacheDB(':memory:');

    const gtPages = new Map<number, TabSummary[]>([
      [1, [makeTab({ id: 'gametabs:g1/s1', difficulty: 2.0, qualityRating: 5.0 }), makeTab({ id: 'gametabs:g1/s2', difficulty: 4.0, qualityRating: 4.0 })]],
      [2, [makeTab({ id: 'gametabs:g2/s1', difficulty: 3.0, qualityRating: null })]],
    ]);

    const fetchRecentPage = vi.fn(async (page: number) => gtPages.get(page) ?? []);
    const fetchCatalog = vi.fn(async (afterIso?: string | null) => {
      if (afterIso) return [];
      return [makeTab({ id: 'nesgametabs:101', source: 'nesgametabs.com', console: 'NES', difficulty: null, qualityRating: null })];
    });

    const indexer = new CatalogIndexer(
      db,
      { name: 'gametabs.net', fetchRecentPage },
      { name: 'nesgametabs.com', fetchCatalog },
      { initialGameTabsPages: 2, maxIncrementalPages: 5 },
    );

    // 1. Initial sync fetches both pages of gametabs + 1 full nesgametabs call
    const first = await indexer.runSync();
    expect(first.mode).toBe('initial');
    expect(first.state).toBe('idle');
    expect(first.totalIndexed).toBe(4);
    expect(fetchRecentPage).toHaveBeenCalledTimes(2);
    expect(fetchCatalog).toHaveBeenCalledWith(null);

    // 2. Subsequent startup incremental sync stops after page 1 (0 new IDs!)
    fetchRecentPage.mockClear();
    fetchCatalog.mockClear();

    const second = await indexer.runSync();
    expect(second.mode).toBe('incremental');
    expect(second.totalIndexed).toBe(4);
    expect(fetchRecentPage).toHaveBeenCalledTimes(1);
    expect(fetchRecentPage).toHaveBeenCalledWith(1);
    expect(fetchCatalog).toHaveBeenCalledTimes(1);
    expect(fetchCatalog.mock.calls[0][0]).toBeTruthy();

    // 3. When a brand-new tab arrives on page 1, incremental sync fetches page 2 then stops
    fetchRecentPage.mockClear();
    gtPages.set(1, [
      makeTab({ id: 'gametabs:brand-new/song', difficulty: 1.5, qualityRating: 4.8 }),
      makeTab({ id: 'gametabs:g1/s1', difficulty: 2.0, qualityRating: 5.0 }),
    ]);

    const third = await indexer.runSync();
    expect(third.totalIndexed).toBe(5);
    expect(fetchRecentPage).toHaveBeenCalledTimes(2);

    db.close();
  });

  it('never clobbers cached rawContent when metadata is refreshed', () => {
    const db = new TabCacheDB(':memory:');
    db.upsertTab({
      ...makeTab({ id: 'gametabs:zelda/test' }),
      rawContent: 'e|---0-2-3---|',
    });

    const newlyInserted = db.upsertCatalogMetadata([
      makeTab({ id: 'gametabs:zelda/test', difficulty: 4.5, qualityRating: 4.9 }),
    ]);

    expect(newlyInserted).toBe(0);
    const cached = db.getTab('gametabs:zelda/test', true);
    expect(cached?.tab.rawContent).toBe('e|---0-2-3---|');
    expect(cached?.tab.difficulty).toBe(4.5);
    expect(cached?.tab.qualityRating).toBe(4.9);

    db.close();
  });

  it('filters, sorts (nulls last), and paginates across SQLite catalog', () => {
    const db = new TabCacheDB(':memory:');
    db.upsertCatalogMetadata([
      makeTab({ id: 'gametabs:a', difficulty: 4.0, qualityRating: 4.2 }),
      makeTab({ id: 'gametabs:b', difficulty: 1.5, qualityRating: 4.9 }),
      makeTab({ id: 'gametabs:c', difficulty: null, qualityRating: null }),
      makeTab({ id: 'gametabs:d', difficulty: 2.5, qualityRating: 4.6 }),
    ]);

    const asc = db.queryCatalog({ sort: 'difficulty_asc', limit: 2, offset: 0 });
    expect(asc.total).toBe(4);
    expect(asc.hasMore).toBe(true);
    expect(asc.tabs.map((t) => t.id)).toEqual(['gametabs:b', 'gametabs:d']);

    const page2 = db.queryCatalog({ sort: 'difficulty_asc', limit: 2, offset: 2 });
    expect(page2.hasMore).toBe(false);
    expect(page2.tabs.map((t) => t.id)).toEqual(['gametabs:a', 'gametabs:c']);

    const beginners = db.queryCatalog({ difficulty: 'Beginner' });
    expect(beginners.tabs.map((t) => t.id)).toEqual(['gametabs:b']);

    db.close();
  });

  it('refreshes stale estimated difficulties via estimator_version without touching community ratings', () => {
    const db = new TabCacheDB(':memory:');
    const sampleAscii = [
      '|-------------------------|-------------------------|',
      '|---------------------3---|-2-----------------------|',
      '|-----2-----3-2-1-2-------|-0-------3-------3-------|',
      '|-------------------------|---------4-------4-------|',
    ].join('\n');

    // Stale v1 estimated tab -> should recompute to v2
    db.upsertTab({
      ...makeTab({
        id: 'gametabs:est-tab',
        difficulty: 1.5,
        difficultyEstimated: true,
        estimatorVersion: 1,
      }),
      rawContent: sampleAscii,
    });

    // Real community-rated tab -> must NEVER be overwritten
    db.upsertTab({
      ...makeTab({
        id: 'gametabs:comm-tab',
        difficulty: 4.2,
        difficultyEstimated: false,
        estimatorVersion: 0,
      }),
      rawContent: sampleAscii,
    });

    const updated = db.backfillEstimatedDifficulties();
    expect(updated).toBe(1);

    const estRow = db.getTab('gametabs:est-tab', true)!.tab;
    expect(estRow.difficultyEstimated).toBe(true);
    expect(estRow.estimatorVersion).toBe(2);
    expect(estRow.difficulty).not.toBe(1.5);

    const commRow = db.getTab('gametabs:comm-tab', true)!.tab;
    expect(commRow.difficultyEstimated).toBe(false);
    expect(commRow.difficulty).toBe(4.2);

    db.close();
  });
});
