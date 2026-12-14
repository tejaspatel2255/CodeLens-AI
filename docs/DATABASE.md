# Database & Migration Guide

CodeLens AI uses **Supabase PostgreSQL** accessed strictly from the Express server using `SUPABASE_SERVICE_ROLE_KEY`. Row Level Security (RLS) is enabled and forced on all tables with zero `anon`/`authenticated` policies so no table is directly readable or writable via the public anon key.

## Fresh Setup vs. Existing Database

- **Fresh Project**: Run `server/db/schema.sql` once in the Supabase SQL Editor. It already includes RLS lockdown, `token_version`, hashed OTP columns, and all JSONB analysis columns.
- **Existing Project Upgrade**: Run the three numbered migrations below **strictly in order** in **Supabase Dashboard -> SQL Editor**.

## Migration Run Order

1. **`server/db/migrations/001_enable_rls.sql`**
   - Enables and forces Row Level Security on `codelens_users`, `codelens_otps`, and `code_analyses`.
   - Revokes all privileges from `anon` and `authenticated` roles.
   - Adds descending composite index `idx_code_analyses_user_session_created_at` on `(user_session, created_at DESC)`.

2. **`server/db/migrations/002_auth_hardening.sql`**
   - Adds `token_version` (`INTEGER DEFAULT 0`) to `codelens_users` for session/JWT revocation.
   - Adds `otp_hash`, `pending_password_hash`, `purpose`, and `attempts` to `codelens_otps` and drops `NOT NULL` from legacy `otp`.

3. **`server/db/migrations/003_history.sql`**
   - Adds `complexity`, `test_cases`, and `audit_scorecard` JSONB columns to `code_analyses` so shared links and saved history match live analyses.

## Dashboard Verification Check

After running migrations:
1. Open **Supabase -> Table Editor** (or **Authentication -> Policies**).
2. Confirm `codelens_users`, `codelens_otps`, and `code_analyses` each show **RLS enabled** with **0 policies**.
3. Confirm `code_analyses` has `complexity`, `test_cases`, and `audit_scorecard` columns.

## Scheduled Guest Cleanup (30-Day Retention)

Unclaimed guest analyses older than 30 days should be purged daily via either:
- **Render Cron Job** defined in `render.yaml` (`node scripts/purge-guest-data.mjs`), or
- **Supabase `pg_cron`** (exact SQL snippet in `MANUAL_STEPS.md`).
