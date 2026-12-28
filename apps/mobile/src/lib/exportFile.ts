import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

export type ExportFormat = 'gp' | 'mid' | 'tex';

export const EXPORT_MIME_TYPES: Record<ExportFormat, string> = {
  gp: 'application/octet-stream',
  mid: 'audio/midi',
  tex: 'text/plain',
};

export function sanitizeExportSlug(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || 'vgtab-export';
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function triggerWebDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportBase64File({
  base64,
  filename,
  mimeType,
}: {
  base64: string;
  filename: string;
  mimeType: string;
}): Promise<void> {
  if (Platform.OS === 'web') {
    const bytes = base64ToUint8(base64);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    triggerWebDownload(new Blob([buffer], { type: mimeType }), filename);
    return;
  }

  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('File sharing is not available on this device.');
  }
  const cacheDir = FileSystem.cacheDirectory ?? '';
  if (!cacheDir) {
    throw new Error('Temporary cache directory unavailable.');
  }
  const uri = `${cacheDir}${filename}`;
  await FileSystem.writeAsStringAsync(uri, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  await Sharing.shareAsync(uri, {
    mimeType,
    dialogTitle: filename,
  });
}

export async function exportTextFile({
  text,
  filename,
  mimeType = 'text/plain',
}: {
  text: string;
  filename: string;
  mimeType?: string;
}): Promise<void> {
  if (Platform.OS === 'web') {
    triggerWebDownload(new Blob([text], { type: `${mimeType};charset=utf-8` }), filename);
    return;
  }

  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('File sharing is not available on this device.');
  }
  const cacheDir = FileSystem.cacheDirectory ?? '';
  if (!cacheDir) {
    throw new Error('Temporary cache directory unavailable.');
  }
  const uri = `${cacheDir}${filename}`;
  await FileSystem.writeAsStringAsync(uri, text, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  await Sharing.shareAsync(uri, {
    mimeType,
    dialogTitle: filename,
  });
}
