import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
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
const { validateAndNormalizeEmail, validatePassword } = await import('../lib/passwordPolicy.js');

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

describe('Auth Policy, Sessions & Token Revocation', () => {
  beforeEach(() => {
    resetDbStore();
  });

  it('validates and normalizes emails and enforces password complexity + 72-byte limit', () => {
    expect(validateAndNormalizeEmail('  User@Example.COM ').email).toBe('user@example.com');
    expect(validateAndNormalizeEmail('bad-email').valid).toBe(false);
    expect(validateAndNormalizeEmail(`${'a'.repeat(250)}@b.co`).valid).toBe(false);

    expect(validatePassword('Short1!').valid).toBe(false);
    expect(validatePassword('lowercase1!').valid).toBe(false);
    expect(validatePassword('UPPERCASE1!').valid).toBe(false);
    expect(validatePassword('NoDigitsHere!').valid).toBe(false);
    expect(validatePassword('NoSpecial123').valid).toBe(false);
    expect(validatePassword('A1!a'.repeat(19)).valid).toBe(false);
    expect(validatePassword('StrongPass1!').valid).toBe(true);
  });

  it('rejects weak passwords and invalid emails on POST /api/auth/signup', async () => {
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

  it('requires authentication on /api/auth/me and rejects stale token_version or purpose claims', async () => {
    const app = createApp();
    const unauth = await request(app).get('/api/auth/me');
    expect(unauth.status).toBe(401);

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

  it('logs in verified user, revokes old tokens on password reset, and enforces single-use resetToken', async () => {
    const app = createApp();
    const userId = crypto.randomUUID();
    const email = `reset-${userId.slice(0, 8)}@example.com`;
    const oldPassword = 'OldPassword1!';
    const newPassword = 'NewPassword2@';

    dbStore.codelens_users.push({
      id: userId,
      email,
      password_hash: await bcrypt.hash(oldPassword, 4),
      is_verified: true,
      token_version: 0,
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email, password: oldPassword });
    expect(loginRes.status).toBe(200);
    const sessionJwt = loginRes.body.token;

    dbStore.codelens_otps.push({
      id: crypto.randomUUID(),
      email,
      otp: null,
      otp_hash: hashOtp('778899'),
      pending_password_hash: null,
      purpose: 'password_reset',
      attempts: 0,
      expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    });

    const verifyReset = await request(app)
      .post('/api/auth/verify-reset-otp')
      .send({ email, otp: '778899' });
    expect(verifyReset.status).toBe(200);
    const { resetToken } = verifyReset.body;

    const resetRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ resetToken, newPassword, confirmPassword: newPassword });
    expect(resetRes.status).toBe(200);

    // Old session JWT must now fail (token_version bumped)
    const meAfter = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${sessionJwt}`);
    expect(meAfter.status).toBe(401);

    // Reusing resetToken must fail
    const replay = await request(app)
      .post('/api/auth/reset-password')
      .send({ resetToken, newPassword, confirmPassword: newPassword });
    expect(replay.status).toBe(400);
  });

  it('revokes all active tokens via POST /api/auth/logout-all', async () => {
    const app = createApp();
    const userId = crypto.randomUUID();
    const email = `logout-${userId.slice(0, 8)}@example.com`;
    dbStore.codelens_users.push({
      id: userId,
      email,
      password_hash: 'hash',
      is_verified: true,
      token_version: 0,
    });

    const jwtToken = signUserToken({ id: userId, email, token_version: 0 });
    const logoutAllRes = await request(app)
      .post('/api/auth/logout-all')
      .set('Authorization', `Bearer ${jwtToken}`);
    expect(logoutAllRes.status).toBe(200);

    const meAfter = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${jwtToken}`);
    expect(meAfter.status).toBe(401);
  });

  it('does not overwrite an unverified user password_hash on signup and returns 502 if Brevo config missing', async () => {
    const app = createApp();
    const email = 'victim-unverified@example.com';
    const originalHash = await bcrypt.hash('VictimOriginal1!', 4);
    dbStore.codelens_users.push({
      id: crypto.randomUUID(),
      email,
      password_hash: originalHash,
      is_verified: false,
      token_version: 0,
    });

    const prevKey = process.env.BREVO_API_KEY;
    const prevFrom = process.env.BREVO_FROM_EMAIL;
    process.env.BREVO_API_KEY = '';
    process.env.BREVO_FROM_EMAIL = '';

    try {
      const signupRes = await request(app)
        .post('/api/auth/signup')
        .send({ email, password: 'AttackerPassword2!' });
      expect(signupRes.status).toBe(502);
      expect(signupRes.body.otp).toBeUndefined();
      // Victim's existing user row password_hash must remain untouched
      expect(dbStore.codelens_users[0].password_hash).toBe(originalHash);
    } finally {
      process.env.BREVO_API_KEY = prevKey;
      process.env.BREVO_FROM_EMAIL = prevFrom;
    }
  });

  it('rejects unverified accounts (403) and wrong passwords (401) on login', async () => {
    const app = createApp();
    const unverifiedEmail = 'pending@example.com';
    const verifiedEmail = 'active@example.com';
    const hash = await bcrypt.hash('CorrectPass1!', 4);

    dbStore.codelens_users.push(
      { id: crypto.randomUUID(), email: unverifiedEmail, password_hash: hash, is_verified: false, token_version: 0 },
      { id: crypto.randomUUID(), email: verifiedEmail, password_hash: hash, is_verified: true, token_version: 0 }
    );

    const unvRes = await request(app)
      .post('/api/auth/login')
      .send({ email: unverifiedEmail, password: 'CorrectPass1!' });
    expect(unvRes.status).toBe(403);

    const wrongRes = await request(app)
      .post('/api/auth/login')
      .send({ email: verifiedEmail, password: 'WrongPassword9!' });
    expect(wrongRes.status).toBe(401);
  });
});
