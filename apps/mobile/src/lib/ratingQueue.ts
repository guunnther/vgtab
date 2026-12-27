import { DIFFICULTY_ESTIMATOR_VERSION, type TabSummary, type UnifiedTab } from '@vgtab/shared';
import { fetchTabDetail } from './api';

export interface RatingQueueProgress {
  active: boolean;
  done: number;
  total: number;
  currentId: string | null;
}

const MAX_PER_SEARCH = 15;
const MAX_FAILURES_PER_ID = 2;
const completedIds = new Set<string>();
const failureCounts = new Map<string, number>();

/**
 * Determine whether a tab card still needs a difficulty rating fetch/estimate.
 */
export function needsDifficultyEstimate(tab: TabSummary): boolean {
  if (tab.format !== 'ascii') return false;
  if (tab.source === 'local-fixtures') return false;
  if (completedIds.has(tab.id)) return false;
  if ((failureCounts.get(tab.id) ?? 0) >= MAX_FAILURES_PER_ID) return false;
  if (tab.difficulty === null || tab.difficulty === undefined) return true;
  if (tab.difficultyEstimated && (tab.estimatorVersion ?? 0) < DIFFICULTY_ESTIMATOR_VERSION) {
    return true;
  }
  return false;
}

/**
 * Sequentially fetch & estimate unrated visible ASCII tabs in the background.
 * Relies on the built-in <= 1 req/sec host rate limiter in `localBackend.ts` / `apps/api`,
 * threads `AbortSignal` through fetches, and passes each updated tab to `onTabRated`
 * so the caller can patch the React Query cache in-place without triggering a refetch storm.
 */
export async function runRatingQueue(
  tabs: TabSummary[],
  options: {
    signal: AbortSignal;
    onProgress: (progress: RatingQueueProgress) => void;
    onTabRated: (tab: UnifiedTab) => void;
  },
): Promise<void> {
  const queue = tabs.filter(needsDifficultyEstimate).slice(0, MAX_PER_SEARCH);
  if (queue.length === 0) {
    options.onProgress({ active: false, done: 0, total: 0, currentId: null });
    return;
  }

  let done = 0;
  for (const tab of queue) {
    if (options.signal.aborted) break;
    options.onProgress({
      active: true,
      done,
      total: queue.length,
      currentId: tab.id,
    });

    try {
      const { tab: fetched } = await fetchTabDetail(tab.id, { signal: options.signal });
      if (!options.signal.aborted) {
        completedIds.add(tab.id);
        options.onTabRated(fetched);
      }
    } catch {
      if (!options.signal.aborted) {
        const nextFails = (failureCounts.get(tab.id) ?? 0) + 1;
        failureCounts.set(tab.id, nextFails);
      }
    }

    done += 1;
    if (!options.signal.aborted) {
      options.onProgress({
        active: done < queue.length,
        done,
        total: queue.length,
        currentId: done < queue.length ? queue[done]?.id ?? null : null,
      });
    }
  }

  if (!options.signal.aborted) {
    options.onProgress({ active: false, done: queue.length, total: queue.length, currentId: null });
  }
}

export function clearAttemptedRatingsCache(): void {
  completedIds.clear();
  failureCounts.clear();
}
