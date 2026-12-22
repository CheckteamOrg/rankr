-- 068_modular_seasons_and_manual_scores.sql
-- Adds modular per-season feature flags (enabled_features) and manual series score
-- columns on season_matches so operators can run content-only, schedules-only,
-- standings/brackets-only, or full-stats seasons seamlessly.

alter table public.seasons
  add column if not exists enabled_features jsonb;

alter table public.season_matches
  add column if not exists team_a_score integer,
  add column if not exists team_b_score integer,
  add column if not exists winner_team_id uuid references public.teams(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'season_matches_team_a_score_nonneg'
  ) then
    alter table public.season_matches
      add constraint season_matches_team_a_score_nonneg
      check (team_a_score is null or team_a_score >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'season_matches_team_b_score_nonneg'
  ) then
    alter table public.season_matches
      add constraint season_matches_team_b_score_nonneg
      check (team_b_score is null or team_b_score >= 0);
  end if;
end $$;
