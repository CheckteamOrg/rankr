-- 066: Move RLS-only SECURITY DEFINER helper functions from exposed `public`
-- schema into non-exposed `private` schema (eliminates Supabase lint 0029 for
-- all 8 RLS-only helpers while Postgres preserves all 116 RLS policies by OID).

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

alter function public.is_admin() set schema private;
alter function public.is_not_banned() set schema private;
alter function public.is_app_enabled() set schema private;
alter function public.is_any_league_operator() set schema private;
alter function public.is_league_operator(uuid) set schema private;
alter function public.can_upload_creator_media() set schema private;
alter function public.is_draftday_allowlisted() set schema private;
alter function public.is_draftday_operator(uuid) set schema private;

create or replace function private.is_app_enabled()
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select private.is_admin() or not coalesce(
    (select maintenance_mode from public.app_settings where id = 1),
    false
  );
$$;

create or replace function private.is_any_league_operator()
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select
    private.is_admin()
    or exists (
      select 1
      from public.league_operators lo
      join public.profiles p on p.discord_id = lo.discord_id
      where p.id = auth.uid()
        and p.is_banned = false
    );
$$;

create or replace function private.is_league_operator(target_league_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select
    private.is_admin()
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

create or replace function private.can_upload_creator_media()
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select
    private.is_admin()
    or public.is_allowlisted()
    or private.is_any_league_operator()
    or exists (
      select 1
      from public.league_allowed_users la
      join public.profiles p on p.discord_id = la.discord_id
      where p.id = auth.uid()
    )
    or exists (
      select 1
      from public.leagues l
      where l.require_allowlist = false
    );
$$;

create or replace function private.is_draftday_allowlisted()
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select
    private.is_admin()
    or exists (
      select 1
      from public.profiles p
      join public.draftday_allowed_discord_users a on a.discord_id = p.discord_id
      where p.id = auth.uid()
    );
$$;

create or replace function private.is_draftday_operator(target_league_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select
    private.is_admin()
    or exists (
      select 1
      from public.draftday_operators op
      where op.league_id = target_league_id
        and op.user_id = auth.uid()
    );
$$;

create or replace function public.is_allowlisted()
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select
    private.is_admin()
    or not coalesce(
      (select require_allowlist from public.app_settings where id = 1),
      false
    )
    or exists (
      select 1
      from public.profiles p
      join public.allowed_discord_users a on a.discord_id = p.discord_id
      where p.id = auth.uid()
    );
$$;

create or replace function public.is_allowlisted_for_league(target_league_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, private
as $$
  select
    case
      when target_league_id is null then public.is_allowlisted()
      when coalesce((select require_allowlist from public.leagues where id = target_league_id), false) then (
        private.is_admin()
        or private.is_league_operator(target_league_id)
        or exists (
          select 1
          from public.league_allowed_users la
          join public.profiles p on p.discord_id = la.discord_id
          where p.id = auth.uid()
            and la.league_id = target_league_id
        )
      )
      else (
        private.is_league_operator(target_league_id)
        or public.is_allowlisted()
      )
    end;
$$;

create or replace function public.protect_profile_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if auth.role() = 'service_role' or private.is_admin() then
    return new;
  end if;

  if new.is_admin is distinct from old.is_admin
     or new.is_banned is distinct from old.is_banned
     or new.ban_reason is distinct from old.ban_reason
     or new.discord_id is distinct from old.discord_id then
    raise exception 'Insufficient privileges to modify protected profile columns';
  end if;

  return new;
end;
$$;

create or replace function public.restore_ranking_revision(target_revision_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_rev public.ranking_revisions%rowtype;
  v_r jsonb;
  v_entry jsonb;
begin
  if not private.is_admin() then
    raise exception 'Admin access required';
  end if;

  select * into v_rev
    from public.ranking_revisions
   where id = target_revision_id;

  if not found then
    raise exception 'Revision % not found', target_revision_id;
  end if;

  v_r := v_rev.ranking_snapshot;

  insert into public.rankings (
    id, user_id, season_id, division_id, edition_id, title, author_notes, status,
    published_at, created_at, updated_at, league_name_snapshot, season_name_snapshot,
    division_name_snapshot, division_logo_snapshot, division_theme_snapshot,
    edition_name_snapshot, overlays, ranking_type, tier_data, tier_variant
  )
  values (
    (v_r->>'id')::uuid,
    (v_r->>'user_id')::uuid,
    nullif(v_r->>'season_id', '')::uuid,
    nullif(v_r->>'division_id', '')::uuid,
    nullif(v_r->>'edition_id', '')::uuid,
    coalesce(v_r->>'title', 'Restored Ranking'),
    coalesce(v_r->>'author_notes', ''),
    coalesce(v_r->>'status', 'published'),
    nullif(v_r->>'published_at', '')::timestamptz,
    coalesce(nullif(v_r->>'created_at', '')::timestamptz, now()),
    now(),
    v_r->>'league_name_snapshot',
    v_r->>'season_name_snapshot',
    v_r->>'division_name_snapshot',
    v_r->>'division_logo_snapshot',
    v_r->>'division_theme_snapshot',
    v_r->>'edition_name_snapshot',
    coalesce(v_r->'overlays', '[]'::jsonb),
    coalesce(v_r->>'ranking_type', 'team'),
    v_r->'tier_data',
    v_r->>'tier_variant'
  )
  on conflict (id) do update set
    title = excluded.title,
    author_notes = excluded.author_notes,
    status = excluded.status,
    published_at = excluded.published_at,
    updated_at = now(),
    overlays = excluded.overlays,
    tier_data = excluded.tier_data,
    tier_variant = excluded.tier_variant;

  if coalesce(v_r->>'ranking_type', 'team') = 'team' then
    delete from public.ranking_entries where ranking_id = (v_r->>'id')::uuid;

    for v_entry in select * from jsonb_array_elements(coalesce(v_rev.entries_snapshot, '[]'::jsonb))
    loop
      insert into public.ranking_entries (
        ranking_id, team_id, rank, previous_rank, rank_change, commentary,
        team_name_snapshot, team_logo_snapshot, roster_snapshot
      )
      values (
        (v_r->>'id')::uuid,
        nullif(v_entry->>'team_id', '')::uuid,
        (v_entry->>'rank')::integer,
        nullif(v_entry->>'previous_rank', '')::integer,
        nullif(v_entry->>'rank_change', '')::integer,
        coalesce(v_entry->>'commentary', ''),
        coalesce(v_entry->>'team_name_snapshot', 'Team'),
        v_entry->>'team_logo_snapshot',
        coalesce(v_entry->'roster_snapshot', '[]'::jsonb)
      );
    end loop;
  end if;

  return (v_r->>'id')::uuid;
end;
$$;
