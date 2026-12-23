-- Add scope ('league' | 'season' | 'division') to division_themes
ALTER TABLE public.division_themes
  ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'division'
  CHECK (scope IN ('league', 'season', 'division'));

-- Backfill existing themes
UPDATE public.division_themes
SET scope = 'league'
WHERE key = 'scdl';

UPDATE public.division_themes
SET scope = 'division'
WHERE key IN ('baron', 'dragon');
