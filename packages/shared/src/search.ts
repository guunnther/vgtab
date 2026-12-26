import type { TabSummary } from './types';

/**
 * Normalize text for lenient matching:
 * - Lowercase
 * - Strip diacritics/accents ("Pokémon" -> "pokemon")
 * - Strip apostrophes/smart quotes ("Majora's" -> "majoras", "Diddy’s" -> "diddys")
 * - Replace remaining punctuation with single spaces
 */
export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’‘`´]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Fast Damerau-Levenshtein distance (supports insertions, deletions,
 * substitutions, and adjacent transpositions like "zleda" -> "zelda")
 * with early exit once every cell in a row exceeds `maxDist`.
 */
export function damerauLevenshtein(a: string, b: string, maxDist = 2): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  let prevPrev = new Array<number>(lb + 1).fill(0);
  let prev = new Array<number>(lb + 1);
  let curr = new Array<number>(lb + 1);

  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = curr[0];

    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        prev[j] + 1,      // deletion
        curr[j - 1] + 1,  // insertion
        prev[j - 1] + cost, // substitution
      );

      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        val = Math.min(val, prevPrev[j - 2] + 1); // transposition
      }

      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }

    if (rowMin > maxDist) return maxDist + 1;

    const tmp = prevPrev;
    prevPrev = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[lb];
}

function getAllowedTypos(tokenLength: number): number {
  if (tokenLength <= 2) return 0;
  if (tokenLength <= 7) return 1;
  return 2;
}

function scoreTokenAgainstField(
  qToken: string,
  fieldNormalized: string,
  fieldTokens: string[],
  weight: number,
): number {
  if (!fieldNormalized) return 0;

  // Exact word match
  for (const ft of fieldTokens) {
    if (ft === qToken) return 20 * weight;
  }

  // Prefix match (great for partial typing like "gerud" or "ocar")
  for (const ft of fieldTokens) {
    if (ft.startsWith(qToken)) return 14 * weight;
  }

  // Substring match inside normalized field (handles merged words like "supermario")
  if (qToken.length >= 3 && fieldNormalized.includes(qToken)) {
    return 10 * weight;
  }

  // Fuzzy Damerau-Levenshtein match against individual words
  const maxDist = getAllowedTypos(qToken.length);
  if (maxDist > 0) {
    let bestDist = maxDist + 1;
    for (const ft of fieldTokens) {
      if (ft.length < 2) continue;
      // Allow fuzzy matching against full token OR matching-length prefix (e.g. "majro" -> "majoras")
      const dist = damerauLevenshtein(qToken, ft, maxDist);
      if (dist < bestDist) bestDist = dist;
      if (ft.length > qToken.length + maxDist && qToken.length >= 4) {
        const prefixDist = damerauLevenshtein(
          qToken,
          ft.slice(0, qToken.length),
          maxDist,
        );
        if (prefixDist < bestDist) bestDist = prefixDist;
      }
      if (bestDist === 1) break;
    }

    if (bestDist <= maxDist) {
      return Math.max(2, (11 - bestDist * 4) * weight);
    }
  }

  return 0;
}

export type SearchableTabFields = Pick<
  TabSummary,
  'songTitle' | 'game' | 'author' | 'console'
>;

/**
 * Score how well a tab matches a user query (0 = no match, higher = stronger).
 * Tolerates missing apostrophes ("majoras mask" -> "Majora's Mask"),
 * accents ("pokemon" -> "Pokémon"), punctuation, reordered words, and typos.
 */
export function scoreSearchMatch(query: string, tab: SearchableTabFields): number {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return 1;

  const queryTokens = normQuery.split(' ').filter(Boolean);
  if (queryTokens.length === 0) return 1;

  const titleNorm = normalizeSearchText(tab.songTitle);
  const gameNorm = normalizeSearchText(tab.game);
  const authorNorm = normalizeSearchText(tab.author);
  const consoleNorm = normalizeSearchText(tab.console);

  const combinedNorm = `${titleNorm} ${gameNorm} ${authorNorm} ${consoleNorm}`;
  const compactQuery = normQuery.replace(/\s+/g, '');
  const compactCombined = combinedNorm.replace(/\s+/g, '');

  const titleTokens = titleNorm ? titleNorm.split(' ') : [];
  const gameTokens = gameNorm ? gameNorm.split(' ') : [];
  const authorTokens = authorNorm ? authorNorm.split(' ') : [];
  const consoleTokens = consoleNorm ? consoleNorm.split(' ') : [];

  let totalScore = 0;

  // Big boost for exact normalized phrase match
  if (titleNorm.includes(normQuery)) totalScore += 80;
  else if (gameNorm.includes(normQuery)) totalScore += 60;
  else if (combinedNorm.includes(normQuery)) totalScore += 40;
  else if (compactQuery.length >= 5 && compactCombined.includes(compactQuery)) {
    totalScore += 35;
  }

  // Every query token must match at least one field (exact, prefix, or fuzzy)
  let matchedAll = true;
  for (const qt of queryTokens) {
    const titleScore = scoreTokenAgainstField(qt, titleNorm, titleTokens, 1.5);
    const gameScore = scoreTokenAgainstField(qt, gameNorm, gameTokens, 1.2);
    const authorScore = scoreTokenAgainstField(qt, authorNorm, authorTokens, 0.7);
    const consoleScore = scoreTokenAgainstField(qt, consoleNorm, consoleTokens, 0.8);

    const best = Math.max(titleScore, gameScore, authorScore, consoleScore);
    if (best === 0) {
      matchedAll = false;
      break;
    }
    totalScore += best;
  }

  if (matchedAll) {
    return totalScore;
  }

  // Fallback for merged single-word query like "supermario" or "zeldaoot"
  if (
    queryTokens.length === 1 &&
    compactQuery.length >= 5 &&
    compactCombined.includes(compactQuery)
  ) {
    return 30;
  }

  return 0;
}
