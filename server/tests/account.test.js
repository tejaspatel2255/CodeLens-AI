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

const TEST_SECRET = process.env.JWT_SECRET;

describe('Account Deletion Lifecycle', () => {
  beforeEach(() => {
    resetDbStore();
  });

  it('requires right password and removes user, OTPs, and analyses without affecting other users', async () => {
    const app = createApp();
    const userId = crypto.randomUUID();
    const otherId = crypto.randomUUID();
    const email = 'delete-me@example.com';
    const password = 'DeletePass1!';

    dbStore.codelens_users.push(
      {
        id: userId,
        email,
        password_hash: await bcrypt.hash(password, 4),
        is_verified: true,
        token_version: 0,
      },
      {
        id: otherId,
        email: 'keep-me@example.com',
        password_hash: 'hash',
        is_verified: true,
        token_version: 0,
      }
    );

    dbStore.codelens_otps.push(
      { id: crypto.randomUUID(), email, otp_hash: 'h1', expires_at: new Date().toISOString() },
      { id: crypto.randomUUID(), email: 'keep-me@example.com', otp_hash: 'h2', expires_at: new Date().toISOString() }
    );

    dbStore.code_analyses.push(
      { id: crypto.randomUUID(), user_session: userId, original_code: 'a', is_public: false },
      { id: crypto.randomUUID(), user_session: otherId, original_code: 'b', is_public: false }
    );

    const token = jwt.sign({ id: userId, email, token_version: 0 }, TEST_SECRET, { expiresIn: '24h' });

    const wrongPw = await request(app)
      .delete('/api/auth/account')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: 'WrongPassword1!' });
    expect(wrongPw.status).toBe(401);
    expect(dbStore.codelens_users).toHaveLength(2);

    const okDel = await request(app)
      .delete('/api/auth/account')
      .set('Authorization', `Bearer ${token}`)
      .send({ password });
    expect(okDel.status).toBe(200);

    expect(dbStore.codelens_users.map((u) => u.id)).toEqual([otherId]);
    expect(dbStore.codelens_otps.map((o) => o.email)).toEqual(['keep-me@example.com']);
    expect(dbStore.code_analyses.map((a) => a.user_session)).toEqual([otherId]);
  });
});
