import { describe, expect, it } from 'vitest';
import {
  getDifficultyLabel,
  getDifficultyRangeForTier,
  getDifficultyTier,
  normalizeDifficulty,
  normalizeQualityRating,
  sortTabs,
} from '../ratings';

describe('ratings helpers', () => {
  it('normalizes numeric, fractional, and descriptive difficulty values', () => {
    expect(normalizeDifficulty(3)).toBe(3);
    expect(normalizeDifficulty(4.56)).toBe(4.6);
    expect(normalizeDifficulty(99)).toBe(5);
    expect(normalizeDifficulty(0)).toBeNull();
    expect(normalizeDifficulty('3/5')).toBe(3);
    expect(normalizeDifficulty('7/10')).toBe(3.5);
    expect(normalizeDifficulty('Very Easy')).toBe(1.0);
    expect(normalizeDifficulty('Beginner')).toBe(1.5);
    expect(normalizeDifficulty('Easy')).toBe(2.0);
    expect(normalizeDifficulty('Intermediate')).toBe(3.0);
    expect(normalizeDifficulty('Hard')).toBe(4.0);
    expect(normalizeDifficulty('Expert')).toBe(5.0);
    expect(normalizeDifficulty('★★★☆☆')).toBe(3.0);
    expect(normalizeDifficulty('N/A')).toBeNull();
    expect(normalizeDifficulty(null)).toBeNull();
  });

  it('normalizes quality ratings into 1.0–5.0', () => {
    expect(normalizeQualityRating(4.82)).toBe(4.8);
    expect(normalizeQualityRating('4.5/5')).toBe(4.5);
    expect(normalizeQualityRating('8/10')).toBe(4.0);
    expect(normalizeQualityRating('4.142857 average quality rating')).toBe(4.1);
    expect(normalizeQualityRating(null)).toBeNull();
  });

  it('maps difficulty numbers into tiers, labels, and ranges', () => {
    expect(getDifficultyTier(1.5)).toBe('Beginner');
    expect(getDifficultyTier(3.0)).toBe('Intermediate');
    expect(getDifficultyTier(4.5)).toBe('Advanced');
    expect(getDifficultyTier(null)).toBeNull();

    expect(getDifficultyLabel(1.0)).toBe('Very Easy');
    expect(getDifficultyLabel(2.0)).toBe('Easy');
    expect(getDifficultyLabel(2.4)).toBe('Easy');
    expect(getDifficultyLabel(3.0)).toBe('Intermediate');
    expect(getDifficultyLabel(3.5)).toBe('Intermediate');
    expect(getDifficultyLabel(4.0)).toBe('Advanced');
    expect(getDifficultyLabel(5.0)).toBe('Expert');
    expect(getDifficultyLabel(null)).toBe('Unrated');

    expect(getDifficultyRangeForTier('Beginner')).toEqual({ max: 2.49 });
    expect(getDifficultyRangeForTier('Intermediate')).toEqual({ min: 2.5, max: 3.74 });
    expect(getDifficultyRangeForTier('Advanced')).toEqual({ min: 3.75 });
  });

  it('sorts tabs by difficulty and quality while pushing unrated tabs last', () => {
    const items = [
      { id: 'unrated', difficulty: null, qualityRating: null },
      { id: 'hard', difficulty: 4.5, qualityRating: 4.9 },
      { id: 'easy', difficulty: 1.5, qualityRating: 3.8 },
      { id: 'mid', difficulty: 3.0, qualityRating: 4.4 },
    ];

    expect(sortTabs(items, 'difficulty_asc').map((t) => t.id)).toEqual([
      'easy',
      'mid',
      'hard',
      'unrated',
    ]);

    expect(sortTabs(items, 'difficulty_desc').map((t) => t.id)).toEqual([
      'hard',
      'mid',
      'easy',
      'unrated',
    ]);

    expect(sortTabs(items, 'quality_desc').map((t) => t.id)).toEqual([
      'hard',
      'mid',
      'easy',
      'unrated',
    ]);
  });
});
