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
import type { ToneProfileId } from '@vgtab/shared';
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
    toneProfile = 'acoustic-room',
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
  const lastLoopRef = useRef<{ startBar: number; endBar: number } | null>(null);
  const pendingExportsRef = useRef<
    Map<string, { resolve: (data: string) => void; reject: (err: Error) => void; timer: ReturnType<typeof setTimeout> }>
  >(new Map());

  useEffect(() => {
    const pending = pendingExportsRef.current;
    return () => {
      for (const [, entry] of pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error('Audio bridge unmounted before export completed.'));
      }
      pending.clear();
    };
  }, []);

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
    pause: () => send({ type: 'pause' }),
    stop: () => send({ type: 'stop' }),
    seekTime: (ms: number) => send({ type: 'seekTime', payload: Math.max(0, ms) }),
    setLoop: (v: boolean) => send({ type: 'setLoop', payload: v }),
    setLoopRange: (startBar: number | null, endBar: number | null) => {
      lastLoopRef.current =
        startBar !== null && endBar !== null ? { startBar, endBar } : null;
      send({ type: 'setLoopRange', startBar, endBar });
    },
    setMetronome: (v: boolean) => send({ type: 'setMetronome', payload: v }),
    setCountIn: (v: boolean) => send({ type: 'setCountIn', payload: v }),
    setSpeed: (v: number) => send({ type: 'setSpeed', payload: v }),
    setToneProfile: (profile: ToneProfileId) => send({ type: 'setToneProfile', payload: profile }),
    exportScore: (format: 'gp' | 'mid' | 'tex') =>
      new Promise<string>((resolve, reject) => {
        if (!ready) {
          reject(new Error('Score engine is still loading.'));
          return;
        }
        const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const timer = setTimeout(() => {
          pendingExportsRef.current.delete(requestId);
          reject(new Error('Export timed out.'));
        }, 15_000);
        pendingExportsRef.current.set(requestId, { resolve, reject, timer });
        send({ type: 'exportScore', requestId, format });
      }),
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

  useEffect(() => {
    if (!ready) return;
    send({ type: 'setToneProfile', payload: toneProfile });
  }, [ready, toneProfile, send]);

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
          requestId?: string;
          base64?: string;
          text?: string;
          error?: string;
          message?: string;
        };
        if (msg.type === 'ready') setReady(true);
        else if (msg.type === 'exported' && msg.requestId) {
          const entry = pendingExportsRef.current.get(msg.requestId);
          if (entry) {
            clearTimeout(entry.timer);
            pendingExportsRef.current.delete(msg.requestId);
            if (msg.error) entry.reject(new Error(msg.error));
            else entry.resolve(msg.text ?? msg.base64 ?? '');
          }
        }
        else if (msg.type === 'playerReady') {
          if (lastLoopRef.current) {
            send({
              type: 'setLoopRange',
              startBar: lastLoopRef.current.startBar,
              endBar: lastLoopRef.current.endBar,
            });
          }
          onPlayerReady?.(true);
        }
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
    [send, onPlayerReady, onPlayingChange, onBarChange, onPositionChange, onCursorChange, onError],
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
