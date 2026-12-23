import type { Metadata } from "next";
import { loadPublicStatsContext } from "@/utils/riotStatsServer";
import { fetchAllLeagueSeries, fetchLeagueSheetStats } from "@/utils/leagueStats";
import { createPublicClient } from "@/utils/supabase/server";
import { deriveLeaguePrefix } from "@/utils/formatters";
import {
  buildMatchupBreakdown,
  roundOrderRank,
  type MatchupBreakdown,
  type MatchupSideMode,
} from "@/utils/matchupAnalysis";
import type {
  MatchupDivisionOption,
  MatchupTeamOption,
  UpcomingScheduledMatchLink,
} from "@/components/stats/TaleOfTheTapeView";
import type { DivisionTheme } from "@/types/database";

export interface MatchupRouteOptions {
  matchId?: string;
  season?: string;
  division?: string;
  teamA?: string;
  teamB?: string;
  beforeSeries?: string;
  swap?: boolean;
}

interface ScheduledMatchRow {
  id: string;
  season_id: string | null;
  division_id: string | null;
  stage: string | null;
  round_number: number | null;
  round_label: string | null;
  best_of: number | null;
  scheduled_at: string | null;
  status: string | null;
  team_a_id: string | null;
  team_b_id: string | null;
  game1_blue_team_id: string | null;
}

const PAST_MATCH_GRACE_MS = 6 * 60 * 60 * 1000;

function isPastScheduledMatch(matchRow: ScheduledMatchRow): boolean {
  if (matchRow.status === "completed") return true;
  if (matchRow.scheduled_at) {
    const ts = Date.parse(String(matchRow.scheduled_at));
    if (!Number.isNaN(ts) && ts + PAST_MATCH_GRACE_MS < Date.now()) {
      return true;
    }
  }
  return false;
}

function resolveScheduledRoundLabel(matchRow: ScheduledMatchRow): string | null {
  const explicit = matchRow.round_label?.trim();
  if (explicit) return explicit;
  const stage = matchRow.stage?.trim().toLowerCase() || "";
  const num = typeof matchRow.round_number === "number" ? matchRow.round_number : null;
  if (stage === "playoffs") {
    return num !== null ? `Playoffs Round ${num}` : "Playoffs";
  }
  if (num !== null) return `Round ${num}`;
  return null;
}

async function fetchScheduledMatchContext(matchId: string): Promise<{
  matchRow: ScheduledMatchRow | null;
  seasonSlug: string | null;
}> {
  const pub = createPublicClient();
  const { data: matchRow } = await pub
    .from("season_matches")
    .select(
      "id, season_id, division_id, stage, round_number, round_label, best_of, scheduled_at, status, team_a_id, team_b_id, game1_blue_team_id"
    )
    .eq("id", matchId)
    .maybeSingle();

  if (!matchRow) return { matchRow: null, seasonSlug: null };

  let seasonSlug: string | null = null;
  if (matchRow.season_id) {
    const { data: seasonRow } = await pub
      .from("seasons")
      .select("slug")
      .eq("id", matchRow.season_id)
      .maybeSingle();
    if (seasonRow?.slug) seasonSlug = String(seasonRow.slug);
  }

  return { matchRow: matchRow as ScheduledMatchRow, seasonSlug };
}

function resolveScheduledTeamsAndSide(
  matchRow: ScheduledMatchRow,
  explicitTeamA: string,
  explicitTeamB: string,
  swap: boolean
): {
  teamAId: string;
  teamBId: string;
  roundLabel: string | null;
  bestOf: number | null;
  sideMode: MatchupSideMode;
} {
  const mA = matchRow.team_a_id ? String(matchRow.team_a_id) : "";
  const mB = matchRow.team_b_id ? String(matchRow.team_b_id) : "";
  const g1Blue = matchRow.game1_blue_team_id
    ? String(matchRow.game1_blue_team_id)
    : null;
  const roundLabel = matchRow.round_label ? String(matchRow.round_label) : null;
  const bestOf = typeof matchRow.best_of === "number" ? matchRow.best_of : null;

  let teamAId = explicitTeamA;
  let teamBId = explicitTeamB;

  if (!teamAId && !teamBId) {
    if (g1Blue && (g1Blue === mA || g1Blue === mB)) {
      teamAId = g1Blue;
      teamBId = g1Blue === mA ? mB : mA;
    } else {
      teamAId = mA;
      teamBId = mB;
    }
  } else {
    if (!teamAId && mA) teamAId = mA;
    if (!teamBId && mB) teamBId = mB;
  }

  if (swap && teamAId && teamBId) {
    [teamAId, teamBId] = [teamBId, teamAId];
  }

  let sideMode: MatchupSideMode = "bo1";
  const samePair =
    (teamAId === mA && teamBId === mB) || (teamAId === mB && teamBId === mA);
  if (samePair) {
    if (!g1Blue) {
      sideMode = "neutral";
    } else if ((bestOf ?? 1) > 1) {
      sideMode = "game1";
    } else {
      sideMode = "bo1";
    }
  }

  return { teamAId, teamBId, roundLabel, bestOf, sideMode };
}

export async function buildMatchupPageMetadata(
  opts: MatchupRouteOptions
): Promise<Metadata> {
  const cleanMatchId = opts.matchId?.trim() || "";
  const cleanBeforeSeries = opts.beforeSeries?.trim() || "";
  const swap = Boolean(opts.swap);

  let matchRow: ScheduledMatchRow | null = null;
  let resolvedSeasonSlug = opts.season?.trim() || undefined;

  if (cleanMatchId) {
    const res = await fetchScheduledMatchContext(cleanMatchId).catch(() => ({
      matchRow: null,
      seasonSlug: null,
    }));
    matchRow = res.matchRow;
    if (!resolvedSeasonSlug && res.seasonSlug) {
      resolvedSeasonSlug = res.seasonSlug;
    }
  }

  let ogUrl: string;
  if (cleanMatchId && !cleanBeforeSeries) {
    const qs = new URLSearchParams();
    qs.set("match", cleanMatchId);
    if (swap) qs.set("swap", "1");
    ogUrl = `/api/og/matchup?${qs.toString()}`;
  } else {
    const qs = new URLSearchParams();
    if (resolvedSeasonSlug) qs.set("season", resolvedSeasonSlug);
    if (opts.division?.trim()) qs.set("division", opts.division.trim());
    if (opts.teamA?.trim()) qs.set("teamA", opts.teamA.trim());
    if (opts.teamB?.trim()) qs.set("teamB", opts.teamB.trim());
    if (cleanMatchId) qs.set("match", cleanMatchId);
    if (cleanBeforeSeries) qs.set("beforeSeries", cleanBeforeSeries);
    ogUrl = `/api/og/matchup${qs.toString() ? `?${qs.toString()}` : ""}`;
  }

  let ogTitle = "Matchup Breakdown";
  let pageTitle = "Matchup Breakdown | Rankr";
  let description = "Head-to-head team & lane breakdown.";

  const ctx = await loadPublicStatsContext(resolvedSeasonSlug, {
    isExplicitSeason: Boolean(resolvedSeasonSlug),
    includeRiotStats: false,
  }).catch(() => null);

  if (ctx?.seasonId) {
    let tAId = opts.teamA?.trim() || "";
    let tBId = opts.teamB?.trim() || "";
    let roundLabel: string | null = null;
    let bestOf: number | null = null;
    let sideMode: MatchupSideMode = "bo1";

    if (matchRow) {
      const resolved = resolveScheduledTeamsAndSide(matchRow, tAId, tBId, swap);
      tAId = resolved.teamAId;
      tBId = resolved.teamBId;
      roundLabel = resolved.roundLabel;
      bestOf = resolved.bestOf;
      sideMode = resolved.sideMode;
    }

    const teamA = ctx.teams.find((t) => t.teamId === tAId);
    const teamB = ctx.teams.find((t) => t.teamId === tBId);
    if (teamA && teamB) {
      const leaguePrefix = deriveLeaguePrefix(ctx.leagueName);
      const seasonDiv = `${leaguePrefix} ${ctx.seasonName}`.trim();
      const sideNote =
        matchRow && sideMode === "neutral" ? "Sides TBD" : null;
      const roundParts = [
        roundLabel,
        bestOf ? `Bo${bestOf}` : null,
        sideNote,
      ].filter(Boolean);
      const roundTag = roundParts.length > 0 ? roundParts.join(" • ") : null;

      if (cleanBeforeSeries || (matchRow && isPastScheduledMatch(matchRow))) {
        ogTitle = `${teamA.teamName} vs ${teamB.teamName} — Pre-Match Breakdown`;
      } else {
        ogTitle = `${teamA.teamName} vs ${teamB.teamName} — Matchup Breakdown`;
      }
      pageTitle = `${ogTitle} | Rankr`;
      description = roundTag || `${seasonDiv} • ${teamA.divisionName}`;
    }
  }

  const canonicalPath =
    cleanMatchId && !cleanBeforeSeries
      ? `/stats/matchup/${encodeURIComponent(cleanMatchId)}`
      : "/stats/matchup";

  return {
    title: pageTitle,
    description,
    alternates: { canonical: canonicalPath },
    openGraph: {
      type: "website",
      siteName: "Rankr",
      title: ogTitle,
      description,
      images: [{ url: ogUrl, width: 1200, height: 630, alt: ogTitle }],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description,
      images: [ogUrl],
    },
  };
}

export interface LoadedMatchupPageData {
  empty: boolean;
  disabledReason?: "not_enabled" | null;
  ddVersion: string;
  leagueName: string;
  seasonName: string;
  seasonSlug: string | null;
  divisionName: string;
  divisionThemeKey: string;
  divisionThemes: DivisionTheme[];
  divisionOptions: MatchupDivisionOption[];
  selectedDivisionId: string;
  teamOptions: MatchupTeamOption[];
  breakdown: MatchupBreakdown | null;
  breakdownRegular: MatchupBreakdown | null;
  breakdownPlayoffs: MatchupBreakdown | null;
  selectedTeamAId: string;
  selectedTeamBId: string;
  scheduledMatchId: string | null;
  isSwapped: boolean;
  fearlessDraft?: boolean;
  upcomingScheduledMatch: UpcomingScheduledMatchLink | null;
}

export async function loadMatchupPageData(
  opts: MatchupRouteOptions
): Promise<LoadedMatchupPageData> {
  const cleanMatchId = opts.matchId?.trim() || "";
  const cleanBeforeSeries = opts.beforeSeries?.trim() || "";
  const swap = Boolean(opts.swap);

  let matchRow: ScheduledMatchRow | null = null;
  let requestedSeason = opts.season?.trim() || undefined;

  if (cleanMatchId) {
    const res = await fetchScheduledMatchContext(cleanMatchId).catch(() => ({
      matchRow: null,
      seasonSlug: null,
    }));
    matchRow = res.matchRow;
    if (!requestedSeason && res.seasonSlug) {
      requestedSeason = res.seasonSlug;
    }
  }

  const baseCtx = await loadPublicStatsContext(requestedSeason, {
    isExplicitSeason: Boolean(requestedSeason),
    includeRiotStats: false,
  });

  const matchupAllowed =
    (baseCtx.enabledFeatures?.playerStats ?? true) ||
    (baseCtx.enabledFeatures?.scouting ?? true);

  if (!baseCtx.seasonId || !matchupAllowed || baseCtx.teams.length < 2) {
    return {
      empty: true,
      disabledReason: baseCtx.seasonId && !matchupAllowed ? "not_enabled" : null,
      ddVersion: baseCtx.ddVersion,
      leagueName: baseCtx.leagueName,
      seasonName: baseCtx.seasonName,
      seasonSlug: baseCtx.seasonSlug,
      divisionName: "",
      divisionThemeKey: "baron",
      divisionThemes: baseCtx.divisionThemes,
      divisionOptions: [],
      selectedDivisionId: "",
      teamOptions: [],
      breakdown: null,
      breakdownRegular: null,
      breakdownPlayoffs: null,
      selectedTeamAId: "",
      selectedTeamBId: "",
      scheduledMatchId: null,
      isSwapped: false,
      upcomingScheduledMatch: null,
    };
  }

  let teamAId = opts.teamA?.trim() || "";
  let teamBId = opts.teamB?.trim() || "";
  let roundLabel: string | null = null;
  let bestOf: number | null = null;
  let sideMode: MatchupSideMode = "bo1";

  if (matchRow) {
    const resolved = resolveScheduledTeamsAndSide(
      matchRow,
      teamAId,
      teamBId,
      swap
    );
    teamAId = resolved.teamAId;
    teamBId = resolved.teamBId;
    roundLabel = resolved.roundLabel;
    bestOf = resolved.bestOf;
    sideMode = resolved.sideMode;
  }

  const requestedDivParam = opts.division?.trim().toLowerCase() || "";
  const explicitDiv = requestedDivParam
    ? baseCtx.divisions.find(
        (d) =>
          d.id.toLowerCase() === requestedDivParam ||
          d.slug.toLowerCase() === requestedDivParam
      ) ?? null
    : null;

  const matchedTeamA = baseCtx.teams.find((t) => t.teamId === teamAId) ?? null;
  const matchedTeamB = baseCtx.teams.find((t) => t.teamId === teamBId) ?? null;
  const isCrossDivRequest =
    requestedDivParam === "all" ||
    Boolean(
      matchedTeamA &&
        matchedTeamB &&
        matchedTeamA.divisionId !== matchedTeamB.divisionId
    ) ||
    Boolean(matchRow && !matchRow.division_id);

  const activeDiv = isCrossDivRequest
    ? null
    : explicitDiv ??
      (matchRow?.division_id
        ? baseCtx.divisions.find((d) => d.id === matchRow!.division_id) ?? null
        : null) ??
      (matchedTeamA
        ? baseCtx.divisions.find((d) => d.id === matchedTeamA.divisionId) ??
          null
        : null) ??
      baseCtx.divisions[0] ??
      null;

  const divTeams = activeDiv
    ? baseCtx.teams.filter((t) => t.divisionId === activeDiv.id)
    : baseCtx.teams;

  if (!teamAId || !divTeams.some((t) => t.teamId === teamAId)) {
    teamAId = divTeams[0]?.teamId ?? "";
  }
  if (
    !teamBId ||
    teamBId === teamAId ||
    !divTeams.some((t) => t.teamId === teamBId)
  ) {
    teamBId = divTeams.find((t) => t.teamId !== teamAId)?.teamId ?? "";
  }

  const scopedTeamIds = [teamAId, teamBId].filter(Boolean);
  const ctx = await loadPublicStatsContext(requestedSeason, {
    isExplicitSeason: Boolean(requestedSeason),
    includeRiotStats: scopedTeamIds.length > 0,
    teamIdsFilter: scopedTeamIds,
  });

  // When viewing a generic matchup, check if this pair has an upcoming scheduled match
  let upcomingScheduledMatch: UpcomingScheduledMatchLink | null = null;
  if (!matchRow && !cleanBeforeSeries && teamAId && teamBId && ctx.seasonId) {
    const pub = createPublicClient();
    const { data: pairMatches } = await pub
      .from("season_matches")
      .select("id, round_label, best_of, scheduled_at, status, stage, round_number, team_a_id, team_b_id")
      .eq("season_id", ctx.seasonId)
      .neq("status", "completed")
      .or(
        `and(team_a_id.eq.${teamAId},team_b_id.eq.${teamBId}),and(team_a_id.eq.${teamBId},team_b_id.eq.${teamAId})`
      );

    if (Array.isArray(pairMatches) && pairMatches.length > 0) {
      const nowMs = Date.now();
      const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
      const upcoming = pairMatches
        .filter((m) => {
          if (!m.scheduled_at) return true;
          const ts = Date.parse(String(m.scheduled_at));
          return Number.isNaN(ts) || nowMs <= ts + SIX_HOURS_MS;
        })
        .sort((a, b) => {
          const aTs = a.scheduled_at ? Date.parse(String(a.scheduled_at)) : NaN;
          const bTs = b.scheduled_at ? Date.parse(String(b.scheduled_at)) : NaN;
          if (!Number.isNaN(aTs) && !Number.isNaN(bTs) && aTs !== bTs) {
            return aTs - bTs;
          }
          return (Number(a.round_number) || 0) - (Number(b.round_number) || 0);
        });
      const first = upcoming[0];
      if (first) {
        upcomingScheduledMatch = {
          id: String(first.id),
          roundLabel: String(first.round_label || "Scheduled Match"),
          bestOf: typeof first.best_of === "number" ? first.best_of : 1,
        };
      }
    }
  }

  const enrichedByKey = new Map(ctx.players.map((p) => [p.playerKey, p]));
  const mergedPlayers = baseCtx.players.map(
    (p) => enrichedByKey.get(p.playerKey) ?? p
  );

  const [sheetSummary, allSeries] = await Promise.all([
    fetchLeagueSheetStats(mergedPlayers, baseCtx.teams, ctx.sheetConfig).catch(
      () => null
    ),
    fetchAllLeagueSeries(ctx.sheetConfig).catch(() => []),
  ]);

  const teamA = ctx.teams.find((t) => t.teamId === teamAId) ?? null;
  const teamB = ctx.teams.find((t) => t.teamId === teamBId) ?? null;

  let effectiveBeforeSeriesKey: string | null = cleanBeforeSeries || null;
  let effectiveBeforeRoundLabel: string | null = null;

  if (!matchRow && cleanBeforeSeries) {
    const targetSeries = allSeries.find(
      (s) => s.seriesKey === cleanBeforeSeries
    );
    sideMode =
      targetSeries && targetSeries.games.length > 1 ? "game1" : "bo1";
  } else if (matchRow && !effectiveBeforeSeriesKey && isPastScheduledMatch(matchRow) && teamA && teamB) {
    const scheduledRound = resolveScheduledRoundLabel(matchRow);
    const targetRank = scheduledRound ? roundOrderRank(scheduledRound) : 999;
    const normA = teamA.teamName.trim().toLowerCase();
    const normB = teamB.teamName.trim().toLowerCase();
    const matchedSeries =
      targetRank !== 999
        ? allSeries.find((s) => {
            const sA = s.teamA.trim().toLowerCase();
            const sB = s.teamB.trim().toLowerCase();
            const samePair =
              (sA === normA && sB === normB) || (sA === normB && sB === normA);
            return samePair && roundOrderRank(s.roundLabel) === targetRank;
          })
        : undefined;
    if (matchedSeries) {
      effectiveBeforeSeriesKey = matchedSeries.seriesKey;
    } else if (scheduledRound) {
      effectiveBeforeRoundLabel = scheduledRound;
    }
  }

  const breakdownRegular =
    teamA && teamB && teamA.teamId !== teamB.teamId
      ? buildMatchupBreakdown({
          teamA,
          teamB,
          leagueTeams: sheetSummary?.teams ?? [],
          leaguePlayers: sheetSummary?.players ?? [],
          allSoloPlayers: mergedPlayers,
          allSeries,
          beforeSeriesKey: effectiveBeforeSeriesKey,
          beforeRoundLabel: effectiveBeforeRoundLabel,
          roundLabel,
          bestOf,
          sideMode,
          statsStage: "regular",
          frozenRatings: sheetSummary?.frozenRatings,
        })
      : null;

  const breakdownPlayoffs =
    teamA &&
    teamB &&
    teamA.teamId !== teamB.teamId &&
    breakdownRegular?.hasPlayoffStats
      ? buildMatchupBreakdown({
          teamA,
          teamB,
          leagueTeams: sheetSummary?.teams ?? [],
          leaguePlayers: sheetSummary?.players ?? [],
          allSoloPlayers: mergedPlayers,
          allSeries,
          beforeSeriesKey: effectiveBeforeSeriesKey,
          beforeRoundLabel: effectiveBeforeRoundLabel,
          roundLabel,
          bestOf,
          sideMode,
          statsStage: "playoffs",
          frozenRatings: sheetSummary?.frozenRatings,
        })
      : null;

  const breakdown =
    breakdownPlayoffs &&
    breakdownRegular &&
    breakdownRegular.teamA.playoffGames > 0 &&
    breakdownRegular.teamB.playoffGames > 0
      ? breakdownPlayoffs
      : breakdownRegular;

  const divisionOptions: MatchupDivisionOption[] = [
    ...ctx.divisions.map((d) => ({
      id: d.id,
      name: d.name,
      slug: d.slug,
    })),
    ...(ctx.divisions.length > 1
      ? [{ id: "all", name: "All Divisions", slug: "all" }]
      : []),
  ];

  const teamOptions: MatchupTeamOption[] = ctx.teams.map((t) => ({
    teamId: t.teamId,
    teamName: t.teamName,
    divisionId: t.divisionId,
    divisionName: t.divisionName,
    logoUrl: t.logoUrl,
  }));

  return {
    empty: false,
    ddVersion: ctx.ddVersion,
    leagueName: ctx.leagueName,
    seasonName: ctx.seasonName,
    seasonSlug: ctx.seasonSlug,
    divisionName:
      activeDiv?.name ?? (ctx.divisions.length > 1 ? "All Divisions" : ""),
    divisionThemeKey:
      activeDiv?.theme_key ??
      ctx.seasonThemeKey ??
      ctx.leagueThemeKey ??
      "rankr",
    divisionThemes: ctx.divisionThemes,
    divisionOptions,
    selectedDivisionId:
      activeDiv?.id ?? (ctx.divisions.length > 1 ? "all" : ""),
    teamOptions,
    breakdown,
    breakdownRegular,
    breakdownPlayoffs,
    selectedTeamAId: teamAId,
    selectedTeamBId: teamBId,
    scheduledMatchId: matchRow ? matchRow.id : null,
    isSwapped: Boolean(matchRow && swap),
    fearlessDraft: Boolean(ctx.fearlessDraft),
    upcomingScheduledMatch,
  };
}
