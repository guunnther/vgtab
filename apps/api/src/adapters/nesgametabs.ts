import * as cheerio from 'cheerio';
import {
  normalizeDifficulty,
  normalizeQualityRating,
  type GameSummary,
  type TabSummary,
  type UnifiedTab,
} from '@vgtab/shared';
import { politeFetch, type HostRateLimiter } from '../rateLimiter';
import type { SearchOptions, TabSourceAdapter } from './types';

const BASE_URL = 'https://www.nesgametabs.com/guitar-tabs';
const WP_API_BASE = `${BASE_URL}/wp-json/wp/v2`;
const SOURCE_NAME = 'nesgametabs.com';

interface WpRenderedField {
  rendered: string;
}

interface WpPost {
  id: number;
  slug: string;
  link: string;
  title: WpRenderedField;
  content: WpRenderedField;
  categories?: number[];
}

interface WpCategory {
  id: number;
  name: string;
  slug: string;
  count: number;
}

function decodeHtmlEntities(input: string): string {
  return cheerio.load(`<span>${input}</span>`).text();
}

function splitPostTitle(rawTitle: string): {
  game: string;
  songTitle: string;
  author: string;
} {
  const decoded = decodeHtmlEntities(rawTitle).replace(/\s+/g, ' ').trim();
  // Typical format: "Super Mario Bros 3 – Overworld – By Lonlonjp"
  const parts = decoded.split(/\s*[–—-]\s*/).map((p) => p.trim()).filter(Boolean);

  let game = 'NES Classic';
  let songTitle = decoded;
  let author = 'Community';

  if (parts.length >= 3) {
    game = parts[0];
    const last = parts[parts.length - 1];
    if (/^by\s+/i.test(last)) {
      author = last.replace(/^by\s+/i, '').trim();
      songTitle = parts.slice(1, -1).join(' - ');
    } else {
      songTitle = parts.slice(1).join(' - ');
    }
  } else if (parts.length === 2) {
    game = parts[0];
    if (/^by\s+/i.test(parts[1])) {
      author = parts[1].replace(/^by\s+/i, '').trim();
      songTitle = parts[0];
    } else {
      songTitle = parts[1];
    }
  }

  return { game, songTitle, author };
}

/**
 * Pure parser for the OLGA-style header and ASCII body found inside
 * nesgametabs.com `<pre>` blocks.
 */
export function parseNesTabPreBlock(
  preText: string,
  fallback: { game: string; songTitle: string; author: string },
): {
  game: string;
  songTitle: string;
  author: string;
  composer: string | null;
  tuning: string;
  difficulty: number | null;
  qualityRating: number | null;
  rawContent: string;
} {
  const normalized = preText
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ');

  // Remove classic "#---PLEASE NOTE---#" disclaimer header block if present
  const lines = normalized.split('\n');
  let startIndex = 0;
  while (startIndex < lines.length) {
    const trimmed = lines[startIndex].trim();
    if (trimmed === '' || (trimmed.startsWith('#') && trimmed.endsWith('#'))) {
      startIndex += 1;
      continue;
    }
    break;
  }

  const bodyLines = lines.slice(startIndex);
  const rawContent = bodyLines.join('\n').replace(/^\n+|\n+$/g, '');

  let game = fallback.game;
  let songTitle = fallback.songTitle;
  let author = fallback.author;
  let composer: string | null = null;
  let tuning = 'Standard (E A D G B E)';
  let difficulty: number | null = null;
  let qualityRating: number | null = null;

  const headerScan = bodyLines.slice(0, 24);
  for (const line of headerScan) {
    const gameMatch = line.match(/^\s*Game:\s*(.+)$/i);
    if (gameMatch && gameMatch[1].trim()) {
      game = gameMatch[1].trim();
      continue;
    }
    const songMatch = line.match(/^\s*(?:Song|Title|Track):\s*(.+)$/i);
    if (songMatch && songMatch[1].trim()) {
      songTitle = songMatch[1].trim();
      continue;
    }
    const tabbedMatch = line.match(/^\s*(?:Tabbed\s+by|Arranged\s+by|Author):\s*(.+)$/i);
    if (tabbedMatch && tabbedMatch[1].trim() && author === 'Community') {
      author = tabbedMatch[1].trim();
      continue;
    }
    const composerMatch = line.match(/^\s*(?:Composed\s+by|Composer|Music\s+by):\s*(.+)$/i);
    if (composerMatch && composerMatch[1].trim()) {
      composer = composerMatch[1].trim();
      continue;
    }
    const difficultyMatch = line.match(/^\s*Difficulty:\s*(.+)$/i);
    if (difficultyMatch && difficultyMatch[1].trim()) {
      difficulty = normalizeDifficulty(difficultyMatch[1].trim());
      continue;
    }
    const qualityMatch = line.match(/^\s*(?:Quality|Rating):\s*(.+)$/i);
    if (qualityMatch && qualityMatch[1].trim()) {
      qualityRating = normalizeQualityRating(qualityMatch[1].trim());
      continue;
    }
    const tuningMatch = line.match(/^\s*(?:Tuning|Capo[^:\n]*):\s*(.+)$/i);
    if (tuningMatch && tuningMatch[1].trim()) {
      tuning = `${tuningMatch[1].trim()}`;
      continue;
    }
    if (/^\s*Capo\s+on\s+/i.test(line)) {
      tuning = `Standard (E A D G B E) — ${line.trim()}`;
    }
  }

  return { game, songTitle, author, composer, tuning, difficulty, qualityRating, rawContent };
}

/**
 * Pure HTML parser for a nesgametabs.com WordPress post (either standalone page
 * HTML or the `content.rendered` HTML snippet returned by WP REST API).
 */
export function parseNesPostHtml(
  html: string,
  meta: {
    id: string | number;
    title: string;
    link: string;
    gameCategory?: string;
  },
): UnifiedTab | null {
  const $ = cheerio.load(html);
  const pre = $('pre').first();
  const titleParsed = splitPostTitle(meta.title);

  const preText = pre.length > 0 ? pre.text() : '';
  if (!preText.trim()) return null;

  const parsed = parseNesTabPreBlock(preText, {
    game: meta.gameCategory || titleParsed.game,
    songTitle: titleParsed.songTitle,
    author: titleParsed.author,
  });

  // Prefer clean post title author if header didn't specify one better
  const finalAuthor =
    titleParsed.author !== 'Community' ? titleParsed.author : parsed.author;

  return {
    id: `nesgametabs:${meta.id}`,
    source: SOURCE_NAME,
    sourceUrl: meta.link,
    game: parsed.game,
    console: 'NES',
    songTitle: parsed.songTitle,
    author: finalAuthor,
    composer: parsed.composer,
    tuning: parsed.tuning,
    format: 'ascii',
    difficulty: parsed.difficulty,
    qualityRating: parsed.qualityRating,
    rawContent: parsed.rawContent,
    fileUrl: null,
  };
}

/**
 * Pure HTML parser for nesgametabs.com archive listing HTML (fallback mode).
 */
export function parseNesArchiveHtml(html: string): TabSummary[] {
  const $ = cheerio.load(html);
  const results: TabSummary[] = [];
  const seen = new Set<string>();

  const containers = $('article, .post').length > 0 ? $('article, .post') : $('.entry-header');
  containers.each((_, el) => {
    const node = $(el);
    const link = node.find('h1 a, h2 a, h3 a, .entry-title a').first();
    const href = link.attr('href');
    const title = link.text().trim();
    if (!href || !title) return;

    const idMatch =
      node.attr('id')?.match(/post-(\d+)/) ?? href.match(/\/([^/]+)\/?$/);
    const idSlug = idMatch ? idMatch[1] : encodeURIComponent(title);
    const id = `nesgametabs:${idSlug}`;
    if (seen.has(id)) return;
    seen.add(id);

    const parsed = splitPostTitle(title);
    results.push({
      id,
      source: SOURCE_NAME,
      sourceUrl: href,
      game: parsed.game,
      console: 'NES',
      songTitle: parsed.songTitle,
      author: parsed.author,
      tuning: 'Standard (E A D G B E)',
      format: 'ascii',
      difficulty: null,
      qualityRating: null,
      fileUrl: null,
      hasContent: false,
    });
  });

  return results;
}

export class NesGameTabsAdapter implements TabSourceAdapter {
  readonly name = SOURCE_NAME;

  constructor(private readonly limiter?: HostRateLimiter) {}

  async search(query: string, options?: SearchOptions): Promise<TabSummary[]> {
    const limit = Math.min(options?.limit ?? 20, 100);
    const params = new URLSearchParams({
      per_page: String(limit),
      _fields: 'id,slug,link,title,categories',
    });
    if (query.trim()) {
      params.set('search', query.trim());
    }

    const res = await politeFetch(`${WP_API_BASE}/posts?${params.toString()}`, {}, this.limiter);
    const posts = (await res.json()) as WpPost[];

    return posts.map((post) => {
      const parsed = splitPostTitle(post.title.rendered);
      return {
        id: `nesgametabs:${post.id}`,
        source: SOURCE_NAME,
        sourceUrl: post.link,
        game: parsed.game,
        console: 'NES',
        songTitle: parsed.songTitle,
        author: parsed.author,
        tuning: 'Standard (E A D G B E)',
        format: 'ascii',
        difficulty: null,
        qualityRating: null,
        fileUrl: null,
        hasContent: true,
      };
    });
  }

  /**
   * Fetch metadata for the catalog in 1–2 lightweight WP REST calls.
   * When `afterIso` is provided, only requests posts published since the last sync.
   */
  async fetchCatalog(afterIso?: string | null): Promise<TabSummary[]> {
    const all: TabSummary[] = [];
    let page = 1;
    const perPage = afterIso ? 50 : 100;

    while (page <= 5) {
      const params = new URLSearchParams({
        per_page: String(perPage),
        page: String(page),
        orderby: 'date',
        order: 'desc',
        _fields: 'id,slug,link,title,categories',
      });
      if (afterIso) {
        params.set('after', afterIso);
      }

      const res = await politeFetch(`${WP_API_BASE}/posts?${params.toString()}`, {}, this.limiter);
      const totalPages = Number(res.headers.get('X-WP-TotalPages') ?? 1);
      const posts = (await res.json()) as WpPost[];
      if (!Array.isArray(posts) || posts.length === 0) break;

      for (const post of posts) {
        const parsed = splitPostTitle(post.title.rendered);
        all.push({
          id: `nesgametabs:${post.id}`,
          source: SOURCE_NAME,
          sourceUrl: post.link,
          game: parsed.game,
          console: 'NES',
          songTitle: parsed.songTitle,
          author: parsed.author,
          tuning: 'Standard (E A D G B E)',
          format: 'ascii',
          difficulty: null,
          qualityRating: null,
          fileUrl: null,
          hasContent: false,
        });
      }

      if (page >= totalPages) break;
      page += 1;
    }

    return all;
  }

  async listGames(): Promise<GameSummary[]> {
    const res = await politeFetch(
      `${WP_API_BASE}/categories?per_page=100&_fields=id,name,slug,count`,
      {},
      this.limiter,
    );
    const categories = (await res.json()) as WpCategory[];

    return categories
      .filter((c) => c.count > 0 && c.slug !== 'uncategorized')
      .map((c) => ({
        slug: c.slug,
        name: decodeHtmlEntities(c.name)
          .toLowerCase()
          .replace(/\b\w/g, (ch) => ch.toUpperCase()),
        console: 'NES',
        source: SOURCE_NAME,
        tabCount: c.count,
      }));
  }

  async fetchTab(idOrUrl: string): Promise<UnifiedTab | null> {
    if (idOrUrl.startsWith('http://') || idOrUrl.startsWith('https://')) {
      try {
        const parsed = new URL(idOrUrl);
        const host = parsed.hostname.toLowerCase();
        if (host !== 'nesgametabs.com' && host !== 'www.nesgametabs.com') {
          return null;
        }
      } catch {
        return null;
      }
      const res = await politeFetch(idOrUrl, {}, this.limiter);
      const html = await res.text();
      const $ = cheerio.load(html);
      const pageTitle = $('h1.entry-title, h1').first().text().trim() || $('title').text().trim();
      const idSlug = idOrUrl.replace(/\/+$/, '').split('/').pop() ?? 'page';
      return parseNesPostHtml(html, {
        id: idSlug,
        title: pageTitle,
        link: idOrUrl,
      });
    }

    const postId = idOrUrl.replace(/^nesgametabs:/, '');
    if (!/^\d+$/.test(postId)) {
      return null;
    }

    const res = await politeFetch(
      `${WP_API_BASE}/posts/${postId}?_fields=id,slug,link,title,content,categories`,
      {},
      this.limiter,
    );
    const post = (await res.json()) as WpPost;
    return parseNesPostHtml(post.content.rendered, {
      id: post.id,
      title: post.title.rendered,
      link: post.link,
    });
  }
}
