import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  parseNesArchiveHtml,
  parseNesPostHtml,
  parseNesTabPreBlock,
} from '../src/adapters/nesgametabs';

const fixturesDir = path.resolve(__dirname, 'fixtures');

describe('nesgametabs.com HTML parsers', () => {
  it('parses WP post <pre> HTML with OLGA header and decodes HTML entities', () => {
    const html = fs.readFileSync(path.join(fixturesDir, 'nesgametabs-post.html'), 'utf-8');
    const tab = parseNesPostHtml(html, {
      id: 4723,
      title: 'Super Mario Bros 3 &#8211; Overworld &#8211; By Lonlonjp',
      link: 'https://www.nesgametabs.com/guitar-tabs/super-mario-bros-3-2/super-mario-bros-3-overworld-by-lonlonjp/',
    });

    expect(tab).not.toBeNull();
    expect(tab).toMatchObject({
      id: 'nesgametabs:4723',
      source: 'nesgametabs.com',
      console: 'NES',
      game: 'Super Mario 3',
      songTitle: 'Overworld BGM',
      author: 'Lonlonjp',
      format: 'ascii',
      fileUrl: null,
    });
    expect(tab!.tuning).toContain('Capo on 3rd fret');
    expect(tab!.rawContent).toContain('<12>');
    expect(tab!.rawContent).not.toContain('&lt;12&gt;');
    expect(tab!.rawContent).not.toContain('PLEASE NOTE');
  });

  it('parses archive listing HTML fallback cleanly', () => {
    const html = fs.readFileSync(path.join(fixturesDir, 'nesgametabs-archive.html'), 'utf-8');
    const tabs = parseNesArchiveHtml(html);

    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toMatchObject({
      id: 'nesgametabs:4723',
      source: 'nesgametabs.com',
      console: 'NES',
      game: 'Super Mario Bros 3',
      songTitle: 'Overworld',
      author: 'Lonlonjp',
      format: 'ascii',
    });
    expect(tabs[1]).toMatchObject({
      id: 'nesgametabs:4719',
      songTitle: 'World Map',
      author: 'Dan Vine',
    });
  });

  it('falls back gracefully when OLGA header fields are missing', () => {
    const parsed = parseNesTabPreBlock(
      'e|---0-2-3---|\nB|---1-3-5---|',
      { game: 'Metroid', songTitle: 'Brinstar', author: 'Community' },
    );
    expect(parsed.game).toBe('Metroid');
    expect(parsed.songTitle).toBe('Brinstar');
    expect(parsed.tuning).toBe('Standard (E A D G B E)');
    expect(parsed.difficulty).toBeNull();
    expect(parsed.qualityRating).toBeNull();
  });

  it('parses optional Difficulty and Rating lines in OLGA headers', () => {
    const parsed = parseNesTabPreBlock(
      'Game: Castlevania\nSong: Vampire Killer\nDifficulty: Intermediate\nQuality: 4.5/5\ne|---0-2-3---|',
      { game: 'Castlevania', songTitle: 'Vampire Killer', author: 'Community' },
    );
    expect(parsed.difficulty).toBe(3.0);
    expect(parsed.qualityRating).toBe(4.5);
  });
});
