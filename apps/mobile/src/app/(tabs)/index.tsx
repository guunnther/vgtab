import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { DifficultyTier, TabSortOption } from '@vgtab/shared';
import { FilterChips } from '@/components/FilterChips';
import { TabCard } from '@/components/TabCard';
import { useLibrary } from '@/context/LibraryContext';
import {
  clearCacheAndResync,
  fetchSyncStatus,
  fetchTabs,
  getApiBaseUrl,
  isStandaloneMode,
  loadSavedApiBaseUrl,
  setApiBaseUrl,
  triggerSync,
} from '@/lib/api';
import { darkPalette } from '@/theme/tokens';

const CONSOLE_FILTERS = ['All', 'N64', 'SNES', 'NES', 'Genesis', 'GBA', 'PS1', 'PC'];
const FORMAT_FILTERS = ['All', 'ASCII', 'Guitar Pro'];
const DIFFICULTY_FILTERS: DifficultyTier[] = ['All', 'Beginner', 'Intermediate', 'Advanced'];
const SORT_LABELS: Record<string, TabSortOption> = {
  Default: 'default',
  'Easy → Hard': 'difficulty_asc',
  'Hard → Easy': 'difficulty_desc',
  'Top Rated': 'quality_desc',
};
const SORT_CHIPS = Object.keys(SORT_LABELS);

export default function BrowseScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const { isFavorite, toggleFavorite } = useLibrary();

  const [queryInput, setQueryInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedConsole, setSelectedConsole] = useState('All');
  const [selectedFormat, setSelectedFormat] = useState('All');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyTier>('All');
  const [selectedSortLabel, setSelectedSortLabel] = useState<string>('Default');
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [serverUrlDraft, setServerUrlDraft] = useState(getApiBaseUrl());
  const [apiReady, setApiReady] = useState(false);

  useEffect(() => {
    loadSavedApiBaseUrl()
      .then((url) => setServerUrlDraft(url))
      .finally(() => setApiReady(true));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(queryInput), 280);
    return () => clearTimeout(timer);
  }, [queryInput]);

  // Reset pagination when filters/search change
  useEffect(() => {
    setVisibleLimit(60);
  }, [debouncedQuery, selectedConsole, selectedFormat, selectedDifficulty, selectedSortLabel]);

  const selectedSort = SORT_LABELS[selectedSortLabel] ?? 'default';

  const { data: syncStatus, refetch: refetchSync } = useQuery({
    queryKey: ['sync-status'],
    queryFn: fetchSyncStatus,
    enabled: apiReady,
    refetchInterval: (query) =>
      query.state.data?.state === 'syncing' ? 2000 : false,
  });

  const prevTotalRef = useRef<number>(0);
  useEffect(() => {
    if (!syncStatus) return;
    if (syncStatus.totalIndexed > prevTotalRef.current) {
      prevTotalRef.current = syncStatus.totalIndexed;
      queryClient.invalidateQueries({ queryKey: ['tabs'] });
    }
  }, [syncStatus, queryClient]);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: [
      'tabs',
      debouncedQuery,
      selectedConsole,
      selectedFormat,
      selectedDifficulty,
      selectedSort,
      visibleLimit,
    ],
    enabled: apiReady,
    queryFn: () =>
      fetchTabs({
        q: debouncedQuery,
        console: selectedConsole,
        format: selectedFormat,
        difficulty: selectedDifficulty,
        sort: selectedSort,
        limit: visibleLimit,
      }),
  });

  const handleSaveServerUrl = async () => {
    const saved = await setApiBaseUrl(serverUrlDraft);
    setServerUrlDraft(saved);
    setServerModalOpen(false);
    await queryClient.invalidateQueries({ queryKey: ['tabs'] });
    await queryClient.invalidateQueries({ queryKey: ['sync-status'] });
  };

  const handleManualSync = async () => {
    try {
      await triggerSync(0);
      refetchSync();
    } catch {
      // Non-fatal
    }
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

  const numColumns = width >= 860 ? 2 : 1;

  const consoleOptions = useMemo(() => {
    const set = new Set<string>(CONSOLE_FILTERS);
    for (const tab of data?.tabs ?? []) {
      if (tab.console) set.add(tab.console);
    }
    return Array.from(set);
  }, [data]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <View style={styles.logoMark}>
              <Ionicons name="musical-notes" size={18} color="#0B0E14" />
            </View>
            <View>
              <Text style={styles.brandTitle}>VGTab</Text>
              <Text style={styles.brandSubtitle}>
                Video Game Guitar Tab Library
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
            placeholder="Search games, songs, or composers…"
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

        {/* Filter Chips */}
        <View style={styles.filters}>
          <FilterChips
            items={consoleOptions}
            selected={selectedConsole}
            onSelect={setSelectedConsole}
            accessibilityLabel="Filter by console"
          />
          <FilterChips
            items={FORMAT_FILTERS}
            selected={selectedFormat}
            onSelect={setSelectedFormat}
            accessibilityLabel="Filter by format"
          />
          <FilterChips
            items={DIFFICULTY_FILTERS}
            selected={selectedDifficulty}
            onSelect={(item) => setSelectedDifficulty(item as DifficultyTier)}
            accessibilityLabel="Filter by difficulty"
          />
          <FilterChips
            items={SORT_CHIPS}
            selected={selectedSortLabel}
            onSelect={setSelectedSortLabel}
            accessibilityLabel="Sort tabs"
          />
        </View>

        {/* Partial source warning banner */}
        {data?.warnings?.length ? (
          <View style={styles.warningBanner}>
            <Ionicons name="warning-outline" size={15} color={darkPalette.warning} />
            <Text style={styles.warningText} numberOfLines={2}>
              {data.warnings[0]}
            </Text>
          </View>
        ) : null}

        {/* Content */}
        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="small" color={darkPalette.accent} />
            <Text style={styles.centerText}>Loading tabs…</Text>
          </View>
        ) : error ? (
          <View style={styles.center}>
            <Ionicons name="cloud-offline-outline" size={30} color={darkPalette.warning} />
            <Text style={styles.emptyTitle}>Cannot reach VGTab API</Text>
            <Text style={styles.centerText}>
              Target: {getApiBaseUrl()}{'\n'}Set your PC LAN IP (e.g. http://192.168.1.219:8787) or use Favorites offline.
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
            key={`cols-${numColumns}`}
            data={data?.tabs ?? []}
            numColumns={numColumns}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            columnWrapperStyle={numColumns > 1 ? styles.columnWrap : undefined}
            ListHeaderComponent={
              <Text style={styles.resultCount}>
                {data?.hasMore
                  ? `Showing ${data.tabs.length} of ${data.total} tabs`
                  : `${data?.total ?? 0} ${data?.total === 1 ? 'tab' : 'tabs'} found`}
              </Text>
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
                  Try clearing a filter chip or searching another game title.
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <View style={numColumns > 1 ? styles.gridItem : styles.fullItem}>
                <TabCard
                  tab={item}
                  isFavorite={isFavorite(item.id)}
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
                  await clearCacheAndResync();
                  setServerModalOpen(false);
                  await queryClient.invalidateQueries({ queryKey: ['tabs'] });
                  await queryClient.invalidateQueries({ queryKey: ['sync-status'] });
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
    paddingTop: 12,
    gap: 10,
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
  logoMark: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: darkPalette.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: darkPalette.text,
    letterSpacing: -0.3,
  },
  brandSubtitle: {
    fontSize: 12,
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
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: darkPalette.text,
    paddingVertical: 0,
  },
  filters: {
    gap: 6,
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
    borderColor: 'rgba(245, 158, 11, 0.3)',
  },
  warningText: {
    fontSize: 12,
    color: darkPalette.warning,
    flex: 1,
  },
  resultCount: {
    fontSize: 12,
    fontWeight: '600',
    color: darkPalette.textMuted,
    marginBottom: 4,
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
    color: '#0B0E14',
  },
  clearCacheBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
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
