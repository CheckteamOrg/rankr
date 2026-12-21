-- 065: Precomputed SoloQ summary columns on riot_player_stats,
-- covering indexes on hot foreign keys, and RLS policy deduplication.

-- 1. Precomputed lightweight SoloQ summary columns so team/matchup/broadcast
-- pages never pull 48KB+ raw matches JSONB over PostgREST.
alter table public.riot_player_stats
  add column if not exists solo_champs_by_role jsonb,
  add column if not exists solo_role_counts jsonb;

-- 2. Covering indexes for high-traffic / join-path unindexed foreign keys
create index if not exists idx_rankings_season_id on public.rankings (season_id);
create index if not exists idx_rankings_division_id on public.rankings (division_id);
create index if not exists idx_rankings_edition_id on public.rankings (edition_id);
create index if not exists idx_ranking_entries_team_id on public.ranking_entries (team_id);

create index if not exists idx_riot_player_stats_season_id on public.riot_player_stats (season_id);
create index if not exists idx_riot_player_stats_division_id on public.riot_player_stats (division_id);
create index if not exists idx_riot_player_stats_team_id on public.riot_player_stats (team_id);

create index if not exists idx_season_players_division_id on public.season_players (division_id);
create index if not exists idx_season_players_team_id on public.season_players (team_id);

create index if not exists idx_season_matches_division_id on public.season_matches (division_id);
create index if not exists idx_season_matches_team_a_id on public.season_matches (team_a_id);
create index if not exists idx_season_matches_team_b_id on public.season_matches (team_b_id);

create index if not exists idx_league_match_records_season_id on public.league_match_records (season_id);
create index if not exists idx_league_match_records_match_id on public.league_match_records (match_id);

create index if not exists idx_broadcast_channels_season_id on public.broadcast_channels (season_id);
create index if not exists idx_broadcast_channels_division_id on public.broadcast_channels (division_id);
create index if not exists idx_broadcast_channels_team_a_id on public.broadcast_channels (team_a_id);
create index if not exists idx_broadcast_channels_team_b_id on public.broadcast_channels (team_b_id);

create index if not exists idx_moderation_events_user_id on public.moderation_events (user_id);

-- 3. Deduplicate multiple permissive SELECT RLS policies on allowed_discord_users
drop policy if exists "Admins can manage allowed discord users" on public.allowed_discord_users;
drop policy if exists "League operators can view allowed discord users" on public.allowed_discord_users;

create policy "Admins and operators can view allowed discord users"
  on public.allowed_discord_users
  for select
  to authenticated
  using (public.is_admin() or public.is_any_league_operator());

create policy "Admins can insert allowed discord users"
  on public.allowed_discord_users
  for insert
  to authenticated
  with check (public.is_admin());

create policy "Admins can update allowed discord users"
  on public.allowed_discord_users
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "Admins can delete allowed discord users"
  on public.allowed_discord_users
  for delete
  to authenticated
  using (public.is_admin());

-- 4. Deduplicate multiple permissive SELECT RLS policies on league_casters
drop policy if exists league_casters_manage on public.league_casters;

create policy league_casters_insert
  on public.league_casters
  for insert
  to authenticated
  with check (
    public.is_admin()
    or public.is_league_operator(league_id)
  );

create policy league_casters_update
  on public.league_casters
  for update
  to authenticated
  using (
    public.is_admin()
    or public.is_league_operator(league_id)
  )
  with check (
    public.is_admin()
    or public.is_league_operator(league_id)
  );

create policy league_casters_delete
  on public.league_casters
  for delete
  to authenticated
  using (
    public.is_admin()
    or public.is_league_operator(league_id)
  );
