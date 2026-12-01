-- Broadcast Overlay Suite & Per-League Caster RBAC
-- 1. public.league_casters: per-league broadcast caster access managed by admins & operators
-- 2. public.broadcast_channels: independent multi-caster OBS overlay channels synced via Supabase Realtime

CREATE TABLE IF NOT EXISTS public.league_casters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  league_id uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE,
  discord_id text NOT NULL,
  label text,
  added_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (league_id, discord_id)
);

CREATE INDEX IF NOT EXISTS idx_league_casters_league_id ON public.league_casters (league_id);
CREATE INDEX IF NOT EXISTS idx_league_casters_discord_id ON public.league_casters (discord_id);

ALTER TABLE public.league_casters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "league_casters_select" ON public.league_casters;
CREATE POLICY "league_casters_select"
  ON public.league_casters
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND (p.is_admin = true OR p.discord_id = league_casters.discord_id)
    )
    OR EXISTS (
      SELECT 1 FROM public.league_operators lo
      JOIN public.profiles p ON p.discord_id = lo.discord_id
      WHERE p.id = (SELECT auth.uid())
        AND lo.league_id = league_casters.league_id
    )
  );

DROP POLICY IF EXISTS "league_casters_manage" ON public.league_casters;
CREATE POLICY "league_casters_manage"
  ON public.league_casters
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.is_admin = true
    )
    OR EXISTS (
      SELECT 1 FROM public.league_operators lo
      JOIN public.profiles p ON p.discord_id = lo.discord_id
      WHERE p.id = (SELECT auth.uid())
        AND lo.league_id = league_casters.league_id
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.is_admin = true
    )
    OR EXISTS (
      SELECT 1 FROM public.league_operators lo
      JOIN public.profiles p ON p.discord_id = lo.discord_id
      WHERE p.id = (SELECT auth.uid())
        AND lo.league_id = league_casters.league_id
    )
  );

CREATE TABLE IF NOT EXISTS public.broadcast_channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  league_id uuid REFERENCES public.leagues(id) ON DELETE SET NULL,
  season_id uuid REFERENCES public.seasons(id) ON DELETE SET NULL,
  division_id uuid REFERENCES public.divisions(id) ON DELETE SET NULL,
  team_a_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  team_b_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  best_of integer NOT NULL DEFAULT 3 CHECK (best_of IN (1, 3, 5)),
  round_label text,
  active_scene text NOT NULL DEFAULT 'hidden'
    CHECK (active_scene IN ('hidden', 'overview', 'lanes', 'draft', 'standings')),
  scene_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_broadcast_channels_owner_id ON public.broadcast_channels (owner_id);
CREATE INDEX IF NOT EXISTS idx_broadcast_channels_league_id ON public.broadcast_channels (league_id);

ALTER TABLE public.broadcast_channels ENABLE ROW LEVEL SECURITY;

-- Public SELECT allows unauthenticated OBS Browser Sources to read channel state and subscribe to Realtime.
-- Contains only public team/season/division IDs and active scene state (no PII or lobby codes).
DROP POLICY IF EXISTS "broadcast_channels_public_select" ON public.broadcast_channels;
CREATE POLICY "broadcast_channels_public_select"
  ON public.broadcast_channels
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "broadcast_channels_insert" ON public.broadcast_channels;
CREATE POLICY "broadcast_channels_insert"
  ON public.broadcast_channels
  FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "broadcast_channels_update" ON public.broadcast_channels;
CREATE POLICY "broadcast_channels_update"
  ON public.broadcast_channels
  FOR UPDATE
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.is_admin = true
    )
    OR (
      broadcast_channels.league_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.league_operators lo
        JOIN public.profiles p ON p.discord_id = lo.discord_id
        WHERE p.id = (SELECT auth.uid())
          AND lo.league_id = broadcast_channels.league_id
      )
    )
  )
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.is_admin = true
    )
    OR (
      broadcast_channels.league_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.league_operators lo
        JOIN public.profiles p ON p.discord_id = lo.discord_id
        WHERE p.id = (SELECT auth.uid())
          AND lo.league_id = broadcast_channels.league_id
      )
    )
  );

DROP POLICY IF EXISTS "broadcast_channels_delete" ON public.broadcast_channels;
CREATE POLICY "broadcast_channels_delete"
  ON public.broadcast_channels
  FOR DELETE
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.is_admin = true
    )
    OR (
      broadcast_channels.league_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.league_operators lo
        JOIN public.profiles p ON p.discord_id = lo.discord_id
        WHERE p.id = (SELECT auth.uid())
          AND lo.league_id = broadcast_channels.league_id
      )
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'broadcast_channels'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.broadcast_channels;
  END IF;
END $$;
