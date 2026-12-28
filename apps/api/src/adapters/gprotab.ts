import type { GameSummary, TabSummary, UnifiedTab } from '@vgtab/shared';
import { politeFetch, type HostRateLimiter } from '../rateLimiter';
import type { SearchOptions, TabSourceAdapter } from './types';
import {
  parseGProTabDetailHtml,
  parseGProTabListingHtml,
} from './gprotabParsers';

const SOURCE_NAME = 'gprotab.net';
const BASE_URL = 'https://gprotab.net';

export class GProTabAdapter implements TabSourceAdapter {
  readonly name = SOURCE_NAME;

  constructor(private readonly limiter?: HostRateLimiter) {}

  async fetchMiscGamesCatalog(): Promise<TabSummary[]> {
    const res = await politeFetch(
      `${BASE_URL}/en/tabs/misc-computer-games`,
      {},
      this.limiter,
    );
    const html = await res.text();
    return parseGProTabListingHtml(html, 'misc-computer-games');
  }

  async search(_query: string, _options?: SearchOptions): Promise<TabSummary[]> {
    // Full misc-computer-games listing is indexed once on startup for fast local fuzzy search.
    return [];
  }

  async listGames(): Promise<GameSummary[]> {
    return [];
  }

  async fetchTab(idOrUrl: string): Promise<UnifiedTab | null> {
    let artistSlug = '';
    let songSlug = '';
    if (idOrUrl.startsWith('gprotab:')) {
      const rest = idOrUrl.slice('gprotab:'.length);
      const parts = rest.split('/');
      if (parts.length !== 2) return null;
      artistSlug = parts[0];
      songSlug = parts[1];
    } else if (idOrUrl.startsWith('http://') || idOrUrl.startsWith('https://')) {
      try {
        const parsed = new URL(idOrUrl);
        const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
        if (host !== 'gprotab.net') return null;
        const m = parsed.pathname.match(/^\/en\/tabs\/([a-z0-9-]+)\/([a-z0-9-]+)\/?$/i);
        if (!m) return null;
        artistSlug = m[1];
        songSlug = m[2];
      } catch {
        return null;
      }
    }
    if (!/^[a-z0-9-]+$/i.test(artistSlug) || !/^[a-z0-9-]+$/i.test(songSlug)) {
      return null;
    }

    const res = await politeFetch(
      `${BASE_URL}/en/tabs/${artistSlug}/${songSlug}`,
      {},
      this.limiter,
    );
    const html = await res.text();
    return parseGProTabDetailHtml(html, artistSlug, songSlug);
  }
}
