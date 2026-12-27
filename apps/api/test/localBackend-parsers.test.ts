import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  decodeHtml,
  formatTuningLabel,
  isValidGameTabsSlugPath,
  isValidNesPostId,
  parseGameTabsDetailHtml,
  parseGameTabsListingHtml,
  stripDivsByClass,
} from '../../mobile/src/lib/gameTabsHtmlParsers';

const fixturesDir = path.resolve(__dirname, 'fixtures');

describe('localBackend pure-TS HTML parsers', () => {
  it('decodes HTML entities without double-unescaping &amp;lt;', () => {
    expect(decodeHtml('&amp;lt;12&amp;gt;')).toBe('&lt;12&gt;');
    expect(decodeHtml('&lt;12&gt;')).toBe('<12>');
    expect(decodeHtml('Majora&#x27;s Mask &#8211; Song')).toBe("Majora's Mask – Song");
  });

  it('preserves natural harmonics (<12>) inside <pre> blocks in standalone mode', () => {
    const html = `
      <html>
        <head><title>Harmonic Test Guitar Tab - Zelda (by Link) | Gametabs</title></head>
        <body>
          <h1 id="tab-page-tab-name">Harmonic Test</h1>
          <p>Platform: Nintendo 64</p>
          <pre id="tab-text-view-text">e|---&lt;12&gt;---<span class="tab-print-break">&lt;7&gt;</span>---|\nB|------------------|</pre>
          <script>{"average_difficulty_rating": null, "average_quality_rating": 4.5}</script>
        </body>
      </html>
    `;
    const tab = parseGameTabsDetailHtml(html, 'gametabs:zelda/harmonic-test', 'https://gametabs.net/tabs/zelda/harmonic-test');
    expect(tab).not.toBeNull();
    expect(tab!.rawContent).toContain('<12>');
    expect(tab!.rawContent).toContain('<7>');
    expect(tab!.difficulty).toBeNull();
    expect(tab!.qualityRating).toBe(4.5);
  });

  it('strips nested <div> dialog trees so fake 4.5 rating pips never leak', () => {
    const html = `
      <html>
        <body>
          <div class="how-ratings-work-dialog-example">
            <div class="inner"><span title="4.5 average difficulty rating">fake</span></div>
          </div>
          <div class="real">
            <span title="2.0 average difficulty rating">real</span>
          </div>
        </body>
      </html>
    `;
    const stripped = stripDivsByClass(html, ['how-ratings-work-dialog-example', 'dialog']);
    expect(stripped).not.toContain('4.5');
    expect(stripped).toContain('2.0');
  });

  it('parses both parent-<a> and child-<a> listing cards and matches saved fixture', () => {
    const fixtureHtml = fs.readFileSync(path.join(fixturesDir, 'gametabs-search.html'), 'utf8');
    const items = parseGameTabsListingHtml(fixtureHtml);
    expect(items.length).toBeGreaterThanOrEqual(2);

    const nestedCardHtml = `
      <div class="results-list-item card">
        <div class="split-row-left">
          <a href="https://gametabs.net/tabs/baten-kaitos/the-true-mirror"><span>The True Mirror - Baten Kaitos</span></a>
          <span style="font-style: italic">GameCube</span>
        </div>
        <div class="split-row-right">Tabber: @Arranger</div>
      </div>
    `;
    const nested = parseGameTabsListingHtml(nestedCardHtml);
    expect(nested).toHaveLength(1);
    expect(nested[0].id).toBe('gametabs:baten-kaitos/the-true-mirror');
    expect(nested[0].console).toBe('GameCube');
    expect(nested[0].author).toBe('Arranger');
  });

  it('validates gametabs slug paths, nes post IDs, and flat/sharp tuning labels', () => {
    expect(isValidGameTabsSlugPath('baten-kaitos/the-true-mirror')).toBe(true);
    expect(isValidGameTabsSlugPath('../../etc/passwd')).toBe(false);
    expect(isValidNesPostId('12345')).toBe(true);
    expect(isValidNesPostId('123?foo=1')).toBe(false);
    expect(formatTuningLabel('EbAbDbGbBbEb')).toBe('Eb Ab Db Gb Bb Eb');
    expect(formatTuningLabel('DADGBE')).toBe('D A D G B E');
  });
});
