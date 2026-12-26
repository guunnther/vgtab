import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import type {
  HiddenSynthBridgeHandle,
  HiddenSynthBridgeProps,
} from './HiddenSynthBridge';
import { loadAlphaTabBrowserScript } from './GuitarProViewer.web';

/**
 * Headless Web AlphaSynth bridge using local UMD alphaTab + offline `sonivox.sf3`.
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
  const latestTexRef = useRef<string | null>(alphaTex);
  const barStartsRef = useRef<number[]>([]);
  const barDurationsRef = useRef<number[]>([]);
  const totalTicksRef = useRef<number>(0);
  const lastEndTimeRef = useRef<number>(0);

  latestTexRef.current = alphaTex;

  useImperativeHandle(ref, () => ({
    playPause: () => apiRef.current?.playPause(),
    stop: () => {
      apiRef.current?.stop();
      onBarChange?.(-1);
      onCursorChange?.({
        currentTime: 0,
        endTime: lastEndTimeRef.current,
        barIndex: -1,
        barProgress: 0,
        barDurationMs: 2000,
        playbackSpeed: apiRef.current?.playbackSpeed ?? 1,
        totalBars: barStartsRef.current.length,
      });
    },
    seekTime: (ms: number) => {
      if (apiRef.current) {
        apiRef.current.timePosition = Math.max(0, ms);
      }
    },
    setLoop: (v: boolean) => {
      if (apiRef.current) apiRef.current.isLooping = v;
    },
    setMetronome: (v: boolean) => {
      if (apiRef.current) apiRef.current.metronomeVolume = v ? 1 : 0;
    },
    setCountIn: (v: boolean) => {
      if (apiRef.current) apiRef.current.countInVolume = v ? 1 : 0;
    },
    setSpeed: (v: number) => {
      if (apiRef.current) apiRef.current.playbackSpeed = v;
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
            enablePlayer: true,
            enableCursor: false,
            enableUserInteraction: false,
            soundFont: '/alphatab/soundfont/sonivox.sf3',
            scrollMode: alphaTab.ScrollMode.Off,
          },
        });

        apiRef.current = api;
        api.isLooping = looping;
        api.metronomeVolume = metronome ? 1 : 0;
        api.countInVolume = countIn ? 1 : 0;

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
        });
        api.playerReady.on(() => {
          if (!disposed) onPlayerReady?.(true);
        });
        api.playerStateChanged.on((e: any) => {
          if (!disposed) onPlayingChange?.(e.state === 1);
        });
        api.playerPositionChanged.on((e: any) => {
          const now = Date.now();
          if (!disposed && now - lastPosEmit >= 50) {
            lastPosEmit = now;
            const currentTime = e.currentTime || 0;
            const endTime = e.endTime || 0;
            if (endTime > 0) lastEndTimeRef.current = endTime;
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
            onPositionChange?.(currentTime, endTime);
            onCursorChange?.({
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
        api.playedBeatChanged.on((beat: any) => {
          if (disposed) return;
          const barIdx = beat?.voice?.bar?.index ?? -1;
          if (barIdx >= 0 && barIdx !== lastBar) {
            lastBar = barIdx;
            onBarChange?.(barIdx);
          }
        });
        api.error.on((err: unknown) => {
          if (!disposed) {
            onError?.(err instanceof Error ? err.message : String(err));
          }
        });

        if (latestTexRef.current) {
          api.tex(latestTexRef.current);
        }
      } catch (err) {
        if (!disposed) {
          onError?.(err instanceof Error ? err.message : String(err));
        }
      }
    }

    mount();

    return () => {
      disposed = true;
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
        apiRef.current.tex(alphaTex);
      } catch (err) {
        onError?.(err instanceof Error ? err.message : String(err));
      }
    }
  }, [alphaTex, onError]);

  useEffect(() => {
    if (apiRef.current) apiRef.current.isLooping = looping;
  }, [looping]);

  useEffect(() => {
    if (apiRef.current) apiRef.current.metronomeVolume = metronome ? 1 : 0;
  }, [metronome]);

  useEffect(() => {
    if (apiRef.current) apiRef.current.countInVolume = countIn ? 1 : 0;
  }, [countIn]);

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
