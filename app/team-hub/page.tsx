import type { Metadata } from "next";
import {
  TeamMatchHub,
  type MatchHubPlayedSeries,
  type MatchHubPlayerKeyMap,
  type MatchHubTeamStatInfo,
} from "@/components/matches/TeamMatchHub";
import type {
  Division,
  Season,
  SeasonMatch,
  Team,
  TournamentCode,
} from "@/types/database";
import {
  fetchAllScdlSeries,
  fetchScdlSheetStats,
} from "@/utils/leagueStats";
import {
  getFocusedSeasonContext,
  getPreferredDivisionSlug,
  getPreferredTeamId,
} from "@/utils/focusedSeasonServer";
import { loadPublicStatsContext } from "@/utils/riotStatsServer";
import { createClient } from "@/utils/supabase/server";
import {
  getCaptainTeamIds,
  getServerAuthContext,
} from "@/utils/supabase/serverAuth";

export const metadata: Metadata = {
  title: "Team Hub | Rankr",
  alternates: { canonical: "/team-hub" },
};

export const dynamic = "force-dynamic";

export default async function TeamHubPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string; team?: string }>;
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

  const [{ data: seasons }, { data: divisions }, { data: teams }, matchesRes] =
    await Promise.all([
      supabase
        .from("seasons")
        .select("*, leagues ( id, name, short_name, slug, logo_url )")
        .order("is_active", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase.from("divisions").select("*").order("name"),
      supabase
        .from("teams")
        .select("*")
        .eq("is_active", true)
        .order("default_order", { ascending: true }),
      supabase
        .from("season_matches")
        .select("*")
        .order("round_number", { ascending: true }),
    ]);

  const seasonList = ((seasons ?? []) as Season[]).filter(
    (s) => Boolean(s.is_active) || Boolean(s.is_archived)
  );
  const divisionList = (divisions ?? []) as Division[];
  const teamList = (teams ?? []) as Team[];
  const matchList = !matchesRes.error
    ? ((matchesRes.data ?? []) as SeasonMatch[])
    : [];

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
      const d = divById.get(t.division_id);
      const s = d ? seasonById.get(d.season_id) : undefined;
      return Boolean(s?.is_active && !s?.is_archived);
    }) ?? teamList.find((t) => captainTeamSet.has(t.id));
  const captainSeason = captainDefaultTeam
    ? seasonById.get(divById.get(captainDefaultTeam.division_id)?.season_id ?? "")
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
  const seasonTeams = teamList.filter((t) => seasonDivIds.has(t.division_id));
  const seasonMatches = selectedSeason
    ? matchList.filter((m) => m.season_id === selectedSeason.id)
    : [];

  const codeAccessTeamIds = auth.user
    ? seasonTeams
        .filter((t) => {
          if (auth.isAdmin) return true;
          if (captainTeamSet.has(t.id)) return true;
          const div = divById.get(t.division_id);
          const season = div ? seasonById.get(div.season_id) : null;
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
  const rememberedTeamId = preferredTeamId ?? "";
  const defaultDiv =
    (preferredDivisionSlug
      ? seasonDivisions.find((d) => d.slug === preferredDivisionSlug)
      : undefined) ?? seasonDivisions[0];
  const defaultTeam =
    (requestedTeamId
      ? seasonTeams.find((t) => t.id === requestedTeamId)
      : undefined) ??
    (rememberedTeamId
      ? seasonTeams.find((t) => t.id === rememberedTeamId)
      : undefined) ??
    seasonTeams.find((t) => captainTeamSet.has(t.id)) ??
    (defaultDiv
      ? seasonTeams.find((t) => t.division_id === defaultDiv.id)
      : undefined) ??
    seasonTeams.find((t) => codeAccessTeamSet.has(t.id)) ??
    seasonTeams[0];
  const defaultTeamId = defaultTeam?.id ?? "";

  const statsCtx = await loadPublicStatsContext(selectedSeason?.slug, {
    includeRiotStats: false,
  }).catch(() => null);

  const teamStatsMap: Record<string, MatchHubTeamStatInfo> = {};
  const playerKeyByName: MatchHubPlayerKeyMap = {};
  let playedSeries: MatchHubPlayedSeries[] = [];

  if (statsCtx) {
    const [sheetSummary, allSeries] = await Promise.all([
      fetchScdlSheetStats(
        statsCtx.players,
        statsCtx.teams,
        statsCtx.sheetConfig
      ).catch(() => null),
      fetchAllScdlSeries(statsCtx.sheetConfig).catch(() => []),
    ]);

    playedSeries = allSeries.map((s, idx) => {
      const roundPrefix = (s.matchLabel.split("_")[0] ?? "").trim();
      const isPlayoffs =
        /\b(playoff|playoffs|po|quarter|quarters|qf|semi|semis|sf|final|finals|bracket|ub|lb)\b/i.test(
          roundPrefix
        ) ||
        /\b(playoff|playoffs|quarter|quarters|semi|semis|final|finals)\b/i.test(
          s.roundLabel
        );
      const roundMatch = s.roundLabel.match(/(\d+)/);
      const roundNum = roundMatch ? Number(roundMatch[1]) : idx + 1;
      const roundOrder = (isPlayoffs ? 1000 : 0) + roundNum;

      const teamALower = s.teamA.trim().toLowerCase();
      const teamBLower = s.teamB.trim().toLowerCase();
      let teamAKills = 0;
      let teamBKills = 0;
      let totalDur = 0;
      for (const g of s.games) {
        totalDur += g.gameDuration || 0;
        const blueLower = g.blueTeam.trim().toLowerCase();
        if (blueLower === teamALower) {
          teamAKills += g.blueKills;
          teamBKills += g.redKills;
        } else if (blueLower === teamBLower) {
          teamBKills += g.blueKills;
          teamAKills += g.redKills;
        }
      }

      const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"];
      const lastGame = s.games[s.games.length - 1];
      const getChampsForTeam = (targetLower: string): string[] => {
        if (!lastGame) return [];
        const blueLower = lastGame.blueTeam.trim().toLowerCase();
        const side = blueLower === targetLower ? "Blue" : "Red";
        return lastGame.players
          .filter((p) => p.side === side && p.champion)
          .sort(
            (a, b) =>
              ROLE_ORDER.indexOf(a.role.toLowerCase()) -
              ROLE_ORDER.indexOf(b.role.toLowerCase())
          )
          .slice(0, 5)
          .map((p) => p.champion);
      };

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
        teamAChamps: getChampsForTeam(teamALower),
        teamBChamps: getChampsForTeam(teamBLower),
        teamASide,
      };
    });

    const effectiveTeams = sheetSummary?.teams ?? statsCtx.teams;
    const effectivePlayers = sheetSummary?.players ?? statsCtx.players;

    for (const t of effectiveTeams) {
      teamStatsMap[t.teamId] = {
        teamId: t.teamId,
        wins: t.seriesWins ?? t.wins,
        losses: t.seriesLosses ?? Math.max(0, t.games - t.wins),
        seed: t.seed ?? null,
      };
    }

    for (const p of effectivePlayers) {
      const full = p.riotId.trim().toLowerCase();
      const short = full.split("#")[0].trim();
      if (full) playerKeyByName[full] = p.playerKey;
      if (short) playerKeyByName[short] = p.playerKey;
    }
  }

  return (
    <TeamMatchHub
      seasons={seasonList}
      selectedSeasonSlug={selectedSeason?.slug ?? ""}
      divisions={seasonDivisions}
      teams={seasonTeams}
      accessibleTeamIds={accessibleTeamIds}
      codeAccessTeamIds={codeAccessTeamIds}
      defaultTeamId={defaultTeamId}
      matches={seasonMatches}
      initialCodes={codeList}
      teamStatsMap={teamStatsMap}
      playerKeyByName={playerKeyByName}
      playedSeries={playedSeries}
      ddVersion={statsCtx?.ddVersion ?? "15.1.1"}
      divisionThemes={statsCtx?.divisionThemes ?? []}
      isOperatorOrAdmin={auth.isAdmin || auth.isOperator}
    />
  );
}
