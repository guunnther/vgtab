import type {
  BeatTrackOptions,
  NeuralBeatData,
  QuantizedDrumSlice,
  QuantizedDurationDenom,
  QuantizedNoteEvent,
  QuantizedNoteSlice,
  SupportedTimeSignature,
  TempoGrid,
  TempoGridBar,
  TranscribedNote,
} from './types';

const BIN_SEC = 0.01; // 10 ms onset envelope resolution
const DEFAULT_MIN_BPM = 60;
const DEFAULT_MAX_BPM = 190;
const DEFAULT_PRIOR_BPM = 120;
const PRIOR_SIGMA_OCTAVES = 0.55;

/**
 * VGTab's supported single-token duration set in 1/16th-note units.
 * Exact mapping: 1=:16, 2=:8, 3=:8{d}, 4=:4, 6=:4{d}, 8=:2, 12=:2{d}, 16=:1.
 */
export const SUPPORTED_SIXTEENTH_UNITS: ReadonlyArray<{
  units: number;
  denom: QuantizedDurationDenom;
  dotted: boolean;
}> = [
  { units: 16, denom: 1, dotted: false },
  { units: 12, denom: 2, dotted: true },
  { units: 8, denom: 2, dotted: false },
  { units: 6, denom: 4, dotted: true },
  { units: 4, denom: 4, dotted: false },
  { units: 3, denom: 8, dotted: true },
  { units: 2, denom: 8, dotted: false },
  { units: 1, denom: 16, dotted: false },
] as const;

export function getMeterGeometry(timeSignature: SupportedTimeSignature): {
  beatsPerBar: number;
  sixteenthsPerBar: number;
  beatWeights: readonly number[];
  beatStepSixteenths: number;
} {
  if (timeSignature === '3/4') {
    return {
      beatsPerBar: 3,
      sixteenthsPerBar: 12,
      beatWeights: [1.0, 0.45, 0.45],
      beatStepSixteenths: 4,
    };
  }
  if (timeSignature === '5/4') {
    return {
      beatsPerBar: 5,
      sixteenthsPerBar: 20,
      beatWeights: [1.0, 0.42, 0.42, 0.72, 0.42],
      beatStepSixteenths: 4,
    };
  }
  if (timeSignature === '6/8') {
    return {
      beatsPerBar: 6,
      sixteenthsPerBar: 12,
      beatWeights: [1.0, 0.3, 0.3, 0.72, 0.3, 0.3],
      beatStepSixteenths: 2,
    };
  }
  if (timeSignature === '7/8') {
    return {
      beatsPerBar: 7,
      sixteenthsPerBar: 14,
      beatWeights: [1.0, 0.3, 0.7, 0.3, 0.65, 0.3, 0.3],
      beatStepSixteenths: 2,
    };
  }
  return {
    beatsPerBar: 4,
    sixteenthsPerBar: 16,
    beatWeights: [1.0, 0.45, 0.72, 0.45],
    beatStepSixteenths: 4,
  };
}

/**
 * Decompose any positive integer number of 1/16th-note units into an exact
 * sequence of supported VGTab duration tokens summing strictly to `totalUnits`.
 */
export function decomposeSixteenthUnits(
  totalUnits: number,
): Array<{ units: number; denom: QuantizedDurationDenom; dotted: boolean }> {
  let remaining = Math.max(0, Math.round(totalUnits));
  const parts: Array<{ units: number; denom: QuantizedDurationDenom; dotted: boolean }> = [];
  while (remaining > 0) {
    let picked = SUPPORTED_SIXTEENTH_UNITS[SUPPORTED_SIXTEENTH_UNITS.length - 1];
    for (const candidate of SUPPORTED_SIXTEENTH_UNITS) {
      if (candidate.units <= remaining) {
        picked = candidate;
        break;
      }
    }
    parts.push(picked);
    remaining -= picked.units;
  }
  return parts;
}

function sigmoid(x: number): number {
  const clamped = Math.max(-30, Math.min(30, x));
  return 1 / (1 + Math.exp(-clamped));
}

function pickLocalPeaks(
  logits: Float32Array,
  fps: number,
  threshold: number,
  radiusFrames: number,
  minGapSec: number,
): number[] {
  const times: number[] = [];
  const n = logits.length;
  if (n === 0 || fps <= 0) return times;

  const probs = new Float32Array(n);
  for (let i = 0; i < n; i++) probs[i] = sigmoid(logits[i]);

  for (let i = 0; i < n; i++) {
    const val = probs[i];
    if (val < threshold) continue;

    let isPeak = true;
    const lo = Math.max(0, i - radiusFrames);
    const hi = Math.min(n - 1, i + radiusFrames);
    for (let j = lo; j < i; j++) {
      if (probs[j] >= val) {
        isPeak = false;
        break;
      }
    }
    if (!isPeak) continue;
    for (let j = i + 1; j <= hi; j++) {
      if (probs[j] > val) {
        isPeak = false;
        break;
      }
    }
    if (!isPeak) continue;

    const tSec = i / fps;
    if (times.length === 0 || tSec - times[times.length - 1] >= minGapSec) {
      times.push(Math.round(tSec * 10000) / 10000);
    }
  }

  return times;
}

/**
 * Decode `Beat This!` frame-level beat/downbeat logits (default 50 fps) using
 * the paper's lightweight local-maximum peak picker (no DBN required).
 */
export function decodeBeatThisLogits(
  beatLogits: Float32Array,
  downbeatLogits: Float32Array,
  fps = 50,
  threshold = 0.5,
): NeuralBeatData {
  // +/- 3 frames at 50 fps = +/- 60 ms peak suppression window (~120-140 ms full span)
  const radius = Math.max(1, Math.round(0.06 * fps));
  const beatTimesSec = pickLocalPeaks(beatLogits, fps, threshold, radius, 0.14);
  const rawDownbeats = pickLocalPeaks(downbeatLogits, fps, threshold, radius, 0.35);

  // Snap each downbeat to the nearest detected beat within +/- 70 ms
  const downbeatTimesSec: number[] = [];
  for (const db of rawDownbeats) {
    let bestBeat = db;
    let bestDist = 0.071;
    for (const b of beatTimesSec) {
      const dist = Math.abs(b - db);
      if (dist < bestDist) {
        bestDist = dist;
        bestBeat = b;
      }
    }
    if (
      downbeatTimesSec.length === 0 ||
      bestBeat - downbeatTimesSec[downbeatTimesSec.length - 1] >= 0.3
    ) {
      downbeatTimesSec.push(bestBeat);
    }
  }

  return { beatTimesSec, downbeatTimesSec };
}

function buildOnsetEnvelope(notes: readonly TranscribedNote[]): Float32Array {
  if (notes.length === 0) return new Float32Array(0);
  const maxTime = notes.reduce((acc, n) => Math.max(acc, n.endSec, n.startSec + 0.1), 0);
  const length = Math.max(16, Math.ceil(maxTime / BIN_SEC) + 8);
  const env = new Float32Array(length);

  for (const n of notes) {
    const center = Math.round(Math.max(0, n.startSec) / BIN_SEC);
    const weight = Math.max(0.15, n.amplitude);
    for (let d = -2; d <= 2; d++) {
      const idx = center + d;
      if (idx >= 0 && idx < length) {
        const k = 1 - Math.abs(d) / 3;
        env[idx] += weight * k;
      }
    }
  }
  return env;
}

function sampleEnvelope(env: Float32Array, sec: number): number {
  const idx = Math.round(sec / BIN_SEC);
  if (idx < 0 || idx >= env.length) return 0;
  return env[idx];
}

function estimateBpmFromEnvelope(
  env: Float32Array,
  minBpm: number,
  maxBpm: number,
  priorBpm: number,
): number {
  if (env.length < 40) return priorBpm;

  const minLag = Math.max(1, Math.floor(60 / (maxBpm * BIN_SEC)));
  const maxLag = Math.min(env.length - 1, Math.ceil(60 / (minBpm * BIN_SEC)));
  if (minLag >= maxLag) return priorBpm;

  const scores = new Float64Array(maxLag + 2);
  let bestLag = Math.round(60 / (priorBpm * BIN_SEC));
  let bestScore = Number.NEGATIVE_INFINITY;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let ac1 = 0;
    for (let t = 0; t + lag < env.length; t++) {
      ac1 += env[t] * env[t + lag];
    }

    let ac2 = 0;
    const lag2 = lag * 2;
    if (lag2 < env.length) {
      for (let t = 0; t + lag2 < env.length; t++) {
        ac2 += env[t] * env[t + lag2];
      }
    }

    const bpm = 60 / (lag * BIN_SEC);
    const logDist = Math.log2(bpm / priorBpm);
    const prior = Math.exp(-0.5 * (logDist / PRIOR_SIGMA_OCTAVES) ** 2);
    const score = (ac1 + 0.35 * ac2) * prior;
    scores[lag] = score;

    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  if (bestScore <= 0) return priorBpm;

  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const y0 = scores[bestLag - 1];
    const y1 = scores[bestLag];
    const y2 = scores[bestLag + 1];
    const denom = y0 - 2 * y1 + y2;
    if (Math.abs(denom) > 1e-9) {
      const delta = Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / denom));
      refinedLag = bestLag + delta;
    }
  }

  const bpm = 60 / (refinedLag * BIN_SEC);
  return Math.round(Math.max(minBpm, Math.min(maxBpm, bpm)));
}

function alignDownbeatPhase(
  env: Float32Array,
  bpm: number,
  timeSignature: SupportedTimeSignature,
  earliestStartSec: number,
): number {
  if (env.length === 0) return 0;

  const meter = getMeterGeometry(timeSignature);
  const sixteenthDurationSec = 60 / bpm / 4;
  const barDurationSec = meter.sixteenthsPerBar * sixteenthDurationSec;
  const barBins = Math.max(1, Math.round(barDurationSec / BIN_SEC));
  const totalSec = env.length * BIN_SEC;

  let bestPhaseSec = 0;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (let phiBin = 0; phiBin < barBins; phiBin++) {
    const phiSec = phiBin * BIN_SEC;
    let score = 0;

    for (let barStart = phiSec; barStart < totalSec; barStart += barDurationSec) {
      for (let b = 0; b < meter.beatsPerBar; b++) {
        const beatSec = barStart + b * meter.beatStepSixteenths * sixteenthDurationSec;
        if (beatSec > totalSec) break;
        score += sampleEnvelope(env, beatSec) * meter.beatWeights[b];
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestPhaseSec = phiSec;
    }
  }

  let aligned = bestPhaseSec;
  while (
    aligned - barDurationSec >= earliestStartSec - sixteenthDurationSec * 0.5 &&
    aligned - barDurationSec >= 0
  ) {
    aligned -= barDurationSec;
  }

  return Math.max(0, Math.round(aligned * 10000) / 10000);
}

/**
 * Phase 1 onset-envelope autocorrelation tempo estimator (60–190 BPM with
 * gentle 120 BPM log-normal prior). Always works offline with zero model weights.
 */
export function estimateTempoGrid(
  notes: readonly TranscribedNote[],
  options: BeatTrackOptions = {},
): TempoGrid {
  const timeSignature: SupportedTimeSignature = options.timeSignature ?? '4/4';
  const minBpm = options.minBpm ?? DEFAULT_MIN_BPM;
  const maxBpm = options.maxBpm ?? DEFAULT_MAX_BPM;
  const priorBpm = options.priorBpm ?? DEFAULT_PRIOR_BPM;
  const meter = getMeterGeometry(timeSignature);

  const env = buildOnsetEnvelope(notes);
  const bpm =
    options.bpmOverride !== undefined && Number.isFinite(options.bpmOverride)
      ? Math.round(Math.max(40, Math.min(240, options.bpmOverride)))
      : estimateBpmFromEnvelope(env, minBpm, maxBpm, priorBpm);

  const sixteenthDurationSec = 60 / bpm / 4;
  const earliestStartSec =
    notes.length > 0
      ? notes.reduce((acc, n) => Math.min(acc, n.startSec), notes[0].startSec)
      : 0;

  const downbeatOffsetSec =
    notes.length > 0
      ? alignDownbeatPhase(env, bpm, timeSignature, earliestStartSec)
      : 0;

  return {
    bpm,
    timeSignature,
    beatsPerBar: meter.beatsPerBar,
    sixteenthsPerBar: meter.sixteenthsPerBar,
    downbeatOffsetSec,
    sixteenthDurationSec,
    source: 'autocorrelation',
    meterSequence: [timeSignature],
  };
}

function inferMeterFromBeatCount(beatCount: number): SupportedTimeSignature {
  if (beatCount === 3) return '3/4';
  if (beatCount === 5) return '5/4';
  if (beatCount === 6) return '6/8';
  if (beatCount === 7) return '7/8';
  return '4/4';
}

function dedupSortedTimes(times: readonly number[], minGapSec: number): number[] {
  const sorted = [...times].filter((t) => Number.isFinite(t) && t >= 0).sort((a, b) => a - b);
  const out: number[] = [];
  for (const t of sorted) {
    if (out.length === 0 || t - out[out.length - 1] >= minGapSec) {
      out.push(t);
    }
  }
  return out;
}

function compactMeterSequence(bars: readonly TempoGridBar[]): SupportedTimeSignature[] {
  const seq: SupportedTimeSignature[] = [];
  for (const b of bars) {
    if (seq.length === 0 || seq[seq.length - 1] !== b.timeSignature) {
      seq.push(b.timeSignature);
    }
  }
  return seq;
}

/**
 * Phase 3 unified tempo grid builder.
 *
 * Accepts optional neural `{ beatTimesSec, downbeatTimesSec }` to derive per-bar
 * local tempo (rubato, accelerando, ritardando) and mixed/odd time signatures
 * (`3/4`, `4/4`, `5/4`, `6/8`, `7/8`). Falls back cleanly to Phase 1's
 * onset-autocorrelation grid when neural beat data is absent or sparse.
 */
export function buildTempoGrid(
  notes: readonly TranscribedNote[],
  options: BeatTrackOptions = {},
): TempoGrid {
  const neural = options.neuralBeats;
  if (!neural) return estimateTempoGrid(notes, options);

  const beats = dedupSortedTimes(neural.beatTimesSec, 0.12);
  if (beats.length < 2) return estimateTempoGrid(notes, options);

  let downbeats = dedupSortedTimes(neural.downbeatTimesSec, 0.3);

  // Compute median beat duration for safely extrapolating trailing/leading bar boundaries
  const beatDiffs: number[] = [];
  for (let i = 1; i < beats.length; i++) {
    const d = beats[i] - beats[i - 1];
    if (d >= 0.12 && d <= 2.0) beatDiffs.push(d);
  }
  beatDiffs.sort((a, b) => a - b);
  const medianBeatSec = beatDiffs.length > 0 ? beatDiffs[Math.floor(beatDiffs.length / 2)] : 0.5;

  // If downbeats are sparse (< 2), group beats evenly using requested or default 4/4 meter
  if (downbeats.length < 2) {
    const fallbackMeter = getMeterGeometry(options.timeSignature ?? '4/4');
    const grouped: number[] = [];
    for (let i = 0; i < beats.length; i += fallbackMeter.beatsPerBar) {
      grouped.push(beats[i]);
    }
    if (grouped.length < 2) return estimateTempoGrid(notes, options);
    downbeats = grouped;
  }

  const maxNoteEndSec = notes.reduce((acc, n) => Math.max(acc, n.endSec, n.startSec), 0);
  const bars: TempoGridBar[] = [];

  for (let i = 0; i < downbeats.length; i++) {
    const startSec = downbeats[i];
    const hasNext = i + 1 < downbeats.length;

    const enclosedBeats = hasNext
      ? beats.filter((b) => b >= startSec - 0.04 && b < downbeats[i + 1] - 0.04)
      : beats.filter((b) => b >= startSec - 0.04);

    if (enclosedBeats.length === 0 || enclosedBeats[0] > startSec + 0.04) {
      enclosedBeats.unshift(startSec);
    }

    let endSec: number;
    if (hasNext) {
      endSec = downbeats[i + 1];
    } else {
      const estSpan = Math.max(medianBeatSec, enclosedBeats.length * medianBeatSec);
      const lastBeat = enclosedBeats[enclosedBeats.length - 1];
      endSec = Math.max(startSec + estSpan, lastBeat + medianBeatSec, maxNoteEndSec);
      // Skip phantom trailing empty bar if no notes extend past the last downbeat
      if (maxNoteEndSec > 0 && startSec > maxNoteEndSec + 0.05 && i > 0) {
        break;
      }
    }

    const barDurationSec = Math.max(0.2, endSec - startSec);
    const beatCount = enclosedBeats.length;
    const timeSignature =
      options.timeSignature && downbeats.length < 2
        ? options.timeSignature
        : inferMeterFromBeatCount(beatCount);
    const meter = getMeterGeometry(timeSignature);

    // Ensure beatTimesSec length matches beatsPerBar for smooth per-beat interpolation
    const normalizedBeats = [...enclosedBeats];
    while (normalizedBeats.length < meter.beatsPerBar) {
      const frac = normalizedBeats.length / meter.beatsPerBar;
      normalizedBeats.push(startSec + frac * barDurationSec);
    }

    const quarterBeats = meter.sixteenthsPerBar / 4;
    const rawBpm = (quarterBeats / barDurationSec) * 60;
    const barBpm =
      options.bpmOverride !== undefined && Number.isFinite(options.bpmOverride)
        ? Math.round(Math.max(40, Math.min(240, options.bpmOverride)))
        : Math.round(Math.max(40, Math.min(240, rawBpm)));

    bars.push({
      barIndex: bars.length,
      startSec,
      endSec,
      beatTimesSec: normalizedBeats.slice(0, meter.beatsPerBar),
      bpm: barBpm,
      timeSignature,
      beatsPerBar: meter.beatsPerBar,
      sixteenthsPerBar: meter.sixteenthsPerBar,
    });
  }

  if (bars.length === 0) return estimateTempoGrid(notes, options);

  // Representative median BPM across detected bars
  const sortedBpms = bars.map((b) => b.bpm).sort((a, b) => a - b);
  const medianBpm = sortedBpms[Math.floor(sortedBpms.length / 2)];
  const firstBar = bars[0];

  return {
    bpm: medianBpm,
    timeSignature: firstBar.timeSignature,
    beatsPerBar: firstBar.beatsPerBar,
    sixteenthsPerBar: firstBar.sixteenthsPerBar,
    downbeatOffsetSec: firstBar.startSec,
    sixteenthDurationSec: 60 / medianBpm / 4,
    source: 'neural',
    bars,
    meterSequence: compactMeterSequence(bars),
  };
}

function emitBarSlices(
  barIndex: number,
  perBar: number,
  timeSignature: SupportedTimeSignature,
  barBpm: number | undefined,
  byStep: Map<number, Array<{ note: TranscribedNote; durSixteenths: number }>>,
  maxPolyphony: number,
  out: QuantizedNoteSlice[],
): void {
  const pushSlice = (
    offset: number,
    units: number,
    denom: QuantizedDurationDenom,
    dotted: boolean,
    isRest: boolean,
    notes: QuantizedNoteEvent[],
  ) => {
    const slice: QuantizedNoteSlice = {
      barIndex,
      offsetInBarSixteenths: offset,
      durationSixteenths: units,
      durationDenom: denom,
      dotted,
      isRest,
      notes,
      timeSignature,
      barSixteenths: perBar,
    };
    if (barBpm !== undefined) slice.barBpm = barBpm;
    out.push(slice);
  };

  const barSteps = Array.from(byStep.keys()).sort((a, b) => a - b);
  if (barSteps.length === 0) {
    let cursor = 0;
    for (const part of decomposeSixteenthUnits(perBar)) {
      pushSlice(cursor, part.units, part.denom, part.dotted, true, []);
      cursor += part.units;
    }
    return;
  }

  let cursor = 0;
  for (let i = 0; i < barSteps.length; i++) {
    const offset = barSteps[i];
    if (offset >= perBar) break;

    if (offset > cursor) {
      for (const part of decomposeSixteenthUnits(offset - cursor)) {
        pushSlice(cursor, part.units, part.denom, part.dotted, true, []);
        cursor += part.units;
      }
    }

    const rawBucket = byStep.get(offset) ?? [];
    const dedup = new Map<number, { note: TranscribedNote; durSixteenths: number }>();
    for (const entry of rawBucket) {
      const existing = dedup.get(entry.note.midi);
      if (!existing || entry.note.amplitude > existing.note.amplitude) {
        dedup.set(entry.note.midi, entry);
      }
    }

    let chosen = Array.from(dedup.values());
    if (chosen.length > maxPolyphony) {
      chosen.sort((a, b) => b.note.amplitude - a.note.amplitude || b.note.midi - a.note.midi);
      chosen = chosen.slice(0, maxPolyphony);
    }
    chosen.sort((a, b) => b.note.midi - a.note.midi);

    const nextOffset = i + 1 < barSteps.length ? Math.min(perBar, barSteps[i + 1]) : perBar;
    const availableSpan = Math.max(1, nextOffset - offset);
    const maxNoteDur = Math.max(...chosen.map((c) => c.durSixteenths));
    const holdUnits = Math.min(availableSpan, Math.max(1, maxNoteDur));

    const noteEvents: QuantizedNoteEvent[] = chosen.map((c) => {
      const ev: QuantizedNoteEvent = {
        midi: c.note.midi,
        amplitude: c.note.amplitude,
      };
      if (c.note.bendQuarterTones !== undefined) {
        ev.bendQuarterTones = c.note.bendQuarterTones;
        ev.bendRelease = c.note.bendRelease;
      }
      if (c.note.vibrato) {
        ev.vibrato = true;
      }
      return ev;
    });

    const holdParts = decomposeSixteenthUnits(holdUnits);
    const primary = holdParts[0];
    pushSlice(cursor, primary.units, primary.denom, primary.dotted, false, noteEvents);
    cursor += primary.units;

    if (cursor < nextOffset) {
      for (const restPart of decomposeSixteenthUnits(nextOffset - cursor)) {
        pushSlice(cursor, restPart.units, restPart.denom, restPart.dotted, true, []);
        cursor += restPart.units;
      }
    }
  }

  if (cursor < perBar) {
    for (const restPart of decomposeSixteenthUnits(perBar - cursor)) {
      pushSlice(cursor, restPart.units, restPart.denom, restPart.dotted, true, []);
      cursor += restPart.units;
    }
  }
}

function projectTimeToBarStep(
  timeSec: number,
  bar: TempoGridBar,
): number {
  const meter = getMeterGeometry(bar.timeSignature);
  const beatStep = meter.beatStepSixteenths;
  const beats = bar.beatTimesSec;
  const count = beats.length;

  if (timeSec <= beats[0]) return 0;
  if (timeSec >= bar.endSec) return bar.sixteenthsPerBar;

  for (let b = 0; b < count; b++) {
    const bStart = beats[b];
    const bEnd = b + 1 < count ? beats[b + 1] : bar.endSec;
    if (timeSec >= bStart && timeSec <= bEnd) {
      const span = Math.max(0.01, bEnd - bStart);
      const frac = Math.max(0, Math.min(1, (timeSec - bStart) / span));
      return b * beatStep + frac * beatStep;
    }
  }
  return bar.sixteenthsPerBar;
}

function quantizeNotesWithNeuralBars(
  notes: readonly TranscribedNote[],
  bars: readonly TempoGridBar[],
  maxPolyphony: number,
): QuantizedNoteSlice[] {
  const buckets: Array<Map<number, Array<{ note: TranscribedNote; durSixteenths: number }>>> =
    bars.map(() => new Map());

  const findBarIndex = (sec: number): number => {
    if (sec <= bars[0].startSec) return 0;
    for (let i = 0; i < bars.length; i++) {
      if (sec >= bars[i].startSec && sec < bars[i].endSec) return i;
    }
    return bars.length - 1;
  };

  for (const note of notes) {
    let bIdx = findBarIndex(note.startSec);
    const bar = bars[bIdx];
    let step = Math.round(projectTimeToBarStep(note.startSec, bar));

    // Roll boundary-rounded notes cleanly onto beat 1 of the next bar
    if (step >= bar.sixteenthsPerBar && bIdx + 1 < bars.length) {
      bIdx += 1;
      step = 0;
    } else {
      step = Math.max(0, Math.min(bar.sixteenthsPerBar - 1, step));
    }

    const activeBar = bars[bIdx];
    const endStep =
      note.endSec >= activeBar.endSec
        ? activeBar.sixteenthsPerBar
        : Math.round(projectTimeToBarStep(note.endSec, activeBar));
    const durSixteenths = Math.max(1, endStep - step);

    const map = buckets[bIdx];
    const list = map.get(step) ?? [];
    list.push({ note, durSixteenths });
    map.set(step, list);
  }

  const slices: QuantizedNoteSlice[] = [];
  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];
    emitBarSlices(
      bar.barIndex,
      bar.sixteenthsPerBar,
      bar.timeSignature,
      bar.bpm,
      buckets[i],
      maxPolyphony,
      slices,
    );
  }
  return slices;
}

/**
 * Quantize `TranscribedNote[]` onto a 1/16th-note grid derived from `TempoGrid`.
 * Uses local beat intervals when `grid.bars` (neural Beat This! data) is present,
 * otherwise falls back to constant-BPM quantization. Every emitted bar sums
 * strictly to its `sixteenthsPerBar` using VGTab's supported duration set.
 */
export function quantizeNotesToSlices(
  notes: readonly TranscribedNote[],
  grid: TempoGrid,
  options: { maxPolyphony?: number; barShiftSixteenths?: number; minBars?: number } = {},
): QuantizedNoteSlice[] {
  if (notes.length === 0) return [];
  const maxPolyphony = Math.max(1, options.maxPolyphony ?? 6);

  if (grid.bars && grid.bars.length > 0) {
    return quantizeNotesWithNeuralBars(notes, grid.bars, maxPolyphony);
  }

  const stepSec = grid.sixteenthDurationSec;
  const perBar = grid.sixteenthsPerBar;

  let minStep = Number.POSITIVE_INFINITY;
  const projected = notes.map((n) => {
    const rawStep = Math.round((n.startSec - grid.downbeatOffsetSec) / stepSec);
    if (rawStep < minStep) minStep = rawStep;
    const durSixteenths = Math.max(1, Math.round((n.endSec - n.startSec) / stepSec));
    return { note: n, rawStep, durSixteenths };
  });

  const barShift =
    options.barShiftSixteenths !== undefined
      ? Math.max(0, options.barShiftSixteenths)
      : minStep < 0
        ? Math.ceil(-minStep / perBar) * perBar
        : 0;
  let maxStep = 0;
  const byBar: Array<Map<number, Array<{ note: TranscribedNote; durSixteenths: number }>>> = [];

  for (const item of projected) {
    const step = Math.max(0, item.rawStep + barShift);
    if (step > maxStep) maxStep = step;
    const barIdx = Math.floor(step / perBar);
    const localStep = step % perBar;
    while (byBar.length <= barIdx) byBar.push(new Map());
    const bucket = byBar[barIdx].get(localStep) ?? [];
    bucket.push({ note: item.note, durSixteenths: item.durSixteenths });
    byBar[barIdx].set(localStep, bucket);
  }

  const computedBars = Math.max(1, Math.floor(maxStep / perBar) + 1);
  const numBars = Math.max(computedBars, options.minBars ?? 0);
  while (byBar.length < numBars) byBar.push(new Map());

  const slices: QuantizedNoteSlice[] = [];
  for (let barIdx = 0; barIdx < numBars; barIdx++) {
    emitBarSlices(barIdx, perBar, grid.timeSignature, grid.bpm, byBar[barIdx], maxPolyphony, slices);
  }
  return slices;
}

/**
 * Compute a shared bar shift (in 1/16th units) across multiple tracks so every
 * instrument in a full-band transcription shares exact bar alignment.
 */
export function computeSharedBarShiftSixteenths(
  allNotes: readonly TranscribedNote[],
  grid: TempoGrid,
): number {
  if (allNotes.length === 0 || (grid.bars && grid.bars.length > 0)) return 0;
  let minStep = Number.POSITIVE_INFINITY;
  for (const n of allNotes) {
    const rawStep = Math.round((n.startSec - grid.downbeatOffsetSec) / grid.sixteenthDurationSec);
    if (rawStep < minStep) minStep = rawStep;
  }
  return minStep < 0 ? Math.ceil(-minStep / grid.sixteenthsPerBar) * grid.sixteenthsPerBar : 0;
}

/**
 * Quantize GM percussion events onto the same `TempoGrid` as pitched tracks.
 */
export function quantizeDrumNotesToSlices(
  drumNotes: readonly TranscribedNote[],
  grid: TempoGrid,
  options: { barShiftSixteenths?: number; minBars?: number } = {},
): QuantizedDrumSlice[] {
  const noteSlices = quantizeNotesToSlices(drumNotes, grid, {
    maxPolyphony: 8,
    barShiftSixteenths: options.barShiftSixteenths,
    minBars: options.minBars,
  });
  return noteSlices.map((s) => ({
    barIndex: s.barIndex,
    offsetInBarSixteenths: s.offsetInBarSixteenths,
    durationSixteenths: s.durationSixteenths,
    durationDenom: s.durationDenom,
    dotted: s.dotted,
    isRest: s.isRest,
    hits: s.isRest ? [] : s.notes.map((n) => n.midi),
    timeSignature: s.timeSignature,
    barBpm: s.barBpm,
    barSixteenths: s.barSixteenths,
  }));
}
