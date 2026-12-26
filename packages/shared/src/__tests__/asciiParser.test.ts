import { describe, expect, it } from 'vitest';
import {
  calculateMaxCharsPerLine,
  formatStaffBlock,
  parseAsciiTab,
  reflowStaff,
  reflowStaffWithRanges,
} from '../asciiParser';
import type { StaffBlock } from '../types';

/**
 * Helper: reconstruct the flat vertical column sequence (excluding barlines)
 * from a formatted staff chunk array so we can assert zero misalignment.
 */
function extractColumns(chunks: StaffBlock[]): string[][] {
  const columns: string[][] = [];
  for (const chunk of chunks) {
    for (const measure of chunk.measures) {
      const width = measure[0]?.length ?? 0;
      for (let col = 0; col < width; col++) {
        columns.push(measure.map((row) => row[col]));
      }
    }
  }
  return columns;
}

describe('parseAsciiTab', () => {
  it('parses a standard 6-string staff with barlines', () => {
    const raw = [
      'e|---0-2-3---|---5-3-2-0---|',
      'B|---1-3-5---|---5-3-1-0---|',
      'G|---0-2-4---|---5-4-2-0---|',
      'D|---2-4-5---|---5-5-3-2---|',
      'A|-3---------|-0-----------|',
      'E|-----------|-------------|',
    ].join('\n');

    const blocks = parseAsciiTab(raw);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('staff');

    const staff = blocks[0] as StaffBlock;
    expect(staff.strings).toEqual(['e', 'B', 'G', 'D', 'A', 'E']);
    expect(staff.measures).toHaveLength(2);
    expect(staff.measures[0][0]).toBe('---0-2-3---');
    expect(staff.measures[1][0]).toBe('---5-3-2-0---');
  });

  it('parses staves with missing internal and trailing barlines', () => {
    const raw = [
      'e|---0---2---3---5---7---8---10---12---10---8---7---5',
      'B|---1---3---5---6---8---10--12---13---12---10--8---6',
      'G|---0---2---4---5---7---9---11---12---11---9---7---5',
      'D|---------------------------------------------------',
      'A|-3-------3-------5-------5-------7-------7-------5-',
      'E|---------------------------------------------------',
    ].join('\n');

    const blocks = parseAsciiTab(raw);
    expect(blocks).toHaveLength(1);
    const staff = blocks[0] as StaffBlock;
    expect(staff.type).toBe('staff');
    expect(staff.strings).toHaveLength(6);
    expect(staff.measures).toHaveLength(1);

    const reflowed = reflowStaff(staff, 30);
    expect(reflowed.length).toBeGreaterThanOrEqual(2);

    // Every line in every chunk must fit within 30 cols and stay aligned
    for (const chunk of reflowed) {
      const renderedLines = formatStaffBlock(chunk).split('\n');
      expect(renderedLines).toHaveLength(6);
      const firstLen = renderedLines[0].length;
      for (const line of renderedLines) {
        expect(line.length).toBe(firstLen);
        expect(line.length).toBeLessThanOrEqual(30);
      }
    }

    // Reconstructing columns must match the original note-for-note
    expect(extractColumns(reflowed)).toEqual(extractColumns([staff]));
  });

  it('handles alternating text, chord, lyric headers, and multiple staves', () => {
    const raw = [
      'Game: The Legend of Zelda: Ocarina of Time',
      'Song: Gerudo Valley',
      '',
      '[Intro]  F#m7   Dmaj7   E',
      'Acoustic fingerstyle, rubato',
      '',
      'e|---2---0---|---2---0---|',
      'B|---2---2---|---3---0---|',
      'G|---2---2---|---2---1---|',
      'D|---4---2---|---0---2---|',
      'A|---4---0---|-------2---|',
      'E|-2---------|-------0---|',
      '',
      '[Verse] Walk through the canyon...',
      '',
      'e|---5---4---|---2---0---|',
      'B|---5---5---|---3---0---|',
      'G|---6---4---|---2---1---|',
      'D|---7---6---|---0---2---|',
      'A|---7---4---|-------2---|',
      'E|-5---------|-------0---|',
    ].join('\n');

    const blocks = parseAsciiTab(raw);
    expect(blocks.map((b) => b.type)).toEqual(['text', 'staff', 'text', 'staff']);
    expect((blocks[0] as { lines: string[] }).lines.join('\n')).toContain('[Intro]');
    expect((blocks[2] as { lines: string[] }).lines).toEqual(['[Verse] Walk through the canyon...']);
  });

  it('reflows an 80-column tab down to 36 columns without misaligning any vertical notes', () => {
    // Exactly 80 columns wide including "e|" prefix and trailing "|"
    const raw80 = [
      'e|--0--2--3--5--|--7--8--10-12--|--12-10-8--7---|--5--3--2--0---|--0------------|',
      'B|--1--3--5--6--|--8--10-12-13--|--13-12-10-8---|--6--5--3--1---|--1------------|',
      'G|--0--2--4--5--|--7--9--11-12--|--12-11-9--7---|--5--4--2--0---|--0------------|',
      'D|--2--4--5--7--|--9--10-12-14--|--14-12-10-9---|--7--5--4--2---|--2------------|',
      'A|-3------------|---------------|-0-------------|---------------|-3-------------|',
      'E|--------------|-0-------------|---------------|-3-------------|---------------|',
    ].join('\n');

    expect(raw80.split('\n')[0].length).toBeGreaterThanOrEqual(79);

    const blocks = parseAsciiTab(raw80);
    expect(blocks).toHaveLength(1);
    const staff = blocks[0] as StaffBlock;

    const originalCols = extractColumns([staff]);
    const reflowed = reflowStaff(staff, 36);

    expect(reflowed.length).toBeGreaterThanOrEqual(3);

    for (const chunk of reflowed) {
      const rendered = formatStaffBlock(chunk).split('\n');
      expect(rendered).toHaveLength(6);
      const lineLen = rendered[0].length;
      for (const line of rendered) {
        expect(line.length).toBe(lineLen);
        expect(line.length).toBeLessThanOrEqual(36);
        expect(line.endsWith('|')).toBe(true);
      }
    }

    // Verify exact vertical column preservation across all 6 strings
    const reflowedCols = extractColumns(reflowed);
    expect(reflowedCols).toEqual(originalCols);
  });

  it('avoids splitting multi-digit frets or technique pairs when breaking barless staves', () => {
    const raw = [
      'e|---10h12p10---12/14---15b17---12h14p12---10---8---7---|',
      'B|------------------------------------------------------|',
      'G|------------------------------------------------------|',
      'D|------------------------------------------------------|',
      'A|------------------------------------------------------|',
      'E|------------------------------------------------------|',
    ].join('\n');

    const [staff] = parseAsciiTab(raw) as StaffBlock[];
    const reflowed = reflowStaff(staff, 24);
    expect(reflowed.length).toBeGreaterThanOrEqual(3);

    // Ensure no chunk starts or ends with a broken connector right next to a digit
    for (const chunk of reflowed.slice(0, -1)) {
      const topLine = chunk.measures[chunk.measures.length - 1][0];
      expect(topLine.endsWith('-')).toBe(true);
    }
    expect(extractColumns(reflowed)).toEqual(extractColumns([staff]));
  });

  it('handles CRLF line endings, tabs, and empty input gracefully', () => {
    expect(parseAsciiTab('')).toEqual([]);
    expect(parseAsciiTab('   \n\r\n  ')).toEqual([]);

    const crlf =
      'Header\r\n\r\ne|---0-2---|\r\nB|---1-3---|\r\nG|---0-2---|\r\nD|---2-4---|\r\nA|-3-------|\r\nE|---------|\r\n';
    const blocks = parseAsciiTab(crlf);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].type).toBe('text');
    expect(blocks[1].type).toBe('staff');
  });

  it('computes safe maxCharsPerLine for mobile and desktop viewports', () => {
    const mobile390 = calculateMaxCharsPerLine(390, 13);
    expect(mobile390).toBeGreaterThanOrEqual(36);
    expect(mobile390).toBeLessThanOrEqual(48);

    const smallerFont = calculateMaxCharsPerLine(390, 10);
    const largerFont = calculateMaxCharsPerLine(390, 18);
    expect(smallerFont).toBeGreaterThan(mobile390);
    expect(largerFont).toBeLessThan(mobile390);
  });

  it('reflowStaffWithRanges maps measure slices accurately onto formatted lines', () => {
    const raw = [
      'e|---0-2-3---|---5-3-2-0---|---7-5-3-2---|',
      'B|---1-3-5---|---5-3-1-0---|---8-6-5-3---|',
      'G|---0-2-4---|---5-4-2-0---|---7-5-4-2---|',
      'D|---2-4-5---|---5-5-3-2---|---9-7-5-4---|',
      'A|-3---------|-0-----------|-0-----------|',
      'E|-----------|-------------|-------------|',
    ].join('\n');

    const [staff] = parseAsciiTab(raw) as StaffBlock[];
    const chunks = reflowStaffWithRanges(staff, 30);
    expect(chunks.length).toBeGreaterThanOrEqual(2);

    for (const chunk of chunks) {
      const topLine = formatStaffBlock(chunk.staff).split('\n')[0];
      expect(topLine.length).toBe(chunk.totalCols);
      for (const r of chunk.ranges) {
        const expected = staff.measures[r.measureIndex][0].slice(r.origStartCol, r.origEndCol);
        const actual = topLine.slice(r.textStartCol, r.textEndCol);
        expect(actual).toBe(expected);
      }
    }

    // Wide barless measure should produce contiguous origStartCol..origEndCol ranges
    const wideRaw = [
      'e|---0---2---3---5---7---8---10---12---10---8---7---5',
      'B|---1---3---5---6---8---10--12---13---12---10--8---6',
      'G|---0---2---4---5---7---9---11---12---11---9---7---5',
      'D|---------------------------------------------------',
      'A|-3-------3-------5-------5-------7-------7-------5-',
      'E|---------------------------------------------------',
    ].join('\n');
    const [wideStaff] = parseAsciiTab(wideRaw) as StaffBlock[];
    const wideChunks = reflowStaffWithRanges(wideStaff, 26);
    expect(wideChunks.length).toBeGreaterThanOrEqual(2);
    const flatRanges = wideChunks.flatMap((c) => c.ranges);
    expect(flatRanges[0].origStartCol).toBe(0);
    for (let i = 1; i < flatRanges.length; i++) {
      expect(flatRanges[i].origStartCol).toBe(flatRanges[i - 1].origEndCol);
    }
    expect(flatRanges[flatRanges.length - 1].origEndCol).toBe(wideStaff.measures[0][0].length);
  });

  it('parses unlabeled 4-string mandolin/bass staves (Mandolin-Wild Kass Theme regression)', () => {
    const raw = [
      'The Legend of Zelda: Breath of the Wild',
      'Arr. MandolinWild',
      '',
      '|-------------------------|-------------------------|',
      '|---------------------3---|-2-----------------------|',
      '|-----2-----3-2-1-2-------|-0-------3-------3-------|',
      '|-------------------------|---------4-------4-------|',
    ].join('\n');

    const blocks = parseAsciiTab(raw);
    expect(blocks.some((b) => b.type === 'staff')).toBe(true);
    const staff = blocks.find((b) => b.type === 'staff') as StaffBlock;
    expect(staff.strings.length).toBe(4);
    expect(staff.measures.length).toBe(2);

    const reflowed = reflowStaff(staff, 32);
    expect(reflowed.length).toBeGreaterThanOrEqual(2);
    expect(extractColumns(reflowed)).toEqual(extractColumns([staff]));
  });
});
