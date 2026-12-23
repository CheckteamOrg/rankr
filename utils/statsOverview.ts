import type { DivisionOverviewStats } from "@/components/stats/StatsDivisionTab";
import { isPlayoffLabel } from "@/utils/playoffRounds";
import type { StatsWeekGroup } from "@/types/database";
import type {
  PlayoffSeriesMatchup,
  LeagueSeriesDetail,
  SheetSyncSummary,
} from "@/utils/leagueStats";
import type { FrozenRatingsMatrix, FrozenStageRatings } from "@/utils/frozenSeasonStats";
import {
  computeSeasonRecords,
  type SeasonRecordsScopeResult,
} from "@/utils/seasonRecords";
import { LEAGUE_ROLES } from "@/utils/roles";
import { parsePlayoffRoundKey } from "@/utils/playoffRounds";
import {
  computeWeeklySpotlightsByDiv,
  type ScheduleRoundHint,
  type WeeklySpotlightBucket,
} from "@/utils/weeklySpotlight";
import {
  computeStageRatingsMatrix,
  filterPlayersByStage,
  isMatchPlayoff,
  type AggregatedPlayerStats,
  type AggregatedTeamStats,
} from "@/utils/riotStatsAggregation";

export interface PrecomputedSheetDashboardMeta {
  hasPlayoffStats: boolean;
  stageMatchCountsByDiv: Record<string, { regular: number; playoffs: number }>;
  latestRegularRoundByDiv: Record<string, number | null>;
  playoffsCompleteByDiv?: Record<string, boolean>;
  overviewByDiv: Record<string, DivisionOverviewStats>;
  overviewByDivRegular?: Record<string, DivisionOverviewStats>;
  overviewByDivPlayoffs?: Record<string, DivisionOverviewStats>;
  recordsByDiv?: Record<string, SeasonRecordsScopeResult>;
  recordsByDivRegular?: Record<string, SeasonRecordsScopeResult>;
  recordsByDivPlayoffs?: Record<string, SeasonRecordsScopeResult>;
  weeklySpotlightsByDiv?: Record<string, WeeklySpotlightBucket[]>;
  regularPlayers?: AggregatedPlayerStats[];
  regularSubPlayers?: AggregatedPlayerStats[];
  playoffPlayers?: AggregatedPlayerStats[];
  playoffSubPlayers?: AggregatedPlayerStats[];
  frozenAt?: string | null;
  frozenRatingVersion?: string | null;
  frozenRatings?: FrozenRatingsMatrix;
  precomputedRatings?: FrozenRatingsMatrix;
  precomputedBracketRatings?: Record<string, FrozenStageRatings>;
}

export interface CompactSheetDashboardData {
  players: AggregatedPlayerStats[];
  subPlayers: AggregatedPlayerStats[];
  teams: AggregatedTeamStats[];
  playoffSeries: PlayoffSeriesMatchup[];
  fetchedAt: string;
  rowCount: number;
  matchCount: number;
  unrosteredPlayers?: SheetSyncSummary["unrosteredPlayers"];
  missingDraftGames?: SheetSyncSummary["missingDraftGames"];
  incompleteDataGames?: SheetSyncSummary["incompleteDataGames"];
  draftIntegrityIssues?: SheetSyncSummary["draftIntegrityIssues"];
  activeOverrideGameIds?: string[];
  bouncedBackGameIds?: string[];
  precomputed: PrecomputedSheetDashboardMeta;
}

export type PlayerSortKey =
  | "leagueRating"
  | "games"
  | "kda"
  | "kpPct"
  | "dpm"
  | "dmgPerGold"
  | "gpm"
  | "csPerMin"
  | "damageSharePct"
  | "visionPerMin"
  | "avgGoldDiff15"
  | "avgPostLaneGdPerMin"
  | "objectiveDpm"
  | "turretDpm"
  | "soloKills"
  | "assistsPerMin"
  | "ccPerMin"
  | "mitigatedPerDeath"
  | "firstBloodPct";

export function getPlayerSortValue(
  p: AggregatedPlayerStats,
  sortKey: PlayerSortKey
): number | null {
  if (sortKey === "games") return p.games;
  if (p.games <= 0) return null;
  switch (sortKey) {
    case "dmgPerGold":
      return p.gpm > 0 ? p.dpm / p.gpm : null;
    case "assistsPerMin":
      return p.avgGameMinutes > 0 ? p.assistsPerGame / p.avgGameMinutes : null;
    case "soloKills":
      return p.hasSoloKillsData ? p.soloKills : null;
    case "objectiveDpm":
      return p.objectiveDpm > 0 ? p.objectiveDpm : null;
    case "turretDpm":
      return p.turretDpm > 0 ? p.turretDpm : null;
    case "ccPerMin":
      return p.ccPerMin > 0 ? p.ccPerMin : null;
    case "mitigatedPerDeath":
      return p.mitigatedPerDeath > 0 ? p.mitigatedPerDeath : null;
    case "avgGoldDiff15":
      return p.avgGoldDiff15 ?? null;
    case "avgPostLaneGdPerMin":
      return p.avgPostLaneGdPerMin ?? null;
    case "firstBloodPct":
      return p.firstBloodPct ?? null;
    default:
      return p[sortKey];
  }
}

export function sortTeamsForStandings(
  teams: AggregatedTeamStats[],
  divisionFilter: string
): AggregatedTeamStats[] {
  return teams
    .filter((t) =>
      divisionFilter === "all" ? true : t.divisionId === divisionFilter
    )
    .sort((a, b) => {
      if (a.seed != null && b.seed != null && a.seed !== b.seed) {
        return a.seed - b.seed;
      }
      const aSeriesDiff =
        (a.seriesWins ?? a.wins) -
        (a.seriesLosses ?? Math.max(0, a.games - a.wins));
      const bSeriesDiff =
        (b.seriesWins ?? b.wins) -
        (b.seriesLosses ?? Math.max(0, b.games - b.wins));
      return (
        bSeriesDiff - aSeriesDiff ||
        b.winRate - a.winRate ||
        b.avgKda - a.avgKda
      );
    });
}

export function computeDivisionOverview(
  allDivisionPlayers: AggregatedPlayerStats[]
): DivisionOverviewStats {
  const allMatches = allDivisionPlayers.flatMap((p) => p.matches);

  const uniqueMatchMap = new Map<string, (typeof allMatches)[number]>();
  const uniqueSideMap = new Map<string, (typeof allMatches)[number]>();
  for (const m of allMatches) {
    if (!uniqueMatchMap.has(m.matchId)) uniqueMatchMap.set(m.matchId, m);
    const sideKey = `${m.matchId}::${m.teamId}`;
    if (!uniqueSideMap.has(sideKey)) uniqueSideMap.set(sideKey, m);
  }

  const totalGames = uniqueMatchMap.size;
  const durationSource = [...uniqueMatchMap.values()];
  const sideSource = [...uniqueSideMap.values()];

  const blueGames = sideSource.filter((m) => m.teamId === 100);
  const redGames = sideSource.filter((m) => m.teamId === 200);
  const blueWr =
    blueGames.length > 0
      ? (blueGames.filter((m) => m.win).length / blueGames.length) * 100
      : 50;
  const redWr =
    redGames.length > 0
      ? (redGames.filter((m) => m.win).length / redGames.length) * 100
      : 50;

  const champMap = new Map<string, { games: number; wins: number }>();
  const banMap = new Map<string, number>();
  const seenBanMatches = new Set<string>();
  for (const m of allMatches) {
    const c = champMap.get(m.championName) ?? { games: 0, wins: 0 };
    c.games += 1;
    if (m.win) c.wins += 1;
    champMap.set(m.championName, c);

    if (
      Array.isArray(m.bans) &&
      m.bans.length > 0 &&
      !seenBanMatches.has(m.matchId)
    ) {
      seenBanMatches.add(m.matchId);
      for (const banned of m.bans) {
        const trimmed = banned?.trim();
        if (
          !trimmed ||
          /^(nothing|none|no\s*ban|-|\u2014|n\/a)$/i.test(trimmed)
        ) {
          continue;
        }
        banMap.set(trimmed, (banMap.get(trimmed) ?? 0) + 1);
      }
    }
  }

  const champs = [...champMap.entries()]
    .map(([name, val]) => ({
      name,
      games: val.games,
      wins: val.wins,
      winRate: (val.wins / val.games) * 100,
    }))
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate);

  const banMatchCount = seenBanMatches.size;
  const bannedChamps = [...banMap.entries()]
    .map(([name, bans]) => ({
      name,
      bans,
      banRate:
        banMatchCount > 0 ? Math.min(100, (bans / banMatchCount) * 100) : 0,
    }))
    .sort((a, b) => b.bans - a.bans || a.name.localeCompare(b.name));

  let flashDPicks = 0;
  let flashDWins = 0;
  let flashFPicks = 0;
  let flashFWins = 0;
  for (const m of allMatches) {
    if (m.flashKey === "D") {
      flashDPicks += 1;
      if (m.win) flashDWins += 1;
    } else if (m.flashKey === "F") {
      flashFPicks += 1;
      if (m.win) flashFWins += 1;
    }
  }

  const teamMatchMeta = new Map<
    string,
    { win: boolean; hasFb: boolean; gd15Sum: number; hasGd15: boolean }
  >();
  for (const m of allMatches) {
    const key = `${m.matchId}::${m.teamId}`;
    const cur = teamMatchMeta.get(key) ?? {
      win: m.win,
      hasFb: false,
      gd15Sum: 0,
      hasGd15: false,
    };
    if (m.firstBlood) cur.hasFb = true;
    if (typeof m.goldDiff15 === "number" && Number.isFinite(m.goldDiff15)) {
      cur.gd15Sum += m.goldDiff15;
      cur.hasGd15 = true;
    }
    teamMatchMeta.set(key, cur);
  }
  const fbTeams = [...teamMatchMeta.values()].filter((t) => t.hasFb);
  const fbWr =
    fbTeams.length > 0
      ? (fbTeams.filter((t) => t.win).length / fbTeams.length) * 100
      : null;

  const gd15AheadTeams = [...teamMatchMeta.values()].filter(
    (t) => t.hasGd15 && t.gd15Sum > 0
  );
  const gd15Wr =
    gd15AheadTeams.length > 0
      ? (gd15AheadTeams.filter((t) => t.win).length / gd15AheadTeams.length) *
        100
      : null;

  let longestGame: {
    durationMin: number;
    winner: string;
    loser: string;
    roundLabel: string;
  } | null = null;
  for (const m of durationSource) {
    if (
      m.gameDuration > 0 &&
      (!longestGame || m.gameDuration / 60 > longestGame.durationMin)
    ) {
      const gameRows = allMatches.filter((x) => x.matchId === m.matchId);
      const winTeam =
        gameRows.find((x) => x.win)?.teamName ??
        (m.matchLabel ? m.matchLabel.split("_")[1] : "");
      const loseTeam =
        gameRows.find((x) => !x.win)?.teamName ??
        (m.matchLabel ? m.matchLabel.split("_")[2] : "");
      const rawRound = m.matchLabel ? m.matchLabel.split("_")[0] : "";
      const roundLabel = rawRound
        ? rawRound.replace(/([a-zA-Z]+)(\d+)/, "$1 $2")
        : "";
      longestGame = {
        durationMin: m.gameDuration / 60,
        winner: winTeam || "Winner",
        loser: loseTeam || "Opponent",
        roundLabel,
      };
    }
  }

  type PlayerKpiLeader = {
    name: string;
    count: number;
    perGame?: number;
    teamName: string;
    teamLogoUrl?: string | null;
    tiedCount: number;
    tiedNames: string[];
  };
  let topPingPlayer: PlayerKpiLeader | null = null;
  let topPentaPlayer: PlayerKpiLeader | null = null;
  let topStealPlayer: PlayerKpiLeader | null = null;
  const updateLeader = (
    current: PlayerKpiLeader | null,
    val: number,
    p: AggregatedPlayerStats
  ): PlayerKpiLeader | null => {
    if (val <= 0) return current;
    if (!current || val > current.count) {
      return {
        name: p.displayName,
        count: val,
        teamName: p.teamName,
        teamLogoUrl: p.teamLogoUrl,
        tiedCount: 1,
        tiedNames: [p.displayName],
      };
    }
    if (val === current.count) {
      return {
        ...current,
        tiedCount: current.tiedCount + 1,
        tiedNames: [...current.tiedNames, p.displayName],
      };
    }
    return current;
  };
  const updatePingLeader = (
    current: PlayerKpiLeader | null,
    pings: number,
    perGame: number,
    p: AggregatedPlayerStats
  ): PlayerKpiLeader | null => {
    const perGameRounded = Math.round(perGame * 10) / 10;
    const curRounded =
      current?.perGame !== undefined
        ? Math.round(current.perGame * 10) / 10
        : -1;
    if (!current || perGameRounded > curRounded) {
      return {
        name: p.displayName,
        count: pings,
        perGame,
        teamName: p.teamName,
        teamLogoUrl: p.teamLogoUrl,
        tiedCount: 1,
        tiedNames: [p.displayName],
      };
    }
    if (perGameRounded === curRounded) {
      return {
        ...current,
        tiedCount: current.tiedCount + 1,
        tiedNames: [...current.tiedNames, p.displayName],
      };
    }
    return current;
  };
  for (const p of allDivisionPlayers) {
    const gamesPlayed = p.matches.length;
    if (gamesPlayed > 0) {
      const pings = p.matches.reduce((s, m) => s + (m.questionPings ?? 0), 0);
      if (pings > 0) {
        topPingPlayer = updatePingLeader(
          topPingPlayer,
          pings,
          pings / gamesPlayed,
          p
        );
      }
    }

    const pentas = p.matches.reduce((s, m) => s + (m.pentaKills ?? 0), 0);
    topPentaPlayer = updateLeader(topPentaPlayer, pentas, p);

    const steals = p.matches.reduce(
      (s, m) => s + (m.objectivesStolen ?? 0),
      0
    );
    topStealPlayer = updateLeader(topStealPlayer, steals, p);
  }

  let totalControlWards = 0;
  for (const m of allMatches) {
    totalControlWards += m.controlWardsBought ?? 0;
  }
  const totalGameMinutes = durationSource.reduce(
    (s, m) => s + m.gameDuration / 60,
    0
  );
  const controlWardsPerMin =
    totalGameMinutes > 0 ? totalControlWards / totalGameMinutes : 0;

  return {
    totalGames,
    blueWr,
    redWr,
    champs,
    bannedChamps,
    flashDPicks,
    flashDWr: flashDPicks > 0 ? (flashDWins / flashDPicks) * 100 : 0,
    flashFPicks,
    flashFWr: flashFPicks > 0 ? (flashFWins / flashFPicks) * 100 : 0,
    fbWr,
    fbGames: fbTeams.length,
    gd15Wr,
    gd15Games: gd15AheadTeams.length,
    longestGame,
    topPingPlayer,
    topPentaPlayer,
    topStealPlayer,
    totalControlWards,
    controlWardsPerMin,
  };
}

export function computePlayerLeaderboards(
  leaderboardPlayers: AggregatedPlayerStats[]
) {
  const firstTeamAllPro = LEAGUE_ROLES.map((roleDef) => {
    const candidates = leaderboardPlayers
      .filter((p) => p.role === roleDef.key)
      .sort((a, b) => b.leagueRating - a.leagueRating);
    return candidates[0] ? { roleMeta: roleDef, player: candidates[0] } : null;
  }).filter(
    (
      x
    ): x is {
      roleMeta: (typeof LEAGUE_ROLES)[number];
      player: AggregatedPlayerStats;
    } => Boolean(x)
  );

  const top5By = (cmp: (a: AggregatedPlayerStats, b: AggregatedPlayerStats) => number) =>
    [...leaderboardPlayers].sort(cmp).slice(0, 5);

  return {
    firstTeamAllPro,
    topRating: top5By((a, b) => b.leagueRating - a.leagueRating),
    topKda: top5By((a, b) => b.kda - a.kda),
    topKills: top5By((a, b) => b.killsPerGame - a.killsPerGame),
    topAssists: top5By((a, b) => b.assistsPerGame - a.assistsPerGame),
    lowestDeaths: top5By((a, b) => a.deathsPerGame - b.deathsPerGame),
    topCs: top5By((a, b) => b.csPerMin - a.csPerMin),
    topDpm: top5By((a, b) => b.dpm - a.dpm),
    topGpm: top5By((a, b) => b.gpm - a.gpm),
    topVision: top5By((a, b) => b.visionPerMin - a.visionPerMin),
    topKp: top5By((a, b) => b.kpPct - a.kpPct),
    topDmgShare: top5By((a, b) => b.damageSharePct - a.damageSharePct),
    topGoldDiff15: leaderboardPlayers
      .filter(
        (p) => p.avgGoldDiff15 !== null && p.avgGoldDiff15 !== undefined
      )
      .sort((a, b) => (b.avgGoldDiff15 ?? 0) - (a.avgGoldDiff15 ?? 0))
      .slice(0, 5),
    topSoloKills: leaderboardPlayers
      .filter((p) => p.hasSoloKillsData)
      .sort((a, b) => b.soloKills - a.soloKills)
      .slice(0, 5),
    topFirstBlood: leaderboardPlayers
      .filter((p) => p.firstBloodPct !== null)
      .sort((a, b) => (b.firstBloodPct ?? 0) - (a.firstBloodPct ?? 0))
      .slice(0, 5),
    topDmgPerGold: leaderboardPlayers
      .filter((p) => p.gpm > 0)
      .sort((a, b) => b.dpm / b.gpm - a.dpm / a.gpm)
      .slice(0, 5),
    topPostLaneGd: leaderboardPlayers
      .filter((p) => p.avgPostLaneGdPerMin != null)
      .sort(
        (a, b) => (b.avgPostLaneGdPerMin ?? 0) - (a.avgPostLaneGdPerMin ?? 0)
      )
      .slice(0, 5),
    topObjDpm: leaderboardPlayers
      .filter((p) => p.objectiveDpm > 0)
      .sort((a, b) => b.objectiveDpm - a.objectiveDpm)
      .slice(0, 5),
    topTurretDpm: leaderboardPlayers
      .filter((p) => p.turretDpm > 0)
      .sort((a, b) => b.turretDpm - a.turretDpm)
      .slice(0, 5),
    topCcPerMin: leaderboardPlayers
      .filter((p) => p.ccPerMin > 0)
      .sort((a, b) => b.ccPerMin - a.ccPerMin)
      .slice(0, 5),
    topMitPerDeath: leaderboardPlayers
      .filter((p) => p.mitigatedPerDeath > 0)
      .sort((a, b) => b.mitigatedPerDeath - a.mitigatedPerDeath)
      .slice(0, 5),
    topAssistsPerMin: leaderboardPlayers
      .filter((p) => p.avgGameMinutes > 0)
      .sort(
        (a, b) =>
          b.assistsPerGame / b.avgGameMinutes -
          a.assistsPerGame / a.avgGameMinutes
      )
      .slice(0, 5),
  };
}

export function computeSortColors(
  tablePlayers: AggregatedPlayerStats[],
  sortKey: PlayerSortKey
): Map<string, string> {
  const map = new Map<string, string>();
  const valid = tablePlayers
    .filter((p) => p.games > 0)
    .map((p) => ({
      key: p.playerKey,
      val: getPlayerSortValue(p, sortKey),
    }))
    .filter(
      (x): x is { key: string; val: number } =>
        typeof x.val === "number" && Number.isFinite(x.val)
    );
  if (valid.length === 0) return map;
  valid.sort((a, b) => b.val - a.val);
  const total = valid.length;
  for (let i = 0; i < total; i++) {
    let rank = i + 1;
    while (rank > 1 && valid[rank - 2].val === valid[i].val) {
      rank--;
    }
    const t = total <= 1 ? 0 : Math.min(1, Math.max(0, (rank - 1) / (total - 1)));
    let r: number;
    let g: number;
    let b: number;
    if (t <= 0.5) {
      const u = t / 0.5;
      r = Math.round(74 + (166 - 74) * u);
      g = Math.round(222 + (168 - 222) * u);
      b = Math.round(128 + (158 - 128) * u);
    } else {
      const u = (t - 0.5) / 0.5;
      r = Math.round(166 + (248 - 166) * u);
      g = Math.round(168 + (113 - 168) * u);
      b = Math.round(158 + (113 - 158) * u);
    }
    map.set(valid[i].key, `rgb(${r}, ${g}, ${b})`);
  }
  return map;
}

const stripPlayerMatches = (
  list: AggregatedPlayerStats[]
): AggregatedPlayerStats[] =>
  list.map((p) => (p.matches.length > 0 ? { ...p, matches: [] } : p));

/**
 * Pre-computes per-division overviews and stage match counts on the server so
 * `/stats` and `/admin/stats` do not serialize large raw `player.matches[]`
 * arrays into initial SSR HTML.
 */
export function computePlayoffsCompleteByDiv(
  playoffSeries: PlayoffSeriesMatchup[],
  divisions: { id: string }[],
  opts?: {
    scheduleMatches?: ScheduleRoundHint[] | null;
    frozenAt?: string | null;
  }
): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (opts?.frozenAt) {
    out["all"] = true;
    for (const d of divisions) out[d.id] = true;
    return out;
  }

  const sched = opts?.scheduleMatches ?? [];
  const isFinalsSeries = (ps: PlayoffSeriesMatchup) => {
    const pk =
      parsePlayoffRoundKey(ps.roundLabel) ??
      parsePlayoffRoundKey(ps.matchLabel);
    return ps.roundOrder === 5 || pk === "finals" || pk === "grand_finals";
  };
  const seasonWideFinals = playoffSeries.find(
    (ps) => (ps.divisionId === "all" || ps.isCrossDivision) && isFinalsSeries(ps)
  );
  for (const div of divisions) {
    const finalsSeries =
      playoffSeries.find((ps) => {
        const matchesDiv =
          ps.divisionId === div.id ||
          ps.teamADivisionId === div.id ||
          ps.teamBDivisionId === div.id;
        return matchesDiv && isFinalsSeries(ps);
      }) ?? seasonWideFinals;

    const divPlayoffSched = sched.filter(
      (m) => m.stage === "playoffs" && (!m.division_id || m.division_id === div.id)
    );
    const finalsSched =
      divPlayoffSched.find((m) => {
        const pk = parsePlayoffRoundKey(m.round_label);
        return pk === "finals" || pk === "grand_finals";
      }) ??
      [...divPlayoffSched].sort((a, b) => b.round_number - a.round_number)[0];

    const bestOf =
      finalsSched?.best_of && Number.isFinite(finalsSched.best_of) && finalsSched.best_of >= 1
        ? finalsSched.best_of
        : null;
    const winsNeeded = bestOf ? Math.ceil(bestOf / 2) : 2;

    out[div.id] = Boolean(
      finalsSeries &&
        finalsSeries.winnerTeamName &&
        Math.max(finalsSeries.teamAWins, finalsSeries.teamBWins) >= winsNeeded
    );
  }

  const participating = new Set<string>();
  for (const ps of playoffSeries) {
    if (ps.divisionId && ps.divisionId !== "all") participating.add(ps.divisionId);
    if (ps.teamADivisionId) participating.add(ps.teamADivisionId);
    if (ps.teamBDivisionId) participating.add(ps.teamBDivisionId);
  }
  for (const m of sched) {
    if (m.stage === "playoffs" && m.division_id) participating.add(m.division_id);
  }
  const targetDivIds =
    participating.size > 0
      ? [...participating]
      : divisions.map((d) => d.id);

  if (targetDivIds.length === 0) {
    const anyFinals =
      seasonWideFinals ?? playoffSeries.find((ps) => isFinalsSeries(ps));
    const allPlayoffSched = sched.filter((m) => m.stage === "playoffs");
    const finalsSched =
      allPlayoffSched.find((m) => {
        const pk = parsePlayoffRoundKey(m.round_label);
        return pk === "finals" || pk === "grand_finals";
      }) ??
      [...allPlayoffSched].sort((a, b) => b.round_number - a.round_number)[0];
    const bestOf =
      finalsSched?.best_of &&
      Number.isFinite(finalsSched.best_of) &&
      finalsSched.best_of >= 1
        ? finalsSched.best_of
        : null;
    const winsNeeded = bestOf ? Math.ceil(bestOf / 2) : 2;
    out["all"] = Boolean(
      anyFinals &&
        anyFinals.winnerTeamName &&
        Math.max(anyFinals.teamAWins, anyFinals.teamBWins) >= winsNeeded
    );
  } else {
    out["all"] = targetDivIds.every((id) => Boolean(out[id]));
  }

  return out;
}

export function compactSheetSummaryForDashboard(
  sheetSummary: SheetSyncSummary,
  divisions: { id: string }[],
  weekOpts?: {
    manualWeekGroups?: StatsWeekGroup[] | null;
    scheduleMatches?: ScheduleRoundHint[] | null;
    allSeries?: LeagueSeriesDetail[] | null;
  }
): CompactSheetDashboardData {
  const scopes = ["all", ...divisions.map((d) => d.id)];
  const allSeries = weekOpts?.allSeries ?? [];
  const stageMatchCountsByDiv: Record<
    string,
    { regular: number; playoffs: number }
  > = {};
  const latestRegularRoundByDiv: Record<string, number | null> = {};
  const overviewByDiv: Record<string, DivisionOverviewStats> = {};
  const recordsByDiv: Record<string, SeasonRecordsScopeResult> = {};

  const teamDivByName = new Map(
    sheetSummary.teams.map((t) => [t.teamName.trim().toLowerCase(), t.divisionId])
  );

  for (const scope of scopes) {
    const scopedPlayers =
      scope === "all"
        ? sheetSummary.players
        : sheetSummary.players.filter((p) => p.divisionId === scope);

    const regIds = new Set<string>();
    const playoffIds = new Set<string>();
    let maxRound = 0;

    for (const p of scopedPlayers) {
      for (const m of p.matches) {
        if (isMatchPlayoff(m)) {
          playoffIds.add(m.matchId);
          continue;
        }
        regIds.add(m.matchId);
        const match =
          m.matchLabel?.match(
            /\b(?:round|week|wk|r|w|game|match)\s*(\d+)/i
          ) ?? m.matchLabel?.match(/^\s*(\d+)\s*$/);
        if (match) {
          const n = Number(match[1]);
          if (Number.isFinite(n) && n > maxRound) maxRound = n;
        }
      }
    }

    // Include manual-score series (which have no per-player match rows) in stage counts
    for (const s of allSeries) {
      if (!s.isManualResult) continue;
      const divA = teamDivByName.get(s.teamA.trim().toLowerCase());
      const divB = teamDivByName.get(s.teamB.trim().toLowerCase());
      if (scope !== "all" && divA !== scope && divB !== scope) continue;
      const isPo = isPlayoffLabel(s.roundLabel) || isPlayoffLabel(s.matchLabel);
      if (isPo) {
        playoffIds.add(s.seriesKey);
      } else {
        regIds.add(s.seriesKey);
        const rm = s.roundLabel.match(/(\d+)/);
        if (rm) {
          const n = Number(rm[1]);
          if (Number.isFinite(n) && n > maxRound) maxRound = n;
        }
      }
    }
    for (const ps of sheetSummary.playoffSeries ?? []) {
      if (!ps.isManualResult) continue;
      const matchesScope =
        scope === "all" ||
        ps.divisionId === scope ||
        ps.divisionId === "all" ||
        ps.teamADivisionId === scope ||
        ps.teamBDivisionId === scope;
      if (!matchesScope) continue;
      playoffIds.add(ps.seriesKey);
    }

    stageMatchCountsByDiv[scope] = {
      regular: regIds.size,
      playoffs: playoffIds.size,
    };
    latestRegularRoundByDiv[scope] = maxRound > 0 ? maxRound : null;
    overviewByDiv[scope] = computeDivisionOverview(scopedPlayers);
    recordsByDiv[scope] = computeSeasonRecords({
      players: sheetSummary.players,
      teams: sheetSummary.teams,
      allSeries,
      divisionId: scope,
      stage: "all",
    });
  }

  const hasPlayoffStats = (stageMatchCountsByDiv["all"]?.playoffs ?? 0) > 0;
  const playoffsCompleteByDiv = computePlayoffsCompleteByDiv(
    sheetSummary.playoffSeries ?? [],
    divisions,
    {
      scheduleMatches: weekOpts?.scheduleMatches,
      frozenAt: sheetSummary.frozenAt ?? null,
    }
  );
  const weeklySpotlightsByDiv =
    sheetSummary.frozenWeeklySpotlightsByDiv ??
    computeWeeklySpotlightsByDiv(sheetSummary.players, divisions, weekOpts);
  const precomputedMatrix = sheetSummary.frozenRatings
    ? null
    : computeStageRatingsMatrix(
        sheetSummary.players,
        sheetSummary.subPlayers,
        divisions
      );
  const precomputed: PrecomputedSheetDashboardMeta = {
    hasPlayoffStats,
    stageMatchCountsByDiv,
    latestRegularRoundByDiv,
    playoffsCompleteByDiv,
    overviewByDiv,
    recordsByDiv,
    weeklySpotlightsByDiv,
    frozenAt: sheetSummary.frozenAt ?? null,
    frozenRatingVersion: sheetSummary.frozenRatingVersion ?? null,
    frozenRatings: sheetSummary.frozenRatings,
    precomputedRatings: precomputedMatrix?.ratingsMatrix,
    precomputedBracketRatings: precomputedMatrix?.bracketRatingsByScope,
  };

  if (hasPlayoffStats) {
    const overviewByDivRegular: Record<string, DivisionOverviewStats> = {};
    const overviewByDivPlayoffs: Record<string, DivisionOverviewStats> = {};
    const recordsByDivRegular: Record<string, SeasonRecordsScopeResult> = {};
    const recordsByDivPlayoffs: Record<string, SeasonRecordsScopeResult> = {};
    for (const scope of scopes) {
      const scopedPlayers =
        scope === "all"
          ? sheetSummary.players
          : sheetSummary.players.filter((p) => p.divisionId === scope);
      overviewByDivRegular[scope] = computeDivisionOverview(
        filterPlayersByStage(scopedPlayers, "regular")
      );
      overviewByDivPlayoffs[scope] = computeDivisionOverview(
        filterPlayersByStage(scopedPlayers, "playoffs")
      );
      recordsByDivRegular[scope] = computeSeasonRecords({
        players: sheetSummary.players,
        teams: sheetSummary.teams,
        allSeries,
        divisionId: scope,
        stage: "regular",
      });
      recordsByDivPlayoffs[scope] = computeSeasonRecords({
        players: sheetSummary.players,
        teams: sheetSummary.teams,
        allSeries,
        divisionId: scope,
        stage: "playoffs",
      });
    }
    precomputed.overviewByDivRegular = overviewByDivRegular;
    precomputed.overviewByDivPlayoffs = overviewByDivPlayoffs;
    precomputed.recordsByDivRegular = recordsByDivRegular;
    precomputed.recordsByDivPlayoffs = recordsByDivPlayoffs;
    precomputed.regularPlayers = stripPlayerMatches(
      filterPlayersByStage(sheetSummary.players, "regular")
    );
    precomputed.regularSubPlayers = stripPlayerMatches(
      filterPlayersByStage(sheetSummary.subPlayers, "regular").filter(
        (p) => p.games > 0
      )
    );
    precomputed.playoffPlayers = stripPlayerMatches(
      filterPlayersByStage(sheetSummary.players, "playoffs")
    );
    precomputed.playoffSubPlayers = stripPlayerMatches(
      filterPlayersByStage(sheetSummary.subPlayers, "playoffs").filter(
        (p) => p.games > 0
      )
    );
  }

  return {
    players: stripPlayerMatches(sheetSummary.players),
    subPlayers: stripPlayerMatches(sheetSummary.subPlayers),
    teams: sheetSummary.teams.map((t) => ({ ...t, players: [] })),
    playoffSeries: sheetSummary.playoffSeries,
    fetchedAt: sheetSummary.fetchedAt,
    rowCount: sheetSummary.rowCount,
    matchCount: sheetSummary.matchCount,
    unrosteredPlayers: sheetSummary.unrosteredPlayers,
    missingDraftGames: sheetSummary.missingDraftGames,
    incompleteDataGames: sheetSummary.incompleteDataGames,
    draftIntegrityIssues: sheetSummary.draftIntegrityIssues,
    activeOverrideGameIds: sheetSummary.activeOverrideGameIds ?? [],
    bouncedBackGameIds: sheetSummary.bouncedBackGameIds ?? [],
    precomputed,
  };
}
