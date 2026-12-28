import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  deleteEditedText,
  loadAllTabPrefs,
  loadEditedText,
  saveAllTabPrefs,
  saveEditedText,
  type TabPersonalPrefs,
} from '@/lib/overridesStorage';

const PERSIST_DEBOUNCE_MS = 250;

interface PersonalOverridesContextValue {
  hydrated: boolean;
  getPrefs: (tabId: string) => TabPersonalPrefs | undefined;
  savePrefs: (tabId: string, patch: Partial<Omit<TabPersonalPrefs, 'tabId'>>) => void;
  loadEditedContent: (tabId: string) => Promise<string | null>;
  saveEditedContent: (tabId: string, text: string) => Promise<void>;
  revertEdit: (tabId: string) => Promise<void>;
}

const PersonalOverridesContext = createContext<PersonalOverridesContextValue | null>(null);

function isPrefsEmpty(p: TabPersonalPrefs): boolean {
  return (
    !p.notes?.trim() &&
    !p.hasCustomEdit &&
    p.bpm === undefined &&
    p.tempoScale === undefined &&
    p.feel === undefined &&
    p.voiceId === undefined &&
    (p.loopRange === undefined || p.loopRange === null)
  );
}

export function PersonalOverridesProvider({ children }: { children: React.ReactNode }) {
  const [prefsMap, setPrefsMap] = useState<Record<string, TabPersonalPrefs>>({});
  const [hydrated, setHydrated] = useState(false);

  const prefsRef = useRef<Record<string, TabPersonalPrefs>>({});
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushPersist = useCallback(() => {
    if (persistTimerRef.current) {
      clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    void saveAllTabPrefs(prefsRef.current).catch(() => undefined);
  }, []);

  const schedulePersist = useCallback(() => {
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    persistTimerRef.current = setTimeout(() => {
      persistTimerRef.current = null;
      void saveAllTabPrefs(prefsRef.current).catch(() => undefined);
    }, PERSIST_DEBOUNCE_MS);
  }, []);

  useEffect(() => {
    let active = true;
    loadAllTabPrefs()
      .then((loaded) => {
        if (!active) return;
        prefsRef.current = loaded;
        setPrefsMap(loaded);
      })
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
        void saveAllTabPrefs(prefsRef.current).catch(() => undefined);
      }
    };
  }, []);

  const getPrefs = useCallback(
    (tabId: string) => prefsMap[tabId],
    [prefsMap],
  );

  const savePrefs = useCallback(
    (tabId: string, patch: Partial<Omit<TabPersonalPrefs, 'tabId'>>) => {
      if (!tabId) return;
      setPrefsMap((prev) => {
        const merged: TabPersonalPrefs = {
          ...(prev[tabId] ?? { tabId }),
          ...patch,
          tabId,
        };
        if (merged.notes !== undefined && !merged.notes.trim()) {
          delete merged.notes;
        }
        const next = { ...prev };
        if (isPrefsEmpty(merged)) {
          delete next[tabId];
        } else {
          next[tabId] = merged;
        }
        prefsRef.current = next;
        return next;
      });
      schedulePersist();
    },
    [schedulePersist],
  );

  const loadEditedContent = useCallback(async (tabId: string) => {
    if (!tabId) return null;
    return loadEditedText(tabId);
  }, []);

  const saveEditedContent = useCallback(
    async (tabId: string, text: string) => {
      await saveEditedText(tabId, text);
      const editedAt = new Date().toISOString();
      setPrefsMap((prev) => {
        const next = {
          ...prev,
          [tabId]: {
            ...(prev[tabId] ?? { tabId }),
            tabId,
            hasCustomEdit: true,
            editedAt,
          },
        };
        prefsRef.current = next;
        return next;
      });
      flushPersist();
    },
    [flushPersist],
  );

  const revertEdit = useCallback(
    async (tabId: string) => {
      await deleteEditedText(tabId);
      setPrefsMap((prev) => {
        const existing = prev[tabId];
        if (!existing) return prev;
        const cleaned: TabPersonalPrefs = { ...existing };
        delete cleaned.hasCustomEdit;
        delete cleaned.editedAt;
        const next = { ...prev };
        if (isPrefsEmpty(cleaned)) {
          delete next[tabId];
        } else {
          next[tabId] = cleaned;
        }
        prefsRef.current = next;
        return next;
      });
      flushPersist();
    },
    [flushPersist],
  );

  const value = useMemo<PersonalOverridesContextValue>(
    () => ({
      hydrated,
      getPrefs,
      savePrefs,
      loadEditedContent,
      saveEditedContent,
      revertEdit,
    }),
    [hydrated, getPrefs, savePrefs, loadEditedContent, saveEditedContent, revertEdit],
  );

  return (
    <PersonalOverridesContext.Provider value={value}>
      {children}
    </PersonalOverridesContext.Provider>
  );
}

export function usePersonalOverrides(): PersonalOverridesContextValue {
  const ctx = useContext(PersonalOverridesContext);
  if (!ctx) {
    throw new Error('usePersonalOverrides must be used within PersonalOverridesProvider');
  }
  return ctx;
}
