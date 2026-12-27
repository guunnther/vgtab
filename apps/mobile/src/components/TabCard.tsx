import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  getDifficultyLabel,
  isGuitarProFormat,
  type TabSummary,
  type UnifiedTab,
} from '@vgtab/shared';
import { darkPalette, getConsoleBadgeStyle, getDifficultyBadgeStyle } from '@/theme/tokens';

interface TabCardProps {
  tab: UnifiedTab | TabSummary;
  isFavorite: boolean;
  onPress: () => void;
  onToggleFavorite: () => void;
  onDelete?: () => void;
  offlineBadge?: boolean;
  isRating?: boolean;
}

export function TabCard({
  tab,
  isFavorite,
  onPress,
  onToggleFavorite,
  onDelete,
  offlineBadge,
  isRating,
}: TabCardProps) {
  const consoleStyle = getConsoleBadgeStyle(tab.console);
  const diffStyle = getDifficultyBadgeStyle(tab.difficulty);
  const isGp = isGuitarProFormat(tab.format);
  const hasDifficulty = tab.difficulty !== null && tab.difficulty !== undefined;
  const hasQuality = tab.qualityRating !== null && tab.qualityRating !== undefined;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      accessibilityRole="button"
      accessibilityLabel={`${tab.songTitle} from ${tab.game}`}
    >
      <View style={styles.topRow}>
        <View style={styles.badgeRow}>
          <View
            style={[
              styles.consoleBadge,
              { backgroundColor: consoleStyle.bg, borderColor: consoleStyle.border },
            ]}
          >
            <Text style={[styles.consoleText, { color: consoleStyle.fg }]}>
              {tab.console}
            </Text>
          </View>

          <View style={[styles.formatBadge, isGp && styles.formatBadgeGp]}>
            <Text style={[styles.formatText, isGp && styles.formatTextGp]}>
              {isGp ? tab.format.toUpperCase() : 'ASCII'}
            </Text>
          </View>

          {offlineBadge ? (
            <View style={styles.offlineBadge}>
              <Ionicons name="cloud-done-outline" size={11} color={darkPalette.accentAlt} />
              <Text style={styles.offlineText}>Offline</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.actions}>
          {onDelete ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              hitSlop={10}
              style={styles.iconButton}
              accessibilityLabel={`Delete ${tab.songTitle}`}
            >
              <Ionicons name="trash-outline" size={18} color={darkPalette.danger} />
            </Pressable>
          ) : null}

          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onToggleFavorite();
            }}
            hitSlop={10}
            style={styles.iconButton}
            accessibilityLabel={isFavorite ? 'Remove from favorites' : 'Save to favorites'}
          >
            <Ionicons
              name={isFavorite ? 'heart' : 'heart-outline'}
              size={20}
              color={isFavorite ? darkPalette.heart : darkPalette.textMuted}
            />
          </Pressable>
        </View>
      </View>

      <Text style={styles.songTitle} numberOfLines={2}>
        {tab.songTitle}
      </Text>
      <Text style={styles.gameTitle} numberOfLines={1}>
        {tab.game}
      </Text>

      <View style={styles.metaRow}>
        <Text style={styles.metaText} numberOfLines={1}>
          {tab.author}
        </Text>
        <Text style={styles.dot}>•</Text>
        <Text style={styles.sourceText} numberOfLines={1}>
          {tab.source}
        </Text>
      </View>

      {hasDifficulty || hasQuality || isRating ? (
        <View style={styles.ratingsRow}>
          {hasDifficulty ? (
            <View
              style={[
                styles.ratingPill,
                {
                  backgroundColor: diffStyle.bg,
                  borderColor: diffStyle.border,
                  borderStyle: tab.difficultyEstimated ? 'dashed' : 'solid',
                },
              ]}
            >
              <Text style={[styles.ratingText, { color: diffStyle.fg }]}>
                {tab.difficultyEstimated ? '~' : ''}
                {tab.difficulty!.toFixed(1)}{' '}
                {getDifficultyLabel(tab.difficulty)}
                {tab.difficultyEstimated ? ' (Est.)' : ''}
              </Text>
            </View>
          ) : isRating ? (
            <View style={styles.estimatingPill}>
              <Text style={styles.estimatingText}>Estimating…</Text>
            </View>
          ) : null}

          {hasQuality ? (
            <View style={styles.qualityPill}>
              <Ionicons name="star" size={11} color="#FBBF24" />
              <Text style={styles.qualityText}>{tab.qualityRating!.toFixed(1)}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  cardPressed: {
    backgroundColor: darkPalette.surfaceElevated,
    borderColor: darkPalette.accent,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
  },
  consoleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  consoleText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  formatBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(168, 148, 122, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(168, 148, 122, 0.28)',
  },
  formatBadgeGp: {
    backgroundColor: darkPalette.accentAltSoft,
    borderColor: 'rgba(52, 211, 153, 0.35)',
  },
  formatText: {
    fontSize: 10,
    fontWeight: '700',
    color: darkPalette.textSecondary,
    letterSpacing: 0.5,
  },
  formatTextGp: {
    color: darkPalette.accentAlt,
  },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: darkPalette.accentAltSoft,
  },
  offlineText: {
    fontSize: 10,
    fontWeight: '600',
    color: darkPalette.accentAlt,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconButton: {
    padding: 4,
  },
  songTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: darkPalette.text,
    marginTop: 2,
  },
  gameTitle: {
    fontSize: 13,
    color: darkPalette.accent,
    fontWeight: '500',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  metaText: {
    fontSize: 12,
    color: darkPalette.textMuted,
    flexShrink: 1,
  },
  dot: {
    fontSize: 12,
    color: darkPalette.border,
  },
  sourceText: {
    fontSize: 12,
    color: darkPalette.textMuted,
    flexShrink: 1,
  },
  ratingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  ratingPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  ratingText: {
    fontSize: 11,
    fontWeight: '700',
  },
  qualityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(251, 191, 36, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.3)',
  },
  qualityText: {
    fontSize: 11,
    fontWeight: '700',
    color: darkPalette.qualityText,
  },
  estimatingPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: darkPalette.border,
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
  },
  estimatingText: {
    fontSize: 11,
    fontWeight: '600',
    color: darkPalette.textMuted,
  },
});
