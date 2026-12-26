# Manual Deployment & Setup Steps

## Phase 1 — Database Lockdown and Server-Side Identity

### 1. Run RLS Migration in Supabase SQL Editor
If your database already exists, run the migration script in order:
1. Open your **Supabase Dashboard** → **SQL Editor**.
2. Copy and run the contents of `server/db/migrations/001_enable_rls.sql`:

```sql
ALTER TABLE IF EXISTS public.codelens_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.codelens_users FORCE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.codelens_otps ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.codelens_otps FORCE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.code_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.code_analyses FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.codelens_users FROM anon, authenticated;
REVOKE ALL ON TABLE public.codelens_otps FROM anon, authenticated;
REVOKE ALL ON TABLE public.code_analyses FROM anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_code_analyses_user_session_created_at
  ON public.code_analyses (user_session, created_at DESC);
```

*(For a brand-new database, run `server/db/schema.sql` instead, which now includes these statements.)*

### 2. Verify in Supabase Dashboard
1. Go to **Supabase Dashboard** → **Table Editor** (or **Authentication** → **Policies**).
2. Confirm that **RLS enabled** is shown for:
   - `public.codelens_users` — **0 policies**
   - `public.codelens_otps` — **0 policies**
   - `public.code_analyses` — **0 policies**
3. Confirm your server `.env` uses the **service_role** key for `SUPABASE_SERVICE_ROLE_KEY` (not the `anon` public key), since RLS with 0 policies blocks `anon` and `authenticated` access completely.

### 3. Optional Environment Variable
In your root `.env` (or hosting provider environment settings), you can optionally configure the per-user AI rate limit (defaults to `40` requests per hour):

```env
AI_USER_RATE_LIMIT_MAX=40
```

---

## Phase 2 — Authentication and Rate-Limit Hardening

### 1. Run Auth Hardening Migration in Supabase SQL Editor
If your database already exists, run `server/db/migrations/002_auth_hardening.sql`:
1. Open **Supabase Dashboard** → **SQL Editor**.
2. Copy and run the full contents of `server/db/migrations/002_auth_hardening.sql`:

```sql
ALTER TABLE IF EXISTS public.codelens_users
  ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;

ALTER TABLE IF EXISTS public.codelens_otps
  ADD COLUMN IF NOT EXISTS otp_hash TEXT;

ALTER TABLE IF EXISTS public.codelens_otps
  ADD COLUMN IF NOT EXISTS pending_password_hash TEXT;

ALTER TABLE IF EXISTS public.codelens_otps
  ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;

ALTER TABLE IF EXISTS public.codelens_otps
  ADD COLUMN IF NOT EXISTS purpose VARCHAR(50) NOT NULL DEFAULT 'signup';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'codelens_otps'
      AND column_name = 'otp'
      AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE public.codelens_otps ALTER COLUMN otp DROP NOT NULL;
  END IF;
END $$;
```

*(For a brand-new database, `server/db/schema.sql` already includes these columns.)*

### 2. Optional Environment Variables (Render / Root `.env`)
- **`OTP_PEPPER`** *(Optional)*: A dedicated random secret for HMAC-SHA256 OTP hashing (if omitted, `JWT_SECRET` is used).
- **`REDIS_URL`** *(Recommended for multi-instance production)*: Redis connection string (e.g. `redis://...` or `rediss://...`) so rate limiters persist across server restarts and instances. Without `REDIS_URL`, an in-memory store is used and a startup warning is logged in production.
- Ensure `ALLOW_OTP_DEV_FALLBACK` is removed/unset in production.

---

## Phase 3 — Client XSS, CORS and Security Headers

### 1. Render Environment Variables (CORS)
1. Confirm `ALLOWED_ORIGINS` contains your exact production frontend URL(s) using `https://` (in `NODE_ENV=production`, non-`https://` origins such as `http://localhost:5173` are ignored by the server):
   ```env
   ALLOWED_ORIGINS=https://code-lens-ai-gray.vercel.app
   ```
2. *(Optional)* Only if you want Vercel preview deployments to access the API, set **both**:
   ```env
   ALLOW_VERCEL_PREVIEWS=true
   VERCEL_PROJECT_PREFIX=code-lens-ai
   ```
   *(All other `*.vercel.app` origins are now rejected with `403 { "error": "Origin not allowed" }`.)*

### 2. Vercel CSP Host Check
- `client/vercel.json` pins `connect-src` to `https://codelens-ai-n7t1.onrender.com` (matching your `VITE_API_URL`), `https://api.github.com`, and `https://raw.githubusercontent.com`. If your backend URL ever changes, update `connect-src` in `client/vercel.json` to match `VITE_API_URL`.

---

## Phase 4 — AI Pipeline Reliability & Validation

### 1. Optional AI Environment Variables (Render / Root `.env`)
- **`OPENROUTER_API_KEY`** / **`OPENROUTER_MODEL`**: Enables automatic fallback when Groq returns `429`, `5xx`, timeout, or invalid/truncated JSON (defaults to `meta-llama/llama-3.3-70b-instruct`).
- **`GROQ_GENERATE_REVIEW`**: Defaults to `false` (single-pass generation). Set to `true` only if you want the second code-review pass (note: if review fails, the validated draft is still returned with `reviewed: false`).
- **Input Budgets**: Optionally override `MAX_ANALYZE_CHARS` (`15000`), `MAX_ASK_CODE_CHARS` (`15000`), `MAX_ASK_QUESTION_CHARS` (`2000`), `MAX_CONVERT_CHARS` (`15000`), `MAX_GENERATE_CHARS` (`20000`). If you raise `MAX_ANALYZE_CHARS` on the server, also set `VITE_MAX_ANALYZE_CHARS` in `client/.env` / Vercel to match.

### 2. Host Request Timeout Note
- `/api/generate` enforces a **60-second** total request deadline (`GENERATION_TIMEOUT_MS = 60000`) and `/api/analyze` enforces **45 seconds**. Ensure your host proxy/platform timeout (e.g., Render / reverse proxy) is at least **60 seconds** so valid requests are not cut off mid-flight.

---

## Phase 5 — Sharing, History and Data Lifecycle

### 1. Run History Detail Migration in Supabase SQL Editor
Open **Supabase Dashboard → SQL Editor → New query**, paste the contents of `server/db/migrations/003_history.sql`, and click **Run**:

```sql
ALTER TABLE IF EXISTS public.code_analyses
  ADD COLUMN IF NOT EXISTS complexity JSONB;

ALTER TABLE IF EXISTS public.code_analyses
  ADD COLUMN IF NOT EXISTS test_cases JSONB;

ALTER TABLE IF EXISTS public.code_analyses
  ADD COLUMN IF NOT EXISTS audit_scorecard JSONB;
```

### 2. Schedule 30-Day Guest Data Purge
Choose **either** Supabase `pg_cron` or a Render Cron Job to delete guest `code_analyses` rows older than 30 days:

- **Option A — Render Cron Job**:
  - Command: `node server/scripts/purge-guest-data.mjs`
  - Schedule: `0 3 * * *` (daily at 03:00 UTC)
  - Environment variables: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.

- **Option B — Supabase `pg_cron`** (run in SQL Editor if `pg_cron` extension is enabled):
  ```sql
  SELECT cron.schedule(
    'purge-old-guest-analyses',
    '0 3 * * *',
    $$
    DELETE FROM public.code_analyses a
    WHERE a.created_at < now() - interval '30 days'
      AND NOT EXISTS (
        SELECT 1 FROM public.codelens_users u WHERE u.id::text = a.user_session
      );
    $$
  );
  ```





---

## Phase 7 — DevOps, Quality Gates, Documentation and Trust

### 1. Render Health Check Path
- In **Render Dashboard → Service → Settings → Health Check Path**, update the path from `/health` to `/ready` (or keep `/health` for liveness and monitor `/ready` externally) so Render verifies both Supabase connectivity and AI key availability before routing traffic.
- Confirm `NODE_ENV=production` is set in Render Environment (also baked into `server/package.json` `start` script).

### 2. Optional Observability & Legal Contact Env Vars
- **Render (Backend)**: optionally add `SENTRY_DSN` and `LOG_LEVEL` (`info` by default).
- **Vercel (Frontend)**: optionally add `VITE_SENTRY_DSN`, `VITE_CONTACT_EMAIL` (shown on `/privacy` and `/terms`), and `VITE_CANONICAL_URL` (`https://code-lens-ai-gray.vercel.app`).

### 3. Review Legal Drafts Before Launch
- Open `/privacy` and `/terms` after deploying and have legal counsel review the draft notices before removing the draft banner.

---

## Phase 8 — Canonical URL, Environment-Driven CSP & Contact Details

### 1. Required Vercel Environment Variables
In **Vercel → `code-lens-ai` → Settings → Environment Variables** (enable for **both Production and Preview**):
- `VITE_API_URL` = `https://codelens-ai-n7t1.onrender.com`
- `VITE_CANONICAL_URL` = `https://code-lens-ai-gray.vercel.app`
- `VITE_CONTACT_EMAIL` = `tejaspatel220505@gmail.com`
- *(Optional)* `VITE_LEGAL_REVIEWED` = `true` (only after you have reviewed `/privacy` and `/terms` and want to hide the draft notice)
- *(Optional)* `VITE_SENTRY_DSN` = your client Sentry DSN

### 2. Optional Render Environment Variable
- `APP_URL` = `https://code-lens-ai-gray.vercel.app` (sent as `HTTP-Referer` to OpenRouter; defaults to the first `ALLOWED_ORIGINS` entry).

---

## Phase 9 — Data Retention with Supabase `pg_cron`

### 1. Enable `pg_cron` and Run Migration `004` in Supabase
1. Open **Supabase Dashboard → Database → Extensions**, search for **`pg_cron`**, and enable it.
2. Open **Supabase Dashboard → SQL Editor → New query**, paste the full contents of `server/db/migrations/004_retention_jobs.sql`, and click **Run**.

### 2. Verify Scheduled Jobs & Runs
Run these two queries in **Supabase SQL Editor**:
```sql
SELECT * FROM cron.job;
SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 10;
```
Confirm `SELECT * FROM cron.job;` shows exactly two jobs: `purge-guest-analyses` (`0 3 * * *`) and `purge-expired-otps` (`0 * * * *`).

### 3. Manual Fallback Check (`--dry-run`)
To preview counts locally without deleting anything:
```bash
node server/scripts/purge-guest-data.mjs --dry-run
```

---

## Phase 12 — Production Infrastructure (Redis, Sentry, AI Fallback & Cold Starts)

### 1. Upstash Redis Setup (`REDIS_URL`)
1. Log in to **Upstash Console** → **Redis** → **Create Database** (pick a region close to your Render service, TLS enabled by default).
2. Copy the **Node.js / TLS Redis URL** (starts with `rediss://default:...@...upstash.io:6379`).
3. In **Render Dashboard → `codelens-ai-server` → Environment**, add or update:
   ```env
   REDIS_URL=rediss://default:<UPSTASH_PASSWORD>@<UPSTASH_HOST>:<PORT>
   ```
4. Redeploy and verify `GET https://codelens-ai-n7t1.onrender.com/ready` shows:
   - `"ratelimitStore": "redis"`

### 2. Sentry Setup (Node Backend + React Client)
1. In **Sentry** → **Projects** → **Create Project**:
   - Project 1: **Node.js** (or Express) for the backend → copy its DSN.
   - Project 2: **React** (or Browser JavaScript) for the frontend → copy its DSN.
2. In **Render Dashboard → `codelens-ai-server` → Environment**, set:
   ```env
   SENTRY_DSN=<your-node-sentry-dsn>
   ```
3. In **Vercel Dashboard → `code-lens-ai` → Settings → Environment Variables** (Production & Preview), set:
   ```env
   VITE_SENTRY_DSN=<your-browser-sentry-dsn>
   ```
4. Redeploy Vercel so the prebuild CSP script adds your Sentry ingest host to `connect-src`.
5. Optional server verification test (run locally with `SENTRY_DSN` in root `.env`):
   ```bash
   node server/scripts/sentry-test.mjs
   ```
   Confirm in Sentry Issues that the test event arrives with `email`, `code`, `password`, and `token` shown as `[REDACTED]`.

### 3. Live AI Fallback & 15k-Char Verification (Local Run)
With real `GROQ_API_KEY` and `OPENROUTER_API_KEY` in root `.env`, run:
```bash
node server/scripts/test-ai-fallback.mjs
```
This temporarily passes an invalid Groq key in memory to prove OpenRouter answers cleanly, then times a 15,000-character sample analysis and checks schema validation. Confirm `GET https://codelens-ai-n7t1.onrender.com/ready` shows `"ai": "groq+openrouter"`.

### 4. Render Cold-Start Keepalive Note
- `.github/workflows/keepalive.yml` pings `GET https://codelens-ai-n7t1.onrender.com/health` every 10 minutes. Note that this uses GitHub Actions runs (~4,320/month) and keeps the Render free instance awake (~750 free instance hours/month limit per Render account). If you prefer, disable the `Backend Keepalive` workflow in GitHub **Actions** and use a free **UptimeRobot** HTTP monitor on `/health` instead.
