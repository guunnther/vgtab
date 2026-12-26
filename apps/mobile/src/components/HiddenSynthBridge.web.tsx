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
    onError,
  },
  ref,
) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<any>(null);
  const latestTexRef = useRef<string | null>(alphaTex);

  latestTexRef.current = alphaTex;

  useImperativeHandle(ref, () => ({
    playPause: () => apiRef.current?.playPause(),
    stop: () => {
      apiRef.current?.stop();
      onBarChange?.(-1);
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

        api.playerReady.on(() => {
          if (!disposed) onPlayerReady?.(true);
        });
        api.playerStateChanged.on((e: any) => {
          if (!disposed) onPlayingChange?.(e.state === 1);
        });
        api.playerPositionChanged.on((e: any) => {
          const now = Date.now();
          if (!disposed && now - lastPosEmit > 180) {
            lastPosEmit = now;
            onPositionChange?.(e.currentTime || 0, e.endTime || 0);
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
