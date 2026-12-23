import { cache } from "react";
import { unstable_cache } from "next/cache";
import { fetchAllPages } from "@/utils/supabasePagination";
import {
  DEFAULT_SEASON_FEATURES,
  hasStatsPageAccess,
  resolveSeasonFeatures,
  type SeasonFeatures,
} from "@/utils/seasonFeatures";
import type {
  DivisionTheme,
  RegularSeasonFormat,
  SeasonEnabledFeatures,
  SeasonPlayoffBrackets,
  SeasonRosterType,
  SeasonStructure,
  StatsWeekGroup,
  SwissConfig,
} from "@/types/database";
import { createClient, createPublicClient } from "@/utils/supabase/server";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";
import { normalizeRoster } from "@/utils/roles";
import { formatChampionDisplayName } from "@/utils/formatters";
import { getLatestDdragonVersion } from "@/utils/riotApi";
import {
  aggregatePlayerStats,
  computeOffroleStatus,
  computeOffroleStatusFromCounts,
  computeRoleNormalizedRatings,
  filterPlayersByStage,
  getRoleFilteredSoloChampions,
  isPlayoffMatchLabel,
  type AggregatedPlayerStats,
  type AggregatedTeamStats,
  type RiotPlayerStatRow,
  type SoloChampsByRole,
} from "@/utils/riotStatsAggregation";
import { loadCachedDivisionThemes } from "@/utils/cachedConfig";
import {
  fetchAllLeagueSeries,
  fetchLeagueSheetStats,
  type LeagueSeriesDetail,
  type SheetSourceConfig,
} from "@/utils/leagueStats";
import { applyFrozenRatings } from "@/utils/frozenSeasonStats";
import {
  computeSeasonRecordBadges,
  type RecordHolderBadge,
} from "@/utils/seasonRecords";

export type RiotDetailLevel = "none" | "summary" | "full";

export interface StatsContextQueryOptions {
  includeRiotStats?: boolean;
  riotDetailLevel?: RiotDetailLevel;
  includeInactive?: boolean;
  isExplicitSeason?: boolean;
  teamIdFilter?: string;
  teamIdsFilter?: string[];
  playerKeyFilter?: string;
  seasonSlug?: string;
}

const RIOT_SUMMARY_SELECT =
  "player_key, riot_id, puuid, season_id, division_id, team_id, role, solo_tier, solo_rank, solo_lp, solo_wins, solo_losses, mastery_top4, solo_top_prio_by_role, solo_champs_by_role, solo_role_counts, deep_synced_at, sync_error, synced_at";

export interface StatsSeasonOption {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  isArchived?: boolean;
  runbackEnabled?: boolean;
  enabledFeatures?: SeasonFeatures;
  leagueId?: string | null;
  leagueName: string;
  leagueShortName: string;
  leagueLogoUrl: string | null;
}

export interface LoadedStatsContext {
  authorized: boolean;
  missingTable: boolean;
  hasRiotKey: boolean;
  ddVersion: string;
  leagueId?: string | null;
  leagueName: string;
  leagueLogoUrl: string | null;
  seasonName: string;
  seasonId: string | null;
  seasonSlug: string | null;
  isSeasonArchived?: boolean;
  runbackEnabled?: boolean;
  isRunbackLive?: boolean;
  currentEditionName: string;
  allSeasons?: StatsSeasonOption[];
  divisions: { id: string; name: string; slug: string; logo_url: string | null; theme_key: string }[];
  divisionThemes: DivisionTheme[];
  players: AggregatedPlayerStats[];
  teams: AggregatedTeamStats[];
  statsNotice: string | null;
  playoffBrackets?: SeasonPlayoffBrackets | null;
  statsRoundLabel?: string | null;
  statsWeekGroups?: StatsWeekGroup[] | null;
  rosterType?: SeasonRosterType;
  seasonStructure?: SeasonStructure;
  regularSeasonFormat?: RegularSeasonFormat;
  swissConfig?: SwissConfig | null;
  fearlessDraft?: boolean;
  defaultBestOf?: number;
  enabledFeatures?: SeasonFeatures;
  sheetConfig?: SheetSourceConfig;
}

const UNAUTHORIZED_CONTEXT = (
  hasRiotKey: boolean,
  ddVersion: string
): LoadedStatsContext => ({
  authorized: false,
  missingTable: false,
  hasRiotKey,
  ddVersion,
  leagueId: null,
  leagueName: "",
  leagueLogoUrl: null,
  seasonName: "",
  seasonId: null,
  seasonSlug: null,
  currentEditionName: "",
  allSeasons: [],
  divisions: [],
  divisionThemes: [],
  players: [],
  teams: [],
  statsNotice: null,
});

export async function loadAdminStatsContext(
  queryOpts?: StatsContextQueryOptions
): Promise<LoadedStatsContext> {
  const [auth, ddVersion] = await Promise.all([
    getServerAuthContext(),
    getLatestDdragonVersion(),
  ]);
  const hasRiotKey = Boolean(process.env.RIOT_API_KEY?.trim());

  if (!auth.user || (!auth.isAdmin && !auth.isOperator)) {
    return UNAUTHORIZED_CONTEXT(hasRiotKey, ddVersion);
  }

  const supabase = await createClient();
  const detailLevel: RiotDetailLevel =
    queryOpts?.riotDetailLevel ??
    (queryOpts?.includeRiotStats === false
      ? "none"
      : queryOpts?.playerKeyFilter
      ? "full"
      : "summary");
  return loadStatsContextInternal(supabase, {
    authorized: true,
    hasRiotKey,
    ddVersion,
    stripAdminFields: false,
    allowedLeagueIds: auth.isAdmin ? null : auth.operatorLeagueIds,
    includeInactive: true,
    ...queryOpts,
    riotDetailLevel: detailLevel,
  });
}

const loadCachedTeamSeasonSlugMap = unstable_cache(
  async (): Promise<Record<string, string>> => {
    const supabase = createPublicClient();
    const [{ data: teams }, { data: divisions }, { data: seasons }] =
      await Promise.all([
        fetchAllPages((from, to) =>
          supabase.from("teams").select("id, division_id").range(from, to)
        ),
        supabase.from("divisions").select("id, season_id"),
        supabase.from("seasons").select("id, slug, is_active, is_archived"),
      ]);
    const seasonSlugById = new Map(
      (seasons ?? [])
        .filter((s) => Boolean(s.is_active) || Boolean(s.is_archived))
        .map((s) => [String(s.id), String(s.slug)])
    );
    const seasonSlugByDivId = new Map(
      (divisions ?? []).map((d) => [
        String(d.id),
        seasonSlugById.get(String(d.season_id)) ?? "",
      ])
    );
    const out: Record<string, string> = {};
    for (const t of teams ?? []) {
      const slug = seasonSlugByDivId.get(String(t.division_id));
      if (slug) out[String(t.id)] = slug;
    }
    return out;
  },
  ["team-season-slug-map-v1"],
  { revalidate: 3600, tags: ["public-stats"] }
);

function parseScopeKey(scopeKey: string): {
  playerKeyFilter?: string;
  teamIdFilter?: string;
  teamIdsFilter?: string[];
} {
  if (scopeKey.startsWith("player:")) {
    return { playerKeyFilter: scopeKey.slice("player:".length) };
  }
  if (scopeKey.startsWith("team:")) {
    return { teamIdFilter: scopeKey.slice("team:".length) };
  }
  if (scopeKey.startsWith("teams:")) {
    return {
      teamIdsFilter: scopeKey.slice("teams:".length).split(",").filter(Boolean),
    };
  }
  return {};
}

const loadCachedPublicStatsContext = unstable_cache(
  async (
    seasonSlugKey: string,
    riotDetailLevel: RiotDetailLevel,
    scopeKey: string
  ): Promise<LoadedStatsContext> => {
    const supabase = createPublicClient();
    const ddVersion = await getLatestDdragonVersion();
    const { playerKeyFilter, teamIdFilter, teamIdsFilter } =
      parseScopeKey(scopeKey);
    return loadStatsContextInternal(
      supabase as unknown as Awaited<ReturnType<typeof createClient>>,
      {
        authorized: true,
        hasRiotKey: false,
        ddVersion,
        stripAdminFields: true,
        allowedLeagueIds: null,
        seasonSlug: seasonSlugKey || undefined,
        includeRiotStats: riotDetailLevel !== "none",
        riotDetailLevel,
        playerKeyFilter,
        teamIdFilter,
        teamIdsFilter,
        throwOnRiotChunkError: true,
      }
    );
  },
  ["public-stats-context-v6"],
  { revalidate: 3600, tags: ["public-stats"] }
);

export interface SoloPrioEntry {
  soloTopPrioChamp: string | null;
  masteryTop4?: { championName: string; championPoints: number }[];
}

interface CachedSoloPrioPlayerRecord {
  masteryTop4?: { championName: string; championPoints: number }[];
  byRole: Record<string, string | null>;
}

const loadCachedSoloPrioForKeys = unstable_cache(
  async (sortedKeysCsv: string): Promise<Record<string, CachedSoloPrioPlayerRecord>> => {
    const keys = sortedKeysCsv.split(",").filter(Boolean);
    if (keys.length === 0) return {};

    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("riot_player_stats")
      .select("player_key, mastery_top4, solo_top_prio_by_role")
      .in("player_key", keys);

    if (error) {
      throw new Error(`loadCachedSoloPrioForKeys failed: ${error.message}`);
    }

    const index: Record<string, CachedSoloPrioPlayerRecord> = {};
    for (const r of data ?? []) {
      const key = String(r.player_key ?? "").toLowerCase();
      if (!key) continue;
      const masteryTop4 = Array.isArray(r.mastery_top4)
        ? (
            r.mastery_top4 as { championName: string; championPoints: number }[]
          ).map((m) => ({
            ...m,
            championName: formatChampionDisplayName(m.championName),
          }))
        : undefined;
      const rawByRole = r.solo_top_prio_by_role;
      const byRole: Record<string, string | null> = {};
      if (rawByRole && typeof rawByRole === "object" && !Array.isArray(rawByRole)) {
        for (const [rk, rv] of Object.entries(
          rawByRole as Record<string, string | null>
        )) {
          byRole[rk] = rv ? formatChampionDisplayName(rv) : null;
        }
      }

      index[key] = { masteryTop4, byRole };
    }
    return index;
  },
  ["public-solo-prio-keys-v6"],
  { revalidate: 3600, tags: ["public-stats"] }
);

export async function loadPublicSoloPrioMap(
  players: { playerKey: string; role: string }[]
): Promise<Record<string, SoloPrioEntry>> {
  const uniqueKeys = [
    ...new Set(
      players.map((p) => p.playerKey.trim().toLowerCase()).filter(Boolean)
    ),
  ].sort();
  if (uniqueKeys.length === 0) return {};

  const index = await loadCachedSoloPrioForKeys(uniqueKeys.join(","));
  const result: Record<string, SoloPrioEntry> = {};
  for (const p of players) {
    const rec = index[p.playerKey.toLowerCase()];
    if (!rec) continue;
    const roleKey = p.role?.toLowerCase() || "mid";
    result[p.playerKey] = {
      soloTopPrioChamp: rec.byRole[roleKey] ?? null,
      masteryTop4: rec.masteryTop4,
    };
  }
  return result;
}

const loadPublicStatsContextDeduped = cache(
  async (
    seasonSlugKey: string,
    riotDetailLevel: RiotDetailLevel,
    scopeKey: string
  ): Promise<LoadedStatsContext> => {
    try {
      return await loadCachedPublicStatsContext(
        seasonSlugKey,
        riotDetailLevel,
        scopeKey
      );
    } catch (err) {
      console.error(
        "[riotStatsServer] cached public stats context failed, falling back to uncached fetch:",
        err instanceof Error ? err.message : String(err)
      );
      const supabase = createPublicClient();
      const ddVersion = await getLatestDdragonVersion();
      const { playerKeyFilter, teamIdFilter, teamIdsFilter } =
        parseScopeKey(scopeKey);
      return loadStatsContextInternal(
        supabase as unknown as Awaited<ReturnType<typeof createClient>>,
        {
          authorized: true,
          hasRiotKey: false,
          ddVersion,
          stripAdminFields: true,
          allowedLeagueIds: null,
          seasonSlug: seasonSlugKey || undefined,
          includeRiotStats: riotDetailLevel !== "none",
          riotDetailLevel,
          playerKeyFilter,
          teamIdFilter,
          teamIdsFilter,
          throwOnRiotChunkError: false,
        }
      );
    }
  }
);

export async function loadPublicStatsContext(
  seasonSlug?: string,
  queryOpts?: StatsContextQueryOptions
): Promise<LoadedStatsContext> {
  let targetSlug = seasonSlug?.trim() || undefined;
  if (!targetSlug && queryOpts?.teamIdFilter) {
    const teamSeasonMap = await loadCachedTeamSeasonSlugMap();
    targetSlug = teamSeasonMap[queryOpts.teamIdFilter] || undefined;
  }
  const includeRiot = queryOpts?.includeRiotStats ?? true;
  const detailLevel: RiotDetailLevel =
    queryOpts?.riotDetailLevel ??
    (!includeRiot
      ? "none"
      : queryOpts?.playerKeyFilter
      ? "full"
      : "summary");
  let scopeKey = "all";
  if (detailLevel !== "none") {
    if (queryOpts?.playerKeyFilter) {
      scopeKey = `player:${queryOpts.playerKeyFilter.trim().toLowerCase()}`;
    } else if (queryOpts?.teamIdFilter) {
      scopeKey = `team:${queryOpts.teamIdFilter.trim()}`;
    } else if (queryOpts?.teamIdsFilter && queryOpts.teamIdsFilter.length > 0) {
      const sorted = [...new Set(queryOpts.teamIdsFilter.map((id) => id.trim()).filter(Boolean))].sort();
      if (sorted.length > 0) scopeKey = `teams:${sorted.join(",")}`;
    }
  }
  return loadPublicStatsContextDeduped(targetSlug ?? "", detailLevel, scopeKey);
}

async function loadStatsContextInternal(
  supabase: Awaited<ReturnType<typeof createClient>>,
  opts: {
    authorized: boolean;
    hasRiotKey: boolean;
    ddVersion: string;
    stripAdminFields: boolean;
    allowedLeagueIds: string[] | null;
    seasonSlug?: string;
    includeRiotStats?: boolean;
    riotDetailLevel?: RiotDetailLevel;
    includeInactive?: boolean;
    isExplicitSeason?: boolean;
    teamIdFilter?: string;
    teamIdsFilter?: string[];
    playerKeyFilter?: string;
    throwOnRiotChunkError?: boolean;
  }
): Promise<LoadedStatsContext> {
  const {
    authorized,
    hasRiotKey,
    ddVersion,
    stripAdminFields,
    allowedLeagueIds,
    seasonSlug,
    includeRiotStats = true,
    riotDetailLevel,
    includeInactive = false,
    isExplicitSeason = true,
    teamIdFilter,
    teamIdsFilter,
    playerKeyFilter,
    throwOnRiotChunkError = false,
  } = opts;

  const [
    { data: seasons },
    { data: divisions },
    divisionThemes,
    { data: teams },
    { data: editions },
  ] = await Promise.all([
    supabase
      .from("seasons")
      .select("*, leagues ( id, name, short_name, logo_url )")
      .order("is_active", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("divisions")
      .select("id, name, slug, logo_url, theme_key, season_id")
      .order("name"),
    loadCachedDivisionThemes(),
    supabase
      .from("teams")
      .select("id, name, logo_url, division_id, roster, captain, default_order")
      .order("default_order"),
    supabase
      .from("editions")
      .select("id, name, season_id, is_open, sort_order, created_at")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  let missingTable = false;

  const allRawSeasons = seasons ?? [];
  const allowedSet = allowedLeagueIds ? new Set(allowedLeagueIds) : null;
  const visibleSeasons = allowedSet
    ? allRawSeasons.filter(
        (s) =>
          allowedSet.has(String(s.league_id ?? "")) &&
          (includeInactive ||
            Boolean(s.is_active) ||
            Boolean((s as { is_archived?: boolean | null }).is_archived))
      )
    : includeInactive
    ? allRawSeasons
    : allRawSeasons.filter(
        (s) =>
          Boolean(s.is_active) ||
          Boolean((s as { is_archived?: boolean | null }).is_archived)
      );

  const teamOwnerSeason = teamIdFilter
    ? (() => {
        const tr = (teams ?? []).find((t) => t.id === teamIdFilter);
        const dr = tr
          ? (divisions ?? []).find((d) => d.id === tr.division_id)
          : null;
        return dr
          ? visibleSeasons.find((s) => s.id === dr.season_id) ?? null
          : null;
      })()
    : null;

  if (
    allowedSet &&
    ((teamOwnerSeason && !allowedSet.has(String(teamOwnerSeason.league_id ?? ""))) ||
      (seasonSlug &&
        !visibleSeasons.some((s) => s.slug === seasonSlug)) ||
      visibleSeasons.length === 0)
  ) {
    return UNAUTHORIZED_CONTEXT(hasRiotKey, ddVersion);
  }

  const isPublicStatsSurface = !includeInactive && stripAdminFields;
  const statsEligibleSeasons = isPublicStatsSurface
    ? visibleSeasons.filter((s) =>
        hasStatsPageAccess(
          s as { enabled_features?: Partial<SeasonEnabledFeatures> | null }
        )
      )
    : visibleSeasons;

  const activeSeason =
    teamOwnerSeason ??
    (seasonSlug
      ? visibleSeasons.find(
          (s) =>
            s.slug === seasonSlug &&
            (isExplicitSeason ||
              includeInactive ||
              !Boolean((s as { is_archived?: boolean | null }).is_archived))
        )
      : null) ??
    statsEligibleSeasons.find(
      (s) =>
        s.is_active &&
        !Boolean((s as { is_archived?: boolean | null }).is_archived) &&
        Boolean((s as { stats_sheet_id?: string | null }).stats_sheet_id)
    ) ??
    statsEligibleSeasons.find(
      (s) =>
        s.is_active &&
        !Boolean((s as { is_archived?: boolean | null }).is_archived)
    ) ??
    statsEligibleSeasons[0] ??
    visibleSeasons[0] ??
    null;

  const leagueInfo = (
    activeSeason as unknown as {
      leagues?: {
        name?: string;
        short_name?: string | null;
        logo_url?: string | null;
      } | null;
    } | null
  )?.leagues;
  const leagueName = leagueInfo?.name ?? "League";
  const leagueLogoUrl = leagueInfo?.logo_url ?? null;

  const allSeasons: StatsSeasonOption[] = statsEligibleSeasons.map((s) => {
    const lg = Array.isArray(s.leagues) ? s.leagues[0] : s.leagues;
    const lgObj = lg as
      | { name?: string; short_name?: string | null; logo_url?: string | null }
      | null
      | undefined;
    return {
      id: String(s.id),
      name: String(s.name),
      slug: String(s.slug),
      isActive: Boolean(s.is_active),
      isArchived: Boolean((s as { is_archived?: boolean | null }).is_archived),
      runbackEnabled: Boolean(
        (s as { runback_enabled?: boolean | null }).runback_enabled
      ),
      enabledFeatures: resolveSeasonFeatures(
        s as { enabled_features?: Partial<SeasonEnabledFeatures> | null }
      ),
      leagueId: s.league_id ? String(s.league_id) : null,
      leagueName: lgObj?.name ?? "League",
      leagueShortName: lgObj?.short_name || lgObj?.name || "League",
      leagueLogoUrl: lgObj?.logo_url ?? null,
    };
  });

  const seasonEditions = (editions ?? []).filter(
    (e) => !activeSeason || e.season_id === activeSeason.id
  );
  const openEditions = seasonEditions.filter((e) => e.is_open);
  const currentEditionName =
    (openEditions.length > 0
      ? openEditions[openEditions.length - 1]?.name
      : seasonEditions[seasonEditions.length - 1]?.name) ?? "Week 1";

  const seasonDivisions = (divisions ?? []).filter(
    (d) => !activeSeason || d.season_id === activeSeason.id
  );
  const divMap = new Map(seasonDivisions.map((d) => [d.id, d]));

  const seasonTeams = (teams ?? []).filter((t) => divMap.has(t.division_id));

  const effectiveDetail: RiotDetailLevel =
    riotDetailLevel ?? (!includeRiotStats ? "none" : playerKeyFilter ? "full" : "summary");
  const isSummaryRiot = effectiveDetail === "summary";

  // Fetch riot_player_stats scoped strictly to the needed player_keys.
  // Summary mode skips the 33KB/row `matches` JSONB column (~98% payload reduction)
  // and prevents PostgREST/undici socket terminations on team/matchup/broadcast pages.
  const statRows: RiotPlayerStatRow[] = [];
  if (effectiveDetail !== "none") {
    const targetKeys = new Set<string>();
    const scopedTeamIdSet =
      teamIdsFilter && teamIdsFilter.length > 0
        ? new Set(teamIdsFilter)
        : teamIdFilter
        ? new Set([teamIdFilter])
        : null;
    const normPlayerFilter = playerKeyFilter?.trim().toLowerCase() ?? null;

    for (const team of seasonTeams) {
      if (scopedTeamIdSet && !scopedTeamIdSet.has(team.id)) continue;
      const roster = normalizeRoster(team.roster, team.captain);
      for (const slot of roster) {
        const cleanName = slot.name.trim();
        if (!cleanName) continue;
        const pKey = cleanName.toLowerCase();
        const displayLower = cleanName.split("#")[0]?.trim().toLowerCase() ?? "";
        if (
          normPlayerFilter &&
          pKey !== normPlayerFilter &&
          displayLower !== normPlayerFilter
        ) {
          continue;
        }
        targetKeys.add(pKey);
        for (const alt of slot.alt_accounts ?? []) {
          const aKey = alt.trim().toLowerCase();
          if (aKey) targetKeys.add(aKey);
        }
      }
    }

    const keysList = [...targetKeys];
    const CHUNK_SIZE = isSummaryRiot ? 25 : 4;
    const MAX_CONCURRENCY = 3;
    const chunks: string[][] = [];
    for (let i = 0; i < keysList.length; i += CHUNK_SIZE) {
      chunks.push(keysList.slice(i, i + CHUNK_SIZE));
    }

    const fetchChunkWithRetry = async (chunk: string[]) => {
      let lastError: { message: string; code?: string } | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await supabase
          .from("riot_player_stats")
          .select(isSummaryRiot ? RIOT_SUMMARY_SELECT : "*")
          .in("player_key", chunk);
        if (!res.error) return res;
        if (
          res.error.code === "42P01" ||
          res.error.message.includes("riot_player_stats")
        ) {
          return res;
        }
        lastError = res.error;
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
        }
      }
      return { data: null, error: lastError };
    };

    const chunkResults: {
      data: unknown[] | null;
      error: { message: string; code?: string } | null;
    }[] = [];
    for (let i = 0; i < chunks.length; i += MAX_CONCURRENCY) {
      const batch = chunks.slice(i, i + MAX_CONCURRENCY);
      const batchRes = await Promise.all(batch.map(fetchChunkWithRetry));
      chunkResults.push(...batchRes);
    }

    let firstChunkError: string | null = null;
    for (const res of chunkResults) {
      if (res.error) {
        if (
          res.error.code === "42P01" ||
          res.error.message.includes("riot_player_stats")
        ) {
          missingTable = true;
        } else {
          console.error(
            "[riotStatsServer] riot_player_stats chunk error after retries:",
            res.error.message
          );
          if (!firstChunkError) firstChunkError = res.error.message;
        }
      } else if (Array.isArray(res.data)) {
        statRows.push(...(res.data as RiotPlayerStatRow[]));
      }
    }

    if (firstChunkError && throwOnRiotChunkError) {
      throw new Error(`riot_player_stats chunk failed: ${firstChunkError}`);
    }
  }

  const statByKey = new Map(statRows.map((r) => [r.player_key, r]));

  const aggregatedPlayers: AggregatedPlayerStats[] = [];
  const aggregatedTeams: AggregatedTeamStats[] = [];

  for (const team of seasonTeams) {
    const div = divMap.get(team.division_id);
    const roster = normalizeRoster(team.roster, team.captain);
    const teamPlayers: AggregatedPlayerStats[] = [];

    for (const slot of roster) {
      const cleanName = slot.name.trim();
      if (!cleanName) continue;
      const playerKey = cleanName.toLowerCase();
      const row = statByKey.get(playerKey);

      const agg = aggregatePlayerStats(row, {
        playerKey,
        riotId: cleanName,
        teamId: team.id,
        teamName: team.name,
        teamLogoUrl: team.logo_url ?? null,
        divisionId: team.division_id,
        divisionName: div?.name ?? "Division",
        role: slot.role,
        altAccounts: slot.alt_accounts ?? [],
      });

      const candidateRows = [
        row,
        ...(slot.alt_accounts ?? []).map((alt) =>
          statByKey.get(alt.trim().toLowerCase())
        ),
      ];
      if (isSummaryRiot) {
        agg.offroleStatus = computeOffroleStatusFromCounts(
          candidateRows.map((rItem) => rItem?.solo_role_counts),
          slot.role
        );
      } else {
        const seenSoloMatchIds = new Set<string>();
        const combinedSoloMatches = [];
        for (const rItem of candidateRows) {
          for (const m of rItem?.matches ?? []) {
            if (m.matchId && seenSoloMatchIds.has(m.matchId)) continue;
            if (m.matchId) seenSoloMatchIds.add(m.matchId);
            combinedSoloMatches.push(m);
          }
        }
        agg.offroleStatus = computeOffroleStatus(combinedSoloMatches, slot.role);
      }
      if (row?.solo_champs_by_role && typeof row.solo_champs_by_role === "object") {
        const normalizedByRole: SoloChampsByRole = {};
        for (const [rk, list] of Object.entries(row.solo_champs_by_role)) {
          if (Array.isArray(list)) {
            normalizedByRole[rk] = list
              .filter((c) => Boolean(c && typeof c.name === "string" && c.name.trim()))
              .map((c) => ({
                ...c,
                name: formatChampionDisplayName(c.name),
              }));
          }
        }
        agg.soloChampsByRole = normalizedByRole;
      }
      if (row?.solo_top_prio_by_role && typeof row.solo_top_prio_by_role === "object") {
        const normalizedPrio: Record<string, string | null> = {};
        for (const [rk, rv] of Object.entries(row.solo_top_prio_by_role)) {
          normalizedPrio[rk] = rv ? formatChampionDisplayName(rv) : null;
        }
        agg.soloTopPrioByRole = normalizedPrio;
      }

      if (stripAdminFields) {
        agg.syncError = null;
      }

      aggregatedPlayers.push(agg);
      teamPlayers.push(agg);
    }

    const allMatches = teamPlayers.flatMap((p) => p.matches);
    const games = allMatches.length;
    const wins = allMatches.filter((m) => m.win).length;
    const blueMatches = allMatches.filter((m) => m.teamId === 100);
    const redMatches = allMatches.filter((m) => m.teamId === 200);
    const totalKills = allMatches.reduce((s, m) => s + m.kills, 0);
    const totalDeaths = allMatches.reduce((s, m) => s + m.deaths, 0);
    const totalAssists = allMatches.reduce((s, m) => s + m.assists, 0);
    const totalDmg = allMatches.reduce(
      (s, m) => s + m.totalDamageDealtToChampions,
      0
    );
    const totalGold = allMatches.reduce((s, m) => s + m.goldEarned, 0);
    const totalCs = allMatches.reduce((s, m) => s + m.cs, 0);
    const totalMinutes =
      allMatches.reduce((s, m) => s + m.gameDuration, 0) / 60;

    const champMap = new Map<string, { games: number; wins: number }>();
    for (const m of allMatches) {
      const c = champMap.get(m.championName) ?? { games: 0, wins: 0 };
      c.games += 1;
      if (m.win) c.wins += 1;
      champMap.set(m.championName, c);
    }

    aggregatedTeams.push({
      teamId: team.id,
      teamName: team.name,
      logoUrl: team.logo_url ?? null,
      divisionId: team.division_id,
      divisionName: div?.name ?? "Division",
      players: teamPlayers,
      games,
      wins,
      winRate: games > 0 ? (wins / games) * 100 : 0,
      avgKda:
        totalDeaths > 0
          ? (totalKills + totalAssists) / totalDeaths
          : totalKills + totalAssists,
      avgDpm: totalMinutes > 0 ? totalDmg / totalMinutes : 0,
      avgGpm: totalMinutes > 0 ? totalGold / totalMinutes : 0,
      avgCsPerMin: totalMinutes > 0 ? totalCs / totalMinutes : 0,
      avgGameMinutes: games > 0 ? totalMinutes / games : 0,
      blueGames: blueMatches.length,
      blueWins: blueMatches.filter((m) => m.win).length,
      redGames: redMatches.length,
      redWins: redMatches.filter((m) => m.win).length,
      topChampions: [...champMap.entries()]
        .map(([name, val]) => ({ name, ...val }))
        .sort((a, b) => b.games - a.games || b.wins - a.wins),
    });
  }

  const seasonSheetRow = activeSeason as unknown as {
    stats_provider?: "google_sheet" | "supabase_native" | "none" | null;
    stats_sheet_id?: string | null;
    stats_sheet_gids?: string[] | null;
    stats_playoff_gids?: string[] | null;
    stats_schedule_gid?: string | null;
    regular_season_rounds?: number | null;
    regular_season_format?: RegularSeasonFormat | null;
    swiss_config?: SwissConfig | null;
    fearless_draft?: boolean | null;
    stats_credits_label?: string | null;
    stats_credits_url?: string | null;
    stats_credits_attribution?: string | null;
  } | null;
  const sheetConfig: SheetSourceConfig = {
    seasonId: activeSeason?.id ?? null,
    seasonSlug: activeSeason?.slug ?? null,
    provider: seasonSheetRow?.stats_provider ?? "google_sheet",
    sheetId: seasonSheetRow?.stats_sheet_id ?? null,
    gids: seasonSheetRow?.stats_sheet_gids ?? null,
    playoffGids: seasonSheetRow?.stats_playoff_gids ?? null,
    scheduleGid: seasonSheetRow?.stats_schedule_gid ?? null,
    regularSeasonRounds: seasonSheetRow?.regular_season_rounds ?? null,
    regularSeasonFormat: seasonSheetRow?.regular_season_format ?? "round_robin",
    swissConfig: seasonSheetRow?.swiss_config ?? null,
    fearlessDraft: Boolean(seasonSheetRow?.fearless_draft),
    creditsLabel: seasonSheetRow?.stats_credits_label ?? null,
    creditsUrl: seasonSheetRow?.stats_credits_url ?? null,
    creditsAttribution: seasonSheetRow?.stats_credits_attribution ?? null,
  };

  const stripTeamMatches = Boolean(playerKeyFilter);
  return {
    authorized,
    missingTable,
    hasRiotKey,
    ddVersion,
    leagueName,
    leagueLogoUrl,
    seasonName: activeSeason?.name ?? "Active Season",
    seasonId: activeSeason?.id ?? null,
    seasonSlug: activeSeason?.slug ?? null,
    currentEditionName,
    allSeasons,
    divisions: seasonDivisions.map((d) => ({
      id: d.id,
      name: d.name,
      slug: d.slug,
      logo_url: d.logo_url ?? null,
      theme_key: d.theme_key,
    })),
    divisionThemes: (divisionThemes ?? []) as DivisionTheme[],
    players: aggregatedPlayers,
    teams: stripTeamMatches
      ? aggregatedTeams.map((t) => ({
          ...t,
          players: t.players.map((p) => ({ ...p, matches: [] })),
        }))
      : aggregatedTeams,
    statsNotice: (() => {
      const raw = (
        activeSeason as unknown as { stats_notice?: string | null } | null
      )?.stats_notice;
      return typeof raw === "string" && raw.trim() ? raw.trim() : null;
    })(),
    playoffBrackets:
      (
        activeSeason as unknown as {
          playoff_brackets?: SeasonPlayoffBrackets | null;
        } | null
      )?.playoff_brackets ?? null,
    statsRoundLabel:
      (
        activeSeason as unknown as {
          stats_round_label?: string | null;
        } | null
      )?.stats_round_label ?? null,
    statsWeekGroups:
      (
        activeSeason as unknown as {
          stats_week_groups?: StatsWeekGroup[] | null;
        } | null
      )?.stats_week_groups ?? null,
    rosterType:
      (
        activeSeason as unknown as {
          roster_type?: SeasonRosterType | null;
        } | null
      )?.roster_type ?? "draft",
    seasonStructure:
      (
        activeSeason as unknown as {
          season_structure?: SeasonStructure | null;
        } | null
      )?.season_structure ?? "regular_playoffs",
    regularSeasonFormat:
      (
        activeSeason as unknown as {
          regular_season_format?: RegularSeasonFormat | null;
        } | null
      )?.regular_season_format ?? "round_robin",
    swissConfig:
      (
        activeSeason as unknown as {
          swiss_config?: SwissConfig | null;
        } | null
      )?.swiss_config ?? null,
    fearlessDraft: Boolean(
      (
        activeSeason as unknown as {
          fearless_draft?: boolean | null;
        } | null
      )?.fearless_draft
    ),
    defaultBestOf:
      (
        activeSeason as unknown as {
          default_best_of?: number | null;
        } | null
      )?.default_best_of ?? 1,
    enabledFeatures: activeSeason
      ? resolveSeasonFeatures(
          activeSeason as unknown as {
            enabled_features?: Partial<SeasonEnabledFeatures> | null;
          }
        )
      : { ...DEFAULT_SEASON_FEATURES },
    isSeasonArchived: Boolean(
      (activeSeason as { is_archived?: boolean | null } | null)?.is_archived
    ),
    runbackEnabled: Boolean(
      (activeSeason as { runback_enabled?: boolean | null } | null)
        ?.runback_enabled
    ),
    isRunbackLive: Boolean(
      (activeSeason
        ? resolveSeasonFeatures(
            activeSeason as unknown as {
              enabled_features?: Partial<SeasonEnabledFeatures> | null;
            }
          ).playerStats
        : true) &&
        ((activeSeason as { is_archived?: boolean | null } | null)?.is_archived ||
          (activeSeason as { runback_enabled?: boolean | null } | null)
            ?.runback_enabled)
    ),
    leagueId: activeSeason?.league_id ? String(activeSeason.league_id) : null,
    sheetConfig,
  };
}

export interface TeamScoutingPayload {
  team: AggregatedTeamStats;
  leagueTeam: AggregatedTeamStats | null;
  seriesHistory: LeagueSeriesDetail[];
  teamLogoMap: Record<string, string | null>;
  divisionThemeKey: string;
  divisionSlug: string | null;
  roleRankByPlayerKey: Record<string, { rank: number; total: number }>;
  soloChampsByPlayerKey: Record<
    string,
    { name: string; games: number; wins: number; winRate: number }[]
  >;
  statsStageBucket: "regular" | "playoffs";
  teamRecordBadges: RecordHolderBadge[];
}

export async function loadTeamScoutingData(
  ctx: LoadedStatsContext,
  teamId: string
): Promise<TeamScoutingPayload | null> {
  const team = ctx.teams.find((t) => t.teamId === teamId);
  if (!team) return null;

  const [sheetSummary, allSeries] = await Promise.all([
    fetchLeagueSheetStats(ctx.players, ctx.teams, ctx.sheetConfig).catch(
      () => null
    ),
    fetchAllLeagueSeries(ctx.sheetConfig).catch(() => []),
  ]);

  const baseLeagueTeam =
    sheetSummary?.teams.find((t) => t.teamId === team.teamId) ?? null;

  const teamNameLower = team.teamName.toLowerCase();
  const seriesHistory = allSeries.filter(
    (s) =>
      s.teamA.toLowerCase() === teamNameLower ||
      s.teamB.toLowerCase() === teamNameLower
  );

  // Determine active stage bucket: Regular Season unless team has strictly more Playoff games
  let teamRegGames = 0;
  let teamPoGames = 0;
  for (const s of seriesHistory) {
    const isPo = isPlayoffMatchLabel(s.roundLabel);
    if (isPo) teamPoGames += s.games.length;
    else teamRegGames += s.games.length;
  }
  const statsStageBucket: "regular" | "playoffs" =
    teamPoGames > teamRegGames ? "playoffs" : "regular";

  const teamLogoMap: Record<string, string | null> = {};
  for (const t of ctx.teams) {
    teamLogoMap[t.teamName.toLowerCase()] = t.logoUrl;
  }

  const divisionObj = ctx.divisions.find((d) => d.id === team.divisionId);
  const divisionThemeKey = divisionObj?.theme_key ?? "scdl";
  const divisionSlug = divisionObj?.slug ?? null;

  const allSheetPlayers = sheetSummary?.players ?? [];
  const allRegularPlayers = filterPlayersByStage(allSheetPlayers, "regular");
  const allPlayoffPlayers = filterPlayersByStage(allSheetPlayers, "playoffs");
  const divRegularPlayers = allRegularPlayers.filter(
    (p) => p.divisionId === team.divisionId && p.games > 0
  );
  const divPlayoffPlayers = allPlayoffPlayers.filter(
    (p) => p.divisionId === team.divisionId && p.games > 0
  );

  const targetDivPool =
    statsStageBucket === "playoffs" ? divPlayoffPlayers : divRegularPlayers;
  const frozenDivPlayers = applyFrozenRatings(
    targetDivPool,
    sheetSummary?.frozenRatings,
    team.divisionId || "all",
    statsStageBucket,
    false
  );
  const divPlayers =
    frozenDivPlayers ??
    (statsStageBucket === "playoffs"
      ? computeRoleNormalizedRatings(divPlayoffPlayers, {
          anchorPool: divRegularPlayers,
          anchorMeanWeight: 0.6,
          anchorSdWeight: 0.6,
          isEliminationOrShortBucket: true,
        })
      : computeRoleNormalizedRatings(divRegularPlayers, {
          anchorPool: allRegularPlayers.filter((p) => p.games > 0),
          anchorMeanWeight: 0.25,
          anchorSdWeight: 0.35,
          isEliminationOrShortBucket: ctx.seasonStructure === "bracket_only",
        }));

  // Keep full-season team scouting data (champions played, flex picks, and full Series/Games record),
  // while roleRankByPlayerKey stays stage-bucketed to match each player's Role Rank.
  const leagueTeam: AggregatedTeamStats | null = baseLeagueTeam;

  const roleRankByPlayerKey: Record<string, { rank: number; total: number }> =
    {};
  const byRole = new Map<string, typeof divPlayers>();
  for (const p of divPlayers) {
    const list = byRole.get(p.role) ?? [];
    list.push(p);
    byRole.set(p.role, list);
  }
  for (const list of byRole.values()) {
    list.sort((a, b) => b.leagueRating - a.leagueRating);
    list.forEach((p, idx) => {
      roleRankByPlayerKey[p.playerKey] = { rank: idx + 1, total: list.length };
    });
  }

  const soloChampsByPlayerKey: TeamScoutingPayload["soloChampsByPlayerKey"] =
    {};
  for (const p of team.players) {
    const roleKey = (p.role || "mid").toLowerCase();
    soloChampsByPlayerKey[p.playerKey] =
      p.soloChampsByRole?.[roleKey]?.slice(0, 7) ??
      getRoleFilteredSoloChampions(p.matches, p.role, 7);
  }

  const stripPlayerMatches = (t: AggregatedTeamStats): AggregatedTeamStats => ({
    ...t,
    players: t.players.map((p) =>
      p.matches.length === 0 ? p : { ...p, matches: [] }
    ),
  });

  const { teamBadgesById } = computeSeasonRecordBadges({
    players: allSheetPlayers,
    teams: sheetSummary?.teams ?? [],
    allSeries,
    divisions: ctx.divisions,
  });

  return {
    team: stripPlayerMatches(team),
    leagueTeam: leagueTeam ? stripPlayerMatches(leagueTeam) : null,
    seriesHistory,
    teamLogoMap,
    divisionThemeKey,
    divisionSlug,
    roleRankByPlayerKey,
    soloChampsByPlayerKey,
    statsStageBucket,
    teamRecordBadges: teamBadgesById[team.teamId] ?? [],
  };
}
