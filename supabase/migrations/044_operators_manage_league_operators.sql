-- 044: Allow league operators to add/remove other operators for their own league

drop policy if exists "Admins manage league_operators" on public.league_operators;
drop policy if exists "Admins and operators manage league_operators" on public.league_operators;

create policy "Admins and operators manage league_operators"
  on public.league_operators for all
  to authenticated
  using (public.is_league_operator(league_id))
  with check (public.is_league_operator(league_id));
