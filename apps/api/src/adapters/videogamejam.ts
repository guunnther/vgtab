import type { GameSummary, TabSummary, UnifiedTab } from '@vgtab/shared';
import { politeFetch, type HostRateLimiter } from '../rateLimiter';
import type { SearchOptions, TabSourceAdapter } from './types';
import {
  VGJAM_CONSOLE_SLUGS,
  parseVideoGameJamConsoleHtml,
  parseVideoGameJamTabHtml,
} from './videogamejamParsers';

const SOURCE_NAME = 'videogamejam.com';
const BASE_URL = 'https://videogamejam.com';

export class VideoGameJamAdapter implements TabSourceAdapter {
  readonly name = SOURCE_NAME;

  constructor(private readonly limiter?: HostRateLimiter) {}

  async fetchConsoleCatalog(consoleSlug: string): Promise<TabSummary[]> {
    const safeSlug = consoleSlug.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!safeSlug) return [];
    const res = await politeFetch(`${BASE_URL}/tabs/${safeSlug}`, {}, this.limiter);
    const html = await res.text();
    return parseVideoGameJamConsoleHtml(html, safeSlug);
  }

  getAllConsoleSlugs(): string[] {
    return VGJAM_CONSOLE_SLUGS.map((entry) => entry.slug);
  }

  async search(_query: string, _options?: SearchOptions): Promise<TabSummary[]> {
    // VideoGameJam relies on Google Custom Search (no native search API);
    // all consoles are indexed into SQLite during startup sync for fast fuzzy search.
    return [];
  }

  async listGames(): Promise<GameSummary[]> {
    return [];
  }

  async fetchTab(idOrUrl: string): Promise<UnifiedTab | null> {
    let numericId = '';
    if (idOrUrl.startsWith('vgjam:')) {
      numericId = idOrUrl.slice('vgjam:'.length);
    } else if (idOrUrl.startsWith('http://') || idOrUrl.startsWith('https://')) {
      try {
        const parsed = new URL(idOrUrl);
        const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
        if (host !== 'videogamejam.com') return null;
        const m = parsed.pathname.match(/^\/tabs\/(\d+)\/?$/);
        if (m) numericId = m[1];
      } catch {
        return null;
      }
    }
    if (!/^\d+$/.test(numericId)) return null;

    const res = await politeFetch(`${BASE_URL}/tabs/${numericId}`, {}, this.limiter);
    const html = await res.text();
    return parseVideoGameJamTabHtml(html, numericId);
  }
}
