import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { SongGroup, TabSummary } from '@vgtab/shared';
import { darkPalette } from '@/theme/tokens';
import { TabCard } from './TabCard';

interface SongGroupCardProps {
  group: SongGroup;
  isFavorite: (id: string) => boolean;
  activeRatingId?: string | null;
  onPressTab: (tab: TabSummary) => void;
  onToggleFavorite: (tab: TabSummary) => void;
}

/**
 * Renders a normal `TabCard` for single-version songs, or a collapsible
 * stacked-card summary when multiple arrangements share the same game + song.
 */
export function SongGroupCard({
  group,
  isFavorite,
  activeRatingId,
  onPressTab,
  onToggleFavorite,
}: SongGroupCardProps) {
  const [expanded, setExpanded] = useState(false);

  if (group.versions.length <= 1) {
    const tab = group.primary;
    return (
      <TabCard
        tab={tab}
        isFavorite={isFavorite(tab.id)}
        isRating={activeRatingId === tab.id}
        onPress={() => onPressTab(tab)}
        onToggleFavorite={() => onToggleFavorite(tab)}
      />
    );
  }

  const fmtLabel = group.formats.map((f) => f.toUpperCase()).join(' · ');
  const diffLabel =
    group.minDifficulty !== null && group.maxDifficulty !== null
      ? Math.abs(group.maxDifficulty - group.minDifficulty) < 0.05
        ? group.minDifficulty.toFixed(1)
        : `${group.minDifficulty.toFixed(1)}–${group.maxDifficulty.toFixed(1)}`
      : null;

  return (
    <View style={styles.stackWrap}>
      <Pressable
        onPress={() => setExpanded((v) => !v)}
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${group.primary.songTitle}, ${group.versions.length} arrangements`}
      >
        <View style={styles.topRow}>
          <View style={styles.groupBadge}>
            <Ionicons name="layers-outline" size={12} color={darkPalette.accent} />
            <Text style={styles.groupBadgeText}>
              {group.versions.length} arrangements
            </Text>
          </View>
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={darkPalette.textMuted}
          />
        </View>

        <Text style={styles.songTitle} numberOfLines={2}>
          {group.primary.songTitle}
        </Text>
        <Text style={styles.gameTitle} numberOfLines={1}>
          {group.primary.game}
        </Text>

        <Text style={styles.metaText} numberOfLines={1}>
          {fmtLabel}
          {diffLabel ? ` • Diff ${diffLabel}` : ''}
          {group.bestQuality !== null ? ` • ★ ${group.bestQuality.toFixed(1)}` : ''}
        </Text>
      </Pressable>

      {expanded ? (
        <View style={styles.versionsList}>
          {group.versions.map((ver) => (
            <TabCard
              key={ver.id}
              tab={ver}
              isFavorite={isFavorite(ver.id)}
              isRating={activeRatingId === ver.id}
              onPress={() => onPressTab(ver)}
              onToggleFavorite={() => onToggleFavorite(ver)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stackWrap: {
    gap: 6,
  },
  card: {
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderLeftWidth: 3,
    borderLeftColor: darkPalette.accent,
    borderRadius: 14,
    padding: 14,
    gap: 5,
  },
  pressed: {
    backgroundColor: darkPalette.surfaceElevated,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  groupBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: darkPalette.accentSoft,
    borderWidth: 1,
    borderColor: darkPalette.accent,
  },
  groupBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: darkPalette.accent,
  },
  songTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: darkPalette.text,
  },
  gameTitle: {
    fontSize: 13,
    fontWeight: '500',
    color: darkPalette.accent,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '600',
    color: darkPalette.textMuted,
  },
  versionsList: {
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: darkPalette.border,
    gap: 8,
  },
});
