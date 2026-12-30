import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  TONE_PROFILE_OPTIONS,
  autoToneProfileForScore,
  type ToneProfileId,
} from '@vgtab/shared';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { resolveApiAssetUrl } from '@/lib/api';
import {
  createWebDspSynthOutput,
  WEB_IR_URLS,
  type DspSynthOutputHandle,
} from '@/lib/dspToneRack';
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
 * Web Guitar Pro Viewer powered by local UMD alphaTab + main-thread zero-worker
 * `AlphaSynth` + Web Audio DSP Tone Rack + layered `sonivox.sf3` /
 * `vgtab-guitars-hd.sf3`.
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
  const hostRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<any>(null);
  const synthRef = useRef<any>(null);
  const outputRef = useRef<DspSynthOutputHandle | null>(null);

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
  const [toneOverride, setToneOverride] = useState<'auto' | ToneProfileId>('auto');
  const [toneDrawerOpen, setToneDrawerOpen] = useState(false);
  const [cursorRect, setCursorRect] = useState<{ x: number; y: number; h: number } | null>(null);
  const autoTone = autoToneProfileForScore(tracks);
  const effectiveToneProfile: ToneProfileId = !toneRackEnabled
    ? 'bypass'
    : toneOverride !== 'auto'
      ? toneOverride
      : autoTone;
  const effectiveToneRef = useRef<ToneProfileId>(effectiveToneProfile);
  effectiveToneRef.current = effectiveToneProfile;
  const activeToneLabel =
    toneOverride === 'auto'
      ? !toneRackEnabled
        ? 'Dry'
        : `Auto ${TONE_PROFILE_OPTIONS.find((o) => o.id === autoTone)?.label ?? 'Room'}`
      : TONE_PROFILE_OPTIONS.find((o) => o.id === toneOverride)?.label ?? 'Room';

  const smoothPlayback = useSmoothPlayback(playing);
  const updateSmoothRef = useRef(smoothPlayback.updateFromEngine);
  updateSmoothRef.current = smoothPlayback.updateFromEngine;
  const barStartsRef = useRef<number[]>([]);
  const barDurationsRef = useRef<number[]>([]);
  const totalTicksRef = useRef<number>(0);
  const lastEndTimeRef = useRef<number>(0);
  const lastEndTickRef = useRef<number>(0);
  const loopingRef = useRef<boolean>(looping);
  loopingRef.current = looping;
  const hasRangeRef = useRef<boolean>(false);
  const trackBeatTablesRef = useRef<
    Array<Array<{ tick: number; endTick: number; beat: any; notes: FretboardNote[] }>>
  >([]);
  const lastActiveNotesKeyRef = useRef<string>('');

  const handleTrainerSpeedChange = useCallback((speedMultiplier: number) => {
    setTempoScale(speedMultiplier);
    if (synthRef.current) synthRef.current.playbackSpeed = speedMultiplier;
  }, []);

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

  useEffect(() => {
    outputRef.current?.setToneProfile(effectiveToneProfile);
  }, [effectiveToneProfile]);

  useImperativeHandle(
    ref,
    () => ({
      pause: () => synthRef.current?.pause(),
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

  const buildTrackBeatTables = (score: any) => {
    const tables: Array<Array<{ tick: number; endTick: number; beat: any; notes: FretboardNote[] }>> = [];
    const scoreTracks: any[] = score?.tracks ?? [];
    for (let ti = 0; ti < scoreTracks.length; ti++) {
      const t = scoreTracks[ti];
      const entries: Array<{ tick: number; endTick: number; beat: any; notes: FretboardNote[] }> = [];
      if (!t?.isPercussion && t?.staves?.[0]) {
        const staff = t.staves[0];
        const strCount = staff.tuning?.length || 6;
        for (const bar of staff.bars ?? []) {
          for (const voice of bar.voices ?? []) {
            for (const beat of voice.beats ?? []) {
              if (!beat || !beat.notes || beat.notes.length === 0) continue;
              const notes: FretboardNote[] = [];
              for (const n of beat.notes) {
                if (!n || !n.isStringed || Number.isNaN(n.fret) || Number.isNaN(n.string)) continue;
                const strIdx = alphaTabStringToIndex(n.string, strCount);
                if (strIdx < 0 || strIdx >= strCount) continue;
                const kind: FretboardNote['kind'] =
                  n.fret === 0 ? 'open' : n.isHarmonic || n.hasBend ? 'special' : 'fretted';
                notes.push({ stringIndex: strIdx, fret: n.fret, kind });
              }
              if (notes.length > 0) {
                const startTick = beat.absolutePlaybackStart || 0;
                const durTick = beat.playbackDuration || 480;
                entries.push({ tick: startTick, endTick: startTick + durTick, beat, notes });
              }
            }
          }
        }
        entries.sort((a, b) => a.tick - b.tick);
      }
      tables.push(entries);
    }
    return tables;
  };

  const findBeatEntryAtTick = (trackIdx: number, tick: number) => {
    const entries = trackBeatTablesRef.current[trackIdx];
    if (!entries || entries.length === 0) return null;
    let lo = 0;
    let hi = entries.length - 1;
    let hit = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (entries[mid].tick <= tick) {
        hit = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (hit < 0) return null;
    const entry = entries[hit];
    return tick >= entry.tick && tick < entry.endTick ? entry : null;
  };

  const getTrackChannels = (trackIndex: number): number[] => {
    const track = apiRef.current?.score?.tracks?.[trackIndex];
    if (!track?.playbackInfo) return [];
    const out: number[] = [];
    const ch1 = track.playbackInfo.primaryChannel;
    const ch2 = track.playbackInfo.secondaryChannel;
    if (typeof ch1 === 'number' && ch1 >= 0) out.push(ch1);
    if (typeof ch2 === 'number' && ch2 >= 0 && ch2 !== ch1) out.push(ch2);
    return out;
  };

  const updateCursorOverlay = (beat: any) => {
    const api = apiRef.current;
    if (!beat || !api?.renderer?.boundsLookup?.findBeat) {
      setCursorRect(null);
      return;
    }
    try {
      const bounds = api.renderer.boundsLookup.findBeat(beat);
      const vis = bounds?.barBounds?.masterBarBounds?.visualBounds ?? bounds?.visualBounds;
      if (vis && vis.h > 0) {
        setCursorRect({ x: bounds.visualBounds?.x ?? vis.x, y: vis.y, h: vis.h });
      }
    } catch {
      // Ignore missing bounds during resize/re-render
    }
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
            enablePlayer: false,
          },
        });

        const output = createWebDspSynthOutput(alphaTab, effectiveToneRef.current);
        const synth = new alphaTab.synth.AlphaSynth(output, 500);
        output.loadIrUrls(WEB_IR_URLS, false);

        apiRef.current = api;
        outputRef.current = output;
        synthRef.current = synth;

        let sfStage: 'base' | 'hd' | 'done' = 'base';
        let sfLoaded = false;
        let midiLoaded = false;
        let readySent = false;

        const checkReady = () => {
          if (!disposed && sfLoaded && midiLoaded && !readySent) {
            readySent = true;
            const t = togglesRef.current;
            synth.isLooping = hasRangeRef.current ? true : t.looping;
            synth.metronomeVolume = t.metronome ? 1 : 0;
            synth.countInVolume = t.countIn ? 1 : 0;
            synth.playbackSpeed = t.tempoScale;
            setPlayerReady(true);
          }
        };

        const finishSoundFont = () => {
          sfStage = 'done';
          sfLoaded = true;
          checkReady();
        };

        const loadHdLayer = async () => {
          try {
            const hdRes = await fetch('/alphatab/soundfont/vgtab-guitars-hd.sf3');
            if (!disposed && hdRes.ok) {
              const hdBuf = await hdRes.arrayBuffer();
              if (!disposed && hdBuf.byteLength > 0) {
                sfStage = 'hd';
                synth.loadSoundFont(new Uint8Array(hdBuf), true);
                return;
              }
            }
          } catch {
            // Fall back cleanly to sonivox.sf3 alone
          }
          finishSoundFont();
        };

        synth.soundFontLoaded.on(() => {
          if (disposed) return;
          if (sfStage === 'base') {
            void loadHdLayer();
          } else {
            finishSoundFont();
          }
        });

        synth.soundFontLoadFailed.on((err: unknown) => {
          if (disposed) return;
          if (sfStage === 'hd') {
            finishSoundFont();
            return;
          }
          setStatus('error');
          setErrorMsg(err instanceof Error ? err.message : String(err));
        });

        synth.midiLoaded.on(() => {
          if (!disposed) {
            midiLoaded = true;
            checkReady();
          }
        });
        synth.midiLoadFailed.on((err: unknown) => {
          if (!disposed) {
            setStatus('error');
            setErrorMsg(err instanceof Error ? err.message : String(err));
          }
        });

        api.renderFinished.on(() => {
          if (!disposed) setStatus('ready');
        });
        api.scoreLoaded.on((score: any) => {
          synth.stop();
          synth.playbackRange = null;
          hasRangeRef.current = false;
          if (synth.resetChannelStates) synth.resetChannelStates();
          midiLoaded = false;
          readySent = false;
          lastEndTimeRef.current = 0;
          lastEndTickRef.current = 0;
          lastActiveNotesKeyRef.current = '';
          trackBeatTablesRef.current = buildTrackBeatTables(score);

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

          try {
            const midiFile = new alphaTab.midi.MidiFile();
            const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile);
            new alphaTab.midi.MidiFileGenerator(score, api.settings, handler).generate();
            synth.loadMidiFile(midiFile);
          } catch (err) {
            if (!disposed) {
              setStatus('error');
              setErrorMsg(err instanceof Error ? err.message : String(err));
            }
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
              synth.playbackRange = { startTick, endTick };
              synth.isLooping = true;
              setLoopRange(initLoop);
            } else {
              hasRangeRef.current = false;
              synth.playbackRange = null;
              synth.isLooping = loopingRef.current;
              setLoopRange(null);
            }
            setScoreMeta({ title: score.title, tempo: score.tempo });
            setScoreBars(mbs.length);
            setTracks(nextTracks);
            setVisibleTrackIndex(0);
            setCursorRect(null);
            const initStates: Record<number, TrackMixerChannelState> = {};
            for (const t of nextTracks) initStates[t.index] = { ...DEFAULT_TRACK_MIXER_STATE };
            setTrackStates(initStates);
            setActiveNotes([]);
            resetTrainerRef.current();
          }
        });
        api.beatMouseDown.on((beat: any) => {
          if (disposed || !beat || !synth) return;
          const targetTick = Math.max(0, beat.absolutePlaybackStart || 0);
          synth.tickPosition = targetTick;
          const denomTicks = lastEndTickRef.current || totalTicksRef.current;
          const estMs =
            lastEndTimeRef.current > 0 && denomTicks > 0
              ? (targetTick / denomTicks) * lastEndTimeRef.current
              : synth.timePosition || 0;
          notifyManualSeekRef.current(0, estMs);
          const entry = findBeatEntryAtTick(visibleTrackIdxRef.current, targetTick);
          setActiveNotes(entry ? entry.notes : []);
          updateCursorOverlay(beat);
        });
        synth.stateChanged.on((e: any) => {
          if (!disposed) setPlaying(e.state === 1);
        });
        synth.positionChanged.on((e: any) => {
          if (!disposed) {
            const currentTime = e.currentTime || 0;
            const endTime = e.endTime || 0;
            if (endTime > 0) lastEndTimeRef.current = endTime;
            if (e.endTick > 0) lastEndTickRef.current = e.endTick;
            const resolvedEndTime = endTime > 0 ? endTime : lastEndTimeRef.current;
            const tick = e.currentTick || 0;
            const endTick = e.endTick || lastEndTickRef.current || totalTicksRef.current || 1;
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
              if (resolvedEndTime > 0 && endTick > 0) {
                barDurationMs = Math.max(200, (spanTicks / endTick) * resolvedEndTime);
              }
            }
            const entry = findBeatEntryAtTick(visibleTrackIdxRef.current, tick);
            const notes = entry ? entry.notes : [];
            const key = `${visibleTrackIdxRef.current}:${notes
              .map((n) => `${n.stringIndex}_${n.fret}_${n.kind}`)
              .join(',')}`;
            if (key !== lastActiveNotesKeyRef.current) {
              lastActiveNotesKeyRef.current = key;
              setActiveNotes(notes);
              updateCursorOverlay(entry?.beat ?? null);
            }
            updateSmoothRef.current({
              currentTime,
              endTime: resolvedEndTime,
              barIndex,
              barProgress,
              barDurationMs,
              playbackSpeed: synth.playbackSpeed || 1,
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

        // Load base GM SoundFont first (`append: false`), then layer HD guitars (`append: true`)
        const baseRes = await fetch('/alphatab/soundfont/sonivox.sf3');
        if (!baseRes.ok) throw new Error(`Failed to fetch sonivox.sf3 (HTTP ${baseRes.status})`);
        const baseBuf = await baseRes.arrayBuffer();
        if (disposed) return;
        synth.loadSoundFont(new Uint8Array(baseBuf), false);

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
      try {
        synthRef.current?.destroy?.();
      } catch {
        // Ignore teardown errors
      }
      synthRef.current = null;
      outputRef.current = null;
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
    const synth = synthRef.current;
    if (!synth || !playerReady) return;
    try {
      outputRef.current?.activate?.();
      const ctx = outputRef.current?.context;
      if (ctx && ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(() => undefined);
    } catch {
      // Ignore autoplay resume errors
    }
    synth.playPause();
  };

  const handleStop = () => {
    synthRef.current?.stop();
    setActiveNotes([]);
    setCursorRect(null);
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
    if (synthRef.current && !hasRangeRef.current) synthRef.current.isLooping = next;
  };

  const applyLoopRange = useCallback(
    (next: LoopRange | null) => {
      setLoopRange(next);
      const synth = synthRef.current;
      const starts = barStartsRef.current;
      if (!next || starts.length === 0) {
        hasRangeRef.current = false;
        resetTrainerRef.current();
        if (synth) {
          synth.playbackRange = null;
          synth.isLooping = loopingRef.current;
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
      if (synth) {
        synth.playbackRange = { startTick, endTick };
        synth.isLooping = true;
        if (synth.tickPosition < startTick || synth.tickPosition >= endTick) {
          synth.tickPosition = startTick;
        }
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
      if (synthRef.current) {
        for (const ch of getTrackChannels(trackIndex)) {
          synthRef.current.setChannelMute(ch, next.muted);
        }
      }
    },
    [updateSharedTrackState],
  );

  const handleToggleTrackSolo = useCallback(
    (trackIndex: number) => {
      const next = updateSharedTrackState(trackIndex, (prev) => ({
        ...prev,
        solo: !prev.solo,
      }));
      if (synthRef.current) {
        for (const ch of getTrackChannels(trackIndex)) {
          synthRef.current.setChannelSolo(ch, next.solo);
        }
      }
    },
    [updateSharedTrackState],
  );

  const handleChangeTrackVolume = useCallback(
    (trackIndex: number, volume: number) => {
      const clamped = Math.max(0, Math.min(2, volume));
      updateSharedTrackState(trackIndex, (prev) => ({ ...prev, volume: clamped }));
      if (synthRef.current) {
        for (const ch of getTrackChannels(trackIndex)) {
          synthRef.current.setChannelVolume(ch, clamped);
        }
      }
    },
    [updateSharedTrackState],
  );

  const handleSelectVisibleTrack = useCallback((trackIndex: number) => {
    const track = apiRef.current?.score?.tracks?.[trackIndex];
    if (!track) return;
    setVisibleTrackIndex(trackIndex);
    lastActiveNotesKeyRef.current = '';
    setActiveNotes([]);
    setCursorRect(null);
    apiRef.current.renderTracks([track]);
  }, []);

  const handleResetMixer = useCallback(() => {
    const resetStates: Record<number, TrackMixerChannelState> = {};
    for (const t of tracks) {
      resetStates[t.index] = { ...DEFAULT_TRACK_MIXER_STATE };
      if (synthRef.current) {
        for (const ch of getTrackChannels(t.index)) {
          synthRef.current.setChannelMute(ch, false);
          synthRef.current.setChannelSolo(ch, false);
          synthRef.current.setChannelVolume(ch, 1);
        }
      }
    }
    setTrackStates(resetStates);
  }, [tracks]);

  const handleToggleMetronome = () => {
    const next = !metronome;
    setMetronome(next);
    if (synthRef.current) synthRef.current.metronomeVolume = next ? 1 : 0;
  };

  const handleToggleCountIn = () => {
    const next = !countIn;
    setCountIn(next);
    if (synthRef.current) synthRef.current.countInVolume = next ? 1 : 0;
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
              if (synthRef.current) synthRef.current.timePosition = Math.max(0, v);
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
              if (synthRef.current) synthRef.current.playbackSpeed = v;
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
            { backgroundColor: palette.tabStaffBg, borderColor: palette.border, position: 'relative' },
          ]}
        >
          <div
            ref={hostRef}
            style={{ width: '100%', minHeight: 240, overflowX: 'hidden', position: 'relative' }}
          />
          {cursorRect && (playing || smoothPlayback.smoothTimeMs > 0) ? (
            <div
              style={{
                position: 'absolute',
                left: cursorRect.x + 8,
                top: cursorRect.y + 8,
                width: 3,
                height: Math.max(24, cursorRect.h),
                background: palette.accentAlt,
                opacity: 0.78,
                borderRadius: 2,
                pointerEvents: 'none',
                transition: 'left 60ms linear, top 80ms linear',
              }}
            />
          ) : null}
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
              if (synthRef.current) synthRef.current.timePosition = Math.max(0, v);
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
            accessibilityLabel="Toggle dark or light reader theme"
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
          <Text style={[styles.tempoLabel, { color: palette.textMuted }]}>Tempo</Text>
          <Slider
            style={styles.slider}
            minimumValue={0.5}
            maximumValue={1.5}
            step={0.05}
            value={tempoScale}
            onValueChange={(v) => {
              setTempoScale(v);
              if (synthRef.current) synthRef.current.playbackSpeed = v;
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
