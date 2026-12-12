-- Migration 001: Enable Row Level Security (RLS) and revoke public/anon/authenticated access
-- Safe and idempotent: can be re-run without error.
-- The Express backend connects with SUPABASE_SERVICE_ROLE_KEY, which bypasses RLS.

-- 1. Enable and force Row Level Security on all application tables
ALTER TABLE IF EXISTS public.codelens_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.codelens_users FORCE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.codelens_otps ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.codelens_otps FORCE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.code_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.code_analyses FORCE ROW LEVEL SECURITY;

-- 2. Revoke all table privileges from anon and authenticated roles (deny-all with 0 policies)
REVOKE ALL ON TABLE public.codelens_users FROM anon, authenticated;
REVOKE ALL ON TABLE public.codelens_otps FROM anon, authenticated;
REVOKE ALL ON TABLE public.code_analyses FROM anon, authenticated;

-- 3. Add composite index for fast user history lookups ordered by newest first
CREATE INDEX IF NOT EXISTS idx_code_analyses_user_session_created_at
  ON public.code_analyses (user_session, created_at DESC);
