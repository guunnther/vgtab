import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';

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
});
