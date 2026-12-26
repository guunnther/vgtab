import type { GameSummary, TabSummary, UnifiedTab } from '@vgtab/shared';

export interface SearchOptions {
  console?: string;
  format?: string;
  limit?: number;
}

export interface TabSourceAdapter {
  readonly name: string;
  search(query: string, options?: SearchOptions): Promise<TabSummary[]>;
  listGames(): Promise<GameSummary[]>;
  fetchTab(idOrUrl: string): Promise<UnifiedTab | null>;
}
