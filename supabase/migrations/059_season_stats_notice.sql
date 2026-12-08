-- 059_season_stats_notice.sql
-- Scope Stats Dashboard messages per season so each season/league operator
-- can publish or clear notices independently.

alter table public.seasons
  add column if not exists stats_notice text;

-- Backfill any existing live global stats_notice onto active non-archived season(s)
update public.seasons
set stats_notice = (
  select stats_notice from public.app_settings where id = 1
)
where is_active = true
  and coalesce(is_archived, false) = false
  and stats_notice is null
  and exists (
    select 1 from public.app_settings
    where id = 1 and stats_notice is not null and btrim(stats_notice) <> ''
  );
