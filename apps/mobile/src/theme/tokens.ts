import { Platform } from 'react-native';

export interface ThemePalette {
  bg: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentAlt: string;
  accentAltSoft: string;
  onAccent: string;
  qualityText: string;
  warning: string;
  warningSoft: string;
  danger: string;
  tabStaffBg: string;
  tabStaffBorder: string;
  tabText: string;
  sectionHeader: string;
  headerBg: string;
  toolbarBg: string;
  heart: string;
}

/**
 * Default VGTab theme: Warm Retro Amber & Charcoal-Espresso
 * matching the classic 16-bit cartridge + golden pixel guitar icon.
 */
export const darkPalette: ThemePalette = {
  bg: '#120F0C',
  surface: '#1C1712',
  surfaceElevated: '#261F18',
  border: '#3A2E22',
  text: '#FEF3C7',
  textSecondary: '#E7D5B8',
  textMuted: '#A8947A',
  accent: '#F59E0B',
  accentSoft: 'rgba(245, 158, 11, 0.16)',
  accentAlt: '#34D399',
  accentAltSoft: 'rgba(52, 211, 153, 0.14)',
  onAccent: '#120F0C',
  qualityText: '#FDE68A',
  warning: '#FB923C',
  warningSoft: 'rgba(251, 146, 60, 0.16)',
  danger: '#F87171',
  tabStaffBg: '#16120E',
  tabStaffBorder: '#F59E0B',
  tabText: '#FDE68A',
  sectionHeader: '#FBBF24',
  headerBg: '#15110D',
  toolbarBg: '#18140F',
  heart: '#FB7185',
};

/**
 * Warm parchment / cream light theme for daytime outdoor reading.
 */
export const lightPalette: ThemePalette = {
  bg: '#FBF6EC',
  surface: '#FFFDF8',
  surfaceElevated: '#F3E9D6',
  border: '#D9C8AB',
  text: '#22180F',
  textSecondary: '#4A3928',
  textMuted: '#7C6850',
  accent: '#D97706',
  accentSoft: 'rgba(217, 119, 6, 0.14)',
  accentAlt: '#059669',
  accentAltSoft: 'rgba(5, 150, 105, 0.12)',
  onAccent: '#FFFFFF',
  qualityText: '#92400E',
  warning: '#EA580C',
  warningSoft: 'rgba(234, 88, 12, 0.12)',
  danger: '#DC2626',
  tabStaffBg: '#F4ECDD',
  tabStaffBorder: '#D97706',
  tabText: '#22180F',
  sectionHeader: '#B45309',
  headerBg: '#FFFDF8',
  toolbarBg: '#FFFDF8',
  heart: '#E11D48',
};

export const monoFontFamily = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  web: "'JetBrains Mono', 'Fira Code', 'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', monospace",
  default: 'monospace',
});

export const CONSOLE_COLORS: Record<string, { bg: string; fg: string; border: string }> = {
  NES: { bg: 'rgba(239, 68, 68, 0.15)', fg: '#FCA5A5', border: 'rgba(239, 68, 68, 0.35)' },
  SNES: { bg: 'rgba(168, 85, 247, 0.15)', fg: '#D8B4FE', border: 'rgba(168, 85, 247, 0.35)' },
  N64: { bg: 'rgba(245, 158, 11, 0.16)', fg: '#FCD34D', border: 'rgba(245, 158, 11, 0.38)' },
  GBA: { bg: 'rgba(99, 102, 241, 0.16)', fg: '#A5B4FC', border: 'rgba(99, 102, 241, 0.38)' },
  GB: { bg: 'rgba(132, 204, 22, 0.15)', fg: '#BEF264', border: 'rgba(132, 204, 22, 0.35)' },
  GBC: { bg: 'rgba(34, 197, 94, 0.15)', fg: '#86EFAC', border: 'rgba(34, 197, 94, 0.35)' },
  DS: { bg: 'rgba(148, 163, 184, 0.15)', fg: '#CBD5E1', border: 'rgba(148, 163, 184, 0.35)' },
  '3DS': { bg: 'rgba(251, 113, 133, 0.15)', fg: '#FDA4AF', border: 'rgba(251, 113, 133, 0.35)' },
  PS1: { bg: 'rgba(56, 189, 248, 0.15)', fg: '#7DD3FC', border: 'rgba(56, 189, 248, 0.35)' },
  PS2: { bg: 'rgba(59, 130, 246, 0.15)', fg: '#93C5FD', border: 'rgba(59, 130, 246, 0.35)' },
  PSP: { bg: 'rgba(14, 165, 233, 0.15)', fg: '#7DD3FC', border: 'rgba(14, 165, 233, 0.35)' },
  Genesis: { bg: 'rgba(249, 115, 22, 0.16)', fg: '#FDBA74', border: 'rgba(249, 115, 22, 0.38)' },
  Saturn: { bg: 'rgba(217, 119, 6, 0.16)', fg: '#FCD34D', border: 'rgba(217, 119, 6, 0.38)' },
  Dreamcast: { bg: 'rgba(251, 146, 60, 0.16)', fg: '#FED7AA', border: 'rgba(251, 146, 60, 0.38)' },
  GameCube: { bg: 'rgba(129, 140, 248, 0.16)', fg: '#C7D2FE', border: 'rgba(129, 140, 248, 0.38)' },
  Wii: { bg: 'rgba(56, 189, 248, 0.15)', fg: '#BAE6FD', border: 'rgba(56, 189, 248, 0.35)' },
  Switch: { bg: 'rgba(244, 63, 94, 0.16)', fg: '#FDA4AF', border: 'rgba(244, 63, 94, 0.35)' },
  PC: { bg: 'rgba(234, 179, 8, 0.15)', fg: '#FDE047', border: 'rgba(234, 179, 8, 0.35)' },
  Arcade: { bg: 'rgba(250, 204, 21, 0.16)', fg: '#FEF08A', border: 'rgba(250, 204, 21, 0.35)' },
};

export function getConsoleBadgeStyle(consoleName: string) {
  return (
    CONSOLE_COLORS[consoleName] ?? {
      bg: 'rgba(245, 158, 11, 0.12)',
      fg: '#E7D5B8',
      border: 'rgba(168, 148, 122, 0.32)',
    }
  );
}

export function getDifficultyBadgeStyle(difficulty: number | null | undefined) {
  if (difficulty === null || difficulty === undefined) {
    return {
      bg: 'rgba(168, 148, 122, 0.1)',
      fg: '#A8947A',
      border: 'rgba(168, 148, 122, 0.25)',
    };
  }
  if (difficulty < 2.5) {
    return {
      bg: 'rgba(52, 211, 153, 0.14)',
      fg: '#6EE7B7',
      border: 'rgba(52, 211, 153, 0.35)',
    };
  }
  if (difficulty < 3.75) {
    return {
      bg: 'rgba(245, 158, 11, 0.16)',
      fg: '#FCD34D',
      border: 'rgba(245, 158, 11, 0.38)',
    };
  }
  return {
    bg: 'rgba(248, 113, 113, 0.14)',
    fg: '#FCA5A5',
    border: 'rgba(248, 113, 113, 0.38)',
  };
}
