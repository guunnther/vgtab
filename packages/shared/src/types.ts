export type TabFormat = 'ascii' | 'gp3' | 'gp4' | 'gp5' | 'gpx' | 'gp';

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

export function isGuitarProFormat(format: TabFormat): boolean {
  return GUITAR_PRO_FORMATS.includes(format);
}

/**
 * Normalize various console names into concise, consistent labels.
 */
export function normalizeConsole(raw: string | null | undefined): string {
  if (!raw) return 'Other';
  const cleaned = raw.split(',')[0].trim();
  const lower = cleaned.toLowerCase();

  if (lower === 'nintendo entertainment system' || lower === 'nes' || lower === 'famicom') return 'NES';
  if (lower === 'super nintendo entertainment system' || lower === 'super nintendo' || lower === 'snes' || lower === 'super famicom') return 'SNES';
  if (lower === 'nintendo 64' || lower === 'n64') return 'N64';
  if (lower === 'game boy' || lower === 'gb') return 'GB';
  if (lower === 'game boy color' || lower === 'gbc') return 'GBC';
  if (lower === 'game boy advance' || lower === 'gba') return 'GBA';
  if (lower === 'nintendo ds' || lower === 'nds' || lower === 'ds') return 'DS';
  if (lower === 'nintendo 3ds' || lower === '3ds') return '3DS';
  if (lower === 'nintendo gamecube' || lower === 'gamecube' || lower === 'gc' || lower === 'gcn') return 'GameCube';
  if (lower === 'nintendo wii' || lower === 'wii') return 'Wii';
  if (lower === 'nintendo wii u' || lower === 'wii u') return 'Wii U';
  if (lower === 'nintendo switch' || lower === 'switch' || lower === 'nintendo switch 2') return 'Switch';
  if (lower === 'playstation' || lower === 'playstation 1' || lower === 'ps1' || lower === 'psx') return 'PS1';
  if (lower === 'playstation 2' || lower === 'ps2') return 'PS2';
  if (lower === 'playstation 3' || lower === 'ps3') return 'PS3';
  if (lower === 'playstation 4' || lower === 'ps4') return 'PS4';
  if (lower === 'playstation 5' || lower === 'ps5') return 'PS5';
  if (lower === 'psp' || lower === 'playstation portable') return 'PSP';
  if (lower === 'sega genesis' || lower === 'genesis' || lower === 'mega drive' || lower === 'sega mega drive') return 'Genesis';
  if (lower === 'sega saturn' || lower === 'saturn') return 'Saturn';
  if (lower === 'dreamcast' || lower === 'sega dreamcast') return 'Dreamcast';
  if (lower === 'windows' || lower === 'pc' || lower === 'ms-dos' || lower === 'dos') return 'PC';
  if (lower === 'xbox' || lower === 'xbox 360' || lower === 'xbox one') return cleaned;
  if (lower === 'arcade') return 'Arcade';

  return cleaned.length > 16 ? cleaned.slice(0, 16).trim() : cleaned;
}
