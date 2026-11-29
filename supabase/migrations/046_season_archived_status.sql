-- 046: Add 3-state season lifecycle (Inactive / Active / Archived)
-- Inactive: is_active = false, is_archived = false (Admin/Operations Console only)
-- Active:   is_active = true,  is_archived = false (Live public season)
-- Archived: is_active = false, is_archived = true  (Read-only Past Seasons archive)

alter table public.seasons
  add column if not exists is_archived boolean not null default false;

create index if not exists idx_seasons_status
  on public.seasons (is_active, is_archived, created_at desc);
