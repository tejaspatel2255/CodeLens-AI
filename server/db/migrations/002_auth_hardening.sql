-- Migration 002: Authentication and rate-limit hardening
-- Safe and idempotent: can be re-run without error.

-- 1. Add token_version to codelens_users for instant JWT revocation (logout-all, password reset)
ALTER TABLE IF EXISTS public.codelens_users
  ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;

-- 2. Harden codelens_otps: store HMAC-SHA256 hash instead of plaintext OTP, and stage pending_password_hash
ALTER TABLE IF EXISTS public.codelens_otps
  ADD COLUMN IF NOT EXISTS otp_hash TEXT;

ALTER TABLE IF EXISTS public.codelens_otps
  ADD COLUMN IF NOT EXISTS pending_password_hash TEXT;

ALTER TABLE IF EXISTS public.codelens_otps
  ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;

ALTER TABLE IF EXISTS public.codelens_otps
  ADD COLUMN IF NOT EXISTS purpose VARCHAR(50) NOT NULL DEFAULT 'signup';

-- Allow legacy otp column to be null now that otp_hash is used exclusively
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
