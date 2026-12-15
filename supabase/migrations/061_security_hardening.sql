-- 061: Security & atomicity hardening from Igotchu hard-audit
-- 1. Enforce public.is_admin() (includes is_banned = false) in restore_ranking_revision RPC
-- 2. Add atomic replace_ranking_entries RPC (service_role only) so ranking_entries delete+insert runs in one transaction
-- 3. Restrict team-logos storage UPDATE/DELETE to admins or object owner (prevents cross-league logo overwrite/delete)

create or replace function public.restore_ranking_revision(target_revision_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rev public.ranking_revisions%rowtype;
  v_r jsonb;
  v_entry jsonb;
begin
  if not public.is_admin() then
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
    id,
    user_id,
    season_id,
    division_id,
    edition_id,
    title,
    author_notes,
    status,
    published_at,
    created_at,
    updated_at,
    league_name_snapshot,
    season_name_snapshot,
    division_name_snapshot,
    division_logo_snapshot,
    division_theme_snapshot,
    edition_name_snapshot,
    overlays,
    ranking_type,
    tier_data,
    tier_variant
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
        ranking_id,
        team_id,
        rank,
        previous_rank,
        rank_change,
        commentary,
        team_name_snapshot,
        team_logo_snapshot,
        roster_snapshot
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

revoke all on function public.restore_ranking_revision(uuid) from public, anon;
grant execute on function public.restore_ranking_revision(uuid) to authenticated;

create or replace function public.replace_ranking_entries(
  p_ranking_id uuid,
  p_entries jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.ranking_entries where ranking_id = p_ranking_id;

  insert into public.ranking_entries (
    ranking_id,
    team_id,
    rank,
    previous_rank,
    rank_change,
    commentary,
    team_name_snapshot,
    team_logo_snapshot,
    roster_snapshot
  )
  select
    p_ranking_id,
    nullif(e->>'team_id', '')::uuid,
    (e->>'rank')::integer,
    nullif(e->>'previous_rank', '')::integer,
    nullif(e->>'rank_change', '')::integer,
    coalesce(e->>'commentary', ''),
    coalesce(e->>'team_name_snapshot', 'Team'),
    e->>'team_logo_snapshot',
    coalesce(e->'roster_snapshot', '[]'::jsonb)
  from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) as e;
end;
$$;

revoke all on function public.replace_ranking_entries(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.replace_ranking_entries(uuid, jsonb) to service_role;

-- Tighten team-logos UPDATE/DELETE so league operators can only modify/remove logos they uploaded (admins can modify any)
drop policy if exists "League operators can update team logos" on storage.objects;
create policy "League operators can update team logos"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'team-logos'
    and (
      public.is_admin()
      or (public.is_any_league_operator() and owner = (select auth.uid()))
    )
  );

drop policy if exists "League operators can delete team logos" on storage.objects;
create policy "League operators can delete team logos"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'team-logos'
    and (
      public.is_admin()
      or (public.is_any_league_operator() and owner = (select auth.uid()))
    )
  );
