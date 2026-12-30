import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import type { ToneProfileId } from '@vgtab/shared';
import { createWebDspSynthOutput, WEB_IR_URLS, type DspSynthOutputHandle } from '@/lib/dspToneRack';
import { uint8ToBase64 } from '@/lib/exportFile';
import type {
  HiddenSynthBridgeHandle,
  HiddenSynthBridgeProps,
} from './HiddenSynthBridge';
import { loadAlphaTabBrowserScript } from './GuitarProViewer.web';

/**
 * Headless Web AlphaSynth bridge using main-thread zero-worker `AlphaSynth` +
 * Web Audio DSP Tone Rack + layered `sonivox.sf3` & `vgtab-guitars-hd.sf3`.
 */
export const HiddenSynthBridge = forwardRef<
  HiddenSynthBridgeHandle,
  HiddenSynthBridgeProps
>(function HiddenSynthBridge(
  {
    alphaTex,
    looping,
    metronome,
    countIn,
    toneProfile = 'acoustic-room',
    onPlayerReady,
    onPlayingChange,
    onBarChange,
    onPositionChange,
    onCursorChange,
    onError,
  },
  ref,
) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<any>(null);
  const synthRef = useRef<any>(null);
  const outputRef = useRef<DspSynthOutputHandle | null>(null);
  const latestTexRef = useRef<string | null>(alphaTex);
  const toneProfileRef = useRef<ToneProfileId>(toneProfile);
  const barStartsRef = useRef<number[]>([]);
  const barDurationsRef = useRef<number[]>([]);
  const totalTicksRef = useRef<number>(0);
  const lastEndTimeRef = useRef<number>(0);
  const lastEndTickRef = useRef<number>(0);
  const loopingRef = useRef<boolean>(looping);
  const hasRangeRef = useRef<boolean>(false);
  const sfLoadedRef = useRef<boolean>(false);
  const midiLoadedRef = useRef<boolean>(false);
  const readySentRef = useRef<boolean>(false);

  latestTexRef.current = alphaTex;
  loopingRef.current = looping;
  toneProfileRef.current = toneProfile;

  const activateAudio = () => {
    try {
      outputRef.current?.activate?.();
      const ctx = outputRef.current?.context;
      if (ctx && ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(() => undefined);
    } catch {
      // Ignore autoplay resume errors
    }
  };

  useImperativeHandle(ref, () => ({
    playPause: () => {
      activateAudio();
      synthRef.current?.playPause();
    },
    pause: () => synthRef.current?.pause(),
    stop: () => {
      synthRef.current?.stop();
      if (!hasRangeRef.current) {
        onBarChange?.(-1);
        onCursorChange?.({
          currentTime: 0,
          endTime: lastEndTimeRef.current,
          barIndex: -1,
          barProgress: 0,
          barDurationMs: 2000,
          playbackSpeed: synthRef.current?.playbackSpeed ?? 1,
          totalBars: barStartsRef.current.length,
        });
      }
    },
    seekTime: (ms: number) => {
      if (synthRef.current) {
        synthRef.current.timePosition = Math.max(0, ms);
      }
    },
    setLoop: (v: boolean) => {
      loopingRef.current = v;
      if (synthRef.current && !hasRangeRef.current) synthRef.current.isLooping = v;
    },
    setLoopRange: (startBar: number | null, endBar: number | null) => {
      const synth = synthRef.current;
      if (!synth) return;
      const starts = barStartsRef.current;
      if (startBar === null || endBar === null || starts.length === 0) {
        hasRangeRef.current = false;
        synth.playbackRange = null;
        synth.isLooping = loopingRef.current;
        return;
      }
      let a = Math.max(0, Math.min(starts.length - 1, Math.floor(startBar)));
      let b = Math.max(0, Math.min(starts.length - 1, Math.floor(endBar)));
      if (b < a) [a, b] = [b, a];
      const startTick = starts[a] || 0;
      const endTick =
        b + 1 < starts.length
          ? starts[b + 1]
          : Math.max(totalTicksRef.current, startTick + (barDurationsRef.current[b] || 3840));
      hasRangeRef.current = true;
      synth.playbackRange = { startTick, endTick };
      synth.isLooping = true;
      if (synth.tickPosition < startTick || synth.tickPosition >= endTick) {
        synth.tickPosition = startTick;
      }
      const totalTicks = Math.max(1, totalTicksRef.current || endTick);
      const endTime = lastEndTimeRef.current;
      const spanTicks = Math.max(1, endTick - startTick);
      const estStartMs = endTime > 0 ? (startTick / totalTicks) * endTime : 0;
      const barSpan =
        a + 1 < starts.length
          ? Math.max(1, starts[a + 1] - startTick)
          : Math.max(1, barDurationsRef.current[a] || spanTicks);
      onCursorChange?.({
        currentTime: estStartMs,
        endTime,
        barIndex: a,
        barProgress: 0,
        barDurationMs: endTime > 0 ? Math.max(200, (barSpan / totalTicks) * endTime) : 2000,
        playbackSpeed: synth.playbackSpeed || 1,
        totalBars: starts.length,
      });
    },
    setMetronome: (v: boolean) => {
      if (synthRef.current) synthRef.current.metronomeVolume = v ? 1 : 0;
    },
    setCountIn: (v: boolean) => {
      if (synthRef.current) synthRef.current.countInVolume = v ? 1 : 0;
    },
    setSpeed: (v: number) => {
      if (synthRef.current) synthRef.current.playbackSpeed = v;
    },
    setToneProfile: (profile: ToneProfileId) => {
      toneProfileRef.current = profile;
      outputRef.current?.setToneProfile(profile);
    },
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
  }));

  useEffect(() => {
    let disposed = false;
    let lastBar = -1;
    let lastPosEmit = 0;

    async function mount() {
      if (!hostRef.current) return;
      try {
        const alphaTab = await loadAlphaTabBrowserScript();
        if (disposed || !hostRef.current) return;

        const api = new alphaTab.AlphaTabApi(hostRef.current, {
          core: {
            engine: 'svg',
            useWorkers: false,
            fontDirectory: '/alphatab/font/',
          },
          display: {
            layoutMode: alphaTab.LayoutMode.Page,
            scale: 0.5,
          },
          player: {
            enablePlayer: false,
          },
        });

        const output = createWebDspSynthOutput(alphaTab, toneProfileRef.current);
        const synth = new alphaTab.synth.AlphaSynth(output, 500);
        output.loadIrUrls(WEB_IR_URLS, false);

        apiRef.current = api;
        outputRef.current = output;
        synthRef.current = synth;
        synth.isLooping = looping;
        synth.metronomeVolume = metronome ? 1 : 0;
        synth.countInVolume = countIn ? 1 : 0;

        let sfStage: 'base' | 'hd' | 'done' = 'base';

        const checkReady = () => {
          if (!disposed && sfLoadedRef.current && midiLoadedRef.current && !readySentRef.current) {
            readySentRef.current = true;
            onPlayerReady?.(true);
          }
        };

        const finishSoundFont = () => {
          sfStage = 'done';
          sfLoadedRef.current = true;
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
            // HD layer failed to parse; keep sonivox.sf3 active without error banner
            finishSoundFont();
            return;
          }
          onError?.(err instanceof Error ? err.message : String(err));
        });

        synth.midiLoaded.on(() => {
          if (disposed) return;
          midiLoadedRef.current = true;
          checkReady();
        });
        synth.midiLoadFailed.on((err: unknown) => {
          if (!disposed) onError?.(err instanceof Error ? err.message : String(err));
        });
        synth.stateChanged.on((e: any) => {
          if (!disposed) onPlayingChange?.(e.state === 1);
        });
        synth.positionChanged.on((e: any) => {
          const now = Date.now();
          if (!disposed && now - lastPosEmit >= 50) {
            lastPosEmit = now;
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
            if (barIndex >= 0 && barIndex !== lastBar) {
              lastBar = barIndex;
              onBarChange?.(barIndex);
            }
            onPositionChange?.(currentTime, resolvedEndTime);
            onCursorChange?.({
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

        api.scoreLoaded.on((score: any) => {
          if (disposed) return;
          synth.stop();
          synth.playbackRange = null;
          hasRangeRef.current = false;
          synth.isLooping = loopingRef.current;
          midiLoadedRef.current = false;
          readySentRef.current = false;
          lastBar = -1;
          lastEndTimeRef.current = 0;
          lastEndTickRef.current = 0;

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
            onError?.(err instanceof Error ? err.message : String(err));
          }
        });

        api.error.on((err: unknown) => {
          if (!disposed) onError?.(err instanceof Error ? err.message : String(err));
        });

        // Load base GM SoundFont first (`append: false`), then layer HD guitars on top (`append: true`)
        const baseRes = await fetch('/alphatab/soundfont/sonivox.sf3');
        if (!baseRes.ok) throw new Error(`Failed to fetch sonivox.sf3 (HTTP ${baseRes.status})`);
        const baseBuf = await baseRes.arrayBuffer();
        if (disposed) return;
        synth.loadSoundFont(new Uint8Array(baseBuf), false);

        if (latestTexRef.current) {
          api.tex(latestTexRef.current);
        }
      } catch (err) {
        if (!disposed) {
          onError?.(err instanceof Error ? err.message : String(err));
        }
      }
    }

    void mount();

    return () => {
      disposed = true;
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
    // Mount once; alphaTex changes load via `api.tex()` below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (apiRef.current && alphaTex) {
      try {
        hasRangeRef.current = false;
        if (synthRef.current) {
          synthRef.current.playbackRange = null;
          synthRef.current.isLooping = loopingRef.current;
        }
        apiRef.current.tex(alphaTex);
      } catch (err) {
        onError?.(err instanceof Error ? err.message : String(err));
      }
    }
  }, [alphaTex, onError]);

  useEffect(() => {
    loopingRef.current = looping;
    if (synthRef.current && !hasRangeRef.current) synthRef.current.isLooping = looping;
  }, [looping]);

  useEffect(() => {
    if (synthRef.current) synthRef.current.metronomeVolume = metronome ? 1 : 0;
  }, [metronome]);

  useEffect(() => {
    if (synthRef.current) synthRef.current.countInVolume = countIn ? 1 : 0;
  }, [countIn]);

  useEffect(() => {
    outputRef.current?.setToneProfile(toneProfile);
  }, [toneProfile]);

  return (
    <div
      ref={hostRef}
      style={{
        position: 'fixed',
        width: 1,
        height: 1,
        opacity: 0,
        left: -9999,
        top: -9999,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
    />
  );
});
