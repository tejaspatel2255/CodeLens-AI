# Testing & Quality Gates Guide

CodeLens AI runs automated unit, integration, and end-to-end tests across `/server`, `/client`, and `/e2e`, plus linting, dependency audits, and secret scanning in CI (`.github/workflows/ci.yml`).

---

## Quick Run Commands

```bash
# Run all server and client unit/integration tests from root
npm test

# Run individual Vitest suites with V8 coverage
npm --prefix server run test:coverage
npm --prefix client run test:coverage

# Run zero-warning ESLint check on client
npm run lint

# Run Playwright E2E smoke tests (requires built client bundle in client/dist)
npm --prefix client run build
npm run test:e2e
```

---

## Test Suites & What Each Covers

### 1. Server Vitest + Supertest (`server/tests/` — 43 tests)
Uses a stateful in-memory Supabase mock (`server/tests/helpers/mockSupabase.js`) and mocked `fetch` so every security-critical path runs deterministically offline:
- **`auth.test.js`**: email/password policy (`passwordPolicy.js`), signup validation, `token_version` revocation after password reset and `POST /api/auth/logout-all`, purpose-claimed JWT rejection, and unverified account non-overwrite.
- **`otp.test.js`**: OTP expiry cleanup, 5-attempt lockout/deletion, `signup` vs. `password_reset` purpose mix-up rejection, and `pending_password_hash` verification.
- **`ratelimit.test.js`**: IP+email keying on `loginLimiter`, `signupIpLimiter` (5/hr) + `signupEmailLimiter` (3/hr), `resendForgotLimiter` (3/15m), `verifyOtpLimiter` (5/15m), `Retry-After` headers, and `userAiLimiter` skipping `5xx`.
- **`llm.test.js`**: truncation (`finish_reason=length`) token bump, `429` `Retry-After` backoff, Groq → OpenRouter fallback, dual outage sanitization, Zod schema validation/normalization, `<user_code>` delimiters, `convertCode` language allowlist, `looksLikeSourceCode` across 8 languages vs. 10 prose sentences, `/api/analyze` `413`/`422`, `/api/analyze/ask` history cap (6×2000), and review-off default/fallback.
- **`history-share.test.js`**: cursor pagination & limit caps, null-language fallback (`Plain Text`), lightweight list payload, private row `404` to non-owners, `Cache-Control: no-store` for private owner reads, never exposing `user_session`, `X-Session-Id` guest ownership, guest-to-user `/api/history/claim`, and DB insert retry failure reporting (`saved: false`).
- **`account.test.js`**: `DELETE /api/auth/account` password verification and cascade cleanup of user, OTPs, and analyses.
- **`cors-headers.test.js`**: `/health`, `/ready` (`200` vs `503`), `X-Request-Id` header/error propagation, strict `ALLOWED_ORIGINS` vs. `403`, `413` payload size limit, and `400` malformed JSON.
- **`purge.test.js`**: `004_retention_jobs.sql` security & cron definitions (`SECURITY DEFINER`, `search_path`, `REVOKE`), plus `purge-guest-data.mjs --dry-run` and delete modes.

### 2. Server Coverage Thresholds (`server/vitest.config.js`)
Thresholds are anchored just below the measured baseline on security-critical paths:
- Overall: `68%` lines, `78%` functions
- `middleware/**/*.js`: `75%` lines, `75%` functions
- `lib/**/*.js`: `65%` lines, `75%` functions
- `controllers/analyzeController.js`: `75%` lines
- `controllers/authController.js`: `60%` lines
- `controllers/historyController.js`: `70%` lines

### 3. Client Vitest + Testing Library (`client/src/` — 25 tests)
- `src/lib/escapeHtml.test.js`: HTML entity escaping against script/attribute XSS payloads.
- `src/lib/highlight.test.js`: selective `highlight.js/lib/core` highlighting & safe plain-text fallback.
- `src/lib/vercelConfig.test.js`: dynamic `connect-src` CSP generation from `VITE_API_URL` and optional `VITE_SENTRY_DSN`, rejecting non-HTTPS in production.
- `src/lib/phase6.test.js`: `safeStorage` `SecurityError` in-memory fallback, GitHub URL/branch/subpath parsing, `apiFetch` (`429` `retryAfter`, `401` handler, offline detection, `504` timeout).
- `src/components/components.test.jsx`: `ErrorBoundary` fallback, `ConfirmDialog` focus trap/`Escape`/focus restore, `ToastRegion` `aria-live="polite"`, `ReportExportMenu` escaped HTML & Markdown/Mermaid exports, and `Analyze` happy path + share confirmation + shared-link read-only/404 views.

### 4. Playwright E2E Smoke Suite (`e2e/smoke.spec.js` — 5 tests)
Runs headless against `vite preview` with mocked API routes:
- Sign-in keyboard navigation (`Tab`/`Enter`) and login error display
- Sign-up password constraint validation
- Guest analyze handling `422 NOT_CODE`, `429 Retry-After`, share/unshare toggles, and AI disclaimer
- Read-only `/analyze?id=...` shared view
- Zero console errors and zero `securitypolicyviolation` CSP events across `/`, `/analyze`, `/generate`, `/history`, `/auth`, `/privacy`, `/terms`

### 5. Manual Live-Smoke Scripts (`server/scripts/`)
The scripts `smoke-auth.mjs`, `test-phase2-auth.mjs`, `test-phase2-ratelimit.mjs`, `test-phase4-llm.mjs`, and `test-phase5-lifecycle.mjs` remain in `server/scripts/` for optional manual live-server + Supabase verification (not executed in CI).
