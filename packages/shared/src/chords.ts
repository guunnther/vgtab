import type { TabBlock } from './types';

export interface ChordVoicing {
  /** 6 entries ordered low-E to high-e: number = fret (0 = open), null = muted (x) */
  frets: readonly (number | null)[];
  /** Starting fret shown at the top of the chord diagram (1 = open position) */
  baseFret: number;
  /** Optional absolute fret numbers drawn as barre bars */
  barres?: readonly number[];
}

const ENHARMONIC_ROOT_MAP: Record<string, string> = {
  C: 'C',
  'C#': 'C#',
  Db: 'C#',
  D: 'D',
  'D#': 'Eb',
  Eb: 'Eb',
  E: 'E',
  Fb: 'E',
  'E#': 'F',
  F: 'F',
  'F#': 'F#',
  Gb: 'F#',
  G: 'G',
  'G#': 'Ab',
  Ab: 'Ab',
  A: 'A',
  'A#': 'Bb',
  Bb: 'Bb',
  B: 'B',
  Cb: 'B',
  'B#': 'C',
};

/**
 * 120 standard playable guitar chord voicings across all 12 chromatic roots
 * (`C`, `C#`, `D`, `Eb`, `E`, `F`, `F#`, `G`, `Ab`, `A`, `Bb`, `B`) and
 * 10 qualities (`''`, `m`, `7`, `m7`, `maj7`, `5`, `sus2`, `sus4`, `dim`, `add9`).
 */
export const CHORD_VOICINGS: Record<string, ChordVoicing> = {
  // C
  C: { frets: [null, 3, 2, 0, 1, 0], baseFret: 1 },
  Cm: { frets: [null, 3, 5, 5, 4, 3], baseFret: 3, barres: [3] },
  C7: { frets: [null, 3, 2, 3, 1, 0], baseFret: 1 },
  Cm7: { frets: [null, 3, 5, 3, 4, 3], baseFret: 3, barres: [3] },
  Cmaj7: { frets: [null, 3, 2, 0, 0, 0], baseFret: 1 },
  C5: { frets: [null, 3, 5, 5, null, null], baseFret: 3 },
  Csus2: { frets: [null, 3, 0, 0, 3, 3], baseFret: 1 },
  Csus4: { frets: [null, 3, 3, 0, 1, 1], baseFret: 1 },
  Cdim: { frets: [null, 3, 4, 5, 4, null], baseFret: 3 },
  Cadd9: { frets: [null, 3, 2, 0, 3, 0], baseFret: 1 },

  // C# / Db
  'C#': { frets: [null, 4, 6, 6, 6, 4], baseFret: 4, barres: [4] },
  'C#m': { frets: [null, 4, 6, 6, 5, 4], baseFret: 4, barres: [4] },
  'C#7': { frets: [null, 4, 6, 4, 6, 4], baseFret: 4, barres: [4] },
  'C#m7': { frets: [null, 4, 6, 4, 5, 4], baseFret: 4, barres: [4] },
  'C#maj7': { frets: [null, 4, 6, 5, 6, 4], baseFret: 4, barres: [4] },
  'C#5': { frets: [null, 4, 6, 6, null, null], baseFret: 4 },
  'C#sus2': { frets: [null, 4, 6, 6, 4, 4], baseFret: 4, barres: [4] },
  'C#sus4': { frets: [null, 4, 6, 6, 7, 4], baseFret: 4, barres: [4] },
  'C#dim': { frets: [null, 4, 5, 6, 5, null], baseFret: 4 },
  'C#add9': { frets: [null, 4, 3, 1, 4, 4], baseFret: 1 },

  // D
  D: { frets: [null, null, 0, 2, 3, 2], baseFret: 1 },
  Dm: { frets: [null, null, 0, 2, 3, 1], baseFret: 1 },
  D7: { frets: [null, null, 0, 2, 1, 2], baseFret: 1 },
  Dm7: { frets: [null, null, 0, 2, 1, 1], baseFret: 1, barres: [1] },
  Dmaj7: { frets: [null, null, 0, 2, 2, 2], baseFret: 1, barres: [2] },
  D5: { frets: [null, null, 0, 2, 3, null], baseFret: 1 },
  Dsus2: { frets: [null, null, 0, 2, 3, 0], baseFret: 1 },
  Dsus4: { frets: [null, null, 0, 2, 3, 3], baseFret: 1 },
  Ddim: { frets: [null, null, 0, 1, 3, 1], baseFret: 1 },
  Dadd9: { frets: [null, 5, 4, 2, 5, 5], baseFret: 2 },

  // Eb / D#
  Eb: { frets: [null, 6, 8, 8, 8, 6], baseFret: 6, barres: [6] },
  Ebm: { frets: [null, 6, 8, 8, 7, 6], baseFret: 6, barres: [6] },
  Eb7: { frets: [null, 6, 8, 6, 8, 6], baseFret: 6, barres: [6] },
  Ebm7: { frets: [null, 6, 8, 6, 7, 6], baseFret: 6, barres: [6] },
  Ebmaj7: { frets: [null, 6, 8, 7, 8, 6], baseFret: 6, barres: [6] },
  Eb5: { frets: [null, 6, 8, 8, null, null], baseFret: 6 },
  Ebsus2: { frets: [null, 6, 8, 8, 6, 6], baseFret: 6, barres: [6] },
  Ebsus4: { frets: [null, 6, 8, 8, 9, 6], baseFret: 6, barres: [6] },
  Ebdim: { frets: [null, null, 1, 2, 4, 2], baseFret: 1 },
  Ebadd9: { frets: [null, 6, 5, 3, 6, 6], baseFret: 3 },

  // E
  E: { frets: [0, 2, 2, 1, 0, 0], baseFret: 1 },
  Em: { frets: [0, 2, 2, 0, 0, 0], baseFret: 1 },
  E7: { frets: [0, 2, 0, 1, 0, 0], baseFret: 1 },
  Em7: { frets: [0, 2, 0, 0, 0, 0], baseFret: 1 },
  Emaj7: { frets: [0, 2, 1, 1, 0, 0], baseFret: 1 },
  E5: { frets: [0, 2, 2, null, null, null], baseFret: 1 },
  Esus2: { frets: [0, 2, 4, 4, 0, 0], baseFret: 1 },
  Esus4: { frets: [0, 2, 2, 2, 0, 0], baseFret: 1 },
  Edim: { frets: [0, 1, 2, 0, null, null], baseFret: 1 },
  Eadd9: { frets: [0, 2, 4, 1, 0, 0], baseFret: 1 },

  // F
  F: { frets: [1, 3, 3, 2, 1, 1], baseFret: 1, barres: [1] },
  Fm: { frets: [1, 3, 3, 1, 1, 1], baseFret: 1, barres: [1] },
  F7: { frets: [1, 3, 1, 2, 1, 1], baseFret: 1, barres: [1] },
  Fm7: { frets: [1, 3, 1, 1, 1, 1], baseFret: 1, barres: [1] },
  Fmaj7: { frets: [null, null, 3, 2, 1, 0], baseFret: 1 },
  F5: { frets: [1, 3, 3, null, null, null], baseFret: 1 },
  Fsus2: { frets: [1, 3, 3, 0, 1, 1], baseFret: 1, barres: [1] },
  Fsus4: { frets: [1, 3, 3, 3, 1, 1], baseFret: 1, barres: [1] },
  Fdim: { frets: [1, 2, 3, 1, null, null], baseFret: 1 },
  Fadd9: { frets: [null, null, 3, 2, 1, 3], baseFret: 1 },

  // F# / Gb
  'F#': { frets: [2, 4, 4, 3, 2, 2], baseFret: 2, barres: [2] },
  'F#m': { frets: [2, 4, 4, 2, 2, 2], baseFret: 2, barres: [2] },
  'F#7': { frets: [2, 4, 2, 3, 2, 2], baseFret: 2, barres: [2] },
  'F#m7': { frets: [2, 4, 2, 2, 2, 2], baseFret: 2, barres: [2] },
  'F#maj7': { frets: [2, 4, 3, 3, 2, 2], baseFret: 2, barres: [2] },
  'F#5': { frets: [2, 4, 4, null, null, null], baseFret: 2 },
  'F#sus2': { frets: [2, 4, 4, 1, 2, 2], baseFret: 1 },
  'F#sus4': { frets: [2, 4, 4, 4, 2, 2], baseFret: 2, barres: [2] },
  'F#dim': { frets: [2, 3, 4, 2, null, null], baseFret: 2 },
  'F#add9': { frets: [2, 4, 4, 3, 2, 4], baseFret: 2, barres: [2] },

  // G
  G: { frets: [3, 2, 0, 0, 0, 3], baseFret: 1 },
  Gm: { frets: [3, 5, 5, 3, 3, 3], baseFret: 3, barres: [3] },
  G7: { frets: [3, 2, 0, 0, 0, 1], baseFret: 1 },
  Gm7: { frets: [3, 5, 3, 3, 3, 3], baseFret: 3, barres: [3] },
  Gmaj7: { frets: [3, 2, 0, 0, 0, 2], baseFret: 1 },
  G5: { frets: [3, 5, 5, null, null, null], baseFret: 3 },
  Gsus2: { frets: [3, 0, 0, 2, 3, 3], baseFret: 1 },
  Gsus4: { frets: [3, 3, 0, 0, 1, 3], baseFret: 1 },
  Gdim: { frets: [3, 4, 5, 3, null, null], baseFret: 3 },
  Gadd9: { frets: [3, 0, 0, 2, 0, 3], baseFret: 1 },

  // Ab / G#
  Ab: { frets: [4, 6, 6, 5, 4, 4], baseFret: 4, barres: [4] },
  Abm: { frets: [4, 6, 6, 4, 4, 4], baseFret: 4, barres: [4] },
  Ab7: { frets: [4, 6, 4, 5, 4, 4], baseFret: 4, barres: [4] },
  Abm7: { frets: [4, 6, 4, 4, 4, 4], baseFret: 4, barres: [4] },
  Abmaj7: { frets: [4, 6, 5, 5, 4, 4], baseFret: 4, barres: [4] },
  Ab5: { frets: [4, 6, 6, null, null, null], baseFret: 4 },
  Absus2: { frets: [4, 6, 6, 3, 4, 4], baseFret: 3 },
  Absus4: { frets: [4, 6, 6, 6, 4, 4], baseFret: 4, barres: [4] },
  Abdim: { frets: [4, 5, 6, 4, null, null], baseFret: 4 },
  Abadd9: { frets: [4, 6, 6, 5, 4, 6], baseFret: 4, barres: [4] },

  // A
  A: { frets: [null, 0, 2, 2, 2, 0], baseFret: 1 },
  Am: { frets: [null, 0, 2, 2, 1, 0], baseFret: 1 },
  A7: { frets: [null, 0, 2, 0, 2, 0], baseFret: 1 },
  Am7: { frets: [null, 0, 2, 0, 1, 0], baseFret: 1 },
  Amaj7: { frets: [null, 0, 2, 1, 2, 0], baseFret: 1 },
  A5: { frets: [null, 0, 2, 2, null, null], baseFret: 1 },
  Asus2: { frets: [null, 0, 2, 2, 0, 0], baseFret: 1 },
  Asus4: { frets: [null, 0, 2, 2, 3, 0], baseFret: 1 },
  Adim: { frets: [null, 0, 1, 2, 1, null], baseFret: 1 },
  Aadd9: { frets: [null, 0, 2, 4, 2, 0], baseFret: 1 },

  // Bb / A#
  Bb: { frets: [null, 1, 3, 3, 3, 1], baseFret: 1, barres: [1] },
  Bbm: { frets: [null, 1, 3, 3, 2, 1], baseFret: 1, barres: [1] },
  Bb7: { frets: [null, 1, 3, 1, 3, 1], baseFret: 1, barres: [1] },
  Bbm7: { frets: [null, 1, 3, 1, 2, 1], baseFret: 1, barres: [1] },
  Bbmaj7: { frets: [null, 1, 3, 2, 3, 1], baseFret: 1, barres: [1] },
  Bb5: { frets: [null, 1, 3, 3, null, null], baseFret: 1 },
  Bbsus2: { frets: [null, 1, 3, 3, 1, 1], baseFret: 1, barres: [1] },
  Bbsus4: { frets: [null, 1, 3, 3, 4, 1], baseFret: 1, barres: [1] },
  Bbdim: { frets: [null, 1, 2, 3, 2, null], baseFret: 1 },
  Bbadd9: { frets: [null, 1, 3, 5, 3, 1], baseFret: 1, barres: [1] },

  // B
  B: { frets: [null, 2, 4, 4, 4, 2], baseFret: 2, barres: [2] },
  Bm: { frets: [null, 2, 4, 4, 3, 2], baseFret: 2, barres: [2] },
  B7: { frets: [null, 2, 1, 2, 0, 2], baseFret: 1 },
  Bm7: { frets: [null, 2, 4, 2, 3, 2], baseFret: 2, barres: [2] },
  Bmaj7: { frets: [null, 2, 4, 3, 4, 2], baseFret: 2, barres: [2] },
  B5: { frets: [null, 2, 4, 4, null, null], baseFret: 2 },
  Bsus2: { frets: [null, 2, 4, 4, 2, 2], baseFret: 2, barres: [2] },
  Bsus4: { frets: [null, 2, 4, 4, 5, 2], baseFret: 2, barres: [2] },
  Bdim: { frets: [null, 2, 3, 4, 3, null], baseFret: 2 },
  Badd9: { frets: [null, 2, 4, 6, 4, 2], baseFret: 2, barres: [2] },
};

const CHORD_TOKEN_RE =
  /^([A-G][#b]?)(maj7|M7|maj9|maj|min7|min|m7|m9|m6|m|dim7|dim|aug|sus2|sus4|add9|add11|7|9|6|5|11|13)?(\/[A-G][#b]?)?$/;

function cleanChordToken(raw: string): string {
  return raw
    .trim()
    .replace(/^[([{"']+/, '')
    .replace(/[)\]}",.;:!?'`]+$/, '')
    .replace(/\(x\d+\)$/i, '');
}

function isChordSymbol(token: string): boolean {
  if (!token || token.length > 10) return false;
  return CHORD_TOKEN_RE.test(token);
}

/**
 * Normalizes enharmonic root spellings and quality aliases so lookup hits
 * canonical keys in `CHORD_VOICINGS` (e.g. `Dbmin7` -> `C#m7`, `GM7` -> `Gmaj7`).
 */
export function normalizeChordSymbol(symbol: string): string {
  const cleaned = cleanChordToken(symbol);
  const match = cleaned.match(CHORD_TOKEN_RE);
  if (!match) return cleaned;

  const rawRoot = match[1];
  const rawQuality = match[2] ?? '';
  const root = ENHARMONIC_ROOT_MAP[rawRoot] ?? rawRoot;

  let quality = rawQuality;
  if (quality === 'maj') quality = '';
  else if (quality === 'M7') quality = 'maj7';
  else if (quality === 'min') quality = 'm';
  else if (quality === 'min7') quality = 'm7';

  return `${root}${quality}`;
}

/**
 * Looks up a guitar voicing for a chord symbol, supporting enharmonic roots
 * (`Db` -> `C#`), quality aliases (`min` -> `m`), and slash chords (`D/F#` -> `D`).
 */
export function lookupChordVoicing(symbol: string): ChordVoicing | null {
  const cleaned = cleanChordToken(symbol);
  if (!cleaned) return null;

  if (CHORD_VOICINGS[cleaned]) return CHORD_VOICINGS[cleaned];

  const normalized = normalizeChordSymbol(cleaned);
  if (CHORD_VOICINGS[normalized]) return CHORD_VOICINGS[normalized];

  // Slash-chord fallback: strip /bass note (e.g. D/F# -> D)
  const slashIdx = cleaned.indexOf('/');
  if (slashIdx > 0) {
    const base = normalizeChordSymbol(cleaned.slice(0, slashIdx));
    if (CHORD_VOICINGS[base]) return CHORD_VOICINGS[base];
  }

  return null;
}

function tokenizeChordLine(line: string): string[] {
  return line
    .replace(/\(\s*x\d+\s*\)/gi, ' ')
    .replace(/\s*(?:->|→|=>|\||,|;|–|—)+\s*/g, ' ')
    .split(/\s+/)
    .map(cleanChordToken)
    .filter(Boolean);
}

/**
 * Pure-TS extractor scanning `TextBlock` lines for `Chords:` headers or
 * chord-only progression lines, deduplicated in order of appearance while
 * rejecting ordinary English prose (e.g. `"A nice intro"`).
 */
export function extractChordsFromBlocks(blocks: TabBlock[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const pushChord = (token: string) => {
    const key = normalizeChordSymbol(token);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(token);
    }
  };

  for (const block of blocks) {
    if (block.type !== 'text') continue;

    for (const rawLine of block.lines) {
      const line = rawLine.trim();
      if (!line) continue;
      // Ignore bracketed section labels ([Intro], [Main Theme])
      if (line.startsWith('[') && line.endsWith(']')) continue;
      // Ignore metadata headers except explicit Chords:/Chord: lines
      const chordHeaderMatch = line.match(/^chords?\s*[:\-]\s*(.+)$/i);
      if (chordHeaderMatch) {
        const tokens = tokenizeChordLine(chordHeaderMatch[1]);
        for (const tok of tokens) {
          if (isChordSymbol(tok)) pushChord(tok);
        }
        continue;
      }
      if (/^(game|song|title|artist|composer|composed|arranged|tabbed|transcribed|tuning|tempo|bpm|capo|key)\b\s*[:=]/i.test(line)) {
        continue;
      }

      // Skip standalone slash-free prose lines unless clearly chord-dominant
      const tokens = tokenizeChordLine(line);
      if (tokens.length < 2) continue;

      const chordTokens = tokens.filter(isChordSymbol);
      if (chordTokens.length < 2) continue;

      const ratio = chordTokens.length / tokens.length;
      if (ratio >= 0.7) {
        for (const tok of chordTokens) pushChord(tok);
      }
    }
  }

  return result;
}
