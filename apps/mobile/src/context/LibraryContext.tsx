import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { TabSummary, UnifiedTab } from '@vgtab/shared';
import { fetchTabDetail } from '@/lib/api';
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

  useEffect(() => {
    let active = true;
    Promise.all([loadStoredFavorites(), loadStoredImports()])
      .then(([favs, imps]) => {
        if (!active) return;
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
      if (favoritesMap[id]) {
        const next = { ...favoritesMap };
        delete next[id];
        setFavoritesMap(next);
        await saveStoredFavorites(next);
        return;
      }

      // Ensure full content is cached locally for offline reading when favorited
      let fullTab: UnifiedTab;
      if (isFullTab(tabOrSummary) && (tabOrSummary.rawContent || tabOrSummary.fileUrl)) {
        fullTab = tabOrSummary;
      } else {
        const existingImport = importsMap[id];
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
              qualityRating: tabOrSummary.qualityRating ?? null,
              rawContent: isFullTab(tabOrSummary) ? tabOrSummary.rawContent : null,
              fileUrl: tabOrSummary.fileUrl,
            };
          }
        }
      }

      const next = {
        ...favoritesMap,
        [id]: {
          tab: fullTab,
          savedAt: new Date().toISOString(),
          isImport: Boolean(importsMap[id]),
          hasLocalBinary: Boolean(importsMap[id]?.hasLocalBinary),
        },
      };
      setFavoritesMap(next);
      await saveStoredFavorites(next);
    },
    [favoritesMap, importsMap],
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
      const next = {
        ...importsMap,
        [tab.id]: record,
      };
      setImportsMap(next);
      await saveStoredImports(next);
    },
    [importsMap],
  );

  const deleteImport = useCallback(
    async (id: string) => {
      const nextImports = { ...importsMap };
      delete nextImports[id];
      setImportsMap(nextImports);
      await saveStoredImports(nextImports);

      if (favoritesMap[id]?.isImport) {
        const nextFavs = { ...favoritesMap };
        delete nextFavs[id];
        setFavoritesMap(nextFavs);
        await saveStoredFavorites(nextFavs);
      }

      await deleteBinaryForTab(id);
    },
    [importsMap, favoritesMap],
  );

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
