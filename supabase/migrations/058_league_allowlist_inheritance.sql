-- 058_league_allowlist_inheritance.sql
-- 1. Make leagues with require_allowlist = false inherit the Site-Wide allowlist
--    policy (public.is_allowlisted()) instead of bypassing it.
--    Leagues with require_allowlist = true remain strictly scoped to league_allowed_users.
-- 2. Grant League Operators read-only SELECT access on allowed_discord_users so they can
--    inspect who has creator access when their league inherits the Site-Wide allowlist.

create or replace function public.is_allowlisted_for_league(target_league_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    case
      when target_league_id is null then public.is_allowlisted()
      when coalesce((select require_allowlist from public.leagues where id = target_league_id), false) then (
        public.is_admin()
        or public.is_league_operator(target_league_id)
        or exists (
          select 1
          from public.league_allowed_users la
          join public.profiles p on p.discord_id = la.discord_id
          where p.id = auth.uid()
            and la.league_id = target_league_id
        )
      )
      else (
        public.is_league_operator(target_league_id)
        or public.is_allowlisted()
      )
    end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'allowed_discord_users'
      and policyname = 'League operators can view allowed discord users'
  ) then
    create policy "League operators can view allowed discord users"
      on public.allowed_discord_users
      for select
      to authenticated
      using (public.is_any_league_operator());
  end if;
end $$;
