-- 048: Allow stats_data_backup entity_type in admin_recovery_snapshots
alter table public.admin_recovery_snapshots
  drop constraint if exists admin_recovery_snapshots_entity_type_check;

alter table public.admin_recovery_snapshots
  add constraint admin_recovery_snapshots_entity_type_check
  check (
    entity_type in (
      'league',
      'season',
      'division',
      'edition',
      'team',
      'manual_season_backup',
      'stats_data_backup'
    )
  );
