import { useCallback, useEffect, useRef, useState } from 'react';
import type { LoopRange, SpeedTrainerConfig } from './playbackTypes';

export const DEFAULT_SPEED_TRAINER_CONFIG: SpeedTrainerConfig = {
  enabled: false,
  startPct: 65,
  targetPct: 100,
  stepPct: 5,
  loopsPerStep: 2,
};

const TIME_DROP_THRESHOLD_MS = 200;
const WRAP_COOLDOWN_MS = 250;

export interface SpeedTrainerMachineState {
  completedLoops: number;
  activePct: number;
  prevBarIndex: number | null;
  prevTimeMs: number | null;
  lastWrapAtMs: number;
}

export interface SpeedTrainerSample {
  isPlaying: boolean;
  barIndex: number;
  smoothTimeMs: number;
  loopRange: LoopRange | null;
  nowMs?: number;
  manualSeek?: boolean;
}

export interface SpeedTrainerStepResult {
  state: SpeedTrainerMachineState;
  speedChangedToPct: number | null;
}

function clampPct(value: number, min = 30, max = 150): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function normalizeSpeedTrainerConfig(config: SpeedTrainerConfig): SpeedTrainerConfig {
  const startPct = clampPct(config.startPct, 30, 150);
  const targetPct = clampPct(Math.max(startPct, config.targetPct), startPct, 150);
  const stepPct = Math.max(1, Math.min(25, Math.round(config.stepPct || 5)));
  const loopsPerStep = Math.max(1, Math.min(8, Math.round(config.loopsPerStep || 2)));
  return {
    enabled: Boolean(config.enabled),
    startPct,
    targetPct,
    stepPct,
    loopsPerStep,
  };
}

export function createInitialSpeedTrainerState(
  config: SpeedTrainerConfig = DEFAULT_SPEED_TRAINER_CONFIG,
): SpeedTrainerMachineState {
  const norm = normalizeSpeedTrainerConfig(config);
  return {
    completedLoops: 0,
    activePct: norm.startPct,
    prevBarIndex: null,
    prevTimeMs: null,
    lastWrapAtMs: -Infinity,
  };
}

export function resetSpeedTrainerState(config: SpeedTrainerConfig): SpeedTrainerMachineState {
  return createInitialSpeedTrainerState(config);
}

/**
 * Pure state-machine step for Speed Trainer loop wraparound detection.
 *
 * Detects wraps whenever `barIndex` jumps backward from `endBar` to `startBar`
 * (multi-bar loops) OR `smoothTimeMs` drops by more than 200ms (single-bar loops
 * and fallback). Uses a brief cooldown so a bar jump and delayed time drop on
 * consecutive frames never double-count the same loop boundary.
 */
export function stepSpeedTrainer(
  prevState: SpeedTrainerMachineState,
  rawConfig: SpeedTrainerConfig,
  sample: SpeedTrainerSample,
): SpeedTrainerStepResult {
  const config = normalizeSpeedTrainerConfig(rawConfig);
  const nowMs = sample.nowMs ?? Date.now();
  const loopActive =
    sample.loopRange !== null &&
    sample.loopRange.startBar >= 0 &&
    sample.loopRange.endBar >= sample.loopRange.startBar;

  if (!config.enabled || !sample.isPlaying || !loopActive || !sample.loopRange) {
    return {
      state: {
        ...prevState,
        prevBarIndex: sample.barIndex >= 0 ? sample.barIndex : null,
        prevTimeMs: sample.smoothTimeMs,
      },
      speedChangedToPct: null,
    };
  }

  // Manual seek re-anchors the detector without counting a completed loop
  if (sample.manualSeek) {
    return {
      state: {
        ...prevState,
        prevBarIndex: sample.barIndex >= 0 ? sample.barIndex : null,
        prevTimeMs: sample.smoothTimeMs,
        lastWrapAtMs: nowMs,
      },
      speedChangedToPct: null,
    };
  }

  const { startBar, endBar } = sample.loopRange;
  const isMultiBar = endBar > startBar;
  const barWrapped =
    isMultiBar &&
    prevState.prevBarIndex !== null &&
    prevState.prevBarIndex >= endBar &&
    sample.barIndex >= 0 &&
    sample.barIndex <= startBar;

  const timeWrapped =
    prevState.prevTimeMs !== null &&
    sample.smoothTimeMs < prevState.prevTimeMs - TIME_DROP_THRESHOLD_MS;

  const cooldownElapsed = nowMs - prevState.lastWrapAtMs >= WRAP_COOLDOWN_MS;
  const wrapped = (barWrapped || timeWrapped) && cooldownElapsed;

  if (!wrapped) {
    return {
      state: {
        ...prevState,
        prevBarIndex: sample.barIndex >= 0 ? sample.barIndex : prevState.prevBarIndex,
        prevTimeMs: sample.smoothTimeMs,
      },
      speedChangedToPct: null,
    };
  }

  const completedLoops = prevState.completedLoops + 1;
  let activePct = prevState.activePct;
  let speedChangedToPct: number | null = null;

  if (completedLoops % config.loopsPerStep === 0 && activePct < config.targetPct) {
    const nextPct = Math.min(config.targetPct, activePct + config.stepPct);
    if (nextPct !== activePct) {
      activePct = nextPct;
      speedChangedToPct = nextPct;
    }
  }

  return {
    state: {
      completedLoops,
      activePct,
      prevBarIndex: sample.barIndex >= 0 ? sample.barIndex : null,
      prevTimeMs: sample.smoothTimeMs,
      lastWrapAtMs: nowMs,
    },
    speedChangedToPct,
  };
}

export interface UseSpeedTrainerOptions {
  isPlaying: boolean;
  barIndex: number;
  smoothTimeMs: number;
  loopRange: LoopRange | null;
  onSpeedChange: (speedMultiplier: number) => void;
}

export interface SpeedTrainerHandle {
  config: SpeedTrainerConfig;
  setConfig: (patch: Partial<SpeedTrainerConfig>) => void;
  toggleEnabled: () => void;
  completedLoops: number;
  activePct: number;
  reset: () => void;
  notifyManualSeek: (barIndex?: number, timeMs?: number) => void;
}

/**
 * React hook wrapping the pure Speed Trainer wraparound detector for both
 * ASCII tabs and Guitar Pro viewers.
 */
export function useSpeedTrainer({
  isPlaying,
  barIndex,
  smoothTimeMs,
  loopRange,
  onSpeedChange,
}: UseSpeedTrainerOptions): SpeedTrainerHandle {
  const [config, setConfigState] = useState<SpeedTrainerConfig>(DEFAULT_SPEED_TRAINER_CONFIG);
  const machineRef = useRef<SpeedTrainerMachineState>(
    createInitialSpeedTrainerState(DEFAULT_SPEED_TRAINER_CONFIG),
  );
  const [completedLoops, setCompletedLoops] = useState(0);
  const [activePct, setActivePct] = useState(DEFAULT_SPEED_TRAINER_CONFIG.startPct);

  const onSpeedChangeRef = useRef(onSpeedChange);
  onSpeedChangeRef.current = onSpeedChange;

  const configRef = useRef(config);
  configRef.current = config;

  const prevRangeKeyRef = useRef<string>('none');
  const rangeKey =
    loopRange && loopRange.endBar >= loopRange.startBar
      ? `${loopRange.startBar}-${loopRange.endBar}`
      : 'none';

  const reset = useCallback(() => {
    const next = resetSpeedTrainerState(configRef.current);
    machineRef.current = next;
    setCompletedLoops(next.completedLoops);
    setActivePct(next.activePct);
  }, []);

  const notifyManualSeek = useCallback((seekBarIndex?: number, seekTimeMs?: number) => {
    const next = stepSpeedTrainer(machineRef.current, configRef.current, {
      isPlaying: true,
      barIndex: seekBarIndex ?? -1,
      smoothTimeMs: seekTimeMs ?? 0,
      loopRange: null, // manualSeek flag short-circuits before checking loopRange
      manualSeek: true,
    });
    // Re-anchor directly so the next real frame compares against the seek destination
    machineRef.current = {
      ...next.state,
      prevBarIndex: typeof seekBarIndex === 'number' && seekBarIndex >= 0 ? seekBarIndex : null,
      prevTimeMs: typeof seekTimeMs === 'number' ? seekTimeMs : null,
      lastWrapAtMs: Date.now(),
    };
  }, []);

  const setConfig = useCallback((patch: Partial<SpeedTrainerConfig>) => {
    const next = normalizeSpeedTrainerConfig({ ...configRef.current, ...patch });
    configRef.current = next;
    setConfigState(next);
    // Sync activePct when startPct changes before any loops complete
    if (machineRef.current.completedLoops === 0 && next.startPct !== machineRef.current.activePct) {
      machineRef.current = { ...machineRef.current, activePct: next.startPct };
      setActivePct(next.startPct);
    } else if (machineRef.current.activePct > next.targetPct) {
      machineRef.current = { ...machineRef.current, activePct: next.targetPct };
      setActivePct(next.targetPct);
    }
  }, []);

  const toggleEnabled = useCallback(() => {
    const next = normalizeSpeedTrainerConfig({
      ...configRef.current,
      enabled: !configRef.current.enabled,
    });
    configRef.current = next;
    setConfigState(next);
    const fresh = resetSpeedTrainerState(next);
    machineRef.current = fresh;
    setCompletedLoops(0);
    setActivePct(fresh.activePct);
    if (next.enabled) {
      onSpeedChangeRef.current(next.startPct / 100);
    }
  }, []);

  // Reset completedLoops whenever the A–B loop range changes or clears
  useEffect(() => {
    if (prevRangeKeyRef.current !== rangeKey) {
      prevRangeKeyRef.current = rangeKey;
      const fresh = resetSpeedTrainerState(configRef.current);
      machineRef.current = fresh;
      setCompletedLoops(0);
      setActivePct(fresh.activePct);
    }
  }, [rangeKey]);

  // Step wraparound state machine on each playback cursor tick
  useEffect(() => {
    const result = stepSpeedTrainer(machineRef.current, configRef.current, {
      isPlaying,
      barIndex,
      smoothTimeMs,
      loopRange,
      nowMs: Date.now(),
    });
    const prev = machineRef.current;
    machineRef.current = result.state;
    if (result.state.completedLoops !== prev.completedLoops) {
      setCompletedLoops(result.state.completedLoops);
    }
    if (result.state.activePct !== prev.activePct) {
      setActivePct(result.state.activePct);
    }
    if (result.speedChangedToPct !== null) {
      onSpeedChangeRef.current(result.speedChangedToPct / 100);
    }
  }, [isPlaying, barIndex, smoothTimeMs, loopRange]);

  return {
    config,
    setConfig,
    toggleEnabled,
    completedLoops,
    activePct,
    reset,
    notifyManualSeek,
  };
}
