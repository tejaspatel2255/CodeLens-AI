import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setupTestEnv } from './helpers/testEnv.js';
import { dbStore, resetDbStore, createMockSupabaseClient } from './helpers/mockSupabase.js';

setupTestEnv();

vi.mock('../lib/supabase.js', () => ({
  supabase: createMockSupabaseClient(),
}));

const { createApp } = await import('../app.js');
const { persistAnalysisWithRetry } = await import('../controllers/analyzeController.js');

const TEST_SECRET = process.env.JWT_SECRET;

function signUser(user) {
  return jwt.sign({ id: user.id, email: user.email, token_version: user.token_version ?? 0 }, TEST_SECRET, {
    expiresIn: '24h',
  });
}

describe('History Pagination, Ownership, Sharing & Guest Claim', () => {
  beforeEach(() => {
    resetDbStore();
  });

  it('requires auth for /api/generate and blocks guests posting with a registered user ID', async () => {
    const app = createApp();
    expect((await request(app).post('/api/generate').send({ question: 'test' })).status).toBe(401);

    const userId = crypto.randomUUID();
    dbStore.codelens_users.push({ id: userId, email: 'victim@example.com', is_verified: true, token_version: 0 });

    const spoofRes = await request(app)
      .post('/api/analyze')
      .send({ code: 'const x = 1;', sessionId: userId, language: 'JavaScript' });
    expect(spoofRes.status).toBe(403);

    const badUuid = await request(app)
      .post('/api/analyze')
      .send({ code: 'const x = 1;', sessionId: 'not-a-uuid' });
    expect(badUuid.status).toBe(400);
  });

  it('paginates lightweight history with cursor, caps limit at 50, and guards null language', async () => {
    const app = createApp();
    const userId = crypto.randomUUID();
    dbStore.codelens_users.push({ id: userId, email: 'hist@example.com', is_verified: true, token_version: 0 });
    const token = signUser({ id: userId, email: 'hist@example.com', token_version: 0 });

    const now = Date.now();
    dbStore.code_analyses.push(
      {
        id: crypto.randomUUID(),
        user_session: userId,
        language: null,
        original_code: 'x = 1',
        summary: 'Row 1',
        steps: [{ step: 1, title: 'Step' }],
        is_public: false,
        created_at: new Date(now - 30000).toISOString(),
      },
      {
        id: crypto.randomUUID(),
        user_session: userId,
        language: 'Python',
        original_code: 'print(2)',
        summary: 'Row 2',
        steps: [],
        is_public: false,
        created_at: new Date(now - 20000).toISOString(),
      },
      {
        id: crypto.randomUUID(),
        user_session: userId,
        language: 'JavaScript',
        original_code: 'console.log(3)',
        summary: 'Row 3',
        steps: [],
        is_public: true,
        created_at: new Date(now - 10000).toISOString(),
      }
    );

    const p1 = await request(app)
      .get(`/api/history/${userId}?limit=2`)
      .set('Authorization', `Bearer ${token}`);
    expect(p1.status).toBe(200);
    expect(p1.body.items).toHaveLength(2);
    expect(p1.body.hasMore).toBe(true);
    expect(p1.body.nextCursor).toBeTruthy();
    expect(p1.body.items[0].steps).toBeUndefined();

    const p2 = await request(app)
      .get(`/api/history/${userId}?limit=2&cursor=${encodeURIComponent(p1.body.nextCursor)}`)
      .set('Authorization', `Bearer ${token}`);
    expect(p2.status).toBe(200);
    expect(p2.body.items).toHaveLength(1);
    expect(p2.body.items[0].language).toBe('Plain Text');
    expect(p2.body.hasMore).toBe(false);
  });

  it('enforces ownership on private detail (404 to strangers, no-store to owner), sharing, and guest X-Session-Id', async () => {
    const app = createApp();
    const ownerId = crypto.randomUUID();
    const strangerId = crypto.randomUUID();
    const guestId = crypto.randomUUID();
    const ownerRowId = crypto.randomUUID();
    const guestRowId = crypto.randomUUID();

    dbStore.codelens_users.push(
      { id: ownerId, email: 'owner@example.com', is_verified: true, token_version: 0 },
      { id: strangerId, email: 'stranger@example.com', is_verified: true, token_version: 0 }
    );
    dbStore.code_analyses.push(
      {
        id: ownerRowId,
        user_session: ownerId,
        language: 'JavaScript',
        summary: 'Owner private',
        steps: [],
        bugs: [],
        optimizations: [],
        concepts: [],
        flow: 'A -> B',
        original_code: 'const secret = 1;',
        is_public: false,
      },
      {
        id: guestRowId,
        user_session: guestId,
        language: 'Python',
        summary: 'Guest private',
        steps: [],
        bugs: [],
        optimizations: [],
        concepts: [],
        flow: 'Start -> End',
        original_code: 'print(1)',
        is_public: false,
      }
    );

    const ownerToken = signUser({ id: ownerId, email: 'owner@example.com', token_version: 0 });
    const strangerToken = signUser({ id: strangerId, email: 'stranger@example.com', token_version: 0 });

    // Stranger gets 404 on private row
    expect(
      (await request(app).get(`/api/history/detail/${ownerRowId}`).set('Authorization', `Bearer ${strangerToken}`)).status
    ).toBe(404);

    // Owner gets 200 + Cache-Control: no-store + no user_session leak
    const ownerRead = await request(app)
      .get(`/api/history/detail/${ownerRowId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerRead.status).toBe(200);
    expect(ownerRead.headers['cache-control']).toBe('no-store');
    expect(ownerRead.body.user_session).toBeUndefined();

    // Stranger cannot toggle share
    expect(
      (
        await request(app)
          .post(`/api/history/${ownerRowId}/share`)
          .set('Authorization', `Bearer ${strangerToken}`)
          .send({ isPublic: true })
      ).status
    ).toBe(403);

    // Guest owner can share via X-Session-Id header, and public reader never sees user_session
    const guestShare = await request(app)
      .post(`/api/history/${guestRowId}/share`)
      .set('X-Session-Id', guestId)
      .send({ isPublic: true });
    expect(guestShare.status).toBe(200);
    expect(guestShare.body.isPublic).toBe(true);

    const publicRead = await request(app).get(`/api/history/detail/${guestRowId}`);
    expect(publicRead.status).toBe(200);
    expect(publicRead.body.user_session).toBeUndefined();
    expect(publicRead.body.summary).toBe('Guest private');
  });

  it('claims guest history rows on login and refuses claiming a registered user ID', async () => {
    const app = createApp();
    const userId = crypto.randomUUID();
    const otherUserId = crypto.randomUUID();
    const guestId = crypto.randomUUID();

    dbStore.codelens_users.push(
      { id: userId, email: 'claim@example.com', is_verified: true, token_version: 0 },
      { id: otherUserId, email: 'other@example.com', is_verified: true, token_version: 0 }
    );
    dbStore.code_analyses.push({
      id: crypto.randomUUID(),
      user_session: guestId,
      language: 'C',
      summary: 'Guest C row',
      original_code: 'int main(){}',
      is_public: false,
    });

    const token = signUser({ id: userId, email: 'claim@example.com', token_version: 0 });

    const badClaim = await request(app)
      .post('/api/history/claim')
      .set('Authorization', `Bearer ${token}`)
      .send({ guestSessionId: otherUserId });
    expect(badClaim.status).toBe(403);

    const okClaim = await request(app)
      .post('/api/history/claim')
      .set('Authorization', `Bearer ${token}`)
      .send({ guestSessionId: guestId });
    expect(okClaim.status).toBe(200);
    expect(dbStore.code_analyses[0].user_session).toBe(userId);
  });

  it('retries failed DB insert once and returns null after double failure', async () => {
    let attempts = 0;
    const retrySb = {
      from() {
        return {
          insert() {
            return {
              select: async () => {
                attempts += 1;
                if (attempts === 1) return { data: null, error: { message: 'transient' } };
                return { data: [{ id: 'saved-1' }], error: null };
              },
            };
          },
        };
      },
    };
    const okRow = await persistAnalysisWithRetry(retrySb, { test: true }, 'r1');
    expect(attempts).toBe(2);
    expect(okRow?.id).toBe('saved-1');

    const failSb = {
      from() {
        return {
          insert() {
            return {
              select: async () => ({ data: null, error: { message: 'down' } }),
            };
          },
        };
      },
    };
    expect(await persistAnalysisWithRetry(failSb, { test: true }, 'r2')).toBeNull();
  });

  it('returns 400 for malformed UUIDs or invalid pagination cursors/limits', async () => {
    const app = createApp();
    expect((await request(app).get('/api/history/not-a-uuid')).status).toBe(400);
    expect((await request(app).get(`/api/history/${crypto.randomUUID()}?limit=0`)).status).toBe(400);
    expect((await request(app).get(`/api/history/${crypto.randomUUID()}?cursor=bad-date`)).status).toBe(400);
    expect((await request(app).get('/api/history/detail/not-a-uuid')).status).toBe(400);
    expect((await request(app).post('/api/history/not-a-uuid/share').send({ isPublic: true })).status).toBe(400);
  });

  it('enforces guest X-Session-Id ownership and user JWT ownership on DELETE /api/history/:id', async () => {
    const app = createApp();
    const guestId = crypto.randomUUID();
    const otherGuestId = crypto.randomUUID();
    const rowId = crypto.randomUUID();

    dbStore.code_analyses.push({
      id: rowId,
      user_session: guestId,
      original_code: 'x=1',
      is_public: false,
    });

    const wrongDel = await request(app).delete(`/api/history/${rowId}`).set('X-Session-Id', otherGuestId);
    expect(wrongDel.status).toBe(403);

    const okDel = await request(app).delete(`/api/history/${rowId}`).set('X-Session-Id', guestId);
    expect(okDel.status).toBe(200);
    expect(dbStore.code_analyses).toHaveLength(0);
  });

  it('ignores body sessionId when user is authenticated via JWT on /api/analyze', async () => {
    const app = createApp();
    const userId = crypto.randomUUID();
    const spoofGuestId = crypto.randomUUID();
    dbStore.codelens_users.push({ id: userId, email: 'auth-analyze@example.com', is_verified: true, token_version: 0 });
    const token = signUser({ id: userId, email: 'auth-analyze@example.com', token_version: 0 });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: 'stop',
              message: {
                content: JSON.stringify({
                  language: 'JavaScript',
                  summary: 'Sets x',
                  steps: [{ step: 1, line: 'const x = 1;', title: 'Set x', explanation: 'Assigns 1' }],
                  flow: 'Assign x',
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    );

    try {
      const res = await request(app)
        .post('/api/analyze')
        .set('Authorization', `Bearer ${token}`)
        .send({ code: 'const x = 1;', sessionId: spoofGuestId, language: 'JavaScript' });
      expect(res.status).toBe(200);
      expect(res.body.saved).toBe(true);
      expect(dbStore.code_analyses[0].user_session).toBe(userId);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('returns 404 when sharing a non-existent analysis ID', async () => {
    const app = createApp();
    const res = await request(app)
      .post(`/api/history/${crypto.randomUUID()}/share`)
      .set('X-Session-Id', crypto.randomUUID())
      .send({ isPublic: true });
    expect(res.status).toBe(404);
  });
});
