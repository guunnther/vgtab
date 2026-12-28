import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { TabSummary, UnifiedTab } from '@vgtab/shared';
import { useLibrary } from '@/context/LibraryContext';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { MASTERY_META, MASTERY_ORDER, type MasteryStatus } from '@/lib/repertoireHelpers';

interface MasterySetlistSheetProps {
  visible: boolean;
  onClose: () => void;
  tab: UnifiedTab | TabSummary;
}

export function MasterySetlistSheet({
  visible,
  onClose,
  tab,
}: MasterySetlistSheetProps) {
  const { palette } = useReaderPrefs();
  const insets = useSafeAreaInsets();
  const {
    setlists,
    practiceLog,
    setMastery,
    createSetlist,
    toggleTabInSetlist,
  } = useLibrary();

  const [newName, setNewName] = useState('');
  const record = practiceLog[tab.id];
  const currentMastery = record?.mastery;

  const handleQuickCreate = async () => {
    const clean = newName.trim();
    if (!clean) return;
    const created = await createSetlist(clean);
    await toggleTabInSetlist(created.id, tab);
    setNewName('');
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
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
              <Text style={[styles.title, { color: palette.text }]}>Mastery &amp; Setlists</Text>
              <Text style={[styles.subtitle, { color: palette.textMuted }]} numberOfLines={1}>
                {tab.songTitle}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close mastery and setlists">
              <Ionicons name="close" size={22} color={palette.textSecondary} />
            </Pressable>
          </View>

          <Text style={[styles.sectionLabel, { color: palette.textMuted }]}>Mastery Status</Text>
          <View style={styles.masteryRow}>
            {MASTERY_ORDER.map((status: MasteryStatus) => {
              const meta = MASTERY_META[status];
              const active = currentMastery === status;
              return (
                <Pressable
                  key={status}
                  onPress={() => void setMastery(tab, active ? null : status)}
                  style={[
                    styles.masteryChip,
                    {
                      borderColor: active ? meta.color : palette.border,
                      backgroundColor: active ? palette.surfaceElevated : palette.bg,
                    },
                  ]}
                >
                  <View style={[styles.dot, { backgroundColor: meta.color }]} />
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '700',
                      color: active ? meta.color : palette.textSecondary,
                    }}
                  >
                    {meta.shortLabel}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {record && record.practiceCount > 0 ? (
            <Text style={[styles.statsText, { color: palette.textMuted }]}>
              Practiced {record.practiceCount} {record.practiceCount === 1 ? 'session' : 'sessions'}
              {record.lastTempoPct ? ` • Last tempo ${record.lastTempoPct}%` : ''}
            </Text>
          ) : null}

          <Text style={[styles.sectionLabel, { color: palette.textMuted }]}>Add to Setlists</Text>
          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {setlists.length === 0 ? (
              <Text style={[styles.emptyText, { color: palette.textMuted }]}>
                No setlists yet — create one below.
              </Text>
            ) : (
              setlists.map((sl) => {
                const included = sl.tabIds.includes(tab.id);
                return (
                  <Pressable
                    key={sl.id}
                    onPress={() => void toggleTabInSetlist(sl.id, tab)}
                    style={[
                      styles.setlistRow,
                      {
                        borderColor: included ? palette.accent : palette.border,
                        backgroundColor: included ? palette.accentSoft : palette.bg,
                      },
                    ]}
                  >
                    <Ionicons
                      name={included ? 'checkbox' : 'square-outline'}
                      size={18}
                      color={included ? palette.accent : palette.textMuted}
                    />
                    <Text style={[styles.setlistName, { color: palette.text }]} numberOfLines={1}>
                      {sl.name}
                    </Text>
                    <Text style={[styles.setlistCount, { color: palette.textMuted }]}>
                      {sl.tabIds.length}
                    </Text>
                  </Pressable>
                );
              })
            )}
          </ScrollView>

          <View style={styles.createRow}>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="New setlist name…"
              placeholderTextColor={palette.textMuted}
              returnKeyType="done"
              onSubmitEditing={() => void handleQuickCreate()}
              style={[
                styles.createInput,
                {
                  color: palette.text,
                  backgroundColor: palette.bg,
                  borderColor: palette.border,
                },
              ]}
            />
            <Pressable
              onPress={() => void handleQuickCreate()}
              disabled={!newName.trim()}
              style={[
                styles.createBtn,
                { backgroundColor: palette.accent, opacity: newName.trim() ? 1 : 0.45 },
              ]}
            >
              <Ionicons name="add" size={18} color={palette.onAccent} />
              <Text style={[styles.createBtnText, { color: palette.onAccent }]}>Add</Text>
            </Pressable>
          </View>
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
    maxHeight: '80%',
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 10,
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
  title: { fontSize: 17, fontWeight: '800' },
  subtitle: { fontSize: 12, fontWeight: '500' },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 2,
  },
  masteryRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  masteryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 999,
  },
  statsText: {
    fontSize: 11,
    fontWeight: '600',
  },
  list: {
    maxHeight: 200,
  },
  listContent: {
    gap: 6,
  },
  emptyText: {
    fontSize: 12,
    fontStyle: 'italic',
    paddingVertical: 8,
  },
  setlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  setlistName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  setlistCount: {
    fontSize: 11,
    fontWeight: '700',
  },
  createRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 4,
  },
  createInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
  createBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 14,
    borderRadius: 10,
    justifyContent: 'center',
  },
  createBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
});
