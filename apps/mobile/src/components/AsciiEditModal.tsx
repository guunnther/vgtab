import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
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
  calculateMaxCharsPerLine,
  formatStaffBlock,
  parseAsciiTab,
  reflowStaffWithRanges,
} from '@vgtab/shared';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { monoFontFamily } from '@/theme/tokens';

interface AsciiEditModalProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  initialText: string;
  hasCustomEdit: boolean;
  onSave: (text: string) => Promise<void>;
  onRevert: () => Promise<void>;
}

export function AsciiEditModal({
  visible,
  onClose,
  title,
  initialText,
  hasCustomEdit,
  onSave,
  onRevert,
}: AsciiEditModalProps) {
  const { palette, fontSize } = useReaderPrefs();
  const [draft, setDraft] = useState(initialText);
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewWidth, setPreviewWidth] = useState(360);

  useEffect(() => {
    if (visible) {
      setDraft(initialText);
      setPreviewMode(false);
    }
  }, [visible, initialText]);

  const previewBlocks = useMemo(() => {
    if (!previewMode) return [];
    const maxCols = calculateMaxCharsPerLine(Math.min(previewWidth, 920), fontSize, 48, 0.62);
    const parsed = parseAsciiTab(draft);
    const out: Array<{ key: string; type: 'text' | 'staff'; text: string }> = [];
    parsed.forEach((b, idx) => {
      if (b.type === 'text') {
        out.push({ key: `t-${idx}`, type: 'text', text: b.lines.join('\n') });
      } else {
        reflowStaffWithRanges(b, maxCols).forEach((chunk, ci) => {
          out.push({ key: `s-${idx}-${ci}`, type: 'staff', text: formatStaffBlock(chunk.staff) });
        });
      }
    });
    return out;
  }, [previewMode, draft, previewWidth, fontSize]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const confirmRevert = () => {
    const run = async () => {
      setSaving(true);
      try {
        await onRevert();
        onClose();
      } finally {
        setSaving(false);
      }
    };
    if (Platform.OS === 'web') {
      const ok =
        typeof window !== 'undefined' && typeof window.confirm === 'function'
          ? window.confirm('Discard your local copy and revert to the original tab?')
          : true;
      if (ok) void run();
      return;
    }
    Alert.alert(
      'Revert to Original',
      'Discard your local edits and restore the original tab content?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Revert', style: 'destructive', onPress: () => void run() },
      ],
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]} edges={['top', 'bottom', 'left', 'right']}>
        <View style={[styles.header, { borderBottomColor: palette.border, backgroundColor: palette.headerBg }]}>
          <Pressable onPress={onClose} hitSlop={8} disabled={saving}>
            <Text style={[styles.cancelText, { color: palette.textSecondary }]}>Cancel</Text>
          </Pressable>
          <View style={styles.titleWrap}>
            <Text style={[styles.title, { color: palette.text }]} numberOfLines={1}>
              Edit Local Copy
            </Text>
            <Text style={[styles.subtitle, { color: palette.textMuted }]} numberOfLines={1}>
              {title}
            </Text>
          </View>
          <Pressable
            onPress={() => setPreviewMode((v) => !v)}
            style={[
              styles.previewChip,
              {
                borderColor: previewMode ? palette.accent : palette.border,
                backgroundColor: previewMode ? palette.accentSoft : 'transparent',
              },
            ]}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: '700',
                color: previewMode ? palette.accent : palette.textSecondary,
              }}
            >
              {previewMode ? 'Edit' : 'Preview'}
            </Text>
          </Pressable>
        </View>

        {previewMode ? (
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.previewContent}
            onLayout={(ev) => {
              const w = ev.nativeEvent.layout.width;
              if (w > 0) setPreviewWidth(w);
            }}
          >
            {previewBlocks.map((b) =>
              b.type === 'text' ? (
                <Text
                  key={b.key}
                  style={{ color: palette.textSecondary, fontSize, lineHeight: Math.round(fontSize * 1.45) }}
                >
                  {b.text}
                </Text>
              ) : (
                <View
                  key={b.key}
                  style={[
                    styles.previewStaff,
                    { backgroundColor: palette.tabStaffBg, borderColor: palette.border, borderLeftColor: palette.tabStaffBorder },
                  ]}
                >
                  <Text
                    style={{
                      color: palette.tabText,
                      fontSize,
                      lineHeight: Math.round(fontSize * 1.4),
                      fontFamily: monoFontFamily,
                    }}
                  >
                    {b.text}
                  </Text>
                </View>
              ),
            )}
          </ScrollView>
        ) : (
          <TextInput
            value={draft}
            onChangeText={setDraft}
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            textAlignVertical="top"
            style={[
              styles.editor,
              {
                color: palette.tabText,
                backgroundColor: palette.tabStaffBg,
                fontFamily: monoFontFamily,
                fontSize: Math.max(12, fontSize),
              },
            ]}
            placeholder="Paste or edit ASCII tablature..."
            placeholderTextColor={palette.textMuted}
          />
        )}

        <View style={[styles.footer, { borderTopColor: palette.border, backgroundColor: palette.toolbarBg }]}>
          {hasCustomEdit ? (
            <Pressable
              onPress={confirmRevert}
              disabled={saving}
              style={[styles.revertBtn, { borderColor: palette.danger }]}
            >
              <Ionicons name="refresh-outline" size={16} color={palette.danger} />
              <Text style={[styles.revertText, { color: palette.danger }]}>
                Revert to Original
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => void handleSave()}
            disabled={saving}
            style={[styles.saveBtn, { backgroundColor: palette.accent, opacity: saving ? 0.6 : 1 }]}
          >
            <Ionicons name="save-outline" size={16} color={palette.onAccent} />
            <Text style={[styles.saveText, { color: palette.onAccent }]}>
              {saving ? 'Saving…' : 'Save Local Copy'}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  cancelText: { fontSize: 14, fontWeight: '600' },
  titleWrap: { flex: 1, alignItems: 'center' },
  title: { fontSize: 15, fontWeight: '800' },
  subtitle: { fontSize: 11, fontWeight: '500' },
  previewChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  body: { flex: 1 },
  editor: {
    flex: 1,
    padding: 12,
    lineHeight: 19,
  },
  previewContent: {
    padding: 12,
    gap: 10,
  },
  previewStaff: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: 10,
    padding: 10,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  revertBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
  },
  revertText: { fontSize: 13, fontWeight: '700' },
  saveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 10,
  },
  saveText: { fontSize: 14, fontWeight: '800' },
});
