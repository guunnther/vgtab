import type { TabSummary } from './types';

export interface ConsoleDefinition {
  name: string;
  shortLabel: string;
  accentColor: string;
  aliases: string[];
  gameTabsPlatformId: number | null;
}

export interface SeriesDefinition {
  id: string;
  name: string;
  shortLabel: string;
  searchQuery: string;
  keywords: string[];
  genres: string[];
  accentColor: string;
}

export interface GenreDefinition {
  id: string;
  name: string;
  icon: string;
  accentColor: string;
  description: string;
  keywords: string[];
}

export interface ComposerDefinition {
  id: string;
  name: string;
  shortLabel: string;
  accentColor: string;
  aliases: string[];
  keywords: string[];
}

/**
 * Full canonical console catalog so every system appears on initial launch
 * even before songs for that platform have been cached locally.
 */
export const CONSOLE_CATALOG: readonly ConsoleDefinition[] = [
  { name: 'NES', shortLabel: 'NES', accentColor: '#EF4444', aliases: ['nes', 'nintendo entertainment system', 'famicom'], gameTabsPlatformId: 7 },
  { name: 'SNES', shortLabel: 'SNES', accentColor: '#A855F7', aliases: ['snes', 'super nintendo', 'super famicom', 'sfc'], gameTabsPlatformId: 5 },
  { name: 'N64', shortLabel: 'N64', accentColor: '#F59E0B', aliases: ['n64', 'nintendo 64'], gameTabsPlatformId: 24 },
  { name: 'GameCube', shortLabel: 'GC', accentColor: '#818CF8', aliases: ['gamecube', 'game cube', 'gc', 'gcn', 'ngc', 'nintendo gamecube'], gameTabsPlatformId: 12 },
  { name: 'Wii', shortLabel: 'Wii', accentColor: '#38BDF8', aliases: ['wii', 'nintendo wii'], gameTabsPlatformId: 13 },
  { name: 'Wii U', shortLabel: 'Wii U', accentColor: '#0EA5E9', aliases: ['wii u', 'wiiu', 'nintendo wii u'], gameTabsPlatformId: 30 },
  { name: 'Switch', shortLabel: 'Switch', accentColor: '#F43F5E', aliases: ['switch', 'nintendo switch', 'ns'], gameTabsPlatformId: 14 },
  { name: 'GB', shortLabel: 'GB', accentColor: '#84CC16', aliases: ['gb', 'game boy', 'gameboy'], gameTabsPlatformId: 27 },
  { name: 'GBC', shortLabel: 'GBC', accentColor: '#22C55E', aliases: ['gbc', 'game boy color', 'gameboy color'], gameTabsPlatformId: null },
  { name: 'GBA', shortLabel: 'GBA', accentColor: '#6366F1', aliases: ['gba', 'game boy advance', 'gameboy advance'], gameTabsPlatformId: 6 },
  { name: 'DS', shortLabel: 'DS', accentColor: '#94A3B8', aliases: ['ds', 'nds', 'nintendo ds'], gameTabsPlatformId: 3 },
  { name: '3DS', shortLabel: '3DS', accentColor: '#FB7185', aliases: ['3ds', 'n3ds', 'nintendo 3ds'], gameTabsPlatformId: 8 },
  { name: 'PS1', shortLabel: 'PS1', accentColor: '#60A5FA', aliases: ['ps1', 'psx', 'playstation', 'playstation 1', 'play station'], gameTabsPlatformId: 11 },
  { name: 'PS2', shortLabel: 'PS2', accentColor: '#3B82F6', aliases: ['ps2', 'playstation 2', 'play station 2'], gameTabsPlatformId: 4 },
  { name: 'PS3', shortLabel: 'PS3', accentColor: '#64748B', aliases: ['ps3', 'playstation 3', 'play station 3'], gameTabsPlatformId: 15 },
  { name: 'PS4', shortLabel: 'PS4', accentColor: '#2563EB', aliases: ['ps4', 'playstation 4', 'play station 4'], gameTabsPlatformId: 20 },
  { name: 'PSP', shortLabel: 'PSP', accentColor: '#0284C7', aliases: ['psp', 'playstation portable'], gameTabsPlatformId: 25 },
  { name: 'Genesis', shortLabel: 'GEN', accentColor: '#F97316', aliases: ['genesis', 'sega genesis', 'mega drive', 'sega mega drive', 'megadrive'], gameTabsPlatformId: 17 },
  { name: 'Saturn', shortLabel: 'SAT', accentColor: '#D97706', aliases: ['saturn', 'sega saturn'], gameTabsPlatformId: 21 },
  { name: 'Dreamcast', shortLabel: 'DC', accentColor: '#FB923C', aliases: ['dreamcast', 'sega dreamcast'], gameTabsPlatformId: 18 },
  { name: 'Xbox', shortLabel: 'XBOX', accentColor: '#4ADE80', aliases: ['xbox', 'og xbox'], gameTabsPlatformId: 28 },
  { name: 'Xbox 360', shortLabel: 'X360', accentColor: '#16A34A', aliases: ['xbox 360', 'x360', '360'], gameTabsPlatformId: 19 },
  { name: 'Xbox One', shortLabel: 'XONE', accentColor: '#15803D', aliases: ['xbox one', 'xb1'], gameTabsPlatformId: 33 },
  { name: 'PC', shortLabel: 'PC', accentColor: '#EAB308', aliases: ['pc', 'windows', 'dos', 'ms-dos', 'steam'], gameTabsPlatformId: 2 },
  { name: 'Arcade', shortLabel: 'ARC', accentColor: '#FACC15', aliases: ['arcade', 'mame', 'neogeo', 'neo geo'], gameTabsPlatformId: 10 },
  { name: 'Other', shortLabel: 'OTH', accentColor: '#A8A29E', aliases: ['other', 'misc', 'commodore 64', 'atari'], gameTabsPlatformId: 23 },
] as const;

export const SERIES_CATALOG: readonly SeriesDefinition[] = [
  { id: 'zelda', name: 'The Legend of Zelda', shortLabel: 'Zelda', searchQuery: 'zelda', keywords: ['zelda', 'ocarina', 'majora', 'wind waker', 'twilight princess', 'link to the past', 'breath of the wild', 'skyward sword', 'hyrule'], genres: ['action-adventure', 'rpg'], accentColor: '#10B981' },
  { id: 'final-fantasy', name: 'Final Fantasy', shortLabel: 'Final Fantasy', searchQuery: 'final fantasy', keywords: ['final fantasy', 'ff7', 'ffvi', 'ffvii', 'ffviii', 'ffix', 'ffx', 'ffiv', 'chocobo'], genres: ['rpg'], accentColor: '#60A5FA' },
  { id: 'mario', name: 'Super Mario', shortLabel: 'Mario', searchQuery: 'mario', keywords: ['mario', 'luigi', 'yoshi', 'paper mario', 'mario kart', 'mario galaxy'], genres: ['platformer', 'racing-sports'], accentColor: '#EF4444' },
  { id: 'chrono', name: 'Chrono Series', shortLabel: 'Chrono', searchQuery: 'chrono', keywords: ['chrono trigger', 'chrono cross', 'chrono'], genres: ['rpg'], accentColor: '#F59E0B' },
  { id: 'pokemon', name: 'Pokémon', shortLabel: 'Pokémon', searchQuery: 'pokemon', keywords: ['pokemon', 'pokémon', 'kanto', 'johto', 'hoenn'], genres: ['rpg'], accentColor: '#FACC15' },
  { id: 'castlevania', name: 'Castlevania', shortLabel: 'Castlevania', searchQuery: 'castlevania', keywords: ['castlevania', 'symphony of the night', 'bloody tears', 'dracula'], genres: ['horror-gothic', 'action-adventure', 'platformer'], accentColor: '#DC2626' },
  { id: 'megaman', name: 'Mega Man', shortLabel: 'Mega Man', searchQuery: 'mega man', keywords: ['mega man', 'megaman', 'rockman', 'mega man x'], genres: ['platformer', 'action-adventure'], accentColor: '#38BDF8' },
  { id: 'sonic', name: 'Sonic the Hedgehog', shortLabel: 'Sonic', searchQuery: 'sonic', keywords: ['sonic'], genres: ['platformer'], accentColor: '#3B82F6' },
  { id: 'donkey-kong', name: 'Donkey Kong', shortLabel: 'Donkey Kong', searchQuery: 'donkey kong', keywords: ['donkey kong', 'dkc', 'stickerbush', 'diddy'], genres: ['platformer'], accentColor: '#D97706' },
  { id: 'metroid', name: 'Metroid', shortLabel: 'Metroid', searchQuery: 'metroid', keywords: ['metroid', 'super metroid', 'samus', 'brinstar'], genres: ['action-adventure'], accentColor: '#EA580C' },
  { id: 'kingdom-hearts', name: 'Kingdom Hearts', shortLabel: 'Kingdom Hearts', searchQuery: 'kingdom hearts', keywords: ['kingdom hearts', 'kh2', 'dearly beloved'], genres: ['rpg', 'action-adventure'], accentColor: '#818CF8' },
  { id: 'fire-emblem', name: 'Fire Emblem', shortLabel: 'Fire Emblem', searchQuery: 'fire emblem', keywords: ['fire emblem', 'three houses', 'awakening'], genres: ['rpg'], accentColor: '#F97316' },
  { id: 'persona', name: 'Persona / SMT', shortLabel: 'Persona', searchQuery: 'persona', keywords: ['persona', 'shin megami', 'smt'], genres: ['rpg'], accentColor: '#E11D48' },
  { id: 'metal-gear', name: 'Metal Gear', shortLabel: 'Metal Gear', searchQuery: 'metal gear', keywords: ['metal gear', 'mgs'], genres: ['action-adventure'], accentColor: '#78716C' },
  { id: 'silent-hill', name: 'Silent Hill', shortLabel: 'Silent Hill', searchQuery: 'silent hill', keywords: ['silent hill'], genres: ['horror-gothic'], accentColor: '#94A3B8' },
  { id: 'resident-evil', name: 'Resident Evil', shortLabel: 'Resident Evil', searchQuery: 'resident evil', keywords: ['resident evil', 'biohazard'], genres: ['horror-gothic', 'action-adventure'], accentColor: '#B91C1C' },
  { id: 'baten-kaitos', name: 'Baten Kaitos', shortLabel: 'Baten Kaitos', searchQuery: 'baten kaitos', keywords: ['baten kaitos'], genres: ['rpg'], accentColor: '#0EA5E9' },
  { id: 'xenoblade', name: 'Xenoblade / Xeno', shortLabel: 'Xeno', searchQuery: 'xenoblade', keywords: ['xenoblade', 'xenogears', 'xenosaga'], genres: ['rpg'], accentColor: '#22C55E' },
  { id: 'tales', name: 'Tales Series', shortLabel: 'Tales of', searchQuery: 'tales of', keywords: ['tales of symphonia', 'tales of vesperia', 'tales of the abyss', 'tales of'], genres: ['rpg'], accentColor: '#A855F7' },
  { id: 'undertale', name: 'Undertale / Deltarune', shortLabel: 'Undertale', searchQuery: 'undertale', keywords: ['undertale', 'deltarune', 'megalovania'], genres: ['indie', 'rpg'], accentColor: '#F43F5E' },
  { id: 'hollow-knight', name: 'Hollow Knight', shortLabel: 'Hollow Knight', searchQuery: 'hollow knight', keywords: ['hollow knight', 'silksong'], genres: ['indie', 'action-adventure', 'platformer'], accentColor: '#CBD5E1' },
  { id: 'touhou', name: 'Touhou Project', shortLabel: 'Touhou', searchQuery: 'touhou', keywords: ['touhou'], genres: ['indie', 'arcade'], accentColor: '#FB7185' },
] as const;

export const GENRE_CATALOG: readonly GenreDefinition[] = [
  {
    id: 'rpg',
    name: 'RPG / JRPG',
    icon: 'sparkles-outline',
    accentColor: '#F59E0B',
    description: 'Epics, town themes & battle anthems',
    keywords: ['final fantasy', 'chrono', 'pokemon', 'kingdom hearts', 'persona', 'dragon quest', 'earthbound', 'mother 1', 'mother 2', 'mother 3', 'fire emblem', 'baten kaitos', 'xenoblade', 'xenogears', 'tales of', 'suikoden', 'octopath', 'nier', 'undertale', 'deltarune', 'skyrim', 'elder scrolls', 'dark souls', 'elden ring', 'golden sun', 'star ocean', 'lufia', 'breath of fire', 'secret of mana', 'trials of mana', 'legend of mana', 'seiken densetsu', 'paper mario', 'mario rpg', 'witcher', 'baldur'],
  },
  {
    id: 'action-adventure',
    name: 'Action & Adventure',
    icon: 'compass-outline',
    accentColor: '#10B981',
    description: 'Quests, dungeons & exploration',
    keywords: ['zelda', 'metroid', 'metal gear', 'god of war', 'okami', 'shadow of the colossus', 'assassin', 'uncharted', 'tomb raider', 'banjo', 'spyro', 'devil may cry', 'bayonetta', 'monster hunter', 'hollow knight', 'castlevania', 'ninja gaiden', 'kid icarus', 'star fox', 'halo', 'doom', 'half-life', 'portal'],
  },
  {
    id: 'platformer',
    name: 'Platformer',
    icon: 'layers-outline',
    accentColor: '#EA580C',
    description: 'Bouncy retro stages & chiptune leads',
    keywords: ['mario', 'sonic', 'donkey kong', 'dkc', 'mega man', 'megaman', 'kirby', 'yoshi', 'rayman', 'crash bandicoot', 'shovel knight', 'celeste', 'ducktales', 'cuphead', 'warioland', 'wario', 'banjo', 'spyro', 'cave story'],
  },
  {
    id: 'horror-gothic',
    name: 'Horror & Gothic',
    icon: 'skull-outline',
    accentColor: '#DC2626',
    description: 'Dark acoustic, organ & tense riffs',
    keywords: ['castlevania', 'silent hill', 'resident evil', 'biohazard', 'bloodborne', 'alan wake', 'dead space', 'majora', 'luigi\'s mansion', 'fatal frame', 'clock tower', 'parasite eve'],
  },
  {
    id: 'racing-sports',
    name: 'Racing & Sports',
    icon: 'speedometer-outline',
    accentColor: '#3B82F6',
    description: 'Fast riffs, F-Zero & Mario Kart',
    keywords: ['mario kart', 'f-zero', 'gran turismo', 'need for speed', 'burnout', 'tony hawk', 'fifa', 'madden', 'punch-out', 'wii sports', 'wave race', 'excitebike', 'outrun', 'initial d'],
  },
  {
    id: 'fighting',
    name: 'Fighting',
    icon: 'flash-outline',
    accentColor: '#A855F7',
    description: 'Street Fighter, Guilty Gear & Smash',
    keywords: ['street fighter', 'guilty gear', 'tekken', 'mortal kombat', 'smash bros', 'super smash', 'blazblue', 'king of fighters', 'soulcalibur', 'marvel vs', 'killer instinct'],
  },
  {
    id: 'indie',
    name: 'Indie & Modern',
    icon: 'heart-outline',
    accentColor: '#F43F5E',
    description: 'Undertale, Hollow Knight & Celeste',
    keywords: ['undertale', 'deltarune', 'hollow knight', 'celeste', 'stardew', 'shovel knight', 'cuphead', 'hades', 'ori and the', 'cave story', 'touhou', 'bastion', 'transistor', 'omori', 'outer wilds', 'minecraft', 'terraria'],
  },
  {
    id: 'arcade',
    name: 'Classic Arcade',
    icon: 'game-controller-outline',
    accentColor: '#EAB308',
    description: 'Tetris, Pac-Man, contra & shoot-\'em-ups',
    keywords: ['tetris', 'pac-man', 'contra', 'gradius', 'galaga', 'bomberman', 'bubble bobble', 'double dragon', 'battletoads', 'streets of rage', 'metal slug', 'touhou', 'ikaruga', 'r-type'],
  },
] as const;

export function getConsoleDefinition(name: string): ConsoleDefinition | undefined {
  const lower = name.trim().toLowerCase();
  return CONSOLE_CATALOG.find(
    (c) => c.name.toLowerCase() === lower || c.aliases.includes(lower),
  );
}

export function resolveConsoleAlias(query: string): string | null {
  const norm = query
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return null;
  for (const def of CONSOLE_CATALOG) {
    if (def.name.toLowerCase() === norm) return def.name;
    if (def.aliases.includes(norm)) return def.name;
  }
  return null;
}

export function getSeriesById(id: string): SeriesDefinition | undefined {
  return SERIES_CATALOG.find((s) => s.id === id);
}

export function getGenreById(id: string): GenreDefinition | undefined {
  return GENRE_CATALOG.find((g) => g.id === id);
}

function normalizeForMatch(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’‘`´]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function matchesWordKeyword(normalizedHaystack: string, keyword: string): boolean {
  const normKw = normalizeForMatch(keyword);
  if (!normKw) return false;
  const escaped = normKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`).test(normalizedHaystack);
}

export function matchesSeries(tab: Pick<TabSummary, 'game' | 'songTitle'>, series: SeriesDefinition): boolean {
  const hay = normalizeForMatch(`${tab.game} ${tab.songTitle}`);
  return series.keywords.some((kw) => matchesWordKeyword(hay, kw));
}

export function matchesGenre(tab: Pick<TabSummary, 'game' | 'songTitle'>, genre: GenreDefinition): boolean {
  const hay = normalizeForMatch(`${tab.game} ${tab.songTitle}`);
  return genre.keywords.some((kw) => matchesWordKeyword(hay, kw));
}

export const COMPOSER_CATALOG: readonly ComposerDefinition[] = [
  { id: 'koji-kondo', name: 'Koji Kondo', shortLabel: 'Koji Kondo', accentColor: '#10B981', aliases: ['kondo'], keywords: ['zelda', 'ocarina', 'majora', 'link to the past', 'super mario', 'mario bros', 'mario 64', 'star fox', 'wind waker'] },
  { id: 'nobuo-uematsu', name: 'Nobuo Uematsu', shortLabel: 'N. Uematsu', accentColor: '#60A5FA', aliases: ['uematsu'], keywords: ['final fantasy', 'ffiv', 'ffvi', 'ffvii', 'ffviii', 'ffix', 'ffx', 'ff7', 'lost odyssey', 'blue dragon'] },
  { id: 'yasunori-mitsuda', name: 'Yasunori Mitsuda', shortLabel: 'Y. Mitsuda', accentColor: '#F59E0B', aliases: ['mitsuda'], keywords: ['chrono trigger', 'chrono cross', 'xenogears', 'xenosaga', 'xenoblade', 'sea of stars'] },
  { id: 'david-wise', name: 'David Wise', shortLabel: 'David Wise', accentColor: '#D97706', aliases: ['wise'], keywords: ['donkey kong country', 'dkc', 'stickerbush', 'battletoads', 'diddy kong racing'] },
  { id: 'yoko-shimomura', name: 'Yoko Shimomura', shortLabel: 'Y. Shimomura', accentColor: '#818CF8', aliases: ['shimomura'], keywords: ['kingdom hearts', 'street fighter ii', 'mario rpg', 'mario & luigi', 'parasite eve', 'legend of mana', 'xenoblade'] },
  { id: 'akira-yamaoka', name: 'Akira Yamaoka', shortLabel: 'A. Yamaoka', accentColor: '#94A3B8', aliases: ['yamaoka'], keywords: ['silent hill'] },
  { id: 'masato-nakamura', name: 'Masato Nakamura', shortLabel: 'M. Nakamura', accentColor: '#3B82F6', aliases: ['nakamura'], keywords: ['sonic the hedgehog', 'sonic 2', 'green hill'] },
  { id: 'motoi-sakuraba', name: 'Motoi Sakuraba', shortLabel: 'M. Sakuraba', accentColor: '#0EA5E9', aliases: ['sakuraba'], keywords: ['baten kaitos', 'golden sun', 'tales of', 'star ocean', 'dark souls', 'valkyrie profile'] },
  { id: 'toby-fox', name: 'Toby Fox', shortLabel: 'Toby Fox', accentColor: '#F43F5E', aliases: ['toby fox'], keywords: ['undertale', 'deltarune', 'megalovania'] },
  { id: 'christopher-larkin', name: 'Christopher Larkin', shortLabel: 'C. Larkin', accentColor: '#CBD5E1', aliases: ['larkin'], keywords: ['hollow knight', 'silksong'] },
  { id: 'michiru-yamane', name: 'Michiru Yamane', shortLabel: 'M. Yamane', accentColor: '#DC2626', aliases: ['yamane'], keywords: ['symphony of the night', 'castlevania', 'bloodstained'] },
  { id: 'junichi-masuda', name: 'Junichi Masuda', shortLabel: 'J. Masuda', accentColor: '#FACC15', aliases: ['masuda'], keywords: ['pokemon', 'pokémon'] },
  { id: 'grant-kirkhope', name: 'Grant Kirkhope', shortLabel: 'G. Kirkhope', accentColor: '#FB923C', aliases: ['kirkhope'], keywords: ['banjo-kazooie', 'banjo kazooie', 'banjo-tooie', 'goldeneye', 'donkey kong 64', 'perfect dark'] },
  { id: 'kenji-yamamoto', name: 'Kenji Yamamoto', shortLabel: 'K. Yamamoto', accentColor: '#EA580C', aliases: ['yamamoto'], keywords: ['super metroid', 'metroid prime', 'metroid'] },
  { id: 'shoji-meguro', name: 'Shoji Meguro', shortLabel: 'S. Meguro', accentColor: '#E11D48', aliases: ['meguro'], keywords: ['persona', 'shin megami', 'digital devil'] },
  { id: 'kazumi-totaka', name: 'Kazumi Totaka', shortLabel: 'K. Totaka', accentColor: '#22C55E', aliases: ['totaka'], keywords: ['animal crossing', 'luigi\'s mansion', 'yoshi\'s story', 'link\'s awakening'] },
  { id: 'mahito-yokota', name: 'Mahito Yokota', shortLabel: 'M. Yokota', accentColor: '#A855F7', aliases: ['yokota'], keywords: ['mario galaxy', 'super mario 3d', 'skyward sword'] },
  { id: 'lena-raine', name: 'Lena Raine', shortLabel: 'Lena Raine', accentColor: '#38BDF8', aliases: ['lena raine'], keywords: ['celeste', 'minecraft', 'chicory'] },
] as const;

export function getComposerById(id: string): ComposerDefinition | undefined {
  return COMPOSER_CATALOG.find((c) => c.id === id);
}

export function matchesComposer(
  tab: Pick<TabSummary, 'game' | 'songTitle' | 'composer'>,
  composer: ComposerDefinition,
): boolean {
  if (tab.composer && tab.composer.trim()) {
    const normComp = normalizeForMatch(tab.composer);
    if (
      matchesWordKeyword(normComp, composer.name) ||
      composer.aliases.some((alias) => matchesWordKeyword(normComp, alias))
    ) {
      return true;
    }
  }
  const hay = normalizeForMatch(`${tab.game} ${tab.songTitle}`);
  return composer.keywords.some((kw) => matchesWordKeyword(hay, kw));
}
