-- 070_pickems_and_crystal_ball.sql
-- Adds Weekly Match Pick'ems, Playoff Bracket Challenge, and Season Crystal Ball tables
-- with strict server-enforced write boundaries, pre-lock pick privacy RLS, and covering indexes.

-- 1. Per-season Pick'ems configuration
create table if not exists public.pickem_configs (
  season_id uuid primary key references public.seasons(id) on delete cascade,
  match_pickems_enabled boolean not null default true,
  bracket_enabled boolean not null default true,
  crystal_ball_enabled boolean not null default false,
  lock_mode text not null default 'per_match'
    check (lock_mode in ('per_match', 'per_round', 'preseason')),
  preseason_lock_at timestamptz,
  bracket_lock_at timestamptz,
  scoring_rules jsonb not null default '{"matchWinner":1,"exactSeriesScore":1,"bracketRoundPoints":[2,4,6,8]}'::jsonb,
  manual_locked_rounds jsonb not null default '[]'::jsonb,
  manual_locked_match_ids jsonb not null default '[]'::jsonb,
  require_allowlist boolean not null default false,
  show_prelock_split boolean not null default true,
  min_entries_for_split integer not null default 5
    check (min_entries_for_split >= 1 and min_entries_for_split <= 100),
  crystal_ball_finalized_at timestamptz,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_pickem_configs_updated_by
  on public.pickem_configs(updated_by)
  where updated_by is not null;

-- 2. Weekly / Stage Match Pick'ems
create table if not exists public.pickem_match_picks (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  division_id uuid references public.divisions(id) on delete cascade,
  match_id uuid not null references public.season_matches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  picked_team_id uuid not null references public.teams(id) on delete cascade,
  picked_score_a integer check (picked_score_a is null or (picked_score_a >= 0 and picked_score_a <= 5)),
  picked_score_b integer check (picked_score_b is null or (picked_score_b >= 0 and picked_score_b <= 5)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pickem_match_picks_user_match_unique unique (user_id, match_id),
  constraint pickem_match_picks_score_pair check (
    (picked_score_a is null and picked_score_b is null)
    or (picked_score_a is not null and picked_score_b is not null)
  )
);

create index if not exists idx_pickem_match_picks_season_match
  on public.pickem_match_picks(season_id, match_id);
create index if not exists idx_pickem_match_picks_season_user
  on public.pickem_match_picks(season_id, user_id);
create index if not exists idx_pickem_match_picks_match_id
  on public.pickem_match_picks(match_id);
create index if not exists idx_pickem_match_picks_picked_team
  on public.pickem_match_picks(picked_team_id);
create index if not exists idx_pickem_match_picks_division_id
  on public.pickem_match_picks(division_id)
  where division_id is not null;

-- 3. Playoff Bracket Challenge entries
create table if not exists public.pickem_bracket_picks (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  division_scope text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  picks jsonb not null default '{}'::jsonb,
  champion_team_id uuid references public.teams(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pickem_bracket_picks_user_scope_unique unique (user_id, season_id, division_scope)
);

create index if not exists idx_pickem_bracket_picks_season_scope
  on public.pickem_bracket_picks(season_id, division_scope);
create index if not exists idx_pickem_bracket_picks_user
  on public.pickem_bracket_picks(user_id);
create index if not exists idx_pickem_bracket_picks_champion
  on public.pickem_bracket_picks(champion_team_id)
  where champion_team_id is not null;

-- 4. Crystal Ball questions (per season / optional division)
create table if not exists public.crystal_ball_questions (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  division_id uuid references public.divisions(id) on delete cascade,
  sort_order integer not null default 0,
  category text not null
    check (category in ('standings', 'team', 'player_stat', 'champion_meta', 'award')),
  prompt text not null check (char_length(trim(prompt)) between 1 and 180),
  answer_type text not null
    check (answer_type in ('team', 'player', 'champion', 'standings_rank')),
  stat_metric text,
  role_filter text check (role_filter is null or role_filter in ('Top', 'Jungle', 'Mid', 'Bot', 'Support')),
  points_config jsonb not null default '{"exact":2}'::jsonb,
  manual_answer jsonb,
  is_locked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_crystal_ball_questions_season_div
  on public.crystal_ball_questions(season_id, division_id, sort_order);

-- 5. Crystal Ball user picks
create table if not exists public.crystal_ball_picks (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  question_id uuid not null references public.crystal_ball_questions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  picked_value text not null check (char_length(trim(picked_value)) between 1 and 160),
  picked_label_snapshot text not null check (char_length(trim(picked_label_snapshot)) between 1 and 160),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crystal_ball_picks_user_question_unique unique (user_id, question_id)
);

create index if not exists idx_crystal_ball_picks_season_question
  on public.crystal_ball_picks(season_id, question_id);
create index if not exists idx_crystal_ball_picks_season_user
  on public.crystal_ball_picks(season_id, user_id);
create index if not exists idx_crystal_ball_picks_question_id
  on public.crystal_ball_picks(question_id);

-- Row-Level Security
alter table public.pickem_configs enable row level security;
alter table public.pickem_match_picks enable row level security;
alter table public.pickem_bracket_picks enable row level security;
alter table public.crystal_ball_questions enable row level security;
alter table public.crystal_ball_picks enable row level security;

-- pickem_configs: public read, admin/operator manage
drop policy if exists "Public can read pickem_configs" on public.pickem_configs;
create policy "Public can read pickem_configs"
  on public.pickem_configs for select
  to anon, authenticated
  using (true);

drop policy if exists "Admins or operators insert pickem_configs" on public.pickem_configs;
create policy "Admins or operators insert pickem_configs"
  on public.pickem_configs for insert
  to authenticated
  with check (
    private.is_admin()
    or private.is_league_operator(
      (select s.league_id from public.seasons s where s.id = pickem_configs.season_id)
    )
  );

drop policy if exists "Admins or operators update pickem_configs" on public.pickem_configs;
create policy "Admins or operators update pickem_configs"
  on public.pickem_configs for update
  to authenticated
  using (
    private.is_admin()
    or private.is_league_operator(
      (select s.league_id from public.seasons s where s.id = pickem_configs.season_id)
    )
  )
  with check (
    private.is_admin()
    or private.is_league_operator(
      (select s.league_id from public.seasons s where s.id = pickem_configs.season_id)
    )
  );

drop policy if exists "Admins or operators delete pickem_configs" on public.pickem_configs;
create policy "Admins or operators delete pickem_configs"
  on public.pickem_configs for delete
  to authenticated
  using (
    private.is_admin()
    or private.is_league_operator(
      (select s.league_id from public.seasons s where s.id = pickem_configs.season_id)
    )
  );

-- crystal_ball_questions: public read, admin/operator manage
drop policy if exists "Public can read crystal_ball_questions" on public.crystal_ball_questions;
create policy "Public can read crystal_ball_questions"
  on public.crystal_ball_questions for select
  to anon, authenticated
  using (true);

drop policy if exists "Admins or operators insert crystal_ball_questions" on public.crystal_ball_questions;
create policy "Admins or operators insert crystal_ball_questions"
  on public.crystal_ball_questions for insert
  to authenticated
  with check (
    private.is_admin()
    or private.is_league_operator(
      (select s.league_id from public.seasons s where s.id = crystal_ball_questions.season_id)
    )
  );

drop policy if exists "Admins or operators update crystal_ball_questions" on public.crystal_ball_questions;
create policy "Admins or operators update crystal_ball_questions"
  on public.crystal_ball_questions for update
  to authenticated
  using (
    private.is_admin()
    or private.is_league_operator(
      (select s.league_id from public.seasons s where s.id = crystal_ball_questions.season_id)
    )
  )
  with check (
    private.is_admin()
    or private.is_league_operator(
      (select s.league_id from public.seasons s where s.id = crystal_ball_questions.season_id)
    )
  );

drop policy if exists "Admins or operators delete crystal_ball_questions" on public.crystal_ball_questions;
create policy "Admins or operators delete crystal_ball_questions"
  on public.crystal_ball_questions for delete
  to authenticated
  using (
    private.is_admin()
    or private.is_league_operator(
      (select s.league_id from public.seasons s where s.id = crystal_ball_questions.season_id)
    )
  );

-- User pick tables: owner or admin/operator SELECT only (pre-lock privacy).
-- Writes are strictly server-authorized through Next.js API route handlers (service role)
-- so lock timestamps, ban checks, and option validation cannot be bypassed via REST.

drop policy if exists "Owner or operator can read pickem_match_picks" on public.pickem_match_picks;
create policy "Owner or operator can read pickem_match_picks"
  on public.pickem_match_picks for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or private.is_admin()
    or private.is_league_operator(
      (select s.league_id from public.seasons s where s.id = pickem_match_picks.season_id)
    )
  );

drop policy if exists "Owner or operator can read pickem_bracket_picks" on public.pickem_bracket_picks;
create policy "Owner or operator can read pickem_bracket_picks"
  on public.pickem_bracket_picks for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or private.is_admin()
    or private.is_league_operator(
      (select s.league_id from public.seasons s where s.id = pickem_bracket_picks.season_id)
    )
  );

drop policy if exists "Owner or operator can read crystal_ball_picks" on public.crystal_ball_picks;
create policy "Owner or operator can read crystal_ball_picks"
  on public.crystal_ball_picks for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or private.is_admin()
    or private.is_league_operator(
      (select s.league_id from public.seasons s where s.id = crystal_ball_picks.season_id)
    )
  );
