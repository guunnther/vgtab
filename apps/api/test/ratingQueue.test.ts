import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TabSummary, UnifiedTab } from '@vgtab/shared';

const fetchTabDetailMock = vi.fn<
  (id: string, options?: { signal?: AbortSignal }) => Promise<{ tab: UnifiedTab }>
>();

vi.mock('../../mobile/src/lib/api', () => ({
  fetchTabDetail: (...args: [string, { signal?: AbortSignal }?]) => fetchTabDetailMock(...args),
}));

import {
  clearAttemptedRatingsCache,
  needsDifficultyEstimate,
  runRatingQueue,
} from '../../mobile/src/lib/ratingQueue';

function makeSummary(id: string, overrides: Partial<TabSummary> = {}): TabSummary {
  return {
    id,
    source: 'gametabs.net',
    sourceUrl: `https://gametabs.net/tabs/${id.replace('gametabs:', '')}`,
    game: 'Test Game',
    console: 'SNES',
    songTitle: `Song ${id}`,
    author: 'Tester',
    tuning: 'Standard (E A D G B E)',
    format: 'ascii',
    difficulty: null,
    qualityRating: null,
    fileUrl: null,
    hasContent: false,
    ...overrides,
  };
}

function makeFull(summary: TabSummary, difficulty = 2.5): UnifiedTab {
  return {
    ...summary,
    difficulty,
    difficultyEstimated: true,
    estimatorVersion: 3,
    rawContent: 'e|-0-2-3-|',
  };
}

describe('ratingQueue', () => {
  beforeEach(() => {
    clearAttemptedRatingsCache();
    fetchTabDetailMock.mockReset();
  });

  it('caps background fetches at 15 unrated ASCII tabs and calls onTabRated', async () => {
    const items = Array.from({ length: 20 }, (_, i) => makeSummary(`gametabs:g/s-${i}`));
    fetchTabDetailMock.mockImplementation(async (id) => ({
      tab: makeFull(items.find((x) => x.id === id)!, 3.0),
    }));

    const rated: string[] = [];
    const controller = new AbortController();
    await runRatingQueue(items, {
      signal: controller.signal,
      onProgress: () => undefined,
      onTabRated: (tab) => rated.push(tab.id),
    });

    expect(fetchTabDetailMock).toHaveBeenCalledTimes(15);
    expect(rated).toHaveLength(15);
    // Completed items should not be re-queued
    expect(needsDifficultyEstimate(items[0])).toBe(false);
    // Item 15 was not attempted yet so it should remain eligible
    expect(needsDifficultyEstimate(items[15])).toBe(true);
  });

  it('retries failed IDs up to 2 times before skipping them', async () => {
    const tab = makeSummary('gametabs:g/flaky');
    fetchTabDetailMock.mockRejectedValue(new Error('timeout'));

    const controller = new AbortController();
    await runRatingQueue([tab], {
      signal: controller.signal,
      onProgress: () => undefined,
      onTabRated: () => undefined,
    });
    expect(needsDifficultyEstimate(tab)).toBe(true); // 1st failure

    await runRatingQueue([tab], {
      signal: controller.signal,
      onProgress: () => undefined,
      onTabRated: () => undefined,
    });
    expect(needsDifficultyEstimate(tab)).toBe(false); // 2nd failure -> give up
  });

  it('stops cleanly when aborted without blacklisting unattempted tabs', async () => {
    const items = [makeSummary('gametabs:g/1'), makeSummary('gametabs:g/2')];
    const controller = new AbortController();

    fetchTabDetailMock.mockImplementation(async (id) => {
      controller.abort();
      return { tab: makeFull(items.find((x) => x.id === id)!) };
    });

    const rated: string[] = [];
    await runRatingQueue(items, {
      signal: controller.signal,
      onProgress: () => undefined,
      onTabRated: (tab) => rated.push(tab.id),
    });

    expect(fetchTabDetailMock).toHaveBeenCalledTimes(1);
    expect(rated).toHaveLength(0);
    expect(needsDifficultyEstimate(items[0])).toBe(true);
    expect(needsDifficultyEstimate(items[1])).toBe(true);
  });
});
