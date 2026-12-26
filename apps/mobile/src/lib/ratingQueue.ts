import { DIFFICULTY_ESTIMATOR_VERSION, type TabSummary } from '@vgtab/shared';
import { fetchTabDetail } from './api';

export interface RatingQueueProgress {
  active: boolean;
  done: number;
  total: number;
  currentId: string | null;
}

const MAX_PER_SEARCH = 15;
const attemptedIds = new Set<string>();

/**
 * Determine whether a tab card still needs a difficulty rating fetch/estimate.
 */
export function needsDifficultyEstimate(tab: TabSummary): boolean {
  if (tab.format !== 'ascii') return false;
  if (tab.source === 'local-fixtures') return false;
  if (attemptedIds.has(tab.id)) return false;
  if (tab.difficulty === null || tab.difficulty === undefined) return true;
  if (tab.difficultyEstimated && (tab.estimatorVersion ?? 0) < DIFFICULTY_ESTIMATOR_VERSION) {
    return true;
  }
  return false;
}

/**
 * Sequentially fetch & estimate unrated visible ASCII tabs in the background.
 * Relies on the built-in <= 1 req/sec host rate limiter in `localBackend.ts` / `apps/api`
 * and caches results permanently on disk / SQLite so each tab is only ever fetched once.
 */
export async function runRatingQueue(
  tabs: TabSummary[],
  options: {
    signal: AbortSignal;
    onProgress: (progress: RatingQueueProgress) => void;
    onTabRated: () => void;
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
    attemptedIds.add(tab.id);
    options.onProgress({
      active: true,
      done,
      total: queue.length,
      currentId: tab.id,
    });

    try {
      await fetchTabDetail(tab.id);
      if (!options.signal.aborted) {
        options.onTabRated();
      }
    } catch {
      // Non-fatal: skip transient network errors / unparseable pages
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
  attemptedIds.clear();
}
