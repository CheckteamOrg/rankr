import type { Metadata } from "next";
import {
  SchedulesHub,
  type MatchHubPlayedSeries,
  type MatchHubPlayerKeyMap,
  type MatchHubTeamStatInfo,
} from "@/components/schedules/SchedulesHub";
import type {
  Division,
  Season,
  SeasonMatch,
  Team,
  TournamentCode,
} from "@/types/database";
import {
  fetchAllLeagueSeries,
  fetchLeagueSheetStats,
} from "@/utils/leagueStats";
import { getPlayoffRoundOrder, isPlayoffLabel } from "@/utils/playoffRounds";
import {
  getFocusedSeasonContext,
  getPreferredDivisionSlug,
  getPreferredTeamId,
} from "@/utils/focusedSeasonServer";
import { loadCachedTeamHubPublicData } from "@/utils/cachedConfig";
import { loadPublicStatsContext } from "@/utils/riotStatsServer";
import { loadSchedulesPickemSplits } from "@/utils/pickemsServer";
import { PICKEMS_ADMIN_ONLY } from "@/utils/pickemsFeatureGate";
import { resolveSeasonFeatures } from "@/utils/seasonFeatures";
import { createClient } from "@/utils/supabase/server";
import {
  getCaptainTeamIds,
  getServerAuthContext,
} from "@/utils/supabase/serverAuth";

export const metadata: Metadata = {
  title: "Schedules | Rankr",
  alternates: { canonical: "/schedules" },
};

export const dynamic = "force-dynamic";

export default async function SchedulesPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string; division?: string; team?: string }>;
}) {
  const [
    params,
    auth,
    supabase,
    seasonFocus,
    preferredDivisionSlug,
    preferredTeamId,
  ] = await Promise.all([
    searchParams,
    getServerAuthContext(),
    createClient(),
    getFocusedSeasonContext(undefined),
    getPreferredDivisionSlug(),
    getPreferredTeamId(),
  ]);

  const captainTeamIds = auth.user
    ? await getCaptainTeamIds(supabase, auth.discordId, auth)
    : [];

  const { seasons, divisions, teams, matches } =
    await loadCachedTeamHubPublicData();

  const allVisibleSeasons = (seasons as Season[]).filter(
    (s) => Boolean(s.is_active) || Boolean(s.is_archived) || auth.isAdmin
  );
  const seasonList = allVisibleSeasons.filter(
    (s) => resolveSeasonFeatures(s).schedules
  );
  const divisionList = divisions as Division[];
  const teamList = teams as Team[];
  const matchList = matches as SeasonMatch[];

  const divById = new Map(divisionList.map((d) => [d.id, d]));
  const seasonById = new Map(seasonList.map((s) => [s.id, s]));
  const opLeagueSet = new Set(auth.operatorLeagueIds);
  const captainTeamSet = new Set(captainTeamIds);

  const requestedSeasonParam = params.season?.trim() ?? "";
  const isExplicitAll =
    requestedSeasonParam === "all" || requestedSeasonParam === "__all__";
  const liveSeasonList = seasonList.filter(
    (s) => s.is_active && !Boolean(s.is_archived)
  );
  const captainDefaultTeam =
    teamList.find((t) => {
      if (!captainTeamSet.has(t.id)) return false;
      const d = t.division_id ? divById.get(t.division_id) : undefined;
      const s = seasonById.get(t.season_id || d?.season_id || "");
      return Boolean(s?.is_active && !s?.is_archived);
    }) ?? teamList.find((t) => captainTeamSet.has(t.id));
  const captainSeason = captainDefaultTeam
    ? seasonById.get(
        captainDefaultTeam.season_id ||
          (captainDefaultTeam.division_id
            ? divById.get(captainDefaultTeam.division_id)?.season_id ?? ""
            : "")
      )
    : undefined;

  const selectedSeason =
    (requestedSeasonParam && !isExplicitAll
      ? seasonList.find(
          (s) => s.slug === requestedSeasonParam || s.id === requestedSeasonParam
        )
      : undefined) ??
    captainSeason ??
    (!isExplicitAll && seasonFocus.slug
      ? (liveSeasonList.length > 0 ? liveSeasonList : seasonList).find(
          (s) => s.slug === seasonFocus.slug
        )
      : undefined) ??
    liveSeasonList.find((s) => matchList.some((m) => m.season_id === s.id)) ??
    liveSeasonList.find((s) =>
      Boolean((s as { stats_sheet_id?: string | null }).stats_sheet_id)
    ) ??
    liveSeasonList[0] ??
    seasonList[0];

  const seasonDivisions = selectedSeason
    ? divisionList.filter((d) => d.season_id === selectedSeason.id)
    : [];
  const seasonDivIds = new Set(seasonDivisions.map((d) => d.id));
  const seasonTeams = selectedSeason
    ? teamList.filter(
        (t) =>
          t.season_id === selectedSeason.id ||
          (t.division_id ? seasonDivIds.has(t.division_id) : false)
      )
    : [];
  const seasonMatches = selectedSeason
    ? matchList.filter((m) => m.season_id === selectedSeason.id)
    : [];

  const codeAccessTeamIds = auth.user
    ? seasonTeams
        .filter((t) => {
          if (auth.isAdmin) return true;
          if (captainTeamSet.has(t.id)) return true;
          const div = t.division_id ? divById.get(t.division_id) : undefined;
          const season = seasonById.get(t.season_id || div?.season_id || "");
          return Boolean(season && opLeagueSet.has(season.league_id));
        })
        .map((t) => t.id)
    : [];
  const codeAccessTeamSet = new Set(codeAccessTeamIds);

  let codeList: TournamentCode[] = [];
  if (codeAccessTeamIds.length > 0 && seasonMatches.length > 0) {
    const codesRes = await supabase
      .from("tournament_codes")
      .select("*")
      .neq("status", "superseded")
      .in(
        "match_id",
        seasonMatches.map((m) => m.id)
      );
    if (!codesRes.error && Array.isArray(codesRes.data)) {
      const matchById = new Map(seasonMatches.map((m) => [m.id, m]));
      codeList = (codesRes.data as TournamentCode[]).filter((c) => {
        if (auth.isAdmin) return true;
        const match = matchById.get(c.match_id);
        if (!match) return false;
        return Boolean(
          (match.team_a_id && codeAccessTeamSet.has(match.team_a_id)) ||
            (match.team_b_id && codeAccessTeamSet.has(match.team_b_id))
        );
      });
    }
  }

  const accessibleTeamIds = seasonTeams.map((t) => t.id);
  const requestedTeamId = params.team?.trim() ?? "";
  const requestedDivSlug = params.division?.trim() ?? "";
  const isExplicitAllTeams =
    requestedTeamId.toLowerCase() === "all" ||
    (Boolean(requestedDivSlug) && !requestedTeamId);
  const rememberedTeamId = preferredTeamId ?? "";
  const defaultDiv =
    (requestedDivSlug
      ? seasonDivisions.find(
          (d) =>
            d.slug.toLowerCase() === requestedDivSlug.toLowerCase() ||
            d.id === requestedDivSlug
        )
      : undefined) ??
    (preferredDivisionSlug
      ? seasonDivisions.find((d) => d.slug === preferredDivisionSlug)
      : undefined) ??
    seasonDivisions[0];
  const defaultTeam = isExplicitAllTeams
    ? undefined
    : (requestedTeamId
        ? seasonTeams.find((t) => t.id === requestedTeamId)
        : undefined) ??
      seasonTeams.find((t) => captainTeamSet.has(t.id)) ??
      (rememberedTeamId
        ? seasonTeams.find((t) => t.id === rememberedTeamId)
        : undefined);
  const defaultTeamId = defaultTeam?.id ?? "";
  const defaultDivisionId = defaultTeam?.division_id ?? defaultDiv?.id ?? "";

  const isSelectedSandbox = Boolean(
    auth.isAdmin &&
      selectedSeason &&
      !selectedSeason.is_active &&
      !selectedSeason.is_archived
  );
  const statsCtx = await loadPublicStatsContext(selectedSeason?.slug, {
    includeRiotStats: false,
    includeInactive: isSelectedSandbox,
    isExplicitSeason: isSelectedSandbox,
  }).catch(() => null);

  const teamStatsMap: Record<string, MatchHubTeamStatInfo> = {};
  const playerKeyByName: MatchHubPlayerKeyMap = {};
  let playedSeries: MatchHubPlayedSeries[] = [];

  if (statsCtx) {
    const [sheetSummary, allSeries] = await Promise.all([
      fetchLeagueSheetStats(
        statsCtx.players,
        statsCtx.teams,
        statsCtx.sheetConfig
      ).catch(() => null),
      fetchAllLeagueSeries(statsCtx.sheetConfig).catch(() => []),
    ]);

    playedSeries = allSeries.map((s, idx) => {
      const roundPrefix = (s.matchLabel.split("_")[0] ?? "").trim();
      const isPlayoffs =
        isPlayoffLabel(roundPrefix) || isPlayoffLabel(s.roundLabel);
      const roundMatch = s.roundLabel.match(/(\d+)/);
      const roundNum = roundMatch ? Number(roundMatch[1]) : idx + 1;
      const roundOrder = isPlayoffs
        ? 1000 + getPlayoffRoundOrder(s.roundLabel || roundPrefix, roundNum)
        : roundNum;

      const teamALower = s.teamA.trim().toLowerCase();
      const teamBLower = s.teamB.trim().toLowerCase();
      const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"];

      const getChampsForGame = (
        game: (typeof s.games)[number],
        targetLower: string
      ): string[] => {
        const blueLower = game.blueTeam.trim().toLowerCase();
        const side = blueLower === targetLower ? "Blue" : "Red";
        return game.players
          .filter((p) => p.side === side && p.champion)
          .sort(
            (a, b) =>
              ROLE_ORDER.indexOf(a.role.toLowerCase()) -
              ROLE_ORDER.indexOf(b.role.toLowerCase())
          )
          .slice(0, 5)
          .map((p) => p.champion);
      };

      let teamAKills = 0;
      let teamBKills = 0;
      let totalDur = 0;
      const games = s.games.map((g, gIdx) => {
        const dur = g.gameDuration || 0;
        totalDur += dur;
        const blueLower = g.blueTeam.trim().toLowerCase();
        const teamAIsBlue = blueLower === teamALower;
        const gTeamAKills = teamAIsBlue ? g.blueKills : g.redKills;
        const gTeamBKills = teamAIsBlue ? g.redKills : g.blueKills;
        teamAKills += gTeamAKills;
        teamBKills += gTeamBKills;
        return {
          gameId: g.gameId,
          gameNumber: gIdx + 1,
          winnerTeam: g.winnerTeam,
          teamASide: (teamAIsBlue ? "Blue" : "Red") as "Blue" | "Red",
          teamAKills: gTeamAKills,
          teamBKills: gTeamBKills,
          durationSec: dur,
          teamAChamps: getChampsForGame(g, teamALower),
          teamBChamps: getChampsForGame(g, teamBLower),
        };
      });

      const lastGame = s.games[s.games.length - 1];
      const teamASide: "Blue" | "Red" | null =
        s.games.length === 1 && lastGame
          ? lastGame.blueTeam.trim().toLowerCase() === teamALower
            ? "Blue"
            : "Red"
          : null;

      return {
        seriesKey: s.seriesKey,
        matchLabel: s.matchLabel,
        roundLabel: s.roundLabel,
        roundOrder,
        teamA: s.teamA,
        teamB: s.teamB,
        teamAWins: s.teamAWins,
        teamBWins: s.teamBWins,
        isPlayoffs,
        gamesCount: s.games.length,
        avgDurationSec:
          s.games.length > 0 ? Math.round(totalDur / s.games.length) : 0,
        teamAKills,
        teamBKills,
        teamAChamps: lastGame ? getChampsForGame(lastGame, teamALower) : [],
        teamBChamps: lastGame ? getChampsForGame(lastGame, teamBLower) : [],
        teamASide,
        games,
        isManualResult: Boolean(s.isManualResult),
      };
    });

    const selectedFeatures = resolveSeasonFeatures(selectedSeason);
    const effectiveTeams = sheetSummary?.teams ?? statsCtx.teams;
    const effectivePlayers = sheetSummary?.players ?? statsCtx.players;

    if (selectedFeatures.standings) {
      for (const t of effectiveTeams) {
        teamStatsMap[t.teamId] = {
          teamId: t.teamId,
          wins: t.seriesWins ?? t.wins,
          losses: t.seriesLosses ?? Math.max(0, t.games - t.wins),
          seed: t.seed ?? null,
        };
      }
    }

    for (const p of effectivePlayers) {
      const full = p.riotId.trim().toLowerCase();
      const short = full.split("#")[0].trim();
      if (full) playerKeyByName[full] = p.playerKey;
      if (short) playerKeyByName[short] = p.playerKey;
    }
  }

  const pickemsEnabled = Boolean(
    (!PICKEMS_ADMIN_ONLY || auth.isAdmin) &&
      selectedSeason &&
      resolveSeasonFeatures(selectedSeason).pickems
  );
  const pickemSplitsByMatchId =
    pickemsEnabled && selectedSeason
      ? await loadSchedulesPickemSplits([selectedSeason.id])
      : {};

  return (
    <SchedulesHub
      seasons={seasonList}
      selectedSeasonSlug={selectedSeason?.slug ?? ""}
      divisions={seasonDivisions}
      teams={seasonTeams}
      accessibleTeamIds={accessibleTeamIds}
      codeAccessTeamIds={codeAccessTeamIds}
      defaultTeamId={defaultTeamId}
      defaultDivisionId={defaultDivisionId}
      matches={seasonMatches}
      initialCodes={codeList}
      teamStatsMap={teamStatsMap}
      playerKeyByName={playerKeyByName}
      playedSeries={playedSeries}
      ddVersion={statsCtx?.ddVersion ?? "16.24.1"}
      divisionThemes={statsCtx?.divisionThemes ?? []}
      isOperatorOrAdmin={auth.isAdmin || auth.isOperator}
      pickemsEnabled={pickemsEnabled}
      pickemSplitsByMatchId={pickemSplitsByMatchId}
    />
  );
}
