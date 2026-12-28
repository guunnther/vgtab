import { describe, expect, it } from 'vitest';
import {
  MUSCRIPTOR_DRUM_PROGRAM,
  classifyMuScriptorTrack,
  computePlayableMidiBounds,
  deduplicateOverlappingNotes,
  getMuScriptorInstrumentGroupsForMode,
  groupMuScriptorNotes,
  mergeNotesForBeatTracking,
} from '../muscriptorAdapter';
import { getTuningPreset, type MuScriptorRawNote } from '../types';

describe('muscriptorAdapter', () => {
  const std = getTuningPreset('standard');
  const dropD = getTuningPreset('drop_d');

  it('classifies MT3_FULL_PLUS programs into Guitar, Bass, Keys, Other, and Drums (incl. program 96)', () => {
    expect(classifyMuScriptorTrack({ onsetSec: 0, offsetSec: 0.5, midiPitch: 64, program: 24, isDrum: false })).toBe('guitar');
    expect(classifyMuScriptorTrack({ onsetSec: 0, offsetSec: 0.5, midiPitch: 64, program: 26, isDrum: false })).toBe('guitar');
    expect(classifyMuScriptorTrack({ onsetSec: 0, offsetSec: 0.5, midiPitch: 64, program: 29, isDrum: false })).toBe('guitar');
    expect(classifyMuScriptorTrack({ onsetSec: 0, offsetSec: 0.5, midiPitch: 40, program: 33, isDrum: false })).toBe('bass');
    expect(classifyMuScriptorTrack({ onsetSec: 0, offsetSec: 0.5, midiPitch: 60, program: 0, isDrum: false })).toBe('keys');
    expect(classifyMuScriptorTrack({ onsetSec: 0, offsetSec: 0.5, midiPitch: 72, program: 80, isDrum: false })).toBe('keys');
    expect(classifyMuScriptorTrack({ onsetSec: 0, offsetSec: 0.1, midiPitch: 36, program: MUSCRIPTOR_DRUM_PROGRAM, isDrum: true })).toBe('drums');
    // Match msl::instrumentGroupFor: program 96 routes to Drums
    expect(classifyMuScriptorTrack({ onsetSec: 0, offsetSec: 0.2, midiPitch: 38, program: 96, isDrum: false })).toBe('drums');
    expect(classifyMuScriptorTrack({ onsetSec: 0, offsetSec: 0.5, midiPitch: 67, program: 48, isDrum: false })).toBe('other');
  });

  it('deduplicates simultaneous/touching same-pitch duplicates and trims re-articulated overlaps', () => {
    const out = deduplicateOverlappingNotes([
      { midi: 64, startSec: 1.0, endSec: 1.4, amplitude: 0.85 },
      { midi: 64, startSec: 1.01, endSec: 1.7, amplitude: 0.9 }, // near-identical onset -> keep longer endSec
      { midi: 64, startSec: 1.5, endSec: 2.0, amplitude: 0.85 }, // re-articulated overlap -> trim prior endSec to 1.5
    ]);
    expect(out.length).toBe(2);
    expect(out[0].startSec).toBeCloseTo(1.0, 5);
    expect(out[0].endSec).toBeCloseTo(1.5, 5);
    expect(out[0].amplitude).toBeCloseTo(0.9, 5);
    expect(out[1].startSec).toBeCloseTo(1.5, 5);
    expect(out[1].endSec).toBeCloseTo(2.0, 5);
  });

  it('groups tracks and filters Guitar/Bass pitches to tuning + capo bounds', () => {
    expect(computePlayableMidiBounds(std.tuningMidi, 0, 22)).toEqual({ minMidi: 40, maxMidi: 86 });
    expect(computePlayableMidiBounds(std.tuningMidi, 2, 22)).toEqual({ minMidi: 42, maxMidi: 86 });
    expect(computePlayableMidiBounds(dropD.tuningMidi, 0, 22)).toEqual({ minMidi: 38, maxMidi: 86 });

    const raw: MuScriptorRawNote[] = [
      { onsetSec: 0.0, offsetSec: 0.4, midiPitch: 40, program: 29, isDrum: false }, // E2 (out of bounds with capo 2)
      { onsetSec: 0.5, offsetSec: 0.9, midiPitch: 64, program: 29, isDrum: false }, // E4 (in bounds)
      { onsetSec: 0.5, offsetSec: 0.9, midiPitch: 95, program: 29, isDrum: false }, // too high
      { onsetSec: 0.0, offsetSec: 0.5, midiPitch: 33, program: 33, isDrum: false }, // bass A1
      { onsetSec: 0.0, offsetSec: 0.5, midiPitch: 12, program: 33, isDrum: false }, // sub-bass out of bounds
      { onsetSec: 0.0, offsetSec: 0.5, midiPitch: 60, program: 0, isDrum: false }, // piano C4
      { onsetSec: 0.0, offsetSec: 0.01, midiPitch: 36, program: 128, isDrum: true }, // kick
    ];

    const tracks = groupMuScriptorNotes(raw, {
      tuningMidi: std.tuningMidi,
      capo: 2,
    });
    expect(tracks.map((t) => t.id)).toEqual(['guitar', 'bass', 'keys', 'drums']);
    expect(tracks[0].notes.map((n) => n.midi)).toEqual([64]);
    expect(tracks[1].notes.map((n) => n.midi)).toEqual([33]);
    expect(tracks[2].notes.map((n) => n.midi)).toEqual([60]);
    expect(tracks[3].isDrum).toBe(true);
    expect(tracks[3].notes.length).toBe(1);

    const beatMerged = mergeNotesForBeatTracking(tracks);
    expect(beatMerged.every((n) => n.midi !== 36)).toBe(true);
    expect(beatMerged.length).toBe(3);
  });

  it('maps UI modes cleanly to muscriptor.cpp instrument group names', () => {
    expect(getMuScriptorInstrumentGroupsForMode('full_band', 'standard')).toEqual([]);
    expect(getMuScriptorInstrumentGroupsForMode('guitar_focus', 'standard')).toEqual([
      'acoustic_guitar',
      'clean_electric_guitar',
      'distorted_electric_guitar',
    ]);
    expect(getMuScriptorInstrumentGroupsForMode('guitar_focus', 'bass_4')).toEqual([
      'acoustic_bass',
      'electric_bass',
    ]);
  });
});
