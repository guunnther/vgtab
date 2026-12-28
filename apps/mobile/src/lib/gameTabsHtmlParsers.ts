import {
  normalizeConsole,
  normalizeDifficulty,
  normalizeQualityRating,
  type TabFormat,
  type TabSummary,
  type UnifiedTab,
} from '@vgtab/shared';

const GT_BASE = 'https://gametabs.net';

/**
 * Decode HTML entities safely in a single pass:
 * - Numeric entities use `String.fromCodePoint` (supports astral plane)
 * - `&amp;` is decoded LAST so `&amp;lt;` never double-unescapes into `<`
 */
export function decodeHtml(str: string): string {
  return str
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#x27;|&#039;|&#39;|&apos;/gi, "'")
    .replace(/&#8211;|&ndash;/gi, '–')
    .replace(/&#8212;|&mdash;/gi, '—')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : _;
    })
    .replace(/&amp;/gi, '&');
}

export function stripTags(html: string): string {
  return decodeHtml(html.replace(/<[^>]+>/g, ''));
}

export function slugToTitle(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Validate a `gametabs:<game-slug>/<song-slug>` identifier against path traversal.
 */
export function isValidGameTabsSlugPath(slugPath: string): boolean {
  return /^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_-]*$/i.test(slugPath);
}

/**
 * Validate a `nesgametabs:<post-id>` identifier strictly as positive digits.
 */
export function isValidNesPostId(postId: string): boolean {
  return /^\d+$/.test(postId);
}

/**
 * Remove `<div>` blocks whose class attribute contains any of the given class names,
 * properly tracking nested `<div>...</div>` depth so inner closing tags never leak
 * outer dialog content (e.g. `.how-ratings-work-dialog-example` fake 4.5 rating pips).
 */
export function stripDivsByClass(html: string, classNames: string[]): string {
  const classRegex = new RegExp(
    `\\b(?:${classNames.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`,
    'i',
  );
  let out = '';
  let i = 0;

  while (i < html.length) {
    const openMatch = html.slice(i).match(/<div\b[^>]*>/i);
    if (!openMatch || openMatch.index === undefined) {
      out += html.slice(i);
      break;
    }

    const absStart = i + openMatch.index;
    const tagStr = openMatch[0];
    const classAttr = tagStr.match(/\bclass\s*=\s*["']([^"']*)["']/i)?.[1] ?? '';

    if (!classRegex.test(classAttr)) {
      out += html.slice(i, absStart + tagStr.length);
      i = absStart + tagStr.length;
      continue;
    }

    // Found a matching div — advance past its balanced closing </div>
    out += html.slice(i, absStart);
    let depth = 1;
    let cursor = absStart + tagStr.length;
    const divToken = /<\/?div\b[^>]*>/gi;
    divToken.lastIndex = cursor;
    let tok: RegExpExecArray | null;
    while (depth > 0 && (tok = divToken.exec(html)) !== null) {
      if (tok[0].startsWith('</')) depth -= 1;
      else if (!tok[0].endsWith('/>')) depth += 1;
      cursor = divToken.lastIndex;
    }
    i = cursor;
  }

  return out;
}

/**
 * Extract balanced `<div class="...results-list-item...">...</div>` blocks so cards
 * work identically whether `<a>` wraps the card OR is nested inside it.
 */
function extractResultCards(html: string): Array<{ href: string; cardHtml: string }> {
  const cards: Array<{ href: string; cardHtml: string }> = [];
  const seenHref = new Set<string>();

  // Strategy 1: `<a href=".../tabs/g/s">...<div class="...results-list-item...">...</div>...</a>`
  const wrapAnchorRegex =
    /<a\b[^>]*href="([^"]*\/tabs\/([^/"?#]+)\/([^/"?#]+)\/?)"[^>]*>([\s\S]*?<div[^>]*class="[^"]*results-list-item[\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = wrapAnchorRegex.exec(html)) !== null) {
    const href = m[1];
    seenHref.add(href);
    cards.push({ href, cardHtml: m[4] });
  }

  // Strategy 2: `<div class="...results-list-item...">...<a href=".../tabs/g/s">...</a>...</div>`
  const itemStartRegex = /<div\b[^>]*class="[^"]*\bresults-list-item\b[^"]*"[^>]*>/gi;
  let im: RegExpExecArray | null;
  while ((im = itemStartRegex.exec(html)) !== null) {
    const start = im.index;
    let depth = 1;
    let cursor = start + im[0].length;
    const divToken = /<\/?div\b[^>]*>/gi;
    divToken.lastIndex = cursor;
    let tok: RegExpExecArray | null;
    while (depth > 0 && (tok = divToken.exec(html)) !== null) {
      if (tok[0].startsWith('</')) depth -= 1;
      else if (!tok[0].endsWith('/>')) depth += 1;
      cursor = divToken.lastIndex;
    }
    const block = html.slice(start, cursor);
    const innerAnchor = block.match(/href="([^"]*\/tabs\/[^/"?#]+\/[^/"?#]+\/?)"/i);
    if (innerAnchor && !seenHref.has(innerAnchor[1])) {
      seenHref.add(innerAnchor[1]);
      cards.push({ href: innerAnchor[1], cardHtml: block });
    }
  }

  return cards;
}

/**
 * Pure-TS parser for gametabs.net search/recent-tabs listing HTML (no DOM/Cheerio needed).
 */
export function parseGameTabsListingHtml(html: string): TabSummary[] {
  const results: TabSummary[] = [];
  const seen = new Set<string>();

  for (const { href: rawHref, cardHtml } of extractResultCards(html)) {
    const slugMatch = rawHref.match(/\/tabs\/([^/"?#]+)\/([^/"?#]+)\/?$/i);
    if (!slugMatch) continue;
    const gameSlug = slugMatch[1];
    const songSlug = slugMatch[2];
    const id = `gametabs:${gameSlug}/${songSlug}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const fullUrl = rawHref.startsWith('http')
      ? rawHref
      : `${GT_BASE}${rawHref.startsWith('/') ? '' : '/'}${rawHref}`;

    const firstSpan = cardHtml.match(/class="split-row-left"[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/i);
    const anchorText = cardHtml.match(/<a\b[^>]*href="[^"]*\/tabs\/[^"]+"[^>]*>([\s\S]*?)<\/a>/i);
    const primary = firstSpan
      ? stripTags(firstSpan[1]).replace(/\s+/g, ' ').trim()
      : anchorText
        ? stripTags(anchorText[1]).replace(/\s+/g, ' ').trim()
        : '';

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

    const cardText = stripTags(cardHtml);
    const tabberMatch =
      cardText.match(/Tabber:\s*@?([^\n|·]+)/i) ??
      cardText.match(/\bby\s+([^\n|·]+)/i);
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
 * Format compact tuning labels safely including sharps/flats (e.g. EbAbDbGbBbEb).
 */
export function formatTuningLabel(raw: string | undefined): string {
  if (!raw) return 'Standard (E A D G B E)';
  const cleaned = raw.replace(/\s+/g, '');
  if (/^(EADGBE|STANDARD)$/i.test(cleaned)) {
    return 'Standard (E A D G B E)';
  }
  // Case-sensitive [#b] so natural 'B' is never mistaken for flat 'b'
  if (/^([A-Ga-g][#b]?){6}$/.test(cleaned)) {
    const tokens = cleaned.match(/[A-Ga-g][#b]?/g);
    if (tokens && tokens.length === 6) {
      return tokens.map((t) => t[0].toUpperCase() + t.slice(1)).join(' ');
    }
  }
  return raw.trim();
}

/**
 * Pure-TS parser for a single gametabs.net tab page HTML.
 * Strips HTML tags BEFORE decoding entities so natural harmonics (`&lt;12&gt;` -> `<12>`)
 * are preserved intact, and uses depth-balanced div stripping for rating dialogs.
 */
export function parseGameTabsDetailHtml(html: string, id: string, sourceUrl: string): UnifiedTab | null {
  const preMatch =
    html.match(/<pre[^>]*id="tab-text-view-text"[^>]*>([\s\S]*?)<\/pre>/i) ??
    html.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);

  let rawContent: string | null = null;
  if (preMatch) {
    // Strip tags FIRST (unwrapping print-break spans without adding newlines),
    // THEN decode HTML entities so `&lt;12&gt;` survives as `<12>` natural harmonics!
    const withoutTags = preMatch[1]
      .replace(/<\/?span[^>]*class="[^"]*tab-print-break[^"]*"[^>]*>/gi, '')
      .replace(/<[^>]+>/g, '');
    const cleaned = decodeHtml(withoutTags)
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
  const tuning = formatTuningLabel(rawTuning);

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
    const strippedDialogs = stripDivsByClass(html, [
      'how-ratings-work-dialog-example',
      'dialog',
    ]);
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

export function splitNesTitle(rawTitle: string): { game: string; songTitle: string; author: string } {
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

export function parseNesPreBlock(
  html: string,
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
} | null {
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
  let composer: string | null = null;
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
    const cm = line.match(/^\s*(?:Composed\s+by|Composer|Music\s+by):\s*(.+)$/i);
    if (cm && !composer) composer = cm[1].trim();
    const dm = line.match(/^\s*Difficulty:\s*(.+)$/i);
    if (dm) difficulty = normalizeDifficulty(dm[1].trim());
    const qm = line.match(/^\s*(?:Quality|Rating):\s*(.+)$/i);
    if (qm) qualityRating = normalizeQualityRating(qm[1].trim());
    const tm = line.match(/^\s*(?:Tuning|Capo[^:\n]*):\s*(.+)$/i);
    if (tm) tuning = tm[1].trim();
    else if (/^\s*Capo\s+on\s+/i.test(line)) tuning = `Standard (E A D G B E) — ${line.trim()}`;
  }

  return { game, songTitle, author, composer, tuning, difficulty, qualityRating, rawContent };
}
