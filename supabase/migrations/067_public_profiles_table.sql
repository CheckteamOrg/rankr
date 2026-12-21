-- 067: Convert public.public_profiles from a SECURITY DEFINER view into a
-- trigger-synced table with explicit RLS (eliminates lint 0010_security_definer_view
-- while preserving exact public_profiles table/column names and anon reads).
-- Apply via `npx supabase db push` (or Supabase SQL Editor) because it drops the view.

drop view if exists public.public_profiles;

create table if not exists public.public_profiles (
  id uuid primary key references public.profiles(id) on delete cascade,
  username text not null default 'Discord User',
  avatar_url text,
  backup_avatar_url text
);

insert into public.public_profiles (id, username, avatar_url, backup_avatar_url)
select id, coalesce(username, 'Discord User'), avatar_url, backup_avatar_url
from public.profiles
on conflict (id) do update set
  username = excluded.username,
  avatar_url = excluded.avatar_url,
  backup_avatar_url = excluded.backup_avatar_url;

alter table public.public_profiles enable row level security;

drop policy if exists "Public profiles are readable by everyone" on public.public_profiles;
create policy "Public profiles are readable by everyone"
  on public.public_profiles
  for select
  to anon, authenticated
  using (true);

revoke all on table public.public_profiles from public, anon, authenticated;
grant select on table public.public_profiles to anon, authenticated;
grant all on table public.public_profiles to service_role;

create or replace function private.sync_public_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'DELETE' then
    delete from public.public_profiles where id = OLD.id;
    return OLD;
  end if;

  insert into public.public_profiles (id, username, avatar_url, backup_avatar_url)
  values (
    NEW.id,
    coalesce(NEW.username, 'Discord User'),
    NEW.avatar_url,
    NEW.backup_avatar_url
  )
  on conflict (id) do update set
    username = excluded.username,
    avatar_url = excluded.avatar_url,
    backup_avatar_url = excluded.backup_avatar_url;

  return NEW;
end;
$$;

drop trigger if exists trg_sync_public_profile on public.profiles;
create trigger trg_sync_public_profile
  after insert or update of username, avatar_url, backup_avatar_url or delete
  on public.profiles
  for each row
  execute function private.sync_public_profile();
