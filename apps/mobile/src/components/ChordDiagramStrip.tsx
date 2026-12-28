import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { lookupChordVoicing, type ChordVoicing } from '@vgtab/shared';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';

const DIAGRAM_FRETS = 4;
const STRING_GAP = 12;
const FRET_HEIGHT = 14;
const GRID_WIDTH = STRING_GAP * 5;
const GRID_HEIGHT = FRET_HEIGHT * DIAGRAM_FRETS;

interface ChordDiagramCardProps {
  symbol: string;
  voicing: ChordVoicing;
  isLeftHanded: boolean;
}

function ChordDiagramCard({ symbol, voicing, isLeftHanded }: ChordDiagramCardProps) {
  const { palette } = useReaderPrefs();

  // Left-handed mirrors low-E..high-e to high-e..low-E left-to-right
  const frets = isLeftHanded ? [...voicing.frets].reverse() : voicing.frets;
  const maxRel = Math.max(
    DIAGRAM_FRETS,
    ...voicing.frets
      .filter((f): f is number => f !== null && f > 0)
      .map((f) => f - voicing.baseFret + 1),
  );
  const rows = Math.min(5, maxRel);
  const height = rows * FRET_HEIGHT;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <Text style={[styles.chordName, { color: palette.text }]}>{symbol}</Text>

      {/* Open / Mute row above the nut */}
      <View style={styles.markerRow}>
        {frets.map((f, i) => (
          <View key={i} style={styles.markerSlot}>
            {f === null ? (
              <Text style={[styles.markerText, { color: palette.textMuted }]}>×</Text>
            ) : f === 0 ? (
              <View style={[styles.openCircle, { borderColor: palette.textSecondary }]} />
            ) : (
              <Text style={styles.markerText}> </Text>
            )}
          </View>
        ))}
      </View>

      {/* Grid */}
      <View style={styles.gridOuter}>
        {voicing.baseFret > 1 ? (
          <Text style={[styles.baseFretText, { color: palette.textMuted }]}>
            {voicing.baseFret}fr
          </Text>
        ) : null}
        <View style={[styles.grid, { width: GRID_WIDTH, height }]}>
          {/* Top nut or regular fret bar */}
          <View
            style={[
              styles.nutLine,
              {
                height: voicing.baseFret === 1 ? 3 : 1,
                backgroundColor: voicing.baseFret === 1 ? palette.textSecondary : palette.border,
              },
            ]}
          />
          {/* Horizontal fret lines */}
          {Array.from({ length: rows }, (_, r) => (
            <View
              key={`h-${r}`}
              style={[
                styles.fretLine,
                {
                  top: (r + 1) * FRET_HEIGHT,
                  backgroundColor: palette.border,
                },
              ]}
            />
          ))}
          {/* Vertical string lines */}
          {Array.from({ length: 6 }, (_, s) => (
            <View
              key={`v-${s}`}
              style={[
                styles.stringLine,
                {
                  left: s * STRING_GAP,
                  height,
                  backgroundColor: palette.textMuted,
                },
              ]}
            />
          ))}

          {/* Optional barre bars */}
          {(voicing.barres ?? []).map((barreFret) => {
            const relRow = barreFret - voicing.baseFret;
            if (relRow < 0 || relRow >= rows) return null;
            const matchingIndices = frets
              .map((f, idx) => (f === barreFret ? idx : -1))
              .filter((idx) => idx >= 0);
            if (matchingIndices.length < 2) return null;
            const leftIdx = Math.min(...matchingIndices);
            const rightIdx = Math.max(...matchingIndices);
            return (
              <View
                key={`b-${barreFret}`}
                style={[
                  styles.barre,
                  {
                    top: relRow * FRET_HEIGHT + FRET_HEIGHT / 2 - 4,
                    left: leftIdx * STRING_GAP - 4,
                    width: (rightIdx - leftIdx) * STRING_GAP + 8,
                    backgroundColor: palette.accent,
                  },
                ]}
              />
            );
          })}

          {/* Finger dots */}
          {frets.map((f, sIdx) => {
            if (f === null || f <= 0) return null;
            const relRow = f - voicing.baseFret;
            if (relRow < 0 || relRow >= rows) return null;
            return (
              <View
                key={`d-${sIdx}`}
                style={[
                  styles.dot,
                  {
                    left: sIdx * STRING_GAP - 4.5,
                    top: relRow * FRET_HEIGHT + FRET_HEIGHT / 2 - 4.5,
                    backgroundColor: palette.accent,
                  },
                ]}
              />
            );
          })}
        </View>
      </View>
    </View>
  );
}

interface ChordDiagramStripProps {
  chords: string[];
  isLeftHanded: boolean;
  defaultExpanded?: boolean;
  compact?: boolean;
}

/**
 * Collapsible horizontal chord diagram strip shown below `headerSlot` in `AsciiTabReader`
 * (or inside the `Fretboard` tab of `ReaderStudioPanel` on wide/foldable layouts).
 */
export function ChordDiagramStrip({
  chords,
  isLeftHanded,
  defaultExpanded = true,
  compact = false,
}: ChordDiagramStripProps) {
  const { palette } = useReaderPrefs();
  const [expanded, setExpanded] = useState(defaultExpanded);

  const items = useMemo(() => {
    const out: Array<{ symbol: string; voicing: ChordVoicing }> = [];
    for (const symbol of chords) {
      const voicing = lookupChordVoicing(symbol);
      if (voicing) out.push({ symbol, voicing });
    }
    return out;
  }, [chords]);

  if (items.length === 0) return null;

  return (
    <View
      style={[
        styles.wrap,
        compact && styles.wrapCompact,
        { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
      ]}
      testID="chord-diagram-strip"
    >
      <Pressable
        onPress={() => setExpanded((v) => !v)}
        style={styles.header}
        accessibilityRole="button"
        accessibilityLabel={expanded ? 'Collapse chord diagrams' : 'Expand chord diagrams'}
      >
        <View style={styles.headerLeft}>
          <Ionicons name="grid-outline" size={14} color={palette.accent} />
          <Text style={[styles.headerTitle, { color: palette.text }]}>
            Chords ({items.length})
          </Text>
          {isLeftHanded ? (
            <Text style={[styles.lhTag, { color: palette.accentAlt }]}>LH</Text>
          ) : null}
        </View>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={palette.textMuted}
        />
      </Pressable>

      {expanded ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.strip}
        >
          {items.map(({ symbol, voicing }) => (
            <ChordDiagramCard
              key={symbol}
              symbol={symbol}
              voicing={voicing}
              isLeftHanded={isLeftHanded}
            />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
    gap: 8,
  },
  wrapCompact: {
    marginBottom: 0,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTitle: {
    fontSize: 12,
    fontWeight: '800',
  },
  lhTag: {
    fontSize: 10,
    fontWeight: '800',
  },
  strip: {
    flexDirection: 'row',
    gap: 8,
    paddingBottom: 2,
  },
  card: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: 'center',
    gap: 2,
    minWidth: 88,
  },
  chordName: {
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 2,
  },
  markerRow: {
    flexDirection: 'row',
    width: GRID_WIDTH + 10,
    justifyContent: 'space-between',
    paddingHorizontal: 1,
    height: 12,
    alignItems: 'center',
  },
  markerSlot: {
    width: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerText: {
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 11,
  },
  openCircle: {
    width: 7,
    height: 7,
    borderRadius: 999,
    borderWidth: 1.4,
  },
  gridOuter: {
    position: 'relative',
    paddingHorizontal: 5,
    paddingBottom: 3,
    minHeight: GRID_HEIGHT + 3,
  },
  baseFretText: {
    position: 'absolute',
    left: -13,
    top: 2,
    fontSize: 8.5,
    fontWeight: '700',
  },
  grid: {
    position: 'relative',
  },
  nutLine: {
    position: 'absolute',
    top: 0,
    left: -0.5,
    right: -0.5,
    borderRadius: 1,
  },
  fretLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
  },
  stringLine: {
    position: 'absolute',
    top: 0,
    width: 1,
    opacity: 0.65,
  },
  barre: {
    position: 'absolute',
    height: 8,
    borderRadius: 999,
    zIndex: 2,
  },
  dot: {
    position: 'absolute',
    width: 9,
    height: 9,
    borderRadius: 999,
    zIndex: 3,
  },
});
