import type { SyncStatusResponse, TabSummary } from '@vgtab/shared';
import type { TabCacheDB } from './db';

export interface IndexableGameTabs {
  readonly name: string;
  fetchRecentPage(page: number): Promise<TabSummary[]>;
}

export interface IndexableNesGameTabs {
  readonly name: string;
  fetchCatalog(afterIso?: string | null): Promise<TabSummary[]>;
}

export interface IndexableVideoGameJam {
  readonly name: string;
  getAllConsoleSlugs(): string[];
  fetchConsoleCatalog(consoleSlug: string): Promise<TabSummary[]>;
}

export interface IndexableGProTab {
  readonly name: string;
  fetchMiscGamesCatalog(): Promise<TabSummary[]>;
}

export interface CatalogIndexerOptions {
  /** Number of /recent-tabs pages (30 tabs each) fetched during initial bootstrap */
  initialGameTabsPages?: number;
  /** Safety ceiling on pages walked during incremental check */
  maxIncrementalPages?: number;
}

/**
 * Lightweight, polite background metadata indexer.
 *
 * - On **first startup** (`initialComplete === false`):
 *   - Indexes all 95 `nesgametabs.com` tabs in 1 WP REST call (`per_page=100`).
 *   - Indexes up to `initialGameTabsPages` (default 20 ≈ 600 tabs) of `gametabs.net`
 *     `/recent-tabs?page=1..N` at ≤ 1 req/sec (rate-limited by the adapter).
 * - On **subsequent startups** (`initialComplete === true`):
 *   - Requests ONLY posts added after `lastSyncedAt` from `nesgametabs.com`.
 *   - Walks `gametabs.net` `/recent-tabs` from page 1 and **stops immediately**
 *     on the first page containing zero brand-new tab IDs (usually 1 request!).
 *
 * Individual full tab contents (`rawContent`) are never downloaded during indexing;
 * they are fetched lazily when the user taps into a song.
 */
export class CatalogIndexer {
  private readonly initialGameTabsPages: number;
  private readonly maxIncrementalPages: number;

  private state: SyncStatusResponse['state'] = 'idle';
  private mode: SyncStatusResponse['mode'] = null;
  private currentSource: string | null = null;
  private message: string | null = null;
  private gametabsPagesDone = 0;
  private gametabsPagesTarget = 0;
  private vgjamPagesDone = 0;
  private activePromise: Promise<SyncStatusResponse> | null = null;

  constructor(
    private readonly db: TabCacheDB,
    private readonly gameTabs: IndexableGameTabs,
    private readonly nesGameTabs: IndexableNesGameTabs,
    options: CatalogIndexerOptions = {},
    private readonly videoGameJam?: IndexableVideoGameJam,
    private readonly gproTab?: IndexableGProTab,
  ) {
    this.initialGameTabsPages = options.initialGameTabsPages ?? 20;
    this.maxIncrementalPages = options.maxIncrementalPages ?? 5;
  }

  getStatus(): SyncStatusResponse {
    const gtState = this.db.getSyncState(this.gameTabs.name);
    const nesState = this.db.getSyncState(this.nesGameTabs.name);

    return {
      state: this.state,
      mode: this.mode,
      totalIndexed: this.db.countTabs(),
      currentSource: this.currentSource,
      message: this.message,
      sources: [
        {
          source: this.gameTabs.name,
          count: this.db.countTabsBySource(this.gameTabs.name),
          lastSyncedAt: gtState.lastSyncedAt,
          pagesDone:
            this.state === 'syncing' && this.currentSource === this.gameTabs.name
              ? this.gametabsPagesDone
              : gtState.pagesIndexed,
          pagesTarget:
            this.state === 'syncing' && this.currentSource === this.gameTabs.name
              ? this.gametabsPagesTarget
              : gtState.pagesIndexed || this.initialGameTabsPages,
        },
        {
          source: this.nesGameTabs.name,
          count: this.db.countTabsBySource(this.nesGameTabs.name),
          lastSyncedAt: nesState.lastSyncedAt,
          pagesDone: nesState.pagesIndexed,
          pagesTarget: 1,
        },
        ...(this.videoGameJam
          ? (() => {
              const vs = this.db.getSyncState(this.videoGameJam.name);
              const totalSlugs = this.videoGameJam.getAllConsoleSlugs().length;
              return [
                {
                  source: this.videoGameJam.name,
                  count: this.db.countTabsBySource(this.videoGameJam.name),
                  lastSyncedAt: vs.lastSyncedAt,
                  pagesDone:
                    this.state === 'syncing' && this.currentSource === this.videoGameJam.name
                      ? this.vgjamPagesDone
                      : vs.pagesIndexed,
                  pagesTarget: totalSlugs,
                },
              ];
            })()
          : []),
        ...(this.gproTab
          ? (() => {
              const gs = this.db.getSyncState(this.gproTab.name);
              return [
                {
                  source: this.gproTab.name,
                  count: this.db.countTabsBySource(this.gproTab.name),
                  lastSyncedAt: gs.lastSyncedAt,
                  pagesDone: gs.pagesIndexed,
                  pagesTarget: 1,
                },
              ];
            })()
          : []),
      ],
    };
  }

  /**
   * Kick off an initial or incremental sync in the background.
   * Safe to call repeatedly — concurrent calls coalesce onto the active promise.
   */
  runSync(options: { expandGameTabsPages?: number } = {}): Promise<SyncStatusResponse> {
    if (this.activePromise) {
      return this.activePromise;
    }

    this.activePromise = this.executeSync(options).finally(() => {
      this.activePromise = null;
    });
    return this.activePromise;
  }

  private async executeSync(options: { expandGameTabsPages?: number }): Promise<SyncStatusResponse> {
    const gtState = this.db.getSyncState(this.gameTabs.name);
    const nesState = this.db.getSyncState(this.nesGameTabs.name);
    const vgState = this.videoGameJam ? this.db.getSyncState(this.videoGameJam.name) : null;
    const gpState = this.gproTab ? this.db.getSyncState(this.gproTab.name) : null;
    const expandPages = options.expandGameTabsPages ?? 0;

    const isInitial =
      !gtState.initialComplete ||
      !nesState.initialComplete ||
      Boolean(vgState && !vgState.initialComplete) ||
      Boolean(gpState && !gpState.initialComplete);
    this.state = 'syncing';
    this.mode = isInitial && expandPages === 0 ? 'initial' : 'incremental';
    this.message = isInitial ? 'Indexing VGM tab catalogs…' : 'Checking for new tabs…';

    const errors: string[] = [];
    let addedTotal = 0;

    // 1. Sync nesgametabs.com (1 call on initial for all ~95 tabs; 1 lightweight `after=` check after)
    try {
      this.currentSource = this.nesGameTabs.name;
      const afterIso = nesState.initialComplete ? nesState.lastSyncedAt : null;
      const items = await this.nesGameTabs.fetchCatalog(afterIso);
      const inserted = items.length > 0 ? this.db.upsertCatalogMetadata(items) : 0;
      addedTotal += inserted;

      this.db.setSyncState(this.nesGameTabs.name, {
        initialComplete: true,
        lastSyncedAt: new Date().toISOString(),
        pagesIndexed: 1,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${this.nesGameTabs.name}: ${msg}`);
    }

    // 2. Sync gametabs.net metadata pages (initial: 1..N; incremental: stop on first page with 0 new tabs)
    let checkpointLastPage = gtState.pagesIndexed;
    let checkpointInitialComplete = gtState.initialComplete;
    let checkpointStartedAt: string | null = null;
    try {
      this.currentSource = this.gameTabs.name;
      const startedAt = new Date().toISOString();
      checkpointStartedAt = startedAt;

      if (expandPages > 0 && gtState.initialComplete) {
        // User explicitly asked to index deeper older pages
        const startPage = Math.max(1, gtState.pagesIndexed + 1);
        const endPage = startPage + expandPages - 1;
        this.gametabsPagesDone = gtState.pagesIndexed;
        this.gametabsPagesTarget = endPage;

        for (let page = startPage; page <= endPage; page++) {
          this.message = `Indexing gametabs.net page ${page}/${endPage}…`;
          const items = await this.gameTabs.fetchRecentPage(page);
          if (items.length === 0) break;
          addedTotal += this.db.upsertCatalogMetadata(items);
          checkpointLastPage = page;
          this.gametabsPagesDone = page;
          this.db.setSyncState(this.gameTabs.name, {
            initialComplete: true,
            lastSyncedAt: startedAt,
            pagesIndexed: checkpointLastPage,
          });
        }
      } else if (!gtState.initialComplete) {
        // First-time polite bootstrap
        this.gametabsPagesDone = 0;
        this.gametabsPagesTarget = this.initialGameTabsPages;
        checkpointLastPage = 0;

        for (let page = 1; page <= this.initialGameTabsPages; page++) {
          this.message = `Initial index: gametabs.net ${page}/${this.initialGameTabsPages}…`;
          const items = await this.gameTabs.fetchRecentPage(page);
          if (items.length === 0) break;
          addedTotal += this.db.upsertCatalogMetadata(items);
          checkpointLastPage = page;
          this.gametabsPagesDone = page;
          this.db.setSyncState(this.gameTabs.name, {
            initialComplete: false,
            lastSyncedAt: startedAt,
            pagesIndexed: checkpointLastPage,
          });
        }

        checkpointInitialComplete = checkpointLastPage > 0;
      } else {
        // Subsequent startup: incremental check only — stop as soon as a page has 0 new IDs!
        this.gametabsPagesDone = 0;
        this.gametabsPagesTarget = this.maxIncrementalPages;

        for (let page = 1; page <= this.maxIncrementalPages; page++) {
          this.message = `Checking gametabs.net for new tabs (page ${page})…`;
          const items = await this.gameTabs.fetchRecentPage(page);
          if (items.length === 0) break;
          const inserted = this.db.upsertCatalogMetadata(items);
          addedTotal += inserted;
          this.gametabsPagesDone = page;
          if (inserted === 0) {
            // Reached already-indexed tabs — stop immediately to be polite!
            break;
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${this.gameTabs.name}: ${msg}`);
    } finally {
      if (checkpointStartedAt) {
        this.db.setSyncState(this.gameTabs.name, {
          initialComplete: checkpointInitialComplete || checkpointLastPage >= this.initialGameTabsPages,
          lastSyncedAt: checkpointStartedAt,
          pagesIndexed: checkpointLastPage,
        });
      }
    }

    this.currentSource = null;

    // 3. Sync ALL VideoGameJam.com console pages on first run (polite <= 1 req/sec)
    if (this.videoGameJam && vgState && !vgState.initialComplete) {
      const slugs = this.videoGameJam.getAllConsoleSlugs();
      const startedAt = new Date().toISOString();
      let doneCount = 0;
      try {
        this.currentSource = this.videoGameJam.name;
        this.vgjamPagesDone = 0;
        for (const slug of slugs) {
          this.message = `Indexing videogamejam.com (${slug} ${doneCount + 1}/${slugs.length})…`;
          try {
            const items = await this.videoGameJam.fetchConsoleCatalog(slug);
            if (items.length > 0) addedTotal += this.db.upsertCatalogMetadata(items);
          } catch (err) {
            errors.push(`vgjam/${slug}: ${err instanceof Error ? err.message : String(err)}`);
          }
          doneCount += 1;
          this.vgjamPagesDone = doneCount;
          this.db.setSyncState(this.videoGameJam.name, {
            initialComplete: doneCount >= slugs.length,
            lastSyncedAt: startedAt,
            pagesIndexed: doneCount,
          });
        }
      } catch (err) {
        errors.push(`${this.videoGameJam.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
      this.currentSource = null;
    }

    // 4. Sync GProTab.net misc-computer-games listing once (respects robots.txt; 1 request)
    if (this.gproTab && gpState && !gpState.initialComplete) {
      try {
        this.currentSource = this.gproTab.name;
        this.message = 'Indexing gprotab.net Guitar Pro catalog…';
        const items = await this.gproTab.fetchMiscGamesCatalog();
        if (items.length > 0) addedTotal += this.db.upsertCatalogMetadata(items);
        this.db.setSyncState(this.gproTab.name, {
          initialComplete: true,
          lastSyncedAt: new Date().toISOString(),
          pagesIndexed: 1,
        });
      } catch (err) {
        errors.push(`${this.gproTab.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
      this.currentSource = null;
    }

    if (errors.length > 0 && addedTotal === 0) {
      this.state = 'error';
      this.message = errors[0];
    } else {
      this.state = 'idle';
      this.message =
        errors.length > 0
          ? `Synced with ${errors.length} warning(s) (+${addedTotal} new)`
          : addedTotal > 0
            ? `Added ${addedTotal} new ${addedTotal === 1 ? 'tab' : 'tabs'}`
            : 'Up to date';
    }

    return this.getStatus();
  }
}
