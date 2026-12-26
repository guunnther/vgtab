import * as FileSystem from 'expo-file-system/legacy';
import {
  CONSOLE_CATALOG,
  DIFFICULTY_ESTIMATOR_VERSION,
  estimateAsciiDifficulty,
  filterFuzzyGameMatches,
  getConsoleDefinition,
  getDifficultyRangeForTier,
  getGenreById,
  getSeriesById,
  isGuitarProFormat,
  matchesGenre,
  matchesSeries,
  normalizeConsole,
  normalizeDifficulty,
  normalizeQualityRating,
  resolveConsoleAlias,
  scoreSearchMatch,
  sortTabs,
  type ConsoleSummary,
  type DifficultyTier,
  type SyncStatusResponse,
  type TabFormat,
  type TabSortOption,
  type TabSummary,
  type TabsSearchResponse,
  type UnifiedTab,
} from '@vgtab/shared';
import { SAMPLE_VGM_GP5_BASE64 } from './sampleGp5';

const CACHE_DIR = `${FileSystem.documentDirectory ?? ''}vgtab-cache/`;
const TABS_DIR = `${CACHE_DIR}tabs/`;
const CATALOG_FILE = `${CACHE_DIR}catalog.json`;
const SYNC_STATE_FILE = `${CACHE_DIR}sync-state.json`;

const GT_BASE = 'https://gametabs.net';
const NES_WP_API = 'https://www.nesgametabs.com/guitar-tabs/wp-json/wp/v2';
const INITIAL_GT_PAGES = 12; // ~360 recent tabs (~12s polite trickle)
const MAX_INCREMENTAL_PAGES = 5;
const USER_AGENT = 'VGTab/0.1 (Standalone Mobile VGM Tab Reader)';

interface SourceState {
  initialComplete: boolean;
  lastSyncedAt: string | null;
  pagesIndexed: number;
}

interface PersistedSyncState {
  'gametabs.net': SourceState;
  'nesgametabs.com': SourceState;
}

const DEFAULT_SYNC_STATE: PersistedSyncState = {
  'gametabs.net': { initialComplete: false, lastSyncedAt: null, pagesIndexed: 0 },
  'nesgametabs.com': { initialComplete: false, lastSyncedAt: null, pagesIndexed: 0 },
};

const LOCAL_FIXTURES: UnifiedTab[] = [
  {
    id: 'local:zelda-oot-gerudo-valley',
    source: 'local-fixtures',
    sourceUrl: 'https://gametabs.net/tabs/legend-of-zelda-ocarina-of-time/gerudo-valley',
    game: 'The Legend of Zelda: Ocarina of Time',
    console: 'N64',
    songTitle: 'Gerudo Valley',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E)',
    format: 'ascii',
    difficulty: 4.0,
    qualityRating: 4.8,
    fileUrl: null,
    rawContent: [
      'Game: The Legend of Zelda: Ocarina of Time',
      'Song: Gerudo Valley (Acoustic Fingerstyle Arrangement)',
      'Composer: Koji Kondo',
      'Tuning: Standard (E A D G B E) | Tempo: 128 BPM',
      '',
      '[Intro — Rasgueado Strum]',
      'Chords: F#m -> D -> E -> C#7',
      '',
      'e|---2-----2-2---|---2-----2-2---|---0-----0-0---|---4-----4-4---|',
      'B|---2-----2-2---|---3-----3-3---|---0-----0-0---|---2-----2-2---|',
      'G|---2-----2-2---|---2-----2-2---|---1-----1-1---|---4-----4-4---|',
      'D|---4-----4-4---|-0-------0-0---|---2-----2-2---|---3-----3-3---|',
      'A|---4-----4-4---|---------------|---2-----2-2---|-4-------4-4---|',
      'E|-2-------2-2---|---------------|-0-------0-0---|---------------|',
      '',
      '[Main Theme — Lead Melody + Bass]',
      'Play brightly near the bridge for flamenco attack.',
      '',
      'e|-----2-2-2-3-5-|--5h7p5-3-2----|--0-2-3-5-3-2--|---2-0---------|',
      'B|---2-----------|------------5--|---------------|-2-----3-2-0---|',
      'G|-2-------------|---------------|---------------|-------------2-|',
      'D|---------------|-0-------------|---------------|---------------|',
      'A|---------------|---------------|-4-------------|-2-------------|',
      'E|-2-------------|---------------|---------------|---------------|',
      '',
      '[Bridge — Fast Scale Run (Barless Section to Test Reflow)]',
      'e|-2-3-5-7-9-10-12-10-9-7-5-3-2-3-5-7-9-10-12-14-12-10-9-7-5-3-2-0',
      'B|----------------------------------------------------------------',
      'G|----------------------------------------------------------------',
      'D|----------------------------------------------------------------',
      'A|----------------------------------------------------------------',
      'E|----------------------------------------------------------------',
      '',
      '[Outro — Harmonic Cadence]',
      'e|-------<12>----|---2-----------|',
      'B|-------<12>----|---2-----------|',
      'G|-------<12>----|---2-----------|',
      'D|---4-----------|---4-----------|',
      'A|---4-----------|---4-----------|',
      'E|-2-------------|-2-------------|',
    ].join('\n'),
  },
  {
    id: 'local:dkc2-stickerbush-symphony',
    source: 'local-fixtures',
    sourceUrl: 'https://gametabs.net/tabs/donkey-kong-country-2/stickerbush-symphony',
    game: 'Donkey Kong Country 2',
    console: 'SNES',
    songTitle: 'Stickerbush Symphony',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E) — Capo 2',
    format: 'ascii',
    difficulty: 2.5,
    qualityRating: 4.6,
    fileUrl: null,
    rawContent: [
      "Game: Donkey Kong Country 2: Diddy's Kong Quest",
      'Song: Stickerbush Symphony (Bramble Blast)',
      'Composer: David Wise',
      'Capo on 2nd fret | Gentle ambient arpeggio',
      '',
      '[Ambient Intro]',
      'e|-------0-------|-------0-------|-------0-------|-------0-------|',
      'B|-----1---1-----|-----3---3-----|-----0---0-----|-----1---1-----|',
      'G|---2-------2---|---2-------2---|---1-------1---|---0-------0---|',
      'D|---------------|-0-------------|---------------|---------------|',
      'A|-0-------------|---------------|---------------|-3-------------|',
      'E|---------------|---------------|-0-------------|---------------|',
      '',
      '[Melody Entry]',
      'e|-----0-3-5---3-|---5-7-8---7-5-|---3-1-0-------|-----0---------|',
      'B|---1-------1---|---------------|-1-------3-1---|---1---3-1-----|',
      'G|-2-------------|---------------|---------------|-0---------0---|',
      'D|---------------|-0-------------|---------------|---------------|',
      'A|-0-------------|---------------|-3-------------|---------------|',
      'E|---------------|---------------|---------------|-3-------------|',
    ].join('\n'),
  },
  {
    id: 'local:castlevania-bloody-tears',
    source: 'local-fixtures',
    sourceUrl: 'https://www.nesgametabs.com/guitar-tabs/',
    game: "Castlevania II: Simon's Quest",
    console: 'NES',
    songTitle: 'Bloody Tears',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E)',
    format: 'ascii',
    difficulty: 3.5,
    qualityRating: 4.4,
    fileUrl: null,
    rawContent: [
      "Game: Castlevania II: Simon's Quest",
      'Song: Bloody Tears',
      'Composed by: Kenichi Matsubara',
      'Tempo: 152 BPM | Alternate picking throughout',
      '',
      '[Main Riff]',
      'e|-----------------------------------|-----------------------------------|',
      'B|-----------------------------------|-----------------------------------|',
      'G|---------5-4-----------------------|---------5-4-7-5-4-----------------|',
      'D|-7-7-5-7-----7-5-7---7-7-5-7-3-5-7-|-7-7-5-7-----------7-5-3-5-7-------|',
      'A|-----------------------------------|-----------------------------------|',
      'E|-----------------------------------|-----------------------------------|',
      '',
      '[Chorus Lead]',
      'e|-5--8--7--5----|-3--5--7--8----|-10--8--7--5---|-7h8p7--5----------|',
      'B|---------------|---------------|---------------|-----------8--6--5-|',
      'G|---------------|---------------|---------------|-------------------|',
      'D|---------------|---------------|---------------|-------------------|',
      'A|---------------|---------------|---------------|-------------------|',
      'E|---------------|---------------|---------------|-------------------|',
    ].join('\n'),
  },
  {
    id: 'local:sonic-green-hill-zone',
    source: 'local-fixtures',
    sourceUrl: 'https://gametabs.net/tabs/sonic-the-hedgehog/green-hill-zone',
    game: 'Sonic the Hedgehog',
    console: 'Genesis',
    songTitle: 'Green Hill Zone',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E)',
    format: 'ascii',
    difficulty: 2.0,
    qualityRating: 4.2,
    fileUrl: null,
    rawContent: [
      'Game: Sonic the Hedgehog',
      'Song: Green Hill Zone',
      'Composer: Masato Nakamura',
      'Tuning: Standard | Upbeat swing feel',
      '',
      '[A Section — Bouncy Main Theme]',
      'e|-8---5-8-7-8---|-7-5-3-5-------|---8---5-8-7-8-|-10--8--7--5---|',
      'B|---------------|---------6-5---|---------------|---------------|',
      'G|---------------|-------------5-|---------------|---------------|',
      'D|---------------|---------------|---------------|---------------|',
      'A|-3-------------|-2-------------|-3-------------|-0-------------|',
      'E|---------------|---------------|---------------|---------------|',
      '',
      '[B Section — Climb]',
      'e|---7-8-10--8---|-7-5-7-8---5---|---7-8-10--12--|-10--8--7--3---|',
      'B|-8-------------|---------------|-8-------------|---------------|',
      'G|---------------|---------------|---------------|---------------|',
      'D|---------------|---------------|---------------|---------------|',
      'A|---------------|-0-------------|---------------|-2-------------|',
      'E|-3-------------|---------------|-3-------------|---------------|',
    ].join('\n'),
  },
  {
    id: 'local:zelda-lttp-overworld-gp5',
    source: 'local-fixtures',
    sourceUrl: 'https://gametabs.net/tabs/legend-of-zelda-a-link-to-the-past',
    game: 'The Legend of Zelda: A Link to the Past',
    console: 'SNES',
    songTitle: 'Hyrule Overworld (GP5 Demo)',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E)',
    format: 'gp5',
    difficulty: 1.5,
    qualityRating: 4.5,
    rawContent: null,
    fileUrl: null,
  },
];

// Simple per-host rate limiter (max 1 req/sec)
const hostLastAt = new Map<string, number>();
const hostQueues = new Map<string, Promise<unknown>>();

async function politeFetch(url: string, timeoutMs = 12_000): Promise<Response> {
  const host = url.match(/^https?:\/\/([^/]+)/i)?.[1]?.toLowerCase() ?? 'default';
  const prev = hostQueues.get(host) ?? Promise.resolve();

  const next = prev
    .catch(() => undefined)
    .then(async () => {
      const last = hostLastAt.get(host) ?? 0;
      const waitMs = Math.max(0, last + 1000 - Date.now());
      if (waitMs > 0) {
        await new Promise((r) => setTimeout(r, waitMs));
      }
      hostLastAt.set(host, Date.now());

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/json;q=0.9,*/*;q=0.8' },
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status} from ${host}`);
        return res;
      } finally {
        clearTimeout(timer);
      }
    });

  hostQueues.set(host, next);
  return next;
}

function decodeHtml(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#039;|&#39;/g, "'")
    .replace(/&#8211;/g, '–')
    .replace(/&#8212;/g, '—')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&nbsp;/g, ' ');
}

function stripTags(html: string): string {
  return decodeHtml(html.replace(/<[^>]+>/g, ''));
}

function slugToTitle(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function safeFileKey(id: string): string {
  return id.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function toSummary(tab: UnifiedTab, hasContent: boolean): TabSummary {
  const { rawContent: _unused, ...rest } = tab;
  return { ...rest, hasContent };
}

/**
 * Pure-TS parser for gametabs.net search/recent-tabs listing HTML (no DOM/Cheerio needed).
 */
function parseGameTabsListingHtml(html: string): TabSummary[] {
  const results: TabSummary[] = [];
  const seen = new Set<string>();

  // Match anchor tags wrapping `.results-list-item` cards
  const cardRegex =
    /<a\b[^>]*href="([^"]*\/tabs\/([^/"?#]+)\/([^/"?#]+)\/?)"[^>]*>([\s\S]*?<div[^>]*class="[^"]*results-list-item[\s\S]*?)<\/a>/gi;

  let m: RegExpExecArray | null;
  while ((m = cardRegex.exec(html)) !== null) {
    const rawHref = m[1];
    const gameSlug = m[2];
    const songSlug = m[3];
    const cardHtml = m[4];
    const id = `gametabs:${gameSlug}/${songSlug}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const fullUrl = rawHref.startsWith('http')
      ? rawHref
      : `${GT_BASE}${rawHref.startsWith('/') ? '' : '/'}${rawHref}`;

    // Primary title line inside `.split-row-left`
    const firstSpan = cardHtml.match(/class="split-row-left"[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/i);
    const primary = firstSpan ? stripTags(firstSpan[1]).replace(/\s+/g, ' ').trim() : '';

    let songTitle = primary;
    let game = '';
    const dashSplit = primary.match(/^(.+?)\s+-\s+(.+)$/);
    if (dashSplit) {
      songTitle = dashSplit[1].trim();
      game = dashSplit[2].trim();
    } else {
      game = slugToTitle(gameSlug);
      songTitle = primary || slugToTitle(songSlug);
    }

    const consoleMatch = cardHtml.match(/font-style:\s*italic[^>]*>([\s\S]*?)<\/span>/i);
    const rawConsole = consoleMatch ? stripTags(consoleMatch[1]).trim() : '';

    const tabberMatch = stripTags(cardHtml).match(/Tabber:\s*@?([^\n|·]+)/i);
    const author = tabberMatch ? tabberMatch[1].trim() : 'Community';

    let difficulty: number | null = null;
    let qualityRating: number | null = null;
    const pipRegex = /title="([^"]*rating[^"]*)"/gi;
    let pm: RegExpExecArray | null;
    while ((pm = pipRegex.exec(cardHtml)) !== null) {
      const title = pm[1].trim();
      const dm = title.match(/^(\d+(?:\.\d+)?)\s+average\s+difficulty\s+rating/i);
      if (dm) difficulty = normalizeDifficulty(Number(dm[1]));
      const qm = title.match(/^(\d+(?:\.\d+)?)\s+average\s+quality\s+rating/i);
      if (qm) qualityRating = normalizeQualityRating(Number(qm[1]));
    }

    let format: TabFormat = 'ascii';
    const lowerCard = cardHtml.toLowerCase();
    if (lowerCard.includes('.gpx')) format = 'gpx';
    else if (lowerCard.includes('.gp5')) format = 'gp5';
    else if (lowerCard.includes('.gp4')) format = 'gp4';
    else if (lowerCard.includes('.gp3')) format = 'gp3';

    results.push({
      id,
      source: 'gametabs.net',
      sourceUrl: fullUrl,
      game: game || slugToTitle(gameSlug),
      console: normalizeConsole(rawConsole),
      songTitle: songTitle || slugToTitle(songSlug),
      author,
      tuning: 'Standard (E A D G B E)',
      format,
      difficulty,
      qualityRating,
      fileUrl: null,
      hasContent: false,
    });
  }

  return results;
}

/**
 * Pure-TS parser for a single gametabs.net tab page HTML.
 */
function parseGameTabsDetailHtml(html: string, id: string, sourceUrl: string): UnifiedTab | null {
  const preMatch =
    html.match(/<pre[^>]*id="tab-text-view-text"[^>]*>([\s\S]*?)<\/pre>/i) ??
    html.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);

  let rawContent: string | null = null;
  if (preMatch) {
    const cleaned = decodeHtml(
      preMatch[1].replace(/<\/?span[^>]*class="[^"]*tab-print-break[^"]*"[^>]*>/gi, ''),
    )
      .replace(/<[^>]+>/g, '')
      .replace(/\r\n?/g, '\n')
      .replace(/^\n+|\n+$/g, '');
    if (cleaned.trim()) rawContent = cleaned;
  }

  // Detect downloadable GP file link if no <pre> block exists
  let gpUrl: string | null = null;
  let gpFormat: TabFormat | null = null;
  const gpMatch = html.match(/href="([^"]+\.(gpx|gp5|gp4|gp3|gp)(?:[?#"][^"]*)?)"/i);
  if (gpMatch) {
    const href = gpMatch[1];
    gpUrl = href.startsWith('http') ? href : `${GT_BASE}${href.startsWith('/') ? '' : '/'}${href}`;
    gpFormat = gpMatch[2].toLowerCase() as TabFormat;
  }

  if (!rawContent && !gpUrl) return null;

  const slugPath = id.replace(/^gametabs:/, '');
  const [gameSlug, songSlug] = slugPath.split('/');

  const h1Match = html.match(/<h1[^>]*id="tab-page-tab-name"[^>]*>([\s\S]*?)<\/h1>/i);
  let songTitle = h1Match ? stripTags(h1Match[1]).trim() : '';
  let game = '';
  let author = '';

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    const titleText = stripTags(titleMatch[1]).trim();
    const parsed = titleText.match(
      /^(.+?)(?:\s+Guitar\s+Tab|\s+Bass\s+Tab|\s+Tab)?\s+-\s+(.+?)\s+\(by\s+([^)]+)\)\s*\|\s*Gametabs$/i,
    );
    if (parsed) {
      if (!songTitle) songTitle = parsed[1].trim();
      game = parsed[2].trim();
      author = parsed[3].trim();
    }
  }

  const platformMatch = stripTags(html).match(/Platform:\s*([^\n|]+)/i);
  const consoleName = normalizeConsole(platformMatch ? platformMatch[1].trim() : '');

  const tuningLinkMatch = html.match(/href="[^"]*tunings=\d+"[^>]*>([\s\S]*?)<\/a>/i);
  const rawTuning = tuningLinkMatch ? stripTags(tuningLinkMatch[1]).trim() : '';
  const tuning =
    !rawTuning || rawTuning.replace(/\s+/g, '').toUpperCase() === 'EADGBE'
      ? 'Standard (E A D G B E)'
      : rawTuning;

  // Authoritative embedded JSON ratings (never read `.how-ratings-work-dialog-example`)
  const decodedHtml = html.replace(/&quot;/g, '"');
  let difficulty: number | null = null;
  let qualityRating: number | null = null;

  const diffJson = decodedHtml.match(/"average_difficulty_rating"\s*:\s*(\d+(?:\.\d+)?|null)/i);
  const hasAuthDiff = Boolean(diffJson);
  if (diffJson && diffJson[1] !== 'null') {
    difficulty = normalizeDifficulty(Number(diffJson[1]));
  }
  const qualJson = decodedHtml.match(/"average_quality_rating"\s*:\s*(\d+(?:\.\d+)?|null)/i);
  const hasAuthQual = Boolean(qualJson);
  if (qualJson && qualJson[1] !== 'null') {
    qualityRating = normalizeQualityRating(Number(qualJson[1]));
  }

  // Fallback to non-dialog rating pips only when embedded JSON fields are absent
  if (!hasAuthDiff || !hasAuthQual) {
    const strippedDialogs = html.replace(
      /<div[^>]*class="[^"]*(?:how-ratings-work-dialog-example|dialog)[^"]*"[\s\S]*?<\/div>/gi,
      '',
    );
    const pipRegex = /title="([^"]*rating[^"]*)"/gi;
    let pm: RegExpExecArray | null;
    while ((pm = pipRegex.exec(strippedDialogs)) !== null) {
      const title = pm[1].trim();
      if (!hasAuthDiff && difficulty === null) {
        const dm = title.match(/^(\d+(?:\.\d+)?)\s+average\s+difficulty\s+rating/i);
        if (dm) difficulty = normalizeDifficulty(Number(dm[1]));
      }
      if (!hasAuthQual && qualityRating === null) {
        const qm = title.match(/^(\d+(?:\.\d+)?)\s+average\s+quality\s+rating/i);
        if (qm) qualityRating = normalizeQualityRating(Number(qm[1]));
      }
    }
  }

  return {
    id,
    source: 'gametabs.net',
    sourceUrl,
    game: game || slugToTitle(gameSlug || 'Unknown Game'),
    console: consoleName,
    songTitle: songTitle || slugToTitle(songSlug || 'Untitled'),
    author: author || 'Community',
    tuning,
    format: !rawContent && gpFormat ? gpFormat : 'ascii',
    difficulty,
    qualityRating,
    rawContent,
    fileUrl: gpUrl,
  };
}

function splitNesTitle(rawTitle: string): { game: string; songTitle: string; author: string } {
  const decoded = decodeHtml(rawTitle).replace(/\s+/g, ' ').trim();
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
    songTitle = parts[1];
  }
  return { game, songTitle, author };
}

function parseNesPreBlock(
  html: string,
  fallback: { game: string; songTitle: string; author: string },
): { game: string; songTitle: string; author: string; tuning: string; difficulty: number | null; qualityRating: number | null; rawContent: string } | null {
  const preMatch = html.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);
  if (!preMatch) return null;
  const text = decodeHtml(preMatch[1].replace(/<[^>]+>/g, ''))
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ');

  const lines = text.split('\n');
  let startIdx = 0;
  while (startIdx < lines.length) {
    const t = lines[startIdx].trim();
    if (t === '' || (t.startsWith('#') && t.endsWith('#'))) startIdx += 1;
    else break;
  }
  const bodyLines = lines.slice(startIdx);
  const rawContent = bodyLines.join('\n').replace(/^\n+|\n+$/g, '');
  if (!rawContent.trim()) return null;

  let { game, songTitle, author } = fallback;
  let tuning = 'Standard (E A D G B E)';
  let difficulty: number | null = null;
  let qualityRating: number | null = null;

  for (const line of bodyLines.slice(0, 24)) {
    const gm = line.match(/^\s*Game:\s*(.+)$/i);
    if (gm) game = gm[1].trim();
    const sm = line.match(/^\s*(?:Song|Title|Track):\s*(.+)$/i);
    if (sm) songTitle = sm[1].trim();
    const am = line.match(/^\s*(?:Tabbed\s+by|Arranged\s+by|Author):\s*(.+)$/i);
    if (am && author === 'Community') author = am[1].trim();
    const dm = line.match(/^\s*Difficulty:\s*(.+)$/i);
    if (dm) difficulty = normalizeDifficulty(dm[1].trim());
    const qm = line.match(/^\s*(?:Quality|Rating):\s*(.+)$/i);
    if (qm) qualityRating = normalizeQualityRating(qm[1].trim());
    const tm = line.match(/^\s*(?:Tuning|Capo[^:\n]*):\s*(.+)$/i);
    if (tm) tuning = tm[1].trim();
    else if (/^\s*Capo\s+on\s+/i.test(line)) tuning = `Standard (E A D G B E) — ${line.trim()}`;
  }

  return { game, songTitle, author, tuning, difficulty, qualityRating, rawContent };
}

/**
 * Singleton persistent on-device backend for standalone Android/iOS builds.
 * Stores catalog metadata, sync timestamps, and opened tab bodies permanently
 * in `FileSystem.documentDirectory/vgtab-cache/`.
 */
class LocalMobileBackend {
  private initPromise: Promise<void> | null = null;
  private catalog = new Map<string, TabSummary>();
  private syncState: PersistedSyncState = { ...DEFAULT_SYNC_STATE };
  private syncStatus: SyncStatusResponse['state'] = 'idle';
  private syncMode: SyncStatusResponse['mode'] = null;
  private syncSource: string | null = null;
  private syncMessage: string | null = null;
  private gtPagesDone = 0;
  private gtPagesTarget = INITIAL_GT_PAGES;
  private activeSync: Promise<SyncStatusResponse> | null = null;

  async ensureInitialized(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.loadFromDisk();
    }
    return this.initPromise;
  }

  private async loadFromDisk(): Promise<void> {
    await FileSystem.makeDirectoryAsync(TABS_DIR, { intermediates: true }).catch(() => undefined);

    // Seed local fixtures immediately
    for (const fixture of LOCAL_FIXTURES) {
      this.catalog.set(fixture.id, toSummary(fixture, true));
    }

    try {
      const catInfo = await FileSystem.getInfoAsync(CATALOG_FILE);
      if (catInfo.exists) {
        const raw = await FileSystem.readAsStringAsync(CATALOG_FILE);
        const list = JSON.parse(raw) as TabSummary[];
        for (const item of list) {
          if (item?.id) this.catalog.set(item.id, item);
        }
      }
    } catch {
      // Ignore corrupt cache
    }

    try {
      const syncInfo = await FileSystem.getInfoAsync(SYNC_STATE_FILE);
      if (syncInfo.exists) {
        const raw = await FileSystem.readAsStringAsync(SYNC_STATE_FILE);
        const parsed = JSON.parse(raw) as Partial<PersistedSyncState>;
        this.syncState = {
          'gametabs.net': {
            ...DEFAULT_SYNC_STATE['gametabs.net'],
            ...(parsed['gametabs.net'] ?? {}),
          },
          'nesgametabs.com': {
            ...DEFAULT_SYNC_STATE['nesgametabs.com'],
            ...(parsed['nesgametabs.com'] ?? {}),
          },
        };
      }
    } catch {
      // Keep default sync state
    }

    // Refresh stale/missing estimates across already-cached tab bodies on disk (zero network!)
    await this.backfillEstimatedDifficulties();

    // Kick off non-blocking background initial/incremental sync on app launch
    void this.runSync();
  }

  private attachEstimate(tab: UnifiedTab): UnifiedTab {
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
  }

  private async backfillEstimatedDifficulties(): Promise<void> {
    try {
      const files = await FileSystem.readDirectoryAsync(TABS_DIR);
      let changed = false;
      for (const file of files) {
        if (!file.endsWith('.json')) continue;
        const fullPath = `${TABS_DIR}${file}`;
        try {
          const parsed = JSON.parse(await FileSystem.readAsStringAsync(fullPath)) as UnifiedTab;
          const enriched = this.attachEstimate(parsed);
          if (enriched !== parsed) {
            await FileSystem.writeAsStringAsync(fullPath, JSON.stringify(enriched)).catch(() => undefined);
            this.upsertMetadata([toSummary(enriched, true)]);
            changed = true;
          }
        } catch {
          // Skip unreadable entry
        }
      }
      if (changed) {
        await this.persistCatalog();
      }
    } catch {
      // Directory may not exist yet
    }
  }

  private async persistCatalog(): Promise<void> {
    const arr = Array.from(this.catalog.values());
    await FileSystem.writeAsStringAsync(CATALOG_FILE, JSON.stringify(arr)).catch(() => undefined);
  }

  private async persistSyncState(): Promise<void> {
    await FileSystem.writeAsStringAsync(
      SYNC_STATE_FILE,
      JSON.stringify(this.syncState),
    ).catch(() => undefined);
  }

  private upsertMetadata(items: TabSummary[]): number {
    let added = 0;
    for (const item of items) {
      const existing = this.catalog.get(item.id);
      if (!existing) {
        added += 1;
        this.catalog.set(item.id, item);
        continue;
      }
      // Preserve real community ratings, fresher estimates, and hasContent flag
      const existingIsCommunity = existing.difficulty !== null && !existing.difficultyEstimated;
      const incomingIsCommunity = item.difficulty !== null && !item.difficultyEstimated;
      const keepExistingDiff =
        (existingIsCommunity && !incomingIsCommunity) ||
        (item.difficulty === null && existing.difficulty !== null) ||
        (existing.difficultyEstimated &&
          item.difficultyEstimated &&
          (existing.estimatorVersion ?? 0) > (item.estimatorVersion ?? 0));
      this.catalog.set(item.id, {
        ...existing,
        ...item,
        difficulty: keepExistingDiff ? existing.difficulty : item.difficulty,
        difficultyEstimated: keepExistingDiff
          ? existing.difficultyEstimated
          : item.difficultyEstimated,
        estimatorVersion: keepExistingDiff
          ? existing.estimatorVersion
          : item.estimatorVersion,
        qualityRating: item.qualityRating ?? existing.qualityRating,
        hasContent: existing.hasContent || item.hasContent,
      });
    }
    return added;
  }

  getSyncStatus(): SyncStatusResponse {
    const gtCount = Array.from(this.catalog.values()).filter(
      (t) => t.source === 'gametabs.net',
    ).length;
    const nesCount = Array.from(this.catalog.values()).filter(
      (t) => t.source === 'nesgametabs.com',
    ).length;

    const gtState = this.syncState['gametabs.net'];
    const nesState = this.syncState['nesgametabs.com'];

    return {
      state: this.syncStatus,
      mode: this.syncMode,
      totalIndexed: this.catalog.size,
      currentSource: this.syncSource,
      message: this.syncMessage,
      sources: [
        {
          source: 'gametabs.net',
          count: gtCount,
          lastSyncedAt: gtState.lastSyncedAt,
          pagesDone:
            this.syncStatus === 'syncing' && this.syncSource === 'gametabs.net'
              ? this.gtPagesDone
              : gtState.pagesIndexed,
          pagesTarget:
            this.syncStatus === 'syncing' && this.syncSource === 'gametabs.net'
              ? this.gtPagesTarget
              : gtState.pagesIndexed || INITIAL_GT_PAGES,
        },
        {
          source: 'nesgametabs.com',
          count: nesCount,
          lastSyncedAt: nesState.lastSyncedAt,
          pagesDone: nesState.pagesIndexed,
          pagesTarget: 1,
        },
      ],
    };
  }

  async runSync(expandPages = 0): Promise<SyncStatusResponse> {
    if (this.activeSync) return this.activeSync;
    this.activeSync = this.executeSync(expandPages).finally(() => {
      this.activeSync = null;
    });
    return this.activeSync;
  }

  private async executeSync(expandPages: number): Promise<SyncStatusResponse> {
    const gtState = this.syncState['gametabs.net'];
    const nesState = this.syncState['nesgametabs.com'];
    const isInitial = !gtState.initialComplete || !nesState.initialComplete;

    this.syncStatus = 'syncing';
    this.syncMode = isInitial && expandPages === 0 ? 'initial' : 'incremental';
    this.syncMessage = isInitial ? 'Indexing catalogs…' : 'Checking for new tabs…';

    let added = 0;
    let firstError: string | null = null;

    // 1. nesgametabs.com (1 WP REST call for all 95 tabs initially, or `after=` incrementally)
    try {
      this.syncSource = 'nesgametabs.com';
      const qs = new URLSearchParams({
        per_page: nesState.initialComplete ? '50' : '100',
        orderby: 'date',
        order: 'desc',
        _fields: 'id,link,title',
      });
      if (nesState.initialComplete && nesState.lastSyncedAt) {
        qs.set('after', nesState.lastSyncedAt);
      }
      const res = await politeFetch(`${NES_WP_API}/posts?${qs.toString()}`);
      const posts = (await res.json()) as Array<{
        id: number;
        link: string;
        title: { rendered: string };
      }>;
      if (Array.isArray(posts) && posts.length > 0) {
        const summaries: TabSummary[] = posts.map((p) => {
          const parsed = splitNesTitle(p.title.rendered);
          return {
            id: `nesgametabs:${p.id}`,
            source: 'nesgametabs.com',
            sourceUrl: p.link,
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
          };
        });
        added += this.upsertMetadata(summaries);
        await this.persistCatalog();
      }
      this.syncState['nesgametabs.com'] = {
        initialComplete: true,
        lastSyncedAt: new Date().toISOString(),
        pagesIndexed: 1,
      };
      await this.persistSyncState();
    } catch (err) {
      firstError = err instanceof Error ? err.message : String(err);
    }

    // 2. gametabs.net (initial: 1..INITIAL_GT_PAGES; subsequent: early-stop on 0 new IDs)
    try {
      this.syncSource = 'gametabs.net';
      const startedAt = new Date().toISOString();

      if (expandPages > 0 && gtState.initialComplete) {
        const start = Math.max(1, gtState.pagesIndexed + 1);
        const end = start + expandPages - 1;
        this.gtPagesDone = gtState.pagesIndexed;
        this.gtPagesTarget = end;
        let lastPage = gtState.pagesIndexed;
        for (let page = start; page <= end; page++) {
          const res = await politeFetch(`${GT_BASE}/recent-tabs?page=${page}`);
          const html = await res.text();
          const items = parseGameTabsListingHtml(html);
          if (items.length === 0) break;
          added += this.upsertMetadata(items);
          lastPage = page;
          this.gtPagesDone = page;
          await this.persistCatalog();
        }
        this.syncState['gametabs.net'] = {
          initialComplete: true,
          lastSyncedAt: startedAt,
          pagesIndexed: lastPage,
        };
      } else if (!gtState.initialComplete) {
        this.gtPagesDone = 0;
        this.gtPagesTarget = INITIAL_GT_PAGES;
        let lastPage = 0;
        for (let page = 1; page <= INITIAL_GT_PAGES; page++) {
          const res = await politeFetch(
            page === 1 ? `${GT_BASE}/recent-tabs` : `${GT_BASE}/recent-tabs?page=${page}`,
          );
          const html = await res.text();
          const items = parseGameTabsListingHtml(html);
          if (items.length === 0) break;
          added += this.upsertMetadata(items);
          lastPage = page;
          this.gtPagesDone = page;
          // Persist every 2 pages so progress survives early app exit
          if (page % 2 === 0 || page === INITIAL_GT_PAGES) {
            await this.persistCatalog();
          }
        }
        this.syncState['gametabs.net'] = {
          initialComplete: lastPage > 0,
          lastSyncedAt: startedAt,
          pagesIndexed: lastPage,
        };
      } else {
        this.gtPagesDone = 0;
        this.gtPagesTarget = MAX_INCREMENTAL_PAGES;
        for (let page = 1; page <= MAX_INCREMENTAL_PAGES; page++) {
          const res = await politeFetch(
            page === 1 ? `${GT_BASE}/recent-tabs` : `${GT_BASE}/recent-tabs?page=${page}`,
          );
          const html = await res.text();
          const items = parseGameTabsListingHtml(html);
          if (items.length === 0) break;
          const newlyAdded = this.upsertMetadata(items);
          added += newlyAdded;
          this.gtPagesDone = page;
          if (newlyAdded > 0) await this.persistCatalog();
          if (newlyAdded === 0) break;
        }
        this.syncState['gametabs.net'] = {
          initialComplete: true,
          lastSyncedAt: startedAt,
          pagesIndexed: gtState.pagesIndexed,
        };
      }
      await this.persistSyncState();
    } catch (err) {
      if (!firstError) firstError = err instanceof Error ? err.message : String(err);
    }

    this.syncSource = null;
    if (firstError && added === 0) {
      this.syncStatus = 'error';
      this.syncMessage = firstError;
    } else {
      this.syncStatus = 'idle';
      this.syncMessage = added > 0 ? `Added ${added} new tabs` : 'Up to date';
    }
    return this.getSyncStatus();
  }

  async listConsoles(): Promise<ConsoleSummary[]> {
    await this.ensureInitialized();
    const counts = new Map<string, number>();
    for (const tab of this.catalog.values()) {
      const k = tab.console.toLowerCase();
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return CONSOLE_CATALOG.map((def) => ({
      name: def.name,
      count: counts.get(def.name.toLowerCase()) ?? 0,
    }));
  }

  getAllCatalogSummaries(): TabSummary[] {
    return Array.from(this.catalog.values());
  }

  private fetchedPlatforms = new Set<string>();
  private fetchedSeries = new Set<string>();
  private fetchedFuzzyQueries = new Set<string>();

  async searchTabs(params: {
    q?: string;
    console?: string;
    format?: string;
    series?: string;
    genre?: string;
    difficulty?: DifficultyTier;
    sort?: TabSortOption;
    limit?: number;
    offset?: number;
  }): Promise<TabsSearchResponse> {
    await this.ensureInitialized();
    const q = (params.q ?? '').trim();
    const warnings: string[] = [];
    const seriesDef = params.series ? getSeriesById(params.series) : undefined;
    const genreDef = params.genre ? getGenreById(params.genre) : undefined;

    // 1. Live on-demand fetch when user opens a system with < 5 cached tabs
    if (!q && params.console && params.console !== 'All') {
      const consoleDef = getConsoleDefinition(params.console);
      const cachedCount = Array.from(this.catalog.values()).filter(
        (t) => t.console.toLowerCase() === params.console!.toLowerCase(),
      ).length;
      if (
        cachedCount < 5 &&
        consoleDef?.gameTabsPlatformId &&
        !this.fetchedPlatforms.has(consoleDef.name.toLowerCase())
      ) {
        this.fetchedPlatforms.add(consoleDef.name.toLowerCase());
        try {
          const res = await politeFetch(
            `${GT_BASE}/tabs?platforms=${consoleDef.gameTabsPlatformId}`,
          );
          const html = await res.text();
          const items = parseGameTabsListingHtml(html);
          if (items.length > 0) {
            this.upsertMetadata(items);
            await this.persistCatalog();
          }
        } catch {
          warnings.push(`Could not load live ${consoleDef.name} tabs; showing cached matches.`);
        }
      }
    }

    // 2. Live on-demand fetch when user opens a sparse series card
    if (!q && seriesDef && !this.fetchedSeries.has(seriesDef.id)) {
      const cachedCount = Array.from(this.catalog.values()).filter((t) =>
        matchesSeries(t, seriesDef),
      ).length;
      if (cachedCount < 5) {
        this.fetchedSeries.add(seriesDef.id);
        try {
          const res = await politeFetch(
            `${GT_BASE}/tabs?search=${encodeURIComponent(seriesDef.searchQuery)}`,
          );
          const html = await res.text();
          const items = parseGameTabsListingHtml(html);
          if (items.length > 0) {
            this.upsertMetadata(items);
            await this.persistCatalog();
          }
        } catch {
          warnings.push(`Could not load live ${seriesDef.name} tabs; showing cached matches.`);
        }
      }
    }

    // 3. For keyword searches: augment with live keyword search, console alias fetch,
    //    AND gametabs.net /api/games/ fuzzy lookup ("baiten katos" -> "Baten Kaitos").
    if (q) {
      const lowerQ = q.toLowerCase();
      const consoleAlias = resolveConsoleAlias(q);
      const outcomes = await Promise.allSettled([
        (async () => {
          const res = await politeFetch(`${GT_BASE}/tabs?search=${encodeURIComponent(q)}`);
          const html = await res.text();
          const items = parseGameTabsListingHtml(html);
          if (items.length > 0) {
            this.upsertMetadata(items);
            await this.persistCatalog();
          }
        })(),
        !this.fetchedFuzzyQueries.has(lowerQ) && q.length >= 3
          ? (async () => {
              this.fetchedFuzzyQueries.add(lowerQ);
              const res = await politeFetch(
                `${GT_BASE}/api/games/?search=${encodeURIComponent(q)}`,
              );
              const data = (await res.json()) as {
                results?: Array<{ id: number; slug: string; name: string }>;
              };
              const matches = filterFuzzyGameMatches(
                q,
                (data.results ?? []).filter((g) => g.slug && g.name),
                2,
              );
              for (const g of matches) {
                const gameRes = await politeFetch(
                  `${GT_BASE}/tabs/${encodeURIComponent(g.slug)}`,
                );
                const gameHtml = await gameRes.text();
                const items = parseGameTabsListingHtml(gameHtml);
                if (items.length > 0) {
                  this.upsertMetadata(items);
                  await this.persistCatalog();
                }
              }
            })()
          : Promise.resolve(),
        consoleAlias && !this.fetchedPlatforms.has(consoleAlias.toLowerCase())
          ? (async () => {
              const def = getConsoleDefinition(consoleAlias);
              if (!def?.gameTabsPlatformId) return;
              this.fetchedPlatforms.add(consoleAlias.toLowerCase());
              const res = await politeFetch(
                `${GT_BASE}/tabs?platforms=${def.gameTabsPlatformId}`,
              );
              const html = await res.text();
              const items = parseGameTabsListingHtml(html);
              if (items.length > 0) {
                this.upsertMetadata(items);
                await this.persistCatalog();
              }
            })()
          : Promise.resolve(),
        params.console && params.console !== 'All' && params.console !== 'NES'
          ? Promise.resolve()
          : (async () => {
              const res = await politeFetch(
                `${NES_WP_API}/posts?search=${encodeURIComponent(q)}&per_page=30&_fields=id,link,title`,
              );
              const posts = (await res.json()) as Array<{
                id: number;
                link: string;
                title: { rendered: string };
              }>;
              if (Array.isArray(posts) && posts.length > 0) {
                const items: TabSummary[] = posts.map((p) => {
                  const parsed = splitNesTitle(p.title.rendered);
                  return {
                    id: `nesgametabs:${p.id}`,
                    source: 'nesgametabs.com',
                    sourceUrl: p.link,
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
                  };
                });
                this.upsertMetadata(items);
                await this.persistCatalog();
              }
            })(),
      ]);

      for (const out of outcomes) {
        if (out.status === 'rejected') {
          warnings.push('Live search partially unavailable; showing cached matches.');
          break;
        }
      }
    }

    const tierRange = params.difficulty
      ? getDifficultyRangeForTier(params.difficulty)
      : {};

    let list = Array.from(this.catalog.values()).filter((tab) => {
      if (params.console && params.console !== 'All') {
        if (tab.console.toLowerCase() !== params.console.toLowerCase()) return false;
      }
      if (params.format && params.format !== 'All') {
        if (params.format === 'Guitar Pro' || params.format === 'gp') {
          if (!isGuitarProFormat(tab.format)) return false;
        } else if (tab.format !== params.format.toLowerCase()) {
          return false;
        }
      }
      if (seriesDef && !matchesSeries(tab, seriesDef)) return false;
      if (genreDef && !matchesGenre(tab, genreDef)) return false;
      if (tierRange.min !== undefined) {
        if (tab.difficulty === null || tab.difficulty < tierRange.min) return false;
      }
      if (tierRange.max !== undefined) {
        if (tab.difficulty === null || tab.difficulty > tierRange.max) return false;
      }
      return true;
    });

    if (q) {
      const scored = list
        .map((tab) => ({ tab, score: scoreSearchMatch(q, tab) }))
        .filter((x) => x.score > 0);
      if (!params.sort || params.sort === 'default') {
        scored.sort((a, b) => b.score - a.score);
      }
      list = scored.map((x) => x.tab);
    } else if (!params.sort || params.sort === 'default') {
      list.sort((a, b) => {
        const aLocal = a.source === 'local-fixtures' ? 0 : 1;
        const bLocal = b.source === 'local-fixtures' ? 0 : 1;
        if (aLocal !== bLocal) return aLocal - bLocal;
        return 0;
      });
    }

    if (params.sort && params.sort !== 'default') {
      list = sortTabs(list, params.sort);
    }

    const limit = params.limit ?? 60;
    const offset = params.offset ?? 0;
    const paged = list.slice(offset, offset + limit);

    return {
      tabs: paged,
      total: list.length,
      hasMore: offset + paged.length < list.length,
      warnings,
      sources: ['on-device-cache', 'gametabs.net', 'nesgametabs.com'],
    };
  }

  async getTabDetail(id: string): Promise<{ tab: UnifiedTab; warning?: string | null }> {
    await this.ensureInitialized();

    // 1. Check built-in local fixtures
    const fixture = LOCAL_FIXTURES.find((t) => t.id === id);
    if (fixture) {
      return { tab: fixture };
    }

    // 2. Check persistent on-device tab file cache (refresh stale v1 estimates automatically!)
    const tabFile = `${TABS_DIR}${safeFileKey(id)}.json`;
    try {
      const info = await FileSystem.getInfoAsync(tabFile);
      if (info.exists) {
        const cached = JSON.parse(await FileSystem.readAsStringAsync(tabFile)) as UnifiedTab;
        if (cached.rawContent || cached.fileUrl) {
          const enriched = this.attachEstimate(cached);
          if (enriched !== cached) {
            await FileSystem.writeAsStringAsync(tabFile, JSON.stringify(enriched)).catch(() => undefined);
            this.upsertMetadata([toSummary(enriched, true)]);
            await this.persistCatalog();
          }
          return { tab: enriched };
        }
      }
    } catch {
      // Refetch if cache file unreadable
    }

    // 3. Lazy-fetch live from source website directly on the device
    let fetched: UnifiedTab | null = null;
    if (id.startsWith('gametabs:')) {
      const slugPath = id.replace(/^gametabs:/, '');
      const url = `${GT_BASE}/tabs/${slugPath}`;
      const res = await politeFetch(url);
      const html = await res.text();
      fetched = parseGameTabsDetailHtml(html, id, url);
    } else if (id.startsWith('nesgametabs:')) {
      const postId = id.replace(/^nesgametabs:/, '');
      const res = await politeFetch(
        `${NES_WP_API}/posts/${postId}?_fields=id,link,title,content`,
      );
      const post = (await res.json()) as {
        id: number;
        link: string;
        title: { rendered: string };
        content: { rendered: string };
      };
      const fallback = splitNesTitle(post.title.rendered);
      const parsed = parseNesPreBlock(post.content.rendered, fallback);
      if (parsed) {
        fetched = {
          id,
          source: 'nesgametabs.com',
          sourceUrl: post.link,
          game: parsed.game,
          console: 'NES',
          songTitle: parsed.songTitle,
          author: fallback.author !== 'Community' ? fallback.author : parsed.author,
          tuning: parsed.tuning,
          format: 'ascii',
          difficulty: parsed.difficulty,
          qualityRating: parsed.qualityRating,
          rawContent: parsed.rawContent,
          fileUrl: null,
        };
      }
    }

    if (!fetched) {
      throw new Error(`Could not load tab ${id}`);
    }

    // Attach v2 algorithmic difficulty estimate when no community rating exists
    fetched = this.attachEstimate(fetched);

    // Persist full tab permanently across app starts + update catalog summary
    await FileSystem.writeAsStringAsync(tabFile, JSON.stringify(fetched)).catch(() => undefined);
    this.upsertMetadata([toSummary(fetched, true)]);
    await this.persistCatalog();

    return { tab: fetched };
  }

  getLocalFixtureBinary(tabId: string): string | null {
    if (tabId === 'local:zelda-lttp-overworld-gp5') {
      return SAMPLE_VGM_GP5_BASE64;
    }
    return null;
  }

  async clearAndResync(): Promise<SyncStatusResponse> {
    this.catalog.clear();
    for (const fixture of LOCAL_FIXTURES) {
      this.catalog.set(fixture.id, toSummary(fixture, true));
    }
    this.syncState = {
      'gametabs.net': { initialComplete: false, lastSyncedAt: null, pagesIndexed: 0 },
      'nesgametabs.com': { initialComplete: false, lastSyncedAt: null, pagesIndexed: 0 },
    };
    await FileSystem.deleteAsync(CACHE_DIR, { idempotent: true }).catch(() => undefined);
    await FileSystem.makeDirectoryAsync(TABS_DIR, { intermediates: true }).catch(() => undefined);
    await this.persistCatalog();
    await this.persistSyncState();
    return this.runSync();
  }
}

export const localMobileBackend = new LocalMobileBackend();
