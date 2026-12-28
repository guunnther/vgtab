import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import type { GuitarVoiceOption, PlaybackFeel } from '@vgtab/shared';

const TAB_PREFS_KEY = 'vgtab:tab-prefs:v1';
const EDITS_DB_NAME = 'vgtab-edits';
const EDITS_STORE_NAME = 'edits';
const EDITS_FALLBACK_PREFIX = 'vgtab:edit:v1:';

export interface TabPersonalPrefs {
  tabId: string;
  notes?: string;
  hasCustomEdit?: boolean;
  editedAt?: string;
  bpm?: number;
  tempoScale?: number;
  feel?: PlaybackFeel;
  voiceId?: GuitarVoiceOption['id'];
  loopRange?: { startBar: number; endBar: number } | null;
}

/**
 * Dedicated IndexedDB database (`vgtab-edits`) so edited ASCII bodies never collide
 * with `vgtab-binaries` (v1, store `'files'`) or Android's AsyncStorage 6MB ceiling.
 */
async function openWebEditsDB(): Promise<IDBDatabase | null> {
  if (Platform.OS !== 'web' || typeof indexedDB === 'undefined') return null;
  return new Promise((resolve) => {
    const req = indexedDB.open(EDITS_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(EDITS_STORE_NAME)) {
        db.createObjectStore(EDITS_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

function getNativeEditPath(tabId: string): string {
  const safeName = tabId.replace(/[^a-zA-Z0-9._-]/g, '_');
  const dir = `${FileSystem.documentDirectory ?? ''}vgtab-edits/`;
  return `${dir}${safeName}.txt`;
}

export async function loadAllTabPrefs(): Promise<Record<string, TabPersonalPrefs>> {
  try {
    const raw = await AsyncStorage.getItem(TAB_PREFS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, TabPersonalPrefs>) : {};
  } catch {
    return {};
  }
}

export async function saveAllTabPrefs(
  prefsMap: Record<string, TabPersonalPrefs>,
): Promise<void> {
  await AsyncStorage.setItem(TAB_PREFS_KEY, JSON.stringify(prefsMap));
}

export async function loadEditedText(tabId: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      const db = await openWebEditsDB();
      if (db) {
        const result = await new Promise<string | null>((resolve) => {
          const tx = db.transaction(EDITS_STORE_NAME, 'readonly');
          const req = tx.objectStore(EDITS_STORE_NAME).get(tabId);
          req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
          req.onerror = () => resolve(null);
        });
        db.close();
        if (result !== null) return result;
      }
      return await AsyncStorage.getItem(`${EDITS_FALLBACK_PREFIX}${tabId}`);
    }

    const filePath = getNativeEditPath(tabId);
    const info = await FileSystem.getInfoAsync(filePath);
    if (!info.exists) return null;
    return await FileSystem.readAsStringAsync(filePath, {
      encoding: FileSystem.EncodingType.UTF8,
    });
  } catch {
    return null;
  }
}

export async function saveEditedText(tabId: string, text: string): Promise<void> {
  if (Platform.OS === 'web') {
    const db = await openWebEditsDB();
    if (db) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(EDITS_STORE_NAME, 'readwrite');
        tx.objectStore(EDITS_STORE_NAME).put(text, tabId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return;
    }
    await AsyncStorage.setItem(`${EDITS_FALLBACK_PREFIX}${tabId}`, text);
    return;
  }

  const dir = `${FileSystem.documentDirectory ?? ''}vgtab-edits/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  await FileSystem.writeAsStringAsync(getNativeEditPath(tabId), text, {
    encoding: FileSystem.EncodingType.UTF8,
  });
}

export async function deleteEditedText(tabId: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      const db = await openWebEditsDB();
      if (db) {
        await new Promise<void>((resolve) => {
          const tx = db.transaction(EDITS_STORE_NAME, 'readwrite');
          tx.objectStore(EDITS_STORE_NAME).delete(tabId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
        db.close();
      }
      await AsyncStorage.removeItem(`${EDITS_FALLBACK_PREFIX}${tabId}`);
      return;
    }

    await FileSystem.deleteAsync(getNativeEditPath(tabId), { idempotent: true });
  } catch {
    // Ignore cleanup errors
  }
}
