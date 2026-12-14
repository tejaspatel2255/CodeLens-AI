import assert from 'node:assert/strict';
import express from 'express';
import {
  loginLimiter,
  signupIpLimiter,
  signupEmailLimiter,
  resendForgotLimiter,
  verifyOtpLimiter,
} from '../middleware/rateLimiters.js';

const app = express();
app.use(express.json());
app.post('/login', loginLimiter, (_req, res) => res.status(200).json({ ok: true }));
app.post('/signup', signupIpLimiter, signupEmailLimiter, (_req, res) => res.status(200).json({ ok: true }));
app.post('/resend', resendForgotLimiter, (_req, res) => res.status(200).json({ ok: true }));
app.post('/verify', verifyOtpLimiter, (_req, res) => res.status(200).json({ ok: true }));

const server = app.listen(0);
await new Promise((resolve) => server.once('listening', resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

try {
  // 1. Login: 10 per 15 min per IP + email; two different emails on one IP are independent
  for (let i = 1; i <= 10; i++) {
    const r = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'Alice@Example.com' }),
    });
    assert.equal(r.status, 200, `Login alice #${i} should pass`);
  }
  const alice11 = await fetch(`${base}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alice@example.com' }),
  });
  assert.equal(alice11.status, 429, 'Login alice #11 should be rate-limited');
  assert.ok(alice11.headers.get('retry-after'), '429 must include Retry-After header');
  const aliceBody = await alice11.json();
  assert.match(aliceBody.error, /wait/i, '429 message must include wait time');

  for (let i = 1; i <= 10; i++) {
    const r = await fetch(`${base}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bob@example.com' }),
    });
    assert.equal(r.status, 200, `Login bob #${i} on same IP should pass independently`);
  }
  console.log('PASS 1: loginLimiter (10/15m keyed by ip+email, Retry-After present)');

  // 2. Signup: 3 per hour per email, 5 per hour per IP
  for (let i = 1; i <= 3; i++) {
    const r = await fetch(`${base}/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 's1@example.com' }),
    });
    assert.equal(r.status, 200);
  }
  const s1Fourth = await fetch(`${base}/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 's1@example.com' }),
  });
  assert.equal(s1Fourth.status, 429, '4th signup for same email within 1h should be 429');

  // 1 more signup for different email hits IP limit of 5/hr on the 6th total request from same IP
  const s2Res = await fetch(`${base}/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 's2@example.com' }),
  });
  assert.equal(s2Res.status, 200, '5th signup from same IP should pass');

  const ipSixth = await fetch(`${base}/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 's3@example.com' }),
  });
  assert.equal(ipSixth.status, 429, '6th signup from same IP within 1h should be 429');
  console.log('PASS 2: signupIpLimiter (5/hr) and signupEmailLimiter (3/hr)');

  // 3. Resend/Forgot: 3 per 15 min per email
  for (let i = 1; i <= 3; i++) {
    const r = await fetch(`${base}/resend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'r1@example.com' }),
    });
    assert.equal(r.status, 200);
  }
  const r4 = await fetch(`${base}/resend`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'r1@example.com' }),
  });
  assert.equal(r4.status, 429, '4th resend for same email should be 429');
  console.log('PASS 3: resendForgotLimiter (3/15m per email)');

  // 4. Verify OTP: 5 per 15 min per email
  for (let i = 1; i <= 5; i++) {
    const r = await fetch(`${base}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'v1@example.com' }),
    });
    assert.equal(r.status, 200);
  }
  const v6 = await fetch(`${base}/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'v1@example.com' }),
  });
  assert.equal(v6.status, 429, '6th verify attempt for same email should be 429');
  console.log('PASS 4: verifyOtpLimiter (5/15m per email)');

  console.log('\nAll Phase 2 rate-limiter tests passed!');
} finally {
  server.close();
}
