import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import {
  FrettingTransformerSolver,
  OpenFretTokenizer,
  ViterbiFingeringSolver,
  buildTempoGrid,
  computeSharedBarShiftSixteenths,
  decodeBeatThisLogits,
  emitMultiTrackAlphaTex,
  enrichNotesWithBends,
  frettedBarsToAsciiTab,
  getMuScriptorInstrumentGroupsForMode,
  getTuningPreset,
  groupMuScriptorNotes,
  mergeNotesForBeatTracking,
  quantizeDrumNotesToSlices,
  quantizeNotesToSlices,
  type GroupedInstrumentTrack,
  type MuScriptorInstrumentTrackId,
  type MuScriptorMode,
  type MuScriptorRawNote,
  type MultiTrackAlphaTexTrack,
  type NeuralBeatData,
  type PitchContourData,
  type SupportedTimeSignature,
  type TempoGrid,
  type TuningPresetId,
} from '@vgtab/shared';
import {
  addMuscriptorProgressListener,
  cancelNativeMuscriptorTranscription,
  extractPitchContourNative,
  getDeviceInfo,
  isNativeMuscriptorAvailable,
  runFrettingWindowNative,
  trackBeatsNative,
  transcribeAudioNative,
  type MuscriptorBackendLabel,
  type MuscriptorDeviceInfo,
  type MuscriptorProgressEvent,
} from '../../modules/vgtab-muscriptor';
import {
  getActiveMuScriptorModelInfo,
  getBeatPackLocalPaths,
  getBendModelLocalUri,
  getFrettingPackPaths,
  type MuScriptorTier,
} from './modelManager';
import {
  TRANSCRIBE_CHECKPOINT_VERSION,
  clearTranscribeCheckpoint,
  isCheckpointCompatible,
  mergeResumedNotes,
  saveTranscribeCheckpoint,
  type TranscribeResumeCheckpoint,
} from './transcribeCheckpoint';
import { getWebTranscriptionUnavailableMessage } from './transcribeWeb';

export type TranscriptionProgress = MuscriptorProgressEvent;
export type ReviewTrackFilter = 'all' | 'guitar' | 'bass';
export type BeatGridMode = 'neural' | 'fixed';
export type FingeringMode = 'neural' | 'viterbi';

export interface StartMuScriptorInput {
  mode: MuScriptorMode;
  tuningPresetId: TuningPresetId;
  uri: string;
  audioName?: string;
  startSec?: number;
  endSec?: number;
  enableBendEnrichment?: boolean;
  enableNeuralBeats?: boolean;
  resumeCheckpoint?: TranscribeResumeCheckpoint | null;
  preferCpu?: boolean;
  onProgress?: (event: TranscriptionProgress) => void;
}

export interface MuScriptorAnalysisOutput {
  rawNotes: MuScriptorRawNote[];
  pitchContour: PitchContourData | null;
  neuralBeats: NeuralBeatData | null;
  durationSec: number;
  modelTier: MuScriptorTier;
  backendUsed: MuscriptorBackendLabel;
  deviceName: string;
  elapsedMs: number;
  mode: MuScriptorMode;
  resumed: boolean;
}

export interface AnalysisHandle {
  promise: Promise<MuScriptorAnalysisOutput>;
  cancel: () => void;
}

export interface SolveMuScriptorParams {
  title: string;
  tuningPresetId: TuningPresetId;
  capo: number;
  bpmOverride?: number;
  timeSignature: SupportedTimeSignature;
  trackFilter: ReviewTrackFilter;
  pitchContour?: PitchContourData | null;
  enableBends?: boolean;
  beatGridMode?: BeatGridMode;
  fingeringMode?: FingeringMode;
  neuralBeats?: NeuralBeatData | null;
}

export interface SolvedMuScriptorTranscription {
  alphaTex: string;
  asciiTab: string;
  tempoGrid: TempoGrid;
  tracks: GroupedInstrumentTrack[];
  activeTrackCounts: Record<MuScriptorInstrumentTrackId, number>;
  isMultiTrack: boolean;
  noteCount: number;
  bendCount: number;
  vibratoCount: number;
  barCount: number;
  solveMs: number;
  tuningLabel: string;
  beatGridSource: 'neural' | 'autocorrelation';
  meterSequence: SupportedTimeSignature[];
  bpmRange: [number, number];
  fingeringEngineUsed: 'neural' | 'viterbi';
  repairedSlicesCount: number;
}

function computeBpmRange(grid: TempoGrid): [number, number] {
  if (!grid.bars || grid.bars.length === 0) return [grid.bpm, grid.bpm];
  let lo = grid.bars[0].bpm;
  let hi = grid.bars[0].bpm;
  for (const b of grid.bars) {
    if (b.bpm < lo) lo = b.bpm;
    if (b.bpm > hi) hi = b.bpm;
  }
  return [lo, hi];
}

const defaultViterbiSolver = new ViterbiFingeringSolver(24);
const DEFAULT_BASS_TUNING = getTuningPreset('bass_4');

export function isOfflineTranscriptionSupported(): boolean {
  return Platform.OS !== 'web' && isNativeMuscriptorAvailable;
}

export function getMuscriptorDeviceInfo(): MuscriptorDeviceInfo {
  return getDeviceInfo();
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/**
 * Starts native `DamRsn/muscriptor.cpp` transcription with per-chunk resumable
 * checkpointing, explicitly destroys `msl::Transcriber`, and then optionally
 * runs Spotify Basic Pitch `nmp.onnx` (CPU FP32, contour tensor only).
 */
export function startMuScriptorAnalysis(input: StartMuScriptorInput): AnalysisHandle {
  if (Platform.OS === 'web' || !isNativeMuscriptorAvailable) {
    return {
      promise: Promise.reject(new Error(getWebTranscriptionUnavailableMessage())),
      cancel: () => undefined,
    };
  }

  let cancelled = false;
  let subscription: { remove: () => void } | null = null;

  const promise = (async (): Promise<MuScriptorAnalysisOutput> => {
    const modelInfo = await getActiveMuScriptorModelInfo();
    if (!modelInfo) {
      throw new Error(
        'No MuScriptor model is installed yet. Download Medium (590 MiB) or Small (200 MiB) first.',
      );
    }

    const startSec = input.startSec ?? 0;
    const endSec = input.endSec;
    const groups = getMuScriptorInstrumentGroupsForMode(input.mode, input.tuningPresetId);

    const resumeCp = input.resumeCheckpoint ?? null;
    const canResume = isCheckpointCompatible(resumeCp, {
      audioUri: input.uri,
      startSec,
      endSec,
      modelTier: modelInfo.tier,
      mode: input.mode,
      tuningPresetId: input.tuningPresetId,
    });
    const priorNotes: MuScriptorRawNote[] = canResume && resumeCp
      ? [...resumeCp.accumulatedNotes]
      : [];
    let accumulatedNotes: MuScriptorRawNote[] = [...priorNotes];
    let latestResumePoint = canResume && resumeCp ? resumeCp.resumePoint : '';
    let persistQueue = Promise.resolve();

    subscription = addMuscriptorProgressListener((ev) => {
      if (cancelled) return;
      input.onProgress?.(ev);

      if (ev.stage === 'transcribing') {
        if (ev.chunkNewNotes && ev.chunkNewNotes.length > 0) {
          accumulatedNotes = mergeResumedNotes(accumulatedNotes, ev.chunkNewNotes);
        }
        if (ev.resumePoint && ev.resumePoint.length > 0) {
          latestResumePoint = ev.resumePoint;
          const snapshot: TranscribeResumeCheckpoint = {
            version: TRANSCRIBE_CHECKPOINT_VERSION,
            audioUri: input.uri,
            audioName: input.audioName ?? 'Audio Clip',
            startSec,
            endSec,
            modelTier: modelInfo.tier,
            mode: input.mode,
            tuningPresetId: input.tuningPresetId,
            instrumentGroups: groups,
            resumePoint: latestResumePoint,
            finalizedThroughSec: ev.finalizedThroughSec ?? 0,
            progress: ev.progress,
            chunkIndex: ev.chunkIndex ?? 0,
            chunkCount: ev.chunkCount ?? 0,
            accumulatedNotes: [...accumulatedNotes],
            updatedAt: Date.now(),
          };
          persistQueue = persistQueue.then(() => saveTranscribeCheckpoint(snapshot));
        }
      }
    });

    input.onProgress?.({
      stage: 'decoding',
      progress: 0.02,
      message: canResume ? 'Preparing audio for resume…' : 'Preparing audio…',
    });

    const result = await transcribeAudioNative(input.uri, {
      modelPath: modelInfo.uri,
      startSec,
      endSec,
      instrumentGroups: groups,
      preludeForcing: true,
      leadIn: true,
      silenceGate: true,
      preferCpu: input.preferCpu ?? false,
      resumeFrom: canResume && resumeCp ? resumeCp.resumePoint : '',
    });

    await persistQueue;
    const rawNotes = canResume
      ? mergeResumedNotes(priorNotes, result.notes)
      : result.notes;

    // Clear checkpoint once MuScriptor completes cleanly.
    await clearTranscribeCheckpoint();

    // Stage 2 (optional): run Basic Pitch nmp.onnx (CPU FP32, contour-only) AFTER
    // msl::Transcriber has been destroyed and RAM returned to the OS.
    let pitchContour: PitchContourData | null = null;
    if (input.enableBendEnrichment && !cancelled) {
      const bendUri = await getBendModelLocalUri();
      if (bendUri) {
        input.onProgress?.({
          stage: 'contour',
          progress: 0.92,
          message: 'Detecting guitar bends & vibrato (CPU FP32)…',
        });
        try {
          const contourRes = await extractPitchContourNative(input.uri, {
            modelPath: bendUri,
            startSec,
            endSec,
          });
          pitchContour = {
            contour: contourRes.contour,
            numFrames: contourRes.numFrames,
            durationSec: contourRes.durationSec,
          };
        } catch {
          // Non-fatal: MuScriptor transcription itself succeeded cleanly.
          pitchContour = null;
        }
      }
    }

    // Stage 2B (optional): run Beat This! Small neural beat/downbeat tracker when installed.
    let neuralBeats: NeuralBeatData | null = null;
    if (input.enableNeuralBeats !== false && !cancelled) {
      const beatPaths = await getBeatPackLocalPaths();
      if (beatPaths) {
        input.onProgress?.({
          stage: 'beats',
          progress: 0.96,
          message: 'Tracking beats & odd meters (Beat This! Small)…',
        });
        try {
          const beatRes = await trackBeatsNative(input.uri, {
            beatModelPath: beatPaths.beatModelUri,
            logmelModelPath: beatPaths.logmelModelUri,
            startSec,
            endSec,
          });
          neuralBeats = decodeBeatThisLogits(
            beatRes.beatLogits,
            beatRes.downbeatLogits,
            beatRes.fps,
          );
        } catch {
          neuralBeats = null;
        }
      }
    }

    return {
      rawNotes,
      pitchContour,
      neuralBeats,
      durationSec: result.durationSec,
      modelTier: modelInfo.tier,
      backendUsed: result.backendUsed,
      deviceName: result.deviceName,
      elapsedMs: result.elapsedMs,
      mode: input.mode,
      resumed: canResume,
    };
  })().finally(() => {
    subscription?.remove();
    subscription = null;
  });

  return {
    promise,
    cancel: () => {
      cancelled = true;
      subscription?.remove();
      subscription = null;
      void cancelNativeMuscriptorTranscription();
    },
  };
}

/**
 * Pure-TS Stage 3 solver: runs synchronously in `< 50 ms` on cached
 * `MuScriptorRawNote[]` + optional `PitchContourData` so toggling Bends/Vibrato,
 * Tuning, Capo, BPM, Meter, Track Filter, or Output Format updates instantly.
 */
export function solveMuScriptorTranscription(
  rawNotes: readonly MuScriptorRawNote[],
  params: SolveMuScriptorParams,
): SolvedMuScriptorTranscription {
  const t0 = nowMs();
  const preset = getTuningPreset(params.tuningPresetId);
  const capo = preset.id === 'bass_4' ? 0 : Math.max(0, Math.min(12, Math.round(params.capo)));

  const allTracks = groupMuScriptorNotes(rawNotes, {
    tuningMidi: preset.id === 'bass_4' ? undefined : preset.tuningMidi,
    capo,
    bassTuningMidi: DEFAULT_BASS_TUNING.tuningMidi,
    foldOtherIntoKeys: true,
    filterPlayableRange: true,
  });

  const activeTrackCounts: Record<MuScriptorInstrumentTrackId, number> = {
    guitar: 0,
    bass: 0,
    keys: 0,
    drums: 0,
    other: 0,
  };
  for (const t of allTracks) {
    activeTrackCounts[t.id] += t.notes.length;
  }

  let selectedTracks: GroupedInstrumentTrack[];
  if (params.trackFilter === 'guitar') {
    const g = allTracks.filter((t) => t.id === 'guitar');
    selectedTracks = g.length > 0 ? g : allTracks.slice(0, 1);
  } else if (params.trackFilter === 'bass') {
    const b = allTracks.filter((t) => t.id === 'bass');
    selectedTracks = b.length > 0 ? b : allTracks.slice(0, 1);
  } else {
    selectedTracks = allTracks;
  }

  // Enrich ONLY guitar/bass tracks with Basic Pitch contour bends & vibrato.
  const applyBends =
    Boolean(params.enableBends) &&
    params.pitchContour !== null &&
    params.pitchContour !== undefined &&
    params.pitchContour.numFrames > 0;

  let bendCount = 0;
  let vibratoCount = 0;
  const enrichedTracks: GroupedInstrumentTrack[] = selectedTracks.map((track) => {
    if (!applyBends || (track.id !== 'guitar' && track.id !== 'bass')) {
      return track;
    }
    const enrichedNotes = enrichNotesWithBends(
      track.notes,
      params.pitchContour!.contour,
      params.pitchContour!.numFrames,
    );
    for (const n of enrichedNotes) {
      if (n.bendQuarterTones && n.bendQuarterTones > 0) bendCount += 1;
      if (n.vibrato) vibratoCount += 1;
    }
    return { ...track, notes: enrichedNotes };
  });

  const beatNotes = mergeNotesForBeatTracking(enrichedTracks);
  const useNeuralBeats =
    (params.beatGridMode ?? 'neural') === 'neural' &&
    params.neuralBeats !== null &&
    params.neuralBeats !== undefined &&
    params.neuralBeats.beatTimesSec.length >= 2;
  const tempoGrid = buildTempoGrid(beatNotes, {
    bpmOverride: params.bpmOverride,
    timeSignature: params.timeSignature,
    neuralBeats: useNeuralBeats ? params.neuralBeats! : undefined,
  });
  const sharedBarShift = computeSharedBarShiftSixteenths(
    enrichedTracks.flatMap((t) => t.notes),
    tempoGrid,
  );

  let maxBarEnd = 1;
  for (const track of enrichedTracks) {
    const q = quantizeNotesToSlices(track.notes, tempoGrid, {
      barShiftSixteenths: sharedBarShift,
      maxPolyphony: track.isDrum ? 8 : track.id === 'bass' ? 4 : 6,
    });
    for (const s of q) {
      if (s.barIndex + 1 > maxBarEnd) maxBarEnd = s.barIndex + 1;
    }
  }

  const alphaTexTracks: MultiTrackAlphaTexTrack[] = [];
  let asciiPrimarySlices: ReturnType<ViterbiFingeringSolver['solve']> extends infer R
    ? R extends Promise<infer U>
      ? U
      : R
    : never = [];
  let asciiTuningMidi = preset.tuningMidi;
  let asciiTuningNames = preset.tuningNames;
  let asciiStringLabels = preset.stringLabels;
  let asciiCapo = capo;
  let asciiProgram = preset.defaultProgram;
  let pickedAsciiTrack = false;
  let totalNotes = 0;

  for (const track of enrichedTracks) {
    totalNotes += track.notes.length;

    if (track.id === 'drums') {
      const drumSlices = quantizeDrumNotesToSlices(track.notes, tempoGrid, {
        barShiftSixteenths: sharedBarShift,
        minBars: maxBarEnd,
      });
      alphaTexTracks.push({
        id: 'drums',
        name: track.name,
        shortName: track.shortName,
        program: 0,
        kind: 'drums',
        drumSlices,
      });
      continue;
    }

    if (track.id === 'guitar' || track.id === 'bass') {
      const isBass = track.id === 'bass';
      const usePreset = (isBass && preset.id === 'bass_4') || (!isBass && preset.id !== 'bass_4');
      const trackTuningMidi = usePreset
        ? preset.tuningMidi
        : isBass
          ? DEFAULT_BASS_TUNING.tuningMidi
          : getTuningPreset('standard').tuningMidi;
      const trackTuningNames = usePreset
        ? preset.tuningNames
        : isBass
          ? DEFAULT_BASS_TUNING.tuningNames
          : getTuningPreset('standard').tuningNames;
      const trackStringLabels = usePreset
        ? preset.stringLabels
        : isBass
          ? DEFAULT_BASS_TUNING.stringLabels
          : getTuningPreset('standard').stringLabels;
      const trackCapo = isBass ? 0 : capo;

      const quantized = quantizeNotesToSlices(track.notes, tempoGrid, {
        barShiftSixteenths: sharedBarShift,
        minBars: maxBarEnd,
        maxPolyphony: isBass ? 4 : 6,
      });
      const fretted = defaultViterbiSolver.solve(quantized, {
        tuningMidi: [...trackTuningMidi],
        capo: trackCapo,
      });
      const resolvedFretted = Array.isArray(fretted) ? fretted : [];

      alphaTexTracks.push({
        id: track.id,
        name: track.name,
        shortName: track.shortName,
        program: track.program || (isBass ? 33 : 25),
        kind: 'tab',
        tuningMidi: trackTuningMidi,
        tuningNames: trackTuningNames,
        capo: trackCapo,
        frettedSlices: resolvedFretted,
      });

      if (!pickedAsciiTrack || (!isBass && params.trackFilter !== 'bass')) {
        asciiPrimarySlices = resolvedFretted;
        asciiTuningMidi = trackTuningMidi;
        asciiTuningNames = trackTuningNames;
        asciiStringLabels = trackStringLabels;
        asciiCapo = trackCapo;
        asciiProgram = track.program || (isBass ? 33 : 25);
        pickedAsciiTrack = true;
      }
      continue;
    }

    const pitchedSlices = quantizeNotesToSlices(track.notes, tempoGrid, {
      barShiftSixteenths: sharedBarShift,
      minBars: maxBarEnd,
      maxPolyphony: 6,
    });
    alphaTexTracks.push({
      id: track.id,
      name: track.name,
      shortName: track.shortName,
      program: track.program || 0,
      kind: 'pitched',
      pitchedSlices,
    });
  }

  const isMultiTrack = alphaTexTracks.length > 1;
  const alphaTex = emitMultiTrackAlphaTex(alphaTexTracks, tempoGrid, {
    title: params.title,
  });

  const asciiTab = pickedAsciiTrack
    ? frettedBarsToAsciiTab(asciiPrimarySlices, tempoGrid, {
        title: params.title,
        tuningMidi: asciiTuningMidi,
        tuningNames: asciiTuningNames,
        stringLabels: asciiStringLabels,
        capo: asciiCapo,
        program: asciiProgram,
      })
    : frettedBarsToAsciiTab([], tempoGrid, {
        title: params.title,
        tuningMidi: preset.tuningMidi,
        tuningNames: preset.tuningNames,
        stringLabels: preset.stringLabels,
        capo,
        program: preset.defaultProgram,
      });

  return {
    alphaTex,
    asciiTab,
    tempoGrid,
    tracks: enrichedTracks,
    activeTrackCounts,
    isMultiTrack,
    noteCount: totalNotes,
    bendCount,
    vibratoCount,
    barCount: maxBarEnd,
    solveMs: Math.round((nowMs() - t0) * 100) / 100,
    tuningLabel: preset.tuningLabel,
    beatGridSource: tempoGrid.source === 'neural' ? 'neural' : 'autocorrelation',
    meterSequence: tempoGrid.meterSequence ?? [tempoGrid.timeSignature],
    bpmRange: computeBpmRange(tempoGrid),
    fingeringEngineUsed: 'viterbi',
    repairedSlicesCount: 0,
  };
}

/**
 * Async Stage 3 variant that executes the optional `Fretting-Transformer`
 * neural solver (guarded by mandatory `validateAndRepairFingering()`) when
 * `params.fingeringMode === 'neural'` and local ONNX files are imported.
 * Falls back cleanly to synchronous `ViterbiFingeringSolver` otherwise.
 */
export async function solveMuScriptorTranscriptionAsync(
  rawNotes: readonly MuScriptorRawNote[],
  params: SolveMuScriptorParams,
): Promise<SolvedMuScriptorTranscription> {
  const base = solveMuScriptorTranscription(rawNotes, params);
  if (params.fingeringMode !== 'neural' || Platform.OS === 'web') {
    return base;
  }

  const paths = await getFrettingPackPaths();
  if (!paths) return base;

  const t0 = nowMs();
  const tokRaw = await FileSystem.readAsStringAsync(paths.tokenizerUri, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  const tokenizer = new OpenFretTokenizer(JSON.parse(tokRaw));
  const neuralSolver = new FrettingTransformerSolver(
    {
      runWindow: (inputIds, maxNewTokens) =>
        runFrettingWindowNative(paths.encoderUri, paths.decoderUri, inputIds, maxNewTokens),
    },
    tokenizer,
  );

  const preset = getTuningPreset(params.tuningPresetId);
  const capo = preset.id === 'bass_4' ? 0 : Math.max(0, Math.min(12, Math.round(params.capo)));
  const sharedBarShift = computeSharedBarShiftSixteenths(
    base.tracks.flatMap((t) => t.notes),
    base.tempoGrid,
  );

  const alphaTexTracks: MultiTrackAlphaTexTrack[] = [];
  let asciiPrimarySlices: Awaited<ReturnType<FrettingTransformerSolver['solve']>> = [];
  let asciiTuningMidi = preset.tuningMidi;
  let asciiTuningNames = preset.tuningNames;
  let asciiStringLabels = preset.stringLabels;
  let asciiCapo = capo;
  let asciiProgram = preset.defaultProgram;
  let pickedAsciiTrack = false;
  let repairedSlicesCount = 0;

  for (const track of base.tracks) {
    if (track.id === 'drums') {
      alphaTexTracks.push({
        id: 'drums',
        name: track.name,
        shortName: track.shortName,
        program: 0,
        kind: 'drums',
        drumSlices: quantizeDrumNotesToSlices(track.notes, base.tempoGrid, {
          barShiftSixteenths: sharedBarShift,
          minBars: base.barCount,
        }),
      });
      continue;
    }

    if (track.id === 'guitar' || track.id === 'bass') {
      const isBass = track.id === 'bass';
      const usePreset = (isBass && preset.id === 'bass_4') || (!isBass && preset.id !== 'bass_4');
      const trackTuningMidi = usePreset
        ? preset.tuningMidi
        : isBass
          ? DEFAULT_BASS_TUNING.tuningMidi
          : getTuningPreset('standard').tuningMidi;
      const trackTuningNames = usePreset
        ? preset.tuningNames
        : isBass
          ? DEFAULT_BASS_TUNING.tuningNames
          : getTuningPreset('standard').tuningNames;
      const trackStringLabels = usePreset
        ? preset.stringLabels
        : isBass
          ? DEFAULT_BASS_TUNING.stringLabels
          : getTuningPreset('standard').stringLabels;
      const trackCapo = isBass ? 0 : capo;

      const quantized = quantizeNotesToSlices(track.notes, base.tempoGrid, {
        barShiftSixteenths: sharedBarShift,
        minBars: base.barCount,
        maxPolyphony: isBass ? 4 : 6,
      });
      const fretted = await neuralSolver.solve(quantized, {
        tuningMidi: [...trackTuningMidi],
        capo: trackCapo,
      });
      repairedSlicesCount += neuralSolver.lastRepairStats?.repairedCount ?? 0;

      alphaTexTracks.push({
        id: track.id,
        name: track.name,
        shortName: track.shortName,
        program: track.program || (isBass ? 33 : 25),
        kind: 'tab',
        tuningMidi: trackTuningMidi,
        tuningNames: trackTuningNames,
        capo: trackCapo,
        frettedSlices: fretted,
      });

      if (!pickedAsciiTrack || (!isBass && params.trackFilter !== 'bass')) {
        asciiPrimarySlices = fretted;
        asciiTuningMidi = trackTuningMidi;
        asciiTuningNames = trackTuningNames;
        asciiStringLabels = trackStringLabels;
        asciiCapo = trackCapo;
        asciiProgram = track.program || (isBass ? 33 : 25);
        pickedAsciiTrack = true;
      }
      continue;
    }

    alphaTexTracks.push({
      id: track.id,
      name: track.name,
      shortName: track.shortName,
      program: track.program || 0,
      kind: 'pitched',
      pitchedSlices: quantizeNotesToSlices(track.notes, base.tempoGrid, {
        barShiftSixteenths: sharedBarShift,
        minBars: base.barCount,
        maxPolyphony: 6,
      }),
    });
  }

  return {
    ...base,
    alphaTex: emitMultiTrackAlphaTex(alphaTexTracks, base.tempoGrid, { title: params.title }),
    asciiTab: pickedAsciiTrack
      ? frettedBarsToAsciiTab(asciiPrimarySlices, base.tempoGrid, {
          title: params.title,
          tuningMidi: asciiTuningMidi,
          tuningNames: asciiTuningNames,
          stringLabels: asciiStringLabels,
          capo: asciiCapo,
          program: asciiProgram,
        })
      : base.asciiTab,
    solveMs: Math.round((nowMs() - t0) * 100) / 100,
    fingeringEngineUsed: 'neural',
    repairedSlicesCount,
  };
}
