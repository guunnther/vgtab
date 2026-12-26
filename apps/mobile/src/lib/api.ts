import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  ConsoleSummary,
  DifficultyTier,
  GamesListResponse,
  SyncStatusResponse,
  TabSortOption,
  TabsSearchResponse,
  UnifiedTab,
} from '@vgtab/shared';
import { Platform } from 'react-native';

const API_URL_STORAGE_KEY = 'vgtab:api-base-url:v1';

function resolveDefaultBaseUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '');
  }
  if (Platform.OS === 'android') {
    // Default for Android emulator; physical phones can override via EXPO_PUBLIC_API_URL
    // or the in-app Server URL setting saved in AsyncStorage.
    return 'http://10.0.2.2:8787';
  }
  return 'http://localhost:8787';
}

let currentBaseUrl = resolveDefaultBaseUrl();

export function getApiBaseUrl(): string {
  return currentBaseUrl;
}

export async function loadSavedApiBaseUrl(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(API_URL_STORAGE_KEY);
    if (saved && /^https?:\/\/.+/i.test(saved.trim())) {
      currentBaseUrl = saved.trim().replace(/\/+$/, '');
    }
  } catch {
    // Keep default URL
  }
  return currentBaseUrl;
}

export async function setApiBaseUrl(url: string): Promise<string> {
  const normalized = url.trim().replace(/\/+$/, '');
  if (!normalized) {
    currentBaseUrl = resolveDefaultBaseUrl();
    await AsyncStorage.removeItem(API_URL_STORAGE_KEY).catch(() => undefined);
    return currentBaseUrl;
  }
  const withScheme = /^https?:\/\//i.test(normalized)
    ? normalized
    : `http://${normalized}`;
  currentBaseUrl = withScheme;
  await AsyncStorage.setItem(API_URL_STORAGE_KEY, withScheme).catch(() => undefined);
  return currentBaseUrl;
}

export function resolveApiAssetUrl(relativeOrAbsoluteUrl: string): string {
  if (/^https?:\/\//i.test(relativeOrAbsoluteUrl)) {
    return relativeOrAbsoluteUrl;
  }
  return `${currentBaseUrl}${relativeOrAbsoluteUrl.startsWith('/') ? '' : '/'}${relativeOrAbsoluteUrl}`;
}

export interface SearchTabsParams {
  q?: string;
  console?: string;
  format?: string;
  source?: string;
  difficulty?: DifficultyTier;
  sort?: TabSortOption;
  limit?: number;
  offset?: number;
}

export async function fetchTabs(params: SearchTabsParams = {}): Promise<TabsSearchResponse> {
  const qs = new URLSearchParams();
  if (params.q?.trim()) qs.set('q', params.q.trim());
  if (params.console && params.console !== 'All') qs.set('console', params.console);
  if (params.format && params.format !== 'All') {
    qs.set('format', params.format === 'Guitar Pro' ? 'gp' : params.format.toLowerCase());
  }
  if (params.source && params.source !== 'All') qs.set('source', params.source);
  if (params.difficulty && params.difficulty !== 'All') qs.set('difficulty', params.difficulty);
  if (params.sort && params.sort !== 'default') qs.set('sort', params.sort);
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.offset) qs.set('offset', String(params.offset));

  const res = await fetch(`${currentBaseUrl}/api/tabs?${qs.toString()}`);
  if (!res.ok) {
    throw new Error(`API error (${res.status}) while loading tabs`);
  }
  return (await res.json()) as TabsSearchResponse;
}

export async function fetchSyncStatus(): Promise<SyncStatusResponse> {
  const res = await fetch(`${currentBaseUrl}/api/sync/status`);
  if (!res.ok) {
    throw new Error(`API error (${res.status}) while checking sync status`);
  }
  return (await res.json()) as SyncStatusResponse;
}

export async function triggerSync(expandPages = 0): Promise<SyncStatusResponse> {
  const res = await fetch(`${currentBaseUrl}/api/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(expandPages > 0 ? { expandPages } : {}),
  });
  if (!res.ok) {
    throw new Error(`API error (${res.status}) while starting sync`);
  }
  return (await res.json()) as SyncStatusResponse;
}

export async function fetchTabDetail(id: string): Promise<{ tab: UnifiedTab; warning?: string | null }> {
  const res = await fetch(`${currentBaseUrl}/api/tabs/${encodeURIComponent(id)}`);
  if (!res.ok) {
    throw new Error(`Tab not found (${res.status})`);
  }
  return (await res.json()) as { tab: UnifiedTab; warning?: string | null };
}

export async function fetchGames(consoleFilter?: string): Promise<GamesListResponse> {
  const qs = new URLSearchParams();
  if (consoleFilter && consoleFilter !== 'All') qs.set('console', consoleFilter);
  const res = await fetch(`${currentBaseUrl}/api/games?${qs.toString()}`);
  if (!res.ok) {
    throw new Error(`API error (${res.status}) while loading games`);
  }
  return (await res.json()) as GamesListResponse;
}

export async function fetchConsoles(): Promise<ConsoleSummary[]> {
  const res = await fetch(`${currentBaseUrl}/api/consoles`);
  if (!res.ok) return [];
  const data = (await res.json()) as { consoles: ConsoleSummary[] };
  return data.consoles;
}
