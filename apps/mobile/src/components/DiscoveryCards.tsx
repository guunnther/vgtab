import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  COMPOSER_CATALOG,
  CONSOLE_CATALOG,
  GENRE_CATALOG,
  SERIES_CATALOG,
  type ConsoleSummary,
} from '@vgtab/shared';
import { darkPalette } from '@/theme/tokens';

interface SystemsGridProps {
  consoles: ConsoleSummary[];
  numColumns: number;
  onSelectConsole: (name: string) => void;
}

export function SystemsGrid({
  consoles,
  numColumns,
  onSelectConsole,
}: SystemsGridProps) {
  const countMap = new Map<string, number>();
  for (const c of consoles) countMap.set(c.name.toLowerCase(), c.count);

  const cardWidth =
    numColumns >= 4 ? '23.5%' : numColumns === 3 ? '31.5%' : '48%';

  return (
    <ScrollView
      contentContainerStyle={styles.gridWrap}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.sectionHint}>
        All systems shown — tap any console to browse cached or live tabs.
      </Text>
      <View style={styles.grid}>
        {CONSOLE_CATALOG.map((def) => {
          const count = countMap.get(def.name.toLowerCase()) ?? 0;
          return (
            <Pressable
              key={def.name}
              onPress={() => onSelectConsole(def.name)}
              style={({ pressed }) => [
                styles.systemCard,
                { width: cardWidth, borderLeftColor: def.accentColor },
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.cardTopRow}>
                <View
                  style={[
                    styles.systemPill,
                    { backgroundColor: `${def.accentColor}22`, borderColor: `${def.accentColor}66` },
                  ]}
                >
                  <Text style={[styles.systemPillText, { color: def.accentColor }]}>
                    {def.shortLabel}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={15}
                  color={darkPalette.textMuted}
                />
              </View>
              <Text style={styles.cardTitle} numberOfLines={1}>
                {def.name}
              </Text>
              <Text style={styles.cardMeta}>
                {count > 0 ? `${count} cached` : 'Tap to load live'}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

interface SeriesGridProps {
  numColumns: number;
  seriesCounts: Record<string, number>;
  onSelectSeries: (seriesId: string) => void;
}

export function SeriesGrid({
  numColumns,
  seriesCounts,
  onSelectSeries,
}: SeriesGridProps) {
  const cardWidth =
    numColumns >= 4 ? '23.5%' : numColumns === 3 ? '31.5%' : '48%';

  return (
    <ScrollView
      contentContainerStyle={styles.gridWrap}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.sectionHint}>
        Jump straight into classic game franchises.
      </Text>
      <View style={styles.grid}>
        {SERIES_CATALOG.map((series) => {
          const count = seriesCounts[series.id] ?? 0;
          return (
            <Pressable
              key={series.id}
              onPress={() => onSelectSeries(series.id)}
              style={({ pressed }) => [
                styles.seriesCard,
                { width: cardWidth },
                pressed && styles.pressed,
              ]}
            >
              <View
                style={[styles.accentStripe, { backgroundColor: series.accentColor }]}
              />
              <View style={styles.seriesBody}>
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {series.shortLabel}
                </Text>
                <Text style={styles.cardMeta} numberOfLines={1}>
                  {count > 0 ? `${count} cached tabs` : 'Browse live'}
                </Text>
              </View>
              <Ionicons
                name="musical-note-outline"
                size={16}
                color={series.accentColor}
              />
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

interface GenresGridProps {
  numColumns: number;
  genreCounts: Record<string, number>;
  onSelectGenre: (genreId: string) => void;
}

export function GenresGrid({
  numColumns,
  genreCounts,
  onSelectGenre,
}: GenresGridProps) {
  const cardWidth = numColumns >= 3 ? '31.5%' : '48%';

  return (
    <ScrollView
      contentContainerStyle={styles.gridWrap}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.sectionHint}>
        Explore soundtracks by genre and vibe.
      </Text>
      <View style={styles.grid}>
        {GENRE_CATALOG.map((genre) => {
          const count = genreCounts[genre.id] ?? 0;
          return (
            <Pressable
              key={genre.id}
              onPress={() => onSelectGenre(genre.id)}
              style={({ pressed }) => [
                styles.genreCard,
                {
                  width: cardWidth,
                  backgroundColor: `${genre.accentColor}1C`,
                  borderColor: `${genre.accentColor}55`,
                },
                pressed && styles.pressed,
              ]}
            >
              <View
                style={[
                  styles.genreIconCircle,
                  { backgroundColor: `${genre.accentColor}2A` },
                ]}
              >
                <Ionicons
                  name={genre.icon as keyof typeof Ionicons.glyphMap}
                  size={20}
                  color={genre.accentColor}
                />
              </View>
              <Text style={styles.genreTitle} numberOfLines={1}>
                {genre.name}
              </Text>
              <Text style={styles.genreDesc} numberOfLines={2}>
                {genre.description}
              </Text>
              <Text style={[styles.genreCount, { color: genre.accentColor }]}>
                {count > 0 ? `${count} cached` : 'Explore'}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

interface ComposersGridProps {
  numColumns: number;
  composerCounts: Record<string, number>;
  onSelectComposer: (composerId: string) => void;
}

export function ComposersGrid({
  numColumns,
  composerCounts,
  onSelectComposer,
}: ComposersGridProps) {
  const cardWidth =
    numColumns >= 4 ? '23.5%' : numColumns === 3 ? '31.5%' : '48%';

  return (
    <ScrollView
      contentContainerStyle={styles.gridWrap}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.sectionHint}>
        Browse arrangements by iconic video game composers.
      </Text>
      <View style={styles.grid}>
        {COMPOSER_CATALOG.map((comp) => {
          const count = composerCounts[comp.id] ?? 0;
          return (
            <Pressable
              key={comp.id}
              onPress={() => onSelectComposer(comp.id)}
              style={({ pressed }) => [
                styles.seriesCard,
                { width: cardWidth },
                pressed && styles.pressed,
              ]}
            >
              <View
                style={[styles.accentStripe, { backgroundColor: comp.accentColor }]}
              />
              <View style={styles.seriesBody}>
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {comp.name}
                </Text>
                <Text style={styles.cardMeta} numberOfLines={1}>
                  {count > 0 ? `${count} cached tabs` : 'Browse'}
                </Text>
              </View>
              <Ionicons
                name="person-outline"
                size={15}
                color={comp.accentColor}
              />
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  gridWrap: {
    paddingBottom: 28,
    gap: 10,
  },
  sectionHint: {
    fontSize: 12,
    color: darkPalette.textMuted,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  pressed: {
    opacity: 0.78,
  },
  systemCard: {
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderLeftWidth: 3,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  systemPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  systemPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: darkPalette.text,
  },
  cardMeta: {
    fontSize: 11,
    color: darkPalette.textMuted,
    fontWeight: '600',
  },
  seriesCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 12,
    padding: 12,
    gap: 10,
    overflow: 'hidden',
  },
  accentStripe: {
    width: 4,
    height: '100%',
    minHeight: 34,
    borderRadius: 2,
  },
  seriesBody: {
    flex: 1,
    gap: 2,
  },
  genreCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 6,
    minHeight: 132,
  },
  genreIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  genreTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: darkPalette.text,
    marginTop: 2,
  },
  genreDesc: {
    fontSize: 11,
    lineHeight: 15,
    color: darkPalette.textSecondary,
    flex: 1,
  },
  genreCount: {
    fontSize: 11,
    fontWeight: '800',
  },
});
