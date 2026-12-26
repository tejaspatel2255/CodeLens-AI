// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  apiFetch,
  onServerWakeChange,
  resetColdStartStateForTests,
} from './api.js';
import { scrubClientSentryEvent } from './sentry.js';

describe('Cold-Start Wake Handling & Client Sentry Scrubbing', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.useFakeTimers();
    resetColdStartStateForTests();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.fetch = originalFetch;
    resetColdStartStateForTests();
    vi.restoreAllMocks();
  });

  it('shows the wake banner after 3 seconds on the first slow request and clears it on response', async () => {
    const events = [];
    const unsubscribe = onServerWakeChange((waking) => events.push(waking));

    globalThis.fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          setTimeout(() => {
            resolve(
              new Response(JSON.stringify({ ok: true }), {
                status: 200,
                headers: { 'content-type': 'application/json' },
              })
            );
          }, 5000);
        })
    );

    const pending = apiFetch('https://api.example.com/api/health-test', { includeAuth: false });

    await vi.advanceTimersByTimeAsync(2900);
    expect(events).not.toContain(true);

    await vi.advanceTimersByTimeAsync(200);
    expect(events).toContain(true);

    await vi.advanceTimersByTimeAsync(2000);
    const result = await pending;
    expect(result).toEqual({ ok: true });
    expect(events[events.length - 1]).toBe(false);

    unsubscribe();
  });

  it('retries transient cold-start 503 responses with backoff up to 60s for the first request only', async () => {
    let calls = 0;
    globalThis.fetch = vi.fn(async () => {
      calls += 1;
      if (calls <= 2) {
        return new Response('Service Waking Up', { status: 503 });
      }
      return new Response(JSON.stringify({ items: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const firstReq = apiFetch('https://api.example.com/api/history/test', {
      includeAuth: false,
      timeoutMs: 15000,
    });

    // Advance past two exponential backoff delays (2000ms + 4000ms)
    await vi.advanceTimersByTimeAsync(6500);
    const data = await firstReq;
    expect(data).toEqual({ items: [] });
    expect(calls).toBe(3);

    // Second request after serverAwake=true must NOT retry a 503
    globalThis.fetch = vi.fn(async () => new Response('Unavailable', { status: 503 }));
    await expect(
      apiFetch('https://api.example.com/api/history/test', { includeAuth: false, timeoutMs: 15000 })
    ).rejects.toMatchObject({ status: 503 });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('scrubs source code, emails, passwords, and tokens from client Sentry events', () => {
    const scrubbed = scrubClientSentryEvent({
      message: 'Crash for bob@example.com with token eyJhbGciOiJIUzI1NiJ9.payload123.sig123456',
      user: { id: 'u-1', email: 'bob@example.com' },
      request: {
        data: { code: 'function secret() {}', password: 'pw' },
        headers: { authorization: 'Bearer abc', 'x-session-id': 'uuid-123' },
      },
      extra: {
        original_code: 'int main() { return 0; }',
        email: 'bob@example.com',
        componentStack: '\n at Analyze (/src/Analyze.jsx:10)',
      },
    });

    const serialized = JSON.stringify(scrubbed);
    expect(serialized).not.toContain('bob@example.com');
    expect(serialized).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(serialized).not.toContain('function secret()');
    expect(serialized).not.toContain('int main()');
    expect(scrubbed.extra.componentStack).toContain('Analyze.jsx');
  });
});
