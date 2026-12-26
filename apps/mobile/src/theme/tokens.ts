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

export const darkPalette: ThemePalette = {
  bg: '#0B0E14',
  surface: '#121722',
  surfaceElevated: '#1A2233',
  border: '#253047',
  text: '#F1F5F9',
  textSecondary: '#CBD5E1',
  textMuted: '#8B9BB4',
  accent: '#38BDF8',
  accentSoft: 'rgba(56, 189, 248, 0.14)',
  accentAlt: '#4ADE80',
  warning: '#F59E0B',
  warningSoft: 'rgba(245, 158, 11, 0.14)',
  danger: '#F87171',
  tabStaffBg: '#0E131D',
  tabStaffBorder: '#38BDF8',
  tabText: '#E2E8F0',
  sectionHeader: '#7DD3FC',
  headerBg: '#0F141E',
  toolbarBg: '#121824',
  heart: '#FB7185',
};

export const lightPalette: ThemePalette = {
  bg: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceElevated: '#F1F5F9',
  border: '#CBD5E1',
  text: '#0F172A',
  textSecondary: '#334155',
  textMuted: '#64748B',
  accent: '#0284C7',
  accentSoft: 'rgba(2, 132, 199, 0.12)',
  accentAlt: '#16A34A',
  warning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.12)',
  danger: '#DC2626',
  tabStaffBg: '#F1F5F9',
  tabStaffBorder: '#0284C7',
  tabText: '#0F172A',
  sectionHeader: '#0369A1',
  headerBg: '#FFFFFF',
  toolbarBg: '#FFFFFF',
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
  N64: { bg: 'rgba(250, 204, 21, 0.14)', fg: '#FDE047', border: 'rgba(250, 204, 21, 0.35)' },
  GBA: { bg: 'rgba(99, 102, 241, 0.16)', fg: '#A5B4FC', border: 'rgba(99, 102, 241, 0.38)' },
  GB: { bg: 'rgba(132, 204, 22, 0.15)', fg: '#BEF264', border: 'rgba(132, 204, 22, 0.35)' },
  GBC: { bg: 'rgba(34, 197, 94, 0.15)', fg: '#86EFAC', border: 'rgba(34, 197, 94, 0.35)' },
  PS1: { bg: 'rgba(56, 189, 248, 0.15)', fg: '#7DD3FC', border: 'rgba(56, 189, 248, 0.35)' },
  PS2: { bg: 'rgba(59, 130, 246, 0.15)', fg: '#93C5FD', border: 'rgba(59, 130, 246, 0.35)' },
  Genesis: { bg: 'rgba(249, 115, 22, 0.15)', fg: '#FDBA74', border: 'rgba(249, 115, 22, 0.35)' },
  GameCube: { bg: 'rgba(129, 140, 248, 0.16)', fg: '#C7D2FE', border: 'rgba(129, 140, 248, 0.35)' },
  Switch: { bg: 'rgba(244, 63, 94, 0.16)', fg: '#FDA4AF', border: 'rgba(244, 63, 94, 0.35)' },
  PC: { bg: 'rgba(148, 163, 184, 0.15)', fg: '#CBD5E1', border: 'rgba(148, 163, 184, 0.35)' },
};

export function getConsoleBadgeStyle(consoleName: string) {
  return (
    CONSOLE_COLORS[consoleName] ?? {
      bg: 'rgba(56, 189, 248, 0.12)',
      fg: '#94A3B8',
      border: 'rgba(148, 163, 184, 0.3)',
    }
  );
}

export function getDifficultyBadgeStyle(difficulty: number | null | undefined) {
  if (difficulty === null || difficulty === undefined) {
    return {
      bg: 'rgba(148, 163, 184, 0.1)',
      fg: '#94A3B8',
      border: 'rgba(148, 163, 184, 0.25)',
    };
  }
  if (difficulty < 2.5) {
    return {
      bg: 'rgba(74, 222, 128, 0.14)',
      fg: '#86EFAC',
      border: 'rgba(74, 222, 128, 0.35)',
    };
  }
  if (difficulty < 3.75) {
    return {
      bg: 'rgba(251, 191, 36, 0.14)',
      fg: '#FDE047',
      border: 'rgba(251, 191, 36, 0.35)',
    };
  }
  return {
    bg: 'rgba(248, 113, 113, 0.14)',
    fg: '#FCA5A5',
    border: 'rgba(248, 113, 113, 0.38)',
  };
}
