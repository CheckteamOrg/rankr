import type {
  DivisionPlayoffBracket,
  DivisionTheme,
} from "@/types/database";
import { loadPublicStatsContext } from "@/utils/riotStatsServer";
import {
  fetchAllLeagueSeries,
  fetchLeagueSheetStats,
  type PlayoffSeriesMatchup,
} from "@/utils/leagueStats";
import { resolveEffectiveTheme } from "@/utils/themes";
import { sortTeamsForStandings } from "@/utils/statsOverview";
import {
  buildMatchupBreakdown,
  type MatchupBreakdown,
} from "@/utils/matchupAnalysis";

export interface BroadcastStandingRow {
  teamId: string;
  teamName: string;
  logoUrl: string | null;
  seed: number;
  seriesWins: number;
  seriesLosses: number;
  wins: number;
  losses: number;
  winRate: number;
  seriesStreak: number;
}

export interface BroadcastOverlayPayload {
  ddVersion: string;
  leagueName: string;
  leagueLogoUrl: string | null;
  seasonId: string | null;
  seasonName: string;
  seasonSlug: string | null;
  divisionId: string | null;
  divisionName: string;
  divisionLogoUrl: string | null;
  theme: DivisionTheme;
  matchup: MatchupBreakdown | null;
  matchupRegular?: MatchupBreakdown | null;
  matchupPlayoffs?: MatchupBreakdown | null;
  standings: BroadcastStandingRow[];
  playoffBracket: DivisionPlayoffBracket | null;
  playoffSeries: PlayoffSeriesMatchup[];
}

export async function loadBroadcastPayload(params: {
  seasonSlug?: string | null;
  seasonId?: string | null;
  divisionId?: string | null;
  teamAId?: string | null;
  teamBId?: string | null;
  roundLabel?: string | null;
  bestOf?: number | null;
}): Promise<BroadcastOverlayPayload | null> {
  const teamIdsFilter = [params.teamAId, params.teamBId].filter(
    (id): id is string => Boolean(id)
  );
  const ctx = await loadPublicStatsContext(
    params.seasonSlug ?? undefined,
    {
      isExplicitSeason: Boolean(params.seasonSlug),
      includeRiotStats: teamIdsFilter.length > 0,
      teamIdsFilter: teamIdsFilter.length > 0 ? teamIdsFilter : undefined,
    }
  );

  if (!ctx.seasonId) return null;

  const [sheetSummary, allSeries] = await Promise.all([
    fetchLeagueSheetStats(ctx.players, ctx.teams, ctx.sheetConfig).catch(
      () => null
    ),
    fetchAllLeagueSeries(ctx.sheetConfig).catch(() => []),
  ]);

  const teamA = params.teamAId
    ? ctx.teams.find((t) => t.teamId === params.teamAId) ?? null
    : null;
  const teamB = params.teamBId
    ? ctx.teams.find((t) => t.teamId === params.teamBId) ?? null
    : null;

  const resolvedDivisionId =
    params.divisionId ||
    teamA?.divisionId ||
    teamB?.divisionId ||
    ctx.divisions[0]?.id ||
    null;

  const divObj = resolvedDivisionId
    ? ctx.divisions.find((d) => d.id === resolvedDivisionId) ?? null
    : ctx.divisions[0] ?? null;
  const theme = resolveEffectiveTheme({
    divisionThemeKey: divObj?.theme_key,
    seasonThemeKey: ctx.seasonThemeKey,
    leagueThemeKey: ctx.leagueThemeKey,
    themes: ctx.divisionThemes,
  });

  const leagueTeams = sheetSummary?.teams ?? [];
  const leaguePlayers = sheetSummary?.players ?? [];

  const matchupRegular =
    teamA && teamB && teamA.teamId !== teamB.teamId
      ? buildMatchupBreakdown({
          teamA,
          teamB,
          leagueTeams,
          leaguePlayers,
          allSoloPlayers: ctx.players,
          allSeries,
          roundLabel: params.roundLabel ?? null,
          bestOf: params.bestOf ?? null,
          statsStage: "regular",
          frozenRatings: sheetSummary?.frozenRatings,
        })
      : null;

  const matchupPlayoffs =
    teamA &&
    teamB &&
    teamA.teamId !== teamB.teamId &&
    matchupRegular?.hasPlayoffStats
      ? buildMatchupBreakdown({
          teamA,
          teamB,
          leagueTeams,
          leaguePlayers,
          allSoloPlayers: ctx.players,
          allSeries,
          roundLabel: params.roundLabel ?? null,
          bestOf: params.bestOf ?? null,
          statsStage: "playoffs",
          frozenRatings: sheetSummary?.frozenRatings,
        })
      : null;

  const matchup =
    matchupPlayoffs &&
    matchupRegular &&
    matchupRegular.teamA.playoffGames > 0 &&
    matchupRegular.teamB.playoffGames > 0
      ? matchupPlayoffs
      : matchupRegular;

  // Division standings
  const divLeagueTeams = leagueTeams.filter(
    (t) => !resolvedDivisionId || t.divisionId === resolvedDivisionId
  );
  const baseDivTeams = ctx.teams.filter(
    (t) => !resolvedDivisionId || t.divisionId === resolvedDivisionId
  );
  const leagueById = new Map(divLeagueTeams.map((t) => [t.teamId, t]));
  const mergedStandings = baseDivTeams.map((t) => leagueById.get(t.teamId) ?? t);
  const sortedStandings = sortTeamsForStandings(
    mergedStandings,
    resolvedDivisionId ?? "all"
  );

  const standings: BroadcastStandingRow[] = sortedStandings.map((t, idx) => ({
    teamId: t.teamId,
    teamName: t.teamName,
    logoUrl: t.logoUrl,
    seed: t.seed ?? idx + 1,
    seriesWins: t.seriesWins ?? t.wins,
    seriesLosses: t.seriesLosses ?? Math.max(0, t.games - t.wins),
    wins: t.wins,
    losses: Math.max(0, t.games - t.wins),
    winRate: t.winRate,
    seriesStreak: t.seriesStreak ?? 0,
  }));

  const hasSeasonWideBracket = Boolean(ctx.playoffBrackets?.["all"]);
  const playoffBracket =
    (resolvedDivisionId && ctx.playoffBrackets
      ? ctx.playoffBrackets[resolvedDivisionId] ?? null
      : null) ??
    (ctx.playoffBrackets?.["all"] ?? null);
  const playoffSeries = (sheetSummary?.playoffSeries ?? []).filter((s) =>
    hasSeasonWideBracket && !(resolvedDivisionId && ctx.playoffBrackets?.[resolvedDivisionId])
      ? true
      : !resolvedDivisionId ||
        s.divisionId === resolvedDivisionId ||
        s.divisionId === "all" ||
        s.teamADivisionId === resolvedDivisionId ||
        s.teamBDivisionId === resolvedDivisionId
  );

  return {
    ddVersion: ctx.ddVersion,
    leagueName: ctx.leagueName,
    leagueLogoUrl: ctx.leagueLogoUrl,
    seasonId: ctx.seasonId,
    seasonName: ctx.seasonName,
    seasonSlug: ctx.seasonSlug,
    divisionId: divObj?.id ?? resolvedDivisionId,
    divisionName: divObj?.name ?? "",
    divisionLogoUrl: divObj?.logo_url ?? null,
    theme,
    matchup,
    matchupRegular,
    matchupPlayoffs,
    standings,
    playoffBracket,
    playoffSeries,
  };
}
