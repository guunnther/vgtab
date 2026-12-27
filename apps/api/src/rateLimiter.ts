export class AdapterFetchError extends Error {
  constructor(
    message: string,
    public readonly host: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'AdapterFetchError';
  }
}

const USER_AGENT = 'VGTab/0.1 (Cross-platform VGM Tab Reader MVP; polite-cache)';

/**
 * Per-host polite rate limiter ensuring at most 1 request per `minIntervalMs`
 * per hostname. Calls for the same host are serialized via promise chaining.
 */
export class HostRateLimiter {
  private readonly lastRequestAt = new Map<string, number>();
  private readonly queues = new Map<string, Promise<void>>();

  constructor(private readonly minIntervalMs = 1000) {}

  async schedule<T>(url: string, task: () => Promise<T>): Promise<T> {
    const host = new URL(url).hostname.toLowerCase();
    const prev = this.queues.get(host) ?? Promise.resolve();

    const next = prev
      .catch(() => undefined)
      .then(async () => {
        const last = this.lastRequestAt.get(host) ?? 0;
        const waitMs = Math.max(0, last + this.minIntervalMs - Date.now());
        if (waitMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, waitMs));
        }
        this.lastRequestAt.set(host, Date.now());
        return task();
      });

    // Discard the resolved value / rejection so Response objects are never retained in memory
    this.queues.set(
      host,
      next.then(
        () => undefined,
        () => undefined,
      ),
    );
    return next;
  }
}

export const defaultRateLimiter = new HostRateLimiter(1000);

export async function politeFetch(
  url: string,
  init: RequestInit = {},
  limiter: HostRateLimiter = defaultRateLimiter,
  timeoutMs = 10_000,
): Promise<Response> {
  const host = new URL(url).hostname.toLowerCase();
  return limiter.schedule(url, async () => {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
          ...(init.headers ?? {}),
        },
        signal: init.signal ?? AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new AdapterFetchError(`Network error fetching ${host}: ${msg}`, host);
    }

    if (!response.ok) {
      throw new AdapterFetchError(
        `HTTP ${response.status} from ${host}`,
        host,
        response.status,
      );
    }

    return response;
  });
}
