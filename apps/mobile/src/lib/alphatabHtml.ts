/**
 * Inline self-contained HTML page for alphaTab inside react-native-webview.
 * Loads local bundled assets from `file:///android_asset/alphatab/` (copied by
 * `plugins/withAlphaTabAssets.js`) so score rendering AND audio synthesis work
 * 100% offline on Android with zero CDN dependency.
 */
export function buildAlphaTabHtml(
  isDarkMode: boolean,
  options: { headless?: boolean } = {},
): string {
  const headless = Boolean(options.headless);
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
  <title>VGTab Audio Engine</title>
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
      padding: 18px;
      text-align: center;
      color: ${muted};
      font-size: 13px;
      display: ${headless ? 'none' : 'block'};
    }
    #alphaTab {
      width: 100%;
      padding: ${headless ? '0' : '8px 4px 28px'};
      ${headless ? 'height: 1px; overflow: hidden; opacity: 0;' : ''}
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
  <script src="file:///android_asset/alphatab/alphaTab.min.js"></script>
</head>
<body>
  <div id="status">Initializing Guitar Pro engine…</div>
  <div id="alphaTab"></div>
  <script>
    (function () {
      var statusEl = document.getElementById('status');
      var container = document.getElementById('alphaTab');
      var api = null;
      var lastBarIndex = -1;
      var lastPosEmit = 0;

      function post(payload) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      }

      function applyTheme(dark) {
        document.body.style.background = dark ? '#0B0E14' : '#FFFFFF';
        document.body.style.color = dark ? '#F1F5F9' : '#0F172A';
        if (!api || ${headless ? 'true' : 'false'}) return;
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

      function resumeAudio() {
        try {
          var ctx = api && api.player && api.player.output && api.player.output.context;
          if (ctx && ctx.state === 'suspended' && ctx.resume) {
            ctx.resume();
          }
        } catch (e) {}
      }

      function init() {
        if (!window.alphaTab) {
          statusEl.textContent = 'Offline alphaTab bundle unavailable.';
          post({ type: 'error', message: 'alphaTab failed to load from Android assets.' });
          return;
        }
        try {
          var viewportW = window.innerWidth || 360;
          var responsiveScale = viewportW < 500 ? 0.68 : 0.9;

          api = new alphaTab.AlphaTabApi(container, {
            core: {
              engine: 'svg',
              useWorkers: false,
              fontDirectory: 'file:///android_asset/alphatab/font/',
            },
            display: {
              layoutMode: alphaTab.LayoutMode.Page,
              scale: ${headless ? '0.5' : 'responsiveScale'},
              stretchForce: 0.85,
              padding: [12, 6, 12, 6],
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
              enableCursor: ${headless ? 'false' : 'true'},
              enableUserInteraction: ${headless ? 'false' : 'true'},
              outputMode: alphaTab.synth.PlayerOutputMode.WebAudioScriptProcessor,
              soundFont: 'file:///android_asset/alphatab/soundfont/sonivox.sf3',
              scrollMode: alphaTab.ScrollMode.Off,
            }
          });

          api.renderStarted.on(function () {
            if (!${headless ? 'true' : 'false'}) {
              statusEl.textContent = 'Rendering tablature…';
              statusEl.style.display = 'block';
            }
          });
          api.renderFinished.on(function () {
            statusEl.style.display = 'none';
            post({ type: 'rendered' });
          });
          api.scoreLoaded.on(function (score) {
            lastBarIndex = -1;
            post({
              type: 'loaded',
              title: score.title || '',
              tempo: score.tempo || 120,
              bars: (score.masterBars && score.masterBars.length) || 0,
              tracks: (score.tracks || []).map(function (t) { return t.name; }),
            });
          });
          api.playerReady.on(function () {
            post({ type: 'playerReady' });
          });
          api.playerStateChanged.on(function (e) {
            post({ type: 'playerState', playing: e.state === 1 });
          });
          api.playerPositionChanged.on(function (e) {
            var now = Date.now();
            if (now - lastPosEmit > 180) {
              lastPosEmit = now;
              post({
                type: 'position',
                currentTime: e.currentTime || 0,
                endTime: e.endTime || 0,
              });
            }
          });
          api.playedBeatChanged.on(function (beat) {
            try {
              var barIdx = beat && beat.voice && beat.voice.bar ? beat.voice.bar.index : -1;
              if (barIdx >= 0 && barIdx !== lastBarIndex) {
                lastBarIndex = barIdx;
                post({ type: 'barChanged', barIndex: barIdx });
              }
            } catch (e) {}
          });
          api.error.on(function (err) {
            statusEl.textContent = 'Unable to load audio/tablature.';
            post({ type: 'error', message: String(err && err.message ? err.message : err) });
          });

          statusEl.textContent = 'Ready';
          post({ type: 'ready' });
        } catch (err) {
          statusEl.textContent = 'Renderer initialization failed.';
          post({ type: 'error', message: String(err && err.message ? err.message : err) });
        }
      }

      function handleMessage(raw) {
        try {
          var msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (!msg || !msg.type || !api) return;
          if (msg.type === 'loadBase64') {
            var binary = atob(msg.payload);
            var bytes = new Uint8Array(binary.length);
            for (var i = 0; i < binary.length; i++) {
              bytes[i] = binary.charCodeAt(i);
            }
            lastBarIndex = -1;
            api.load(bytes);
          } else if (msg.type === 'loadUrl') {
            lastBarIndex = -1;
            api.load(msg.payload);
          } else if (msg.type === 'loadAlphaTex') {
            lastBarIndex = -1;
            api.tex(msg.payload);
          } else if (msg.type === 'playPause') {
            resumeAudio();
            api.playPause();
          } else if (msg.type === 'stop') {
            api.stop();
            lastBarIndex = -1;
            post({ type: 'barChanged', barIndex: -1 });
          } else if (msg.type === 'setSpeed') {
            api.playbackSpeed = Number(msg.payload) || 1;
          } else if (msg.type === 'setLoop') {
            api.isLooping = Boolean(msg.payload);
          } else if (msg.type === 'setMetronome') {
            api.metronomeVolume = msg.payload ? 1 : 0;
          } else if (msg.type === 'setCountIn') {
            api.countInVolume = msg.payload ? 1 : 0;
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
