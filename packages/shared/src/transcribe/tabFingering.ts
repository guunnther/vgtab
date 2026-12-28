import type { OpenFretTokenizer } from './openFretTokenizer';
import type {
  FrettedNote,
  FrettedSlice,
  QuantizedNoteEvent,
  QuantizedNoteSlice,
  TabFingeringSolver,
} from './types';

const DEFAULT_MAX_FRET = 22;
const DEFAULT_BEAM_WIDTH = 24;

interface VoicingCandidate {
  notes: FrettedNote[];
  staticCost: number;
  /** Hand-position fret when fretted notes exist, else null (all-open). */
  ownAnchorFret: number | null;
  avgString: number;
  frettedSpan: number;
}

export function isPlayableFretting(notes: readonly FrettedNote[]): boolean {
  let minFretted = Number.POSITIVE_INFINITY;
  let maxFretted = Number.NEGATIVE_INFINITY;
  let frettedCount = 0;

  for (const n of notes) {
    if (n.fret > 0) {
      frettedCount += 1;
      if (n.fret < minFretted) minFretted = n.fret;
      if (n.fret > maxFretted) maxFretted = n.fret;
    }
  }

  if (frettedCount <= 1) return true;
  const span = maxFretted - minFretted;
  if (span > 5) return false;
  if (minFretted < 5 && span > 4) return false;
  return true;
}

function evaluateVoicing(notes: readonly FrettedNote[]): VoicingCandidate {
  let frettedSum = 0;
  let frettedCount = 0;
  let minFretted = Number.POSITIVE_INFINITY;
  let maxFretted = Number.NEGATIVE_INFINITY;
  let openCount = 0;
  let minString = Number.POSITIVE_INFINITY;
  let maxString = Number.NEGATIVE_INFINITY;
  let stringSum = 0;

  const usedStrings = new Set<number>();

  for (const n of notes) {
    usedStrings.add(n.stringIndex);
    stringSum += n.stringIndex;
    if (n.stringIndex < minString) minString = n.stringIndex;
    if (n.stringIndex > maxString) maxString = n.stringIndex;
    if (n.fret === 0) {
      openCount += 1;
    } else {
      frettedCount += 1;
      frettedSum += n.fret;
      if (n.fret < minFretted) minFretted = n.fret;
      if (n.fret > maxFretted) maxFretted = n.fret;
    }
  }

  const meanFret = frettedCount > 0 ? frettedSum / frettedCount : 0;
  const frettedSpan = frettedCount > 1 ? maxFretted - minFretted : 0;

  let internalMutedGaps = 0;
  if (notes.length > 1) {
    for (let s = minString + 1; s < maxString; s++) {
      if (!usedStrings.has(s)) internalMutedGaps += 1;
    }
  }

  const staticCost =
    0.15 * meanFret +
    1.8 * Math.max(0, frettedSpan - 3) +
    (meanFret <= 5 ? -0.35 * openCount : 0) +
    0.4 * internalMutedGaps;

  return {
    notes: [...notes].sort((a, b) => a.stringIndex - b.stringIndex),
    staticCost,
    ownAnchorFret: frettedCount > 0 ? meanFret : null,
    avgString: notes.length > 0 ? stringSum / notes.length : 0,
    frettedSpan,
  };
}

function enumerateVoicings(
  events: readonly QuantizedNoteEvent[],
  tuningMidi: readonly number[],
  capo: number,
  effectiveMaxFret: number,
  beamWidth: number,
  enforceStretchLimit: boolean,
): VoicingCandidate[] {
  const numStrings = tuningMidi.length;
  const perNoteChoices: Array<Array<{ stringIndex: number; fret: number }>> = [];

  for (const ev of events) {
    const choices: Array<{ stringIndex: number; fret: number }> = [];
    for (let s = 0; s < numStrings; s++) {
      const fret = ev.midi - (tuningMidi[s] + capo);
      if (fret >= 0 && fret <= effectiveMaxFret) {
        choices.push({ stringIndex: s, fret });
      }
    }
    if (choices.length === 0) {
      let bestS = 0;
      let bestFret = 0;
      let bestErr = Number.POSITIVE_INFINITY;
      for (let s = 0; s < numStrings; s++) {
        const rawFret = ev.midi - (tuningMidi[s] + capo);
        const clamped = Math.max(0, Math.min(effectiveMaxFret, rawFret));
        const err = Math.abs(rawFret - clamped);
        if (err < bestErr) {
          bestErr = err;
          bestS = s;
          bestFret = clamped;
        }
      }
      choices.push({ stringIndex: bestS, fret: bestFret });
    }
    perNoteChoices.push(choices);
  }

  const order = events
    .map((ev, idx) => ({ ev, idx, count: perNoteChoices[idx].length }))
    .sort((a, b) => a.count - b.count);

  const usedStrings = new Array<boolean>(numStrings).fill(false);
  const current: FrettedNote[] = [];
  const results: VoicingCandidate[] = [];
  const maxRawCandidates = 512;

  const backtrack = (pos: number) => {
    if (results.length >= maxRawCandidates) return;
    if (pos === order.length) {
      if (!enforceStretchLimit || isPlayableFretting(current)) {
        results.push(evaluateVoicing(current));
      }
      return;
    }

    const { ev, idx } = order[pos];
    for (const choice of perNoteChoices[idx]) {
      if (usedStrings[choice.stringIndex]) continue;
      usedStrings[choice.stringIndex] = true;
      const fn: FrettedNote = {
        stringIndex: choice.stringIndex,
        alphaString: choice.stringIndex + 1,
        fret: choice.fret,
        midi: ev.midi,
      };
      if (ev.bendQuarterTones !== undefined) {
        fn.bendQuarterTones = ev.bendQuarterTones;
        fn.bendRelease = ev.bendRelease;
      }
      if (ev.vibrato) {
        fn.vibrato = true;
      }
      current.push(fn);

      if (!enforceStretchLimit || isPlayableFretting(current)) {
        backtrack(pos + 1);
      }

      current.pop();
      usedStrings[choice.stringIndex] = false;
    }
  };

  backtrack(0);

  if (results.length === 0 && enforceStretchLimit) {
    return enumerateVoicings(events, tuningMidi, capo, effectiveMaxFret, beamWidth, false);
  }

  results.sort((a, b) => a.staticCost - b.staticCost);
  return results.slice(0, beamWidth);
}

function transitionCost(
  prev: VoicingCandidate,
  prevAnchor: number,
  curr: VoicingCandidate,
  currAnchor: number,
  gapSixteenths: number,
): number {
  const jump = Math.abs(currAnchor - prevAnchor);
  let cost = 1.1 * jump;
  if (jump > 4 && gapSixteenths < 2) {
    cost += 2.5;
  }

  for (const cn of curr.notes) {
    if (prev.notes.some((pn) => pn.midi === cn.midi && pn.stringIndex === cn.stringIndex)) {
      cost -= 0.8;
    }
  }

  const stringJump = Math.abs(curr.avgString - prev.avgString);
  cost += 0.25 * Math.max(0, stringJump - 1);

  return cost;
}

function computeAnchorFromNotes(notes: readonly FrettedNote[], fallback: number): number {
  let sum = 0;
  let count = 0;
  for (const n of notes) {
    if (n.fret > 0) {
      sum += n.fret;
      count += 1;
    }
  }
  return count > 0 ? Math.round((sum / count) * 100) / 100 : fallback;
}

function deduplicateSourceEvents(
  slice: QuantizedNoteSlice,
  numStrings: number,
): QuantizedNoteEvent[] {
  const seenMidi = new Map<number, QuantizedNoteEvent>();
  for (const n of slice.notes) {
    const prev = seenMidi.get(n.midi);
    if (!prev || n.amplitude > prev.amplitude) {
      seenMidi.set(n.midi, n);
    }
  }
  let events = Array.from(seenMidi.values());
  if (events.length > numStrings) {
    events.sort((a, b) => b.amplitude - a.amplitude || b.midi - a.midi);
    events = events.slice(0, numStrings);
  }
  return events;
}

/**
 * Polyphonic Viterbi / Beam-Search DAG solver (`O(T * K^2)`, `K = 24`) producing
 * physically playable guitar voicings with smooth hand-position tracking.
 */
export class ViterbiFingeringSolver implements TabFingeringSolver {
  readonly name = 'viterbi';
  private readonly beamWidth: number;

  constructor(beamWidth = DEFAULT_BEAM_WIDTH) {
    this.beamWidth = Math.max(1, beamWidth);
  }

  solve(
    slices: QuantizedNoteSlice[],
    config: { tuningMidi: number[]; capo: number; maxFret?: number; initialAnchorFret?: number },
  ): FrettedSlice[] {
    if (slices.length === 0) return [];

    const tuningMidi = config.tuningMidi;
    const capo = Math.max(0, Math.min(12, Math.round(config.capo)));
    const maxFret = config.maxFret ?? DEFAULT_MAX_FRET;
    const effectiveMaxFret = Math.max(0, maxFret - capo);
    const numStrings = tuningMidi.length;

    const activeIndices: number[] = [];
    const sliceCandidates: VoicingCandidate[][] = [];
    const sliceGaps: number[] = [];

    let cumulativeSixteenths = 0;
    let lastActiveTime = 0;

    for (let i = 0; i < slices.length; i++) {
      const s = slices[i];
      if (!s.isRest && s.notes.length > 0) {
        const events = deduplicateSourceEvents(s, numStrings);
        const cands = enumerateVoicings(
          events,
          tuningMidi,
          capo,
          effectiveMaxFret,
          this.beamWidth,
          true,
        );
        if (cands.length > 0) {
          activeIndices.push(i);
          sliceCandidates.push(cands);
          sliceGaps.push(activeIndices.length === 1 ? 4 : Math.max(1, cumulativeSixteenths - lastActiveTime));
          lastActiveTime = cumulativeSixteenths;
        }
      }
      cumulativeSixteenths += s.durationSixteenths;
    }

    const chosenBySlice = new Map<number, { notes: FrettedNote[]; anchorFret: number }>();

    if (activeIndices.length > 0) {
      const T = activeIndices.length;
      const dpCosts: number[][] = [];
      const dpPrev: number[][] = [];
      const dpAnchors: number[][] = [];

      const seedAnchor = config.initialAnchorFret;
      const firstCands = sliceCandidates[0];
      dpCosts.push(
        firstCands.map((c) => {
          if (seedAnchor === undefined) return c.staticCost;
          const currAnchor = c.ownAnchorFret ?? seedAnchor;
          return c.staticCost + 1.1 * Math.abs(currAnchor - seedAnchor);
        }),
      );
      dpPrev.push(firstCands.map(() => -1));
      dpAnchors.push(firstCands.map((c) => c.ownAnchorFret ?? seedAnchor ?? 0));

      for (let t = 1; t < T; t++) {
        const prevCands = sliceCandidates[t - 1];
        const currCands = sliceCandidates[t];
        const gap = sliceGaps[t];
        const costs = new Array<number>(currCands.length).fill(Number.POSITIVE_INFINITY);
        const back = new Array<number>(currCands.length).fill(0);
        const anchors = new Array<number>(currCands.length).fill(0);

        for (let j = 0; j < currCands.length; j++) {
          const curr = currCands[j];
          let bestTotal = Number.POSITIVE_INFINITY;
          let bestPrevIdx = 0;
          let bestAnchor = curr.ownAnchorFret ?? 0;

          for (let k = 0; k < prevCands.length; k++) {
            const prevAnchor = dpAnchors[t - 1][k];
            const currAnchor = curr.ownAnchorFret ?? prevAnchor;
            const total =
              dpCosts[t - 1][k] +
              transitionCost(prevCands[k], prevAnchor, curr, currAnchor, gap) +
              curr.staticCost;
            if (total < bestTotal) {
              bestTotal = total;
              bestPrevIdx = k;
              bestAnchor = currAnchor;
            }
          }

          costs[j] = bestTotal;
          back[j] = bestPrevIdx;
          anchors[j] = bestAnchor;
        }

        dpCosts.push(costs);
        dpPrev.push(back);
        dpAnchors.push(anchors);
      }

      let bestLastIdx = 0;
      const lastCosts = dpCosts[T - 1];
      for (let j = 1; j < lastCosts.length; j++) {
        if (lastCosts[j] < lastCosts[bestLastIdx]) bestLastIdx = j;
      }

      const path = new Array<number>(T);
      let cursor = bestLastIdx;
      for (let t = T - 1; t >= 0; t--) {
        path[t] = cursor;
        cursor = dpPrev[t][cursor];
      }

      for (let t = 0; t < T; t++) {
        const chosenIdx = path[t];
        chosenBySlice.set(activeIndices[t], {
          notes: sliceCandidates[t][chosenIdx].notes,
          anchorFret: Math.round(dpAnchors[t][chosenIdx] * 100) / 100,
        });
      }
    }

    let carriedAnchor = config.initialAnchorFret ?? 0;
    return slices.map((s, idx): FrettedSlice => {
      const assigned = chosenBySlice.get(idx);
      if (assigned) {
        carriedAnchor = assigned.anchorFret;
        return {
          barIndex: s.barIndex,
          offsetInBarSixteenths: s.offsetInBarSixteenths,
          durationSixteenths: s.durationSixteenths,
          durationDenom: s.durationDenom,
          dotted: s.dotted,
          isRest: false,
          notes: assigned.notes,
          anchorFret: carriedAnchor,
          timeSignature: s.timeSignature,
          barBpm: s.barBpm,
          barSixteenths: s.barSixteenths,
        };
      }
      return {
        barIndex: s.barIndex,
        offsetInBarSixteenths: s.offsetInBarSixteenths,
        durationSixteenths: s.durationSixteenths,
        durationDenom: s.durationDenom,
        dotted: s.dotted,
        isRest: true,
        notes: [],
        anchorFret: carriedAnchor,
        timeSignature: s.timeSignature,
        barBpm: s.barBpm,
        barSixteenths: s.barSixteenths,
      };
    });
  }
}

export interface FingeringRepairResult {
  slices: FrettedSlice[];
  repairedCount: number;
  totalActiveSlices: number;
}

function isCandidateSliceValid(
  candidate: FrettedSlice | undefined,
  source: QuantizedNoteSlice,
  tuningMidi: readonly number[],
  capo: number,
  effectiveMaxFret: number,
): boolean {
  if (source.isRest || source.notes.length === 0) {
    return true;
  }
  if (!candidate || candidate.isRest || candidate.notes.length === 0) {
    return false;
  }

  const expected = deduplicateSourceEvents(source, tuningMidi.length)
    .map((n) => n.midi)
    .sort((a, b) => a - b);
  if (candidate.notes.length !== expected.length) return false;

  const usedStrings = new Set<number>();
  const actualMidis: number[] = [];

  for (const n of candidate.notes) {
    if (n.stringIndex < 0 || n.stringIndex >= tuningMidi.length) return false;
    if (usedStrings.has(n.stringIndex)) return false;
    usedStrings.add(n.stringIndex);

    if (!Number.isInteger(n.fret) || n.fret < 0 || n.fret > effectiveMaxFret) return false;

    const soundedMidi = tuningMidi[n.stringIndex] + capo + n.fret;
    if (soundedMidi !== n.midi) return false;
    actualMidis.push(soundedMidi);
  }

  actualMidis.sort((a, b) => a - b);
  for (let i = 0; i < expected.length; i++) {
    if (actualMidis[i] !== expected[i]) return false;
  }

  return isPlayableFretting(candidate.notes);
}

/**
 * Mandatory deterministic physical-playability guardrail for neural guitar
 * fingering solvers. Verifies every non-rest slice for:
 * 1. Exact pitch conservation (`tuningMidi[s] + capo + fret === midi`)
 * 2. Distinct strings (zero collisions)
 * 3. Valid fret bounds (`0 <= fret <= maxFret - capo`)
 * 4. Playable hand stretch (`<= 5` frets, or `<= 4` below fret 5)
 *
 * Any invalid slice run is automatically repaired by `ViterbiFingeringSolver`
 * anchored to the nearest valid neighboring slice.
 */
export function validateAndRepairFingering(
  candidateSlices: readonly FrettedSlice[],
  sourceSlices: readonly QuantizedNoteSlice[],
  config: { tuningMidi: number[]; capo: number; maxFret?: number },
): FingeringRepairResult {
  const tuningMidi = config.tuningMidi;
  const capo = Math.max(0, Math.min(12, Math.round(config.capo)));
  const maxFret = config.maxFret ?? DEFAULT_MAX_FRET;
  const effectiveMaxFret = Math.max(0, maxFret - capo);
  const repairSolver = new ViterbiFingeringSolver(DEFAULT_BEAM_WIDTH);

  const validFlags = sourceSlices.map((src, i) =>
    isCandidateSliceValid(candidateSlices[i], src, tuningMidi, capo, effectiveMaxFret),
  );

  const output: FrettedSlice[] = new Array(sourceSlices.length);
  let totalActiveSlices = 0;
  let repairedCount = 0;

  let i = 0;
  let lastValidAnchor = 0;

  while (i < sourceSlices.length) {
    const src = sourceSlices[i];
    if (!src.isRest && src.notes.length > 0) totalActiveSlices += 1;

    if (validFlags[i]) {
      const cand = candidateSlices[i];
      const normalized: FrettedSlice =
        src.isRest || src.notes.length === 0
          ? {
              barIndex: src.barIndex,
              offsetInBarSixteenths: src.offsetInBarSixteenths,
              durationSixteenths: src.durationSixteenths,
              durationDenom: src.durationDenom,
              dotted: src.dotted,
              isRest: true,
              notes: [],
              anchorFret: lastValidAnchor,
              timeSignature: src.timeSignature,
              barBpm: src.barBpm,
              barSixteenths: src.barSixteenths,
            }
          : {
              ...cand,
              barIndex: src.barIndex,
              offsetInBarSixteenths: src.offsetInBarSixteenths,
              durationSixteenths: src.durationSixteenths,
              durationDenom: src.durationDenom,
              dotted: src.dotted,
              isRest: false,
              notes: [...cand.notes]
                .sort((a, b) => a.stringIndex - b.stringIndex)
                .map((n) => ({ ...n, alphaString: n.stringIndex + 1 })),
              anchorFret: computeAnchorFromNotes(cand.notes, lastValidAnchor),
              timeSignature: src.timeSignature,
              barBpm: src.barBpm,
              barSixteenths: src.barSixteenths,
            };
      lastValidAnchor = normalized.anchorFret;
      output[i] = normalized;
      i += 1;
      continue;
    }

    // Collect contiguous invalid run and repair via Viterbi anchored to neighbor
    const runStart = i;
    while (i < sourceSlices.length && !validFlags[i]) {
      if (i > runStart && !sourceSlices[i].isRest && sourceSlices[i].notes.length > 0) {
        totalActiveSlices += 1;
      }
      i += 1;
    }
    const runEnd = i;
    // Anchor repaired run to nearest valid predecessor, or look ahead to successor when starting at 0.
    let anchorHint: number | undefined = runStart > 0 ? lastValidAnchor : undefined;
    if (anchorHint === undefined) {
      for (let probe = runEnd; probe < sourceSlices.length; probe++) {
        if (validFlags[probe] && !sourceSlices[probe].isRest && sourceSlices[probe].notes.length > 0) {
          anchorHint = computeAnchorFromNotes(candidateSlices[probe].notes, 0);
          break;
        }
      }
    }
    const repairedRun = repairSolver.solve(sourceSlices.slice(runStart, runEnd), {
      tuningMidi,
      capo,
      maxFret,
      initialAnchorFret: anchorHint,
    });

    for (let k = 0; k < repairedRun.length; k++) {
      output[runStart + k] = repairedRun[k];
      if (!sourceSlices[runStart + k].isRest && sourceSlices[runStart + k].notes.length > 0) {
        repairedCount += 1;
      }
      lastValidAnchor = repairedRun[k].anchorFret;
    }
  }

  return { slices: output, repairedCount, totalActiveSlices };
}

export interface FrettingModelRunner {
  runWindow(inputTokenIds: number[], maxNewTokens: number): Promise<number[]>;
}

/**
 * Neural `Fretting-Transformer` (`mylonasc/open-fret-tab` compatible 3+3 T5-Tiny)
 * solver implementing `TabFingeringSolver`, running in 4-bar overlapping windows
 * and ALWAYS guarded by `validateAndRepairFingering()` for 100% playable output.
 */
export class FrettingTransformerSolver implements TabFingeringSolver {
  readonly name = 'fretting-transformer';
  lastRepairStats: { repairedCount: number; totalActiveSlices: number } | null = null;

  constructor(
    private readonly runner: FrettingModelRunner,
    private readonly tokenizer: OpenFretTokenizer,
    private readonly windowBars = 4,
  ) {}

  async solve(
    slices: QuantizedNoteSlice[],
    config: { tuningMidi: number[]; capo: number; maxFret?: number },
  ): Promise<FrettedSlice[]> {
    if (slices.length === 0) return [];

    const maxBar = slices.reduce((acc, s) => Math.max(acc, s.barIndex), 0);
    const numStrings = config.tuningMidi.length;
    const capo = Math.max(0, Math.min(12, Math.round(config.capo)));
    const predicted: FrettedSlice[] = new Array(slices.length);

    const stepBars = Math.max(1, this.windowBars - 1); // 1-bar context overlap
    for (let startBar = 0; startBar <= maxBar; startBar += stepBars) {
      const endBar = Math.min(maxBar, startBar + this.windowBars - 1);
      const winIndices: number[] = [];
      for (let i = 0; i < slices.length; i++) {
        if (slices[i].barIndex >= startBar && slices[i].barIndex <= endBar) {
          winIndices.push(i);
        }
      }
      if (winIndices.length === 0) continue;

      const winSlices = winIndices.map((idx) => slices[idx]);
      const inputIds = this.tokenizer.encodeWindowToTokenIds(winSlices, config.tuningMidi, capo);
      const maxNewTokens = Math.min(512, Math.max(32, winSlices.reduce((acc, s) => acc + s.notes.length + 2, 16)));

      const outIds = await this.runner.runWindow(inputIds, maxNewTokens);
      const groups = this.tokenizer.decodeTabTokensToGroups(outIds, numStrings);

      let attackCursor = 0;
      for (let w = 0; w < winIndices.length; w++) {
        const globalIdx = winIndices[w];
        const src = slices[globalIdx];
        if (src.isRest || src.notes.length === 0) {
          predicted[globalIdx] = {
            barIndex: src.barIndex,
            offsetInBarSixteenths: src.offsetInBarSixteenths,
            durationSixteenths: src.durationSixteenths,
            durationDenom: src.durationDenom,
            dotted: src.dotted,
            isRest: true,
            notes: [],
            anchorFret: 0,
            timeSignature: src.timeSignature,
            barBpm: src.barBpm,
            barSixteenths: src.barSixteenths,
          };
          continue;
        }

        const slotGroup = groups[attackCursor] ?? [];
        attackCursor += 1;

        // Only overwrite non-overlap core or empty slots
        if (predicted[globalIdx] && src.barIndex === startBar && startBar > 0) {
          continue;
        }

        const notes: FrettedNote[] = slotGroup.map((slot, nIdx) => {
          const ev = src.notes[nIdx];
          const soundedMidi =
            slot.stringIndex >= 0 && slot.stringIndex < numStrings
              ? config.tuningMidi[slot.stringIndex] + capo + slot.fret
              : ev?.midi ?? 0;
          const fn: FrettedNote = {
            stringIndex: slot.stringIndex,
            alphaString: slot.stringIndex + 1,
            fret: slot.fret,
            midi: soundedMidi,
          };
          if (ev?.bendQuarterTones !== undefined) {
            fn.bendQuarterTones = ev.bendQuarterTones;
            fn.bendRelease = ev.bendRelease;
          }
          if (ev?.vibrato) {
            fn.vibrato = true;
          }
          return fn;
        });

        predicted[globalIdx] = {
          barIndex: src.barIndex,
          offsetInBarSixteenths: src.offsetInBarSixteenths,
          durationSixteenths: src.durationSixteenths,
          durationDenom: src.durationDenom,
          dotted: src.dotted,
          isRest: false,
          notes,
          anchorFret: computeAnchorFromNotes(notes, 0),
          timeSignature: src.timeSignature,
          barBpm: src.barBpm,
          barSixteenths: src.barSixteenths,
        };
      }
    }

    const repaired = validateAndRepairFingering(predicted, slices, config);
    this.lastRepairStats = {
      repairedCount: repaired.repairedCount,
      totalActiveSlices: repaired.totalActiveSlices,
    };
    return repaired.slices;
  }
}
