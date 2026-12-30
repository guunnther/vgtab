import { ANDROID_IR_URLS, buildInlineDspToneRackJs } from './dspToneRack';

/**
 * Inline self-contained HTML page for alphaTab inside react-native-webview.
 *
 * Uses **zero-worker main-thread `alphaTab.synth.AlphaSynth`** + custom
 * `DspScriptProcessorOutput` (Web Audio Tone Rack + layered `sonivox.sf3` /
 * `vgtab-guitars-hd.sf3`) + `MidiFileGenerator` so audio synthesis works 100%
 * offline inside Android `file://` WebViews where `blob:` Web Workers and
 * `AudioWorklet` are blocked by Chromium security policy.
 *
 * NOTE: Asset URLs currently point at Android's `file:///android_asset/alphatab/`.
 * iOS native builds would require copying assets into the Xcode bundle and
 * resolving their path via `Platform.OS === 'ios'`.
 */
export function buildAlphaTabHtml(
  isDarkMode: boolean,
  options: { headless?: boolean } = {},
): string {
  const headless = Boolean(options.headless);
  const dspJs = buildInlineDspToneRackJs();
  const irUrlsJson = JSON.stringify(ANDROID_IR_URLS);
  const bg = isDarkMode ? '#120F0C' : '#FBF6EC';
  const fg = isDarkMode ? '#FEF3C7' : '#22180F';
  const muted = isDarkMode ? '#A8947A' : '#7C6850';
  const mainGlyph = isDarkMode ? '#FDE68A' : '#22180F';
  const staffLine = isDarkMode ? '#574534' : '#9A8468';
  const barSep = isDarkMode ? '#7C634A' : '#574534';
  const accent = isDarkMode ? '#F59E0B' : '#D97706';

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
      var output = null;
      var synth = null;
      var barStarts = [];
      var barDurations = [];
      var totalScoreTicks = 0;
      var lastEndTime = 0;
      var lastEndTick = 0;
      var lastBarIndex = -1;
      var lastPosEmit = 0;
      var playerReadySent = false;
      var soundFontLoaded = false;
      var sfStage = 'base';
      var soundFontLayer = 'base';
      var currentToneProfile = 'acoustic-room';
      var midiLoaded = false;
      var userLooping = false;
      var hasPlaybackRange = false;
      var visibleTrackIndex = 0;
      var trackBeatTables = [];
      var lastActiveNotesKey = '';
      var PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

      ${dspJs}

      function midiToPitchName(midi) {
        if (typeof midi !== 'number' || midi < 0 || isNaN(midi)) return '';
        return PITCH_NAMES[Math.round(midi) % 12] || '';
      }

      function buildTrackBeatTables(score) {
        var tables = [];
        var tracks = score && score.tracks ? score.tracks : [];
        for (var ti = 0; ti < tracks.length; ti++) {
          var t = tracks[ti];
          var entries = [];
          if (!t.isPercussion && t.staves && t.staves[0]) {
            var staff = t.staves[0];
            var strCount = (staff.tuning && staff.tuning.length) ? staff.tuning.length : 6;
            var bars = staff.bars || [];
            for (var bi = 0; bi < bars.length; bi++) {
              var voices = bars[bi].voices || [];
              for (var vi = 0; vi < voices.length; vi++) {
                var beats = voices[vi].beats || [];
                for (var ki = 0; ki < beats.length; ki++) {
                  var beat = beats[ki];
                  if (!beat || !beat.notes || beat.notes.length === 0) continue;
                  var notes = [];
                  for (var ni = 0; ni < beat.notes.length; ni++) {
                    var n = beat.notes[ni];
                    if (!n || !n.isStringed || isNaN(n.fret) || isNaN(n.string)) continue;
                    var strIdx = strCount - n.string;
                    if (strIdx < 0 || strIdx >= strCount) continue;
                    var kind = n.fret === 0 ? 'open' : ((n.isHarmonic || n.hasBend) ? 'special' : 'fretted');
                    notes.push({ stringIndex: strIdx, fret: n.fret, kind: kind });
                  }
                  if (notes.length > 0) {
                    var startTick = beat.absolutePlaybackStart || 0;
                    var durTick = beat.playbackDuration || 480;
                    entries.push({ tick: startTick, endTick: startTick + durTick, notes: notes });
                  }
                }
              }
            }
            entries.sort(function (a, b) { return a.tick - b.tick; });
          }
          tables.push(entries);
        }
        return tables;
      }

      function findNotesAtTick(trackIdx, tick) {
        var entries = trackBeatTables[trackIdx];
        if (!entries || entries.length === 0) return [];
        var lo = 0;
        var hi = entries.length - 1;
        var hit = -1;
        while (lo <= hi) {
          var mid = (lo + hi) >> 1;
          if (entries[mid].tick <= tick) {
            hit = mid;
            lo = mid + 1;
          } else {
            hi = mid - 1;
          }
        }
        if (hit < 0) return [];
        var entry = entries[hit];
        if (tick >= entry.tick && tick < entry.endTick) return entry.notes;
        return [];
      }

      function emitActiveNotes(tick, force) {
        var notes = findNotesAtTick(visibleTrackIndex, tick || 0);
        var key = visibleTrackIndex + ':' + notes.map(function (n) {
          return n.stringIndex + '_' + n.fret + '_' + n.kind;
        }).join(',');
        if (!force && key === lastActiveNotesKey) return;
        lastActiveNotesKey = key;
        post({ type: 'activeNotes', notes: notes, tick: tick || 0 });
      }

      function bytesToBase64(bytes) {
        var binary = '';
        var chunkSize = 0x8000;
        for (var i = 0; i < bytes.length; i += chunkSize) {
          var sub = bytes.subarray(i, i + chunkSize);
          binary += String.fromCharCode.apply(null, sub);
        }
        return btoa(binary);
      }

      function getTrackChannels(trackIndex) {
        if (!api || !api.score || !api.score.tracks) return [];
        var track = api.score.tracks[trackIndex];
        if (!track || !track.playbackInfo) return [];
        var out = [];
        var ch1 = track.playbackInfo.primaryChannel;
        var ch2 = track.playbackInfo.secondaryChannel;
        if (typeof ch1 === 'number' && ch1 >= 0) out.push(ch1);
        if (typeof ch2 === 'number' && ch2 >= 0 && ch2 !== ch1) out.push(ch2);
        return out;
      }

      function post(payload) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      }

      function checkReady() {
        if (soundFontLoaded && midiLoaded && !playerReadySent) {
          playerReadySent = true;
          post({ type: 'playerReady', soundFontLayer: soundFontLayer });
        }
      }

      function findBarIndex(tick) {
        if (!barStarts.length) return -1;
        var idx = 0;
        for (var i = 0; i < barStarts.length; i++) {
          if (barStarts[i] <= tick) idx = i;
          else break;
        }
        return idx;
      }

      function applyTheme(dark) {
        document.body.style.background = dark ? '#120F0C' : '#FBF6EC';
        document.body.style.color = dark ? '#FEF3C7' : '#22180F';
        if (!api || ${headless ? 'true' : 'false'}) return;
        var res = api.settings.display.resources;
        res.mainGlyphColor = alphaTab.model.Color.fromJson(dark ? '#FDE68A' : '#22180F');
        res.secondaryGlyphColor = alphaTab.model.Color.fromJson(dark ? '#A8947A' : '#7C6850');
        res.staffLineColor = alphaTab.model.Color.fromJson(dark ? '#574534' : '#9A8468');
        res.barSeparatorColor = alphaTab.model.Color.fromJson(dark ? '#7C634A' : '#574534');
        res.scoreInfoColor = alphaTab.model.Color.fromJson(dark ? '#FEF3C7' : '#22180F');
        res.barNumberColor = alphaTab.model.Color.fromJson(dark ? '#F59E0B' : '#D97706');
        api.updateSettings();
        api.render();
      }

      function finishSoundFont(layer) {
        sfStage = 'done';
        soundFontLayer = layer || 'base';
        soundFontLoaded = true;
        checkReady();
      }

      function loadHdSoundFontLayer() {
        var hdUrl = 'file:///android_asset/alphatab/soundfont/vgtab-guitars-hd.sf3';
        var xhr = new XMLHttpRequest();
        xhr.open('GET', hdUrl, true);
        xhr.responseType = 'arraybuffer';
        xhr.onload = function () {
          try {
            if ((xhr.status === 200 || xhr.status === 0) && xhr.response && xhr.response.byteLength > 0) {
              sfStage = 'hd';
              synth.loadSoundFont(new Uint8Array(xhr.response), true);
            } else {
              finishSoundFont('base');
            }
          } catch (e) {
            finishSoundFont('base');
          }
        };
        xhr.onerror = function () {
          finishSoundFont('base');
        };
        xhr.send();
      }

      function loadSoundFontLocal() {
        var url = 'file:///android_asset/alphatab/soundfont/sonivox.sf3';
        var xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.responseType = 'arraybuffer';
        xhr.onload = function () {
          try {
            if ((xhr.status === 200 || xhr.status === 0) && xhr.response && xhr.response.byteLength > 0) {
              sfStage = 'base';
              synth.loadSoundFont(new Uint8Array(xhr.response), false);
            } else {
              post({ type: 'error', message: 'SoundFont load empty (status ' + xhr.status + ')' });
            }
          } catch (e) {
            post({ type: 'error', message: 'SoundFont parse error: ' + (e.message || e) });
          }
        };
        xhr.onerror = function () {
          post({ type: 'error', message: 'Failed to read bundled sonivox.sf3' });
        };
        xhr.send();
      }

      function getBarMetrics(tick, endTick, endTime) {
        if (!barStarts.length) {
          return { barIndex: -1, barProgress: 0, barDurationMs: 2000 };
        }
        var idx = findBarIndex(tick);
        if (idx < 0) return { barIndex: -1, barProgress: 0, barDurationMs: 2000 };
        var startTick = barStarts[idx] || 0;
        var nextTick =
          idx + 1 < barStarts.length
            ? barStarts[idx + 1]
            : Math.max(endTick || 0, totalScoreTicks || 0, startTick + (barDurations[idx] || 3840));
        var spanTicks = Math.max(1, nextTick - startTick);
        var progress = (tick - startTick) / spanTicks;
        if (progress < 0) progress = 0;
        else if (progress > 1) progress = 1;
        var denomTicks = Math.max(1, endTick || totalScoreTicks || 1);
        var durMs = endTime > 0 ? (spanTicks / denomTicks) * endTime : 2000;
        return {
          barIndex: idx,
          barProgress: progress,
          barDurationMs: Math.max(200, durMs),
        };
      }

      function emitPosition(currentTime, endTime, currentTick, endTick, force) {
        var now = Date.now();
        if (!force && now - lastPosEmit < 50) return;
        lastPosEmit = now;
        if (endTime > 0) lastEndTime = endTime;
        if (endTick > 0) lastEndTick = endTick;
        var resolvedEndTime = endTime > 0 ? endTime : lastEndTime;
        var resolvedEndTick = endTick > 0 ? endTick : lastEndTick || totalScoreTicks;
        var metrics = getBarMetrics(currentTick || 0, resolvedEndTick || 0, resolvedEndTime || 0);
        post({
          type: 'position',
          currentTime: currentTime || 0,
          endTime: resolvedEndTime || 0,
          barIndex: metrics.barIndex,
          barProgress: metrics.barProgress,
          barDurationMs: metrics.barDurationMs,
          playbackSpeed: synth ? synth.playbackSpeed || 1 : 1,
          totalBars: barStarts.length,
        });
        if (metrics.barIndex >= 0 && metrics.barIndex !== lastBarIndex) {
          lastBarIndex = metrics.barIndex;
          post({ type: 'barChanged', barIndex: metrics.barIndex });
        }
        emitActiveNotes(currentTick || 0, force);
      }

      function loadScoreIntoSynth(score) {
        try {
          if (synth) {
            synth.stop();
            synth.playbackRange = null;
            hasPlaybackRange = false;
            synth.isLooping = userLooping;
            if (synth.resetChannelStates) synth.resetChannelStates();
          }
          midiLoaded = false;
          playerReadySent = false;
          lastBarIndex = -1;
          lastEndTime = 0;
          lastEndTick = 0;
          visibleTrackIndex = 0;
          lastActiveNotesKey = '';
          trackBeatTables = buildTrackBeatTables(score);
          var mbs = score.masterBars || [];
          barStarts = mbs.map(function (mb) { return mb.start || 0; });
          barDurations = mbs.map(function (mb) {
            try { return mb.calculateDuration ? mb.calculateDuration() : 3840; } catch (e) { return 3840; }
          });
          totalScoreTicks = 0;
          if (mbs.length > 0) {
            var lastIdx = mbs.length - 1;
            totalScoreTicks = (barStarts[lastIdx] || 0) + (barDurations[lastIdx] || 3840);
          }

          var midiFile = new alphaTab.midi.MidiFile();
          var handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile);
          var gen = new alphaTab.midi.MidiFileGenerator(score, api.settings, handler);
          gen.generate();
          synth.loadMidiFile(midiFile);

          post({
            type: 'loaded',
            title: score.title || '',
            tempo: score.tempo || 120,
            bars: barStarts.length,
            tracks: (score.tracks || []).map(function (t, index) {
              var rawTuning = (t.staves && t.staves[0] && t.staves[0].tuning) ? t.staves[0].tuning : [];
              var tuningLabels = [];
              for (var ti = 0; ti < rawTuning.length; ti++) {
                tuningLabels.push(midiToPitchName(rawTuning[ti]));
              }
              return {
                index: index,
                name: t.name || ('Track ' + (index + 1)),
                shortName: t.shortName || '',
                isPercussion: Boolean(t.isPercussion),
                program: (t.playbackInfo && typeof t.playbackInfo.program === 'number') ? t.playbackInfo.program : 25,
                primaryChannel: (t.playbackInfo && typeof t.playbackInfo.primaryChannel === 'number') ? t.playbackInfo.primaryChannel : 0,
                secondaryChannel: (t.playbackInfo && typeof t.playbackInfo.secondaryChannel === 'number') ? t.playbackInfo.secondaryChannel : 1,
                tuningLabels: tuningLabels,
              };
            }),
          });
        } catch (e) {
          post({ type: 'error', message: 'MIDI build error: ' + (e.message || e) });
        }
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

          // Keep enablePlayer: false on AlphaTabApi so it NEVER tries to spawn blob: Web Workers!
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
              enablePlayer: false,
            }
          });

          // Main-thread zero-worker AlphaSynth engine with Web Audio DSP Tone Rack
          output = __vgtabCreateDspSynthOutput(alphaTab, currentToneProfile);
          synth = new alphaTab.synth.AlphaSynth(output, 500);
          if (output.loadIrUrls) {
            output.loadIrUrls(${irUrlsJson}, true);
          }

          synth.soundFontLoaded.on(function () {
            if (sfStage === 'base') {
              loadHdSoundFontLayer();
            } else if (sfStage === 'hd') {
              finishSoundFont('hd');
            } else {
              finishSoundFont(soundFontLayer);
            }
          });
          synth.soundFontLoadFailed.on(function (err) {
            if (sfStage === 'hd') {
              // Keep base sonivox.sf3 active gracefully if HD layer cannot parse
              finishSoundFont('base');
              return;
            }
            post({ type: 'error', message: 'SoundFont failed: ' + (err && err.message ? err.message : err) });
          });
          synth.midiLoaded.on(function () {
            midiLoaded = true;
            checkReady();
          });
          synth.midiLoadFailed.on(function (err) {
            post({ type: 'error', message: 'MIDI load failed: ' + (err && err.message ? err.message : err) });
          });
          synth.stateChanged.on(function (e) {
            post({ type: 'playerState', playing: e.state === 1 });
          });
          synth.positionChanged.on(function (e) {
            emitPosition(e.currentTime || 0, e.endTime || 0, e.currentTick || 0, e.endTick || 0, false);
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
            loadScoreIntoSynth(score);
          });
          api.beatMouseDown.on(function (beat) {
            if (!synth || !beat) return;
            var targetTick = Math.max(0, beat.absolutePlaybackStart || 0);
            synth.tickPosition = targetTick;
            lastBarIndex = -1;
            var denomTicks = lastEndTick || totalScoreTicks;
            var estMs = (lastEndTime > 0 && denomTicks > 0)
              ? (targetTick / denomTicks) * lastEndTime
              : (synth.timePosition || 0);
            post({ type: 'beatSeek', timeMs: estMs });
            emitPosition(estMs, lastEndTime, targetTick, denomTicks, true);
          });
          api.error.on(function (err) {
            statusEl.textContent = 'Unable to load audio/tablature.';
            post({ type: 'error', message: String(err && err.message ? err.message : err) });
          });

          loadSoundFontLocal();
          statusEl.textContent = 'Ready';
          post({ type: 'ready' });
        } catch (err) {
          statusEl.textContent = 'Renderer initialization failed.';
          post({ type: 'error', message: String(err && err.message ? err.message : err) });
        }
      }

      function resumeAudio() {
        try {
          if (output && output.activate) output.activate();
          var ctx = output && output.context;
          if (ctx && ctx.state === 'suspended' && ctx.resume) ctx.resume();
        } catch (e) {}
      }

      function handleMessage(raw) {
        try {
          var msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (!msg || !msg.type || !api) return;
          if (msg.type === 'loadBase64') {
            var binary = atob(msg.payload);
            var bytes = new Uint8Array(binary.length);
            for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            api.load(bytes);
          } else if (msg.type === 'loadUrl') {
            api.load(msg.payload);
          } else if (msg.type === 'loadAlphaTex') {
            api.tex(msg.payload);
          } else if (msg.type === 'playPause') {
            resumeAudio();
            if (synth) synth.playPause();
          } else if (msg.type === 'pause') {
            if (synth) synth.pause();
          } else if (msg.type === 'stop') {
            if (synth) synth.stop();
            lastBarIndex = -1;
            post({ type: 'barChanged', barIndex: -1 });
            if (synth && hasPlaybackRange) {
              emitPosition(synth.timePosition || 0, lastEndTime, synth.tickPosition || 0, lastEndTick || totalScoreTicks, true);
            } else {
              emitPosition(0, lastEndTime, 0, lastEndTick || totalScoreTicks, true);
            }
          } else if (msg.type === 'seekTime') {
            if (synth) {
              var targetMs = Math.max(0, Number(msg.payload) || 0);
              synth.timePosition = targetMs;
              lastBarIndex = -1;
              emitPosition(targetMs, lastEndTime, synth.tickPosition || 0, lastEndTick || totalScoreTicks, true);
            }
          } else if (msg.type === 'setSpeed') {
            if (synth) {
              synth.playbackSpeed = Number(msg.payload) || 1;
              emitPosition(synth.timePosition || 0, lastEndTime, synth.tickPosition || 0, lastEndTick || totalScoreTicks, true);
            }
          } else if (msg.type === 'setLoop') {
            userLooping = Boolean(msg.payload);
            if (synth && !hasPlaybackRange) synth.isLooping = userLooping;
          } else if (msg.type === 'setLoopRange') {
            if (synth) {
              var rawStart = msg.startBar;
              var rawEnd = msg.endBar;
              if (rawStart === null || rawEnd === null || rawStart === undefined || rawEnd === undefined || barStarts.length === 0) {
                hasPlaybackRange = false;
                synth.playbackRange = null;
                synth.isLooping = userLooping;
                emitPosition(synth.timePosition || 0, lastEndTime, synth.tickPosition || 0, lastEndTick || totalScoreTicks, true);
              } else {
                var a = Math.max(0, Math.min(barStarts.length - 1, Math.floor(Number(rawStart) || 0)));
                var b = Math.max(0, Math.min(barStarts.length - 1, Math.floor(Number(rawEnd) || 0)));
                if (b < a) { var tmp = a; a = b; b = tmp; }
                var startTick = barStarts[a] || 0;
                var endTick = (b + 1 < barStarts.length) ? barStarts[b + 1] : Math.max(totalScoreTicks, startTick + (barDurations[b] || 3840));
                hasPlaybackRange = true;
                synth.playbackRange = { startTick: startTick, endTick: endTick };
                synth.isLooping = true;
                if (synth.tickPosition < startTick || synth.tickPosition >= endTick) {
                  synth.tickPosition = startTick;
                }
                lastBarIndex = -1;
                emitPosition(synth.timePosition || 0, lastEndTime, synth.tickPosition || startTick, lastEndTick || totalScoreTicks, true);
              }
            }
          } else if (msg.type === 'setTrackMute') {
            if (synth) {
              var muteChs = getTrackChannels(Number(msg.trackIndex));
              for (var mi = 0; mi < muteChs.length; mi++) {
                synth.setChannelMute(muteChs[mi], Boolean(msg.muted));
              }
            }
          } else if (msg.type === 'setTrackSolo') {
            if (synth) {
              var soloChs = getTrackChannels(Number(msg.trackIndex));
              for (var si = 0; si < soloChs.length; si++) {
                synth.setChannelSolo(soloChs[si], Boolean(msg.solo));
              }
            }
          } else if (msg.type === 'setTrackVolume') {
            if (synth) {
              var vol = Math.max(0, Math.min(2, Number(msg.volume)));
              if (!isNaN(vol)) {
                var volChs = getTrackChannels(Number(msg.trackIndex));
                for (var vi = 0; vi < volChs.length; vi++) {
                  synth.setChannelVolume(volChs[vi], vol);
                }
              }
            }
          } else if (msg.type === 'selectVisibleTrack') {
            var idx = Number(msg.trackIndex);
            if (api && api.score && api.score.tracks && api.score.tracks[idx]) {
              visibleTrackIndex = idx;
              lastActiveNotesKey = '';
              api.renderTracks([api.score.tracks[idx]]);
              emitActiveNotes(synth ? (synth.tickPosition || 0) : 0, true);
            }
          } else if (msg.type === 'exportScore') {
            var reqId = msg.requestId;
            var fmt = msg.format;
            try {
              if (!api || !api.score) {
                throw new Error('Score is not loaded yet.');
              }
              if (fmt === 'gp') {
                var gpBytes = new alphaTab.exporter.Gp7Exporter().export(api.score, api.settings);
                post({ type: 'exported', requestId: reqId, format: fmt, base64: bytesToBase64(gpBytes) });
              } else if (fmt === 'mid') {
                var midiFile = new alphaTab.midi.MidiFile();
                midiFile.format = alphaTab.midi.MidiFileFormat.MultiTrack;
                var handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile, true);
                var gen = new alphaTab.midi.MidiFileGenerator(api.score, api.settings, handler);
                gen.generate();
                var midBytes = midiFile.toBinary();
                post({ type: 'exported', requestId: reqId, format: fmt, base64: bytesToBase64(midBytes) });
              } else if (fmt === 'tex') {
                var texText = new alphaTab.exporter.AlphaTexExporter().exportToString(api.score, api.settings);
                post({ type: 'exported', requestId: reqId, format: fmt, text: texText });
              } else {
                throw new Error('Unsupported export format: ' + fmt);
              }
            } catch (expErr) {
              post({ type: 'exported', requestId: reqId, format: fmt, error: String(expErr && expErr.message ? expErr.message : expErr) });
            }
          } else if (msg.type === 'setMetronome') {
            if (synth) synth.metronomeVolume = msg.payload ? 1 : 0;
          } else if (msg.type === 'setCountIn') {
            if (synth) synth.countInVolume = msg.payload ? 1 : 0;
          } else if (msg.type === 'setToneProfile') {
            currentToneProfile = String(msg.payload || 'acoustic-room');
            if (output && output.setToneProfile) output.setToneProfile(currentToneProfile);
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
