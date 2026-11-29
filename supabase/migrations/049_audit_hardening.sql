-- 049: Audit hardening — is_banned enforcement in RLS helpers, schema constraints, and scaling indexes

create or replace function public.is_admin()
returns boolean
language sql
security definer set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and is_admin = true
      and is_banned = false
  );
$$;

create or replace function public.is_league_operator(target_league_id uuid)
returns boolean
language sql
security definer set search_path = public
stable
as $$
  select
    public.is_admin()
    or (
      target_league_id is not null
      and exists (
        select 1
        from public.league_operators lo
        join public.profiles p on p.discord_id = lo.discord_id
        where p.id = auth.uid()
          and p.is_banned = false
          and lo.league_id = target_league_id
      )
    );
$$;

create or replace function public.is_any_league_operator()
returns boolean
language sql
security definer set search_path = public
stable
as $$
  select
    public.is_admin()
    or exists (
      select 1
      from public.league_operators lo
      join public.profiles p on p.discord_id = lo.discord_id
      where p.id = auth.uid()
        and p.is_banned = false
    );
$$;

-- Schema constraints
alter table public.seasons
  drop constraint if exists seasons_active_archived_exclusive;
alter table public.seasons
  add constraint seasons_active_archived_exclusive
  check (not (is_active and is_archived));

alter table public.season_matches
  drop constraint if exists season_matches_best_of_positive;
alter table public.season_matches
  add constraint season_matches_best_of_positive
  check (best_of >= 1);

alter table public.tournament_codes
  drop constraint if exists tournament_codes_game_number_positive;
alter table public.tournament_codes
  add constraint tournament_codes_game_number_positive
  check (game_number >= 1);

-- Scaling indexes
create index if not exists idx_rankings_published_recent
  on public.rankings(status, published_at desc);

create index if not exists idx_rankings_consensus_lookup
  on public.rankings(status, ranking_type, season_id, division_id, edition_id);

create index if not exists idx_league_game_participants_season_game
  on public.league_game_participants(season_id, game_id);

create index if not exists idx_teams_division_active_order
  on public.teams(division_id, is_active, default_order);
