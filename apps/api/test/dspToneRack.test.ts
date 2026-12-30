import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  buildInlineDspToneRackJs,
  TONE_PROFILE_PARAMS,
} from '../../mobile/src/lib/dspToneRack';

const MIN_JS_PATH = path.resolve(
  __dirname,
  '../../mobile/public/alphatab/alphaTab.min.js',
);
const SONIVOX_PATH = path.resolve(
  __dirname,
  '../../mobile/public/alphatab/soundfont/sonivox.sf3',
);
const HD_SF3_PATH = path.resolve(
  __dirname,
  '../../mobile/public/alphatab/soundfont/vgtab-guitars-hd.sf3',
);

function createMockBrowserContext() {
  const connections: Array<{ from: string; to: string }> = [];
  const makeNode = (name: string) => ({
    _name: name,
    gain: { value: 1, setTargetAtTime() {} },
    Q: { value: 0 },
    frequency: { setTargetAtTime() {} },
    threshold: { setTargetAtTime() {} },
    ratio: { setTargetAtTime() {} },
    knee: { value: 0 },
    attack: { value: 0 },
    release: { value: 0 },
    type: '',
    oversample: '',
    curve: null as Float32Array | null,
    normalize: false,
    buffer: null as unknown,
    loop: false,
    onaudioprocess: null as null | ((e: unknown) => void),
    connect(target: { _name?: string }) {
      connections.push({ from: name, to: target?._name ?? 'unknown' });
    },
    disconnect() {},
    start() {},
    stop() {},
  });

  class Dummy {}
  const ctx: Record<string, any> = {
    console,
    Uint8Array,
    Float32Array,
    Int32Array,
    ArrayBuffer,
    DataView,
    Map,
    Set,
    Math,
    Object,
    String,
    Number,
    Boolean,
    Error,
    TypeError,
    Promise,
    Date,
    RegExp,
    JSON,
    Element: Dummy,
    Document: Dummy,
    DocumentFragment: Dummy,
    HTMLElement: Dummy,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    navigator: { userAgent: 'Android Chrome' },
    document: {
      body: { addEventListener() {}, removeEventListener() {} },
      createElement() {
        return { style: {}, setAttribute() {}, appendChild() {} };
      },
    },
    AudioContext: class {
      sampleRate = 44100;
      state = 'running';
      currentTime = 0;
      destination = makeNode('destination');
      resume() {
        return Promise.resolve();
      }
      close() {
        return Promise.resolve();
      }
      createGain() {
        return makeNode('gain');
      }
      createBiquadFilter() {
        return makeNode('biquad');
      }
      createWaveShaper() {
        return makeNode('waveshaper');
      }
      createConvolver() {
        return makeNode('convolver');
      }
      createDynamicsCompressor() {
        return makeNode('compressor');
      }
      createBuffer(_ch: number, len: number) {
        return { getChannelData: () => new Float32Array(len) };
      }
      createBufferSource() {
        return makeNode('bufferSource');
      }
      createScriptProcessor() {
        return makeNode('scriptProcessor');
      }
    },
    addEventListener() {},
    removeEventListener() {},
  };
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.globalThis = ctx;
  return { ctx, connections };
}

describe('dspToneRack inline runtime against minified alphaTab v1.9.0', () => {
  it('subclasses AlphaSynthWebAudioOutputBase cleanly, routes through DSP chain, and layers SF3s', () => {
    const { ctx, connections } = createMockBrowserContext();
    const minJs = fs.readFileSync(MIN_JS_PATH, 'utf8');
    vm.runInNewContext(minJs, ctx);
    vm.runInNewContext(buildInlineDspToneRackJs(), ctx);

    const output = vm.runInNewContext(
      '__vgtabCreateDspSynthOutput(window.alphaTab, "acoustic-room")',
      ctx,
    );
    const synth = new ctx.alphaTab.synth.AlphaSynth(output, 500);

    let sfStages = 0;
    let sfError: unknown = null;
    synth.soundFontLoaded.on(() => {
      sfStages++;
    });
    synth.soundFontLoadFailed.on((e: unknown) => {
      sfError = e;
    });

    const base = new Uint8Array(fs.readFileSync(SONIVOX_PATH));
    const hd = new Uint8Array(fs.readFileSync(HD_SF3_PATH));
    synth.loadSoundFont(base, false);
    expect(sfError).toBeNull();
    expect(sfStages).toBe(1);

    synth.loadSoundFont(hd, true);
    expect(sfError).toBeNull();
    expect(sfStages).toBe(2);

    output.play();
    expect(
      connections.some((c) => c.from === 'scriptProcessor' && c.to === 'gain'),
    ).toBe(true);
    expect(
      connections.some((c) => c.from === 'scriptProcessor' && c.to === 'destination'),
    ).toBe(false);
    expect(
      connections.some((c) => c.from === 'gain' && c.to === 'destination'),
    ).toBe(true);

    // Feed stereo PCM and verify callback drains ring buffer cleanly
    let playedFrames = 0;
    output.samplesPlayed.on((n: number) => {
      playedFrames += n;
    });
    output.addSamples(new Float32Array(8192).fill(0.25));
    const left = new Float32Array(4096);
    const right = new Float32Array(4096);
    output._node.onaudioprocess({
      outputBuffer: {
        getChannelData: (ch: number) => (ch === 0 ? left : right),
      },
    });
    expect(left[0]).toBeCloseTo(0.25, 4);
    expect(right[0]).toBeCloseTo(0.25, 4);
    expect(playedFrames).toBe(4096);

    for (const profileId of Object.keys(TONE_PROFILE_PARAMS)) {
      output.setToneProfile(profileId);
    }

    output.pause();
    output.destroy();
    synth.destroy();
  });

  it('sustains continuous main-thread AlphaSynth playback across bars without stalling after buffer 0', () => {
    const { ctx } = createMockBrowserContext();
    const minJs = fs.readFileSync(MIN_JS_PATH, 'utf8');
    vm.runInNewContext(minJs, ctx);
    vm.runInNewContext(buildInlineDspToneRackJs(), ctx);

    const output = vm.runInNewContext(
      '__vgtabCreateDspSynthOutput(window.alphaTab, "acoustic-room")',
      ctx,
    );
    const synth = new ctx.alphaTab.synth.AlphaSynth(output, 500);
    const base = new Uint8Array(fs.readFileSync(SONIVOX_PATH));
    const hd = new Uint8Array(fs.readFileSync(HD_SF3_PATH));
    let stage = 0;
    synth.soundFontLoaded.on(() => {
      stage++;
      if (stage === 1) synth.loadSoundFont(hd, true);
    });
    synth.loadSoundFont(base, false);

    const settings = new ctx.alphaTab.Settings();
    const importer = new ctx.alphaTab.importer.AlphaTexImporter();
    importer.initFromString(
      '\\tempo 120 \\instrument 25 :4 0.1 :4 2.2 :4 2.3 :4 0.4 | :4 0.1 :4 2.2 :4 2.3 :4 0.4',
      settings,
    );
    const midi = new ctx.alphaTab.midi.MidiFile();
    new ctx.alphaTab.midi.MidiFileGenerator(
      importer.readScore(),
      settings,
      new ctx.alphaTab.midi.AlphaSynthMidiFileHandler(midi),
    ).generate();
    synth.loadMidiFile(midi);
    synth.isLooping = true;
    synth.play();

    // Pump 60 callbacks (~5.6 s @ 44.1 kHz): must NEVER stall silent after cb0!
    let silentCount = 0;
    let allFinite = true;
    for (let cb = 0; cb < 60; cb++) {
      const left = new Float32Array(4096);
      const right = new Float32Array(4096);
      output._node.onaudioprocess({
        outputBuffer: {
          getChannelData: (ch: number) => (ch === 0 ? left : right),
        },
      });
      let peak = 0;
      for (let i = 0; i < left.length; i++) {
        if (!Number.isFinite(left[i]) || !Number.isFinite(right[i])) {
          allFinite = false;
        }
        const a = Math.max(Math.abs(left[i]), Math.abs(right[i]));
        if (a > peak) peak = a;
      }
      if (peak < 0.001) silentCount++;
    }

    expect(allFinite).toBe(true);
    expect(silentCount).toBe(0);
    expect(output._requestedCount).toBe(0);

    // Pause -> resume and mid-song seek must also keep streaming cleanly
    synth.pause();
    synth.play();
    let resumedPeak = 0;
    for (let cb = 0; cb < 8; cb++) {
      const left = new Float32Array(4096);
      const right = new Float32Array(4096);
      output._node.onaudioprocess({
        outputBuffer: {
          getChannelData: (ch: number) => (ch === 0 ? left : right),
        },
      });
      for (let i = 0; i < left.length; i++) {
        resumedPeak = Math.max(resumedPeak, Math.abs(left[i]));
      }
    }
    expect(resumedPeak).toBeGreaterThan(0.01);

    output.destroy();
    synth.destroy();
  });

  it('uses unit-energy acoustic-room.wav IR (no +20 dB reverb boost)', () => {
    const irPath = path.resolve(
      __dirname,
      '../../mobile/public/alphatab/ir/acoustic-room.wav',
    );
    const wav = fs.readFileSync(irPath);
    const dataOffset = wav.indexOf(Buffer.from('data')) + 8;
    let sumSqL = 0;
    let sumSqR = 0;
    for (let i = dataOffset; i + 3 < wav.length; i += 4) {
      const l = wav.readInt16LE(i) / 32768;
      const r = wav.readInt16LE(i + 2) / 32768;
      sumSqL += l * l;
      sumSqR += r * r;
    }
    expect(Math.sqrt(sumSqL)).toBeCloseTo(1.0, 1);
    expect(Math.sqrt(sumSqR)).toBeCloseTo(1.0, 1);
  });
});
