import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  GUITAR_VOICES,
  calculateMaxCharsPerLine,
  compileAsciiToAlphaTex,
  formatStaffBlock,
  parseAsciiTab,
  reflowStaff,
  type PlaybackFeel,
} from '@vgtab/shared';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { monoFontFamily } from '@/theme/tokens';
import {
  HiddenSynthBridge,
  type HiddenSynthBridgeHandle,
} from './HiddenSynthBridge';

const KEEP_AWAKE_TAG = 'vgtab-ascii-reader';

interface AsciiTabReaderProps {
  rawContent: string;
  title?: string;
  tuningHint?: string;
  headerSlot?: React.ReactNode;
}

function isSectionHeader(line: string): boolean {
  const trimmed = line.trim();
  return (
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    /^(Intro|Verse|Chorus|Bridge|Outro|Solo|Main Theme|Part \d+)/i.test(trimmed)
  );
}

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function AsciiTabReader({
  rawContent,
  title,
  tuningHint,
  headerSlot,
}: AsciiTabReaderProps) {
  const {
    palette,
    fontSize,
    isDarkMode,
    keepAwake,
    autoScrollSpeed,
    incrementFontSize,
    decrementFontSize,
    toggleDarkMode,
    toggleKeepAwake,
    setAutoScrollSpeed,
  } = useReaderPrefs();

  const insets = useSafeAreaInsets();
  const [containerWidth, setContainerWidth] = useState(390);
  const [isAutoScrolling, setIsAutoScrolling] = useState(false);

  // Audio synthesis state
  const synthRef = useRef<HiddenSynthBridgeHandle>(null);
  const [audioDrawerOpen, setAudioDrawerOpen] = useState(false);
  const [voiceId, setVoiceId] = useState<(typeof GUITAR_VOICES)[number]['id']>('steel');
  const [feel, setFeel] = useState<PlaybackFeel>('normal');
  const [playerReady, setPlayerReady] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [looping, setLooping] = useState(false);
  const [metronome, setMetronome] = useState(false);
  const [countIn, setCountIn] = useState(false);
  const [activeBarIndex, setActiveBarIndex] = useState(-1);
  const [audioPosition, setAudioPosition] = useState({ current: 0, end: 0 });
  const [audioError, setAudioError] = useState<string | null>(null);

  const selectedVoice =
    GUITAR_VOICES.find((v) => v.id === voiceId) ?? GUITAR_VOICES[0];

  const compiled = useMemo(
    () =>
      compileAsciiToAlphaTex(rawContent, {
        title: title ?? 'VGTab ASCII Preview',
        tuningHint,
        program: selectedVoice.program,
        feel,
      }),
    [rawContent, title, tuningHint, selectedVoice.program, feel],
  );

  const [bpm, setBpm] = useState(compiled.detectedBpm || 110);
  useEffect(() => {
    setBpm(compiled.detectedBpm || 110);
  }, [compiled.detectedBpm]);

  // Apply live BPM changes smoothly via playbackSpeed multiplier (no score reload!)
  useEffect(() => {
    if (!playerReady) return;
    const base = Math.max(40, compiled.detectedBpm || 110);
    synthRef.current?.setSpeed(bpm / base);
  }, [bpm, compiled.detectedBpm, playerReady]);

  const activeStaffIndex =
    activeBarIndex >= 0 && activeBarIndex < compiled.barToStaffMap.length
      ? compiled.barToStaffMap[activeBarIndex].staffIndex
      : -1;

  const staffYOffsetsRef = useRef<Record<number, number>>({});
  const scrollRef = useRef<ScrollView>(null);
  const scrollOffsetRef = useRef(0);
  const maxScrollRef = useRef(0);
  const viewportHeightRef = useRef(0);
  const contentHeightRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);
  const speedRef = useRef(autoScrollSpeed);

  useEffect(() => {
    speedRef.current = autoScrollSpeed;
  }, [autoScrollSpeed]);

  // Auto-scroll smoothly to keep the currently playing staff in view
  useEffect(() => {
    if (!isPlayingAudio || activeStaffIndex < 0) return;
    const targetY = staffYOffsetsRef.current[activeStaffIndex];
    if (typeof targetY === 'number') {
      const desiredY = Math.max(0, targetY - 64);
      scrollRef.current?.scrollTo({ y: desiredY, animated: true });
    }
  }, [isPlayingAudio, activeStaffIndex]);

  // Keep-screen-awake effect (safely guarded on web)
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (keepAwake || isPlayingAudio) {
      activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    } else {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
    }
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
    };
  }, [keepAwake, isPlayingAudio]);

  // Smooth requestAnimationFrame manual auto-scroll loop
  useEffect(() => {
    if (!isAutoScrolling) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastFrameTimeRef.current = null;
      return;
    }

    const tick = (now: number) => {
      if (lastFrameTimeRef.current === null) {
        lastFrameTimeRef.current = now;
      }
      const dtSec = Math.min(0.1, (now - lastFrameTimeRef.current) / 1000);
      lastFrameTimeRef.current = now;

      const maxOffset = Math.max(0, contentHeightRef.current - viewportHeightRef.current);
      maxScrollRef.current = maxOffset;

      const nextY = scrollOffsetRef.current + speedRef.current * dtSec;
      if (maxOffset > 0 && nextY >= maxOffset) {
        scrollOffsetRef.current = maxOffset;
        scrollRef.current?.scrollTo({ y: maxOffset, animated: false });
        setIsAutoScrolling(false);
        return;
      }

      scrollOffsetRef.current = nextY;
      scrollRef.current?.scrollTo({ y: nextY, animated: false });
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isAutoScrolling]);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    if (width > 0) {
      setContainerWidth(width);
      viewportHeightRef.current = event.nativeEvent.layout.height;
    }
  }, []);

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
  }, []);

  const effectiveWidth = Math.min(containerWidth, 920);
  const maxCharsPerLine = useMemo(
    () => calculateMaxCharsPerLine(effectiveWidth, fontSize, 52, 0.62),
    [effectiveWidth, fontSize],
  );

  const parsedBlocks = useMemo(() => parseAsciiTab(rawContent), [rawContent]);

  const renderedBlocks = useMemo(() => {
    type RenderedItem =
      | { key: string; type: 'text'; lines: string[]; blockIndex: number }
      | {
          key: string;
          type: 'staff';
          text: string;
          blockIndex: number;
          isFirstChunk: boolean;
        };
    const out: RenderedItem[] = [];
    parsedBlocks.forEach((block, idx) => {
      if (block.type === 'text') {
        out.push({ key: `text-${idx}`, type: 'text', lines: block.lines, blockIndex: idx });
        return;
      }
      const chunks = reflowStaff(block, maxCharsPerLine);
      chunks.forEach((chunk, chunkIdx) => {
        out.push({
          key: `staff-${idx}-${chunkIdx}`,
          type: 'staff',
          text: formatStaffBlock(chunk),
          blockIndex: idx,
          isFirstChunk: chunkIdx === 0,
        });
      });
    });
    return out;
  }, [parsedBlocks, maxCharsPerLine]);

  const lineHeight = Math.round(fontSize * 1.42);
  const hasAudio = Boolean(compiled.alphaTex);

  const handleToggleAudio = () => {
    if (!hasAudio || !playerReady) return;
    if (!isPlayingAudio) {
      // Stop silent manual scroll so audio cursor owns scrolling cleanly
      setIsAutoScrolling(false);
      setAudioDrawerOpen(true);
    }
    synthRef.current?.playPause();
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]} onLayout={handleLayout}>
      {/* Headless alphaTab AlphaSynth audio engine */}
      {hasAudio ? (
        <HiddenSynthBridge
          ref={synthRef}
          alphaTex={compiled.alphaTex}
          looping={looping}
          metronome={metronome}
          countIn={countIn}
          onPlayerReady={setPlayerReady}
          onPlayingChange={setIsPlayingAudio}
          onBarChange={setActiveBarIndex}
          onPositionChange={(current, end) => setAudioPosition({ current, end })}
          onError={(msg) => setAudioError(msg)}
        />
      ) : null}

      <ScrollView
        ref={scrollRef}
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, { maxWidth: 920 }]}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        onScrollBeginDrag={() => {
          if (isAutoScrolling) setIsAutoScrolling(false);
        }}
        onContentSizeChange={(_, h) => {
          contentHeightRef.current = h;
        }}
        testID="ascii-tab-scrollview"
      >
        {headerSlot}

        <View style={styles.tabMetaBar}>
          <Text style={[styles.tabMetaText, { color: palette.textMuted }]}>
            Reflow: {maxCharsPerLine} cols/line • {fontSize}px
          </Text>
          {hasAudio ? (
            <Text
              style={[
                styles.tabMetaText,
                { color: audioError ? palette.warning : palette.accentAlt },
              ]}
              numberOfLines={1}
            >
              {audioError
                ? `Audio error: ${audioError}`
                : playerReady
                  ? `Audio: ${compiled.totalBars} bars`
                  : 'Loading audio…'}
            </Text>
          ) : null}
        </View>

        <View style={styles.blocksWrap}>
          {renderedBlocks.map((item) => {
            if (item.type === 'text') {
              return (
                <View key={item.key} style={styles.textBlock}>
                  {item.lines.map((line, i) => {
                    const isHeader = isSectionHeader(line);
                    return (
                      <Text
                        key={i}
                        style={[
                          styles.proseLine,
                          {
                            color: isHeader ? palette.sectionHeader : palette.textSecondary,
                            fontSize: isHeader ? fontSize + 1 : fontSize,
                            fontWeight: isHeader ? '700' : '400',
                            lineHeight: Math.round((isHeader ? fontSize + 1 : fontSize) * 1.45),
                          },
                        ]}
                      >
                        {line.length > 0 ? line : ' '}
                      </Text>
                    );
                  })}
                </View>
              );
            }

            const isHighlighted = item.blockIndex === activeStaffIndex && isPlayingAudio;
            return (
              <View
                key={item.key}
                onLayout={
                  item.isFirstChunk
                    ? (ev) => {
                        staffYOffsetsRef.current[item.blockIndex] =
                          ev.nativeEvent.layout.y;
                      }
                    : undefined
                }
                style={[
                  styles.staffCard,
                  {
                    backgroundColor: isHighlighted
                      ? palette.accentSoft
                      : palette.tabStaffBg,
                    borderColor: isHighlighted ? palette.accent : palette.border,
                    borderLeftColor: isHighlighted
                      ? palette.accentAlt
                      : palette.tabStaffBorder,
                  },
                ]}
              >
                <Text
                  selectable
                  style={[
                    styles.staffText,
                    {
                      color: palette.tabText,
                      fontSize,
                      lineHeight,
                      fontFamily: monoFontFamily,
                    },
                  ]}
                  testID="ascii-staff-chunk"
                >
                  {item.text}
                </Text>
              </View>
            );
          })}
        </View>

        <View style={styles.bottomSpacer} />
      </ScrollView>

      {/* Bottom Reader Toolbar + Collapsible Audio Drawer */}
      <View
        style={[
          styles.toolbar,
          {
            backgroundColor: palette.toolbarBg,
            borderTopColor: palette.border,
            paddingBottom: Math.max(insets.bottom, 10),
          },
        ]}
      >
        {audioDrawerOpen && hasAudio ? (
          <View
            style={[
              styles.audioDrawer,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
              },
            ]}
          >
            <View style={styles.drawerHeader}>
              <Text style={[styles.drawerTitle, { color: palette.text }]}>
                Tab Audio Preview
              </Text>
              <Text style={[styles.drawerMeta, { color: palette.textMuted }]}>
                {activeBarIndex >= 0
                  ? `Bar ${activeBarIndex + 1}/${compiled.totalBars}`
                  : `${compiled.totalBars} bars`}
                {' • '}
                {formatMs(audioPosition.current)} /{' '}
                {formatMs(
                  audioPosition.end > 0
                    ? audioPosition.end
                    : compiled.estimatedDurationSec * 1000,
                )}
              </Text>
            </View>

            {audioError ? (
              <Text style={{ fontSize: 11, color: palette.warning }} numberOfLines={2}>
                {audioError}
              </Text>
            ) : null}

            {/* Voice Picker */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipStrip}
            >
              {GUITAR_VOICES.map((v) => {
                const active = v.id === voiceId;
                return (
                  <Pressable
                    key={v.id}
                    onPress={() => setVoiceId(v.id)}
                    style={[
                      styles.miniChip,
                      {
                        borderColor: active ? palette.accent : palette.border,
                        backgroundColor: active ? palette.accentSoft : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '700',
                        color: active ? palette.accent : palette.textSecondary,
                      }}
                    >
                      {v.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Feel & Playback Toggles */}
            <View style={styles.drawerControlsRow}>
              <View style={styles.feelGroup}>
                {([
                  ['half', 'Half'],
                  ['normal', '1×'],
                  ['double', '2×'],
                ] as const).map(([val, label]) => {
                  const active = feel === val;
                  return (
                    <Pressable
                      key={val}
                      onPress={() => setFeel(val)}
                      style={[
                        styles.miniChip,
                        {
                          borderColor: active ? palette.accentAlt : palette.border,
                          backgroundColor: active
                            ? 'rgba(74, 222, 128, 0.14)'
                            : 'transparent',
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: '700',
                          color: active ? palette.accentAlt : palette.textMuted,
                        }}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.feelGroup}>
                <Pressable
                  onPress={() => synthRef.current?.stop()}
                  style={[styles.miniChip, { borderColor: palette.border }]}
                  accessibilityLabel="Stop audio"
                >
                  <Ionicons name="stop" size={13} color={palette.textSecondary} />
                </Pressable>
                <Pressable
                  onPress={() => setLooping((v) => !v)}
                  style={[
                    styles.miniChip,
                    {
                      borderColor: looping ? palette.accent : palette.border,
                      backgroundColor: looping ? palette.accentSoft : 'transparent',
                    },
                  ]}
                  accessibilityLabel="Toggle loop"
                >
                  <Ionicons
                    name="repeat"
                    size={13}
                    color={looping ? palette.accent : palette.textMuted}
                  />
                </Pressable>
                <Pressable
                  onPress={() => setMetronome((v) => !v)}
                  style={[
                    styles.miniChip,
                    {
                      borderColor: metronome ? palette.accentAlt : palette.border,
                      backgroundColor: metronome
                        ? 'rgba(74, 222, 128, 0.14)'
                        : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color: metronome ? palette.accentAlt : palette.textMuted,
                    }}
                  >
                    Met
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setCountIn((v) => !v)}
                  style={[
                    styles.miniChip,
                    {
                      borderColor: countIn ? palette.accent : palette.border,
                      backgroundColor: countIn ? palette.accentSoft : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color: countIn ? palette.accent : palette.textMuted,
                    }}
                  >
                    1-4
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* BPM Slider */}
            <View style={styles.sliderRow}>
              <Ionicons name="musical-note-outline" size={14} color={palette.accent} />
              <Text style={[styles.speedLabel, { color: palette.textMuted }]}>BPM</Text>
              <Slider
                style={styles.slider}
                minimumValue={40}
                maximumValue={220}
                step={2}
                value={bpm}
                onValueChange={setBpm}
                minimumTrackTintColor={palette.accentAlt}
                maximumTrackTintColor={palette.border}
                thumbTintColor={palette.accentAlt}
              />
              <Text style={[styles.speedValue, { color: palette.text }]}>{bpm}</Text>
            </View>
          </View>
        ) : null}

        <View style={styles.toolbarRow}>
          {/* Play Audio Button */}
          {hasAudio ? (
            <Pressable
              onPress={handleToggleAudio}
              disabled={!playerReady}
              style={[
                styles.playButton,
                {
                  backgroundColor: isPlayingAudio
                    ? palette.accentAlt
                    : 'rgba(74, 222, 128, 0.14)',
                  borderColor: palette.accentAlt,
                  opacity: playerReady ? 1 : 0.5,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={isPlayingAudio ? 'Pause tab audio' : 'Play tab audio'}
              testID="audio-play-toggle"
            >
              <Ionicons
                name={isPlayingAudio ? 'pause' : 'musical-notes'}
                size={15}
                color={isPlayingAudio ? '#0B0E14' : palette.accentAlt}
              />
              <Text
                style={[
                  styles.playButtonText,
                  { color: isPlayingAudio ? '#0B0E14' : palette.accentAlt },
                ]}
              >
                {isPlayingAudio ? 'Pause' : 'Play'}
              </Text>
            </Pressable>
          ) : null}

          {/* Manual Silent Auto-Scroll */}
          <Pressable
            onPress={() => {
              if (!isAutoScrolling && isPlayingAudio) {
                synthRef.current?.playPause();
              }
              setIsAutoScrolling((v) => !v);
            }}
            style={({ pressed }) => [
              styles.playButton,
              {
                backgroundColor: isAutoScrolling ? palette.accent : palette.accentSoft,
                borderColor: palette.accent,
              },
              pressed && { opacity: 0.8 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={isAutoScrolling ? 'Pause auto-scroll' : 'Play auto-scroll'}
            testID="autoscroll-toggle"
          >
            <Ionicons
              name={isAutoScrolling ? 'pause' : 'play'}
              size={14}
              color={isAutoScrolling ? '#0B0E14' : palette.accent}
            />
            <Text
              style={[
                styles.playButtonText,
                { color: isAutoScrolling ? '#0B0E14' : palette.accent },
              ]}
            >
              {isAutoScrolling ? 'Stop' : 'Scroll'}
            </Text>
          </Pressable>

          {/* Font size A- / A+ */}
          <View style={styles.fontControls}>
            <Pressable
              onPress={decrementFontSize}
              style={[styles.toolIconBtn, { borderColor: palette.border }]}
              accessibilityRole="button"
              accessibilityLabel="Decrease font size"
              testID="font-decrease"
            >
              <Text style={[styles.fontBtnLabel, { color: palette.text }]}>A−</Text>
            </Pressable>
            <Text
              style={[styles.fontSizeReadout, { color: palette.textMuted }]}
              testID="font-size-readout"
            >
              {fontSize}
            </Text>
            <Pressable
              onPress={incrementFontSize}
              style={[styles.toolIconBtn, { borderColor: palette.border }]}
              accessibilityRole="button"
              accessibilityLabel="Increase font size"
              testID="font-increase"
            >
              <Text style={[styles.fontBtnLabel, { color: palette.text }]}>A+</Text>
            </Pressable>
          </View>

          {/* Audio Drawer, Keep Awake & Theme */}
          <View style={styles.toggles}>
            {hasAudio ? (
              <Pressable
                onPress={() => setAudioDrawerOpen((v) => !v)}
                style={[
                  styles.toolIconBtn,
                  {
                    borderColor: audioDrawerOpen ? palette.accent : palette.border,
                    backgroundColor: audioDrawerOpen ? palette.accentSoft : 'transparent',
                  },
                ]}
                accessibilityLabel="Toggle audio settings drawer"
              >
                <Ionicons
                  name="options-outline"
                  size={15}
                  color={audioDrawerOpen ? palette.accent : palette.textSecondary}
                />
              </Pressable>
            ) : null}

            <Pressable
              onPress={toggleKeepAwake}
              style={[
                styles.toolIconBtn,
                {
                  borderColor: keepAwake ? palette.accentAlt : palette.border,
                  backgroundColor: keepAwake ? 'rgba(74, 222, 128, 0.14)' : 'transparent',
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Toggle keep screen awake"
              testID="keep-awake-toggle"
            >
              <Ionicons
                name={keepAwake ? 'sunny' : 'sunny-outline'}
                size={15}
                color={keepAwake ? palette.accentAlt : palette.textSecondary}
              />
            </Pressable>

            <Pressable
              onPress={toggleDarkMode}
              style={[styles.toolIconBtn, { borderColor: palette.border }]}
              accessibilityRole="button"
              accessibilityLabel="Toggle dark or light reader theme"
              testID="theme-toggle"
            >
              <Ionicons
                name={isDarkMode ? 'moon' : 'contrast-outline'}
                size={15}
                color={palette.textSecondary}
              />
            </Pressable>
          </View>
        </View>

        {/* Scroll speed slider row (hidden while audio drawer is open to save height) */}
        {!audioDrawerOpen ? (
          <View style={styles.sliderRow}>
            <Ionicons name="speedometer-outline" size={14} color={palette.textMuted} />
            <Text style={[styles.speedLabel, { color: palette.textMuted }]}>Speed</Text>
            <Slider
              style={styles.slider}
              minimumValue={10}
              maximumValue={100}
              step={2}
              value={autoScrollSpeed}
              onValueChange={setAutoScrollSpeed}
              minimumTrackTintColor={palette.accent}
              maximumTrackTintColor={palette.border}
              thumbTintColor={palette.accent}
              accessibilityLabel="Auto-scroll speed"
            />
            <Text style={[styles.speedValue, { color: palette.textSecondary }]}>
              {autoScrollSpeed}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, width: '100%' },
  scrollView: { flex: 1, width: '100%' },
  scrollContent: {
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 24,
  },
  tabMetaBar: {
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tabMetaText: { fontSize: 11, fontWeight: '600', letterSpacing: 0.3 },
  blocksWrap: { gap: 12, width: '100%' },
  textBlock: { gap: 2, paddingHorizontal: 2 },
  proseLine: { fontWeight: '400' },
  staffCard: {
    borderRadius: 10,
    borderWidth: 1,
    borderLeftWidth: 3,
    paddingVertical: 10,
    paddingHorizontal: 10,
    width: '100%',
    overflow: 'hidden',
  },
  staffText: { includeFontPadding: false },
  bottomSpacer: { height: 140 },
  toolbar: {
    borderTopWidth: 1,
    paddingHorizontal: 10,
    paddingTop: 8,
    gap: 6,
  },
  audioDrawer: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  drawerTitle: { fontSize: 12, fontWeight: '800' },
  drawerMeta: { fontSize: 11, fontWeight: '600' },
  chipStrip: { flexDirection: 'row', gap: 6 },
  drawerControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  feelGroup: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  miniChip: {
    height: 28,
    minWidth: 32,
    paddingHorizontal: 9,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    flexWrap: 'wrap',
  },
  playButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  playButtonText: { fontSize: 12, fontWeight: '700' },
  fontControls: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  fontSizeReadout: { fontSize: 11, fontWeight: '600', minWidth: 18, textAlign: 'center' },
  toggles: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  toolIconBtn: {
    height: 30,
    minWidth: 30,
    paddingHorizontal: 6,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontBtnLabel: { fontSize: 12, fontWeight: '700' },
  sliderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  speedLabel: { fontSize: 11, fontWeight: '600' },
  slider: { flex: 1, height: 26 },
  speedValue: { fontSize: 11, fontWeight: '700', minWidth: 28, textAlign: 'right' },
});
