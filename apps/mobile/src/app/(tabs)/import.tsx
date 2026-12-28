import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  DIFFICULTY_ESTIMATOR_VERSION,
  estimateAsciiDifficulty,
  isAlphaTabScoreFormat,
  normalizeConsole,
  type TabFormat,
  type UnifiedTab,
} from '@vgtab/shared';
import { TranscribeModal } from '@/components/TranscribeModal';
import { useLibrary } from '@/context/LibraryContext';
import { darkPalette } from '@/theme/tokens';

const MAX_ASCII_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_GP_BYTES = 10 * 1024 * 1024; // 10 MB

function detectFormat(filename: string): TabFormat | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.txt') || lower.endsWith('.tab')) return 'ascii';
  if (lower.endsWith('.gp3')) return 'gp3';
  if (lower.endsWith('.gp4')) return 'gp4';
  if (lower.endsWith('.gp5')) return 'gp5';
  if (lower.endsWith('.gpx')) return 'gpx';
  if (lower.endsWith('.gp')) return 'gp';
  if (lower.endsWith('.musicxml') || lower.endsWith('.xml')) return 'musicxml';
  if (lower.endsWith('.mxl')) return 'mxl';
  if (lower.endsWith('.capx')) return 'capx';
  if (lower.endsWith('.tex')) return 'tex';
  return null;
}

function isMusicXmlHeader(textSample: string): boolean {
  const stripped = textSample.replace(/^\uFEFF/, '');
  return /<score-partwise\b|<score-timewise\b/i.test(stripped);
}

function decodeFirstBytesUtf8(bytes: Uint8Array): string {
  const slice = bytes.subarray(0, 512);
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8', { fatal: false }).decode(slice);
  }
  let s = '';
  for (let i = 0; i < slice.length; i++) s += String.fromCharCode(slice[i]);
  return s;
}

function base64HeadToUtf8(base64: string): string {
  const prefix = base64.slice(0, 720);
  const padLen = (4 - (prefix.length % 4)) % 4;
  const bin = atob(prefix + '='.repeat(padLen));
  const bytes = new Uint8Array(Math.min(512, bin.length));
  for (let i = 0; i < bytes.length; i++) bytes[i] = bin.charCodeAt(i);
  return decodeFirstBytesUtf8(bytes);
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export default function ImportScreen() {
  const router = useRouter();
  const { importTab } = useLibrary();

  const [pickedName, setPickedName] = useState<string | null>(null);
  const [format, setFormat] = useState<TabFormat>('ascii');
  const [rawContent, setRawContent] = useState<string | null>(null);
  const [binaryBase64, setBinaryBase64] = useState<string | null>(null);
  const [songTitle, setSongTitle] = useState('');
  const [game, setGame] = useState('');
  const [consoleName, setConsoleName] = useState('SNES');
  const [author, setAuthor] = useState('Local Import');
  const [tuning, setTuning] = useState('Standard (E A D G B E)');
  const [difficultyChoice, setDifficultyChoice] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'error' | 'ok'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [transcribeOpen, setTranscribeOpen] = useState(false);

  const handlePickFile = async () => {
    setStatusMsg(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/plain', 'application/octet-stream', '*/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const detected = detectFormat(asset.name);
      if (!detected) {
        setStatusMsg({
          type: 'error',
          text: 'Supported formats: .txt, .tab, .gp3, .gp4, .gp5, .gpx, .gp, .musicxml, .xml, .mxl, .capx, .tex',
        });
        return;
      }

      const isXmlFile = asset.name.toLowerCase().endsWith('.xml');
      const isBinaryScore = isAlphaTabScoreFormat(detected) && detected !== 'tex';
      const maxBytes = isBinaryScore ? MAX_GP_BYTES : MAX_ASCII_BYTES;
      if (typeof asset.size === 'number' && asset.size > maxBytes) {
        setStatusMsg({
          type: 'error',
          text: `File is too large (max ${isBinaryScore ? '10 MB' : '2 MB'} for ${isBinaryScore ? 'score' : 'text'} files).`,
        });
        return;
      }

      const cleanTitle = asset.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();

      if (isBinaryScore) {
        let b64: string;
        if (Platform.OS === 'web' && asset.file) {
          const buf = await asset.file.arrayBuffer();
          if (buf.byteLength > MAX_GP_BYTES) {
            setStatusMsg({ type: 'error', text: 'File is too large (max 10 MB).' });
            return;
          }
          if (isXmlFile && !isMusicXmlHeader(decodeFirstBytesUtf8(new Uint8Array(buf)))) {
            setStatusMsg({
              type: 'error',
              text: 'Only MusicXML .xml files containing <score-partwise> or <score-timewise> are supported.',
            });
            return;
          }
          b64 = arrayBufferToBase64(buf);
        } else if (Platform.OS === 'web') {
          const res = await fetch(asset.uri);
          const buf = await res.arrayBuffer();
          if (buf.byteLength > MAX_GP_BYTES) {
            setStatusMsg({ type: 'error', text: 'File is too large (max 10 MB).' });
            return;
          }
          if (isXmlFile && !isMusicXmlHeader(decodeFirstBytesUtf8(new Uint8Array(buf)))) {
            setStatusMsg({
              type: 'error',
              text: 'Only MusicXML .xml files containing <score-partwise> or <score-timewise> are supported.',
            });
            return;
          }
          b64 = arrayBufferToBase64(buf);
        } else {
          b64 = await FileSystem.readAsStringAsync(asset.uri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          if (Math.ceil((b64.length * 3) / 4) > MAX_GP_BYTES) {
            setStatusMsg({ type: 'error', text: 'File is too large (max 10 MB).' });
            return;
          }
          if (isXmlFile && !isMusicXmlHeader(base64HeadToUtf8(b64))) {
            setStatusMsg({
              type: 'error',
              text: 'Only MusicXML .xml files containing <score-partwise> or <score-timewise> are supported.',
            });
            return;
          }
        }
        setPickedName(asset.name);
        setFormat(detected);
        setSongTitle(cleanTitle);
        setBinaryBase64(b64);
        setRawContent(null);
      } else {
        let txt: string;
        if (Platform.OS === 'web' && asset.file) {
          txt = await asset.file.text();
        } else if (Platform.OS === 'web') {
          const res = await fetch(asset.uri);
          txt = await res.text();
        } else {
          txt = await FileSystem.readAsStringAsync(asset.uri, {
            encoding: FileSystem.EncodingType.UTF8,
          });
        }
        if (txt.length > MAX_ASCII_BYTES) {
          setStatusMsg({ type: 'error', text: 'Text tab file is too large (max 2 MB).' });
          return;
        }
        setPickedName(asset.name);
        setFormat(detected);
        setSongTitle(cleanTitle);
        setRawContent(txt);
        setBinaryBase64(null);
      }
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to read selected file.',
      });
    }
  };

  const handleSave = async () => {
    if (!pickedName || (!rawContent && !binaryBase64)) {
      setStatusMsg({ type: 'error', text: 'Pick a tab file first.' });
      return;
    }

    setSaving(true);
    setStatusMsg(null);
    try {
      const id = `import:${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const estimated =
        difficultyChoice === null && format === 'ascii' && rawContent
          ? estimateAsciiDifficulty(rawContent)
          : null;
      const finalDifficulty = difficultyChoice ?? estimated;

      const tab: UnifiedTab = {
        id,
        source: 'local-import',
        sourceUrl: '',
        game: game.trim() || 'Imported Game',
        console: normalizeConsole(consoleName),
        songTitle: songTitle.trim() || pickedName,
        author: author.trim() || 'Local Import',
        tuning: tuning.trim() || 'Standard (E A D G B E)',
        format,
        difficulty: finalDifficulty,
        difficultyEstimated: difficultyChoice === null && estimated !== null,
        estimatorVersion:
          difficultyChoice === null && estimated !== null
            ? DIFFICULTY_ESTIMATOR_VERSION
            : undefined,
        qualityRating: null,
        rawContent,
        fileUrl: null,
      };

      await importTab(tab, binaryBase64 ?? undefined);
      setPickedName(null);
      setRawContent(null);
      setBinaryBase64(null);
      setSongTitle('');
      setGame('');
      setDifficultyChoice(null);
      setStatusMsg({ type: 'ok', text: `Saved "${tab.songTitle}" to Offline Library.` });
      router.push({
        pathname: '/tab/[id]',
        params: { id: encodeURIComponent(tab.id) },
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save imported tab.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Import Local Tab</Text>
          <Text style={styles.subtitle}>
            Add your own .txt/.tab ASCII tabs, Guitar Pro (.gp3–.gp), MusicXML (.musicxml/.xml/.mxl), Capella (.capx), or alphaTex (.tex) files for offline reading.
          </Text>
        </View>

        <Pressable
          onPress={() => setTranscribeOpen(true)}
          style={({ pressed }) => [styles.aiCard, pressed && styles.dropzonePressed]}
        >
          <View style={styles.aiIconWrap}>
            <Ionicons name="sparkles" size={22} color={darkPalette.onAccent} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.aiTitle}>Transcribe Audio / Video to Tab (Offline AI)</Text>
            <Text style={styles.aiSubtitle}>
              Optional MuScriptor download (0 bytes bundled) — transcribe guitar or full bands from .mp3, .m4a, .wav, .mp4, or mic riffs.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={darkPalette.accent} />
        </Pressable>

        <Pressable
          onPress={handlePickFile}
          style={({ pressed }) => [styles.dropzone, pressed && styles.dropzonePressed]}
        >
          <Ionicons name="cloud-upload-outline" size={30} color={darkPalette.accent} />
          <Text style={styles.dropTitle}>
            {pickedName ? pickedName : 'Choose a Tab File'}
          </Text>
          <Text style={styles.dropHint}>
            {pickedName
              ? `Detected format: ${format.toUpperCase()} • Tap to change`
              : 'Supports .txt, .tab, .gp3–.gp, .musicxml, .xml, .mxl, .capx, .tex'}
          </Text>
        </Pressable>

        <View style={styles.form}>
          <Field label="Song Title" value={songTitle} onChangeText={setSongTitle} placeholder="e.g. Corridors of Time" />
          <Field label="Game" value={game} onChangeText={setGame} placeholder="e.g. Chrono Trigger" />
          <Field label="Console" value={consoleName} onChangeText={setConsoleName} placeholder="e.g. SNES, N64, NES" />
          <Field label="Author / Transcriber" value={author} onChangeText={setAuthor} placeholder="e.g. My Arrangement" />
          <Field label="Tuning" value={tuning} onChangeText={setTuning} placeholder="Standard (E A D G B E)" />
          <View style={styles.field}>
            <Text style={styles.label}>Difficulty (optional, 1–5)</Text>
            <View style={styles.diffRow}>
              {[null, 1, 2, 3, 4, 5].map((val) => {
                const active = difficultyChoice === val;
                return (
                  <Pressable
                    key={String(val)}
                    onPress={() => setDifficultyChoice(val)}
                    style={[styles.diffChip, active && styles.diffChipActive]}
                  >
                    <Text style={[styles.diffChipText, active && styles.diffChipTextActive]}>
                      {val === null ? 'None' : String(val)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {statusMsg ? (
          <View
            style={[
              styles.notice,
              {
                borderColor:
                  statusMsg.type === 'error' ? darkPalette.danger : darkPalette.accentAlt,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 13,
                color:
                  statusMsg.type === 'error' ? darkPalette.danger : darkPalette.accentAlt,
              }}
            >
              {statusMsg.text}
            </Text>
          </View>
        ) : null}

        <Pressable
          onPress={handleSave}
          disabled={saving || !pickedName}
          style={[
            styles.saveBtn,
            (!pickedName || saving) && { opacity: 0.45 },
          ]}
        >
          <Ionicons name="save-outline" size={18} color={darkPalette.onAccent} />
          <Text style={styles.saveText}>
            {saving ? 'Saving…' : 'Save to Offline Library'}
          </Text>
        </Pressable>
      </ScrollView>

      <TranscribeModal
        visible={transcribeOpen}
        onClose={() => setTranscribeOpen(false)}
        onSaved={(tabId) => {
          router.push({
            pathname: '/tab/[id]',
            params: { id: encodeURIComponent(tabId) },
          });
        }}
      />
    </SafeAreaView>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={darkPalette.textMuted}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: darkPalette.bg },
  container: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 16,
    gap: 14,
  },
  header: { gap: 4 },
  title: { fontSize: 22, fontWeight: '800', color: darkPalette.text },
  subtitle: { fontSize: 13, color: darkPalette.textMuted, lineHeight: 19 },
  dropzone: {
    backgroundColor: darkPalette.surface,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: darkPalette.accent,
    borderRadius: 14,
    paddingVertical: 28,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 6,
  },
  dropzonePressed: {
    backgroundColor: darkPalette.surfaceElevated,
  },
  aiCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.accent,
    borderRadius: 14,
    padding: 14,
  },
  aiIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: darkPalette.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: darkPalette.text,
  },
  aiSubtitle: {
    fontSize: 12,
    color: darkPalette.textMuted,
    lineHeight: 17,
  },
  dropTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: darkPalette.text,
    textAlign: 'center',
  },
  dropHint: {
    fontSize: 12,
    color: darkPalette.textMuted,
    textAlign: 'center',
  },
  form: { gap: 10 },
  field: { gap: 4 },
  label: { fontSize: 12, fontWeight: '600', color: darkPalette.textSecondary },
  input: {
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: darkPalette.text,
    fontSize: 14,
  },
  diffRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  diffChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surface,
  },
  diffChipActive: {
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  diffChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: darkPalette.textSecondary,
  },
  diffChipTextActive: {
    color: darkPalette.accent,
  },
  notice: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    backgroundColor: darkPalette.surface,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: darkPalette.accent,
    borderRadius: 12,
    paddingVertical: 13,
    marginTop: 4,
  },
  saveText: {
    fontSize: 15,
    fontWeight: '800',
    color: darkPalette.onAccent,
  },
});
