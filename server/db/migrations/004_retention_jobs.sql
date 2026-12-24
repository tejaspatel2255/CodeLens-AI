-- Migration 004: Scheduled data retention via Supabase pg_cron
-- Safe and idempotent: can be re-run without duplicating jobs or dropping user data.
-- Note: On hosted Supabase, if the SQL Editor role lacks privilege for CREATE EXTENSION,
-- enable "pg_cron" first in Supabase Dashboard -> Database -> Extensions, then re-run this file.
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Guest row definition:
-- Any public.code_analyses row whose user_session (TEXT) does not match any
-- public.codelens_users.id::text is an unclaimed guest row.
-- Rows publicly shared by a guest (is_public = true) ARE ALSO deleted after 30 days
-- (their shared links stop working after 30 days). Registered users' rows are never purged here.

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

-- Unschedule existing jobs cleanly so re-running never creates duplicate schedules
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'purge-guest-analyses') THEN
    PERFORM cron.unschedule('purge-guest-analyses');
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'purge-expired-otps') THEN
    PERFORM cron.unschedule('purge-expired-otps');
  END IF;
END $$;

-- Daily at 03:00 UTC: purge guest analyses (including guest-shared links) older than 30 days
SELECT cron.schedule(
  'purge-guest-analyses',
  '0 3 * * *',
  $$SELECT public.purge_guest_analyses();$$
);

-- Hourly: purge verification/reset OTP rows expired for more than 1 day
SELECT cron.schedule(
  'purge-expired-otps',
  '0 * * * *',
  $$SELECT public.purge_expired_otps();$$
);

-- Verification queries (run manually after applying migration 004):
-- SELECT * FROM cron.job;
-- SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 10;
