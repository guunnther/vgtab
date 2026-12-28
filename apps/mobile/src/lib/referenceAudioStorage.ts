import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import type { TabReferenceAudio } from '@vgtab/shared';

const REF_AUDIO_KEY = 'vgtab:reference-audio:v1';
const AUDIO_DB_NAME = 'vgtab-audio';
const AUDIO_STORE_NAME = 'audio';
export const MAX_REFERENCE_AUDIO_BYTES = 50 * 1024 * 1024; // 50 MB

const ALLOWED_EXTENSIONS = new Set(['mp3', 'm4a', 'wav', 'ogg', 'flac', 'aac']);

function safeFileKey(tabId: string): string {
  return tabId.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function getFileExtension(name: string): string {
  const match = name.toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = match?.[1] ?? 'mp3';
  return ALLOWED_EXTENSIONS.has(ext) ? ext : 'mp3';
}

function getNativeAudioDir(): string {
  return `${FileSystem.documentDirectory ?? ''}vgtab-audio/`;
}

/**
 * Dedicated IndexedDB database (`vgtab-audio`) isolated from
 * `vgtab-binaries` (GP files) and `vgtab-edits` (edited ASCII tabs).
 */
async function openWebAudioDB(): Promise<IDBDatabase | null> {
  if (Platform.OS !== 'web' || typeof indexedDB === 'undefined') return null;
  return new Promise((resolve) => {
    const req = indexedDB.open(AUDIO_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(AUDIO_STORE_NAME)) {
        db.createObjectStore(AUDIO_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

async function readAllMetadata(): Promise<Record<string, TabReferenceAudio>> {
  try {
    const raw = await AsyncStorage.getItem(REF_AUDIO_KEY);
    return raw ? (JSON.parse(raw) as Record<string, TabReferenceAudio>) : {};
  } catch {
    return {};
  }
}

async function writeAllMetadata(map: Record<string, TabReferenceAudio>): Promise<void> {
  await AsyncStorage.setItem(REF_AUDIO_KEY, JSON.stringify(map));
}

export async function loadReferenceAudio(tabId: string): Promise<TabReferenceAudio | null> {
  const all = await readAllMetadata();
  return all[tabId] ?? null;
}

export async function saveReferenceAudio(entry: TabReferenceAudio): Promise<void> {
  const all = await readAllMetadata();
  all[entry.tabId] = entry;
  await writeAllMetadata(all);
}

export async function deleteLocalAudioBlob(
  tabId: string,
  localFileUri?: string,
): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      const db = await openWebAudioDB();
      if (db) {
        await new Promise<void>((resolve) => {
          const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
          tx.objectStore(AUDIO_STORE_NAME).delete(tabId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
        db.close();
      }
      return;
    }

    if (localFileUri) {
      await FileSystem.deleteAsync(localFileUri, { idempotent: true });
    }
  } catch {
    // Ignore cleanup errors
  }
}

export async function deleteReferenceAudio(tabId: string): Promise<void> {
  const all = await readAllMetadata();
  const existing = all[tabId];
  if (existing?.localFileUri) {
    await deleteLocalAudioBlob(tabId, existing.localFileUri);
  } else if (existing?.kind === 'local-file' && Platform.OS === 'web') {
    await deleteLocalAudioBlob(tabId);
  }
  delete all[tabId];
  await writeAllMetadata(all);
}

export interface PickedAudioInput {
  uri: string;
  name: string;
  size?: number | null;
  file?: File;
}

/**
 * Copies/stores a user-picked local audio file (MP3, M4A, WAV, etc.) into
 * persistent app storage (`vgtab-audio/` on native, IndexedDB `'vgtab-audio'` on Web).
 */
export async function importLocalAudioFile(
  tabId: string,
  picked: PickedAudioInput,
): Promise<{ localFileUri: string; localFileName: string }> {
  if (picked.size && picked.size > MAX_REFERENCE_AUDIO_BYTES) {
    throw new Error('Audio file is too large (max 50 MB).');
  }

  const fileName = picked.name || 'reference-audio.mp3';

  if (Platform.OS === 'web') {
    let blob: Blob;
    if (picked.file) {
      blob = picked.file;
    } else {
      const res = await fetch(picked.uri);
      blob = await res.blob();
    }
    if (blob.size > MAX_REFERENCE_AUDIO_BYTES) {
      throw new Error('Audio file is too large (max 50 MB).');
    }
    const db = await openWebAudioDB();
    if (!db) {
      throw new Error('Browser IndexedDB storage is unavailable for local audio.');
    }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIO_STORE_NAME).put(blob, tabId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to store local audio file.'));
    });
    db.close();
    return { localFileUri: `idb://vgtab-audio/${safeFileKey(tabId)}`, localFileName: fileName };
  }

  const dir = getNativeAudioDir();
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const ext = getFileExtension(fileName);
  const dest = `${dir}${safeFileKey(tabId)}.${ext}`;
  await FileSystem.deleteAsync(dest, { idempotent: true }).catch(() => undefined);
  await FileSystem.copyAsync({ from: picked.uri, to: dest });
  return { localFileUri: dest, localFileName: fileName };
}

/**
 * Resolves a playable URI for a stored local audio entry.
 * On Web, creates an object URL from IndexedDB and returns a `revoke` callback.
 */
export async function resolveLocalAudioUri(
  entry: TabReferenceAudio,
): Promise<{ uri: string | null; revoke?: () => void }> {
  if (entry.kind !== 'local-file') return { uri: null };

  if (Platform.OS === 'web') {
    const db = await openWebAudioDB();
    if (!db) return { uri: null };
    const blob = await new Promise<Blob | null>((resolve) => {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
      const req = tx.objectStore(AUDIO_STORE_NAME).get(entry.tabId);
      req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : null);
      req.onerror = () => resolve(null);
    });
    db.close();
    if (!blob) return { uri: null };
    const objectUrl = URL.createObjectURL(blob);
    return { uri: objectUrl, revoke: () => URL.revokeObjectURL(objectUrl) };
  }

  if (!entry.localFileUri) return { uri: null };
  try {
    const info = await FileSystem.getInfoAsync(entry.localFileUri);
    return { uri: info.exists ? entry.localFileUri : null };
  } catch {
    return { uri: null };
  }
}
