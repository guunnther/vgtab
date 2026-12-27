import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { isGuitarProFormat, type TabSummary, type UnifiedTab } from '@vgtab/shared';
import { fetchTabDetail, resolveApiAssetUrl } from '@/lib/api';
import {
  deleteBinaryForTab,
  loadBinaryForTab,
  loadStoredFavorites,
  loadStoredImports,
  saveBinaryForTab,
  saveStoredFavorites,
  saveStoredImports,
  type StoredTabRecord,
} from '@/lib/storage';

const MAX_REMOTE_GP_BYTES = 10 * 1024 * 1024; // 10 MB

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function tryCacheRemoteGpBinary(tab: UnifiedTab): Promise<boolean> {
  if (!isGuitarProFormat(tab.format) || !tab.fileUrl) return false;
  const resolved = resolveApiAssetUrl(tab.fileUrl);
  if (!/^https?:\/\//i.test(resolved)) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(resolved, { signal: controller.signal });
    if (!res.ok) return false;
    const lenHeader = Number(res.headers.get('content-length') ?? 0);
    if (lenHeader > MAX_REMOTE_GP_BYTES) return false;
    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > MAX_REMOTE_GP_BYTES) return false;
    return await saveBinaryForTab(tab.id, arrayBufferToBase64(buf));
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

interface LibraryContextValue {
  hydrated: boolean;
  favorites: StoredTabRecord[];
  imports: StoredTabRecord[];
  isFavorite: (id: string) => boolean;
  toggleFavorite: (tabOrSummary: UnifiedTab | TabSummary) => Promise<void>;
  getOfflineTab: (id: string) => UnifiedTab | null;
  getOfflineBinary: (id: string) => Promise<string | null>;
  importTab: (tab: UnifiedTab, binaryBase64?: string) => Promise<void>;
  deleteImport: (id: string) => Promise<void>;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

function isFullTab(item: UnifiedTab | TabSummary): item is UnifiedTab {
  return 'rawContent' in item;
}

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const [favoritesMap, setFavoritesMap] = useState<Record<string, StoredTabRecord>>({});
  const [importsMap, setImportsMap] = useState<Record<string, StoredTabRecord>>({});
  const [hydrated, setHydrated] = useState(false);

  const favoritesRef = useRef<Record<string, StoredTabRecord>>({});
  const importsRef = useRef<Record<string, StoredTabRecord>>({});

  useEffect(() => {
    let active = true;
    Promise.all([loadStoredFavorites(), loadStoredImports()])
      .then(([favs, imps]) => {
        if (!active) return;
        favoritesRef.current = favs;
        importsRef.current = imps;
        setFavoritesMap(favs);
        setImportsMap(imps);
      })
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const isFavorite = useCallback(
    (id: string) => Boolean(favoritesMap[id]),
    [favoritesMap],
  );

  const toggleFavorite = useCallback(
    async (tabOrSummary: UnifiedTab | TabSummary) => {
      const id = tabOrSummary.id;
      if (favoritesRef.current[id]) {
        let nextSnapshot: Record<string, StoredTabRecord> = {};
        setFavoritesMap((prev) => {
          const next = { ...prev };
          delete next[id];
          favoritesRef.current = next;
          nextSnapshot = next;
          return next;
        });
        await saveStoredFavorites(nextSnapshot);
        return;
      }

      // Ensure full content is cached locally for offline reading when favorited
      let fullTab: UnifiedTab;
      if (isFullTab(tabOrSummary) && (tabOrSummary.rawContent || tabOrSummary.fileUrl)) {
        fullTab = tabOrSummary;
      } else {
        const existingImport = importsRef.current[id];
        if (existingImport) {
          fullTab = existingImport.tab;
        } else {
          try {
            const detail = await fetchTabDetail(id);
            fullTab = detail.tab;
          } catch {
            fullTab = {
              id: tabOrSummary.id,
              source: tabOrSummary.source,
              sourceUrl: tabOrSummary.sourceUrl,
              game: tabOrSummary.game,
              console: tabOrSummary.console,
              songTitle: tabOrSummary.songTitle,
              author: tabOrSummary.author,
              tuning: tabOrSummary.tuning,
              format: tabOrSummary.format,
              difficulty: tabOrSummary.difficulty ?? null,
              difficultyEstimated: tabOrSummary.difficultyEstimated,
              estimatorVersion: tabOrSummary.estimatorVersion,
              qualityRating: tabOrSummary.qualityRating ?? null,
              rawContent: isFullTab(tabOrSummary) ? tabOrSummary.rawContent : null,
              fileUrl: tabOrSummary.fileUrl,
            };
          }
        }
      }

      let hasLocalBinary = Boolean(importsRef.current[id]?.hasLocalBinary);
      if (!hasLocalBinary && isGuitarProFormat(fullTab.format) && fullTab.fileUrl) {
        hasLocalBinary = await tryCacheRemoteGpBinary(fullTab);
      }

      const record: StoredTabRecord = {
        tab: fullTab,
        savedAt: new Date().toISOString(),
        isImport: Boolean(importsRef.current[id]),
        hasLocalBinary,
      };
      let nextSnapshot: Record<string, StoredTabRecord> = {};
      setFavoritesMap((prev) => {
        const next = { ...prev, [id]: record };
        favoritesRef.current = next;
        nextSnapshot = next;
        return next;
      });
      await saveStoredFavorites(nextSnapshot);
    },
    [],
  );

  const getOfflineTab = useCallback(
    (id: string): UnifiedTab | null => {
      if (importsMap[id]?.tab) return importsMap[id].tab;
      if (favoritesMap[id]?.tab) {
        const t = favoritesMap[id].tab;
        if (t.rawContent || t.fileUrl || t.format !== 'ascii') return t;
      }
      return null;
    },
    [favoritesMap, importsMap],
  );

  const getOfflineBinary = useCallback(async (id: string): Promise<string | null> => {
    return loadBinaryForTab(id);
  }, []);

  const importTab = useCallback(
    async (tab: UnifiedTab, binaryBase64?: string) => {
      let hasLocalBinary = false;
      if (binaryBase64) {
        hasLocalBinary = await saveBinaryForTab(tab.id, binaryBase64);
      }

      const record: StoredTabRecord = {
        tab,
        savedAt: new Date().toISOString(),
        isImport: true,
        hasLocalBinary,
      };
      let nextSnapshot: Record<string, StoredTabRecord> = {};
      setImportsMap((prev) => {
        const next = { ...prev, [tab.id]: record };
        importsRef.current = next;
        nextSnapshot = next;
        return next;
      });
      await saveStoredImports(nextSnapshot);
    },
    [],
  );

  const deleteImport = useCallback(async (id: string) => {
    let nextImportsSnap: Record<string, StoredTabRecord> = {};
    setImportsMap((prev) => {
      const next = { ...prev };
      delete next[id];
      importsRef.current = next;
      nextImportsSnap = next;
      return next;
    });
    await saveStoredImports(nextImportsSnap);

    if (favoritesRef.current[id]?.isImport) {
      let nextFavsSnap: Record<string, StoredTabRecord> = {};
      setFavoritesMap((prev) => {
        const next = { ...prev };
        delete next[id];
        favoritesRef.current = next;
        nextFavsSnap = next;
        return next;
      });
      await saveStoredFavorites(nextFavsSnap);
    }

    await deleteBinaryForTab(id);
  }, []);

  const value = useMemo<LibraryContextValue>(
    () => ({
      hydrated,
      favorites: Object.values(favoritesMap).sort((a, b) =>
        b.savedAt.localeCompare(a.savedAt),
      ),
      imports: Object.values(importsMap).sort((a, b) =>
        b.savedAt.localeCompare(a.savedAt),
      ),
      isFavorite,
      toggleFavorite,
      getOfflineTab,
      getOfflineBinary,
      importTab,
      deleteImport,
    }),
    [
      hydrated,
      favoritesMap,
      importsMap,
      isFavorite,
      toggleFavorite,
      getOfflineTab,
      getOfflineBinary,
      importTab,
      deleteImport,
    ],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): LibraryContextValue {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error('useLibrary must be used within LibraryProvider');
  return ctx;
}
