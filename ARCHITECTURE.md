# Rankr Architecture

Rankr is a Next.js 15 (App Router, React 19, Tailwind CSS v4) platform for amateur competitive League of Legends communities, built on Supabase (Auth, Postgres, Storage).

## Routes

### Public & Content Routes
- `/` (`app/(home)/page.tsx`): Cached homepage featuring season stats highlight, Top Teams, and recent community content.
- `/browse` (`app/browse/page.tsx`): Paginated explorer (`components/ContentListGrid.tsx`) with edition/league/type filters.
- `/consensus` (`app/consensus/page.tsx`): Aggregated consensus rankings & community tier views (`utils/consensusData.ts`).
- `/rank`, `/create`: Ranking & blog creation workspace (`components/CreateWorkspace.tsx`, lazy-loaded editors).
- `/rankings/[id]`, `/tierlist/[id]`, `/blog/[id]`: Public share pages (`utils/rankingPageLoader.ts`, `components/RankingOverlayControls.tsx`, `hooks/useOverlayEditor.ts`).
- `/ballot/[id]` (`app/ballot/[id]/page.tsx`): Legacy permanent redirect to `/rankings/[id]` or `/tierlist/[id]` — preserve.
- `/blog` (`app/blog/page.tsx`): Redirects to `/browse?type=blog`.
- `/privacy`, `/terms`, `/contact`: Static legal & contact pages.

### Public & Admin Stats Routes
- Public: `/stats`, `/stats/team/[teamId]`, `/stats/player/[playerKey]`, `/stats/champion/[name]`, `/stats/match/[seriesKey]`, `/stats/matchup`, `/stats/matchup/[matchId]`.
- Admin (full draft/scouting controls): `/admin/stats`, `/admin/stats/team/[teamId]`, `/admin/stats/player/[playerKey]`, `/admin/stats/match/[seriesKey]`.
- Route helpers live in `utils/statsLinks.ts` (`statsHref`, `teamStatsHref`, `playerStatsHref`, `championStatsHref`, `matchStatsHref`, `matchupStatsHref`) and preserve `?season=...&div=...`.

### Broadcast Studio & Live OBS Overlays
- `/broadcast` (`app/broadcast/page.tsx`, `components/broadcast/BroadcastStudioClient.tsx`): Producer Control Deck for Site Admins, League Operators, and `league_casters`; supports shared league channels (`is_shared`), operator matchup locks (`is_match_locked`), and per-player `subbedOut` toggles.
- `/broadcast/demo` (`app/broadcast/demo/page.tsx`): Public, zero-persistence interactive sandbox with real league stats.
- `/broadcast/guide` (`app/broadcast/guide/page.tsx`): Caster & OBS Setup Guide.
- `/overlay/live` (`app/overlay/live/page.tsx`, `components/broadcast/LiveOverlayClient.tsx`, `LiveOverlayCanvas.tsx`): Transparent 1920×1080 OBS Browser Source (auto-scales to any 16:9 canvas) synced via Supabase Realtime on `broadcast_channels`.
- APIs & loaders: `/api/broadcast/channel` (`GET`/`POST`/`PATCH`/`DELETE`), `/api/broadcast/payload` (`GET`), `utils/broadcastPayloadServer.ts`.

### Utility & Admin Console Routes
- `/my-history`, `/my-rankings`: Authenticated creator history & draft/published management.
- `/team-hub` (`app/team-hub/page.tsx`, `components/matches/TeamMatchHub.tsx`): Public Team Hub (schedules, match history, scouting links) with Tournament Lobby Code generation gated to Site Admins, League Operators, and assigned Team Captains. `/matches` redirects to `/team-hub`.
- `/admin`, `/admin/users`, `/admin/publishings`: League/season/division/team/player/schedule/moderation management (`components/AdminDashboard.tsx`).

## RBAC & Server Auth (`utils/supabase/serverAuth.ts`, `utils/allowlist.ts`)
- `getServerAuthContext()` (wrapped in `React.cache()`): resolves `user`, `profile`, `discordId`, `isAdmin`, `isBanned`, `operatorLeagueIds`, `isOperator`, and `hasMatchHubAccess`.
- `getCaptainTeamIds(supabase, discordId)` & `getCasterLeagueIds(supabase, discordId, auth)`: opt-in queries for `team_captains` (`/team-hub`, `/api/matches/tournament-code`) and `league_casters` (`/broadcast`, `/api/broadcast/channel`).
- `assertSeasonOperatorAccess(auth, supabase, seasonId)`: verifies Site Admin OR League Operator belonging to the season's league.
- Access hierarchy:
  1. **Site Admin** (`profiles.is_admin`) — global console, user/operator assignment, settings, publishings.
  2. **League Operator** (`league_operators`) — season/schedule/team/player/stats management and league creator allowlists for assigned leagues.
  3. **Approved Creator** (`allowed_discord_users` globally, `league_allowed_users` per league when not open to all) — publish rankings/tier lists/champion pools/blogs.
  4. **Team Captain** (`team_captains`) — `/matches` hub and tournament code generation for scheduled matches.

## Publishing, Moderation & Profiles
- `app/api/publish/route.ts` handles server-authorized create/update/delete for rankings, tier lists, champion pools, and blog posts (`enforce allowlist + edition open/archive lock + ownership/admin checks + content moderation`).
- `utils/contentModerationServer.ts` & `/api/moderation/check`: enforce built-in + custom moderation rules.
- `utils/sanitizeUrl.ts`: validates/normalizes external/media links before persistence or rendering (`BlogMarkdown.tsx`, `StatsDataCredits.tsx`, editors).
- `utils/publicProfiles.ts`: resolves public creator attribution (`id, username, avatar_url`) via `public_profiles` view (`supabase/migrations/039_security_hardening.sql`) with safe fallback.

## Stats Data Pipeline & Cache Tags
- Data ingestion & analysis: `utils/leagueStats.ts`, `utils/draftImporter.ts`, `utils/riotStatsAggregation.ts`, `utils/riotStatsServer.ts`, `utils/statsOverview.ts`, `utils/lolalyticsMatchups.ts`, `utils/matchupAnalysis.ts`, `utils/matchupPageLoader.ts`, `utils/matchupUi.tsx`.
- Admin & webhook endpoints:
  - `/api/admin/scdl-sheet-stats`, `/api/admin/import-drafts`, `/api/admin/import-matches`, `/api/admin/riot-sync`, `/api/admin/stats-notice`
  - `/api/matches/tournament-code`, `/api/webhooks/riot-tournament`, `/api/recent-content`, `/api/champions`, `/api/champions/matchups`
- `unstable_cache` tags invalidated by `/api/admin/revalidate-stats` and `/api/publish`:
  - `app-settings`, `home-stats`, `browse-content`, `consensus-data`, `public-stats`, `match-drafts`.

## Component Modularization & Shared Utilities
- `components/StatsDashboard.tsx` composes `components/stats/{StatsAdminControls,StatsDivisionTab,StatsPlayersTab,StatsTeamsTab,StatsDataCredits,StatsUnrosteredModal,RoleLeaderboardExportCard,MatchDraftForm}.tsx`.
- `components/AdminDashboard.tsx` composes `components/admin/{AdminSeasonsTab,AdminDivisionsEditionsTab,AdminTeamsTab,AdminPlayersTab,AdminSchedulePlayoffsTab,AdminModerationTab,AdminLeagueAccessPanel,AdminDataImportPanel}.tsx` and `utils/adminRankingActions.ts`.
- Shared primitives: `utils/formatters.ts` (`unwrap`, `getLeaguePrefix`, `deriveLeaguePrefix`, `formatSigned`, `getTierContrastText`), `utils/recentContentQuery.ts`, `utils/exportImage.ts` (lazy `html-to-image` PNG export), `utils/rankingOgImage.tsx`, `components/RetroLoadingWindow.tsx`.
