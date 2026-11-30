-- Migration 051: Platform performance, precomputed solo_top_prio_by_role,
-- SECURITY DEFINER function privilege hardening, and RLS policy consolidation
-- (resolves anon_security_definer_function_executable, auth_rls_initplan,
-- and multiple_permissive_policies advisors).

-- ---------------------------------------------------------------------------
-- 1. Precomputed solo_top_prio_by_role on riot_player_stats
-- ---------------------------------------------------------------------------
ALTER TABLE public.riot_player_stats
  ADD COLUMN IF NOT EXISTS solo_top_prio_by_role jsonb;

-- ---------------------------------------------------------------------------
-- 2. Revoke unnecessary EXECUTE privileges on SECURITY DEFINER functions
-- ---------------------------------------------------------------------------
-- Trigger functions should never be directly callable via RPC.
REVOKE ALL ON FUNCTION public.capture_ranking_revision() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_profile_privileged_columns() FROM PUBLIC, anon, authenticated;

-- Non-trigger SECURITY DEFINER helpers/RPCs: never callable by anon.
REVOKE ALL ON FUNCTION public.can_upload_creator_media() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_upload_creator_media() TO authenticated;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.is_allowlisted() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_allowlisted() TO authenticated;

REVOKE ALL ON FUNCTION public.is_allowlisted_for_league(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_allowlisted_for_league(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.is_any_league_operator() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_any_league_operator() TO authenticated;

REVOKE ALL ON FUNCTION public.is_app_enabled() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_app_enabled() TO authenticated;

REVOKE ALL ON FUNCTION public.is_draftday_allowlisted() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_draftday_allowlisted() TO authenticated;

REVOKE ALL ON FUNCTION public.is_draftday_operator(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_draftday_operator(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.is_league_operator(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_league_operator(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.is_not_banned() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_not_banned() TO authenticated;

REVOKE ALL ON FUNCTION public.restore_ranking_revision(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_ranking_revision(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Consolidate overlapping permissive RLS policies & wrap auth.uid()
--    in (select auth.uid()) for single-initplan evaluation.
-- ---------------------------------------------------------------------------

-- allowed_discord_users
DROP POLICY IF EXISTS "Admins can manage allowed discord users" ON public.allowed_discord_users;
CREATE POLICY "Admins can manage allowed discord users"
  ON public.allowed_discord_users FOR ALL TO authenticated
  USING (is_admin()) WITH CHECK (is_admin());

-- app_settings
DROP POLICY IF EXISTS "Admins can manage app settings" ON public.app_settings;
DROP POLICY IF EXISTS "App settings are publicly readable" ON public.app_settings;
CREATE POLICY "App settings are publicly readable"
  ON public.app_settings FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Admins insert app settings"
  ON public.app_settings FOR INSERT TO authenticated
  WITH CHECK (is_admin());
CREATE POLICY "Admins update app settings"
  ON public.app_settings FOR UPDATE TO authenticated
  USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Admins delete app settings"
  ON public.app_settings FOR DELETE TO authenticated
  USING (is_admin());

-- blogs
DROP POLICY IF EXISTS "Published blogs are publicly readable" ON public.blogs;
DROP POLICY IF EXISTS "Allowlisted users can insert own blogs" ON public.blogs;
DROP POLICY IF EXISTS "Allowlisted users can update own blogs" ON public.blogs;
DROP POLICY IF EXISTS "Users or admins can delete blogs" ON public.blogs;
CREATE POLICY "Published blogs are readable by anon"
  ON public.blogs FOR SELECT TO anon
  USING (status = 'published'::text);
CREATE POLICY "Published or own blogs are readable by authenticated"
  ON public.blogs FOR SELECT TO authenticated
  USING (
    status = 'published'::text
    OR (select auth.uid()) = user_id
    OR is_admin()
  );
CREATE POLICY "Allowlisted users can insert own blogs"
  ON public.blogs FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND is_not_banned()
    AND is_app_enabled()
    AND status = 'draft'::text
    AND CASE
      WHEN season_id IS NULL THEN is_allowlisted()
      ELSE is_allowlisted_for_league((SELECT s.league_id FROM public.seasons s WHERE s.id = blogs.season_id))
    END
  );
CREATE POLICY "Allowlisted users can update own blogs"
  ON public.blogs FOR UPDATE TO authenticated
  USING (
    (
      (select auth.uid()) = user_id
      AND is_not_banned()
      AND is_app_enabled()
      AND status = 'draft'::text
      AND CASE
        WHEN season_id IS NULL THEN is_allowlisted()
        ELSE is_allowlisted_for_league((SELECT s.league_id FROM public.seasons s WHERE s.id = blogs.season_id))
      END
    )
    OR is_admin()
  )
  WITH CHECK (
    (
      (select auth.uid()) = user_id
      AND is_not_banned()
      AND is_app_enabled()
      AND status = 'draft'::text
      AND CASE
        WHEN season_id IS NULL THEN is_allowlisted()
        ELSE is_allowlisted_for_league((SELECT s.league_id FROM public.seasons s WHERE s.id = blogs.season_id))
      END
    )
    OR is_admin()
  );
CREATE POLICY "Users or admins can delete blogs"
  ON public.blogs FOR DELETE TO authenticated
  USING (
    ((select auth.uid()) = user_id AND is_not_banned() AND is_app_enabled())
    OR is_admin()
  );

-- champion_pools
DROP POLICY IF EXISTS "Users can view own champion pool" ON public.champion_pools;
DROP POLICY IF EXISTS "Users can insert own champion pool" ON public.champion_pools;
DROP POLICY IF EXISTS "Users can update own champion pool" ON public.champion_pools;
DROP POLICY IF EXISTS "Users can delete own champion pool" ON public.champion_pools;
CREATE POLICY "Users can view own champion pool"
  ON public.champion_pools FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);
CREATE POLICY "Users can insert own champion pool"
  ON public.champion_pools FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id AND is_not_banned() AND is_app_enabled() AND is_allowlisted());
CREATE POLICY "Users can update own champion pool"
  ON public.champion_pools FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id AND is_not_banned() AND is_app_enabled() AND is_allowlisted())
  WITH CHECK ((select auth.uid()) = user_id AND is_not_banned() AND is_app_enabled() AND is_allowlisted());
CREATE POLICY "Users can delete own champion pool"
  ON public.champion_pools FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- division_themes
DROP POLICY IF EXISTS "Admins can manage division themes" ON public.division_themes;
DROP POLICY IF EXISTS "League operators manage own division themes" ON public.division_themes;
DROP POLICY IF EXISTS "Division themes are publicly readable" ON public.division_themes;
CREATE POLICY "Division themes are publicly readable"
  ON public.division_themes FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Admins or operators insert division themes"
  ON public.division_themes FOR INSERT TO authenticated
  WITH CHECK (is_admin() OR (league_id IS NOT NULL AND is_league_operator(league_id)));
CREATE POLICY "Admins or operators update division themes"
  ON public.division_themes FOR UPDATE TO authenticated
  USING (is_admin() OR (league_id IS NOT NULL AND is_league_operator(league_id)))
  WITH CHECK (is_admin() OR (league_id IS NOT NULL AND is_league_operator(league_id)));
CREATE POLICY "Admins or operators delete division themes"
  ON public.division_themes FOR DELETE TO authenticated
  USING (is_admin() OR (league_id IS NOT NULL AND is_league_operator(league_id)));

-- divisions
DROP POLICY IF EXISTS "Admins manage divisions" ON public.divisions;
DROP POLICY IF EXISTS "Operators can manage league divisions" ON public.divisions;
DROP POLICY IF EXISTS "Divisions are publicly readable" ON public.divisions;
CREATE POLICY "Divisions are publicly readable"
  ON public.divisions FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Admins or operators insert divisions"
  ON public.divisions FOR INSERT TO authenticated
  WITH CHECK (
    is_admin()
    OR is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = divisions.season_id))
  );
CREATE POLICY "Admins or operators update divisions"
  ON public.divisions FOR UPDATE TO authenticated
  USING (
    is_admin()
    OR is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = divisions.season_id))
  )
  WITH CHECK (
    is_admin()
    OR is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = divisions.season_id))
  );
CREATE POLICY "Admins or operators delete divisions"
  ON public.divisions FOR DELETE TO authenticated
  USING (
    is_admin()
    OR is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = divisions.season_id))
  );

-- draftday_divisions
DROP POLICY IF EXISTS "Operators can manage draftday divisions" ON public.draftday_divisions;
DROP POLICY IF EXISTS "Public can view draftday divisions" ON public.draftday_divisions;
CREATE POLICY "Public can view draftday divisions"
  ON public.draftday_divisions FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Operators insert draftday divisions"
  ON public.draftday_divisions FOR INSERT TO authenticated
  WITH CHECK (is_draftday_operator(league_id));
CREATE POLICY "Operators update draftday divisions"
  ON public.draftday_divisions FOR UPDATE TO authenticated
  USING (is_draftday_operator(league_id)) WITH CHECK (is_draftday_operator(league_id));
CREATE POLICY "Operators delete draftday divisions"
  ON public.draftday_divisions FOR DELETE TO authenticated
  USING (is_draftday_operator(league_id));

-- draftday_leagues
DROP POLICY IF EXISTS "Public can view draftday leagues" ON public.draftday_leagues;
DROP POLICY IF EXISTS "Allowlisted users can create draftday leagues" ON public.draftday_leagues;
DROP POLICY IF EXISTS "Operators can update draftday leagues" ON public.draftday_leagues;
DROP POLICY IF EXISTS "Operators can delete draftday leagues" ON public.draftday_leagues;
CREATE POLICY "Public can view draftday leagues"
  ON public.draftday_leagues FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Allowlisted users can create draftday leagues"
  ON public.draftday_leagues FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = created_by AND is_draftday_allowlisted());
CREATE POLICY "Operators can update draftday leagues"
  ON public.draftday_leagues FOR UPDATE TO authenticated
  USING (is_draftday_operator(id)) WITH CHECK (is_draftday_operator(id));
CREATE POLICY "Operators can delete draftday leagues"
  ON public.draftday_leagues FOR DELETE TO authenticated
  USING (is_draftday_operator(id));

-- draftday_operators
DROP POLICY IF EXISTS "Operators can manage draftday operators" ON public.draftday_operators;
DROP POLICY IF EXISTS "Public can view draftday operators" ON public.draftday_operators;
CREATE POLICY "Public can view draftday operators"
  ON public.draftday_operators FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Operators insert draftday operators"
  ON public.draftday_operators FOR INSERT TO authenticated
  WITH CHECK (
    is_draftday_operator(league_id)
    OR EXISTS (
      SELECT 1 FROM public.draftday_leagues l
      WHERE l.id = draftday_operators.league_id AND l.created_by = (select auth.uid())
    )
  );
CREATE POLICY "Operators update draftday operators"
  ON public.draftday_operators FOR UPDATE TO authenticated
  USING (
    is_draftday_operator(league_id)
    OR EXISTS (
      SELECT 1 FROM public.draftday_leagues l
      WHERE l.id = draftday_operators.league_id AND l.created_by = (select auth.uid())
    )
  )
  WITH CHECK (
    is_draftday_operator(league_id)
    OR EXISTS (
      SELECT 1 FROM public.draftday_leagues l
      WHERE l.id = draftday_operators.league_id AND l.created_by = (select auth.uid())
    )
  );
CREATE POLICY "Operators delete draftday operators"
  ON public.draftday_operators FOR DELETE TO authenticated
  USING (
    is_draftday_operator(league_id)
    OR EXISTS (
      SELECT 1 FROM public.draftday_leagues l
      WHERE l.id = draftday_operators.league_id AND l.created_by = (select auth.uid())
    )
  );

-- draftday_picks
DROP POLICY IF EXISTS "Operators can manage draftday picks" ON public.draftday_picks;
DROP POLICY IF EXISTS "Public can view draftday picks" ON public.draftday_picks;
CREATE POLICY "Public can view draftday picks"
  ON public.draftday_picks FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Operators insert draftday picks"
  ON public.draftday_picks FOR INSERT TO authenticated
  WITH CHECK (is_draftday_operator(league_id));
CREATE POLICY "Operators update draftday picks"
  ON public.draftday_picks FOR UPDATE TO authenticated
  USING (is_draftday_operator(league_id)) WITH CHECK (is_draftday_operator(league_id));
CREATE POLICY "Operators delete draftday picks"
  ON public.draftday_picks FOR DELETE TO authenticated
  USING (is_draftday_operator(league_id));

-- draftday_pool_players
DROP POLICY IF EXISTS "Operators can manage draftday pool players" ON public.draftday_pool_players;
DROP POLICY IF EXISTS "Public can view draftday pool players" ON public.draftday_pool_players;
CREATE POLICY "Public can view draftday pool players"
  ON public.draftday_pool_players FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Operators insert draftday pool players"
  ON public.draftday_pool_players FOR INSERT TO authenticated
  WITH CHECK (is_draftday_operator(league_id));
CREATE POLICY "Operators update draftday pool players"
  ON public.draftday_pool_players FOR UPDATE TO authenticated
  USING (is_draftday_operator(league_id)) WITH CHECK (is_draftday_operator(league_id));
CREATE POLICY "Operators delete draftday pool players"
  ON public.draftday_pool_players FOR DELETE TO authenticated
  USING (is_draftday_operator(league_id));

-- draftday_teams
DROP POLICY IF EXISTS "Operators can manage draftday teams" ON public.draftday_teams;
DROP POLICY IF EXISTS "Public can view draftday teams" ON public.draftday_teams;
CREATE POLICY "Public can view draftday teams"
  ON public.draftday_teams FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Operators insert draftday teams"
  ON public.draftday_teams FOR INSERT TO authenticated
  WITH CHECK (is_draftday_operator(league_id));
CREATE POLICY "Operators update draftday teams"
  ON public.draftday_teams FOR UPDATE TO authenticated
  USING (is_draftday_operator(league_id)) WITH CHECK (is_draftday_operator(league_id));
CREATE POLICY "Operators delete draftday teams"
  ON public.draftday_teams FOR DELETE TO authenticated
  USING (is_draftday_operator(league_id));

-- editions
DROP POLICY IF EXISTS "Admins manage editions" ON public.editions;
DROP POLICY IF EXISTS "Operators can manage league editions" ON public.editions;
DROP POLICY IF EXISTS "Editions are publicly readable" ON public.editions;
CREATE POLICY "Editions are publicly readable"
  ON public.editions FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Admins or operators insert editions"
  ON public.editions FOR INSERT TO authenticated
  WITH CHECK (
    is_admin()
    OR is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = editions.season_id))
  );
CREATE POLICY "Admins or operators update editions"
  ON public.editions FOR UPDATE TO authenticated
  USING (
    is_admin()
    OR is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = editions.season_id))
  )
  WITH CHECK (
    is_admin()
    OR is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = editions.season_id))
  );
CREATE POLICY "Admins or operators delete editions"
  ON public.editions FOR DELETE TO authenticated
  USING (
    is_admin()
    OR is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = editions.season_id))
  );

-- league_allowed_users
DROP POLICY IF EXISTS "Operators manage league_allowed_users" ON public.league_allowed_users;
DROP POLICY IF EXISTS "Users read own league_allowed_users" ON public.league_allowed_users;
CREATE POLICY "Users or operators read league_allowed_users"
  ON public.league_allowed_users FOR SELECT TO authenticated
  USING (
    is_league_operator(league_id)
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (select auth.uid()) AND p.discord_id = league_allowed_users.discord_id
    )
  );
CREATE POLICY "Operators insert league_allowed_users"
  ON public.league_allowed_users FOR INSERT TO authenticated
  WITH CHECK (is_league_operator(league_id));
CREATE POLICY "Operators update league_allowed_users"
  ON public.league_allowed_users FOR UPDATE TO authenticated
  USING (is_league_operator(league_id)) WITH CHECK (is_league_operator(league_id));
CREATE POLICY "Operators delete league_allowed_users"
  ON public.league_allowed_users FOR DELETE TO authenticated
  USING (is_league_operator(league_id));

-- league_game_participants
DROP POLICY IF EXISTS "Admins can manage league_game_participants" ON public.league_game_participants;
DROP POLICY IF EXISTS "Operators can manage league_game_participants" ON public.league_game_participants;
DROP POLICY IF EXISTS "Public can read league_game_participants" ON public.league_game_participants;
CREATE POLICY "Public can read league_game_participants"
  ON public.league_game_participants FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Admins or operators insert league_game_participants"
  ON public.league_game_participants FOR INSERT TO authenticated
  WITH CHECK (
    is_admin()
    OR is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = league_game_participants.season_id))
  );
CREATE POLICY "Admins or operators update league_game_participants"
  ON public.league_game_participants FOR UPDATE TO authenticated
  USING (
    is_admin()
    OR is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = league_game_participants.season_id))
  )
  WITH CHECK (
    is_admin()
    OR is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = league_game_participants.season_id))
  );
CREATE POLICY "Admins or operators delete league_game_participants"
  ON public.league_game_participants FOR DELETE TO authenticated
  USING (
    is_admin()
    OR is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = league_game_participants.season_id))
  );

-- league_match_records
DROP POLICY IF EXISTS "Operators manage league_match_records" ON public.league_match_records;
DROP POLICY IF EXISTS "Public can read league_match_records" ON public.league_match_records;
CREATE POLICY "Public can read league_match_records"
  ON public.league_match_records FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Operators insert league_match_records"
  ON public.league_match_records FOR INSERT TO authenticated
  WITH CHECK (
    season_id IS NOT NULL
    AND is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = league_match_records.season_id))
  );
CREATE POLICY "Operators update league_match_records"
  ON public.league_match_records FOR UPDATE TO authenticated
  USING (
    season_id IS NOT NULL
    AND is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = league_match_records.season_id))
  )
  WITH CHECK (
    season_id IS NOT NULL
    AND is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = league_match_records.season_id))
  );
CREATE POLICY "Operators delete league_match_records"
  ON public.league_match_records FOR DELETE TO authenticated
  USING (
    season_id IS NOT NULL
    AND is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = league_match_records.season_id))
  );

-- league_operators
DROP POLICY IF EXISTS "Admins and operators manage league_operators" ON public.league_operators;
DROP POLICY IF EXISTS "Site admins manage league_operators" ON public.league_operators;
DROP POLICY IF EXISTS "Users read own league_operators" ON public.league_operators;
CREATE POLICY "Users, operators, or admins read league_operators"
  ON public.league_operators FOR SELECT TO authenticated
  USING (
    is_admin()
    OR is_league_operator(league_id)
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (select auth.uid()) AND p.discord_id = league_operators.discord_id
    )
  );
CREATE POLICY "Admins or operators insert league_operators"
  ON public.league_operators FOR INSERT TO authenticated
  WITH CHECK (is_admin() OR is_league_operator(league_id));
CREATE POLICY "Admins or operators update league_operators"
  ON public.league_operators FOR UPDATE TO authenticated
  USING (is_admin() OR is_league_operator(league_id))
  WITH CHECK (is_admin() OR is_league_operator(league_id));
CREATE POLICY "Admins or operators delete league_operators"
  ON public.league_operators FOR DELETE TO authenticated
  USING (is_admin() OR is_league_operator(league_id));

-- leagues
DROP POLICY IF EXISTS "Admins manage leagues" ON public.leagues;
DROP POLICY IF EXISTS "Leagues are publicly readable" ON public.leagues;
DROP POLICY IF EXISTS "Operators can update own league" ON public.leagues;
CREATE POLICY "Leagues are publicly readable"
  ON public.leagues FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Admins insert leagues"
  ON public.leagues FOR INSERT TO authenticated
  WITH CHECK (is_admin());
CREATE POLICY "Admins or operators update leagues"
  ON public.leagues FOR UPDATE TO authenticated
  USING (is_admin() OR is_league_operator(id))
  WITH CHECK (is_admin() OR is_league_operator(id));
CREATE POLICY "Admins delete leagues"
  ON public.leagues FOR DELETE TO authenticated
  USING (is_admin());

-- match_drafts
DROP POLICY IF EXISTS "Admins can manage match_drafts" ON public.match_drafts;
DROP POLICY IF EXISTS "Operators can manage league match_drafts" ON public.match_drafts;
DROP POLICY IF EXISTS "Public can read match_drafts" ON public.match_drafts;
CREATE POLICY "Public can read match_drafts"
  ON public.match_drafts FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Admins or operators insert match_drafts"
  ON public.match_drafts FOR INSERT TO authenticated
  WITH CHECK (
    is_admin()
    OR (
      season_id IS NOT NULL
      AND is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = match_drafts.season_id))
    )
  );
CREATE POLICY "Admins or operators update match_drafts"
  ON public.match_drafts FOR UPDATE TO authenticated
  USING (
    is_admin()
    OR (
      season_id IS NOT NULL
      AND is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = match_drafts.season_id))
    )
  )
  WITH CHECK (
    is_admin()
    OR (
      season_id IS NOT NULL
      AND is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = match_drafts.season_id))
    )
  );
CREATE POLICY "Admins or operators delete match_drafts"
  ON public.match_drafts FOR DELETE TO authenticated
  USING (
    is_admin()
    OR (
      season_id IS NOT NULL
      AND is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = match_drafts.season_id))
    )
  );

-- moderation_events
DROP POLICY IF EXISTS "Admins can view moderation events" ON public.moderation_events;
DROP POLICY IF EXISTS "League operators can view moderation events" ON public.moderation_events;
DROP POLICY IF EXISTS "Admins can update moderation events" ON public.moderation_events;
DROP POLICY IF EXISTS "League operators can update moderation events" ON public.moderation_events;
DROP POLICY IF EXISTS "Admins can delete moderation events" ON public.moderation_events;
DROP POLICY IF EXISTS "League operators can delete moderation events" ON public.moderation_events;
CREATE POLICY "Admins or operators view moderation events"
  ON public.moderation_events FOR SELECT TO authenticated
  USING (is_admin() OR (league_id IS NOT NULL AND is_league_operator(league_id)));
CREATE POLICY "Admins or operators update moderation events"
  ON public.moderation_events FOR UPDATE TO authenticated
  USING (is_admin() OR (league_id IS NOT NULL AND is_league_operator(league_id)))
  WITH CHECK (is_admin() OR (league_id IS NOT NULL AND is_league_operator(league_id)));
CREATE POLICY "Admins or operators delete moderation events"
  ON public.moderation_events FOR DELETE TO authenticated
  USING (is_admin() OR (league_id IS NOT NULL AND is_league_operator(league_id)));

-- profiles
DROP POLICY IF EXISTS "Profiles readable by self, admins, and operators" ON public.profiles;
DROP POLICY IF EXISTS "Admins can update profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Profiles readable by self, admins, and operators"
  ON public.profiles FOR SELECT TO authenticated
  USING ((select auth.uid()) = id OR is_admin() OR is_any_league_operator());
CREATE POLICY "Users or admins can update profiles"
  ON public.profiles FOR UPDATE TO authenticated
  USING ((select auth.uid()) = id OR is_admin())
  WITH CHECK ((select auth.uid()) = id OR is_admin());

-- rankings
DROP POLICY IF EXISTS "Published ballots or own ballots are readable" ON public.rankings;
DROP POLICY IF EXISTS "Users can insert own ballots" ON public.rankings;
DROP POLICY IF EXISTS "Admins can update any ballot" ON public.rankings;
DROP POLICY IF EXISTS "Users can update own ballots when edition is open" ON public.rankings;
DROP POLICY IF EXISTS "Admins can delete any ballot" ON public.rankings;
DROP POLICY IF EXISTS "Users can delete own draft ballots" ON public.rankings;
CREATE POLICY "Published rankings are readable by anon"
  ON public.rankings FOR SELECT TO anon
  USING (status = 'published'::text);
CREATE POLICY "Published or own rankings are readable by authenticated"
  ON public.rankings FOR SELECT TO authenticated
  USING (status = 'published'::text OR (select auth.uid()) = user_id);
CREATE POLICY "Users can insert own ballots"
  ON public.rankings FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND is_not_banned()
    AND is_app_enabled()
    AND status = 'draft'::text
    AND season_id IS NOT NULL
    AND is_allowlisted_for_league((SELECT s.league_id FROM public.seasons s WHERE s.id = rankings.season_id))
    AND EXISTS (
      SELECT 1 FROM public.editions e
      WHERE e.id = rankings.edition_id
        AND e.is_archived = false
        AND (rankings.ranking_type = 'player'::text OR e.is_players_only = false)
    )
  );
CREATE POLICY "Users or admins can update rankings"
  ON public.rankings FOR UPDATE TO authenticated
  USING (
    is_admin()
    OR (
      (select auth.uid()) = user_id
      AND is_not_banned()
      AND is_app_enabled()
      AND status = 'draft'::text
      AND season_id IS NOT NULL
      AND is_allowlisted_for_league((SELECT s.league_id FROM public.seasons s WHERE s.id = rankings.season_id))
      AND EXISTS (
        SELECT 1 FROM public.editions e
        WHERE e.id = rankings.edition_id
          AND e.is_archived = false
          AND (rankings.ranking_type = 'player'::text OR e.is_players_only = false)
      )
    )
  )
  WITH CHECK (
    is_admin()
    OR (
      (select auth.uid()) = user_id
      AND is_not_banned()
      AND is_app_enabled()
      AND status = 'draft'::text
      AND season_id IS NOT NULL
      AND is_allowlisted_for_league((SELECT s.league_id FROM public.seasons s WHERE s.id = rankings.season_id))
      AND EXISTS (
        SELECT 1 FROM public.editions e
        WHERE e.id = rankings.edition_id
          AND e.is_archived = false
          AND (rankings.ranking_type = 'player'::text OR e.is_players_only = false)
      )
    )
  );
CREATE POLICY "Users or admins can delete rankings"
  ON public.rankings FOR DELETE TO authenticated
  USING (
    is_admin()
    OR ((select auth.uid()) = user_id AND is_not_banned() AND is_app_enabled())
  );

-- ranking_entries
DROP POLICY IF EXISTS "Ballot entries readable if parent ballot is readable" ON public.ranking_entries;
DROP POLICY IF EXISTS "Users can insert entries for own ballots" ON public.ranking_entries;
DROP POLICY IF EXISTS "Users can update entries for own open ballots" ON public.ranking_entries;
DROP POLICY IF EXISTS "Users can delete entries for own open ballots" ON public.ranking_entries;
CREATE POLICY "Published ranking entries readable by anon"
  ON public.ranking_entries FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1 FROM public.rankings b
      WHERE b.id = ranking_entries.ranking_id AND b.status = 'published'::text
    )
  );
CREATE POLICY "Published or own ranking entries readable by authenticated"
  ON public.ranking_entries FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rankings b
      WHERE b.id = ranking_entries.ranking_id
        AND (b.status = 'published'::text OR b.user_id = (select auth.uid()))
    )
  );
CREATE POLICY "Users can insert entries for own ballots"
  ON public.ranking_entries FOR INSERT TO authenticated
  WITH CHECK (
    is_not_banned()
    AND is_app_enabled()
    AND EXISTS (
      SELECT 1 FROM public.rankings r
      JOIN public.editions e ON e.id = r.edition_id
      WHERE r.id = ranking_entries.ranking_id
        AND r.user_id = (select auth.uid())
        AND r.status = 'draft'::text
        AND r.season_id IS NOT NULL
        AND e.is_archived = false
        AND (r.ranking_type = 'player'::text OR e.is_players_only = false)
        AND is_allowlisted_for_league((SELECT s.league_id FROM public.seasons s WHERE s.id = r.season_id))
    )
  );
CREATE POLICY "Users can update entries for own open ballots"
  ON public.ranking_entries FOR UPDATE TO authenticated
  USING (
    is_not_banned()
    AND is_app_enabled()
    AND EXISTS (
      SELECT 1 FROM public.rankings r
      JOIN public.editions e ON e.id = r.edition_id
      WHERE r.id = ranking_entries.ranking_id
        AND r.user_id = (select auth.uid())
        AND r.status = 'draft'::text
        AND r.season_id IS NOT NULL
        AND e.is_archived = false
        AND (r.ranking_type = 'player'::text OR e.is_players_only = false)
        AND is_allowlisted_for_league((SELECT s.league_id FROM public.seasons s WHERE s.id = r.season_id))
    )
  );
CREATE POLICY "Users can delete entries for own open ballots"
  ON public.ranking_entries FOR DELETE TO authenticated
  USING (
    is_not_banned()
    AND is_app_enabled()
    AND EXISTS (
      SELECT 1 FROM public.rankings r
      JOIN public.editions e ON e.id = r.edition_id
      WHERE r.id = ranking_entries.ranking_id
        AND r.user_id = (select auth.uid())
        AND r.status = 'draft'::text
        AND r.season_id IS NOT NULL
        AND e.is_archived = false
        AND (r.ranking_type = 'player'::text OR e.is_players_only = false)
        AND is_allowlisted_for_league((SELECT s.league_id FROM public.seasons s WHERE s.id = r.season_id))
    )
  );

-- ranking_revisions
DROP POLICY IF EXISTS "Admins can read ranking_revisions" ON public.ranking_revisions;
DROP POLICY IF EXISTS "Admins can delete ranking_revisions" ON public.ranking_revisions;
CREATE POLICY "Admins can read ranking_revisions"
  ON public.ranking_revisions FOR SELECT TO authenticated
  USING (is_admin());
CREATE POLICY "Admins can delete ranking_revisions"
  ON public.ranking_revisions FOR DELETE TO authenticated
  USING (is_admin());

-- riot_player_stats
DROP POLICY IF EXISTS "Admins can manage riot_player_stats" ON public.riot_player_stats;
DROP POLICY IF EXISTS "Admins can delete riot_player_stats" ON public.riot_player_stats;
DROP POLICY IF EXISTS "Admins can insert riot_player_stats" ON public.riot_player_stats;
DROP POLICY IF EXISTS "Admins can read riot_player_stats" ON public.riot_player_stats;
DROP POLICY IF EXISTS "Public can read riot_player_stats" ON public.riot_player_stats;
DROP POLICY IF EXISTS "Admins can update riot_player_stats" ON public.riot_player_stats;
CREATE POLICY "Public can read riot_player_stats"
  ON public.riot_player_stats FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Admins insert riot_player_stats"
  ON public.riot_player_stats FOR INSERT TO authenticated
  WITH CHECK (is_admin());
CREATE POLICY "Admins update riot_player_stats"
  ON public.riot_player_stats FOR UPDATE TO authenticated
  USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "Admins delete riot_player_stats"
  ON public.riot_player_stats FOR DELETE TO authenticated
  USING (is_admin());

-- season_matches
DROP POLICY IF EXISTS "Operators manage season_matches" ON public.season_matches;
DROP POLICY IF EXISTS "Public can read season_matches" ON public.season_matches;
CREATE POLICY "Public can read season_matches"
  ON public.season_matches FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Operators insert season_matches"
  ON public.season_matches FOR INSERT TO authenticated
  WITH CHECK (
    is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = season_matches.season_id))
    AND EXISTS (SELECT 1 FROM public.divisions d WHERE d.id = season_matches.division_id AND d.season_id = season_matches.season_id)
    AND (team_a_id IS NULL OR EXISTS (SELECT 1 FROM public.teams ta JOIN public.divisions da ON da.id = ta.division_id WHERE ta.id = season_matches.team_a_id AND da.season_id = season_matches.season_id))
    AND (team_b_id IS NULL OR EXISTS (SELECT 1 FROM public.teams tb JOIN public.divisions db ON db.id = tb.division_id WHERE tb.id = season_matches.team_b_id AND db.season_id = season_matches.season_id))
  );
CREATE POLICY "Operators update season_matches"
  ON public.season_matches FOR UPDATE TO authenticated
  USING (
    is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = season_matches.season_id))
  )
  WITH CHECK (
    is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = season_matches.season_id))
    AND EXISTS (SELECT 1 FROM public.divisions d WHERE d.id = season_matches.division_id AND d.season_id = season_matches.season_id)
    AND (team_a_id IS NULL OR EXISTS (SELECT 1 FROM public.teams ta JOIN public.divisions da ON da.id = ta.division_id WHERE ta.id = season_matches.team_a_id AND da.season_id = season_matches.season_id))
    AND (team_b_id IS NULL OR EXISTS (SELECT 1 FROM public.teams tb JOIN public.divisions db ON db.id = tb.division_id WHERE tb.id = season_matches.team_b_id AND db.season_id = season_matches.season_id))
  );
CREATE POLICY "Operators delete season_matches"
  ON public.season_matches FOR DELETE TO authenticated
  USING (
    is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = season_matches.season_id))
  );

-- season_players
DROP POLICY IF EXISTS "Admins can manage season players" ON public.season_players;
DROP POLICY IF EXISTS "Operators can manage league season_players" ON public.season_players;
DROP POLICY IF EXISTS "Season players are publicly readable" ON public.season_players;
CREATE POLICY "Season players are publicly readable"
  ON public.season_players FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Admins or operators insert season_players"
  ON public.season_players FOR INSERT TO authenticated
  WITH CHECK (
    is_admin()
    OR is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = season_players.season_id))
  );
CREATE POLICY "Admins or operators update season_players"
  ON public.season_players FOR UPDATE TO authenticated
  USING (
    is_admin()
    OR is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = season_players.season_id))
  )
  WITH CHECK (
    is_admin()
    OR is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = season_players.season_id))
  );
CREATE POLICY "Admins or operators delete season_players"
  ON public.season_players FOR DELETE TO authenticated
  USING (
    is_admin()
    OR is_league_operator((SELECT s.league_id FROM public.seasons s WHERE s.id = season_players.season_id))
  );

-- seasons
DROP POLICY IF EXISTS "Admins manage seasons" ON public.seasons;
DROP POLICY IF EXISTS "Operators can manage league seasons" ON public.seasons;
DROP POLICY IF EXISTS "Seasons are publicly readable" ON public.seasons;
CREATE POLICY "Seasons are publicly readable"
  ON public.seasons FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Admins or operators insert seasons"
  ON public.seasons FOR INSERT TO authenticated
  WITH CHECK (is_admin() OR is_league_operator(league_id));
CREATE POLICY "Admins or operators update seasons"
  ON public.seasons FOR UPDATE TO authenticated
  USING (is_admin() OR is_league_operator(league_id))
  WITH CHECK (is_admin() OR is_league_operator(league_id));
CREATE POLICY "Admins or operators delete seasons"
  ON public.seasons FOR DELETE TO authenticated
  USING (is_admin() OR is_league_operator(league_id));

-- team_captains
DROP POLICY IF EXISTS "Operators manage team_captains" ON public.team_captains;
DROP POLICY IF EXISTS "Captains read own assignments" ON public.team_captains;
CREATE POLICY "Captains or operators read team_captains"
  ON public.team_captains FOR SELECT TO authenticated
  USING (
    is_league_operator((
      SELECT s.league_id
      FROM public.teams t
      JOIN public.divisions d ON d.id = t.division_id
      JOIN public.seasons s ON s.id = d.season_id
      WHERE t.id = team_captains.team_id
    ))
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (select auth.uid()) AND p.discord_id = team_captains.discord_id
    )
  );
CREATE POLICY "Operators insert team_captains"
  ON public.team_captains FOR INSERT TO authenticated
  WITH CHECK (
    is_league_operator((
      SELECT s.league_id
      FROM public.teams t
      JOIN public.divisions d ON d.id = t.division_id
      JOIN public.seasons s ON s.id = d.season_id
      WHERE t.id = team_captains.team_id
    ))
  );
CREATE POLICY "Operators update team_captains"
  ON public.team_captains FOR UPDATE TO authenticated
  USING (
    is_league_operator((
      SELECT s.league_id
      FROM public.teams t
      JOIN public.divisions d ON d.id = t.division_id
      JOIN public.seasons s ON s.id = d.season_id
      WHERE t.id = team_captains.team_id
    ))
  )
  WITH CHECK (
    is_league_operator((
      SELECT s.league_id
      FROM public.teams t
      JOIN public.divisions d ON d.id = t.division_id
      JOIN public.seasons s ON s.id = d.season_id
      WHERE t.id = team_captains.team_id
    ))
  );
CREATE POLICY "Operators delete team_captains"
  ON public.team_captains FOR DELETE TO authenticated
  USING (
    is_league_operator((
      SELECT s.league_id
      FROM public.teams t
      JOIN public.divisions d ON d.id = t.division_id
      JOIN public.seasons s ON s.id = d.season_id
      WHERE t.id = team_captains.team_id
    ))
  );

-- teams
DROP POLICY IF EXISTS "Admins manage teams" ON public.teams;
DROP POLICY IF EXISTS "Operators can manage league teams" ON public.teams;
DROP POLICY IF EXISTS "Teams are publicly readable" ON public.teams;
CREATE POLICY "Teams are publicly readable"
  ON public.teams FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Admins or operators insert teams"
  ON public.teams FOR INSERT TO authenticated
  WITH CHECK (
    is_admin()
    OR is_league_operator((
      SELECT s.league_id FROM public.divisions d
      JOIN public.seasons s ON s.id = d.season_id
      WHERE d.id = teams.division_id
    ))
  );
CREATE POLICY "Admins or operators update teams"
  ON public.teams FOR UPDATE TO authenticated
  USING (
    is_admin()
    OR is_league_operator((
      SELECT s.league_id FROM public.divisions d
      JOIN public.seasons s ON s.id = d.season_id
      WHERE d.id = teams.division_id
    ))
  )
  WITH CHECK (
    is_admin()
    OR is_league_operator((
      SELECT s.league_id FROM public.divisions d
      JOIN public.seasons s ON s.id = d.season_id
      WHERE d.id = teams.division_id
    ))
  );
CREATE POLICY "Admins or operators delete teams"
  ON public.teams FOR DELETE TO authenticated
  USING (
    is_admin()
    OR is_league_operator((
      SELECT s.league_id FROM public.divisions d
      JOIN public.seasons s ON s.id = d.season_id
      WHERE d.id = teams.division_id
    ))
  );

-- tournament_codes
DROP POLICY IF EXISTS "Captains and operators read tournament_codes" ON public.tournament_codes;
CREATE POLICY "Captains and operators read tournament_codes"
  ON public.tournament_codes FOR SELECT TO authenticated
  USING (
    is_league_operator((
      SELECT s.league_id
      FROM public.season_matches m
      JOIN public.seasons s ON s.id = m.season_id
      WHERE m.id = tournament_codes.match_id
    ))
    OR EXISTS (
      SELECT 1
      FROM public.season_matches m
      JOIN public.team_captains tc ON tc.team_id = m.team_a_id OR tc.team_id = m.team_b_id
      JOIN public.profiles p ON p.discord_id = tc.discord_id
      WHERE m.id = tournament_codes.match_id
        AND p.id = (select auth.uid())
    )
  );
