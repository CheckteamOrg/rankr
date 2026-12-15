ALTER TABLE public.editions
  ADD COLUMN IF NOT EXISTS is_graded boolean NOT NULL DEFAULT false;

UPDATE public.editions
SET is_graded = false
WHERE is_players_only = true AND is_graded = true;

ALTER TABLE public.editions
  DROP CONSTRAINT IF EXISTS editions_no_graded_players_only;

ALTER TABLE public.editions
  ADD CONSTRAINT editions_no_graded_players_only
  CHECK (NOT (is_players_only AND is_graded));

COMMENT ON COLUMN public.editions.is_graded IS
  'Opt-in flag marking a Team Power Rankings edition to be graded against final regular-season standings (Power Rankings Receipts).';
