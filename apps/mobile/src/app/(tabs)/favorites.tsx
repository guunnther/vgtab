import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TabCard } from '@/components/TabCard';
import { useLibrary } from '@/context/LibraryContext';
import { darkPalette } from '@/theme/tokens';

export default function FavoritesScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { favorites, imports, isFavorite, toggleFavorite, deleteImport } = useLibrary();
  const [segment, setSegment] = useState<'favorites' | 'imports'>('favorites');

  const records = useMemo(
    () => (segment === 'favorites' ? favorites : imports),
    [segment, favorites, imports],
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

  const numColumns = width >= 860 ? 2 : 1;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Offline Library</Text>
          <Text style={styles.subtitle}>
            Saved tabs & imported files stored on this device
          </Text>
        </View>

        <View style={styles.segmentWrap}>
          <Pressable
            onPress={() => setSegment('favorites')}
            style={[styles.segmentBtn, segment === 'favorites' && styles.segmentActive]}
          >
            <Text
              style={[
                styles.segmentText,
                segment === 'favorites' && styles.segmentTextActive,
              ]}
            >
              Favorites ({favorites.length})
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setSegment('imports')}
            style={[styles.segmentBtn, segment === 'imports' && styles.segmentActive]}
          >
            <Text
              style={[
                styles.segmentText,
                segment === 'imports' && styles.segmentTextActive,
              ]}
            >
              Imported ({imports.length})
            </Text>
          </Pressable>
        </View>

        <FlatList
          key={`fav-cols-${numColumns}`}
          data={records}
          numColumns={numColumns}
          keyExtractor={(item) => item.tab.id}
          contentContainerStyle={styles.listContent}
          columnWrapperStyle={numColumns > 1 ? styles.columnWrap : undefined}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons
                name={segment === 'favorites' ? 'heart-outline' : 'document-outline'}
                size={32}
                color={darkPalette.textMuted}
              />
              <Text style={styles.emptyTitle}>
                {segment === 'favorites'
                  ? 'No saved favorites yet'
                  : 'No imported tabs yet'}
              </Text>
              <Text style={styles.emptyText}>
                {segment === 'favorites'
                  ? 'Tap the heart on any tab to cache it for offline reading.'
                  : 'Head to the Import tab to add local .txt or .gp* files.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={numColumns > 1 ? styles.gridItem : styles.fullItem}>
              <TabCard
                tab={item.tab}
                isFavorite={isFavorite(item.tab.id)}
                offlineBadge={Boolean(item.tab.rawContent || item.hasLocalBinary)}
                onPress={() =>
                  router.push({
                    pathname: '/tab/[id]',
                    params: { id: encodeURIComponent(item.tab.id) },
                  })
                }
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
      </View>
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
    borderRadius: 9,
    alignItems: 'center',
  },
  segmentActive: {
    backgroundColor: darkPalette.accentSoft,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: darkPalette.textMuted,
  },
  segmentTextActive: {
    color: darkPalette.accent,
    fontWeight: '700',
  },
  listContent: { paddingBottom: 28, gap: 10 },
  columnWrap: { gap: 10 },
  gridItem: { flex: 1 },
  fullItem: { width: '100%' },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 56,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: darkPalette.text },
  emptyText: { fontSize: 13, color: darkPalette.textMuted, textAlign: 'center' },
});
