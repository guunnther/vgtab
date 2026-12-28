import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import {
  alphaTabStringToIndex,
  midiNoteToPitchName,
} from '../../mobile/src/lib/playbackTypes';

describe('multi-track GP5 fixture', () => {
  it('loads 3 distinct tracks (Lead, Bass, Drums) with independent MIDI channels', () => {
    const gp5Path = path.resolve(__dirname, '../fixtures/multi-track-demo.gp5');
    expect(fs.existsSync(gp5Path)).toBe(true);

    const bytes = new Uint8Array(fs.readFileSync(gp5Path));
    const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes);

    expect(score.title).toContain('Dungeon Trio');
    expect(score.masterBars.length).toBe(4);
    expect(score.tempo).toBe(120);
    expect(score.tracks.length).toBe(3);

    const [lead, bass, drums] = score.tracks;
    expect(lead.name).toBe('Lead Guitar');
    expect(lead.isPercussion).toBe(false);
    expect(lead.playbackInfo.primaryChannel).toBe(0);
    expect(lead.playbackInfo.secondaryChannel).toBe(1);
    expect(lead.playbackInfo.program).toBe(25);

    expect(bass.name).toBe('Bass Guitar');
    expect(bass.isPercussion).toBe(false);
    expect(bass.playbackInfo.primaryChannel).toBe(2);
    expect(bass.playbackInfo.secondaryChannel).toBe(3);
    expect(bass.playbackInfo.program).toBe(33);

    expect(drums.name).toBe('Drums');
    expect(drums.isPercussion).toBe(true);
    expect(drums.playbackInfo.primaryChannel).toBe(9);
  });

  it('generates MIDI NoteOn events on all 3 track channels (0, 2, 9)', () => {
    const gp5Path = path.resolve(__dirname, '../fixtures/multi-track-demo.gp5');
    const bytes = new Uint8Array(fs.readFileSync(gp5Path));
    const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes);

    const midiFile = new alphaTab.midi.MidiFile();
    const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile);
    new alphaTab.midi.MidiFileGenerator(score, new alphaTab.Settings(), handler).generate();

    const activeChannels = new Set<number>();
    for (const ev of midiFile.events) {
      if (ev.type === alphaTab.midi.MidiEventType.NoteOn) {
        const noteOn = ev as alphaTab.midi.NoteOnEvent;
        activeChannels.add(noteOn.channel);
      }
    }

    expect(activeChannels.has(0)).toBe(true); // Lead
    expect(activeChannels.has(2)).toBe(true); // Bass
    expect(activeChannels.has(9)).toBe(true); // Drums
  });

  it('inverts alphaTab Note.string (bottom-to-top) and formats tuning pitch labels for LiveFretboard', () => {
    const gp5Path = path.resolve(__dirname, '../fixtures/multi-track-demo.gp5');
    const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(
      new Uint8Array(fs.readFileSync(gp5Path)),
    );

    const lead = score.tracks[0];
    const leadFirstNote = lead.staves[0].bars[0].voices[0].beats[0].notes[0];
    // Lead high-e open note is alphaTab string 6 -> LiveFretboard top row index 0
    expect(leadFirstNote.string).toBe(6);
    expect(alphaTabStringToIndex(leadFirstNote.string, lead.staves[0].tuning.length)).toBe(0);
    expect(lead.staves[0].tuning.map(midiNoteToPitchName)).toEqual([
      'E', 'B', 'G', 'D', 'A', 'E',
    ]);

    const bass = score.tracks[1];
    const bassFirstNote = bass.staves[0].bars[0].voices[0].beats[0].notes[0];
    // Bass low-E open note is alphaTab string 1 -> LiveFretboard bottom row index 3
    expect(bassFirstNote.string).toBe(1);
    expect(alphaTabStringToIndex(bassFirstNote.string, bass.staves[0].tuning.length)).toBe(3);
    expect(bass.staves[0].tuning.map(midiNoteToPitchName)).toEqual([
      'G', 'D', 'A', 'E',
    ]);
  });
});
