import { Hono } from 'hono';
import { cors } from 'hono/cors';
import fs from 'node:fs';
import path from 'node:path';
import { GameTabsAdapter } from './adapters/gametabs';
import { GProTabAdapter } from './adapters/gprotab';
import { getAllLocalFixtureTabs, LocalFixturesAdapter } from './adapters/localFixtures';
import { NesGameTabsAdapter } from './adapters/nesgametabs';
import { VideoGameJamAdapter } from './adapters/videogamejam';
import { TabAggregator } from './aggregator';
import { TabCacheDB } from './db';
import { CatalogIndexer } from './indexer';
import { HostRateLimiter, politeFetch } from './rateLimiter';

const ALLOWED_GP_PROXY_HOSTS = new Set([
  'gprotab.net',
  'www.gprotab.net',
  'gametabs.net',
  'www.gametabs.net',
]);
const MAX_PROXY_GP_BYTES = 10 * 1024 * 1024; // 10 MB

export interface CreateAppOptions {
  dbPath?: string;
  fixturesDir?: string;
  /** Disable automatic startup background sync (e.g. for tests) */
  autoSync?: boolean;
  /** Pages of gametabs.net /recent-tabs (30 tabs each) to fetch on first run */
  initialGameTabsPages?: number;
}

export function createApp(options: CreateAppOptions = {}) {
  const db = new TabCacheDB(options.dbPath);

  // Seed local fixtures immediately so offline & first-load reads are instant
  for (const tab of getAllLocalFixtureTabs()) {
    db.upsertTab(tab, 60 * 60 * 24 * 365);
  }
  // Compute estimated difficulty locally for any already-cached ASCII tabs missing community votes
  db.backfillEstimatedDifficulties();

  const sharedLimiter = new HostRateLimiter();
  const gameTabsAdapter = new GameTabsAdapter();
  const nesGameTabsAdapter = new NesGameTabsAdapter();
  const videoGameJamAdapter = new VideoGameJamAdapter(sharedLimiter);
  const gproTabAdapter = new GProTabAdapter(sharedLimiter);

  const aggregator = new TabAggregator(db, [
    new LocalFixturesAdapter(),
    gameTabsAdapter,
    nesGameTabsAdapter,
    videoGameJamAdapter,
    gproTabAdapter,
  ]);

  const indexer = new CatalogIndexer(
    db,
    gameTabsAdapter,
    nesGameTabsAdapter,
    { initialGameTabsPages: options.initialGameTabsPages ?? 20 },
    videoGameJamAdapter,
    gproTabAdapter,
  );

  if (options.autoSync !== false) {
    // Non-blocking background sync: first startup indexes catalog politely;
    // subsequent startups only check for tabs added since the last sync!
    void indexer.runSync();
  }

  const fixturesDir =
    options.fixturesDir ?? path.resolve(process.cwd(), 'fixtures');

  const app = new Hono();

  app.use(
    '*',
    cors({
      origin: '*',
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Content-Type'],
    }),
  );

  app.get('/health', (c) => {
    return c.json({
      status: 'ok',
      adapters: aggregator.getAdapterNames(),
      cachedTabs: db.countTabs(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/tabs', async (c) => {
    const q = c.req.query('q') ?? '';
    const consoleFilter = c.req.query('console');
    const format = c.req.query('format');
    const game = c.req.query('game');
    const source = c.req.query('source');
    const series = c.req.query('series');
    const genre = c.req.query('genre');
    const composer = c.req.query('composer');
    const difficulty = c.req.query('difficulty') as
      | 'All'
      | 'Beginner'
      | 'Intermediate'
      | 'Advanced'
      | undefined;
    const rawMin = c.req.query('minDifficulty');
    const rawMax = c.req.query('maxDifficulty');
    const minDifficulty = rawMin !== undefined ? Number(rawMin) : undefined;
    const maxDifficulty = rawMax !== undefined ? Number(rawMax) : undefined;
    const rawSort = c.req.query('sort');
    const sort =
      rawSort === 'difficulty_asc' ||
      rawSort === 'difficulty_desc' ||
      rawSort === 'quality_desc'
        ? rawSort
        : 'default';
    const limit = Number(c.req.query('limit') ?? 50);
    const offset = Number(c.req.query('offset') ?? 0);
    const offlineOnly = c.req.query('offline') === 'true';

    const result = await aggregator.search({
      q,
      console: consoleFilter,
      format,
      game,
      source,
      series,
      genre,
      composer,
      difficulty,
      minDifficulty: Number.isFinite(minDifficulty) ? minDifficulty : undefined,
      maxDifficulty: Number.isFinite(maxDifficulty) ? maxDifficulty : undefined,
      sort,
      limit: Number.isFinite(limit) ? limit : 50,
      offset: Number.isFinite(offset) ? offset : 0,
      offlineOnly,
    });

    return c.json(result);
  });

  app.get('/api/tabs/:id', async (c) => {
    let rawId: string;
    try {
      rawId = decodeURIComponent(c.req.param('id'));
    } catch {
      return c.json({ error: 'Malformed tab id encoding' }, 400);
    }
    const { tab, warning } = await aggregator.getTab(rawId);

    if (!tab) {
      return c.json(
        { error: 'Tab not found', id: rawId, warning: warning ?? null },
        404,
      );
    }

    return c.json({ tab, warning: warning ?? null });
  });

  app.get('/api/games', async (c) => {
    const filterConsole = c.req.query('console');
    const q = c.req.query('q');
    const result = await aggregator.listGames(filterConsole, q);
    return c.json(result);
  });

  app.get('/api/consoles', async (c) => {
    const consoles = await aggregator.listConsoles();
    return c.json({ consoles });
  });

  app.get('/api/discovery/counts', (c) => {
    return c.json(db.getDiscoveryCounts());
  });

  app.get('/api/sync/status', (c) => {
    return c.json(indexer.getStatus());
  });

  app.post('/api/sync', async (c) => {
    let expandGameTabsPages = 0;
    try {
      const body = (await c.req.json()) as { expandPages?: number };
      if (typeof body?.expandPages === 'number' && body.expandPages > 0) {
        expandGameTabsPages = Math.min(Math.floor(body.expandPages), 20);
      }
    } catch {
      // No JSON body is fine for standard incremental sync check
    }
    void indexer.runSync({ expandGameTabsPages });
    return c.json(indexer.getStatus(), 202);
  });

  // Safe SSRF-guarded GP proxy for Expo Web CORS (strictly allowlisted cached rows only)
  app.get('/api/proxy/gp/:id', async (c) => {
    let rawId: string;
    try {
      rawId = decodeURIComponent(c.req.param('id'));
    } catch {
      return c.json({ error: 'Malformed tab id encoding' }, 400);
    }

    const cached = db.getTab(rawId, true);
    const fileUrl = cached?.tab.fileUrl;
    if (!fileUrl) {
      return c.json({ error: 'No cached downloadable file for this tab id' }, 404);
    }

    let parsed: URL;
    try {
      parsed = new URL(fileUrl);
    } catch {
      return c.json({ error: 'Invalid stored file URL' }, 400);
    }
    const host = parsed.hostname.toLowerCase();
    if (
      parsed.protocol !== 'https:' ||
      !ALLOWED_GP_PROXY_HOSTS.has(host) ||
      /^\/uploads(\/|$)/i.test(parsed.pathname)
    ) {
      return c.json({ error: 'Stored file URL host or path not allowed' }, 403);
    }

    try {
      const upstream = await politeFetch(parsed.toString(), {}, sharedLimiter);
      const lenHeader = Number(upstream.headers.get('content-length') ?? 0);
      if (lenHeader > MAX_PROXY_GP_BYTES) {
        return c.json({ error: 'Upstream file exceeds 10 MB limit' }, 413);
      }
      const buf = await upstream.arrayBuffer();
      if (buf.byteLength > MAX_PROXY_GP_BYTES) {
        return c.json({ error: 'Upstream file exceeds 10 MB limit' }, 413);
      }
      const disposition = upstream.headers.get('content-disposition');
      return new Response(buf, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, max-age=3600',
          ...(disposition ? { 'Content-Disposition': disposition } : {}),
        },
      });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Upstream fetch failed' },
        502,
      );
    }
  });

  app.get('/api/fixtures/:filename', (c) => {
    const requested = c.req.param('filename');
    // Guard against path traversal: only allow single safe filenames
    if (!/^[a-zA-Z0-9._-]+$/.test(requested)) {
      return c.json({ error: 'Invalid fixture filename' }, 400);
    }
    const target = path.resolve(fixturesDir, requested);
    if (!target.startsWith(path.resolve(fixturesDir) + path.sep)) {
      return c.json({ error: 'Forbidden' }, 403);
    }
    if (!fs.existsSync(target)) {
      return c.json({ error: 'Fixture not found' }, 404);
    }
    const data = fs.readFileSync(target);
    return new Response(data, {
      status: 200,
      headers: {
        'Content-Type': requested.endsWith('.txt')
          ? 'text/plain; charset=utf-8'
          : 'application/octet-stream',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  });

  return { app, db, aggregator, indexer };
}
