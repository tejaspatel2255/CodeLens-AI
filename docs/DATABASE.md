# Database & Migration Guide

CodeLens AI uses **Supabase PostgreSQL** accessed strictly from the Express server using `SUPABASE_SERVICE_ROLE_KEY`. Row Level Security (RLS) is enabled and forced on all tables with zero `anon`/`authenticated` policies so no table is directly readable or writable via the public anon key.

## Fresh Setup vs. Existing Database

- **Fresh Project**: Run `server/db/schema.sql` once in the Supabase SQL Editor. It already includes RLS lockdown, `token_version`, hashed OTP columns, all JSONB analysis columns, and `pg_cron` retention jobs.
- **Existing Project Upgrade**: Run the four numbered migrations below **strictly in order** in **Supabase Dashboard -> SQL Editor**.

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

4. **`server/db/migrations/004_retention_jobs.sql`**
   - Requires `pg_cron` extension enabled in **Supabase -> Database -> Extensions**.
   - Creates `SECURITY DEFINER` retention functions `public.purge_guest_analyses` (30-day guest retention, including guest-shared links) and `public.purge_expired_otps` (1-day expired OTP cleanup), revoking `EXECUTE` from `PUBLIC`, `anon`, and `authenticated`.
   - Schedules `purge-guest-analyses` (`0 3 * * *`) and `purge-expired-otps` (`0 * * * *`).

## Dashboard Verification Check

After running migrations:
1. Open **Supabase -> Table Editor** (or **Authentication -> Policies**).
2. Confirm `codelens_users`, `codelens_otps`, and `code_analyses` each show **RLS enabled** with **0 policies**.
3. Confirm `code_analyses` has `complexity`, `test_cases`, and `audit_scorecard` columns.

## Scheduled Guest & OTP Retention (`pg_cron`)

Retention runs inside Supabase Postgres via **`pg_cron`** (configured by `004_retention_jobs.sql`). Enable `pg_cron` under **Database -> Extensions** before running migration `004`.

Verify the scheduled jobs and recent runs in Supabase SQL Editor:
```sql
SELECT * FROM cron.job;
SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 10;
```

As a manual fallback only, run:
```bash
node server/scripts/purge-guest-data.mjs --dry-run   # preview counts without deleting
node server/scripts/purge-guest-data.mjs             # perform cleanup
```
