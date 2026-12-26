/**
 * Inline self-contained HTML page for alphaTab inside react-native-webview.
 * Loading via `source={{ html }}` avoids Android local file/asset path issues.
 */
export function buildAlphaTabHtml(isDarkMode: boolean): string {
  const bg = isDarkMode ? '#0B0E14' : '#FFFFFF';
  const fg = isDarkMode ? '#F1F5F9' : '#0F172A';
  const muted = isDarkMode ? '#94A3B8' : '#475569';
  const mainGlyph = isDarkMode ? '#E2E8F0' : '#0F172A';
  const staffLine = isDarkMode ? '#475569' : '#64748B';
  const barSep = isDarkMode ? '#64748B' : '#334155';
  const accent = isDarkMode ? '#38BDF8' : '#0284C7';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <title>VGTab Guitar Pro Viewer</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      overflow-x: hidden;
      background: ${bg};
      color: ${fg};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    #status {
      padding: 20px;
      text-align: center;
      color: ${muted};
      font-size: 14px;
    }
    #alphaTab {
      width: 100%;
      padding: 8px 4px 24px;
    }
    .at-cursor-bar {
      background: rgba(56, 189, 248, 0.14);
    }
    .at-cursor-beat {
      background: ${accent};
      width: 2px;
    }
    .at-highlight * {
      fill: ${accent};
      stroke: ${accent};
    }
  </style>
  <script src="https://cdn.jsdelivr.net/npm/@coderline/alphatab@1.6.3/dist/alphaTab.min.js"></script>
</head>
<body>
  <div id="status">Initializing Guitar Pro renderer...</div>
  <div id="alphaTab"></div>
  <script>
    (function () {
      var statusEl = document.getElementById('status');
      var container = document.getElementById('alphaTab');
      var api = null;

      function post(payload) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      }

      function applyTheme(dark) {
        document.body.style.background = dark ? '#0B0E14' : '#FFFFFF';
        document.body.style.color = dark ? '#F1F5F9' : '#0F172A';
        if (!api) return;
        var res = api.settings.display.resources;
        res.mainGlyphColor = alphaTab.model.Color.fromJson(dark ? '#E2E8F0' : '#0F172A');
        res.secondaryGlyphColor = alphaTab.model.Color.fromJson(dark ? '#94A3B8' : '#475569');
        res.staffLineColor = alphaTab.model.Color.fromJson(dark ? '#475569' : '#64748B');
        res.barSeparatorColor = alphaTab.model.Color.fromJson(dark ? '#64748B' : '#334155');
        res.scoreInfoColor = alphaTab.model.Color.fromJson(dark ? '#F1F5F9' : '#0F172A');
        res.barNumberColor = alphaTab.model.Color.fromJson(dark ? '#38BDF8' : '#0284C7');
        api.updateSettings();
        api.render();
      }

      function init() {
        if (!window.alphaTab) {
          statusEl.textContent = 'alphaTab script unavailable offline.';
          post({ type: 'error', message: 'alphaTab failed to load inside WebView.' });
          return;
        }
        try {
          api = new alphaTab.AlphaTabApi(container, {
            core: {
              engine: 'svg',
              useWorkers: false,
            },
            display: {
              layoutMode: alphaTab.LayoutMode.Page,
              scale: 0.9,
              stretchForce: 0.85,
              resources: {
                mainGlyphColor: '${mainGlyph}',
                secondaryGlyphColor: '${muted}',
                staffLineColor: '${staffLine}',
                barSeparatorColor: '${barSep}',
                scoreInfoColor: '${fg}',
                barNumberColor: '${accent}',
              }
            },
            player: {
              enablePlayer: true,
              soundFont: 'https://cdn.jsdelivr.net/npm/@coderline/alphatab@1.6.3/dist/soundfont/sonivox.sf2',
              scrollMode: alphaTab.ScrollMode.Off,
            }
          });

          api.renderStarted.on(function () {
            statusEl.textContent = 'Rendering tablature...';
            statusEl.style.display = 'block';
          });
          api.renderFinished.on(function () {
            statusEl.style.display = 'none';
            post({ type: 'rendered' });
          });
          api.scoreLoaded.on(function (score) {
            post({
              type: 'loaded',
              title: score.title || '',
              artist: score.artist || '',
              tempo: score.tempo || 120,
              tracks: (score.tracks || []).map(function (t) { return t.name; }),
            });
          });
          api.playerStateChanged.on(function (e) {
            post({ type: 'playerState', playing: e.state === 1 });
          });
          api.playerReady.on(function () {
            post({ type: 'playerReady' });
          });
          api.error.on(function (err) {
            statusEl.textContent = 'Unable to render Guitar Pro file.';
            post({ type: 'error', message: String(err && err.message ? err.message : err) });
          });

          statusEl.textContent = 'Ready — waiting for tab data...';
          post({ type: 'ready' });
        } catch (err) {
          statusEl.textContent = 'Renderer initialization failed.';
          post({ type: 'error', message: String(err && err.message ? err.message : err) });
        }
      }

      function handleMessage(raw) {
        try {
          var msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (!msg || !msg.type) return;
          if (msg.type === 'loadBase64' && api) {
            var binary = atob(msg.payload);
            var bytes = new Uint8Array(binary.length);
            for (var i = 0; i < binary.length; i++) {
              bytes[i] = binary.charCodeAt(i);
            }
            api.load(bytes);
          } else if (msg.type === 'loadUrl' && api) {
            api.load(msg.payload);
          } else if (msg.type === 'playPause' && api) {
            api.playPause();
          } else if (msg.type === 'stop' && api) {
            api.stop();
          } else if (msg.type === 'setSpeed' && api) {
            api.playbackSpeed = Number(msg.payload) || 1;
          } else if (msg.type === 'setTheme') {
            applyTheme(Boolean(msg.dark));
          }
        } catch (err) {
          post({ type: 'error', message: String(err && err.message ? err.message : err) });
        }
      }

      window.addEventListener('message', function (e) { handleMessage(e.data); });
      document.addEventListener('message', function (e) { handleMessage(e.data); });
      window.__vgtabReceive = handleMessage;

      init();
    })();
  </script>
</body>
</html>`;
}
