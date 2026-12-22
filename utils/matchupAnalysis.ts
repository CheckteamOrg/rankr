import { LEAGUE_ROLES, getRoleMeta, type LeagueRole } from "@/utils/roles";
import { ROLE_EXPORT_COLUMNS } from "@/utils/roleStatColumns";
import {
  applyFrozenRatings,
  computeRoleNormalizedRatings,
  filterPlayersByStage,
  formatMinutesSeconds,
  getRoleFilteredSoloChampions,
  isPlayoffMatchLabel,
  resolveSignatureChampion,
  sortLeagueChampionsBySignature,
  type AggregatedPlayerStats,
  type AggregatedTeamStats,
  type FrozenRatingsMatrix,
  type OffroleStatus,
} from "@/utils/riotStatsAggregation";
import type { LeagueGameDetail, LeagueSeriesDetail } from "@/utils/leagueStats";

export interface MatchupTeamSummary {
  teamId: string;
  teamName: string;
  logoUrl: string | null;
  divisionId: string;
  divisionName: string;
  seed: number | null;
  seriesWins: number;
  seriesLosses: number;
  wins: number;
  losses: number;
  games: number;
  winRate: number;
  seriesStreak: number;
  blueGames: number;
  blueWins: number;
  redGames: number;
  redWins: number;
  avgGameMinutes: number;
  avgTeamGd15: number | null;
  firstBloodPct: number | null;
  avgTurretPlates: number | null;
  avgDragonsPerGame: number;
  avgBaronsPerGame: number;
  avgKillDiff: number;
  teamVisionPerMin: number | null;
  comebackRatePct: number | null;
  comebackWins: number;
  comebackGames: number;
  conversionRatePct: number | null;
  conversionWins: number;
  conversionGames: number;
  avgKillsPerWin: number | null;
  avgDragonsPerWin: number | null;
  lateGames: number;
  lateWins: number;
  combinedKillsPerMin: number | null;
  uniqueChamps: number;
  playoffGames: number;
  playoffWins: number;
  playoffSeriesWins: number;
  playoffSeriesLosses: number;
}

export interface MatchupRoleStat {
  key: string;
  label: string;
  title: string;
  value: number | null;
  formatted: string;
  roleRank: number | null;
  roleTotal: number;
}

export interface MatchupLanePlayer {
  playerKey: string;
  displayName: string;
  riotId: string;
  role: LeagueRole;
  leagueRating: number;
  roleRank: number | null;
  roleTotal: number;
  games: number;
  wins: number;
  losses: number;
  soloTier: string | null;
  soloRank: string | null;
  soloLp: number | null;
  offroleStatus: OffroleStatus | null;
  roleStats: MatchupRoleStat[];
  topChampions: { name: string; games: number; wins: number; source: "league" | "solo" }[];
  signatureChampion?: string | null;
}

export interface MatchupLanePairing {
  role: LeagueRole;
  roleLabel: string;
  playerA: MatchupLanePlayer | null;
  playerB: MatchupLanePlayer | null;
  ratingDelta: number | null;
}

export interface MatchupTargetBan {
  name: string;
  total: number;
  vsBlue: number;
  vsRed: number;
}

export interface MatchupContestedPick {
  name: string;
  teamAPlayers: { name: string; role: LeagueRole; playerKey?: string }[];
  teamBPlayers: { name: string; role: LeagueRole; playerKey?: string }[];
}

export interface MatchupFlexPick {
  name: string;
  players: { name: string; role: LeagueRole; playerKey?: string }[];
}

export interface MatchupB1Pick {
  champ: string;
  vs: string;
  round: string;
}

export interface MatchupR12Pick {
  champs: string[];
  vs: string;
  round: string;
}

export interface MatchupDraftIntel {
  teamABannedAgainst: MatchupTargetBan[];
  teamBBannedAgainst: MatchupTargetBan[];
  teamAB1Picks: MatchupB1Pick[];
  teamBR12Picks: MatchupR12Pick[];
  contestedChampions: MatchupContestedPick[];
  teamAFlexPicks: MatchupFlexPick[];
  teamBFlexPicks: MatchupFlexPick[];
}

export interface MatchupH2HSeries {
  seriesKey: string;
  roundLabel: string;
  scoreLabel: string;
  winnerTeamName: string | null;
  winnerLogoUrl: string | null;
}

export interface MatchupH2H {
  teamAWins: number;
  teamBWins: number;
  series: MatchupH2HSeries[];
}

export interface MajorKeyAlert {
  tag: string;
  text: string;
  playerKeys?: string[];
}

export interface ScoredMajorKeyAlert {
  category: string;
  score: number;
  alert: MajorKeyAlert;
}

export type MatchupSideMode = "bo1" | "game1" | "neutral";

export interface MatchupBreakdown {
  teamA: MatchupTeamSummary;
  teamB: MatchupTeamSummary;
  h2h: MatchupH2H;
  lanes: MatchupLanePairing[];
  draftIntel: MatchupDraftIntel;
  majorKeyAlerts: MajorKeyAlert[];
  majorKeyAlertPool?: ScoredMajorKeyAlert[];
  isPreMatchSnapshot: boolean;
  snapshotLabel: string | null;
  beforeSeriesKey: string | null;
  roundLabel: string | null;
  bestOf: number | null;
  sideMode: MatchupSideMode;
  statsStage: "regular" | "playoffs";
  hasPlayoffStats: boolean;
}

function normalizeTeamName(name: string): string {
  return name.trim().toLowerCase();
}

export function roundOrderRank(label: string): number {
  if (isPlayoffMatchLabel(label)) {
    if (/quarter/i.test(label)) return 1001;
    if (/semi/i.test(label)) return 1002;
    if (/third|3rd/i.test(label)) return 1003;
    if (/final/i.test(label)) return 1004;
    const pm = label.match(/\b(?:round|r)\s*(\d+)\b/i);
    if (pm) return 1000 + Number(pm[1]);
    return 1005;
  }
  const m = label.match(/\b(?:round|week|w|r)\s*(\d+)\b/i);
  if (m) return Number(m[1]);
  return 999;
}

function buildPreMatchLeaguePlayers(
  soloPlayers: AggregatedPlayerStats[],
  priorGames: LeagueGameDetail[]
): AggregatedPlayerStats[] {
  const byRiotKey = new Map<string, AggregatedPlayerStats>();
  const byDisplay = new Map<string, AggregatedPlayerStats>();
  for (const p of soloPlayers) {
    byRiotKey.set(p.riotId.replace(/\s+#/g, "#").trim().toLowerCase(), p);
    byDisplay.set(p.displayName.trim().toLowerCase(), p);
  }

  interface Acc {
    base: AggregatedPlayerStats;
    games: number;
    wins: number;
    kills: number;
    deaths: number;
    assists: number;
    cs: number;
    gold: number;
    damage: number;
    vision: number;
    durationSec: number;
    gd15Sum: number;
    gd15Count: number;
    gdSum: number;
    gdCount: number;
    soloKills: number;
    fbCount: number;
    teamKillsTotal: number;
    teamDamageTotal: number;
    teamGoldTotal: number;
    champMap: Map<string, { games: number; wins: number }>;
  }

  const accMap = new Map<string, Acc>();
  for (const g of priorGames) {
    const blueTeamKills = g.blueKills;
    const redTeamKills = g.redKills;
    const blueDmg = g.players
      .filter((r) => r.side === "Blue")
      .reduce((s, r) => s + r.damageDealt, 0);
    const redDmg = g.players
      .filter((r) => r.side === "Red")
      .reduce((s, r) => s + r.damageDealt, 0);
    const blueGold = g.players
      .filter((r) => r.side === "Blue")
      .reduce((s, r) => s + r.gold, 0);
    const redGold = g.players
      .filter((r) => r.side === "Red")
      .reduce((s, r) => s + r.gold, 0);

    for (const r of g.players) {
      const rKey = r.playerName.replace(/\s+#/g, "#").trim().toLowerCase();
      const base =
        byRiotKey.get(rKey) ?? byDisplay.get(r.displayName.trim().toLowerCase());
      if (!base) continue;

      let acc = accMap.get(base.playerKey);
      if (!acc) {
        acc = {
          base,
          games: 0,
          wins: 0,
          kills: 0,
          deaths: 0,
          assists: 0,
          cs: 0,
          gold: 0,
          damage: 0,
          vision: 0,
          durationSec: 0,
          gd15Sum: 0,
          gd15Count: 0,
          gdSum: 0,
          gdCount: 0,
          soloKills: 0,
          fbCount: 0,
          teamKillsTotal: 0,
          teamDamageTotal: 0,
          teamGoldTotal: 0,
          champMap: new Map(),
        };
        accMap.set(base.playerKey, acc);
      }

      acc.games += 1;
      if (r.win) acc.wins += 1;
      acc.kills += r.kills;
      acc.deaths += r.deaths;
      acc.assists += r.assists;
      acc.cs += r.cs;
      acc.gold += r.gold;
      acc.damage += r.damageDealt;
      acc.vision += r.visionScore;
      acc.durationSec += g.gameDuration;
      if (typeof r.goldDiff15 === "number" && Number.isFinite(r.goldDiff15)) {
        acc.gd15Sum += r.goldDiff15;
        acc.gd15Count += 1;
      }
      if (r.goldDiff !== null && Number.isFinite(r.goldDiff)) {
        acc.gdSum += r.goldDiff;
        acc.gdCount += 1;
      }
      acc.soloKills += r.soloKills ?? 0;
      if (r.firstBlood) acc.fbCount += 1;
      acc.teamKillsTotal += r.side === "Blue" ? blueTeamKills : redTeamKills;
      acc.teamDamageTotal += r.side === "Blue" ? blueDmg : redDmg;
      acc.teamGoldTotal += r.side === "Blue" ? blueGold : redGold;

      const cur = acc.champMap.get(r.champion) ?? { games: 0, wins: 0 };
      cur.games += 1;
      if (r.win) cur.wins += 1;
      acc.champMap.set(r.champion, cur);
    }
  }

  const out: AggregatedPlayerStats[] = [];
  for (const acc of accMap.values()) {
    const mins = Math.max(acc.durationSec / 60, 1);
    const kda =
      acc.deaths > 0
        ? (acc.kills + acc.assists) / acc.deaths
        : acc.kills + acc.assists;
    const topChampions = [...acc.champMap.entries()]
      .map(([name, val]) => ({ name, ...val }))
      .sort((a, b) => b.games - a.games || b.wins - a.wins);
    out.push({
      ...acc.base,
      games: acc.games,
      wins: acc.wins,
      losses: acc.games - acc.wins,
      winRate: acc.games > 0 ? (acc.wins / acc.games) * 100 : 0,
      kda,
      killsPerGame: acc.kills / acc.games,
      deathsPerGame: acc.deaths / acc.games,
      assistsPerGame: acc.assists / acc.games,
      csPerMin: acc.cs / mins,
      dpm: acc.damage / mins,
      gpm: acc.gold / mins,
      visionPerMin: acc.vision / mins,
      kpPct:
        acc.teamKillsTotal > 0
          ? ((acc.kills + acc.assists) / acc.teamKillsTotal) * 100
          : 0,
      damageSharePct:
        acc.teamDamageTotal > 0 ? (acc.damage / acc.teamDamageTotal) * 100 : 0,
      goldSharePct:
        acc.teamGoldTotal > 0 ? (acc.gold / acc.teamGoldTotal) * 100 : 0,
      avgGameMinutes: mins / acc.games,
      avgGoldDiff: acc.gdCount > 0 ? acc.gdSum / acc.gdCount : null,
      avgGoldDiff15: acc.gd15Count > 0 ? acc.gd15Sum / acc.gd15Count : null,
      soloKills: acc.soloKills,
      hasSoloKillsData: true,
      firstBloodPct: acc.games > 0 ? (acc.fbCount / acc.games) * 100 : null,
      topChampions,
    });
  }
  return computeRoleNormalizedRatings(out);
}

function computeTeamMacroSummary(
  baseTeam: AggregatedTeamStats,
  leagueTeam: AggregatedTeamStats | null,
  seriesList: LeagueSeriesDetail[],
  isSnapshot: boolean,
  stageFilter?: "regular" | "playoffs"
): MatchupTeamSummary {
  const norm = normalizeTeamName(baseTeam.teamName);
  const teamSeries = seriesList
    .filter(
      (s) =>
        normalizeTeamName(s.teamA) === norm ||
        normalizeTeamName(s.teamB) === norm
    )
    .sort((a, b) => roundOrderRank(a.roundLabel) - roundOrderRank(b.roundLabel));

  // Overall chronological record, streak, champion breadth, late-game & playoff form across ALL series
  let overallGames = 0;
  let overallWins = 0;
  let seriesWins = 0;
  let seriesLosses = 0;
  let streak = 0;
  let lateGames = 0;
  let lateWins = 0;
  let playoffGames = 0;
  let playoffWins = 0;
  let playoffSeriesWins = 0;
  let playoffSeriesLosses = 0;
  const uniqueChampSet = new Set<string>();

  for (const s of teamSeries) {
    const isTeamA = normalizeTeamName(s.teamA) === norm;
    const isPo = isPlayoffMatchLabel(s.roundLabel);
    const mySeriesWins = isTeamA ? s.teamAWins : s.teamBWins;
    const oppSeriesWins = isTeamA ? s.teamBWins : s.teamAWins;
    if (mySeriesWins > oppSeriesWins) {
      seriesWins += 1;
      streak = streak >= 0 ? streak + 1 : 1;
      if (isPo) playoffSeriesWins += 1;
    } else if (oppSeriesWins > mySeriesWins) {
      seriesLosses += 1;
      streak = streak <= 0 ? streak - 1 : -1;
      if (isPo) playoffSeriesLosses += 1;
    }

    for (const g of s.games) {
      const isBlue = normalizeTeamName(g.blueTeam) === norm;
      const isRed = normalizeTeamName(g.redTeam) === norm;
      if (!isBlue && !isRed) continue;
      const won = normalizeTeamName(g.winnerTeam) === norm;
      overallGames += 1;
      if (won) overallWins += 1;
      if (isPo) {
        playoffGames += 1;
        if (won) playoffWins += 1;
      }
      if (g.gameDuration >= 35 * 60) {
        lateGames += 1;
        if (won) lateWins += 1;
      }
      for (const r of g.players) {
        if (normalizeTeamName(r.teamName) === norm && r.champion) {
          uniqueChampSet.add(r.champion.trim().toLowerCase());
        }
      }
    }
  }

  // Stage-scoped series for Team Profile comparison bars (zero dual-bucket mixing)
  const stageSeries = stageFilter
    ? teamSeries.filter(
        (s) => isPlayoffMatchLabel(s.roundLabel) === (stageFilter === "playoffs")
      )
    : teamSeries;
  const macroSeries = stageSeries.length > 0 ? stageSeries : teamSeries;

  let games = 0;
  let blueGames = 0;
  let blueWins = 0;
  let redGames = 0;
  let redWins = 0;
  let totalSec = 0;
  let gd15Sum = 0;
  let gd15Games = 0;
  let fbGames = 0;
  let fbCount = 0;
  let platesSum = 0;
  let platesGames = 0;
  let dragonsSum = 0;
  let baronsSum = 0;
  let killDiffSum = 0;
  let combinedKillsSum = 0;
  let visionSum = 0;
  let visionSec = 0;
  let comebackGames = 0;
  let comebackWins = 0;
  let conversionGames = 0;
  let conversionWins = 0;
  let winGames = 0;
  let winKillsSum = 0;
  let winDragonsSum = 0;

  for (const s of macroSeries) {
    for (const g of s.games) {
      const isBlue = normalizeTeamName(g.blueTeam) === norm;
      const isRed = normalizeTeamName(g.redTeam) === norm;
      if (!isBlue && !isRed) continue;
      const won = normalizeTeamName(g.winnerTeam) === norm;
      games += 1;
      if (won) {
        winGames += 1;
        winKillsSum += isBlue ? g.blueKills : g.redKills;
        winDragonsSum += isBlue ? g.blueDragons : g.redDragons;
      }
      if (isBlue) {
        blueGames += 1;
        if (won) blueWins += 1;
      } else {
        redGames += 1;
        if (won) redWins += 1;
      }
      totalSec += g.gameDuration;
      dragonsSum += isBlue ? g.blueDragons : g.redDragons;
      baronsSum += isBlue ? g.blueBarons : g.redBarons;
      killDiffSum += isBlue ? g.blueKills - g.redKills : g.redKills - g.blueKills;
      combinedKillsSum += g.blueKills + g.redKills;

      const sideRows = g.players.filter(
        (r) => normalizeTeamName(r.teamName) === norm
      );
      if (sideRows.length > 0) {
        if (g.gameDuration > 0) {
          visionSum += sideRows.reduce((sum, r) => sum + (r.visionScore ?? 0), 0);
          visionSec += g.gameDuration;
        }
        const hasGd15 = sideRows.some((r) => r.goldDiff15 !== 0);
        if (hasGd15) {
          const gameGd15 = sideRows.reduce(
            (sum, r) => sum + (r.goldDiff15 ?? 0),
            0
          );
          gd15Sum += gameGd15;
          gd15Games += 1;
          if (gameGd15 <= -1000) {
            comebackGames += 1;
            if (won) comebackWins += 1;
          } else if (gameGd15 >= 1000) {
            conversionGames += 1;
            if (won) conversionWins += 1;
          }
        }
        if (sideRows.some((r) => typeof r.firstBlood === "boolean")) {
          fbGames += 1;
          if (sideRows.some((r) => r.firstBlood)) fbCount += 1;
        }
        if (sideRows.some((r) => typeof r.turretPlates === "number")) {
          platesGames += 1;
          platesSum += sideRows.reduce(
            (sum, r) => sum + (r.turretPlates ?? 0),
            0
          );
        }
      }
    }
  }

  const fallbackLeague = !isSnapshot && teamSeries.length === 0 && leagueTeam;
  const resolvedGames = fallbackLeague ? leagueTeam.games : overallGames;
  const resolvedWins = fallbackLeague ? leagueTeam.wins : overallWins;
  const resolvedSeriesWins = fallbackLeague
    ? leagueTeam.seriesWins ?? seriesWins
    : seriesWins;
  const resolvedSeriesLosses = fallbackLeague
    ? leagueTeam.seriesLosses ?? seriesLosses
    : seriesLosses;
  const resolvedStreak = fallbackLeague
    ? leagueTeam.seriesStreak ?? streak
    : streak;

  return {
    teamId: baseTeam.teamId,
    teamName: baseTeam.teamName,
    logoUrl: baseTeam.logoUrl,
    divisionId: baseTeam.divisionId,
    divisionName: baseTeam.divisionName,
    seed: isSnapshot ? null : leagueTeam?.seed ?? null,
    seriesWins: resolvedSeriesWins,
    seriesLosses: resolvedSeriesLosses,
    wins: resolvedWins,
    losses: Math.max(0, resolvedGames - resolvedWins),
    games: resolvedGames,
    winRate: resolvedGames > 0 ? (resolvedWins / resolvedGames) * 100 : 0,
    seriesStreak: resolvedStreak,
    blueGames: fallbackLeague ? leagueTeam.blueGames : blueGames,
    blueWins: fallbackLeague ? leagueTeam.blueWins : blueWins,
    redGames: fallbackLeague ? leagueTeam.redGames : redGames,
    redWins: fallbackLeague ? leagueTeam.redWins : redWins,
    avgGameMinutes: games > 0 ? totalSec / 60 / games : 0,
    avgTeamGd15: gd15Games > 0 ? gd15Sum / gd15Games : null,
    firstBloodPct: fbGames > 0 ? (fbCount / fbGames) * 100 : null,
    avgTurretPlates: platesGames > 0 ? platesSum / platesGames : null,
    avgDragonsPerGame: games > 0 ? dragonsSum / games : 0,
    avgBaronsPerGame: games > 0 ? baronsSum / games : 0,
    avgKillDiff: games > 0 ? killDiffSum / games : 0,
    teamVisionPerMin: visionSec > 0 ? visionSum / (visionSec / 60) : null,
    comebackRatePct:
      comebackGames > 0 ? (comebackWins / comebackGames) * 100 : null,
    comebackWins,
    comebackGames,
    conversionRatePct:
      conversionGames > 0 ? (conversionWins / conversionGames) * 100 : null,
    conversionWins,
    conversionGames,
    avgKillsPerWin: winGames > 0 ? winKillsSum / winGames : null,
    avgDragonsPerWin: winGames > 0 ? winDragonsSum / winGames : null,
    lateGames,
    lateWins,
    combinedKillsPerMin: totalSec > 0 ? combinedKillsSum / (totalSec / 60) : null,
    uniqueChamps: uniqueChampSet.size,
    playoffGames,
    playoffWins,
    playoffSeriesWins,
    playoffSeriesLosses,
  };
}

function collectTeamBannedAgainst(
  teamName: string,
  seriesList: LeagueSeriesDetail[]
): MatchupTargetBan[] {
  const norm = normalizeTeamName(teamName);
  const map = new Map<string, { total: number; vsBlue: number; vsRed: number }>();
  for (const s of seriesList) {
    for (const g of s.games) {
      if (!g.draft) continue;
      const isBlue = normalizeTeamName(g.blueTeam) === norm;
      const isRed = normalizeTeamName(g.redTeam) === norm;
      if (!isBlue && !isRed) continue;
      const oppBans = isBlue ? g.draft.redBans : g.draft.blueBans;
      for (const b of oppBans) {
        const cur = map.get(b) ?? { total: 0, vsBlue: 0, vsRed: 0 };
        cur.total += 1;
        if (isBlue) cur.vsBlue += 1;
        else cur.vsRed += 1;
        map.set(b, cur);
      }
    }
  }
  return [...map.entries()]
    .map(([name, val]) => ({ name, ...val }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

function collectTeamDraftOpenings(
  teamName: string,
  seriesList: LeagueSeriesDetail[]
): { b1Picks: MatchupB1Pick[]; r12Picks: MatchupR12Pick[] } {
  const norm = normalizeTeamName(teamName);
  const b1Picks: MatchupB1Pick[] = [];
  const r12Picks: MatchupR12Pick[] = [];
  for (const s of seriesList) {
    for (const g of s.games) {
      if (!g.draft) continue;
      const isBlue = normalizeTeamName(g.blueTeam) === norm;
      const isRed = normalizeTeamName(g.redTeam) === norm;
      if (!isBlue && !isRed) continue;
      const oppName = isBlue ? g.redTeam : g.blueTeam;
      const myPicks = isBlue ? g.draft.bluePicks : g.draft.redPicks;
      if (isBlue && myPicks[0]) {
        b1Picks.push({
          champ: myPicks[0],
          vs: oppName,
          round: g.roundLabel,
        });
      } else if (!isBlue && myPicks.length >= 2) {
        r12Picks.push({
          champs: [myPicks[0], myPicks[1]],
          vs: oppName,
          round: g.roundLabel,
        });
      }
    }
  }
  return { b1Picks, r12Picks };
}

function collectTeamChampPool(
  team: AggregatedTeamStats,
  leaguePlayerByKey: Map<string, AggregatedPlayerStats>
): Map<string, { name: string; role: LeagueRole; playerKey: string }[]> {
  const map = new Map<
    string,
    { name: string; role: LeagueRole; playerKey: string }[]
  >();
  for (const soloP of team.players) {
    const role = (soloP.role?.toLowerCase() || "mid") as LeagueRole;
    const lp = leaguePlayerByKey.get(soloP.playerKey);
    const soloChamps =
      soloP.soloChampsByRole?.[role]?.slice(0, 5) ??
      getRoleFilteredSoloChampions(soloP.matches, role, 5);
    const champNames = new Set<string>();
    for (const c of (lp?.topChampions ?? []).slice(0, 5)) champNames.add(c.name);
    for (const c of soloChamps.slice(0, 4)) champNames.add(c.name);
    for (const champ of champNames) {
      const list = map.get(champ) ?? [];
      if (!list.some((x) => x.name === soloP.displayName)) {
        list.push({
          name: soloP.displayName,
          role,
          playerKey: soloP.playerKey,
        });
      }
      map.set(champ, list);
    }
  }
  return map;
}

export function buildMatchupBreakdown(params: {
  teamA: AggregatedTeamStats;
  teamB: AggregatedTeamStats;
  leagueTeams: AggregatedTeamStats[];
  leaguePlayers: AggregatedPlayerStats[];
  allSoloPlayers: AggregatedPlayerStats[];
  allSeries: LeagueSeriesDetail[];
  beforeSeriesKey?: string | null;
  beforeRoundLabel?: string | null;
  roundLabel?: string | null;
  bestOf?: number | null;
  sideMode?: MatchupSideMode;
  statsStage?: "regular" | "playoffs";
  seasonStructure?: string | null;
  frozenRatings?: FrozenRatingsMatrix;
}): MatchupBreakdown {
  const {
    teamA: soloTeamA,
    teamB: soloTeamB,
    leagueTeams,
    leaguePlayers,
    allSoloPlayers,
    allSeries,
    beforeSeriesKey = null,
    beforeRoundLabel = null,
    roundLabel = null,
    bestOf = null,
    sideMode = "bo1",
    statsStage,
    seasonStructure = null,
    frozenRatings,
  } = params;

  let activeSeries = allSeries;
  let isPreMatchSnapshot = false;
  let snapshotLabel: string | null = null;

  if (beforeSeriesKey) {
    const target = allSeries.find((s) => s.seriesKey === beforeSeriesKey);
    if (target) {
      const targetRank = roundOrderRank(target.roundLabel);
      activeSeries = allSeries.filter(
        (s) =>
          s.seriesKey !== beforeSeriesKey &&
          roundOrderRank(s.roundLabel) < targetRank
      );
      isPreMatchSnapshot = true;
      const priorGamesCount = activeSeries.reduce(
        (sum, s) => sum + s.games.length,
        0
      );
      snapshotLabel =
        priorGamesCount === 0
          ? `Pre-Match Snapshot (${target.roundLabel} — Season Opener)`
          : `Pre-Match Snapshot (Before ${target.roundLabel})`;
    }
  }
  if (!isPreMatchSnapshot && beforeRoundLabel) {
    const cleanTarget = beforeRoundLabel.trim();
    const targetRank = roundOrderRank(cleanTarget);
    if (cleanTarget && targetRank !== 999) {
      activeSeries = allSeries.filter(
        (s) => roundOrderRank(s.roundLabel) < targetRank
      );
      isPreMatchSnapshot = true;
      const priorGamesCount = activeSeries.reduce(
        (sum, s) => sum + s.games.length,
        0
      );
      snapshotLabel =
        priorGamesCount === 0
          ? `Pre-Match Snapshot (${cleanTarget} — Season Opener)`
          : `Pre-Match Snapshot (Before ${cleanTarget})`;
    }
  }

  const effectiveLeaguePlayers = isPreMatchSnapshot
    ? buildPreMatchLeaguePlayers(
        allSoloPlayers,
        activeSeries.flatMap((s) => s.games)
      )
    : leaguePlayers;

  // Stage-scoped role-normalized ratings (eliminates dual-bucket mixing while preserving full-season scouting pools)
  const isCrossDivisionMatchup = Boolean(
    soloTeamA.divisionId &&
      soloTeamB.divisionId &&
      soloTeamA.divisionId !== soloTeamB.divisionId
  );
  const divisionId = isCrossDivisionMatchup
    ? ""
    : soloTeamA.divisionId || soloTeamB.divisionId;
  const allRegularPlayers = isPreMatchSnapshot
    ? buildPreMatchLeaguePlayers(
        allSoloPlayers,
        activeSeries
          .filter((s) => !isPlayoffMatchLabel(s.roundLabel))
          .flatMap((s) => s.games)
      )
    : filterPlayersByStage(effectiveLeaguePlayers, "regular");
  const allPlayoffPlayers = isPreMatchSnapshot
    ? buildPreMatchLeaguePlayers(
        allSoloPlayers,
        activeSeries
          .filter((s) => isPlayoffMatchLabel(s.roundLabel))
          .flatMap((s) => s.games)
      )
    : filterPlayersByStage(effectiveLeaguePlayers, "playoffs");
  const divRegularPlayers = allRegularPlayers.filter(
    (p) => (!divisionId || p.divisionId === divisionId) && p.games > 0
  );
  const divPlayoffPlayers = allPlayoffPlayers.filter(
    (p) => (!divisionId || p.divisionId === divisionId) && p.games > 0
  );

  const teamAHasPo = divPlayoffPlayers.some(
    (p) => p.teamId === soloTeamA.teamId && p.games > 0
  );
  const teamBHasPo = divPlayoffPlayers.some(
    (p) => p.teamId === soloTeamB.teamId && p.games > 0
  );
  const hasPlayoffStats =
    divPlayoffPlayers.length > 0 && (teamAHasPo || teamBHasPo);

  const resolvedStage: "regular" | "playoffs" =
    statsStage === "playoffs"
      ? hasPlayoffStats
        ? "playoffs"
        : "regular"
      : statsStage === "regular"
      ? "regular"
      : teamAHasPo && teamBHasPo && divPlayoffPlayers.length > 0
      ? "playoffs"
      : "regular";

  const targetDivPool =
    resolvedStage === "playoffs" ? divPlayoffPlayers : divRegularPlayers;
  const frozenDivRated =
    !isPreMatchSnapshot && frozenRatings
      ? applyFrozenRatings(
          targetDivPool,
          frozenRatings,
          divisionId || "all",
          resolvedStage,
          false
        )
      : null;

  const ratedDivPlayers =
    frozenDivRated ??
    (resolvedStage === "playoffs"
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
          isEliminationOrShortBucket: seasonStructure === "bracket_only",
        }));

  const leaguePlayerByKey = new Map(
    ratedDivPlayers.map((p) => [p.playerKey, p])
  );
  const fullSeasonPlayerByKey = new Map(
    effectiveLeaguePlayers.map((p) => [p.playerKey, p])
  );

  // Role ranks within division (tie-aware) + per-stat role ranks
  const roleRankByKey = new Map<string, { rank: number; total: number }>();
  const roleStatRankByKey = new Map<string, { rank: number; total: number }>();
  for (const r of LEAGUE_ROLES) {
    const rolePlayers = ratedDivPlayers.filter(
      (p) => p.role.toLowerCase() === r.key
    );
    const group = [...rolePlayers].sort(
      (a, b) => b.leagueRating - a.leagueRating
    );
    group.forEach((p, idx) => {
      let rank = idx + 1;
      while (rank > 1 && group[rank - 2].leagueRating === p.leagueRating) {
        rank--;
      }
      roleRankByKey.set(p.playerKey, { rank, total: group.length });
    });

    const cols = ROLE_EXPORT_COLUMNS[r.key] ?? ROLE_EXPORT_COLUMNS.mid;
    for (const col of cols) {
      const valid = rolePlayers
        .map((p) => ({ key: p.playerKey, val: col.getValue(p) }))
        .filter(
          (x): x is { key: string; val: number } =>
            typeof x.val === "number" && Number.isFinite(x.val)
        )
        .sort((a, b) => b.val - a.val);

      valid.forEach((entry, idx) => {
        let rank = idx + 1;
        while (rank > 1 && valid[rank - 2].val === entry.val) {
          rank--;
        }
        roleStatRankByKey.set(`${r.key}:${col.key}:${entry.key}`, {
          rank,
          total: valid.length,
        });
      });
    }
  }

  const leagueTeamA =
    leagueTeams.find((t) => t.teamId === soloTeamA.teamId) ?? null;
  const leagueTeamB =
    leagueTeams.find((t) => t.teamId === soloTeamB.teamId) ?? null;

  const summaryA = computeTeamMacroSummary(
    soloTeamA,
    leagueTeamA,
    activeSeries,
    isPreMatchSnapshot,
    resolvedStage
  );
  const summaryB = computeTeamMacroSummary(
    soloTeamB,
    leagueTeamB,
    activeSeries,
    isPreMatchSnapshot,
    resolvedStage
  );

  // Head-to-Head
  const normA = normalizeTeamName(soloTeamA.teamName);
  const normB = normalizeTeamName(soloTeamB.teamName);
  let h2hAWins = 0;
  let h2hBWins = 0;
  const h2hSeries: MatchupH2HSeries[] = [];
  for (const s of activeSeries) {
    const sA = normalizeTeamName(s.teamA);
    const sB = normalizeTeamName(s.teamB);
    if (
      (sA === normA && sB === normB) ||
      (sA === normB && sB === normA)
    ) {
      const aWins = sA === normA ? s.teamAWins : s.teamBWins;
      const bWins = sA === normA ? s.teamBWins : s.teamAWins;
      if (aWins > bWins) h2hAWins += 1;
      else if (bWins > aWins) h2hBWins += 1;
      h2hSeries.push({
        seriesKey: s.seriesKey,
        roundLabel: s.roundLabel,
        scoreLabel: `${aWins}–${bWins}`,
        winnerTeamName:
          aWins > bWins
            ? soloTeamA.teamName
            : bWins > aWins
            ? soloTeamB.teamName
            : null,
        winnerLogoUrl:
          aWins > bWins
            ? soloTeamA.logoUrl
            : bWins > aWins
            ? soloTeamB.logoUrl
            : null,
      });
    }
  }

  // Lane-by-lane matchups
  function buildLanePlayer(
    soloP: AggregatedPlayerStats | undefined,
    role: LeagueRole
  ): MatchupLanePlayer | null {
    if (!soloP) return null;
    const lp = leaguePlayerByKey.get(soloP.playerKey) ?? null;
    const rk = roleRankByKey.get(soloP.playerKey) ?? null;
    const cols = ROLE_EXPORT_COLUMNS[role] ?? ROLE_EXPORT_COLUMNS.mid;
    const roleStats: MatchupRoleStat[] = cols.map((c) => {
      const val = lp && lp.games > 0 ? c.getValue(lp) : null;
      const statRk = lp
        ? roleStatRankByKey.get(`${role}:${c.key}:${lp.playerKey}`) ?? null
        : null;
      return {
        key: c.key,
        label: c.label,
        title: c.title,
        value: val,
        formatted: val !== null && Number.isFinite(val) ? c.format(val) : "—",
        roleRank: statRk?.rank ?? null,
        roleTotal: statRk?.total ?? 0,
      };
    });

    const topChampions: MatchupLanePlayer["topChampions"] = [];
    const seen = new Set<string>();
    const fullLp = fullSeasonPlayerByKey.get(soloP.playerKey) ?? lp;
    const sortedLeagueChamps = sortLeagueChampionsBySignature(
      fullLp?.topChampions ?? [],
      {
        soloTopPrioChamp: soloP.soloTopPrioByRole?.[role] ?? null,
        soloMatches: soloP.matches,
        role,
        masteryTop4: soloP.masteryTop4,
      }
    );
    for (const c of sortedLeagueChamps.slice(0, 3)) {
      seen.add(c.name.toLowerCase());
      topChampions.push({
        name: c.name,
        games: c.games,
        wins: c.wins,
        source: "league",
      });
    }
    if (topChampions.length < 3) {
      const soloChamps =
        soloP.soloChampsByRole?.[role]?.slice(0, 5) ??
        getRoleFilteredSoloChampions(soloP.matches, role, 5);
      for (const c of soloChamps) {
        if (topChampions.length >= 3) break;
        if (seen.has(c.name.toLowerCase())) continue;
        seen.add(c.name.toLowerCase());
        topChampions.push({
          name: c.name,
          games: c.games,
          wins: c.wins,
          source: "solo",
        });
      }
    }

    const signatureChampion =
      resolveSignatureChampion({
        leagueChamps: fullLp?.topChampions ?? [],
        masteryTop4: soloP.masteryTop4,
        soloTopPrioChamp: soloP.soloTopPrioByRole?.[role] ?? null,
        soloMatches: soloP.matches,
        role,
      }) ??
      topChampions[0]?.name ??
      null;

    return {
      playerKey: soloP.playerKey,
      displayName: soloP.displayName,
      riotId: soloP.riotId,
      role,
      leagueRating: lp?.leagueRating ?? 0,
      roleRank: rk?.rank ?? null,
      roleTotal: rk?.total ?? 0,
      games: lp?.games ?? 0,
      wins: lp?.wins ?? 0,
      losses: lp?.losses ?? 0,
      soloTier: soloP.soloTier,
      soloRank: soloP.soloRank,
      soloLp: soloP.soloLp,
      offroleStatus: soloP.offroleStatus ?? null,
      roleStats,
      topChampions,
      signatureChampion,
    };
  }

  const lanes: MatchupLanePairing[] = LEAGUE_ROLES.map((r) => {
    const pA = soloTeamA.players.find(
      (p) => p.role.toLowerCase() === r.key
    );
    const pB = soloTeamB.players.find(
      (p) => p.role.toLowerCase() === r.key
    );
    const playerA = buildLanePlayer(pA, r.key);
    const playerB = buildLanePlayer(pB, r.key);
    const ratingDelta =
      playerA && playerB && playerA.games > 0 && playerB.games > 0
        ? playerA.leagueRating - playerB.leagueRating
        : null;
    return {
      role: r.key,
      roleLabel: getRoleMeta(r.key).label,
      playerA,
      playerB,
      ratingDelta,
    };
  });

  // Draft Intel
  const teamABannedAgainst = collectTeamBannedAgainst(
    soloTeamA.teamName,
    activeSeries
  );
  const teamBBannedAgainst = collectTeamBannedAgainst(
    soloTeamB.teamName,
    activeSeries
  );
  const teamAB1Picks = collectTeamDraftOpenings(
    soloTeamA.teamName,
    activeSeries
  ).b1Picks;
  const teamBR12Picks = collectTeamDraftOpenings(
    soloTeamB.teamName,
    activeSeries
  ).r12Picks;
  const poolA = collectTeamChampPool(soloTeamA, fullSeasonPlayerByKey);
  const poolB = collectTeamChampPool(soloTeamB, fullSeasonPlayerByKey);

  const contestedChampions: MatchupContestedPick[] = [];
  for (const [champ, playersA] of poolA.entries()) {
    const playersB = poolB.get(champ);
    if (playersB && playersB.length > 0) {
      contestedChampions.push({
        name: champ,
        teamAPlayers: playersA,
        teamBPlayers: playersB,
      });
    }
  }
  contestedChampions.sort(
    (a, b) =>
      b.teamAPlayers.length +
      b.teamBPlayers.length -
      (a.teamAPlayers.length + a.teamBPlayers.length) ||
      a.name.localeCompare(b.name)
  );

  const teamAFlexPicks: MatchupFlexPick[] = [...poolA.entries()]
    .filter(([, list]) => list.length >= 2)
    .map(([name, players]) => ({ name, players }))
    .sort((a, b) => b.players.length - a.players.length || a.name.localeCompare(b.name))
    .slice(0, 6);

  const teamBFlexPicks: MatchupFlexPick[] = [...poolB.entries()]
    .filter(([, list]) => list.length >= 2)
    .map(([name, players]) => ({ name, players }))
    .sort((a, b) => b.players.length - a.players.length || a.name.localeCompare(b.name))
    .slice(0, 6);

  // Major Key Alerts (priority-scored Runback-inspired callouts, max 4 distinct categories)
  interface ScoredAlert {
    category: string;
    score: number;
    alert: MajorKeyAlert;
  }
  const candidates: ScoredAlert[] = [];

  // 1. Headliner Lane Clash (closest top-half clash)
  const isTopHalf = (p: MatchupLanePlayer | null): p is MatchupLanePlayer =>
    Boolean(
      p &&
        p.games > 0 &&
        p.roleRank != null &&
        p.roleTotal > 0 &&
        p.roleRank <= Math.ceil(p.roleTotal / 2)
    );
  const headlinerScore = (l: MatchupLanePairing) => {
    const rA = l.playerA!.leagueRating;
    const rB = l.playerB!.leagueRating;
    return rA + rB - 1.5 * Math.abs(rA - rB);
  };
  const topHalfLanes = lanes
    .filter((l) => isTopHalf(l.playerA) && isTopHalf(l.playerB))
    .sort((a, b) => {
      const scoreDiff = headlinerScore(b) - headlinerScore(a);
      if (Math.abs(scoreDiff) > 1e-6) return scoreDiff;
      const rankSumA = a.playerA!.roleRank! + a.playerB!.roleRank!;
      const rankSumB = b.playerA!.roleRank! + b.playerB!.roleRank!;
      if (rankSumA !== rankSumB) return rankSumA - rankSumB;
      return (
        b.playerA!.leagueRating +
        b.playerB!.leagueRating -
        (a.playerA!.leagueRating + a.playerB!.leagueRating)
      );
    });
  topHalfLanes.forEach((hl, idx) => {
    const pA = hl.playerA!;
    const pB = hl.playerB!;
    const rankStrA = pA.roleRank ? `#${pA.roleRank} ` : "";
    const rankStrB = pB.roleRank ? `#${pB.roleRank} ` : "";
    candidates.push({
      category: "headliner",
      score: 100 - idx * 2,
      alert: {
        tag: "Headliner",
        text: `${hl.roleLabel} Lane Clash: ${rankStrA}${pA.displayName} (${pA.leagueRating.toFixed(
          1
        )}) vs ${rankStrB}${pB.displayName} (${pB.leagueRating.toFixed(1)}).`,
        playerKeys: [pA.playerKey, pB.playerKey],
      },
    });
  });

  // 2. Rematch (prior H2H)
  if (h2hSeries.length > 0) {
    const last = h2hSeries[h2hSeries.length - 1];
    candidates.push({
      category: "rematch",
      score: 92,
      alert: {
        tag: "Rematch",
        text: `${last.winnerTeamName ?? "Teams"} took ${last.roundLabel} (${last.scoreLabel}).`,
      },
    });
  }

  // 3. Momentum (chronological win streak across Regular + Playoffs — only when one team has a strict edge)
  const hotTeam =
    summaryA.seriesStreak !== summaryB.seriesStreak
      ? summaryA.seriesStreak >= 2 &&
        summaryA.seriesStreak > summaryB.seriesStreak
        ? summaryA
        : summaryB.seriesStreak >= 2 &&
          summaryB.seriesStreak > summaryA.seriesStreak
        ? summaryB
        : null
      : null;
  if (hotTeam) {
    candidates.push({
      category: "momentum",
      score: 80 + Math.min(12, hotTeam.seriesStreak * 2),
      alert: {
        tag: "Momentum",
        text: `${hotTeam.teamName} enters on a ${hotTeam.seriesStreak}-match win streak.`,
      },
    });
  }

  // 4. Playoff Form (unbeaten in Playoffs — skip if both teams are unbeaten with equal wins)
  const unbeatenPo = [summaryA, summaryB]
    .filter((s) => s.playoffGames >= 2 && s.playoffWins === s.playoffGames)
    .sort((a, b) => b.playoffGames - a.playoffGames);
  if (
    unbeatenPo.length === 1 ||
    (unbeatenPo.length === 2 &&
      unbeatenPo[0].playoffWins > unbeatenPo[1].playoffWins)
  ) {
    const t = unbeatenPo[0];
    candidates.push({
      category: "playoff_form",
      score: 84,
      alert: {
        tag: "Playoff Form",
        text: `${t.teamName} enters unbeaten in Playoffs (${t.playoffWins}–0).`,
      },
    });
  }

  // 5. Early Collision (both teams dominant @15) / Early Tempo / Pace Clash
  if (
    summaryA.avgTeamGd15 !== null &&
    summaryB.avgTeamGd15 !== null &&
    summaryA.avgTeamGd15 >= 600 &&
    summaryB.avgTeamGd15 >= 600 &&
    Math.abs(summaryA.avgTeamGd15 - summaryB.avgTeamGd15) < 600
  ) {
    const gdA = Math.round(summaryA.avgTeamGd15);
    const gdB = Math.round(summaryB.avgTeamGd15);
    const floorVal = Math.floor(Math.min(gdA, gdB) / 100) * 100;
    candidates.push({
      category: "tempo",
      score: 82,
      alert: {
        tag: "Early Collision",
        text: `Both squads average +${floorVal.toLocaleString()}+ GD@15 (+${gdA.toLocaleString()} vs +${gdB.toLocaleString()}) — expect early fireworks.`,
      },
    });
  } else if (
    summaryA.avgTeamGd15 !== null &&
    summaryB.avgTeamGd15 !== null &&
    Math.abs(summaryA.avgTeamGd15 - summaryB.avgTeamGd15) >= 600
  ) {
    const faster =
      summaryA.avgTeamGd15 > summaryB.avgTeamGd15 ? summaryA : summaryB;
    const gd = Math.round(faster.avgTeamGd15!);
    candidates.push({
      category: "tempo",
      score: 78,
      alert: {
        tag: "Early Tempo",
        text: `${faster.teamName} averages ${gd >= 0 ? "+" : ""}${gd.toLocaleString()} team gold diff at 15 minutes.`,
      },
    });
  } else if (
    summaryA.avgGameMinutes > 0 &&
    summaryB.avgGameMinutes > 0 &&
    Math.abs(summaryA.avgGameMinutes - summaryB.avgGameMinutes) >= 2.5
  ) {
    const faster =
      summaryA.avgGameMinutes < summaryB.avgGameMinutes ? summaryA : summaryB;
    const slower = faster === summaryA ? summaryB : summaryA;
    candidates.push({
      category: "tempo",
      score: 72,
      alert: {
        tag: "Pace Clash",
        text: `${faster.teamName} closes in ${formatMinutesSeconds(
          faster.avgGameMinutes
        )} vs ${slower.teamName}'s ${formatMinutesSeconds(
          slower.avgGameMinutes
        )} average.`,
      },
    });
  }

  // 6. Closer (conversion rate >= 85% across 3+ leading games) or Late Scaling (35+ min)
  const closerCandidates = [summaryA, summaryB]
    .filter(
      (s) =>
        s.conversionGames >= 3 &&
        s.conversionRatePct !== null &&
        s.conversionRatePct >= 85
    )
    .sort(
      (a, b) =>
        (b.conversionRatePct ?? 0) - (a.conversionRatePct ?? 0) ||
        b.conversionGames - a.conversionGames
    );
  if (
    closerCandidates.length === 1 ||
    (closerCandidates.length === 2 &&
      (Math.round(closerCandidates[0].conversionRatePct!) >
        Math.round(closerCandidates[1].conversionRatePct!) ||
        closerCandidates[0].conversionGames >
          closerCandidates[1].conversionGames))
  ) {
    const c = closerCandidates[0];
    const pct = Math.round(c.conversionRatePct!);
    candidates.push({
      category: "closing",
      score: pct === 100 ? 79 : 71,
      alert: {
        tag: "Closer",
        text:
          pct === 100
            ? `${c.teamName} is undefeated with a 1k+ lead @15 (100% conversion across ${c.conversionGames} games).`
            : `${c.teamName} converts ${pct}% of 1k+ leads @15 (${c.conversionWins}–${c.conversionGames - c.conversionWins}).`,
      },
    });
  } else {
    const lateCandidates = [summaryA, summaryB]
      .filter((s) => s.lateGames >= 2 && s.lateWins / s.lateGames >= 0.65)
      .sort(
        (a, b) =>
          b.lateWins / b.lateGames - a.lateWins / a.lateGames ||
          b.lateGames - a.lateGames
      );
    if (
      lateCandidates.length === 1 ||
      (lateCandidates.length === 2 &&
        (lateCandidates[0].lateWins / lateCandidates[0].lateGames >
          lateCandidates[1].lateWins / lateCandidates[1].lateGames ||
          lateCandidates[0].lateWins > lateCandidates[1].lateWins))
    ) {
      const l = lateCandidates[0];
      candidates.push({
        category: "closing",
        score: 70,
        alert: {
          tag: "Late Scaling",
          text: `${l.teamName} is ${l.lateWins}–${l.lateGames - l.lateWins} in 35+ minute games.`,
        },
      });
    }
  }

  // 7. Fearless Depth (champion pool breadth in Bo3/Bo5 series)
  if ((bestOf ?? 1) >= 3) {
    const deeper =
      summaryA.uniqueChamps >= summaryB.uniqueChamps ? summaryA : summaryB;
    const other = deeper === summaryA ? summaryB : summaryA;
    const diff = deeper.uniqueChamps - other.uniqueChamps;
    if (diff > 0 && (deeper.uniqueChamps >= 25 || diff >= 5)) {
      candidates.push({
        category: "depth",
        score: diff >= 5 ? 74 : 68,
        alert: {
          tag: "Fearless Depth",
          text:
            diff >= 4
              ? `${deeper.teamName} has fielded ${deeper.uniqueChamps} unique champions this season (+${diff} vs ${other.teamName}).`
              : `${deeper.teamName} has already fielded ${deeper.uniqueChamps} unique champions this season.`,
        },
      });
    }
  }

  // 8. Skirmish Heavy (Runback Clown Fiesta / high kills per win)
  if (
    summaryA.avgKillsPerWin !== null &&
    summaryB.avgKillsPerWin !== null &&
    Math.max(summaryA.avgKillsPerWin, summaryB.avgKillsPerWin) >= 28 &&
    Math.abs(summaryA.avgKillsPerWin - summaryB.avgKillsPerWin) >= 4
  ) {
    const bloodier =
      summaryA.avgKillsPerWin > summaryB.avgKillsPerWin ? summaryA : summaryB;
    candidates.push({
      category: "action",
      score: 69,
      alert: {
        tag: "Skirmish Heavy",
        text: `${bloodier.teamName} averages ${bloodier.avgKillsPerWin!.toFixed(
          1
        )} kills per win — expect constant fighting.`,
      },
    });
  } else if (
    summaryA.combinedKillsPerMin !== null &&
    summaryB.combinedKillsPerMin !== null &&
    Math.min(summaryA.combinedKillsPerMin, summaryB.combinedKillsPerMin) >= 1.45
  ) {
    candidates.push({
      category: "action",
      score: 67,
      alert: {
        tag: "Skirmish Heavy",
        text: `Both squads average 1.45+ combined kills/min — expect a bloody series.`,
      },
    });
  }

  // 9. Objective Edge (Dragons + Barons per game)
  const objA = summaryA.avgDragonsPerGame + summaryA.avgBaronsPerGame;
  const objB = summaryB.avgDragonsPerGame + summaryB.avgBaronsPerGame;
  if (objA > 0 && objB > 0 && Math.abs(objA - objB) >= 1.0) {
    const dom = objA > objB ? summaryA : summaryB;
    candidates.push({
      category: "objectives",
      score: 66,
      alert: {
        tag: "Objective Edge",
        text: `${dom.teamName} secures ${dom.avgDragonsPerGame.toFixed(
          1
        )} dragons & ${dom.avgBaronsPerGame.toFixed(1)} barons per game.`,
      },
    });
  }

  // 10. Vision Edge
  if (
    summaryA.teamVisionPerMin !== null &&
    summaryB.teamVisionPerMin !== null &&
    Math.abs(summaryA.teamVisionPerMin - summaryB.teamVisionPerMin) >= 0.6
  ) {
    const dom =
      summaryA.teamVisionPerMin > summaryB.teamVisionPerMin
        ? summaryA
        : summaryB;
    const diff = Math.abs(
      summaryA.teamVisionPerMin - summaryB.teamVisionPerMin
    );
    candidates.push({
      category: "vision",
      score: 64,
      alert: {
        tag: "Vision Edge",
        text: `${dom.teamName} holds a +${diff.toFixed(
          1
        )}/min team vision advantage (${dom.teamVisionPerMin!.toFixed(1)}/min).`,
      },
    });
  }

  // 11. Side Edge (when sides are assigned)
  if (sideMode !== "neutral") {
    const sideCandidates = [
      {
        team: summaryA.teamName,
        side: "Blue",
        wins: summaryA.blueWins,
        games: summaryA.blueGames,
      },
      {
        team: summaryB.teamName,
        side: "Red",
        wins: summaryB.redWins,
        games: summaryB.redGames,
      },
    ].filter((c) => c.games >= 2 && c.wins / c.games >= 0.75);
    sideCandidates.sort(
      (a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games
    );
    if (sideCandidates[0]) {
      const s = sideCandidates[0];
      candidates.push({
        category: "side",
        score: 63,
        alert: {
          tag: "Side Edge",
          text: `${s.team} is ${s.wins}–${s.games - s.wins} on ${s.side} Side (${s.games} games).`,
        },
      });
    }
  }

  // 12. Contested Pool / Target Ban fallbacks
  if (contestedChampions.length >= 2) {
    const topNames = contestedChampions
      .slice(0, 3)
      .map((c) => c.name)
      .join(", ");
    candidates.push({
      category: "draft",
      score: 60,
      alert: {
        tag: "Contested Pool",
        text: `Shared priority across both rosters: ${topNames}.`,
      },
    });
  } else if (teamABannedAgainst[0] || teamBBannedAgainst[0]) {
    const topA = teamABannedAgainst[0];
    const topB = teamBBannedAgainst[0];
    const pick =
      topA && (!topB || topA.total >= topB.total)
        ? { team: summaryA.teamName, ban: topA, side: "Blue", sideBans: topA.vsBlue }
        : { team: summaryB.teamName, ban: topB!, side: "Red", sideBans: topB!.vsRed };
    const sideNote =
      sideMode !== "neutral" && pick.sideBans >= 2
        ? ` (${pick.sideBans} on ${pick.side} Side)`
        : "";
    candidates.push({
      category: "draft",
      score: 58,
      alert: {
        tag: "Target Ban",
        text: `${pick.ban.name} has been banned ${pick.ban.total} times against ${pick.team}${sideNote}.`,
      },
    });
  }

  const sortedCandidates = [...candidates].sort((a, b) => b.score - a.score);
  const majorKeyAlerts: MajorKeyAlert[] = [];
  const usedCats = new Set<string>();
  for (const cand of sortedCandidates) {
    if (usedCats.has(cand.category)) continue;
    usedCats.add(cand.category);
    majorKeyAlerts.push(cand.alert);
    if (majorKeyAlerts.length >= 4) break;
  }

  return {
    teamA: summaryA,
    teamB: summaryB,
    h2h: {
      teamAWins: h2hAWins,
      teamBWins: h2hBWins,
      series: h2hSeries,
    },
    lanes,
    draftIntel: {
      teamABannedAgainst,
      teamBBannedAgainst,
      teamAB1Picks,
      teamBR12Picks,
      contestedChampions: contestedChampions.slice(0, 8),
      teamAFlexPicks,
      teamBFlexPicks,
    },
    majorKeyAlerts,
    majorKeyAlertPool: sortedCandidates,
    isPreMatchSnapshot,
    snapshotLabel,
    beforeSeriesKey,
    roundLabel,
    bestOf,
    sideMode,
    statsStage: resolvedStage,
    hasPlayoffStats,
  };
}

/**
 * Resolves up to 4 active Major Key Alerts for broadcast overlays, filtering
 * out any player-specific alert (e.g. Headliner lane clash) involving a
 * subbed-out starter and promoting the next-best active candidate.
 */
export function resolveActiveKeyAlerts(
  matchup: MatchupBreakdown,
  subbedOutKeys: string[]
): MajorKeyAlert[] {
  if (!subbedOutKeys || subbedOutKeys.length === 0) {
    return matchup.majorKeyAlerts;
  }
  const pool = matchup.majorKeyAlertPool;
  if (!pool || pool.length === 0) {
    return matchup.majorKeyAlerts;
  }
  const subSet = new Set(subbedOutKeys);
  const out: MajorKeyAlert[] = [];
  const usedCats = new Set<string>();
  for (const cand of pool) {
    if (usedCats.has(cand.category)) continue;
    const keys = cand.alert.playerKeys;
    if (keys && keys.some((k) => subSet.has(k))) continue;
    usedCats.add(cand.category);
    out.push(cand.alert);
    if (out.length >= 4) break;
  }
  return out;
}
