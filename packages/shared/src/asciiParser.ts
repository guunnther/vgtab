import type { StaffBlock, TabBlock, TextBlock } from './types';

/**
 * Regex matching a labeled guitar/bass tab line such as:
 *   e|---0-2-3---|
 *   Eb|---0-2-3---|
 *   1|---0-2-3---|
 *   F#|---2---
 */
const LABELED_STAFF_REGEX = /^\s*([A-Ga-g][#b]?|[1-8])\s*\|(.*)$/;

/**
 * Characters allowed inside a valid ASCII tablature line body.
 */
const TAB_BODY_CHARS_REGEX = /^[-\d|hpbvrsxtTPMHN<>()[\]/\\~^.*:+oX\s'";,=!?]+$/;

/**
 * Characters that represent a "quiet" separator column safe to split on when
 * barlines are missing (dashes or whitespace).
 */
const QUIET_CHAR_REGEX = /^[-\s]$/;

/**
 * Characters that belong to a technique connector between frets (hammer-on,
 * pull-off, bend, slide, harmonic bracket).
 */
const TECHNIQUE_CHAR_REGEX = /^[hpbrstHPBRST/\\~<>()^[\]]$/;

const DIGIT_REGEX = /^\d$/;

function expandTabs(line: string, tabWidth = 4): string {
  if (!line.includes('\t')) return line;
  let result = '';
  for (const ch of line) {
    if (ch === '\t') {
      const spaces = tabWidth - (result.length % tabWidth);
      result += ' '.repeat(spaces);
    } else {
      result += ch;
    }
  }
  return result;
}

function isPlausibleTabBody(body: string): boolean {
  const trimmed = body.trim();
  if (trimmed.length < 3) return false;
  if (!trimmed.includes('-') && !trimmed.includes('|')) return false;

  // Reject prose sentences that happen to start with a single letter + pipe
  const dashOrPipeCount = (trimmed.match(/[-|]/g) ?? []).length;
  const digitCount = (trimmed.match(/\d/g) ?? []).length;
  if (dashOrPipeCount + digitCount < 3) return false;

  // Ensure the body predominantly consists of tablature characters
  if (!TAB_BODY_CHARS_REGEX.test(trimmed)) {
    const validMatches = trimmed.match(/[-\d|hpbvrsxt<>()[\]/\\~^.*:\s]/g) ?? [];
    if (validMatches.length / trimmed.length < 0.75) return false;
  }

  return true;
}

function parseLabeledStaffLine(line: string): { label: string; body: string } | null {
  const match = LABELED_STAFF_REGEX.exec(line);
  if (!match) return null;
  const label = match[1];
  const body = match[2];
  if (!isPlausibleTabBody(body)) return null;
  return { label, body };
}

function defaultLabelsForCount(count: number): string[] {
  if (count === 4) return ['1', '2', '3', '4'];
  if (count === 5) return ['1', '2', '3', '4', '5'];
  if (count === 6) return ['e', 'B', 'G', 'D', 'A', 'E'];
  if (count === 7) return ['e', 'B', 'G', 'D', 'A', 'E', 'B'];
  if (count === 8) return ['e', 'B', 'G', 'D', 'A', 'E', 'B', 'F#'];
  return Array.from({ length: count }, (_, idx) => String(idx + 1));
}

function looksLikeAlignedUnlabeledStaff(group: string[]): boolean {
  if (group.length < 4) return false;
  // Require similar lengths so random consecutive dash lines aren't merged
  const lengths = group.map((l) => l.trim().length);
  const minLen = Math.min(...lengths);
  const maxLen = Math.max(...lengths);
  if (minLen < 8 || maxLen - minLen > 12) return false;

  // If lines start with '|' (e.g. Mandolin-Wild's 4-string Kass' Theme), it's unmistakably a staff
  if (group.every((l) => l.trimStart().startsWith('|'))) return true;

  // Otherwise require at least one digit or shared barline column
  const hasDigit = group.some((l) => /\d/.test(l));
  const hasPipe = group.every((l) => l.includes('|'));
  return hasDigit || hasPipe;
}
function isUnlabeledStaffLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 10) return false;
  if (/^[#=*_-]+$/.test(trimmed) && !trimmed.includes('|')) {
    // Reject divider banners like "---------------" or "#---------#"
    return false;
  }
  if (!trimmed.includes('-')) return false;
  const dashCount = (trimmed.match(/-/g) ?? []).length;
  if (dashCount / trimmed.length < 0.35) return false;
  const validMatches = trimmed.match(/[-\d|hpbvrsxt<>()[\]/\\~^.*:\s]/g) ?? [];
  return validMatches.length / trimmed.length >= 0.85;
}

function padRows(rows: string[], fillChar = '-'): string[] {
  let maxLen = 0;
  for (const row of rows) {
    if (row.length > maxLen) maxLen = row.length;
  }
  return rows.map((row) => {
    if (row.length >= maxLen) return row;
    return row + fillChar.repeat(maxLen - row.length);
  });
}

/**
 * Trim any trailing trailing inline text/comment past the last barline only when
 * all rows share an identical barline ending structure, keeping alignment intact.
 */
function stripLeadingAndTrailingBarlines(bodies: string[]): {
  cleaned: string[];
  hadTrailingBar: boolean;
} {
  const trimmedRight = bodies.map((b) => b.replace(/\s+$/, ''));
  // Strip short inline trailing comments (e.g. " | (x2)", " | x3") past the last consensus barline
  const lastPipeIndices = trimmedRight.map((b) => b.lastIndexOf('|'));
  const nonNegPipes = lastPipeIndices.filter((idx) => idx >= 0);
  let normalizedRows = trimmedRight;
  if (nonNegPipes.length >= Math.max(2, Math.ceil(trimmedRight.length * 0.75))) {
    const modePipe = nonNegPipes.sort((a, b) => b - a)[Math.floor(nonNegPipes.length / 2)];
    const hasTrailingComment = trimmedRight.some((row) => {
      if (row.length <= modePipe + 1) return false;
      const tail = row.slice(modePipe + 1).trim();
      return tail.length > 0 && !/^[-\d|]+$/.test(tail);
    });
    if (hasTrailingComment) {
      normalizedRows = trimmedRight.map((row) =>
        row.length > modePipe + 1 && row[modePipe] === '|' ? row.slice(0, modePipe + 1) : row,
      );
    }
  }

  const maxLen = Math.max(...normalizedRows.map((b) => b.length), 0);
  const padded = normalizedRows.map((b) => b.padEnd(maxLen, '-'));

  let end = maxLen;
  while (end > 0 && padded.every((row) => row[end - 1] === '|')) {
    end -= 1;
  }

  let start = 0;
  while (start < end && padded.every((row) => row[start] === '|')) {
    start += 1;
  }

  return {
    cleaned: padded.map((row) => row.slice(start, end)),
    hadTrailingBar: end < maxLen,
  };
}

/**
 * Split aligned staff row bodies into measures using consensus barline columns.
 * Collapses consecutive barline columns (e.g. "||") so we never emit empty measures.
 */
function splitIntoMeasures(rawBodies: string[]): string[][] {
  if (rawBodies.length === 0) return [];
  const { cleaned } = stripLeadingAndTrailingBarlines(rawBodies);
  const width = cleaned[0]?.length ?? 0;
  if (width === 0) return [];

  // Identify columns where a majority (or all) of strings have a barline '|'
  // Requiring >= ceil(rows * 0.75) handles occasional typos in community tabs.
  const barCols: number[] = [];
  const threshold = Math.max(2, Math.ceil(cleaned.length * 0.75));
  for (let col = 0; col < width; col++) {
    let pipeCount = 0;
    for (const row of cleaned) {
      if (row[col] === '|') pipeCount += 1;
    }
    if (pipeCount >= threshold) {
      barCols.push(col);
    }
  }

  const measures: string[][] = [];
  let cursor = 0;

  for (const col of barCols) {
    if (col > cursor) {
      const slice = cleaned.map((row) => row.slice(cursor, col));
      if (slice.some((s) => s.length > 0)) {
        measures.push(slice);
      }
    }
    cursor = col + 1;
  }

  if (cursor < width) {
    const slice = cleaned.map((row) => row.slice(cursor, width));
    if (slice.some((s) => s.length > 0)) {
      measures.push(slice);
    }
  }

  if (measures.length === 0) {
    return [cleaned];
  }

  return measures;
}

function buildStaffBlock(strings: string[], rawBodies: string[]): StaffBlock {
  const padded = padRows(rawBodies.map((b) => b.replace(/\s+$/, '')), '-');
  const measures = splitIntoMeasures(padded);
  return {
    type: 'staff',
    strings,
    measures,
  };
}

/**
 * Parse raw ASCII tablature text into typed blocks of prose text and 6-string
 * (or 4/7/8-string) staves split into aligned measures.
 *
 * Pure TypeScript with zero DOM or Node dependencies.
 */
export function parseAsciiTab(raw: string): TabBlock[] {
  if (!raw || raw.trim().length === 0) return [];

  const normalized = raw.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n').map((line) => expandTabs(line, 4));

  const blocks: TabBlock[] = [];
  let pendingText: string[] = [];

  const flushText = () => {
    // Trim leading/trailing empty lines from text block boundaries while keeping internal blank lines
    while (pendingText.length > 0 && pendingText[0].trim() === '') {
      pendingText.shift();
    }
    while (pendingText.length > 0 && pendingText[pendingText.length - 1].trim() === '') {
      pendingText.pop();
    }
    if (pendingText.length > 0) {
      blocks.push({ type: 'text', lines: pendingText } satisfies TextBlock);
      pendingText = [];
    }
  };

  let i = 0;
  while (i < lines.length) {
    // 1. Check for a labeled staff starting at line i
    const labeledFirst = parseLabeledStaffLine(lines[i]);
    if (labeledFirst) {
      const strings: string[] = [labeledFirst.label];
      const bodies: string[] = [labeledFirst.body];
      let j = i + 1;
      while (j < lines.length) {
        const next = parseLabeledStaffLine(lines[j]);
        if (!next) break;
        strings.push(next.label);
        bodies.push(next.body);
        j += 1;
      }

      // Require at least 4 consecutive strings to be treated as a staff
      // (covers 4-string bass, 6-string guitar, 7/8-string guitar).
      if (strings.length >= 4) {
        flushText();
        // If someone stacked two 6-string staves back-to-back without a blank line,
        // split evenly into chunks of 6 when count is a multiple of 6 >= 12.
        if (strings.length >= 12 && strings.length % 6 === 0) {
          for (let offset = 0; offset < strings.length; offset += 6) {
            blocks.push(
              buildStaffBlock(strings.slice(offset, offset + 6), bodies.slice(offset, offset + 6)),
            );
          }
        } else {
          blocks.push(buildStaffBlock(strings, bodies));
        }
        i = j;
        continue;
      }
    }

    // 2. Check for an unlabeled staff (4–8 lines, e.g. mandolin, bass, guitar, 7-string)
    if (isUnlabeledStaffLine(lines[i])) {
      let j = i;
      while (j < lines.length && isUnlabeledStaffLine(lines[j])) {
        j += 1;
      }
      const runLength = j - i;
      if (runLength >= 4) {
        const groupSizes: number[] = [];
        if (runLength >= 6 && runLength % 6 === 0) {
          for (let offset = 0; offset < runLength; offset += 6) groupSizes.push(6);
        } else if (runLength >= 8 && runLength % 4 === 0) {
          // Prefer stacked 4-string staves (e.g. mandolin/bass) before treating 8 lines as 8-string
          for (let offset = 0; offset < runLength; offset += 4) groupSizes.push(4);
        } else if (runLength >= 4 && runLength <= 8) {
          groupSizes.push(runLength);
        }

        if (groupSizes.length > 0) {
          let cursor = i;
          let allValid = true;
          const groups: string[][] = [];
          for (const sz of groupSizes) {
            const group = lines.slice(cursor, cursor + sz).map((l) => l.trimEnd());
            if (!looksLikeAlignedUnlabeledStaff(group)) {
              allValid = false;
              break;
            }
            groups.push(group);
            cursor += sz;
          }

          if (allValid && groups.length > 0) {
            flushText();
            for (const group of groups) {
              const minIndent = Math.min(...group.map((l) => (l.match(/^\s*/) ?? [''])[0].length));
              const dedented = group.map((l) => l.slice(minIndent));
              blocks.push(buildStaffBlock(defaultLabelsForCount(group.length), dedented));
            }
            i = j;
            continue;
          }
        }
      }
    }

    pendingText.push(lines[i]);
    i += 1;
  }

  flushText();
  return blocks;
}

/**
 * Compute the prefix width for a staff's string labels plus the opening '|' barline.
 * Example: ['e', 'B', 'G', 'D', 'A', 'E'] -> 2 ("e|")
 *          ['Eb', 'Bb', 'Gb', 'Db', 'Ab', 'Eb'] -> 3 ("Eb|")
 */
export function getStaffPrefixWidth(strings: string[]): number {
  const maxLabel = Math.max(...strings.map((s) => s.length), 1);
  return maxLabel + 1;
}

/**
 * Choose a safe column index to break a wide/barless measure without slicing
 * across multi-digit frets (e.g. "12") or technique connectors (e.g. "5h7").
 */
function findSafeSplitColumn(measure: string[], maxContentWidth: number): number {
  const width = measure[0]?.length ?? 0;
  if (width <= maxContentWidth) return width;

  const minSearch = Math.max(1, Math.floor(maxContentWidth * 0.4));

  // Priority 1: every string has '-' or whitespace at `col`
  for (let col = maxContentWidth; col >= minSearch; col--) {
    if (measure.every((row) => QUIET_CHAR_REGEX.test(row[col - 1] ?? '-') && QUIET_CHAR_REGEX.test(row[col] ?? '-'))) {
      return col;
    }
  }

  // Priority 2: every string has '-' or whitespace immediately on the split edge (right before `col`)
  for (let col = maxContentWidth; col >= minSearch; col--) {
    if (measure.every((row) => QUIET_CHAR_REGEX.test(row[col] ?? '-'))) {
      return col;
    }
  }

  // Priority 3: do not split between two digits or across a technique connector
  for (let col = maxContentWidth; col >= minSearch; col--) {
    const splitsToken = measure.some((row) => {
      const left = row[col - 1] ?? '';
      const right = row[col] ?? '';
      if (DIGIT_REGEX.test(left) && DIGIT_REGEX.test(right)) return true;
      if (TECHNIQUE_CHAR_REGEX.test(left) || TECHNIQUE_CHAR_REGEX.test(right)) return true;
      if ((left === '<' || right === '>')) return true;
      return false;
    });
    if (!splitsToken) return col;
  }

  // Last resort: hard split at exact width so we never overflow
  return maxContentWidth;
}

/**
 * Exact character-column range for a portion of a measure placed inside a
 * reflowed staff chunk. Used to sync sliding playheads with rendered ASCII.
 */
export interface ReflowChunkMeasureRange {
  measureIndex: number;
  /** Inclusive start column within the original measure */
  origStartCol: number;
  /** Exclusive end column within the original measure */
  origEndCol: number;
  /** Inclusive start character index in the formatted chunk line (after `label|`) */
  textStartCol: number;
  /** Exclusive end character index in the formatted chunk line */
  textEndCol: number;
}

export interface ReflowedStaffChunk {
  staff: StaffBlock;
  prefixWidth: number;
  totalCols: number;
  ranges: ReflowChunkMeasureRange[];
}

function splitMeasureSafelyWithRanges(
  measure: string[],
  maxContentWidth: number,
): Array<{ rows: string[]; origStartCol: number; origEndCol: number }> {
  const padded = padRows(measure, '-');
  const totalWidth = padded[0]?.length ?? 0;
  if (totalWidth <= maxContentWidth) {
    return [{ rows: padded, origStartCol: 0, origEndCol: totalWidth }];
  }

  const chunks: Array<{ rows: string[]; origStartCol: number; origEndCol: number }> = [];
  let offset = 0;

  while (totalWidth - offset > maxContentWidth) {
    const remaining = padded.map((row) => row.slice(offset));
    const splitCol = findSafeSplitColumn(remaining, maxContentWidth);
    chunks.push({
      rows: remaining.map((row) => row.slice(0, splitCol)),
      origStartCol: offset,
      origEndCol: offset + splitCol,
    });
    offset += splitCol;
  }

  if (offset < totalWidth) {
    chunks.push({
      rows: padded.map((row) => row.slice(offset)),
      origStartCol: offset,
      origEndCol: totalWidth,
    });
  }

  return chunks;
}

/**
 * Reflow a StaffBlock so that every emitted chunk renders within
 * `maxCharsPerLine` columns, returning exact original-to-rendered column maps
 * so audio playback cursors can slide accurately across reflowed ASCII staves.
 */
export function reflowStaffWithRanges(
  staff: StaffBlock,
  maxCharsPerLine: number,
): ReflowedStaffChunk[] {
  if (staff.strings.length === 0 || staff.measures.length === 0) {
    return [];
  }

  const prefixWidth = getStaffPrefixWidth(staff.strings);
  // Reserve 1 column for the trailing closing '|'
  const budget = Math.max(8, Math.floor(maxCharsPerLine) - prefixWidth - 1);

  const chunks: ReflowedStaffChunk[] = [];
  let currentMeasures: string[][] = [];
  let currentRanges: ReflowChunkMeasureRange[] = [];
  let currentWidth = 0;

  const flushChunk = () => {
    if (currentMeasures.length > 0) {
      chunks.push({
        staff: {
          type: 'staff',
          strings: staff.strings,
          measures: currentMeasures,
        },
        prefixWidth,
        totalCols: prefixWidth + currentWidth + 1,
        ranges: currentRanges,
      });
      currentMeasures = [];
      currentRanges = [];
      currentWidth = 0;
    }
  };

  for (let measureIndex = 0; measureIndex < staff.measures.length; measureIndex++) {
    const rawMeasure = staff.measures[measureIndex];
    const measure = padRows(rawMeasure, '-');
    const measureWidth = measure[0]?.length ?? 0;
    if (measureWidth === 0) continue;

    if (measureWidth > budget) {
      // Flush any measures already queued so this wide measure starts cleanly
      flushChunk();
      const splitPieces = splitMeasureSafelyWithRanges(measure, budget);
      for (const piece of splitPieces) {
        const pieceWidth = piece.rows[0]?.length ?? 0;
        chunks.push({
          staff: {
            type: 'staff',
            strings: staff.strings,
            measures: [piece.rows],
          },
          prefixWidth,
          totalCols: prefixWidth + pieceWidth + 1,
          ranges: [
            {
              measureIndex,
              origStartCol: piece.origStartCol,
              origEndCol: piece.origEndCol,
              textStartCol: prefixWidth,
              textEndCol: prefixWidth + pieceWidth,
            },
          ],
        });
      }
      continue;
    }

    // Account for the '|' separator between measures in the same chunk
    const separatorWidth = currentMeasures.length > 0 ? 1 : 0;
    if (currentWidth + separatorWidth + measureWidth > budget) {
      flushChunk();
    }

    const activeSeparator = currentMeasures.length > 0 ? 1 : 0;
    const textStartCol = prefixWidth + currentWidth + activeSeparator;
    currentMeasures.push(measure);
    currentRanges.push({
      measureIndex,
      origStartCol: 0,
      origEndCol: measureWidth,
      textStartCol,
      textEndCol: textStartCol + measureWidth,
    });
    currentWidth += activeSeparator + measureWidth;
  }

  flushChunk();
  return chunks;
}

/**
 * Reflow a StaffBlock so that every emitted chunk renders within
 * `maxCharsPerLine` columns (including string label prefix and closing barline).
 * Preserves exact vertical column alignment across all strings in every chunk.
 */
export function reflowStaff(staff: StaffBlock, maxCharsPerLine: number): StaffBlock[] {
  return reflowStaffWithRanges(staff, maxCharsPerLine).map((chunk) => chunk.staff);
}

/**
 * Render a StaffBlock back into a crisp aligned multiline ASCII string.
 */
export function formatStaffBlock(staff: StaffBlock): string {
  const maxLabel = Math.max(...staff.strings.map((s) => s.length), 1);
  return staff.strings
    .map((label, stringIdx) => {
      const paddedLabel = label.padStart(maxLabel, ' ');
      const body = staff.measures.map((m) => m[stringIdx] ?? '').join('|');
      return `${paddedLabel}|${body}|`;
    })
    .join('\n');
}

/**
 * Calculate the safe maximum characters per line for a monospace tab reader.
 * Uses a conservative 0.62 char-width-to-font-size ratio to prevent accidental
 * horizontal wrapping/overflow across iOS, Android, and desktop/mobile web fonts.
 */
export function calculateMaxCharsPerLine(
  containerWidthPx: number,
  fontSizePx: number,
  horizontalPaddingPx = 24,
  charWidthRatio = 0.62,
): number {
  const usableWidth = Math.max(120, containerWidthPx - horizontalPaddingPx);
  const charWidth = Math.max(4, fontSizePx * charWidthRatio);
  return Math.max(20, Math.floor(usableWidth / charWidth));
}
