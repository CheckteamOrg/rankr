# Rankr Architecture

Rankr is a Next.js 15 (App Router, React 19, Tailwind CSS v4) platform for amateur competitive League of Legends communities, built on Supabase (Auth, Postgres, Storage).

## Routes

### Public & Content Routes
- `/` (`app/(home)/page.tsx`): Cached homepage featuring season stats highlight, Top Teams, and recent community content.
- `/browse` (`app/browse/page.tsx`): Paginated explorer (`components/ContentListGrid.tsx`) with edition/league/type filters.
- `/consensus` (`app/consensus/page.tsx`): Aggregated consensus rankings, community tier views, and graded edition Receipts (`utils/consensusData.ts`, `utils/receiptsServer.ts`).
- `/create`: Ranking, player tier list, champion pool, and blog creation workspace (`components/CreateWorkspace.tsx`, lazy-loaded editors).
- `/rankings/[id]`, `/tierlist/[id]`, `/blog/[id]`: Public share pages (`utils/rankingPageLoader.ts`, `components/RankingOverlayControls.tsx`, `hooks/useOverlayEditor.ts`).
- `/past-seasons`: Historical archived seasons index.
- `/rankr-rating`: Rankr Rating methodology & formula breakdown.
- `/privacy`, `/terms`, `/contact`: Static legal & contact pages.

### Public & Admin Stats Routes
- Public: `/stats`, `/stats/team/[teamId]`, `/stats/player/[playerKey]`, `/stats/champion/[name]`, `/stats/match/[seriesKey]`, `/stats/matchup`, `/stats/matchup/[matchId]`, `/stats/runback`.
- Admin (full draft/scouting controls): `/admin/stats`, `/admin/stats/team/[teamId]`, `/admin/stats/player/[playerKey]`, `/admin/stats/match/[seriesKey]`.
- Route helpers live in `utils/statsLinks.ts` (`statsHref`, `teamStatsHref`, `playerStatsHref`, `championStatsHref`, `matchStatsHref`, `matchupStatsHref`, `runbackHref`) and preserve `?season=...&division=...`.
- Segment error boundaries live at `app/error.tsx`, `app/global-error.tsx`, `app/stats/error.tsx`, `app/schedules/error.tsx`, and `app/broadcast/error.tsx`.

### Broadcast Studio & Live OBS Overlays
- `/broadcast` (`app/broadcast/page.tsx`, `components/broadcast/BroadcastStudioClient.tsx`): Producer Control Deck for Site Admins, League Operators, `league_casters`, and signed guest-pass casters; supports shared league channels (`is_shared`), operator matchup locks (`is_match_locked`), and per-player `subbedOut` toggles.
- `/broadcast/demo` (`app/broadcast/demo/page.tsx`): Public, zero-persistence interactive sandbox with real league stats.
- `/broadcast/guide` (`app/broadcast/guide/page.tsx`): Caster & OBS Setup Guide.
- `/overlay/live` (`app/overlay/live/page.tsx`, `components/broadcast/LiveOverlayClient.tsx`, `LiveOverlayCanvas.tsx`, `components/broadcast/scenes/{OverlayPrimitives.tsx,bracketBuilder.ts,StandingsBracketScene.tsx}`): Transparent 1920×1080 OBS Browser Source (auto-scales to any 16:9 canvas) synced via Supabase Realtime on `broadcast_channels`.
- APIs & loaders: `/api/broadcast/channel` (`GET`/`POST`/`PATCH`/`DELETE`), `/api/broadcast/guest-passes`, `/api/broadcast/payload` (`GET`), `utils/broadcastPayloadServer.ts`.

### Utility & Admin Console Routes
- `/my-content`: Authenticated creator content history & draft/published management.
- `/schedules` (`app/schedules/page.tsx`, `components/schedules/SchedulesHub.tsx`, `components/schedules/DivisionScheduleView.tsx`, `components/schedules/scheduleTypes.ts`): Public Schedules & Team Hub (division schedule, match history, scouting links, inline Pick'ems community split bars) with Tournament Lobby Code generation gated to Site Admins, League Operators, and assigned Team Captains.
- `/pickems` (`app/pickems/page.tsx`, `components/pickems/{PickemsHub,WeeklyPicksPanel,BracketChallengePanel,CrystalBallPanel,PickemsLeaderboardPanel,PickemShareCardModal}.tsx`): Public Weekly Match Pick'ems, Playoff Bracket Challenge, Season Crystal Ball, Leaderboard, and PNG Share Cards (`utils/pickemsScoring.ts`, `utils/pickemsBracketEngine.ts`, `utils/pickemsCrystalBall.ts`, `utils/pickemsServer.ts`).
- `/admin`, `/admin/users`, `/admin/published-content` (`components/AdminPublishedContentLog.tsx`): League/season/optional-division/team/player/schedule/pickems/moderation/recovery management (`components/AdminDashboard.tsx`, 6-step Season Setup + inline Divisions in `AdminSeasonsTab.tsx` + top-level league-scoped Themes Studio in `AdminThemesTab.tsx` / `ThemeColorControl.tsx`, with lazy-loaded secondary tabs including `components/admin/AdminPickemsTab.tsx`).

## RBAC & Server Auth (`utils/supabase/serverAuth.ts`, `utils/apiAuth.ts`, `utils/allowlist.ts`)
- `getServerAuthContext()` (wrapped in `React.cache()`): resolves `user`, `profile`, `discordId`, `isAdmin`, `realIsAdmin`, `viewAs`, `isBanned`, `operatorLeagueIds`, `isOperator`, and `hasMatchHubAccess`.
- `requireAdminOrOperator()` & `parseJsonBody()` (`utils/apiAuth.ts`): shared route-handler guard and JSON parser for admin/operator API endpoints.
- `getCaptainTeamIds(supabase, discordId, auth)` & `getCasterLeagueIds(supabase, discordId, auth)`: opt-in queries for `team_captains` (`/schedules`, `/api/matches/tournament-code`) and `league_casters` (`/broadcast`, `/api/broadcast/channel`).
- `assertSeasonOperatorAccess(auth, supabase, seasonId)`: verifies Site Admin OR League Operator belonging to the season's league.
- RLS-only `SECURITY DEFINER` Postgres helpers live in the non-exposed `private` schema (`066_private_rls_helpers.sql`).
- Multi-tenant subdomain scoping seam lives in `utils/leagueScope.ts` (`extractLeagueSubdomain`, `RESERVED_SUBDOMAINS`, `filterSeasonsByLeagueScope`).
- Access hierarchy:
  1. **Site Admin** (`profiles.is_admin`) — global console, user/operator assignment, settings, published content.
  2. **League Operator** (`league_operators`) — season/schedule/team/player/stats management and league creator allowlists for assigned leagues.
  3. **Approved Creator** (`allowed_discord_users` globally, `league_allowed_users` per league when not open to all) — publish rankings/tier lists/champion pools/blogs.
  4. **Team Captain** (`team_captains`) — `/schedules` hub and tournament code generation for scheduled matches.

## Publishing, Moderation & Profiles
- `app/api/publish/route.ts` (thin dispatcher) + `utils/publish/{permissions.ts,overlays.ts,blog.ts,rankings.ts,mutations.ts}` handle server-authorized create/update/delete/patch for rankings, tier lists, champion pools, overlays, and blog posts (`enforce allowlist + edition open/archive lock + ownership/admin checks + content moderation`).
- `utils/contentModerationServer.ts`, `utils/moderationServer.ts`, and `/api/moderation/check`: enforce built-in + custom moderation rules and Discord alerts (with explicit outbound timeouts).
- `utils/sanitizeUrl.ts`: validates/normalizes external/media links before persistence or rendering (`BlogMarkdown.tsx`, `StatsDataCredits.tsx`, editors).
- `utils/publicProfiles.ts`: resolves public creator attribution (`id, username, avatar_url, backup_avatar_url`) via trigger-synced `public_profiles` table (`067_public_profiles_table.sql`) with safe fallback.
- `utils/supabase/server.ts`: single source of truth for `createClient`, `createPublicClient`, `createServiceClient`, and `tryCreateServiceClient`.

## Stats Data Pipeline, Modular Formats & Cache Tags
- Modular seasons, optional divisions & 3-tier theming: seasons may run with `0` divisions (truly divisionless via `teams.season_id NOT NULL` and nullable `teams.division_id`, migration `071`), `1` division, or `2+` divisions; color themes cascade `Division → Season → League → DEFAULT_RANKR_THEME` (`utils/themes.ts`, `utils/colorUtils.ts`, nullable `theme_key` on `leagues`/`seasons`/`divisions`); per-season feature toggles (`seasons.enabled_features`: `content`, `schedules`, `standings`, `scouting`, `playerStats`, `pickems` via `utils/seasonFeatures.ts`), manual series results (`utils/manualSeriesResults.ts`), Round Robin & Swiss regular seasons (`utils/swissEngine.ts`, `components/stats/SwissStandingsView.tsx`), Fearless Draft flag, editable/cross-division (`playoff_brackets["all"]`, nullable `season_matches.division_id`) & 4/6/8-team single/double elimination brackets (`utils/playoffBrackets.ts`).
- Data ingestion & analysis: `utils/leagueStats.ts`, `utils/leagueStatsTypes.ts`, `utils/stats/csvParser.ts`, `utils/draftImporter.ts`, `utils/riotTypes.ts`, `utils/riotApi.ts`, `utils/riotStatsAggregation.ts`, `utils/riotStatsServer.ts`, `utils/frozenSeasonStats.ts`, `utils/statsOverview.ts`, `utils/lolalyticsMatchups.ts`, `utils/matchupAnalysis.ts`, `utils/matchupPageLoader.ts`, `utils/runbackEngine.ts`, `utils/runback/{types.ts,helpers.ts,highlights.ts}`, `utils/runbackServer.ts`.
- Precomputed `riot_player_stats` summary columns (`solo_top_prio_by_role`, `solo_champs_by_role`, `solo_role_counts` from migration `065`) allow team, matchup, and broadcast pages to load lightweight ~670 B summaries instead of 33 KB+ raw `matches` JSONB arrays; full `matches` are fetched only on `/stats/player/[playerKey]`.
- Admin & webhook endpoints:
  - `/api/admin/league-sheet-stats` (legacy alias `/api/admin/scdl-sheet-stats`), `/api/admin/import-drafts`, `/api/admin/import-matches`, `/api/admin/ingest-riot-match`, `/api/admin/riot-sync`, `/api/admin/season-stats-freeze`, `/api/admin/snapshots`, `/api/admin/delete-entity`, `/api/admin/stats-notice`, `/api/admin/revalidate-stats`
  - `/api/matches/tournament-code`, `/api/webhooks/riot-tournament`, `/api/recent-content`, `/api/champions`, `/api/champions/matchups`
  - `/api/pickems/{picks,bracket,crystal-ball,user-card}`, `/api/admin/pickems/{config,crystal-ball}`
- **Tag-Epoch + In-Process Memory Cache (`utils/serverMemoryCache.ts`)**: Heavy stats, league sheet rows, Riot player summaries, Runback, Pick'ems, consensus, home, and config loaders are cached in a `globalThis`-shared bounded in-process LRU + TTL + single-flight cache (`getOrComputeMemory`). Each cache watches 1-unit (~30-byte) `unstable_cache` tag-epoch markers (`revalidate: 86400`), preserving instant cross-instance invalidation via `revalidateTag(...)` from `/api/admin/revalidate-stats`, `/api/publish`, and `/api/pickems/*` without writing multi-hundred-KB payloads or triggering nested `unstable_cache` cascades in Vercel Runtime Cache:
  - Tags: `app-settings`, `home-stats`, `browse-content`, `consensus-data`, `public-stats`, `match-drafts`, `pickems-data`.
