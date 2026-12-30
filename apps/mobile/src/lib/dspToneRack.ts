import type { ToneProfileId } from '@vgtab/shared';

export interface ToneProfileParams {
  inputGain: number;
  preHpHz: number;
  lowShelfDb: number;
  lowShelfHz: number;
  driveK: number;
  asymmetric: boolean;
  postLpHz: number;
  presenceDb: number;
  presenceHz: number;
  cabIr: 'none' | 'cab-2x12' | 'cab-bass-4x10';
  cabWet: number;
  cabDry: number;
  roomWet: number;
  roomDry: number;
  outputGain: number;
  compThreshold: number;
  compRatio: number;
}

/**
 * Shared DSP profile definitions consumed identically by both Expo Web
 * (`createWebDspToneRack`) and the Android/iOS inline WebView script
 * (`buildInlineDspToneRackJs`).
 */
export const TONE_PROFILE_PARAMS: Record<ToneProfileId, ToneProfileParams> = {
  'acoustic-room': {
    inputGain: 1.0,
    preHpHz: 75,
    lowShelfDb: 0,
    lowShelfHz: 90,
    driveK: 0,
    asymmetric: false,
    postLpHz: 18000,
    presenceDb: 2.0,
    presenceHz: 4500,
    cabIr: 'none',
    cabWet: 0,
    cabDry: 1.0,
    roomWet: 0.16,
    roomDry: 0.94,
    outputGain: 1.0,
    compThreshold: -14,
    compRatio: 3,
  },
  'clean-amp': {
    inputGain: 1.05,
    preHpHz: 85,
    lowShelfDb: 1.2,
    lowShelfHz: 110,
    driveK: 1.8,
    asymmetric: false,
    postLpHz: 7200,
    presenceDb: 1.5,
    presenceHz: 3200,
    cabIr: 'cab-2x12',
    cabWet: 1.0,
    cabDry: 0,
    roomWet: 0.12,
    roomDry: 0.95,
    outputGain: 1.15,
    compThreshold: -14,
    compRatio: 3,
  },
  'overdrive-cab': {
    inputGain: 1.35,
    preHpHz: 120,
    lowShelfDb: 0,
    lowShelfHz: 100,
    driveK: 14,
    asymmetric: true,
    postLpHz: 5500,
    presenceDb: 1.2,
    presenceHz: 2600,
    cabIr: 'cab-2x12',
    cabWet: 1.0,
    cabDry: 0,
    roomWet: 0.1,
    roomDry: 0.96,
    outputGain: 0.88,
    compThreshold: -14,
    compRatio: 3.5,
  },
  'lead-gain': {
    inputGain: 1.55,
    preHpHz: 110,
    lowShelfDb: 0,
    lowShelfHz: 100,
    driveK: 32,
    asymmetric: false,
    postLpHz: 5200,
    presenceDb: 2.0,
    presenceHz: 2800,
    cabIr: 'cab-2x12',
    cabWet: 1.0,
    cabDry: 0,
    roomWet: 0.14,
    roomDry: 0.94,
    outputGain: 0.72,
    compThreshold: -16,
    compRatio: 4,
  },
  'bass-amp': {
    inputGain: 1.1,
    preHpHz: 35,
    lowShelfDb: 3.0,
    lowShelfHz: 90,
    driveK: 2.5,
    asymmetric: false,
    postLpHz: 4600,
    presenceDb: 0.8,
    presenceHz: 1400,
    cabIr: 'cab-bass-4x10',
    cabWet: 0.85,
    cabDry: 0.15,
    roomWet: 0.06,
    roomDry: 0.98,
    outputGain: 1.1,
    compThreshold: -14,
    compRatio: 3.5,
  },
  bypass: {
    inputGain: 1.0,
    preHpHz: 10,
    lowShelfDb: 0,
    lowShelfHz: 90,
    driveK: 0,
    asymmetric: false,
    postLpHz: 20000,
    presenceDb: 0,
    presenceHz: 4500,
    cabIr: 'none',
    cabWet: 0,
    cabDry: 1.0,
    roomWet: 0,
    roomDry: 1.0,
    outputGain: 1.0,
    compThreshold: 0,
    compRatio: 1,
  },
};

export interface WebDspIrSet {
  room: AudioBuffer | null;
  cab2x12: AudioBuffer | null;
  cabBass4x10: AudioBuffer | null;
}

export interface WebDspToneRack {
  input: AudioNode;
  setProfile: (profileId: ToneProfileId) => void;
  setIrBuffers: (irs: Partial<WebDspIrSet>) => void;
  getProfile: () => ToneProfileId;
  dispose: () => void;
}

/**
 * Emits a self-contained ES5-safe JS snippet defining `window.__vgtabCreateDspRack`
 * and `window.__vgtabCreateDspSynthOutput` using the exact `TONE_PROFILE_PARAMS`
 * table above. Used inside `alphatabHtml.ts` for Android/iOS WebViews.
 */
export function buildInlineDspToneRackJs(): string {
  const paramsJson = JSON.stringify(TONE_PROFILE_PARAMS);
  return `
    var __VGTAB_TONE_PARAMS = ${paramsJson};

    function __vgtabBuildDriveCurve(k, asymmetric) {
      var n = 2048;
      var curve = new Float32Array(n);
      if (!k || k <= 0) {
        for (var i = 0; i < n; i++) curve[i] = (i * 2) / (n - 1) - 1;
        return curve;
      }
      var normPos = Math.tanh(k);
      var normNeg = asymmetric ? Math.tanh(k * 0.72) : normPos;
      for (var j = 0; j < n; j++) {
        var x = (j * 2) / (n - 1) - 1;
        if (asymmetric) {
          if (x >= 0) curve[j] = Math.tanh(k * x) / normPos;
          else curve[j] = (Math.tanh(k * 0.72 * x) / normNeg) * 0.96;
        } else {
          curve[j] = Math.tanh(k * x) / normPos;
        }
      }
      return curve;
    }

    function __vgtabProceduralRoomIr(ctx) {
      var sr = ctx.sampleRate || 44100;
      var len = Math.floor(sr * 0.42);
      var buf = ctx.createBuffer(2, len, sr);
      var seed = 20261228;
      function rand() {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return (seed / 4294967296) * 2 - 1;
      }
      for (var ch = 0; ch < 2; ch++) {
        var data = buf.getChannelData(ch);
        var lp = 0;
        for (var i = 0; i < len; i++) {
          var t = i / sr;
          var env = Math.exp(-t * 10.5) * Math.min(1, t / 0.012);
          var white = rand();
          lp += 0.34 * (white - lp);
          data[i] = lp * env * 0.25;
        }
        var taps = ch === 0 ? [[0.005, 0.32], [0.012, 0.22], [0.022, 0.16]] : [[0.007, 0.29], [0.016, 0.2], [0.028, 0.14]];
        for (var ti = 0; ti < taps.length; ti++) {
          var idx = Math.floor(taps[ti][0] * sr);
          if (idx >= 0 && idx < len) data[idx] += taps[ti][1];
        }
        // Unit-energy normalize per channel so normalize=false stays at 0 dB gain
        var sq = 0;
        for (var j = 0; j < len; j++) sq += data[j] * data[j];
        var energy = Math.sqrt(sq);
        if (energy > 0) {
          var inv = 1 / energy;
          for (var k = 0; k < len; k++) data[k] *= inv;
        }
      }
      return buf;
    }

    function __vgtabProceduralCabIr(ctx, isBass) {
      var sr = ctx.sampleRate || 44100;
      var len = Math.floor(sr * 0.025);
      var buf = ctx.createBuffer(1, len, sr);
      var data = buf.getChannelData(0);
      var lp1 = 0;
      var lp2 = 0;
      var cutoff = isBass ? 0.28 : 0.38;
      for (var i = 0; i < len; i++) {
        var imp = i === 0 ? 1.0 : 0.0;
        lp1 += cutoff * (imp - lp1);
        lp2 += cutoff * (lp1 - lp2);
        data[i] = lp2 * (isBass ? 2.4 : 2.1) * Math.exp((-i / sr) * 140);
      }
      return buf;
    }

    function __vgtabCreateDspRack(ctx, initialProfile) {
      var inputGain = ctx.createGain();
      var preHp = ctx.createBiquadFilter();
      preHp.type = 'highpass';
      preHp.Q.value = 0.707;

      var lowShelf = ctx.createBiquadFilter();
      lowShelf.type = 'lowshelf';

      var driveShaper = ctx.createWaveShaper();
      driveShaper.oversample = '2x';

      var postLp = ctx.createBiquadFilter();
      postLp.type = 'lowpass';
      postLp.Q.value = 0.707;

      var presence = ctx.createBiquadFilter();
      presence.type = 'highshelf';

      var cabDry = ctx.createGain();
      var cabWet = ctx.createGain();
      var cabConv = ctx.createConvolver();
      cabConv.normalize = false;

      var busMix = ctx.createGain();

      var roomDry = ctx.createGain();
      var roomWet = ctx.createGain();
      var roomConv = ctx.createConvolver();
      roomConv.normalize = false;

      var comp = ctx.createDynamicsCompressor();
      comp.knee.value = 18;
      comp.attack.value = 0.008;
      comp.release.value = 0.14;

      var outputGain = ctx.createGain();

      inputGain.connect(preHp);
      preHp.connect(lowShelf);
      lowShelf.connect(driveShaper);
      driveShaper.connect(postLp);
      postLp.connect(presence);

      presence.connect(cabDry);
      presence.connect(cabConv);
      cabConv.connect(cabWet);
      cabDry.connect(busMix);
      cabWet.connect(busMix);

      busMix.connect(roomDry);
      busMix.connect(roomConv);
      roomConv.connect(roomWet);
      roomDry.connect(comp);
      roomWet.connect(comp);

      comp.connect(outputGain);
      outputGain.connect(ctx.destination);

      var irs = {
        room: __vgtabProceduralRoomIr(ctx),
        cab2x12: __vgtabProceduralCabIr(ctx, false),
        cabBass4x10: __vgtabProceduralCabIr(ctx, true),
      };
      roomConv.buffer = irs.room;
      cabConv.buffer = irs.cab2x12;

      var curveCache = {};
      var currentProfile = 'acoustic-room';

      function getCurve(k, asym) {
        var key = k + ':' + (asym ? 1 : 0);
        if (!curveCache[key]) curveCache[key] = __vgtabBuildDriveCurve(k, asym);
        return curveCache[key];
      }

      function apply(profileId) {
        var key = __VGTAB_TONE_PARAMS[profileId] ? profileId : 'acoustic-room';
        currentProfile = key;
        var p = __VGTAB_TONE_PARAMS[key];
        var now = ctx.currentTime || 0;
        var tc = 0.015;

        inputGain.gain.setTargetAtTime(p.inputGain, now, tc);
        preHp.frequency.setTargetAtTime(p.preHpHz, now, tc);
        lowShelf.frequency.setTargetAtTime(p.lowShelfHz, now, tc);
        lowShelf.gain.setTargetAtTime(p.lowShelfDb, now, tc);
        driveShaper.curve = getCurve(p.driveK, p.asymmetric);
        postLp.frequency.setTargetAtTime(p.postLpHz, now, tc);
        presence.frequency.setTargetAtTime(p.presenceHz, now, tc);
        presence.gain.setTargetAtTime(p.presenceDb, now, tc);

        if (p.cabIr === 'cab-bass-4x10' && irs.cabBass4x10) {
          if (cabConv.buffer !== irs.cabBass4x10) cabConv.buffer = irs.cabBass4x10;
        } else if (p.cabIr === 'cab-2x12' && irs.cab2x12) {
          if (cabConv.buffer !== irs.cab2x12) cabConv.buffer = irs.cab2x12;
        }

        cabDry.gain.setTargetAtTime(p.cabDry, now, tc);
        cabWet.gain.setTargetAtTime(p.cabWet, now, tc);
        roomDry.gain.setTargetAtTime(p.roomDry, now, tc);
        roomWet.gain.setTargetAtTime(p.roomWet, now, tc);
        comp.threshold.setTargetAtTime(p.compThreshold, now, tc);
        comp.ratio.setTargetAtTime(p.compRatio, now, tc);
        outputGain.gain.setTargetAtTime(p.outputGain, now, tc);
      }

      apply(initialProfile || 'acoustic-room');

      return {
        input: inputGain,
        setProfile: apply,
        getProfile: function () { return currentProfile; },
        setIrBuffers: function (next) {
          if (!next) return;
          if (next.room) {
            irs.room = next.room;
            roomConv.buffer = next.room;
          }
          if (next.cab2x12) irs.cab2x12 = next.cab2x12;
          if (next.cabBass4x10) irs.cabBass4x10 = next.cabBass4x10;
          apply(currentProfile);
        },
        dispose: function () {
          try { inputGain.disconnect(); } catch (e) {}
          try { preHp.disconnect(); } catch (e) {}
          try { lowShelf.disconnect(); } catch (e) {}
          try { driveShaper.disconnect(); } catch (e) {}
          try { postLp.disconnect(); } catch (e) {}
          try { presence.disconnect(); } catch (e) {}
          try { cabDry.disconnect(); } catch (e) {}
          try { cabWet.disconnect(); } catch (e) {}
          try { cabConv.disconnect(); } catch (e) {}
          try { busMix.disconnect(); } catch (e) {}
          try { roomDry.disconnect(); } catch (e) {}
          try { roomWet.disconnect(); } catch (e) {}
          try { roomConv.disconnect(); } catch (e) {}
          try { comp.disconnect(); } catch (e) {}
          try { outputGain.disconnect(); } catch (e) {}
        },
      };
    }

    function __vgtabCreateDspSynthOutput(alphaTabLib, initialProfile) {
      var Base = alphaTabLib.synth.AlphaSynthWebAudioOutputBase;
      var BUFFER_SIZE = 4096;

      function SimpleRingBuffer(capacity) {
        this._buf = new Float32Array(Math.max(BUFFER_SIZE * 4, capacity));
        this._read = 0;
        this._write = 0;
        this.count = 0;
      }
      SimpleRingBuffer.prototype.clear = function () {
        this._read = 0;
        this._write = 0;
        this.count = 0;
      };
      SimpleRingBuffer.prototype.write = function (data) {
        var cap = this._buf.length;
        for (var i = 0; i < data.length; i++) {
          if (this.count >= cap) break;
          this._buf[this._write] = data[i];
          this._write = (this._write + 1) % cap;
          this.count++;
        }
      };
      SimpleRingBuffer.prototype.read = function (target) {
        var cap = this._buf.length;
        var n = Math.min(target.length, this.count);
        for (var i = 0; i < n; i++) {
          target[i] = this._buf[this._read];
          this._read = (this._read + 1) % cap;
        }
        this.count -= n;
        return n;
      };

      class DspScriptProcessorOutput extends Base {
        constructor() {
          super();
          this._node = null;
          this._ring = null;
          this._bufferCount = 0;
          this._requestedCount = 0;
          this._lastAddedLen = 0;
          this._outBuf = new Float32Array(0);
          this._dsp = null;
          this._profile = initialProfile || 'acoustic-room';
          this._pendingIrs = null;
          this._irLoaded = false;
        }

        _ensureDsp() {
          if (!this.context) return null;
          if (!this._dsp) {
            this._dsp = __vgtabCreateDspRack(this.context, this._profile);
            if (this._pendingIrs) this._dsp.setIrBuffers(this._pendingIrs);
          }
          return this._dsp;
        }

        setToneProfile(profileId) {
          this._profile = profileId || 'acoustic-room';
          if (this._dsp) this._dsp.setProfile(this._profile);
        }

        setIrBuffers(buffers) {
          this._pendingIrs = Object.assign({}, this._pendingIrs || {}, buffers || {});
          if (this._dsp) this._dsp.setIrBuffers(this._pendingIrs);
        }

        loadIrUrls(urlMap, useXhr) {
          if (this._irLoaded || !this.context) return;
          this._irLoaded = true;
          var self = this;
          var keys = Object.keys(urlMap || {});
          keys.forEach(function (k) {
            var url = urlMap[k];
            if (!url) return;
            function decode(arrBuf) {
              if (!self.context || !arrBuf || arrBuf.byteLength === 0) return;
              try {
                self.context.decodeAudioData(
                  arrBuf.slice(0),
                  function (decoded) {
                    var patch = {};
                    patch[k] = decoded;
                    self.setIrBuffers(patch);
                  },
                  function () {}
                );
              } catch (e) {}
            }
            if (useXhr) {
              try {
                var xhr = new XMLHttpRequest();
                xhr.open('GET', url, true);
                xhr.responseType = 'arraybuffer';
                xhr.onload = function () {
                  if ((xhr.status === 200 || xhr.status === 0) && xhr.response) {
                    decode(xhr.response);
                  }
                };
                xhr.onerror = function () {};
                xhr.send();
              } catch (e) {}
            } else if (typeof fetch === 'function') {
              fetch(url)
                .then(function (r) { return r.ok ? r.arrayBuffer() : null; })
                .then(decode)
                .catch(function () {});
            }
          });
        }

        open(bufferTimeInMilliseconds) {
          super.open(bufferTimeInMilliseconds);
          var sr = this.sampleRate || 44100;
          this._bufferCount = Math.max(4, Math.floor((bufferTimeInMilliseconds * sr) / 1000 / BUFFER_SIZE));
          this._ring = new SimpleRingBuffer(BUFFER_SIZE * this._bufferCount * 2);
          this._ensureDsp();
          this.onReady();
        }

        play() {
          if (this._node) {
            try { this._node.disconnect(0); } catch (e) {}
            this._node.onaudioprocess = null;
            this._node = null;
          }
          super.play();
          var ctx = this.context;
          var dsp = this._ensureDsp();
          if (!ctx || !this._ring) return;

          var self = this;
          this._node = ctx.createScriptProcessor(BUFFER_SIZE, 0, 2);
          this._node.onaudioprocess = function (e) {
            var left = e.outputBuffer.getChannelData(0);
            var right = e.outputBuffer.getChannelData(1);
            var total = left.length + right.length;
            if (self._outBuf.length !== total) self._outBuf = new Float32Array(total);
            var readCount = self._ring.read(self._outBuf);
            var pairs = Math.min(left.length, (readCount / 2) | 0);
            var s = 0;
            for (var i = 0; i < pairs; i++) {
              left[i] = self._outBuf[s++];
              right[i] = self._outBuf[s++];
            }
            for (var z = pairs; z < left.length; z++) {
              left[z] = 0;
              right[z] = 0;
            }
            if (readCount > 0) self.onSamplesPlayed(pairs);
            self._requestBuffers();
          };
          this._ring.clear();
          this._requestedCount = 0;
          this._requestBuffers();

          if (!this.buffer) {
            this.buffer = ctx.createBuffer(2, BUFFER_SIZE, ctx.sampleRate);
          }
          this.source = ctx.createBufferSource();
          this.source.buffer = this.buffer;
          this.source.loop = true;
          this.source.connect(this._node, 0, 0);
          this.source.start(0);
          this._node.connect(dsp ? dsp.input : ctx.destination, 0, 0);
        }

        pause() {
          super.pause();
          if (this._node) {
            try { this._node.disconnect(0); } catch (e) {}
            this._node.onaudioprocess = null;
            this._node = null;
          }
        }

        destroy() {
          this.pause();
          if (this._dsp) {
            this._dsp.dispose();
            this._dsp = null;
          }
          super.destroy();
        }

        addSamples(samples) {
          this._lastAddedLen = samples ? samples.length : 0;
          if (this._ring && samples && samples.length > 0) this._ring.write(samples);
          if (this._requestedCount > 0) this._requestedCount--;
        }

        resetSamples() {
          if (this._ring) this._ring.clear();
          this._requestedCount = 0;
          this._lastAddedLen = 0;
        }

        _requestBuffers() {
          if (!this._ring) return;
          // Main-thread AlphaSynth invokes addSamples() SYNCHRONOUSLY inside
          // onSampleRequest(), so _requestedCount MUST be incremented BEFORE
          // firing the event (otherwise _requestedCount stays stuck > 0 and
          // playback stalls after the first buffer!).
          var CHUNK_FLOATS = 4096;
          var targetSamples = Math.max(CHUNK_FLOATS * 4, (this._bufferCount >> 1) * BUFFER_SIZE * 2);
          var maxRequests = 8;
          var reqs = 0;
          while (
            reqs < maxRequests &&
            this._ring.count + this._requestedCount * CHUNK_FLOATS < targetSamples
          ) {
            var beforeCount = this._ring.count;
            var beforeReq = this._requestedCount;
            this._lastAddedLen = -1;
            this._requestedCount++;
            reqs++;
            try {
              this.onSampleRequest();
            } catch (err) {
              if (this._requestedCount > 0) this._requestedCount--;
              break;
            }
            // If addSamples() ran synchronously and yielded 0 samples (e.g. end
            // of song / paused state), stop asking this tick to avoid spinning.
            if (this._requestedCount === beforeReq && this._lastAddedLen === 0 && this._ring.count === beforeCount) {
              break;
            }
          }
        }
      }

      return new DspScriptProcessorOutput();
    }
  `;
}

export interface DspSynthOutputHandle {
  setToneProfile: (profile: ToneProfileId) => void;
  loadIrUrls: (
    urls: { room?: string; cab2x12?: string; cabBass4x10?: string },
    useXhr?: boolean,
  ) => void;
  activate?: () => void;
  context?: AudioContext | null;
}

/**
 * TypeScript Web Audio DSP synth output builder for Expo Web
 * (`HiddenSynthBridge.web.tsx` and `GuitarProViewer.web.tsx`).
 * Shares identical tone parameters, waveshaper curves, and ring-buffer logic
 * with Android/iOS WebView (`buildInlineDspToneRackJs`).
 */
export function createWebDspSynthOutput(
  alphaTab: any,
  initialProfile: ToneProfileId = 'acoustic-room',
): DspSynthOutputHandle {
  const factory = new Function(
    'alphaTabLib',
    'initialProfile',
    `${buildInlineDspToneRackJs()}\nreturn __vgtabCreateDspSynthOutput(alphaTabLib, initialProfile);`,
  );
  return factory(alphaTab, initialProfile) as DspSynthOutputHandle;
}

export const WEB_IR_URLS = {
  room: '/alphatab/ir/acoustic-room.wav',
  cab2x12: '/alphatab/ir/cab-2x12.wav',
  cabBass4x10: '/alphatab/ir/cab-bass-4x10.wav',
} as const;

export const ANDROID_IR_URLS = {
  room: 'file:///android_asset/alphatab/ir/acoustic-room.wav',
  cab2x12: 'file:///android_asset/alphatab/ir/cab-2x12.wav',
  cabBass4x10: 'file:///android_asset/alphatab/ir/cab-bass-4x10.wav',
} as const;
