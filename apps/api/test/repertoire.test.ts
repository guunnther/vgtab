import { describe, expect, it } from 'vitest';
import type { TabSummary, UnifiedTab } from '@vgtab/shared';
import {
  applyPracticeSession,
  createSetlistRecord,
  getRecentPracticeRecords,
  mergeTabOpen,
  reorderArray,
  toTabSummary,
  type PracticeRecord,
} from '../../mobile/src/lib/repertoireHelpers';

function makeTab(id: string, title = id): UnifiedTab {
  return {
    id,
    source: 'local-fixtures',
    sourceUrl: 'https://example.com',
    game: 'Zelda',
    console: 'N64',
    songTitle: title,
    author: 'Tester',
    tuning: 'Standard',
    format: 'ascii',
    difficulty: 3,
    qualityRating: 4.5,
    rawContent: 'e|-0-2-3-|',
    fileUrl: null,
  };
}

describe('repertoireHelpers', () => {
  it('reorders setlist items safely and ignores out-of-bounds indices', () => {
    expect(reorderArray(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(reorderArray(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(reorderArray(['a', 'b'], -1, 1)).toEqual(['a', 'b']);
    expect(reorderArray(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
    expect(reorderArray(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
  });

  it('strips rawContent in toTabSummary snapshots', () => {
    const summary: TabSummary = toTabSummary(makeTab('tab-1', 'Song 1'));
    expect('rawContent' in summary).toBe(false);
    expect(summary.hasContent).toBe(true);
  });

  it('leaves mastery unset on tab open and preserves mastery/practiceCount on reopen', () => {
    const s = toTabSummary(makeTab('tab-1'));
    const opened = mergeTabOpen(undefined, s, '2026-12-27T10:00:00.000Z');
    expect(opened.mastery).toBeUndefined();
    expect(opened.practiceCount).toBe(0);

    const marked: PracticeRecord = { ...opened, mastery: 'in_progress' };
    const practiced = applyPracticeSession(marked, s, 82.6, '2026-12-27T10:05:00.000Z');
    expect(practiced.practiceCount).toBe(1);
    expect(practiced.lastTempoPct).toBe(83);
    expect(practiced.mastery).toBe('in_progress');

    const reopened = mergeTabOpen(practiced, s, '2026-12-27T12:00:00.000Z');
    expect(reopened.mastery).toBe('in_progress');
    expect(reopened.practiceCount).toBe(1);
    expect(reopened.lastTempoPct).toBe(83);
    expect(reopened.lastOpenedAt).toBe('2026-12-27T12:00:00.000Z');
  });

  it('sorts and caps recent practice records to 6 most recently opened', () => {
    const map: Record<string, PracticeRecord> = {};
    for (let i = 0; i < 9; i++) {
      const s = toTabSummary(makeTab(`tab-${i}`));
      map[s.id] = mergeTabOpen(undefined, s, `2026-12-27T1${i}:00:00.000Z`);
    }
    const recent = getRecentPracticeRecords(map, 6);
    expect(recent).toHaveLength(6);
    expect(recent[0].tabId).toBe('tab-8');
    expect(recent[5].tabId).toBe('tab-3');
  });

  it('creates setlist records with trimmed name fallback', () => {
    const a = createSetlistRecord('  Boss Themes  ', '2026-12-27T10:00:00.000Z');
    expect(a.name).toBe('Boss Themes');
    expect(a.tabIds).toEqual([]);
    const b = createSetlistRecord('   ');
    expect(b.name).toBe('Untitled Setlist');
  });
});
