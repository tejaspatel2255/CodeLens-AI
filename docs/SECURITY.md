# Security Architecture & Disclosure Policy

## 1. Threat Model & Trust Boundaries
- **Public Client (`client/`)**: Untrusted browser environment. Ships no Supabase service keys or AI provider keys.
- **Backend API (`server/`)**: Trusted boundary enforcing authentication, rate limiting, input budgets, prompt-injection delimiters, and schema validation.
- **Database (Supabase Postgres)**: Row Level Security (`ENABLE` + `FORCE`) with zero `anon`/`authenticated` policies and all privileges revoked; accessed solely by the server via `SUPABASE_SERVICE_ROLE_KEY`.

## 2. Implemented Protections
- **Authentication & Sessions**: `bcrypt` (cost 12, <=72 bytes), 24h JWTs with `token_version` checked against Postgres on protected routes and `/me`, `POST /api/auth/logout-all` + password-reset revocation, and constant-time dummy `bcrypt.compare` on unknown-email login attempts.
- **OTP Hardening**: `crypto.randomInt` 6-digit codes stored as HMAC-SHA256 hashes, verified via `crypto.timingSafeEqual`, 10-minute expiry, 5-attempt cap, and purpose separation (`signup` vs `reset`).
- **Rate Limiting**: Per-route limiters (`login`, `signup`, `resend/forgot`, `verify-otp`, `reset-password`, IP/user AI limits) backed by Upstash Redis (`rediss://` TLS) with automatic in-memory fallback.
- **XSS, CORS & Headers**: Escaped HTML report export (`escapeHtml`) rendered inside a sandboxed iframe with an embedded `default-src 'none'` CSP meta tag; exact `ALLOWED_ORIGINS` CORS allowlist; build-time generated `vercel.json` CSP and `helmet` API headers.
- **AI Safety**: `<user_code>` untrusted-data delimiters, code heuristic (`422 NOT_CODE`), input character budgets (`413`), request deadline budgets with OpenRouter fallback, and Zod output normalization.
- **Privacy in Logs**: Pino redaction of auth headers, cookies, `X-Session-Id`, passwords, tokens, OTPs, and UUID path redaction in access logs.

## 3. Known Accepted Risks & Trade-Offs
- **JWT in `localStorage`**: Required for cross-origin SPA-to-API Bearer auth on separate `vercel.app` and `onrender.com` domains; mitigated by strict CSP (`script-src 'self'`), output escaping, and 24h token expiry with `token_version` revocation.
- **Signup / Resend Enumeration Trade-Off**: `POST /api/auth/signup` and `POST /api/auth/resend-otp` return explicit messages when an email is already verified so the UI can route users directly to Sign In rather than leaving them waiting for an OTP. Mitigated by per-IP and per-email rate limits.
- **Deprecated Route**: `GET /api/history/:sessionId` remains active for one release for backward compatibility; clients now use `GET /api/history` with `X-Session-Id` / Bearer auth.
- **Free-Tier Limits**: Render free instances sleep after inactivity (mitigated by keep-alive pings and a 60s cold-start client wake banner) and Groq/Upstash free tiers have daily/monthly quotas.

## 4. Reporting a Vulnerability
Please see `/.well-known/security.txt` on the canonical frontend URL for the current security contact email. Do not open public GitHub issues for sensitive security vulnerabilities.
