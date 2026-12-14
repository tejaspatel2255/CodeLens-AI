-- Migration 003: Persist full analysis details (complexity, test_cases, audit_scorecard)
-- Safe and idempotent: can be re-run without error.

ALTER TABLE IF EXISTS public.code_analyses
  ADD COLUMN IF NOT EXISTS complexity JSONB;

ALTER TABLE IF EXISTS public.code_analyses
  ADD COLUMN IF NOT EXISTS test_cases JSONB;

ALTER TABLE IF EXISTS public.code_analyses
  ADD COLUMN IF NOT EXISTS audit_scorecard JSONB;
