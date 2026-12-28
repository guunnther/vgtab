import type { TabSummary, UnifiedTab } from '@vgtab/shared';

export type MasteryStatus = 'want_to_learn' | 'in_progress' | 'can_play';

export interface Setlist {
  id: string;
  name: string;
  tabIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PracticeRecord {
  tabId: string;
  tabSnapshot: TabSummary;
  /** Optional until the user explicitly marks a mastery tier (unmarked tabs appear only under `All`). */
  mastery?: MasteryStatus;
  lastOpenedAt: string;
  practiceCount: number;
  lastTempoPct?: number;
}

export const MASTERY_META: Record<
  MasteryStatus,
  { label: string; shortLabel: string; color: string }
> = {
  want_to_learn: {
    label: 'Want to Learn',
    shortLabel: 'Want',
    color: '#A8947A',
  },
  in_progress: {
    label: 'In Progress',
    shortLabel: 'Learning',
    color: '#F59E0B',
  },
  can_play: {
    label: 'Can Play',
    shortLabel: 'Mastered',
    color: '#34D399',
  },
};

export const MASTERY_ORDER: readonly MasteryStatus[] = [
  'want_to_learn',
  'in_progress',
  'can_play',
];

export function toTabSummary(tabOrSummary: UnifiedTab | TabSummary): TabSummary {
  if ('rawContent' in tabOrSummary) {
    const { rawContent, ...rest } = tabOrSummary;
    return {
      ...rest,
      hasContent: Boolean(rawContent || tabOrSummary.fileUrl),
    };
  }
  return tabOrSummary;
}

export function reorderArray<T>(items: T[], fromIdx: number, toIdx: number): T[] {
  if (
    fromIdx < 0 ||
    toIdx < 0 ||
    fromIdx >= items.length ||
    toIdx >= items.length ||
    fromIdx === toIdx
  ) {
    return items;
  }
  const next = [...items];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function getRecentPracticeRecords(
  records: Record<string, PracticeRecord>,
  limit = 6,
): PracticeRecord[] {
  return Object.values(records)
    .sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt))
    .slice(0, Math.max(0, limit));
}

export function createSetlistRecord(name: string, nowIso = new Date().toISOString()): Setlist {
  const cleanName = name.trim() || 'Untitled Setlist';
  return {
    id: `setlist:${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    tabIds: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function mergeTabOpen(
  existing: PracticeRecord | undefined,
  summary: TabSummary,
  nowIso = new Date().toISOString(),
): PracticeRecord {
  return {
    tabId: summary.id,
    tabSnapshot: summary,
    mastery: existing?.mastery,
    lastOpenedAt: nowIso,
    practiceCount: existing?.practiceCount ?? 0,
    lastTempoPct: existing?.lastTempoPct,
  };
}

export function applyPracticeSession(
  existing: PracticeRecord | undefined,
  summary: TabSummary,
  tempoPct?: number,
  nowIso = new Date().toISOString(),
): PracticeRecord {
  const safeTempo =
    typeof tempoPct === 'number' && Number.isFinite(tempoPct) && tempoPct > 0
      ? Math.round(tempoPct)
      : existing?.lastTempoPct;
  return {
    tabId: summary.id,
    tabSnapshot: summary,
    mastery: existing?.mastery,
    lastOpenedAt: nowIso,
    practiceCount: (existing?.practiceCount ?? 0) + 1,
    lastTempoPct: safeTempo,
  };
}
