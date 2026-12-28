import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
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
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  CONSOLE_CATALOG,
  getComposerById,
  getGenreById,
  getSeriesById,
  groupTabsBySong,
  sortTabs,
  type DifficultyTier,
  type TabSortOption,
  type TabsSearchResponse,
} from '@vgtab/shared';
import {
  ComposersGrid,
  GenresGrid,
  SeriesGrid,
  SystemsGrid,
} from '@/components/DiscoveryCards';
import { FilterSheetModal } from '@/components/FilterSheetModal';
import { SongGroupCard } from '@/components/SongGroupCard';
import { TabCard } from '@/components/TabCard';
import { TabReaderWorkspace } from '@/components/TabReaderWorkspace';
import { useLibrary } from '@/context/LibraryContext';
import { useLayoutMode } from '@/hooks/useLayoutMode';
import {
  BASIC_PITCH_APACHE_NOTICE,
  BASIC_PITCH_CONTOUR_MODEL,
  BEAT_THIS_PACK_BYTES,
  INITIAL_BEAT_PACK_STATE,
  INITIAL_BEND_MODEL_STATE,
  INITIAL_FRETTING_PACK_STATE,
  LOW_MEMORY_WARNING_MB,
  MUSCRIPTOR_CC_BY_NC_NOTICE,
  MUSCRIPTOR_MODELS,
  MUSCRIPTOR_TIER_ORDER,
  cancelBeatPackDownload,
  cancelMuScriptorDownload,
  computeTotalInstalledModelBytes,
  createInitialModelPackState,
  deleteBeatPack,
  deleteBendModel,
  deleteFrettingPack,
  deleteMuScriptorModel,
  downloadBeatPack,
  downloadBendModel,
  downloadMuScriptorModel,
  formatBytesCompact,
  formatMuscriptorBackendLabel,
  getBeatPackStatus,
  getBendModelStatus,
  getFrettingPackStatus,
  getMuScriptorModelsSnapshot,
  importFrettingPackAssets,
  isMuScriptorDownloadSupportedOnPlatform,
  setActiveMuScriptorModel,
  type FrettingPackState,
  type ModelPackState,
  type MuScriptorTier,
} from '@/lib/modelManager';
import { getMuscriptorDeviceInfo } from '@/lib/transcribePipeline';
import {
  clearCacheAndResync,
  fetchConsoles,
  fetchDiscoveryCounts,
  fetchSyncStatus,
  fetchTabs,
  isStandaloneMode,
  loadSavedApiBaseUrl,
  triggerSync,
} from '@/lib/api';
import {
  clearAttemptedRatingsCache,
  runRatingQueue,
  type RatingQueueProgress,
} from '@/lib/ratingQueue';
import { darkPalette } from '@/theme/tokens';

const APP_ICON_ASSET = require('../../../assets/icon.png');

type BrowseViewMode = 'all' | 'series' | 'systems' | 'composers' | 'genres';

const VIEW_TABS: Array<{ id: BrowseViewMode; label: string }> = [
  { id: 'all', label: 'All Tabs' },
  { id: 'series', label: 'Series' },
  { id: 'systems', label: 'Systems' },
  { id: 'composers', label: 'Composers' },
  { id: 'genres', label: 'Genres' },
];

const SORT_LABELS: Record<string, TabSortOption> = {
  Default: 'default',
  'Easy → Hard': 'difficulty_asc',
  'Hard → Easy': 'difficulty_desc',
  'Top Rated': 'quality_desc',
};

const PAGE_SIZE = 60;

export default function BrowseScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { width, isWide } = useLayoutMode();
  const { isFavorite, toggleFavorite } = useLibrary();

  const [viewMode, setViewMode] = useState<BrowseViewMode>('all');
  const [queryInput, setQueryInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedConsole, setSelectedConsole] = useState('All');
  const [selectedFormat, setSelectedFormat] = useState('All');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyTier>('All');
  const [selectedSortLabel, setSelectedSortLabel] = useState<string>('Default');
  const [selectedSeriesId, setSelectedSeriesId] = useState<string | null>(null);
  const [selectedComposerId, setSelectedComposerId] = useState<string | null>(null);
  const [selectedGenreId, setSelectedGenreId] = useState<string | null>(null);
  const [groupVersions, setGroupVersions] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [muscriptorModels, setMuscriptorModels] = useState<Record<MuScriptorTier, ModelPackState>>({
    medium: createInitialModelPackState('medium'),
    small: createInitialModelPackState('small'),
  });
  const [activeModelTier, setActiveModelTier] = useState<MuScriptorTier | null>(null);
  const [bendModelState, setBendModelState] = useState<ModelPackState>(INITIAL_BEND_MODEL_STATE);
  const [beatPackState, setBeatPackState] = useState<ModelPackState>(INITIAL_BEAT_PACK_STATE);
  const [frettingPackState, setFrettingPackState] = useState<FrettingPackState>(
    INITIAL_FRETTING_PACK_STATE,
  );
  const [showLicenseNotice, setShowLicenseNotice] = useState(false);
  const totalAiStorageBytes = computeTotalInstalledModelBytes({
    medium: muscriptorModels.medium,
    small: muscriptorModels.small,
    bend: bendModelState,
    beat: beatPackState,
    fretting: frettingPackState,
  });
  const deviceMlInfo = useMemo(
    () => (settingsModalOpen ? getMuscriptorDeviceInfo() : null),
    [settingsModalOpen],
  );
  const refreshMuscriptorModels = () => {
    Promise.all([
      getMuScriptorModelsSnapshot(),
      getBendModelStatus(),
      getBeatPackStatus(),
      getFrettingPackStatus(),
    ])
      .then(([snap, bend, beat, fret]) => {
        setMuscriptorModels(snap.models);
        setActiveModelTier(snap.activeTier);
        setBendModelState(bend);
        setBeatPackState(beat);
        setFrettingPackState(fret);
      })
      .catch(() => undefined);
  };
  useEffect(() => {
    if (!settingsModalOpen) return;
    let active = true;
    Promise.all([
      getMuScriptorModelsSnapshot(),
      getBendModelStatus(),
      getBeatPackStatus(),
      getFrettingPackStatus(),
    ])
      .then(([snap, bend, beat, fret]) => {
        if (!active) return;
        setMuscriptorModels(snap.models);
        setActiveModelTier(snap.activeTier);
        setBendModelState(bend);
        setBeatPackState(beat);
        setFrettingPackState(fret);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [settingsModalOpen]);
  const [selectedPreviewTabId, setSelectedPreviewTabId] = useState<string | null>(null);
  const [apiReady, setApiReady] = useState(false);
  const [ratingProgress, setRatingProgress] = useState<RatingQueueProgress>({
    active: false,
    done: 0,
    total: 0,
    currentId: null,
  });

  useEffect(() => {
    loadSavedApiBaseUrl().finally(() => setApiReady(true));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(queryInput), 280);
    return () => clearTimeout(timer);
  }, [queryInput]);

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
      queryClient.invalidateQueries({ queryKey: ['discovery-counts'] });
    }
  }, [syncStatus, queryClient]);

  // Exact Series / Composer / Genre counts computed across the entire cached catalog
  const { data: discoveryCounts } = useQuery({
    queryKey: ['discovery-counts', syncStatus?.totalIndexed ?? 0],
    queryFn: fetchDiscoveryCounts,
    enabled:
      apiReady &&
      (viewMode === 'series' || viewMode === 'composers' || viewMode === 'genres'),
  });

  const {
    data: infiniteData,
    isLoading,
    isFetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    error,
    refetch,
  } = useInfiniteQuery({
    queryKey: [
      'tabs',
      debouncedQuery,
      selectedConsole,
      selectedFormat,
      selectedDifficulty,
      selectedSort,
      selectedSeriesId,
      selectedComposerId,
      selectedGenreId,
    ],
    enabled: apiReady,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      fetchTabs({
        q: debouncedQuery,
        console: selectedConsole,
        format: selectedFormat,
        series: selectedSeriesId ?? undefined,
        composer: selectedComposerId ?? undefined,
        genre: selectedGenreId ?? undefined,
        difficulty: selectedDifficulty,
        sort: selectedSort,
        limit: PAGE_SIZE,
        offset: pageParam,
      }),
    getNextPageParam: (lastPage, allPages) => {
      if (!lastPage.hasMore) return undefined;
      return allPages.reduce((acc, p) => acc + p.tabs.length, 0);
    },
  });

  const allTabs = useMemo(() => {
    if (!infiniteData?.pages) return [];
    const seen = new Set<string>();
    const out: TabsSearchResponse['tabs'] = [];
    for (const page of infiniteData.pages) {
      for (const tab of page.tabs) {
        if (seen.has(tab.id)) continue;
        seen.add(tab.id);
        out.push(tab);
      }
    }
    return out;
  }, [infiniteData]);

  const totalTabs = infiniteData?.pages?.[0]?.total ?? allTabs.length;
  const pageWarnings = infiniteData?.pages?.[0]?.warnings ?? [];

  // Polite background rating queue: when searching or sorting by difficulty,
  // fetch & estimate up to 15 unrated visible ASCII tabs (<= 1 req/sec, cached forever)
  // so every search result gets a real sortable difficulty rating automatically!
  const shouldAutoRate =
    viewMode === 'all' &&
    (Boolean(debouncedQuery.trim()) ||
      selectedSort === 'difficulty_asc' ||
      selectedSort === 'difficulty_desc' ||
      Boolean(selectedSeriesId) ||
      Boolean(selectedComposerId) ||
      Boolean(selectedGenreId) ||
      selectedConsole !== 'All');
  const ratingKey = `${debouncedQuery}|${selectedConsole}|${selectedSeriesId ?? ''}|${selectedComposerId ?? ''}|${selectedGenreId ?? ''}|${selectedSort}`;
  const tabsRef = useRef(allTabs);
  tabsRef.current = allTabs;
  const dataCount = allTabs.length;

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
          // Patch React Query infinite cache in-place so zero redundant search HTTP requests fire!
          queryClient.setQueriesData<InfiniteData<TabsSearchResponse>>(
            { queryKey: ['tabs'] },
            (old) => {
              if (!old?.pages) return old;
              let anyChanged = false;
              const nextPages = old.pages.map((page) => {
                let pageChanged = false;
                const nextTabs = page.tabs.map((t) => {
                  if (t.id !== ratedTab.id) return t;
                  pageChanged = true;
                  anyChanged = true;
                  return {
                    ...t,
                    difficulty: ratedTab.difficulty,
                    difficultyEstimated: ratedTab.difficultyEstimated,
                    estimatorVersion: ratedTab.estimatorVersion,
                    qualityRating: ratedTab.qualityRating ?? t.qualityRating,
                    hasContent: true,
                  };
                });
                if (!pageChanged) return page;
                const sorted =
                  selectedSort !== 'default'
                    ? sortTabs(nextTabs, selectedSort)
                    : nextTabs;
                return { ...page, tabs: sorted };
              });
              return anyChanged ? { ...old, pages: nextPages } : old;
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
    setSelectedComposerId(null);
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

  const listCols = isWide ? 1 : width >= 860 ? 2 : 1;
  const gridCols = isWide ? 2 : width >= 640 ? 3 : 2;

  const openTab = (tabId: string) => {
    if (isWide) {
      setSelectedPreviewTabId(tabId);
      return;
    }
    router.push({
      pathname: '/tab/[id]',
      params: { id: encodeURIComponent(tabId) },
    });
  };

  const consoleOptions = useMemo(() => {
    return ['All', ...CONSOLE_CATALOG.map((c) => c.name)];
  }, []);

  const seriesCounts = discoveryCounts?.series ?? {};
  const composerCounts = discoveryCounts?.composers ?? {};
  const genreCounts = discoveryCounts?.genres ?? {};

  const activeSeries = selectedSeriesId ? getSeriesById(selectedSeriesId) : undefined;
  const activeComposer = selectedComposerId
    ? getComposerById(selectedComposerId)
    : undefined;
  const activeGenre = selectedGenreId ? getGenreById(selectedGenreId) : undefined;

  const groupedTabs = useMemo(
    () => (groupVersions ? groupTabsBySong(allTabs) : []),
    [groupVersions, allTabs],
  );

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
    if (activeComposer) {
      chips.push({
        key: 'composer',
        label: activeComposer.name,
        onClear: () => setSelectedComposerId(null),
      });
    }
    if (activeGenre) {
      chips.push({
        key: 'genre',
        label: activeGenre.name,
        onClear: () => setSelectedGenreId(null),
      });
    }
    if (groupVersions) {
      chips.push({
        key: 'grouped',
        label: 'Grouped',
        onClear: () => setGroupVersions(false),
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
    activeComposer,
    activeGenre,
    groupVersions,
    selectedFormat,
    selectedDifficulty,
    selectedSortLabel,
  ]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={[styles.rootRow, !isWide && styles.rootSingle]}>
        <View style={[styles.container, isWide && styles.masterSidebar]}>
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
              onPress={() => setSettingsModalOpen(true)}
              style={styles.serverBtn}
              accessibilityRole="button"
              accessibilityLabel="Cache and sync settings"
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
            onChangeText={(text) => {
              setQueryInput(text);
              if (text.trim().length > 0 && viewMode !== 'all') {
                setViewMode('all');
              }
            }}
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
                    ? darkPalette.onAccent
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
        {viewMode === 'all' && pageWarnings.length > 0 ? (
          <View style={styles.warningBanner}>
            <Ionicons name="warning-outline" size={15} color={darkPalette.warning} />
            <Text style={styles.warningText} numberOfLines={2}>
              {pageWarnings[0]}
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
              setSelectedComposerId(null);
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
              setSelectedComposerId(null);
              setSelectedGenreId(null);
              setSelectedConsole('All');
              setViewMode('all');
            }}
          />
        ) : viewMode === 'composers' ? (
          <ComposersGrid
            numColumns={gridCols}
            composerCounts={composerCounts}
            onSelectComposer={(id) => {
              setSelectedComposerId(id);
              setSelectedSeriesId(null);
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
              setSelectedComposerId(null);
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
            <Text style={styles.emptyTitle}>Could not load tabs</Text>
            <Text style={styles.centerText}>
              Please check your connection and try again.
            </Text>
            <Pressable onPress={() => refetch()} style={styles.retryBtn}>
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        ) : groupVersions ? (
          <FlatList
            key={`grouped-cols-${listCols}`}
            data={groupedTabs}
            numColumns={listCols}
            keyExtractor={(item) => item.groupKey}
            contentContainerStyle={styles.listContent}
            columnWrapperStyle={listCols > 1 ? styles.columnWrap : undefined}
            ListHeaderComponent={
              <View style={styles.resultHeaderRow}>
                <Text style={styles.resultCount}>
                  {hasNextPage
                    ? `${groupedTabs.length} songs from ${allTabs.length} of ${totalTabs} tabs`
                    : `${groupedTabs.length} ${groupedTabs.length === 1 ? 'song' : 'songs'} (${totalTabs} versions)`}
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
              hasNextPage ? (
                <Pressable
                  onPress={() => void fetchNextPage()}
                  disabled={isFetchingNextPage}
                  style={[styles.loadMoreBtn, isFetchingNextPage && { opacity: 0.6 }]}
                  accessibilityRole="button"
                >
                  <Text style={styles.loadMoreText}>
                    {isFetchingNextPage
                      ? 'Loading more…'
                      : `Load More (${Math.max(0, totalTabs - allTabs.length)} remaining)`}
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
                <SongGroupCard
                  group={item}
                  isFavorite={isFavorite}
                  activeRatingId={ratingProgress.active ? ratingProgress.currentId : null}
                  onToggleFavorite={toggleFavorite}
                  onPressTab={(tab) => openTab(tab.id)}
                />
              </View>
            )}
          />
        ) : (
          <FlatList
            key={`cols-${listCols}`}
            data={allTabs}
            numColumns={listCols}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            columnWrapperStyle={listCols > 1 ? styles.columnWrap : undefined}
            ListHeaderComponent={
              <View style={styles.resultHeaderRow}>
                <Text style={styles.resultCount}>
                  {hasNextPage
                    ? `Showing ${allTabs.length} of ${totalTabs} tabs`
                    : `${totalTabs} ${totalTabs === 1 ? 'tab' : 'tabs'} found`}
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
              hasNextPage ? (
                <Pressable
                  onPress={() => void fetchNextPage()}
                  disabled={isFetchingNextPage}
                  style={[styles.loadMoreBtn, isFetchingNextPage && { opacity: 0.6 }]}
                  accessibilityRole="button"
                >
                  <Text style={styles.loadMoreText}>
                    {isFetchingNextPage
                      ? 'Loading more…'
                      : `Load More (${Math.max(0, totalTabs - allTabs.length)} remaining)`}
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
                  onPress={() => openTab(item.id)}
                  onToggleFavorite={() => toggleFavorite(item)}
                />
              </View>
            )}
          />
        )}
        </View>

        {isWide ? (
          <View style={styles.detailPane}>
            {selectedPreviewTabId ? (
              <TabReaderWorkspace
                tabId={selectedPreviewTabId}
                embedded
                onOpenFullStudio={() =>
                  router.push({
                    pathname: '/tab/[id]',
                    params: { id: encodeURIComponent(selectedPreviewTabId) },
                  })
                }
              />
            ) : (
              <View style={styles.detailEmpty}>
                <Ionicons name="musical-notes-outline" size={38} color={darkPalette.textMuted} />
                <Text style={styles.detailEmptyTitle}>Select a tab to preview</Text>
                <Text style={styles.centerText}>
                  Audition songs right here, or click Full Studio for the two-pane practice view.
                </Text>
              </View>
            )}
          </View>
        ) : null}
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
        groupVersions={groupVersions}
        onToggleGroupVersions={setGroupVersions}
        onReset={handleResetFilters}
      />

      {/* Cache & Sync Settings Modal */}
      <Modal
        visible={settingsModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSettingsModalOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setSettingsModalOpen(false)}
          accessibilityLabel="Close settings modal"
        >
          <Pressable style={[styles.modalCard, { maxHeight: '85%' }]} onPress={() => undefined}>
            <ScrollView contentContainerStyle={{ gap: 12 }} showsVerticalScrollIndicator={false}>
            <Text style={styles.modalTitle}>Cache &amp; Sync Settings</Text>
            <Text style={styles.modalHint}>
              {isStandaloneMode()
                ? 'Tabs and your catalog index are cached directly on this device for offline reading. Checking for new tabs only fetches recent additions.'
                : Platform.OS === 'web'
                  ? 'Web preview uses the bundled catalog service to browse and preview tabs.'
                  : 'Tabs and your catalog index are cached on this device.'}
            </Text>
            {isStandaloneMode() ? (
              <Pressable
                onPress={async () => {
                  clearAttemptedRatingsCache();
                  await clearCacheAndResync();
                  setSettingsModalOpen(false);
                  await queryClient.invalidateQueries({ queryKey: ['tabs'] });
                  await queryClient.invalidateQueries({ queryKey: ['sync-status'] });
                  await queryClient.invalidateQueries({ queryKey: ['consoles'] });
                  await queryClient.invalidateQueries({ queryKey: ['discovery-counts'] });
                }}
                style={styles.clearCacheBtn}
              >
                <Ionicons name="refresh-outline" size={15} color={darkPalette.warning} />
                <Text style={styles.clearCacheText}>Clear Cache &amp; Re-index</Text>
              </Pressable>
            ) : null}

            <View style={styles.aiModelsDivider} />
            <View style={styles.aiModelsBox}>
              <View style={styles.aiModelsHeader}>
                <Text style={styles.aiModelsTitle}>Offline AI Transcription (Optional)</Text>
                <View style={styles.accelPill}>
                  <Text style={styles.accelPillText}>
                    {formatBytesCompact(totalAiStorageBytes)} ·{' '}
                    {deviceMlInfo ? formatMuscriptorBackendLabel(deviceMlInfo) : 'CPU'}
                  </Text>
                </View>
              </View>
              <Text style={styles.modalHint}>
                0 bytes of AI models are bundled in VGTab. Download MuScriptor only if you want
                on-device audio-to-tab transcription — delete anytime to reclaim 100% of disk space.
                {deviceMlInfo && deviceMlInfo.availableRamMb > 0
                  ? ` Free RAM: ${deviceMlInfo.availableRamMb} MB.`
                  : ''}
              </Text>

              {MUSCRIPTOR_TIER_ORDER.map((tier) => {
                const spec = MUSCRIPTOR_MODELS[tier];
                const state = muscriptorModels[tier];
                const isActive = activeModelTier === tier && state.status === 'installed';
                const showLowRamHint =
                  tier === 'medium' &&
                  deviceMlInfo !== null &&
                  deviceMlInfo.availableRamMb > 0 &&
                  deviceMlInfo.availableRamMb < LOW_MEMORY_WARNING_MB;

                return (
                  <View key={tier} style={styles.modelTierCard}>
                    <View style={styles.aiModelsHeader}>
                      <Text style={styles.modelTierName}>{spec.label}</Text>
                      <View
                        style={[
                          styles.accelPill,
                          !spec.recommended && styles.modelBadgeSecondary,
                        ]}
                      >
                        <Text
                          style={[
                            styles.accelPillText,
                            !spec.recommended && styles.modelBadgeSecondaryText,
                          ]}
                        >
                          {spec.badge}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.aiModelsRow}>
                      {spec.sizeLabel} download · {spec.runtimeRamLabel} ·{' '}
                      {state.status === 'installed'
                        ? isActive
                          ? 'Active'
                          : 'Installed'
                        : state.status === 'downloading'
                          ? `Downloading ${Math.round(state.progress * 100)}%`
                          : state.status === 'verifying'
                            ? 'Verifying SHA-256…'
                            : state.status === 'error'
                              ? 'Error'
                              : 'Not installed'}
                    </Text>
                    <Text style={styles.modelTierDesc}>{spec.description}</Text>

                    {showLowRamHint ? (
                      <Text style={styles.lowRamHint}>
                        Hint: Available RAM is below 1.5 GB ({deviceMlInfo.availableRamMb} MB).
                        MuScriptor Small may run more smoothly on this device.
                      </Text>
                    ) : null}

                    {state.error ? (
                      <Text style={styles.aiModelsError}>{state.error}</Text>
                    ) : null}

                    {state.status === 'downloading' || state.status === 'verifying' ? (
                      <View style={{ gap: 4 }}>
                        <View style={styles.aiProgressTrack}>
                          <View
                            style={[
                              styles.aiProgressFill,
                              { width: `${Math.max(4, Math.round(state.progress * 100))}%` },
                            ]}
                          />
                        </View>
                        <Text style={styles.modelTierDesc}>
                          {state.status === 'verifying'
                            ? 'Verifying SHA-256 checksum…'
                            : `${formatBytesCompact(state.bytesWritten)} / ${formatBytesCompact(state.totalBytes)}`}
                        </Text>
                      </View>
                    ) : null}

                    {state.status === 'installed' ? (
                      <View style={styles.modelBtnRow}>
                        <Pressable
                          onPress={async () => {
                            await setActiveMuScriptorModel(tier);
                            setActiveModelTier(tier);
                          }}
                          style={[
                            styles.modelActionBtn,
                            isActive && styles.modelActionBtnActive,
                          ]}
                        >
                          <Ionicons
                            name={isActive ? 'radio-button-on' : 'radio-button-off'}
                            size={14}
                            color={isActive ? darkPalette.onAccent : darkPalette.accent}
                          />
                          <Text
                            style={[
                              styles.downloadPackText,
                              isActive && { color: darkPalette.onAccent },
                            ]}
                          >
                            {isActive ? 'Active Model' : 'Use This Model'}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={async () => {
                            await deleteMuScriptorModel(tier);
                            refreshMuscriptorModels();
                          }}
                          style={[styles.deletePackBtn, { flex: 0, paddingHorizontal: 12, marginTop: 0 }]}
                        >
                          <Ionicons name="trash-outline" size={14} color={darkPalette.danger} />
                          <Text style={styles.deletePackText}>Delete</Text>
                        </Pressable>
                      </View>
                    ) : isMuScriptorDownloadSupportedOnPlatform() ? (
                      state.status === 'downloading' ? (
                        <Pressable
                          onPress={async () => {
                            await cancelMuScriptorDownload(tier);
                            setMuscriptorModels((prev) => ({
                              ...prev,
                              [tier]: createInitialModelPackState(tier),
                            }));
                          }}
                          style={styles.deletePackBtn}
                        >
                          <Text style={styles.deletePackText}>Cancel Download</Text>
                        </Pressable>
                      ) : (
                        <Pressable
                          onPress={() => {
                            void downloadMuScriptorModel(tier, (next) => {
                              setMuscriptorModels((prev) => ({ ...prev, [tier]: next }));
                              if (next.status === 'installed') {
                                refreshMuscriptorModels();
                              }
                            });
                          }}
                          style={[
                            styles.downloadPackBtn,
                            spec.recommended && styles.downloadPackBtnPrimary,
                          ]}
                        >
                          <Ionicons
                            name="cloud-download-outline"
                            size={14}
                            color={spec.recommended ? darkPalette.onAccent : darkPalette.accent}
                          />
                          <Text
                            style={[
                              styles.downloadPackText,
                              spec.recommended && { color: darkPalette.onAccent },
                            ]}
                          >
                            Download {tier === 'medium' ? 'Medium' : 'Small'} ({spec.sizeLabel})
                          </Text>
                        </Pressable>
                      )
                    ) : (
                      <Text style={styles.modalHint}>
                        On-device MuScriptor downloads require the Android or iOS native app.
                      </Text>
                    )}
                  </View>
                );
              })}

              {/* Phase 2 — Optional 230 KB Basic Pitch Bend & Vibrato Contour Enricher */}
              <View style={styles.modelTierCard}>
                <View style={styles.aiModelsHeader}>
                  <Text style={styles.modelTierName}>{BASIC_PITCH_CONTOUR_MODEL.label}</Text>
                  <View style={[styles.accelPill, styles.modelBadgeSecondary]}>
                    <Text style={[styles.accelPillText, styles.modelBadgeSecondaryText]}>
                      {BASIC_PITCH_CONTOUR_MODEL.sizeLabel} · Apache-2.0
                    </Text>
                  </View>
                </View>
                <Text style={styles.aiModelsRow}>
                  {BASIC_PITCH_CONTOUR_MODEL.runtimeLabel} ·{' '}
                  {bendModelState.status === 'installed'
                    ? 'Installed'
                    : bendModelState.status === 'downloading'
                      ? 'Downloading…'
                      : bendModelState.status === 'verifying'
                        ? 'Verifying SHA-256…'
                        : bendModelState.status === 'error'
                          ? 'Error'
                          : 'Not installed (auto-fetched with MuScriptor)'}
                </Text>
                {bendModelState.error ? (
                  <Text style={styles.aiModelsError}>{bendModelState.error}</Text>
                ) : null}
                {bendModelState.status === 'installed' ? (
                  <Pressable
                    onPress={async () => {
                      const next = await deleteBendModel();
                      setBendModelState(next);
                    }}
                    style={styles.deletePackBtn}
                  >
                    <Ionicons name="trash-outline" size={14} color={darkPalette.danger} />
                    <Text style={styles.deletePackText}>Delete Bend Enricher (230 KB)</Text>
                  </Pressable>
                ) : isMuScriptorDownloadSupportedOnPlatform() ? (
                  <Pressable
                    onPress={() => {
                      void downloadBendModel(setBendModelState);
                    }}
                    style={styles.downloadPackBtn}
                  >
                    <Ionicons name="cloud-download-outline" size={14} color={darkPalette.accent} />
                    <Text style={styles.downloadPackText}>
                      Download Bend Enricher ({BASIC_PITCH_CONTOUR_MODEL.sizeLabel})
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              {/* Phase 3 — Beat This! Small Neural Beat & Downbeat Tracker */}
              <View style={styles.modelTierCard}>
                <View style={styles.aiModelsHeader}>
                  <Text style={styles.modelTierName}>Beat This! Small</Text>
                  <View style={[styles.accelPill, styles.modelBadgeSecondary]}>
                    <Text style={[styles.accelPillText, styles.modelBadgeSecondaryText]}>
                      {formatBytesCompact(BEAT_THIS_PACK_BYTES)} · MIT
                    </Text>
                  </View>
                </View>
                <Text style={styles.aiModelsRow}>
                  Rubato &amp; odd-meter beat/downbeat tracker ·{' '}
                  {beatPackState.status === 'installed'
                    ? 'Installed'
                    : beatPackState.status === 'downloading'
                      ? `Downloading ${Math.round(beatPackState.progress * 100)}%`
                      : beatPackState.status === 'verifying'
                        ? 'Verifying SHA-256…'
                        : beatPackState.status === 'error'
                          ? 'Error'
                          : 'Not installed (uses autocorrelation)'}
                </Text>
                {beatPackState.error ? (
                  <Text style={styles.aiModelsError}>{beatPackState.error}</Text>
                ) : null}
                {beatPackState.status === 'downloading' || beatPackState.status === 'verifying' ? (
                  <View style={styles.aiProgressTrack}>
                    <View
                      style={[
                        styles.aiProgressFill,
                        { width: `${Math.max(4, Math.round(beatPackState.progress * 100))}%` },
                      ]}
                    />
                  </View>
                ) : null}
                {beatPackState.status === 'installed' ? (
                  <Pressable
                    onPress={async () => {
                      const next = await deleteBeatPack();
                      setBeatPackState(next);
                    }}
                    style={styles.deletePackBtn}
                  >
                    <Ionicons name="trash-outline" size={14} color={darkPalette.danger} />
                    <Text style={styles.deletePackText}>Delete Beat This! Pack</Text>
                  </Pressable>
                ) : isMuScriptorDownloadSupportedOnPlatform() ? (
                  beatPackState.status === 'downloading' ? (
                    <Pressable
                      onPress={async () => {
                        await cancelBeatPackDownload();
                        setBeatPackState(INITIAL_BEAT_PACK_STATE);
                      }}
                      style={styles.deletePackBtn}
                    >
                      <Text style={styles.deletePackText}>Cancel Download</Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={() => {
                        void downloadBeatPack(setBeatPackState);
                      }}
                      style={styles.downloadPackBtn}
                    >
                      <Ionicons name="cloud-download-outline" size={14} color={darkPalette.accent} />
                      <Text style={styles.downloadPackText}>
                        Download Beat This! ({formatBytesCompact(BEAT_THIS_PACK_BYTES)})
                      </Text>
                    </Pressable>
                  )
                ) : null}
              </View>

              {/* Phase 3 — Fretting-Transformer Local ONNX Import */}
              <View style={styles.modelTierCard}>
                <View style={styles.aiModelsHeader}>
                  <Text style={styles.modelTierName}>Fretting-Transformer</Text>
                  <View style={[styles.accelPill, styles.modelBadgeSecondary]}>
                    <Text style={[styles.accelPillText, styles.modelBadgeSecondaryText]}>
                      Local ONNX Import
                    </Text>
                  </View>
                </View>
                <Text style={styles.aiModelsRow}>
                  Optional neural guitar fingering (+ Viterbi guardrail) ·{' '}
                  {frettingPackState.status === 'installed'
                    ? `Installed (${formatBytesCompact(frettingPackState.totalBytes)})`
                    : 'Using Viterbi fallback'}
                </Text>
                <Text style={styles.modelTierDesc}>
                  Export fretting_t5_encoder.onnx, fretting_t5_decoder.onnx &amp; tokenizer.json
                  via scripts/export-open-fret-onnx.py.
                </Text>
                {frettingPackState.error ? (
                  <Text style={styles.aiModelsError}>{frettingPackState.error}</Text>
                ) : null}
                {frettingPackState.status === 'installed' ? (
                  <Pressable
                    onPress={async () => {
                      const next = await deleteFrettingPack();
                      setFrettingPackState(next);
                    }}
                    style={styles.deletePackBtn}
                  >
                    <Ionicons name="trash-outline" size={14} color={darkPalette.danger} />
                    <Text style={styles.deletePackText}>Delete Fretting-Transformer</Text>
                  </Pressable>
                ) : isMuScriptorDownloadSupportedOnPlatform() ? (
                  <Pressable
                    onPress={async () => {
                      try {
                        const pick = await DocumentPicker.getDocumentAsync({
                          type: ['*/*'],
                          copyToCacheDirectory: true,
                          multiple: true,
                        });
                        if (pick.canceled || !pick.assets?.length) return;
                        const res = await importFrettingPackAssets(
                          pick.assets.map((a) => ({ uri: a.uri, name: a.name })),
                        );
                        setFrettingPackState(res);
                      } catch (err) {
                        setFrettingPackState({
                          status: 'error',
                          totalBytes: 0,
                          error:
                            err instanceof Error ? err.message : 'Failed to import model files.',
                        });
                      }
                    }}
                    style={styles.downloadPackBtn}
                  >
                    <Ionicons name="folder-open-outline" size={14} color={darkPalette.accent} />
                    <Text style={styles.downloadPackText}>Import Exported ONNX Files</Text>
                  </Pressable>
                ) : null}
              </View>

              <Pressable
                onPress={() => setShowLicenseNotice((v) => !v)}
                style={styles.licenseToggle}
              >
                <Ionicons
                  name={showLicenseNotice ? 'chevron-up' : 'chevron-down'}
                  size={13}
                  color={darkPalette.textMuted}
                />
                <Text style={styles.licenseToggleText}>
                  Model Licenses &amp; Conditions of Use (CC BY-NC 4.0 / Apache-2.0)
                </Text>
              </Pressable>
              {showLicenseNotice ? (
                <View style={styles.licenseBox}>
                  <Text style={styles.licenseText}>{MUSCRIPTOR_CC_BY_NC_NOTICE}</Text>
                  <View style={styles.aiModelsDivider} />
                  <Text style={styles.licenseText}>{BASIC_PITCH_APACHE_NOTICE}</Text>
                </View>
              ) : null}
            </View>
            <View style={styles.modalButtons}>
              <Pressable
                onPress={() => setSettingsModalOpen(false)}
                style={styles.modalBtnPrimary}
              >
                <Text style={styles.modalBtnPrimaryText}>Done</Text>
              </Pressable>
            </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: darkPalette.bg,
  },
  rootRow: {
    flex: 1,
    flexDirection: 'row',
  },
  rootSingle: {
    flexDirection: 'column',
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
  masterSidebar: {
    flex: 0,
    width: 360,
    maxWidth: 360,
    alignSelf: 'stretch',
    borderRightWidth: 1,
    borderRightColor: darkPalette.border,
  },
  detailPane: {
    flex: 1,
    minWidth: 0,
    backgroundColor: darkPalette.bg,
  },
  detailEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 10,
  },
  detailEmptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: darkPalette.text,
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
    color: darkPalette.onAccent,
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
    color: darkPalette.onAccent,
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
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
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
    color: darkPalette.onAccent,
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
  aiModelsDivider: {
    height: 1,
    backgroundColor: darkPalette.border,
    marginVertical: 2,
  },
  aiModelsSubDivider: {
    height: 1,
    backgroundColor: darkPalette.border,
    opacity: 0.55,
    marginVertical: 4,
  },
  aiModelsBox: {
    gap: 6,
  },
  aiModelsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  aiModelsTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: darkPalette.text,
  },
  accelPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  accelPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: darkPalette.accent,
  },
  aiModelsRow: {
    fontSize: 12,
    color: darkPalette.textSecondary,
  },
  aiModelsError: {
    fontSize: 11,
    color: darkPalette.danger,
  },
  aiProgressTrack: {
    width: '100%',
    height: 6,
    borderRadius: 999,
    backgroundColor: darkPalette.surfaceElevated,
    overflow: 'hidden',
  },
  aiProgressFill: {
    height: '100%',
    backgroundColor: darkPalette.accent,
  },
  downloadPackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
    marginTop: 2,
  },
  downloadPackText: {
    fontSize: 12,
    fontWeight: '700',
    color: darkPalette.accent,
  },
  deletePackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    marginTop: 2,
  },
  deletePackText: {
    fontSize: 12,
    fontWeight: '700',
    color: darkPalette.danger,
  },
  modelTierCard: {
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surfaceElevated,
    gap: 5,
    marginTop: 4,
  },
  modelTierName: {
    fontSize: 13,
    fontWeight: '800',
    color: darkPalette.text,
  },
  modelTierDesc: {
    fontSize: 11,
    color: darkPalette.textMuted,
    lineHeight: 15,
  },
  modelBadgeSecondary: {
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surface,
  },
  modelBadgeSecondaryText: {
    color: darkPalette.textSecondary,
  },
  lowRamHint: {
    fontSize: 11,
    color: darkPalette.warning,
    lineHeight: 15,
  },
  modelBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  modelActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  modelActionBtnActive: {
    backgroundColor: darkPalette.accent,
  },
  downloadPackBtnPrimary: {
    backgroundColor: darkPalette.accent,
  },
  licenseToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    marginTop: 4,
  },
  licenseToggleText: {
    fontSize: 11,
    fontWeight: '700',
    color: darkPalette.textMuted,
  },
  licenseBox: {
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.bg,
  },
  licenseText: {
    fontSize: 10,
    color: darkPalette.textMuted,
    lineHeight: 14,
  },
});
