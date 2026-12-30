import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  GUITAR_VOICES,
  calculateMaxCharsPerLine,
  compileAsciiToAlphaTex,
  extractChordsFromBlocks,
  formatStaffBlock,
  getSoundingNotesAtBarProgress,
  interpolateAnchorCol,
  interpolateAnchorProgress,
  normalizeGuitarVoiceId,
  parseAsciiTab,
  reflowStaffWithRanges,
  type PlaybackFeel,
  type ReflowChunkMeasureRange,
} from '@vgtab/shared';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import type { TabPersonalPrefs } from '@/lib/overridesStorage';
import type { FretboardNote, LoopRange } from '@/lib/playbackTypes';
import { useSmoothPlayback } from '@/lib/useSmoothPlayback';
import { useSpeedTrainer } from '@/lib/useSpeedTrainer';
import { monoFontFamily } from '@/theme/tokens';
import { ChordDiagramStrip } from './ChordDiagramStrip';
import {
  HiddenSynthBridge,
  type HiddenSynthBridgeHandle,
} from './HiddenSynthBridge';
import { LiveFretboard } from './LiveFretboard';
import { ReaderStudioPanel } from './ReaderStudioPanel';
import { SpeedTrainerControls } from './SpeedTrainerControls';

const KEEP_AWAKE_TAG = 'vgtab-ascii-reader';

export interface AsciiTabReaderHandle {
  getAlphaTex: () => string | null;
  exportScore: (format: 'gp' | 'mid' | 'tex') => Promise<string>;
  pause: () => void;
  scrollToSection: (label: string) => void;
}

interface AsciiTabReaderProps {
  rawContent: string;
  title?: string;
  tuningHint?: string;
  headerSlot?: React.ReactNode;
  initialPrefs?: TabPersonalPrefs;
  onPrefsChange?: (patch: Partial<Omit<TabPersonalPrefs, 'tabId'>>) => void;
  onPracticeStateChange?: (isActive: boolean, tempoPct: number) => void;
  studioMode?: boolean;
  studioPanelWidth?: number;
  notesAndOstSlot?: React.ReactNode;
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

export { interpolateAnchorCol };

interface LoopSlice {
  startFrac: number;
  endFrac: number;
}

const EMPTY_LOOP_SLICES: LoopSlice[] = [];

interface StaffChunkCardProps {
  chunkKey: string;
  text: string;
  isActive: boolean;
  rangeStartFraction: number;
  cursorFraction: number;
  measureProgress: number;
  innerWidth: number;
  fontSize: number;
  lineHeight: number;
  loopSlices: LoopSlice[];
  abPickMode: boolean;
  tapInteractive: boolean;
  palette: ReturnType<typeof useReaderPrefs>['palette'];
  onMeasureCardY: (key: string, y: number) => void;
  onMeasureInnerW: (key: string, w: number) => void;
  onPickChunk: (key: string, tapX: number) => void;
}

const StaffChunkCard = React.memo(function StaffChunkCard({
  chunkKey,
  text,
  isActive,
  rangeStartFraction,
  cursorFraction,
  measureProgress,
  innerWidth,
  fontSize,
  lineHeight,
  loopSlices,
  abPickMode,
  tapInteractive,
  palette,
  onMeasureCardY,
  onMeasureInnerW,
  onPickChunk,
}: StaffChunkCardProps) {
  const sweepStartPx = isActive && innerWidth > 0 ? rangeStartFraction * innerWidth : 0;
  const cursorPx = isActive && innerWidth > 0 ? cursorFraction * innerWidth : 0;
  const inLoop = loopSlices.length > 0;

  return (
    <View
      onLayout={(ev) => onMeasureCardY(chunkKey, ev.nativeEvent.layout.y)}
      style={[
        styles.staffCard,
        {
          backgroundColor: palette.tabStaffBg,
          borderColor: isActive ? palette.accent : inLoop ? palette.accent : palette.border,
          borderLeftColor: isActive
            ? palette.accentAlt
            : inLoop
              ? palette.accent
              : palette.tabStaffBorder,
        },
      ]}
    >
      {isActive ? (
        <View
          pointerEvents="none"
          style={[styles.chunkTopProgressTrack, { backgroundColor: palette.border }]}
        >
          <View
            style={[
              styles.chunkTopProgressFill,
              {
                width: `${Math.round(measureProgress * 1000) / 10}%`,
                backgroundColor: palette.accentAlt,
              },
            ]}
          />
        </View>
      ) : null}

      <View
        style={styles.staffInner}
        onLayout={(ev) => {
          const w = ev.nativeEvent.layout.width;
          if (w > 0 && Math.abs(innerWidth - w) > 0.5) {
            onMeasureInnerW(chunkKey, w);
          }
        }}
      >
        {innerWidth > 0
          ? loopSlices.map((slice, idx) => (
              <View
                key={idx}
                pointerEvents="none"
                style={[
                  styles.loopSliceTint,
                  {
                    left: slice.startFrac * innerWidth,
                    width: Math.max(0, (slice.endFrac - slice.startFrac) * innerWidth),
                    backgroundColor: palette.accentSoft,
                    borderColor: palette.accent,
                  },
                ]}
              />
            ))
          : null}
        {isActive && innerWidth > 0 ? (
          <>
            <View
              pointerEvents="none"
              style={[
                styles.playheadSweep,
                {
                  left: sweepStartPx,
                  width: Math.max(0, cursorPx - sweepStartPx),
                  backgroundColor: palette.accentAltSoft,
                },
              ]}
            />
            <View
              pointerEvents="none"
              style={[
                styles.playheadLine,
                {
                  left: Math.max(0, cursorPx - 1),
                  backgroundColor: palette.accentAlt,
                  shadowColor: palette.accentAlt,
                },
              ]}
            />
          </>
        ) : null}
        <Text
          selectable={!tapInteractive}
          allowFontScaling={false}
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
          {text}
        </Text>
        {tapInteractive ? (
          <Pressable
            onPress={(ev: GestureResponderEvent) => {
              const native = ev.nativeEvent as { locationX?: number; offsetX?: number };
              const tapX = native.locationX ?? native.offsetX ?? 0;
              onPickChunk(chunkKey, tapX);
            }}
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel={
              abPickMode
                ? 'Tap measure to set A-B loop marker'
                : 'Tap measure to seek playback position'
            }
          />
        ) : null}
      </View>
    </View>
  );
});

export const AsciiTabReader = forwardRef<AsciiTabReaderHandle, AsciiTabReaderProps>(
  function AsciiTabReader(
    {
      rawContent,
      title,
      tuningHint,
      headerSlot,
      initialPrefs,
      onPrefsChange,
      onPracticeStateChange,
      studioMode = false,
      studioPanelWidth = 300,
      notesAndOstSlot,
    },
    ref,
  ) {
  const {
    palette,
    fontSize,
    isDarkMode,
    keepAwake,
    isLeftHanded,
    toneRackEnabled,
    humanizeAscii,
    autoScrollSpeed,
    incrementFontSize,
    decrementFontSize,
    toggleDarkMode,
    toggleKeepAwake,
    toggleLeftHanded,
    toggleToneRack,
    setAutoScrollSpeed,
  } = useReaderPrefs();

  const insets = useSafeAreaInsets();
  const [containerWidth, setContainerWidth] = useState(390);
  const [isAutoScrolling, setIsAutoScrolling] = useState(false);

  // Audio synthesis state
  const synthRef = useRef<HiddenSynthBridgeHandle>(null);
  const [audioDrawerOpen, setAudioDrawerOpen] = useState(false);
  const [voiceId, setVoiceId] = useState<(typeof GUITAR_VOICES)[number]['id']>(() =>
    normalizeGuitarVoiceId(initialPrefs?.voiceId),
  );
  const [feel, setFeel] = useState<PlaybackFeel>(initialPrefs?.feel ?? 'normal');
  const [playerReady, setPlayerReady] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [looping, setLooping] = useState(false);
  const [metronome, setMetronome] = useState(false);
  const [countIn, setCountIn] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [chunkWidths, setChunkWidths] = useState<Record<string, number>>({});
  const [loopRange, setLoopRange] = useState<LoopRange | null>(
    initialPrefs?.loopRange ?? null,
  );
  const didApplyInitialBpmRef = useRef(typeof initialPrefs?.bpm === 'number');
  const didMountPrefsRef = useRef(false);
  const onPrefsChangeRef = useRef(onPrefsChange);
  onPrefsChangeRef.current = onPrefsChange;
  const onPracticeStateChangeRef = useRef(onPracticeStateChange);
  onPracticeStateChangeRef.current = onPracticeStateChange;
  const [abPickMode, setAbPickMode] = useState(false);
  const [abAnchorBar, setAbAnchorBar] = useState<number | null>(null);
  const [showFretboard, setShowFretboard] = useState(false);
  const [textSelectMode, setTextSelectMode] = useState(false);
  const [studioCollapsed, setStudioCollapsed] = useState(false);
  const smoothPlayback = useSmoothPlayback(isPlayingAudio);
  const activeBarIndex = smoothPlayback.barIndex;

  const selectedVoice =
    GUITAR_VOICES.find((v) => v.id === voiceId) ?? GUITAR_VOICES[0];
  const activeToneProfile = toneRackEnabled ? selectedVoice.defaultTone : 'bypass';

  const compiled = useMemo(
    () =>
      compileAsciiToAlphaTex(rawContent, {
        title: title ?? 'VGTab ASCII Preview',
        tuningHint,
        program: selectedVoice.program,
        feel,
        humanize: humanizeAscii,
      }),
    [rawContent, title, tuningHint, selectedVoice.program, feel, humanizeAscii],
  );

  const [bpm, setBpm] = useState(initialPrefs?.bpm ?? (compiled.detectedBpm || 110));
  useEffect(() => {
    if (didApplyInitialBpmRef.current) {
      didApplyInitialBpmRef.current = false;
      return;
    }
    setBpm(compiled.detectedBpm || 110);
  }, [compiled.detectedBpm]);

  // Persist user changes to per-song prefs (skipping initial mount defaults)
  useEffect(() => {
    if (!didMountPrefsRef.current) {
      didMountPrefsRef.current = true;
      return;
    }
    onPrefsChangeRef.current?.({
      bpm,
      feel,
      voiceId,
      loopRange,
    });
  }, [bpm, feel, voiceId, loopRange]);

  // Report active playback/auto-scroll state & tempo% for 20s practice session logging
  useEffect(() => {
    const base = Math.max(40, compiled.detectedBpm || 110);
    const tempoPct = Math.round((bpm / base) * 100);
    onPracticeStateChangeRef.current?.(isPlayingAudio || isAutoScrolling, tempoPct);
  }, [isPlayingAudio, isAutoScrolling, bpm, compiled.detectedBpm]);

  useImperativeHandle(
    ref,
    () => ({
      getAlphaTex: () => compiled.alphaTex,
      exportScore: async (format: 'gp' | 'mid' | 'tex') => {
        if (format === 'tex') {
          if (!compiled.alphaTex) {
            throw new Error('No compiled alphaTex available for this tab.');
          }
          return compiled.alphaTex;
        }
        if (!synthRef.current) {
          throw new Error('Audio engine is not available for this tab.');
        }
        return synthRef.current.exportScore(format);
      },
      pause: () => {
        synthRef.current?.pause();
        setIsAutoScrolling(false);
      },
      scrollToSection: (label: string) => {
        const key = label.replace(/^\[|\]$/g, '').trim().toLowerCase();
        if (!key) return;
        const relY = sectionYOffsetsRef.current[key];
        if (typeof relY === 'number') {
          const targetY = Math.max(0, blocksWrapYRef.current + relY - 24);
          scrollRef.current?.scrollTo({ y: targetY, animated: true });
          return;
        }
        const partial = Object.entries(sectionYOffsetsRef.current).find(([k]) =>
          k.includes(key) || key.includes(k),
        );
        if (partial) {
          const targetY = Math.max(0, blocksWrapYRef.current + partial[1] - 24);
          scrollRef.current?.scrollTo({ y: targetY, animated: true });
        }
      },
    }),
    [compiled.alphaTex],
  );

  const handleTrainerSpeedChange = useCallback(
    (speedMultiplier: number) => {
      const base = Math.max(40, compiled.detectedBpm || 110);
      setBpm(Math.max(40, Math.min(240, Math.round(base * speedMultiplier))));
    },
    [compiled.detectedBpm],
  );

  const speedTrainer = useSpeedTrainer({
    isPlaying: isPlayingAudio,
    barIndex: activeBarIndex,
    smoothTimeMs: smoothPlayback.smoothTimeMs,
    loopRange,
    onSpeedChange: handleTrainerSpeedChange,
  });

  // Clear A–B loop whenever the underlying tab text changes (skipping initial mount)
  const prevRawContentRef = useRef(rawContent);
  useEffect(() => {
    if (prevRawContentRef.current === rawContent) return;
    prevRawContentRef.current = rawContent;
    setLoopRange(null);
    setAbPickMode(false);
    setAbAnchorBar(null);
  }, [rawContent]);

  // Clear A–B loop if feel changes change bar partitioning / count
  useEffect(() => {
    setLoopRange((prev) => {
      if (!prev) return null;
      return prev.endBar >= compiled.totalBars ? null : prev;
    });
  }, [compiled.totalBars]);

  // Reset playback state cleanly and re-apply custom BPM & loop whenever alphaTex reloads
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  useEffect(() => {
    smoothPlayback.reset();
    speedTrainer.reset();
    setIsPlayingAudio(false);
    if (playerReady) {
      const base = Math.max(40, compiled.detectedBpm || 110);
      synthRef.current?.setSpeed(bpmRef.current / base);
    }
  }, [compiled.alphaTex]);

  // Keep engine playbackRange synced with loopRange (including after voice reload)
  useEffect(() => {
    if (!playerReady) return;
    if (loopRange && loopRange.endBar < compiled.totalBars) {
      synthRef.current?.setLoopRange(loopRange.startBar, loopRange.endBar);
    } else {
      synthRef.current?.setLoopRange(null, null);
    }
  }, [loopRange, playerReady, compiled.alphaTex, compiled.totalBars]);

  // Apply live BPM changes smoothly via playbackSpeed multiplier (no score reload!)
  useEffect(() => {
    if (!playerReady) return;
    const base = Math.max(40, compiled.detectedBpm || 110);
    synthRef.current?.setSpeed(bpm / base);
  }, [bpm, compiled.detectedBpm, playerReady]);

  const blocksWrapYRef = useRef(0);
  const chunkYOffsetsRef = useRef<Record<string, number>>({});
  const sectionYOffsetsRef = useRef<Record<string, number>>({});
  const lastScrolledChunkRef = useRef<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const scrollOffsetRef = useRef(0);
  const maxScrollRef = useRef(0);
  const viewportHeightRef = useRef(0);
  const contentHeightRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);
  const speedRef = useRef(autoScrollSpeed);

  const handleMeasureCardY = useCallback((key: string, y: number) => {
    chunkYOffsetsRef.current[key] = y;
  }, []);

  const handleMeasureInnerW = useCallback((key: string, w: number) => {
    setChunkWidths((prev) => {
      if (Math.abs((prev[key] ?? 0) - w) <= 0.5) return prev;
      return { ...prev, [key]: w };
    });
  }, []);

  // Reset cached chunk measurements when reflow parameters change
  useEffect(() => {
    setChunkWidths({});
    chunkYOffsetsRef.current = {};
    sectionYOffsetsRef.current = {};
  }, [fontSize, containerWidth, rawContent]);

  useEffect(() => {
    speedRef.current = autoScrollSpeed;
  }, [autoScrollSpeed]);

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
  const detectedChords = useMemo(
    () => extractChordsFromBlocks(parsedBlocks),
    [parsedBlocks],
  );
  const asciiStringLabels = useMemo(
    () => compiled.tuning.map((t) => t.replace(/\d+$/, '')),
    [compiled.tuning],
  );
  const asciiActiveNotes = useMemo<FretboardNote[]>(() => {
    if ((!showFretboard && !studioMode) || activeBarIndex < 0) return [];
    const notes = getSoundingNotesAtBarProgress(
      compiled.measures[activeBarIndex],
      smoothPlayback.smoothBarProgress,
    );
    return notes
      .filter((n) => n.technique !== 'dead')
      .map((n) => ({
        stringIndex: n.stringIndex,
        fret: n.fret,
        kind:
          n.fret === 0
            ? 'open'
            : n.technique === 'harmonic' ||
                n.technique === 'pinch_harmonic' ||
                n.technique === 'bend' ||
                n.technique === 'bend_release'
              ? 'special'
              : 'fretted',
      }));
  }, [showFretboard, studioMode, activeBarIndex, compiled.measures, smoothPlayback.smoothBarProgress]);

  const renderedBlocks = useMemo(() => {
    type RenderedItem =
      | { key: string; type: 'text'; lines: string[]; blockIndex: number }
      | {
          key: string;
          type: 'staff';
          text: string;
          blockIndex: number;
          isFirstChunk: boolean;
          prefixWidth: number;
          totalCols: number;
          ranges: ReflowChunkMeasureRange[];
        };
    const out: RenderedItem[] = [];
    parsedBlocks.forEach((block, idx) => {
      if (block.type === 'text') {
        out.push({ key: `text-${idx}`, type: 'text', lines: block.lines, blockIndex: idx });
        return;
      }
      const chunks = reflowStaffWithRanges(block, maxCharsPerLine);
      chunks.forEach((chunk, chunkIdx) => {
        out.push({
          key: `staff-${idx}-${chunkIdx}`,
          type: 'staff',
          text: formatStaffBlock(chunk.staff),
          blockIndex: idx,
          isFirstChunk: chunkIdx === 0,
          prefixWidth: chunk.prefixWidth,
          totalCols: chunk.totalCols,
          ranges: chunk.ranges,
        });
      });
    });
    return out;
  }, [parsedBlocks, maxCharsPerLine]);

  // Resolve exact active chunk, measure range, and sliding horizontal playhead column
  const activeCursor = useMemo(() => {
    if (
      activeBarIndex < 0 ||
      activeBarIndex >= compiled.barToStaffMap.length ||
      (!isPlayingAudio && smoothPlayback.smoothTimeMs <= 0)
    ) {
      return null;
    }

    const mapping = compiled.barToStaffMap[activeBarIndex];
    const origCol =
      mapping.anchors && mapping.anchors.length > 0
        ? interpolateAnchorCol(mapping.anchors, smoothPlayback.smoothBarProgress)
        : mapping.startCol +
          smoothPlayback.smoothBarProgress * Math.max(1, mapping.endCol - mapping.startCol);

    for (const item of renderedBlocks) {
      if (item.type !== 'staff' || item.blockIndex !== mapping.staffIndex) continue;
      for (const range of item.ranges) {
        if (range.measureIndex !== mapping.measureIndex) continue;
        const isLastColInMeasure = origCol >= range.origEndCol && origCol <= mapping.endCol;
        if (
          (origCol >= range.origStartCol && origCol < range.origEndCol) ||
          (isLastColInMeasure && origCol === range.origEndCol)
        ) {
          const rangeSpan = Math.max(1, range.origEndCol - range.origStartCol);
          const localRatio = Math.max(0, Math.min(1, (origCol - range.origStartCol) / rangeSpan));
          const textCol = range.textStartCol + localRatio * (range.textEndCol - range.textStartCol);
          return {
            chunkKey: item.key,
            totalCols: Math.max(1, item.totalCols),
            rangeStartFraction: range.textStartCol / Math.max(1, item.totalCols),
            cursorFraction: textCol / Math.max(1, item.totalCols),
            measureProgress: localRatio,
          };
        }
      }
    }

    // Fallback: highlight the first chunk belonging to the active staff
    const fallback = renderedBlocks.find(
      (item) => item.type === 'staff' && item.blockIndex === mapping.staffIndex,
    );
    if (fallback && fallback.type === 'staff') {
      const startFrac = fallback.prefixWidth / Math.max(1, fallback.totalCols);
      return {
        chunkKey: fallback.key,
        totalCols: Math.max(1, fallback.totalCols),
        rangeStartFraction: startFrac,
        cursorFraction: startFrac + smoothPlayback.smoothBarProgress * (1 - startFrac),
        measureProgress: smoothPlayback.smoothBarProgress,
      };
    }

    return null;
  }, [
    activeBarIndex,
    compiled.barToStaffMap,
    isPlayingAudio,
    renderedBlocks,
    smoothPlayback.smoothBarProgress,
    smoothPlayback.smoothTimeMs,
  ]);

  const activeChunkKey = activeCursor?.chunkKey ?? null;

  // Map highlighted A–B loop bar slices (or pending Bar A anchor) to rendered chunk keys
  const loopSlicesByChunk = useMemo(() => {
    const map = new Map<string, LoopSlice[]>();
    const highlightStart = loopRange ? loopRange.startBar : abAnchorBar;
    const highlightEnd = loopRange ? loopRange.endBar : abAnchorBar;
    if (highlightStart === null || highlightEnd === null) return map;

    const maxBar = Math.min(highlightEnd, compiled.barToStaffMap.length - 1);
    for (let b = Math.max(0, highlightStart); b <= maxBar; b++) {
      const mapping = compiled.barToStaffMap[b];
      if (!mapping) continue;
      for (const item of renderedBlocks) {
        if (item.type !== 'staff' || item.blockIndex !== mapping.staffIndex) continue;
        const total = Math.max(1, item.totalCols);
        for (const range of item.ranges) {
          if (range.measureIndex !== mapping.measureIndex) continue;
          const overlapStart = Math.max(range.origStartCol, mapping.startCol);
          const overlapEnd = Math.min(range.origEndCol, mapping.endCol);
          if (overlapEnd <= overlapStart) continue;
          const origSpan = Math.max(1, range.origEndCol - range.origStartCol);
          const textStart =
            range.textStartCol +
            ((overlapStart - range.origStartCol) / origSpan) *
              (range.textEndCol - range.textStartCol);
          const textEnd =
            range.textStartCol +
            ((overlapEnd - range.origStartCol) / origSpan) *
              (range.textEndCol - range.textStartCol);
          const existing = map.get(item.key) ?? [];
          existing.push({ startFrac: textStart / total, endFrac: textEnd / total });
          map.set(item.key, existing);
        }
      }
    }
    return map;
  }, [loopRange, abAnchorBar, compiled.barToStaffMap, renderedBlocks]);

  const chunkWidthsRef = useRef(chunkWidths);
  chunkWidthsRef.current = chunkWidths;
  const renderedBlocksRef = useRef(renderedBlocks);
  renderedBlocksRef.current = renderedBlocks;

  const notifyManualSeekRef = useRef(speedTrainer.notifyManualSeek);
  notifyManualSeekRef.current = speedTrainer.notifyManualSeek;
  const finishSeekRef = useRef(smoothPlayback.finishSeek);
  finishSeekRef.current = smoothPlayback.finishSeek;
  const abPickModeRef = useRef(abPickMode);
  abPickModeRef.current = abPickMode;

  const handlePickChunk = useCallback(
    (chunkKey: string, tapX: number) => {
      const item = renderedBlocksRef.current.find(
        (b): b is Extract<(typeof renderedBlocksRef.current)[number], { type: 'staff' }> =>
          b.type === 'staff' && b.key === chunkKey,
      );
      if (!item || item.ranges.length === 0) return;
      const innerW = Math.max(1, chunkWidthsRef.current[chunkKey] ?? containerWidth);
      const tapCol = Math.max(0, Math.min(item.totalCols, (tapX / innerW) * item.totalCols));

      let pickedRange = item.ranges.find(
        (r) => tapCol >= r.textStartCol && tapCol <= r.textEndCol,
      );
      if (!pickedRange) {
        let bestDist = Infinity;
        for (const r of item.ranges) {
          const mid = (r.textStartCol + r.textEndCol) / 2;
          const dist = Math.abs(tapCol - mid);
          if (dist < bestDist) {
            bestDist = dist;
            pickedRange = r;
          }
        }
      }
      if (!pickedRange) return;

      const textSpan = Math.max(1, pickedRange.textEndCol - pickedRange.textStartCol);
      const localRatio = Math.max(0, Math.min(1, (tapCol - pickedRange.textStartCol) / textSpan));
      const origCol =
        pickedRange.origStartCol +
        localRatio * Math.max(0, pickedRange.origEndCol - pickedRange.origStartCol);

      let targetBar = compiled.barToStaffMap.findIndex(
        (m) =>
          m.staffIndex === item.blockIndex &&
          m.measureIndex === pickedRange!.measureIndex &&
          origCol >= m.startCol &&
          origCol <= m.endCol,
      );
      if (targetBar < 0) {
        targetBar = compiled.barToStaffMap.findIndex(
          (m) =>
            m.staffIndex === item.blockIndex &&
            m.measureIndex === pickedRange!.measureIndex,
        );
      }
      if (targetBar < 0) return;

      if (abPickModeRef.current) {
        setAbAnchorBar((prevAnchor) => {
          if (prevAnchor === null) {
            return targetBar;
          }
          const startBar = Math.min(prevAnchor, targetBar);
          const endBar = Math.max(prevAnchor, targetBar);
          setLoopRange({ startBar, endBar });
          setAbPickMode(false);
          return null;
        });
        return;
      }

      // Tap-to-Seek mode
      const bar = compiled.barToStaffMap[targetBar];
      if (!bar) return;
      const barProgress = interpolateAnchorProgress(
        bar.anchors,
        origCol,
        bar.startCol,
        bar.endCol,
      );
      const targetMs = Math.max(0, bar.startMs + barProgress * bar.durationMs);
      notifyManualSeekRef.current(targetBar, targetMs);
      synthRef.current?.seekTime(targetMs);
      finishSeekRef.current(targetMs);
    },
    [compiled.barToStaffMap, containerWidth],
  );

  const handleToggleAbPick = useCallback(() => {
    setAbPickMode((prev) => {
      if (prev) {
        setAbAnchorBar(null);
        return false;
      }
      setAbAnchorBar(null);
      return true;
    });
  }, []);

  const resetSpeedTrainer = speedTrainer.reset;
  const handleClearLoop = useCallback(() => {
    setLoopRange(null);
    setAbPickMode(false);
    setAbAnchorBar(null);
    resetSpeedTrainer();
    synthRef.current?.setLoopRange(null, null);
  }, [resetSpeedTrainer]);

  // Auto-scroll smoothly only when the active chunk drifts outside the visible band
  useEffect(() => {
    if (!isPlayingAudio || !activeChunkKey) {
      if (!isPlayingAudio) lastScrolledChunkRef.current = null;
      return;
    }
    if (lastScrolledChunkRef.current === activeChunkKey) return;
    const relY = chunkYOffsetsRef.current[activeChunkKey];
    if (typeof relY === 'number') {
      const targetY = blocksWrapYRef.current + relY;
      lastScrolledChunkRef.current = activeChunkKey;
      const viewTop = scrollOffsetRef.current;
      const viewBottom = viewTop + Math.max(200, viewportHeightRef.current);
      if (targetY < viewTop + 24 || targetY > viewBottom - 160) {
        const desiredY = Math.max(0, targetY - 64);
        scrollRef.current?.scrollTo({ y: desiredY, animated: true });
      }
    }
  }, [isPlayingAudio, activeChunkKey]);

  const displayEndMs =
    smoothPlayback.smoothEndMs > 0
      ? smoothPlayback.smoothEndMs
      : compiled.estimatedDurationSec * 1000;
  const songProgress =
    displayEndMs > 0
      ? Math.max(0, Math.min(1, smoothPlayback.smoothTimeMs / displayEndMs))
      : 0;

  const lineHeight = Math.round(fontSize * 1.42);
  const hasAudio = Boolean(compiled.alphaTex);

  const handleToggleAudio = () => {
    if (!hasAudio || !playerReady) return;
    if (!isPlayingAudio) {
      // Stop silent manual scroll so audio cursor owns scrolling cleanly
      setIsAutoScrolling(false);
      if (!studioMode) setAudioDrawerOpen(true);
    }
    synthRef.current?.playPause();
  };

  const studioPracticeSlot = studioMode ? (
    <View style={styles.studioSection}>
      {/* Transport Row */}
      <View style={styles.studioTransportRow}>
        {hasAudio ? (
          <Pressable
            onPress={handleToggleAudio}
            disabled={!playerReady}
            style={[
              styles.playButton,
              styles.studioPlayFlex,
              {
                backgroundColor: isPlayingAudio
                  ? palette.accentAlt
                  : palette.accentAltSoft,
                borderColor: palette.accentAlt,
                opacity: playerReady ? 1 : 0.5,
              },
            ]}
          >
            <Ionicons
              name={isPlayingAudio ? 'pause' : 'musical-notes'}
              size={15}
              color={isPlayingAudio ? palette.onAccent : palette.accentAlt}
            />
            <Text
              style={[
                styles.playButtonText,
                { color: isPlayingAudio ? palette.onAccent : palette.accentAlt },
              ]}
            >
              {isPlayingAudio ? 'Pause' : 'Play'}
            </Text>
          </Pressable>
        ) : null}

        {hasAudio ? (
          <Pressable
            onPress={() => {
              synthRef.current?.stop();
              smoothPlayback.reset();
              speedTrainer.reset();
            }}
            style={[styles.miniChip, { borderColor: palette.border }]}
            accessibilityLabel="Stop audio"
          >
            <Ionicons name="stop" size={14} color={palette.textSecondary} />
          </Pressable>
        ) : null}

        <Pressable
          onPress={() => {
            if (!isAutoScrolling && isPlayingAudio) {
              synthRef.current?.playPause();
            }
            setIsAutoScrolling((v) => !v);
          }}
          style={[
            styles.playButton,
            {
              backgroundColor: isAutoScrolling ? palette.accent : palette.accentSoft,
              borderColor: palette.accent,
            },
          ]}
        >
          <Ionicons
            name={isAutoScrolling ? 'pause' : 'play'}
            size={14}
            color={isAutoScrolling ? palette.onAccent : palette.accent}
          />
          <Text
            style={[
              styles.playButtonText,
              { color: isAutoScrolling ? palette.onAccent : palette.accent },
            ]}
          >
            {isAutoScrolling ? 'Stop' : 'Scroll'}
          </Text>
        </Pressable>
      </View>

      {/* Progress / Bar Readout + Scrub */}
      {hasAudio ? (
        <View style={[styles.studioCard, { backgroundColor: palette.bg, borderColor: palette.border }]}>
          <View style={styles.drawerHeader}>
            <Text style={[styles.drawerTitle, { color: palette.text }]}>
              {activeBarIndex >= 0
                ? `Bar ${activeBarIndex + 1} / ${compiled.totalBars}`
                : `${compiled.totalBars} bars`}
            </Text>
            <Text style={[styles.drawerMeta, { color: palette.textMuted }]}>
              {formatMs(smoothPlayback.smoothTimeMs)} / {formatMs(displayEndMs)}
            </Text>
          </View>
          <Slider
            style={styles.slider}
            minimumValue={0}
            maximumValue={Math.max(1000, displayEndMs)}
            value={Math.min(smoothPlayback.smoothTimeMs, Math.max(1000, displayEndMs))}
            disabled={!playerReady}
            onSlidingStart={(val) => {
              speedTrainer.notifyManualSeek(activeBarIndex, val);
              smoothPlayback.previewSeekMs(val);
            }}
            onValueChange={(val) => smoothPlayback.previewSeekMs(val)}
            onSlidingComplete={(val) => {
              speedTrainer.notifyManualSeek(activeBarIndex, val);
              synthRef.current?.seekTime(val);
              smoothPlayback.finishSeek(val);
            }}
            minimumTrackTintColor={palette.accentAlt}
            maximumTrackTintColor={palette.border}
            thumbTintColor={palette.accentAlt}
          />
          <View style={styles.sliderRow}>
            <Text style={[styles.speedLabel, { color: palette.textMuted }]}>BPM</Text>
            <Slider
              style={styles.slider}
              minimumValue={40}
              maximumValue={240}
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

      {/* Voice, Feel & Playback Toggles */}
      {hasAudio ? (
        <View style={[styles.studioCard, { backgroundColor: palette.bg, borderColor: palette.border }]}>
          <Text style={[styles.studioGroupLabel, { color: palette.textMuted }]}>
            Voice &amp; Feel
          </Text>
          <View style={styles.studioWrapRow}>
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
          </View>

          <View style={styles.studioWrapRow}>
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
                      backgroundColor: active ? palette.accentAltSoft : 'transparent',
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

            <Pressable
              onPress={() => setLooping((v) => !v)}
              style={[
                styles.miniChip,
                {
                  borderColor: looping ? palette.accent : palette.border,
                  backgroundColor: looping ? palette.accentSoft : 'transparent',
                },
              ]}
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
                  backgroundColor: metronome ? palette.accentAltSoft : 'transparent',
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
            <Pressable
              onPress={() => setTextSelectMode((v) => !v)}
              style={[
                styles.miniChip,
                {
                  borderColor: textSelectMode ? palette.accent : palette.border,
                  backgroundColor: textSelectMode ? palette.accentSoft : 'transparent',
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '700',
                  color: textSelectMode ? palette.accent : palette.textMuted,
                }}
              >
                Select
              </Text>
            </Pressable>
            <Pressable
              onPress={toggleToneRack}
              style={[
                styles.miniChip,
                {
                  borderColor: toneRackEnabled ? palette.accentAlt : palette.border,
                  backgroundColor: toneRackEnabled ? palette.accentAltSoft : 'transparent',
                },
              ]}
              accessibilityLabel="Toggle Studio DSP tone rack"
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '700',
                  color: toneRackEnabled ? palette.accentAlt : palette.textMuted,
                }}
              >
                {toneRackEnabled ? 'Studio DSP: On' : 'Studio DSP: Dry'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* A-B Loop & Speed Trainer */}
      {hasAudio ? (
        <View style={[styles.studioCard, { backgroundColor: palette.bg, borderColor: palette.border }]}>
          <Text style={[styles.studioGroupLabel, { color: palette.textMuted }]}>
            A–B Loop &amp; Speed Trainer
          </Text>
          <View style={styles.studioWrapRow}>
            <Pressable
              onPress={handleToggleAbPick}
              style={[
                styles.miniChip,
                {
                  borderColor: abPickMode || loopRange ? palette.accent : palette.border,
                  backgroundColor: abPickMode || loopRange ? palette.accentSoft : 'transparent',
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: '700',
                  color: abPickMode || loopRange ? palette.accent : palette.textMuted,
                }}
              >
                {abPickMode
                  ? abAnchorBar === null
                    ? 'Tap Bar A'
                    : `A:${abAnchorBar + 1} → Tap B`
                  : loopRange
                    ? `Loop Bars ${loopRange.startBar + 1}–${loopRange.endBar + 1}`
                    : 'Pick A–B Loop'}
              </Text>
            </Pressable>
            {loopRange || abPickMode ? (
              <Pressable
                onPress={handleClearLoop}
                style={[styles.miniChip, { borderColor: palette.border }]}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: palette.textSecondary }}>
                  Clear
                </Text>
              </Pressable>
            ) : null}
          </View>
          {abPickMode ? (
            <Text style={[styles.abPickHint, { color: palette.accent }]}>
              {abAnchorBar === null
                ? 'Tap any measure on the left to set Bar A.'
                : `Bar A set to ${abAnchorBar + 1}. Tap a second measure for Bar B.`}
            </Text>
          ) : null}
          <SpeedTrainerControls
            config={speedTrainer.config}
            onUpdateConfig={speedTrainer.setConfig}
            onToggleEnabled={speedTrainer.toggleEnabled}
            completedLoops={speedTrainer.completedLoops}
            activePct={speedTrainer.activePct}
            hasLoopRange={Boolean(loopRange)}
          />
        </View>
      ) : null}

      {/* Display & Auto-Scroll */}
      <View style={[styles.studioCard, { backgroundColor: palette.bg, borderColor: palette.border }]}>
        <Text style={[styles.studioGroupLabel, { color: palette.textMuted }]}>
          Display &amp; Scroll
        </Text>
        <View style={styles.studioWrapRow}>
          <Pressable
            onPress={decrementFontSize}
            style={[styles.toolIconBtn, { borderColor: palette.border }]}
          >
            <Text style={[styles.fontBtnLabel, { color: palette.text }]}>A−</Text>
          </Pressable>
          <Text style={[styles.fontSizeReadout, { color: palette.textMuted }]}>
            {fontSize}px
          </Text>
          <Pressable
            onPress={incrementFontSize}
            style={[styles.toolIconBtn, { borderColor: palette.border }]}
          >
            <Text style={[styles.fontBtnLabel, { color: palette.text }]}>A+</Text>
          </Pressable>
        </View>
        <View style={styles.sliderRow}>
          <Ionicons name="speedometer-outline" size={14} color={palette.textMuted} />
          <Text style={[styles.speedLabel, { color: palette.textMuted }]}>Scroll</Text>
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
          />
          <Text style={[styles.speedValue, { color: palette.textSecondary }]}>
            {autoScrollSpeed}
          </Text>
        </View>
      </View>
    </View>
  ) : null;

  const studioFretboardSlot = studioMode ? (
    <View style={styles.studioSection}>
      <Text style={[styles.studioGroupLabel, { color: palette.textMuted }]}>
        Live Fretboard
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ minWidth: 340 }}>
          <LiveFretboard
            stringLabels={asciiStringLabels}
            activeNotes={asciiActiveNotes}
            isLeftHanded={isLeftHanded}
          />
        </View>
      </ScrollView>

      <ChordDiagramStrip chords={detectedChords} isLeftHanded={isLeftHanded} compact />

      <View style={[styles.studioCard, { backgroundColor: palette.bg, borderColor: palette.border }]}>
        <Text style={[styles.studioGroupLabel, { color: palette.textMuted }]}>
          Reader Preferences
        </Text>
        <View style={styles.studioWrapRow}>
          <Pressable
            onPress={toggleLeftHanded}
            style={[
              styles.miniChip,
              {
                borderColor: isLeftHanded ? palette.accent : palette.border,
                backgroundColor: isLeftHanded ? palette.accentSoft : 'transparent',
              },
            ]}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: isLeftHanded ? palette.accent : palette.textSecondary }}>
              {isLeftHanded ? 'Left-Handed: ON' : 'Left-Handed'}
            </Text>
          </Pressable>
          <Pressable
            onPress={toggleKeepAwake}
            style={[
              styles.miniChip,
              {
                borderColor: keepAwake ? palette.accentAlt : palette.border,
                backgroundColor: keepAwake ? palette.accentAltSoft : 'transparent',
              },
            ]}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: keepAwake ? palette.accentAlt : palette.textSecondary }}>
              {keepAwake ? 'Awake: ON' : 'Keep Awake'}
            </Text>
          </Pressable>
          <Pressable
            onPress={toggleDarkMode}
            style={[styles.miniChip, { borderColor: palette.border }]}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: palette.textSecondary }}>
              {isDarkMode ? 'Light Theme' : 'Dark Theme'}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  ) : null;

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }, studioMode && styles.studioRow]}>
      {/* Headless alphaTab AlphaSynth audio engine — ALWAYS at child index 0 so fold/unfold never unmounts */}
      {hasAudio ? (
        <HiddenSynthBridge
          ref={synthRef}
          alphaTex={compiled.alphaTex}
          looping={looping}
          metronome={metronome}
          countIn={countIn}
          toneProfile={activeToneProfile}
          onPlayerReady={setPlayerReady}
          onPlayingChange={setIsPlayingAudio}
          onCursorChange={smoothPlayback.updateFromEngine}
          onError={(msg) => setAudioError(msg)}
        />
      ) : null}

      {/* Main left tab canvas — measured independently for accurate reflow on fold/unfold */}
      <View style={styles.mainPane} onLayout={handleLayout}>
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

          {!studioMode ? (
            <ChordDiagramStrip chords={detectedChords} isLeftHanded={isLeftHanded} />
          ) : null}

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

        <View
          style={styles.blocksWrap}
          onLayout={(ev) => {
            blocksWrapYRef.current = ev.nativeEvent.layout.y;
          }}
        >
          {renderedBlocks.map((item) => {
            if (item.type === 'text') {
              const headerLine = item.lines.find((l) => isSectionHeader(l));
              const sectionKey = headerLine
                ? headerLine.trim().replace(/^\[|\]$/g, '').trim().toLowerCase()
                : null;
              return (
                <View
                  key={item.key}
                  style={styles.textBlock}
                  onLayout={
                    sectionKey
                      ? (ev) => {
                          sectionYOffsetsRef.current[sectionKey] = ev.nativeEvent.layout.y;
                        }
                      : undefined
                  }
                >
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

            const isActiveChunk = activeCursor?.chunkKey === item.key;
            return (
              <StaffChunkCard
                key={item.key}
                chunkKey={item.key}
                text={item.text}
                isActive={isActiveChunk}
                rangeStartFraction={isActiveChunk ? activeCursor.rangeStartFraction : 0}
                cursorFraction={isActiveChunk ? activeCursor.cursorFraction : 0}
                measureProgress={isActiveChunk ? activeCursor.measureProgress : 0}
                innerWidth={chunkWidths[item.key] ?? 0}
                fontSize={fontSize}
                lineHeight={lineHeight}
                loopSlices={loopSlicesByChunk.get(item.key) ?? EMPTY_LOOP_SLICES}
                abPickMode={abPickMode}
                tapInteractive={abPickMode || (hasAudio && playerReady && !textSelectMode)}
                palette={palette}
                onMeasureCardY={handleMeasureCardY}
                onMeasureInnerW={handleMeasureInnerW}
                onPickChunk={handlePickChunk}
              />
            );
          })}
        </View>

        <View style={[styles.bottomSpacer, studioMode && { height: 48 }]} />
      </ScrollView>

      {/* Compact-only bottom Live Fretboard & collapsible Audio Toolbar */}
      {!studioMode && showFretboard ? (
        <LiveFretboard
          stringLabels={asciiStringLabels}
          activeNotes={asciiActiveNotes}
          isLeftHanded={isLeftHanded}
        />
      ) : null}

      {!studioMode ? (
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
        {/* Always-visible smooth sliding song progress bar along the top edge of toolbar */}
        {hasAudio && (isPlayingAudio || smoothPlayback.smoothTimeMs > 0 || audioDrawerOpen) ? (
          <View
            pointerEvents="none"
            style={[styles.edgeProgressTrack, { backgroundColor: palette.border }]}
          >
            <View
              style={[
                styles.edgeProgressFill,
                {
                  width: `${Math.round(songProgress * 1000) / 10}%`,
                  backgroundColor: palette.accentAlt,
                },
              ]}
            />
          </View>
        ) : null}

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
                {formatMs(smoothPlayback.smoothTimeMs)} / {formatMs(displayEndMs)}
              </Text>
            </View>

            {/* Scrubbable song progress slider */}
            <View style={styles.scrubRow}>
              <Text style={[styles.scrubTime, { color: palette.textMuted }]}>
                {formatMs(smoothPlayback.smoothTimeMs)}
              </Text>
              <Slider
                style={styles.slider}
                minimumValue={0}
                maximumValue={Math.max(1000, displayEndMs)}
                value={Math.min(smoothPlayback.smoothTimeMs, Math.max(1000, displayEndMs))}
                disabled={!playerReady}
                onSlidingStart={(val) => {
                  speedTrainer.notifyManualSeek(activeBarIndex, val);
                  smoothPlayback.previewSeekMs(val);
                }}
                onValueChange={(val) => smoothPlayback.previewSeekMs(val)}
                onSlidingComplete={(val) => {
                  speedTrainer.notifyManualSeek(activeBarIndex, val);
                  synthRef.current?.seekTime(val);
                  smoothPlayback.finishSeek(val);
                }}
                minimumTrackTintColor={palette.accentAlt}
                maximumTrackTintColor={palette.border}
                thumbTintColor={palette.accentAlt}
                accessibilityLabel="Song playback progress"
              />
              <Text style={[styles.scrubTime, { color: palette.textMuted, textAlign: 'right' }]}>
                {formatMs(displayEndMs)}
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
                            ? palette.accentAltSoft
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
                  onPress={() => {
                    synthRef.current?.stop();
                    smoothPlayback.reset();
                    speedTrainer.reset();
                  }}
                  style={[styles.miniChip, { borderColor: palette.border }]}
                  accessibilityLabel="Stop audio"
                >
                  <Ionicons name="stop" size={13} color={palette.textSecondary} />
                </Pressable>
                <Pressable
                  onPress={handleToggleAbPick}
                  style={[
                    styles.miniChip,
                    {
                      borderColor: abPickMode || loopRange ? palette.accent : palette.border,
                      backgroundColor:
                        abPickMode || loopRange ? palette.accentSoft : 'transparent',
                    },
                  ]}
                  accessibilityLabel="Toggle A-B section loop picker"
                  testID="ascii-ab-toggle"
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color: abPickMode || loopRange ? palette.accent : palette.textMuted,
                    }}
                  >
                    {abPickMode
                      ? abAnchorBar === null
                        ? 'Tap A'
                        : `A:${abAnchorBar + 1}→B`
                      : loopRange
                        ? `A–B ${loopRange.startBar + 1}–${loopRange.endBar + 1}`
                        : 'A–B'}
                  </Text>
                </Pressable>
                {loopRange || abPickMode ? (
                  <Pressable
                    onPress={handleClearLoop}
                    style={[styles.miniChip, { borderColor: palette.border }]}
                    accessibilityLabel="Clear A-B loop"
                  >
                    <Ionicons name="close" size={13} color={palette.textSecondary} />
                  </Pressable>
                ) : null}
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
                        ? palette.accentAltSoft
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
                <Pressable
                  onPress={() => setTextSelectMode((v) => !v)}
                  style={[
                    styles.miniChip,
                    {
                      borderColor: textSelectMode ? palette.accent : palette.border,
                      backgroundColor: textSelectMode ? palette.accentSoft : 'transparent',
                    },
                  ]}
                  accessibilityLabel="Toggle text selection mode instead of tap-to-seek"
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color: textSelectMode ? palette.accent : palette.textMuted,
                    }}
                  >
                    Select
                  </Text>
                </Pressable>
                <Pressable
                  onPress={toggleToneRack}
                  style={[
                    styles.miniChip,
                    {
                      borderColor: toneRackEnabled ? palette.accentAlt : palette.border,
                      backgroundColor: toneRackEnabled ? palette.accentAltSoft : 'transparent',
                    },
                  ]}
                  accessibilityLabel="Toggle Studio DSP tone rack"
                  testID="studio-dsp-toggle"
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color: toneRackEnabled ? palette.accentAlt : palette.textMuted,
                    }}
                  >
                    {toneRackEnabled ? 'Studio DSP: On' : 'Studio DSP: Dry'}
                  </Text>
                </Pressable>
              </View>
            </View>

            {abPickMode ? (
              <Text style={[styles.abPickHint, { color: palette.accent }]}>
                {abAnchorBar === null
                  ? 'Tap any measure in the tab above to set Bar A.'
                  : `Bar A set to ${abAnchorBar + 1}. Tap a second measure to set Bar B.`}
              </Text>
            ) : null}

            {/* BPM Slider */}
            <View style={styles.sliderRow}>
              <Ionicons name="musical-note-outline" size={14} color={palette.accent} />
              <Text style={[styles.speedLabel, { color: palette.textMuted }]}>BPM</Text>
              <Slider
                style={styles.slider}
                minimumValue={40}
                maximumValue={240}
                step={2}
                value={bpm}
                onValueChange={setBpm}
                minimumTrackTintColor={palette.accentAlt}
                maximumTrackTintColor={palette.border}
                thumbTintColor={palette.accentAlt}
              />
              <Text style={[styles.speedValue, { color: palette.text }]}>{bpm}</Text>
            </View>

            <SpeedTrainerControls
              config={speedTrainer.config}
              onUpdateConfig={speedTrainer.setConfig}
              onToggleEnabled={speedTrainer.toggleEnabled}
              completedLoops={speedTrainer.completedLoops}
              activePct={speedTrainer.activePct}
              hasLoopRange={Boolean(loopRange)}
            />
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
                    : palette.accentAltSoft,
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
                color={isPlayingAudio ? palette.onAccent : palette.accentAlt}
              />
              <Text
                style={[
                  styles.playButtonText,
                  { color: isPlayingAudio ? palette.onAccent : palette.accentAlt },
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
              color={isAutoScrolling ? palette.onAccent : palette.accent}
            />
            <Text
              style={[
                styles.playButtonText,
                { color: isAutoScrolling ? palette.onAccent : palette.accent },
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

          {/* Fretboard, Left-Handed, Audio Drawer, Keep Awake & Theme */}
          <View style={styles.toggles}>
            <Pressable
              onPress={() => setShowFretboard((v) => !v)}
              style={[
                styles.toolIconBtn,
                {
                  borderColor: showFretboard ? palette.accentAlt : palette.border,
                  backgroundColor: showFretboard ? palette.accentAltSoft : 'transparent',
                },
              ]}
              accessibilityLabel="Toggle live fretboard"
              testID="fretboard-toggle"
            >
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: '800',
                  color: showFretboard ? palette.accentAlt : palette.textSecondary,
                }}
              >
                Fret
              </Text>
            </Pressable>

            <Pressable
              onPress={toggleLeftHanded}
              style={[
                styles.toolIconBtn,
                {
                  borderColor: isLeftHanded ? palette.accent : palette.border,
                  backgroundColor: isLeftHanded ? palette.accentSoft : 'transparent',
                },
              ]}
              accessibilityLabel="Toggle left-handed mirror mode"
              testID="lefthanded-toggle"
            >
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: '800',
                  color: isLeftHanded ? palette.accent : palette.textSecondary,
                }}
              >
                LH
              </Text>
            </Pressable>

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
                  backgroundColor: keepAwake ? palette.accentAltSoft : 'transparent',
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
      ) : null}
      </View>

      {/* Pinned right-hand Studio side panel on studio/wide viewports */}
      {studioMode ? (
        <ReaderStudioPanel
          width={studioPanelWidth}
          collapsed={studioCollapsed}
          onToggleCollapse={() => setStudioCollapsed((v) => !v)}
          practiceSlot={studioPracticeSlot}
          fretboardSlot={studioFretboardSlot}
          notesAndOstSlot={notesAndOstSlot}
        />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, width: '100%' },
  studioRow: { flexDirection: 'row' },
  mainPane: { flex: 1, minWidth: 0 },
  studioSection: { gap: 10 },
  studioTransportRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  studioPlayFlex: { flex: 1, justifyContent: 'center' },
  studioCard: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 9,
    gap: 7,
  },
  studioGroupLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  studioWrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
  },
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
    position: 'relative',
  },
  chunkTopProgressTrack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
  },
  chunkTopProgressFill: {
    height: '100%',
  },
  staffInner: {
    alignSelf: 'flex-start',
    position: 'relative',
  },
  playheadSweep: {
    position: 'absolute',
    top: -4,
    bottom: -4,
    borderRadius: 2,
  },
  loopSliceTint: {
    position: 'absolute',
    top: -4,
    bottom: -4,
    borderRadius: 4,
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  abPickHint: {
    fontSize: 11,
    fontWeight: '700',
  },
  playheadLine: {
    position: 'absolute',
    top: -5,
    bottom: -5,
    width: 2.5,
    borderRadius: 2,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 4,
    elevation: 4,
  },
  staffText: { includeFontPadding: false },
  bottomSpacer: { height: 140 },
  toolbar: {
    borderTopWidth: 1,
    paddingHorizontal: 10,
    paddingTop: 8,
    gap: 6,
    position: 'relative',
  },
  edgeProgressTrack: {
    position: 'absolute',
    top: -1,
    left: 0,
    right: 0,
    height: 3,
    zIndex: 5,
  },
  edgeProgressFill: {
    height: '100%',
  },
  scrubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  scrubTime: {
    fontSize: 10,
    fontWeight: '700',
    minWidth: 30,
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
