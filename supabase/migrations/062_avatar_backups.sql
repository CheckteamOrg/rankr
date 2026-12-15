-- 062: Backup user avatars in Supabase Storage (`user-avatars` bucket)
-- Mirrors Discord CDN avatars on sign-in so stale 404 Discord hashes fall back to the user's previously cached icon.

alter table public.profiles
  add column if not exists backup_avatar_url text;

create or replace view public.public_profiles
with (security_invoker = false)
as
select
  id,
  username,
  avatar_url,
  backup_avatar_url
from public.profiles;

grant select on public.public_profiles to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'user-avatars',
  'user-avatars',
  true,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = true,
  file_size_limit = 2097152,
  allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
