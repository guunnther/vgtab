import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  DIFFICULTY_ESTIMATOR_VERSION,
  TUNING_PRESETS,
  estimateAsciiDifficulty,
  formatTimeSec,
  type MuScriptorMode,
  type MuScriptorRawNote,
  type NeuralBeatData,
  type PitchContourData,
  type SupportedTimeSignature,
  type TuningPresetId,
  type UnifiedTab,
} from '@vgtab/shared';
import {
  HiddenSynthBridge,
  type HiddenSynthBridgeHandle,
} from '@/components/HiddenSynthBridge';
import { useLibrary } from '@/context/LibraryContext';
import {
  BASIC_PITCH_APACHE_NOTICE,
  BASIC_PITCH_CONTOUR_MODEL,
  INITIAL_BEND_MODEL_STATE,
  INITIAL_FRETTING_PACK_STATE,
  LOW_MEMORY_WARNING_MB,
  MUSCRIPTOR_CC_BY_NC_NOTICE,
  MUSCRIPTOR_MODELS,
  MUSCRIPTOR_TIER_ORDER,
  cancelMuScriptorDownload,
  createInitialModelPackState,
  downloadBendModel,
  downloadMuScriptorModel,
  formatBytesCompact,
  formatMuscriptorBackendLabel,
  getBendModelStatus,
  getFrettingPackStatus,
  getMuScriptorModelsSnapshot,
  isMuScriptorDownloadSupportedOnPlatform,
  setActiveMuScriptorModel,
  type FrettingPackState,
  type ModelPackState,
  type MuScriptorTier,
} from '@/lib/modelManager';
import {
  clearTranscribeCheckpoint,
  loadTranscribeCheckpoint,
  type TranscribeResumeCheckpoint,
} from '@/lib/transcribeCheckpoint';
import {
  getMuscriptorDeviceInfo,
  isOfflineTranscriptionSupported,
  solveMuScriptorTranscription,
  solveMuScriptorTranscriptionAsync,
  startMuScriptorAnalysis,
  type AnalysisHandle,
  type BeatGridMode,
  type FingeringMode,
  type ReviewTrackFilter,
  type SolvedMuScriptorTranscription,
} from '@/lib/transcribePipeline';
import { getWebTranscriptionUnavailableMessage } from '@/lib/transcribeWeb';
import { darkPalette, monoFontFamily } from '@/theme/tokens';

const MAX_AUDIO_FILE_BYTES = 100 * 1024 * 1024;
const MAX_CLIP_TRIM_SEC = 600;
const MAX_MIC_RECORD_SEC = 90;
const ALLOWED_MEDIA_EXTS = new Set(['mp3', 'm4a', 'wav', 'mp4', 'aac', 'ogg']);
const TIME_SIGNATURES: readonly SupportedTimeSignature[] = ['4/4', '3/4', '6/8'];

type OutputFormatChoice = 'tex' | 'ascii';
type ModalStage = 'setup' | 'analyzing' | 'review';
type InputSourceMode = 'file' | 'mic';

interface PickedMedia {
  uri: string;
  name: string;
  durationSec?: number;
}

interface TranscribeModalProps {
  visible: boolean;
  onClose: () => void;
  onSaved: (tabId: string) => void;
}

function hasSupportedExtension(name: string): boolean {
  const m = name.toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? ALLOWED_MEDIA_EXTS.has(m[1]) : false;
}

export function TranscribeModal({ visible, onClose, onSaved }: TranscribeModalProps) {
  const { importTab } = useLibrary();

  const [stage, setStage] = useState<ModalStage>('setup');
  const [sourceMode, setSourceMode] = useState<InputSourceMode>('file');
  const [mode, setMode] = useState<MuScriptorMode>('guitar_focus');
  const [pickedMedia, setPickedMedia] = useState<PickedMedia | null>(null);
  const [title, setTitle] = useState('');
  const [game, setGame] = useState('');
  const [tuningPresetId, setTuningPresetId] = useState<TuningPresetId>('standard');
  const [capo, setCapo] = useState(0);
  const [outputFormat, setOutputFormat] = useState<OutputFormatChoice>('tex');
  const [useFullClip, setUseFullClip] = useState(true);
  const [trimStartSec, setTrimStartSec] = useState(0);
  const [trimEndSec, setTrimEndSec] = useState(60);

  // Model download / active selection state
  const [modelsState, setModelsState] = useState<Record<MuScriptorTier, ModelPackState>>({
    medium: createInitialModelPackState('medium'),
    small: createInitialModelPackState('small'),
  });
  const [activeTier, setActiveTier] = useState<MuScriptorTier | null>(null);
  const [bendModelState, setBendModelState] = useState<ModelPackState>(INITIAL_BEND_MODEL_STATE);
  const [frettingPackState, setFrettingPackState] = useState<FrettingPackState>(
    INITIAL_FRETTING_PACK_STATE,
  );
  const [enableBends, setEnableBends] = useState(true);
  const [resumeCheckpoint, setResumeCheckpoint] = useState<TranscribeResumeCheckpoint | null>(null);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [showLicense, setShowLicense] = useState(false);

  // Progress state
  const [progress, setProgress] = useState(0);
  const [progressMsg, setProgressMsg] = useState('Preparing…');
  const [progressStage, setProgressStage] = useState<string>('decoding');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Review state (raw MuScriptor notes + contour + neural beats kept in memory for <50ms instant re-solve)
  const [rawNotes, setRawNotes] = useState<MuScriptorRawNote[] | null>(null);
  const [pitchContour, setPitchContour] = useState<PitchContourData | null>(null);
  const [neuralBeats, setNeuralBeats] = useState<NeuralBeatData | null>(null);
  const [beatGridMode, setBeatGridMode] = useState<BeatGridMode>('fixed');
  const [fingeringMode, setFingeringMode] = useState<FingeringMode>('viterbi');
  const [neuralSolved, setNeuralSolved] = useState<SolvedMuScriptorTranscription | null>(null);
  const [backendUsed, setBackendUsed] = useState<'Vulkan' | 'Metal' | 'CPU'>('CPU');
  const [usedModelTier, setUsedModelTier] = useState<MuScriptorTier>('medium');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [trackFilter, setTrackFilter] = useState<ReviewTrackFilter>('all');
  const [autoBpm, setAutoBpm] = useState(true);
  const [manualBpm, setManualBpm] = useState(120);
  const [timeSignature, setTimeSignature] = useState<SupportedTimeSignature>('4/4');
  const [saving, setSaving] = useState(false);

  // Preview synth bridge
  const synthRef = useRef<HiddenSynthBridgeHandle | null>(null);
  const [previewReady, setPreviewReady] = useState(false);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const analysisHandleRef = useRef<AnalysisHandle | null>(null);

  // Mic recorder (expo-audio)
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 250);
  const isRecording = recorderState.isRecording;
  const recordDurationSec = Math.floor((recorderState.durationMillis ?? 0) / 1000);

  const deviceInfo = useMemo(
    () => (visible ? getMuscriptorDeviceInfo() : null),
    [visible],
  );
  const nativeSupported = isOfflineTranscriptionSupported();
  const hasAnyModelInstalled = activeTier !== null;
  const lowRamDetected =
    deviceInfo !== null &&
    deviceInfo.availableRamMb > 0 &&
    deviceInfo.availableRamMb < LOW_MEMORY_WARNING_MB;

  const refreshModels = () => {
    Promise.all([
      getMuScriptorModelsSnapshot(),
      getBendModelStatus(),
      getFrettingPackStatus(),
      loadTranscribeCheckpoint(),
    ])
      .then(([snap, bend, fret, cp]) => {
        setModelsState(snap.models);
        setActiveTier(snap.activeTier);
        setBendModelState(bend);
        setFrettingPackState(fret);
        setResumeCheckpoint(cp);
        setModelsLoaded(true);
      })
      .catch(() => setModelsLoaded(true));
  };

  useEffect(() => {
    if (!visible) return;
    refreshModels();
  }, [visible]);

  useEffect(() => {
    if (isRecording && recordDurationSec >= MAX_MIC_RECORD_SEC) {
      void handleStopRecording();
    }
  }, [isRecording, recordDurationSec]);

  useEffect(() => {
    if (!visible) {
      analysisHandleRef.current?.cancel();
      analysisHandleRef.current = null;
      synthRef.current?.stop();
    }
  }, [visible]);

  const handleClose = () => {
    analysisHandleRef.current?.cancel();
    analysisHandleRef.current = null;
    synthRef.current?.stop();
    setPreviewPlaying(false);
    onClose();
  };

  const handlePickMedia = async () => {
    setErrorMsg(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['audio/*', 'video/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      if (!hasSupportedExtension(asset.name)) {
        setErrorMsg('Supported formats: .mp3, .m4a, .wav, .mp4, .aac, .ogg');
        return;
      }
      if (typeof asset.size === 'number' && asset.size > MAX_AUDIO_FILE_BYTES) {
        setErrorMsg('File exceeds the 100 MB limit.');
        return;
      }
      const cleanName = asset.name.replace(/\.[^.]+$/, '');
      setPickedMedia({ uri: asset.uri, name: asset.name });
      if (!title.trim()) setTitle(cleanName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to pick audio file.');
    }
  };

  const handleStartRecording = async () => {
    setErrorMsg(null);
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setErrorMsg('Microphone permission is required to record a riff.');
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start recording.');
    }
  };

  const handleStopRecording = async () => {
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
      const uri = recorder.uri;
      if (uri) {
        const name = `Mic Riff (${recordDurationSec}s).m4a`;
        setPickedMedia({ uri, name, durationSec: Math.max(1, recordDurationSec) });
        if (!title.trim()) setTitle(`Recorded Riff`);
        setUseFullClip(true);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to stop recording.');
    }
  };

  const handleStartAnalysis = async (checkpointOverride?: TranscribeResumeCheckpoint | null) => {
    const activeCp = checkpointOverride ?? null;
    const targetUri = activeCp ? activeCp.audioUri : pickedMedia?.uri;
    const targetName = activeCp ? activeCp.audioName : pickedMedia?.name ?? 'Audio Clip';
    if (!targetUri || !activeTier) return;

    setErrorMsg(null);
    setProgress(activeCp ? activeCp.progress : 0);
    setProgressStage('decoding');
    setProgressMsg(activeCp ? 'Resuming transcription…' : 'Preparing audio…');
    setStage('analyzing');
    setPreviewReady(false);
    setPreviewPlaying(false);

    const startSec = activeCp ? activeCp.startSec : useFullClip ? 0 : trimStartSec;
    const endSec = activeCp
      ? activeCp.endSec
      : useFullClip
        ? undefined
        : Math.max(startSec + 1, trimEndSec);
    const runMode = activeCp ? activeCp.mode : mode;
    const runTuning = activeCp ? activeCp.tuningPresetId : tuningPresetId;

    if (activeCp) {
      setPickedMedia({ uri: activeCp.audioUri, name: activeCp.audioName });
      setMode(activeCp.mode);
      setTuningPresetId(activeCp.tuningPresetId);
      if (!title.trim()) setTitle(activeCp.audioName.replace(/\.[^.]+$/, ''));
    }

    const handle = startMuScriptorAnalysis({
      mode: runMode,
      tuningPresetId: runTuning,
      uri: targetUri,
      audioName: targetName,
      startSec,
      endSec,
      enableBendEnrichment: enableBends,
      resumeCheckpoint: activeCp,
      onProgress: (ev) => {
        setProgressStage(ev.stage);
        setProgress(ev.progress);
        setProgressMsg(ev.message);
      },
    });
    analysisHandleRef.current = handle;

    try {
      const output = await handle.promise;
      analysisHandleRef.current = null;
      if (output.rawNotes.length === 0) {
        setStage('setup');
        setErrorMsg('No notes were detected in this clip. Try a louder or longer section.');
        return;
      }
      setRawNotes(output.rawNotes);
      setPitchContour(output.pitchContour);
      setNeuralBeats(output.neuralBeats);
      setBeatGridMode(output.neuralBeats ? 'neural' : 'fixed');
      setFingeringMode(frettingPackState.status === 'installed' ? 'neural' : 'viterbi');
      setResumeCheckpoint(null);
      setBackendUsed(output.backendUsed);
      setUsedModelTier(output.modelTier);
      setElapsedMs(output.elapsedMs);
      setTrackFilter(runMode === 'guitar_focus' ? (runTuning === 'bass_4' ? 'bass' : 'guitar') : 'all');
      setStage('review');
    } catch (err) {
      analysisHandleRef.current = null;
      setStage('setup');
      // Reload checkpoint in case mid-track interruption left valid chunk progress on disk
      loadTranscribeCheckpoint().then(setResumeCheckpoint).catch(() => undefined);
      const isAbort =
        err instanceof Error && (err.name === 'AbortError' || /cancel/i.test(err.message));
      if (!isAbort) {
        setErrorMsg(err instanceof Error ? err.message : 'Offline transcription failed.');
      }
    }
  };

  const handleCancelAnalysis = () => {
    analysisHandleRef.current?.cancel();
    analysisHandleRef.current = null;
    setStage('setup');
    setProgress(0);
    // Keep latest checkpoint so user can resume instead of restarting from 0%
    loadTranscribeCheckpoint().then(setResumeCheckpoint).catch(() => undefined);
  };

  const syncSolved = useMemo(() => {
    if (!rawNotes || stage !== 'review') return null;
    return solveMuScriptorTranscription(rawNotes, {
      title: title.trim() || pickedMedia?.name.replace(/\.[^.]+$/, '') || 'Transcribed Audio',
      tuningPresetId,
      capo,
      bpmOverride: autoBpm ? undefined : manualBpm,
      timeSignature,
      trackFilter,
      pitchContour,
      enableBends,
      beatGridMode,
      fingeringMode: 'viterbi',
      neuralBeats,
    });
  }, [
    rawNotes,
    stage,
    title,
    pickedMedia?.name,
    tuningPresetId,
    capo,
    autoBpm,
    manualBpm,
    timeSignature,
    trackFilter,
    pitchContour,
    enableBends,
    beatGridMode,
    neuralBeats,
  ]);

  useEffect(() => {
    if (
      !rawNotes ||
      stage !== 'review' ||
      fingeringMode !== 'neural' ||
      frettingPackState.status !== 'installed'
    ) {
      setNeuralSolved(null);
      return;
    }
    let active = true;
    solveMuScriptorTranscriptionAsync(rawNotes, {
      title: title.trim() || pickedMedia?.name.replace(/\.[^.]+$/, '') || 'Transcribed Audio',
      tuningPresetId,
      capo,
      bpmOverride: autoBpm ? undefined : manualBpm,
      timeSignature,
      trackFilter,
      pitchContour,
      enableBends,
      beatGridMode,
      fingeringMode: 'neural',
      neuralBeats,
    })
      .then((res) => {
        if (active) setNeuralSolved(res);
      })
      .catch(() => {
        if (active) setNeuralSolved(null);
      });
    return () => {
      active = false;
    };
  }, [
    rawNotes,
    stage,
    title,
    pickedMedia?.name,
    tuningPresetId,
    capo,
    autoBpm,
    manualBpm,
    timeSignature,
    trackFilter,
    pitchContour,
    enableBends,
    beatGridMode,
    fingeringMode,
    frettingPackState.status,
    neuralBeats,
  ]);

  const solved = fingeringMode === 'neural' && neuralSolved ? neuralSolved : syncSolved;

  useEffect(() => {
    if (solved && autoBpm) {
      setManualBpm(solved.tempoGrid.bpm);
    }
  }, [solved?.tempoGrid.bpm, autoBpm]);

  const handleSave = async () => {
    if (!solved) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      synthRef.current?.stop();
      const id = `import:ms-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const isTex = outputFormat === 'tex';
      const content = isTex ? solved.alphaTex : solved.asciiTab;
      const estimated = !isTex ? estimateAsciiDifficulty(content) : null;

      const tab: UnifiedTab = {
        id,
        source: mode === 'full_band' ? 'local-muscriptor-band' : 'local-muscriptor',
        sourceUrl: '',
        game: game.trim() || 'Audio Transcription',
        console: 'PC',
        songTitle:
          title.trim() || pickedMedia?.name.replace(/\.[^.]+$/, '') || 'Transcribed Audio',
        author: `MuScriptor ${usedModelTier === 'medium' ? 'Medium' : 'Small'} (${mode === 'full_band' ? 'Band' : 'Focus'})`,
        tuning: solved.tuningLabel,
        format: isTex ? 'tex' : 'ascii',
        difficulty: estimated,
        difficultyEstimated: estimated !== null,
        estimatorVersion: estimated !== null ? DIFFICULTY_ESTIMATOR_VERSION : undefined,
        qualityRating: null,
        rawContent: content,
        fileUrl: null,
      };

      await importTab(tab);
      setPreviewPlaying(false);
      onSaved(tab.id);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save transcription.');
    } finally {
      setSaving(false);
    }
  };

  const renderDownloadCard = () => (
    <View style={styles.setupPackCard}>
      <View style={styles.rowBetween}>
        <Text style={styles.sectionLabel}>Optional Offline AI Model</Text>
        <View style={styles.accelPill}>
          <Text style={styles.accelPillText}>
            {deviceInfo ? formatMuscriptorBackendLabel(deviceInfo) : 'CPU'}
          </Text>
        </View>
      </View>
      <Text style={styles.hintText}>
        0 bytes of AI models are bundled in VGTab. Download MuScriptor once to transcribe audio
        100% offline — delete anytime in Settings to reclaim 100% of storage.
      </Text>

      {lowRamDetected && deviceInfo ? (
        <Text style={styles.lowRamHint}>
          Low free RAM ({deviceInfo.availableRamMb} MB available). MuScriptor Small may run more
          smoothly on this device.
        </Text>
      ) : null}

      {MUSCRIPTOR_TIER_ORDER.map((tier) => {
        const spec = MUSCRIPTOR_MODELS[tier];
        const st = modelsState[tier];
        const isPrimary = tier === 'medium';

        return (
          <View key={tier} style={styles.tierRowCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.tierTitle}>{spec.label}</Text>
              <View style={[styles.badge, !isPrimary && styles.badgeMuted]}>
                <Text style={[styles.badgeText, !isPrimary && styles.badgeTextMuted]}>
                  {spec.badge}
                </Text>
              </View>
            </View>
            <Text style={styles.hintText}>
              {spec.sizeLabel} download · {spec.runtimeRamLabel} — {spec.description}
            </Text>
            {st.error ? <Text style={styles.errorText}>{st.error}</Text> : null}

            {st.status === 'downloading' || st.status === 'verifying' ? (
              <View style={{ gap: 6 }}>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${Math.max(4, Math.round(st.progress * 100))}%` },
                    ]}
                  />
                </View>
                <Text style={styles.sliderLabel}>
                  {st.status === 'verifying'
                    ? 'Verifying SHA-256 checksum…'
                    : `Downloading ${Math.round(st.progress * 100)}% (${formatBytesCompact(st.bytesWritten)} / ${formatBytesCompact(st.totalBytes)})`}
                </Text>
                {st.status === 'downloading' ? (
                  <Pressable
                    onPress={() => {
                      void cancelMuScriptorDownload(tier).then(() =>
                        setModelsState((prev) => ({
                          ...prev,
                          [tier]: createInitialModelPackState(tier),
                        })),
                      );
                    }}
                    style={styles.cancelBtn}
                  >
                    <Text style={styles.cancelBtnText}>Cancel Download</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : (
              <Pressable
                onPress={() => {
                  void downloadMuScriptorModel(tier, (next) => {
                    setModelsState((prev) => ({ ...prev, [tier]: next }));
                    if (next.status === 'installed') refreshModels();
                  });
                }}
                style={[styles.dlBtn, isPrimary && styles.dlBtnPrimary]}
              >
                <Ionicons
                  name="cloud-download-outline"
                  size={16}
                  color={isPrimary ? darkPalette.onAccent : darkPalette.accent}
                />
                <Text style={[styles.dlBtnText, isPrimary && { color: darkPalette.onAccent }]}>
                  {isPrimary
                    ? `Download Medium — Recommended (${spec.sizeLabel})`
                    : `Download Small — For older phones 2022 & earlier (${spec.sizeLabel})`}
                </Text>
              </Pressable>
            )}
          </View>
        );
      })}

      <Pressable onPress={() => setShowLicense((v) => !v)} style={styles.licenseToggle}>
        <Ionicons
          name={showLicense ? 'chevron-up' : 'chevron-down'}
          size={13}
          color={darkPalette.textMuted}
        />
        <Text style={styles.licenseToggleText}>CC BY-NC 4.0 License &amp; Conditions of Use</Text>
      </Pressable>
      {showLicense ? (
        <View style={styles.licenseBox}>
          <Text style={styles.licenseText}>{MUSCRIPTOR_CC_BY_NC_NOTICE}</Text>
          <View style={{ height: 6 }} />
          <Text style={styles.licenseText}>{BASIC_PITCH_APACHE_NOTICE}</Text>
        </View>
      ) : null}
    </View>
  );

  const bothModelsInstalled =
    modelsState.medium.status === 'installed' && modelsState.small.status === 'installed';

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleClose}>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Audio / Video to Tab</Text>
          <Pressable onPress={handleClose} style={styles.closeBtn}>
            <Ionicons name="close" size={20} color={darkPalette.text} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scroll}>
          {errorMsg ? (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle-outline" size={16} color={darkPalette.danger} />
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          {!nativeSupported || Platform.OS === 'web' ? (
            <View style={styles.card}>
              <Text style={styles.sectionLabel}>Native App Required</Text>
              <Text style={styles.hintText}>{getWebTranscriptionUnavailableMessage()}</Text>
            </View>
          ) : stage === 'setup' ? (
            <>
              {modelsLoaded && !hasAnyModelInstalled && isMuScriptorDownloadSupportedOnPlatform()
                ? renderDownloadCard()
                : null}

              {hasAnyModelInstalled ? (
                <>
                  {/* Resumable Checkpoint Banner */}
                  {resumeCheckpoint ? (
                    <View style={styles.setupPackCard}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.sectionLabel}>
                          Resume Previous Transcription ({Math.round(resumeCheckpoint.progress * 100)}%)
                        </Text>
                        <Text style={styles.sliderLabel}>
                          {resumeCheckpoint.accumulatedNotes.length} notes
                        </Text>
                      </View>
                      <Text style={styles.hintText}>
                        {resumeCheckpoint.audioName} · {resumeCheckpoint.modelTier === 'medium' ? 'Medium' : 'Small'} · Chunk {resumeCheckpoint.chunkIndex}/{resumeCheckpoint.chunkCount || '?'}
                      </Text>
                      <View style={styles.modelBtnRow}>
                        <Pressable
                          onPress={() => {
                            void clearTranscribeCheckpoint().then(() => setResumeCheckpoint(null));
                          }}
                          style={styles.cancelBtn}
                        >
                          <Text style={styles.cancelBtnText}>Discard</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            void handleStartAnalysis(resumeCheckpoint);
                          }}
                          style={[styles.primaryBtn, { flex: 1, paddingVertical: 10 }]}
                        >
                          <Ionicons name="play" size={16} color={darkPalette.onAccent} />
                          <Text style={styles.primaryBtnText}>Resume</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : null}

                  {/* Active Model Badge & Switcher */}
                  <View style={styles.card}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.sectionLabel}>Active Model</Text>
                      <View style={styles.accelPill}>
                        <Text style={styles.accelPillText}>
                          {deviceInfo ? formatMuscriptorBackendLabel(deviceInfo) : 'CPU'}
                        </Text>
                      </View>
                    </View>
                    {bothModelsInstalled ? (
                      <View style={styles.segmentRow}>
                        {MUSCRIPTOR_TIER_ORDER.map((tier) => {
                          const isAct = activeTier === tier;
                          return (
                            <Pressable
                              key={tier}
                              onPress={async () => {
                                await setActiveMuScriptorModel(tier);
                                setActiveTier(tier);
                              }}
                              style={[styles.segmentBtn, isAct && styles.segmentBtnActive]}
                            >
                              <Text
                                style={[
                                  styles.segmentText,
                                  isAct && styles.segmentTextActive,
                                ]}
                              >
                                {tier === 'medium' ? 'Medium (Rec.)' : 'Small (2022−)'}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : (
                      <Text style={styles.hintText}>
                        {MUSCRIPTOR_MODELS[activeTier].label} ({MUSCRIPTOR_MODELS[activeTier].badge})
                        · Manage or add models in Settings.
                      </Text>
                    )}
                    {activeTier === 'medium' && lowRamDetected && deviceInfo ? (
                      <Text style={styles.lowRamHint}>
                        Hint: Free RAM is {deviceInfo.availableRamMb} MB (&lt; 1.5 GB). Consider
                        trimming to a shorter clip or using MuScriptor Small.
                      </Text>
                    ) : null}
                  </View>

                  {/* Mode Toggle */}
                  <View style={styles.segmentRow}>
                    <Pressable
                      onPress={() => setMode('guitar_focus')}
                      style={[
                        styles.segmentBtn,
                        mode === 'guitar_focus' && styles.segmentBtnActive,
                      ]}
                    >
                      <Ionicons
                        name="musical-note-outline"
                        size={15}
                        color={
                          mode === 'guitar_focus' ? darkPalette.onAccent : darkPalette.textSecondary
                        }
                      />
                      <Text
                        style={[
                          styles.segmentText,
                          mode === 'guitar_focus' && styles.segmentTextActive,
                        ]}
                      >
                        Guitar Focus
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setMode('full_band')}
                      style={[styles.segmentBtn, mode === 'full_band' && styles.segmentBtnActive]}
                    >
                      <Ionicons
                        name="layers-outline"
                        size={15}
                        color={
                          mode === 'full_band' ? darkPalette.onAccent : darkPalette.textSecondary
                        }
                      />
                      <Text
                        style={[
                          styles.segmentText,
                          mode === 'full_band' && styles.segmentTextActive,
                        ]}
                      >
                        Full Multi-Track Band
                      </Text>
                    </Pressable>
                  </View>

                  {/* Source Toggle */}
                  <View style={styles.segmentRow}>
                    <Pressable
                      onPress={() => setSourceMode('file')}
                      style={[
                        styles.subSegmentBtn,
                        sourceMode === 'file' && styles.subSegmentBtnActive,
                      ]}
                    >
                      <Ionicons
                        name="document-outline"
                        size={15}
                        color={sourceMode === 'file' ? darkPalette.accent : darkPalette.textSecondary}
                      />
                      <Text
                        style={[
                          styles.subSegmentText,
                          sourceMode === 'file' && { color: darkPalette.accent },
                        ]}
                      >
                        Audio / Video File
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setSourceMode('mic')}
                      style={[
                        styles.subSegmentBtn,
                        sourceMode === 'mic' && styles.subSegmentBtnActive,
                      ]}
                    >
                      <Ionicons
                        name="mic-outline"
                        size={15}
                        color={sourceMode === 'mic' ? darkPalette.accent : darkPalette.textSecondary}
                      />
                      <Text
                        style={[
                          styles.subSegmentText,
                          sourceMode === 'mic' && { color: darkPalette.accent },
                        ]}
                      >
                        Record Riff
                      </Text>
                    </Pressable>
                  </View>

                  {sourceMode === 'file' ? (
                    <Pressable onPress={handlePickMedia} style={styles.pickCard}>
                      <Ionicons name="musical-notes-outline" size={28} color={darkPalette.accent} />
                      <Text style={styles.pickTitle}>
                        {pickedMedia ? pickedMedia.name : 'Pick .mp3, .m4a, .wav, .aac, .ogg, or .mp4'}
                      </Text>
                      <Text style={styles.pickHint}>
                        {pickedMedia
                          ? `${pickedMedia.durationSec ? `${formatTimeSec(pickedMedia.durationSec)} • ` : ''}Tap to change file`
                          : mode === 'full_band'
                            ? 'Transcribes Guitar + Bass + Keys + Drums into a multi-track score'
                            : 'Conditions MuScriptor on guitar (or bass when 4-String Bass is chosen)'}
                      </Text>
                    </Pressable>
                  ) : (
                    <View style={styles.micCard}>
                      <Text style={styles.micTimer}>
                        {formatTimeSec(recordDurationSec)} / {formatTimeSec(MAX_MIC_RECORD_SEC)}
                      </Text>
                      <Pressable
                        onPress={isRecording ? handleStopRecording : handleStartRecording}
                        style={[styles.recordBtn, isRecording && styles.recordBtnActive]}
                      >
                        <Ionicons
                          name={isRecording ? 'stop' : 'mic'}
                          size={22}
                          color={isRecording ? darkPalette.text : darkPalette.onAccent}
                        />
                        <Text
                          style={[
                            styles.recordBtnText,
                            isRecording && { color: darkPalette.text },
                          ]}
                        >
                          {isRecording ? 'Stop Recording' : 'Start Recording'}
                        </Text>
                      </Pressable>
                      {pickedMedia ? (
                        <Text style={styles.pickHint}>Ready: {pickedMedia.name}</Text>
                      ) : null}
                    </View>
                  )}

                  {pickedMedia ? (
                    <View style={styles.card}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.sectionLabel}>Clip Range</Text>
                        <Pressable
                          onPress={() => setUseFullClip((v) => !v)}
                          style={[styles.chip, useFullClip && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, useFullClip && styles.chipTextActive]}>
                            {useFullClip ? 'Full Clip' : 'Custom Trim'}
                          </Text>
                        </Pressable>
                      </View>
                      {!useFullClip ? (
                        <View style={{ gap: 6, marginTop: 6 }}>
                          <Text style={styles.sliderLabel}>Start: {formatTimeSec(trimStartSec)}</Text>
                          <Slider
                            minimumValue={0}
                            maximumValue={Math.max(5, MAX_CLIP_TRIM_SEC - 1)}
                            step={1}
                            value={trimStartSec}
                            onValueChange={(v) => {
                              setTrimStartSec(v);
                              if (trimEndSec <= v) setTrimEndSec(Math.min(MAX_CLIP_TRIM_SEC, v + 10));
                            }}
                            minimumTrackTintColor={darkPalette.accent}
                            maximumTrackTintColor={darkPalette.border}
                            thumbTintColor={darkPalette.accent}
                          />
                          <Text style={styles.sliderLabel}>End: {formatTimeSec(trimEndSec)}</Text>
                          <Slider
                            minimumValue={Math.min(MAX_CLIP_TRIM_SEC, trimStartSec + 1)}
                            maximumValue={MAX_CLIP_TRIM_SEC}
                            step={1}
                            value={Math.max(trimStartSec + 1, trimEndSec)}
                            onValueChange={setTrimEndSec}
                            minimumTrackTintColor={darkPalette.accent}
                            maximumTrackTintColor={darkPalette.border}
                            thumbTintColor={darkPalette.accent}
                          />
                        </View>
                      ) : null}
                    </View>
                  ) : null}

                  {/* Tuning, Capo & Output Format */}
                  <View style={styles.card}>
                    <Text style={styles.sectionLabel}>Tuning</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                      {TUNING_PRESETS.map((p) => (
                        <Pressable
                          key={p.id}
                          onPress={() => {
                            setTuningPresetId(p.id);
                            if (p.id === 'bass_4') setCapo(0);
                          }}
                          style={[styles.chip, tuningPresetId === p.id && styles.chipActive]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              tuningPresetId === p.id && styles.chipTextActive,
                            ]}
                          >
                            {p.label}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>

                    {tuningPresetId !== 'bass_4' ? (
                      <>
                        <Text style={styles.sliderLabel}>Capo: {capo === 0 ? 'None' : `Fret ${capo}`}</Text>
                        <Slider
                          minimumValue={0}
                          maximumValue={12}
                          step={1}
                          value={capo}
                          onValueChange={setCapo}
                          minimumTrackTintColor={darkPalette.accent}
                          maximumTrackTintColor={darkPalette.border}
                          thumbTintColor={darkPalette.accent}
                        />
                      </>
                    ) : null}

                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.sectionLabel}>
                          Detect Guitar Bends &amp; Vibrato (+{BASIC_PITCH_CONTOUR_MODEL.sizeLabel})
                        </Text>
                        <Text style={styles.hintText}>
                          {bendModelState.status === 'installed'
                            ? 'Optional nmp.onnx contour enricher ready (CPU FP32 · keeps MuScriptor notes intact).'
                            : 'Downloads 230 KB Apache-2.0 nmp.onnx contour model on demand.'}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => {
                          const nextVal = !enableBends;
                          setEnableBends(nextVal);
                          if (nextVal && bendModelState.status !== 'installed') {
                            void downloadBendModel(setBendModelState);
                          }
                        }}
                        style={[styles.chip, enableBends && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, enableBends && styles.chipTextActive]}>
                          {enableBends ? 'ON' : 'OFF'}
                        </Text>
                      </Pressable>
                    </View>

                    <Text style={styles.sectionLabel}>Output Format</Text>
                    <View style={styles.segmentRow}>
                      <Pressable
                        onPress={() => setOutputFormat('tex')}
                        style={[styles.subSegmentBtn, outputFormat === 'tex' && styles.subSegmentBtnActive]}
                      >
                        <Text
                          style={[
                            styles.subSegmentText,
                            outputFormat === 'tex' && { color: darkPalette.accent },
                          ]}
                        >
                          Interactive Score (.tex)
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setOutputFormat('ascii')}
                        style={[styles.subSegmentBtn, outputFormat === 'ascii' && styles.subSegmentBtnActive]}
                      >
                        <Text
                          style={[
                            styles.subSegmentText,
                            outputFormat === 'ascii' && { color: darkPalette.accent },
                          ]}
                        >
                          ASCII Tab (.txt)
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  <Pressable
                    disabled={!pickedMedia}
                    onPress={() => {
                      void handleStartAnalysis();
                    }}
                    style={[styles.primaryBtn, !pickedMedia && styles.btnDisabled]}
                  >
                    <Ionicons name="sparkles" size={18} color={darkPalette.onAccent} />
                    <Text style={styles.primaryBtnText}>
                      Transcribe with MuScriptor {activeTier === 'medium' ? 'Medium' : 'Small'}
                    </Text>
                  </Pressable>
                </>
              ) : null}
            </>
          ) : stage === 'analyzing' ? (
            <View style={styles.progressCard}>
              <Text style={styles.sectionLabel}>
                {progressStage === 'decoding'
                  ? 'Decoding Audio'
                  : progressStage === 'loading'
                    ? 'Loading MuScriptor Weights'
                    : progressStage === 'contour'
                      ? 'Detecting Bends & Vibrato (CPU FP32)'
                      : progressStage === 'beats'
                        ? 'Tracking Beats & Odd Meters (Beat This!)'
                        : 'Transcribing Notes'}
              </Text>
              <Text style={styles.progressPct}>{Math.round(progress * 100)}%</Text>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${Math.max(4, Math.round(progress * 100))}%` },
                  ]}
                />
              </View>
              <Text style={styles.hintText}>{progressMsg}</Text>
              <Pressable onPress={handleCancelAnalysis} style={styles.cancelBtn}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
            </View>
          ) : (
            /* REVIEW STAGE */
            solved ? (
              <>
                <View style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.sectionLabel}>
                      {solved.barCount} bars · {solved.noteCount} notes · {solved.solveMs} ms
                    </Text>
                    <View style={styles.accelPill}>
                      <Text style={styles.accelPillText}>
                        {usedModelTier === 'medium' ? 'Medium' : 'Small'} · {backendUsed} ·{' '}
                        {(elapsedMs / 1000).toFixed(1)}s
                      </Text>
                    </View>
                  </View>

                  <View style={styles.chipRow}>
                    <View style={styles.statPill}>
                      <Text style={styles.statPillText}>
                        Meter: {solved.meterSequence.join(' → ')}
                      </Text>
                    </View>
                    <View style={styles.statPill}>
                      <Text style={styles.statPillText}>
                        {solved.bpmRange[0] === solved.bpmRange[1]
                          ? `${solved.bpmRange[0]} BPM`
                          : `${solved.bpmRange[0]}–${solved.bpmRange[1]} BPM`}
                      </Text>
                    </View>
                    {solved.fingeringEngineUsed === 'neural' ? (
                      <View style={styles.statPill}>
                        <Text style={styles.statPillText}>
                          Repaired: {solved.repairedSlicesCount}
                        </Text>
                      </View>
                    ) : null}
                    {(['guitar', 'bass', 'keys', 'drums'] as const).map((tid) => {
                      const count = solved.activeTrackCounts[tid];
                      if (count <= 0) return null;
                      return (
                        <View key={tid} style={styles.statPill}>
                          <Text style={styles.statPillText}>
                            {tid.charAt(0).toUpperCase() + tid.slice(1)}: {count}
                          </Text>
                        </View>
                      );
                    })}
                  </View>

                  <TextInput
                    style={styles.input}
                    value={title}
                    onChangeText={setTitle}
                    placeholder="Song Title"
                    placeholderTextColor={darkPalette.textMuted}
                  />
                  <TextInput
                    style={styles.input}
                    value={game}
                    onChangeText={setGame}
                    placeholder="Game (optional)"
                    placeholderTextColor={darkPalette.textMuted}
                  />
                </View>

                {/* Instant <50ms Re-Solve Controls */}
                <View style={styles.card}>
                  <Text style={styles.sectionLabel}>Live Adjustments (Instant)</Text>

                  <Text style={styles.sliderLabel}>Track Filter</Text>
                  <View style={styles.chipRow}>
                    {([
                      ['all', 'All Tracks'],
                      ['guitar', 'Guitar Only'],
                      ['bass', 'Bass Only'],
                    ] as Array<[ReviewTrackFilter, string]>).map(([id, label]) => (
                      <Pressable
                        key={id}
                        onPress={() => setTrackFilter(id)}
                        style={[styles.chip, trackFilter === id && styles.chipActive]}
                      >
                        <Text
                          style={[styles.chipText, trackFilter === id && styles.chipTextActive]}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  <Text style={styles.sliderLabel}>Tuning</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                    {TUNING_PRESETS.map((p) => (
                      <Pressable
                        key={p.id}
                        onPress={() => {
                          setTuningPresetId(p.id);
                          if (p.id === 'bass_4') setCapo(0);
                        }}
                        style={[styles.chip, tuningPresetId === p.id && styles.chipActive]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            tuningPresetId === p.id && styles.chipTextActive,
                          ]}
                        >
                          {p.label}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>

                  {tuningPresetId !== 'bass_4' ? (
                    <>
                      <Text style={styles.sliderLabel}>Capo: {capo === 0 ? 'None' : `Fret ${capo}`}</Text>
                      <Slider
                        minimumValue={0}
                        maximumValue={12}
                        step={1}
                        value={capo}
                        onValueChange={setCapo}
                        minimumTrackTintColor={darkPalette.accent}
                        maximumTrackTintColor={darkPalette.border}
                        thumbTintColor={darkPalette.accent}
                      />
                    </>
                  ) : null}

                  <View style={styles.rowBetween}>
                    <Text style={styles.sliderLabel}>
                      BPM: {autoBpm ? `Auto (${solved.tempoGrid.bpm})` : `${manualBpm}`}
                    </Text>
                    <Pressable
                      onPress={() => setAutoBpm((v) => !v)}
                      style={[styles.chip, autoBpm && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, autoBpm && styles.chipTextActive]}>
                        Auto BPM
                      </Text>
                    </Pressable>
                  </View>
                  {!autoBpm ? (
                    <Slider
                      minimumValue={60}
                      maximumValue={190}
                      step={1}
                      value={manualBpm}
                      onValueChange={setManualBpm}
                      minimumTrackTintColor={darkPalette.accent}
                      maximumTrackTintColor={darkPalette.border}
                      thumbTintColor={darkPalette.accent}
                    />
                  ) : null}

                  <View style={styles.rowBetween}>
                    <Text style={styles.sliderLabel}>
                      Guitar Bends &amp; Vibrato
                      {pitchContour
                        ? ` (${solved.bendCount} bends · ${solved.vibratoCount} vibrato)`
                        : ' (not extracted)'}
                    </Text>
                    <Pressable
                      disabled={!pitchContour}
                      onPress={() => setEnableBends((v) => !v)}
                      style={[
                        styles.chip,
                        enableBends && pitchContour && styles.chipActive,
                        !pitchContour && styles.btnDisabled,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          enableBends && pitchContour && styles.chipTextActive,
                        ]}
                      >
                        {enableBends && pitchContour ? 'ON' : 'OFF'}
                      </Text>
                    </Pressable>
                  </View>

                  <Text style={styles.sliderLabel}>Beat Grid</Text>
                  <View style={styles.segmentRow}>
                    <Pressable
                      disabled={!neuralBeats}
                      onPress={() => setBeatGridMode('neural')}
                      style={[
                        styles.subSegmentBtn,
                        beatGridMode === 'neural' && Boolean(neuralBeats) && styles.subSegmentBtnActive,
                        !neuralBeats && styles.btnDisabled,
                      ]}
                    >
                      <Text
                        style={[
                          styles.subSegmentText,
                          beatGridMode === 'neural' && Boolean(neuralBeats) && { color: darkPalette.accent },
                        ]}
                      >
                        Neural (Rubato &amp; Odd)
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setBeatGridMode('fixed')}
                      style={[
                        styles.subSegmentBtn,
                        beatGridMode === 'fixed' && styles.subSegmentBtnActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.subSegmentText,
                          beatGridMode === 'fixed' && { color: darkPalette.accent },
                        ]}
                      >
                        Fixed BPM
                      </Text>
                    </Pressable>
                  </View>

                  <Text style={styles.sliderLabel}>Fingering Engine</Text>
                  <View style={styles.segmentRow}>
                    <Pressable
                      disabled={frettingPackState.status !== 'installed'}
                      onPress={() => setFingeringMode('neural')}
                      style={[
                        styles.subSegmentBtn,
                        fingeringMode === 'neural' &&
                          frettingPackState.status === 'installed' &&
                          styles.subSegmentBtnActive,
                        frettingPackState.status !== 'installed' && styles.btnDisabled,
                      ]}
                    >
                      <Text
                        style={[
                          styles.subSegmentText,
                          fingeringMode === 'neural' &&
                            frettingPackState.status === 'installed' && {
                              color: darkPalette.accent,
                            },
                        ]}
                      >
                        Neural (Most Natural)
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setFingeringMode('viterbi')}
                      style={[
                        styles.subSegmentBtn,
                        fingeringMode === 'viterbi' && styles.subSegmentBtnActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.subSegmentText,
                          fingeringMode === 'viterbi' && { color: darkPalette.accent },
                        ]}
                      >
                        Heuristic (Viterbi)
                      </Text>
                    </Pressable>
                  </View>

                  <Text style={styles.sliderLabel}>Time Signature</Text>
                  <View style={styles.chipRow}>
                    {TIME_SIGNATURES.map((ts) => (
                      <Pressable
                        key={ts}
                        onPress={() => setTimeSignature(ts)}
                        style={[styles.chip, timeSignature === ts && styles.chipActive]}
                      >
                        <Text
                          style={[styles.chipText, timeSignature === ts && styles.chipTextActive]}
                        >
                          {ts}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  <View style={styles.segmentRow}>
                    <Pressable
                      onPress={() => setOutputFormat('tex')}
                      style={[styles.subSegmentBtn, outputFormat === 'tex' && styles.subSegmentBtnActive]}
                    >
                      <Text
                        style={[
                          styles.subSegmentText,
                          outputFormat === 'tex' && { color: darkPalette.accent },
                        ]}
                      >
                        Interactive Score (.tex)
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setOutputFormat('ascii')}
                      style={[styles.subSegmentBtn, outputFormat === 'ascii' && styles.subSegmentBtnActive]}
                    >
                      <Text
                        style={[
                          styles.subSegmentText,
                          outputFormat === 'ascii' && { color: darkPalette.accent },
                        ]}
                      >
                        ASCII Tab (.txt)
                      </Text>
                    </Pressable>
                  </View>
                </View>

                {/* Live Audio Preview */}
                <View style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.sectionLabel}>Preview Audio</Text>
                    <Pressable
                      disabled={!previewReady}
                      onPress={() => synthRef.current?.playPause()}
                      style={[styles.previewBtn, !previewReady && styles.btnDisabled]}
                    >
                      <Ionicons
                        name={previewPlaying ? 'pause' : 'play'}
                        size={15}
                        color={darkPalette.onAccent}
                      />
                      <Text style={styles.previewBtnText}>
                        {previewReady ? (previewPlaying ? 'Pause' : 'Play') : 'Loading…'}
                      </Text>
                    </Pressable>
                  </View>

                  <ScrollView horizontal showsHorizontalScrollIndicator style={styles.previewCodeBox}>
                    <Text style={styles.previewCodeText}>
                      {(outputFormat === 'tex' ? solved.alphaTex : solved.asciiTab).slice(0, 1200)}
                    </Text>
                  </ScrollView>
                </View>

                <View style={styles.modelBtnRow}>
                  <Pressable onPress={() => setStage('setup')} style={styles.cancelBtn}>
                    <Text style={styles.cancelBtnText}>Re-run</Text>
                  </Pressable>
                  <Pressable
                    disabled={saving}
                    onPress={() => {
                      void handleSave();
                    }}
                    style={[styles.primaryBtn, { flex: 1 }, saving && styles.btnDisabled]}
                  >
                    <Ionicons name="save-outline" size={18} color={darkPalette.onAccent} />
                    <Text style={styles.primaryBtnText}>
                      {saving ? 'Saving…' : 'Save to Offline Library'}
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : null
          )}
        </ScrollView>

        {stage === 'review' && solved ? (
          <HiddenSynthBridge
            ref={synthRef}
            alphaTex={solved.alphaTex}
            looping={false}
            metronome={false}
            countIn={false}
            onPlayerReady={setPreviewReady}
            onPlayingChange={setPreviewPlaying}
          />
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: darkPalette.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: darkPalette.border,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: darkPalette.text,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: darkPalette.surface,
  },
  scroll: {
    padding: 16,
    gap: 12,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: darkPalette.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: darkPalette.border,
    padding: 14,
    gap: 10,
  },
  setupPackCard: {
    backgroundColor: darkPalette.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: darkPalette.accent,
    padding: 14,
    gap: 10,
  },
  tierRowCard: {
    backgroundColor: darkPalette.surfaceElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: darkPalette.border,
    padding: 12,
    gap: 6,
  },
  tierTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: darkPalette.text,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  badgeMuted: {
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surface,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: darkPalette.accent,
  },
  badgeTextMuted: {
    color: darkPalette.textSecondary,
  },
  accelPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  accelPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: darkPalette.accent,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: darkPalette.text,
  },
  hintText: {
    fontSize: 12,
    color: darkPalette.textMuted,
    lineHeight: 17,
  },
  lowRamHint: {
    fontSize: 11,
    color: darkPalette.warning,
    lineHeight: 16,
  },
  sliderLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: darkPalette.textSecondary,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surface,
  },
  segmentBtnActive: {
    backgroundColor: darkPalette.accent,
    borderColor: darkPalette.accent,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '700',
    color: darkPalette.textSecondary,
  },
  segmentTextActive: {
    color: darkPalette.onAccent,
  },
  subSegmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surfaceElevated,
  },
  subSegmentBtnActive: {
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  subSegmentText: {
    fontSize: 12,
    fontWeight: '700',
    color: darkPalette.textSecondary,
  },
  pickCard: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.surface,
    gap: 6,
  },
  pickTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: darkPalette.text,
    textAlign: 'center',
  },
  pickHint: {
    fontSize: 12,
    color: darkPalette.textMuted,
    textAlign: 'center',
  },
  micCard: {
    alignItems: 'center',
    padding: 20,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surface,
    gap: 10,
  },
  micTimer: {
    fontSize: 20,
    fontWeight: '800',
    color: darkPalette.text,
    fontFamily: monoFontFamily,
  },
  recordBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: darkPalette.accent,
  },
  recordBtnActive: {
    backgroundColor: darkPalette.danger,
  },
  recordBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: darkPalette.onAccent,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surfaceElevated,
  },
  chipActive: {
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  chipText: {
    fontSize: 11,
    fontWeight: '700',
    color: darkPalette.textSecondary,
  },
  chipTextActive: {
    color: darkPalette.accent,
  },
  statPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: darkPalette.surfaceElevated,
    borderWidth: 1,
    borderColor: darkPalette.border,
  },
  statPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: darkPalette.textSecondary,
  },
  input: {
    backgroundColor: darkPalette.surfaceElevated,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: darkPalette.border,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: darkPalette.text,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: darkPalette.accent,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: darkPalette.onAccent,
  },
  btnDisabled: {
    opacity: 0.45,
  },
  dlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: darkPalette.accent,
    backgroundColor: darkPalette.accentSoft,
  },
  dlBtnPrimary: {
    backgroundColor: darkPalette.accent,
  },
  dlBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: darkPalette.accent,
    textAlign: 'center',
    flexShrink: 1,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: darkPalette.textSecondary,
  },
  progressCard: {
    alignItems: 'center',
    padding: 24,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surface,
    gap: 12,
  },
  progressPct: {
    fontSize: 32,
    fontWeight: '800',
    color: darkPalette.accent,
  },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 999,
    backgroundColor: darkPalette.surfaceElevated,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: darkPalette.accent,
  },
  previewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: darkPalette.accent,
  },
  previewBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: darkPalette.onAccent,
  },
  previewCodeBox: {
    maxHeight: 170,
    backgroundColor: darkPalette.bg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: darkPalette.border,
    padding: 10,
  },
  previewCodeText: {
    fontSize: 11,
    lineHeight: 16,
    color: darkPalette.textSecondary,
    fontFamily: monoFontFamily,
  },
  modelBtnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
  },
  errorText: {
    fontSize: 12,
    color: darkPalette.danger,
    flexShrink: 1,
  },
  licenseToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 2,
  },
  licenseToggleText: {
    fontSize: 11,
    fontWeight: '700',
    color: darkPalette.textMuted,
  },
  licenseBox: {
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.bg,
  },
  licenseText: {
    fontSize: 10,
    color: darkPalette.textMuted,
    lineHeight: 14,
  },
});
