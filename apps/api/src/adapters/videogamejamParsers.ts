import type { TabSummary, UnifiedTab } from '@vgtab/shared';

export const VGJAM_CONSOLE_SLUGS: ReadonlyArray<{ slug: string; consoleName: string }> = [
  { slug: 'arcade', consoleName: 'Arcade' },
  { slug: 'dc', consoleName: 'Dreamcast' },
  { slug: 'gb', consoleName: 'GB' },
  { slug: 'gba', consoleName: 'GBA' },
  { slug: 'gcn', consoleName: 'GameCube' },
  { slug: 'msx', consoleName: 'Other' },
  { slug: '3ds', consoleName: '3DS' },
  { slug: 'n64', consoleName: 'N64' },
  { slug: 'nds', consoleName: 'DS' },
  { slug: 'neogeo', consoleName: 'Arcade' },
  { slug: 'nes', consoleName: 'NES' },
  { slug: 'pc', consoleName: 'PC' },
  { slug: 'psx', consoleName: 'PS1' },
  { slug: 'ps2', consoleName: 'PS2' },
  { slug: 'ps3', consoleName: 'PS3' },
  { slug: 'psp', consoleName: 'PSP' },
  { slug: 'vita', consoleName: 'Other' },
  { slug: 'segacd', consoleName: 'Genesis' },
  { slug: 'genesis', consoleName: 'Genesis' },
  { slug: 'saturn', consoleName: 'Saturn' },
  { slug: 'snes', consoleName: 'SNES' },
  { slug: 'tg16', consoleName: 'Other' },
  { slug: 'wii', consoleName: 'Wii' },
  { slug: 'wiiu', consoleName: 'Wii U' },
  { slug: 'xbox', consoleName: 'Xbox' },
  { slug: 'xbox360', consoleName: 'Xbox 360' },
  { slug: 'multi', consoleName: 'Other' },
  { slug: 'other', consoleName: 'Other' },
];

const SLUG_TO_CONSOLE = new Map<string, string>(
  VGJAM_CONSOLE_SLUGS.map((entry) => [entry.slug, entry.consoleName]),
);

export function vgjamConsoleSlugToName(slug: string): string {
  return SLUG_TO_CONSOLE.get(slug.toLowerCase()) ?? 'Other';
}

function decodeEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    });
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/**
 * Pure DOM-free parser for `https://videogamejam.com/tabs/<console>` HTML pages.
 * Shared identically by `apps/api` and standalone `apps/mobile/src/lib/localBackend.ts`.
 */
export function parseVideoGameJamConsoleHtml(
  html: string,
  consoleSlug: string,
): TabSummary[] {
  const consoleName = vgjamConsoleSlugToName(consoleSlug);
  const results: TabSummary[] = [];
  const seen = new Set<string>();

  // Each game block starts with <span class="game">Title</span> followed by optional
  // <div class="info">Music by: ...</div> and <table class="tabs">...</table>
  const gameBlockRe =
    /<span\s+class="game"[^>]*>([\s\S]*?)<\/span>\s*(?:<div\s+class="info"[^>]*>([\s\S]*?)<\/div>)?\s*<table\s+class="tabs"[^>]*>([\s\S]*?)<\/table>/gi;

  let blockMatch: RegExpExecArray | null;
  while ((blockMatch = gameBlockRe.exec(html)) !== null) {
    const game = stripTags(blockMatch[1]) || 'Unknown Game';
    const infoHtml = blockMatch[2] ?? '';
    const tableHtml = blockMatch[3] ?? '';

    let composer: string | null = null;
    const composerMatch = infoHtml.match(/Music\s+by:\s*([^<\n]+)/i);
    if (composerMatch) {
      composer = decodeEntities(composerMatch[1]).replace(/\s+/g, ' ').trim() || null;
    }

    const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let rowMatch: RegExpExecArray | null;
    while ((rowMatch = rowRe.exec(tableHtml)) !== null) {
      const rowHtml = rowMatch[1];
      const linkMatch = rowHtml.match(/href="?(?:\/)?tabs\/(\d+)"?[^>]*>([\s\S]*?)<\/a>/i);
      if (!linkMatch) continue;

      const numericId = linkMatch[1];
      const id = `vgjam:${numericId}`;
      if (seen.has(id)) continue;
      seen.add(id);

      const songTitle = stripTags(linkMatch[2]) || 'Untitled';
      const tabberMatch = rowHtml.match(/<td\s+class="tabber"[^>]*>([\s\S]*?)<\/td>/i);
      const author = tabberMatch ? stripTags(tabberMatch[1]) || 'Community' : 'Community';

      results.push({
        id,
        source: 'videogamejam.com',
        sourceUrl: `https://videogamejam.com/tabs/${numericId}`,
        game,
        console: consoleName,
        songTitle,
        author,
        composer,
        tuning: 'Standard (E A D G B E)',
        format: 'ascii',
        difficulty: null,
        qualityRating: null,
        fileUrl: null,
        hasContent: false,
      });
    }
  }

  return results;
}

/**
 * Pure DOM-free parser for `https://videogamejam.com/tabs/<id>` detail HTML pages.
 * Extracts game, song title, platform, composer, author, and inline `<pre>` ASCII tab.
 */
export function parseVideoGameJamTabHtml(
  html: string,
  numericId: string,
): UnifiedTab | null {
  if (!/^\d+$/.test(numericId)) return null;

  const preMatch = html.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);
  if (!preMatch) return null;

  const rawContent = decodeEntities(preMatch[1])
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/^\n+|\n+$/g, '');
  if (!rawContent.trim()) return null;

  const gameMatch = html.match(/<div\s+class="tab-game"[^>]*>([\s\S]*?)<\/div>/i);
  const titleMatch = html.match(/<div\s+class="tab-title"[^>]*>([\s\S]*?)<\/div>/i);
  const platformMatch = html.match(/Platform\(s\):<\/strong>\s*<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/i);
  const composerMatch = html.match(/Composed\s+by:<\/strong>\s*<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/i);
  const tabberMatch = html.match(/Tabbed\s+by:<\/strong>\s*<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/i);

  const game = gameMatch ? stripTags(gameMatch[1]) || 'Unknown Game' : 'Unknown Game';
  let songTitle = titleMatch ? stripTags(titleMatch[1]) : 'Untitled';
  // Typical title format: `"Chrono Trigger" - Guitar tab`
  songTitle = songTitle
    .replace(/\s*-\s*(?:Guitar|Bass|Drum)\s+tab\s*$/i, '')
    .replace(/^["“]+|["”]+$/g, '')
    .trim() || 'Untitled';

  let consoleName = 'Other';
  if (platformMatch) {
    const platSlugMatch = platformMatch[1].match(/href="?(?:\/)?tabs\/([a-z0-9]+)/i);
    if (platSlugMatch) {
      consoleName = vgjamConsoleSlugToName(platSlugMatch[1]);
    }
  }

  let composer: string | null = composerMatch ? stripTags(composerMatch[1]) || null : null;
  if (!composer) {
    const preComp = rawContent.match(/^\s*Composed\s+by:\s*(.+)$/im);
    if (preComp) composer = preComp[1].trim() || null;
  }

  const author = tabberMatch ? stripTags(tabberMatch[1]) || 'Community' : 'Community';

  return {
    id: `vgjam:${numericId}`,
    source: 'videogamejam.com',
    sourceUrl: `https://videogamejam.com/tabs/${numericId}`,
    game,
    console: consoleName,
    songTitle,
    author,
    composer,
    tuning: 'Standard (E A D G B E)',
    format: 'ascii',
    difficulty: null,
    qualityRating: null,
    rawContent,
    fileUrl: null,
  };
}
