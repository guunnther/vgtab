import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  VGJAM_CONSOLE_SLUGS,
  parseVideoGameJamConsoleHtml,
  parseVideoGameJamTabHtml,
  vgjamConsoleSlugToName,
} from '../src/adapters/videogamejamParsers';

const __dirname = dirname(fileURLToPath(import.meta.url));
const snesHtml = readFileSync(join(__dirname, 'fixtures/vgjam-snes.html'), 'utf8');
const tab383Html = readFileSync(join(__dirname, 'fixtures/vgjam-tab-383.html'), 'utf8');

describe('VideoGameJam DOM-free parsers', () => {
  it('defines all 28 console slugs and maps key consoles accurately', () => {
    expect(VGJAM_CONSOLE_SLUGS).toHaveLength(28);
    expect(vgjamConsoleSlugToName('snes')).toBe('SNES');
    expect(vgjamConsoleSlugToName('psx')).toBe('PS1');
    expect(vgjamConsoleSlugToName('gcn')).toBe('GameCube');
    expect(vgjamConsoleSlugToName('unknown-console')).toBe('Other');
  });

  it('parses console listing fixture extracting game, composer, songTitle, and author', () => {
    const items = parseVideoGameJamConsoleHtml(snesHtml, 'snes');
    expect(items.length).toBeGreaterThanOrEqual(29);

    const ct = items.find((t) => t.id === 'vgjam:383');
    expect(ct).toBeDefined();
    expect(ct?.game).toBe('Chrono Trigger');
    expect(ct?.console).toBe('SNES');
    expect(ct?.songTitle).toBe('Chrono Trigger');
    expect(ct?.author).toBe('Thomas McManus');
    expect(ct?.composer).toContain('Yasunori Mitsuda');
    expect(ct?.source).toBe('videogamejam.com');
    expect(ct?.sourceUrl).toBe('https://videogamejam.com/tabs/383');
    expect(ct?.hasContent).toBe(false);
  });

  it('parses detail fixture extracting metadata and inline ASCII <pre> body', () => {
    const tab = parseVideoGameJamTabHtml(tab383Html, '383');
    expect(tab).not.toBeNull();
    expect(tab?.id).toBe('vgjam:383');
    expect(tab?.game).toBe('Chrono Trigger');
    expect(tab?.songTitle).toBe('Chrono Trigger');
    expect(tab?.console).toBe('SNES');
    expect(tab?.author).toBe('Thomas McManus');
    expect(tab?.composer).toContain('Yasunori Mitsuda');
    expect(tab?.rawContent).toContain('|');
    expect(parseVideoGameJamTabHtml(tab383Html, 'bad-id')).toBeNull();
  });
});
