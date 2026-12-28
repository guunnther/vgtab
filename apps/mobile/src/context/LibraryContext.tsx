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
  applyPracticeSession,
  createSetlistRecord,
  getRecentPracticeRecords,
  mergeTabOpen,
  reorderArray,
  toTabSummary,
  type MasteryStatus,
  type PracticeRecord,
  type Setlist,
} from '@/lib/repertoireHelpers';
import {
  deleteBinaryForTab,
  loadBinaryForTab,
  loadStoredFavorites,
  loadStoredImports,
  loadStoredPracticeLog,
  loadStoredSetlists,
  saveBinaryForTab,
  saveStoredFavorites,
  saveStoredImports,
  saveStoredPracticeLog,
  saveStoredSetlists,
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
  setlists: Setlist[];
  practiceLog: Record<string, PracticeRecord>;
  recentPractice: PracticeRecord[];
  isFavorite: (id: string) => boolean;
  toggleFavorite: (tabOrSummary: UnifiedTab | TabSummary) => Promise<void>;
  getOfflineTab: (id: string) => UnifiedTab | null;
  getOfflineBinary: (id: string) => Promise<string | null>;
  importTab: (tab: UnifiedTab, binaryBase64?: string) => Promise<void>;
  deleteImport: (id: string) => Promise<void>;
  createSetlist: (name: string) => Promise<Setlist>;
  renameSetlist: (id: string, name: string) => Promise<void>;
  deleteSetlist: (id: string) => Promise<void>;
  toggleTabInSetlist: (setlistId: string, tab: UnifiedTab | TabSummary) => Promise<void>;
  removeTabFromSetlist: (setlistId: string, tabId: string) => Promise<void>;
  reorderSetlist: (setlistId: string, fromIdx: number, toIdx: number) => Promise<void>;
  setMastery: (tab: UnifiedTab | TabSummary, mastery: MasteryStatus | null) => Promise<void>;
  recordTabOpen: (tab: UnifiedTab | TabSummary) => Promise<void>;
  recordPracticeSession: (tab: UnifiedTab | TabSummary, tempoPct?: number) => Promise<void>;
  resolveTabSummary: (tabId: string) => TabSummary | null;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

function isFullTab(item: UnifiedTab | TabSummary): item is UnifiedTab {
  return 'rawContent' in item;
}

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const [favoritesMap, setFavoritesMap] = useState<Record<string, StoredTabRecord>>({});
  const [importsMap, setImportsMap] = useState<Record<string, StoredTabRecord>>({});
  const [setlistsMap, setSetlistsMap] = useState<Record<string, Setlist>>({});
  const [practiceLogMap, setPracticeLogMap] = useState<Record<string, PracticeRecord>>({});
  const [hydrated, setHydrated] = useState(false);

  const favoritesRef = useRef<Record<string, StoredTabRecord>>({});
  const importsRef = useRef<Record<string, StoredTabRecord>>({});
  const setlistsRef = useRef<Record<string, Setlist>>({});
  const practiceLogRef = useRef<Record<string, PracticeRecord>>({});

  useEffect(() => {
    let active = true;
    Promise.all([
      loadStoredFavorites(),
      loadStoredImports(),
      loadStoredSetlists(),
      loadStoredPracticeLog(),
    ])
      .then(([favs, imps, lists, log]) => {
        if (!active) return;
        favoritesRef.current = favs;
        importsRef.current = imps;
        setlistsRef.current = lists;
        practiceLogRef.current = log;
        setFavoritesMap(favs);
        setImportsMap(imps);
        setSetlistsMap(lists);
        setPracticeLogMap(log);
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

    // Remove deleted import from any setlists that referenced it
    let touchedSetlists = false;
    const nextListsSnap: Record<string, Setlist> = {};
    for (const [slId, sl] of Object.entries(setlistsRef.current)) {
      if (sl.tabIds.includes(id)) {
        touchedSetlists = true;
        nextListsSnap[slId] = {
          ...sl,
          tabIds: sl.tabIds.filter((t) => t !== id),
          updatedAt: new Date().toISOString(),
        };
      } else {
        nextListsSnap[slId] = sl;
      }
    }
    if (touchedSetlists) {
      setlistsRef.current = nextListsSnap;
      setSetlistsMap(nextListsSnap);
      await saveStoredSetlists(nextListsSnap);
    }

    await deleteBinaryForTab(id);
  }, []);

  const ensureSnapshot = useCallback(async (tab: UnifiedTab | TabSummary) => {
    const summary = toTabSummary(tab);
    if (practiceLogRef.current[summary.id]?.tabSnapshot) return;
    const next: Record<string, PracticeRecord> = {
      ...practiceLogRef.current,
      [summary.id]: mergeTabOpen(practiceLogRef.current[summary.id], summary),
    };
    practiceLogRef.current = next;
    setPracticeLogMap(next);
    await saveStoredPracticeLog(next);
  }, []);

  const createSetlist = useCallback(async (name: string): Promise<Setlist> => {
    const created = createSetlistRecord(name);
    let nextSnap: Record<string, Setlist> = {};
    setSetlistsMap((prev) => {
      const next = { ...prev, [created.id]: created };
      setlistsRef.current = next;
      nextSnap = next;
      return next;
    });
    await saveStoredSetlists(nextSnap);
    return created;
  }, []);

  const renameSetlist = useCallback(async (id: string, name: string) => {
    const clean = name.trim();
    if (!clean || !setlistsRef.current[id]) return;
    let nextSnap: Record<string, Setlist> = {};
    setSetlistsMap((prev) => {
      const existing = prev[id];
      if (!existing) return prev;
      const next = {
        ...prev,
        [id]: { ...existing, name: clean, updatedAt: new Date().toISOString() },
      };
      setlistsRef.current = next;
      nextSnap = next;
      return next;
    });
    await saveStoredSetlists(nextSnap);
  }, []);

  const deleteSetlist = useCallback(async (id: string) => {
    if (!setlistsRef.current[id]) return;
    let nextSnap: Record<string, Setlist> = {};
    setSetlistsMap((prev) => {
      const next = { ...prev };
      delete next[id];
      setlistsRef.current = next;
      nextSnap = next;
      return next;
    });
    await saveStoredSetlists(nextSnap);
  }, []);

  const toggleTabInSetlist = useCallback(
    async (setlistId: string, tab: UnifiedTab | TabSummary) => {
      const existing = setlistsRef.current[setlistId];
      if (!existing) return;
      const hasTab = existing.tabIds.includes(tab.id);
      if (!hasTab) await ensureSnapshot(tab);
      let nextSnap: Record<string, Setlist> = {};
      setSetlistsMap((prev) => {
        const cur = prev[setlistId];
        if (!cur) return prev;
        const tabIds = cur.tabIds.includes(tab.id)
          ? cur.tabIds.filter((t) => t !== tab.id)
          : [...cur.tabIds, tab.id];
        const next = {
          ...prev,
          [setlistId]: { ...cur, tabIds, updatedAt: new Date().toISOString() },
        };
        setlistsRef.current = next;
        nextSnap = next;
        return next;
      });
      await saveStoredSetlists(nextSnap);
    },
    [ensureSnapshot],
  );

  const removeTabFromSetlist = useCallback(async (setlistId: string, tabId: string) => {
    const existing = setlistsRef.current[setlistId];
    if (!existing || !existing.tabIds.includes(tabId)) return;
    let nextSnap: Record<string, Setlist> = {};
    setSetlistsMap((prev) => {
      const cur = prev[setlistId];
      if (!cur) return prev;
      const next = {
        ...prev,
        [setlistId]: {
          ...cur,
          tabIds: cur.tabIds.filter((t) => t !== tabId),
          updatedAt: new Date().toISOString(),
        },
      };
      setlistsRef.current = next;
      nextSnap = next;
      return next;
    });
    await saveStoredSetlists(nextSnap);
  }, []);

  const reorderSetlist = useCallback(
    async (setlistId: string, fromIdx: number, toIdx: number) => {
      const existing = setlistsRef.current[setlistId];
      if (!existing) return;
      let nextSnap: Record<string, Setlist> = {};
      setSetlistsMap((prev) => {
        const cur = prev[setlistId];
        if (!cur) return prev;
        const tabIds = reorderArray(cur.tabIds, fromIdx, toIdx);
        const next = {
          ...prev,
          [setlistId]: { ...cur, tabIds, updatedAt: new Date().toISOString() },
        };
        setlistsRef.current = next;
        nextSnap = next;
        return next;
      });
      await saveStoredSetlists(nextSnap);
    },
    [],
  );

  const setMastery = useCallback(
    async (tab: UnifiedTab | TabSummary, mastery: MasteryStatus | null) => {
      const summary = toTabSummary(tab);
      let nextSnap: Record<string, PracticeRecord> = {};
      setPracticeLogMap((prev) => {
        const existing = prev[summary.id];
        const base = mergeTabOpen(existing, summary);
        const updated: PracticeRecord = {
          ...base,
          lastOpenedAt: existing?.lastOpenedAt ?? base.lastOpenedAt,
          mastery: mastery ?? undefined,
        };
        const next = { ...prev, [summary.id]: updated };
        practiceLogRef.current = next;
        nextSnap = next;
        return next;
      });
      await saveStoredPracticeLog(nextSnap);
    },
    [],
  );

  const recordTabOpen = useCallback(async (tab: UnifiedTab | TabSummary) => {
    const summary = toTabSummary(tab);
    let nextSnap: Record<string, PracticeRecord> = {};
    setPracticeLogMap((prev) => {
      const next = {
        ...prev,
        [summary.id]: mergeTabOpen(prev[summary.id], summary),
      };
      practiceLogRef.current = next;
      nextSnap = next;
      return next;
    });
    await saveStoredPracticeLog(nextSnap);
  }, []);

  const recordPracticeSession = useCallback(
    async (tab: UnifiedTab | TabSummary, tempoPct?: number) => {
      const summary = toTabSummary(tab);
      let nextSnap: Record<string, PracticeRecord> = {};
      setPracticeLogMap((prev) => {
        const next = {
          ...prev,
          [summary.id]: applyPracticeSession(prev[summary.id], summary, tempoPct),
        };
        practiceLogRef.current = next;
        nextSnap = next;
        return next;
      });
      await saveStoredPracticeLog(nextSnap);
    },
    [],
  );

  const resolveTabSummary = useCallback(
    (tabId: string): TabSummary | null => {
      if (importsMap[tabId]?.tab) return toTabSummary(importsMap[tabId].tab);
      if (favoritesMap[tabId]?.tab) return toTabSummary(favoritesMap[tabId].tab);
      return practiceLogMap[tabId]?.tabSnapshot ?? null;
    },
    [importsMap, favoritesMap, practiceLogMap],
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
      setlists: Object.values(setlistsMap).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      ),
      practiceLog: practiceLogMap,
      recentPractice: getRecentPracticeRecords(practiceLogMap, 6),
      isFavorite,
      toggleFavorite,
      getOfflineTab,
      getOfflineBinary,
      importTab,
      deleteImport,
      createSetlist,
      renameSetlist,
      deleteSetlist,
      toggleTabInSetlist,
      removeTabFromSetlist,
      reorderSetlist,
      setMastery,
      recordTabOpen,
      recordPracticeSession,
      resolveTabSummary,
    }),
    [
      hydrated,
      favoritesMap,
      importsMap,
      setlistsMap,
      practiceLogMap,
      isFavorite,
      toggleFavorite,
      getOfflineTab,
      getOfflineBinary,
      importTab,
      deleteImport,
      createSetlist,
      renameSetlist,
      deleteSetlist,
      toggleTabInSetlist,
      removeTabFromSetlist,
      reorderSetlist,
      setMastery,
      recordTabOpen,
      recordPracticeSession,
      resolveTabSummary,
    ],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): LibraryContextValue {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error('useLibrary must be used within LibraryProvider');
  return ctx;
}
