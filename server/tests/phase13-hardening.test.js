import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { describe, it, expect, vi } from 'vitest';
import { setupTestEnv } from './helpers/testEnv.js';
import { createMockSupabaseClient } from './helpers/mockSupabase.js';

setupTestEnv();

const mockDb = createMockSupabaseClient();
vi.mock('../lib/supabase.js', () => ({ supabase: mockDb }));

const { createApp } = await import('../app.js');
const app = createApp();

describe('Phase 13 Hardening — Timing & Session-in-URL Removal', () => {
  it('runs bcrypt.compare on non-existent login emails to keep response timing consistent', async () => {
    const compareSpy = vi.spyOn(bcrypt, 'compare');
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'does-not-exist@example.com', password: 'SomePassword1!' });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid email or password credentials.');
    expect(compareSpy).toHaveBeenCalledTimes(1);
    compareSpy.mockRestore();
  });

  it('serves GET /api/history via X-Session-Id header without exposing sessionId in URL', async () => {
    const guestId = crypto.randomUUID();
    const res = await request(app).get('/api/history').set('X-Session-Id', guestId);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.items)).toBe(true);
  });
});
