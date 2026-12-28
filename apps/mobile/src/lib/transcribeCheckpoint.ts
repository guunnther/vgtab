import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import {
  parseTranscribeCheckpoint,
  type TranscribeResumeCheckpoint,
} from './transcribeCheckpointHelpers';

export * from './transcribeCheckpointHelpers';

const CHECKPOINT_FILENAME = 'vgtab-transcribe-resume.json';

function getCheckpointUri(): string {
  const base = FileSystem.cacheDirectory ?? FileSystem.documentDirectory ?? '';
  return `${base}${CHECKPOINT_FILENAME}`;
}

function getCheckpointTmpUri(): string {
  return `${getCheckpointUri()}.tmp`;
}

export async function loadTranscribeCheckpoint(): Promise<TranscribeResumeCheckpoint | null> {
  if (Platform.OS === 'web') return null;
  try {
    const uri = getCheckpointUri();
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) return null;
    const raw = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    return parseTranscribeCheckpoint(raw);
  } catch {
    return null;
  }
}

export async function saveTranscribeCheckpoint(
  checkpoint: TranscribeResumeCheckpoint,
): Promise<void> {
  if (Platform.OS === 'web') return;
  const tmpUri = getCheckpointTmpUri();
  const finalUri = getCheckpointUri();
  try {
    await FileSystem.writeAsStringAsync(tmpUri, JSON.stringify(checkpoint), {
      encoding: FileSystem.EncodingType.UTF8,
    });
    await FileSystem.deleteAsync(finalUri, { idempotent: true }).catch(() => undefined);
    await FileSystem.moveAsync({ from: tmpUri, to: finalUri });
  } catch {
    await FileSystem.deleteAsync(tmpUri, { idempotent: true }).catch(() => undefined);
  }
}

export async function clearTranscribeCheckpoint(): Promise<void> {
  if (Platform.OS === 'web') return;
  await FileSystem.deleteAsync(getCheckpointUri(), { idempotent: true }).catch(() => undefined);
  await FileSystem.deleteAsync(getCheckpointTmpUri(), { idempotent: true }).catch(() => undefined);
}
