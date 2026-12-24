-- Create custom users table
CREATE TABLE IF NOT EXISTS public.codelens_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    is_verified BOOLEAN DEFAULT FALSE,
    token_version INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Create OTPs table
CREATE TABLE IF NOT EXISTS public.codelens_otps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    otp VARCHAR(6),
    otp_hash TEXT NOT NULL,
    pending_password_hash TEXT,
    expires_at TIMESTAMPTZ NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    purpose VARCHAR(50) NOT NULL DEFAULT 'signup',
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Enable indexes for high-speed authentication lookups
CREATE INDEX IF NOT EXISTS idx_codelens_users_email ON public.codelens_users(email);
CREATE INDEX IF NOT EXISTS idx_codelens_otps_email ON public.codelens_otps(email);

-- Create code_analyses table
CREATE TABLE IF NOT EXISTS public.code_analyses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_session TEXT NOT NULL,
    language TEXT,
    original_code TEXT NOT NULL,
    summary TEXT,
    steps JSONB,
    bugs JSONB,
    optimizations JSONB,
    concepts JSONB,
    flow TEXT,
    complexity JSONB,
    test_cases JSONB,
    audit_scorecard JSONB,
    is_public BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Index user_session for efficient history queries
CREATE INDEX IF NOT EXISTS idx_code_analyses_user_session ON public.code_analyses(user_session);
CREATE INDEX IF NOT EXISTS idx_code_analyses_user_session_created_at
    ON public.code_analyses(user_session, created_at DESC);

-- Lockdown: enable and force Row Level Security with zero client policies
-- Backend uses SUPABASE_SERVICE_ROLE_KEY (bypasses RLS); anon/authenticated are denied all access.
ALTER TABLE public.codelens_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codelens_users FORCE ROW LEVEL SECURITY;

ALTER TABLE public.codelens_otps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codelens_otps FORCE ROW LEVEL SECURITY;

ALTER TABLE public.code_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.code_analyses FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.codelens_users FROM anon, authenticated;
REVOKE ALL ON TABLE public.codelens_otps FROM anon, authenticated;
REVOKE ALL ON TABLE public.code_analyses FROM anon, authenticated;


-- Scheduled retention via Supabase pg_cron (Migration 004)
CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.purge_guest_analyses(retention interval DEFAULT interval '30 days')
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  deleted_count integer;
BEGIN
  DELETE FROM public.code_analyses a
  WHERE a.created_at < now() - retention
    AND NOT EXISTS (
      SELECT 1
      FROM public.codelens_users u
      WHERE u.id::text = a.user_session
    );

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_guest_analyses(interval) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.purge_expired_otps()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  deleted_count integer;
BEGIN
  DELETE FROM public.codelens_otps
  WHERE expires_at < now() - interval '1 day';

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_otps() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'purge-guest-analyses') THEN
    PERFORM cron.unschedule('purge-guest-analyses');
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'purge-expired-otps') THEN
    PERFORM cron.unschedule('purge-expired-otps');
  END IF;
END $$;

SELECT cron.schedule(
  'purge-guest-analyses',
  '0 3 * * *',
  $$SELECT public.purge_guest_analyses();$$
);

SELECT cron.schedule(
  'purge-expired-otps',
  '0 * * * *',
  $$SELECT public.purge_expired_otps();$$
);
