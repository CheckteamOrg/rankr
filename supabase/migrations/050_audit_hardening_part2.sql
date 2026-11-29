-- 050: Legacy RLS policies updated to use is_admin() / is_any_league_operator() (enforcing is_banned = false)

-- team-logos storage bucket (from 042)
drop policy if exists "League operators can upload team logos" on storage.objects;
create policy "League operators can upload team logos"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'team-logos'
    and public.is_any_league_operator()
  );

drop policy if exists "League operators can update team logos" on storage.objects;
create policy "League operators can update team logos"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'team-logos'
    and public.is_any_league_operator()
  );

drop policy if exists "League operators can delete team logos" on storage.objects;
create policy "League operators can delete team logos"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'team-logos'
    and public.is_any_league_operator()
  );

-- riot_player_stats (from 017)
drop policy if exists "Admins can manage riot_player_stats" on public.riot_player_stats;
create policy "Admins can manage riot_player_stats"
  on public.riot_player_stats for all
  using (public.is_admin())
  with check (public.is_admin());

-- match_drafts & league_game_participants (from 026)
drop policy if exists "Admins can manage match_drafts" on public.match_drafts;
create policy "Admins can manage match_drafts"
  on public.match_drafts for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can manage league_game_participants" on public.league_game_participants;
create policy "Admins can manage league_game_participants"
  on public.league_game_participants for all
  using (public.is_admin())
  with check (public.is_admin());
