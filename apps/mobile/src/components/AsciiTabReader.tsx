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
  calculateMaxCharsPerLine,
  formatStaffBlock,
  parseAsciiTab,
  reflowStaff,
} from '@vgtab/shared';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { monoFontFamily } from '@/theme/tokens';

const KEEP_AWAKE_TAG = 'vgtab-ascii-reader';

interface AsciiTabReaderProps {
  rawContent: string;
  headerSlot?: React.ReactNode;
}

function isSectionHeader(line: string): boolean {
  const trimmed = line.trim();
  return (
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    /^(Intro|Verse|Chorus|Bridge|Outro|Solo|Main Theme|Part \d+)/i.test(trimmed)
  );
}

export function AsciiTabReader({ rawContent, headerSlot }: AsciiTabReaderProps) {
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

  // Keep-screen-awake effect (safely guarded on web)
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (keepAwake) {
      activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    } else {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
    }
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
    };
  }, [keepAwake]);

  // Smooth requestAnimationFrame auto-scroll loop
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

  // Clamp readable width on very wide desktop screens while adapting down to 320px phones
  const effectiveWidth = Math.min(containerWidth, 920);

  // Account for horizontal outer padding (24px) + staff card inner padding (20px) + border (4px)
  const maxCharsPerLine = useMemo(
    () => calculateMaxCharsPerLine(effectiveWidth, fontSize, 52, 0.62),
    [effectiveWidth, fontSize],
  );

  const parsedBlocks = useMemo(() => parseAsciiTab(rawContent), [rawContent]);

  const renderedBlocks = useMemo(() => {
    type RenderedItem =
      | { key: string; type: 'text'; lines: string[] }
      | { key: string; type: 'staff'; text: string };
    const out: RenderedItem[] = [];
    parsedBlocks.forEach((block, idx) => {
      if (block.type === 'text') {
        out.push({ key: `text-${idx}`, type: 'text', lines: block.lines });
        return;
      }
      const chunks = reflowStaff(block, maxCharsPerLine);
      chunks.forEach((chunk, chunkIdx) => {
        out.push({
          key: `staff-${idx}-${chunkIdx}`,
          type: 'staff',
          text: formatStaffBlock(chunk),
        });
      });
    });
    return out;
  }, [parsedBlocks, maxCharsPerLine]);

  const lineHeight = Math.round(fontSize * 1.42);

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]} onLayout={handleLayout}>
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

            return (
              <View
                key={item.key}
                style={[
                  styles.staffCard,
                  {
                    backgroundColor: palette.tabStaffBg,
                    borderColor: palette.border,
                    borderLeftColor: palette.tabStaffBorder,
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

      {/* Bottom Reader Toolbar */}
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
        <View style={styles.toolbarRow}>
          {/* Auto-Scroll Play/Pause */}
          <Pressable
            onPress={() => setIsAutoScrolling((v) => !v)}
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
              size={16}
              color={isAutoScrolling ? '#0B0E14' : palette.accent}
            />
            <Text
              style={[
                styles.playButtonText,
                { color: isAutoScrolling ? '#0B0E14' : palette.accent },
              ]}
            >
              {isAutoScrolling ? 'Pause' : 'Scroll'}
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

          {/* Keep Awake & Theme */}
          <View style={styles.toggles}>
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
                size={16}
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
                size={16}
                color={palette.textSecondary}
              />
            </Pressable>
          </View>
        </View>

        {/* Speed slider row */}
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
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
  },
  scrollView: {
    flex: 1,
    width: '100%',
  },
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
  tabMetaText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  blocksWrap: {
    gap: 12,
    width: '100%',
  },
  textBlock: {
    gap: 2,
    paddingHorizontal: 2,
  },
  proseLine: {
    fontWeight: '400',
  },
  staffCard: {
    borderRadius: 10,
    borderWidth: 1,
    borderLeftWidth: 3,
    paddingVertical: 10,
    paddingHorizontal: 10,
    width: '100%',
    overflow: 'hidden',
  },
  staffText: {
    includeFontPadding: false,
  },
  bottomSpacer: {
    height: 120,
  },
  toolbar: {
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: Platform.OS === 'ios' ? 22 : 10,
    gap: 6,
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  playButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  playButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  fontControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fontSizeReadout: {
    fontSize: 12,
    fontWeight: '600',
    minWidth: 20,
    textAlign: 'center',
  },
  toggles: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toolIconBtn: {
    height: 32,
    minWidth: 34,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontBtnLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  speedLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  slider: {
    flex: 1,
    height: 28,
  },
  speedValue: {
    fontSize: 11,
    fontWeight: '600',
    minWidth: 26,
    textAlign: 'right',
  },
});
