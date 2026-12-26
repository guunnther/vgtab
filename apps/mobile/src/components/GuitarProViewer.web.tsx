import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { resolveApiAssetUrl } from '@/lib/api';
import type { GuitarProViewerProps } from './GuitarProViewer';

let alphaTabScriptPromise: Promise<any> | null = null;

function loadAlphaTabBrowserScript(): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser window unavailable'));
  }
  const win = window as any;
  if (win.alphaTab?.AlphaTabApi) {
    return Promise.resolve(win.alphaTab);
  }
  if (alphaTabScriptPromise) return alphaTabScriptPromise;

  alphaTabScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-vgtab-alphatab]');
    if (existing) {
      existing.addEventListener('load', () => resolve(win.alphaTab));
      existing.addEventListener('error', () =>
        reject(new Error('Failed to load local alphaTab script')),
      );
      return;
    }

    const script = document.createElement('script');
    script.src = '/alphatab/alphaTab.min.js';
    script.async = true;
    script.setAttribute('data-vgtab-alphatab', '1');
    script.onload = () => {
      if (win.alphaTab?.AlphaTabApi) {
        resolve(win.alphaTab);
      } else {
        reject(new Error('alphaTab loaded without exposing window.alphaTab'));
      }
    };
    script.onerror = () => {
      alphaTabScriptPromise = null;
      reject(new Error('Failed to load /alphatab/alphaTab.min.js'));
    };
    document.head.appendChild(script);
  });

  return alphaTabScriptPromise;
}

/**
 * Web Guitar Pro Viewer powered by the local browser UMD build of alphaTab
 * served from `/alphatab/alphaTab.min.js` (avoids Metro `import.meta` issues
 * and works offline with bundled Bravura fonts).
 */
export function GuitarProViewer({
  fileUrl,
  base64Data,
  title,
  isDarkMode,
}: GuitarProViewerProps) {
  const { palette, toggleDarkMode } = useReaderPrefs();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<any>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [playerReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [tempoScale, setTempoScale] = useState(1);
  const [scoreMeta, setScoreMeta] = useState<{ title?: string; tempo?: number } | null>(null);

  useEffect(() => {
    let disposed = false;
    let resizeObserver: ResizeObserver | null = null;
    let lastWidth = 0;

    async function mountAlphaTab() {
      if (!hostRef.current) return;
      setStatus('loading');
      setErrorMsg(null);

      try {
        const alphaTab = await loadAlphaTabBrowserScript();
        if (disposed || !hostRef.current) return;

        hostRef.current.innerHTML = '';

        const containerW = hostRef.current.clientWidth || 360;
        const responsiveScale = containerW < 500 ? 0.65 : 0.92;

        const api = new alphaTab.AlphaTabApi(hostRef.current, {
          core: {
            engine: 'svg',
            useWorkers: false,
            fontDirectory: '/alphatab/font/',
          },
          display: {
            layoutMode: alphaTab.LayoutMode.Page,
            scale: responsiveScale,
            stretchForce: 0.85,
            padding: [16, 8, 16, 8],
            resources: {
              mainGlyphColor: isDarkMode ? '#E2E8F0' : '#0F172A',
              secondaryGlyphColor: isDarkMode ? '#94A3B8' : '#475569',
              staffLineColor: isDarkMode ? '#475569' : '#64748B',
              barSeparatorColor: isDarkMode ? '#64748B' : '#334155',
              scoreInfoColor: isDarkMode ? '#F1F5F9' : '#0F172A',
              barNumberColor: isDarkMode ? '#38BDF8' : '#0284C7',
            },
          },
          player: {
            enablePlayer: false,
          },
        });

        apiRef.current = api;

        api.renderFinished.on(() => {
          if (!disposed) setStatus('ready');
        });

        api.scoreLoaded.on((score: any) => {
          if (!disposed) {
            setScoreMeta({ title: score.title, tempo: score.tempo });
          }
        });

        api.error.on((err: unknown) => {
          if (!disposed) {
            setStatus('error');
            setErrorMsg(err instanceof Error ? err.message : String(err));
          }
        });

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver((entries) => {
            const w = Math.round(entries[0]?.contentRect?.width ?? 0);
            if (w > 0 && Math.abs(w - lastWidth) > 8) {
              lastWidth = w;
              try {
                api.render();
              } catch {
                // Ignore transient resize errors before initial load
              }
            }
          });
          resizeObserver.observe(hostRef.current);
        }

        if (base64Data) {
          const binary = atob(base64Data);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          api.load(bytes);
        } else if (fileUrl) {
          const resolvedUrl = resolveApiAssetUrl(fileUrl);
          const res = await fetch(resolvedUrl);
          if (!res.ok) {
            throw new Error(`Failed to fetch Guitar Pro file (HTTP ${res.status})`);
          }
          const buffer = await res.arrayBuffer();
          api.load(new Uint8Array(buffer));
        } else {
          throw new Error('No Guitar Pro file source provided.');
        }
      } catch (err) {
        if (!disposed) {
          setStatus('error');
          setErrorMsg(err instanceof Error ? err.message : String(err));
        }
      }
    }

    mountAlphaTab();

    return () => {
      disposed = true;
      if (resizeObserver) resizeObserver.disconnect();
      if (apiRef.current) {
        try {
          apiRef.current.destroy();
        } catch {
          // Ignore teardown errors
        }
        apiRef.current = null;
      }
    };
  }, [fileUrl, base64Data, isDarkMode]);

  const handleTogglePlay = () => {
    if (!apiRef.current || !playerReady) return;
    apiRef.current.playPause();
    setPlaying((p) => !p);
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={[styles.metaBanner, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Ionicons name="musical-notes-outline" size={16} color={palette.accentAlt} />
          <Text style={[styles.metaText, { color: palette.textSecondary }]}>
            {scoreMeta?.title || title}
            {scoreMeta?.tempo ? ` • ${scoreMeta.tempo} BPM` : ''}
            {' • alphaTab SVG Tablature'}
          </Text>
        </View>

        {status === 'loading' ? (
          <View style={styles.stateBox}>
            <ActivityIndicator size="small" color={palette.accent} />
            <Text style={[styles.stateText, { color: palette.textMuted }]}>
              Rendering Guitar Pro score…
            </Text>
          </View>
        ) : null}

        {status === 'error' ? (
          <View
            style={[
              styles.errorBox,
              { backgroundColor: palette.surface, borderColor: palette.warning },
            ]}
          >
            <Ionicons name="alert-circle-outline" size={24} color={palette.warning} />
            <Text style={[styles.errorTitle, { color: palette.text }]}>
              Could not render Guitar Pro file
            </Text>
            <Text style={[styles.stateText, { color: palette.textMuted }]}>
              {errorMsg}
            </Text>
          </View>
        ) : null}

        <View style={[styles.scoreCard, { backgroundColor: palette.tabStaffBg, borderColor: palette.border }]}>
          <div
            ref={hostRef}
            style={{
              width: '100%',
              minHeight: 240,
              overflowX: 'hidden',
            }}
          />
        </View>
      </ScrollView>

      <View
        style={[
          styles.toolbar,
          { backgroundColor: palette.toolbarBg, borderTopColor: palette.border },
        ]}
      >
        <View style={styles.row}>
          <Pressable
            onPress={handleTogglePlay}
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
                if (apiRef.current) {
                  apiRef.current.playbackSpeed = v;
                }
              }}
              minimumTrackTintColor={palette.accent}
              maximumTrackTintColor={palette.border}
              thumbTintColor={palette.accent}
              accessibilityLabel="Tempo slider"
            />
          </View>

          <Pressable
            onPress={toggleDarkMode}
            style={[styles.iconBtn, { borderColor: palette.border }]}
            accessibilityLabel="Toggle dark or light reader theme"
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
  container: { flex: 1, width: '100%' },
  scroll: { flex: 1 },
  scrollContent: {
    padding: 12,
    gap: 12,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
  },
  metaBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  scoreCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 8,
    width: '100%',
    overflow: 'hidden',
  },
  stateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 16,
  },
  stateText: { fontSize: 13, textAlign: 'center' },
  errorBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    gap: 8,
  },
  errorTitle: { fontSize: 15, fontWeight: '700' },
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
