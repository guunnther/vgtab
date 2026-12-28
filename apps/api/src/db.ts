import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import {
  COMPOSER_CATALOG,
  DIFFICULTY_ESTIMATOR_VERSION,
  GENRE_CATALOG,
  SERIES_CATALOG,
  estimateAsciiDifficulty,
  getComposerById,
  getDifficultyRangeForTier,
  getGenreById,
  getSeriesById,
  isGuitarProFormat,
  matchesComposer,
  matchesGenre,
  matchesSeries,
  scoreSearchMatch,
  type DifficultyTier,
  type DiscoveryCountsResponse,
  type GameSummary,
  type TabSortOption,
  type TabSummary,
  type UnifiedTab,
} from '@vgtab/shared';

const TAB_TTL_SECONDS = 60 * 60 * 24; // 24 hours
const SEARCH_TTL_SECONDS = 60 * 30; // 30 minutes
const GAMES_TTL_SECONDS = 60 * 60 * 6; // 6 hours

interface TabRow {
  id: string;
  source: string;
  source_url: string;
  game: string;
  console: string;
  song_title: string;
  author: string;
  composer: string | null;
  tuning: string;
  format: UnifiedTab['format'];
  difficulty: number | null;
  difficulty_estimated: number;
  estimator_version: number;
  quality_rating: number | null;
  raw_content: string | null;
  file_url: string | null;
  fetched_at: number;
  expires_at: number;
}

interface TabSummaryRow {
  id: string;
  source: string;
  source_url: string;
  game: string;
  console: string;
  song_title: string;
  author: string;
  composer: string | null;
  tuning: string;
  format: UnifiedTab['format'];
  difficulty: number | null;
  difficulty_estimated: number;
  estimator_version: number;
  quality_rating: number | null;
  file_url: string | null;
  has_raw: number;
}

export class TabCacheDB {
  private readonly db: Database.Database;

  constructor(dbPath?: string) {
    const resolvedPath =
      dbPath ?? path.resolve(process.cwd(), 'data', 'vgtab.sqlite');

    if (resolvedPath !== ':memory:') {
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }

    this.db = new Database(resolvedPath);
    this.db.pragma('journal_mode = WAL');
    this.init();
  }

  private init(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS tabs (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        source_url TEXT NOT NULL,
        game TEXT NOT NULL,
        console TEXT NOT NULL,
        song_title TEXT NOT NULL,
        author TEXT NOT NULL,
        tuning TEXT NOT NULL,
        format TEXT NOT NULL,
        difficulty REAL,
        difficulty_estimated INTEGER NOT NULL DEFAULT 0,
        quality_rating REAL,
        raw_content TEXT,
        file_url TEXT,
        fetched_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_tabs_console ON tabs(console);
      CREATE INDEX IF NOT EXISTS idx_tabs_format ON tabs(format);
      CREATE INDEX IF NOT EXISTS idx_tabs_source ON tabs(source);

      CREATE TABLE IF NOT EXISTS search_cache (
        cache_key TEXT PRIMARY KEY,
        results_json TEXT NOT NULL,
        fetched_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS games_cache (
        source TEXT PRIMARY KEY,
        games_json TEXT NOT NULL,
        fetched_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sync_state (
        source TEXT PRIMARY KEY,
        initial_complete INTEGER NOT NULL DEFAULT 0,
        last_synced_at TEXT,
        pages_indexed INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );
    `);

    // Safe forward migration for existing SQLite files created before ratings
    const cols = this.db
      .prepare('PRAGMA table_info(tabs)')
      .all() as Array<{ name: string }>;
    const colNames = new Set(cols.map((c) => c.name));
    if (!colNames.has('difficulty')) {
      this.db.exec('ALTER TABLE tabs ADD COLUMN difficulty REAL');
    }
    if (!colNames.has('difficulty_estimated')) {
      this.db.exec('ALTER TABLE tabs ADD COLUMN difficulty_estimated INTEGER NOT NULL DEFAULT 0');
    }
    if (!colNames.has('estimator_version')) {
      this.db.exec('ALTER TABLE tabs ADD COLUMN estimator_version INTEGER NOT NULL DEFAULT 0');
    }
    if (!colNames.has('quality_rating')) {
      this.db.exec('ALTER TABLE tabs ADD COLUMN quality_rating REAL');
    }
    if (!colNames.has('composer')) {
      this.db.exec('ALTER TABLE tabs ADD COLUMN composer TEXT');
    }
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_tabs_difficulty ON tabs(difficulty)');
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_tabs_quality ON tabs(quality_rating)');
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_tabs_console_nc ON tabs(console COLLATE NOCASE)');
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_tabs_source_nc ON tabs(source COLLATE NOCASE)');
  }

  private rowToTab(row: TabRow): UnifiedTab {
    return {
      id: row.id,
      source: row.source,
      sourceUrl: row.source_url,
      game: row.game,
      console: row.console,
      songTitle: row.song_title,
      author: row.author,
      composer: row.composer ?? null,
      tuning: row.tuning,
      format: row.format,
      difficulty: row.difficulty ?? null,
      difficultyEstimated: Boolean(row.difficulty_estimated),
      estimatorVersion: row.estimator_version ?? 0,
      qualityRating: row.quality_rating ?? null,
      rawContent: row.raw_content,
      fileUrl: row.file_url,
    };
  }

  upsertTab(tab: UnifiedTab, ttlSeconds = TAB_TTL_SECONDS): void {
    const now = Math.floor(Date.now() / 1000);
    const stmt = this.db.prepare(`
      INSERT INTO tabs (
        id, source, source_url, game, console, song_title, author, composer, tuning,
        format, difficulty, difficulty_estimated, estimator_version, quality_rating, raw_content, file_url, fetched_at, expires_at
      ) VALUES (
        @id, @source, @source_url, @game, @console, @song_title, @author, @composer, @tuning,
        @format, @difficulty, @difficulty_estimated, @estimator_version, @quality_rating, @raw_content, @file_url, @fetched_at, @expires_at
      )
      ON CONFLICT(id) DO UPDATE SET
        source = excluded.source,
        source_url = excluded.source_url,
        game = excluded.game,
        console = excluded.console,
        song_title = excluded.song_title,
        author = excluded.author,
        composer = COALESCE(excluded.composer, tabs.composer),
        tuning = CASE
          WHEN excluded.tuning != '' AND (
            excluded.raw_content IS NOT NULL
            OR excluded.tuning != 'Standard (E A D G B E)'
            OR tabs.tuning = ''
            OR tabs.tuning = 'Standard (E A D G B E)'
          ) THEN excluded.tuning
          ELSE tabs.tuning
        END,
        format = excluded.format,
        difficulty = CASE
          WHEN excluded.difficulty IS NOT NULL AND excluded.difficulty_estimated = 0 THEN excluded.difficulty
          WHEN tabs.difficulty IS NOT NULL AND tabs.difficulty_estimated = 0 THEN tabs.difficulty
          WHEN excluded.difficulty IS NOT NULL AND excluded.difficulty_estimated = 1 AND tabs.difficulty_estimated = 1 AND excluded.estimator_version < tabs.estimator_version THEN tabs.difficulty
          ELSE COALESCE(excluded.difficulty, tabs.difficulty)
        END,
        difficulty_estimated = CASE
          WHEN excluded.difficulty IS NOT NULL AND excluded.difficulty_estimated = 0 THEN 0
          WHEN tabs.difficulty IS NOT NULL AND tabs.difficulty_estimated = 0 THEN 0
          WHEN excluded.difficulty IS NOT NULL AND excluded.difficulty_estimated = 1 AND tabs.difficulty_estimated = 1 AND excluded.estimator_version < tabs.estimator_version THEN tabs.difficulty_estimated
          WHEN excluded.difficulty IS NOT NULL THEN excluded.difficulty_estimated
          ELSE tabs.difficulty_estimated
        END,
        estimator_version = CASE
          WHEN excluded.difficulty IS NOT NULL AND excluded.difficulty_estimated = 0 THEN 0
          WHEN tabs.difficulty IS NOT NULL AND tabs.difficulty_estimated = 0 THEN 0
          WHEN excluded.difficulty_estimated = 1 AND excluded.estimator_version >= tabs.estimator_version THEN excluded.estimator_version
          ELSE tabs.estimator_version
        END,
        quality_rating = COALESCE(excluded.quality_rating, tabs.quality_rating),
        raw_content = COALESCE(excluded.raw_content, tabs.raw_content),
        file_url = COALESCE(excluded.file_url, tabs.file_url),
        fetched_at = excluded.fetched_at,
        expires_at = excluded.expires_at
    `);

    stmt.run({
      id: tab.id,
      source: tab.source,
      source_url: tab.sourceUrl,
      game: tab.game,
      console: tab.console,
      song_title: tab.songTitle,
      author: tab.author,
      composer: tab.composer ?? null,
      tuning: tab.tuning,
      format: tab.format,
      difficulty: tab.difficulty ?? null,
      difficulty_estimated: tab.difficultyEstimated ? 1 : 0,
      estimator_version: tab.estimatorVersion ?? 0,
      quality_rating: tab.qualityRating ?? null,
      raw_content: tab.rawContent,
      file_url: tab.fileUrl,
      fetched_at: now,
      expires_at: now + ttlSeconds,
    });
  }

  /**
   * Compute (or refresh stale-version) estimated difficulty locally for any
   * cached ASCII tabs that have no community difficulty rating. Zero network calls.
   */
  backfillEstimatedDifficulties(): number {
    const rows = this.db
      .prepare(
        `SELECT id, raw_content FROM tabs
         WHERE format = 'ascii' AND raw_content IS NOT NULL
           AND (difficulty IS NULL OR (difficulty_estimated = 1 AND estimator_version < ?))`,
      )
      .all(DIFFICULTY_ESTIMATOR_VERSION) as Array<{ id: string; raw_content: string }>;

    if (rows.length === 0) return 0;

    const updateStmt = this.db.prepare(
      `UPDATE tabs
       SET difficulty = ?, difficulty_estimated = 1, estimator_version = ?
       WHERE id = ? AND (difficulty IS NULL OR difficulty_estimated = 1)`,
    );
    let updated = 0;
    const run = this.db.transaction(() => {
      for (const r of rows) {
        const est = estimateAsciiDifficulty(r.raw_content);
        if (est !== null) {
          updateStmt.run(est, DIFFICULTY_ESTIMATOR_VERSION, r.id);
          updated += 1;
        }
      }
    });
    run();
    return updated;
  }

  upsertTabSummaries(summaries: TabSummary[]): void {
    const insertMany = this.db.transaction((items: TabSummary[]) => {
      for (const s of items) {
        this.upsertTab({ ...s, rawContent: null }, SEARCH_TTL_SECONDS);
      }
    });
    insertMany(summaries);
  }

  getTab(id: string, allowStale = false): { tab: UnifiedTab; stale: boolean } | null {
    const row = this.db
      .prepare('SELECT * FROM tabs WHERE id = ?')
      .get(id) as TabRow | undefined;
    if (!row) return null;
    const now = Math.floor(Date.now() / 1000);
    const stale = row.expires_at < now;
    if (stale && !allowStale) return null;
    return { tab: this.rowToTab(row), stale };
  }

  getCachedSearch(
    cacheKey: string,
    allowStale = false,
  ): { tabs: TabSummary[]; stale: boolean } | null {
    const row = this.db
      .prepare('SELECT results_json, expires_at FROM search_cache WHERE cache_key = ?')
      .get(cacheKey) as { results_json: string; expires_at: number } | undefined;
    if (!row) return null;
    const now = Math.floor(Date.now() / 1000);
    const stale = row.expires_at < now;
    if (stale && !allowStale) return null;
    try {
      return { tabs: JSON.parse(row.results_json) as TabSummary[], stale };
    } catch {
      return null;
    }
  }

  setCachedSearch(
    cacheKey: string,
    tabs: TabSummary[],
    ttlSeconds = SEARCH_TTL_SECONDS,
  ): void {
    const now = Math.floor(Date.now() / 1000);
    this.db
      .prepare(`
        INSERT INTO search_cache (cache_key, results_json, fetched_at, expires_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(cache_key) DO UPDATE SET
          results_json = excluded.results_json,
          fetched_at = excluded.fetched_at,
          expires_at = excluded.expires_at
      `)
      .run(cacheKey, JSON.stringify(tabs), now, now + ttlSeconds);
  }

  getCachedGames(
    source: string,
    allowStale = false,
  ): { games: GameSummary[]; stale: boolean } | null {
    const row = this.db
      .prepare('SELECT games_json, expires_at FROM games_cache WHERE source = ?')
      .get(source) as { games_json: string; expires_at: number } | undefined;
    if (!row) return null;
    const now = Math.floor(Date.now() / 1000);
    const stale = row.expires_at < now;
    if (stale && !allowStale) return null;
    try {
      return { games: JSON.parse(row.games_json) as GameSummary[], stale };
    } catch {
      return null;
    }
  }

  setCachedGames(
    source: string,
    games: GameSummary[],
    ttlSeconds = GAMES_TTL_SECONDS,
  ): void {
    const now = Math.floor(Date.now() / 1000);
    this.db
      .prepare(`
        INSERT INTO games_cache (source, games_json, fetched_at, expires_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(source) DO UPDATE SET
          games_json = excluded.games_json,
          fetched_at = excluded.fetched_at,
          expires_at = excluded.expires_at
      `)
      .run(source, JSON.stringify(games), now, now + ttlSeconds);
  }

  countTabs(): number {
    const row = this.db.prepare('SELECT COUNT(*) as count FROM tabs').get() as { count: number };
    return row.count;
  }

  countTabsBySource(source: string): number {
    const row = this.db
      .prepare('SELECT COUNT(*) as count FROM tabs WHERE source = ?')
      .get(source) as { count: number };
    return row.count;
  }

  hasTab(id: string): boolean {
    const row = this.db
      .prepare('SELECT 1 FROM tabs WHERE id = ? LIMIT 1')
      .get(id);
    return Boolean(row);
  }

  /**
   * Upsert tab metadata rows without expiring existing rows or clobbering cached `raw_content`.
   * Returns how many rows were brand new (not previously in SQLite).
   */
  upsertCatalogMetadata(items: TabSummary[], ttlSeconds = 60 * 60 * 24 * 365): number {
    let newlyInserted = 0;
    const checkStmt = this.db.prepare('SELECT 1 FROM tabs WHERE id = ? LIMIT 1');
    const run = this.db.transaction((list: TabSummary[]) => {
      for (const s of list) {
        const existed = Boolean(checkStmt.get(s.id));
        if (!existed) newlyInserted += 1;
        this.upsertTab({ ...s, rawContent: null }, ttlSeconds);
      }
    });
    run(items);
    return newlyInserted;
  }

  getSyncState(source: string): {
    initialComplete: boolean;
    lastSyncedAt: string | null;
    pagesIndexed: number;
  } {
    const row = this.db
      .prepare(
        'SELECT initial_complete, last_synced_at, pages_indexed FROM sync_state WHERE source = ?',
      )
      .get(source) as
      | {
          initial_complete: number;
          last_synced_at: string | null;
          pages_indexed: number;
        }
      | undefined;

    if (!row) {
      return { initialComplete: false, lastSyncedAt: null, pagesIndexed: 0 };
    }
    return {
      initialComplete: row.initial_complete === 1,
      lastSyncedAt: row.last_synced_at,
      pagesIndexed: row.pages_indexed,
    };
  }

  setSyncState(
    source: string,
    state: { initialComplete: boolean; lastSyncedAt: string; pagesIndexed: number },
  ): void {
    const now = Math.floor(Date.now() / 1000);
    this.db
      .prepare(`
        INSERT INTO sync_state (source, initial_complete, last_synced_at, pages_indexed, updated_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(source) DO UPDATE SET
          initial_complete = excluded.initial_complete,
          last_synced_at = excluded.last_synced_at,
          pages_indexed = excluded.pages_indexed,
          updated_at = excluded.updated_at
      `)
      .run(
        source,
        state.initialComplete ? 1 : 0,
        state.lastSyncedAt,
        state.pagesIndexed,
        now,
      );
  }

  queryCatalog(params: {
    q?: string;
    console?: string;
    format?: string;
    game?: string;
    source?: string;
    series?: string;
    genre?: string;
    composer?: string;
    difficulty?: DifficultyTier;
    minDifficulty?: number;
    maxDifficulty?: number;
    sort?: TabSortOption;
    limit?: number;
    offset?: number;
    offlineOnly?: boolean;
  }): { tabs: TabSummary[]; total: number; hasMore: boolean } {
    const where: string[] = [];
    const args: unknown[] = [];

    if (params.offlineOnly) {
      where.push("source = 'local-fixtures'");
    } else if (params.source && params.source.toLowerCase() !== 'all') {
      where.push('source = ? COLLATE NOCASE');
      args.push(params.source);
    }

    if (params.console && params.console.toLowerCase() !== 'all') {
      where.push('console = ? COLLATE NOCASE');
      args.push(params.console);
    }

    if (params.format && params.format.toLowerCase() !== 'all') {
      const f = params.format.toLowerCase();
      if (f === 'gp' || f === 'guitarpro') {
        where.push("format != 'ascii'");
      } else {
        where.push('format = ? COLLATE NOCASE');
        args.push(f);
      }
    }

    if (params.game && params.game.trim()) {
      where.push('LOWER(game) LIKE ?');
      args.push(`%${params.game.trim().toLowerCase()}%`);
    }

    const hasQuery = Boolean(params.q && params.q.trim());
    const seriesDef = params.series ? getSeriesById(params.series) : undefined;
    const genreDef = params.genre ? getGenreById(params.genre) : undefined;
    const composerDef = params.composer ? getComposerById(params.composer) : undefined;
    const needsTsFilter = hasQuery || Boolean(seriesDef) || Boolean(genreDef) || Boolean(composerDef);

    const tierRange = params.difficulty
      ? getDifficultyRangeForTier(params.difficulty)
      : {};
    const minD = params.minDifficulty ?? tierRange.min;
    const maxD = params.maxDifficulty ?? tierRange.max;
    if (minD !== undefined) {
      where.push('difficulty IS NOT NULL AND difficulty >= ?');
      args.push(minD);
    }
    if (maxD !== undefined) {
      where.push('difficulty IS NOT NULL AND difficulty <= ?');
      args.push(maxD);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    let orderSql =
      "CASE WHEN source = 'local-fixtures' THEN 0 ELSE 1 END ASC, fetched_at DESC, id ASC";
    if (params.sort === 'difficulty_asc') {
      orderSql = 'CASE WHEN difficulty IS NULL THEN 1 ELSE 0 END ASC, difficulty ASC, quality_rating DESC';
    } else if (params.sort === 'difficulty_desc') {
      orderSql = 'CASE WHEN difficulty IS NULL THEN 1 ELSE 0 END ASC, difficulty DESC, quality_rating DESC';
    } else if (params.sort === 'quality_desc') {
      orderSql = 'CASE WHEN quality_rating IS NULL THEN 1 ELSE 0 END ASC, quality_rating DESC, difficulty ASC';
    }

    const limit = Math.min(Math.max(params.limit ?? 60, 1), 200);
    const offset = Math.max(params.offset ?? 0, 0);

    const mapRow = (row: TabSummaryRow): TabSummary => ({
      id: row.id,
      source: row.source,
      sourceUrl: row.source_url,
      game: row.game,
      console: row.console,
      songTitle: row.song_title,
      author: row.author,
      composer: row.composer ?? null,
      tuning: row.tuning,
      format: row.format,
      difficulty: row.difficulty ?? null,
      difficultyEstimated: Boolean(row.difficulty_estimated),
      estimatorVersion: row.estimator_version ?? 0,
      qualityRating: row.quality_rating ?? null,
      fileUrl: row.file_url,
      hasContent: Boolean(row.has_raw || (isGuitarProFormat(row.format) && row.file_url)),
    });

    if (!needsTsFilter) {
      const countRow = this.db
        .prepare(`SELECT COUNT(*) as count FROM tabs ${whereSql}`)
        .get(...args) as { count: number };
      const total = countRow.count;

      const rows = this.db
        .prepare(
          `SELECT id, source, source_url, game, console, song_title, author, composer, tuning, format, difficulty, difficulty_estimated, estimator_version, quality_rating, file_url,
                  (raw_content IS NOT NULL AND raw_content != '') AS has_raw
           FROM tabs ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`,
        )
        .all(...args, limit, offset) as TabSummaryRow[];

      const tabs = rows.map(mapRow);
      return { tabs, total, hasMore: offset + tabs.length < total };
    }

    // Lenient / fuzzy search & series/genre filters in pure TS
    const candidates = this.db
      .prepare(
        `SELECT id, source, source_url, game, console, song_title, author, composer, tuning, format, difficulty, difficulty_estimated, estimator_version, quality_rating, file_url,
                (raw_content IS NOT NULL AND raw_content != '') AS has_raw
         FROM tabs ${whereSql} ORDER BY ${orderSql}`,
      )
      .all(...args) as TabSummaryRow[];

    const query = (params.q ?? '').trim();
    const scored: Array<{ tab: TabSummary; score: number }> = [];
    for (const row of candidates) {
      const tab = mapRow(row);
      if (seriesDef && !matchesSeries(tab, seriesDef)) continue;
      if (genreDef && !matchesGenre(tab, genreDef)) continue;
      if (composerDef && !matchesComposer(tab, composerDef)) continue;
      if (hasQuery) {
        const score = scoreSearchMatch(query, tab);
        if (score <= 0) continue;
        scored.push({ tab, score });
      } else {
        scored.push({ tab, score: 1 });
      }
    }

    if (hasQuery && (!params.sort || params.sort === 'default')) {
      scored.sort((a, b) => b.score - a.score);
    }

    const total = scored.length;
    const paged = scored.slice(offset, offset + limit).map((entry) => entry.tab);
    return { tabs: paged, total, hasMore: offset + paged.length < total };
  }

  listDistinctConsoles(): Array<{ name: string; count: number }> {
    return this.db
      .prepare(
        'SELECT console as name, COUNT(*) as count FROM tabs GROUP BY console ORDER BY count DESC, console ASC',
      )
      .all() as Array<{ name: string; count: number }>;
  }

  /**
   * Compute exact counts across the full cached catalog for Series, Genres,
   * and Consoles without ever pulling `raw_content` into memory.
   */
  getDiscoveryCounts(): DiscoveryCountsResponse {
    const series: Record<string, number> = {};
    const genres: Record<string, number> = {};
    const consoles: Record<string, number> = {};
    const composers: Record<string, number> = {};
    for (const s of SERIES_CATALOG) series[s.id] = 0;
    for (const g of GENRE_CATALOG) genres[g.id] = 0;
    for (const c of COMPOSER_CATALOG) composers[c.id] = 0;

    const rows = this.db
      .prepare(
        'SELECT id, source, source_url, game, console, song_title, author, composer, tuning, format, difficulty, difficulty_estimated, estimator_version, quality_rating, file_url FROM tabs',
      )
      .all() as Array<Omit<TabSummaryRow, 'has_raw'>>;

    for (const row of rows) {
      const consoleKey = row.console;
      consoles[consoleKey] = (consoles[consoleKey] ?? 0) + 1;
      const summary: TabSummary = {
        id: row.id,
        source: row.source,
        sourceUrl: row.source_url,
        game: row.game,
        console: row.console,
        songTitle: row.song_title,
        author: row.author,
        composer: row.composer ?? null,
        tuning: row.tuning,
        format: row.format,
        difficulty: row.difficulty ?? null,
        difficultyEstimated: Boolean(row.difficulty_estimated),
        estimatorVersion: row.estimator_version ?? 0,
        qualityRating: row.quality_rating ?? null,
        fileUrl: row.file_url,
        hasContent: false,
      };
      for (const s of SERIES_CATALOG) {
        if (matchesSeries(summary, s)) series[s.id] += 1;
      }
      for (const g of GENRE_CATALOG) {
        if (matchesGenre(summary, g)) genres[g.id] += 1;
      }
      for (const c of COMPOSER_CATALOG) {
        if (matchesComposer(summary, c)) composers[c.id] += 1;
      }
    }

    return { series, genres, consoles, composers };
  }

  close(): void {
    this.db.close();
  }
}
