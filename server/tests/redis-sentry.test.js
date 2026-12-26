import express from 'express';
import request from 'supertest';
import { rateLimit } from 'express-rate-limit';
import { describe, it, expect, vi } from 'vitest';
import { setupTestEnv } from './helpers/testEnv.js';

setupTestEnv();

const {
  ResilientRateLimitStore,
  buildRedisClientOptions,
  getActiveRateLimitStoreType,
  closeRateLimiters,
  resetRedisFallbackStateForTests,
} = await import('../middleware/rateLimiters.js');
const { scrubServerSentryEvent } = await import('../lib/sentryScrub.js');

describe('Redis Rate-Limit Resilience & Sentry Scrubbing', () => {
  it('configures explicit TLS and disabled offline queue for rediss:// URLs', () => {
    const tlsOpts = buildRedisClientOptions('rediss://default:secret@upstash.io:6379');
    expect(tlsOpts.disableOfflineQueue).toBe(true);
    expect(tlsOpts.socket.tls).toBe(true);
    expect(tlsOpts.socket.connectTimeout).toBeGreaterThanOrEqual(3000);
    expect(typeof tlsOpts.socket.reconnectStrategy).toBe('function');
    expect(tlsOpts.socket.reconnectStrategy(2)).toBe(1000);
    expect(tlsOpts.socket.reconnectStrategy(6)).toBe(false);

    const plainOpts = buildRedisClientOptions('redis://localhost:6379');
    expect(plainOpts.socket.tls).toBeUndefined();
  });

  it('delegates to Redis when healthy and falls back cleanly on runtime errors across get/increment/decrement/resetKey', async () => {
    resetRedisFallbackStateForTests();
    let shouldFail = false;

    // Minimal Redis command mock satisfying rate-limit-redis SCRIPT LOAD & EVALSHA
    const mockRedisClient = {
      isReady: true,
      sendCommand: vi.fn(async (args) => {
        if (shouldFail) {
          throw new Error('Redis socket dropped mid-request');
        }
        const cmd = String(args?.[0] || '').toUpperCase();
        if (cmd === 'SCRIPT') return 'sha1_mock_script';
        if (cmd === 'EVALSHA') {
          const isGet = args.some((a) => String(a).includes('get'));
          return isGet ? [1, 60000] : [1, 60000];
        }
        if (cmd === 'DECR' || cmd === 'DEL') return 1;
        return null;
      }),
    };

    const fallbacks = [];
    const store = new ResilientRateLimitStore('test-runtime-fallback', {
      getClient: () => mockRedisClient,
      isRedisReady: () => true,
      onFallback: (r) => fallbacks.push(r),
    });

    store.init({ windowMs: 60_000, legacyHeaders: false, standardHeaders: true });

    // Healthy Redis path
    const inc1 = await store.increment('user-a');
    expect(inc1.totalHits).toBe(1);
    const got1 = await store.get('user-a');
    expect(got1).toBeTruthy();
    await store.decrement('user-a');
    await store.resetKey('user-a');

    // Simulate sudden Redis failure across every store operation
    shouldFail = true;
    const incFallback = await store.increment('user-b');
    expect(incFallback.totalHits).toBe(1);
    const gotFallback = await store.get('user-b');
    expect(gotFallback.totalHits).toBe(1);
    await store.decrement('user-b');
    await store.resetKey('user-b');

    expect(fallbacks.length).toBeGreaterThanOrEqual(1);
    store.shutdown();
    await closeRateLimiters();
  });

  it('falls back to MemoryStore when Redis sendCommand fails without returning 500', async () => {
    const fallbackWarnings = [];
    const deadRedisClient = {
      isReady: true,
      sendCommand: vi.fn(async () => {
        throw new Error('ECONNREFUSED redis host down');
      }),
    };

    const store = new ResilientRateLimitStore('test-dead-redis', {
      getClient: () => deadRedisClient,
      isRedisReady: () => true,
      onFallback: (reason) => fallbackWarnings.push(reason),
    });

    const limiter = rateLimit({
      windowMs: 60_000,
      max: 2,
      store,
      validate: { default: false },
      handler: (_req, res) => res.status(429).json({ error: 'Rate limited' }),
    });

    const app = express();
    app.get('/ping', limiter, (_req, res) => res.status(200).json({ ok: true }));

    expect((await request(app).get('/ping')).status).toBe(200);
    expect((await request(app).get('/ping')).status).toBe(200);
    expect((await request(app).get('/ping')).status).toBe(429);
    expect(fallbackWarnings.length).toBeGreaterThanOrEqual(1);
    expect(getActiveRateLimitStoreType()).toBe('memory');
    store.shutdown();
  });

  it('scrubs PII, credentials, and user source code from Sentry events while keeping requestId', () => {
    const event = {
      message: 'Failed for user alice@example.com with gsk_1234567890abcdef and eyJhbGciOiJIUzI1NiIs.eyJzdWIiOiIxIn0.sig123456789',
      tags: { requestId: 'req-abc' },
      user: { id: 'usr-1', email: 'alice@example.com', ip_address: '1.2.3.4' },
      request: {
        url: '/api/history/550e8400-e29b-41d4-a716-446655440000?token=secret123',
        query_string: 'token=secret123',
        data: { code: 'const x = 1;', password: 'myPassword123', email: 'alice@example.com' },
        headers: {
          authorization: 'Bearer eyJhbGciOiJIUzI1NiIs.eyJzdWIiOiIxIn0.sig123456789',
          'x-session-id': '550e8400-e29b-41d4-a716-446655440000',
          'content-type': 'application/json',
        },
        cookies: { sid: 'secret' },
      },
      extra: {
        email: 'alice@example.com',
        original_code: 'print("hello")',
        otp: '654321',
        nestedList: ['alice@example.com', { token: 'secret-token' }],
        safeNote: 'non-sensitive context',
      },
      contexts: {
        trace: { email: 'alice@example.com', tag: 'ok' },
      },
      breadcrumbs: [
        { message: 'User alice@example.com clicked submit', data: { code: 'x = 1', step: 'submit' } },
      ],
      exception: {
        values: [{ type: 'Error', value: 'Boom for alice@example.com' }],
      },
    };

    const scrubbed = scrubServerSentryEvent(event);
    const serialized = JSON.stringify(scrubbed);

    expect(scrubbed.tags.requestId).toBe('req-abc');
    expect(scrubbed.user).toEqual({ id: 'usr-1' });
    expect(scrubbed.extra.safeNote).toBe('non-sensitive context');
    expect(scrubbed.contexts.trace.tag).toBe('ok');
    expect(serialized).not.toContain('alice@example.com');
    expect(serialized).not.toContain('gsk_1234567890abcdef');
    expect(serialized).not.toContain('eyJhbGciOiJIUzI1NiIs');
    expect(serialized).not.toContain('myPassword123');
    expect(serialized).not.toContain('print("hello")');
    expect(serialized).not.toContain('654321');
    expect(serialized).not.toContain('secret123');
    expect(serialized).not.toContain('secret-token');
  });
});
