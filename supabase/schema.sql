-- ============================================================================
-- Quarry Cloud Workspaces Schema (Supabase PostgreSQL + RLS)
-- Run this in your Supabase SQL Editor to enable Google OAuth cloud saves
-- and public /s/[short_id] share links.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  short_id TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  schema_format TEXT NOT NULL DEFAULT 'sql',
  schema_code TEXT NOT NULL,
  base_scale INTEGER NOT NULL DEFAULT 1000000,
  workload TEXT NOT NULL DEFAULT 'balanced',
  applied_fixes JSONB NOT NULL DEFAULT '[]'::jsonb,
  health_score INTEGER NOT NULL DEFAULT 0,
  is_public BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes (practicing what Quarry preaches)
CREATE UNIQUE INDEX IF NOT EXISTS idx_workspaces_short_id
  ON public.workspaces (short_id);

CREATE INDEX IF NOT EXISTS idx_workspaces_user_updated
  ON public.workspaces (user_id, updated_at DESC);

-- Automatic updated_at timestamp trigger
CREATE OR REPLACE FUNCTION public.set_workspaces_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_workspaces_updated_at ON public.workspaces;
CREATE TRIGGER trg_workspaces_updated_at
  BEFORE UPDATE ON public.workspaces
  FOR EACH ROW
  EXECUTE FUNCTION public.set_workspaces_updated_at();

-- Strict Row Level Security (RLS)
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own workspaces" ON public.workspaces;
CREATE POLICY "Users can view own workspaces"
  ON public.workspaces
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Anyone can view public shared workspaces" ON public.workspaces;
CREATE POLICY "Anyone can view public shared workspaces"
  ON public.workspaces
  FOR SELECT
  USING (is_public = true);

DROP POLICY IF EXISTS "Users can insert own workspaces" ON public.workspaces;
CREATE POLICY "Users can insert own workspaces"
  ON public.workspaces
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own workspaces" ON public.workspaces;
CREATE POLICY "Users can update own workspaces"
  ON public.workspaces
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own workspaces" ON public.workspaces;
CREATE POLICY "Users can delete own workspaces"
  ON public.workspaces
  FOR DELETE
  USING (auth.uid() = user_id);
