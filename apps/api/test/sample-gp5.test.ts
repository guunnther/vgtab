import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import {
  ALPHA_TAB_FORMATS,
  isAlphaTabScoreFormat,
  isGuitarProFormat,
} from '@vgtab/shared';

describe('sample GP5 fixture', () => {
  it('loads cleanly with alphaTab ScoreLoader', () => {
    const gp5Path = path.resolve(__dirname, '../fixtures/sample-vgm.gp5');
    expect(fs.existsSync(gp5Path)).toBe(true);
    const bytes = new Uint8Array(fs.readFileSync(gp5Path));
    const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes);

    expect(score.title).toContain('Hyrule Overworld');
    expect(score.masterBars.length).toBe(4);
    expect(score.tracks.length).toBe(1);
    expect(score.tempo).toBe(128);
  });

  it('matches embedded mobile SAMPLE_VGM_GP5_BASE64 byte-for-byte', () => {
    const gp5Path = path.resolve(__dirname, '../fixtures/sample-vgm.gp5');
    const tsPath = path.resolve(__dirname, '../../mobile/src/lib/sampleGp5.ts');
    const fileBuf = fs.readFileSync(gp5Path);
    const tsText = fs.readFileSync(tsPath, 'utf-8');
    const match = tsText.match(/'([A-Za-z0-9+/=]+)'/);
    expect(match).not.toBeNull();
    const b64Buf = Buffer.from(match![1], 'base64');
    expect(b64Buf.equals(fileBuf)).toBe(true);

    const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(b64Buf));
    expect(score.tracks.length).toBe(1);
    expect(score.tracks[0].staves.length).toBe(1);
  });

  it('loads minimal MusicXML bytes cleanly with ScoreLoader and classifies alphaTab formats', () => {
    const musicXml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>Lead Guitar</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <key><fifths>0</fifths></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>
    </measure>
  </part>
</score-partwise>`;

    const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(
      new TextEncoder().encode(musicXml),
    );
    expect(score.masterBars.length).toBe(1);
    expect(score.tracks.length).toBe(1);
    // alphaTab's MusicXML parser may emit non-breaking spaces (\u00a0) in part names
    expect(score.tracks[0].name.replace(/\u00a0/g, ' ')).toBe('Lead Guitar');

    expect(isAlphaTabScoreFormat('ascii')).toBe(false);
    expect(isGuitarProFormat('ascii')).toBe(false);
    for (const fmt of ALPHA_TAB_FORMATS) {
      expect(isAlphaTabScoreFormat(fmt)).toBe(true);
      expect(isGuitarProFormat(fmt)).toBe(true);
    }
    expect(ALPHA_TAB_FORMATS).toContain('musicxml');
    expect(ALPHA_TAB_FORMATS).toContain('mxl');
    expect(ALPHA_TAB_FORMATS).toContain('capx');
    expect(ALPHA_TAB_FORMATS).toContain('tex');
  });
});
