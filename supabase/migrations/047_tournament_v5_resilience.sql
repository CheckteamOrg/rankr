-- 047: Riot Tournament-V5 & Match-V5 ingestion resilience
-- Adds per-season riot_tournament_id caching, soft-superseded tournament codes,
-- ingestion tracking/error columns, and match_id/game_number/source on league_game_participants.

alter table public.seasons
  add column if not exists riot_tournament_id text;

alter table public.tournament_codes
  drop constraint if exists tournament_codes_match_id_game_number_key;

alter table public.tournament_codes
  drop constraint if exists tournament_codes_status_check;

alter table public.tournament_codes
  add constraint tournament_codes_status_check
  check (status in ('generated', 'used', 'completed', 'superseded'));

alter table public.tournament_codes
  add column if not exists superseded_at timestamptz,
  add column if not exists ingested_at timestamptz,
  add column if not exists ingest_error text;

create unique index if not exists idx_tournament_codes_active_slot
  on public.tournament_codes(match_id, game_number)
  where status <> 'superseded';

create index if not exists idx_tournament_codes_code
  on public.tournament_codes(code);

alter table public.league_game_participants
  add column if not exists match_id uuid references public.season_matches(id) on delete set null,
  add column if not exists game_number integer,
  add column if not exists source text not null default 'manual';

create index if not exists idx_league_game_participants_match
  on public.league_game_participants(match_id, game_number);
