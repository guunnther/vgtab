import { CONSOLE_CATALOG } from './catalog';

export type TabFormat =
  | 'ascii'
  | 'gp3'
  | 'gp4'
  | 'gp5'
  | 'gpx'
  | 'gp'
  | 'musicxml'
  | 'mxl'
  | 'capx'
  | 'tex';

export type TabSortOption =
  | 'default'
  | 'difficulty_asc'
  | 'difficulty_desc'
  | 'quality_desc';

export type DifficultyTier = 'All' | 'Beginner' | 'Intermediate' | 'Advanced';

export interface UnifiedTab {
  id: string;
  source: string;
  sourceUrl: string;
  game: string;
  console: string;
  songTitle: string;
  author: string;
  composer?: string | null;
  tuning: string;
  format: TabFormat;
  /** Normalized 1.0–5.0 difficulty rating (null when source has no rating) */
  difficulty: number | null;
  /** True when `difficulty` was algorithmically estimated from tab content rather than community-rated */
  difficultyEstimated?: boolean;
  /** Version of `difficultyEstimator` used to compute an estimated rating */
  estimatorVersion?: number;
  /** Normalized 1.0–5.0 quality rating (null when source has no rating) */
  qualityRating: number | null;
  rawContent: string | null;
  fileUrl: string | null;
}

export interface TabSummary extends Omit<UnifiedTab, 'rawContent'> {
  hasContent: boolean;
  cachedAt?: string;
}

export interface GameSummary {
  slug: string;
  name: string;
  console: string;
  source: string;
  tabCount?: number;
}

export interface ConsoleSummary {
  name: string;
  count: number;
}

export interface DiscoveryCountsResponse {
  series: Record<string, number>;
  genres: Record<string, number>;
  consoles: Record<string, number>;
  composers: Record<string, number>;
}

export interface TabsSearchResponse {
  tabs: TabSummary[];
  total: number;
  hasMore?: boolean;
  warnings: string[];
  sources: string[];
}

export interface SourceSyncState {
  source: string;
  count: number;
  lastSyncedAt: string | null;
  pagesDone: number;
  pagesTarget: number;
}

export interface SyncStatusResponse {
  state: 'idle' | 'syncing' | 'error';
  mode: 'initial' | 'incremental' | null;
  totalIndexed: number;
  currentSource: string | null;
  message: string | null;
  sources: SourceSyncState[];
}

export interface GamesListResponse {
  games: GameSummary[];
  warnings: string[];
}

export interface TextBlock {
  type: 'text';
  lines: string[];
}

export interface StaffBlock {
  type: 'staff';
  /** String labels in order (typically ['e', 'B', 'G', 'D', 'A', 'E']) */
  strings: string[];
  /** measures[measureIndex][stringIndex] = exact aligned slice without prefix or outer barlines */
  measures: string[][];
}

export type TabBlock = TextBlock | StaffBlock;

export const GUITAR_PRO_FORMATS: readonly TabFormat[] = ['gp3', 'gp4', 'gp5', 'gpx', 'gp'];

export const ALPHA_TAB_FORMATS: readonly TabFormat[] = [
  ...GUITAR_PRO_FORMATS,
  'musicxml',
  'mxl',
  'capx',
  'tex',
];

export function isAlphaTabScoreFormat(format: TabFormat): boolean {
  return ALPHA_TAB_FORMATS.includes(format);
}

/**
 * Returns true for any non-ASCII score format routed to `GuitarProViewer` / alphaTab
 * (Guitar Pro `.gp3/.gp4/.gp5/.gpx/.gp`, MusicXML `.musicxml/.xml/.mxl`, Capella `.capx`, and alphaTex `.tex`).
 */
export function isGuitarProFormat(format: TabFormat): boolean {
  return isAlphaTabScoreFormat(format);
}

/**
 * Normalize various console names into concise, consistent labels using `CONSOLE_CATALOG`.
 */
export function normalizeConsole(raw: string | null | undefined): string {
  if (!raw) return 'Other';
  const cleaned = raw.split(',')[0].trim();
  const lower = cleaned.toLowerCase();

  for (const def of CONSOLE_CATALOG) {
    if (def.name.toLowerCase() === lower || def.aliases.includes(lower)) {
      return def.name;
    }
  }
  if (lower === 'playstation 5' || lower === 'ps5') return 'PS5';
  if (lower === 'nintendo switch 2' || lower === 'switch 2') return 'Switch 2';
  if (lower === 'xbox') return 'Xbox';
  if (lower === 'xbox 360') return 'Xbox 360';
  if (lower === 'xbox one') return 'Xbox One';

  return cleaned.length > 16 ? cleaned.slice(0, 16).trim() : cleaned;
}
