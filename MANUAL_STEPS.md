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
