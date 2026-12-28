import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import {
  extractYouTubeVideoId,
  formatTimeSec,
  type SectionBookmark,
  type TabReferenceAudio,
} from '@vgtab/shared';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import {
  deleteReferenceAudio,
  importLocalAudioFile,
  loadReferenceAudio,
  resolveLocalAudioUri,
  saveReferenceAudio,
} from '@/lib/referenceAudioStorage';

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25] as const;

export interface ReferenceAudioPanelHandle {
  pause: () => void;
}

interface ReferenceAudioPanelProps {
  tabId: string;
  suggestedSections: string[];
  onBeforePlay?: () => void;
  onJumpToSection?: (label: string) => void;
  defaultExpanded?: boolean;
}

interface PlayerImperative {
  pause: () => void;
  seekTo: (sec: number) => void;
}

interface LocalAudioSubPlayerProps {
  uri: string;
  fileName: string;
  speed: number;
  onSelectSpeed: (s: number) => void;
  onBeforePlay?: () => void;
  onTimeUpdate: (sec: number) => void;
  controlRef: React.MutableRefObject<PlayerImperative | null>;
}

function LocalAudioSubPlayer({
  uri,
  fileName,
  speed,
  onSelectSpeed,
  onBeforePlay,
  onTimeUpdate,
  controlRef,
}: LocalAudioSubPlayerProps) {
  const { palette } = useReaderPrefs();
  const player = useAudioPlayer({ uri }, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    onTimeUpdate(status.currentTime || 0);
  }, [status.currentTime, onTimeUpdate]);

  useEffect(() => {
    try {
      player.setPlaybackRate(speed);
    } catch {
      try {
        player.playbackRate = speed;
      } catch {
        // Ignore unsupported rate errors
      }
    }
  }, [player, speed]);

  useEffect(() => {
    controlRef.current = {
      pause: () => {
        try {
          player.pause();
        } catch {
          // Ignore teardown errors
        }
      },
      seekTo: (sec: number) => {
        void player.seekTo(Math.max(0, sec)).catch(() => undefined);
      },
    };
    return () => {
      controlRef.current = null;
    };
  }, [player, controlRef]);

  const duration = Math.max(0, status.duration || 0);
  const currentTime = Math.max(0, status.currentTime || 0);

  const handleTogglePlay = () => {
    if (status.playing) {
      player.pause();
    } else {
      onBeforePlay?.();
      player.play();
    }
  };

  return (
    <View style={styles.playerBox}>
      <View style={styles.fileHeaderRow}>
        <Ionicons name="musical-note" size={14} color={palette.accentAlt} />
        <Text
          style={[styles.fileName, { color: palette.textSecondary }]}
          numberOfLines={1}
        >
          {fileName}
        </Text>
      </View>

      <View style={styles.sliderRow}>
        <Text style={[styles.timeText, { color: palette.textMuted }]}>
          {formatTimeSec(currentTime)}
        </Text>
        <Slider
          style={styles.slider}
          minimumValue={0}
          maximumValue={Math.max(1, duration)}
          value={Math.min(currentTime, Math.max(1, duration))}
          disabled={!status.isLoaded && duration <= 0}
          onSlidingComplete={(val) => {
            void player.seekTo(val).catch(() => undefined);
          }}
          minimumTrackTintColor={palette.accentAlt}
          maximumTrackTintColor={palette.border}
          thumbTintColor={palette.accentAlt}
        />
        <Text
          style={[styles.timeText, { color: palette.textMuted, textAlign: 'right' }]}
        >
          {formatTimeSec(duration)}
        </Text>
      </View>

      <View style={styles.controlsRow}>
        <Pressable
          onPress={handleTogglePlay}
          style={[
            styles.playBtn,
            {
              backgroundColor: status.playing ? palette.accent : palette.accentSoft,
              borderColor: palette.accent,
            },
          ]}
        >
          <Ionicons
            name={status.playing ? 'pause' : 'play'}
            size={14}
            color={status.playing ? palette.onAccent : palette.accent}
          />
          <Text
            style={[
              styles.playText,
              { color: status.playing ? palette.onAccent : palette.accent },
            ]}
          >
            {status.playing ? 'Pause' : 'Play'}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            void player.seekTo(0).catch(() => undefined);
            onTimeUpdate(0);
          }}
          style={[styles.iconChip, { borderColor: palette.border }]}
          accessibilityLabel="Rewind reference audio"
        >
          <Ionicons name="play-skip-back" size={13} color={palette.textSecondary} />
        </Pressable>

        <View style={styles.speedRow}>
          {SPEED_OPTIONS.map((rate) => {
            const active = Math.abs(speed - rate) < 0.01;
            return (
              <Pressable
                key={rate}
                onPress={() => onSelectSpeed(rate)}
                style={[
                  styles.speedChip,
                  {
                    borderColor: active ? palette.accentAlt : palette.border,
                    backgroundColor: active ? palette.accentAltSoft : 'transparent',
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 10,
                    fontWeight: '700',
                    color: active ? palette.accentAlt : palette.textMuted,
                  }}
                >
                  {rate}×
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

function buildYouTubePlayerHtml(videoId: string): string {
  const safeId = videoId.replace(/[^a-zA-Z0-9_-]/g, '');
  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1" />
  <style>
    html,body,#player{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden;}
  </style>
</head>
<body>
  <div id="player"></div>
  <script>
    var player = null;
    var pollTimer = null;
    function post(obj){
      if(window.ReactNativeWebView && window.ReactNativeWebView.postMessage){
        window.ReactNativeWebView.postMessage(JSON.stringify(obj));
      }
    }
    function startPoll(){
      if(pollTimer) return;
      pollTimer = setInterval(function(){
        if(!player || !player.getCurrentTime) return;
        post({
          type:'tick',
          currentTime: player.getCurrentTime() || 0,
          duration: (player.getDuration && player.getDuration()) || 0
        });
      }, 500);
    }
    function stopPoll(){
      if(pollTimer){ clearInterval(pollTimer); pollTimer = null; }
    }
    function onYouTubeIframeAPIReady(){
      player = new YT.Player('player', {
        videoId: '${safeId}',
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1, enablejsapi: 1 },
        events: {
          onReady: function(){ post({ type:'ready' }); },
          onStateChange: function(e){
            var playing = e.data === 1;
            post({
              type:'state',
              playing: playing,
              currentTime: (player.getCurrentTime && player.getCurrentTime()) || 0,
              duration: (player.getDuration && player.getDuration()) || 0
            });
            if(playing) startPoll(); else stopPoll();
          }
        }
      });
    }
    function handleCmd(raw){
      try {
        var msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if(!player || !msg) return;
        if(msg.cmd === 'play' && player.playVideo) player.playVideo();
        else if(msg.cmd === 'pause' && player.pauseVideo) player.pauseVideo();
        else if(msg.cmd === 'seek' && player.seekTo) player.seekTo(Number(msg.sec)||0, true);
        else if(msg.cmd === 'rate' && player.setPlaybackRate) player.setPlaybackRate(Number(msg.rate)||1);
      } catch(e){}
    }
    window.__vgtabYtCmd = handleCmd;
  </script>
  <script src="https://www.youtube.com/iframe_api"></script>
</body>
</html>`;
}

interface YouTubeSubPlayerProps {
  videoId: string;
  speed: number;
  onSelectSpeed: (s: number) => void;
  onBeforePlay?: () => void;
  onTimeUpdate: (sec: number) => void;
  controlRef: React.MutableRefObject<PlayerImperative | null>;
}

function YouTubeSubPlayer({
  videoId,
  speed,
  onSelectSpeed,
  onBeforePlay,
  onTimeUpdate,
  controlRef,
}: YouTubeSubPlayerProps) {
  const { palette } = useReaderPrefs();
  const webViewRef = useRef<WebView>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [ytPlaying, setYtPlaying] = useState(false);
  const [ytTime, setYtTime] = useState(0);
  const [ytDuration, setYtDuration] = useState(0);
  const onBeforePlayRef = useRef(onBeforePlay);
  onBeforePlayRef.current = onBeforePlay;

  const sendNativeCmd = useCallback((cmd: Record<string, unknown>) => {
    const payload = JSON.stringify(JSON.stringify(cmd));
    webViewRef.current?.injectJavaScript(
      `window.__vgtabYtCmd && window.__vgtabYtCmd(${payload}); true;`,
    );
  }, []);

  const sendWebCmd = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      'https://www.youtube.com',
    );
  }, []);

  useEffect(() => {
    controlRef.current = {
      pause: () => {
        if (Platform.OS === 'web') sendWebCmd('pauseVideo');
        else sendNativeCmd({ cmd: 'pause' });
        setYtPlaying(false);
      },
      seekTo: (sec: number) => {
        const safe = Math.max(0, sec);
        if (Platform.OS === 'web') sendWebCmd('seekTo', [safe, true]);
        else sendNativeCmd({ cmd: 'seek', sec: safe });
        setYtTime(safe);
        onTimeUpdate(safe);
      },
    };
    return () => {
      controlRef.current = null;
    };
  }, [controlRef, sendNativeCmd, sendWebCmd, onTimeUpdate]);

  useEffect(() => {
    if (Platform.OS === 'web') sendWebCmd('setPlaybackRate', [speed]);
    else sendNativeCmd({ cmd: 'rate', rate: speed });
  }, [speed, sendNativeCmd, sendWebCmd]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onMsg = (ev: MessageEvent) => {
      if (typeof ev.origin === 'string' && !ev.origin.includes('youtube.com')) return;
      try {
        const data = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
        if (!data || data.event !== 'infoDelivery' || !data.info) return;
        if (typeof data.info.currentTime === 'number') {
          setYtTime(data.info.currentTime);
          onTimeUpdate(data.info.currentTime);
        }
        if (typeof data.info.duration === 'number' && data.info.duration > 0) {
          setYtDuration(data.info.duration);
        }
        if (typeof data.info.playerState === 'number') {
          const isNowPlaying = data.info.playerState === 1;
          setYtPlaying(isNowPlaying);
          if (isNowPlaying) onBeforePlayRef.current?.();
        }
      } catch {
        // Ignore unrelated postMessage frames
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [onTimeUpdate]);

  const ytHtml = useMemo(() => buildYouTubePlayerHtml(videoId), [videoId]);
  const webEmbedSrc = useMemo(() => {
    const origin =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? `&origin=${encodeURIComponent(window.location.origin)}`
        : '';
    return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?enablejsapi=1&playsinline=1&rel=0${origin}`;
  }, [videoId]);

  const handleNativeMessage = useCallback(
    (ev: WebViewMessageEvent) => {
      try {
        const msg = JSON.parse(ev.nativeEvent.data) as {
          type: string;
          playing?: boolean;
          currentTime?: number;
          duration?: number;
        };
        if (typeof msg.currentTime === 'number') {
          setYtTime(msg.currentTime);
          onTimeUpdate(msg.currentTime);
        }
        if (typeof msg.duration === 'number' && msg.duration > 0) {
          setYtDuration(msg.duration);
        }
        if (msg.type === 'state') {
          const isNowPlaying = Boolean(msg.playing);
          setYtPlaying(isNowPlaying);
          if (isNowPlaying) onBeforePlayRef.current?.();
        }
      } catch {
        // Ignore malformed messages
      }
    },
    [onTimeUpdate],
  );

  const handlePlayPause = () => {
    if (ytPlaying) {
      if (Platform.OS === 'web') sendWebCmd('pauseVideo');
      else sendNativeCmd({ cmd: 'pause' });
      setYtPlaying(false);
    } else {
      onBeforePlay?.();
      if (Platform.OS === 'web') sendWebCmd('playVideo');
      else sendNativeCmd({ cmd: 'play' });
      setYtPlaying(true);
    }
  };

  return (
    <View style={styles.playerBox}>
      <View style={[styles.videoFrame, { borderColor: palette.border }]}>
        {Platform.OS === 'web' ? (
          <iframe
            ref={(el) => {
              iframeRef.current = el;
            }}
            src={webEmbedSrc}
            title="YouTube Reference Audio"
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            onLoad={() => {
              iframeRef.current?.contentWindow?.postMessage(
                JSON.stringify({ event: 'listening' }),
                'https://www.youtube.com',
              );
            }}
            style={{ width: '100%', height: '100%', border: 0, display: 'block' }}
          />
        ) : (
          <WebView
            ref={webViewRef}
            source={{ html: ytHtml, baseUrl: 'https://www.youtube.com' }}
            javaScriptEnabled
            domStorageEnabled
            mediaPlaybackRequiresUserAction={false}
            allowsInlineMediaPlayback
            onMessage={handleNativeMessage}
            style={{ flex: 1, backgroundColor: '#000' }}
          />
        )}
      </View>

      <View style={styles.controlsRow}>
        <Pressable
          onPress={handlePlayPause}
          style={[
            styles.playBtn,
            {
              backgroundColor: ytPlaying ? palette.accent : palette.accentSoft,
              borderColor: palette.accent,
            },
          ]}
        >
          <Ionicons
            name={ytPlaying ? 'pause' : 'play'}
            size={14}
            color={ytPlaying ? palette.onAccent : palette.accent}
          />
          <Text
            style={[
              styles.playText,
              { color: ytPlaying ? palette.onAccent : palette.accent },
            ]}
          >
            {ytPlaying ? 'Pause' : 'Play'}
          </Text>
        </Pressable>

        <Text style={[styles.timeText, { color: palette.textMuted, minWidth: 68 }]}>
          {formatTimeSec(ytTime)}
          {ytDuration > 0 ? ` / ${formatTimeSec(ytDuration)}` : ''}
        </Text>

        <View style={styles.speedRow}>
          {SPEED_OPTIONS.map((rate) => {
            const active = Math.abs(speed - rate) < 0.01;
            return (
              <Pressable
                key={rate}
                onPress={() => onSelectSpeed(rate)}
                style={[
                  styles.speedChip,
                  {
                    borderColor: active ? palette.accentAlt : palette.border,
                    backgroundColor: active ? palette.accentAltSoft : 'transparent',
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 10,
                    fontWeight: '700',
                    color: active ? palette.accentAlt : palette.textMuted,
                  }}
                >
                  {rate}×
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/**
 * Collapsible OST / Cover Reference Audio drawer (collapsed by default).
 * Supports pasted YouTube / YouTube Music URLs, local MP3/M4A/WAV files via `expo-audio`,
 * mutual-exclusion pausing against `AlphaSynth`, and timestamped section bookmarks.
 */
export const ReferenceAudioPanel = forwardRef<
  ReferenceAudioPanelHandle,
  ReferenceAudioPanelProps
>(function ReferenceAudioPanel(
  { tabId, suggestedSections, onBeforePlay, onJumpToSection, defaultExpanded = false },
  ref,
) {
  const { palette } = useReaderPrefs();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [entry, setEntry] = useState<TabReferenceAudio | null>(null);
  const [localUri, setLocalUri] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState<number>(1);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [pinOpen, setPinOpen] = useState(false);
  const [pinLabel, setPinLabel] = useState('');
  const playerControlRef = useRef<PlayerImperative | null>(null);
  const revokeRef = useRef<(() => void) | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      pause: () => playerControlRef.current?.pause(),
    }),
    [],
  );

  // Load persisted attachment for this tab
  useEffect(() => {
    let active = true;
    if (revokeRef.current) {
      revokeRef.current();
      revokeRef.current = null;
    }
    setLocalUri(null);
    setError(null);
    setCurrentTimeSec(0);
    setPinOpen(false);
    setPinLabel('');
    setExpanded(defaultExpanded);

    loadReferenceAudio(tabId).then(async (loaded) => {
      if (!active) return;
      setEntry(loaded);
      if (loaded?.kind === 'local-file') {
        const resolved = await resolveLocalAudioUri(loaded);
        if (!active) {
          resolved.revoke?.();
          return;
        }
        revokeRef.current = resolved.revoke ?? null;
        setLocalUri(resolved.uri);
      }
    });

    return () => {
      active = false;
      if (revokeRef.current) {
        revokeRef.current();
        revokeRef.current = null;
      }
    };
  }, [tabId, defaultExpanded]);

  const handleTimeUpdate = useCallback((sec: number) => {
    setCurrentTimeSec(sec);
  }, []);

  const handleAttachYouTube = async () => {
    setError(null);
    const videoId = extractYouTubeVideoId(urlInput);
    if (!videoId) {
      setError('Paste a valid YouTube or YouTube Music link (or 11-character video ID).');
      return;
    }
    if (revokeRef.current) {
      revokeRef.current();
      revokeRef.current = null;
    }
    setLocalUri(null);
    const next: TabReferenceAudio = {
      tabId,
      kind: 'youtube',
      youtubeVideoId: videoId,
      bookmarks: entry?.bookmarks ?? [],
    };
    await saveReferenceAudio(next);
    setEntry(next);
    setUrlInput('');
  };

  const handlePickLocalFile = async () => {
    setError(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['audio/*', '*/*'],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const stored = await importLocalAudioFile(tabId, {
        uri: asset.uri,
        name: asset.name,
        size: asset.size,
        file: (asset as { file?: File }).file,
      });
      const next: TabReferenceAudio = {
        tabId,
        kind: 'local-file',
        localFileUri: stored.localFileUri,
        localFileName: stored.localFileName,
        bookmarks: entry?.bookmarks ?? [],
      };
      await saveReferenceAudio(next);
      if (revokeRef.current) {
        revokeRef.current();
        revokeRef.current = null;
      }
      const resolved = await resolveLocalAudioUri(next);
      revokeRef.current = resolved.revoke ?? null;
      setEntry(next);
      setLocalUri(resolved.uri);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import audio file.');
    }
  };

  const handleRemove = async () => {
    playerControlRef.current?.pause();
    if (revokeRef.current) {
      revokeRef.current();
      revokeRef.current = null;
    }
    await deleteReferenceAudio(tabId);
    setEntry(null);
    setLocalUri(null);
    setError(null);
    setCurrentTimeSec(0);
    setPinOpen(false);
  };

  const handleSaveBookmark = async (overrideLabel?: string) => {
    if (!entry) return;
    const label = (overrideLabel ?? pinLabel).trim() || `Mark ${formatTimeSec(currentTimeSec)}`;
    const newMark: SectionBookmark = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      timeSec: Math.max(0, Math.floor(currentTimeSec)),
    };
    const nextBookmarks = [...entry.bookmarks, newMark].sort((a, b) => a.timeSec - b.timeSec);
    const next: TabReferenceAudio = { ...entry, bookmarks: nextBookmarks };
    await saveReferenceAudio(next);
    setEntry(next);
    setPinLabel('');
    setPinOpen(false);
  };

  const handleDeleteBookmark = async (markId: string) => {
    if (!entry) return;
    const next: TabReferenceAudio = {
      ...entry,
      bookmarks: entry.bookmarks.filter((b) => b.id !== markId),
    };
    await saveReferenceAudio(next);
    setEntry(next);
  };

  const attachmentLabel = entry
    ? entry.kind === 'youtube'
      ? 'YouTube'
      : entry.localFileName || 'Local Audio'
    : null;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <Pressable
        onPress={() => setExpanded((v) => !v)}
        style={styles.headerRow}
        accessibilityRole="button"
        accessibilityLabel="Toggle OST and reference audio panel"
      >
        <View style={styles.headerLeft}>
          <Ionicons
            name="headset-outline"
            size={15}
            color={entry ? palette.accent : palette.textSecondary}
          />
          <Text style={[styles.headerTitle, { color: palette.text }]}>
            OST / Reference Audio
          </Text>
          {attachmentLabel ? (
            <View
              style={[
                styles.attachedBadge,
                { backgroundColor: palette.accentSoft, borderColor: palette.accent },
              ]}
            >
              <Text
                style={[styles.attachedText, { color: palette.accent }]}
                numberOfLines={1}
              >
                {attachmentLabel}
              </Text>
            </View>
          ) : null}
          {entry && entry.bookmarks.length > 0 ? (
            <Text style={[styles.bookmarkCount, { color: palette.textMuted }]}>
              {entry.bookmarks.length} mark{entry.bookmarks.length > 1 ? 's' : ''}
            </Text>
          ) : null}
        </View>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={palette.textMuted}
        />
      </Pressable>

      {expanded ? (
        <View style={styles.body}>
          {error ? (
            <Text style={[styles.errorText, { color: palette.warning }]}>{error}</Text>
          ) : null}

          {!entry ? (
            <View style={styles.attachBox}>
              <View style={styles.urlRow}>
                <TextInput
                  value={urlInput}
                  onChangeText={setUrlInput}
                  placeholder="Paste YouTube or YT Music link…"
                  placeholderTextColor={palette.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[
                    styles.urlInput,
                    {
                      backgroundColor: palette.bg,
                      borderColor: palette.border,
                      color: palette.text,
                    },
                  ]}
                />
                <Pressable
                  onPress={() => void handleAttachYouTube()}
                  style={[
                    styles.attachBtn,
                    { backgroundColor: palette.accent, borderColor: palette.accent },
                  ]}
                >
                  <Text style={[styles.attachBtnText, { color: palette.onAccent }]}>
                    Attach
                  </Text>
                </Pressable>
              </View>

              <Pressable
                onPress={() => void handlePickLocalFile()}
                style={[
                  styles.pickBtn,
                  { backgroundColor: palette.bg, borderColor: palette.border },
                ]}
              >
                <Ionicons name="folder-open-outline" size={14} color={palette.accentAlt} />
                <Text style={[styles.pickBtnText, { color: palette.textSecondary }]}>
                  Pick Local Audio (MP3 / M4A / WAV)
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.activeWrap}>
              {entry.kind === 'youtube' && entry.youtubeVideoId ? (
                <YouTubeSubPlayer
                  videoId={entry.youtubeVideoId}
                  speed={speed}
                  onSelectSpeed={setSpeed}
                  onBeforePlay={onBeforePlay}
                  onTimeUpdate={handleTimeUpdate}
                  controlRef={playerControlRef}
                />
              ) : localUri ? (
                <LocalAudioSubPlayer
                  uri={localUri}
                  fileName={entry.localFileName || 'Local Audio'}
                  speed={speed}
                  onSelectSpeed={setSpeed}
                  onBeforePlay={onBeforePlay}
                  onTimeUpdate={handleTimeUpdate}
                  controlRef={playerControlRef}
                />
              ) : (
                <Text style={[styles.errorText, { color: palette.textMuted }]}>
                  Local audio file is unavailable on this device. Re-pick the file below.
                </Text>
              )}

              {/* Section Bookmarks */}
              <View style={styles.bookmarksSection}>
                <View style={styles.bookmarksHeader}>
                  <Text style={[styles.bookmarksTitle, { color: palette.textMuted }]}>
                    Section Bookmarks
                  </Text>
                  <View style={styles.bookmarkActions}>
                    <Pressable
                      onPress={() => setPinOpen((v) => !v)}
                      style={[
                        styles.smallChip,
                        { borderColor: palette.accent, backgroundColor: palette.accentSoft },
                      ]}
                    >
                      <Ionicons name="bookmark-outline" size={12} color={palette.accent} />
                      <Text style={[styles.smallChipText, { color: palette.accent }]}>
                        + Pin {formatTimeSec(currentTimeSec)}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void handleRemove()}
                      style={[styles.smallChip, { borderColor: palette.border }]}
                      accessibilityLabel="Remove reference audio"
                    >
                      <Ionicons name="trash-outline" size={12} color={palette.warning} />
                    </Pressable>
                  </View>
                </View>

                {pinOpen ? (
                  <View
                    style={[
                      styles.pinEditor,
                      { backgroundColor: palette.bg, borderColor: palette.border },
                    ]}
                  >
                    {suggestedSections.length > 0 ? (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.chipRow}
                      >
                        {suggestedSections.map((sec) => (
                          <Pressable
                            key={sec}
                            onPress={() => void handleSaveBookmark(sec)}
                            style={[
                              styles.suggestChip,
                              { borderColor: palette.border, backgroundColor: palette.surface },
                            ]}
                          >
                            <Text style={[styles.suggestText, { color: palette.textSecondary }]}>
                              {sec}
                            </Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                    ) : null}
                    <View style={styles.urlRow}>
                      <TextInput
                        value={pinLabel}
                        onChangeText={setPinLabel}
                        placeholder="Custom label (e.g. Solo, Chorus)…"
                        placeholderTextColor={palette.textMuted}
                        style={[
                          styles.urlInput,
                          {
                            backgroundColor: palette.surface,
                            borderColor: palette.border,
                            color: palette.text,
                          },
                        ]}
                      />
                      <Pressable
                        onPress={() => void handleSaveBookmark()}
                        style={[
                          styles.attachBtn,
                          { backgroundColor: palette.accent, borderColor: palette.accent },
                        ]}
                      >
                        <Text style={[styles.attachBtnText, { color: palette.onAccent }]}>
                          Pin
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}

                {entry.bookmarks.length > 0 ? (
                  <View style={styles.bookmarkList}>
                    {entry.bookmarks.map((bm) => (
                      <View
                        key={bm.id}
                        style={[
                          styles.bookmarkChip,
                          { backgroundColor: palette.bg, borderColor: palette.border },
                        ]}
                      >
                        <Pressable
                          onPress={() => {
                            playerControlRef.current?.seekTo(bm.timeSec);
                            onJumpToSection?.(bm.label);
                          }}
                          style={styles.bookmarkTap}
                        >
                          <Text style={[styles.bmTime, { color: palette.accentAlt }]}>
                            {formatTimeSec(bm.timeSec)}
                          </Text>
                          <Text style={[styles.bmLabel, { color: palette.text }]}>
                            {bm.label}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => void handleDeleteBookmark(bm.id)}
                          hitSlop={6}
                          accessibilityLabel={`Delete bookmark ${bm.label}`}
                        >
                          <Ionicons name="close" size={12} color={palette.textMuted} />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  headerTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  attachedBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: 120,
  },
  attachedText: {
    fontSize: 10,
    fontWeight: '700',
  },
  bookmarkCount: {
    fontSize: 10,
    fontWeight: '600',
  },
  body: {
    marginTop: 9,
    gap: 8,
  },
  errorText: {
    fontSize: 11,
    lineHeight: 16,
  },
  attachBox: {
    gap: 8,
  },
  urlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  urlInput: {
    flex: 1,
    height: 36,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    fontSize: 12,
  },
  attachBtn: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  pickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 36,
    borderWidth: 1,
    borderRadius: 8,
  },
  pickBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  activeWrap: {
    gap: 8,
  },
  playerBox: {
    gap: 6,
  },
  fileHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fileName: {
    fontSize: 11,
    fontWeight: '600',
    flex: 1,
  },
  videoFrame: {
    width: '100%',
    aspectRatio: 16 / 9,
    maxHeight: 210,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    backgroundColor: '#000',
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  slider: {
    flex: 1,
    height: 26,
  },
  timeText: {
    fontSize: 10,
    fontWeight: '700',
    minWidth: 32,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  playText: {
    fontSize: 11,
    fontWeight: '700',
  },
  iconChip: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 'auto',
  },
  speedChip: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  bookmarksSection: {
    gap: 6,
  },
  bookmarksHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bookmarksTitle: {
    fontSize: 11,
    fontWeight: '700',
  },
  bookmarkActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  smallChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  smallChipText: {
    fontSize: 10,
    fontWeight: '700',
  },
  pinEditor: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    gap: 6,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 6,
  },
  suggestChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  suggestText: {
    fontSize: 11,
    fontWeight: '600',
  },
  bookmarkList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  bookmarkChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  bookmarkTap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  bmTime: {
    fontSize: 10,
    fontWeight: '800',
  },
  bmLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
});
