ALTER TABLE public.seasons
  ADD COLUMN IF NOT EXISTS runback_enabled boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.seasons.runback_enabled IS
  'Season-wide operator toggle that publishes Rankr Runback cards while a season is still active. Archived seasons automatically have Runback live.';
