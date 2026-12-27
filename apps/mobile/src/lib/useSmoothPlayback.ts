import { useCallback, useEffect, useRef, useState } from 'react';

export interface PlaybackSyncInput {
  currentTime: number;
  endTime: number;
  barIndex: number;
  barProgress: number;
  barDurationMs: number;
  playbackSpeed: number;
  totalBars?: number;
}

export interface SmoothPlaybackState {
  smoothTimeMs: number;
  smoothEndMs: number;
  smoothProgress: number;
  barIndex: number;
  smoothBarProgress: number;
  totalBars: number;
  updateFromEngine: (input: PlaybackSyncInput) => void;
  previewSeekMs: (ms: number) => void;
  finishSeek: (targetMs?: number) => void;
  reset: () => void;
}

interface Anchor {
  currentTime: number;
  endTime: number;
  barIndex: number;
  barProgress: number;
  barDurationMs: number;
  playbackSpeed: number;
  receivedAt: number;
}

function nowPerf(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * 60fps playback cursor interpolator that bridges discrete alphaTab synth
 * position events into a silky-smooth sliding progress bar and playhead.
 */
export function useSmoothPlayback(isPlaying: boolean): SmoothPlaybackState {
  const anchorRef = useRef<Anchor>({
    currentTime: 0,
    endTime: 0,
    barIndex: -1,
    barProgress: 0,
    barDurationMs: 2000,
    playbackSpeed: 1,
    receivedAt: nowPerf(),
  });
  const isSeekingRef = useRef(false);

  const [state, setState] = useState({
    smoothTimeMs: 0,
    smoothEndMs: 0,
    smoothProgress: 0,
    barIndex: -1,
    smoothBarProgress: 0,
    totalBars: 0,
  });

  const updateFromEngine = useCallback((input: PlaybackSyncInput) => {
    const endTime = Math.max(0, input.endTime || 0);
    const currentTime = clamp(input.currentTime || 0, 0, endTime > 0 ? endTime : Number.MAX_SAFE_INTEGER);
    const barProgress = clamp(input.barProgress || 0, 0, 1);
    const barDurationMs = Math.max(200, input.barDurationMs || 2000);
    const playbackSpeed = Math.max(0.25, input.playbackSpeed || 1);

    anchorRef.current = {
      currentTime,
      endTime,
      barIndex: input.barIndex,
      barProgress,
      barDurationMs,
      playbackSpeed,
      receivedAt: nowPerf(),
    };

    if (!isSeekingRef.current) {
      setState((prev) => ({
        smoothTimeMs: currentTime,
        smoothEndMs: endTime > 0 ? endTime : prev.smoothEndMs,
        smoothProgress: endTime > 0 ? clamp(currentTime / endTime, 0, 1) : 0,
        barIndex: input.barIndex,
        smoothBarProgress: barProgress,
        totalBars: input.totalBars && input.totalBars > 0 ? input.totalBars : prev.totalBars,
      }));
    }
  }, []);

  const previewSeekMs = useCallback((ms: number) => {
    isSeekingRef.current = true;
    const end = anchorRef.current.endTime;
    const clamped = end > 0 ? clamp(ms, 0, end) : Math.max(0, ms);
    setState((prev) => ({
      ...prev,
      smoothTimeMs: clamped,
      smoothProgress: end > 0 ? clamp(clamped / end, 0, 1) : 0,
    }));
  }, []);

  const finishSeek = useCallback((targetMs?: number) => {
    isSeekingRef.current = false;
    const end = anchorRef.current.endTime;
    if (typeof targetMs === 'number' && Number.isFinite(targetMs)) {
      const clamped = end > 0 ? clamp(targetMs, 0, end) : Math.max(0, targetMs);
      anchorRef.current.currentTime = clamped;
      setState((prev) => ({
        ...prev,
        smoothTimeMs: clamped,
        smoothProgress: end > 0 ? clamp(clamped / end, 0, 1) : 0,
      }));
    }
    anchorRef.current.receivedAt = nowPerf();
  }, []);

  const reset = useCallback(() => {
    isSeekingRef.current = false;
    anchorRef.current = {
      currentTime: 0,
      endTime: anchorRef.current.endTime,
      barIndex: -1,
      barProgress: 0,
      barDurationMs: anchorRef.current.barDurationMs,
      playbackSpeed: anchorRef.current.playbackSpeed,
      receivedAt: nowPerf(),
    };
    setState((prev) => ({
      ...prev,
      smoothTimeMs: 0,
      smoothProgress: 0,
      barIndex: -1,
      smoothBarProgress: 0,
    }));
  }, []);

  useEffect(() => {
    if (!isPlaying) return;

    // Re-anchor right when resuming playback so elapsed doesn't jump
    anchorRef.current.receivedAt = nowPerf();
    let rafId: number | null = null;

    const frame = () => {
      if (!isSeekingRef.current) {
        const a = anchorRef.current;
        const elapsedMs = Math.max(0, nowPerf() - a.receivedAt);
        const scaledElapsed = elapsedMs * a.playbackSpeed;
        const nextTime =
          a.endTime > 0 ? clamp(a.currentTime + scaledElapsed, 0, a.endTime) : a.currentTime + scaledElapsed;
        const nextProgress = a.endTime > 0 ? clamp(nextTime / a.endTime, 0, 1) : 0;
        const nextBarProgress = clamp(a.barProgress + scaledElapsed / a.barDurationMs, 0, 1);

        setState((prev) => {
          if (
            Math.abs(prev.smoothTimeMs - nextTime) < 1 &&
            Math.abs(prev.smoothBarProgress - nextBarProgress) < 0.001 &&
            prev.barIndex === a.barIndex
          ) {
            return prev;
          }
          return {
            ...prev,
            smoothTimeMs: nextTime,
            smoothEndMs: a.endTime > 0 ? a.endTime : prev.smoothEndMs,
            smoothProgress: nextProgress,
            barIndex: a.barIndex,
            smoothBarProgress: nextBarProgress,
          };
        });
      }
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isPlaying]);

  return {
    ...state,
    updateFromEngine,
    previewSeekMs,
    finishSeek,
    reset,
  };
}
