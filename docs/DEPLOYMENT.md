# Deployment & Rollback Runbook

CodeLens AI is split across three managed services:
- **Database**: Supabase PostgreSQL (EU/US managed)
- **Backend API**: Render Web Service (`server/`, deployed via `render.yaml` or Docker)
- **Frontend SPA**: Vercel Static Hosting (`client/`, configured via `client/vercel.json`)

Canonical production URL (set via `VITE_CANONICAL_URL`): `https://code-lens-ai-gray.vercel.app`

---

## 1. Required Environment Variables by Service

### Render (Backend API — `server/`)
| Variable | Required | Notes |
| --- | --- | --- |
| `NODE_ENV` | Yes | `production` |
| `PORT` | Yes | `5000` (or Render default) |
| `JWT_SECRET` | Yes | >= 16 char random hex secret (`openssl rand -hex 32`) |
| `SUPABASE_URL` | Yes | Project REST URL (`https://<ref>.supabase.co`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-only secret key (bypasses RLS safely) |
| `GROQ_API_KEY` | Conditional* | Primary AI key (*at least one of `GROQ_API_KEY` or `OPENROUTER_API_KEY` required) |
| `OPENROUTER_API_KEY` | Optional | Enables automatic failover on Groq 429/5xx/timeout/invalid output |
| `GROQ_GENERATE_REVIEW` | Optional | Default `false`; set `true` to enable second review pass on `/api/generate` |
| `BREVO_API_KEY` | Recommended | Required for signup & password-reset OTP email delivery |
| `BREVO_FROM_EMAIL` | Recommended | Verified Brevo sender email address |
| `OTP_PEPPER` | Optional | Separate HMAC key for OTP hashes (falls back to `JWT_SECRET`) |
| `ALLOWED_ORIGINS` | Yes | `https://code-lens-ai-gray.vercel.app` (dev adds `http://localhost:5173,http://127.0.0.1:5173`) |
| `APP_URL` | Optional | `https://code-lens-ai-gray.vercel.app` (OpenRouter `HTTP-Referer`; falls back to first `ALLOWED_ORIGINS`) |
| `ALLOW_VERCEL_PREVIEWS` | Optional | `false` by default; `true` allows previews matching `VERCEL_PROJECT_PREFIX` |
| `VERCEL_PROJECT_PREFIX` | Optional | Prefix required when `ALLOW_VERCEL_PREVIEWS=true` |
| `REDIS_URL` | Optional | Enables persistent distributed rate limiting across restarts |
| `SENTRY_DSN` | Optional | Server error reporting (disabled when unset) |
| `LOG_LEVEL` | Optional | Default `info` (`fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`) |
| `AI_USER_RATE_LIMIT_MAX` | Optional | Default `40` authenticated AI requests per hour |

### Vercel (Frontend SPA — `client/`)
| Variable | Required | Production Value / Notes |
| --- | --- | --- |
| `VITE_API_URL` | Yes | `https://codelens-ai-n7t1.onrender.com` (build aborts if missing or non-HTTPS in prod) |
| `VITE_CANONICAL_URL` | Yes | `https://code-lens-ai-gray.vercel.app` |
| `VITE_CONTACT_EMAIL` | Yes | `tejaspatel220505@gmail.com` (build aborts if missing or `example.com`) |
| `VITE_LEGAL_REVIEWED` | Optional | `false` (set to `true` after legal review to hide draft banners) |
| `VITE_SENTRY_DSN` | Optional | `<vercel-client-sentry-dsn>` (auto-added to CSP `connect-src` when set) |

### GitHub Actions (CI)
| Variable | Required | Value |
| --- | --- | --- |
| `VITE_API_URL` | Yes | `https://codelens-ai-n7t1.onrender.com` |
| `VITE_CANONICAL_URL` | Yes | `https://code-lens-ai-gray.vercel.app` |
| `VITE_CONTACT_EMAIL` | Yes | Non-`example.com` build check address (e.g. `ci-build@codelens-ai.org`) |

---

## 2. Deployment Order

Always deploy **Database -> Backend -> Frontend**:
1. **Supabase**: Enable `pg_cron` under **Database -> Extensions** and run pending SQL migrations in `docs/DATABASE.md` order (`001` -> `002` -> `003` -> `004`). Confirm `SELECT * FROM cron.job;` lists `purge-guest-analyses` and `purge-expired-otps`. *(Retention runs inside Supabase `pg_cron`; no Render cron job is required.)*
2. **Render (Backend)**: Push changes or click **Deploy**, set health check path to `/ready`, wait until `/ready` returns `200 READY` (`{ "status": "READY", "checks": { "ai": "ok", "database": "ok" } }`).
3. **Vercel (Frontend)**: Ensure `VITE_API_URL` matches the Render backend URL, run production deploy (`npm ci` + `vite build`).
4. **Post-Deploy Smoke Check**: Open `/`, `/analyze`, `/generate`, `/history`, `/auth`, `/privacy`, and `/terms`; confirm `GET <backend>/health` and `GET <backend>/ready` return `200`, and check browser DevTools Console for zero CSP violations.

---

## 3. Rollback Plan

1. **Frontend rollback (fastest, < 1 min)**: In **Vercel -> Deployments**, promote the previous working production deployment (`Promote to Production`).
2. **Backend rollback (< 2 min)**: In **Render -> Deploys**, click **Rollback** on the last healthy deploy, or `git revert <commit>` and push to `main`.
3. **Database safety**: Migrations `001` through `003` are additive (`ADD COLUMN IF NOT EXISTS`, `ENABLE ROW LEVEL SECURITY`, index creation) and remain backward-compatible with earlier application commits. Do not drop columns during a hotfix rollback; revert app code first.
