import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { resolveApiAssetUrl } from '@/lib/api';
import {
  DEFAULT_TRACK_MIXER_STATE,
  alphaTabStringToIndex,
  midiNoteToPitchName,
  type FretboardNote,
  type LoopRange,
  type ScoreTrackInfo,
  type TrackMixerChannelState,
} from '@/lib/playbackTypes';
import { uint8ToBase64 } from '@/lib/exportFile';
import { useSmoothPlayback } from '@/lib/useSmoothPlayback';
import { useSpeedTrainer } from '@/lib/useSpeedTrainer';
import type { GuitarProViewerHandle, GuitarProViewerProps } from './GuitarProViewer';
import { LiveFretboard } from './LiveFretboard';
import { ReaderStudioPanel } from './ReaderStudioPanel';
import { SpeedTrainerControls } from './SpeedTrainerControls';
import { TrackMixerContent, TrackMixerSheet } from './TrackMixerSheet';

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
export const GuitarProViewer = forwardRef<GuitarProViewerHandle, GuitarProViewerProps>(
  function GuitarProViewer(
    {
      fileUrl,
      base64Data,
      alphaTexData,
      title,
      isDarkMode,
      initialPrefs,
      onPrefsChange,
      onPracticeStateChange,
      studioMode = false,
      studioPanelWidth = 300,
      headerSlot,
      notesAndOstSlot,
    },
    ref,
  ) {
  const { palette, toggleDarkMode, isLeftHanded, toggleLeftHanded } = useReaderPrefs();
  const insets = useSafeAreaInsets();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<any>(null);

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [playerReady, setPlayerReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [tempoScale, setTempoScale] = useState(initialPrefs?.tempoScale ?? 1);
  const [looping, setLooping] = useState(false);
  const [metronome, setMetronome] = useState(false);
  const [countIn, setCountIn] = useState(false);
  const [scoreMeta, setScoreMeta] = useState<{ title?: string; tempo?: number } | null>(null);
  const [tracks, setTracks] = useState<ScoreTrackInfo[]>([]);
  const [visibleTrackIndex, setVisibleTrackIndex] = useState(0);
  const [trackStates, setTrackStates] = useState<Record<number, TrackMixerChannelState>>({});
  const [mixerOpen, setMixerOpen] = useState(false);
  const [loopDrawerOpen, setLoopDrawerOpen] = useState(false);
  const [loopRange, setLoopRange] = useState<LoopRange | null>(
    initialPrefs?.loopRange ?? null,
  );
  const pendingInitialLoopRef = useRef<LoopRange | null>(initialPrefs?.loopRange ?? null);
  const didMountPrefsRef = useRef(false);
  const onPrefsChangeRef = useRef(onPrefsChange);
  onPrefsChangeRef.current = onPrefsChange;
  const onPracticeStateChangeRef = useRef(onPracticeStateChange);
  onPracticeStateChangeRef.current = onPracticeStateChange;

  useEffect(() => {
    if (!didMountPrefsRef.current) {
      didMountPrefsRef.current = true;
      return;
    }
    onPrefsChangeRef.current?.({ tempoScale, loopRange });
  }, [tempoScale, loopRange]);

  useEffect(() => {
    onPracticeStateChangeRef.current?.(playing, Math.round(tempoScale * 100));
  }, [playing, tempoScale]);
  const [scoreBars, setScoreBars] = useState(0);
  const [showFretboard, setShowFretboard] = useState(false);
  const [activeNotes, setActiveNotes] = useState<FretboardNote[]>([]);
  const [studioCollapsed, setStudioCollapsed] = useState(false);
  const smoothPlayback = useSmoothPlayback(playing);
  const updateSmoothRef = useRef(smoothPlayback.updateFromEngine);
  updateSmoothRef.current = smoothPlayback.updateFromEngine;
  const barStartsRef = useRef<number[]>([]);
  const barDurationsRef = useRef<number[]>([]);
  const totalTicksRef = useRef<number>(0);
  const loopingRef = useRef<boolean>(looping);
  loopingRef.current = looping;
  const hasRangeRef = useRef<boolean>(false);

  const handleTrainerSpeedChange = useCallback((speedMultiplier: number) => {
    setTempoScale(speedMultiplier);
    if (apiRef.current) apiRef.current.playbackSpeed = speedMultiplier;
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      pause: () => apiRef.current?.pause(),
      exportScore: async (format: 'gp' | 'mid' | 'tex') => {
        const api = apiRef.current;
        const alphaTab = typeof window !== 'undefined' ? (window as any).alphaTab : null;
        if (!api?.score || !alphaTab) {
          throw new Error('Score is not loaded yet.');
        }
        if (format === 'gp') {
          const bytes: Uint8Array = new alphaTab.exporter.Gp7Exporter().export(api.score, api.settings);
          return uint8ToBase64(bytes);
        }
        if (format === 'mid') {
          const midiFile = new alphaTab.midi.MidiFile();
          midiFile.format = alphaTab.midi.MidiFileFormat.MultiTrack;
          const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile, true);
          new alphaTab.midi.MidiFileGenerator(api.score, api.settings, handler).generate();
          return uint8ToBase64(midiFile.toBinary());
        }
        return new alphaTab.exporter.AlphaTexExporter().exportToString(api.score, api.settings) as string;
      },
    }),
    [],
  );

  const speedTrainer = useSpeedTrainer({
    isPlaying: playing,
    barIndex: smoothPlayback.barIndex,
    smoothTimeMs: smoothPlayback.smoothTimeMs,
    loopRange,
    onSpeedChange: handleTrainerSpeedChange,
  });
  const resetTrainerRef = useRef(speedTrainer.reset);
  resetTrainerRef.current = speedTrainer.reset;
  const notifyManualSeekRef = useRef(speedTrainer.notifyManualSeek);
  notifyManualSeekRef.current = speedTrainer.notifyManualSeek;
  const visibleTrackIdxRef = useRef(visibleTrackIndex);
  visibleTrackIdxRef.current = visibleTrackIndex;

  const extractBeatNotes = (beat: any): FretboardNote[] => {
    const staff = beat?.voice?.bar?.staff;
    if (!beat || !staff || staff.isPercussion) return [];
    const strCount = staff.tuning?.length || 6;
    const out: FretboardNote[] = [];
    for (const n of beat.notes ?? []) {
      if (!n || !n.isStringed || Number.isNaN(n.fret) || Number.isNaN(n.string)) continue;
      const strIdx = alphaTabStringToIndex(n.string, strCount);
      if (strIdx < 0 || strIdx >= strCount) continue;
      const kind: FretboardNote['kind'] =
        n.fret === 0 ? 'open' : n.isHarmonic || n.hasBend ? 'special' : 'fretted';
      out.push({ stringIndex: strIdx, fret: n.fret, kind });
    }
    return out;
  };

  const totalBars = scoreBars > 0 ? scoreBars : smoothPlayback.totalBars;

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
          if (!disposed) {
            const nextTracks: ScoreTrackInfo[] = (score?.tracks ?? []).map(
              (t: any, index: number) => ({
                index,
                name: t?.name || `Track ${index + 1}`,
                shortName: t?.shortName || '',
                isPercussion: Boolean(t?.isPercussion),
                program:
                  typeof t?.playbackInfo?.program === 'number'
                    ? t.playbackInfo.program
                    : 25,
                primaryChannel:
                  typeof t?.playbackInfo?.primaryChannel === 'number'
                    ? t.playbackInfo.primaryChannel
                    : 0,
                secondaryChannel:
                  typeof t?.playbackInfo?.secondaryChannel === 'number'
                    ? t.playbackInfo.secondaryChannel
                    : 1,
                tuningLabels: ((t?.staves?.[0]?.tuning ?? []) as number[]).map(
                  midiNoteToPitchName,
                ),
              }),
            );
            const initLoop = pendingInitialLoopRef.current;
            pendingInitialLoopRef.current = null;
            if (initLoop && mbs.length > 0 && initLoop.endBar < mbs.length) {
              const startTick = barStartsRef.current[initLoop.startBar] || 0;
              const endTick =
                initLoop.endBar + 1 < mbs.length
                  ? barStartsRef.current[initLoop.endBar + 1]
                  : Math.max(totalTicksRef.current, startTick + (barDurationsRef.current[initLoop.endBar] || 3840));
              hasRangeRef.current = true;
              api.playbackRange = { startTick, endTick };
              api.isLooping = true;
              setLoopRange(initLoop);
            } else {
              hasRangeRef.current = false;
              api.playbackRange = null;
              api.isLooping = loopingRef.current;
              setLoopRange(null);
            }
            setScoreMeta({ title: score.title, tempo: score.tempo });
            setScoreBars(mbs.length);
            setTracks(nextTracks);
            setVisibleTrackIndex(0);
            const initStates: Record<number, TrackMixerChannelState> = {};
            for (const t of nextTracks) initStates[t.index] = { ...DEFAULT_TRACK_MIXER_STATE };
            setTrackStates(initStates);
            setActiveNotes([]);
            resetTrainerRef.current();
          }
        });
        api.playedBeatChanged.on((beat: any) => {
          if (disposed || !beat) return;
          const trackIdx = beat?.voice?.bar?.staff?.track?.index;
          if (typeof trackIdx === 'number' && trackIdx !== visibleTrackIdxRef.current) return;
          setActiveNotes(extractBeatNotes(beat));
        });
        api.beatMouseDown.on((beat: any) => {
          if (disposed || !beat) return;
          notifyManualSeekRef.current();
          setActiveNotes(extractBeatNotes(beat));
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

        if (alphaTexData) {
          api.tex(alphaTexData);
        } else if (base64Data) {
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
            throw new Error(`Failed to fetch score file (HTTP ${res.status})`);
          }
          const buffer = await res.arrayBuffer();
          api.load(new Uint8Array(buffer));
        } else {
          throw new Error('No score file source provided.');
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
  }, [fileUrl, base64Data, alphaTexData]);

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
    setActiveNotes([]);
    smoothPlayback.reset();
    speedTrainer.reset();
  };

  const songProgress =
    smoothPlayback.smoothEndMs > 0
      ? Math.max(0, Math.min(1, smoothPlayback.smoothTimeMs / smoothPlayback.smoothEndMs))
      : 0;

  const handleToggleLoop = () => {
    const next = !looping;
    setLooping(next);
    loopingRef.current = next;
    if (apiRef.current && !hasRangeRef.current) apiRef.current.isLooping = next;
  };

  const applyLoopRange = useCallback(
    (next: LoopRange | null) => {
      setLoopRange(next);
      const api = apiRef.current;
      const starts = barStartsRef.current;
      if (!next || starts.length === 0) {
        hasRangeRef.current = false;
        resetTrainerRef.current();
        if (api) {
          api.playbackRange = null;
          api.isLooping = loopingRef.current;
        }
        return;
      }
      const a = Math.max(0, Math.min(starts.length - 1, next.startBar));
      const b = Math.max(a, Math.min(starts.length - 1, next.endBar));
      const startTick = starts[a] || 0;
      const endTick =
        b + 1 < starts.length
          ? starts[b + 1]
          : Math.max(totalTicksRef.current, startTick + (barDurationsRef.current[b] || 3840));
      hasRangeRef.current = true;
      if (api) {
        api.playbackRange = { startTick, endTick };
        api.isLooping = true;
      }
    },
    [],
  );

  const stepLoopBar = useCallback(
    (which: 'start' | 'end', delta: number) => {
      if (totalBars <= 0) return;
      const maxIdx = totalBars - 1;
      const current: LoopRange = loopRange ?? {
        startBar: 0,
        endBar: Math.min(maxIdx, 1),
      };
      let nextStart = current.startBar;
      let nextEnd = current.endBar;
      if (which === 'start') {
        nextStart = Math.max(0, Math.min(maxIdx, nextStart + delta));
        if (nextStart > nextEnd) nextEnd = nextStart;
      } else {
        nextEnd = Math.max(0, Math.min(maxIdx, nextEnd + delta));
        if (nextEnd < nextStart) nextStart = nextEnd;
      }
      applyLoopRange({ startBar: nextStart, endBar: nextEnd });
    },
    [totalBars, loopRange, applyLoopRange],
  );

  const updateSharedTrackState = useCallback(
    (
      trackIndex: number,
      updater: (prev: TrackMixerChannelState) => TrackMixerChannelState,
    ): TrackMixerChannelState => {
      const target = tracks.find((t) => t.index === trackIndex);
      const targetChannel = target?.primaryChannel;
      const current = trackStates[trackIndex] ?? DEFAULT_TRACK_MIXER_STATE;
      const next = updater(current);
      setTrackStates((prev) => {
        const copy = { ...prev };
        for (const t of tracks) {
          if (t.index === trackIndex || (targetChannel !== undefined && t.primaryChannel === targetChannel)) {
            copy[t.index] = next;
          }
        }
        return copy;
      });
      return next;
    },
    [tracks, trackStates],
  );

  const handleToggleTrackMute = useCallback(
    (trackIndex: number) => {
      const next = updateSharedTrackState(trackIndex, (prev) => ({
        ...prev,
        muted: !prev.muted,
      }));
      const track = apiRef.current?.score?.tracks?.[trackIndex];
      if (track) apiRef.current.changeTrackMute([track], next.muted);
    },
    [updateSharedTrackState],
  );

  const handleToggleTrackSolo = useCallback(
    (trackIndex: number) => {
      const next = updateSharedTrackState(trackIndex, (prev) => ({
        ...prev,
        solo: !prev.solo,
      }));
      const track = apiRef.current?.score?.tracks?.[trackIndex];
      if (track) apiRef.current.changeTrackSolo([track], next.solo);
    },
    [updateSharedTrackState],
  );

  const handleChangeTrackVolume = useCallback(
    (trackIndex: number, volume: number) => {
      const clamped = Math.max(0, Math.min(2, volume));
      updateSharedTrackState(trackIndex, (prev) => ({ ...prev, volume: clamped }));
      const track = apiRef.current?.score?.tracks?.[trackIndex];
      if (track) apiRef.current.changeTrackVolume([track], clamped);
    },
    [updateSharedTrackState],
  );

  const handleSelectVisibleTrack = useCallback((trackIndex: number) => {
    const track = apiRef.current?.score?.tracks?.[trackIndex];
    if (!track) return;
    setVisibleTrackIndex(trackIndex);
    setActiveNotes([]);
    apiRef.current.renderTracks([track]);
  }, []);

  const handleResetMixer = useCallback(() => {
    const resetStates: Record<number, TrackMixerChannelState> = {};
    for (const t of tracks) {
      resetStates[t.index] = { ...DEFAULT_TRACK_MIXER_STATE };
      const track = apiRef.current?.score?.tracks?.[t.index];
      if (track) {
        apiRef.current.changeTrackMute([track], false);
        apiRef.current.changeTrackSolo([track], false);
        apiRef.current.changeTrackVolume([track], 1);
      }
    }
    setTrackStates(resetStates);
  }, [tracks]);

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

  const studioPracticeSlot = studioMode ? (
    <View style={styles.studioSection}>
      <View style={styles.studioTransportRow}>
        <Pressable
          onPress={handleTogglePlay}
          disabled={!playerReady}
          style={[
            styles.playBtn,
            styles.studioPlayFlex,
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
        >
          <Ionicons name="stop" size={15} color={palette.textSecondary} />
        </Pressable>
        <Pressable
          onPress={() => handleToggleTrackMute(visibleTrackIndex)}
          disabled={!playerReady || tracks.length < 2}
          style={[
            styles.chipBtn,
            {
              borderColor: (trackStates[visibleTrackIndex]?.muted ?? false) ? palette.accentAlt : palette.border,
              backgroundColor: (trackStates[visibleTrackIndex]?.muted ?? false) ? palette.accentAltSoft : 'transparent',
              opacity: !playerReady || tracks.length < 2 ? 0.45 : 1,
            },
          ]}
        >
          <Text style={{ fontSize: 11, fontWeight: '700', color: (trackStates[visibleTrackIndex]?.muted ?? false) ? palette.accentAlt : palette.textMuted }}>
            Backing
          </Text>
        </Pressable>
      </View>

      <View style={[styles.studioCard, { backgroundColor: palette.bg, borderColor: palette.border }]}>
        <View style={styles.progressRow}>
          <Text style={[styles.progressTime, { color: palette.textMuted }]}>
            {formatMs(smoothPlayback.smoothTimeMs)}
          </Text>
          <Slider
            style={styles.slider}
            minimumValue={0}
            maximumValue={Math.max(1000, smoothPlayback.smoothEndMs)}
            value={Math.min(smoothPlayback.smoothTimeMs, Math.max(1000, smoothPlayback.smoothEndMs))}
            disabled={!playerReady}
            onSlidingStart={(v) => {
              speedTrainer.notifyManualSeek(smoothPlayback.barIndex, v);
              smoothPlayback.previewSeekMs(v);
            }}
            onValueChange={(v) => smoothPlayback.previewSeekMs(v)}
            onSlidingComplete={(v) => {
              speedTrainer.notifyManualSeek(smoothPlayback.barIndex, v);
              if (apiRef.current) apiRef.current.timePosition = Math.max(0, v);
              smoothPlayback.finishSeek(v);
            }}
            minimumTrackTintColor={palette.accentAlt}
            maximumTrackTintColor={palette.border}
            thumbTintColor={palette.accentAlt}
          />
          <Text style={[styles.progressTime, { color: palette.textMuted, textAlign: 'right' }]}>
            {formatMs(smoothPlayback.smoothEndMs)}
          </Text>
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
        <View style={styles.studioWrapRow}>
          <Pressable
            onPress={handleToggleLoop}
            style={[styles.chipBtn, { borderColor: looping ? palette.accent : palette.border, backgroundColor: looping ? palette.accentSoft : 'transparent' }]}
          >
            <Ionicons name="repeat" size={14} color={looping ? palette.accent : palette.textMuted} />
          </Pressable>
          <Pressable
            onPress={handleToggleMetronome}
            style={[styles.chipBtn, { borderColor: metronome ? palette.accentAlt : palette.border, backgroundColor: metronome ? palette.accentAltSoft : 'transparent' }]}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: metronome ? palette.accentAlt : palette.textMuted }}>
              Met
            </Text>
          </Pressable>
          <Pressable
            onPress={handleToggleCountIn}
            style={[styles.chipBtn, { borderColor: countIn ? palette.accent : palette.border, backgroundColor: countIn ? palette.accentSoft : 'transparent' }]}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: countIn ? palette.accent : palette.textMuted }}>
              1-4
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={[styles.studioCard, { backgroundColor: palette.bg, borderColor: palette.border }]}>
        <Text style={[styles.studioGroupLabel, { color: palette.textMuted }]}>
          A–B Loop &amp; Speed Trainer
        </Text>
        <View style={styles.loopStepperRow}>
          <View style={[styles.barStepper, { borderColor: palette.border, backgroundColor: palette.surface }]}>
            <Text style={[styles.barStepperLabel, { color: palette.textMuted }]}>A</Text>
            <Pressable onPress={() => stepLoopBar('start', -1)} hitSlop={6} style={styles.barStepBtn}>
              <Ionicons name="remove" size={13} color={palette.textSecondary} />
            </Pressable>
            <Text style={[styles.barStepVal, { color: palette.text }]}>
              {loopRange ? loopRange.startBar + 1 : '—'}
            </Text>
            <Pressable onPress={() => stepLoopBar('start', 1)} hitSlop={6} style={styles.barStepBtn}>
              <Ionicons name="add" size={13} color={palette.textSecondary} />
            </Pressable>
          </View>
          <View style={[styles.barStepper, { borderColor: palette.border, backgroundColor: palette.surface }]}>
            <Text style={[styles.barStepperLabel, { color: palette.textMuted }]}>B</Text>
            <Pressable onPress={() => stepLoopBar('end', -1)} hitSlop={6} style={styles.barStepBtn}>
              <Ionicons name="remove" size={13} color={palette.textSecondary} />
            </Pressable>
            <Text style={[styles.barStepVal, { color: palette.text }]}>
              {loopRange ? loopRange.endBar + 1 : '—'}
            </Text>
            <Pressable onPress={() => stepLoopBar('end', 1)} hitSlop={6} style={styles.barStepBtn}>
              <Ionicons name="add" size={13} color={palette.textSecondary} />
            </Pressable>
          </View>
          <Pressable
            onPress={() => applyLoopRange(null)}
            disabled={!loopRange}
            style={[styles.chipBtn, { borderColor: palette.border, opacity: loopRange ? 1 : 0.4 }]}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: palette.textSecondary }}>
              Clear
            </Text>
          </Pressable>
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

      <View style={[styles.studioCard, { backgroundColor: palette.bg, borderColor: palette.border }]}>
        <TrackMixerContent
          tracks={tracks}
          visibleTrackIndex={visibleTrackIndex}
          trackStates={trackStates}
          onSelectVisibleTrack={handleSelectVisibleTrack}
          onToggleMute={handleToggleTrackMute}
          onToggleSolo={handleToggleTrackSolo}
          onChangeVolume={handleChangeTrackVolume}
          onResetMixer={handleResetMixer}
          compactHeader
        />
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
            stringLabels={tracks[visibleTrackIndex]?.tuningLabels ?? []}
            activeNotes={activeNotes}
            isLeftHanded={isLeftHanded}
            isPercussion={tracks[visibleTrackIndex]?.isPercussion}
          />
        </View>
      </ScrollView>
      <View style={[styles.studioCard, { backgroundColor: palette.bg, borderColor: palette.border }]}>
        <Text style={[styles.studioGroupLabel, { color: palette.textMuted }]}>
          Display Preferences
        </Text>
        <View style={styles.studioWrapRow}>
          <Pressable
            onPress={toggleLeftHanded}
            style={[styles.chipBtn, { borderColor: isLeftHanded ? palette.accent : palette.border, backgroundColor: isLeftHanded ? palette.accentSoft : 'transparent' }]}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: isLeftHanded ? palette.accent : palette.textSecondary }}>
              {isLeftHanded ? 'Left-Handed: ON' : 'Left-Handed'}
            </Text>
          </Pressable>
          <Pressable
            onPress={toggleDarkMode}
            style={[styles.chipBtn, { borderColor: palette.border }]}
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
      <View style={styles.mainPane}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {headerSlot}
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

      {!studioMode && showFretboard ? (
        <LiveFretboard
          stringLabels={tracks[visibleTrackIndex]?.tuningLabels ?? []}
          activeNotes={activeNotes}
          isLeftHanded={isLeftHanded}
          isPercussion={tracks[visibleTrackIndex]?.isPercussion}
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
            onSlidingStart={(v) => {
              speedTrainer.notifyManualSeek(smoothPlayback.barIndex, v);
              smoothPlayback.previewSeekMs(v);
            }}
            onValueChange={(v) => smoothPlayback.previewSeekMs(v)}
            onSlidingComplete={(v) => {
              speedTrainer.notifyManualSeek(smoothPlayback.barIndex, v);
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
            onPress={() => setLoopDrawerOpen((v) => !v)}
            disabled={totalBars <= 0}
            style={[
              styles.chipBtn,
              {
                borderColor: loopDrawerOpen || loopRange ? palette.accent : palette.border,
                backgroundColor:
                  loopDrawerOpen || loopRange ? palette.accentSoft : 'transparent',
                opacity: totalBars > 0 ? 1 : 0.45,
              },
            ]}
            accessibilityLabel="Toggle A-B loop and speed trainer"
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: '700',
                color: loopDrawerOpen || loopRange ? palette.accent : palette.textMuted,
              }}
            >
              {loopRange ? `${loopRange.startBar + 1}–${loopRange.endBar + 1}` : 'A–B'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => handleToggleTrackMute(visibleTrackIndex)}
            disabled={!playerReady || tracks.length < 2}
            style={[
              styles.chipBtn,
              {
                borderColor:
                  (trackStates[visibleTrackIndex]?.muted ?? false)
                    ? palette.accentAlt
                    : palette.border,
                backgroundColor:
                  (trackStates[visibleTrackIndex]?.muted ?? false)
                    ? palette.accentAltSoft
                    : 'transparent',
                opacity: !playerReady || tracks.length < 2 ? 0.45 : 1,
              },
            ]}
            accessibilityLabel="Toggle backing track mode by muting displayed track"
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: '700',
                color:
                  (trackStates[visibleTrackIndex]?.muted ?? false)
                    ? palette.accentAlt
                    : palette.textMuted,
              }}
            >
              Backing
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setMixerOpen(true)}
            disabled={tracks.length === 0}
            style={[
              styles.chipBtn,
              {
                borderColor: mixerOpen ? palette.accent : palette.border,
                backgroundColor: mixerOpen ? palette.accentSoft : 'transparent',
                opacity: tracks.length > 0 ? 1 : 0.45,
              },
            ]}
            accessibilityLabel="Open track mixer"
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: '700',
                color: mixerOpen ? palette.accent : palette.textSecondary,
              }}
            >
              {tracks.length > 1 ? `Tracks (${tracks.length})` : 'Tracks'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setShowFretboard((v) => !v)}
            style={[
              styles.chipBtn,
              {
                borderColor: showFretboard ? palette.accentAlt : palette.border,
                backgroundColor: showFretboard ? palette.accentAltSoft : 'transparent',
              },
            ]}
            accessibilityLabel="Toggle live fretboard"
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: '700',
                color: showFretboard ? palette.accentAlt : palette.textMuted,
              }}
            >
              Fret
            </Text>
          </Pressable>

          <Pressable
            onPress={toggleLeftHanded}
            style={[
              styles.chipBtn,
              {
                borderColor: isLeftHanded ? palette.accent : palette.border,
                backgroundColor: isLeftHanded ? palette.accentSoft : 'transparent',
              },
            ]}
            accessibilityLabel="Toggle left-handed mirror mode"
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: '700',
                color: isLeftHanded ? palette.accent : palette.textMuted,
              }}
            >
              LH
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

        {loopDrawerOpen ? (
          <View
            style={[
              styles.loopDrawer,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <View style={styles.loopStepperRow}>
              <View style={[styles.barStepper, { borderColor: palette.border, backgroundColor: palette.bg }]}>
                <Text style={[styles.barStepperLabel, { color: palette.textMuted }]}>A</Text>
                <Pressable
                  onPress={() => stepLoopBar('start', -1)}
                  hitSlop={6}
                  style={styles.barStepBtn}
                  accessibilityLabel="Decrease loop start bar"
                >
                  <Ionicons name="remove" size={13} color={palette.textSecondary} />
                </Pressable>
                <Text style={[styles.barStepVal, { color: palette.text }]}>
                  {loopRange ? loopRange.startBar + 1 : '—'}
                </Text>
                <Pressable
                  onPress={() => stepLoopBar('start', 1)}
                  hitSlop={6}
                  style={styles.barStepBtn}
                  accessibilityLabel="Increase loop start bar"
                >
                  <Ionicons name="add" size={13} color={palette.textSecondary} />
                </Pressable>
              </View>

              <View style={[styles.barStepper, { borderColor: palette.border, backgroundColor: palette.bg }]}>
                <Text style={[styles.barStepperLabel, { color: palette.textMuted }]}>B</Text>
                <Pressable
                  onPress={() => stepLoopBar('end', -1)}
                  hitSlop={6}
                  style={styles.barStepBtn}
                  accessibilityLabel="Decrease loop end bar"
                >
                  <Ionicons name="remove" size={13} color={palette.textSecondary} />
                </Pressable>
                <Text style={[styles.barStepVal, { color: palette.text }]}>
                  {loopRange ? loopRange.endBar + 1 : '—'}
                </Text>
                <Pressable
                  onPress={() => stepLoopBar('end', 1)}
                  hitSlop={6}
                  style={styles.barStepBtn}
                  accessibilityLabel="Increase loop end bar"
                >
                  <Ionicons name="add" size={13} color={palette.textSecondary} />
                </Pressable>
              </View>

              <Pressable
                onPress={() => applyLoopRange(null)}
                disabled={!loopRange}
                style={[
                  styles.chipBtn,
                  {
                    borderColor: palette.border,
                    opacity: loopRange ? 1 : 0.4,
                    marginLeft: 'auto',
                  },
                ]}
                accessibilityLabel="Clear A-B loop"
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: palette.textSecondary }}>
                  Clear
                </Text>
              </Pressable>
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
      ) : null}
      </View>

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

      <TrackMixerSheet
        visible={!studioMode && mixerOpen}
        onClose={() => setMixerOpen(false)}
        tracks={tracks}
        visibleTrackIndex={visibleTrackIndex}
        trackStates={trackStates}
        onSelectVisibleTrack={handleSelectVisibleTrack}
        onToggleMute={handleToggleTrackMute}
        onToggleSolo={handleToggleTrackSolo}
        onChangeVolume={handleChangeTrackVolume}
        onResetMixer={handleResetMixer}
      />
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
  studioCard: { borderWidth: 1, borderRadius: 10, padding: 9, gap: 7 },
  studioGroupLabel: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.3, textTransform: 'uppercase' },
  studioWrapRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  loopDrawer: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 8,
    gap: 6,
    marginTop: 2,
  },
  loopStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  barStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  barStepperLabel: { fontSize: 11, fontWeight: '800' },
  barStepBtn: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  barStepVal: { fontSize: 12, fontWeight: '700', minWidth: 22, textAlign: 'center' },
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
