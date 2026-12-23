-- 071_divisionless_seasons.sql
-- Enables truly divisionless seasons (teams.season_id NOT NULL, teams.division_id NULLABLE),
-- adds 3-tier nullable theming (Division -> Season -> League -> Rankr Default),
-- enforces cross-season team/division integrity, and updates RLS policies on
-- teams, team_captains, and season_matches to scope directly via teams.season_id.
-- Note: Does not touch draftday_* tables or functions.

set lock_timeout = '5s';

-- 1. Add teams.season_id, backfill from divisions, constrain NOT NULL, and make teams.division_id nullable
alter table public.teams
  add column if not exists season_id uuid references public.seasons(id) on delete cascade;

update public.teams t
set season_id = d.season_id
from public.divisions d
where d.id = t.division_id
  and t.season_id is null;

alter table public.teams
  alter column season_id set not null;

alter table public.teams
  alter column division_id drop not null;

create index if not exists idx_teams_season_id
  on public.teams (season_id);

create index if not exists idx_teams_season_active_order
  on public.teams (season_id, is_active, default_order);

-- 2. Enforce teams.division_id -> divisions.season_id = teams.season_id
--    Also auto-populates NEW.season_id when omitted alongside a valid division_id
--    for zero-downtime deploy compatibility.
create or replace function private.enforce_team_division_season_match()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_div_season_id uuid;
begin
  if new.division_id is not null then
    select d.season_id
      into v_div_season_id
      from public.divisions d
     where d.id = new.division_id;

    if v_div_season_id is null then
      raise exception 'Division % does not exist', new.division_id
        using errcode = 'foreign_key_violation';
    end if;

    if new.season_id is null then
      new.season_id := v_div_season_id;
    elsif new.season_id <> v_div_season_id then
      raise exception 'Team division_id (%) belongs to season %, not %',
        new.division_id, v_div_season_id, new.season_id
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_team_division_season_match on public.teams;
create trigger trg_enforce_team_division_season_match
  before insert or update of season_id, division_id
  on public.teams
  for each row
  execute function private.enforce_team_division_season_match();

-- 3. Three-tier nullable theming: Division -> Season -> League -> Rankr Default
alter table public.seasons
  add column if not exists theme_key text;

alter table public.leagues
  alter column theme_key drop not null,
  alter column theme_key drop default;

alter table public.divisions
  alter column theme_key drop not null,
  alter column theme_key drop default;

-- 4. Update RLS policies on teams, team_captains, and season_matches to use teams.season_id
--    so league operators can manage divisionless teams, captains, and matches.

drop policy if exists "Admins or operators insert teams" on public.teams;
create policy "Admins or operators insert teams"
  on public.teams for insert to authenticated
  with check (
    private.is_admin()
    or private.is_league_operator((
      select s.league_id
      from public.seasons s
      where s.id = teams.season_id
    ))
  );

drop policy if exists "Admins or operators update teams" on public.teams;
create policy "Admins or operators update teams"
  on public.teams for update to authenticated
  using (
    private.is_admin()
    or private.is_league_operator((
      select s.league_id
      from public.seasons s
      where s.id = teams.season_id
    ))
  )
  with check (
    private.is_admin()
    or private.is_league_operator((
      select s.league_id
      from public.seasons s
      where s.id = teams.season_id
    ))
  );

drop policy if exists "Admins or operators delete teams" on public.teams;
create policy "Admins or operators delete teams"
  on public.teams for delete to authenticated
  using (
    private.is_admin()
    or private.is_league_operator((
      select s.league_id
      from public.seasons s
      where s.id = teams.season_id
    ))
  );

drop policy if exists "Captains or operators read team_captains" on public.team_captains;
create policy "Captains or operators read team_captains"
  on public.team_captains for select to authenticated
  using (
    private.is_league_operator((
      select s.league_id
      from public.teams t
      join public.seasons s on s.id = t.season_id
      where t.id = team_captains.team_id
    ))
    or exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.discord_id = team_captains.discord_id
    )
  );

drop policy if exists "Operators insert team_captains" on public.team_captains;
create policy "Operators insert team_captains"
  on public.team_captains for insert to authenticated
  with check (
    private.is_league_operator((
      select s.league_id
      from public.teams t
      join public.seasons s on s.id = t.season_id
      where t.id = team_captains.team_id
    ))
  );

drop policy if exists "Operators update team_captains" on public.team_captains;
create policy "Operators update team_captains"
  on public.team_captains for update to authenticated
  using (
    private.is_league_operator((
      select s.league_id
      from public.teams t
      join public.seasons s on s.id = t.season_id
      where t.id = team_captains.team_id
    ))
  )
  with check (
    private.is_league_operator((
      select s.league_id
      from public.teams t
      join public.seasons s on s.id = t.season_id
      where t.id = team_captains.team_id
    ))
  );

drop policy if exists "Operators delete team_captains" on public.team_captains;
create policy "Operators delete team_captains"
  on public.team_captains for delete to authenticated
  using (
    private.is_league_operator((
      select s.league_id
      from public.teams t
      join public.seasons s on s.id = t.season_id
      where t.id = team_captains.team_id
    ))
  );

drop policy if exists "Operators insert season_matches" on public.season_matches;
create policy "Operators insert season_matches"
  on public.season_matches for insert to authenticated
  with check (
    private.is_league_operator((
      select s.league_id from public.seasons s where s.id = season_matches.season_id
    ))
    and (
      season_matches.division_id is null
      or exists (
        select 1 from public.divisions d
        where d.id = season_matches.division_id
          and d.season_id = season_matches.season_id
      )
    )
    and (
      team_a_id is null
      or exists (
        select 1
        from public.teams ta
        where ta.id = season_matches.team_a_id
          and ta.season_id = season_matches.season_id
      )
    )
    and (
      team_b_id is null
      or exists (
        select 1
        from public.teams tb
        where tb.id = season_matches.team_b_id
          and tb.season_id = season_matches.season_id
      )
    )
  );

drop policy if exists "Operators update season_matches" on public.season_matches;
create policy "Operators update season_matches"
  on public.season_matches for update to authenticated
  using (
    private.is_league_operator((
      select s.league_id from public.seasons s where s.id = season_matches.season_id
    ))
  )
  with check (
    private.is_league_operator((
      select s.league_id from public.seasons s where s.id = season_matches.season_id
    ))
    and (
      season_matches.division_id is null
      or exists (
        select 1 from public.divisions d
        where d.id = season_matches.division_id
          and d.season_id = season_matches.season_id
      )
    )
    and (
      team_a_id is null
      or exists (
        select 1
        from public.teams ta
        where ta.id = season_matches.team_a_id
          and ta.season_id = season_matches.season_id
      )
    )
    and (
      team_b_id is null
      or exists (
        select 1
        from public.teams tb
        where tb.id = season_matches.team_b_id
          and tb.season_id = season_matches.season_id
      )
    )
  );
