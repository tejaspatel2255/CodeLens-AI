import crypto from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { setupTestEnv } from './helpers/testEnv.js';

setupTestEnv();

const {
  loginLimiter,
  signupIpLimiter,
  signupEmailLimiter,
  resendForgotLimiter,
  verifyOtpLimiter,
  userAiLimiter,
} = await import('../middleware/rateLimiters.js');

describe('Route-Specific Rate Limiters', () => {
  it('keys loginLimiter by IP + normalized email so two emails on one IP are independent', async () => {
    const app = express();
    app.use(express.json());
    app.post('/login', loginLimiter, (_req, res) => res.status(200).json({ ok: true }));

    const runId = crypto.randomUUID().slice(0, 6);
    const alice = `alice-${runId}@example.com`;
    const bob = `bob-${runId}@example.com`;

    for (let i = 0; i < 10; i++) {
      const r = await request(app).post('/login').send({ email: alice.toUpperCase() });
      expect(r.status).toBe(200);
    }

    const alice11 = await request(app).post('/login').send({ email: alice });
    expect(alice11.status).toBe(429);
    expect(alice11.headers['retry-after']).toBeTruthy();
    expect(alice11.body.error).toMatch(/wait/i);

    const bob1 = await request(app).post('/login').send({ email: bob });
    expect(bob1.status).toBe(200);
  });

  it('enforces signupIpLimiter (5/hr) and signupEmailLimiter (3/hr)', async () => {
    const app = express();
    app.use(express.json());
    app.post('/signup', signupIpLimiter, signupEmailLimiter, (_req, res) => res.status(200).json({ ok: true }));

    const runId = crypto.randomUUID().slice(0, 6);
    const email1 = `s1-${runId}@example.com`;
    const email2 = `s2-${runId}@example.com`;
    const email3 = `s3-${runId}@example.com`;

    for (let i = 0; i < 3; i++) {
      expect((await request(app).post('/signup').send({ email: email1 })).status).toBe(200);
    }
    // 4th attempt hits email limiter (3/hr) while still counting as 4th IP attempt
    expect((await request(app).post('/signup').send({ email: email1 })).status).toBe(429);

    // 5th total IP attempt succeeds for a different email, 6th hits IP cap (5/hr)
    expect((await request(app).post('/signup').send({ email: email2 })).status).toBe(200);
    expect((await request(app).post('/signup').send({ email: email3 })).status).toBe(429);
  });

  it('enforces resendForgotLimiter (3/15m per email) and verifyOtpLimiter (5/15m per email)', async () => {
    const app = express();
    app.use(express.json());
    app.post('/resend', resendForgotLimiter, (_req, res) => res.status(200).json({ ok: true }));
    app.post('/verify', verifyOtpLimiter, (_req, res) => res.status(200).json({ ok: true }));

    const runId = crypto.randomUUID().slice(0, 6);
    const rEmail = `r-${runId}@example.com`;
    for (let i = 0; i < 3; i++) {
      expect((await request(app).post('/resend').send({ email: rEmail })).status).toBe(200);
    }
    expect((await request(app).post('/resend').send({ email: rEmail })).status).toBe(429);

    const vEmail = `v-${runId}@example.com`;
    for (let i = 0; i < 5; i++) {
      expect((await request(app).post('/verify').send({ email: vEmail })).status).toBe(200);
    }
    const vBlocked = await request(app).post('/verify').send({ email: vEmail });
    expect(vBlocked.status).toBe(429);
    expect(vBlocked.headers['retry-after']).toBeTruthy();
  });

  it('does not burn userAiLimiter quota on 5xx failed AI responses', async () => {
    const app = express();
    app.use(express.json());
    const userId = crypto.randomUUID();
    app.use((req, _res, next) => {
      req.user = { id: userId, email: 'quota@example.com' };
      next();
    });
    app.post('/ai-fail', userAiLimiter, (_req, res) => res.status(502).json({ error: 'Invalid AI output' }));
    app.post('/ai-ok', userAiLimiter, (_req, res) => res.status(200).json({ ok: true }));

    for (let i = 0; i < 42; i++) {
      expect((await request(app).post('/ai-fail').send({})).status).toBe(502);
    }
    expect((await request(app).post('/ai-ok').send({})).status).toBe(200);
  });
});
