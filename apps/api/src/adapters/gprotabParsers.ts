import type { TabFormat, TabSummary, UnifiedTab } from '@vgtab/shared';

function decodeEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function humanizeSlug(slug: string): string {
  return slug
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function isAllowedGProTabDownloadUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host !== 'gprotab.net') return false;
    // Strictly respect gprotab.net/robots.txt Disallow: /uploads
    if (/^\/uploads(\/|$)/i.test(parsed.pathname)) return false;
    return (
      /^\/en\/tabs\/[a-z0-9-]+\/[a-z0-9-]+$/i.test(parsed.pathname) &&
      parsed.search === '?download'
    );
  } catch {
    return false;
  }
}

function inferFormatFromHint(hint: string): TabFormat {
  const lower = hint.toLowerCase();
  if (lower.includes('.gpx')) return 'gpx';
  if (lower.includes('.gp4')) return 'gp4';
  if (lower.includes('.gp3')) return 'gp3';
  if (lower.endsWith('.gp') || lower.includes('.gp"')) return 'gp';
  return 'gp5';
}

/**
 * Pure DOM-free parser for `https://gprotab.net/en/tabs/<artist>` listing pages
 * (e.g. `misc-computer-games`). Shared by `apps/api` and `localBackend.ts`.
 */
export function parseGProTabListingHtml(
  html: string,
  artistSlug = 'misc-computer-games',
): TabSummary[] {
  const safeArtist = artistSlug.toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (!safeArtist) return [];
  const results: TabSummary[] = [];
  const seen = new Set<string>();

  const linkRe = new RegExp(
    `<a[^>]+href="(\\/en\\/tabs\\/${safeArtist}\\/([a-z0-9-]+))"[^>]*>([\\s\\S]*?)<\\/a>`,
    'gi',
  );

  let match: RegExpExecArray | null;
  while ((match = linkRe.exec(html)) !== null) {
    const path = match[1];
    const songSlug = match[2];
    const rawTitle = decodeEntities(match[3].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (!songSlug || !rawTitle) continue;
    const id = `gprotab:${safeArtist}/${songSlug}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const downloadUrl = `https://gprotab.net${path}?download`;
    if (!isAllowedGProTabDownloadUrl(downloadUrl)) continue;

    const isMiscGames = safeArtist === 'misc-computer-games';
    const game = isMiscGames ? 'Video Game (GProTab)' : humanizeSlug(safeArtist);

    results.push({
      id,
      source: 'gprotab.net',
      sourceUrl: `https://gprotab.net${path}`,
      game,
      console: 'Other',
      songTitle: rawTitle,
      author: 'GProTab Community',
      tuning: 'Standard (E A D G B E)',
      format: 'gp5',
      difficulty: null,
      qualityRating: null,
      fileUrl: downloadUrl,
      hasContent: true,
    });
  }

  return results;
}

/**
 * Pure DOM-free parser for a GProTab detail page (`https://gprotab.net/en/tabs/<artist>/<slug>`).
 * Only returns direct `?download` URLs and strictly rejects disallowed `/uploads/` paths.
 */
export function parseGProTabDetailHtml(
  html: string,
  artistSlug: string,
  songSlug: string,
): UnifiedTab | null {
  const safeArtist = artistSlug.toLowerCase().replace(/[^a-z0-9-]/g, '');
  const safeSlug = songSlug.toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (!safeArtist || !safeSlug) return null;

  const dlMatch = html.match(/href="(\/en\/tabs\/[a-z0-9-]+\/[a-z0-9-]+\?download)"/i);
  const candidateUrl = dlMatch
    ? `https://gprotab.net${dlMatch[1]}`
    : `https://gprotab.net/en/tabs/${safeArtist}/${safeSlug}?download`;
  if (!isAllowedGProTabDownloadUrl(candidateUrl)) return null;

  const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const songTitle = titleMatch
    ? decodeEntities(titleMatch[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
    : humanizeSlug(safeSlug);

  const fmtHintMatch = html.match(/filename="?([^"\n>]+\.gp[345x]?)"?/i) ?? html.match(/\.gp[345x]\b/i);
  const format = inferFormatFromHint(fmtHintMatch ? fmtHintMatch[0] : '.gp5');

  return {
    id: `gprotab:${safeArtist}/${safeSlug}`,
    source: 'gprotab.net',
    sourceUrl: `https://gprotab.net/en/tabs/${safeArtist}/${safeSlug}`,
    game: safeArtist === 'misc-computer-games' ? 'Video Game (GProTab)' : humanizeSlug(safeArtist),
    console: 'Other',
    songTitle: songTitle || humanizeSlug(safeSlug),
    author: 'GProTab Community',
    tuning: 'Standard (E A D G B E)',
    format,
    difficulty: null,
    qualityRating: null,
    rawContent: null,
    fileUrl: candidateUrl,
  };
}
