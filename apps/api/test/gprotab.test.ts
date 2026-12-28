import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  isAllowedGProTabDownloadUrl,
  parseGProTabDetailHtml,
  parseGProTabListingHtml,
} from '../src/adapters/gprotabParsers';

const __dirname = dirname(fileURLToPath(import.meta.url));
const gamesHtml = readFileSync(join(__dirname, 'fixtures/gprotab-games.html'), 'utf8');

describe('GProTab DOM-free parsers & robots.txt guard', () => {
  it('allows only HTTPS gprotab.net ?download endpoints and rejects /uploads/', () => {
    expect(
      isAllowedGProTabDownloadUrl(
        'https://gprotab.net/en/tabs/misc-computer-games/action-52-cheetahmen?download',
      ),
    ).toBe(true);
    expect(
      isAllowedGProTabDownloadUrl(
        'https://gprotab.net/uploads/files/action-52.gp5',
      ),
    ).toBe(false);
    expect(
      isAllowedGProTabDownloadUrl(
        'https://gprotab.net/en/tabs/misc-computer-games/action-52-cheetahmen',
      ),
    ).toBe(false);
    expect(
      isAllowedGProTabDownloadUrl(
        'http://gprotab.net/en/tabs/misc-computer-games/action-52-cheetahmen?download',
      ),
    ).toBe(false);
    expect(
      isAllowedGProTabDownloadUrl(
        'https://evil.example/en/tabs/misc-computer-games/action-52-cheetahmen?download',
      ),
    ).toBe(false);
  });

  it('parses misc-computer-games listing HTML using ?download URLs', () => {
    const items = parseGProTabListingHtml(gamesHtml, 'misc-computer-games');
    expect(items).toHaveLength(12);

    const cheetahmen = items.find((t) =>
      t.id.includes('action-52-cheetahmen'),
    );
    expect(cheetahmen).toBeDefined();
    expect(cheetahmen?.source).toBe('gprotab.net');
    expect(cheetahmen?.fileUrl).toBe(
      'https://gprotab.net/en/tabs/misc-computer-games/action-52-cheetahmen?download',
    );
    expect(cheetahmen?.fileUrl).not.toContain('/uploads/');
    expect(cheetahmen?.hasContent).toBe(true);
  });

  it('parses detail HTML safely and detects GP extension hint', () => {
    const html = `
      <html><body>
        <h1>Chrono Trigger - Corridors of Time</h1>
        <a href="/en/tabs/misc-computer-games/corridors-of-time?download">Download corridors.gpx</a>
      </body></html>
    `;
    const tab = parseGProTabDetailHtml(html, 'misc-computer-games', 'corridors-of-time');
    expect(tab).not.toBeNull();
    expect(tab?.songTitle).toBe('Chrono Trigger - Corridors of Time');
    expect(tab?.format).toBe('gpx');
    expect(tab?.fileUrl).toBe(
      'https://gprotab.net/en/tabs/misc-computer-games/corridors-of-time?download',
    );
  });
});
