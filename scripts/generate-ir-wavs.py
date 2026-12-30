#!/usr/bin/env python3
"""
Generate 3 compact, original (CC0-equivalent) 44.1 kHz 16-bit PCM impulse
response WAV files for VGTab's Web Audio DSP Tone Rack:

  - acoustic-room.wav  (~0.45 s stereo): warm wooden practice-room reflections
  - cab-2x12.wav       (~0.04 s mono):   miked 2x12 open-back guitar cabinet
  - cab-bass-4x10.wav  (~0.04 s mono):   miked 4x10 sealed bass cabinet

Deterministic output (fixed RNG seed) so re-running produces identical files.
"""

from __future__ import annotations

import os
import wave
import numpy as np

SR = 44100
OUT_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "apps",
    "mobile",
    "public",
    "alphatab",
    "ir",
)


def write_wav_pcm16(path: str, data: np.ndarray, sr: int = SR) -> None:
    """Write float array shaped (samples,) or (samples, channels) as 16-bit WAV."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if data.ndim == 1:
        channels = 1
        interleaved = data
    else:
        channels = data.shape[1]
        interleaved = data.reshape(-1)
    clipped = np.clip(interleaved, -1.0, 1.0)
    pcm = (clipped * 32767.0).astype("<i2")
    with wave.open(path, "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def one_pole_lp(x: np.ndarray, cutoff_hz: float, sr: int = SR) -> np.ndarray:
    alpha = 1.0 - np.exp(-2.0 * np.pi * cutoff_hz / sr)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += alpha * (x[i] - acc)
        y[i] = acc
    return y


def one_pole_hp(x: np.ndarray, cutoff_hz: float, sr: int = SR) -> np.ndarray:
    return x - one_pole_lp(x, cutoff_hz, sr)


def minimum_phase_from_mag(mag: np.ndarray) -> np.ndarray:
    """Convert non-negative linear magnitude spectrum (rfft grid) to minimum-phase IR."""
    n_fft = (len(mag) - 1) * 2
    full_mag = np.concatenate([mag, mag[-2:0:-1]])
    log_mag = np.log(np.maximum(full_mag, 1e-6))
    cep = np.fft.ifft(log_mag).real
    # Fold anti-causal cepstrum onto causal side
    win = np.zeros(n_fft)
    win[0] = 1.0
    win[1 : n_fft // 2] = 2.0
    win[n_fft // 2] = 1.0
    min_phase_spec = np.exp(np.fft.fft(cep * win))
    ir = np.fft.ifft(min_phase_spec).real
    return ir


def generate_acoustic_room() -> np.ndarray:
    """0.45 s stereo warm wooden studio room with early reflections and dark tail."""
    rng = np.random.default_rng(20261228)
    n = int(0.45 * SR)
    t = np.arange(n) / SR
    ir = np.zeros((n, 2), dtype=np.float64)

    # Small stereo early reflections (ms, gain L, gain R)
    early = [
        (4.8, 0.34, 0.22),
        (7.3, 0.18, 0.31),
        (11.6, 0.25, 0.17),
        (16.2, 0.16, 0.22),
        (21.9, 0.19, 0.14),
        (27.5, 0.12, 0.16),
        (34.1, 0.10, 0.11),
        (41.8, 0.08, 0.09),
    ]
    for delay_ms, gl, gr in early:
        idx = int(delay_ms * SR / 1000.0)
        if 0 <= idx < n:
            ir[idx, 0] += gl
            ir[idx, 1] += gr

    # Smooth exponentially decaying diffused tail (wood absorption rolls off highs)
    # Apply slight onset ramp so direct path merges naturally with tail.
    onset_ramp = np.clip((t - 0.008) / 0.025, 0.0, 1.0)
    decay_l = np.exp(-t * 10.5) * onset_ramp
    decay_r = np.exp(-t * 10.8) * onset_ramp
    tail_l = one_pole_hp(one_pole_lp(rng.standard_normal(n), 3200.0), 180.0) * decay_l
    tail_r = one_pole_hp(one_pole_lp(rng.standard_normal(n), 3000.0), 180.0) * decay_r
    ir[:, 0] += tail_l * 0.26
    ir[:, 1] += tail_r * 0.26

    # Gentle end fade-out to avoid truncation click
    fade = int(0.02 * SR)
    ir[-fade:, :] *= np.linspace(1.0, 0.0, fade)[:, None]

    # Unit-energy normalize per channel so Web Audio ConvolverNode (normalize=false)
    # has 0 dB convolution gain; wet/dry mix controls true perceived reverb level.
    for ch in range(2):
        energy = np.sqrt(np.sum(ir[:, ch] * ir[:, ch]))
        if energy > 0:
            ir[:, ch] = ir[:, ch] / energy
    peak = np.max(np.abs(ir))
    if peak > 0.95:
        ir = ir / peak * 0.95
    return ir


def generate_cab_2x12() -> np.ndarray:
    """~0.04 s mono miked 2x12 guitar cabinet IR (removes fizz above 5 kHz)."""
    n_fft = 2048
    out_len = 1764  # 40 ms @ 44.1 kHz
    freqs = np.fft.rfftfreq(n_fft, 1.0 / SR)
    f = np.maximum(freqs, 1.0)

    # Highpass (speaker enclosure cutoff ~82 Hz)
    hp = 1.0 / np.sqrt(1.0 + (82.0 / f) ** 6)
    # Low-end cabinet resonance bump (~115 Hz)
    res_low = 1.0 + 0.55 * np.exp(-((np.log2(f / 115.0)) / 0.34) ** 2)
    # Subtle off-axis mid scoop (~460 Hz)
    scoop = 1.0 - 0.28 * np.exp(-((np.log2(f / 460.0)) / 0.45) ** 2)
    # Celestion-style upper-mid bark (~2.35 kHz)
    bark = 1.0 + 0.62 * np.exp(-((np.log2(f / 2350.0)) / 0.52) ** 2)
    # Cone notch dip (~3.8 kHz)
    notch = 1.0 - 0.22 * np.exp(-((np.log2(f / 3800.0)) / 0.25) ** 2)
    # Steep speaker rolloff above ~4.9 kHz (tames WaveShaper harmonic fizz)
    lp = 1.0 / np.sqrt(1.0 + (f / 4900.0) ** 8)

    mag = hp * res_low * scoop * bark * notch * lp
    ir = minimum_phase_from_mag(mag)[:out_len].copy()

    # Short subtle cab box reflection
    rng = np.random.default_rng(20261229)
    t = np.arange(out_len) / SR
    box = one_pole_lp(rng.standard_normal(out_len), 2600.0) * np.exp(-t * 190.0)
    box[0] = 0.0
    ir += box * 0.015

    fade = 128
    ir[-fade:] *= np.linspace(1.0, 0.0, fade)

    # Normalize to modest convolution gain so wet 100% matches dry loudness closely
    energy = np.sqrt(np.sum(ir * ir))
    if energy > 0:
        ir = ir / energy * 0.85
    peak = np.max(np.abs(ir))
    if peak > 0.95:
        ir = ir / peak * 0.95
    return ir


def generate_cab_bass_4x10() -> np.ndarray:
    """~0.04 s mono miked 4x10 bass cabinet IR (deep punch, smooth top end)."""
    n_fft = 2048
    out_len = 1764  # 40 ms @ 44.1 kHz
    freqs = np.fft.rfftfreq(n_fft, 1.0 / SR)
    f = np.maximum(freqs, 1.0)

    hp = 1.0 / np.sqrt(1.0 + (48.0 / f) ** 4)
    punch = 1.0 + 0.65 * np.exp(-((np.log2(f / 82.0)) / 0.42) ** 2)
    low_mid = 1.0 - 0.18 * np.exp(-((np.log2(f / 320.0)) / 0.5) ** 2)
    growl = 1.0 + 0.35 * np.exp(-((np.log2(f / 1450.0)) / 0.55) ** 2)
    lp = 1.0 / np.sqrt(1.0 + (f / 3800.0) ** 6)

    mag = hp * punch * low_mid * growl * lp
    ir = minimum_phase_from_mag(mag)[:out_len].copy()

    fade = 128
    ir[-fade:] *= np.linspace(1.0, 0.0, fade)

    energy = np.sqrt(np.sum(ir * ir))
    if energy > 0:
        ir = ir / energy * 0.9
    peak = np.max(np.abs(ir))
    if peak > 0.95:
        ir = ir / peak * 0.95
    return ir


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    outputs = [
        ("acoustic-room.wav", generate_acoustic_room()),
        ("cab-2x12.wav", generate_cab_2x12()),
        ("cab-bass-4x10.wav", generate_cab_bass_4x10()),
    ]
    for name, buf in outputs:
        path = os.path.join(OUT_DIR, name)
        write_wav_pcm16(path, buf)
        print(f"wrote {name}: {os.path.getsize(path)} bytes, shape={buf.shape}")


if __name__ == "__main__":
    main()
