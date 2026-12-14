import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'url';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { validateAndNormalizeEmail, validatePassword } from '../lib/passwordPolicy.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env'), override: true });

const BASE_URL = (process.env.SMOKE_BASE_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/$/, '');
const JWT_SECRET = process.env.JWT_SECRET?.trim();
const OTP_PEPPER = process.env.OTP_PEPPER?.trim() || JWT_SECRET;

if (!JWT_SECRET || !process.env.SUPABASE_URL?.trim() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
  console.error('JWT_SECRET, SUPABASE_URL, and SUPABASE_SERVICE_ROLE_KEY must be set in root .env.');
  process.exit(1);
}

const { supabase } = await import('../lib/supabase.js');

function hmacOtp(otp) {
  return crypto.createHmac('sha256', OTP_PEPPER).update(String(otp)).digest('hex');
}

async function runUnitChecks() {
  // Password policy & email validation
  assert.equal(validateAndNormalizeEmail('  User@Example.COM ').email, 'user@example.com');
  assert.equal(validateAndNormalizeEmail('bad-email').valid, false);
  assert.equal(validateAndNormalizeEmail(`${'a'.repeat(250)}@b.co`).valid, false);

  assert.equal(validatePassword('Short1!').valid, false);
  assert.equal(validatePassword('lowercase1!').valid, false);
  assert.equal(validatePassword('UPPERCASE1!').valid, false);
  assert.equal(validatePassword('NoDigitsHere!').valid, false);
  assert.equal(validatePassword('NoSpecial123').valid, false);
  assert.equal(validatePassword('A1!a'.repeat(19)).valid, false); // >72 bytes
  assert.equal(validatePassword('StrongPass1!').valid, true);
  console.log('PASS 1: Email and passwordPolicy unit checks passed');
}

async function runHttpAndDbChecks() {
  const runId = crypto.randomUUID().slice(0, 8);
  const emailA = `p2-a-${runId}@example.com`;
  const emailB = `p2-b-${runId}@example.com`;
  const password = 'ValidPassword1!';
  const newPassword = 'UpdatedPassword2@';
  const passwordHash = await bcrypt.hash(password, 10);

  // Check if migration 002 columns exist on Supabase before DB integration tests
  const { error: schemaProbeErr } = await supabase
    .from('codelens_users')
    .select('id, token_version')
    .limit(1);

  if (schemaProbeErr && schemaProbeErr.code === '42703') {
    throw new Error(
      'Database migration 002_auth_hardening.sql has not been applied in Supabase yet (missing token_version). Run server/db/migrations/002_auth_hardening.sql first.'
    );
  }

  // Seed a verified user for OTP / reset / token_version tests
  const userId = crypto.randomUUID();
  const { error: insertUserErr } = await supabase.from('codelens_users').insert([
    { id: userId, email: emailA, password_hash: passwordHash, is_verified: true, token_version: 0 },
  ]);
  if (insertUserErr) throw new Error(`Seed user failed: ${insertUserErr.message}`);

  try {
    // 2. OTP expiry check (expired OTP fails & deletes row)
    {
      const otp = '123456';
      await supabase.from('codelens_otps').delete().eq('email', emailA);
      await supabase.from('codelens_otps').insert([
        {
          email: emailA,
          otp: null,
          otp_hash: hmacOtp(otp),
          pending_password_hash: passwordHash,
          expires_at: new Date(Date.now() - 60_000).toISOString(),
          purpose: 'signup',
          attempts: 0,
        },
      ]);

      const res = await fetch(`${BASE_URL}/api/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailA, token: otp }),
      });
      assert.equal(res.status, 400, `Expired OTP should return 400, got ${res.status}`);

      const { data: remaining } = await supabase.from('codelens_otps').select('id').eq('email', emailA).maybeSingle();
      assert.equal(remaining, null, 'Expired OTP row should be deleted');
      console.log('PASS 2: Expired OTP rejected and cleaned up');
    }

    // 3. Purpose mix-up check (password_reset OTP must fail on /api/auth/verify-otp)
    {
      const otp = '654321';
      await supabase.from('codelens_otps').delete().eq('email', emailA);
      await supabase.from('codelens_otps').insert([
        {
          email: emailA,
          otp: null,
          otp_hash: hmacOtp(otp),
          pending_password_hash: null,
          expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
          purpose: 'password_reset',
          attempts: 0,
        },
      ]);

      const res = await fetch(`${BASE_URL}/api/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailA, token: otp }),
      });
      assert.equal(res.status, 400, `Reset OTP on signup verify-otp should fail with 400, got ${res.status}`);
      console.log('PASS 3: Purpose mix-up (password_reset OTP on verify-otp) rejected');
    }

    // 4. Wrong OTP 5 times locks out and deletes row (using unique emailB to avoid verifyOtpLimiter)
    {
      const realOtp = '246810';
      await supabase.from('codelens_otps').delete().eq('email', emailB);
      await supabase.from('codelens_otps').insert([
        {
          email: emailB,
          otp: null,
          otp_hash: hmacOtp(realOtp),
          pending_password_hash: passwordHash,
          expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
          purpose: 'signup',
          attempts: 0,
        },
      ]);

      for (let i = 1; i <= 5; i++) {
        const res = await fetch(`${BASE_URL}/api/auth/verify-otp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: emailB, token: '000000' }),
        });
        assert.equal(res.status, 400, `Attempt ${i} should return 400`);
      }

      const { data: lockedRow } = await supabase.from('codelens_otps').select('id').eq('email', emailB).maybeSingle();
      assert.equal(lockedRow, null, 'OTP row must be deleted after 5 failed attempts');
      console.log('PASS 4: 5 wrong OTP attempts locked out and deleted row');
    }

    // 5. token_version invalidation after resetPassword + single-use resetToken
    {
      const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailA, password }),
      });
      assert.equal(loginRes.status, 200, 'Login should succeed');
      const { token: sessionJwt } = await loginRes.json();

      // Confirm session works before reset
      const meBefore = await fetch(`${BASE_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${sessionJwt}` },
      });
      assert.equal(meBefore.status, 200, 'Session token should work before password reset');

      // Seed password_reset OTP and verify it to obtain resetToken
      const resetOtp = '778899';
      await supabase.from('codelens_otps').delete().eq('email', emailA);
      await supabase.from('codelens_otps').insert([
        {
          email: emailA,
          otp: null,
          otp_hash: hmacOtp(resetOtp),
          pending_password_hash: null,
          expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
          purpose: 'password_reset',
          attempts: 0,
        },
      ]);

      const verifyResetRes = await fetch(`${BASE_URL}/api/auth/verify-reset-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailA, otp: resetOtp }),
      });
      assert.equal(verifyResetRes.status, 200, 'verify-reset-otp should succeed');
      const { resetToken } = await verifyResetRes.json();

      // Reset password
      const resetRes = await fetch(`${BASE_URL}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resetToken, newPassword, confirmPassword: newPassword }),
      });
      assert.equal(resetRes.status, 200, 'reset-password should succeed');

      // Old session JWT must now be rejected (401)
      const meAfter = await fetch(`${BASE_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${sessionJwt}` },
      });
      assert.equal(meAfter.status, 401, `Old JWT must return 401 after password reset, got ${meAfter.status}`);

      // Reusing resetToken must fail (400)
      const replayRes = await fetch(`${BASE_URL}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resetToken, newPassword, confirmPassword: newPassword }),
      });
      assert.equal(replayRes.status, 400, `Reusing resetToken must fail with 400, got ${replayRes.status}`);
      console.log('PASS 5: Old JWT invalidated (401) and resetToken single-use enforced after reset');
    }

    // 6. Rate-limit keys: two different emails on one IP can each log in 10 times independently
    {
      const rlEmail1 = `rl1-${runId}@example.com`;
      const rlEmail2 = `rl2-${runId}@example.com`;

      for (let i = 1; i <= 10; i++) {
        const r = await fetch(`${BASE_URL}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: rlEmail1, password: 'WrongPassword1!' }),
        });
        assert.equal(r.status, 401, `rlEmail1 attempt ${i} should not be rate-limited yet (got ${r.status})`);
      }

      const r11 = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: rlEmail1, password: 'WrongPassword1!' }),
      });
      assert.equal(r11.status, 429, `rlEmail1 attempt 11 should return 429, got ${r11.status}`);
      assert.ok(r11.headers.get('retry-after'), '429 response must include Retry-After header');
      const r11Body = await r11.json();
      assert.match(r11Body.error, /wait/i, '429 body must include friendly wait time');

      // Second email on the exact same IP must still get 10 attempts (not blocked by rlEmail1)
      const rOther = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: rlEmail2, password: 'WrongPassword1!' }),
      });
      assert.equal(rOther.status, 401, `rlEmail2 on same IP must not be blocked by rlEmail1 (got ${rOther.status})`);
      console.log('PASS 6: Login rate limit is keyed per IP + email and returns Retry-After');
    }

    console.log('\nAll Phase 2 auth & rate-limit tests passed!');
  } finally {
    await supabase.from('codelens_otps').delete().in('email', [emailA, emailB]);
    await supabase.from('codelens_users').delete().eq('id', userId);
  }
}

await runUnitChecks();
await runHttpAndDbChecks();
