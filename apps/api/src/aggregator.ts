import {
  estimateAsciiDifficulty,
  getDifficultyRangeForTier,
  isGuitarProFormat,
  sortTabs,
  type ConsoleSummary,
  type DifficultyTier,
  type GameSummary,
  type TabSortOption,
  type TabSummary,
  type TabsSearchResponse,
  type UnifiedTab,
} from '@vgtab/shared';
import type { TabSourceAdapter } from './adapters/types';
import type { TabCacheDB } from './db';

export interface AggregateSearchParams {
  q?: string;
  console?: string;
  format?: string;
  game?: string;
  source?: string;
  difficulty?: DifficultyTier;
  minDifficulty?: number;
  maxDifficulty?: number;
  sort?: TabSortOption;
  limit?: number;
  offset?: number;
  offlineOnly?: boolean;
}

function optionsOrSource(src: string | undefined): boolean {
  return Boolean(src && src.toLowerCase() !== 'all');
}

export class TabAggregator {
  private readonly adapters: TabSourceAdapter[];

  constructor(
    private readonly db: TabCacheDB,
    adapters: TabSourceAdapter[],
  ) {
    this.adapters = adapters;
  }

  getAdapterNames(): string[] {
    return this.adapters.map((a) => a.name);
  }

  private matchesFilters(tab: TabSummary, params: AggregateSearchParams): boolean {
    if (params.console && params.console.toLowerCase() !== 'all') {
      if (tab.console.toLowerCase() !== params.console.toLowerCase()) return false;
    }
    if (params.format && params.format.toLowerCase() !== 'all') {
      const f = params.format.toLowerCase();
      if (f === 'gp' || f === 'guitarpro') {
        if (!isGuitarProFormat(tab.format)) return false;
      } else if (tab.format !== f) {
        return false;
      }
    }
    if (params.game && params.game.trim()) {
      const g = params.game.trim().toLowerCase();
      if (!tab.game.toLowerCase().includes(g)) return false;
    }
    if (optionsOrSource(params.source)) {
      if (tab.source.toLowerCase() !== params.source!.toLowerCase()) return false;
    }

    // Difficulty tier & numeric bounds filter
    const tierRange = params.difficulty
      ? getDifficultyRangeForTier(params.difficulty)
      : {};
    const minD = params.minDifficulty ?? tierRange.min;
    const maxD = params.maxDifficulty ?? tierRange.max;
    if (minD !== undefined || maxD !== undefined) {
      if (tab.difficulty === null || tab.difficulty === undefined) return false;
      if (minD !== undefined && tab.difficulty < minD) return false;
      if (maxD !== undefined && tab.difficulty > maxD) return false;
    }
    return true;
  }

  async search(params: AggregateSearchParams): Promise<TabsSearchResponse> {
    const q = (params.q ?? '').trim();
    const limit = Math.min(Math.max(params.limit ?? 60, 1), 200);
    const offset = Math.max(params.offset ?? 0, 0);
    const warnings: string[] = [];

    // When browsing (no search text) or filtering offline, serve instantaneously
    // from the entire indexed SQLite catalog!
    if (!q || params.offlineOnly) {
      const catalog = this.db.queryCatalog({
        q,
        console: params.console,
        format: params.format,
        game: params.game,
        source: params.source,
        difficulty: params.difficulty,
        minDifficulty: params.minDifficulty,
        maxDifficulty: params.maxDifficulty,
        sort: params.sort,
        limit,
        offset,
        offlineOnly: params.offlineOnly,
      });

      return {
        tabs: catalog.tabs,
        total: catalog.total,
        hasMore: catalog.hasMore,
        warnings,
        sources: params.offlineOnly ? ['local-fixtures'] : this.getAdapterNames(),
      };
    }

    // With a search query: augment our local index with live search hits from
    // gametabs.net / nesgametabs.com (persisting newly found metadata into SQLite
    // so older songs outside the initial recent-tabs index become cached too!).
    const liveAdapters = this.adapters.filter((adapter) => {
      if (adapter.name === 'local-fixtures') return false;
      if (optionsOrSource(params.source)) {
        return adapter.name.toLowerCase() === params.source!.toLowerCase();
      }
      if (
        adapter.name === 'nesgametabs.com' &&
        params.console &&
        params.console.toLowerCase() !== 'all' &&
        params.console.toLowerCase() !== 'nes'
      ) {
        return false;
      }
      return true;
    });

    const results = await Promise.allSettled(
      liveAdapters.map(async (adapter) => {
        const cacheKey = `search_v3:${adapter.name}:${q.toLowerCase()}`;
        const fresh = this.db.getCachedSearch(cacheKey, false);
        if (fresh) {
          return { source: adapter.name, hits: fresh.tabs };
        }
        const hits = await adapter.search(q, { limit: 60 });
        this.db.setCachedSearch(cacheKey, hits);
        if (hits.length > 0) {
          this.db.upsertCatalogMetadata(hits);
        }
        return { source: adapter.name, hits };
      }),
    );

    const sourcesUsed = ['sqlite-index'];
    for (let i = 0; i < results.length; i++) {
      const outcome = results[i];
      if (outcome.status === 'fulfilled') {
        sourcesUsed.push(outcome.value.source);
      } else {
        const msg =
          outcome.reason instanceof Error
            ? outcome.reason.message
            : String(outcome.reason);
        warnings.push(`${liveAdapters[i].name}: ${msg}`);
      }
    }

    // Re-query SQLite so newly discovered live matches are unified, filtered,
    // deduplicated, and sorted consistently with everything already cached!
    const catalog = this.db.queryCatalog({
      q,
      console: params.console,
      format: params.format,
      game: params.game,
      source: params.source,
      difficulty: params.difficulty,
      minDifficulty: params.minDifficulty,
      maxDifficulty: params.maxDifficulty,
      sort: params.sort,
      limit,
      offset,
      offlineOnly: false,
    });

    return {
      tabs: catalog.tabs,
      total: catalog.total,
      hasMore: catalog.hasMore,
      warnings,
      sources: sourcesUsed,
    };
  }

  async getTab(id: string): Promise<{ tab: UnifiedTab | null; warning?: string }> {
    const attachEstimate = (tab: UnifiedTab): UnifiedTab => {
      if (tab.format === 'ascii' && tab.rawContent && tab.difficulty === null) {
        const est = estimateAsciiDifficulty(tab.rawContent);
        if (est !== null) {
          return { ...tab, difficulty: est, difficultyEstimated: true };
        }
      }
      return tab;
    };

    // 1. Always check local-fixtures directly
    const localAdapter = this.adapters.find((a) => a.name === 'local-fixtures');
    if (id.startsWith('local:') && localAdapter) {
      const tab = await localAdapter.fetchTab(id);
      if (tab) {
        const enriched = attachEstimate(tab);
        this.db.upsertTab(enriched);
        return { tab: enriched };
      }
      return { tab: null };
    }

    // 2. Check fresh SQLite cache with actual content
    const cached = this.db.getTab(id, false);
    if (cached && (cached.tab.rawContent || cached.tab.fileUrl)) {
      const enriched = attachEstimate(cached.tab);
      if (enriched !== cached.tab) {
        this.db.upsertTab(enriched);
      }
      return { tab: enriched };
    }

    // 3. Pick adapter based on id prefix
    const targetAdapter = this.adapters.find((adapter) => {
      if (id.startsWith('gametabs:')) return adapter.name === 'gametabs.net';
      if (id.startsWith('nesgametabs:')) return adapter.name === 'nesgametabs.com';
      return false;
    });

    if (!targetAdapter) {
      return { tab: cached?.tab ?? null };
    }

    try {
      const fetched = await targetAdapter.fetchTab(id);
      if (fetched) {
        const enriched = attachEstimate(fetched);
        this.db.upsertTab(enriched);
        return { tab: enriched };
      }
      return { tab: null };
    } catch (err) {
      const stale = this.db.getTab(id, true);
      const msg = err instanceof Error ? err.message : String(err);
      if (stale && (stale.tab.rawContent || stale.tab.fileUrl)) {
        return {
          tab: attachEstimate(stale.tab),
          warning: `${targetAdapter.name} unavailable (${msg}); showing cached copy.`,
        };
      }
      return {
        tab: null,
        warning: `${targetAdapter.name} error: ${msg}`,
      };
    }
  }

  async listGames(filterConsole?: string, query?: string): Promise<{
    games: GameSummary[];
    warnings: string[];
  }> {
    const warnings: string[] = [];
    const seen = new Map<string, GameSummary>();

    const outcomes = await Promise.allSettled(
      this.adapters.map(async (adapter) => {
        if (adapter.name === 'local-fixtures') {
          return adapter.listGames();
        }
        const cached = this.db.getCachedGames(adapter.name, false);
        if (cached) return cached.games;
        try {
          const games = await adapter.listGames();
          this.db.setCachedGames(adapter.name, games);
          return games;
        } catch (err) {
          const stale = this.db.getCachedGames(adapter.name, true);
          if (stale) {
            warnings.push(`${adapter.name} games list unavailable; serving cached index.`);
            return stale.games;
          }
          throw err;
        }
      }),
    );

    for (let i = 0; i < outcomes.length; i++) {
      const out = outcomes[i];
      if (out.status === 'fulfilled') {
        for (const g of out.value) {
          const key = g.name.toLowerCase();
          if (!seen.has(key)) seen.set(key, g);
        }
      } else {
        const msg = out.reason instanceof Error ? out.reason.message : String(out.reason);
        warnings.push(`${this.adapters[i].name}: ${msg}`);
      }
    }

    let games = Array.from(seen.values());
    if (filterConsole && filterConsole.toLowerCase() !== 'all') {
      games = games.filter(
        (g) => g.console.toLowerCase() === filterConsole.toLowerCase(),
      );
    }
    if (query && query.trim()) {
      const q = query.trim().toLowerCase();
      games = games.filter((g) => g.name.toLowerCase().includes(q));
    }

    games.sort((a, b) => a.name.localeCompare(b.name));
    return { games, warnings };
  }

  async listConsoles(): Promise<ConsoleSummary[]> {
    return this.db.listDistinctConsoles();
  }
}
