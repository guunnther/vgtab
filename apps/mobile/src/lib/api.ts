import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  ConsoleSummary,
  DifficultyTier,
  DiscoveryCountsResponse,
  GamesListResponse,
  SyncStatusResponse,
  TabSortOption,
  TabsSearchResponse,
  UnifiedTab,
} from '@vgtab/shared';
import { Platform } from 'react-native';
import { localMobileBackend } from './localBackend';

// Bumped to v2 so phones upgrading from the earlier PC-server build automatically
// switch to Standalone On-Device Mode instead of remaining stuck on an old LAN IP.
const API_URL_STORAGE_KEY = 'vgtab:remote-api-url:v2';

/**
 * Default backend mode:
 * - Native (Android / iOS): 'standalone' (runs on-device with persistent disk cache, no PC needed!)
 * - Web: 'remote' (uses apps/api Hono server because browser CORS blocks direct fetches)
 */
function resolveDefaultRemoteUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '');
  }
  return 'http://localhost:8787';
}

let customRemoteUrl: string | null =
  Platform.OS === 'web'
    ? resolveDefaultRemoteUrl()
    : process.env.EXPO_PUBLIC_API_URL
      ? process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '')
      : null;

export function isStandaloneMode(): boolean {
  return Platform.OS !== 'web' && !customRemoteUrl;
}

export function getApiBaseUrl(): string {
  return customRemoteUrl ?? '';
}

export function getLocalFixtureBinary(tabId: string): string | null {
  if (Platform.OS === 'web') return null;
  return localMobileBackend.getLocalFixtureBinary(tabId);
}

export async function loadSavedApiBaseUrl(): Promise<string> {
  if (Platform.OS === 'web') {
    customRemoteUrl = resolveDefaultRemoteUrl();
    return customRemoteUrl;
  }

  // Native release builds always run in Standalone On-Device Mode.
  customRemoteUrl = process.env.EXPO_PUBLIC_API_URL
    ? process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '')
    : null;

  if (!customRemoteUrl) {
    await localMobileBackend.ensureInitialized();
  }
  return customRemoteUrl ?? '';
}

export async function setApiBaseUrl(url: string): Promise<string> {
  const normalized = url.trim().replace(/\/+$/, '');
  if (!normalized) {
    await AsyncStorage.removeItem(API_URL_STORAGE_KEY).catch(() => undefined);
    if (Platform.OS === 'web') {
      customRemoteUrl = resolveDefaultRemoteUrl();
      return customRemoteUrl;
    }
    customRemoteUrl = null;
    await localMobileBackend.ensureInitialized();
    return '';
  }

  const withScheme = /^https?:\/\//i.test(normalized)
    ? normalized
    : `http://${normalized}`;
  customRemoteUrl = withScheme;
  await AsyncStorage.setItem(API_URL_STORAGE_KEY, withScheme).catch(() => undefined);
  return customRemoteUrl;
}

export function resolveApiAssetUrl(relativeOrAbsoluteUrl: string): string {
  if (/^https?:\/\//i.test(relativeOrAbsoluteUrl)) {
    return relativeOrAbsoluteUrl;
  }
  const base = customRemoteUrl ?? resolveDefaultRemoteUrl();
  return `${base}${relativeOrAbsoluteUrl.startsWith('/') ? '' : '/'}${relativeOrAbsoluteUrl}`;
}

/**
 * Resolves downloadable score URLs safely across platforms.
 * On Web, routes `gprotab.net` files through our SSRF-guarded `/api/proxy/gp/:id`
 * endpoint so browser CORS never blocks the binary fetch.
 */
export function resolveScoreDownloadUrl(
  tabId: string,
  fileUrl: string | null | undefined,
): string | null {
  if (!fileUrl) return null;
  if (Platform.OS === 'web' && /^https?:\/\/(www\.)?gprotab\.net\//i.test(fileUrl)) {
    const base = customRemoteUrl ?? resolveDefaultRemoteUrl();
    return `${base}/api/proxy/gp/${encodeURIComponent(tabId)}`;
  }
  return resolveApiAssetUrl(fileUrl);
}

export interface SearchTabsParams {
  q?: string;
  console?: string;
  format?: string;
  source?: string;
  series?: string;
  genre?: string;
  composer?: string;
  difficulty?: DifficultyTier;
  sort?: TabSortOption;
  limit?: number;
  offset?: number;
}

export async function fetchTabs(params: SearchTabsParams = {}): Promise<TabsSearchResponse> {
  if (isStandaloneMode()) {
    return localMobileBackend.searchTabs(params);
  }

  const base = customRemoteUrl ?? resolveDefaultRemoteUrl();
  const qs = new URLSearchParams();
  if (params.q?.trim()) qs.set('q', params.q.trim());
  if (params.console && params.console !== 'All') qs.set('console', params.console);
  if (params.format && params.format !== 'All') {
    qs.set('format', params.format === 'Guitar Pro' ? 'gp' : params.format.toLowerCase());
  }
  if (params.source && params.source !== 'All') qs.set('source', params.source);
  if (params.series) qs.set('series', params.series);
  if (params.genre) qs.set('genre', params.genre);
  if (params.composer) qs.set('composer', params.composer);
  if (params.difficulty && params.difficulty !== 'All') qs.set('difficulty', params.difficulty);
  if (params.sort && params.sort !== 'default') qs.set('sort', params.sort);
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.offset) qs.set('offset', String(params.offset));

  const res = await fetch(`${base}/api/tabs?${qs.toString()}`);
  if (!res.ok) {
    throw new Error(`API error (${res.status}) while loading tabs`);
  }
  return (await res.json()) as TabsSearchResponse;
}

export async function fetchSyncStatus(): Promise<SyncStatusResponse> {
  if (isStandaloneMode()) {
    await localMobileBackend.ensureInitialized();
    return localMobileBackend.getSyncStatus();
  }

  const base = customRemoteUrl ?? resolveDefaultRemoteUrl();
  const res = await fetch(`${base}/api/sync/status`);
  if (!res.ok) {
    throw new Error(`API error (${res.status}) while checking sync status`);
  }
  return (await res.json()) as SyncStatusResponse;
}

export async function triggerSync(expandPages = 0): Promise<SyncStatusResponse> {
  if (isStandaloneMode()) {
    await localMobileBackend.ensureInitialized();
    void localMobileBackend.runSync(expandPages);
    return localMobileBackend.getSyncStatus();
  }

  const base = customRemoteUrl ?? resolveDefaultRemoteUrl();
  const res = await fetch(`${base}/api/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(expandPages > 0 ? { expandPages } : {}),
  });
  if (!res.ok) {
    throw new Error(`API error (${res.status}) while starting sync`);
  }
  return (await res.json()) as SyncStatusResponse;
}

export async function clearCacheAndResync(): Promise<SyncStatusResponse | null> {
  if (isStandaloneMode()) {
    await localMobileBackend.ensureInitialized();
    void localMobileBackend.clearAndResync();
    return localMobileBackend.getSyncStatus();
  }
  return null;
}

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = 10_000,
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init?.signal;
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onAbort);
  }
}

export async function fetchTabDetail(
  id: string,
  options?: { signal?: AbortSignal },
): Promise<{ tab: UnifiedTab; warning?: string | null }> {
  if (isStandaloneMode()) {
    return localMobileBackend.getTabDetail(id, options);
  }

  const base = customRemoteUrl ?? resolveDefaultRemoteUrl();
  const res = await fetchWithTimeout(`${base}/api/tabs/${encodeURIComponent(id)}`, {
    signal: options?.signal,
  });
  if (!res.ok) {
    throw new Error(`Tab not found (${res.status})`);
  }
  return (await res.json()) as { tab: UnifiedTab; warning?: string | null };
}

export async function fetchGames(consoleFilter?: string): Promise<GamesListResponse> {
  if (isStandaloneMode()) {
    return { games: [], warnings: [] };
  }

  const base = customRemoteUrl ?? resolveDefaultRemoteUrl();
  const qs = new URLSearchParams();
  if (consoleFilter && consoleFilter !== 'All') qs.set('console', consoleFilter);
  const res = await fetch(`${base}/api/games?${qs.toString()}`);
  if (!res.ok) {
    throw new Error(`API error (${res.status}) while loading games`);
  }
  return (await res.json()) as GamesListResponse;
}

export async function fetchConsoles(): Promise<ConsoleSummary[]> {
  if (isStandaloneMode()) {
    return localMobileBackend.listConsoles();
  }

  const base = customRemoteUrl ?? resolveDefaultRemoteUrl();
  const res = await fetch(`${base}/api/consoles`);
  if (!res.ok) return [];
  const data = (await res.json()) as { consoles: ConsoleSummary[] };
  return data.consoles;
}

export async function fetchDiscoveryCounts(): Promise<DiscoveryCountsResponse> {
  if (isStandaloneMode()) {
    return localMobileBackend.getDiscoveryCounts();
  }

  const base = customRemoteUrl ?? resolveDefaultRemoteUrl();
  const res = await fetch(`${base}/api/discovery/counts`);
  if (!res.ok) {
    throw new Error(`API error (${res.status}) while loading discovery counts`);
  }
  return (await res.json()) as DiscoveryCountsResponse;
}
