import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'url';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { persistAnalysisWithRetry } from '../controllers/analyzeController.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env'), override: true });

const BASE_URL = (process.env.SMOKE_BASE_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/$/, '');
const JWT_SECRET = process.env.JWT_SECRET?.trim();

if (!JWT_SECRET || !process.env.SUPABASE_URL?.trim() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
  console.error('JWT_SECRET, SUPABASE_URL, and SUPABASE_SERVICE_ROLE_KEY must be set in root .env.');
  process.exit(1);
}

const { supabase } = await import('../lib/supabase.js');

async function testInsertFailureAndRetry() {
  // 1. Fails once then succeeds on retry
  let attempts = 0;
  const retryClient = {
    from() {
      return {
        insert() {
          return {
            select: async () => {
              attempts++;
              if (attempts === 1) return { data: null, error: { message: 'transient error' } };
              return { data: [{ id: 'row-123' }], error: null };
            },
          };
        },
      };
    },
  };
  const okRow = await persistAnalysisWithRetry(retryClient, { test: true }, 'test-retry');
  assert.equal(attempts, 2);
  assert.equal(okRow?.id, 'row-123');

  // 2. Fails twice -> returns null (saved: false)
  let failAttempts = 0;
  const failClient = {
    from() {
      return {
        insert() {
          return {
            select: async () => {
              failAttempts++;
              return { data: null, error: { message: 'db down' } };
            },
          };
        },
      };
    },
  };
  const failedRow = await persistAnalysisWithRetry(failClient, { test: true }, 'test-fail');
  assert.equal(failAttempts, 2);
  assert.equal(failedRow, null);
  console.log('PASS 1: persistAnalysisWithRetry retries once and returns null on double failure');
}

async function testLiveLifecycle() {
  const { error: schemaErr } = await supabase
    .from('code_analyses')
    .select('id, complexity, test_cases, audit_scorecard')
    .limit(1);

  if (schemaErr && schemaErr.code === '42703') {
    throw new Error(
      'Database migration 003_history.sql has not been applied in Supabase yet (missing complexity/test_cases/audit_scorecard). Run server/db/migrations/003_history.sql first.'
    );
  }

  const userAId = crypto.randomUUID();
  const userBId = crypto.randomUUID();
  const guestId = crypto.randomUUID();
  const emailA = `p5-a-${userAId.slice(0, 8)}@example.com`;
  const emailB = `p5-b-${userBId.slice(0, 8)}@example.com`;
  const passwordA = 'Phase5Pass1!';
  const hashA = await bcrypt.hash(passwordA, 10);

  await supabase.from('codelens_users').insert([
    { id: userAId, email: emailA, password_hash: hashA, is_verified: true, token_version: 0 },
    { id: userBId, email: emailB, password_hash: hashA, is_verified: true, token_version: 0 },
  ]);

  const tokenA = jwt.sign({ id: userAId, email: emailA, token_version: 0 }, JWT_SECRET, { expiresIn: '10m' });
  const tokenB = jwt.sign({ id: userBId, email: emailB, token_version: 0 }, JWT_SECRET, { expiresIn: '10m' });

  const now = Date.now();
  const row1Id = crypto.randomUUID();
  const row2Id = crypto.randomUUID();
  const row3Id = crypto.randomUUID();
  const guestRowId = crypto.randomUUID();

  await supabase.from('code_analyses').insert([
    {
      id: row1Id,
      user_session: userAId,
      language: null, // null language test
      original_code: 'x = 1',
      summary: 'Row 1 summary',
      steps: [{ step: 1, line: 'x = 1', title: 'Assign', explanation: 'Sets x', backend: 'Stack', analogy: 'Box' }],
      bugs: [],
      optimizations: [],
      concepts: ['Variables'],
      flow: 'Assigns x.',
      complexity: { time: 'O(1)', space: 'O(1)' },
      test_cases: [{ name: 'Basic', input: '1', expectedOutput: '1', explanation: 'Simple' }],
      audit_scorecard: { securityScore: 95, qualityScore: 90, securityVulnerabilities: [], refactoringSuggestions: [] },
      is_public: false,
      created_at: new Date(now - 30000).toISOString(),
    },
    {
      id: row2Id,
      user_session: userAId,
      language: 'Python',
      original_code: 'print(2)',
      summary: 'Row 2 summary',
      steps: [{ step: 1, line: 'print(2)', title: 'Print', explanation: 'Prints 2', backend: 'Stdout', analogy: 'Note' }],
      is_public: false,
      created_at: new Date(now - 20000).toISOString(),
    },
    {
      id: row3Id,
      user_session: userAId,
      language: 'JavaScript',
      original_code: 'console.log(3)',
      summary: 'Row 3 summary',
      steps: [{ step: 1, line: 'console.log(3)', title: 'Log', explanation: 'Logs 3', backend: 'Stdout', analogy: 'Note' }],
      is_public: false,
      created_at: new Date(now - 10000).toISOString(),
    },
    {
      id: guestRowId,
      user_session: guestId,
      language: 'C',
      original_code: 'int main(){return 0;}',
      summary: 'Guest row',
      steps: [{ step: 1, line: 'return 0;', title: 'Exit', explanation: 'Returns 0', backend: 'Register', analogy: 'Done' }],
      is_public: false,
      created_at: new Date(now - 5000).toISOString(),
    },
  ]);

  try {
    // 2. Pagination & null language & lightweight fields
    {
      const p1 = await fetch(`${BASE_URL}/api/history/${userAId}?limit=2`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(p1.status, 200);
      const b1 = await p1.json();
      assert.equal(b1.items.length, 2);
      assert.equal(b1.hasMore, true);
      assert.ok(b1.nextCursor);
      assert.equal(b1.items[0].steps, undefined, 'List items must be lightweight');

      const p2 = await fetch(
        `${BASE_URL}/api/history/${userAId}?limit=2&cursor=${encodeURIComponent(b1.nextCursor)}`,
        { headers: { Authorization: `Bearer ${tokenA}` } }
      );
      assert.equal(p2.status, 200);
      const b2 = await p2.json();
      assert.equal(b2.items.length, 1);
      assert.equal(b2.items[0].language, 'Plain Text', 'Null language must be normalized safely');
      assert.equal(b2.hasMore, false);
      console.log('PASS 2: Paginated lightweight history and null language guard verified');
    }

    // 3. Private vs public detail & ownership on share
    {
      // Non-owner cannot view private detail (returns 404 like missing ID)
      const privB = await fetch(`${BASE_URL}/api/history/detail/${row1Id}`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(privB.status, 404, 'Private detail for non-owner must return 404');

      // Owner can view private detail with Cache-Control: no-store and full fields
      const privA = await fetch(`${BASE_URL}/api/history/detail/${row1Id}`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(privA.status, 200);
      assert.equal(privA.headers.get('cache-control'), 'no-store');
      const privData = await privA.json();
      assert.equal(privData.user_session, undefined, 'Never leak user_session');
      assert.equal(privData.isPublic, false);
      assert.equal(privData.complexity?.time, 'O(1)');
      assert.equal(privData.testCases?.length, 1);
      assert.equal(privData.auditScorecard?.securityScore, 95);

      // Non-owner cannot share row1
      const shareFail = await fetch(`${BASE_URL}/api/history/${row1Id}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
        body: JSON.stringify({ isPublic: true }),
      });
      assert.equal(shareFail.status, 403);

      // Owner shares row1 -> public detail readable without auth, no user_session
      const shareOk = await fetch(`${BASE_URL}/api/history/${row1Id}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ isPublic: true }),
      });
      assert.equal(shareOk.status, 200);
      const shareBody = await shareOk.json();
      assert.equal(shareBody.isPublic, true);
      assert.equal(shareBody.shareUrl, `/analyze?id=${row1Id}`);

      const pubAnon = await fetch(`${BASE_URL}/api/history/detail/${row1Id}`);
      assert.equal(pubAnon.status, 200);
      const pubData = await pubAnon.json();
      assert.equal(pubData.user_session, undefined);
      assert.equal(pubData.isPublic, undefined, 'Non-owner should not get isPublic flag');
      assert.equal(pubData.complexity?.time, 'O(1)');
      console.log('PASS 3: Share ownership, private 404, no-store, and public detail fields verified');
    }

    // 4. Guest share/delete ownership via X-Session-Id and claim flow
    {
      // Wrong guest X-Session-Id cannot share guest row
      const wrongGuest = await fetch(`${BASE_URL}/api/history/${guestRowId}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session-Id': crypto.randomUUID() },
        body: JSON.stringify({ isPublic: true }),
      });
      assert.equal(wrongGuest.status, 403);

      // Cannot claim another registered user's history
      const badClaim = await fetch(`${BASE_URL}/api/history/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ guestSessionId: userBId }),
      });
      assert.equal(badClaim.status, 403);

      // Claim guest row into User A
      const claimOk = await fetch(`${BASE_URL}/api/history/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ guestSessionId: guestId }),
      });
      assert.equal(claimOk.status, 200);
      const claimData = await claimOk.json();
      assert.equal(claimData.claimed, 1);

      // Wrong user cannot delete claimed row
      const delB = await fetch(`${BASE_URL}/api/history/${guestRowId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(delB.status, 403);
      console.log('PASS 4: Guest ownership, claim flow, and delete ownership verified');
    }

    // 5. Account deletion with password confirmation
    {
      const badDel = await fetch(`${BASE_URL}/api/auth/account`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ password: 'WrongPassword!' }),
      });
      assert.equal(badDel.status, 401);

      const okDel = await fetch(`${BASE_URL}/api/auth/account`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ password: passwordA }),
      });
      assert.equal(okDel.status, 200);

      const { data: userCheck } = await supabase
        .from('codelens_users')
        .select('id')
        .eq('id', userAId)
        .maybeSingle();
      assert.equal(userCheck, null, 'User A must be deleted');

      const { data: rowsCheck } = await supabase
        .from('code_analyses')
        .select('id')
        .eq('user_session', userAId);
      assert.equal(rowsCheck.length, 0, 'User A analyses must be deleted');
      console.log('PASS 5: DELETE /api/auth/account verified');
    }

    console.log('\nAll Phase 5 sharing, history, and lifecycle tests passed!');
  } finally {
    await supabase.from('code_analyses').delete().in('id', [row1Id, row2Id, row3Id, guestRowId]);
    await supabase.from('codelens_users').delete().in('id', [userAId, userBId]);
  }
}

await testInsertFailureAndRetry();
await testLiveLifecycle();
