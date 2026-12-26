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
});
