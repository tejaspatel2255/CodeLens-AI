import request from 'supertest';
import { describe, it, expect, vi } from 'vitest';
import { setupTestEnv } from './helpers/testEnv.js';
import { createMockSupabaseClient } from './helpers/mockSupabase.js';

setupTestEnv();

vi.mock('../lib/supabase.js', () => ({
  supabase: createMockSupabaseClient(),
}));

const { createApp } = await import('../app.js');

describe('CORS, Security Headers, Readiness & Request Errors', () => {
  it('returns 200 on /health with X-Request-Id and helmet headers', async () => {
    const app = createApp();
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('OK');
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
    expect(res.headers['referrer-policy']).toBe('no-referrer');
  });

  it('returns 200 on /ready when healthy and 503 when database is unreachable', async () => {
    const readyApp = createApp({
      checkReady: async () => ({ ready: true, checks: { ai: 'ok', database: 'ok' } }),
    });
    const okRes = await request(readyApp).get('/ready');
    expect(okRes.status).toBe(200);
    expect(okRes.body.status).toBe('READY');

    const downApp = createApp({
      checkReady: async () => ({ ready: false, checks: { ai: 'ok', database: 'unreachable' } }),
    });
    const failRes = await request(downApp).get('/ready');
    expect(failRes.status).toBe(503);
    expect(failRes.body.status).toBe('NOT_READY');
  });

  it('allows exact ALLOWED_ORIGINS and rejects disallowed origins with 403 JSON', async () => {
    const app = createApp();

    const allowed = await request(app).get('/health').set('Origin', 'https://code-lens-ai-gray.vercel.app');
    expect(allowed.status).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('https://code-lens-ai-gray.vercel.app');

    const evil = await request(app).get('/health').set('Origin', 'https://evil.vercel.app');
    expect(evil.status).toBe(403);
    expect(evil.body.error).toBe('Origin not allowed');
  });

  it('returns 413 for oversized payloads and 404 JSON with requestId for unknown routes', async () => {
    const app = createApp();

    const bigBody = { data: 'a'.repeat(120 * 1024) };
    const tooLarge = await request(app).post('/api/auth/login').send(bigBody);
    expect(tooLarge.status).toBe(413);
    expect(tooLarge.body.requestId).toBeTruthy();

    const notFound = await request(app).get('/api/does-not-exist');
    expect(notFound.status).toBe(404);
    expect(notFound.body.requestId).toBeTruthy();
  });

  it('returns 400 JSON with requestId when request body JSON is malformed', async () => {
    const app = createApp();
    const badJson = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "broken"');
    expect(badJson.status).toBe(400);
    expect(badJson.body.error).toMatch(/Invalid JSON/i);
    expect(badJson.body.requestId).toBeTruthy();
  });
});
