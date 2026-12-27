import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { resolveApiAssetUrl } from '@/lib/api';
import { useSmoothPlayback } from '@/lib/useSmoothPlayback';
import type { GuitarProViewerProps } from './GuitarProViewer';

let alphaTabScriptPromise: Promise<any> | null = null;

export function loadAlphaTabBrowserScript(): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser window unavailable'));
  }
  const win = window as any;
  if (win.alphaTab?.AlphaTabApi) {
    return Promise.resolve(win.alphaTab);
  }
  if (alphaTabScriptPromise) return alphaTabScriptPromise;

  alphaTabScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-vgtab-alphatab]');
    if (existing) {
      existing.addEventListener('load', () => resolve(win.alphaTab));
      existing.addEventListener('error', () =>
        reject(new Error('Failed to load local alphaTab script')),
      );
      return;
    }

    const script = document.createElement('script');
    script.src = '/alphatab/alphaTab.min.js';
    script.async = true;
    script.setAttribute('data-vgtab-alphatab', '1');
    script.onload = () => {
      if (win.alphaTab?.AlphaTabApi) {
        resolve(win.alphaTab);
      } else {
        reject(new Error('alphaTab loaded without exposing window.alphaTab'));
      }
    };
    script.onerror = () => {
      alphaTabScriptPromise = null;
      reject(new Error('Failed to load /alphatab/alphaTab.min.js'));
    };
    document.head.appendChild(script);
  });

  return alphaTabScriptPromise;
}

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Web Guitar Pro Viewer powered by local UMD alphaTab + bundled offline sonivox.sf3.
 */
export function GuitarProViewer({
  fileUrl,
  base64Data,
  title,
  isDarkMode,
}: GuitarProViewerProps) {
  const { palette, toggleDarkMode } = useReaderPrefs();
  const insets = useSafeAreaInsets();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<any>(null);

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [playerReady, setPlayerReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [tempoScale, setTempoScale] = useState(1);
  const [looping, setLooping] = useState(false);
  const [metronome, setMetronome] = useState(false);
  const [countIn, setCountIn] = useState(false);
  const [scoreMeta, setScoreMeta] = useState<{ title?: string; tempo?: number } | null>(null);
  const smoothPlayback = useSmoothPlayback(playing);
  const updateSmoothRef = useRef(smoothPlayback.updateFromEngine);
  updateSmoothRef.current = smoothPlayback.updateFromEngine;
  const barStartsRef = useRef<number[]>([]);
  const barDurationsRef = useRef<number[]>([]);
  const totalTicksRef = useRef<number>(0);

  const isDarkRef = useRef(isDarkMode);
  isDarkRef.current = isDarkMode;
  const togglesRef = useRef({ looping, metronome, countIn, tempoScale });
  togglesRef.current = { looping, metronome, countIn, tempoScale };

  useEffect(() => {
    let disposed = false;
    let resizeObserver: ResizeObserver | null = null;
    let lastWidth = 0;

    async function mountAlphaTab() {
      if (!hostRef.current) return;
      setStatus('loading');
      setErrorMsg(null);
      setPlayerReady(false);
      setPlaying(false);

      try {
        const alphaTab = await loadAlphaTabBrowserScript();
        if (disposed || !hostRef.current) return;

        hostRef.current.innerHTML = '';

        const containerW = hostRef.current.clientWidth || 360;
        const responsiveScale = containerW < 500 ? 0.65 : 0.92;
        const dark = isDarkRef.current;

        const api = new alphaTab.AlphaTabApi(hostRef.current, {
          core: {
            engine: 'svg',
            useWorkers: false,
            fontDirectory: '/alphatab/font/',
          },
          display: {
            layoutMode: alphaTab.LayoutMode.Page,
            scale: responsiveScale,
            stretchForce: 0.85,
            padding: [16, 8, 16, 8],
            resources: {
              mainGlyphColor: dark ? '#FDE68A' : '#22180F',
              secondaryGlyphColor: dark ? '#A8947A' : '#7C6850',
              staffLineColor: dark ? '#574534' : '#9A8468',
              barSeparatorColor: dark ? '#7C634A' : '#574534',
              scoreInfoColor: dark ? '#FEF3C7' : '#22180F',
              barNumberColor: dark ? '#F59E0B' : '#D97706',
            },
          },
          player: {
            enablePlayer: true,
            enableCursor: true,
            enableUserInteraction: true,
            soundFont: '/alphatab/soundfont/sonivox.sf3',
            scrollMode: alphaTab.ScrollMode.Off,
          },
        });

        apiRef.current = api;

        api.renderFinished.on(() => {
          if (!disposed) setStatus('ready');
        });
        api.scoreLoaded.on((score: any) => {
          if (!disposed) setScoreMeta({ title: score.title, tempo: score.tempo });
          const mbs: any[] = score?.masterBars ?? [];
          barStartsRef.current = mbs.map((mb) => mb.start || 0);
          barDurationsRef.current = mbs.map((mb) => {
            try {
              return mb.calculateDuration ? mb.calculateDuration() : 3840;
            } catch {
              return 3840;
            }
          });
          if (mbs.length > 0) {
            const last = mbs.length - 1;
            totalTicksRef.current =
              (barStartsRef.current[last] || 0) + (barDurationsRef.current[last] || 3840);
          } else {
            totalTicksRef.current = 0;
          }
        });
        api.playerReady.on(() => {
          if (disposed) return;
          const t = togglesRef.current;
          api.isLooping = t.looping;
          api.metronomeVolume = t.metronome ? 1 : 0;
          api.countInVolume = t.countIn ? 1 : 0;
          api.playbackSpeed = t.tempoScale;
          setPlayerReady(true);
        });
        api.playerStateChanged.on((e: any) => {
          if (!disposed) setPlaying(e.state === 1);
        });
        api.playerPositionChanged.on((e: any) => {
          if (!disposed) {
            const currentTime = e.currentTime || 0;
            const endTime = e.endTime || 0;
            const tick = e.currentTick || 0;
            const endTick = e.endTick || totalTicksRef.current || 1;
            const starts = barStartsRef.current;
            let barIndex = -1;
            let barProgress = 0;
            let barDurationMs = 2000;
            if (starts.length > 0) {
              barIndex = 0;
              for (let i = 0; i < starts.length; i++) {
                if (starts[i] <= tick) barIndex = i;
                else break;
              }
              const startTick = starts[barIndex] || 0;
              const nextTick =
                barIndex + 1 < starts.length
                  ? starts[barIndex + 1]
                  : Math.max(endTick, totalTicksRef.current, startTick + (barDurationsRef.current[barIndex] || 3840));
              const spanTicks = Math.max(1, nextTick - startTick);
              barProgress = Math.max(0, Math.min(1, (tick - startTick) / spanTicks));
              if (endTime > 0 && endTick > 0) {
                barDurationMs = Math.max(200, (spanTicks / endTick) * endTime);
              }
            }
            updateSmoothRef.current({
              currentTime,
              endTime,
              barIndex,
              barProgress,
              barDurationMs,
              playbackSpeed: api.playbackSpeed || 1,
              totalBars: starts.length,
            });
          }
        });
        api.error.on((err: unknown) => {
          if (!disposed) {
            setStatus('error');
            setErrorMsg(err instanceof Error ? err.message : String(err));
          }
        });

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver((entries) => {
            const w = Math.round(entries[0]?.contentRect?.width ?? 0);
            if (w > 0 && Math.abs(w - lastWidth) > 8) {
              lastWidth = w;
              try {
                api.render();
              } catch {
                // Ignore transient resize errors
              }
            }
          });
          resizeObserver.observe(hostRef.current);
        }

        if (base64Data) {
          const binary = atob(base64Data);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          api.load(bytes);
        } else if (fileUrl) {
          const resolvedUrl = resolveApiAssetUrl(fileUrl);
          const res = await fetch(resolvedUrl);
          if (!res.ok) {
            throw new Error(`Failed to fetch Guitar Pro file (HTTP ${res.status})`);
          }
          const buffer = await res.arrayBuffer();
          api.load(new Uint8Array(buffer));
        } else {
          throw new Error('No Guitar Pro file source provided.');
        }
      } catch (err) {
        if (!disposed) {
          setStatus('error');
          setErrorMsg(err instanceof Error ? err.message : String(err));
        }
      }
    }

    mountAlphaTab();

    return () => {
      disposed = true;
      if (resizeObserver) resizeObserver.disconnect();
      if (apiRef.current) {
        try {
          apiRef.current.destroy();
        } catch {
          // Ignore teardown errors
        }
        apiRef.current = null;
      }
    };
  }, [fileUrl, base64Data]);

  // Update theme in-place without tearing down alphaTab or interrupting audio playback
  useEffect(() => {
    const api = apiRef.current;
    const alphaTab = typeof window !== 'undefined' ? (window as any).alphaTab : null;
    if (!api || !alphaTab?.model?.Color) return;
    try {
      const res = api.settings.display.resources;
      res.mainGlyphColor = alphaTab.model.Color.fromJson(isDarkMode ? '#FDE68A' : '#22180F');
      res.secondaryGlyphColor = alphaTab.model.Color.fromJson(isDarkMode ? '#A8947A' : '#7C6850');
      res.staffLineColor = alphaTab.model.Color.fromJson(isDarkMode ? '#574534' : '#9A8468');
      res.barSeparatorColor = alphaTab.model.Color.fromJson(isDarkMode ? '#7C634A' : '#574534');
      res.scoreInfoColor = alphaTab.model.Color.fromJson(isDarkMode ? '#FEF3C7' : '#22180F');
      res.barNumberColor = alphaTab.model.Color.fromJson(isDarkMode ? '#F59E0B' : '#D97706');
      api.updateSettings();
      api.render();
    } catch {
      // Ignore transient theme update errors
    }
  }, [isDarkMode]);

  const handleTogglePlay = () => {
    const api = apiRef.current;
    if (!api || !playerReady) return;
    api.playPause();
  };

  const handleStop = () => {
    apiRef.current?.stop();
    smoothPlayback.reset();
  };

  const songProgress =
    smoothPlayback.smoothEndMs > 0
      ? Math.max(0, Math.min(1, smoothPlayback.smoothTimeMs / smoothPlayback.smoothEndMs))
      : 0;

  const handleToggleLoop = () => {
    const next = !looping;
    setLooping(next);
    if (apiRef.current) apiRef.current.isLooping = next;
  };

  const handleToggleMetronome = () => {
    const next = !metronome;
    setMetronome(next);
    if (apiRef.current) apiRef.current.metronomeVolume = next ? 1 : 0;
  };

  const handleToggleCountIn = () => {
    const next = !countIn;
    setCountIn(next);
    if (apiRef.current) apiRef.current.countInVolume = next ? 1 : 0;
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <View
          style={[
            styles.metaBanner,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Ionicons name="musical-notes-outline" size={16} color={palette.accentAlt} />
          <Text style={[styles.metaText, { color: palette.textSecondary }]}>
            {scoreMeta?.title || title}
            {scoreMeta?.tempo ? ` • ${Math.round(scoreMeta.tempo * tempoScale)} BPM` : ''}
            {playerReady ? ' • Audio Ready' : ' • Loading SoundFont…'}
          </Text>
          <Text style={[styles.timeText, { color: palette.textMuted }]}>
            {formatMs(smoothPlayback.smoothTimeMs)} / {formatMs(smoothPlayback.smoothEndMs)}
          </Text>
        </View>

        {status === 'loading' ? (
          <View style={styles.stateBox}>
            <ActivityIndicator size="small" color={palette.accent} />
            <Text style={[styles.stateText, { color: palette.textMuted }]}>
              Rendering Guitar Pro score…
            </Text>
          </View>
        ) : null}

        {status === 'error' ? (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: palette.surface, borderColor: palette.warning },
            ]}
          >
            <Ionicons name="alert-circle-outline" size={24} color={palette.warning} />
            <Text style={[styles.errorTitle, { color: palette.text }]}>
              Could not render Guitar Pro file
            </Text>
            <Text style={[styles.stateText, { color: palette.textMuted }]}>{errorMsg}</Text>
          </View>
        ) : null}

        <View
          style={[
            styles.scoreCard,
            { backgroundColor: palette.tabStaffBg, borderColor: palette.border },
          ]}
        >
          <div
            ref={hostRef}
            style={{ width: '100%', minHeight: 240, overflowX: 'hidden' }}
          />
        </View>
      </ScrollView>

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

        <View style={styles.progressRow}>
          <Text style={[styles.progressTime, { color: palette.textMuted }]}>
            {formatMs(smoothPlayback.smoothTimeMs)}
          </Text>
          <Slider
            style={styles.slider}
            minimumValue={0}
            maximumValue={Math.max(1000, smoothPlayback.smoothEndMs)}
            value={Math.min(
              smoothPlayback.smoothTimeMs,
              Math.max(1000, smoothPlayback.smoothEndMs),
            )}
            disabled={!playerReady}
            onSlidingStart={(v) => smoothPlayback.previewSeekMs(v)}
            onValueChange={(v) => smoothPlayback.previewSeekMs(v)}
            onSlidingComplete={(v) => {
              if (apiRef.current) apiRef.current.timePosition = Math.max(0, v);
              smoothPlayback.finishSeek(v);
            }}
            minimumTrackTintColor={palette.accentAlt}
            maximumTrackTintColor={palette.border}
            thumbTintColor={palette.accentAlt}
            accessibilityLabel="Guitar Pro playback progress"
          />
          <Text style={[styles.progressTime, { color: palette.textMuted, textAlign: 'right' }]}>
            {formatMs(smoothPlayback.smoothEndMs)}
          </Text>
        </View>

        <View style={styles.row}>
          <Pressable
            onPress={handleTogglePlay}
            disabled={!playerReady}
            style={[
              styles.playBtn,
              {
                backgroundColor: playing ? palette.accent : palette.accentSoft,
                borderColor: palette.accent,
                opacity: playerReady ? 1 : 0.5,
              },
            ]}
          >
            <Ionicons
              name={playing ? 'pause' : 'play'}
              size={16}
              color={playing ? palette.onAccent : palette.accent}
            />
            <Text style={[styles.playLabel, { color: playing ? palette.onAccent : palette.accent }]}>
              {playing ? 'Pause' : 'Play'}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleStop}
            disabled={!playerReady}
            style={[styles.iconBtn, { borderColor: palette.border, opacity: playerReady ? 1 : 0.5 }]}
            accessibilityLabel="Stop and reset"
          >
            <Ionicons name="stop" size={15} color={palette.textSecondary} />
          </Pressable>

          <Pressable
            onPress={handleToggleLoop}
            style={[
              styles.chipBtn,
              {
                borderColor: looping ? palette.accent : palette.border,
                backgroundColor: looping ? palette.accentSoft : 'transparent',
              },
            ]}
          >
            <Ionicons name="repeat" size={14} color={looping ? palette.accent : palette.textMuted} />
          </Pressable>

          <Pressable
            onPress={handleToggleMetronome}
            style={[
              styles.chipBtn,
              {
                borderColor: metronome ? palette.accentAlt : palette.border,
                backgroundColor: metronome ? palette.accentAltSoft : 'transparent',
              },
            ]}
            accessibilityLabel="Toggle metronome"
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: metronome ? palette.accentAlt : palette.textMuted }}>
              Met
            </Text>
          </Pressable>

          <Pressable
            onPress={handleToggleCountIn}
            style={[
              styles.chipBtn,
              {
                borderColor: countIn ? palette.accent : palette.border,
                backgroundColor: countIn ? palette.accentSoft : 'transparent',
              },
            ]}
            accessibilityLabel="Toggle count-in"
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: countIn ? palette.accent : palette.textMuted }}>
              1-4
            </Text>
          </Pressable>

          <Pressable
            onPress={toggleDarkMode}
            style={[styles.iconBtn, { borderColor: palette.border, marginLeft: 'auto' }]}
            accessibilityLabel="Toggle dark or light reader theme"
          >
            <Ionicons
              name={isDarkMode ? 'moon' : 'contrast-outline'}
              size={15}
              color={palette.textSecondary}
            />
          </Pressable>
        </View>

        <View style={styles.tempoRow}>
          <Text style={[styles.tempoLabel, { color: palette.textMuted }]}>Tempo</Text>
          <Slider
            style={styles.slider}
            minimumValue={0.5}
            maximumValue={1.5}
            step={0.05}
            value={tempoScale}
            onValueChange={(v) => {
              setTempoScale(v);
              if (apiRef.current) apiRef.current.playbackSpeed = v;
            }}
            minimumTrackTintColor={palette.accent}
            maximumTrackTintColor={palette.border}
            thumbTintColor={palette.accent}
          />
          <Text style={[styles.tempoValue, { color: palette.textSecondary }]}>
            {Math.round(tempoScale * 100)}%
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, width: '100%' },
  scroll: { flex: 1 },
  scrollContent: {
    padding: 12,
    gap: 10,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  metaBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  metaText: { fontSize: 12, fontWeight: '600', flex: 1 },
  timeText: { fontSize: 11, fontWeight: '700' },
  scoreCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 8,
    width: '100%',
    overflow: 'hidden',
  },
  stateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 16,
  },
  stateText: { fontSize: 13, textAlign: 'center' },
  errorBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    gap: 8,
  },
  errorTitle: { fontSize: 15, fontWeight: '700' },
  toolbar: {
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 8,
    gap: 4,
    position: 'relative',
  },
  edgeProgressTrack: {
    position: 'absolute',
    top: -1,
    left: 0,
    right: 0,
    height: 3,
  },
  edgeProgressFill: {
    height: '100%',
  },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  progressTime: { fontSize: 10, fontWeight: '700', minWidth: 30 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  playLabel: { fontSize: 13, fontWeight: '700' },
  iconBtn: {
    height: 32,
    width: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipBtn: {
    height: 32,
    minWidth: 34,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tempoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tempoLabel: { fontSize: 11, fontWeight: '600' },
  slider: { flex: 1, height: 28 },
  tempoValue: { fontSize: 11, fontWeight: '700', minWidth: 36, textAlign: 'right' },
});
