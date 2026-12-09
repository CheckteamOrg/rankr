-- Season stats freeze on archival: preserves historical stats, series, weekly spotlights,
-- and Rankr Ratings so future algorithm revisions never mutate archived seasons.
-- Unarchiving a season does NOT automatically unfreeze its stats; an explicit unfreeze action is required.

ALTER TABLE public.seasons
  ADD COLUMN IF NOT EXISTS stats_frozen_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS stats_rating_version TEXT DEFAULT NULL;

CREATE TABLE IF NOT EXISTS public.season_frozen_stats (
  season_id UUID PRIMARY KEY REFERENCES public.seasons(id) ON DELETE CASCADE,
  rating_version TEXT NOT NULL,
  frozen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  frozen_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  payload JSONB NOT NULL
);

ALTER TABLE public.season_frozen_stats ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read season_frozen_stats" ON public.season_frozen_stats;
CREATE POLICY "Public read season_frozen_stats"
  ON public.season_frozen_stats
  FOR SELECT
  USING (true);
