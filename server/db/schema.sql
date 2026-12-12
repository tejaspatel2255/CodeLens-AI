-- Create custom users table
CREATE TABLE IF NOT EXISTS public.codelens_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    is_verified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Create OTPs table
CREATE TABLE IF NOT EXISTS public.codelens_otps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    otp VARCHAR(6) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Migration snippet for password reset OTP attempt tracking and purpose
ALTER TABLE public.codelens_otps ADD COLUMN IF NOT EXISTS attempts INTEGER DEFAULT 0;
ALTER TABLE public.codelens_otps ADD COLUMN IF NOT EXISTS purpose VARCHAR(50) DEFAULT 'signup';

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

