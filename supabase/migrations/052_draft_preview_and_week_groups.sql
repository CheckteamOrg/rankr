-- Migration 052: Draft preview share tokens (rankings & blogs) + manual stat week groupings on seasons

ALTER TABLE public.rankings
  ADD COLUMN IF NOT EXISTS preview_token uuid;

CREATE UNIQUE INDEX IF NOT EXISTS idx_rankings_preview_token
  ON public.rankings (preview_token)
  WHERE preview_token IS NOT NULL;

ALTER TABLE public.blogs
  ADD COLUMN IF NOT EXISTS preview_token uuid;

CREATE UNIQUE INDEX IF NOT EXISTS idx_blogs_preview_token
  ON public.blogs (preview_token)
  WHERE preview_token IS NOT NULL;

ALTER TABLE public.seasons
  ADD COLUMN IF NOT EXISTS stats_week_groups jsonb;
