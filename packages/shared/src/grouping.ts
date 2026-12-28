import { normalizeSearchText } from './search';
import type { TabFormat, TabSummary } from './types';

export interface SongGroup {
  groupKey: string;
  primary: TabSummary;
  versions: TabSummary[];
  formats: TabFormat[];
  minDifficulty: number | null;
  maxDifficulty: number | null;
  bestQuality: number | null;
}

const VERSION_SUFFIX_RE =
  /(?:\s*(?:\(|\[)\s*(?:ver(?:sion)?\.?\s*\d+|v\d+|alt(?:ernate)?|acoustic|fingerstyle|electric|bass|lead|rhythm|solo|easy|hard|full|short|intro|tab|gp\d*|gpx|guitar\s*pro|arr\.?[^)\]]*|remaster(?:ed)?|live|remix|cover|drop\s*d)\s*(?:\)|\]))+\s*$/i;

const HASH_SUFFIX_RE = /\s*(?:#\d+|\bver(?:sion)?\.?\s*\d+|\bv\d+)\s*$/i;

/**
 * Computes a normalized grouping key for collapsing multiple arrangements of the
 * same game + song into a single expandable group card.
 */
export function normalizeSongGroupKey(game: string, songTitle: string): string {
  let cleanTitle = songTitle.trim();
  // Repeatedly strip trailing version/arrangement parentheticals and markers
  for (let i = 0; i < 3; i++) {
    const next = cleanTitle.replace(VERSION_SUFFIX_RE, '').replace(HASH_SUFFIX_RE, '').trim();
    if (next === cleanTitle) break;
    cleanTitle = next;
  }
  const normGame = normalizeSearchText(game);
  const normTitle = normalizeSearchText(cleanTitle || songTitle);
  return `${normGame}::${normTitle}`;
}

/**
 * Groups tab summaries by `(normalized game, normalized base song title)` while
 * preserving the incoming order of first appearance.
 */
export function groupTabsBySong(tabs: TabSummary[]): SongGroup[] {
  const byKey = new Map<string, SongGroup>();
  const order: SongGroup[] = [];

  for (const tab of tabs) {
    const groupKey = normalizeSongGroupKey(tab.game, tab.songTitle);
    const existing = byKey.get(groupKey);
    if (!existing) {
      const group: SongGroup = {
        groupKey,
        primary: tab,
        versions: [tab],
        formats: [tab.format],
        minDifficulty: tab.difficulty ?? null,
        maxDifficulty: tab.difficulty ?? null,
        bestQuality: tab.qualityRating ?? null,
      };
      byKey.set(groupKey, group);
      order.push(group);
      continue;
    }

    existing.versions.push(tab);
    if (!existing.formats.includes(tab.format)) {
      existing.formats.push(tab.format);
    }
    if (tab.difficulty !== null && tab.difficulty !== undefined) {
      existing.minDifficulty =
        existing.minDifficulty === null
          ? tab.difficulty
          : Math.min(existing.minDifficulty, tab.difficulty);
      existing.maxDifficulty =
        existing.maxDifficulty === null
          ? tab.difficulty
          : Math.max(existing.maxDifficulty, tab.difficulty);
    }
    if (tab.qualityRating !== null && tab.qualityRating !== undefined) {
      existing.bestQuality =
        existing.bestQuality === null
          ? tab.qualityRating
          : Math.max(existing.bestQuality, tab.qualityRating);
    }
  }

  return order;
}
