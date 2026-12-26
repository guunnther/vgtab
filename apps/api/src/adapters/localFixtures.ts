import type { GameSummary, TabSummary, UnifiedTab } from '@vgtab/shared';
import type { SearchOptions, TabSourceAdapter } from './types';

const SOURCE_NAME = 'local-fixtures';

const FIXTURE_TABS: UnifiedTab[] = [
  {
    id: 'local:zelda-oot-gerudo-valley',
    source: SOURCE_NAME,
    sourceUrl: 'https://gametabs.net/tabs/legend-of-zelda-ocarina-of-time/gerudo-valley',
    game: 'The Legend of Zelda: Ocarina of Time',
    console: 'N64',
    songTitle: 'Gerudo Valley',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E)',
    format: 'ascii',
    difficulty: 4.0,
    qualityRating: 4.8,
    fileUrl: null,
    rawContent: [
      'Game: The Legend of Zelda: Ocarina of Time',
      'Song: Gerudo Valley (Acoustic Fingerstyle Arrangement)',
      'Composer: Koji Kondo',
      'Tuning: Standard (E A D G B E) | Tempo: 128 BPM',
      '',
      '[Intro — Rasgueado Strum]',
      'Chords: F#m -> D -> E -> C#7',
      '',
      'e|---2-----2-2---|---2-----2-2---|---0-----0-0---|---4-----4-4---|',
      'B|---2-----2-2---|---3-----3-3---|---0-----0-0---|---2-----2-2---|',
      'G|---2-----2-2---|---2-----2-2---|---1-----1-1---|---4-----4-4---|',
      'D|---4-----4-4---|-0-------0-0---|---2-----2-2---|---3-----3-3---|',
      'A|---4-----4-4---|---------------|---2-----2-2---|-4-------4-4---|',
      'E|-2-------2-2---|---------------|-0-------0-0---|---------------|',
      '',
      '[Main Theme — Lead Melody + Bass]',
      'Play brightly near the bridge for flamenco attack.',
      '',
      'e|-----2-2-2-3-5-|--5h7p5-3-2----|--0-2-3-5-3-2--|---2-0---------|',
      'B|---2-----------|------------5--|---------------|-2-----3-2-0---|',
      'G|-2-------------|---------------|---------------|-------------2-|',
      'D|---------------|-0-------------|---------------|---------------|',
      'A|---------------|---------------|-4-------------|-2-------------|',
      'E|-2-------------|---------------|---------------|---------------|',
      '',
      '[Bridge — Fast Scale Run (Barless Section to Test Reflow)]',
      'e|-2-3-5-7-9-10-12-10-9-7-5-3-2-3-5-7-9-10-12-14-12-10-9-7-5-3-2-0',
      'B|----------------------------------------------------------------',
      'G|----------------------------------------------------------------',
      'D|----------------------------------------------------------------',
      'A|----------------------------------------------------------------',
      'E|----------------------------------------------------------------',
      '',
      '[Outro — Harmonic Cadence]',
      'e|-------<12>----|---2-----------|',
      'B|-------<12>----|---2-----------|',
      'G|-------<12>----|---2-----------|',
      'D|---4-----------|---4-----------|',
      'A|---4-----------|---4-----------|',
      'E|-2-------------|-2-------------|',
    ].join('\n'),
  },
  {
    id: 'local:dkc2-stickerbush-symphony',
    source: SOURCE_NAME,
    sourceUrl: 'https://gametabs.net/tabs/donkey-kong-country-2/stickerbush-symphony',
    game: 'Donkey Kong Country 2',
    console: 'SNES',
    songTitle: 'Stickerbush Symphony',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E) — Capo 2',
    format: 'ascii',
    difficulty: 2.5,
    qualityRating: 4.6,
    fileUrl: null,
    rawContent: [
      'Game: Donkey Kong Country 2: Diddy\'s Kong Quest',
      'Song: Stickerbush Symphony (Bramble Blast)',
      'Composer: David Wise',
      'Capo on 2nd fret | Gentle ambient arpeggio',
      '',
      '[Ambient Intro]',
      'e|-------0-------|-------0-------|-------0-------|-------0-------|',
      'B|-----1---1-----|-----3---3-----|-----0---0-----|-----1---1-----|',
      'G|---2-------2---|---2-------2---|---1-------1---|---0-------0---|',
      'D|---------------|-0-------------|---------------|---------------|',
      'A|-0-------------|---------------|---------------|-3-------------|',
      'E|---------------|---------------|-0-------------|---------------|',
      '',
      '[Melody Entry]',
      'e|-----0-3-5---3-|---5-7-8---7-5-|---3-1-0-------|-----0---------|',
      'B|---1-------1---|---------------|-1-------3-1---|---1---3-1-----|',
      'G|-2-------------|---------------|---------------|-0---------0---|',
      'D|---------------|-0-------------|---------------|---------------|',
      'A|-0-------------|---------------|-3-------------|---------------|',
      'E|---------------|---------------|---------------|-3-------------|',
    ].join('\n'),
  },
  {
    id: 'local:castlevania-bloody-tears',
    source: SOURCE_NAME,
    sourceUrl: 'https://www.nesgametabs.com/guitar-tabs/',
    game: 'Castlevania II: Simon\'s Quest',
    console: 'NES',
    songTitle: 'Bloody Tears',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E)',
    format: 'ascii',
    difficulty: 3.5,
    qualityRating: 4.4,
    fileUrl: null,
    rawContent: [
      '#----------------------------------PLEASE NOTE---------------------------------#',
      '#Local offline demo tab for VGTab MVP testing.                                 #',
      '#------------------------------------------------------------------------------#',
      '',
      'Game: Castlevania II: Simon\'s Quest',
      'Song: Bloody Tears',
      'Composed by: Kenichi Matsubara',
      'Tempo: 152 BPM | Alternate picking throughout',
      '',
      '[Main Riff]',
      'e|-----------------------------------|-----------------------------------|',
      'B|-----------------------------------|-----------------------------------|',
      'G|---------5-4-----------------------|---------5-4-7-5-4-----------------|',
      'D|-7-7-5-7-----7-5-7---7-7-5-7-3-5-7-|-7-7-5-7-----------7-5-3-5-7-------|',
      'A|-----------------------------------|-----------------------------------|',
      'E|-----------------------------------|-----------------------------------|',
      '',
      '[Chorus Lead]',
      'e|-5--8--7--5----|-3--5--7--8----|-10--8--7--5---|-7h8p7--5----------|',
      'B|---------------|---------------|---------------|-----------8--6--5-|',
      'G|---------------|---------------|---------------|-------------------|',
      'D|---------------|---------------|---------------|-------------------|',
      'A|---------------|---------------|---------------|-------------------|',
      'E|---------------|---------------|---------------|-------------------|',
    ].join('\n'),
  },
  {
    id: 'local:sonic-green-hill-zone',
    source: SOURCE_NAME,
    sourceUrl: 'https://gametabs.net/tabs/sonic-the-hedgehog/green-hill-zone',
    game: 'Sonic the Hedgehog',
    console: 'Genesis',
    songTitle: 'Green Hill Zone',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E)',
    format: 'ascii',
    difficulty: 2.0,
    qualityRating: 4.2,
    fileUrl: null,
    rawContent: [
      'Game: Sonic the Hedgehog',
      'Song: Green Hill Zone',
      'Composer: Masato Nakamura',
      'Tuning: Standard | Upbeat swing feel',
      '',
      '[A Section — Bouncy Main Theme]',
      'e|-8---5-8-7-8---|-7-5-3-5-------|---8---5-8-7-8-|-10--8--7--5---|',
      'B|---------------|---------6-5---|---------------|---------------|',
      'G|---------------|-------------5-|---------------|---------------|',
      'D|---------------|---------------|---------------|---------------|',
      'A|-3-------------|-2-------------|-3-------------|-0-------------|',
      'E|---------------|---------------|---------------|---------------|',
      '',
      '[B Section — Climb]',
      'e|---7-8-10--8---|-7-5-7-8---5---|---7-8-10--12--|-10--8--7--3---|',
      'B|-8-------------|---------------|-8-------------|---------------|',
      'G|---------------|---------------|---------------|---------------|',
      'D|---------------|---------------|---------------|---------------|',
      'A|---------------|-0-------------|---------------|-2-------------|',
      'E|-3-------------|---------------|-3-------------|---------------|',
    ].join('\n'),
  },
  {
    id: 'local:zelda-lttp-overworld-gp5',
    source: SOURCE_NAME,
    sourceUrl: 'https://gametabs.net/tabs/legend-of-zelda-a-link-to-the-past',
    game: 'The Legend of Zelda: A Link to the Past',
    console: 'SNES',
    songTitle: 'Hyrule Overworld (GP5 Demo)',
    author: 'VGTab Demo Arranger',
    tuning: 'Standard (E A D G B E)',
    format: 'gp5',
    difficulty: 1.5,
    qualityRating: 4.5,
    rawContent: null,
    fileUrl: '/api/fixtures/sample-vgm.gp5',
  },
];

function toSummary(tab: UnifiedTab): TabSummary {
  const { rawContent, ...rest } = tab;
  return {
    ...rest,
    hasContent: Boolean(rawContent || tab.fileUrl),
  };
}

export class LocalFixturesAdapter implements TabSourceAdapter {
  readonly name = SOURCE_NAME;

  async search(query: string, options?: SearchOptions): Promise<TabSummary[]> {
    const q = query.trim().toLowerCase();
    let matches = FIXTURE_TABS;

    if (q) {
      matches = matches.filter((tab) =>
        [tab.game, tab.songTitle, tab.console, tab.author, tab.format]
          .join(' ')
          .toLowerCase()
          .includes(q),
      );
    }

    if (options?.console && options.console.toLowerCase() !== 'all') {
      const target = options.console.toLowerCase();
      matches = matches.filter((t) => t.console.toLowerCase() === target);
    }

    if (options?.format && options.format.toLowerCase() !== 'all') {
      const target = options.format.toLowerCase();
      matches = matches.filter((t) =>
        target === 'gp' ? t.format !== 'ascii' : t.format === target,
      );
    }

    if (options?.limit && options.limit > 0) {
      matches = matches.slice(0, options.limit);
    }

    return matches.map(toSummary);
  }

  async listGames(): Promise<GameSummary[]> {
    const byGame = new Map<string, GameSummary>();
    for (const tab of FIXTURE_TABS) {
      const slug = tab.game.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const existing = byGame.get(slug);
      if (existing) {
        existing.tabCount = (existing.tabCount ?? 1) + 1;
      } else {
        byGame.set(slug, {
          slug,
          name: tab.game,
          console: tab.console,
          source: SOURCE_NAME,
          tabCount: 1,
        });
      }
    }
    return Array.from(byGame.values());
  }

  async fetchTab(idOrUrl: string): Promise<UnifiedTab | null> {
    return (
      FIXTURE_TABS.find((t) => t.id === idOrUrl || t.sourceUrl === idOrUrl) ?? null
    );
  }
}

export function getAllLocalFixtureTabs(): UnifiedTab[] {
  return FIXTURE_TABS;
}
