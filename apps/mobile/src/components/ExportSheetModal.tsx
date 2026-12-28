import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import type { ExportFormat } from '@/lib/exportFile';

interface ExportSheetModalProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  exportingFormat: ExportFormat | null;
  error: string | null;
  onExport: (format: ExportFormat) => void;
}

const EXPORT_OPTIONS: ReadonlyArray<{
  format: ExportFormat;
  label: string;
  subtitle: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
}> = [
  {
    format: 'gp',
    label: 'Export Guitar Pro (.gp)',
    subtitle: 'Standard GP7+ score readable by Guitar Pro, TuxGuitar & alphaTab',
    icon: 'musical-notes-outline',
  },
  {
    format: 'mid',
    label: 'Export MIDI (.mid)',
    subtitle: 'Multi-track SMF Type 1 MIDI for DAWs & synths',
    icon: 'disc-outline',
  },
  {
    format: 'tex',
    label: 'Export alphaTex (.tex)',
    subtitle: 'Plain-text alphaTex source for editing or re-importing',
    icon: 'code-slash-outline',
  },
];

export function ExportSheetModal({
  visible,
  onClose,
  title,
  exportingFormat,
  error,
  onExport,
}: ExportSheetModalProps) {
  const { palette } = useReaderPrefs();
  const insets = useSafeAreaInsets();
  const busy = exportingFormat !== null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={busy ? undefined : onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={busy ? undefined : onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: palette.border }]} />

          <View style={styles.header}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.title, { color: palette.text }]}>Export Score</Text>
              <Text style={[styles.subtitle, { color: palette.textMuted }]} numberOfLines={1}>
                {title}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              disabled={busy}
              hitSlop={10}
              accessibilityLabel="Close export menu"
            >
              <Ionicons name="close" size={22} color={palette.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.optionsWrap}>
            {EXPORT_OPTIONS.map((opt) => {
              const isThisBusy = exportingFormat === opt.format;
              return (
                <Pressable
                  key={opt.format}
                  disabled={busy}
                  onPress={() => onExport(opt.format)}
                  style={({ pressed }) => [
                    styles.optionRow,
                    {
                      backgroundColor: pressed ? palette.surfaceElevated : palette.bg,
                      borderColor: isThisBusy ? palette.accent : palette.border,
                      opacity: busy && !isThisBusy ? 0.5 : 1,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={opt.label}
                >
                  <View
                    style={[
                      styles.iconWrap,
                      { backgroundColor: palette.accentSoft, borderColor: palette.accent },
                    ]}
                  >
                    {isThisBusy ? (
                      <ActivityIndicator size="small" color={palette.accent} />
                    ) : (
                      <Ionicons name={opt.icon} size={18} color={palette.accent} />
                    )}
                  </View>
                  <View style={styles.optionTextWrap}>
                    <Text style={[styles.optionLabel, { color: palette.text }]}>
                      {opt.label}
                    </Text>
                    <Text style={[styles.optionSub, { color: palette.textMuted }]}>
                      {opt.subtitle}
                    </Text>
                  </View>
                  <Ionicons name="share-outline" size={16} color={palette.textMuted} />
                </Pressable>
              );
            })}
          </View>

          {error ? (
            <View
              style={[
                styles.errorBox,
                { borderColor: palette.danger, backgroundColor: palette.bg },
              ]}
            >
              <Text style={[styles.errorText, { color: palette.danger }]}>{error}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
  optionsWrap: {
    gap: 8,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionTextWrap: {
    flex: 1,
    gap: 2,
  },
  optionLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  optionSub: {
    fontSize: 11,
  },
  errorBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
