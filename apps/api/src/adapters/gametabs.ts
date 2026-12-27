import * as cheerio from 'cheerio';
import {
  filterFuzzyGameMatches,
  getConsoleDefinition,
  normalizeConsole,
  normalizeDifficulty,
  normalizeQualityRating,
  type GameSummary,
  type TabFormat,
  type TabSummary,
  type UnifiedTab,
} from '@vgtab/shared';
import { politeFetch, type HostRateLimiter } from '../rateLimiter';
import type { SearchOptions, TabSourceAdapter } from './types';

const BASE_URL = 'https://gametabs.net';
const SOURCE_NAME = 'gametabs.net';

function formatTuningLabel(raw: string | undefined): string {
  if (!raw) return 'Standard (E A D G B E)';
  const compact = raw.replace(/\s+/g, '');
  if (compact.toUpperCase() === 'EADGBE' || compact.toUpperCase() === 'STANDARD') {
    return 'Standard (E A D G B E)';
  }
  // Case-sensitive so capital 'B' is parsed as note B, not flat 'b'
  if (/^([A-Ga-g][#b]?){6}$/.test(compact)) {
    const tokens = compact.match(/[A-Ga-g][#b]?/g);
    if (tokens && tokens.length === 6) {
      return tokens.map((t) => t[0].toUpperCase() + t.slice(1)).join(' ');
    }
  }
  return raw.trim();
}

const GAMETABS_SLUG_PATH_RE = /^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_-]*$/i;
const GAMETABS_GAME_SLUG_RE = /^[a-z0-9][a-z0-9_-]*$/i;

function isAllowedGameTabsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'gametabs.net' || host === 'www.gametabs.net';
  } catch {
    return false;
  }
}

function slugToTitle(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function extractSlugFromTabUrl(url: string): string | null {
  try {
    const parsed = new URL(url, BASE_URL);
    const match = parsed.pathname.match(/^\/tabs\/([^/]+\/[^/]+)\/?$/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

function inferFormatFromText(text: string): TabFormat {
  const lower = text.toLowerCase();
  if (lower.includes('.gpx')) return 'gpx';
  if (lower.includes('.gp5')) return 'gp5';
  if (lower.includes('.gp4')) return 'gp4';
  if (lower.includes('.gp3')) return 'gp3';
  return 'ascii';
}

/**
 * Pure HTML parser for gametabs.net search/recent-tabs listing pages.
 * Exported for deterministic unit testing with saved HTML fixtures.
 */
export function parseGameTabsSearchHtml(html: string): TabSummary[] {
  const $ = cheerio.load(html);
  const results: TabSummary[] = [];
  const seen = new Set<string>();

  $('.results-list .results-list-item').each((_, el) => {
    const item = $(el);
    const anchor =
      item.is('a[href*="/tabs/"]')
        ? item
        : item.find('a[href*="/tabs/"]').first().length > 0
          ? item.find('a[href*="/tabs/"]').first()
          : item.closest('a[href*="/tabs/"]');
    const href = anchor.attr('href');
    if (!href) return;

    const fullUrl = href.startsWith('http') ? href : `${BASE_URL}${href.startsWith('/') ? '' : '/'}${href}`;
    const slugPath = extractSlugFromTabUrl(fullUrl);
    if (!slugPath) return;

    const id = `gametabs:${slugPath}`;
    if (seen.has(id)) return;
    seen.add(id);

    const leftSpans = item.find('.split-row-left > span');
    const primaryLine = leftSpans.eq(0).text().trim() || anchor.text().trim();

    let songTitle = primaryLine;
    let game = '';
    const dashSplit = primaryLine.match(/^(.+?)\s+-\s+(.+)$/);
    if (dashSplit) {
      songTitle = dashSplit[1].trim();
      game = dashSplit[2].trim();
    } else {
      const [gameSlug, songSlug] = slugPath.split('/');
      game = slugToTitle(gameSlug);
      songTitle = primaryLine || slugToTitle(songSlug);
    }

    // Console appears inside the italic small span
    let rawConsole = '';
    leftSpans.each((idx, span) => {
      if (idx === 0) return;
      const s = $(span);
      const style = s.attr('style') ?? '';
      if (style.includes('font-style: italic') || s.hasClass('console')) {
        rawConsole = s.text().trim();
        return false;
      }
      return undefined;
    });

    // Author appears in "Tabber: @name", profile link, .tab-subtext, or .split-row-right
    let author = item.find('a[href*="/profile/"]').first().text().trim();
    if (!author) {
      const tabberMatch = item.text().match(/Tabber:\s*@?([^\n|·]+)/i);
      if (tabberMatch) author = tabberMatch[1].trim();
    }
    if (!author) {
      const subtext = item.find('.tab-subtext').text().trim();
      const byMatch = subtext.match(/by\s+([^·|\n]+)/i);
      if (byMatch) author = byMatch[1].trim();
    }
    if (!author) {
      const rightText = item.find('.split-row-right').text().trim();
      const byMatch = rightText.match(/by\s+([^·|\n]+)/i);
      if (byMatch) author = byMatch[1].trim();
    }

    // Extract difficulty & quality ratings from ".tab-rating-pips" title attributes
    let difficulty: number | null = null;
    let qualityRating: number | null = null;
    item.find('[title*="rating" i]').each((_, pipEl) => {
      const title = ($(pipEl).attr('title') ?? '').trim();
      const diffMatch = title.match(/^(\d+(?:\.\d+)?)\s+average\s+difficulty\s+rating/i);
      if (diffMatch) {
        difficulty = normalizeDifficulty(Number(diffMatch[1]));
        return;
      }
      const qualMatch = title.match(/^(\d+(?:\.\d+)?)\s+average\s+quality\s+rating/i);
      if (qualMatch) {
        qualityRating = normalizeQualityRating(Number(qualMatch[1]));
      }
    });

    results.push({
      id,
      source: SOURCE_NAME,
      sourceUrl: fullUrl,
      game: game || slugToTitle(slugPath.split('/')[0]),
      console: normalizeConsole(rawConsole),
      songTitle: songTitle || slugToTitle(slugPath.split('/')[1]),
      author: author || 'Community',
      tuning: 'Standard (E A D G B E)',
      format: inferFormatFromText(item.text()),
      difficulty,
      qualityRating,
      fileUrl: null,
      hasContent: false,
    });
  });

  return results;
}

/**
 * Pure HTML parser for gametabs.net/games directory pages.
 */
export function parseGameTabsGamesHtml(html: string): GameSummary[] {
  const $ = cheerio.load(html);
  const games: GameSummary[] = [];
  const seen = new Set<string>();

  $('.results-list .results-list-item, a[href*="/tabs?games="], a[href*="/games/"]').each((_, el) => {
    const node = $(el);
    const link = node.is('a') ? node : node.find('a').first();
    const href = link.attr('href') ?? '';
    const text = link.text().trim() || node.find('.split-row-left > span').first().text().trim();
    if (!text || text.length > 100) return;

    let slug = '';
    const gameParam = href.match(/[?&]games=([^&]+)/);
    const pathParam = href.match(/\/games\/([^/?#]+)/);
    if (gameParam) {
      slug = decodeURIComponent(gameParam[1]);
    } else if (pathParam) {
      slug = pathParam[1];
    } else {
      slug = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    }

    if (!slug || seen.has(slug)) return;
    seen.add(slug);

    const consoleSpan = node.find('span[style*="italic"]').first().text().trim();
    games.push({
      slug,
      name: text,
      console: normalizeConsole(consoleSpan),
      source: SOURCE_NAME,
    });
  });

  return games;
}

function inferFormatFromUrlOrText(urlOrText: string): TabFormat | null {
  const lower = urlOrText.toLowerCase();
  if (/\.gpx(\b|[?#]|$)/.test(lower)) return 'gpx';
  if (/\.gp5(\b|[?#]|$)/.test(lower)) return 'gp5';
  if (/\.gp4(\b|[?#]|$)/.test(lower)) return 'gp4';
  if (/\.gp3(\b|[?#]|$)/.test(lower)) return 'gp3';
  if (/\.gp(\b|[?#]|$)/.test(lower)) return 'gp';
  return null;
}

function findGuitarProDownload($: cheerio.CheerioAPI): {
  fileUrl: string;
  format: TabFormat;
} | null {
  let found: { fileUrl: string; format: TabFormat } | null = null;
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href')?.trim();
    if (!href) return;
    const format = inferFormatFromUrlOrText(href);
    if (format) {
      const fullUrl = href.startsWith('http')
        ? href
        : `${BASE_URL}${href.startsWith('/') ? '' : '/'}${href}`;
      found = { fileUrl: fullUrl, format };
      return false;
    }
    return undefined;
  });
  return found;
}

/**
 * Pure HTML parser for an individual gametabs.net tab page.
 * Strips `<span class="tab-print-break">` wrappers cleanly while preserving
 * exact monospaced whitespace and line breaks inside `<pre id="tab-text-view-text">`.
 * Also handles downloadable Guitar Pro tab pages gracefully when no `<pre>` block exists.
 */
export function parseGameTabsTabHtml(html: string, sourceUrl: string): UnifiedTab | null {
  const $ = cheerio.load(html);
  const pre = $('#tab-text-view-text').length > 0
    ? $('#tab-text-view-text').first()
    : $('pre').first();

  const gpDownload = findGuitarProDownload($);
  let rawContent: string | null = null;

  if (pre.length > 0) {
    // Unwrap print-break spans without collapsing inner whitespace
    pre.find('.tab-print-break').each((_, span) => {
      $(span).replaceWith($(span).text());
    });
    const text = pre.text().replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '');
    if (text.trim()) {
      rawContent = text;
    }
  }

  // If neither non-empty ASCII tab content nor a downloadable GP file exists, skip cleanly
  if (!rawContent && !gpDownload) {
    return null;
  }

  const slugPath = extractSlugFromTabUrl(sourceUrl) ?? 'unknown/tab';
  const [gameSlug, songSlug] = slugPath.split('/');

  let songTitle = $('#tab-page-tab-name').text().trim();
  const titleTag = $('title').text().trim();
  let game = '';
  let author = '';

  // Typical <title>: "Shadow Approaches Guitar Tab - Fire Emblem: The Blazing Blade (by corntastic) | Gametabs"
  const titleMatch = titleTag.match(
    /^(.+?)(?:\s+Guitar\s+Tab|\s+Bass\s+Tab|\s+Tab)?\s+-\s+(.+?)\s+\(by\s+([^)]+)\)\s*\|\s*Gametabs$/i,
  );
  if (titleMatch) {
    if (!songTitle) songTitle = titleMatch[1].trim();
    game = titleMatch[2].trim();
    author = titleMatch[3].trim();
  }

  if (!author) {
    author = $('a[href*="/profile/"]').first().text().trim() || 'Community';
  }
  if (!game) {
    game = slugToTitle(gameSlug || 'Unknown Game');
  }
  if (!songTitle) {
    songTitle = slugToTitle(songSlug || 'Untitled');
  }

  // Extract platform/console from explicit metadata text or embedded widget JSON
  let rawConsole = '';
  const bodyText = $.root().text();
  const platformMatch = bodyText.match(/Platform:\s*([^\n|]+)/i);
  if (platformMatch) {
    rawConsole = platformMatch[1].trim();
  }
  if (!rawConsole) {
    const attrEl = $('[data-platforms]').first();
    const rawAttr = attrEl.attr('data-platforms');
    if (rawAttr) {
      try {
        const parsed = JSON.parse(rawAttr) as Array<{ name?: string }>;
        if (parsed[0]?.name) rawConsole = parsed[0].name;
      } catch {
        // Ignore malformed attribute JSON
      }
    }
  }

  // Extract tuning from explicit tuning link or widget attribute
  let tuningRaw = $('a[href*="tunings="]').first().text().trim();
  if (!tuningRaw) {
    const tuningWidget = $('.tunings-widget, [data-tunings]').first();
    const rawTunings = tuningWidget.attr('data-tunings');
    if (rawTunings) {
      try {
        const parsed = JSON.parse(rawTunings) as Array<{ value?: string }>;
        if (parsed[0]?.value) tuningRaw = parsed[0].value;
      } catch {
        // Ignore malformed tuning JSON
      }
    }
  }

  // Extract average difficulty & quality ratings from embedded JSON (authoritative)
  // and ONLY fall back to community pip widgets — never to `.how-ratings-work-dialog-example`!
  let difficulty: number | null = null;
  let qualityRating: number | null = null;

  const decodedHtml = html.replace(/&quot;/g, '"');
  const diffJsonMatch = decodedHtml.match(
    /"average_difficulty_rating"\s*:\s*(\d+(?:\.\d+)?|null)/i,
  );
  const hasAuthoritativeDiff = Boolean(diffJsonMatch);
  if (diffJsonMatch && diffJsonMatch[1] !== 'null') {
    difficulty = normalizeDifficulty(Number(diffJsonMatch[1]));
  }

  const qualJsonMatch = decodedHtml.match(
    /"average_quality_rating"\s*:\s*(\d+(?:\.\d+)?|null)/i,
  );
  const hasAuthoritativeQual = Boolean(qualJsonMatch);
  if (qualJsonMatch && qualJsonMatch[1] !== 'null') {
    qualityRating = normalizeQualityRating(Number(qualJsonMatch[1]));
  }

  if (!hasAuthoritativeDiff || !hasAuthoritativeQual) {
    $('[title*="rating" i]').each((_, pipEl) => {
      const node = $(pipEl);
      // Skip help dialog example widgets (they hardcode fake "4.5 average difficulty rating" previews)
      if (node.closest('.how-ratings-work-dialog-example, .dialog').length > 0) {
        return;
      }
      const title = (node.attr('title') ?? '').trim();
      if (!hasAuthoritativeDiff && difficulty === null) {
        const m = title.match(/^(\d+(?:\.\d+)?)\s+average\s+difficulty\s+rating/i);
        if (m) difficulty = normalizeDifficulty(Number(m[1]));
      }
      if (!hasAuthoritativeQual && qualityRating === null) {
        const m = title.match(/^(\d+(?:\.\d+)?)\s+average\s+quality\s+rating/i);
        if (m) qualityRating = normalizeQualityRating(Number(m[1]));
      }
    });
  }

  return {
    id: `gametabs:${slugPath}`,
    source: SOURCE_NAME,
    sourceUrl: sourceUrl.startsWith('http') ? sourceUrl : `${BASE_URL}${sourceUrl}`,
    game,
    console: normalizeConsole(rawConsole),
    songTitle,
    author,
    tuning: formatTuningLabel(tuningRaw),
    format: !rawContent && gpDownload ? gpDownload.format : 'ascii',
    difficulty,
    qualityRating,
    rawContent,
    fileUrl: gpDownload?.fileUrl ?? null,
  };
}

export class GameTabsAdapter implements TabSourceAdapter {
  readonly name = SOURCE_NAME;

  constructor(private readonly limiter?: HostRateLimiter) {}

  async search(query: string, options?: SearchOptions): Promise<TabSummary[]> {
    const trimmed = query.trim();
    const desired = options?.limit ?? 30;
    const maxPages = trimmed && desired > 30 ? 2 : 1;
    const combined: TabSummary[] = [];
    const seen = new Set<string>();

    for (let page = 1; page <= maxPages; page++) {
      const url = trimmed
        ? `${BASE_URL}/tabs?search=${encodeURIComponent(trimmed)}${page > 1 ? `&page=${page}` : ''}`
        : `${BASE_URL}/recent-tabs${page > 1 ? `?page=${page}` : ''}`;

      const res = await politeFetch(url, {}, this.limiter);
      const html = await res.text();
      const pageItems = parseGameTabsSearchHtml(html);
      if (pageItems.length === 0) break;

      for (const item of pageItems) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        combined.push(item);
      }
      if (pageItems.length < 30) break;
    }

    return desired > 0 ? combined.slice(0, desired) : combined;
  }

  /**
   * Fetch one paginated page (30 items) of `/recent-tabs` for lightweight
   * metadata-only indexing (never downloads individual tab pages).
   */
  async fetchRecentPage(page = 1): Promise<TabSummary[]> {
    const url =
      page <= 1
        ? `${BASE_URL}/recent-tabs`
        : `${BASE_URL}/recent-tabs?page=${encodeURIComponent(String(page))}`;
    const res = await politeFetch(url, {}, this.limiter);
    const html = await res.text();
    return parseGameTabsSearchHtml(html);
  }

  /**
   * Fuzzy-search gametabs.net's public `/api/games/?search=` directory and
   * filter tightly so typos like "baiten katos" resolve cleanly to "Baten Kaitos".
   */
  async searchGamesFuzzy(query: string, limit = 2): Promise<GameSummary[]> {
    const trimmed = query.trim();
    if (trimmed.length < 3) return [];
    const url = `${BASE_URL}/api/games/?search=${encodeURIComponent(trimmed)}`;
    const res = await politeFetch(url, {}, this.limiter);
    const data = (await res.json()) as {
      results?: Array<{
        id: number;
        slug: string;
        name: string;
        platforms?: Array<{ id: number; name: string }>;
      }>;
    };
    const rawGames = (data.results ?? []).filter((g) => g.slug && g.name);
    const matched = filterFuzzyGameMatches(trimmed, rawGames, limit);
    return matched.map((g) => ({
      slug: g.slug,
      name: g.name,
      console: normalizeConsole(g.platforms?.[0]?.name ?? ''),
      source: SOURCE_NAME,
    }));
  }

  /**
   * Fetch all tabs listed on a specific game page (`/tabs/<game-slug>`).
   */
  async fetchTabsByGameSlug(slug: string): Promise<TabSummary[]> {
    const safeSlug = slug.replace(/^\/+|\/+$/g, '');
    if (!GAMETABS_GAME_SLUG_RE.test(safeSlug)) return [];
    const url = `${BASE_URL}/tabs/${encodeURIComponent(safeSlug)}`;
    const res = await politeFetch(url, {}, this.limiter);
    const html = await res.text();
    return parseGameTabsSearchHtml(html);
  }

  /**
   * Fetch tabs filtered by platform ID (`/tabs?platforms=<id>`) so uncached
   * systems like GameCube, PS2, or Dreamcast populate live on demand.
   */
  async searchByPlatform(consoleName: string, page = 1): Promise<TabSummary[]> {
    const def = getConsoleDefinition(consoleName);
    if (!def?.gameTabsPlatformId) return [];
    const url = `${BASE_URL}/tabs?platforms=${def.gameTabsPlatformId}${page > 1 ? `&page=${page}` : ''}`;
    const res = await politeFetch(url, {}, this.limiter);
    const html = await res.text();
    return parseGameTabsSearchHtml(html);
  }

  async listGames(): Promise<GameSummary[]> {
    const res = await politeFetch(`${BASE_URL}/games`, {}, this.limiter);
    const html = await res.text();
    return parseGameTabsGamesHtml(html);
  }

  async fetchTab(idOrUrl: string): Promise<UnifiedTab | null> {
    let url: string;
    if (idOrUrl.startsWith('http://') || idOrUrl.startsWith('https://')) {
      if (!isAllowedGameTabsUrl(idOrUrl)) {
        return null;
      }
      url = idOrUrl;
    } else {
      const slugPath = idOrUrl.replace(/^gametabs:/, '');
      if (!GAMETABS_SLUG_PATH_RE.test(slugPath)) {
        return null;
      }
      url = `${BASE_URL}/tabs/${slugPath}`;
    }

    const res = await politeFetch(url, {}, this.limiter);
    const html = await res.text();
    return parseGameTabsTabHtml(html, url);
  }
}
