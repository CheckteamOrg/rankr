-- 054_season_matches_game1_blue_side.sql
-- Adds nullable game1_blue_team_id to season_matches so regular-season matches
-- preserve Blue (team_a_id) vs Red (team_b_id) while unconfirmed playoff / Bo3+
-- series remain Side TBD (NULL) until Game 1 side selection is confirmed.

alter table public.season_matches
  add column if not exists game1_blue_team_id uuid references public.teams(id) on delete set null;

update public.season_matches
set game1_blue_team_id = team_a_id
where stage = 'regular'
  and team_a_id is not null
  and game1_blue_team_id is null;
