import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getDifficultyLabel, isGuitarProFormat } from '@vgtab/shared';
import { AsciiTabReader } from '@/components/AsciiTabReader';
import { GuitarProViewer } from '@/components/GuitarProViewer';
import { useLibrary } from '@/context/LibraryContext';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { fetchTabDetail, getLocalFixtureBinary } from '@/lib/api';
import {
  getConsoleBadgeStyle,
  getDifficultyBadgeStyle,
} from '@/theme/tokens';

function safeDecodeParam(value: string | undefined): string {
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default function TabReaderScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const decodedId = safeDecodeParam(params.id);
  const { isFavorite, toggleFavorite, getOfflineTab, getOfflineBinary } = useLibrary();
  const { palette, isDarkMode } = useReaderPrefs();

  const offlineTab = decodedId ? getOfflineTab(decodedId) : null;
  const [localBinary, setLocalBinary] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['tab-detail', decodedId],
    queryFn: () => fetchTabDetail(decodedId),
    enabled:
      Boolean(decodedId) &&
      !offlineTab?.rawContent &&
      !offlineTab?.fileUrl &&
      !decodedId.startsWith('import:'),
  });

  const tab = offlineTab ?? data?.tab ?? null;

  useEffect(() => {
    let active = true;
    setLocalBinary(null);
    if (tab && isGuitarProFormat(tab.format)) {
      const embedded = getLocalFixtureBinary(tab.id);
      if (embedded) {
        setLocalBinary(embedded);
        return;
      }
      getOfflineBinary(tab.id).then((b64) => {
        if (active && b64) setLocalBinary(b64);
      });
    }
    return () => {
      active = false;
    };
  }, [tab?.id, tab?.format, getOfflineBinary]);

  const favored = tab ? isFavorite(tab.id) : false;

  const headerInfo = tab ? (
    <View
      style={[
        styles.metaCard,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <View style={styles.badgeRow}>
        <View
          style={[
            styles.consoleBadge,
            {
              backgroundColor: getConsoleBadgeStyle(tab.console).bg,
              borderColor: getConsoleBadgeStyle(tab.console).border,
            },
          ]}
        >
          <Text
            style={[
              styles.consoleText,
              { color: getConsoleBadgeStyle(tab.console).fg },
            ]}
          >
            {tab.console}
          </Text>
        </View>
        <Text style={[styles.tuningText, { color: palette.textMuted }]}>
          {tab.tuning}
        </Text>
      </View>

      <Text style={[styles.songTitle, { color: palette.text }]}>{tab.songTitle}</Text>
      <Text style={[styles.gameTitle, { color: palette.accent }]}>{tab.game}</Text>

      {tab.difficulty !== null || tab.qualityRating !== null ? (
        <View style={styles.ratingsRow}>
          {tab.difficulty !== null && tab.difficulty !== undefined ? (
            <View
              style={[
                styles.ratingPill,
                {
                  backgroundColor: getDifficultyBadgeStyle(tab.difficulty).bg,
                  borderColor: getDifficultyBadgeStyle(tab.difficulty).border,
                  borderStyle: tab.difficultyEstimated ? 'dashed' : 'solid',
                },
              ]}
            >
              <Text
                style={[
                  styles.ratingText,
                  { color: getDifficultyBadgeStyle(tab.difficulty).fg },
                ]}
              >
                {tab.difficultyEstimated ? 'Est. Difficulty: ~' : 'Difficulty: '}
                {tab.difficulty.toFixed(1)} ({getDifficultyLabel(tab.difficulty)})
              </Text>
            </View>
          ) : null}

          {tab.qualityRating !== null && tab.qualityRating !== undefined ? (
            <View style={styles.qualityPill}>
              <Ionicons name="star" size={12} color={palette.warning} />
              <Text style={[styles.qualityText, { color: palette.qualityText }]}>
                {tab.qualityRating.toFixed(1)} / 5 Quality
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.attributionRow}>
        <Text style={[styles.authorText, { color: palette.textSecondary }]}>
          By {tab.author}
        </Text>

        {tab.sourceUrl && /^https?:\/\//i.test(tab.sourceUrl) ? (
          <Pressable
            onPress={() => Linking.openURL(tab.sourceUrl).catch(() => undefined)}
            style={styles.sourceLink}
          >
            <Text style={[styles.sourceLinkText, { color: palette.accent }]}>
              {tab.source}
            </Text>
            <Ionicons name="open-outline" size={12} color={palette.accent} />
          </Pressable>
        ) : (
          <Text style={[styles.authorText, { color: palette.textMuted }]}>
            {tab.source}
          </Text>
        )}
      </View>
    </View>
  ) : null;

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      <Stack.Screen
        options={{
          title: tab?.songTitle ?? 'Tab Reader',
          headerStyle: { backgroundColor: palette.headerBg },
          headerTintColor: palette.text,
          headerRight: () =>
            tab ? (
              <Pressable
                onPress={() => toggleFavorite(tab)}
                hitSlop={10}
                style={{ paddingRight: 6 }}
                accessibilityLabel={favored ? 'Remove from favorites' : 'Save to favorites'}
                testID="reader-favorite-toggle"
              >
                <Ionicons
                  name={favored ? 'heart' : 'heart-outline'}
                  size={22}
                  color={favored ? palette.heart : palette.textSecondary}
                />
              </Pressable>
            ) : null,
        }}
      />

      {!tab && isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={[styles.stateText, { color: palette.textMuted }]}>
            Loading tab…
          </Text>
        </View>
      ) : !tab || error ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={30} color={palette.warning} />
          <Text style={[styles.errorTitle, { color: palette.text }]}>
            Could not load this tab
          </Text>
          <Text style={[styles.stateText, { color: palette.textMuted }]}>
            {error instanceof Error ? error.message : 'Tab unavailable offline.'}
          </Text>
        </View>
      ) : isGuitarProFormat(tab.format) ? (
        <View style={{ flex: 1 }}>
          <View style={styles.gpHeaderPad}>{headerInfo}</View>
          <GuitarProViewer
            fileUrl={tab.fileUrl}
            base64Data={localBinary}
            title={tab.songTitle}
            isDarkMode={isDarkMode}
          />
        </View>
      ) : (
        <AsciiTabReader
          rawContent={tab.rawContent ?? 'No ASCII tablature content available.'}
          title={tab.songTitle}
          tuningHint={tab.tuning}
          headerSlot={headerInfo}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  gpHeaderPad: {
    paddingHorizontal: 12,
    paddingTop: 10,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  metaCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 5,
    marginBottom: 10,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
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
  tuningText: {
    fontSize: 11,
    fontWeight: '500',
    flexShrink: 1,
  },
  songTitle: {
    fontSize: 19,
    fontWeight: '800',
    marginTop: 2,
  },
  gameTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  ratingsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  ratingPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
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
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(251, 191, 36, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.3)',
  },
  qualityText: {
    fontSize: 11,
    fontWeight: '700',
  },
  attributionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  authorText: {
    fontSize: 12,
    fontWeight: '500',
  },
  sourceLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sourceLinkText: {
    fontSize: 12,
    fontWeight: '600',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  stateText: {
    fontSize: 13,
    textAlign: 'center',
  },
});
