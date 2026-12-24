# CodeLens AI

CodeLens AI is a full-stack developer workspace for step-by-step code explanation, bug detection, multi-language conversion, constraint-driven code generation, and shareable execution traces.

- **Canonical Live URL**: Configured via `VITE_CANONICAL_URL` (primary deployment: `https://code-lens-ai-gray.vercel.app`)
- **Disclaimer**: AI outputs can be wrong or incomplete — always review and test code before running or deploying it.

---

## Architecture Overview

```text
+--------------------------+        HTTPS + CORS         +--------------------------------+
|  React 19 + Vite SPA     | --------------------------> |  Express 4 REST API (Node >=20)|
|  (client/ on Vercel)     |  Bearer JWT / X-Session-Id  |  (server/ on Render)           |
|  - Strict CSP headers    | <-------------------------- |  - Zod env & payload validation|
|  - Lazy routes + chunks  |     JSON + X-Request-Id     |  - Pino structured logging     |
+--------------------------+                             +---------------+----------------+
                                                                         |
                                      +----------------------------------+----------------------------------+
                                      |                                  |                                  |
                                      v                                  v                                  v
                         +-------------------------+        +-------------------------+        +-------------------------+
                         |  Supabase PostgreSQL    |        |  Groq Chat Completions  |        |  Brevo Transactional    |
                         |  (Service Role Server   |        |  + Optional OpenRouter  |        |  REST Email API         |
                         |   Access, Strict RLS)   |        |    Fallback             |        |  (6-digit Email OTP)    |
                         +-------------------------+        +-------------------------+        +-------------------------+
```

---

## Tech Stack

- **Frontend (`client/`)**: React `19.0`, Vite `6.0`, Tailwind CSS `3.4`, React Router `7.18`, Framer Motion `11.18`, Highlight.js `11.9`, JSZip `3.10`, Lucide React `1.16`, optional `@sentry/browser`.
- **Backend (`server/`)**: Node.js `>=20` (ESM), Express `4.19`, `@supabase/supabase-js` `2.43`, Zod `4.6`, Pino `10.4`, Helmet `8.3`, Compression `1.8`, `express-rate-limit` `8.6` (with optional `rate-limit-redis`), `bcryptjs` `3.0` (cost 12), `jsonwebtoken` `9.0`, optional `@sentry/node`.
- **AI Providers**: Groq API primary inference with optional automatic fallback to OpenRouter **only when `OPENROUTER_API_KEY` is configured** (triggered on 429, 5xx, timeout, truncation, or schema validation failure within a bounded per-request deadline).
- **Email Delivery**: Brevo HTTP REST API (`https://api.brevo.com/v3/smtp/email`) for signup verification and password-reset OTPs.

---

## Security Controls Implemented

- **Database Lockdown (PostgreSQL RLS)**: `ENABLE` and `FORCE ROW LEVEL SECURITY` on `codelens_users`, `codelens_otps`, and `code_analyses` with zero `anon`/`authenticated` policies and revoked table grants; all DB access runs server-side via `SUPABASE_SERVICE_ROLE_KEY`.
- **Server-Side Identity & IDOR Protection**: `/api/generate` and `/api/generate/convert` require valid `Bearer` JWTs; `/api/analyze` checks optional auth and rejects guest attempts to pass a registered user's UUID (`403`); private analyses return `404` to non-owners and `Cache-Control: no-store` to owners.
- **OTP & Session Hardening**: Cryptographic 6-digit OTPs (`crypto.randomInt`) stored as HMAC-SHA256 hashes, verified via `crypto.timingSafeEqual`, scoped by `purpose` (`signup` vs. `password_reset`), 10-minute expiration, 5-attempt lockout/deletion, 24-hour JWT expiry with database `token_version` checks, password-reset revocation, and `POST /api/auth/logout-all`.
- **Per-Route Rate Limiting**: Route-specific limits (`login` per IP+email, `signup` per IP & per email, `resend`/`forgot`/`verify-otp` per email, authenticated AI calls per user ID) with standard `Retry-After` headers and optional Redis backing via `REDIS_URL`.
- **XSS, CORS & Security Headers**: HTML-escaped report generation (`escapeHtml.js`) opened via Blob/sandboxed iframe (no inline script tags), strict exact-origin CORS allowlist (no wildcard `*.vercel.app`), Helmet API headers, and Vercel `Content-Security-Policy` + framing/MIME headers.
- **Structured Logging & Redaction**: Pino logs attach `X-Request-Id` to responses and error JSON while redacting authorization headers, passwords, tokens, OTPs, and API keys.

---

## Local Development Setup

### Prerequisites
- **Node.js >= 20** and npm
- A Supabase project, Groq API key (and optional OpenRouter API key), and Brevo account (for OTP emails)

### 1. Install Dependencies cleanly
```bash
npm run install-all
```
(Runs `npm ci` at root, `server/`, and `client/`.)

### 2. Configure Environment Variables (Root `.env`)
All configuration lives in a **single `.env` file at the repository root** (see `.env.example` for every variable and default; server loads root `.env` without overriding platform environment variables, and Vite builds read `VITE_*` variables from `client/.env` or hosting env):

```bash
cp .env.example .env
```
Populate required values in `.env`: `JWT_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, `VITE_API_URL`, `VITE_CONTACT_EMAIL` (public contact email shown on `/privacy` and `/terms`; production builds reject missing/`example.com` values), `VITE_CANONICAL_URL`, and optionally `APP_URL`, `VITE_LEGAL_REVIEWED`, `OPENROUTER_API_KEY`, `BREVO_API_KEY`, `BREVO_FROM_EMAIL`, `REDIS_URL`, `SENTRY_DSN`, `VITE_SENTRY_DSN`.

### 3. Apply Database Schema
Run `server/db/schema.sql` (fresh setup) or migrations `001` through `003` in the Supabase SQL Editor. See [`docs/DATABASE.md`](docs/DATABASE.md) and [`MANUAL_STEPS.md`](MANUAL_STEPS.md).

### 4. Run Locally
```bash
npm run dev:server   # Starts Express API on http://localhost:5000
npm run dev:client   # Starts Vite dev server on http://localhost:5173
```
Health and readiness endpoints:
- `GET /health` — fast process liveness check (`200 OK`)
- `GET /ready` — verifies Supabase connectivity and AI key configuration (`200 READY` or `503 NOT_READY`)

---

## Running Tests, Lint & Build

```bash
npm run lint           # ESLint on client/
npm run test:server    # Vitest + Supertest integration & unit tests (server/tests/)
npm run test:client    # Vitest + Testing Library unit & component tests (client/src/)
npm run build          # Generates Vercel CSP, robots.txt, sitemap.xml and builds client (requires VITE_API_URL & VITE_CONTACT_EMAIL)
npx playwright test    # E2E browser smoke suite (e2e/smoke.spec.js)
```

---

## Deployment & Operations

- **Deployment Runbook & Rollback Plan**: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
- **Database Migration Guide**: [`docs/DATABASE.md`](docs/DATABASE.md)
- **Production Readiness Audit**: [`docs/PRODUCTION_READINESS.md`](docs/PRODUCTION_READINESS.md)
- **Manual Cloud Checklist**: [`MANUAL_STEPS.md`](MANUAL_STEPS.md)
- **Containers & PaaS Config**: `render.yaml`, `server/Dockerfile`, `docker-compose.yml`, `client/vercel.json`

## Known Limitations

- Rate limits fall back to in-memory counters per server instance when `REDIS_URL` is not configured.
- OpenRouter automatic failover is inactive unless `OPENROUTER_API_KEY` is provided.
- Render free-tier web services sleep after inactivity, which can cause ~50s cold-start latency unless upgraded.
- Unauthenticated GitHub repository imports in Project Scanner are subject to GitHub's public REST API rate limits (~60 requests/hour per client IP).
- `/privacy` and `/terms` pages are marked as drafts pending legal review by the service owner.
