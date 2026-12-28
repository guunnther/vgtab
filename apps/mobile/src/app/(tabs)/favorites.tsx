import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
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
import { TabCard } from '@/components/TabCard';
import { useLibrary } from '@/context/LibraryContext';
import {
  MASTERY_META,
  MASTERY_ORDER,
  type MasteryStatus,
} from '@/lib/repertoireHelpers';
import { darkPalette } from '@/theme/tokens';

type LibrarySegment = 'favorites' | 'setlists' | 'imports';
type MasteryFilter = 'all' | MasteryStatus;

export default function LibraryScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const {
    favorites,
    imports,
    setlists,
    practiceLog,
    recentPractice,
    isFavorite,
    toggleFavorite,
    deleteImport,
    createSetlist,
    renameSetlist,
    deleteSetlist,
    removeTabFromSetlist,
    reorderSetlist,
    resolveTabSummary,
  } = useLibrary();

  const [segment, setSegment] = useState<LibrarySegment>('favorites');
  const [masteryFilter, setMasteryFilter] = useState<MasteryFilter>('all');
  const [expandedSetlistId, setExpandedSetlistId] = useState<string | null>(null);
  const [setlistModalOpen, setSetlistModalOpen] = useState(false);
  const [editingSetlistId, setEditingSetlistId] = useState<string | null>(null);
  const [setlistNameInput, setSetlistNameInput] = useState('');

  const filteredFavorites = useMemo(() => {
    if (masteryFilter === 'all') return favorites;
    return favorites.filter(
      (rec) => practiceLog[rec.tab.id]?.mastery === masteryFilter,
    );
  }, [favorites, masteryFilter, practiceLog]);

  const records = useMemo(
    () => (segment === 'favorites' ? filteredFavorites : imports),
    [segment, filteredFavorites, imports],
  );

  const confirmDeleteImport = (id: string, songTitle: string) => {
    if (Platform.OS === 'web') {
      const ok =
        typeof window !== 'undefined' && typeof window.confirm === 'function'
          ? window.confirm(`Permanently delete "${songTitle}" from your imported library?`)
          : true;
      if (ok) void deleteImport(id);
      return;
    }
    Alert.alert(
      'Delete Imported Tab',
      `Permanently remove "${songTitle}" from this device?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => void deleteImport(id) },
      ],
    );
  };

  const confirmDeleteSetlist = (id: string, name: string) => {
    if (Platform.OS === 'web') {
      const ok =
        typeof window !== 'undefined' && typeof window.confirm === 'function'
          ? window.confirm(`Delete setlist "${name}"? Tabs will stay in your library.`)
          : true;
      if (ok) void deleteSetlist(id);
      return;
    }
    Alert.alert(
      'Delete Setlist',
      `Delete "${name}"? Tabs remain saved in your library.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => void deleteSetlist(id) },
      ],
    );
  };

  const openCreateSetlist = () => {
    setEditingSetlistId(null);
    setSetlistNameInput('');
    setSetlistModalOpen(true);
  };

  const openRenameSetlist = (id: string, currentName: string) => {
    setEditingSetlistId(id);
    setSetlistNameInput(currentName);
    setSetlistModalOpen(true);
  };

  const handleSaveSetlistModal = async () => {
    const clean = setlistNameInput.trim();
    if (!clean) return;
    if (editingSetlistId) {
      await renameSetlist(editingSetlistId, clean);
    } else {
      const created = await createSetlist(clean);
      setExpandedSetlistId(created.id);
    }
    setSetlistModalOpen(false);
    setSetlistNameInput('');
    setEditingSetlistId(null);
  };

  const openTab = (tabId: string) => {
    router.push({
      pathname: '/tab/[id]',
      params: { id: encodeURIComponent(tabId) },
    });
  };

  const numColumns = width >= 860 ? 2 : 1;

  const favoritesHeader =
    segment === 'favorites' ? (
      <View style={styles.headerBlock}>
        {recentPractice.length > 0 ? (
          <View style={styles.recentSection}>
            <Text style={styles.sectionLabel}>Recently Practiced</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.recentStrip}
            >
              {recentPractice.map((rec) => {
                const mMeta = rec.mastery ? MASTERY_META[rec.mastery] : null;
                return (
                  <Pressable
                    key={rec.tabId}
                    onPress={() => openTab(rec.tabId)}
                    style={styles.recentCard}
                  >
                    <View style={styles.recentTopRow}>
                      <View
                        style={[
                          styles.masteryDot,
                          { backgroundColor: mMeta ? mMeta.color : darkPalette.border },
                        ]}
                      />
                      <Text style={styles.recentConsole} numberOfLines={1}>
                        {rec.tabSnapshot.console}
                      </Text>
                      {rec.lastTempoPct ? (
                        <Text style={styles.recentTempo}>{rec.lastTempoPct}%</Text>
                      ) : null}
                    </View>
                    <Text style={styles.recentTitle} numberOfLines={1}>
                      {rec.tabSnapshot.songTitle}
                    </Text>
                    <Text style={styles.recentGame} numberOfLines={1}>
                      {rec.tabSnapshot.game}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterChipsRow}
        >
          {(['all', ...MASTERY_ORDER] as MasteryFilter[]).map((key) => {
            const active = masteryFilter === key;
            const meta = key === 'all' ? null : MASTERY_META[key];
            return (
              <Pressable
                key={key}
                onPress={() => setMasteryFilter(key)}
                style={[
                  styles.filterChip,
                  active && {
                    borderColor: meta ? meta.color : darkPalette.accent,
                    backgroundColor: meta ? darkPalette.surfaceElevated : darkPalette.accentSoft,
                  },
                ]}
              >
                {meta ? (
                  <View style={[styles.masteryDot, { backgroundColor: meta.color }]} />
                ) : null}
                <Text
                  style={[
                    styles.filterChipText,
                    active && { color: meta ? meta.color : darkPalette.accent },
                  ]}
                >
                  {meta ? meta.shortLabel : 'All'}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    ) : null;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Library</Text>
          <Text style={styles.subtitle}>
            Offline favorites, setlists, practice log &amp; imported tabs
          </Text>
        </View>

        <View style={styles.segmentWrap}>
          {(
            [
              ['favorites', `Favorites (${favorites.length})`],
              ['setlists', `Setlists (${setlists.length})`],
              ['imports', `Imports (${imports.length})`],
            ] as const
          ).map(([key, label]) => (
            <Pressable
              key={key}
              onPress={() => setSegment(key)}
              style={[styles.segmentBtn, segment === key && styles.segmentActive]}
            >
              <Text
                style={[
                  styles.segmentText,
                  segment === key && styles.segmentTextActive,
                ]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>

        {segment === 'setlists' ? (
          <ScrollView contentContainerStyle={styles.setlistsScroll}>
            <Pressable onPress={openCreateSetlist} style={styles.newSetlistBtn}>
              <Ionicons name="add-circle-outline" size={18} color={darkPalette.onAccent} />
              <Text style={styles.newSetlistText}>New Setlist</Text>
            </Pressable>

            {setlists.length === 0 ? (
              <View style={styles.empty}>
                <Ionicons name="albums-outline" size={32} color={darkPalette.textMuted} />
                <Text style={styles.emptyTitle}>No setlists yet</Text>
                <Text style={styles.emptyText}>
                  Group songs for practice routines, gigs, or game soundtracks.
                </Text>
              </View>
            ) : (
              setlists.map((sl) => {
                const expanded = expandedSetlistId === sl.id;
                return (
                  <View key={sl.id} style={styles.setlistCard}>
                    <Pressable
                      onPress={() => setExpandedSetlistId(expanded ? null : sl.id)}
                      style={styles.setlistHeader}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.setlistTitle}>{sl.name}</Text>
                        <Text style={styles.setlistSub}>
                          {sl.tabIds.length} {sl.tabIds.length === 1 ? 'tab' : 'tabs'}
                        </Text>
                      </View>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          openRenameSetlist(sl.id, sl.name);
                        }}
                        hitSlop={8}
                        style={styles.smallIconBtn}
                        accessibilityLabel={`Rename ${sl.name}`}
                      >
                        <Ionicons name="pencil-outline" size={16} color={darkPalette.textSecondary} />
                      </Pressable>
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          confirmDeleteSetlist(sl.id, sl.name);
                        }}
                        hitSlop={8}
                        style={styles.smallIconBtn}
                        accessibilityLabel={`Delete ${sl.name}`}
                      >
                        <Ionicons name="trash-outline" size={16} color={darkPalette.danger} />
                      </Pressable>
                      <Ionicons
                        name={expanded ? 'chevron-up' : 'chevron-down'}
                        size={18}
                        color={darkPalette.textMuted}
                      />
                    </Pressable>

                    {expanded ? (
                      <View style={styles.setlistItems}>
                        {sl.tabIds.length === 0 ? (
                          <Text style={styles.emptySetlistText}>
                            Open any tab and tap &ldquo;Mastery &amp; Setlists&rdquo; to add it here.
                          </Text>
                        ) : (
                          sl.tabIds.map((tabId, idx) => {
                            const summary = resolveTabSummary(tabId);
                            const mMeta = practiceLog[tabId]?.mastery
                              ? MASTERY_META[practiceLog[tabId]!.mastery!]
                              : null;
                            return (
                              <View key={tabId} style={styles.setlistItemRow}>
                                <Pressable
                                  onPress={() => openTab(tabId)}
                                  style={styles.setlistItemMain}
                                >
                                  <View
                                    style={[
                                      styles.masteryDot,
                                      { backgroundColor: mMeta ? mMeta.color : darkPalette.border },
                                    ]}
                                  />
                                  <View style={{ flex: 1 }}>
                                    <Text style={styles.setlistItemTitle} numberOfLines={1}>
                                      {summary?.songTitle ?? tabId}
                                    </Text>
                                    {summary ? (
                                      <Text style={styles.setlistItemSub} numberOfLines={1}>
                                        {summary.game} • {summary.console}
                                      </Text>
                                    ) : null}
                                  </View>
                                </Pressable>
                                <Pressable
                                  onPress={() => void reorderSetlist(sl.id, idx, idx - 1)}
                                  disabled={idx === 0}
                                  hitSlop={6}
                                  style={[styles.smallIconBtn, idx === 0 && { opacity: 0.3 }]}
                                  accessibilityLabel="Move item up"
                                >
                                  <Ionicons name="arrow-up" size={15} color={darkPalette.textSecondary} />
                                </Pressable>
                                <Pressable
                                  onPress={() => void reorderSetlist(sl.id, idx, idx + 1)}
                                  disabled={idx === sl.tabIds.length - 1}
                                  hitSlop={6}
                                  style={[
                                    styles.smallIconBtn,
                                    idx === sl.tabIds.length - 1 && { opacity: 0.3 },
                                  ]}
                                  accessibilityLabel="Move item down"
                                >
                                  <Ionicons name="arrow-down" size={15} color={darkPalette.textSecondary} />
                                </Pressable>
                                <Pressable
                                  onPress={() => void removeTabFromSetlist(sl.id, tabId)}
                                  hitSlop={6}
                                  style={styles.smallIconBtn}
                                  accessibilityLabel="Remove from setlist"
                                >
                                  <Ionicons name="close-outline" size={17} color={darkPalette.danger} />
                                </Pressable>
                              </View>
                            );
                          })
                        )}
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </ScrollView>
        ) : (
          <FlatList
            key={`lib-cols-${numColumns}-${segment}`}
            data={records}
            numColumns={numColumns}
            keyExtractor={(item) => item.tab.id}
            contentContainerStyle={styles.listContent}
            columnWrapperStyle={numColumns > 1 ? styles.columnWrap : undefined}
            ListHeaderComponent={favoritesHeader}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Ionicons
                  name={segment === 'favorites' ? 'heart-outline' : 'document-outline'}
                  size={32}
                  color={darkPalette.textMuted}
                />
                <Text style={styles.emptyTitle}>
                  {segment === 'favorites'
                    ? masteryFilter === 'all'
                      ? 'No saved favorites yet'
                      : `No favorites marked "${MASTERY_META[masteryFilter].shortLabel}"`
                    : 'No imported tabs yet'}
                </Text>
                <Text style={styles.emptyText}>
                  {segment === 'favorites'
                    ? masteryFilter === 'all'
                      ? 'Tap the heart on any tab to cache it for offline reading.'
                      : 'Open a tab and tap Mastery & Setlists to update its status.'
                    : 'Head to the Import tab to add local tab or score files.'}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <View style={numColumns > 1 ? styles.gridItem : styles.fullItem}>
                <TabCard
                  tab={item.tab}
                  isFavorite={isFavorite(item.tab.id)}
                  offlineBadge={Boolean(item.tab.rawContent || item.hasLocalBinary)}
                  onPress={() => openTab(item.tab.id)}
                  onToggleFavorite={() => toggleFavorite(item.tab)}
                  onDelete={
                    segment === 'imports'
                      ? () => confirmDeleteImport(item.tab.id, item.tab.songTitle)
                      : undefined
                  }
                />
              </View>
            )}
          />
        )}
      </View>

      <Modal
        visible={setlistModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSetlistModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setSetlistModalOpen(false)}
          />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {editingSetlistId ? 'Rename Setlist' : 'New Setlist'}
            </Text>
            <TextInput
              value={setlistNameInput}
              onChangeText={setSetlistNameInput}
              autoFocus
              placeholder="e.g. Boss Battle Practice"
              placeholderTextColor={darkPalette.textMuted}
              returnKeyType="done"
              onSubmitEditing={() => void handleSaveSetlistModal()}
              style={styles.modalInput}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setSetlistModalOpen(false)}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleSaveSetlistModal()}
                disabled={!setlistNameInput.trim()}
                style={[
                  styles.modalSaveBtn,
                  !setlistNameInput.trim() && { opacity: 0.45 },
                ]}
              >
                <Text style={styles.modalSaveText}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: darkPalette.bg },
  container: {
    flex: 1,
    width: '100%',
    maxWidth: 1080,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingTop: 14,
    gap: 12,
  },
  header: { gap: 2 },
  title: { fontSize: 22, fontWeight: '800', color: darkPalette.text },
  subtitle: { fontSize: 13, color: darkPalette.textMuted },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: darkPalette.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: darkPalette.border,
    padding: 3,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: 'center',
  },
  segmentActive: {
    backgroundColor: darkPalette.accentSoft,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '600',
    color: darkPalette.textMuted,
  },
  segmentTextActive: {
    color: darkPalette.accent,
    fontWeight: '700',
  },
  headerBlock: {
    gap: 10,
    marginBottom: 4,
  },
  recentSection: {
    gap: 6,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: darkPalette.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  recentStrip: {
    gap: 8,
    paddingBottom: 2,
  },
  recentCard: {
    width: 152,
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 11,
    padding: 10,
    gap: 3,
  },
  recentTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  recentConsole: {
    fontSize: 10,
    fontWeight: '700',
    color: darkPalette.textMuted,
    flex: 1,
  },
  recentTempo: {
    fontSize: 10,
    fontWeight: '800',
    color: darkPalette.accentAlt,
  },
  recentTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: darkPalette.text,
  },
  recentGame: {
    fontSize: 11,
    color: darkPalette.accent,
  },
  filterChipsRow: {
    gap: 6,
    paddingBottom: 2,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surface,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: darkPalette.textSecondary,
  },
  masteryDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
  },
  listContent: { paddingBottom: 28, gap: 10 },
  columnWrap: { gap: 10 },
  gridItem: { flex: 1 },
  fullItem: { width: '100%' },
  setlistsScroll: { gap: 10, paddingBottom: 28 },
  newSetlistBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: darkPalette.accent,
    borderRadius: 12,
    paddingVertical: 11,
  },
  newSetlistText: {
    fontSize: 14,
    fontWeight: '800',
    color: darkPalette.onAccent,
  },
  setlistCard: {
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 14,
    overflow: 'hidden',
  },
  setlistHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 13,
  },
  setlistTitle: { fontSize: 15, fontWeight: '800', color: darkPalette.text },
  setlistSub: { fontSize: 12, color: darkPalette.textMuted },
  smallIconBtn: {
    padding: 4,
  },
  setlistItems: {
    borderTopWidth: 1,
    borderTopColor: darkPalette.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
  },
  emptySetlistText: {
    fontSize: 12,
    color: darkPalette.textMuted,
    fontStyle: 'italic',
    paddingVertical: 6,
  },
  setlistItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: darkPalette.bg,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  setlistItemMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  setlistItemTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: darkPalette.text,
  },
  setlistItemSub: {
    fontSize: 11,
    color: darkPalette.textMuted,
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 52,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: darkPalette.text },
  emptyText: { fontSize: 13, color: darkPalette.textMuted, textAlign: 'center' },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: darkPalette.surface,
    borderWidth: 1,
    borderColor: darkPalette.border,
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: darkPalette.text },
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
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  modalCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: darkPalette.border,
  },
  modalCancelText: { fontSize: 13, fontWeight: '700', color: darkPalette.textSecondary },
  modalSaveBtn: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: darkPalette.accent,
  },
  modalSaveText: { fontSize: 13, fontWeight: '800', color: darkPalette.onAccent },
});
