import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { darkPalette, lightPalette, type ThemePalette } from '@/theme/tokens';

const PREFS_KEY = 'vgtab:reader-prefs:v1';

interface PersistedPrefs {
  fontSize: number;
  isDarkMode: boolean;
  keepAwake: boolean;
  autoScrollSpeed: number;
  isLeftHanded: boolean;
  toneRackEnabled: boolean;
  humanizeAscii: boolean;
}

const DEFAULT_PREFS: PersistedPrefs = {
  fontSize: 13,
  isDarkMode: true,
  keepAwake: false,
  autoScrollSpeed: 32,
  isLeftHanded: false,
  toneRackEnabled: true,
  humanizeAscii: true,
};

interface ReaderPrefsContextValue extends PersistedPrefs {
  palette: ThemePalette;
  setFontSize: (size: number) => void;
  incrementFontSize: () => void;
  decrementFontSize: () => void;
  toggleDarkMode: () => void;
  toggleKeepAwake: () => void;
  toggleLeftHanded: () => void;
  toggleToneRack: () => void;
  toggleHumanizeAscii: () => void;
  setAutoScrollSpeed: (speed: number) => void;
}

const ReaderPrefsContext = createContext<ReaderPrefsContextValue | null>(null);

export function ReaderPrefsProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<PersistedPrefs>(DEFAULT_PREFS);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(PREFS_KEY)
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw) as Partial<PersistedPrefs>;
        setPrefs({
          fontSize:
            typeof parsed.fontSize === 'number'
              ? Math.min(22, Math.max(9, parsed.fontSize))
              : DEFAULT_PREFS.fontSize,
          isDarkMode:
            typeof parsed.isDarkMode === 'boolean'
              ? parsed.isDarkMode
              : DEFAULT_PREFS.isDarkMode,
          keepAwake:
            typeof parsed.keepAwake === 'boolean'
              ? parsed.keepAwake
              : DEFAULT_PREFS.keepAwake,
          autoScrollSpeed:
            typeof parsed.autoScrollSpeed === 'number'
              ? Math.min(120, Math.max(8, parsed.autoScrollSpeed))
              : DEFAULT_PREFS.autoScrollSpeed,
          isLeftHanded:
            typeof parsed.isLeftHanded === 'boolean'
              ? parsed.isLeftHanded
              : DEFAULT_PREFS.isLeftHanded,
          toneRackEnabled:
            typeof parsed.toneRackEnabled === 'boolean'
              ? parsed.toneRackEnabled
              : DEFAULT_PREFS.toneRackEnabled,
          humanizeAscii:
            typeof parsed.humanizeAscii === 'boolean'
              ? parsed.humanizeAscii
              : DEFAULT_PREFS.humanizeAscii,
        });
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs)).catch(() => undefined);
  }, [prefs, hydrated]);

  const value = useMemo<ReaderPrefsContextValue>(
    () => ({
      ...prefs,
      palette: prefs.isDarkMode ? darkPalette : lightPalette,
      setFontSize: (size) =>
        setPrefs((p) => ({ ...p, fontSize: Math.min(22, Math.max(9, Math.round(size))) })),
      incrementFontSize: () =>
        setPrefs((p) => ({ ...p, fontSize: Math.min(22, p.fontSize + 1) })),
      decrementFontSize: () =>
        setPrefs((p) => ({ ...p, fontSize: Math.max(9, p.fontSize - 1) })),
      toggleDarkMode: () => setPrefs((p) => ({ ...p, isDarkMode: !p.isDarkMode })),
      toggleKeepAwake: () => setPrefs((p) => ({ ...p, keepAwake: !p.keepAwake })),
      toggleLeftHanded: () => setPrefs((p) => ({ ...p, isLeftHanded: !p.isLeftHanded })),
      toggleToneRack: () => setPrefs((p) => ({ ...p, toneRackEnabled: !p.toneRackEnabled })),
      toggleHumanizeAscii: () => setPrefs((p) => ({ ...p, humanizeAscii: !p.humanizeAscii })),
      setAutoScrollSpeed: (speed) =>
        setPrefs((p) => ({
          ...p,
          autoScrollSpeed: Math.min(120, Math.max(8, Math.round(speed))),
        })),
    }),
    [prefs],
  );

  return (
    <ReaderPrefsContext.Provider value={value}>
      {children}
    </ReaderPrefsContext.Provider>
  );
}

export function useReaderPrefs(): ReaderPrefsContextValue {
  const ctx = useContext(ReaderPrefsContext);
  if (!ctx) throw new Error('useReaderPrefs must be used within ReaderPrefsProvider');
  return ctx;
}
