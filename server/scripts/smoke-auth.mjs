import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'url';
import jwt from 'jsonwebtoken';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env'), override: true });

const BASE_URL = (process.env.SMOKE_BASE_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/$/, '');
const JWT_SECRET = process.env.JWT_SECRET?.trim();

if (!JWT_SECRET || !process.env.SUPABASE_URL?.trim() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
  console.error('JWT_SECRET, SUPABASE_URL, and SUPABASE_SERVICE_ROLE_KEY must be set in root .env to run smoke-auth tests.');
  process.exit(1);
}

const { supabase } = await import('../lib/supabase.js');

async function run() {
  const userAId = crypto.randomUUID();
  const userBId = crypto.randomUUID();
  const userAEmail = `smoke-a-${userAId.slice(0, 8)}@example.com`;
  const userBEmail = `smoke-b-${userBId.slice(0, 8)}@example.com`;

  // Create two temporary test users in codelens_users so tests do not rely on existing rows
  const { error: insertErr } = await supabase.from('codelens_users').insert([
    { id: userAId, email: userAEmail, password_hash: 'smoke-test-hash-not-for-login', is_verified: true },
    { id: userBId, email: userBEmail, password_hash: 'smoke-test-hash-not-for-login', is_verified: true },
  ]);

  if (insertErr) {
    throw new Error(`Failed to seed temporary test users: ${insertErr.message}`);
  }

  const tokenA = jwt.sign({ id: userAId, email: userAEmail, token_version: 0 }, JWT_SECRET, { expiresIn: '5m' });
  const resetPurposeToken = jwt.sign(
    { id: userAId, email: userAEmail, purpose: 'password_reset' },
    JWT_SECRET,
    { expiresIn: '5m' }
  );

  try {
    // 1. No token on POST /api/generate -> 401
    {
      const res = await fetch(`${BASE_URL}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Print hello world', language: 'JavaScript' }),
      });
      assert.equal(res.status, 401, `Expected 401 on unauthenticated /api/generate, got ${res.status}`);
      console.log('PASS 1: Unauthenticated POST /api/generate returned 401');
    }

    // 2. No token on POST /api/generate/convert -> 401
    {
      const res = await fetch(`${BASE_URL}/api/generate/convert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'console.log(1)', targetLanguage: 'Python' }),
      });
      assert.equal(res.status, 401, `Expected 401 on unauthenticated /api/generate/convert, got ${res.status}`);
      console.log('PASS 2: Unauthenticated POST /api/generate/convert returned 401');
    }

    // 3. Token with purpose claim rejected on /api/auth/me and /api/generate -> 401
    {
      const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${resetPurposeToken}` },
      });
      assert.equal(meRes.status, 401, `Expected 401 for purpose token on /api/auth/me, got ${meRes.status}`);

      const genRes = await fetch(`${BASE_URL}/api/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${resetPurposeToken}`,
        },
        body: JSON.stringify({ question: 'Print hello world', language: 'JavaScript' }),
      });
      assert.equal(genRes.status, 401, `Expected 401 for purpose token on /api/generate, got ${genRes.status}`);
      console.log('PASS 3: Purpose-scoped token rejected with 401');
    }

    // 4. Guest cannot POST /api/analyze with a registered user's id -> 403
    {
      const res = await fetch(`${BASE_URL}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: 'const x = 1;',
          sessionId: userAId,
          language: 'JavaScript',
        }),
      });
      assert.equal(res.status, 403, `Expected 403 when guest posts with registered user id, got ${res.status}`);
      console.log('PASS 4: Guest POST /api/analyze with registered user id returned 403');
    }

    // 5. Guest with malformed sessionId on POST /api/analyze -> 400
    {
      const res = await fetch(`${BASE_URL}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: 'const x = 1;',
          sessionId: 'not-a-valid-uuid',
          language: 'JavaScript',
        }),
      });
      assert.equal(res.status, 400, `Expected 400 for malformed sessionId on /api/analyze, got ${res.status}`);
      console.log('PASS 5: Malformed sessionId on POST /api/analyze returned 400');
    }

    // 6. User A token cannot read User B's history -> 403
    {
      const res = await fetch(`${BASE_URL}/api/history/${userBId}`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(res.status, 403, `Expected 403 when reading another user's history, got ${res.status}`);
      console.log("PASS 6: User token reading another user's history returned 403");
    }

    // 7. Malformed UUIDs on history endpoints -> 400
    {
      const getRes = await fetch(`${BASE_URL}/api/history/not-a-uuid`);
      assert.equal(getRes.status, 400, `Expected 400 for malformed sessionId on GET /api/history, got ${getRes.status}`);

      const delBadId = await fetch(`${BASE_URL}/api/history/not-a-uuid?sessionId=${userAId}`, {
        method: 'DELETE',
      });
      assert.equal(delBadId.status, 400, `Expected 400 for malformed id on DELETE /api/history, got ${delBadId.status}`);

      const delBadSess = await fetch(`${BASE_URL}/api/history/${crypto.randomUUID()}?sessionId=not-a-uuid`, {
        method: 'DELETE',
      });
      assert.equal(delBadSess.status, 400, `Expected 400 for malformed sessionId query on DELETE /api/history, got ${delBadSess.status}`);
      console.log('PASS 7: Malformed UUIDs on history endpoints returned 400');
    }

    console.log('\nAll Phase 1 auth & identity smoke tests passed!');
  } finally {
    await supabase.from('codelens_users').delete().in('id', [userAId, userBId]);
  }
}

run().catch((err) => {
  console.error('Smoke test failed:', err);
  process.exit(1);
});
