import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  CONSOLE_CATALOG,
  GENRE_CATALOG,
  SERIES_CATALOG,
  getGenreById,
  getSeriesById,
  matchesGenre,
  matchesSeries,
  sortTabs,
  type DifficultyTier,
  type TabSortOption,
  type TabsSearchResponse,
} from '@vgtab/shared';
import {
  GenresGrid,
  SeriesGrid,
  SystemsGrid,
} from '@/components/DiscoveryCards';
import { FilterSheetModal } from '@/components/FilterSheetModal';
import { TabCard } from '@/components/TabCard';
import { useLibrary } from '@/context/LibraryContext';
import {
  clearCacheAndResync,
  fetchConsoles,
  fetchSyncStatus,
  fetchTabs,
  getApiBaseUrl,
  isStandaloneMode,
  loadSavedApiBaseUrl,
  setApiBaseUrl,
  triggerSync,
} from '@/lib/api';
import {
  clearAttemptedRatingsCache,
  runRatingQueue,
  type RatingQueueProgress,
} from '@/lib/ratingQueue';
import { darkPalette } from '@/theme/tokens';

const APP_ICON_ASSET = require('../../../assets/icon.png');

type BrowseViewMode = 'all' | 'series' | 'systems' | 'genres';

const VIEW_TABS: Array<{ id: BrowseViewMode; label: string }> = [
  { id: 'all', label: 'All Tabs' },
  { id: 'series', label: 'Series' },
  { id: 'systems', label: 'Systems' },
  { id: 'genres', label: 'Genres' },
];

const SORT_LABELS: Record<string, TabSortOption> = {
  Default: 'default',
  'Easy → Hard': 'difficulty_asc',
  'Hard → Easy': 'difficulty_desc',
  'Top Rated': 'quality_desc',
};

export default function BrowseScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { isFavorite, toggleFavorite } = useLibrary();

  const [viewMode, setViewMode] = useState<BrowseViewMode>('all');
  const [queryInput, setQueryInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedConsole, setSelectedConsole] = useState('All');
  const [selectedFormat, setSelectedFormat] = useState('All');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyTier>('All');
  const [selectedSortLabel, setSelectedSortLabel] = useState<string>('Default');
  const [selectedSeriesId, setSelectedSeriesId] = useState<string | null>(null);
  const [selectedGenreId, setSelectedGenreId] = useState<string | null>(null);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [serverUrlDraft, setServerUrlDraft] = useState(getApiBaseUrl());
  const [apiReady, setApiReady] = useState(false);
  const [ratingProgress, setRatingProgress] = useState<RatingQueueProgress>({
    active: false,
    done: 0,
    total: 0,
    currentId: null,
  });

  useEffect(() => {
    loadSavedApiBaseUrl()
      .then((url) => setServerUrlDraft(url))
      .finally(() => setApiReady(true));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(queryInput), 280);
    return () => clearTimeout(timer);
  }, [queryInput]);

  // Typing a search query automatically switches to the results list
  useEffect(() => {
    if (debouncedQuery.trim() && viewMode !== 'all') {
      setViewMode('all');
    }
  }, [debouncedQuery, viewMode]);

  useEffect(() => {
    setVisibleLimit(60);
  }, [
    debouncedQuery,
    selectedConsole,
    selectedFormat,
    selectedDifficulty,
    selectedSortLabel,
    selectedSeriesId,
    selectedGenreId,
  ]);

  const selectedSort = SORT_LABELS[selectedSortLabel] ?? 'default';

  const { data: syncStatus, refetch: refetchSync } = useQuery({
    queryKey: ['sync-status'],
    queryFn: fetchSyncStatus,
    enabled: apiReady,
    refetchInterval: (query) =>
      query.state.data?.state === 'syncing' ? 2000 : false,
  });

  const { data: consolesData } = useQuery({
    queryKey: ['consoles', syncStatus?.totalIndexed ?? 0],
    queryFn: fetchConsoles,
    enabled: apiReady,
  });

  const prevTotalRef = useRef<number>(0);
  useEffect(() => {
    if (!syncStatus) return;
    if (syncStatus.totalIndexed > prevTotalRef.current) {
      prevTotalRef.current = syncStatus.totalIndexed;
      queryClient.invalidateQueries({ queryKey: ['tabs'] });
      queryClient.invalidateQueries({ queryKey: ['consoles'] });
    }
  }, [syncStatus, queryClient]);

  // Lightweight unfiltered sample for instant Series / Genre cached counts
  const { data: summaryCatalog } = useQuery({
    queryKey: ['tabs-count-sample', syncStatus?.totalIndexed ?? 0],
    queryFn: () => fetchTabs({ limit: 200 }),
    enabled: apiReady && (viewMode === 'series' || viewMode === 'genres'),
  });

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: [
      'tabs',
      debouncedQuery,
      selectedConsole,
      selectedFormat,
      selectedDifficulty,
      selectedSort,
      selectedSeriesId,
      selectedGenreId,
      visibleLimit,
    ],
    enabled: apiReady,
    queryFn: () =>
      fetchTabs({
        q: debouncedQuery,
        console: selectedConsole,
        format: selectedFormat,
        series: selectedSeriesId ?? undefined,
        genre: selectedGenreId ?? undefined,
        difficulty: selectedDifficulty,
        sort: selectedSort,
        limit: visibleLimit,
      }),
  });

  // Polite background rating queue: when searching or sorting by difficulty,
  // fetch & estimate up to 15 unrated visible ASCII tabs (<= 1 req/sec, cached forever)
  // so every search result gets a real sortable difficulty rating automatically!
  const shouldAutoRate =
    viewMode === 'all' &&
    (Boolean(debouncedQuery.trim()) ||
      selectedSort === 'difficulty_asc' ||
      selectedSort === 'difficulty_desc' ||
      Boolean(selectedSeriesId) ||
      Boolean(selectedGenreId) ||
      selectedConsole !== 'All');
  const ratingKey = `${debouncedQuery}|${selectedConsole}|${selectedSeriesId ?? ''}|${selectedGenreId ?? ''}|${selectedSort}`;
  const tabsRef = useRef(data?.tabs ?? []);
  tabsRef.current = data?.tabs ?? [];
  const dataCount = data?.tabs?.length ?? 0;

  useEffect(() => {
    if (!apiReady || !shouldAutoRate || dataCount === 0) {
      setRatingProgress({ active: false, done: 0, total: 0, currentId: null });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      void runRatingQueue(tabsRef.current, {
        signal: controller.signal,
        onProgress: setRatingProgress,
        onTabRated: (ratedTab) => {
          // Patch React Query cache in-place so zero redundant search HTTP requests fire!
          queryClient.setQueriesData<TabsSearchResponse>(
            { queryKey: ['tabs'] },
            (old) => {
              if (!old) return old;
              let changed = false;
              const nextTabs = old.tabs.map((t) => {
                if (t.id !== ratedTab.id) return t;
                changed = true;
                return {
                  ...t,
                  difficulty: ratedTab.difficulty,
                  difficultyEstimated: ratedTab.difficultyEstimated,
                  estimatorVersion: ratedTab.estimatorVersion,
                  qualityRating: ratedTab.qualityRating ?? t.qualityRating,
                  hasContent: true,
                };
              });
              if (!changed) return old;
              const sortedTabs =
                selectedSort !== 'default'
                  ? sortTabs(nextTabs, selectedSort)
                  : nextTabs;
              return { ...old, tabs: sortedTabs };
            },
          );
        },
      });
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [apiReady, shouldAutoRate, ratingKey, dataCount, selectedSort, queryClient]);

  const handleSaveServerUrl = async () => {
    const saved = await setApiBaseUrl(serverUrlDraft);
    setServerUrlDraft(saved);
    setServerModalOpen(false);
    await queryClient.invalidateQueries({ queryKey: ['tabs'] });
    await queryClient.invalidateQueries({ queryKey: ['sync-status'] });
    await queryClient.invalidateQueries({ queryKey: ['consoles'] });
  };

  const handleManualSync = async () => {
    try {
      await triggerSync(0);
      refetchSync();
    } catch {
      // Non-fatal
    }
  };

  const handleResetFilters = () => {
    setSelectedConsole('All');
    setSelectedFormat('All');
    setSelectedDifficulty('All');
    setSelectedSortLabel('Default');
    setSelectedSeriesId(null);
    setSelectedGenreId(null);
  };

  const gtSync = syncStatus?.sources.find((s) => s.source === 'gametabs.net');
  const statusLabel = error
    ? 'Offline'
    : syncStatus?.state === 'syncing'
      ? gtSync && gtSync.pagesTarget > 0
        ? `Sync ${gtSync.pagesDone}/${gtSync.pagesTarget}`
        : 'Syncing…'
      : isFetching
        ? 'Loading…'
        : syncStatus
          ? `${syncStatus.totalIndexed} cached`
          : 'Ready';

  const listCols = width >= 860 ? 2 : 1;
  const gridCols = width >= 980 ? 4 : width >= 640 ? 3 : 2;

  const consoleOptions = useMemo(() => {
    return ['All', ...CONSOLE_CATALOG.map((c) => c.name)];
  }, []);

  const seriesCounts = useMemo(() => {
    const out: Record<string, number> = {};
    const sample = summaryCatalog?.tabs ?? [];
    for (const s of SERIES_CATALOG) {
      out[s.id] = sample.filter((t) => matchesSeries(t, s)).length;
    }
    return out;
  }, [summaryCatalog]);

  const genreCounts = useMemo(() => {
    const out: Record<string, number> = {};
    const sample = summaryCatalog?.tabs ?? [];
    for (const g of GENRE_CATALOG) {
      out[g.id] = sample.filter((t) => matchesGenre(t, g)).length;
    }
    return out;
  }, [summaryCatalog]);

  const activeSeries = selectedSeriesId ? getSeriesById(selectedSeriesId) : undefined;
  const activeGenre = selectedGenreId ? getGenreById(selectedGenreId) : undefined;

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; onClear: () => void }> = [];
    if (selectedConsole !== 'All') {
      chips.push({
        key: 'console',
        label: selectedConsole,
        onClear: () => setSelectedConsole('All'),
      });
    }
    if (activeSeries) {
      chips.push({
        key: 'series',
        label: activeSeries.shortLabel,
        onClear: () => setSelectedSeriesId(null),
      });
    }
    if (activeGenre) {
      chips.push({
        key: 'genre',
        label: activeGenre.name,
        onClear: () => setSelectedGenreId(null),
      });
    }
    if (selectedFormat !== 'All') {
      chips.push({
        key: 'format',
        label: selectedFormat,
        onClear: () => setSelectedFormat('All'),
      });
    }
    if (selectedDifficulty !== 'All') {
      chips.push({
        key: 'difficulty',
        label: selectedDifficulty,
        onClear: () => setSelectedDifficulty('All'),
      });
    }
    if (selectedSortLabel !== 'Default') {
      chips.push({
        key: 'sort',
        label: selectedSortLabel,
        onClear: () => setSelectedSortLabel('Default'),
      });
    }
    return chips;
  }, [
    selectedConsole,
    activeSeries,
    activeGenre,
    selectedFormat,
    selectedDifficulty,
    selectedSortLabel,
  ]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <Image source={APP_ICON_ASSET} style={styles.logoImage} />
            <View>
              <Text style={styles.brandTitle}>VGTab</Text>
              <Text style={styles.brandSubtitle}>
                Retro &amp; Modern VGM Guitar Tabs
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              onPress={handleManualSync}
              style={styles.statusPill}
              accessibilityRole="button"
              accessibilityLabel="Check for new tabs"
            >
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor: error
                      ? darkPalette.warning
                      : syncStatus?.state === 'syncing'
                        ? darkPalette.accent
                        : darkPalette.accentAlt,
                  },
                ]}
              />
              <Text style={styles.statusText}>{statusLabel}</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setServerUrlDraft(getApiBaseUrl());
                setServerModalOpen(true);
              }}
              style={styles.serverBtn}
              accessibilityRole="button"
              accessibilityLabel="API server settings"
            >
              <Ionicons name="settings-outline" size={16} color={darkPalette.textSecondary} />
            </Pressable>
          </View>
        </View>

        {/* Search Input */}
        <View style={styles.searchWrap}>
          <Ionicons name="search-outline" size={18} color={darkPalette.textMuted} />
          <TextInput
            value={queryInput}
            onChangeText={setQueryInput}
            placeholder="Search songs, games, or systems (typos OK)…"
            placeholderTextColor={darkPalette.textMuted}
            style={styles.searchInput}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            accessibilityLabel="Search tabs"
            testID="search-input"
          />
          {queryInput.length > 0 ? (
            <Pressable
              onPress={() => setQueryInput('')}
              hitSlop={8}
              accessibilityLabel="Clear search"
            >
              <Ionicons name="close-circle" size={18} color={darkPalette.textMuted} />
            </Pressable>
          ) : null}
        </View>

        {/* Compact Segmented Navigation Tabs */}
        <View style={styles.segmentedBar}>
          {VIEW_TABS.map((tab) => {
            const active = viewMode === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setViewMode(tab.id)}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[
                    styles.segmentText,
                    active && styles.segmentTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Slim Filter Bar (All Tabs view only — reclaims ~120px vertical space!) */}
        {viewMode === 'all' ? (
          <View style={styles.filterBarRow}>
            <Pressable
              onPress={() => setFilterSheetOpen(true)}
              style={[
                styles.filterTrigger,
                activeFilterChips.length > 0 && styles.filterTriggerActive,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Open filters and sort"
            >
              <Ionicons
                name="options-outline"
                size={15}
                color={
                  activeFilterChips.length > 0
                    ? '#120F0C'
                    : darkPalette.accent
                }
              />
              <Text
                style={[
                  styles.filterTriggerText,
                  activeFilterChips.length > 0 && styles.filterTriggerTextActive,
                ]}
              >
                {activeFilterChips.length > 0
                  ? `Filters (${activeFilterChips.length})`
                  : 'Filters'}
              </Text>
            </Pressable>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.activeChipsScroll}
            >
              {activeFilterChips.length === 0 ? (
                <Text style={styles.filterHint}>
                  All systems · Any format · Any difficulty
                </Text>
              ) : (
                activeFilterChips.map((chip) => (
                  <Pressable
                    key={chip.key}
                    onPress={chip.onClear}
                    style={styles.activeChip}
                  >
                    <Text style={styles.activeChipText}>{chip.label}</Text>
                    <Ionicons name="close" size={13} color={darkPalette.accent} />
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        ) : null}

        {/* Partial source warning banner */}
        {viewMode === 'all' && data?.warnings?.length ? (
          <View style={styles.warningBanner}>
            <Ionicons name="warning-outline" size={15} color={darkPalette.warning} />
            <Text style={styles.warningText} numberOfLines={2}>
              {data.warnings[0]}
            </Text>
          </View>
        ) : null}

        {/* Main Content Switcher */}
        {viewMode === 'systems' ? (
          <SystemsGrid
            consoles={consolesData ?? []}
            numColumns={gridCols}
            onSelectConsole={(name) => {
              setSelectedConsole(name);
              setSelectedSeriesId(null);
              setSelectedGenreId(null);
              setViewMode('all');
            }}
          />
        ) : viewMode === 'series' ? (
          <SeriesGrid
            numColumns={gridCols}
            seriesCounts={seriesCounts}
            onSelectSeries={(id) => {
              setSelectedSeriesId(id);
              setSelectedGenreId(null);
              setSelectedConsole('All');
              setViewMode('all');
            }}
          />
        ) : viewMode === 'genres' ? (
          <GenresGrid
            numColumns={gridCols}
            genreCounts={genreCounts}
            onSelectGenre={(id) => {
              setSelectedGenreId(id);
              setSelectedSeriesId(null);
              setSelectedConsole('All');
              setViewMode('all');
            }}
          />
        ) : isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="small" color={darkPalette.accent} />
            <Text style={styles.centerText}>Loading tabs…</Text>
          </View>
        ) : error ? (
          <View style={styles.center}>
            <Ionicons name="cloud-offline-outline" size={30} color={darkPalette.warning} />
            <Text style={styles.emptyTitle}>Cannot reach VGTab API</Text>
            <Text style={styles.centerText}>
              Target: {getApiBaseUrl()}{'\n'}Set your PC LAN IP or switch to Standalone On-Device Mode.
            </Text>
            <View style={styles.offlineActions}>
              <Pressable onPress={() => refetch()} style={styles.retryBtn}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
              {Platform.OS !== 'web' && !isStandaloneMode() ? (
                <Pressable
                  onPress={async () => {
                    await setApiBaseUrl('');
                    setServerUrlDraft('');
                    await queryClient.invalidateQueries({ queryKey: ['tabs'] });
                    await queryClient.invalidateQueries({ queryKey: ['sync-status'] });
                  }}
                  style={styles.retryBtn}
                >
                  <Text style={styles.retryText}>Use On-Device Mode</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => {
                  setServerUrlDraft(getApiBaseUrl());
                  setServerModalOpen(true);
                }}
                style={styles.retryBtn}
              >
                <Text style={styles.retryText}>Server URL</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <FlatList
            key={`cols-${listCols}`}
            data={data?.tabs ?? []}
            numColumns={listCols}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            columnWrapperStyle={listCols > 1 ? styles.columnWrap : undefined}
            ListHeaderComponent={
              <View style={styles.resultHeaderRow}>
                <Text style={styles.resultCount}>
                  {data?.hasMore
                    ? `Showing ${data.tabs.length} of ${data.total} tabs`
                    : `${data?.total ?? 0} ${data?.total === 1 ? 'tab' : 'tabs'} found`}
                </Text>
                {ratingProgress.active && ratingProgress.total > 0 ? (
                  <View style={styles.ratingStatusPill}>
                    <ActivityIndicator size={10} color={darkPalette.accent} />
                    <Text style={styles.ratingStatusText}>
                      Estimating {ratingProgress.done}/{ratingProgress.total}…
                    </Text>
                  </View>
                ) : null}
              </View>
            }
            ListFooterComponent={
              data?.hasMore ? (
                <Pressable
                  onPress={() => setVisibleLimit((prev) => prev + 60)}
                  style={styles.loadMoreBtn}
                  accessibilityRole="button"
                >
                  <Text style={styles.loadMoreText}>
                    Load More ({data.total - data.tabs.length} remaining)
                  </Text>
                </Pressable>
              ) : null
            }
            ListEmptyComponent={
              <View style={styles.center}>
                <Ionicons name="search-outline" size={28} color={darkPalette.textMuted} />
                <Text style={styles.emptyTitle}>No matching tabs</Text>
                <Text style={styles.centerText}>
                  Try clearing a filter chip or searching another game or system.
                </Text>
                {activeFilterChips.length > 0 ? (
                  <Pressable onPress={handleResetFilters} style={styles.retryBtn}>
                    <Text style={styles.retryText}>Clear Filters</Text>
                  </Pressable>
                ) : null}
              </View>
            }
            renderItem={({ item }) => (
              <View style={listCols > 1 ? styles.gridItem : styles.fullItem}>
                <TabCard
                  tab={item}
                  isFavorite={isFavorite(item.id)}
                  isRating={ratingProgress.active && ratingProgress.currentId === item.id}
                  onPress={() =>
                    router.push({
                      pathname: '/tab/[id]',
                      params: { id: encodeURIComponent(item.id) },
                    })
                  }
                  onToggleFavorite={() => toggleFavorite(item)}
                />
              </View>
            )}
          />
        )}
      </View>

      {/* Filter & Sort Bottom Sheet */}
      <FilterSheetModal
        visible={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        consoleOptions={consoleOptions}
        selectedConsole={selectedConsole}
        onSelectConsole={setSelectedConsole}
        selectedFormat={selectedFormat}
        onSelectFormat={setSelectedFormat}
        selectedDifficulty={selectedDifficulty}
        onSelectDifficulty={setSelectedDifficulty}
        selectedSortLabel={selectedSortLabel}
        onSelectSortLabel={setSelectedSortLabel}
        onReset={handleResetFilters}
      />

      {/* Backend Mode / Server URL Modal */}
      <Modal
        visible={serverModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setServerModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Backend &amp; Cache Settings</Text>
            <Text style={styles.modalHint}>
              {Platform.OS === 'web'
                ? 'Expo Web uses your VGTab API server URL (default http://localhost:8787).'
                : isStandaloneMode()
                  ? 'Running in Standalone On-Device Mode — tabs and index are cached directly on your phone with no PC needed. Optionally enter a PC API URL below to override.'
                  : `Connected to remote API: ${getApiBaseUrl()}. Clear the field and save to return to Standalone On-Device Mode.`}
            </Text>
            <TextInput
              value={serverUrlDraft}
              onChangeText={setServerUrlDraft}
              placeholder={
                Platform.OS === 'web'
                  ? 'http://localhost:8787'
                  : 'Leave blank for Standalone Mode'
              }
              placeholderTextColor={darkPalette.textMuted}
              style={styles.modalInput}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            {isStandaloneMode() ? (
              <Pressable
                onPress={async () => {
                  clearAttemptedRatingsCache();
                  await clearCacheAndResync();
                  setServerModalOpen(false);
                  await queryClient.invalidateQueries({ queryKey: ['tabs'] });
                  await queryClient.invalidateQueries({ queryKey: ['sync-status'] });
                  await queryClient.invalidateQueries({ queryKey: ['consoles'] });
                }}
                style={styles.clearCacheBtn}
              >
                <Ionicons name="refresh-outline" size={15} color={darkPalette.warning} />
                <Text style={styles.clearCacheText}>Clear Cache &amp; Re-index</Text>
              </Pressable>
            ) : null}
            <View style={styles.modalButtons}>
              <Pressable
                onPress={() => setServerModalOpen(false)}
                style={styles.modalBtnSecondary}
              >
                <Text style={styles.modalBtnSecondaryText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleSaveServerUrl}
                style={styles.modalBtnPrimary}
              >
                <Text style={styles.modalBtnPrimaryText}>Save &amp; Retry</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: darkPalette.bg,
  },
  container: {
    flex: 1,
    width: '100%',
    maxWidth: 1080,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 9,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoImage: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: darkPalette.border,
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: darkPalette.text,
    letterSpacing: -0.3,
  },
  brandSubtitle: {
    fontSize: 11,
    color: darkPalette.textMuted,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surface,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '600',
    color: darkPalette.textSecondary,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: darkPalette.text,
    paddingVertical: 0,
  },
  segmentedBar: {
    flexDirection: 'row',
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 12,
    padding: 3,
    gap: 3,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: darkPalette.accent,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '700',
    color: darkPalette.textMuted,
  },
  segmentTextActive: {
    color: '#120F0C',
  },
  filterBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  filterTriggerActive: {
    backgroundColor: darkPalette.accent,
  },
  filterTriggerText: {
    fontSize: 12,
    fontWeight: '700',
    color: darkPalette.accent,
  },
  filterTriggerTextActive: {
    color: '#120F0C',
  },
  activeChipsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filterHint: {
    fontSize: 12,
    color: darkPalette.textMuted,
  },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  activeChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: darkPalette.accent,
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: darkPalette.warningSoft,
    borderWidth: 1,
    borderColor: 'rgba(251, 146, 60, 0.35)',
  },
  warningText: {
    fontSize: 12,
    color: darkPalette.warning,
    flex: 1,
  },
  resultHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 4,
  },
  resultCount: {
    fontSize: 12,
    fontWeight: '600',
    color: darkPalette.textMuted,
  },
  ratingStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    backgroundColor: darkPalette.accentSoft,
  },
  ratingStatusText: {
    fontSize: 11,
    fontWeight: '700',
    color: darkPalette.accent,
  },
  listContent: {
    paddingBottom: 28,
    gap: 10,
  },
  columnWrap: {
    gap: 10,
  },
  gridItem: {
    flex: 1,
  },
  fullItem: {
    width: '100%',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: darkPalette.text,
  },
  centerText: {
    fontSize: 13,
    color: darkPalette.textMuted,
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: darkPalette.accentSoft,
    borderWidth: 1,
    borderColor: darkPalette.accent,
  },
  retryText: {
    fontSize: 13,
    fontWeight: '700',
    color: darkPalette.accent,
  },
  loadMoreBtn: {
    marginTop: 8,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  serverBtn: {
    width: 30,
    height: 30,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offlineActions: {
    flexDirection: 'row',
    gap: 10,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 16,
    padding: 18,
    gap: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: darkPalette.text,
  },
  modalHint: {
    fontSize: 12,
    color: darkPalette.textMuted,
    lineHeight: 18,
  },
  modalInput: {
    backgroundColor: darkPalette.bg,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: darkPalette.text,
    fontSize: 14,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  modalBtnSecondary: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: darkPalette.border,
  },
  modalBtnSecondaryText: {
    fontSize: 13,
    fontWeight: '600',
    color: darkPalette.textSecondary,
  },
  modalBtnPrimary: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: darkPalette.accent,
  },
  modalBtnPrimaryText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#120F0C',
  },
  clearCacheBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(251, 146, 60, 0.35)',
    backgroundColor: darkPalette.warningSoft,
  },
  clearCacheText: {
    fontSize: 13,
    fontWeight: '600',
    color: darkPalette.warning,
  },
  loadMoreText: {
    fontSize: 13,
    fontWeight: '700',
    color: darkPalette.accent,
  },
});
