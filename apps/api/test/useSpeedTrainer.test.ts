import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SPEED_TRAINER_CONFIG,
  createInitialSpeedTrainerState,
  resetSpeedTrainerState,
  stepSpeedTrainer,
} from '../../mobile/src/lib/useSpeedTrainer';
import { findSharedPrimaryChannels } from '../../mobile/src/lib/playbackTypes';

describe('useSpeedTrainer state machine', () => {
  it('detects multi-bar wraparound and increments speed every loopsPerStep until capped at targetPct', () => {
    const config = {
      enabled: true,
      startPct: 85,
      targetPct: 95,
      stepPct: 5,
      loopsPerStep: 2,
    };
    const loopRange = { startBar: 1, endBar: 2 };
    let state = createInitialSpeedTrainerState(config);
    let t = 0;

    // Seed bar 1 -> advance to bar 2
    state = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 1, smoothTimeMs: 2000, loopRange, nowMs: (t += 100) }).state;
    state = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 2, smoothTimeMs: 4000, loopRange, nowMs: (t += 500) }).state;
    expect(state.completedLoops).toBe(0);

    // Loop 1 wrap (bar 2 -> bar 1): no speed step yet (loopsPerStep = 2)
    let res = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 1, smoothTimeMs: 2000, loopRange, nowMs: (t += 500) });
    state = res.state;
    expect(state.completedLoops).toBe(1);
    expect(res.speedChangedToPct).toBeNull();
    expect(state.activePct).toBe(85);

    // Loop 2 wrap: steps 85% -> 90%
    state = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 2, smoothTimeMs: 4000, loopRange, nowMs: (t += 500) }).state;
    res = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 1, smoothTimeMs: 2000, loopRange, nowMs: (t += 500) });
    state = res.state;
    expect(state.completedLoops).toBe(2);
    expect(res.speedChangedToPct).toBe(90);
    expect(state.activePct).toBe(90);

    // Loop 3 wrap: no step
    state = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 2, smoothTimeMs: 4000, loopRange, nowMs: (t += 500) }).state;
    res = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 1, smoothTimeMs: 2000, loopRange, nowMs: (t += 500) });
    state = res.state;
    expect(state.completedLoops).toBe(3);
    expect(res.speedChangedToPct).toBeNull();

    // Loop 4 wrap: steps 90% -> 95% (target)
    state = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 2, smoothTimeMs: 4000, loopRange, nowMs: (t += 500) }).state;
    res = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 1, smoothTimeMs: 2000, loopRange, nowMs: (t += 500) });
    state = res.state;
    expect(state.completedLoops).toBe(4);
    expect(res.speedChangedToPct).toBe(95);
    expect(state.activePct).toBe(95);

    // Loops 5 & 6: must stay strictly capped at targetPct (95%)
    state = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 2, smoothTimeMs: 4000, loopRange, nowMs: (t += 500) }).state;
    state = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 1, smoothTimeMs: 2000, loopRange, nowMs: (t += 500) }).state;
    state = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 2, smoothTimeMs: 4000, loopRange, nowMs: (t += 500) }).state;
    res = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 1, smoothTimeMs: 2000, loopRange, nowMs: (t += 500) });
    expect(res.state.completedLoops).toBe(6);
    expect(res.state.activePct).toBe(95);
    expect(res.speedChangedToPct).toBeNull();
  });

  it('detects single-bar loop wraparound via > 200ms time drop without needing barIndex change', () => {
    const config = { ...DEFAULT_SPEED_TRAINER_CONFIG, enabled: true, startPct: 70, targetPct: 100, stepPct: 10, loopsPerStep: 1 };
    const loopRange = { startBar: 2, endBar: 2 };
    let state = createInitialSpeedTrainerState(config);

    state = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 2, smoothTimeMs: 4000, loopRange, nowMs: 1000 }).state;
    state = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 2, smoothTimeMs: 5800, loopRange, nowMs: 2800 }).state;
    // Small jitter (150ms) must NOT trigger a wrap
    let res = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 2, smoothTimeMs: 5650, loopRange, nowMs: 2900 });
    state = res.state;
    expect(state.completedLoops).toBe(0);

    // Real wrap (> 200ms drop back to bar start)
    res = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 2, smoothTimeMs: 4020, loopRange, nowMs: 3200 });
    expect(res.state.completedLoops).toBe(1);
    expect(res.speedChangedToPct).toBe(80);
  });

  it('does not double-count a bar jump followed immediately by a delayed time drop', () => {
    const config = { ...DEFAULT_SPEED_TRAINER_CONFIG, enabled: true, startPct: 65, targetPct: 100, stepPct: 5, loopsPerStep: 1 };
    const loopRange = { startBar: 0, endBar: 1 };
    let state = createInitialSpeedTrainerState(config);

    state = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 1, smoothTimeMs: 3800, loopRange, nowMs: 1000 }).state;
    // Bar jumps first at t=1500
    state = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 0, smoothTimeMs: 3800, loopRange, nowMs: 1500 }).state;
    expect(state.completedLoops).toBe(1);

    // Delayed time drop arrives 40ms later -> suppressed by cooldown
    const res = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 0, smoothTimeMs: 50, loopRange, nowMs: 1540 });
    expect(res.state.completedLoops).toBe(1);
    expect(res.speedChangedToPct).toBeNull();
  });

  it('ignores manual seek backward and resets cleanly', () => {
    const config = { ...DEFAULT_SPEED_TRAINER_CONFIG, enabled: true, startPct: 65, targetPct: 100, stepPct: 5, loopsPerStep: 1 };
    const loopRange = { startBar: 0, endBar: 3 };
    let state = createInitialSpeedTrainerState(config);

    state = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 3, smoothTimeMs: 7500, loopRange, nowMs: 1000 }).state;
    // Manual seek back to bar 0 must NOT count as a loop
    const seekRes = stepSpeedTrainer(state, config, { isPlaying: true, barIndex: 0, smoothTimeMs: 200, loopRange, nowMs: 1500, manualSeek: true });
    expect(seekRes.state.completedLoops).toBe(0);
    expect(seekRes.speedChangedToPct).toBeNull();

    // Real wrap counts, then reset restores startPct and 0 loops
    let next = stepSpeedTrainer(seekRes.state, config, { isPlaying: true, barIndex: 3, smoothTimeMs: 7500, loopRange, nowMs: 2000 }).state;
    next = stepSpeedTrainer(next, config, { isPlaying: true, barIndex: 0, smoothTimeMs: 100, loopRange, nowMs: 2600 }).state;
    expect(next.completedLoops).toBe(1);
    expect(next.activePct).toBe(70);

    const cleared = resetSpeedTrainerState(config);
    expect(cleared.completedLoops).toBe(0);
    expect(cleared.activePct).toBe(65);
  });

  it('detects colliding primary MIDI channels for mixer warnings', () => {
    const shared = findSharedPrimaryChannels([
      { index: 0, name: 'Lead', shortName: 'L', isPercussion: false, program: 25, primaryChannel: 0, secondaryChannel: 1 },
      { index: 1, name: 'Rhythm', shortName: 'R', isPercussion: false, program: 29, primaryChannel: 0, secondaryChannel: 1 },
      { index: 2, name: 'Bass', shortName: 'B', isPercussion: false, program: 33, primaryChannel: 2, secondaryChannel: 3 },
    ]);
    expect(shared.has(0)).toBe(true);
    expect(shared.has(2)).toBe(false);
  });
});
