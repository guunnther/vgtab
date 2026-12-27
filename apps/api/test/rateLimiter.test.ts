import { describe, expect, it } from 'vitest';
import { HostRateLimiter } from '../src/rateLimiter';

describe('HostRateLimiter', () => {
  it('enforces minimum spacing between consecutive requests to the same host', async () => {
    const limiter = new HostRateLimiter(45);
    const timestamps: number[] = [];

    await Promise.all([
      limiter.schedule('https://gametabs.net/a', async () => {
        timestamps.push(Date.now());
        return 'a';
      }),
      limiter.schedule('https://gametabs.net/b', async () => {
        timestamps.push(Date.now());
        return 'b';
      }),
    ]);

    expect(timestamps).toHaveLength(2);
    expect(timestamps[1] - timestamps[0]).toBeGreaterThanOrEqual(35);
  });

  it('recovers cleanly after a rejected task on the same host', async () => {
    const limiter = new HostRateLimiter(10);
    await expect(
      limiter.schedule('https://example.com/fail', async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    const ok = await limiter.schedule('https://example.com/ok', async () => 'recovered');
    expect(ok).toBe('recovered');
  });

  it('does not block different hosts behind each other', async () => {
    const limiter = new HostRateLimiter(80);
    const started = Date.now();
    await Promise.all([
      limiter.schedule('https://host-a.example/1', async () => 'a'),
      limiter.schedule('https://host-b.example/1', async () => 'b'),
    ]);
    const elapsed = Date.now() - started;
    expect(elapsed).toBeLessThan(65);
  });
});
