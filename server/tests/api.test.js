import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Set deterministic test environment before loading server modules
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_key_for_unit_tests_32ch';
process.env.OTP_PEPPER = 'test_otp_pepper_for_unit_tests_32ch';
process.env.SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
process.env.GROQ_API_KEY = 'gsk_test_key';
process.env.OPENROUTER_API_KEY = 'sk-or-test';
process.env.ALLOWED_ORIGINS = 'https://code-lens-ai-gray.vercel.app';

// Stateful in-memory Supabase table store
const dbStore = {
  codelens_users: [],
  codelens_otps: [],
  code_analyses: [],
};

function createQueryBuilder(table) {
  let op = 'select';
  let payload = null;
  let filters = [];
  let limitCount = null;
  let orderField = null;
  let orderAsc = true;

  const exec = () => {
    const rows = dbStore[table] || [];
    const matches = (row) =>
      filters.every((f) => {
        if (f.type === 'eq') return row[f.col] === f.val;
        if (f.type === 'neq') return row[f.col] !== f.val;
        if (f.type === 'lt') return row[f.col] < f.val;
        return true;
      });

    if (op === 'insert') {
      const toInsert = (Array.isArray(payload) ? payload : [payload]).map((item) => ({
        id: item.id || crypto.randomUUID(),
        created_at: item.created_at || new Date().toISOString(),
        ...item,
      }));
      dbStore[table].push(...toInsert);
      return { data: toInsert, error: null };
    }

    if (op === 'update') {
      const updated = [];
      dbStore[table] = rows.map((r) => {
        if (matches(r)) {
          const next = { ...r, ...payload };
          updated.push(next);
          return next;
        }
        return r;
      });
      return { data: updated, error: null };
    }

    if (op === 'delete') {
      const removed = rows.filter(matches);
      dbStore[table] = rows.filter((r) => !matches(r));
      return { data: removed, error: null };
    }

    let selected = rows.filter(matches);
    if (orderField) {
      selected = [...selected].sort((a, b) => {
        const av = a[orderField] ?? '';
        const bv = b[orderField] ?? '';
        return orderAsc ? (av > bv ? 1 : -1) : av < bv ? 1 : -1;
      });
    }
    if (limitCount !== null) {
      selected = selected.slice(0, limitCount);
    }
    return { data: selected, error: null };
  };

  const builder = {
    select() {
      return builder;
    },
    insert(rows) {
      op = 'insert';
      payload = rows;
      return builder;
    },
    update(vals) {
      op = 'update';
      payload = vals;
      return builder;
    },
    delete() {
      op = 'delete';
      return builder;
    },
    eq(col, val) {
      filters.push({ type: 'eq', col, val });
      return builder;
    },
    neq(col, val) {
      filters.push({ type: 'neq', col, val });
      return builder;
    },
    lt(col, val) {
      filters.push({ type: 'lt', col, val });
      return builder;
    },
    order(col, opts = {}) {
      orderField = col;
      orderAsc = opts.ascending !== false;
      return builder;
    },
    limit(n) {
      limitCount = n;
      return builder;
    },
    async maybeSingle() {
      const res = exec();
      return { data: res.data?.[0] || null, error: res.error };
    },
    async single() {
      const res = exec();
      if (!res.data?.[0]) return { data: null, error: { message: 'Row not found' } };
      return { data: res.data[0], error: null };
    },
    then(resolve, reject) {
      return Promise.resolve(exec()).then(resolve, reject);
    },
  };

  return builder;
}

vi.mock('../lib/supabase.js', () => ({
  supabase: {
    from: (table) => createQueryBuilder(table),
  },
}));

const { createApp } = await import('../app.js');
const { callLlmJson } = await import('../lib/llm.js');
const { validateAnalyzeResult } = await import('../lib/schemas.js');

const TEST_SECRET = process.env.JWT_SECRET;
const TEST_PEPPER = process.env.OTP_PEPPER;

function hashOtp(otp) {
  return crypto.createHmac('sha256', TEST_PEPPER).update(String(otp)).digest('hex');
}

function signUserToken(user, extra = {}) {
  return jwt.sign(
    { id: user.id, email: user.email, token_version: user.token_version ?? 0, ...extra },
    TEST_SECRET,
    { expiresIn: '24h' }
  );
}

describe('Phase 7 Server Security & Reliability Suite', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    dbStore.codelens_users = [];
    dbStore.codelens_otps = [];
    dbStore.code_analyses = [];
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  describe('Liveness, Readiness, CORS, Request IDs', () => {
    it('returns 200 on /health with X-Request-Id header', async () => {
      const app = createApp();
      const res = await request(app).get('/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('OK');
      expect(res.headers['x-request-id']).toBeTruthy();
      expect(res.body.requestId).toBe(res.headers['x-request-id']);
    });

    it('returns 200 on /ready when checks pass and 503 when database is unreachable', async () => {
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

    it('rejects disallowed CORS origins with 403 JSON instead of 500', async () => {
      const app = createApp();
      const res = await request(app).get('/health').set('Origin', 'https://evil.vercel.app');
      expect(res.status).toBe(403);
      expect(res.body.error).toBe('Origin not allowed');
    });
  });

  describe('Auth Flow, OTP Rules & Token Revocation', () => {
    it('enforces password policy and email format on signup', async () => {
      const app = createApp();
      const badPass = await request(app)
        .post('/api/auth/signup')
        .send({ email: 'alice@example.com', password: 'weak' });
      expect(badPass.status).toBe(400);

      const badEmail = await request(app)
        .post('/api/auth/signup')
        .send({ email: 'not-an-email', password: 'Password1!' });
      expect(badEmail.status).toBe(400);
    });

    it('blocks purpose mix-up and deletes OTP after 5 failed attempts', async () => {
      const app = createApp();
      const mixupEmail = `mixup-${crypto.randomUUID().slice(0, 6)}@example.com`;
      const lockoutEmail = `lockout-${crypto.randomUUID().slice(0, 6)}@example.com`;
      const passwordHash = await bcrypt.hash('StrongPass1!', 4);

      // Seed a password_reset OTP and verify it is rejected on /verify-otp (signup)
      dbStore.codelens_otps.push({
        id: crypto.randomUUID(),
        email: mixupEmail,
        otp_hash: hashOtp('123456'),
        pending_password_hash: passwordHash,
        purpose: 'password_reset',
        attempts: 0,
        expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      });

      const mixupRes = await request(app)
        .post('/api/auth/verify-otp')
        .send({ email: mixupEmail, token: '123456' });
      expect(mixupRes.status).toBe(400);

      // Now seed a valid signup OTP on a distinct email and fail 5 times
      dbStore.codelens_otps = [
        {
          id: crypto.randomUUID(),
          email: lockoutEmail,
          otp_hash: hashOtp('654321'),
          pending_password_hash: passwordHash,
          purpose: 'signup',
          attempts: 0,
          expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        },
      ];

      for (let i = 0; i < 5; i++) {
        const res = await request(app)
          .post('/api/auth/verify-otp')
          .send({ email: lockoutEmail, token: '000000' });
        expect(res.status).toBe(400);
      }

      // Row must be deleted after 5 failures
      expect(dbStore.codelens_otps.length).toBe(0);
    });

    it('rejects stale token_version and purpose-claimed tokens', async () => {
      const app = createApp();
      const userId = crypto.randomUUID();
      dbStore.codelens_users.push({
        id: userId,
        email: 'user@example.com',
        password_hash: await bcrypt.hash('StrongPass1!', 4),
        is_verified: true,
        token_version: 2,
      });

      const staleToken = signUserToken({ id: userId, email: 'user@example.com', token_version: 1 });
      const staleRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${staleToken}`);
      expect(staleRes.status).toBe(401);

      const purposeToken = signUserToken(
        { id: userId, email: 'user@example.com', token_version: 2 },
        { purpose: 'password_reset' }
      );
      const purposeRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${purposeToken}`);
      expect(purposeRes.status).toBe(401);

      const freshToken = signUserToken({ id: userId, email: 'user@example.com', token_version: 2 });
      const okRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${freshToken}`);
      expect(okRes.status).toBe(200);
      expect(okRes.body.user.email).toBe('user@example.com');
    });

    it('returns 429 with Retry-After when verify-otp exceeds per-email rate limit', async () => {
      const app = createApp();
      const email = `ratelimit-${crypto.randomUUID().slice(0, 6)}@example.com`;
      for (let i = 0; i < 5; i++) {
        await request(app).post('/api/auth/verify-otp').send({ email, token: '111111' });
      }
      const blocked = await request(app)
        .post('/api/auth/verify-otp')
        .send({ email, token: '111111' });
      expect(blocked.status).toBe(429);
      expect(blocked.headers['retry-after']).toBeTruthy();
    });
  });

  describe('Endpoint Auth, IDOR & Share Ownership', () => {
    it('requires authentication for /api/generate and blocks guest impersonation on /api/analyze', async () => {
      const app = createApp();
      const genRes = await request(app).post('/api/generate').send({ problem: 'hello' });
      expect(genRes.status).toBe(401);

      const registeredId = crypto.randomUUID();
      dbStore.codelens_users.push({
        id: registeredId,
        email: 'victim@example.com',
        password_hash: 'hash',
        is_verified: true,
        token_version: 0,
      });

      const analyzeRes = await request(app)
        .post('/api/analyze')
        .send({ code: 'const x = 1;', sessionId: registeredId });
      expect(analyzeRes.status).toBe(403);
    });

    it('enforces ownership on private detail and share toggling', async () => {
      const app = createApp();
      const ownerId = crypto.randomUUID();
      const attackerId = crypto.randomUUID();
      const analysisId = crypto.randomUUID();

      dbStore.codelens_users.push(
        { id: ownerId, email: 'owner@example.com', is_verified: true, token_version: 0 },
        { id: attackerId, email: 'attacker@example.com', is_verified: true, token_version: 0 }
      );
      dbStore.code_analyses.push({
        id: analysisId,
        user_session: ownerId,
        language: 'JavaScript',
        summary: 'Private summary',
        steps: [],
        bugs: [],
        optimizations: [],
        concepts: [],
        flow: 'A -> B',
        original_code: 'const secret = 1;',
        is_public: false,
      });

      const attackerToken = signUserToken({ id: attackerId, email: 'attacker@example.com', token_version: 0 });
      const ownerToken = signUserToken({ id: ownerId, email: 'owner@example.com', token_version: 0 });

      // Non-owner cannot read private analysis (returns 404 identical to missing ID)
      const idorRead = await request(app)
        .get(`/api/history/detail/${analysisId}`)
        .set('Authorization', `Bearer ${attackerToken}`);
      expect(idorRead.status).toBe(404);

      // Owner reading their private analysis receives 200 with Cache-Control: no-store
      const ownerPrivateRead = await request(app)
        .get(`/api/history/detail/${analysisId}`)
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(ownerPrivateRead.status).toBe(200);
      expect(ownerPrivateRead.headers['cache-control']).toBe('no-store');

      // Non-owner cannot toggle share
      const idorShare = await request(app)
        .post(`/api/history/${analysisId}/share`)
        .set('Authorization', `Bearer ${attackerToken}`)
        .send({ isPublic: true });
      expect(idorShare.status).toBe(403);

      // Owner shares it -> public reader can view without user_session leaked
      const shareOk = await request(app)
        .post(`/api/history/${analysisId}/share`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ isPublic: true });
      expect(shareOk.status).toBe(200);
      expect(shareOk.body.isPublic).toBe(true);

      const publicRead = await request(app).get(`/api/history/detail/${analysisId}`);
      expect(publicRead.status).toBe(200);
      expect(publicRead.body.user_session).toBeUndefined();
      expect(publicRead.body.summary).toBe('Private summary');
    });
  });

  describe('LLM Fallback & Zod Schema Validation', () => {
    it('falls back to OpenRouter on Groq 429 and validates output schema', async () => {
      const validPayload = {
        language: 'JavaScript',
        summary: 'Adds two integers.',
        complexity: { time: 'O(1)', space: 'O(1)' },
        steps: [{ step: 1, line: '1', title: 'Return sum', explanation: 'Adds a and b' }],
        bugs: [],
        optimizations: [],
        concepts: ['Addition'],
        flow: 'Input -> Sum -> Return',
        testCases: [],
        auditScorecard: { readability: 9, performance: 9, security: 10 },
      };

      let calls = 0;
      globalThis.fetch = vi.fn(async (url) => {
        calls += 1;
        if (String(url).includes('groq.com')) {
          return new Response('rate limit', { status: 429, headers: { 'retry-after': '120' } });
        }
        return new Response(
          JSON.stringify({
            choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(validPayload) } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      });

      const result = await callLlmJson({
        task: 'analyze',
        messages: [{ role: 'user', content: 'function add(a, b) { return a + b; }' }],
        deadlineMs: 5000,
        validate: validateAnalyzeResult,
      });

      expect(calls).toBe(2);
      expect(result.language).toBe('JavaScript');
      expect(result.steps).toHaveLength(1);
    });

    it('rejects unrepairable invalid schema output with LlmError INVALID_OUTPUT', async () => {
      globalThis.fetch = vi.fn(async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: 'stop', message: { content: '{"notSteps": 123}' } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      );

      await expect(
        callLlmJson({
          task: 'analyze',
          messages: [{ role: 'user', content: 'const x = 1;' }],
          deadlineMs: 10000,
          validate: validateAnalyzeResult,
        })
      ).rejects.toMatchObject({ code: 'INVALID_OUTPUT', statusCode: 502 });
    });
  });
});
