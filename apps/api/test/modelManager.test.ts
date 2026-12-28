import { describe, expect, it } from 'vitest';
import {
  ACTIVE_MUSCRIPTOR_MODEL_KEY,
  BASIC_PITCH_APACHE_NOTICE,
  BASIC_PITCH_CONTOUR_COMMIT,
  BASIC_PITCH_CONTOUR_MODEL,
  BEAT_THIS_MODEL_FILES,
  BEAT_THIS_PACK_BYTES,
  BEAT_THIS_REVISION,
  INITIAL_BEAT_PACK_STATE,
  INITIAL_BEND_MODEL_STATE,
  INITIAL_FRETTING_PACK_STATE,
  MUSCRIPTOR_CC_BY_NC_NOTICE,
  MUSCRIPTOR_GGUF_REVISION,
  MUSCRIPTOR_MODELS,
  computeTotalInstalledModelBytes,
  createInitialModelPackState,
  formatBytesCompact,
  formatMuscriptorBackendLabel,
  isValidSha256Checksum,
  normalizeSha256,
  reduceModelPackState,
  resolveEffectiveActiveTier,
  validateFrettingPackFilenames,
} from '../../mobile/src/lib/modelManagerHelpers';

describe('modelManagerHelpers (MuScriptor Phase 1)', () => {
  it('pins DamRsn/muscriptor-gguf revision and exact v1/SHA256SUMS hashes', () => {
    expect(MUSCRIPTOR_GGUF_REVISION).toBe('13a851294c5b5701966e850c7eba326f9da97e8d');
    expect(ACTIVE_MUSCRIPTOR_MODEL_KEY).toBe('vgtab:active-muscriptor-model:v1');

    expect(MUSCRIPTOR_MODELS.medium.bytes).toBe(618_442_496);
    expect(MUSCRIPTOR_MODELS.medium.sha256).toBe(
      '3850cc9e5b436b17a09bd25b8f2615cb3366ab96a71e7b50f73a793a917fdf03',
    );
    expect(MUSCRIPTOR_MODELS.medium.url).toContain(MUSCRIPTOR_GGUF_REVISION);
    expect(MUSCRIPTOR_MODELS.medium.recommended).toBe(true);

    expect(MUSCRIPTOR_MODELS.small.bytes).toBe(209_425_152);
    expect(MUSCRIPTOR_MODELS.small.sha256).toBe(
      '925f55af65a20ebc4f8b45ceaf095a12b72493d436cb112623cd0041a1af23d4',
    );
    expect(MUSCRIPTOR_MODELS.small.url).toContain(MUSCRIPTOR_GGUF_REVISION);
    expect(MUSCRIPTOR_MODELS.small.badge).toContain('2022');
  });

  it('includes verbatim CC BY-NC 4.0 and Mirelo/Kyutai conditions of use', () => {
    expect(MUSCRIPTOR_CC_BY_NC_NOTICE).toContain('CC BY-NC 4.0');
    expect(MUSCRIPTOR_CC_BY_NC_NOTICE).toContain('Mirelo and Kyutai');
    expect(MUSCRIPTOR_CC_BY_NC_NOTICE).toContain('indemnify, defend, and hold harmless');
  });

  it('resolves active model tier across neither, Medium-only, Small-only, and both installed', () => {
    // Neither installed
    expect(resolveEffectiveActiveTier({ medium: false, small: false }, null)).toBeNull();
    expect(resolveEffectiveActiveTier({ medium: false, small: false }, 'medium')).toBeNull();

    // Medium-only
    expect(resolveEffectiveActiveTier({ medium: true, small: false }, null)).toBe('medium');
    expect(resolveEffectiveActiveTier({ medium: true, small: false }, 'small')).toBe('medium');

    // Small-only
    expect(resolveEffectiveActiveTier({ medium: false, small: true }, null)).toBe('small');
    expect(resolveEffectiveActiveTier({ medium: false, small: true }, 'medium')).toBe('small');

    // Both installed -> defaults to medium, honors explicit user choice
    expect(resolveEffectiveActiveTier({ medium: true, small: true }, null)).toBe('medium');
    expect(resolveEffectiveActiveTier({ medium: true, small: true }, 'medium')).toBe('medium');
    expect(resolveEffectiveActiveTier({ medium: true, small: true }, 'small')).toBe('small');
  });

  it('validates SHA-256 checksums and transitions download/verify/mismatch/cancel/delete cleanly', () => {
    const med = MUSCRIPTOR_MODELS.medium;
    expect(normalizeSha256(` ${med.sha256.toUpperCase()} `)).toBe(med.sha256);
    expect(isValidSha256Checksum(med.sha256, med.sha256)).toBe(true);
    expect(isValidSha256Checksum(med.sha256.toUpperCase(), med.sha256)).toBe(true);
    expect(isValidSha256Checksum('0'.repeat(64), med.sha256)).toBe(false);
    expect(isValidSha256Checksum('bad', med.sha256)).toBe(false);

    let state = createInitialModelPackState('medium');
    expect(state.status).toBe('not_installed');

    state = reduceModelPackState(state, { type: 'start_download', totalBytes: med.bytes }, 'medium');
    expect(state.status).toBe('downloading');
    state = reduceModelPackState(
      state,
      { type: 'progress', bytesWritten: med.bytes / 2, totalBytes: med.bytes },
      'medium',
    );
    expect(state.progress).toBeCloseTo(0.5, 4);

    state = reduceModelPackState(state, { type: 'start_verify' }, 'medium');
    expect(state.status).toBe('verifying');

    const mismatch = reduceModelPackState(
      state,
      { type: 'error', message: 'SHA-256 checksum mismatch' },
      'medium',
    );
    expect(mismatch.status).toBe('error');
    expect(reduceModelPackState(mismatch, { type: 'cancel' }, 'medium')).toEqual(
      createInitialModelPackState('medium'),
    );

    const installed = reduceModelPackState(
      state,
      { type: 'installed', bytesWritten: med.bytes, sha256: med.sha256.toUpperCase() },
      'medium',
    );
    expect(installed.status).toBe('installed');
    expect(installed.sha256).toBe(med.sha256);
    expect(reduceModelPackState(installed, { type: 'deleted' }, 'medium')).toEqual(
      createInitialModelPackState('medium'),
    );
  });

  it('formats byte sizes and accelerator labels cleanly', () => {
    expect(formatBytesCompact(MUSCRIPTOR_MODELS.medium.bytes)).toBe('590 MB');
    expect(formatBytesCompact(MUSCRIPTOR_MODELS.small.bytes)).toBe('200 MB');
    expect(formatMuscriptorBackendLabel({ hasVulkan: true })).toBe('Vulkan GPU');
    expect(formatMuscriptorBackendLabel({ hasMetal: true })).toBe('Metal GPU');
    expect(formatMuscriptorBackendLabel({ recommendedBackend: 'CPU' })).toBe('CPU');
  });

  it('pins optional 230 KB Basic Pitch nmp.onnx contour enricher metadata and Apache-2.0 NOTICE', () => {
    expect(BASIC_PITCH_CONTOUR_MODEL.filename).toBe('nmp.onnx');
    expect(BASIC_PITCH_CONTOUR_MODEL.bytes).toBe(230_444);
    expect(BASIC_PITCH_CONTOUR_MODEL.sha256).toBe(
      '2c3c1d144bfa61ad236e92e169c13535c880469a12a047d4e73451f2c059a0ec',
    );
    expect(BASIC_PITCH_CONTOUR_MODEL.url).toContain(BASIC_PITCH_CONTOUR_COMMIT);
    expect(BASIC_PITCH_APACHE_NOTICE).toContain('Apache License 2.0');
    expect(BASIC_PITCH_APACHE_NOTICE).toContain('Spotify AB');
    expect(BASIC_PITCH_APACHE_NOTICE).toContain('CPUExecutionProvider');
  });

  it('pins Phase 3 Beat This! Small pack, Fretting local import validation, and total storage sum', () => {
    expect(BEAT_THIS_MODEL_FILES.length).toBe(2);
    expect(BEAT_THIS_PACK_BYTES).toBe(10_555_642 + 4_468_830);
    for (const f of BEAT_THIS_MODEL_FILES) {
      expect(f.url).toContain(BEAT_THIS_REVISION);
      expect(f.sha256.length).toBe(64);
    }

    expect(
      validateFrettingPackFilenames([
        'fretting_t5_encoder.onnx',
        'fretting_t5_decoder.onnx',
        'tokenizer.json',
      ]),
    ).toEqual({ valid: true, missing: [] });
    expect(validateFrettingPackFilenames(['fretting_t5_encoder.onnx'])).toEqual({
      valid: false,
      missing: ['fretting_t5_decoder.onnx', 'tokenizer.json'],
    });

    const zero = computeTotalInstalledModelBytes({
      medium: createInitialModelPackState('medium'),
      small: createInitialModelPackState('small'),
      bend: INITIAL_BEND_MODEL_STATE,
      beat: INITIAL_BEAT_PACK_STATE,
      fretting: INITIAL_FRETTING_PACK_STATE,
    });
    expect(zero).toBe(0);

    const installedSum = computeTotalInstalledModelBytes({
      medium: { ...createInitialModelPackState('medium'), status: 'installed', bytesWritten: 618_442_496 },
      small: createInitialModelPackState('small'),
      bend: { ...INITIAL_BEND_MODEL_STATE, status: 'installed', bytesWritten: 230_444 },
      beat: { ...INITIAL_BEAT_PACK_STATE, status: 'installed', bytesWritten: BEAT_THIS_PACK_BYTES },
      fretting: { status: 'installed', totalBytes: 18_000_000, error: null },
    });
    expect(installedSum).toBe(618_442_496 + 230_444 + BEAT_THIS_PACK_BYTES + 18_000_000);
  });
});
