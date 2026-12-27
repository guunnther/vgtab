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

  it('GET /api/discovery/counts returns full catalog series, genre, and console counts', async () => {
    const { app } = makeApp();
    const res = await app.request('/api/discovery/counts');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      series: Record<string, number>;
      genres: Record<string, number>;
      consoles: Record<string, number>;
    };
    expect(body.series.zelda).toBeGreaterThanOrEqual(2);
    expect(body.consoles.SNES).toBeGreaterThanOrEqual(2);
    expect(typeof body.genres.platformer).toBe('number');
  });

  it('GET /api/fixtures/:filename blocks path traversal', async () => {
    const { app } = makeApp();
    const res = await app.request('/api/fixtures/..%2Fpackage.json');
    expect([400, 403, 404]).toContain(res.status);
  });
});
