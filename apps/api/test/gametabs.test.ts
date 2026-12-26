import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  parseGameTabsSearchHtml,
  parseGameTabsTabHtml,
} from '../src/adapters/gametabs';

const fixturesDir = path.resolve(__dirname, 'fixtures');

describe('gametabs.net HTML parsers', () => {
  it('parses search results listing HTML into normalized TabSummary items', () => {
    const html = fs.readFileSync(path.join(fixturesDir, 'gametabs-search.html'), 'utf-8');
    const results = parseGameTabsSearchHtml(html);

    expect(results).toHaveLength(3);

    expect(results[0]).toMatchObject({
      id: 'gametabs:legend-of-zelda-ocarina-of-time/zeldas-lullaby',
      source: 'gametabs.net',
      game: 'The Legend of Zelda: Ocarina of Time',
      console: 'N64',
      songTitle: "Zelda's Lullaby",
      author: 'LinkMaster',
      format: 'ascii',
      difficulty: 2.0,
      qualityRating: 4.5,
      fileUrl: null,
    });

    expect(results[1]).toMatchObject({
      id: 'gametabs:chrono-trigger/corridors-of-time',
      console: 'SNES',
      songTitle: 'Corridors of Time',
      game: 'Chrono Trigger',
      author: 'ZeaL',
    });

    expect(results[2]).toMatchObject({
      id: 'gametabs:final-fantasy-vii/aeriths-theme',
      console: 'PS1',
      format: 'gp5',
      author: 'CloudStrife',
    });
  });

  it('parses individual ASCII tab page HTML and strips tab-print-break wrappers', () => {
    const html = fs.readFileSync(path.join(fixturesDir, 'gametabs-tab.html'), 'utf-8');
    const url = 'https://gametabs.net/tabs/fire-emblem-the-blazing-blade/shadow-approaches';
    const tab = parseGameTabsTabHtml(html, url);

    expect(tab).not.toBeNull();
    expect(tab).toMatchObject({
      id: 'gametabs:fire-emblem-the-blazing-blade/shadow-approaches',
      source: 'gametabs.net',
      sourceUrl: url,
      game: 'Fire Emblem: The Blazing Blade',
      console: 'GBA',
      songTitle: 'Shadow Approaches',
      author: 'corntastic',
      tuning: 'Standard (E A D G B E)',
      format: 'ascii',
      difficulty: 3.0,
      qualityRating: 5.0,
      fileUrl: null,
    });
    expect(tab!.rawContent).toContain('e|---0-2-3---|---5-3-2-0---|');
    expect(tab!.rawContent).not.toContain('tab-print-break');
  });

  it('handles downloadable Guitar Pro tab pages without <pre> blocks gracefully', () => {
    const html = fs.readFileSync(path.join(fixturesDir, 'gametabs-gp-tab.html'), 'utf-8');
    const url = 'https://gametabs.net/tabs/final-fantasy-vii/one-winged-angel';
    const tab = parseGameTabsTabHtml(html, url);

    expect(tab).not.toBeNull();
    expect(tab).toMatchObject({
      id: 'gametabs:final-fantasy-vii/one-winged-angel',
      game: 'Final Fantasy VII',
      console: 'PS1',
      songTitle: 'One Winged Angel',
      author: 'SephTabs',
      format: 'gp5',
      rawContent: null,
      fileUrl: 'https://gametabs.net/media/tabs/ff7-one-winged-angel.gp5',
    });
  });

  it('returns null when neither ASCII content nor a GP file link exists', () => {
    const emptyHtml = '<html><body><h1 id="tab-page-tab-name">Empty</h1></body></html>';
    const tab = parseGameTabsTabHtml(emptyHtml, 'https://gametabs.net/tabs/test/empty');
    expect(tab).toBeNull();
  });

  it('ignores the help dialog example 4.5 difficulty pip when JSON difficulty is null', () => {
    const html = `
      <html>
        <head><title>Gerudo Valley Guitar Tab - Ocarina of Time (by Test) | Gametabs</title></head>
        <body>
          <h1 id="tab-page-tab-name">Gerudo Valley</h1>
          <div data-stats="{&quot;average_difficulty_rating&quot;: null, &quot;average_quality_rating&quot;: 4.9}"></div>
          <div id="community-difficulty-pips" title="None average difficulty rating"></div>
          <div class="how-ratings-work-dialog-example">
            <div class="tab-rating-pips triangle" title="4.5 average difficulty rating"></div>
          </div>
          <pre id="tab-text-view-text">e|---0-2-3---|</pre>
        </body>
      </html>
    `;
    const tab = parseGameTabsTabHtml(
      html,
      'https://gametabs.net/tabs/legend-of-zelda-ocarina-of-time/gerudo-valley-5',
    );
    expect(tab).not.toBeNull();
    expect(tab!.difficulty).toBeNull();
    expect(tab!.qualityRating).toBe(4.9);
  });
});
