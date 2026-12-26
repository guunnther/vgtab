import {
  CONSOLE_CATALOG,
  DIFFICULTY_ESTIMATOR_VERSION,
  estimateAsciiDifficulty,
  getDifficultyRangeForTier,
  getSeriesById,
  isGuitarProFormat,
  resolveConsoleAlias,
  sortTabs,
  type ConsoleSummary,
  type DifficultyTier,
  type GameSummary,
  type TabSortOption,
  type TabSummary,
  type TabsSearchResponse,
  type UnifiedTab,
} from '@vgtab/shared';
import { GameTabsAdapter } from './adapters/gametabs';
import type { TabSourceAdapter } from './adapters/types';
import type { TabCacheDB } from './db';

export interface AggregateSearchParams {
  q?: string;
  console?: string;
  format?: string;
  game?: string;
  source?: string;
  series?: string;
  genre?: string;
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
    const seriesDef = params.series ? getSeriesById(params.series) : undefined;
    const effectiveLiveQuery = q || (seriesDef ? seriesDef.searchQuery : '');
    const gameTabsAdapter = this.adapters.find(
      (a): a is GameTabsAdapter => a instanceof GameTabsAdapter,
    );

    // On-demand live fetch when user picks a console with 0 (or < 5) cached tabs
    if (
      !params.offlineOnly &&
      !q &&
      params.console &&
      params.console !== 'All' &&
      gameTabsAdapter
    ) {
      const existing = this.db.queryCatalog({
        console: params.console,
        limit: 5,
        offset: 0,
      });
      if (existing.total < 5) {
        const cacheKey = `platform_v1:${params.console.toLowerCase()}`;
        if (!this.db.getCachedSearch(cacheKey, false)) {
          try {
            const hits = await gameTabsAdapter.searchByPlatform(params.console, 1);
            this.db.setCachedSearch(cacheKey, hits);
            if (hits.length > 0) this.db.upsertCatalogMetadata(hits);
          } catch (err) {
            warnings.push(
              `gametabs.net: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        }
      }
    }

    // When browsing (no search text, no sparse series) or offline, serve immediately from SQLite
    if ((!effectiveLiveQuery || params.offlineOnly) || (params.series && !q)) {
      if (params.series && !q && !params.offlineOnly && gameTabsAdapter) {
        const existingSeries = this.db.queryCatalog({
          series: params.series,
          console: params.console,
          format: params.format,
          difficulty: params.difficulty,
          limit: 10,
          offset: 0,
        });
        if (existingSeries.total < 5 && seriesDef) {
          const cacheKey = `series_v1:${seriesDef.id}`;
          if (!this.db.getCachedSearch(cacheKey, false)) {
            try {
              const hits = await gameTabsAdapter.search(seriesDef.searchQuery, { limit: 60 });
              this.db.setCachedSearch(cacheKey, hits);
              if (hits.length > 0) this.db.upsertCatalogMetadata(hits);
            } catch {
              // Fall back to whatever is cached
            }
          }
        }
      }

      const catalog = this.db.queryCatalog({
        q,
        console: params.console,
        format: params.format,
        game: params.game,
        source: params.source,
        series: params.series,
        genre: params.genre,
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

    // With a search query: resolve console aliases, live keyword hits, AND
    // fuzzy game directory lookups (e.g. "baiten katos" -> "Baten Kaitos").
    const consoleAlias = resolveConsoleAlias(q);
    if (consoleAlias && gameTabsAdapter) {
      const cacheKey = `platform_v1:${consoleAlias.toLowerCase()}`;
      if (!this.db.getCachedSearch(cacheKey, false)) {
        try {
          const hits = await gameTabsAdapter.searchByPlatform(consoleAlias, 1);
          this.db.setCachedSearch(cacheKey, hits);
          if (hits.length > 0) this.db.upsertCatalogMetadata(hits);
        } catch {
          // Non-fatal
        }
      }
    }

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

    const results = await Promise.allSettled([
      ...liveAdapters.map(async (adapter) => {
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
      ...(gameTabsAdapter
        ? [
            (async () => {
              const cacheKey = `fuzzy_games_v1:${q.toLowerCase()}`;
              const fresh = this.db.getCachedSearch(cacheKey, false);
              if (fresh) return { source: 'gametabs-fuzzy', hits: fresh.tabs };
              const games = await gameTabsAdapter.searchGamesFuzzy(q, 2);
              const collected: TabSummary[] = [];
              for (const g of games) {
                const gameTabs = await gameTabsAdapter.fetchTabsByGameSlug(g.slug);
                collected.push(...gameTabs);
              }
              this.db.setCachedSearch(cacheKey, collected);
              if (collected.length > 0) {
                this.db.upsertCatalogMetadata(collected);
              }
              return { source: 'gametabs-fuzzy', hits: collected };
            })(),
          ]
        : []),
    ]);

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
        const name = liveAdapters[i]?.name ?? 'gametabs.net';
        warnings.push(`${name}: ${msg}`);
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
      series: params.series,
      genre: params.genre,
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
      if (
        tab.format === 'ascii' &&
        tab.rawContent &&
        (tab.difficulty === null ||
          (tab.difficultyEstimated &&
            (tab.estimatorVersion ?? 0) < DIFFICULTY_ESTIMATOR_VERSION))
      ) {
        const est = estimateAsciiDifficulty(tab.rawContent);
        if (est !== null) {
          return {
            ...tab,
            difficulty: est,
            difficultyEstimated: true,
            estimatorVersion: DIFFICULTY_ESTIMATOR_VERSION,
          };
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
    const dbCounts = new Map<string, number>();
    for (const row of this.db.listDistinctConsoles()) {
      dbCounts.set(row.name.toLowerCase(), row.count);
    }
    const merged: ConsoleSummary[] = [];
    const seen = new Set<string>();
    for (const def of CONSOLE_CATALOG) {
      seen.add(def.name.toLowerCase());
      merged.push({
        name: def.name,
        count: dbCounts.get(def.name.toLowerCase()) ?? 0,
      });
    }
    for (const row of this.db.listDistinctConsoles()) {
      if (!seen.has(row.name.toLowerCase())) {
        merged.push(row);
      }
    }
    return merged;
  }
}
