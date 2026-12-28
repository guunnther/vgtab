import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { DifficultyTier } from '@vgtab/shared';
import { darkPalette } from '@/theme/tokens';

const FORMAT_OPTIONS = ['All', 'ASCII', 'Guitar Pro'];
const DIFFICULTY_OPTIONS: DifficultyTier[] = [
  'All',
  'Beginner',
  'Intermediate',
  'Advanced',
];
const SORT_OPTIONS = ['Default', 'Easy → Hard', 'Hard → Easy', 'Top Rated'];

interface FilterSheetModalProps {
  visible: boolean;
  onClose: () => void;
  consoleOptions: string[];
  selectedConsole: string;
  onSelectConsole: (val: string) => void;
  selectedFormat: string;
  onSelectFormat: (val: string) => void;
  selectedDifficulty: DifficultyTier;
  onSelectDifficulty: (val: DifficultyTier) => void;
  selectedSortLabel: string;
  onSelectSortLabel: (val: string) => void;
  groupVersions: boolean;
  onToggleGroupVersions: (val: boolean) => void;
  onReset: () => void;
}

export function FilterSheetModal({
  visible,
  onClose,
  consoleOptions,
  selectedConsole,
  onSelectConsole,
  selectedFormat,
  onSelectFormat,
  selectedDifficulty,
  onSelectDifficulty,
  selectedSortLabel,
  onSelectSortLabel,
  groupVersions,
  onToggleGroupVersions,
  onReset,
}: FilterSheetModalProps) {
  const insets = useSafeAreaInsets();

  const renderChipGroup = (
    items: string[],
    selected: string,
    onSelect: (val: string) => void,
  ) => (
    <View style={styles.chipWrap}>
      {items.map((item) => {
        const active = item === selected;
        return (
          <Pressable
            key={item}
            onPress={() => onSelect(item)}
            style={[styles.chip, active && styles.chipActive]}
          >
            <Text style={[styles.chipText, active && styles.chipTextActive]}>
              {item}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 16) },
          ]}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>Filters &amp; Sort</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={darkPalette.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.sectionLabel}>Sort Order</Text>
            {renderChipGroup(SORT_OPTIONS, selectedSortLabel, onSelectSortLabel)}

            <Text style={styles.sectionLabel}>Format</Text>
            {renderChipGroup(FORMAT_OPTIONS, selectedFormat, onSelectFormat)}

            <Text style={styles.sectionLabel}>Difficulty</Text>
            {renderChipGroup(
              DIFFICULTY_OPTIONS,
              selectedDifficulty,
              (v) => onSelectDifficulty(v as DifficultyTier),
            )}

            <Text style={styles.sectionLabel}>System / Console</Text>
            {renderChipGroup(consoleOptions, selectedConsole, onSelectConsole)}

            <View style={styles.switchRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.switchTitle}>Group Versions</Text>
                <Text style={styles.switchSub}>
                  Collapse multiple arrangements of the same song into one card
                </Text>
              </View>
              <Switch
                value={groupVersions}
                onValueChange={onToggleGroupVersions}
                trackColor={{ false: darkPalette.border, true: darkPalette.accentSoft }}
                thumbColor={groupVersions ? darkPalette.accent : darkPalette.textMuted}
              />
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <Pressable onPress={onReset} style={styles.resetBtn}>
              <Text style={styles.resetText}>Reset All</Text>
            </Pressable>
            <Pressable onPress={onClose} style={styles.applyBtn}>
              <Text style={styles.applyText}>Show Results</Text>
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
    backgroundColor: darkPalette.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderColor: darkPalette.border,
    maxHeight: '82%',
    paddingHorizontal: 18,
    paddingTop: 10,
    gap: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: darkPalette.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: darkPalette.text,
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    gap: 10,
    paddingBottom: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: darkPalette.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 4,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.bg,
  },
  chipActive: {
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: darkPalette.textSecondary,
  },
  chipTextActive: {
    color: darkPalette.accent,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 10,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: darkPalette.border,
  },
  switchTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: darkPalette.text,
  },
  switchSub: {
    fontSize: 11,
    color: darkPalette.textMuted,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 6,
  },
  resetBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: darkPalette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetText: {
    fontSize: 14,
    fontWeight: '700',
    color: darkPalette.textSecondary,
  },
  applyBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: darkPalette.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#120F0C',
  },
});
