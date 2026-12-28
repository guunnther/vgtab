import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import React, { useMemo } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import {
  DEFAULT_TRACK_MIXER_STATE,
  findSharedPrimaryChannels,
  type ScoreTrackInfo,
  type TrackMixerChannelState,
} from '@/lib/playbackTypes';

export interface TrackMixerContentProps {
  tracks: ScoreTrackInfo[];
  visibleTrackIndex: number;
  trackStates: Record<number, TrackMixerChannelState>;
  onSelectVisibleTrack: (trackIndex: number) => void;
  onToggleMute: (trackIndex: number) => void;
  onToggleSolo: (trackIndex: number) => void;
  onChangeVolume: (trackIndex: number, volume: number, commit?: boolean) => void;
  onResetMixer: () => void;
  compactHeader?: boolean;
}

/**
 * Reusable inline track mixer content shared by both `TrackMixerSheet` (compact modal)
 * and `ReaderStudioPanel`'s docked `Practice` tab on wide/foldable screens.
 */
export function TrackMixerContent({
  tracks,
  visibleTrackIndex,
  trackStates,
  onSelectVisibleTrack,
  onToggleMute,
  onToggleSolo,
  onChangeVolume,
  onResetMixer,
  compactHeader = false,
}: TrackMixerContentProps) {
  const { palette } = useReaderPrefs();
  const sharedChannels = useMemo(
    () => findSharedPrimaryChannels(tracks),
    [tracks],
  );

  return (
    <View style={styles.contentWrap}>
      {compactHeader ? (
        <View style={styles.inlineHeader}>
          <Text style={[styles.inlineTitle, { color: palette.textMuted }]}>
            Tracks ({tracks.length})
          </Text>
          <Pressable
            onPress={onResetMixer}
            style={[styles.resetBtn, { borderColor: palette.border }]}
            accessibilityLabel="Reset all track mute, solo, and volume settings"
          >
            <Text style={[styles.resetText, { color: palette.textSecondary }]}>
              Reset
            </Text>
          </Pressable>
        </View>
      ) : null}

      {tracks.length === 0 ? (
        <Text style={[styles.emptyText, { color: palette.textMuted }]}>
          Load a Guitar Pro score to mix tracks.
        </Text>
      ) : (
        tracks.map((track) => {
          const st = trackStates[track.index] ?? DEFAULT_TRACK_MIXER_STATE;
          const isVisible = track.index === visibleTrackIndex;
          const isShared = sharedChannels.has(track.primaryChannel);

          return (
            <View
              key={track.index}
              style={[
                styles.trackCard,
                {
                  backgroundColor: palette.bg,
                  borderColor: isVisible ? palette.accent : palette.border,
                },
              ]}
            >
              <View style={styles.trackTopRow}>
                <Pressable
                  onPress={() => onSelectVisibleTrack(track.index)}
                  style={[
                    styles.eyeBtn,
                    {
                      borderColor: isVisible ? palette.accent : palette.border,
                      backgroundColor: isVisible ? palette.accentSoft : 'transparent',
                    },
                  ]}
                  accessibilityLabel={`Display ${track.name} tablature`}
                >
                  <Ionicons
                    name={isVisible ? 'eye' : 'eye-outline'}
                    size={15}
                    color={isVisible ? palette.accent : palette.textMuted}
                  />
                </Pressable>

                <View style={styles.trackInfo}>
                  <Text
                    style={[styles.trackName, { color: palette.text }]}
                    numberOfLines={1}
                  >
                    {track.name}
                  </Text>
                  <View style={styles.badgeRow}>
                    <Text style={[styles.trackMeta, { color: palette.textMuted }]}>
                      Ch {track.primaryChannel + 1}
                    </Text>
                    {track.isPercussion ? (
                      <View
                        style={[
                          styles.miniBadge,
                          {
                            backgroundColor: palette.accentAltSoft,
                            borderColor: palette.accentAlt,
                          },
                        ]}
                      >
                        <Text style={[styles.miniBadgeText, { color: palette.accentAlt }]}>
                          Drums
                        </Text>
                      </View>
                    ) : null}
                    {isShared ? (
                      <View
                        style={[
                          styles.miniBadge,
                          {
                            backgroundColor: palette.warningSoft,
                            borderColor: palette.warning,
                          },
                        ]}
                      >
                        <Text style={[styles.miniBadgeText, { color: palette.warning }]}>
                          Shared MIDI channel
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                <View style={styles.msGroup}>
                  <Pressable
                    onPress={() => onToggleMute(track.index)}
                    style={[
                      styles.msBtn,
                      {
                        borderColor: st.muted ? palette.danger : palette.border,
                        backgroundColor: st.muted
                          ? 'rgba(248, 113, 113, 0.16)'
                          : 'transparent',
                      },
                    ]}
                    accessibilityLabel={`Mute ${track.name}`}
                  >
                    <Text
                      style={[
                        styles.msText,
                        { color: st.muted ? palette.danger : palette.textSecondary },
                      ]}
                    >
                      M
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => onToggleSolo(track.index)}
                    style={[
                      styles.msBtn,
                      {
                        borderColor: st.solo ? palette.accent : palette.border,
                        backgroundColor: st.solo ? palette.accentSoft : 'transparent',
                      },
                    ]}
                    accessibilityLabel={`Solo ${track.name}`}
                  >
                    <Text
                      style={[
                        styles.msText,
                        { color: st.solo ? palette.accent : palette.textSecondary },
                      ]}
                    >
                      S
                    </Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.volumeRow}>
                <Ionicons
                  name={st.muted || st.volume === 0 ? 'volume-mute-outline' : 'volume-medium-outline'}
                  size={14}
                  color={palette.textMuted}
                />
                <Slider
                  style={styles.slider}
                  minimumValue={0}
                  maximumValue={2}
                  step={0.05}
                  value={st.volume}
                  onValueChange={(val) => onChangeVolume(track.index, val, false)}
                  onSlidingComplete={(val) => onChangeVolume(track.index, val, true)}
                  minimumTrackTintColor={st.muted ? palette.textMuted : palette.accent}
                  maximumTrackTintColor={palette.border}
                  thumbTintColor={st.muted ? palette.textMuted : palette.accent}
                  accessibilityLabel={`${track.name} volume`}
                />
                <Text style={[styles.volumeText, { color: palette.textSecondary }]}>
                  {Math.round(st.volume * 100)}%
                </Text>
              </View>
            </View>
          );
        })
      )}
    </View>
  );
}

interface TrackMixerSheetProps extends TrackMixerContentProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * Theme-aware slide-up multi-track mixer for Guitar Pro scores.
 * Allows switching the displayed staff, muting/soloing individual tracks,
 * and adjusting per-track volume (0–200%).
 */
export function TrackMixerSheet({
  visible,
  onClose,
  tracks,
  visibleTrackIndex,
  trackStates,
  onSelectVisibleTrack,
  onToggleMute,
  onToggleSolo,
  onChangeVolume,
  onResetMixer,
}: TrackMixerSheetProps) {
  const { palette } = useReaderPrefs();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: palette.border }]} />

          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Ionicons name="options" size={18} color={palette.accent} />
              <Text style={[styles.title, { color: palette.text }]}>
                Track Mixer
              </Text>
              <Text style={[styles.countText, { color: palette.textMuted }]}>
                ({tracks.length})
              </Text>
            </View>
            <View style={styles.headerActions}>
              <Pressable
                onPress={onResetMixer}
                style={[styles.resetBtn, { borderColor: palette.border }]}
                accessibilityLabel="Reset all track mute, solo, and volume settings"
              >
                <Text style={[styles.resetText, { color: palette.textSecondary }]}>
                  Reset
                </Text>
              </Pressable>
              <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close track mixer">
                <Ionicons name="close" size={22} color={palette.textSecondary} />
              </Pressable>
            </View>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <TrackMixerContent
              tracks={tracks}
              visibleTrackIndex={visibleTrackIndex}
              trackStates={trackStates}
              onSelectVisibleTrack={onSelectVisibleTrack}
              onToggleMute={onToggleMute}
              onToggleSolo={onToggleSolo}
              onChangeVolume={onChangeVolume}
              onResetMixer={onResetMixer}
            />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    maxHeight: '78%',
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
  },
  countText: {
    fontSize: 14,
    fontWeight: '600',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  resetBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  resetText: {
    fontSize: 12,
    fontWeight: '700',
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    gap: 8,
    paddingBottom: 6,
  },
  contentWrap: {
    gap: 8,
  },
  inlineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  inlineTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  emptyText: {
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 18,
  },
  trackCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 4,
  },
  trackTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eyeBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackInfo: {
    flex: 1,
    gap: 2,
  },
  trackName: {
    fontSize: 13,
    fontWeight: '700',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  trackMeta: {
    fontSize: 10,
    fontWeight: '600',
  },
  miniBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    borderWidth: 1,
  },
  miniBadgeText: {
    fontSize: 9,
    fontWeight: '700',
  },
  msGroup: {
    flexDirection: 'row',
    gap: 5,
  },
  msBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  msText: {
    fontSize: 12,
    fontWeight: '800',
  },
  volumeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  slider: {
    flex: 1,
    height: 26,
  },
  volumeText: {
    fontSize: 11,
    fontWeight: '700',
    minWidth: 38,
    textAlign: 'right',
  },
});
