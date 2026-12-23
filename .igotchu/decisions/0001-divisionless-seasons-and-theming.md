# ADR 0001: True Divisionless Seasons & 3-Tier Hierarchical Theming

- **Date:** 2026-12-23
- **Status:** Accepted
- **Owners:** Rankr Engineering

## Context

Previously, `public.teams.division_id` was `NOT NULL` with no `teams.season_id` column, and both `leagues.theme_key` and `divisions.theme_key` were `NOT NULL` (with `resolveDivisionTheme` falling back to purple `"baron"`). As a result:
1. Single-table leagues without divisions had to create a placeholder division (e.g., named after the league), creating redundant division pickers, `"• Division"` / `"• All Divisions"` headers, and indirect `teams -> divisions -> seasons` joins in RLS, stats loaders, Riot ingestion, and disaster-recovery snapshots.
2. Leagues and seasons could not independently define or omit themes, and divisions could not inherit themes from their season or league.

## Decision

1. **Direct `teams.season_id` + Nullable `teams.division_id` (Migration `071_divisionless_seasons.sql`):**
   - Added `teams.season_id uuid NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE` (backfilled from `divisions.season_id`, indexed on `(season_id)` and `(season_id, is_active, default_order)`).
   - Dropped `NOT NULL` on `teams.division_id` while retaining `ON DELETE CASCADE` for multi-division delete/snapshot consistency.
   - Added `BEFORE INSERT OR UPDATE` trigger `private.enforce_team_division_season_match()` to enforce `divisions.season_id = teams.season_id` at the DB layer and auto-fill `season_id` during deploy skew.
   - Updated RLS policies on `teams`, `team_captains`, and `season_matches` to scope directly via `teams.season_id` using `private.is_admin()` / `private.is_league_operator(...)`.
   - Left `draftday_*` tables untouched (they FK to `draftday_divisions`, not `public.divisions`).
2. **3-Tier Nullable Theming (`Division → Season → League → Rankr Default`):**
   - Added nullable `seasons.theme_key`; made `leagues.theme_key` and `divisions.theme_key` nullable with no default.
   - Introduced `DEFAULT_RANKR_THEME` (`key: "rankr"`, `default_logo_url: null`), `resolveEffectiveTheme()`, and `resolveEffectiveLogo()` in `utils/themes.ts`.
   - Moved theme management to a top-level league-scoped **Themes Studio** (`AdminThemesTab.tsx` + `ThemeColorControl.tsx`) and folded optional Divisions into **Leagues & Seasons** (`AdminSeasonsTab.tsx`), restoring Season Setup to 6 steps.
3. **Sandbox Conversion (`072_convert_sim4_divisionless.sql`):**
   - Losslessly converted `Sim 4` (`sim-preseason-open`) to 0 divisions (re-keying `playoff_brackets` to `"all"`) while keeping `Sim 2` single-division and `Season 4.5` / `Sim 1` / `Sim 3` multi-division.

## Consequences

- **Positive:** Eliminates placeholder divisions and indirect `divisions` joins across RLS, stats, Riot ingest, recovery snapshots, schedules, pick'ems, consensus, runback, and broadcast. Clean `<League> <Season>` headers and zero Baron theme leaks on non-SCDL/divisionless leagues.
- **Trade-offs / Invariants:** Any code creating a team must supply `season_id` (trigger auto-fills if `division_id` is provided). Deleting a division in a multi-division season still cascades its teams; converting an existing divisioned season to divisionless must null out `division_id` on child rows before deleting the division row.
