-- 043: Admin Recovery Snapshots (Cascade-Proof Pre-Delete Backups & 1-Click Undo)
-- Standalone table with NO cascading foreign keys to leagues/seasons/divisions/editions/teams
-- so deleting a parent entity never destroys its own recovery snapshot.

create table if not exists public.admin_recovery_snapshots (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (
    entity_type in (
      'league',
      'season',
      'division',
      'edition',
      'team',
      'manual_season_backup'
    )
  ),
  entity_id uuid not null,
  entity_name text not null,
  league_id uuid,
  summary jsonb not null default '{}'::jsonb,
  payload jsonb not null,
  restored_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_recovery_snapshots_recent
  on public.admin_recovery_snapshots (created_at desc);

create index if not exists idx_admin_recovery_snapshots_league
  on public.admin_recovery_snapshots (league_id, created_at desc);

alter table public.admin_recovery_snapshots enable row level security;

drop policy if exists "Operators read recovery snapshots" on public.admin_recovery_snapshots;
create policy "Operators read recovery snapshots"
  on public.admin_recovery_snapshots for select
  to authenticated
  using (
    public.is_admin()
    or (league_id is not null and public.is_league_operator(league_id))
  );

drop policy if exists "Operators delete recovery snapshots" on public.admin_recovery_snapshots;
create policy "Operators delete recovery snapshots"
  on public.admin_recovery_snapshots for delete
  to authenticated
  using (
    public.is_admin()
    or (league_id is not null and public.is_league_operator(league_id))
  );
