ALTER TABLE public.broadcast_guest_passes
  ADD COLUMN IF NOT EXISTS token_encrypted text;
