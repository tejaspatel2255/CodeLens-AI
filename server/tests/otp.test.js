import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setupTestEnv } from './helpers/testEnv.js';
import { dbStore, resetDbStore, createMockSupabaseClient } from './helpers/mockSupabase.js';

setupTestEnv();

vi.mock('../lib/supabase.js', () => ({
  supabase: createMockSupabaseClient(),
}));

const { createApp } = await import('../app.js');

const TEST_PEPPER = process.env.OTP_PEPPER;

function hashOtp(otp) {
  return crypto.createHmac('sha256', TEST_PEPPER).update(String(otp)).digest('hex');
}

describe('OTP Verification & Security Rules', () => {
  beforeEach(() => {
    resetDbStore();
  });

  it('rejects expired OTP and deletes the stale record', async () => {
    const app = createApp();
    const email = `exp-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const hash = await bcrypt.hash('StrongPass1!', 4);

    dbStore.codelens_otps.push({
      id: crypto.randomUUID(),
      email,
      otp: null,
      otp_hash: hashOtp('123456'),
      pending_password_hash: hash,
      purpose: 'signup',
      attempts: 0,
      expires_at: new Date(Date.now() - 60_000).toISOString(),
    });

    const res = await request(app)
      .post('/api/auth/verify-otp')
      .send({ email, token: '123456' });
    expect(res.status).toBe(400);
    expect(dbStore.codelens_otps).toHaveLength(0);
  });

  it('rejects purpose mix-up between signup and password_reset OTPs', async () => {
    const app = createApp();
    const emailA = `mix-a-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const emailB = `mix-b-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const hash = await bcrypt.hash('StrongPass1!', 4);

    dbStore.codelens_otps.push(
      {
        id: crypto.randomUUID(),
        email: emailA,
        otp_hash: hashOtp('123456'),
        pending_password_hash: hash,
        purpose: 'password_reset',
        attempts: 0,
        expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
      },
      {
        id: crypto.randomUUID(),
        email: emailB,
        otp_hash: hashOtp('654321'),
        pending_password_hash: hash,
        purpose: 'signup',
        attempts: 0,
        expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
      }
    );

    const signupMixup = await request(app)
      .post('/api/auth/verify-otp')
      .send({ email: emailA, token: '123456' });
    expect(signupMixup.status).toBe(400);

    const resetMixup = await request(app)
      .post('/api/auth/verify-reset-otp')
      .send({ email: emailB, otp: '654321' });
    expect(resetMixup.status).toBe(400);
  });

  it('counts failed attempts and deletes OTP row on the 5th failure', async () => {
    const app = createApp();
    const email = `lock-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const hash = await bcrypt.hash('StrongPass1!', 4);

    dbStore.codelens_otps.push({
      id: crypto.randomUUID(),
      email,
      otp_hash: hashOtp('654321'),
      pending_password_hash: hash,
      purpose: 'signup',
      attempts: 0,
      expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    });

    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post('/api/auth/verify-otp')
        .send({ email, token: '000000' });
      expect(res.status).toBe(400);
    }

    expect(dbStore.codelens_otps).toHaveLength(0);
  });

  it('creates verified user from pending_password_hash and deletes OTP on success', async () => {
    const app = createApp();
    const email = `ok-${crypto.randomUUID().slice(0, 8)}@example.com`;
    const hash = await bcrypt.hash('StrongPass1!', 4);

    dbStore.codelens_otps.push({
      id: crypto.randomUUID(),
      email,
      otp_hash: hashOtp('246810'),
      pending_password_hash: hash,
      purpose: 'signup',
      attempts: 0,
      expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    });

    const res = await request(app)
      .post('/api/auth/verify-otp')
      .send({ email, token: '246810' });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(dbStore.codelens_otps).toHaveLength(0);
    expect(dbStore.codelens_users.some((u) => u.email === email && u.is_verified)).toBe(true);
  });
});
