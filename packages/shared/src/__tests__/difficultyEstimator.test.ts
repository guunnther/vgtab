import { describe, expect, it } from 'vitest';
import {
  estimateAsciiDifficulty,
  estimateAsciiDifficultyDetails,
} from '../difficultyEstimator';

describe('estimateAsciiDifficulty', () => {
  it('returns null for empty text or prose without enough tab notes', () => {
    expect(estimateAsciiDifficulty('')).toBeNull();
    expect(estimateAsciiDifficulty('Just some chords: G  D  Em  C')).toBeNull();
    expect(
      estimateAsciiDifficulty('e|-0-2-|\nB|-----|\nG|-----|\nD|-----|\nA|-----|\nE|-----|'),
    ).toBeNull();
  });

  it('scores simple slow single-note melodies lower than complex fingerstyle/shred tabs', () => {
    const simpleMelody = [
      'e|--0-------2---|--3-------2---|--0-------2---|--3-------0---|',
      'B|--------------|--------------|--------------|--------------|',
      'G|--------------|--------------|--------------|--------------|',
      'D|--------------|--------------|--------------|--------------|',
      'A|--------------|--------------|--------------|--------------|',
      'E|--------------|--------------|--------------|--------------|',
    ].join('\n');

    const fingerstyle = [
      'e|---2---0---2--|---5---3---2--|---0-2-3-5-7--|---5h7p5-3-2--|',
      'B|---3---2---3--|---5---3---3--|---1-3-5-6-8--|---5-----3-3--|',
      'G|---2---2---2--|---5---4---2--|---0-2-4-5-7--|---5-----4-2--|',
      'D|-0-----2---0--|--------------|-2------------|-0------------|',
      'A|-------0------|---3---2---0--|--------------|--------------|',
      'E|--------------|--------------|--------------|--------------|',
    ].join('\n');

    const complexShred = [
      'e|-12h15p12-10-12-14b16r14-12/17-19p15-12-|-10h14p10-8-12-15-17t22p17-15-12-|',
      'B|----------------------------------------|---------------------------------|',
      'G|------12-14-----------------------------|-----11-14-----------------------|',
      'D|---14-------10-14-12/16-----------------|---12-------9-12-16/19-----------|',
      'A|-10---------------------14-10-----------|-9----------------------12-17----|',
      'E|---------------------------------8-13---|---------------------------------|',
    ].join('\n');

    const easyScore = estimateAsciiDifficulty(simpleMelody)!;
    const midScore = estimateAsciiDifficulty(fingerstyle)!;
    const hardScore = estimateAsciiDifficulty(complexShred)!;

    expect(easyScore).toBeGreaterThanOrEqual(1.0);
    expect(easyScore).toBeLessThan(2.5);
    expect(midScore).toBeGreaterThan(easyScore);
    expect(hardScore).toBeGreaterThan(midScore);
    expect(hardScore).toBeLessThanOrEqual(5.0);
  });

  it('detects wide chord stretches and technique markers in details', () => {
    const stretchTab = [
      'e|---7---7---7--|---8---8---8--|',
      'B|---5---5---5--|---5---5---5--|',
      'G|---4h5-4h5-4--|---4---4---4--|',
      'D|---2---2---2--|---2---2---2--|',
      'A|--------------|--------------|',
      'E|--------------|--------------|',
    ].join('\n');

    const details = estimateAsciiDifficultyDetails(stretchTab);
    expect(details).not.toBeNull();
    expect(details!.maxStretch).toBeGreaterThanOrEqual(5);
    expect(details!.chordRatio).toBeGreaterThan(0.5);
    expect(details!.techniqueRatio).toBeGreaterThan(0);
  });

  it('estimates unlabeled 4-string mandolin tabs and counts uppercase techniques', () => {
    const mandolin = [
      '|-------------------------|-------------------------|',
      '|---------------------3---|-2-----------------------|',
      '|-----2-----3H2P1-2-------|-0-------3-------3-------|',
      '|-------------------------|---------4-------4-------|',
    ].join('\n');

    const details = estimateAsciiDifficultyDetails(mandolin);
    expect(details).not.toBeNull();
    expect(details!.version).toBe(3);
    expect(details!.score).toBeGreaterThan(1.5);
    expect(details!.techniqueRatio).toBeGreaterThan(0);
  });
});
