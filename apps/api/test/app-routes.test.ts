import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

describe('HTTP API routes', () => {
  const openDbs: Array<{ close: () => void }> = [];

  afterEach(() => {
    while (openDbs.length > 0) {
      openDbs.pop()?.close();
    }
  });

  function makeApp() {
    const created = createApp({ dbPath: ':memory:', autoSync: false });
    openDbs.push(created.db);
    return created;
  }

  it('GET /health returns ok status and seeded local fixtures', async () => {
    const { app } = makeApp();
    const res = await app.request('/health');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; cachedTabs: number; adapters: string[] };
    expect(body.status).toBe('ok');
    expect(body.cachedTabs).toBeGreaterThanOrEqual(5);
    expect(body.adapters).toContain('local-fixtures');
  });

  it('GET /api/tabs returns paginated fixture results with hasMore', async () => {
    const { app } = makeApp();
    const res = await app.request('/api/tabs?limit=2&offset=0');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      tabs: Array<{ id: string }>;
      total: number;
      hasMore: boolean;
    };
    expect(body.tabs).toHaveLength(2);
    expect(body.total).toBeGreaterThanOrEqual(5);
    expect(body.hasMore).toBe(true);
  });

  it('GET /api/tabs/:id returns 400 on malformed percent encoding', async () => {
    const { app } = makeApp();
    const res = await app.request('/api/tabs/%E0%A4%A');
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/malformed/i);
  });

  it('GET /api/discovery/counts returns full catalog series, genre, console, and composer counts', async () => {
    const { app } = makeApp();
    const res = await app.request('/api/discovery/counts');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      series: Record<string, number>;
      genres: Record<string, number>;
      consoles: Record<string, number>;
      composers: Record<string, number>;
    };
    expect(body.series.zelda).toBeGreaterThanOrEqual(2);
    expect(body.consoles.SNES).toBeGreaterThanOrEqual(2);
    expect(typeof body.genres.platformer).toBe('number');
    expect(typeof body.composers['koji-kondo']).toBe('number');
  });

  it('GET /api/tabs?composer= filters tabs by composer metadata or game catalog', async () => {
    const { app, db } = makeApp();
    db.upsertTab({
      id: 'vgjam:99999',
      source: 'videogamejam.com',
      sourceUrl: 'https://videogamejam.com/tabs/99999',
      game: 'Mystery Title',
      console: 'SNES',
      songTitle: 'Test Theme',
      author: 'Tester',
      composer: 'Koji Kondo',
      tuning: 'Standard',
      format: 'ascii',
      difficulty: 2,
      qualityRating: 4,
      rawContent: 'e|-0-|',
      fileUrl: null,
    });
    const res = await app.request('/api/tabs?composer=koji-kondo');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { tabs: Array<{ id: string }> };
    expect(body.tabs.some((t) => t.id === 'vgjam:99999')).toBe(true);
  });

  it('GET /api/proxy/gp/:id returns 404 for unknown tabs and 403 for disallowed URLs', async () => {
    const { app, db } = makeApp();
    const missing = await app.request('/api/proxy/gp/does-not-exist');
    expect(missing.status).toBe(404);

    db.upsertTab({
      id: 'gprotab:misc/blocked-uploads',
      source: 'gprotab.net',
      sourceUrl: 'https://gprotab.net/en/tabs/misc/blocked-uploads',
      game: 'Test Game',
      console: 'Other',
      songTitle: 'Blocked Path',
      author: 'Tester',
      tuning: 'Standard',
      format: 'gp5',
      difficulty: null,
      qualityRating: null,
      rawContent: null,
      fileUrl: 'https://gprotab.net/uploads/forbidden.gp5',
    });
    const disallowedPath = await app.request(
      `/api/proxy/gp/${encodeURIComponent('gprotab:misc/blocked-uploads')}`,
    );
    expect(disallowedPath.status).toBe(403);

    db.upsertTab({
      id: 'gprotab:misc/ssrf-host',
      source: 'gprotab.net',
      sourceUrl: 'https://gprotab.net/en/tabs/misc/ssrf-host',
      game: 'Test Game',
      console: 'Other',
      songTitle: 'Bad Host',
      author: 'Tester',
      tuning: 'Standard',
      format: 'gp5',
      difficulty: null,
      qualityRating: null,
      rawContent: null,
      fileUrl: 'http://127.0.0.1:9999/secret.gp5',
    });
    const badHost = await app.request(
      `/api/proxy/gp/${encodeURIComponent('gprotab:misc/ssrf-host')}`,
    );
    expect(badHost.status).toBe(403);
  });

  it('GET /api/fixtures/:filename blocks path traversal', async () => {
    const { app } = makeApp();
    const res = await app.request('/api/fixtures/..%2Fpackage.json');
    expect([400, 403, 404]).toContain(res.status);
  });
});
