import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import { GUITAR_VOICES, compileAsciiToAlphaTex } from '@vgtab/shared';
import { getAllLocalFixtureTabs } from '../src/adapters/localFixtures';

describe('alphaTab round-trip for compiled ASCII fixtures', () => {
  it('parses all 4 local ASCII fixtures cleanly with AlphaTexImporter', () => {
    const asciiFixtures = getAllLocalFixtureTabs().filter(
      (t) => t.format === 'ascii' && t.rawContent,
    );
    expect(asciiFixtures.length).toBe(4);

    for (const tab of asciiFixtures) {
      const compiled = compileAsciiToAlphaTex(tab.rawContent, {
        title: tab.songTitle,
        tuningHint: tab.tuning,
      });
      expect(compiled.alphaTex).not.toBeNull();

      const importer = new alphaTab.importer.AlphaTexImporter();
      importer.initFromString(compiled.alphaTex!, new alphaTab.Settings());
      const score = importer.readScore();

      expect(score.masterBars.length).toBe(compiled.totalBars);
      expect(score.tracks.length).toBe(1);
      expect(score.tracks[0].staves[0].bars.length).toBe(compiled.totalBars);
    }
  });

  it('never overlaps non-chord notes across split barless measures (Zelda medley regression)', () => {
    const raw = [
      'e|---------2h-4--5-------------2h-4--5-----------------|',
      'B|-----2-----------------2-----------------------------|',
      'G|-----------------------------------------------------|',
      'D|-----------------------------------------------------|',
      'A|-----------------------------------------------------|',
      'E|-----------------------------------------------------|',
      '',
      'e|---------2h-4--5-------------2h-4--5-----------------|',
      'B|-----3-----------------3-----------------------------|',
      'G|-----------------------------------------------------|',
      'D|-----------------------------------------------------|',
      'A|-----------------------------------------------------|',
      'E|-----------------------------------------------------|',
    ].join('\n');

    const compiled = compileAsciiToAlphaTex(raw, { title: 'Zelda Medley Repro' });
    expect(compiled.alphaTex).not.toBeNull();
    // Should emit standard 4/4 (not 1/1) so metronome & count-in click 4 times/bar
    expect(compiled.alphaTex).not.toContain('\\ts 1 1');

    const settings = new alphaTab.Settings();
    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(compiled.alphaTex!, settings);
    const score = importer.readScore();

    const midiFile = new alphaTab.midi.MidiFile();
    const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile);
    new alphaTab.midi.MidiFileGenerator(score, settings, handler).generate();

    const noteOnsByTick = new Map<number, number[]>();
    for (const ev of midiFile.events) {
      if (ev.type === alphaTab.midi.MidiEventType.NoteOn) {
        const noteOn = ev as alphaTab.midi.NoteOnEvent;
        const list = noteOnsByTick.get(noteOn.tick) ?? [];
        list.push(noteOn.noteKey);
        noteOnsByTick.set(noteOn.tick, list);
      }
    }

    // All 16 notes in this monophonic line must fire at strictly distinct ticks
    const noteOnEvents = midiFile.events.filter(
      (ev) => ev.type === alphaTab.midi.MidiEventType.NoteOn,
    );
    expect(noteOnEvents.length).toBe(16);
    for (const [, notes] of noteOnsByTick) {
      expect(notes.length).toBe(1);
    }

    // Feel modes must order strictly: double < normal < half duration
    const half = compileAsciiToAlphaTex(raw, { feel: 'half' });
    const double = compileAsciiToAlphaTex(raw, { feel: 'double' });
    expect(double.estimatedDurationSec).toBeLessThan(compiled.estimatedDurationSec);
    expect(compiled.estimatedDurationSec).toBeLessThan(half.estimatedDurationSec);
  });

  it('transitions seamlessly across wrapped staff lines with no leading rest or stretched tail', () => {
    const wrapped = [
      'e|---0--2--3--5--7--8--10------',
      'B|-----------------------------',
      'G|-----------------------------',
      'D|-----------------------------',
      'A|-----------------------------',
      'E|-----------------------------',
      '',
      'e|---12--10--8--7--5--3--2--0--',
      'B|-----------------------------',
      'G|-----------------------------',
      'D|-----------------------------',
      'A|-----------------------------',
      'E|-----------------------------',
    ].join('\n');

    const compiled = compileAsciiToAlphaTex(wrapped, { title: 'Wrapped Line Seamless' });
    expect(compiled.alphaTex).not.toBeNull();
    // Opening 3-dash margin on either line must NOT inject a rest
    expect(compiled.alphaTex).not.toContain(' r');

    const settings = new alphaTab.Settings();
    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(compiled.alphaTex!, settings);
    const score = importer.readScore();

    const midiFile = new alphaTab.midi.MidiFile();
    const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile);
    new alphaTab.midi.MidiFileGenerator(score, settings, handler).generate();

    const noteOns = midiFile.events
      .filter((ev) => ev.type === alphaTab.midi.MidiEventType.NoteOn)
      .map((ev) => ev as alphaTab.midi.NoteOnEvent);

    // Note 10 (index 6) -> Note 12 (index 7) crosses the wrapped line break.
    // Its gap must match the steady eighth-note pulse (480 ticks), not a pause.
    const internalGap = noteOns[6].tick - noteOns[5].tick;
    const wrapGap = noteOns[7].tick - noteOns[6].tick;
    expect(noteOns[0].tick).toBe(0);
    expect(wrapGap).toBe(internalGap);
  });

  it('compiles extended ASCII symbols (PM, let ring/L, tap, bend-release, slide, PH, ghost)', () => {
    const raw = [
      'PM-----------|      let ring----------|',
      'e|---0--2--3-|--5t12--7b9r7--5s7--[5]-|',
      'B|-----------|--g5L-------------------|',
      'G|-----------|------------------------|',
      'D|-----------|------------------------|',
      'A|-----------|------------------------|',
      'E|-----------|------------------------|',
    ].join('\n');

    const compiled = compileAsciiToAlphaTex(raw, { title: 'Extended Symbols' });
    expect(compiled.alphaTex).not.toBeNull();
    const tex = compiled.alphaTex!;
    expect(tex).toContain('pm');
    expect(tex).toContain('lr');
    expect(tex).toContain('tt');
    expect(tex).toContain('sl');
    expect(tex).toContain('ph');
    expect(tex).toContain('b (0 4 0)');

    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(tex, new alphaTab.Settings());
    const score = importer.readScore();
    expect(score.masterBars.length).toBe(compiled.totalBars);
  });

  it('anchors playhead to active note columns so sparse lines do not sprint across blank space', () => {
    const sparse = [
      'e|-0--2-----------------------------------------------------|',
      'B|----------------------------------------------------------|',
      'G|----------------------------------------------------------|',
      'D|----------------------------------------------------------|',
      'A|----------------------------------------------------------|',
      'E|----------------------------------------------------------|',
    ].join('\n');

    const compiled = compileAsciiToAlphaTex(sparse, { title: 'Sparse Line' });
    expect(compiled.barToStaffMap.length).toBe(1);
    const mapping = compiled.barToStaffMap[0];
    expect(mapping.anchors.length).toBeGreaterThanOrEqual(3);
    // Final anchor must stay near the active notes rather than rushing to col 60
    const lastAnchor = mapping.anchors[mapping.anchors.length - 1];
    expect(lastAnchor.progress).toBe(1);
    expect(lastAnchor.col).toBeLessThan(20);
  });

  it('preserves staggered notes, avoids bend double-pluck, preserves chord effects, and matches tuning lengths', () => {
    // 1. Staggered note at col+1 next to a 2-digit fret on another string must NOT be skipped
    const staggered = [
      'e|-12--14--|',
      'B|--5---7--|',
      'G|---------|',
      'D|---------|',
      'A|---------|',
      'E|---------|',
    ].join('\n');
    const cStag = compileAsciiToAlphaTex(staggered, { title: 'Staggered' });
    expect(cStag.alphaTex).toContain('5.2');
    expect(cStag.alphaTex).toContain('7.2');

    // 2. Bend-release 7b9r7 must emit ONLY ONE NoteOn (not extra 9 and 7 plucks)
    const bend = [
      'e|---7b9r7---|',
      'B|-----------|',
      'G|-----------|',
      'D|-----------|',
      'A|-----------|',
      'E|-----------|',
    ].join('\n');
    const cBend = compileAsciiToAlphaTex(bend, { title: 'Bend Release' });
    const imp = new alphaTab.importer.AlphaTexImporter();
    const settings = new alphaTab.Settings();
    imp.initFromString(cBend.alphaTex!, settings);
    const score = imp.readScore();
    const midiFile = new alphaTab.midi.MidiFile();
    new alphaTab.midi.MidiFileGenerator(score, settings, new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile)).generate();
    const bendNoteOns = midiFile.events.filter((e) => e.type === alphaTab.midi.MidiEventType.NoteOn);
    expect(bendNoteOns.length).toBe(1);

    // 3. Harmonic chord stack must preserve {nh} on chord notes
    const harmChord = [
      'e|---<12>---|',
      'B|---<12>---|',
      'G|---<12>---|',
      'D|----------|',
      'A|----------|',
      'E|----------|',
    ].join('\n');
    const cHarm = compileAsciiToAlphaTex(harmChord, { title: 'Harmonic Chord' });
    expect(cHarm.alphaTex).toContain('12.1{nh}');
    expect(cHarm.alphaTex).toContain('12.2{nh}');
    const imp2 = new alphaTab.importer.AlphaTexImporter();
    imp2.initFromString(cHarm.alphaTex!, new alphaTab.Settings());
    expect(imp2.readScore().masterBars.length).toBe(1);

    // 4. Mandolin 4-string tuning detection
    const mandolin = [
      'Arr. MandolinWild',
      'e|-0--2--3--5-|',
      'B|------------|',
      'G|------------|',
      'D|------------|',
    ].join('\n');
    const cMand = compileAsciiToAlphaTex(mandolin, { title: 'Mandolin' });
    expect(cMand.tuning).toEqual(['E5', 'A4', 'D4', 'G3']);
    expect(cMand.tuning.length).toBe(4);
  });

  it('exports compiled Gerudo Valley ASCII to .gp, .mid (MThd), and .tex round-trip', () => {
    const gerudo = getAllLocalFixtureTabs().find(
      (t) => t.id === 'local:zelda-oot-gerudo-valley',
    );
    expect(gerudo?.rawContent).toBeTruthy();

    const compiled = compileAsciiToAlphaTex(gerudo!.rawContent, {
      title: gerudo!.songTitle,
      tuningHint: gerudo!.tuning,
    });
    expect(compiled.alphaTex).not.toBeNull();

    const settings = new alphaTab.Settings();
    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(compiled.alphaTex!, settings);
    const score = importer.readScore();

    // 1. Export .gp via Gp7Exporter and re-import cleanly
    const gpBytes = new alphaTab.exporter.Gp7Exporter().export(score, settings);
    expect(gpBytes.byteLength).toBeGreaterThan(200);
    const reimported = alphaTab.importer.ScoreLoader.loadScoreFromBytes(gpBytes);
    expect(reimported.masterBars.length).toBe(compiled.totalBars);

    // 2. Export multi-track .mid and verify ASCII "MThd" header
    const midiFile = new alphaTab.midi.MidiFile();
    midiFile.format = alphaTab.midi.MidiFileFormat.MultiTrack;
    const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile, true);
    new alphaTab.midi.MidiFileGenerator(score, settings, handler).generate();
    const midBytes = midiFile.toBinary();
    expect(Buffer.from(midBytes.subarray(0, 4)).toString('ascii')).toBe('MThd');

    // 3. Export .tex via AlphaTexExporter (alphaTab v1.9.0)
    const exportedTex = new alphaTab.exporter.AlphaTexExporter().exportToString(
      reimported,
      settings,
    );
    expect(exportedTex.length).toBeGreaterThan(50);
  });

  it('round-trips all 8 voices with humanize true/false cleanly through MidiFileGenerator', () => {
    const chordAndArp = [
      'Tempo: 120 BPM',
      'e|--0---0-------0-------3---5---|',
      'B|--1---1---1-------------------|',
      'G|--0---0-----------0-----------|',
      'D|--2---2-----------------------|',
      'A|--3---3-----------------------|',
      'E|------------------------------|',
    ].join('\n');

    for (const voice of GUITAR_VOICES) {
      for (const humanize of [true, false]) {
        const compiled = compileAsciiToAlphaTex(chordAndArp, {
          title: `Voice ${voice.label} (${humanize ? 'humanized' : 'dry'})`,
          program: voice.program,
          humanize,
        });
        expect(compiled.alphaTex).not.toBeNull();
        expect(compiled.alphaTex).toContain(`\\instrument ${voice.program}`);

        const settings = new alphaTab.Settings();
        const importer = new alphaTab.importer.AlphaTexImporter();
        importer.initFromString(compiled.alphaTex!, settings);
        const score = importer.readScore();
        expect(score.masterBars.length).toBe(compiled.totalBars);

        const midiFile = new alphaTab.midi.MidiFile();
        const handler = new alphaTab.midi.AlphaSynthMidiFileHandler(midiFile);
        new alphaTab.midi.MidiFileGenerator(score, settings, handler).generate();

        const noteOns = midiFile.events
          .filter((ev) => ev.type === alphaTab.midi.MidiEventType.NoteOn)
          .map((ev) => ev as alphaTab.midi.NoteOnEvent);

        // 5 + 5 + 5 = 15 note-ons across both chords and arpeggio notes
        expect(noteOns.length).toBe(15);

        if (humanize) {
          // First chord must have non-zero strum tick spread across strings
          const firstChordTicks = new Set(noteOns.slice(0, 5).map((n) => n.tick));
          expect(firstChordTicks.size).toBeGreaterThan(1);
          // Dynamic accents produce multiple distinct MIDI velocities
          const velocities = new Set(noteOns.map((n) => n.noteVelocity));
          expect(velocities.size).toBeGreaterThan(1);
        } else {
          // Dry mode keeps simultaneous chord notes locked to identical tick 0
          const firstChordTicks = new Set(noteOns.slice(0, 5).map((n) => n.tick));
          expect(firstChordTicks.size).toBe(1);
        }
      }
    }
  });
});
