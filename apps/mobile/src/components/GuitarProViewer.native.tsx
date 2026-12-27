import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { buildAlphaTabHtml } from '@/lib/alphatabHtml';
import { resolveApiAssetUrl } from '@/lib/api';
import { useSmoothPlayback } from '@/lib/useSmoothPlayback';
import type { GuitarProViewerProps } from './GuitarProViewer';

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Android/iOS Guitar Pro Viewer powered by bundled offline alphaTab + sonivox.sf3
 * inside react-native-webview (`WebAudioScriptProcessor` for reliable Android audio).
 */
export function GuitarProViewer({
  fileUrl,
  base64Data,
  title,
  isDarkMode,
}: GuitarProViewerProps) {
  const { palette, toggleDarkMode } = useReaderPrefs();
  const insets = useSafeAreaInsets();
  const webViewRef = useRef<WebView>(null);

  const [ready, setReady] = useState(false);
  const [loadingScore, setLoadingScore] = useState(true);
  const [playerReady, setPlayerReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [tempoScale, setTempoScale] = useState(1);
  const [looping, setLooping] = useState(false);
  const [metronome, setMetronome] = useState(false);
  const [countIn, setCountIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const smoothPlayback = useSmoothPlayback(playing);
  const lastSpeedSentRef = useRef(0);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (playing) {
      activateKeepAwakeAsync('vgtab-gp-reader').catch(() => undefined);
    } else {
      deactivateKeepAwake('vgtab-gp-reader').catch(() => undefined);
    }
    return () => {
      deactivateKeepAwake('vgtab-gp-reader').catch(() => undefined);
    };
  }, [playing]);

  const inlineHtml = useMemo(() => buildAlphaTabHtml(isDarkMode, { headless: false }), []);

  const sendToWebView = useCallback((payload: Record<string, unknown>) => {
    const serialized = JSON.stringify(JSON.stringify(payload));
    webViewRef.current?.injectJavaScript(
      `window.__vgtabReceive && window.__vgtabReceive(${serialized}); true;`,
    );
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (base64Data) {
      setLoadingScore(true);
      setError(null);
      sendToWebView({ type: 'loadBase64', payload: base64Data });
    } else if (fileUrl) {
      setLoadingScore(true);
      setError(null);
      sendToWebView({ type: 'loadUrl', payload: resolveApiAssetUrl(fileUrl) });
    } else {
      setLoadingScore(false);
      setError('No Guitar Pro file source provided.');
    }
  }, [ready, base64Data, fileUrl, sendToWebView]);

  useEffect(() => {
    if (!ready) return;
    sendToWebView({ type: 'setTheme', dark: isDarkMode });
  }, [ready, isDarkMode, sendToWebView]);

  const handleMessage = useCallback((event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as {
        type: string;
        playing?: boolean;
        barIndex?: number;
        barProgress?: number;
        barDurationMs?: number;
        playbackSpeed?: number;
        totalBars?: number;
        currentTime?: number;
        endTime?: number;
        message?: string;
      };
      if (msg.type === 'ready') setReady(true);
      else if (msg.type === 'rendered') setLoadingScore(false);
      else if (msg.type === 'playerReady') setPlayerReady(true);
      else if (msg.type === 'playerState') setPlaying(Boolean(msg.playing));
      else if (msg.type === 'position') {
        smoothPlayback.updateFromEngine({
          currentTime: msg.currentTime ?? 0,
          endTime: msg.endTime ?? 0,
          barIndex: msg.barIndex ?? -1,
          barProgress: msg.barProgress ?? 0,
          barDurationMs: msg.barDurationMs ?? 2000,
          playbackSpeed: msg.playbackSpeed ?? 1,
          totalBars: msg.totalBars ?? 0,
        });
      } else if (msg.type === 'error') {
        setLoadingScore(false);
        setError(msg.message ?? 'Failed to render Guitar Pro file.');
      }
    } catch {
      // Ignore malformed messages
    }
  }, [smoothPlayback.updateFromEngine]);

  const songProgress =
    smoothPlayback.smoothEndMs > 0
      ? Math.max(0, Math.min(1, smoothPlayback.smoothTimeMs / smoothPlayback.smoothEndMs))
      : 0;

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      <View style={styles.webviewWrap}>
        <WebView
          ref={webViewRef}
          originWhitelist={['*']}
          allowFileAccess
          allowFileAccessFromFileURLs
          allowUniversalAccessFromFileURLs
          mediaPlaybackRequiresUserAction={false}
          source={{ html: inlineHtml, baseUrl: 'file:///android_asset/alphatab/' }}
          javaScriptEnabled
          domStorageEnabled
          mixedContentMode="always"
          onMessage={handleMessage}
          style={{ flex: 1, backgroundColor: palette.bg }}
        />

        {loadingScore && !error ? (
          <View style={[styles.overlay, { backgroundColor: palette.bg }]}>
            <ActivityIndicator size="small" color={palette.accent} />
            <Text style={[styles.overlayText, { color: palette.textMuted }]}>
              Rendering {title}…
            </Text>
          </View>
        ) : null}

        {error ? (
          <View style={[styles.overlay, { backgroundColor: palette.bg }]}>
            <Ionicons name="alert-circle-outline" size={28} color={palette.warning} />
            <Text style={[styles.errorTitle, { color: palette.text }]}>
              Guitar Pro Preview Unavailable
            </Text>
            <Text style={[styles.overlayText, { color: palette.textMuted }]}>{error}</Text>
          </View>
        ) : null}
      </View>

      <View
        style={[
          styles.toolbar,
          {
            backgroundColor: palette.toolbarBg,
            borderTopColor: palette.border,
            paddingBottom: Math.max(insets.bottom, 10),
          },
        ]}
      >
        <View
          pointerEvents="none"
          style={[styles.edgeProgressTrack, { backgroundColor: palette.border }]}
        >
          <View
            style={[
              styles.edgeProgressFill,
              {
                width: `${Math.round(songProgress * 1000) / 10}%`,
                backgroundColor: palette.accentAlt,
              },
            ]}
          />
        </View>

        <View style={styles.progressRow}>
          <Text style={[styles.progressTime, { color: palette.textMuted }]}>
            {formatMs(smoothPlayback.smoothTimeMs)}
          </Text>
          <Slider
            style={styles.slider}
            minimumValue={0}
            maximumValue={Math.max(1000, smoothPlayback.smoothEndMs)}
            value={Math.min(
              smoothPlayback.smoothTimeMs,
              Math.max(1000, smoothPlayback.smoothEndMs),
            )}
            disabled={!playerReady}
            onSlidingStart={(v) => smoothPlayback.previewSeekMs(v)}
            onValueChange={(v) => smoothPlayback.previewSeekMs(v)}
            onSlidingComplete={(v) => {
              sendToWebView({ type: 'seekTime', payload: v });
              smoothPlayback.finishSeek(v);
            }}
            minimumTrackTintColor={palette.accentAlt}
            maximumTrackTintColor={palette.border}
            thumbTintColor={palette.accentAlt}
            accessibilityLabel="Guitar Pro playback progress"
          />
          <Text style={[styles.progressTime, { color: palette.textMuted, textAlign: 'right' }]}>
            {formatMs(smoothPlayback.smoothEndMs)}
          </Text>
        </View>

        <View style={styles.row}>
          <Pressable
            onPress={() => sendToWebView({ type: 'playPause' })}
            disabled={!playerReady}
            style={[
              styles.playBtn,
              {
                backgroundColor: playing ? palette.accent : palette.accentSoft,
                borderColor: palette.accent,
                opacity: playerReady ? 1 : 0.5,
              },
            ]}
          >
            <Ionicons
              name={playing ? 'pause' : 'play'}
              size={16}
              color={playing ? palette.onAccent : palette.accent}
            />
            <Text style={[styles.playLabel, { color: playing ? palette.onAccent : palette.accent }]}>
              {playing ? 'Pause' : 'Play'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              sendToWebView({ type: 'stop' });
              smoothPlayback.reset();
            }}
            disabled={!playerReady}
            style={[styles.iconBtn, { borderColor: palette.border, opacity: playerReady ? 1 : 0.5 }]}
          >
            <Ionicons name="stop" size={15} color={palette.textSecondary} />
          </Pressable>

          <Pressable
            onPress={() => {
              const next = !looping;
              setLooping(next);
              sendToWebView({ type: 'setLoop', payload: next });
            }}
            style={[
              styles.chipBtn,
              {
                borderColor: looping ? palette.accent : palette.border,
                backgroundColor: looping ? palette.accentSoft : 'transparent',
              },
            ]}
          >
            <Ionicons name="repeat" size={14} color={looping ? palette.accent : palette.textMuted} />
          </Pressable>

          <Pressable
            onPress={() => {
              const next = !metronome;
              setMetronome(next);
              sendToWebView({ type: 'setMetronome', payload: next });
            }}
            style={[
              styles.chipBtn,
              {
                borderColor: metronome ? palette.accentAlt : palette.border,
                backgroundColor: metronome ? palette.accentAltSoft : 'transparent',
              },
            ]}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: metronome ? palette.accentAlt : palette.textMuted }}>
              Met
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              const next = !countIn;
              setCountIn(next);
              sendToWebView({ type: 'setCountIn', payload: next });
            }}
            style={[
              styles.chipBtn,
              {
                borderColor: countIn ? palette.accent : palette.border,
                backgroundColor: countIn ? palette.accentSoft : 'transparent',
              },
            ]}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: countIn ? palette.accent : palette.textMuted }}>
              1-4
            </Text>
          </Pressable>

          <Pressable
            onPress={toggleDarkMode}
            style={[styles.iconBtn, { borderColor: palette.border, marginLeft: 'auto' }]}
          >
            <Ionicons
              name={isDarkMode ? 'moon' : 'contrast-outline'}
              size={15}
              color={palette.textSecondary}
            />
          </Pressable>
        </View>

        <View style={styles.tempoRow}>
          <Text style={[styles.tempoLabel, { color: palette.textMuted }]}>
            {smoothPlayback.totalBars > 0 && smoothPlayback.barIndex >= 0
              ? `Bar ${smoothPlayback.barIndex + 1}/${smoothPlayback.totalBars}`
              : 'Tempo'}
          </Text>
          <Slider
            style={styles.slider}
            minimumValue={0.5}
            maximumValue={1.5}
            step={0.05}
            value={tempoScale}
            onValueChange={(v) => {
              setTempoScale(v);
              const now = Date.now();
              if (now - lastSpeedSentRef.current > 80) {
                lastSpeedSentRef.current = now;
                sendToWebView({ type: 'setSpeed', payload: v });
              }
            }}
            onSlidingComplete={(v) => {
              setTempoScale(v);
              sendToWebView({ type: 'setSpeed', payload: v });
            }}
            minimumTrackTintColor={palette.accent}
            maximumTrackTintColor={palette.border}
            thumbTintColor={palette.accent}
          />
          <Text style={[styles.tempoValue, { color: palette.textSecondary }]}>
            {Math.round(tempoScale * 100)}%
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  webviewWrap: { flex: 1, position: 'relative' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 24,
  },
  errorTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  overlayText: { fontSize: 13, textAlign: 'center' },
  toolbar: {
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 8,
    gap: 4,
    position: 'relative',
  },
  edgeProgressTrack: {
    position: 'absolute',
    top: -1,
    left: 0,
    right: 0,
    height: 3,
  },
  edgeProgressFill: {
    height: '100%',
  },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  progressTime: { fontSize: 10, fontWeight: '700', minWidth: 30 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  playLabel: { fontSize: 13, fontWeight: '700' },
  iconBtn: {
    height: 32,
    width: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipBtn: {
    height: 32,
    minWidth: 34,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tempoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tempoLabel: { fontSize: 11, fontWeight: '600', minWidth: 66 },
  slider: { flex: 1, height: 28 },
  tempoValue: { fontSize: 11, fontWeight: '700', minWidth: 36, textAlign: 'right' },
});
