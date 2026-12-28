import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';

export type StudioTabId = 'practice' | 'fretboard' | 'notes';

const STUDIO_TABS: Array<{
  id: StudioTabId;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { id: 'practice', label: 'Practice', icon: 'speedometer-outline' },
  { id: 'fretboard', label: 'Fretboard', icon: 'grid-outline' },
  { id: 'notes', label: 'Notes & OST', icon: 'document-text-outline' },
];

interface ReaderStudioPanelProps {
  width: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  practiceSlot: React.ReactNode;
  fretboardSlot: React.ReactNode;
  notesAndOstSlot?: React.ReactNode;
  defaultTab?: StudioTabId;
}

/**
 * Pinned right-hand Studio side panel for `studio` (600–919dp) and `wide` (>= 920dp)
 * Tab Reader screens. Frees 100% of vertical screen height for the left tab canvas.
 */
export function ReaderStudioPanel({
  width,
  collapsed,
  onToggleCollapse,
  practiceSlot,
  fretboardSlot,
  notesAndOstSlot,
  defaultTab = 'practice',
}: ReaderStudioPanelProps) {
  const { palette } = useReaderPrefs();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<StudioTabId>(defaultTab);

  if (collapsed) {
    return (
      <View
        style={[
          styles.collapsedRail,
          {
            backgroundColor: palette.surface,
            borderLeftColor: palette.border,
            paddingBottom: Math.max(insets.bottom, 12),
          },
        ]}
      >
        <Pressable
          onPress={onToggleCollapse}
          style={[
            styles.reopenBtn,
            { backgroundColor: palette.accentSoft, borderColor: palette.accent },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Expand studio side panel"
          testID="studio-panel-expand"
        >
          <Ionicons name="chevron-back" size={16} color={palette.accent} />
        </Pressable>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.panel,
        {
          width,
          backgroundColor: palette.surface,
          borderLeftColor: palette.border,
        },
      ]}
      testID="reader-studio-panel"
    >
      {/* Panel Header with 3-tab switcher + collapse button */}
      <View
        style={[
          styles.tabHeader,
          { borderBottomColor: palette.border, backgroundColor: palette.headerBg },
        ]}
      >
        <View style={styles.tabRow}>
          {STUDIO_TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <Pressable
                key={t.id}
                onPress={() => setActiveTab(t.id)}
                style={[
                  styles.tabBtn,
                  active && {
                    backgroundColor: palette.accentSoft,
                    borderColor: palette.accent,
                  },
                ]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Ionicons
                  name={t.icon}
                  size={13}
                  color={active ? palette.accent : palette.textMuted}
                />
                <Text
                  style={[
                    styles.tabLabel,
                    { color: active ? palette.accent : palette.textMuted },
                  ]}
                  numberOfLines={1}
                >
                  {t.id === 'notes' ? 'Notes' : t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={onToggleCollapse}
          hitSlop={6}
          style={[styles.collapseBtn, { borderColor: palette.border }]}
          accessibilityRole="button"
          accessibilityLabel="Collapse studio side panel"
          testID="studio-panel-collapse"
        >
          <Ionicons name="chevron-forward" size={15} color={palette.textSecondary} />
        </Pressable>
      </View>

      {/* Active Pane Content */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 20) },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {activeTab === 'practice' ? practiceSlot : null}
        {activeTab === 'fretboard' ? fretboardSlot : null}
        {activeTab === 'notes' ? (notesAndOstSlot ?? null) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  collapsedRail: {
    width: 34,
    borderLeftWidth: 1,
    alignItems: 'center',
    paddingTop: 10,
  },
  reopenBtn: {
    width: 26,
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panel: {
    borderLeftWidth: 1,
    height: '100%',
  },
  tabHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderBottomWidth: 1,
  },
  tabRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 3,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabLabel: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  collapseBtn: {
    width: 26,
    height: 28,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 10,
    gap: 10,
  },
});
