import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { buildAlphaTabHtml } from '@/lib/alphatabHtml';
import { resolveApiAssetUrl } from '@/lib/api';
import type { GuitarProViewerProps } from './GuitarProViewer';

/**
 * Android/iOS Guitar Pro Viewer powered by alphaTab inside react-native-webview.
 * Loads self-contained inline HTML via `source={{ html }}` so Android release builds
 * never break on local asset file paths.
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
  const [error, setError] = useState<string | null>(null);

  // Build inline HTML once on mount; live theme toggles use postMessage
  const inlineHtml = useMemo(() => buildAlphaTabHtml(isDarkMode), []);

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
        message?: string;
      };
      if (msg.type === 'ready') {
        setReady(true);
      } else if (msg.type === 'rendered') {
        setLoadingScore(false);
      } else if (msg.type === 'playerReady') {
        setPlayerReady(true);
      } else if (msg.type === 'playerState') {
        setPlaying(Boolean(msg.playing));
      } else if (msg.type === 'error') {
        setLoadingScore(false);
        setError(msg.message ?? 'Failed to render Guitar Pro file.');
      }
    } catch {
      // Ignore malformed messages
    }
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      <View style={styles.webviewWrap}>
        <WebView
          ref={webViewRef}
          originWhitelist={['*']}
          source={{ html: inlineHtml, baseUrl: 'https://cdn.jsdelivr.net/' }}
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
            <Text style={[styles.overlayText, { color: palette.textMuted }]}>
              {error}
            </Text>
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
              color={playing ? '#0B0E14' : palette.accent}
            />
            <Text
              style={[
                styles.playLabel,
                { color: playing ? '#0B0E14' : palette.accent },
              ]}
            >
              {playing ? 'Pause' : 'Play'}
            </Text>
          </Pressable>

          <View style={styles.tempoWrap}>
            <Text style={[styles.tempoLabel, { color: palette.textMuted }]}>
              {Math.round(tempoScale * 100)}%
            </Text>
            <Slider
              style={styles.slider}
              minimumValue={0.5}
              maximumValue={1.5}
              step={0.05}
              value={tempoScale}
              onValueChange={(v) => {
                setTempoScale(v);
                sendToWebView({ type: 'setSpeed', payload: v });
              }}
              minimumTrackTintColor={palette.accent}
              maximumTrackTintColor={palette.border}
              thumbTintColor={palette.accent}
            />
          </View>

          <Pressable
            onPress={toggleDarkMode}
            style={[styles.iconBtn, { borderColor: palette.border }]}
          >
            <Ionicons
              name={isDarkMode ? 'moon' : 'contrast-outline'}
              size={16}
              color={palette.textSecondary}
            />
          </Pressable>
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
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  playLabel: { fontSize: 13, fontWeight: '700' },
  tempoWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  tempoLabel: { fontSize: 12, fontWeight: '600', minWidth: 38, textAlign: 'right' },
  slider: { flex: 1, height: 28 },
  iconBtn: {
    height: 34,
    width: 34,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
