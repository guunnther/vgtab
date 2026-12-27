import type { DifficultyTier, TabSortOption, TabSummary } from './types';

function clampRating(value: number): number {
  const clamped = Math.min(5, Math.max(1, value));
  return Math.round(clamped * 10) / 10;
}

/**
 * Normalize difficulty values from heterogeneous VGM tab sources into a
 * consistent 1.0–5.0 scale (or `null` when absent/unparseable).
 *
 * Accepts:
 *  - Numbers in 1..5 (e.g. `3.0`, `4.5`)
 *  - Fractions (e.g. `"3/5"`, `"7/10"`)
 *  - Descriptive labels (e.g. `"Easy"`, `"Intermediate"`, `"Advanced"`, `"Expert"`)
 */
export function normalizeDifficulty(
  raw: string | number | null | undefined,
): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? clampRating(raw) : null;
  }

  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === 'n/a' || trimmed === 'unknown' || trimmed === 'unrated') {
    return null;
  }

  // Handle fraction like "3/5", "3.5 / 5", or "7/10"
  const fracMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const denom = Number(fracMatch[2]);
    if (Number.isFinite(num) && Number.isFinite(denom) && denom > 0 && num > 0) {
      const scaled = denom === 5 ? num : (num / denom) * 5;
      return clampRating(scaled);
    }
  }

  // Plain numeric string
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    return Number.isFinite(num) && num > 0 ? clampRating(num) : null;
  }

  // Compound/descriptive text labels
  if (/very\s+easy|novice|super\s+easy/.test(trimmed)) return 1.0;
  if (/beginner/.test(trimmed)) return 1.5;
  if (/easy\s*[-/to]+\s*(?:int|med)/.test(trimmed)) return 2.5;
  if (/easy/.test(trimmed)) return 2.0;
  if (/(?:int|med)\w*\s*[-/to]+\s*(?:adv|hard)/.test(trimmed)) return 3.5;
  if (/intermediate|medium|moderate|average/.test(trimmed)) return 3.0;
  if (/very\s+hard|expert|master|insane|extreme/.test(trimmed)) return 5.0;
  if (/hard|advanced|difficult|challenging/.test(trimmed)) return 4.0;

  // Star symbols e.g. "★★★☆☆"
  const filledStars = (trimmed.match(/★/g) ?? []).length;
  if (filledStars >= 1 && filledStars <= 5) {
    return clampRating(filledStars);
  }

  return null;
}

/**
 * Normalize quality ratings (e.g. 1.0–5.0 floats or fractions) into a
 * consistent 1.0–5.0 scale rounded to one decimal place.
 */
export function normalizeQualityRating(
  raw: string | number | null | undefined,
): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? clampRating(raw) : null;
  }

  const trimmed = raw.trim();
  if (!trimmed) return null;

  const fracMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const denom = Number(fracMatch[2]);
    if (Number.isFinite(num) && Number.isFinite(denom) && denom > 0 && num > 0) {
      return clampRating(denom === 5 ? num : (num / denom) * 5);
    }
  }

  const numMatch = trimmed.match(/(\d+(?:\.\d+)?)/);
  if (numMatch) {
    const num = Number(numMatch[1]);
    return Number.isFinite(num) && num > 0 ? clampRating(num) : null;
  }

  return null;
}

export function getDifficultyTier(
  difficulty: number | null | undefined,
): Exclude<DifficultyTier, 'All'> | null {
  if (difficulty === null || difficulty === undefined || !Number.isFinite(difficulty)) {
    return null;
  }
  if (difficulty < 2.5) return 'Beginner';
  if (difficulty < 3.75) return 'Intermediate';
  return 'Advanced';
}

export function getDifficultyLabel(difficulty: number | null | undefined): string {
  const tier = getDifficultyTier(difficulty);
  if (!tier || difficulty === null || difficulty === undefined) return 'Unrated';
  // Aligned strictly with getDifficultyTier() boundaries (2.5 / 3.75) so badge colors never contradict labels
  if (difficulty < 1.5) return 'Very Easy';
  if (difficulty < 2.5) return 'Easy';
  if (difficulty < 3.75) return 'Intermediate';
  if (difficulty < 4.5) return 'Advanced';
  return 'Expert';
}

export function getDifficultyRangeForTier(tier: DifficultyTier): {
  min?: number;
  max?: number;
} {
  if (tier === 'Beginner') return { max: 2.49 };
  if (tier === 'Intermediate') return { min: 2.5, max: 3.74 };
  if (tier === 'Advanced') return { min: 3.75 };
  return {};
}

/**
 * Sort tabs by difficulty or quality rating.
 * Unrated (`null`) items are always placed at the end regardless of sort direction.
 */
export function sortTabs<T extends Pick<TabSummary, 'difficulty' | 'qualityRating'>>(
  tabs: T[],
  sort: TabSortOption,
): T[] {
  if (sort === 'default') return tabs;

  const copy = [...tabs];
  copy.sort((a, b) => {
    if (sort === 'difficulty_asc' || sort === 'difficulty_desc') {
      const aNull = a.difficulty === null || a.difficulty === undefined;
      const bNull = b.difficulty === null || b.difficulty === undefined;
      if (aNull && bNull) return 0;
      if (aNull) return 1;
      if (bNull) return -1;
      const diffCmp =
        sort === 'difficulty_asc'
          ? a.difficulty! - b.difficulty!
          : b.difficulty! - a.difficulty!;
      if (diffCmp !== 0) return diffCmp;
      // Tie-break by quality rating descending (nulls last)
      const aq = a.qualityRating ?? -1;
      const bq = b.qualityRating ?? -1;
      return bq - aq;
    }

    if (sort === 'quality_desc') {
      const aNull = a.qualityRating === null || a.qualityRating === undefined;
      const bNull = b.qualityRating === null || b.qualityRating === undefined;
      if (aNull && bNull) return 0;
      if (aNull) return 1;
      if (bNull) return -1;
      const qCmp = b.qualityRating! - a.qualityRating!;
      if (qCmp !== 0) return qCmp;
      const ad = a.difficulty ?? 99;
      const bd = b.difficulty ?? 99;
      return ad - bd;
    }

    return 0;
  });

  return copy;
}
