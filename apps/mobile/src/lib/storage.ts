import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import type { UnifiedTab } from '@vgtab/shared';
import type { PracticeRecord, Setlist } from './repertoireHelpers';

const FAVORITES_KEY = 'vgtab:favorites:v1';
const IMPORTS_KEY = 'vgtab:imports:v1';
const SETLISTS_KEY = 'vgtab:setlists:v1';
const PRACTICE_LOG_KEY = 'vgtab:practice-log:v1';
const BINARY_PREFIX = 'vgtab:binary:v1:';

export interface StoredTabRecord {
  tab: UnifiedTab;
  savedAt: string;
  isImport: boolean;
  hasLocalBinary?: boolean;
}

/**
 * Web-only lightweight IndexedDB helper for larger binary Guitar Pro files.
 * Falls back cleanly to AsyncStorage if IndexedDB is unavailable.
 */
async function openWebBinaryDB(): Promise<IDBDatabase | null> {
  if (Platform.OS !== 'web' || typeof indexedDB === 'undefined') return null;
  return new Promise((resolve) => {
    const req = indexedDB.open('vgtab-binaries', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('files')) {
        db.createObjectStore('files');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

function getNativeBinaryPath(tabId: string): string {
  const safeName = tabId.replace(/[^a-zA-Z0-9._-]/g, '_');
  const dir = `${FileSystem.documentDirectory ?? ''}vgtab-files/`;
  return `${dir}${safeName}.bin`;
}

export async function saveBinaryForTab(tabId: string, base64Data: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web') {
      const db = await openWebBinaryDB();
      if (db) {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('files', 'readwrite');
          tx.objectStore('files').put(base64Data, tabId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        db.close();
        return true;
      }
      await AsyncStorage.setItem(`${BINARY_PREFIX}${tabId}`, base64Data);
      return true;
    }

    const dir = `${FileSystem.documentDirectory ?? ''}vgtab-files/`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    const filePath = getNativeBinaryPath(tabId);
    await FileSystem.writeAsStringAsync(filePath, base64Data, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return true;
  } catch {
    return false;
  }
}

export async function loadBinaryForTab(tabId: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      const db = await openWebBinaryDB();
      if (db) {
        const result = await new Promise<string | null>((resolve) => {
          const tx = db.transaction('files', 'readonly');
          const req = tx.objectStore('files').get(tabId);
          req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
          req.onerror = () => resolve(null);
        });
        db.close();
        if (result) return result;
      }
      return await AsyncStorage.getItem(`${BINARY_PREFIX}${tabId}`);
    }

    const filePath = getNativeBinaryPath(tabId);
    const info = await FileSystem.getInfoAsync(filePath);
    if (!info.exists) return null;
    return await FileSystem.readAsStringAsync(filePath, {
      encoding: FileSystem.EncodingType.Base64,
    });
  } catch {
    return null;
  }
}

export async function deleteBinaryForTab(tabId: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      const db = await openWebBinaryDB();
      if (db) {
        await new Promise<void>((resolve) => {
          const tx = db.transaction('files', 'readwrite');
          tx.objectStore('files').delete(tabId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
        db.close();
      }
      await AsyncStorage.removeItem(`${BINARY_PREFIX}${tabId}`);
      return;
    }

    const filePath = getNativeBinaryPath(tabId);
    await FileSystem.deleteAsync(filePath, { idempotent: true });
  } catch {
    // Ignore cleanup errors
  }
}

export async function loadStoredFavorites(): Promise<Record<string, StoredTabRecord>> {
  try {
    const raw = await AsyncStorage.getItem(FAVORITES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, StoredTabRecord>) : {};
  } catch {
    return {};
  }
}

export async function saveStoredFavorites(
  records: Record<string, StoredTabRecord>,
): Promise<void> {
  await AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify(records));
}

export async function loadStoredImports(): Promise<Record<string, StoredTabRecord>> {
  try {
    const raw = await AsyncStorage.getItem(IMPORTS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, StoredTabRecord>) : {};
  } catch {
    return {};
  }
}

export async function saveStoredImports(
  records: Record<string, StoredTabRecord>,
): Promise<void> {
  await AsyncStorage.setItem(IMPORTS_KEY, JSON.stringify(records));
}

export async function loadStoredSetlists(): Promise<Record<string, Setlist>> {
  try {
    const raw = await AsyncStorage.getItem(SETLISTS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, Setlist>) : {};
  } catch {
    return {};
  }
}

export async function saveStoredSetlists(
  records: Record<string, Setlist>,
): Promise<void> {
  await AsyncStorage.setItem(SETLISTS_KEY, JSON.stringify(records));
}

export async function loadStoredPracticeLog(): Promise<Record<string, PracticeRecord>> {
  try {
    const raw = await AsyncStorage.getItem(PRACTICE_LOG_KEY);
    return raw ? (JSON.parse(raw) as Record<string, PracticeRecord>) : {};
  } catch {
    return {};
  }
}

export async function saveStoredPracticeLog(
  records: Record<string, PracticeRecord>,
): Promise<void> {
  await AsyncStorage.setItem(PRACTICE_LOG_KEY, JSON.stringify(records));
}
