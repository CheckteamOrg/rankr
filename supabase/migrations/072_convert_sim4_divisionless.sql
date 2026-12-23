-- 072_convert_sim4_divisionless.sql
-- Losslessly converts sandbox season "Sim 4 · Preseason All-In (Day 0 Open)"
-- (slug = 'sim-preseason-open') from a single placeholder division into a truly
-- divisionless season, while leaving Sim 2 (single-division) and multi-division
-- seasons untouched.

do $$
declare
  v_season_id uuid;
  v_div_count integer;
  v_div_id uuid;
  v_brackets jsonb;
  v_bracket_payload jsonb;
begin
  select id, playoff_brackets
    into v_season_id, v_brackets
    from public.seasons
   where slug = 'sim-preseason-open'
   limit 1;

  if v_season_id is null then
    return;
  end if;

  select count(*), min(id::text)::uuid
    into v_div_count, v_div_id
    from public.divisions
   where season_id = v_season_id;

  -- Idempotent: only convert when the single placeholder division is still present
  if v_div_count <> 1 or v_div_id is null then
    return;
  end if;

  -- 1. Null out division_id on all child tables BEFORE deleting the division row
  --    so ON DELETE CASCADE does not remove any teams, matches, questions, or picks.
  update public.teams
     set division_id = null
   where season_id = v_season_id
     and division_id = v_div_id;

  update public.season_players
     set division_id = null
   where season_id = v_season_id
     and division_id = v_div_id;

  update public.season_matches
     set division_id = null
   where season_id = v_season_id
     and division_id = v_div_id;

  update public.crystal_ball_questions
     set division_id = null
   where season_id = v_season_id
     and division_id = v_div_id;

  update public.pickem_match_picks
     set division_id = null
   where season_id = v_season_id
     and division_id = v_div_id;

  update public.rankings
     set division_id = null,
         division_name_snapshot = null,
         division_logo_snapshot = null
   where season_id = v_season_id
     and division_id = v_div_id;

  update public.riot_player_stats
     set division_id = null
   where season_id = v_season_id
     and division_id = v_div_id;

  update public.season_config_backups
     set division_id = null
   where season_id = v_season_id
     and division_id = v_div_id;

  update public.broadcast_channels
     set division_id = null
   where season_id = v_season_id
     and division_id = v_div_id;

  -- 2. Re-key playoff_brackets from { [v_div_id]: ... } -> { "all": ... }
  if v_brackets is not null and v_brackets ? v_div_id::text then
    v_bracket_payload := v_brackets -> v_div_id::text;
    v_brackets := (v_brackets - v_div_id::text) || jsonb_build_object('all', v_bracket_payload);
    update public.seasons
       set playoff_brackets = v_brackets
     where id = v_season_id;
  end if;

  -- 3. Re-key any bracket picks to division_scope = 'all'
  update public.pickem_bracket_picks
     set division_scope = 'all'
   where season_id = v_season_id
     and division_scope = v_div_id::text;

  -- 4. Remove the now-empty placeholder division row
  delete from public.divisions
   where id = v_div_id;
end $$;
