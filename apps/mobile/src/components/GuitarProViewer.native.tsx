import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import {
  TONE_PROFILE_OPTIONS,
  autoToneProfileForScore,
  type ToneProfileId,
} from '@vgtab/shared';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { buildAlphaTabHtml } from '@/lib/alphatabHtml';
import { resolveApiAssetUrl } from '@/lib/api';
import {
  DEFAULT_TRACK_MIXER_STATE,
  type FretboardNote,
  type LoopRange,
  type ScoreTrackInfo,
  type TrackMixerChannelState,
} from '@/lib/playbackTypes';
import { useSmoothPlayback } from '@/lib/useSmoothPlayback';
import { useSpeedTrainer } from '@/lib/useSpeedTrainer';
import type { GuitarProViewerHandle, GuitarProViewerProps } from './GuitarProViewer';
import { LiveFretboard } from './LiveFretboard';
import { ReaderStudioPanel } from './ReaderStudioPanel';
import { SpeedTrainerControls } from './SpeedTrainerControls';
import { TrackMixerContent, TrackMixerSheet } from './TrackMixerSheet';

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Android/iOS Guitar Pro Viewer powered by bundled offline alphaTab + sonivox.sf3
 * inside react-native-webview (`WebAudioScriptProcessor` for reliable Android audio).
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
  const {
    palette,
    toggleDarkMode,
    isLeftHanded,
    toggleLeftHanded,
    toneRackEnabled,
    toggleToneRack,
  } = useReaderPrefs();
  const insets = useSafeAreaInsets();
  const webViewRef = useRef<WebView>(null);

  const [ready, setReady] = useState(false);
  const [loadingScore, setLoadingScore] = useState(true);
  const [playerReady, setPlayerReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [tempoScale, setTempoScale] = useState(initialPrefs?.tempoScale ?? 1);
  const [looping, setLooping] = useState(false);
  const [metronome, setMetronome] = useState(false);
  const [countIn, setCountIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
  const tempoScaleRef = useRef(tempoScale);
  tempoScaleRef.current = tempoScale;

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
  const [toneOverride, setToneOverride] = useState<'auto' | ToneProfileId>('auto');
  const [toneDrawerOpen, setToneDrawerOpen] = useState(false);
  const autoTone = useMemo(() => autoToneProfileForScore(tracks), [tracks]);
  const effectiveToneProfile: ToneProfileId = !toneRackEnabled
    ? 'bypass'
    : toneOverride !== 'auto'
      ? toneOverride
      : autoTone;
  const activeToneLabel =
    toneOverride === 'auto'
      ? !toneRackEnabled
        ? 'Dry'
        : `Auto ${TONE_PROFILE_OPTIONS.find((o) => o.id === autoTone)?.label ?? 'Room'}`
      : TONE_PROFILE_OPTIONS.find((o) => o.id === toneOverride)?.label ?? 'Room';
  const smoothPlayback = useSmoothPlayback(playing);
  const lastSpeedSentRef = useRef(0);
  const lastVolSentRef = useRef<Record<number, number>>({});
  const pendingExportsRef = useRef<
    Map<string, { resolve: (data: string) => void; reject: (err: Error) => void; timer: ReturnType<typeof setTimeout> }>
  >(new Map());

  useEffect(() => {
    const pending = pendingExportsRef.current;
    return () => {
      for (const [, entry] of pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error('Score viewer closed before export completed.'));
      }
      pending.clear();
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (playing) {
      activateKeepAwakeAsync('vgtab-gp-reader').catch(() => undefined);
    } else {
      deactivateKeepAwake('vgtab-gp-reader').catch(() => undefined);
    }
    return () => {
      deactivateKeepAwake('vgtab-gp-reader').catch(() => undefined);
    };
  }, [playing]);

  const inlineHtml = useMemo(() => buildAlphaTabHtml(isDarkMode, { headless: false }), []);

  const sendToWebView = useCallback((payload: Record<string, unknown>) => {
    const serialized = JSON.stringify(JSON.stringify(payload));
    webViewRef.current?.injectJavaScript(
      `window.__vgtabReceive && window.__vgtabReceive(${serialized}); true;`,
    );
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      pause: () => sendToWebView({ type: 'pause' }),
      exportScore: (format: 'gp' | 'mid' | 'tex') =>
        new Promise<string>((resolve, reject) => {
          if (!ready) {
            reject(new Error('Score engine is still loading.'));
            return;
          }
          const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          const timer = setTimeout(() => {
            pendingExportsRef.current.delete(requestId);
            reject(new Error('Export timed out.'));
          }, 15_000);
          pendingExportsRef.current.set(requestId, { resolve, reject, timer });
          sendToWebView({ type: 'exportScore', requestId, format });
        }),
    }),
    [ready, sendToWebView],
  );

  const handleTrainerSpeedChange = useCallback(
    (speedMultiplier: number) => {
      setTempoScale(speedMultiplier);
      sendToWebView({ type: 'setSpeed', payload: speedMultiplier });
    },
    [sendToWebView],
  );

  const speedTrainer = useSpeedTrainer({
    isPlaying: playing,
    barIndex: smoothPlayback.barIndex,
    smoothTimeMs: smoothPlayback.smoothTimeMs,
    loopRange,
    onSpeedChange: handleTrainerSpeedChange,
  });

  const totalBars = scoreBars > 0 ? scoreBars : smoothPlayback.totalBars;

  const resetSpeedTrainer = speedTrainer.reset;
  const applyLoopRange = useCallback(
    (next: LoopRange | null) => {
      setLoopRange(next);
      if (next) {
        sendToWebView({
          type: 'setLoopRange',
          startBar: next.startBar,
          endBar: next.endBar,
        });
      } else {
        resetSpeedTrainer();
        sendToWebView({ type: 'setLoopRange', startBar: null, endBar: null });
      }
    },
    [sendToWebView, resetSpeedTrainer],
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
      sendToWebView({ type: 'setTrackMute', trackIndex, muted: next.muted });
    },
    [updateSharedTrackState, sendToWebView],
  );

  const handleToggleTrackSolo = useCallback(
    (trackIndex: number) => {
      const next = updateSharedTrackState(trackIndex, (prev) => ({
        ...prev,
        solo: !prev.solo,
      }));
      sendToWebView({ type: 'setTrackSolo', trackIndex, solo: next.solo });
    },
    [updateSharedTrackState, sendToWebView],
  );

  const handleChangeTrackVolume = useCallback(
    (trackIndex: number, volume: number, commit = false) => {
      const clamped = Math.max(0, Math.min(2, volume));
      updateSharedTrackState(trackIndex, (prev) => ({ ...prev, volume: clamped }));
      const now = Date.now();
      if (commit || now - (lastVolSentRef.current[trackIndex] ?? 0) > 80) {
        lastVolSentRef.current[trackIndex] = now;
        sendToWebView({ type: 'setTrackVolume', trackIndex, volume: clamped });
      }
    },
    [updateSharedTrackState, sendToWebView],
  );

  const handleSelectVisibleTrack = useCallback(
    (trackIndex: number) => {
      setVisibleTrackIndex(trackIndex);
      sendToWebView({ type: 'selectVisibleTrack', trackIndex });
    },
    [sendToWebView],
  );

  const handleResetMixer = useCallback(() => {
    const resetStates: Record<number, TrackMixerChannelState> = {};
    for (const t of tracks) {
      resetStates[t.index] = { ...DEFAULT_TRACK_MIXER_STATE };
      sendToWebView({ type: 'setTrackMute', trackIndex: t.index, muted: false });
      sendToWebView({ type: 'setTrackSolo', trackIndex: t.index, solo: false });
      sendToWebView({ type: 'setTrackVolume', trackIndex: t.index, volume: 1 });
    }
    setTrackStates(resetStates);
  }, [tracks, sendToWebView]);

  useEffect(() => {
    if (!ready) return;
    if (alphaTexData) {
      setLoadingScore(true);
      setError(null);
      sendToWebView({ type: 'loadAlphaTex', payload: alphaTexData });
    } else if (base64Data) {
      setLoadingScore(true);
      setError(null);
      sendToWebView({ type: 'loadBase64', payload: base64Data });
    } else if (fileUrl) {
      setLoadingScore(true);
      setError(null);
      sendToWebView({ type: 'loadUrl', payload: resolveApiAssetUrl(fileUrl) });
    } else {
      setLoadingScore(false);
      setError('No score file source provided.');
    }
  }, [ready, alphaTexData, base64Data, fileUrl, sendToWebView]);

  useEffect(() => {
    if (!ready) return;
    sendToWebView({ type: 'setTheme', dark: isDarkMode });
  }, [ready, isDarkMode, sendToWebView]);

  useEffect(() => {
    if (!ready) return;
    sendToWebView({ type: 'setToneProfile', payload: effectiveToneProfile });
  }, [ready, effectiveToneProfile, tracks.length, sendToWebView]);

  const handleSelectTone = useCallback(
    (choice: 'auto' | ToneProfileId) => {
      if (choice === 'bypass') {
        if (toneRackEnabled) toggleToneRack();
        setToneOverride('auto');
        return;
      }
      if (!toneRackEnabled) toggleToneRack();
      setToneOverride(choice);
    },
    [toneRackEnabled, toggleToneRack],
  );

  const handleMessage = useCallback((event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as {
        type: string;
        playing?: boolean;
        barIndex?: number;
        barProgress?: number;
        barDurationMs?: number;
        playbackSpeed?: number;
        totalBars?: number;
        bars?: number;
        tracks?: ScoreTrackInfo[];
        notes?: FretboardNote[];
        timeMs?: number;
        currentTime?: number;
        endTime?: number;
        requestId?: string;
        base64?: string;
        text?: string;
        error?: string;
        message?: string;
      };
      if (msg.type === 'ready') setReady(true);
      else if (msg.type === 'exported' && msg.requestId) {
        const entry = pendingExportsRef.current.get(msg.requestId);
        if (entry) {
          clearTimeout(entry.timer);
          pendingExportsRef.current.delete(msg.requestId);
          if (msg.error) entry.reject(new Error(msg.error));
          else entry.resolve(msg.text ?? msg.base64 ?? '');
        }
      }
      else if (msg.type === 'loaded') {
        const nextTracks = Array.isArray(msg.tracks)
          ? msg.tracks.filter((t): t is ScoreTrackInfo => typeof t === 'object' && t !== null)
          : [];
        setTracks(nextTracks);
        setScoreBars(msg.bars ?? 0);
        setVisibleTrackIndex(0);
        const initStates: Record<number, TrackMixerChannelState> = {};
        for (const t of nextTracks) initStates[t.index] = { ...DEFAULT_TRACK_MIXER_STATE };
        setTrackStates(initStates);
        const barCount = msg.bars ?? 0;
        const initLoop = pendingInitialLoopRef.current;
        pendingInitialLoopRef.current = null;
        if (initLoop && barCount > 0 && initLoop.endBar < barCount) {
          setLoopRange(initLoop);
          sendToWebView({
            type: 'setLoopRange',
            startBar: initLoop.startBar,
            endBar: initLoop.endBar,
          });
        } else {
          setLoopRange(null);
        }
        if (tempoScaleRef.current !== 1) {
          sendToWebView({ type: 'setSpeed', payload: tempoScaleRef.current });
        }
        setActiveNotes([]);
        speedTrainer.reset();
      } else if (msg.type === 'rendered') setLoadingScore(false);
      else if (msg.type === 'activeNotes') {
        setActiveNotes(Array.isArray(msg.notes) ? msg.notes : []);
      } else if (msg.type === 'beatSeek') {
        const seekMs = Math.max(0, Number(msg.timeMs) || 0);
        speedTrainer.notifyManualSeek(smoothPlayback.barIndex, seekMs);
        smoothPlayback.finishSeek(seekMs);
      } else if (msg.type === 'playerReady') setPlayerReady(true);
      else if (msg.type === 'playerState') setPlaying(Boolean(msg.playing));
      else if (msg.type === 'position') {
        smoothPlayback.updateFromEngine({
          currentTime: msg.currentTime ?? 0,
          endTime: msg.endTime ?? 0,
          barIndex: msg.barIndex ?? -1,
          barProgress: msg.barProgress ?? 0,
          barDurationMs: msg.barDurationMs ?? 2000,
          playbackSpeed: msg.playbackSpeed ?? 1,
          totalBars: msg.totalBars ?? 0,
        });
      } else if (msg.type === 'error') {
        setLoadingScore(false);
        setError(msg.message ?? 'Failed to render Guitar Pro file.');
      }
    } catch {
      // Ignore malformed messages
    }
  }, [sendToWebView, smoothPlayback.updateFromEngine, smoothPlayback.finishSeek, smoothPlayback.barIndex, speedTrainer.reset, speedTrainer.notifyManualSeek]);

  const songProgress =
    smoothPlayback.smoothEndMs > 0
      ? Math.max(0, Math.min(1, smoothPlayback.smoothTimeMs / smoothPlayback.smoothEndMs))
      : 0;

  const studioPracticeSlot = studioMode ? (
    <View style={styles.studioSection}>
      <View style={styles.studioTransportRow}>
        <Pressable
          onPress={() => sendToWebView({ type: 'playPause' })}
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
          onPress={() => {
            sendToWebView({ type: 'stop' });
            setActiveNotes([]);
            smoothPlayback.reset();
            speedTrainer.reset();
          }}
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
              sendToWebView({ type: 'seekTime', payload: v });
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
          <Text style={[styles.tempoLabel, { color: palette.textMuted, minWidth: 50 }]}>
            {smoothPlayback.totalBars > 0 && smoothPlayback.barIndex >= 0
              ? `Bar ${smoothPlayback.barIndex + 1}/${smoothPlayback.totalBars}`
              : 'Tempo'}
          </Text>
          <Slider
            style={styles.slider}
            minimumValue={0.5}
            maximumValue={1.5}
            step={0.05}
            value={tempoScale}
            onValueChange={(v) => {
              setTempoScale(v);
              const now = Date.now();
              if (now - lastSpeedSentRef.current > 80) {
                lastSpeedSentRef.current = now;
                sendToWebView({ type: 'setSpeed', payload: v });
              }
            }}
            onSlidingComplete={(v) => {
              setTempoScale(v);
              sendToWebView({ type: 'setSpeed', payload: v });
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
            onPress={() => {
              const next = !looping;
              setLooping(next);
              sendToWebView({ type: 'setLoop', payload: next });
            }}
            style={[styles.chipBtn, { borderColor: looping ? palette.accent : palette.border, backgroundColor: looping ? palette.accentSoft : 'transparent' }]}
          >
            <Ionicons name="repeat" size={14} color={looping ? palette.accent : palette.textMuted} />
          </Pressable>
          <Pressable
            onPress={() => {
              const next = !metronome;
              setMetronome(next);
              sendToWebView({ type: 'setMetronome', payload: next });
            }}
            style={[styles.chipBtn, { borderColor: metronome ? palette.accentAlt : palette.border, backgroundColor: metronome ? palette.accentAltSoft : 'transparent' }]}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: metronome ? palette.accentAlt : palette.textMuted }}>
              Met
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              const next = !countIn;
              setCountIn(next);
              sendToWebView({ type: 'setCountIn', payload: next });
            }}
            style={[styles.chipBtn, { borderColor: countIn ? palette.accent : palette.border, backgroundColor: countIn ? palette.accentSoft : 'transparent' }]}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: countIn ? palette.accent : palette.textMuted }}>
              1-4
            </Text>
          </Pressable>
        </View>
        <Text style={[styles.studioGroupLabel, { color: palette.textMuted, marginTop: 2 }]}>
          Tone ({activeToneLabel})
        </Text>
        <View style={styles.studioWrapRow}>
          <Pressable
            onPress={() => handleSelectTone('auto')}
            style={[
              styles.chipBtn,
              {
                borderColor: toneRackEnabled && toneOverride === 'auto' ? palette.accent : palette.border,
                backgroundColor: toneRackEnabled && toneOverride === 'auto' ? palette.accentSoft : 'transparent',
              },
            ]}
          >
            <Text style={{ fontSize: 10.5, fontWeight: '700', color: toneRackEnabled && toneOverride === 'auto' ? palette.accent : palette.textMuted }}>
              Auto
            </Text>
          </Pressable>
          {TONE_PROFILE_OPTIONS.map((opt) => {
            const active =
              opt.id === 'bypass'
                ? !toneRackEnabled
                : toneRackEnabled && toneOverride === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => handleSelectTone(opt.id)}
                style={[
                  styles.chipBtn,
                  {
                    borderColor: active ? palette.accentAlt : palette.border,
                    backgroundColor: active ? palette.accentAltSoft : 'transparent',
                  },
                ]}
              >
                <Text style={{ fontSize: 10.5, fontWeight: '700', color: active ? palette.accentAlt : palette.textMuted }}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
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
        {headerSlot ? <View style={styles.headerPad}>{headerSlot}</View> : null}
        <View style={styles.webviewWrap}>
        <WebView
          ref={webViewRef}
          originWhitelist={['*']}
          allowFileAccess
          allowFileAccessFromFileURLs
          allowUniversalAccessFromFileURLs
          mediaPlaybackRequiresUserAction={false}
          source={{ html: inlineHtml, baseUrl: 'file:///android_asset/alphatab/' }}
          javaScriptEnabled
          domStorageEnabled
          mixedContentMode="always"
          onMessage={handleMessage}
          style={{ flex: 1, backgroundColor: palette.bg }}
        />

        {loadingScore && !error ? (
          <View style={[styles.overlay, { backgroundColor: palette.bg }]}>
            <ActivityIndicator size="small" color={palette.accent} />
            <Text style={[styles.overlayText, { color: palette.textMuted }]}>
              Rendering {title}…
            </Text>
          </View>
        ) : null}

        {error ? (
          <View style={[styles.overlay, { backgroundColor: palette.bg }]}>
            <Ionicons name="alert-circle-outline" size={28} color={palette.warning} />
            <Text style={[styles.errorTitle, { color: palette.text }]}>
              Guitar Pro Preview Unavailable
            </Text>
            <Text style={[styles.overlayText, { color: palette.textMuted }]}>{error}</Text>
          </View>
        ) : null}
      </View>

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
              sendToWebView({ type: 'seekTime', payload: v });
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
            onPress={() => sendToWebView({ type: 'playPause' })}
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
            onPress={() => {
              sendToWebView({ type: 'stop' });
              setActiveNotes([]);
              smoothPlayback.reset();
              speedTrainer.reset();
            }}
            disabled={!playerReady}
            style={[styles.iconBtn, { borderColor: palette.border, opacity: playerReady ? 1 : 0.5 }]}
          >
            <Ionicons name="stop" size={15} color={palette.textSecondary} />
          </Pressable>

          <Pressable
            onPress={() => {
              const next = !looping;
              setLooping(next);
              sendToWebView({ type: 'setLoop', payload: next });
            }}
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
            onPress={() => {
              const next = !metronome;
              setMetronome(next);
              sendToWebView({ type: 'setMetronome', payload: next });
            }}
            style={[
              styles.chipBtn,
              {
                borderColor: metronome ? palette.accentAlt : palette.border,
                backgroundColor: metronome ? palette.accentAltSoft : 'transparent',
              },
            ]}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: metronome ? palette.accentAlt : palette.textMuted }}>
              Met
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              const next = !countIn;
              setCountIn(next);
              sendToWebView({ type: 'setCountIn', payload: next });
            }}
            style={[
              styles.chipBtn,
              {
                borderColor: countIn ? palette.accent : palette.border,
                backgroundColor: countIn ? palette.accentSoft : 'transparent',
              },
            ]}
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
            onPress={() => setToneDrawerOpen((v) => !v)}
            style={[
              styles.chipBtn,
              {
                borderColor: toneDrawerOpen || !toneRackEnabled ? palette.accentAlt : palette.border,
                backgroundColor: toneDrawerOpen ? palette.accentAltSoft : 'transparent',
              },
            ]}
            accessibilityLabel="Select DSP tone profile"
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: '700',
                color: toneDrawerOpen || toneRackEnabled ? palette.accentAlt : palette.textMuted,
              }}
            >
              {activeToneLabel}
            </Text>
          </Pressable>

          <Pressable
            onPress={toggleDarkMode}
            style={[styles.iconBtn, { borderColor: palette.border, marginLeft: 'auto' }]}
          >
            <Ionicons
              name={isDarkMode ? 'moon' : 'contrast-outline'}
              size={15}
              color={palette.textSecondary}
            />
          </Pressable>
        </View>

        {toneDrawerOpen ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingTop: 2 }}
          >
            <Pressable
              onPress={() => handleSelectTone('auto')}
              style={[
                styles.chipBtn,
                {
                  borderColor: toneRackEnabled && toneOverride === 'auto' ? palette.accent : palette.border,
                  backgroundColor: toneRackEnabled && toneOverride === 'auto' ? palette.accentSoft : 'transparent',
                },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: toneRackEnabled && toneOverride === 'auto' ? palette.accent : palette.textMuted }}>
                Auto ({TONE_PROFILE_OPTIONS.find((o) => o.id === autoTone)?.label ?? 'Room'})
              </Text>
            </Pressable>
            {TONE_PROFILE_OPTIONS.map((opt) => {
              const active =
                opt.id === 'bypass'
                  ? !toneRackEnabled
                  : toneRackEnabled && toneOverride === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => handleSelectTone(opt.id)}
                  style={[
                    styles.chipBtn,
                    {
                      borderColor: active ? palette.accentAlt : palette.border,
                      backgroundColor: active ? palette.accentAltSoft : 'transparent',
                    },
                  ]}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: active ? palette.accentAlt : palette.textMuted }}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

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
          <Text style={[styles.tempoLabel, { color: palette.textMuted }]}>
            {smoothPlayback.totalBars > 0 && smoothPlayback.barIndex >= 0
              ? `Bar ${smoothPlayback.barIndex + 1}/${smoothPlayback.totalBars}`
              : 'Tempo'}
          </Text>
          <Slider
            style={styles.slider}
            minimumValue={0.5}
            maximumValue={1.5}
            step={0.05}
            value={tempoScale}
            onValueChange={(v) => {
              setTempoScale(v);
              const now = Date.now();
              if (now - lastSpeedSentRef.current > 80) {
                lastSpeedSentRef.current = now;
                sendToWebView({ type: 'setSpeed', payload: v });
              }
            }}
            onSlidingComplete={(v) => {
              setTempoScale(v);
              sendToWebView({ type: 'setSpeed', payload: v });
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
  container: { flex: 1 },
  studioRow: { flexDirection: 'row' },
  mainPane: { flex: 1, minWidth: 0 },
  headerPad: {
    paddingHorizontal: 12,
    paddingTop: 10,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  studioSection: { gap: 10 },
  studioTransportRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  studioPlayFlex: { flex: 1, justifyContent: 'center' },
  studioCard: { borderWidth: 1, borderRadius: 10, padding: 9, gap: 7 },
  studioGroupLabel: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.3, textTransform: 'uppercase' },
  studioWrapRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  webviewWrap: { flex: 1, position: 'relative' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 24,
  },
  errorTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  overlayText: { fontSize: 13, textAlign: 'center' },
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
  tempoLabel: { fontSize: 11, fontWeight: '600', minWidth: 66 },
  slider: { flex: 1, height: 28 },
  tempoValue: { fontSize: 11, fontWeight: '700', minWidth: 36, textAlign: 'right' },
});
