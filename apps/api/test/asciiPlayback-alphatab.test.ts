import { describe, expect, it } from 'vitest';
import * as alphaTab from '@coderline/alphatab';
import { compileAsciiToAlphaTex } from '@vgtab/shared';
import { getAllLocalFixtureTabs } from '../src/adapters/localFixtures';

describe('alphaTab round-trip for compiled ASCII fixtures', () => {
  it('parses all 4 local ASCII fixtures cleanly with AlphaTexImporter', () => {
    const asciiFixtures = getAllLocalFixtureTabs().filter(
      (t) => t.format === 'ascii' && t.rawContent,
    );
    expect(asciiFixtures.length).toBe(4);

    for (const tab of asciiFixtures) {
      const compiled = compileAsciiToAlphaTex(tab.rawContent, {
        title: tab.songTitle,
        tuningHint: tab.tuning,
      });
      expect(compiled.alphaTex).not.toBeNull();

      const importer = new alphaTab.importer.AlphaTexImporter();
      importer.initFromString(compiled.alphaTex!, new alphaTab.Settings());
      const score = importer.readScore();

      expect(score.masterBars.length).toBe(compiled.totalBars);
      expect(score.tracks.length).toBe(1);
      expect(score.tracks[0].staves[0].bars.length).toBe(compiled.totalBars);
    }
  });
});
