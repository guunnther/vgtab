import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { buildAlphaTabHtml } from '@/lib/alphatabHtml';
import type {
  HiddenSynthBridgeHandle,
  HiddenSynthBridgeProps,
} from './HiddenSynthBridge';

/**
 * Headless Android/iOS AlphaSynth bridge powered by bundled `sonivox.sf3`.
 * Renders zero visible UI while playing compiled alphaTex from ASCII tabs
 * and streaming bar/time cursor updates back to `AsciiTabReader`.
 */
export const HiddenSynthBridge = forwardRef<
  HiddenSynthBridgeHandle,
  HiddenSynthBridgeProps
>(function HiddenSynthBridge(
  {
    alphaTex,
    looping,
    metronome,
    countIn,
    onPlayerReady,
    onPlayingChange,
    onBarChange,
    onPositionChange,
    onCursorChange,
    onError,
  },
  ref,
) {
  const webViewRef = useRef<WebView>(null);
  const [ready, setReady] = useState(false);

  const inlineHtml = useMemo(
    () => buildAlphaTabHtml(true, { headless: true }),
    [],
  );

  const send = useCallback((payload: Record<string, unknown>) => {
    const serialized = JSON.stringify(JSON.stringify(payload));
    webViewRef.current?.injectJavaScript(
      `window.__vgtabReceive && window.__vgtabReceive(${serialized}); true;`,
    );
  }, []);

  useImperativeHandle(ref, () => ({
    playPause: () => send({ type: 'playPause' }),
    stop: () => send({ type: 'stop' }),
    seekTime: (ms: number) => send({ type: 'seekTime', payload: Math.max(0, ms) }),
    setLoop: (v: boolean) => send({ type: 'setLoop', payload: v }),
    setMetronome: (v: boolean) => send({ type: 'setMetronome', payload: v }),
    setCountIn: (v: boolean) => send({ type: 'setCountIn', payload: v }),
    setSpeed: (v: number) => send({ type: 'setSpeed', payload: v }),
  }));

  useEffect(() => {
    if (!ready || !alphaTex) return;
    send({ type: 'loadAlphaTex', payload: alphaTex });
  }, [ready, alphaTex, send]);

  useEffect(() => {
    if (!ready) return;
    send({ type: 'setLoop', payload: looping });
  }, [ready, looping, send]);

  useEffect(() => {
    if (!ready) return;
    send({ type: 'setMetronome', payload: metronome });
  }, [ready, metronome, send]);

  useEffect(() => {
    if (!ready) return;
    send({ type: 'setCountIn', payload: countIn });
  }, [ready, countIn, send]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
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
        else if (msg.type === 'playerReady') onPlayerReady?.(true);
        else if (msg.type === 'playerState') onPlayingChange?.(Boolean(msg.playing));
        else if (msg.type === 'barChanged') onBarChange?.(msg.barIndex ?? -1);
        else if (msg.type === 'position') {
          onPositionChange?.(msg.currentTime ?? 0, msg.endTime ?? 0);
          onCursorChange?.({
            currentTime: msg.currentTime ?? 0,
            endTime: msg.endTime ?? 0,
            barIndex: msg.barIndex ?? -1,
            barProgress: msg.barProgress ?? 0,
            barDurationMs: msg.barDurationMs ?? 2000,
            playbackSpeed: msg.playbackSpeed ?? 1,
            totalBars: msg.totalBars ?? 0,
          });
        } else if (msg.type === 'error') {
          onError?.(msg.message ?? 'Synth error');
        }
      } catch {
        // Ignore malformed messages
      }
    },
    [onPlayerReady, onPlayingChange, onBarChange, onPositionChange, onCursorChange, onError],
  );

  if (!alphaTex) return null;

  return (
    <View style={styles.hidden} pointerEvents="none">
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
        onMessage={handleMessage}
        style={styles.webview}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  hidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    left: -10,
    top: -10,
    overflow: 'hidden',
  },
  webview: {
    width: 1,
    height: 1,
  },
});
