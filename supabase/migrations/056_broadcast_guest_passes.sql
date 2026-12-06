-- Temporary Broadcast Links (24h Reusable Guest Passes — No Discord Sign-In)
-- 1. public.broadcast_guest_passes: hashed secret tokens managed by Admins & League Operators
-- 2. public.broadcast_channels: allow nullable owner_id + guest_pass_id for guest-created channels

CREATE TABLE IF NOT EXISTS public.broadcast_guest_passes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  league_id uuid REFERENCES public.leagues(id) ON DELETE CASCADE,
  label text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  token_prefix text NOT NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_broadcast_guest_passes_league_id
  ON public.broadcast_guest_passes (league_id);
CREATE INDEX IF NOT EXISTS idx_broadcast_guest_passes_token_hash
  ON public.broadcast_guest_passes (token_hash);
CREATE INDEX IF NOT EXISTS idx_broadcast_guest_passes_expires_at
  ON public.broadcast_guest_passes (expires_at);

ALTER TABLE public.broadcast_guest_passes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "broadcast_guest_passes_manage" ON public.broadcast_guest_passes;
CREATE POLICY "broadcast_guest_passes_manage"
  ON public.broadcast_guest_passes
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.is_admin = true
    )
    OR (
      broadcast_guest_passes.league_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.league_operators lo
        JOIN public.profiles p ON p.discord_id = lo.discord_id
        WHERE p.id = (SELECT auth.uid())
          AND lo.league_id = broadcast_guest_passes.league_id
      )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.is_admin = true
    )
    OR (
      broadcast_guest_passes.league_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.league_operators lo
        JOIN public.profiles p ON p.discord_id = lo.discord_id
        WHERE p.id = (SELECT auth.uid())
          AND lo.league_id = broadcast_guest_passes.league_id
      )
    )
  );

ALTER TABLE public.broadcast_channels
  ALTER COLUMN owner_id DROP NOT NULL;

ALTER TABLE public.broadcast_channels
  ADD COLUMN IF NOT EXISTS guest_pass_id uuid REFERENCES public.broadcast_guest_passes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_broadcast_channels_guest_pass_id
  ON public.broadcast_channels (guest_pass_id);
