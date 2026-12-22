-- 069_format_expansion_swiss_fearless_crossdiv.sql
-- Adds Swiss regular-season format config, Fearless Draft flag, and allows
-- season_matches.division_id to be NULL for season-wide / cross-division playoff matches.

alter table public.seasons
  add column if not exists regular_season_format text not null default 'round_robin',
  add column if not exists swiss_config jsonb,
  add column if not exists fearless_draft boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'seasons_regular_season_format_check'
  ) then
    alter table public.seasons
      add constraint seasons_regular_season_format_check
      check (regular_season_format in ('round_robin', 'swiss'));
  end if;
end $$;

alter table public.season_matches
  alter column division_id drop not null;

drop policy if exists "Operators insert season_matches" on public.season_matches;
create policy "Operators insert season_matches"
  on public.season_matches for insert to authenticated
  with check (
    private.is_league_operator((select s.league_id from public.seasons s where s.id = season_matches.season_id))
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
        join public.divisions da on da.id = ta.division_id
        where ta.id = season_matches.team_a_id
          and da.season_id = season_matches.season_id
      )
    )
    and (
      team_b_id is null
      or exists (
        select 1
        from public.teams tb
        join public.divisions db on db.id = tb.division_id
        where tb.id = season_matches.team_b_id
          and db.season_id = season_matches.season_id
      )
    )
  );

drop policy if exists "Operators update season_matches" on public.season_matches;
create policy "Operators update season_matches"
  on public.season_matches for update to authenticated
  using (
    private.is_league_operator((select s.league_id from public.seasons s where s.id = season_matches.season_id))
  )
  with check (
    private.is_league_operator((select s.league_id from public.seasons s where s.id = season_matches.season_id))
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
        join public.divisions da on da.id = ta.division_id
        where ta.id = season_matches.team_a_id
          and da.season_id = season_matches.season_id
      )
    )
    and (
      team_b_id is null
      or exists (
        select 1
        from public.teams tb
        join public.divisions db on db.id = tb.division_id
        where tb.id = season_matches.team_b_id
          and db.season_id = season_matches.season_id
      )
    )
  );
