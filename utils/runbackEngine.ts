import type { ChampionMasteryEntry, CompactRiotMatch } from "@/utils/riotApi";
import {
  aggregatePlayerStats,
  applyFrozenRatings,
  computeRoleNormalizedRatings,
  filterPlayersByStage,
  getPriorityPickRanks,
  getRoleFilteredSoloChampions,
  isMatchPlayoff,
  sortLeagueChampionsBySignature,
  type AggregatedPlayerStats,
  type AggregatedTeamStats,
  type RiotPlayerStatRow,
} from "@/utils/riotStatsAggregation";
import type {
  PlayoffSeriesMatchup,
  ScdlSeriesDetail,
  SheetSyncSummary,
} from "@/utils/leagueStats";
import type { LoadedStatsContext } from "@/utils/riotStatsServer";
import { formatChampionDisplayName } from "@/utils/formatters";
import { sortTeamsForStandings } from "@/utils/statsOverview";
import { LEAGUE_ROLES, getRoleMeta, type LeagueRole } from "@/utils/roles";
import type { SeasonStructure } from "@/types/database";

export type RunbackEdition = "champion" | "runner_up" | "standard";

export interface RunbackSuperlative {
  id: string;
  title: string;
  proof: string;
  iconKey: string;
  category: string;
}

export interface RunbackStatTile {
  label: string;
  value: string;
  subtext?: string;
}

export interface RunbackMoneyballStat {
  label: string;
  value: string;
  deltaText: string;
}

export interface RunbackBestGame {
  matchId: string;
  seriesKey: string;
  champion: string;
  kills: number;
  deaths: number;
  assists: number;
  win: boolean;
  roundLabel: string;
  gameNumber?: number;
  seriesGameCount?: number;
  opponentTeam: string;
  opponentTeamLogoUrl?: string | null;
  highlightLabel: string;
  isPopOffWorthy?: boolean;
}

export type RunbackHighlightKind =
  | "bloodiest"
  | "fastest"
  | "longest"
  | "clincher"
  | "comeback"
  | "decider"
  | "upset"
  | "clinical"
  | "quick"
  | "marathon"
  | "pentakill"
  | "multikill"
  | "deathless"
  | "solokills"
  | "steal"
  | "playmaking"
  | "damage"
  | "kp"
  | "laning"
  | "standout";

export interface RunbackRecordCalloutDetail {
  title: string;
  metricText: string;
  opponentTeam: string;
  opponentTeamLogoUrl?: string | null;
  seriesKey: string;
  roundLabel?: string;
  gameNumber?: number;
  seriesGameCount?: number;
  champions?: string[];
  kind: RunbackHighlightKind;
}

export interface RunbackSpotlightGame {
  seriesKey: string;
  roundLabel: string;
  gameNumber?: number;
  seriesGameCount?: number;
  opponentTeam: string;
  opponentTeamLogoUrl?: string | null;
  champions?: string[];
  scoreline: string;
  durationText?: string;
  tag: string;
}

export interface RunbackChampionPoolSummary {
  champions: { name: string; games: number; wins: number; winRate: number }[];
  bannedChamps?: { name: string; count: number; pct: number }[];
  comfortCallout?: string | null;
}

export interface RunbackFlashbackMeta {
  recordCallout?: string | null;
  recordCalloutDetail?: RunbackRecordCalloutDetail | null;
  recordCalloutDetails?: RunbackRecordCalloutDetail[];
  otherPlayerHighlights?: RunbackRecordCalloutDetail[];
  bestSeriesSummary?: string | null;
  extraSpotlightGames?: RunbackSpotlightGame[];
  championPoolSummary?: RunbackChampionPoolSummary | null;
  keyStatPills?: RunbackStatTile[];
}

export interface PlayerRunbackCardData {
  playerKey: string;
  urlKey?: string;
  isSub?: boolean;
  subTeamCount?: number;
  displayName: string;
  riotId: string;
  role: string;
  teamId: string | null;
  teamName: string;
  teamLogoUrl: string | null;
  teamPlacementLine?: string | null;
  divisionId: string;
  divisionName: string;
  divisionLogoUrl?: string | null;
  divisionThemeKey: string;
  leagueName: string;
  leagueLogoUrl?: string | null;
  seasonName: string;
  seasonSlug: string | null;
  cardNumber: number;
  divisionCardTotal: number;
  edition: RunbackEdition;
  editionLabel: string;
  isAllPro: "regular" | "playoffs" | "both" | null;
  scope: "regular_only" | "regular_and_playoffs";
  scopeLabel: string;
  playedRounds: number;
  totalApplicableRounds: number;
  qualified: boolean;
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  roleRating: number;
  roleRank: number;
  roleTotal: number;
  bestRoleRank?: number;
  bestRoleTotal?: number;
  bestRoleRating?: number;
  bestRoleStage?: "regular" | "playoffs" | "both" | "combined";
  signatureChampion: {
    name: string;
    games: number;
    wins: number;
    winRate: number;
  };
  secondarySignatureChampion?: {
    name: string;
    games: number;
    wins: number;
    winRate: number;
  } | null;
  superlative: RunbackSuperlative;
  secondarySuperlatives?: RunbackSuperlative[];
  coreStats: RunbackStatTile[];
  moneyballStat: RunbackMoneyballStat;
  bestGame: RunbackBestGame | null;
  flashback?: RunbackFlashbackMeta;
}

export interface TeamRunbackStarter {
  playerKey: string;
  displayName: string;
  role: string;
  qualified: boolean;
  signatureChampionName?: string | null;
}

export interface TeamRunbackSignatureGame {
  seriesKey: string;
  roundLabel: string;
  gameNumber?: number;
  seriesGameCount?: number;
  opponentTeam: string;
  opponentTeamLogoUrl?: string | null;
  champions?: string[];
  scoreline: string;
  durationText: string;
  tag: string;
}

export interface TeamRunbackCardData {
  teamId: string;
  teamName: string;
  logoUrl: string | null;
  divisionId: string;
  divisionName: string;
  divisionLogoUrl?: string | null;
  divisionThemeKey: string;
  leagueName: string;
  leagueLogoUrl?: string | null;
  seasonName: string;
  seasonSlug: string | null;
  seed: number | null;
  divisionTeamCount?: number;
  finalPlacementLabel: string;
  placementLine?: string;
  edition: RunbackEdition;
  editionLabel: string;
  scope: "regular_only" | "regular_and_playoffs";
  scopeLabel: string;
  seriesWins: number;
  seriesLosses: number;
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  avgGameMinutes: number;
  teamKda: number;
  starters: TeamRunbackStarter[];
  topChampions: { name: string; games: number; wins: number }[];
  superlative: RunbackSuperlative;
  secondarySuperlatives?: RunbackSuperlative[];
  coreStats: RunbackStatTile[];
  moneyballStat: RunbackMoneyballStat;
  signatureGame: TeamRunbackSignatureGame | null;
  flashback?: RunbackFlashbackMeta;
}

export interface DivisionSeasonRecords {
  longestGame: {
    durationSec: number;
    durationText: string;
    teamA: string;
    teamB: string;
    winner?: string | null;
    roundLabel: string;
    seriesKey: string;
    gameNumber?: number;
    seriesGameCount?: number;
    dragons: number;
    barons: number;
  } | null;
  fastestWin: {
    durationSec: number;
    durationText: string;
    winner: string;
    loser: string;
    roundLabel: string;
    seriesKey: string;
    gameNumber?: number;
    seriesGameCount?: number;
  } | null;
  bloodiestBrawl: {
    totalKills: number;
    teamA: string;
    teamB: string;
    scoreline: string;
    roundLabel: string;
    seriesKey: string;
    gameNumber?: number;
    seriesGameCount?: number;
  } | null;
  seasonTotals: {
    totalGames: number;
    totalDragons: number;
    totalBarons: number;
    totalPentakills: number;
    totalSteals: number;
    dFlashWinRate: number | null;
    fFlashWinRate: number | null;
    flashSampleGames: number;
  };
}

export interface DivisionRunbackBundle {
  divisionId: string;
  divisionName: string;
  divisionSlug: string;
  divisionThemeKey: string;
  records: DivisionSeasonRecords;
  players: PlayerRunbackCardData[];
  ineligiblePlayers: PlayerRunbackCardData[];
  teams: TeamRunbackCardData[];
}

export interface SeasonRunbackBundle {
  divisions: DivisionRunbackBundle[];
  allPlayers: PlayerRunbackCardData[];
  allIneligiblePlayers: PlayerRunbackCardData[];
  allTeams: TeamRunbackCardData[];
  isSeasonLikelyComplete: boolean;
  completionReason: string | null;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

export interface TargetBanTeamMember {
  playerKey: string;
  leagueChamps: { name: string; games: number }[];
  soloChamps: { name: string; games: number }[];
  masteryTop4?: { championName: string; championPoints: number }[];
  gameIds: Set<string>;
}

export function attributeChampionOwnerForTeam(
  champLower: string,
  members: TargetBanTeamMember[]
): string | null {
  const normChamp = formatChampionDisplayName(champLower).toLowerCase();
  const leagueCounts = members
    .map((m) => ({
      playerKey: m.playerKey,
      games:
        m.leagueChamps.find(
          (c) => formatChampionDisplayName(c.name).toLowerCase() === normChamp
        )?.games ?? 0,
    }))
    .filter((x) => x.games > 0)
    .sort((a, b) => b.games - a.games);

  if (leagueCounts.length > 0) {
    const leader = leagueCounts[0];
    const runnerUp = leagueCounts[1]?.games ?? 0;
    if (leader.games >= 2 && leader.games >= 2 * runnerUp) {
      return leader.playerKey;
    }
    const isTiedOrBelowMin =
      leader.games < 2 || (leagueCounts.length >= 2 && leader.games === runnerUp);
    if (!isTiedOrBelowMin) {
      return null;
    }
  }

  const soloCounts = members
    .map((m) => ({
      playerKey: m.playerKey,
      games:
        m.soloChamps.find(
          (c) => formatChampionDisplayName(c.name).toLowerCase() === normChamp
        )?.games ?? 0,
    }))
    .filter((x) => x.games > 0)
    .sort((a, b) => b.games - a.games);

  if (soloCounts.length > 0) {
    const leader = soloCounts[0];
    const runnerUp = soloCounts[1]?.games ?? 0;
    if (leader.games >= 2 && leader.games >= 2 * runnerUp) {
      return leader.playerKey;
    }
  }

  const masteryCounts = members
    .map((m) => ({
      playerKey: m.playerKey,
      points:
        m.masteryTop4?.find(
          (c) =>
            formatChampionDisplayName(c.championName).toLowerCase() === normChamp
        )?.championPoints ?? 0,
    }))
    .filter((x) => x.points > 0)
    .sort((a, b) => b.points - a.points);

  if (masteryCounts.length > 0) {
    const leader = masteryCounts[0];
    const runnerUp = masteryCounts[1]?.points ?? 0;
    if (leader.points >= 2 * runnerUp) {
      return leader.playerKey;
    }
  }

  return null;
}

const ROLE_ORDER: Record<string, number> = {
  top: 0,
  jungle: 1,
  mid: 2,
  bot: 3,
  support: 4,
};

function canonicalRoundKey(matchLabel?: string | null, fallbackId?: string): string {
  const raw = (matchLabel ?? "").trim();
  if (!raw) return (fallbackId ?? "unknown").toLowerCase();
  const stripped = raw
    .replace(/[_\s-]+g(?:ame)?\s*\d+$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return stripped || raw.toLowerCase();
}

export function formatMultikillCounts(quadras: number, triples: number): string {
  const parts: string[] = [];
  if (quadras > 0) parts.push(`${quadras} ${quadras === 1 ? "Quadra" : "Quadras"}`);
  if (triples > 0) parts.push(`${triples} ${triples === 1 ? "Triple" : "Triples"}`);
  return parts.join(" & ");
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatDeltaPct(
  val: number,
  mean: number,
  scope: "role" | "div" = "role"
): string {
  const unit = scope === "div" ? "div avg" : "role avg";
  if (!Number.isFinite(mean) || Math.abs(mean) < 1e-6) return `above ${unit}`;
  const pct = Math.round(((val - mean) / Math.abs(mean)) * 100);
  return pct >= 0 ? `+${pct}% vs ${unit}` : `${pct}% vs ${unit}`;
}

function formatSignedInt(n: number): string {
  const r = Math.round(n);
  return r >= 0 ? `+${r.toLocaleString("en-US")}` : r.toLocaleString("en-US");
}

function computeMeanStd(values: number[]): { mean: number; std: number } {
  if (values.length === 0) return { mean: 0, std: 0 };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (values.length < 2) return { mean, std: 0 };
  const variance =
    values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / values.length;
  return { mean, std: Math.sqrt(variance) };
}

function zScore(val: number, mean: number, std: number, invert = false): number {
  const diff = invert ? mean - val : val - mean;
  if (std <= 1e-6) return diff > 0 ? 1.0 : 0;
  return diff / std;
}

export function computeRarefiedUniqueChamps(
  champCounts: Iterable<number>,
  targetPicks: number
): number {
  const counts: number[] = [];
  let totalPicks = 0;
  for (const c of champCounts) {
    if (c > 0) {
      counts.push(c);
      totalPicks += c;
    }
  }
  if (totalPicks === 0 || targetPicks <= 0) return 0;
  const k = Math.floor(targetPicks);
  if (totalPicks <= k) return counts.length;

  let expected = 0;
  for (const c of counts) {
    if (totalPicks - c < k) {
      expected += 1;
      continue;
    }
    let probAbsent = 1;
    for (let j = 0; j < k; j++) {
      probAbsent *= (totalPicks - c - j) / (totalPicks - j);
    }
    expected += 1 - probAbsent;
  }
  return expected;
}

function extractRoundNumber(matchLabel?: string | null): number | null {
  const raw = (matchLabel ?? "").trim();
  const m = raw.match(/^(?:round|week|r|w)\s*(\d+)/i);
  return m ? Number(m[1]) : null;
}

function rebuildPlayerWithMatches(
  p: AggregatedPlayerStats,
  matches: CompactRiotMatch[]
): AggregatedPlayerStats {
  const syntheticRow: RiotPlayerStatRow = {
    player_key: p.playerKey,
    riot_id: p.riotId,
    puuid: null,
    season_id: null,
    division_id: p.divisionId,
    team_id: p.teamId,
    role: p.role,
    solo_tier: p.soloTier,
    solo_rank: p.soloRank,
    solo_lp: p.soloLp,
    solo_wins: null,
    solo_losses: null,
    matches,
    mastery_top4: p.masteryTop4,
    deep_synced_at: p.deepSyncedAt,
    sync_error: p.syncError,
    synced_at: p.syncedAt ?? "",
  };
  return aggregatePlayerStats(syntheticRow, {
    playerKey: p.playerKey,
    riotId: p.riotId,
    teamId: p.teamId,
    teamName: p.teamName,
    teamLogoUrl: p.teamLogoUrl,
    divisionId: p.divisionId,
    divisionName: p.divisionName,
    role: p.role,
    altAccounts: p.altAccounts,
    isSub: p.isSub,
  });
}

// ─── Extended Per-Player Derived Metrics ────────────────────────────────────

interface PlayerDerivedMetrics {
  games: number;
  wins: number;
  kda: number;
  deathsPerGame: number;
  assistsPerGame: number;
  kpPct: number;
  dpm: number;
  dmgPerGold: number | null;
  damageSharePct: number;
  csPerMin: number;
  visionPerMin: number;
  avgGoldDiff15: number | null;
  avgPostLaneGdPerMin: number | null;
  soloKills: number;
  soloKillsPerGame: number;
  firstBloodPct: number | null;
  turretDpm: number;
  objectiveDpm: number;
  mitigatedPerMin: number;
  mitigatedPerDeath: number;
  assistsPerMin: number;
  controlWardsPerGame: number;
  hasControlWardsData: boolean;
  ccPerMin: number;
  hasCcData: boolean;
  platesPerGame: number;
  hasPlatesData: boolean;
  steals: number;
  pentas: number;
  pentaChamps: string[];
  pentaRound: string | null;
  quadras: number;
  triples: number;
  multikillsPerGame: number;
  uniqueChamps: number;
  champCounts: number[];
  champDiversity: number;
  topChampName: string;
  topChampGames: number;
  topChampWins: number;
  topChampShare: number;
  topChampWr: number;
  undefeatedChamp: { name: string; wins: number } | null;
  questionPingsPerGame: number;
  hasQuestionPingsData: boolean;
  lateGames: number;
  lateWins: number;
  lateWr: number;
  targetBans: number;
  targetBansPerGame: number;
  mostBannedChamp: { name: string; count: number } | null;
  topBannedChamps: { name: string; count: number }[];
}

function computeDerivedMetrics(
  p: AggregatedPlayerStats,
  targetBanInfo?: {
    total: number;
    topChamp: { name: string; count: number } | null;
    topChamps?: { name: string; count: number }[];
  }
): PlayerDerivedMetrics {
  const matches = p.matches;
  const games = matches.length;
  const totalMinutes = matches.reduce((s, m) => s + m.gameDuration, 0) / 60;

  let controlWards = 0;
  let hasControlWardsData = false;
  let ccTotal = 0;
  let hasCcData = false;
  let platesTotal = 0;
  let hasPlatesData = false;
  let steals = 0;
  let pentas = 0;
  const pentaChamps: string[] = [];
  let pentaRound: string | null = null;
  let quadras = 0;
  let triples = 0;
  let questionPings = 0;
  let hasQuestionPingsData = false;
  let lateGames = 0;
  let lateWins = 0;

  const champCounts = new Map<string, { games: number; wins: number }>();
  for (const m of matches) {
    if (typeof m.controlWardsBought === "number" && m.controlWardsBought > 0) {
      controlWards += m.controlWardsBought;
      hasControlWardsData = true;
    }
    if (typeof m.timeCCingOthers === "number" && m.timeCCingOthers > 0) {
      ccTotal += m.timeCCingOthers;
      hasCcData = true;
    }
    if (typeof m.turretPlates === "number" && m.turretPlates > 0) {
      platesTotal += m.turretPlates;
      hasPlatesData = true;
    }
    if (typeof m.objectivesStolen === "number" && m.objectivesStolen > 0) {
      steals += m.objectivesStolen;
    }
    if (typeof m.pentaKills === "number" && m.pentaKills > 0) {
      pentas += m.pentaKills;
      const dispChamp = formatChampionDisplayName(m.championName);
      if (!pentaChamps.includes(dispChamp)) pentaChamps.push(dispChamp);
      if (!pentaRound) {
        const parts = (m.matchLabel || "").split("_").map((s) => s.trim()).filter(Boolean);
        const cleanRound = (parts[0] || "Season")
          .replace(/([a-zA-Z])(\d)/g, "$1 $2")
          .trim();
        const myTeamLower = (p.teamName || "").trim().toLowerCase();
        const opp = parts
          .slice(1)
          .find((part) => part.toLowerCase() !== myTeamLower);
        pentaRound = opp ? `${cleanRound} vs. ${opp}` : cleanRound || "Season";
      }
    }
    if (typeof m.quadraKills === "number" && m.quadraKills > 0) {
      quadras += m.quadraKills;
    }
    if (typeof m.tripleKills === "number" && m.tripleKills > 0) {
      triples += m.tripleKills;
    }
    if (typeof m.questionPings === "number" && m.questionPings > 0) {
      questionPings += m.questionPings;
      hasQuestionPingsData = true;
    }
    if (m.gameDuration >= 35 * 60) {
      lateGames += 1;
      if (m.win) lateWins += 1;
    }
    const cur = champCounts.get(m.championName) ?? { games: 0, wins: 0 };
    cur.games += 1;
    if (m.win) cur.wins += 1;
    champCounts.set(m.championName, cur);
  }

  const sortedChamps = [...champCounts.entries()]
    .map(([name, v]) => ({ name, ...v }))
    .sort((a, b) => b.games - a.games || b.wins - a.wins);

  const top = sortedChamps[0] ?? { name: "Champion", games: 0, wins: 0 };
  const undefeated = sortedChamps
    .filter((c) => c.games >= 2 && c.wins === c.games)
    .sort((a, b) => b.wins - a.wins)[0];

  const topBannedChamps = (targetBanInfo?.topChamps ?? []).filter(
    (c) => c.count >= 2
  ).slice(0, 2);
  const top1Count = topBannedChamps[0]?.count ?? targetBanInfo?.topChamp?.count ?? 0;
  const targetBans = topBannedChamps.reduce((sum, c) => sum + c.count, 0) || (targetBanInfo?.total ?? 0);

  return {
    games,
    wins: p.wins,
    kda: p.kda,
    deathsPerGame: p.deathsPerGame,
    assistsPerGame: p.assistsPerGame,
    kpPct: p.kpPct,
    dpm: p.dpm,
    dmgPerGold: p.gpm > 0 ? p.dpm / p.gpm : null,
    damageSharePct: p.damageSharePct,
    csPerMin: p.csPerMin,
    visionPerMin: p.visionPerMin,
    avgGoldDiff15: p.avgGoldDiff15,
    avgPostLaneGdPerMin: p.avgPostLaneGdPerMin,
    soloKills: p.soloKills,
    soloKillsPerGame: games > 0 ? p.soloKills / games : 0,
    firstBloodPct: p.firstBloodPct,
    turretDpm: p.turretDpm,
    objectiveDpm: p.objectiveDpm,
    mitigatedPerMin: p.mitigatedPerMin,
    mitigatedPerDeath: p.mitigatedPerDeath,
    assistsPerMin: p.avgGameMinutes > 0 ? p.assistsPerGame / p.avgGameMinutes : 0,
    controlWardsPerGame: games > 0 ? controlWards / games : 0,
    hasControlWardsData,
    ccPerMin: totalMinutes > 0 ? ccTotal / totalMinutes : 0,
    hasCcData,
    platesPerGame: games > 0 ? platesTotal / games : 0,
    hasPlatesData,
    steals,
    pentas,
    pentaChamps,
    pentaRound,
    quadras,
    triples,
    multikillsPerGame: games > 0 ? (quadras * 2 + triples) / games : 0,
    uniqueChamps: champCounts.size,
    champCounts: [...champCounts.values()].map((v) => v.games),
    champDiversity: games > 0 ? champCounts.size / games : 0,
    topChampName: top.name,
    topChampGames: top.games,
    topChampWins: top.wins,
    topChampShare: games > 0 ? top.games / games : 0,
    topChampWr: top.games > 0 ? (top.wins / top.games) * 100 : 0,
    undefeatedChamp: undefeated ? { name: undefeated.name, wins: undefeated.wins } : null,
    questionPingsPerGame: games > 0 ? questionPings / games : 0,
    hasQuestionPingsData,
    lateGames,
    lateWins,
    lateWr: lateGames > 0 ? (lateWins / lateGames) * 100 : 0,
    targetBans,
    targetBansPerGame: games > 0 ? top1Count / games : 0,
    mostBannedChamp: topBannedChamps[0] ?? targetBanInfo?.topChamp ?? null,
    topBannedChamps,
  };
}

// ─── Best Pop-Off & Other Player Highlight Games ────────────────────────────

export interface TeamWinCandidateInput {
  seriesKey: string;
  roundLabel: string;
  gameNumber?: number;
  seriesGameCount?: number;
  opponentTeam: string;
  opponentTeamLogoUrl?: string | null;
  champions?: string[];
  myKills: number;
  oppKills: number;
  durationSec: number;
  goldDiff15: number | null;
  isChampionTeam: boolean;
  isRunnerUpTeam: boolean;
  isFinals: boolean;
  isSemis: boolean;
  isClincherGame: boolean;
  isDivisionBloodiest: boolean;
  isDivisionFastest: boolean;
  isDivisionLongest: boolean;
  mySeed: number | null;
  oppSeed: number | null;
  oppIsFinalist: boolean;
}

export interface ScoredTeamWinCandidate {
  score: number;
  sig: TeamRunbackSignatureGame;
  otherHighlight: {
    priority: number;
    detail: RunbackRecordCalloutDetail;
  } | null;
}

export function scoreTeamWinCandidate(
  input: TeamWinCandidateInput
): ScoredTeamWinCandidate {
  const {
    seriesKey,
    roundLabel,
    gameNumber,
    seriesGameCount,
    opponentTeam,
    opponentTeamLogoUrl,
    champions,
    myKills: myK,
    oppKills: oppK,
    durationSec: dur,
    goldDiff15,
    isChampionTeam,
    isRunnerUpTeam,
    isFinals,
    isSemis,
    isClincherGame,
    isDivisionBloodiest,
    isDivisionFastest,
    isDivisionLongest,
    mySeed,
    oppSeed,
    oppIsFinalist,
  } = input;

  const durText = formatClock(dur);
  const killDiff = myK - oppK;
  const clampedDiff = Math.min(20, Math.max(-5, killDiff));
  const isSeriesDecider = Boolean(
    seriesGameCount &&
      seriesGameCount >= 3 &&
      gameNumber === seriesGameCount &&
      isClincherGame
  );
  const isMassiveComeback = goldDiff15 !== null && goldDiff15 <= -4500;
  const isComeback = goldDiff15 !== null && goldDiff15 <= -2500;
  const isUpset = Boolean(
    (mySeed !== null && oppSeed !== null && mySeed - oppSeed >= 3) ||
      (!isChampionTeam && !isRunnerUpTeam && oppIsFinalist)
  );
  const isFlawless = oppK === 0 && myK >= 10;
  const isClinical = !isFlawless && oppK <= 5 && myK >= 15;
  const isExcitingClincher =
    Math.abs(killDiff) <= 8 ||
    dur >= 32 * 60 ||
    (goldDiff15 !== null && goldDiff15 <= -1500) ||
    (isFinals
      ? Boolean(seriesGameCount && seriesGameCount >= 5 && gameNumber === seriesGameCount)
      : isSeriesDecider);

  let winScore = clampedDiff;
  let tag = "Decisive Win";

  const gd15Text =
    goldDiff15 !== null ? `-${(Math.abs(goldDiff15) / 1000).toFixed(1)}k @15` : "";
  const upsetSeedProof =
    mySeed !== null && oppSeed !== null
      ? ` (#${mySeed} vs. #${oppSeed} Seed)`
      : oppSeed !== null
      ? ` (vs. #${oppSeed} Seed)`
      : "";

  if (isChampionTeam && isFinals && isClincherGame) {
    winScore += isExcitingClincher ? 80 : 65;
    tag = "Championship Clincher";
  } else if (isRunnerUpTeam && isSemis && isClincherGame) {
    winScore += isExcitingClincher ? 70 : 55;
    tag = "Finals Clincher";
  } else if (isDivisionBloodiest) {
    winScore += 75;
    tag = "Bloodiest Brawl";
  } else if (isMassiveComeback) {
    winScore += 70;
    tag = `Massive Comeback (${gd15Text})`;
  } else if (isDivisionFastest) {
    winScore += 65;
    tag = "Speedrun Victory";
  } else if (isDivisionLongest) {
    winScore += 62;
    tag = "Thrilling Victory";
  } else if (isComeback) {
    winScore += 55;
    tag = `Comeback Victory (${gd15Text})`;
  } else if (isSeriesDecider) {
    winScore += 50;
    tag = "Clutch Series Decider";
  } else if (isUpset) {
    winScore += 45;
    tag = `Statement Upset${upsetSeedProof}`;
  } else if (isFlawless) {
    winScore += 42;
    tag = "Flawless Victory";
  } else if (isClinical) {
    winScore += 36;
    tag = "Clinical Victory";
  } else if (dur <= 24 * 60) {
    winScore += 28;
    tag = "Sub-24 Speedrun";
  } else if (dur >= 38 * 60) {
    winScore += 24;
    tag = "Late-Game Marathon";
  }

  let otherHighlight: ScoredTeamWinCandidate["otherHighlight"] = null;
  const baseDetail = {
    opponentTeam,
    opponentTeamLogoUrl,
    seriesKey,
    roundLabel,
    gameNumber,
    seriesGameCount,
    champions,
  };

  if (isChampionTeam && isFinals && isClincherGame) {
    otherHighlight = {
      priority: 1,
      detail: {
        ...baseDetail,
        title: "Championship Clincher",
        metricText: `${myK}-${oppK} win (${durText})`,
        kind: "clincher",
      },
    };
  } else if (isRunnerUpTeam && isSemis && isClincherGame) {
    otherHighlight = {
      priority: 1,
      detail: {
        ...baseDetail,
        title: "Finals Clincher",
        metricText: `${myK}-${oppK} win (${durText})`,
        kind: "clincher",
      },
    };
  } else if (isComeback && goldDiff15 !== null) {
    otherHighlight = {
      priority: 2,
      detail: {
        ...baseDetail,
        title: isMassiveComeback ? "Massive Comeback" : "Comeback Victory",
        metricText: `Overcame -${(Math.abs(goldDiff15) / 1000).toFixed(1)}k @ 15m`,
        kind: "comeback",
      },
    };
  } else if (isSeriesDecider) {
    otherHighlight = {
      priority: 3,
      detail: {
        ...baseDetail,
        title: "Clutch Series Decider",
        metricText: `${myK}-${oppK} win (${durText})`,
        kind: "decider",
      },
    };
  } else if (isUpset) {
    otherHighlight = {
      priority: 4,
      detail: {
        ...baseDetail,
        title: "Statement Upset",
        metricText:
          mySeed !== null && oppSeed !== null
            ? `${myK}-${oppK} win (#${mySeed} vs. #${oppSeed} Seed)`
            : oppSeed !== null
            ? `${myK}-${oppK} win (vs. #${oppSeed} Seed)`
            : `${myK}-${oppK} win`,
        kind: "upset",
      },
    };
  } else if (isFlawless) {
    otherHighlight = {
      priority: 5,
      detail: {
        ...baseDetail,
        title: "Flawless Victory",
        metricText: `${myK}-0 shutout`,
        kind: "clinical",
      },
    };
  } else if (isClinical) {
    otherHighlight = {
      priority: 5,
      detail: {
        ...baseDetail,
        title: "Clinical Victory",
        metricText: `${myK}-${oppK} win (${durText})`,
        kind: "clinical",
      },
    };
  } else if (dur <= 24 * 60) {
    otherHighlight = {
      priority: 6,
      detail: {
        ...baseDetail,
        title: "Sub-24 Speedrun",
        metricText: `${durText} win`,
        kind: "quick",
      },
    };
  } else if (dur >= 38 * 60) {
    otherHighlight = {
      priority: 7,
      detail: {
        ...baseDetail,
        title: "Late-Game Marathon",
        metricText: `${durText} thriller`,
        kind: "marathon",
      },
    };
  }

  return {
    score: winScore,
    sig: {
      seriesKey,
      roundLabel,
      gameNumber,
      seriesGameCount,
      opponentTeam,
      opponentTeamLogoUrl,
      champions,
      scoreline: `${myK}-${oppK} Kills`,
      durationText: durText,
      tag,
    },
    otherHighlight,
  };
}

export function mergeTeamOtherHighlights(
  signatureGame: TeamRunbackSignatureGame | null,
  divisionRecords: RunbackRecordCalloutDetail[],
  candidates: ScoredTeamWinCandidate[]
): RunbackRecordCalloutDetail[] {
  const gameKey = (seriesKey: string, gameNumber?: number) =>
    `${seriesKey}::${gameNumber ?? 0}`;
  const sigKey = signatureGame
    ? gameKey(signatureGame.seriesKey, signatureGame.gameNumber)
    : null;
  const seenKeys = new Set<string>();
  const result: RunbackRecordCalloutDetail[] = [];

  for (const rec of divisionRecords) {
    const k = gameKey(rec.seriesKey, rec.gameNumber);
    if (sigKey && k === sigKey) continue;
    if (seenKeys.has(k)) continue;
    seenKeys.add(k);
    result.push(rec);
  }

  const maxTotal = Math.max(2, result.length);
  const teamExtras = candidates
    .filter((c) => c.otherHighlight !== null)
    .sort(
      (a, b) =>
        a.otherHighlight!.priority - b.otherHighlight!.priority ||
        b.score - a.score
    );

  for (const cand of teamExtras) {
    if (result.length >= maxTotal) break;
    const detail = cand.otherHighlight!.detail;
    const k = gameKey(detail.seriesKey, detail.gameNumber);
    if (sigKey && k === sigKey) continue;
    if (seenKeys.has(k)) continue;
    seenKeys.add(k);
    result.push(detail);
  }

  return result;
}

export function pickPlayerHighlights(
  p: AggregatedPlayerStats,
  seriesMetaByGameId: Map<
    string,
    {
      seriesKey: string;
      roundLabel: string;
      blueTeam: string;
      redTeam: string;
      gameNumber?: number;
      seriesGameCount?: number;
    }
  >,
  teamLogoByName: Map<string, string | null>
): {
  bestGame: RunbackBestGame | null;
  otherHighlights: RunbackRecordCalloutDetail[];
} {
  if (p.matches.length === 0) return { bestGame: null, otherHighlights: [] };
  const isSupport = p.role === "support";
  const isJungle = p.role === "jungle";

  const scored: { match: CompactRiotMatch; score: number }[] = [];
  for (const m of p.matches) {
    const mins = Math.max(1, m.gameDuration / 60);
    const kp = m.teamKills > 0 ? ((m.kills + m.assists) / m.teamKills) * 100 : 0;
    const dmgShare =
      m.teamDamage > 0 ? (m.totalDamageDealtToChampions / m.teamDamage) * 100 : 0;
    const visPerMin = m.visionScore / mins;
    const gd15 = typeof m.goldDiff15 === "number" ? m.goldDiff15 : 0;

    let score = m.win ? 18 : 0;
    score += isSupport
      ? m.kills * 2.2 + m.assists * 2.4 - m.deaths * 2.0 + visPerMin * 4.5 + kp * 0.2
      : m.kills * 3.1 +
        m.assists * 1.6 -
        m.deaths * 2.2 +
        dmgShare * 0.45 +
        kp * 0.15 +
        (isJungle ? visPerMin * 2.0 : 0);
    if (gd15 > 0) score += Math.min(12, gd15 / 350);
    if (typeof m.soloKills === "number") score += m.soloKills * 3.5;
    if (typeof m.objectivesStolen === "number" && m.win)
      score += m.objectivesStolen * 8;
    if (typeof m.pentaKills === "number") score += m.pentaKills * 28;
    if (typeof m.quadraKills === "number") score += m.quadraKills * 14;
    if (typeof m.tripleKills === "number") score += m.tripleKills * 6;

    scored.push({ match: m, score });
  }

  scored.sort((a, b) => b.score - a.score);

  const evaluateMatch = (m: CompactRiotMatch) => {
    const rawGameId = m.matchId.replace(/^SCDL_/i, "");
    const sMeta = seriesMetaByGameId.get(rawGameId);
    const myTeamLower = (m.teamName ?? p.teamName).toLowerCase();
    const opponentTeam = sMeta
      ? sMeta.blueTeam.toLowerCase() === myTeamLower
        ? sMeta.redTeam
        : sMeta.blueTeam
      : "Opponent";
    const roundLabel =
      sMeta?.roundLabel ||
      (m.matchLabel?.split("_")[0].replace(/([a-zA-Z])(\d)/g, "$1 $2").trim() ??
        "Season");
    const seriesKey = sMeta?.seriesKey || m.matchLabel || rawGameId;
    const oppLogo = teamLogoByName.get(opponentTeam.trim().toLowerCase()) ?? null;
    const champ = formatChampionDisplayName(m.championName);

    const kp =
      m.teamKills > 0 ? Math.round(((m.kills + m.assists) / m.teamKills) * 100) : 0;
    const dmgShare =
      m.teamDamage > 0
        ? Math.round((m.totalDamageDealtToChampions / m.teamDamage) * 100)
        : 0;
    const gd15 = typeof m.goldDiff15 === "number" ? m.goldDiff15 : 0;
    const kda =
      m.deaths > 0 ? (m.kills + m.assists) / m.deaths : m.kills + m.assists;
    const takedowns = m.kills + m.assists;
    const kdaLine = `${m.kills}/${m.deaths}/${m.assists} (${m.win ? "W" : "L"}) on ${champ}`;

    let highlightLabel = "High Impact";
    let otherTitle = "High Impact";
    let otherMetric = `${kdaLine} \u2022 ${kda.toFixed(1)} KDA`;
    let otherKind: RunbackHighlightKind = "standout";

    if ((m.pentaKills ?? 0) > 0) {
      highlightLabel = "Pentakill Pop-Off";
      otherTitle = "Pentakill Pop-Off";
      otherMetric = kdaLine;
      otherKind = "pentakill";
    } else if ((m.quadraKills ?? 0) > 0) {
      const q = m.quadraKills ?? 1;
      const qLabel = `${q} ${q === 1 ? "Quadra" : "Quadras"}`;
      highlightLabel = `Multi-Kill Masterclass (${qLabel})`;
      otherTitle = "Multi-Kill Masterclass";
      otherMetric = `${qLabel} \u2022 ${kdaLine}`;
      otherKind = "multikill";
    } else if ((m.tripleKills ?? 0) >= 1 && kda >= 2.5) {
      const t = m.tripleKills ?? 1;
      const tLabel = `${t} ${t === 1 ? "Triple" : "Triples"}`;
      highlightLabel = `Multi-Kill Masterclass (${tLabel})`;
      otherTitle = "Multi-Kill Masterclass";
      otherMetric = `${tLabel} \u2022 ${kdaLine}`;
      otherKind = "multikill";
    } else if (m.deaths === 0) {
      highlightLabel = "Deathless Run";
      otherTitle = "Deathless Run";
      otherMetric = kdaLine;
      otherKind = "deathless";
    } else if ((m.soloKills ?? 0) >= 3) {
      highlightLabel = `1v1 Clinic (${m.soloKills} Solos)`;
      otherTitle = "1v1 Clinic";
      otherMetric = `${m.soloKills} Solos \u2022 ${kdaLine}`;
      otherKind = "solokills";
    } else if ((m.objectivesStolen ?? 0) >= 1 && m.win) {
      highlightLabel = "Clutch Steal";
      otherTitle = "Clutch Steal";
      otherMetric = kdaLine;
      otherKind = "steal";
    } else if (isSupport && m.assists >= 15 && m.deaths <= 3) {
      highlightLabel = `Superhero Sidekick (${m.assists} Ast)`;
      otherTitle = "Superhero Sidekick";
      otherMetric = `${m.assists} Assists \u2022 ${kdaLine}`;
      otherKind = "playmaking";
    } else if (!isSupport && dmgShare >= 35) {
      highlightLabel = `Damage Carry (${dmgShare}% Dmg)`;
      otherTitle = "Damage Carry";
      otherMetric = `${dmgShare}% Team Dmg \u2022 ${kdaLine}`;
      otherKind = "damage";
    } else if (kp >= 85 && takedowns >= 12 && m.deaths <= 3) {
      highlightLabel = `Everywhere on the Map (${kp}% KP)`;
      otherTitle = "Everywhere on the Map";
      otherMetric = `${kp}% KP \u2022 ${kdaLine}`;
      otherKind = "kp";
    } else if (gd15 >= 2200 && m.win) {
      highlightLabel = `Lane Kingdom (+${(gd15 / 1000).toFixed(1)}k @15)`;
      otherTitle = "Lane Kingdom";
      otherMetric = `+${(gd15 / 1000).toFixed(1)}k @ 15m \u2022 ${kdaLine}`;
      otherKind = "laning";
    }

    const hasMultikillOrLandmark =
      (m.pentaKills ?? 0) > 0 ||
      (m.quadraKills ?? 0) > 0 ||
      (m.soloKills ?? 0) >= 3 ||
      ((m.tripleKills ?? 0) >= 1 && kda >= 2.5) ||
      ((m.objectivesStolen ?? 0) >= 1 && m.win && kda >= 2.0);

    const isPopOffWorthy =
      (hasMultikillOrLandmark && kda >= 1.5) ||
      (m.win &&
        m.deaths <= 5 &&
        ((m.deaths === 0 && takedowns >= 8) ||
          (takedowns >= 10 && kda >= 4.5) ||
          (!isSupport && m.kills >= 8 && kda >= 3.5) ||
          (isSupport && m.assists >= 15 && m.deaths <= 3 && kda >= 4.0) ||
          (gd15 >= 2500 && m.deaths <= 4 && kda >= 3.0))) ||
      (!m.win &&
        m.deaths <= 4 &&
        kda >= 5.0 &&
        takedowns >= 12 &&
        (m.kills >= 8 || kp >= 85));

    const bestGame: RunbackBestGame = {
      matchId: m.matchId,
      seriesKey,
      champion: champ,
      kills: m.kills,
      deaths: m.deaths,
      assists: m.assists,
      win: m.win,
      roundLabel,
      gameNumber: sMeta?.gameNumber,
      seriesGameCount: sMeta?.seriesGameCount,
      opponentTeam,
      opponentTeamLogoUrl: oppLogo,
      highlightLabel,
      isPopOffWorthy,
    };

    const otherDetail: RunbackRecordCalloutDetail = {
      title: otherTitle,
      metricText: otherMetric,
      opponentTeam,
      opponentTeamLogoUrl: oppLogo,
      seriesKey,
      roundLabel,
      gameNumber: sMeta?.gameNumber,
      seriesGameCount: sMeta?.seriesGameCount,
      champions: [champ],
      kind: otherKind,
    };

    return { bestGame, otherDetail, isPopOffWorthy };
  };

  const primaryEval = evaluateMatch(scored[0].match);
  const otherHighlights: RunbackRecordCalloutDetail[] = [];
  const seenMatchIds = new Set<string>([scored[0].match.matchId]);

  for (let i = 1; i < scored.length && otherHighlights.length < 2; i++) {
    const m = scored[i].match;
    if (seenMatchIds.has(m.matchId)) continue;
    const ev = evaluateMatch(m);
    if (!ev.isPopOffWorthy) continue;
    seenMatchIds.add(m.matchId);
    otherHighlights.push(ev.otherDetail);
  }

  return { bestGame: primaryEval.bestGame, otherHighlights };
}

// ─── Main Entry Point ───────────────────────────────────────────────────────

export function doesSubQualifyForRunback(params: {
  regGames: number;
  poGames: number;
  maxPlayoffSeriesGames: number;
  divisionMedianRegGames: number;
}): boolean {
  const totalGames = params.regGames + params.poGames;
  if (totalGames <= 0) return false;
  const regFloor = Math.max(4, Math.ceil(params.divisionMedianRegGames * 0.6));
  const combinedFloor = Math.max(
    5,
    Math.ceil(params.divisionMedianRegGames * 0.6)
  );
  return (
    params.regGames >= regFloor ||
    params.maxPlayoffSeriesGames >= 3 ||
    params.poGames >= 4 ||
    totalGames >= combinedFloor
  );
}

function slugifyRunbackToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function buildSubRunbackUrlKey(params: {
  displayName: string;
  divisionSlug?: string | null;
  role: string;
  includeDivision: boolean;
  usedKeys: Set<string>;
  riotId?: string;
}): string {
  const nameSlug = slugifyRunbackToken(params.displayName) || "player";
  const divPart =
    params.includeDivision && params.divisionSlug
      ? slugifyRunbackToken(params.divisionSlug).replace(/-division$/, "")
      : "";
  const roleSlug = slugifyRunbackToken(params.role) || "fill";
  const base = divPart
    ? `sub-${nameSlug}-${divPart}-${roleSlug}`
    : `sub-${nameSlug}-${roleSlug}`;
  if (!params.usedKeys.has(base)) {
    params.usedKeys.add(base);
    return base;
  }
  const tagPart = params.riotId?.includes("#")
    ? slugifyRunbackToken(params.riotId.split("#")[1] ?? "")
    : "";
  if (tagPart) {
    const withTag = `${base}-${tagPart}`;
    if (!params.usedKeys.has(withTag)) {
      params.usedKeys.add(withTag);
      return withTag;
    }
  }
  let n = 2;
  while (params.usedKeys.has(`${base}-${n}`)) n += 1;
  const unique = `${base}-${n}`;
  params.usedKeys.add(unique);
  return unique;
}

export function buildSeasonRunback(
  ctx: LoadedStatsContext,
  sheetSummary: SheetSyncSummary | null,
  allSeries: ScdlSeriesDetail[],
  soloChampsByKey?: Record<
    string,
    { name: string; teamPosition: string; games: number; wins: number }[]
  >,
  subMasteryByKey?: Record<string, ChampionMasteryEntry[]>
): SeasonRunbackBundle {
  const emptyBundle: SeasonRunbackBundle = {
    divisions: [],
    allPlayers: [],
    allIneligiblePlayers: [],
    allTeams: [],
    isSeasonLikelyComplete: false,
    completionReason: null,
  };
  if (!sheetSummary || sheetSummary.matchCount === 0) return emptyBundle;

  const seasonStructure: SeasonStructure = ctx.seasonStructure ?? "regular_playoffs";
  const leagueName = ctx.leagueName || "Rankr";
  const leagueLogoUrl = ctx.leagueLogoUrl ?? null;
  const seasonName = ctx.seasonName || "Season";
  const seasonSlug = ctx.seasonSlug ?? null;

  const teamLogoByName = new Map<string, string | null>();
  for (const t of ctx.teams) {
    if (t.teamName) {
      teamLogoByName.set(t.teamName.trim().toLowerCase(), t.logoUrl ?? null);
    }
  }
  for (const t of sheetSummary.teams) {
    if (t.teamName && !teamLogoByName.has(t.teamName.trim().toLowerCase())) {
      teamLogoByName.set(t.teamName.trim().toLowerCase(), t.logoUrl ?? null);
    }
  }

  const CLOCKWISE_ROLES = ["top", "mid", "support", "bot", "jungle"] as const;
  const orderChampsClockwise = (
    players: { role?: string | null; champion?: string | null }[]
  ): string[] => {
    const remaining = players.filter((p) => Boolean(p.champion));
    const ordered: string[] = [];
    for (const roleKey of CLOCKWISE_ROLES) {
      const idx = remaining.findIndex(
        (p) => (p.role ?? "").toLowerCase() === roleKey
      );
      if (idx !== -1) {
        const picked = remaining.splice(idx, 1)[0];
        if (picked.champion) ordered.push(formatChampionDisplayName(picked.champion));
      }
    }
    for (const leftover of remaining) {
      if (ordered.length < 5 && leftover.champion) {
        ordered.push(formatChampionDisplayName(leftover.champion));
      }
    }
    return ordered.slice(0, 5);
  };

  // Map gameId -> series metadata for opponent names, round labels, draft bans, and per-side champions
  const seriesMetaByGameId = new Map<
    string,
    {
      seriesKey: string;
      roundLabel: string;
      blueTeam: string;
      redTeam: string;
      gameDuration: number;
      blueKills: number;
      redKills: number;
      blueDragons: number;
      redDragons: number;
      blueBarons: number;
      redBarons: number;
      winnerTeam: string;
      blueBans: string[];
      redBans: string[];
      blueChamps: string[];
      redChamps: string[];
      clincherTeamLower: string | null;
      gameNumber: number;
      seriesGameCount: number;
    }
  >();
  for (const s of allSeries) {
    const orderedGames = [...s.games].sort((a, b) => {
      const nA = Number(a.gameId);
      const nB = Number(b.gameId);
      if (Number.isFinite(nA) && Number.isFinite(nB) && nA > 0 && nB > 0) {
        return nA - nB;
      }
      return 0;
    });
    const clincherGame = orderedGames[orderedGames.length - 1] ?? null;
    const clincherWinnerLower =
      clincherGame?.winnerTeam?.trim().toLowerCase() || null;

    for (let gIdx = 0; gIdx < orderedGames.length; gIdx++) {
      const g = orderedGames[gIdx];
      const bluePlayers = (g.players ?? []).filter((p) => p.side === "Blue");
      const redPlayers = (g.players ?? []).filter((p) => p.side === "Red");
      seriesMetaByGameId.set(g.gameId, {
        seriesKey: s.seriesKey,
        roundLabel: g.roundLabel || s.roundLabel || "Season",
        blueTeam: g.blueTeam,
        redTeam: g.redTeam,
        gameDuration: g.gameDuration,
        blueKills: g.blueKills,
        redKills: g.redKills,
        blueDragons: g.blueDragons,
        redDragons: g.redDragons,
        blueBarons: g.blueBarons,
        redBarons: g.redBarons,
        winnerTeam: g.winnerTeam,
        blueBans: g.draft?.blueBans ?? [],
        redBans: g.draft?.redBans ?? [],
        blueChamps: orderChampsClockwise(bluePlayers),
        redChamps: orderChampsClockwise(redPlayers),
        clincherTeamLower:
          clincherGame && g.gameId === clincherGame.gameId
            ? clincherWinnerLower
            : null,
        gameNumber: gIdx + 1,
        seriesGameCount: orderedGames.length,
      });
    }
  }

  // Rostered players only (subs excluded by default — matching default /stats toggle off)
  const allRosterPlayers: AggregatedPlayerStats[] = sheetSummary.players;

  // Include team-assigned subs strictly for 5-player team match aggregation & division game totals
  const allTeamParticipantPlayers: AggregatedPlayerStats[] = [
    ...sheetSummary.players,
    ...(sheetSummary.subPlayers ?? []).filter((s) => s.teamId && s.divisionId),
  ];

  // League-wide regular & playoff rostered pools for exact default /stats parity
  const allRegularRoster = filterPlayersByStage(
    allRosterPlayers,
    "regular"
  ).filter((p) => p.games > 0);
  const allPlayoffRoster = filterPlayersByStage(
    allRosterPlayers,
    "playoffs"
  ).filter((p) => p.games > 0);

  // Track season completion signal
  let maxRegularRound = 0;
  for (const p of allTeamParticipantPlayers) {
    for (const m of p.matches) {
      if (!isMatchPlayoff(m)) {
        const rn = extractRoundNumber(m.matchLabel);
        if (rn !== null && rn > maxRegularRound) maxRegularRound = rn;
      }
    }
  }
  const divisionsWithFinalsWinner = new Set<string>();

  const divisionBundles: DivisionRunbackBundle[] = [];
  const usedSubUrlKeys = new Set<string>();
  const activeDivisionCount = ctx.divisions.filter(
    (d) =>
      sheetSummary.teams.some((t) => t.divisionId === d.id) ||
      allRosterPlayers.some((p) => p.divisionId === d.id)
  ).length;
  const scopeNoun = activeDivisionCount > 1 ? "division" : "league";
  const gamesWord = (n: number) => `${n} ${n === 1 ? "game" : "games"}`;
  const gamesWordTitle = (n: number) => `${n} ${n === 1 ? "Game" : "Games"}`;

  for (const div of ctx.divisions) {
    const divTeamsRaw = sheetSummary.teams.filter((t) => t.divisionId === div.id);
    const divPlayersRaw = allRosterPlayers.filter((p) => p.divisionId === div.id);
    const divTeamParticipantsRaw = allTeamParticipantPlayers.filter(
      (p) => p.divisionId === div.id
    );
    if (divTeamsRaw.length === 0 && divPlayersRaw.length === 0) continue;

    // 1. Determine Top-2 Editions (Champion Gold & Runner-Up Silver)
    const divPlayoffSeries: PlayoffSeriesMatchup[] = (
      sheetSummary.playoffSeries ?? []
    ).filter((ps) => ps.divisionId === div.id);

    let championTeamId: string | null = null;
    let runnerUpTeamId: string | null = null;
    const isRegularOnly = seasonStructure === "regular_only";

    if (isRegularOnly) {
      const sorted = sortTeamsForStandings(divTeamsRaw, div.id);
      championTeamId = sorted[0]?.teamId ?? null;
      runnerUpTeamId = sorted[1]?.teamId ?? null;
    } else {
      const finalsSeries =
        divPlayoffSeries.find(
          (ps) =>
            (ps.roundOrder === 5 ||
              (/\bfinal/i.test(ps.roundLabel) && !/semi/i.test(ps.roundLabel))) &&
            Boolean(ps.winnerTeamName)
        ) ?? null;
      if (finalsSeries && finalsSeries.winnerTeamName) {
        const winLower = finalsSeries.winnerTeamName.toLowerCase();
        const isTeamAWinner =
          finalsSeries.teamAName.toLowerCase() === winLower;
        championTeamId = isTeamAWinner
          ? finalsSeries.teamAId
          : finalsSeries.teamBId;
        runnerUpTeamId = isTeamAWinner
          ? finalsSeries.teamBId
          : finalsSeries.teamAId;
        divisionsWithFinalsWinner.add(div.id);
      }
    }

    const getTeamEdition = (teamId: string | null): {
      edition: RunbackEdition;
      playerLabel: string;
      teamLabel: string;
    } => {
      if (teamId && teamId === championTeamId) {
        return {
          edition: "champion",
          playerLabel: isRegularOnly ? "1ST PLACE" : "CHAMPION",
          teamLabel: isRegularOnly ? "1ST PLACE" : "CHAMPION",
        };
      }
      if (teamId && teamId === runnerUpTeamId) {
        return {
          edition: "runner_up",
          playerLabel: isRegularOnly ? "2ND PLACE" : "FINALIST",
          teamLabel: isRegularOnly ? "2ND PLACE" : "FINALIST",
        };
      }
      return {
        edition: "standard",
        playerLabel: "RUNBACK",
        teamLabel: "TEAM RUNBACK",
      };
    };

    // 2. Compute per-team applicable rounds & unique matches (regular vs regular+playoffs)
    const teamMatchesById = new Map<string, CompactRiotMatch[]>();
    const teamHasPlayoffs = new Map<string, boolean>();
    const teamApplicableRoundsById = new Map<string, Set<string>>();

    for (const p of divTeamParticipantsRaw) {
      if (!p.teamId) continue;
      const list = teamMatchesById.get(p.teamId) ?? [];
      for (const m of p.matches) {
        list.push(m);
        if (isMatchPlayoff(m)) teamHasPlayoffs.set(p.teamId, true);
      }
      teamMatchesById.set(p.teamId, list);
    }

    for (const t of divTeamsRaw) {
      const hasPO = Boolean(teamHasPlayoffs.get(t.teamId));
      const allTeamMatches = teamMatchesById.get(t.teamId) ?? [];
      const rounds = new Set<string>();
      for (const m of allTeamMatches) {
        if (!hasPO && isMatchPlayoff(m)) continue;
        rounds.add(canonicalRoundKey(m.matchLabel, m.matchId));
      }
      teamApplicableRoundsById.set(t.teamId, rounds);
    }

    // 3. Evaluate Player Qualification (>= 50% applicable rounds & games >= 2)
    interface WorkingPlayer {
      base: AggregatedPlayerStats;
      applicable: AggregatedPlayerStats;
      regularOnly: AggregatedPlayerStats;
      playoffOnly: AggregatedPlayerStats;
      scope: "regular_only" | "regular_and_playoffs";
      playedRounds: number;
      totalApplicableRounds: number;
      qualified: boolean;
    }

    const workingPlayers: WorkingPlayer[] = [];
    for (const p of divPlayersRaw) {
      const hasPO = Boolean(p.teamId && teamHasPlayoffs.get(p.teamId));
      const scope: "regular_only" | "regular_and_playoffs" = hasPO
        ? "regular_and_playoffs"
        : "regular_only";
      const applicableMatches = hasPO
        ? p.matches
        : p.matches.filter((m) => !isMatchPlayoff(m));
      const regularMatches = p.matches.filter((m) => !isMatchPlayoff(m));
      const playoffMatches = p.matches.filter((m) => isMatchPlayoff(m));

      const playedRoundSet = new Set(
        applicableMatches.map((m) => canonicalRoundKey(m.matchLabel, m.matchId))
      );
      const totalApplicableRounds =
        (p.teamId ? teamApplicableRoundsById.get(p.teamId)?.size : 0) ?? 0;
      const playedRounds = playedRoundSet.size;
      const qualified =
        totalApplicableRounds > 0 &&
        playedRounds / totalApplicableRounds >= 0.5 &&
        applicableMatches.length >= 2;

      // Skip subs who did not qualify (only keep rostered players in ineligiblePlayers)
      if (!qualified && p.isSub) continue;

      workingPlayers.push({
        base: p,
        applicable: rebuildPlayerWithMatches(p, applicableMatches),
        regularOnly: rebuildPlayerWithMatches(p, regularMatches),
        playoffOnly: rebuildPlayerWithMatches(p, playoffMatches),
        scope,
        playedRounds,
        totalApplicableRounds,
        qualified,
      });
    }

    const qualifiedWorking = workingPlayers.filter((w) => w.qualified);
    const ineligibleWorking = workingPlayers.filter((w) => !w.qualified);

    // 4. Compute Fair Ratings matching default /stats (subs off) exactly
    const qualifiedApplicable = qualifiedWorking.map((w) => w.applicable);
    const divRegularRoster = allRegularRoster.filter(
      (p) => p.divisionId === div.id
    );
    const divPlayoffRoster = allPlayoffRoster.filter(
      (p) => p.divisionId === div.id
    );

    const frozenReg = applyFrozenRatings(
      divRegularRoster,
      sheetSummary.frozenRatings,
      div.id,
      "regular",
      false
    );
    const frozenPo = applyFrozenRatings(
      divPlayoffRoster,
      sheetSummary.frozenRatings,
      div.id,
      "playoffs",
      false
    );

    const regRatedRoster =
      frozenReg ??
      computeRoleNormalizedRatings(divRegularRoster, {
        anchorPool: allRegularRoster,
        anchorMeanWeight: 0.25,
        anchorSdWeight: 0.35,
        isEliminationOrShortBucket: seasonStructure === "bracket_only",
      });

    const poRatedRoster =
      frozenPo ??
      computeRoleNormalizedRatings(divPlayoffRoster, {
        anchorPool: divRegularRoster,
        anchorMeanWeight: 0.6,
        anchorSdWeight: 0.6,
        isEliminationOrShortBucket: true,
      });

    const regByKey = new Map<string, AggregatedPlayerStats>(
      regRatedRoster.map((p) => [p.playerKey, p])
    );
    const poByKey = new Map<string, AggregatedPlayerStats>(
      poRatedRoster.map((p) => [p.playerKey, p])
    );

    const liveCombinedRated = computeRoleNormalizedRatings(qualifiedApplicable, {
      anchorPool: allRegularRoster,
      anchorMeanWeight: 0.25,
      anchorSdWeight: 0.35,
      isEliminationOrShortBucket: seasonStructure === "bracket_only",
    });
    const liveCombinedByKey = new Map(
      liveCombinedRated.map((p) => [p.playerKey, p])
    );

    const combinedRated = qualifiedApplicable.map((basePlayer) => {
      const rEntry = regByKey.get(basePlayer.playerKey);
      const pEntry = poByKey.get(basePlayer.playerKey);
      const rGames = rEntry?.games ?? 0;
      const pGames = pEntry?.games ?? 0;
      const totalStageGames = rGames + pGames;
      if (totalStageGames > 0 && (rEntry || pEntry)) {
        const weightedRating =
          ((rEntry ? rEntry.leagueRating * rGames : 0) +
            (pEntry ? pEntry.leagueRating * pGames : 0)) /
          totalStageGames;
        return {
          ...basePlayer,
          leagueRating: Number(weightedRating.toFixed(1)),
        };
      }
      return liveCombinedByKey.get(basePlayer.playerKey) ?? basePlayer;
    });
    const combinedByKey = new Map(combinedRated.map((p) => [p.playerKey, p]));

    // Exact /stats leaderboard comparator (Rating -> Games -> KDA -> Name)
    const sortByRatingDesc = (
      a: AggregatedPlayerStats,
      b: AggregatedPlayerStats
    ) =>
      b.leagueRating - a.leagueRating ||
      b.games - a.games ||
      b.kda - a.kda ||
      a.displayName.localeCompare(b.displayName);

    // Identify Regular Season MVP & All-Pro, Playoffs MVP & All-Pro directly from default /stats pools (rostered, games >= 2)
    const regEligibleForAwards = regRatedRoster.filter((p) => p.games >= 2);
    const regAwardPool =
      regEligibleForAwards.length >= 5 ? regEligibleForAwards : regRatedRoster;
    const poAwardPool = poRatedRoster.filter((p) => p.games >= 2);

    const regMvpKey =
      [...regAwardPool].sort(sortByRatingDesc)[0]?.playerKey ?? null;
    const poMvpKey =
      poAwardPool.length >= 5
        ? [...poAwardPool].sort(sortByRatingDesc)[0]?.playerKey ?? null
        : null;

    const regAllProByRole = new Map<string, string>();
    const poAllProByRole = new Map<string, string>();
    for (const roleDef of LEAGUE_ROLES) {
      const topReg = regAwardPool
        .filter((p) => p.role === roleDef.key)
        .sort(sortByRatingDesc)[0];
      if (topReg) regAllProByRole.set(roleDef.key, topReg.playerKey);

      if (poAwardPool.length >= 5) {
        const topPo = poAwardPool
          .filter((p) => p.role === roleDef.key)
          .sort(sortByRatingDesc)[0];
        if (topPo) poAllProByRole.set(roleDef.key, topPo.playerKey);
      }
    }

    // Role rank maps directly aligned with default /stats role leaderboards & All-Pro pools (rostered only, no subs)
    const roleRankMap = new Map<string, { rank: number; total: number }>();
    const regRoleRankMap = new Map<
      string,
      { rank: number; total: number; rating: number }
    >();
    const poRoleRankMap = new Map<
      string,
      { rank: number; total: number; rating: number }
    >();
    for (const roleDef of LEAGUE_ROLES) {
      const list = combinedRated
        .filter((p) => p.role === roleDef.key)
        .sort(sortByRatingDesc);
      list.forEach((p, idx) => {
        roleRankMap.set(p.playerKey, { rank: idx + 1, total: list.length });
      });

      const regList = regAwardPool
        .filter((p) => p.role === roleDef.key)
        .sort(sortByRatingDesc);
      regList.forEach((p, idx) => {
        regRoleRankMap.set(p.playerKey, {
          rank: idx + 1,
          total: regList.length,
          rating: p.leagueRating,
        });
      });

      const poList = poAwardPool
        .filter((p) => p.role === roleDef.key)
        .sort(sortByRatingDesc);
      poList.forEach((p, idx) => {
        poRoleRankMap.set(p.playerKey, {
          rank: idx + 1,
          total: poList.length,
          rating: p.leagueRating,
        });
      });
    }

    // 5. Compute Target Bans per player from enemy bans in allSeries
    const targetBanMap = new Map<
      string,
      { total: number; byChamp: Map<string, number> }
    >();
    const soloByKey = new Map(ctx.players.map((p) => [p.playerKey, p]));
    const teamPlayersByTeamId = new Map<string, WorkingPlayer[]>();
    for (const w of qualifiedWorking) {
      if (!w.base.teamId) continue;
      const list = teamPlayersByTeamId.get(w.base.teamId) ?? [];
      list.push(w);
      teamPlayersByTeamId.set(w.base.teamId, list);
    }

    const ROLE_TO_POS: Record<string, string> = {
      top: "TOP",
      jungle: "JUNGLE",
      mid: "MIDDLE",
      bot: "BOTTOM",
      support: "UTILITY",
    };

    for (const [, tPlayers] of teamPlayersByTeamId.entries()) {
      const members: TargetBanTeamMember[] = tPlayers.map((wp) => {
        const solo = soloByKey.get(wp.base.playerKey);
        const rpcList = soloChampsByKey?.[wp.base.playerKey.toLowerCase()];
        const expectedPos = ROLE_TO_POS[wp.base.role.toLowerCase()] ?? "";
        const soloChamps =
          rpcList && rpcList.length > 0
            ? rpcList
                .filter((c) => !expectedPos || c.teamPosition === expectedPos)
                .map((c) => ({ name: c.name, games: c.games }))
            : solo
            ? getRoleFilteredSoloChampions(solo.matches, solo.role)
            : [];
        const gameIds = new Set(
          wp.applicable.matches.map((m) => m.matchId.replace(/^SCDL_/i, ""))
        );
        return {
          playerKey: wp.base.playerKey,
          leagueChamps: wp.applicable.topChampions,
          soloChamps,
          masteryTop4: solo?.masteryTop4 ?? [],
          gameIds,
        };
      });
      const memberByKey = new Map(members.map((m) => [m.playerKey, m]));
      const ownerCache = new Map<string, string | null>();
      const getOwner = (champLower: string): string | null => {
        if (ownerCache.has(champLower)) return ownerCache.get(champLower) ?? null;
        const owner = attributeChampionOwnerForTeam(champLower, members);
        ownerCache.set(champLower, owner);
        return owner;
      };

      const seenGameIds = new Set<string>();
      for (const wp of tPlayers) {
        for (const m of wp.applicable.matches) {
          const gid = m.matchId.replace(/^SCDL_/i, "");
          if (seenGameIds.has(gid)) continue;
          seenGameIds.add(gid);
          const sMeta = seriesMetaByGameId.get(gid);
          if (!sMeta) continue;
          const isBlue = m.teamId === 100;
          const enemyBans = isBlue ? sMeta.redBans : sMeta.blueBans;
          for (const ban of enemyBans) {
            const ownerKey = getOwner(ban.toLowerCase());
            if (!ownerKey) continue;
            if (!memberByKey.get(ownerKey)?.gameIds.has(gid)) continue;
            const entry = targetBanMap.get(ownerKey) ?? {
              total: 0,
              byChamp: new Map<string, number>(),
            };
            entry.total += 1;
            entry.byChamp.set(ban, (entry.byChamp.get(ban) ?? 0) + 1);
            targetBanMap.set(ownerKey, entry);
          }
        }
      }
    }

    // 6. Compute Derived Metrics (regular-season baseline + combined)
    const derivedRegByKey = new Map<string, PlayerDerivedMetrics>();
    const derivedCombByKey = new Map<string, PlayerDerivedMetrics>();
    for (const w of qualifiedWorking) {
      const tb = targetBanMap.get(w.base.playerKey);
      const sortedBanned = tb
        ? [...tb.byChamp.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(([name, count]) => ({ name, count }))
        : [];
      const topBanned = sortedBanned[0] ?? null;
      const tbInfo = tb
        ? {
            total: tb.total,
            topChamp: topBanned,
            topChamps: sortedBanned.slice(0, 2),
          }
        : undefined;
      derivedCombByKey.set(
        w.base.playerKey,
        computeDerivedMetrics(combinedByKey.get(w.base.playerKey) ?? w.applicable, tbInfo)
      );
      derivedRegByKey.set(
        w.base.playerKey,
        computeDerivedMetrics(
          regByKey.get(w.base.playerKey) ?? w.regularOnly,
          tbInfo
        )
      );
    }

    const medianGames =
      qualifiedWorking.length > 0
        ? [...qualifiedWorking]
            .map((w) => w.applicable.games)
            .sort((a, b) => a - b)[Math.floor(qualifiedWorking.length / 2)]
        : 6;

    const regPlayerGamesSorted = qualifiedWorking
      .map((w) => derivedRegByKey.get(w.base.playerKey)?.games ?? 0)
      .filter((g) => g > 0)
      .sort((a, b) => a - b);
    const playerRarefactionK =
      regPlayerGamesSorted.length > 0
        ? Math.max(
            4,
            Math.min(
              10,
              regPlayerGamesSorted[Math.floor(regPlayerGamesSorted.length * 0.25)]
            )
          )
        : 6;

    // Peer baseline helper (regular-season pool for fair apples-to-apples comparisons)
    const getPeerStats = (
      role: string,
      getter: (d: PlayerDerivedMetrics) => number | null
    ): { mean: number; std: number } => {
      const roleVals = qualifiedWorking
        .filter((w) => w.base.role === role)
        .map((w) => getter(derivedRegByKey.get(w.base.playerKey)!))
        .filter((v): v is number => v !== null && Number.isFinite(v));
      if (roleVals.length >= 4) return computeMeanStd(roleVals);
      const allVals = qualifiedWorking
        .map((w) => getter(derivedRegByKey.get(w.base.playerKey)!))
        .filter((v): v is number => v !== null && Number.isFinite(v));
      return computeMeanStd(allVals);
    };

    // Build candidate superlatives for every qualified player
    interface ScoredSuperlative {
      playerKey: string;
      teamId: string | null;
      superlative: RunbackSuperlative;
      score: number;
      exemptRepeat?: boolean;
    }

    const allPlayerCandidates: ScoredSuperlative[] = [];
    const moneyballByPlayerKey = new Map<string, RunbackMoneyballStat>();
    const moneyballCandidatesByPlayerKey = new Map<
      string,
      { label: string; value: string; deltaText: string; z: number }[]
    >();

    for (const w of qualifiedWorking) {
      const pk = w.base.playerKey;
      const role = w.base.role;
      const roleLabel = getRoleMeta(role as LeagueRole).label;
      const comb = derivedCombByKey.get(pk)!;
      const reg = derivedRegByKey.get(pk)!;
      const combRating = combinedByKey.get(pk)?.leagueRating ?? 0;
      const regRating = regByKey.get(pk)?.leagueRating ?? combRating;
      const poRating = poByKey.get(pk)?.leagueRating ?? 0;

      const addCand = (
        id: string,
        title: string,
        proof: string,
        iconKey: string,
        category: string,
        score: number,
        exemptRepeat = false
      ) => {
        allPlayerCandidates.push({
          playerKey: pk,
          teamId: w.base.teamId,
          superlative: { id, title, proof, iconKey, category },
          score,
          exemptRepeat,
        });
      };

      // Tier 1: Landmark Honors
      const isRegMvp = pk === regMvpKey;
      const isPoMvp = pk === poMvpKey;
      if (isRegMvp && isPoMvp) {
        addCand(
          "season_po_mvp",
          "Season & Playoffs MVP",
          `#1 overall rating (${regRating.toFixed(1)} reg / ${poRating.toFixed(1)} PO)`,
          "crown",
          "prestige",
          8.0,
          true
        );
      } else if (isRegMvp) {
        addCand(
          "reg_mvp",
          "Regular Season MVP",
          `#1 overall rating (${regRating.toFixed(1)}) in ${scopeNoun}`,
          "crown",
          "prestige",
          7.2,
          true
        );
      } else if (isPoMvp) {
        addCand(
          "po_mvp",
          "Playoffs MVP",
          `#1 playoffs rating (${poRating.toFixed(1)}) in ${scopeNoun}`,
          "crown",
          "prestige",
          7.2,
          true
        );
      }

      if (comb.pentas >= 1) {
        const proof =
          comb.pentas > 1
            ? `${comb.pentas} Pentakills this season (${comb.pentaChamps.join(", ")})`
            : `Pentakill on ${comb.pentaChamps[0] ?? formatChampionDisplayName(comb.topChampName)} (${comb.pentaRound ?? "Season"})`;
        addCand("pentakill", "Pentakill Secured", proof, "flame", "prestige", 6.8 + comb.pentas, true);
      }

      const isRegAllPro = regAllProByRole.get(role) === pk;
      const isPoAllPro = poAllProByRole.get(role) === pk;
      if (isRegAllPro && isPoAllPro && !(isRegMvp && isPoMvp)) {
        addCand(
          "total_all_pro",
          "Total All-Pro",
          `#1 ${roleLabel} in ${scopeNoun} (${regRating.toFixed(1)} reg / ${poRating.toFixed(1)} PO)`,
          "award",
          "prestige",
          5.8,
          true
        );
      } else {
        if (isRegAllPro && !isRegMvp) {
          addCand(
            "reg_all_pro",
            "Regular Season All-Pro",
            `#1 ${roleLabel} in ${scopeNoun} (${regRating.toFixed(1)} rating)`,
            "award",
            "prestige",
            5.2,
            true
          );
        }
        if (isPoAllPro && !isPoMvp) {
          addCand(
            "po_all_pro",
            "Playoffs All-Pro",
            `#1 playoffs ${roleLabel} in ${scopeNoun} (${poRating.toFixed(1)} rating)`,
            "award",
            "prestige",
            5.0,
            true
          );
        }
      }

      if (comb.steals >= 1) {
        const isMultiSteal = comb.steals >= 2;
        addCand(
          "smite_thief",
          "Smite Thief",
          `${comb.steals} stolen objective${comb.steals === 1 ? "" : "s"}`,
          "zap",
          "objectives",
          isMultiSteal ? 4.4 + comb.steals * 0.8 : 1.5,
          isMultiSteal
        );
      }

      // Helper for apples-to-apples z-score (best of reg vs combined so playoffs never penalize reg dominance)
      const evalMetric = (
        getter: (d: PlayerDerivedMetrics) => number | null,
        invert = false
      ) => {
        const { mean, std } = getPeerStats(role, getter);
        const vReg = getter(reg);
        const vComb = getter(comb);
        const zReg = vReg !== null ? zScore(vReg, mean, std, invert) : -99;
        const zComb = vComb !== null ? zScore(vComb, mean, std, invert) : -99;
        const useComb = zComb >= zReg;
        const val = useComb ? vComb : vReg;
        const z = Math.max(zReg, zComb);
        return { val, z, mean, std };
      };

      const moneyballCandidates: { label: string; value: string; deltaText: string; z: number }[] = [];

      // Multikill Machine
      const mk = evalMetric((d) => d.multikillsPerGame);
      if (comb.quadras > 0 || comb.triples >= 2) {
        const mkScore = Math.max(
          mk.val !== null ? mk.z : 0,
          1.3 + comb.quadras * 0.6 + comb.triples * 0.25
        );
        addCand(
          "multikill",
          "Multikill Machine",
          formatMultikillCounts(comb.quadras, comb.triples),
          "swords",
          "carry",
          mkScore
        );
      }

      // Damage Dealer
      const dmg = evalMetric((d) => d.dpm);
      if (role !== "support" && dmg.z > 0.45 && dmg.val !== null) {
        addCand(
          "damage_dealer",
          "Damage Dealer",
          `${Math.round(comb.dpm)} DPM • ${Math.round(comb.damageSharePct)}% team damage`,
          "flame",
          "carry",
          dmg.z
        );
      }

      // Laning Phase Larry
      const gd = evalMetric((d) => d.avgGoldDiff15);
      if (gd.val !== null && gd.val > 250 && gd.z > 0.45) {
        addCand(
          "laning_larry",
          "Laning Phase Larry",
          `${formatSignedInt(gd.val)} avg GD@15`,
          "trending_up",
          "laning",
          gd.z
        );
        moneyballCandidates.push({
          label: "Avg GD@15",
          value: formatSignedInt(gd.val),
          deltaText: "gold diff @ 15 min",
          z: gd.z,
        });
      }

      // 1v1 Demon
      const sk = evalMetric((d) => d.soloKillsPerGame);
      if (comb.soloKills >= 2 && sk.val !== null && sk.z > 0.45) {
        addCand(
          "solo_demon",
          "1v1 Demon",
          `${comb.soloKills} solo kills (${comb.soloKillsPerGame.toFixed(1)}/game)`,
          "swords",
          "laning",
          sk.z
        );
        moneyballCandidates.push({
          label: "Solo Kills",
          value: `${comb.soloKills}`,
          deltaText: formatDeltaPct(sk.val, sk.mean),
          z: sk.z,
        });
      }

      // Bloodthirsty
      const fb = evalMetric((d) => d.firstBloodPct);
      if (fb.val !== null && fb.val >= 25 && fb.z > 0.45) {
        addCand(
          "bloodthirsty",
          "Bloodthirsty",
          `First blood in ${Math.round(fb.val)}% of games`,
          "droplet",
          "laning",
          fb.z
        );
        moneyballCandidates.push({
          label: "First Blood",
          value: `${Math.round(fb.val)}%`,
          deltaText: formatDeltaPct(fb.val, fb.mean),
          z: fb.z,
        });
      }

      // Farmville, USA
      const csm = evalMetric((d) => d.csPerMin);
      if (role !== "support" && csm.val !== null && csm.z > 0.45) {
        const diff = csm.val - csm.mean;
        const deltaSuffix =
          diff >= 0.1 ? ` (+${diff.toFixed(1)} vs role avg)` : "";
        addCand(
          "farmville",
          "Farmville, USA",
          `${csm.val.toFixed(1)} CS/min${deltaSuffix}`,
          "coins",
          "laning",
          csm.z
        );
      }

      // Demolition Man
      const pl = evalMetric((d) => (d.hasPlatesData ? d.platesPerGame : null));
      if (comb.hasPlatesData && pl.val !== null && pl.val >= 1.5 && pl.z > 0.45) {
        addCand(
          "demolition_man",
          "Demolition Man",
          `${pl.val.toFixed(1)} turret plates/game`,
          "hammer",
          "laning",
          pl.z
        );
        moneyballCandidates.push({
          label: "Plates / Game",
          value: pl.val.toFixed(1),
          deltaText: formatDeltaPct(pl.val, pl.mean),
          z: pl.z,
        });
      }

      // I Can See Everything
      // Roles that value vision in Rankr Rating (support & jungle) keep full priority;
      // laners (top/mid/bot) require a stronger outlier and get dampened so role-core stats win first.
      const isVisionValuedRole = role === "support" || role === "jungle";
      const visionMinZ = isVisionValuedRole ? 0.45 : 1.1;
      const visionScoreMult = isVisionValuedRole ? 1.0 : 0.65;

      const vis = evalMetric((d) => d.visionPerMin);
      if (vis.val !== null && vis.z > visionMinZ) {
        addCand(
          "vision_all",
          "I Can See Everything",
          `${vis.val.toFixed(2)} vision/min (${formatDeltaPct(vis.val, vis.mean)})`,
          "eye",
          "vision",
          vis.z * visionScoreMult
        );
        if (role !== "support") {
          moneyballCandidates.push({
            label: "Vision / Min",
            value: vis.val.toFixed(2),
            deltaText: formatDeltaPct(vis.val, vis.mean),
            z: vis.z * visionScoreMult,
          });
        }
      }

      // Ward Warden
      const cw = evalMetric((d) => (d.hasControlWardsData ? d.controlWardsPerGame : null));
      if (comb.hasControlWardsData && cw.val !== null && cw.val >= 2 && cw.z > visionMinZ) {
        addCand(
          "ward_warden",
          "Ward Warden",
          `${cw.val.toFixed(1)} control wards/game`,
          "eye",
          "vision",
          cw.z * visionScoreMult
        );
        moneyballCandidates.push({
          label: "Control Wards",
          value: `${cw.val.toFixed(1)}/g`,
          deltaText: formatDeltaPct(cw.val, cw.mean),
          z: cw.z * visionScoreMult,
        });
      }

      // Boss Burner
      const obj = evalMetric((d) => d.objectiveDpm);
      if (obj.val !== null && obj.val > 150 && obj.z > 0.45) {
        addCand(
          "boss_burner",
          "Boss Burner",
          `${Math.round(obj.val)} objective DPM`,
          "flame",
          "objectives",
          obj.z
        );
        if (role !== "jungle") {
          moneyballCandidates.push({
            label: "Obj. DPM",
            value: `${Math.round(obj.val)}`,
            deltaText: formatDeltaPct(obj.val, obj.mean),
            z: obj.z,
          });
        }
      }

      // Tower Melter
      const tur = evalMetric((d) => d.turretDpm);
      if (tur.val !== null && tur.val > 80 && tur.z > 0.45) {
        addCand(
          "tower_melter",
          "Tower Melter",
          `${Math.round(tur.val)} turret DPM`,
          "tower",
          "objectives",
          tur.z
        );
        moneyballCandidates.push({
          label: "Turret DPM",
          value: `${Math.round(tur.val)}`,
          deltaText: formatDeltaPct(tur.val, tur.mean),
          z: tur.z,
        });
      }

      // Always There
      const kp = evalMetric((d) => d.kpPct);
      if (kp.val !== null && kp.z > 0.45) {
        addCand("always_there", "Always There", `${Math.round(kp.val)}% kill participation`, "users", "teamfight", kp.z);
      }

      // Setup Artist (assists/min — v2.2 tempo-normalized)
      const ast = evalMetric((d) => d.assistsPerMin);
      if (ast.val !== null && ast.z > 0.45) {
        addCand(
          "setup_artist",
          "Setup Artist",
          `${ast.val.toFixed(2)} assists/min (${comb.assistsPerGame.toFixed(1)}/g)`,
          "sparkles",
          "teamfight",
          ast.z
        );
        moneyballCandidates.push({
          label: "Assists / Min",
          value: ast.val.toFixed(2),
          deltaText: formatDeltaPct(ast.val, ast.mean),
          z: ast.z,
        });
      }

      // Maximum Value (DMG/G — v2.2 damage efficiency)
      const dmgG = evalMetric((d) => d.dmgPerGold);
      if (
        role !== "support" &&
        dmgG.val !== null &&
        dmgG.val >= 1.75 &&
        dmgG.z > 0.5
      ) {
        addCand(
          "maximum_value",
          "Maximum Value",
          `${dmgG.val.toFixed(2)} damage per gold`,
          "flame",
          "damage",
          dmgG.z
        );
        moneyballCandidates.push({
          label: "DMG / Gold",
          value: dmgG.val.toFixed(2),
          deltaText: formatDeltaPct(dmgG.val, dmgG.mean),
          z: dmgG.z,
        });
      }

      // Scaling Monster (Post-15 GD/m — v2.2 mid/late scaling)
      const p15Gd = evalMetric((d) => d.avgPostLaneGdPerMin);
      if (
        role !== "support" &&
        p15Gd.val !== null &&
        p15Gd.val >= 25 &&
        p15Gd.z > 0.5
      ) {
        addCand(
          "scaling_monster",
          "Scaling Monster",
          `+${Math.round(p15Gd.val)} gold diff/min post-15`,
          "trending_up",
          "laning",
          p15Gd.z
        );
        moneyballCandidates.push({
          label: "Post-15 GD/m",
          value: `+${Math.round(p15Gd.val)}`,
          deltaText: "gold diff / min post-15",
          z: p15Gd.z,
        });
      }

      // Crowd Controller
      const cc = evalMetric((d) => (d.hasCcData ? d.ccPerMin : null));
      if (comb.hasCcData && cc.val !== null && cc.z > 0.45) {
        addCand("crowd_controller", "Crowd Controller", `${cc.val.toFixed(1)} CC score/min`, "zap", "teamfight", cc.z);
        moneyballCandidates.push({
          label: "CC / Min",
          value: cc.val.toFixed(1),
          deltaText: formatDeltaPct(cc.val, cc.mean),
          z: cc.z,
        });
      }

      // Brick Wall (mitigated/death — v2.2 survivability-weighted tanking)
      const mit = evalMetric((d) => d.mitigatedPerDeath);
      if (mit.val !== null && mit.val > 2500 && mit.z > 0.45) {
        addCand(
          "brick_wall",
          "Brick Wall",
          `${(mit.val / 1000).toFixed(1)}k dmg mitigated/death`,
          "shield",
          "teamfight",
          mit.z
        );
        moneyballCandidates.push({
          label: "Mitigated / Death",
          value: `${(mit.val / 1000).toFixed(1)}k`,
          deltaText: formatDeltaPct(mit.val, mit.mean),
          z: mit.z,
        });
      }

      // Hard to Kill (low deaths + strong KDA)
      const dth = evalMetric((d) => d.deathsPerGame, true);
      if (dth.val !== null && comb.kda >= 3.2 && dth.z > 0.5) {
        addCand(
          "hard_to_kill",
          "Hard to Kill",
          `${comb.deathsPerGame.toFixed(1)} deaths/game • ${comb.kda.toFixed(1)} KDA`,
          "shield",
          "teamfight",
          dth.z
        );
      }

      // Target Banned (top 1–2 attributed champions as % of games played)
      const topC1 = comb.topBannedChamps[0] ?? null;
      const topC2 = comb.topBannedChamps[1] ?? null;
      const pct1 = topC1
        ? Math.round((topC1.count / Math.max(1, comb.games)) * 100)
        : 0;
      const pct2 = topC2
        ? Math.round((topC2.count / Math.max(1, comb.games)) * 100)
        : 0;
      const showC2 = Boolean(topC2 && topC2.count >= 3 && pct2 >= 50);
      if (topC1 && topC1.count >= 3 && pct1 >= 50) {
        const c1Name = formatChampionDisplayName(topC1.name);
        const proof = showC2 && topC2
          ? `${c1Name} (${pct1}%) & ${formatChampionDisplayName(topC2.name)} (${pct2}%) banned in games played`
          : `${c1Name} banned in ${pct1}% of games (${topC1.count}/${comb.games})`;
        const tbScore = 0.7 + (pct1 / 100) * 0.9 + (showC2 ? (pct2 / 100) * 0.35 : 0);
        addCand(
          "target_banned",
          "Target Banned",
          proof,
          "target",
          "draft",
          tbScore
        );
        moneyballCandidates.push({
          label: "Target Banned",
          value: `${c1Name} ${pct1}%`,
          deltaText: `${topC1.count} of ${gamesWord(comb.games)}`,
          z: tbScore,
        });
      }

      // Champ Ocean (rarefaction-normalized pool depth across game counts)
      const divMetric = evalMetric((d) =>
        computeRarefiedUniqueChamps(d.champCounts, playerRarefactionK)
      );
      if (comb.uniqueChamps >= 3 && divMetric.val !== null && divMetric.z > 0.5) {
        const depthDelta =
          divMetric.val > divMetric.mean
            ? formatDeltaPct(divMetric.val, divMetric.mean).replace(
                "vs role avg",
                "depth vs role avg"
              )
            : `across ${gamesWord(comb.games)}`;
        addCand(
          "champ_ocean",
          "Champ Ocean",
          `${comb.uniqueChamps} unique champions across ${gamesWord(comb.games)}`,
          "users",
          "draft",
          divMetric.z
        );
        moneyballCandidates.push({
          label: "Champ Pool",
          value: `${comb.uniqueChamps} champs`,
          deltaText: depthDelta,
          z: divMetric.z,
        });
      }

      // Signature Pick
      if (comb.topChampGames >= 3 && comb.topChampShare >= 0.42 && comb.topChampWr >= 50) {
        addCand(
          "signature_pick",
          "Signature Pick",
          `${comb.topChampGames} games on ${formatChampionDisplayName(comb.topChampName)} (${Math.round(comb.topChampWr)}% WR)`,
          "star",
          "draft",
          1.1 + comb.topChampShare
        );
      }

      // Pocket Pick (scale-safe undefeated streak)
      const minUndefeated = medianGames >= 10 ? 3 : 2;
      if (comb.undefeatedChamp && comb.undefeatedChamp.wins >= minUndefeated) {
        addCand(
          "pocket_pick",
          "Pocket Pick",
          `Undefeated ${comb.undefeatedChamp.wins}-0 on ${formatChampionDisplayName(comb.undefeatedChamp.name)}`,
          "star",
          "draft",
          1.4 + comb.undefeatedChamp.wins * 0.25
        );
      }

      // Clutched Up (Playoff surge vs regular — Rankr Rating or KDA jump)
      if (w.playoffOnly.games >= 2 && w.regularOnly.games >= 2) {
        const ratingJump =
          poRating > 0 && regRating > 0 ? poRating - regRating : 0;
        const kdaJumpPct =
          w.regularOnly.kda > 0
            ? Math.round(
                ((w.playoffOnly.kda - w.regularOnly.kda) / w.regularOnly.kda) *
                  100
              )
            : 0;
        const ratingQualifies = ratingJump >= 6.0;
        const kdaQualifies = kdaJumpPct >= 18;
        if (ratingQualifies || kdaQualifies) {
          const ratingZ = ratingQualifies
            ? 1.25 + Math.min(2.0, ratingJump / 6.0)
            : 0;
          const kdaZ = kdaQualifies
            ? 1.2 + Math.min(2.0, kdaJumpPct / 30)
            : 0;
          const useRating = ratingQualifies && ratingZ >= kdaZ;
          addCand(
            "clutched_up",
            "Clutched Up",
            useRating
              ? `+${ratingJump.toFixed(1)} Rating jump in playoffs`
              : `+${kdaJumpPct}% KDA jump in playoffs`,
            "trending_up",
            "clutch",
            Math.max(ratingZ, kdaZ)
          );
        }
      }

      // Ironman (100% round attendance — lowest-priority filler eligible for primary or secondary slots)
      if (w.playedRounds >= w.totalApplicableRounds && w.totalApplicableRounds >= 4) {
        addCand(
          "ironman",
          "Ironman",
          `Played every round (${gamesWord(comb.games)})`,
          "shield",
          "clutch",
          0.46
        );
      }

      // Select best Moneyball 4th stat slot
      moneyballCandidates.sort((a, b) => b.z - a.z);
      moneyballCandidatesByPlayerKey.set(pk, [...moneyballCandidates]);
      const topMoneyball = moneyballCandidates[0];
      if (topMoneyball) {
        moneyballByPlayerKey.set(pk, {
          label: topMoneyball.label,
          value: topMoneyball.value,
          deltaText: topMoneyball.deltaText,
        });
      } else {
        moneyballByPlayerKey.set(pk, {
          label: "Champ Pool",
          value: `${comb.uniqueChamps} ${comb.uniqueChamps === 1 ? "champ" : "champs"}`,
          deltaText: gamesWord(comb.games),
        });
      }
    }

    // 7. Greedy Uniqueness-Aware Superlative Assignment for Players
    const assignedSuperlative = new Map<string, RunbackSuperlative>();
    const usedInTeam = new Map<string, Set<string>>();
    const usedInDiv = new Map<string, number>();

    const remainingPlayers = new Set(qualifiedWorking.map((w) => w.base.playerKey));
    while (remainingPlayers.size > 0) {
      let bestPick: { cand: ScoredSuperlative; adjScore: number } | null = null;
      for (const c of allPlayerCandidates) {
        if (!remainingPlayers.has(c.playerKey)) continue;
        let penalty = 0;
        if (!c.exemptRepeat) {
          if (c.teamId && usedInTeam.get(c.teamId)?.has(c.superlative.id)) {
            penalty += 1.5;
          }
          const divCount = usedInDiv.get(c.superlative.id) ?? 0;
          if (divCount > 0) penalty += 0.75 * divCount;
        }
        const adjScore = c.score - penalty;
        if (!bestPick || adjScore > bestPick.adjScore) {
          bestPick = { cand: c, adjScore };
        }
      }
      if (!bestPick || bestPick.adjScore < 0.2) break;
      const { cand } = bestPick;
      assignedSuperlative.set(cand.playerKey, cand.superlative);
      remainingPlayers.delete(cand.playerKey);
      if (cand.teamId) {
        const set = usedInTeam.get(cand.teamId) ?? new Set<string>();
        set.add(cand.superlative.id);
        usedInTeam.set(cand.teamId, set);
      }
      usedInDiv.set(cand.superlative.id, (usedInDiv.get(cand.superlative.id) ?? 0) + 1);
    }

    // Positive volume/style fallbacks for players with 0 standard superlatives
    const getPlayerTakedowns = (p?: AggregatedPlayerStats | null): number =>
      p
        ? p.matches.length > 0
          ? p.matches.reduce((sum, m) => sum + m.kills + m.assists, 0)
          : Math.round((p.killsPerGame + p.assistsPerGame) * p.games)
        : 0;

    const buildPersonalFallbackOptions = (
      comb: PlayerDerivedMetrics,
      role: string,
      takedowns: number
    ): { sup: RunbackSuperlative; score: number }[] => {
      const opts: { sup: RunbackSuperlative; score: number }[] = [];
      if (takedowns > 0) {
        const tdPerGame = takedowns / Math.max(1, comb.games);
        opts.push({
          sup: {
            id: "born_fighter",
            title: "Born Fighter",
            proof: `${takedowns} takedowns across ${gamesWord(comb.games)} (${tdPerGame.toFixed(1)}/game)`,
            iconKey: "swords",
            category: "carry",
          },
          score: tdPerGame / 10,
        });
      }
      if (role !== "support" && comb.dpm > 0) {
        opts.push({
          sup: {
            id: "im_helping",
            title: "I'm Helping",
            proof: `${Math.round(comb.dpm)} DPM across ${gamesWord(comb.games)}`,
            iconKey: "flame",
            category: "carry",
          },
          score: comb.dpm / 600,
        });
      } else if (role === "support" && comb.kpPct >= 50) {
        opts.push({
          sup: {
            id: "im_helping",
            title: "I'm Helping",
            proof: `${Math.round(comb.kpPct)}% kill participation across ${gamesWord(comb.games)}`,
            iconKey: "flame",
            category: "carry",
          },
          score: comb.kpPct / 75,
        });
      }
      if (comb.visionPerMin > 0) {
        opts.push({
          sup: {
            id: "map_awareness",
            title: "Map Awareness",
            proof: `${comb.visionPerMin.toFixed(2)} vision/min across ${gamesWord(comb.games)}`,
            iconKey: "eye",
            category: "vision",
          },
          score:
            role === "support"
              ? comb.visionPerMin / 2.0
              : role === "jungle"
              ? comb.visionPerMin / 1.1
              : comb.visionPerMin / 2.4,
        });
      }
      if (comb.uniqueChamps >= 3) {
        opts.push({
          sup: {
            id: "versatile",
            title: "Versatile",
            proof: `${comb.uniqueChamps} unique champions across ${gamesWord(comb.games)}`,
            iconKey: "users",
            category: "draft",
          },
          score: comb.champDiversity,
        });
      }
      const fbPct = comb.firstBloodPct ?? 0;
      if (fbPct >= 15 || comb.soloKills >= 1) {
        opts.push({
          sup: {
            id: "snowballer",
            title: "Snowballer",
            proof:
              fbPct >= 15
                ? `First blood in ${Math.round(fbPct)}% of games`
                : `${comb.soloKills} solo ${comb.soloKills === 1 ? "kill" : "kills"} across ${gamesWord(comb.games)}`,
            iconKey: "zap",
            category: "laning",
          },
          score: fbPct >= 15 ? fbPct / 30 : comb.soloKills * 0.35,
        });
      }
      return opts;
    };

    const usedFallbackPlayerSupIds = new Map<string, number>();
    for (const pk of remainingPlayers) {
      const comb = derivedCombByKey.get(pk)!;
      const wp = qualifiedWorking.find((w) => w.base.playerKey === pk);
      const combP = combinedByKey.get(pk) ?? wp?.applicable;
      const role = wp?.base.role ?? "mid";
      const takedowns = getPlayerTakedowns(combP);

      const fallbackOpts = buildPersonalFallbackOptions(comb, role, takedowns);
      fallbackOpts.sort(
        (a, b) =>
          b.score -
          (usedFallbackPlayerSupIds.get(b.sup.id) ?? 0) * 0.75 -
          (a.score - (usedFallbackPlayerSupIds.get(a.sup.id) ?? 0) * 0.75)
      );

      if (fallbackOpts[0]) {
        assignedSuperlative.set(pk, fallbackOpts[0].sup);
        usedFallbackPlayerSupIds.set(
          fallbackOpts[0].sup.id,
          (usedFallbackPlayerSupIds.get(fallbackOpts[0].sup.id) ?? 0) + 1
        );
      } else {
        const proof =
          comb.kda >= 2.5
            ? `${comb.kda.toFixed(1)} KDA • ${Math.round(comb.kpPct)}% KP across ${gamesWord(comb.games)}`
            : takedowns > 0
            ? `${takedowns} takedowns • ${comb.uniqueChamps} champs across ${gamesWord(comb.games)}`
            : `${Math.round(comb.kpPct)}% KP • ${comb.uniqueChamps} champs across ${gamesWord(comb.games)}`;
        assignedSuperlative.set(pk, {
          id: "consistency_is_key",
          title: "Consistency is Key",
          proof,
          iconKey: "award",
          category: "fallback",
        });
      }
    }

    // Give rostered starters with >= 1 game (who missed the 50% competitive threshold) personal fallback superlatives
    const lowGamesRosterWorking = ineligibleWorking.filter(
      (w) => !w.base.isSub && w.applicable.games >= 1
    );
    const zeroGamesRosterWorking = ineligibleWorking.filter(
      (w) => !w.base.isSub && w.applicable.games === 0
    );
    const personalSecondarySupByKey = new Map<string, RunbackSuperlative[]>();
    for (const w of lowGamesRosterWorking) {
      const pk = w.base.playerKey;
      const comb = computeDerivedMetrics(w.applicable);
      const takedowns = getPlayerTakedowns(w.applicable);
      const fallbackOpts = buildPersonalFallbackOptions(comb, w.base.role, takedowns);
      fallbackOpts.sort((a, b) => b.score - a.score);
      if (fallbackOpts[0]) {
        assignedSuperlative.set(pk, fallbackOpts[0].sup);
        if (fallbackOpts[1]) {
          personalSecondarySupByKey.set(pk, [fallbackOpts[1].sup]);
        }
      }
      if (!moneyballByPlayerKey.has(pk)) {
        if (w.base.role !== "support" && comb.dpm > 0) {
          moneyballByPlayerKey.set(pk, {
            label: "DPM",
            value: `${Math.round(comb.dpm)}`,
            deltaText: gamesWord(comb.games),
          });
        } else if (w.base.role === "support" && comb.visionPerMin > 0) {
          moneyballByPlayerKey.set(pk, {
            label: "Vision / Min",
            value: comb.visionPerMin.toFixed(2),
            deltaText: gamesWord(comb.games),
          });
        } else {
          moneyballByPlayerKey.set(pk, {
            label: "Champ Pool",
            value: `${comb.uniqueChamps} ${comb.uniqueChamps === 1 ? "champ" : "champs"}`,
            deltaText: gamesWord(comb.games),
          });
        }
      }
    }

    // 8. Build Final PlayerRunbackCardData objects
    const buildPlayerCard = (
      w: WorkingPlayer,
      idx: number,
      total: number
    ): PlayerRunbackCardData => {
      const pk = w.base.playerKey;
      const combPlayer = combinedByKey.get(pk) ?? w.applicable;
      const comb = derivedCombByKey.get(pk) ?? computeDerivedMetrics(combPlayer);
      const ed = getTeamEdition(w.base.teamId);
      const rankInfo = roleRankMap.get(pk) ?? { rank: 1, total: 1 };
      const isRegAP = regAllProByRole.get(w.base.role) === pk;
      const isPoAP = poAllProByRole.get(w.base.role) === pk;
      const isAllPro: "regular" | "playoffs" | "both" | null =
        isRegAP && isPoAP ? "both" : isRegAP ? "regular" : isPoAP ? "playoffs" : null;

      // 3 Core stats (Role-optimal 3rd slot, positive framing — avoid negative GD@15 or sub-2.0 KDA)
      const thirdStat: RunbackStatTile =
        w.base.role === "support"
          ? {
              label: "Vision / Min",
              value: comb.visionPerMin.toFixed(2),
              subtext: comb.hasControlWardsData
                ? `${comb.controlWardsPerGame.toFixed(1)} control wards / game`
                : "vision score / min",
            }
          : w.base.role === "jungle"
          ? {
              label: "Obj. DPM",
              value: `${Math.round(comb.objectiveDpm)}`,
              subtext: "objective damage / min",
            }
          : w.base.role === "top"
          ? comb.avgGoldDiff15 !== null && comb.avgGoldDiff15 >= 0
            ? {
                label: "Avg GD@15",
                value: formatSignedInt(comb.avgGoldDiff15),
                subtext: "avg gold lead @ 15 min",
              }
            : {
                label: "CS / Min",
                value: comb.csPerMin.toFixed(1),
                subtext: "avg creep score / min",
              }
          : {
              label: "DPM",
              value: `${Math.round(comb.dpm)}`,
              subtext: `${Math.round(comb.damageSharePct)}% of team damage`,
            };

      const totalTakedowns = getPlayerTakedowns(combPlayer);
      const firstStat: RunbackStatTile =
        comb.kda >= 2.0
          ? {
              label: "KDA",
              value: comb.kda.toFixed(1),
              subtext: `${combPlayer.killsPerGame.toFixed(1)} / ${combPlayer.deathsPerGame.toFixed(1)} / ${combPlayer.assistsPerGame.toFixed(1)} avg`,
            }
          : {
              label: "Takedowns",
              value: `${totalTakedowns}`,
              subtext: `${(totalTakedowns / Math.max(1, comb.games)).toFixed(1)} kills & assists / game`,
            };

      const secondStat: RunbackStatTile =
        comb.kpPct >= 50
          ? {
              label: "Kill Part.",
              value: `${Math.round(comb.kpPct)}%`,
              subtext: `of team kills (${gamesWord(comb.games)})`,
            }
          : w.base.role !== "support" && comb.turretDpm >= 120 && thirdStat.label !== "Turret DPM"
          ? {
              label: "Turret DPM",
              value: `${Math.round(comb.turretDpm)}`,
              subtext: "avg turret damage / min",
            }
          : w.base.role !== "support" && thirdStat.label !== "CS / Min"
          ? {
              label: "CS / Min",
              value: comb.csPerMin.toFixed(1),
              subtext: "avg creep score / min",
            }
          : {
              label: "Vision / Min",
              value: comb.visionPerMin.toFixed(2),
              subtext: "vision score / min",
            };

      const coreStats: RunbackStatTile[] = [firstStat, secondStat, thirdStat];

      // Resolve #1 and #2 signature champions using the same All-Pro priority pick logic
      const leagueChamps = combPlayer.topChampions.map((c) => ({
        name: c.name,
        games: c.games,
        wins: c.wins,
      }));
      const prioRanks = getPriorityPickRanks(
        leagueChamps,
        combPlayer.masteryTop4,
        "league"
      );
      const sigOrdered = sortLeagueChampionsBySignature(leagueChamps, {
        masteryTop4: combPlayer.masteryTop4,
        role: w.base.role,
      });
      const rankedChamps = [...sigOrdered].sort((a, b) => {
        const rA = prioRanks.get(a.name) ?? 999;
        const rB = prioRanks.get(b.name) ?? 999;
        if (rA !== rB) return rA - rB;
        return 0;
      });
      const firstChamp = rankedChamps[0] ?? {
        name: comb.topChampName,
        games: comb.topChampGames,
        wins: comb.topChampWins,
      };
      const secondChamp = rankedChamps[1] ?? null;

      const primarySup: RunbackSuperlative = assignedSuperlative.get(pk) ?? {
        id: "consistency_is_key",
        title: "Consistency is Key",
        proof:
          comb.kda >= 2.5
            ? `${comb.kda.toFixed(1)} KDA across ${gamesWord(comb.games)}`
            : `${totalTakedowns} takedowns • ${comb.uniqueChamps} ${comb.uniqueChamps === 1 ? "champ" : "champs"} across ${gamesWord(comb.games)}`,
        iconKey: "award",
        category: "fallback",
      };

      const { bestGame, otherHighlights: otherPlayerHighlights } =
        pickPlayerHighlights(combPlayer, seriesMetaByGameId, teamLogoByName);

      // Collect up to 3 distinct secondary season superlatives (Pop-Off renders in the bottom italic slot)
      const seenSupIds = new Set<string>([primarySup.id]);
      const secondarySuperlatives: RunbackSuperlative[] = [];
      const playerCandsSorted = allPlayerCandidates
        .filter((c) => c.playerKey === pk && c.score >= 0.45)
        .sort((a, b) => b.score - a.score);
      for (const cand of playerCandsSorted) {
        if (seenSupIds.has(cand.superlative.id)) continue;
        seenSupIds.add(cand.superlative.id);
        secondarySuperlatives.push(cand.superlative);
        if (secondarySuperlatives.length >= 3) break;
      }
      if (secondarySuperlatives.length < 3) {
        const fallbackPool: RunbackSuperlative[] = [
          ...(personalSecondarySupByKey.get(pk) ?? []),
          ...buildPersonalFallbackOptions(comb, w.base.role, totalTakedowns)
            .sort((a, b) => b.score - a.score)
            .map((o) => o.sup),
        ];
        for (const sup of fallbackPool) {
          if (seenSupIds.has(sup.id)) continue;
          seenSupIds.add(sup.id);
          secondarySuperlatives.push(sup);
          if (secondarySuperlatives.length >= 3) break;
        }
      }

      return {
        playerKey: pk,
        displayName: w.base.displayName,
        riotId: w.base.riotId,
        role: w.base.role,
        teamId: w.base.teamId,
        teamName: w.base.teamName,
        teamLogoUrl: w.base.teamLogoUrl,
        divisionId: div.id,
        divisionName: div.name,
        divisionLogoUrl: div.logo_url ?? null,
        divisionThemeKey: div.theme_key,
        leagueName,
        leagueLogoUrl,
        seasonName,
        seasonSlug,
        cardNumber: idx + 1,
        divisionCardTotal: total,
        edition: ed.edition,
        editionLabel: ed.playerLabel,
        isAllPro,
        scope: w.scope,
        scopeLabel:
          w.scope === "regular_and_playoffs" ? "Regular + Playoffs" : "Regular Season",
        playedRounds: w.playedRounds,
        totalApplicableRounds: w.totalApplicableRounds,
        qualified: w.qualified,
        games: comb.games,
        wins: comb.wins,
        losses: Math.max(0, comb.games - comb.wins),
        winRate: comb.games > 0 ? (comb.wins / comb.games) * 100 : 0,
        roleRating: combPlayer.leagueRating,
        roleRank: rankInfo.rank,
        roleTotal: rankInfo.total,
        ...(() => {
          const regEntry = regRoleRankMap.get(pk);
          const poEntry = poRoleRankMap.get(pk);
          if (regEntry && poEntry) {
            if (poEntry.rank < regEntry.rank) {
              return {
                bestRoleRank: poEntry.rank,
                bestRoleTotal: poEntry.total,
                bestRoleRating: poEntry.rating,
                bestRoleStage: "playoffs" as const,
              };
            }
            if (regEntry.rank < poEntry.rank) {
              return {
                bestRoleRank: regEntry.rank,
                bestRoleTotal: regEntry.total,
                bestRoleRating: regEntry.rating,
                bestRoleStage: "regular" as const,
              };
            }
            return {
              bestRoleRank: regEntry.rank,
              bestRoleTotal: Math.max(regEntry.total, poEntry.total),
              bestRoleRating: Math.max(regEntry.rating, poEntry.rating),
              bestRoleStage: "both" as const,
            };
          }
          if (regEntry) {
            return {
              bestRoleRank: regEntry.rank,
              bestRoleTotal: regEntry.total,
              bestRoleRating: regEntry.rating,
              bestRoleStage: "regular" as const,
            };
          }
          if (poEntry) {
            return {
              bestRoleRank: poEntry.rank,
              bestRoleTotal: poEntry.total,
              bestRoleRating: poEntry.rating,
              bestRoleStage: "playoffs" as const,
            };
          }
          return {
            bestRoleRank: rankInfo.rank,
            bestRoleTotal: rankInfo.total,
            bestRoleRating: combPlayer.leagueRating,
            bestRoleStage: "combined" as const,
          };
        })(),
        signatureChampion: {
          name: formatChampionDisplayName(firstChamp.name),
          games: firstChamp.games,
          wins: firstChamp.wins,
          winRate:
            firstChamp.games > 0 ? (firstChamp.wins / firstChamp.games) * 100 : 0,
        },
        secondarySignatureChampion: secondChamp
          ? {
              name: formatChampionDisplayName(secondChamp.name),
              games: secondChamp.games,
              wins: secondChamp.wins,
              winRate:
                secondChamp.games > 0
                  ? (secondChamp.wins / secondChamp.games) * 100
                  : 0,
            }
          : null,
        superlative: primarySup,
        secondarySuperlatives,
        coreStats,
        moneyballStat: moneyballByPlayerKey.get(pk) ?? {
          label: "Champ Pool",
          value: `${comb.uniqueChamps} ${comb.uniqueChamps === 1 ? "champ" : "champs"}`,
          deltaText: gamesWord(comb.games),
        },
        bestGame,
        flashback:
          otherPlayerHighlights.length > 0
            ? { otherPlayerHighlights }
            : undefined,
      };
    };

    const sortedQualified = [...qualifiedWorking].sort((a, b) => {
      const rA = combinedByKey.get(a.base.playerKey)?.leagueRating ?? 0;
      const rB = combinedByKey.get(b.base.playerKey)?.leagueRating ?? 0;
      return rB - rA;
    });
    const sortedLowGames = [...lowGamesRosterWorking].sort(
      (a, b) =>
        b.applicable.games - a.applicable.games ||
        a.base.displayName.localeCompare(b.base.displayName)
    );
    const allCardWorking = [...sortedQualified, ...sortedLowGames];
    const playerCards = allCardWorking.map((w, i) =>
      buildPlayerCard(w, i, allCardWorking.length)
    );
    const ineligibleCards = zeroGamesRosterWorking.map((w, i) =>
      buildPlayerCard(w, i, allCardWorking.length)
    );

    // 9. Build Division Season Records (Longest Game, Fastest Win, Bloodiest Brawl, Season Totals)
    const divTeamNamesLower = new Set(divTeamsRaw.map((t) => t.teamName.toLowerCase()));
    const divSeries = allSeries.filter(
      (s) =>
        divTeamNamesLower.has(s.teamA.toLowerCase()) ||
        divTeamNamesLower.has(s.teamB.toLowerCase())
    );

    let longestGame: DivisionSeasonRecords["longestGame"] = null;
    let fastestWin: DivisionSeasonRecords["fastestWin"] = null;
    let bloodiestBrawl: DivisionSeasonRecords["bloodiestBrawl"] = null;
    let longestGameChamps: { blue: string[]; red: string[] } | null = null;
    let fastestWinChamps: { blue: string[]; red: string[]; blueTeam: string; redTeam: string } | null = null;
    let bloodiestBrawlChamps: { blue: string[]; red: string[] } | null = null;
    let totalGames = 0;
    let totalDragons = 0;
    let totalBarons = 0;

    for (const s of divSeries) {
      for (const g of s.games) {
        if (g.gameDuration <= 0) continue;
        totalGames += 1;
        const gDragons = (g.blueDragons ?? 0) + (g.redDragons ?? 0);
        const gBarons = (g.blueBarons ?? 0) + (g.redBarons ?? 0);
        totalDragons += gDragons;
        totalBarons += gBarons;

        const gMeta = seriesMetaByGameId.get(g.gameId);
        if (!longestGame || g.gameDuration > longestGame.durationSec) {
          longestGame = {
            durationSec: g.gameDuration,
            durationText: formatClock(g.gameDuration),
            teamA: g.blueTeam,
            teamB: g.redTeam,
            winner: g.winnerTeam ?? null,
            roundLabel: g.roundLabel || s.roundLabel,
            seriesKey: s.seriesKey,
            gameNumber: gMeta?.gameNumber,
            seriesGameCount: gMeta?.seriesGameCount,
            dragons: gDragons,
            barons: gBarons,
          };
          longestGameChamps = gMeta
            ? { blue: gMeta.blueChamps, red: gMeta.redChamps }
            : null;
        }
        if (
          g.winnerTeam &&
          (!fastestWin || g.gameDuration < fastestWin.durationSec)
        ) {
          const loser =
            g.winnerTeam.toLowerCase() === g.blueTeam.toLowerCase()
              ? g.redTeam
              : g.blueTeam;
          fastestWin = {
            durationSec: g.gameDuration,
            durationText: formatClock(g.gameDuration),
            winner: g.winnerTeam,
            loser,
            roundLabel: g.roundLabel || s.roundLabel,
            seriesKey: s.seriesKey,
            gameNumber: gMeta?.gameNumber,
            seriesGameCount: gMeta?.seriesGameCount,
          };
          fastestWinChamps = gMeta
            ? {
                blue: gMeta.blueChamps,
                red: gMeta.redChamps,
                blueTeam: g.blueTeam,
                redTeam: g.redTeam,
              }
            : null;
        }
        const combinedKills = (g.blueKills ?? 0) + (g.redKills ?? 0);
        if (!bloodiestBrawl || combinedKills > bloodiestBrawl.totalKills) {
          bloodiestBrawl = {
            totalKills: combinedKills,
            teamA: g.blueTeam,
            teamB: g.redTeam,
            scoreline: `${g.blueKills}-${g.redKills}`,
            roundLabel: g.roundLabel || s.roundLabel,
            seriesKey: s.seriesKey,
            gameNumber: gMeta?.gameNumber,
            seriesGameCount: gMeta?.seriesGameCount,
          };
          bloodiestBrawlChamps = gMeta
            ? { blue: gMeta.blueChamps, red: gMeta.redChamps }
            : null;
        }
      }
    }

    let totalPentakills = 0;
    let totalSteals = 0;
    let dFlashGames = 0;
    let dFlashWins = 0;
    let fFlashGames = 0;
    let fFlashWins = 0;
    for (const p of divTeamParticipantsRaw) {
      for (const m of p.matches) {
        totalPentakills += m.pentaKills ?? 0;
        totalSteals += m.objectivesStolen ?? 0;
        if (m.flashKey === "D") {
          dFlashGames += 1;
          if (m.win) dFlashWins += 1;
        } else if (m.flashKey === "F") {
          fFlashGames += 1;
          if (m.win) fFlashWins += 1;
        }
      }
    }
    const flashSampleGames = dFlashGames + fFlashGames;

    const records: DivisionSeasonRecords = {
      longestGame,
      fastestWin,
      bloodiestBrawl,
      seasonTotals: {
        totalGames,
        totalDragons,
        totalBarons,
        totalPentakills,
        totalSteals,
        dFlashWinRate: dFlashGames >= 10 ? (dFlashWins / dFlashGames) * 100 : null,
        fFlashWinRate: fFlashGames >= 10 ? (fFlashWins / fFlashGames) * 100 : null,
        flashSampleGames,
      },
    };

    const getTeamRecordCalloutDetails = (
      teamName: string
    ): RunbackRecordCalloutDetail[] => {
      const lower = teamName.trim().toLowerCase();
      if (!lower) return [];
      const details: RunbackRecordCalloutDetail[] = [];
      if (
        bloodiestBrawl &&
        (bloodiestBrawl.teamA.toLowerCase() === lower ||
          bloodiestBrawl.teamB.toLowerCase() === lower)
      ) {
        const isBlue = bloodiestBrawl.teamA.toLowerCase() === lower;
        const opp = isBlue ? bloodiestBrawl.teamB : bloodiestBrawl.teamA;
        details.push({
          title: "Bloodiest Brawl of the Season",
          metricText: `${bloodiestBrawl.totalKills} combined kills`,
          opponentTeam: opp,
          opponentTeamLogoUrl:
            teamLogoByName.get(opp.trim().toLowerCase()) ?? null,
          seriesKey: bloodiestBrawl.seriesKey,
          roundLabel: bloodiestBrawl.roundLabel,
          gameNumber: bloodiestBrawl.gameNumber,
          seriesGameCount: bloodiestBrawl.seriesGameCount,
          champions: bloodiestBrawlChamps
            ? isBlue
              ? bloodiestBrawlChamps.blue
              : bloodiestBrawlChamps.red
            : undefined,
          kind: "bloodiest",
        });
      }
      if (fastestWin && fastestWin.winner.toLowerCase() === lower) {
        const isBlue = fastestWinChamps
          ? fastestWinChamps.blueTeam.toLowerCase() === lower
          : true;
        details.push({
          title: "Speedrun Game of the Season",
          metricText: `${fastestWin.durationText} win`,
          opponentTeam: fastestWin.loser,
          opponentTeamLogoUrl:
            teamLogoByName.get(fastestWin.loser.trim().toLowerCase()) ?? null,
          seriesKey: fastestWin.seriesKey,
          roundLabel: fastestWin.roundLabel,
          gameNumber: fastestWin.gameNumber,
          seriesGameCount: fastestWin.seriesGameCount,
          champions: fastestWinChamps
            ? isBlue
              ? fastestWinChamps.blue
              : fastestWinChamps.red
            : undefined,
          kind: "fastest",
        });
      }
      if (
        longestGame &&
        (longestGame.teamA.toLowerCase() === lower ||
          longestGame.teamB.toLowerCase() === lower)
      ) {
        const isBlue = longestGame.teamA.toLowerCase() === lower;
        const opp = isBlue ? longestGame.teamB : longestGame.teamA;
        const wonLongest = Boolean(
          longestGame.winner && longestGame.winner.toLowerCase() === lower
        );
        details.push({
          title: wonLongest
            ? "Most Thrilling Win of the Season"
            : "Longest Game of the Season",
          metricText: wonLongest
            ? `${longestGame.durationText} win`
            : `${longestGame.durationText} battle`,
          opponentTeam: opp,
          opponentTeamLogoUrl:
            teamLogoByName.get(opp.trim().toLowerCase()) ?? null,
          seriesKey: longestGame.seriesKey,
          roundLabel: longestGame.roundLabel,
          gameNumber: longestGame.gameNumber,
          seriesGameCount: longestGame.seriesGameCount,
          champions: longestGameChamps
            ? isBlue
              ? longestGameChamps.blue
              : longestGameChamps.red
            : undefined,
          kind: "longest",
        });
      }
      return details;
    };

    const getTeamRecordCalloutDetail = (
      teamName: string
    ): RunbackRecordCalloutDetail | null =>
      getTeamRecordCalloutDetails(teamName)[0] ?? null;

    const getTeamRecordCallout = (teamName: string): string | null => {
      const detail = getTeamRecordCalloutDetail(teamName);
      if (!detail) return null;
      return `${detail.title} — ${detail.metricText} vs. ${detail.opponentTeam}`;
    };

    // 10. Build Team Runback Cards (Scale-Invariant Team Superlatives vs Division Teams)
    const sortedTeamsStandings = sortTeamsForStandings(divTeamsRaw, div.id);
    const seedByTeamId = new Map<string, number>();
    const seedByTeamNameLower = new Map<string, number>();
    const teamIdByNameLower = new Map<string, string>();
    sortedTeamsStandings.forEach((t, i) => {
      const s = t.seed ?? i + 1;
      seedByTeamId.set(t.teamId, s);
      seedByTeamNameLower.set(t.teamName.trim().toLowerCase(), s);
      teamIdByNameLower.set(t.teamName.trim().toLowerCase(), t.teamId);
    });
    const divisionTeamCount = sortedTeamsStandings.length;

    interface TeamMetrics {
      team: AggregatedTeamStats;
      scope: "regular_only" | "regular_and_playoffs";
      games: number;
      wins: number;
      seriesWins: number;
      seriesLosses: number;
      winRate: number;
      teamKda: number;
      totalKills: number;
      totalDragons: number;
      totalBarons: number;
      avgGameMin: number;
      avgWinMin: number | null;
      lateGames: number;
      lateWins: number;
      longestWinSec: number;
      killsPerMin: number;
      avgTeamGd15: number | null;
      uniqueChamps: number;
      champCounts: number[];
      objectivesPerGame: number;
      dragonsPerGame: number;
      baronsPerGame: number;
      visionPerMin: number;
      turretDpm: number;
      blueGames: number;
      blueWins: number;
      redGames: number;
      redWins: number;
      cleanSweeps: number;
      playoffSweeps: number;
      topChampions: { name: string; games: number; wins: number }[];
      signatureGame: TeamRunbackSignatureGame | null;
      winCandidates: ScoredTeamWinCandidate[];
    }

    const aggregateTeamMetrics = (
      t: (typeof divTeamsRaw)[number],
      scope: "regular_only" | "regular_and_playoffs",
      allPlayerMatches: CompactRiotMatch[]
    ): TeamMetrics | null => {
      if (allPlayerMatches.length === 0) return null;

      const byGame = new Map<string, CompactRiotMatch[]>();
      for (const m of allPlayerMatches) {
        const gid = m.matchId.replace(/^SCDL_/i, "");
        const arr = byGame.get(gid) ?? [];
        arr.push(m);
        byGame.set(gid, arr);
      }

      const distinctGameIds = [...byGame.keys()];
      const games = distinctGameIds.length;
      let wins = 0;
      let totalSec = 0;
      let winSec = 0;
      let lateGames = 0;
      let lateWins = 0;
      let longestWinSec = 0;
      let combinedKillsSum = 0;
      let gd15Sum = 0;
      let gd15Games = 0;
      let dragonsSum = 0;
      let baronsSum = 0;
      let visionSum = 0;
      let turretDmgSum = 0;
      let blueGames = 0;
      let blueWins = 0;
      let redGames = 0;
      let redWins = 0;
      let totalKills = 0;
      let totalDeaths = 0;
      let totalAssists = 0;

      const champMap = new Map<string, { games: number; wins: number }>();
      const seriesBuckets = new Map<
        string,
        { w: number; l: number; isPlayoff: boolean }
      >();

      const winCandidates: ScoredTeamWinCandidate[] = [];
      let bestTeamWin: ScoredTeamWinCandidate | null = null;

      for (const gid of distinctGameIds) {
        const rows = byGame.get(gid)!;
        const sample = rows[0];
        const sMeta = seriesMetaByGameId.get(gid);
        const isWin = sample.win;
        const dur = sample.gameDuration;
        if (isWin) {
          wins += 1;
          winSec += dur;
          if (dur > longestWinSec) longestWinSec = dur;
        }
        totalSec += dur;
        if (dur >= 35 * 60) {
          lateGames += 1;
          if (isWin) lateWins += 1;
        }
        const isBlue = sample.teamId === 100;
        if (isBlue) {
          blueGames += 1;
          if (isWin) blueWins += 1;
        } else {
          redGames += 1;
          if (isWin) redWins += 1;
        }

        const sKey = sample.matchLabel?.trim() || gid;
        const sb = seriesBuckets.get(sKey) ?? {
          w: 0,
          l: 0,
          isPlayoff: isMatchPlayoff(sample),
        };
        if (isMatchPlayoff(sample)) sb.isPlayoff = true;
        if (isWin) sb.w += 1;
        else sb.l += 1;
        seriesBuckets.set(sKey, sb);

        let gameGd15 = 0;
        let hasGd15 = false;
        for (const r of rows) {
          totalKills += r.kills;
          totalDeaths += r.deaths;
          totalAssists += r.assists;
          visionSum += r.visionScore;
          turretDmgSum += r.damageDealtToTurrets ?? 0;
          if (typeof r.goldDiff15 === "number" && Number.isFinite(r.goldDiff15)) {
            gameGd15 += r.goldDiff15;
            hasGd15 = true;
          }
          const c = champMap.get(r.championName) ?? { games: 0, wins: 0 };
          c.games += 1;
          if (r.win) c.wins += 1;
          champMap.set(r.championName, c);
        }
        if (hasGd15) {
          gd15Sum += gameGd15;
          gd15Games += 1;
        }

        const gBlueKills = sMeta?.blueKills ?? (isBlue ? sample.teamKills : 0);
        const gRedKills = sMeta?.redKills ?? (!isBlue ? sample.teamKills : 0);
        combinedKillsSum += gBlueKills + gRedKills;
        if (sMeta) {
          dragonsSum += isBlue ? sMeta.blueDragons : sMeta.redDragons;
          baronsSum += isBlue ? sMeta.blueBarons : sMeta.redBarons;
        }

        if (isWin && sMeta) {
          const opp = isBlue ? sMeta.redTeam : sMeta.blueTeam;
          const oppLower = opp.trim().toLowerCase();
          const myK = isBlue ? sMeta.blueKills : sMeta.redKills;
          const oppK = isBlue ? sMeta.redKills : sMeta.blueKills;
          const isChampionTeam = !isRegularOnly && t.teamId === championTeamId;
          const isRunnerUpTeam = !isRegularOnly && t.teamId === runnerUpTeamId;
          const isFinals =
            /\bfinal/i.test(sMeta.roundLabel) && !/semi/i.test(sMeta.roundLabel);
          const isSemis = /\bsemi/i.test(sMeta.roundLabel);
          const isClincherGame =
            sMeta.clincherTeamLower === t.teamName.trim().toLowerCase();
          const isFastest = Boolean(fastestWin && dur <= fastestWin.durationSec);
          const isLongest = Boolean(longestGame && dur >= longestGame.durationSec);
          const isBloodiest = Boolean(
            bloodiestBrawl && gBlueKills + gRedKills >= bloodiestBrawl.totalKills
          );
          const oppTeamId = teamIdByNameLower.get(oppLower) ?? null;
          const oppIsFinalist = Boolean(
            !isRegularOnly &&
              oppTeamId &&
              (oppTeamId === championTeamId || oppTeamId === runnerUpTeamId)
          );

          const scoredCand = scoreTeamWinCandidate({
            seriesKey: sMeta.seriesKey,
            roundLabel: sMeta.roundLabel,
            gameNumber: sMeta.gameNumber,
            seriesGameCount: sMeta.seriesGameCount,
            opponentTeam: opp,
            opponentTeamLogoUrl: teamLogoByName.get(oppLower) ?? null,
            champions: isBlue ? sMeta.blueChamps : sMeta.redChamps,
            myKills: myK,
            oppKills: oppK,
            durationSec: dur,
            goldDiff15: hasGd15 ? gameGd15 : null,
            isChampionTeam,
            isRunnerUpTeam,
            isFinals,
            isSemis,
            isClincherGame,
            isDivisionBloodiest: isBloodiest,
            isDivisionFastest: isFastest,
            isDivisionLongest: isLongest,
            mySeed: seedByTeamId.get(t.teamId) ?? null,
            oppSeed: seedByTeamNameLower.get(oppLower) ?? null,
            oppIsFinalist,
          });
          winCandidates.push(scoredCand);

          if (!bestTeamWin || scoredCand.score > bestTeamWin.score) {
            bestTeamWin = scoredCand;
          }
        }
      }

      let seriesWins = 0;
      let seriesLosses = 0;
      let cleanSweeps = 0;
      let playoffSweeps = 0;
      for (const sb of seriesBuckets.values()) {
        if (sb.w > sb.l) {
          seriesWins += 1;
          if (sb.w >= 2 && sb.l === 0) {
            cleanSweeps += 1;
            if (sb.isPlayoff) playoffSweeps += 1;
          }
        } else if (sb.l > sb.w) {
          seriesLosses += 1;
        }
      }

      const totalMinutes = Math.max(1, totalSec / 60);
      return {
        team: t,
        scope,
        games,
        wins,
        seriesWins,
        seriesLosses,
        winRate: games > 0 ? (wins / games) * 100 : 0,
        teamKda:
          totalDeaths > 0
            ? (totalKills + totalAssists) / totalDeaths
            : totalKills + totalAssists,
        totalKills,
        totalDragons: dragonsSum,
        totalBarons: baronsSum,
        avgGameMin: games > 0 ? totalMinutes / games : 0,
        avgWinMin: wins > 0 ? winSec / 60 / wins : null,
        lateGames,
        lateWins,
        longestWinSec,
        killsPerMin: combinedKillsSum / totalMinutes,
        avgTeamGd15: gd15Games > 0 ? gd15Sum / gd15Games : null,
        uniqueChamps: champMap.size,
        champCounts: [...champMap.values()].map((v) => v.games),
        objectivesPerGame: games > 0 ? (dragonsSum + baronsSum) / games : 0,
        dragonsPerGame: games > 0 ? dragonsSum / games : 0,
        baronsPerGame: games > 0 ? baronsSum / games : 0,
        visionPerMin: visionSum / totalMinutes,
        turretDpm: turretDmgSum / totalMinutes,
        blueGames,
        blueWins,
        redGames,
        redWins,
        cleanSweeps,
        playoffSweeps,
        topChampions: [...champMap.entries()]
          .map(([name, val]) => ({ name: formatChampionDisplayName(name), ...val }))
          .sort((a, b) => b.games - a.games || b.wins - a.wins)
          .slice(0, 5),
        signatureGame: bestTeamWin?.sig ?? null,
        winCandidates,
      };
    };

    const teamMetricsList: TeamMetrics[] = [];
    const teamRegMetricsById = new Map<string, TeamMetrics>();
    for (const t of divTeamsRaw) {
      const hasPO = Boolean(teamHasPlayoffs.get(t.teamId));
      const scope: "regular_only" | "regular_and_playoffs" = hasPO
        ? "regular_and_playoffs"
        : "regular_only";
      const rawMatches = teamMatchesById.get(t.teamId) ?? [];
      const combMatches = rawMatches.filter((m) => hasPO || !isMatchPlayoff(m));
      const regMatches = rawMatches.filter((m) => !isMatchPlayoff(m));
      const combTm = aggregateTeamMetrics(t, scope, combMatches);
      if (combTm) teamMetricsList.push(combTm);
      const regTm =
        hasPO && regMatches.length > 0
          ? aggregateTeamMetrics(t, "regular_only", regMatches)
          : !hasPO
          ? combTm
          : null;
      if (regTm) teamRegMetricsById.set(t.teamId, regTm);
    }

    // Team superlative z-scores (regular-season baseline for apples-to-apples comparisons)
    const teamBaselineList =
      teamRegMetricsById.size > 0
        ? [...teamRegMetricsById.values()]
        : teamMetricsList;
    const regTeamGamesSorted = teamBaselineList
      .map((tm) => tm.games)
      .filter((g) => g > 0)
      .sort((a, b) => a - b);
    const teamRarefactionGames =
      regTeamGamesSorted.length > 0
        ? Math.max(
            4,
            Math.min(
              12,
              regTeamGamesSorted[Math.floor(regTeamGamesSorted.length * 0.25)]
            )
          )
        : 8;
    const teamRarefactionPicks = teamRarefactionGames * 5;

    const teamStatDist = (getter: (tm: TeamMetrics) => number | null) =>
      computeMeanStd(
        teamBaselineList
          .map(getter)
          .filter((v): v is number => v !== null && Number.isFinite(v))
      );

    const distWinMin = teamStatDist((tm) => tm.avgWinMin);
    const distGameMin = teamStatDist((tm) => tm.avgGameMin);
    const distKillsMin = teamStatDist((tm) => tm.killsPerMin);
    const distGd15 = teamStatDist((tm) => tm.avgTeamGd15);
    const distChamps = teamStatDist((tm) =>
      computeRarefiedUniqueChamps(tm.champCounts, teamRarefactionPicks)
    );
    const distObj = teamStatDist((tm) => tm.objectivesPerGame);
    const distVis = teamStatDist((tm) => tm.visionPerMin);
    const distTur = teamStatDist((tm) => tm.turretDpm);

    const evalTeamMetric = (
      regTm: TeamMetrics | null,
      combTm: TeamMetrics,
      getter: (tm: TeamMetrics) => number | null,
      dist: { mean: number; std: number },
      invert = false
    ) => {
      const vReg = regTm ? getter(regTm) : null;
      const vComb = getter(combTm);
      const zReg = vReg !== null ? zScore(vReg, dist.mean, dist.std, invert) : -99;
      const zComb = vComb !== null ? zScore(vComb, dist.mean, dist.std, invert) : -99;
      const useComb = zComb >= zReg;
      return {
        val: useComb ? vComb : vReg,
        z: Math.max(zReg, zComb),
        mean: dist.mean,
        std: dist.std,
      };
    };

    interface ScoredTeamSup {
      teamId: string;
      superlative: RunbackSuperlative;
      score: number;
    }
    const teamCandidates: ScoredTeamSup[] = [];
    const teamMoneyballCandsMap = new Map<
      string,
      { family: string; stat: RunbackMoneyballStat }[]
    >();

    for (const tm of teamMetricsList) {
      const tid = tm.team.teamId;
      const regTm = teamRegMetricsById.get(tid) ?? null;
      const mbCands: {
        family: string;
        label: string;
        value: string;
        deltaText: string;
        z: number;
      }[] = [];

      const winMin = evalTeamMetric(regTm, tm, (x) => x.avgWinMin, distWinMin, true);
      if (winMin.val !== null && tm.wins >= 2 && winMin.z > 0.35) {
        const fasterSec = Math.round((winMin.mean - winMin.val) * 60);
        teamCandidates.push({
          teamId: tid,
          superlative: {
            id: "speedrunners",
            title: "Speedrunners",
            proof: `Avg win ${formatClock(winMin.val * 60)} (${formatClock(Math.max(0, fasterSec))} faster than div avg)`,
            iconKey: "zap",
            category: "pace",
          },
          score: winMin.z,
        });
      }

      if (tm.lateGames >= 2 && tm.lateWins / tm.lateGames >= 0.6) {
        teamCandidates.push({
          teamId: tid,
          superlative: {
            id: "play_slow",
            title: "Play Slow, We Scale",
            proof: `${tm.lateWins}-${tm.lateGames - tm.lateWins} in 35+ min games (longest win ${formatClock(tm.longestWinSec)})`,
            iconKey: "clock",
            category: "pace",
          },
          score: 0.9 + (tm.lateWins / tm.lateGames),
        });
      }

      const killsMin = evalTeamMetric(regTm, tm, (x) => x.killsPerMin, distKillsMin);
      if (killsMin.val !== null && killsMin.z > 0.35) {
        teamCandidates.push({
          teamId: tid,
          superlative: {
            id: "clown_fiesta",
            title: "Clown Fiesta",
            proof: `${killsMin.val.toFixed(2)} combined kills/min (${formatDeltaPct(killsMin.val, killsMin.mean, "div")})`,
            iconKey: "flame",
            category: "action",
          },
          score: killsMin.z,
        });
        mbCands.push({
          family: "team_kills",
          label: "Kills / Min",
          value: killsMin.val.toFixed(2),
          deltaText: formatDeltaPct(killsMin.val, killsMin.mean, "div"),
          z: killsMin.z,
        });
      }

      const gd15 = evalTeamMetric(regTm, tm, (x) => x.avgTeamGd15, distGd15);
      if (gd15.val !== null && gd15.val > 500 && gd15.z > 0.35) {
        teamCandidates.push({
          teamId: tid,
          superlative: {
            id: "lane_diff",
            title: "Lane Diffs",
            proof: `${formatSignedInt(gd15.val)} avg team GD@15`,
            iconKey: "trending_up",
            category: "early",
          },
          score: gd15.z,
        });
        mbCands.push({
          family: "gd15",
          label: "Team GD@15",
          value: formatSignedInt(gd15.val),
          deltaText: "team gold diff @ 15 min",
          z: gd15.z,
        });
      }

      const champs = evalTeamMetric(
        regTm,
        tm,
        (x) => computeRarefiedUniqueChamps(x.champCounts, teamRarefactionPicks),
        distChamps
      );
      if (champs.val !== null && champs.z > 0.35) {
        const depthDeltaText =
          champs.val > champs.mean
            ? formatDeltaPct(champs.val, champs.mean, "div").replace(
                "vs div avg",
                "depth vs div avg"
              )
            : `across ${gamesWord(tm.games)}`;
        const deltaSuffix =
          champs.val > champs.mean ? ` (${depthDeltaText})` : "";
        teamCandidates.push({
          teamId: tid,
          superlative: {
            id: "fearless_freddy",
            title: "Fearless Freddies",
            proof: `${tm.uniqueChamps} unique champions played${deltaSuffix}`,
            iconKey: "users",
            category: "draft",
          },
          score: champs.z,
        });
        mbCands.push({
          family: "champ_pool",
          label: "Champ Pool",
          value: `${tm.uniqueChamps} champs`,
          deltaText: depthDeltaText,
          z: champs.z,
        });
      }

      const obj = evalTeamMetric(regTm, tm, (x) => x.objectivesPerGame, distObj);
      if (obj.val !== null && obj.val > 0 && obj.z > 0.35) {
        const useRegObj = regTm && obj.val === regTm.objectivesPerGame && obj.val !== tm.objectivesPerGame;
        const dpg = useRegObj ? regTm.dragonsPerGame : tm.dragonsPerGame;
        const bpg = useRegObj ? regTm.baronsPerGame : tm.baronsPerGame;
        teamCandidates.push({
          teamId: tid,
          superlative: {
            id: "object_oriented",
            title: "Object Oriented",
            proof: `${dpg.toFixed(1)} dragons & ${bpg.toFixed(1)} barons per game`,
            iconKey: "flame",
            category: "objectives",
          },
          score: obj.z,
        });
        mbCands.push({
          family: "objectives",
          label: "Dragons / Game",
          value: dpg.toFixed(1),
          deltaText: formatDeltaPct(obj.val, obj.mean, "div"),
          z: obj.z,
        });
      }

      const vis = evalTeamMetric(regTm, tm, (x) => x.visionPerMin, distVis);
      if (vis.val !== null && vis.z > 0.35) {
        teamCandidates.push({
          teamId: tid,
          superlative: {
            id: "all_seeing",
            title: "All-Seeing",
            proof: `${vis.val.toFixed(1)} team vision/min (${formatDeltaPct(vis.val, vis.mean, "div")})`,
            iconKey: "eye",
            category: "vision",
          },
          score: vis.z,
        });
        mbCands.push({
          family: "vision",
          label: "Vision / Min",
          value: vis.val.toFixed(1),
          deltaText: formatDeltaPct(vis.val, vis.mean, "div"),
          z: vis.z,
        });
      }

      const tur = evalTeamMetric(regTm, tm, (x) => x.turretDpm, distTur);
      if (tur.val !== null && tur.z > 0.35) {
        teamCandidates.push({
          teamId: tid,
          superlative: {
            id: "tower_topplers",
            title: "Tower Topplers",
            proof: `${Math.round(tur.val)} team turret DPM (${formatDeltaPct(tur.val, tur.mean, "div")})`,
            iconKey: "tower",
            category: "siege",
          },
          score: tur.z,
        });
        mbCands.push({
          family: "turret_dpm",
          label: "Turret DPM",
          value: `${Math.round(tur.val)}`,
          deltaText: formatDeltaPct(tur.val, tur.mean, "div"),
          z: tur.z,
        });
      }

      // Blue / Red Side Specialists (Team-only!)
      const blueWr = tm.blueGames >= 3 ? (tm.blueWins / tm.blueGames) * 100 : 0;
      const redWr = tm.redGames >= 3 ? (tm.redWins / tm.redGames) * 100 : 0;
      if (blueWr >= 75 && blueWr >= redWr + 15) {
        teamCandidates.push({
          teamId: tid,
          superlative: {
            id: "blue_side_specialist",
            title: "Blue Side Specialists",
            proof: `${Math.round(blueWr)}% WR on Blue side (${tm.blueWins}-${tm.blueGames - tm.blueWins})`,
            iconKey: "arrow_left",
            category: "side",
          },
          score: 1.0 + (blueWr - 65) / 25,
        });
      } else if (redWr >= 75 && redWr >= blueWr + 15) {
        teamCandidates.push({
          teamId: tid,
          superlative: {
            id: "red_side_specialist",
            title: "Red Side Specialists",
            proof: `${Math.round(redWr)}% WR on Red side (${tm.redWins}-${tm.redGames - tm.redWins})`,
            iconKey: "arrow_right",
            category: "side",
          },
          score: 1.0 + (redWr - 65) / 25,
        });
      }

      if (tm.cleanSweeps >= 2 || tm.playoffSweeps >= 1) {
        const sweepRate = tm.cleanSweeps / Math.max(1, tm.seriesWins + tm.seriesLosses);
        const proof =
          tm.cleanSweeps >= 2
            ? `${tm.cleanSweeps} clean series sweeps`
            : tm.playoffSweeps === 1
            ? "Clean playoff series sweep"
            : `${tm.playoffSweeps} clean playoff sweeps`;
        teamCandidates.push({
          teamId: tid,
          superlative: {
            id: "flawless_victory",
            title: "Flawless Victory",
            proof,
            iconKey: "trophy",
            category: "dominance",
          },
          score: tm.cleanSweeps >= 2 ? 0.9 + sweepRate * 1.2 : 1.15,
        });
      }

      mbCands.sort((a, b) => b.z - a.z);
      teamMoneyballCandsMap.set(
        tid,
        mbCands.map((c) => ({
          family: c.family,
          stat: {
            label: c.label,
            value: c.value,
            deltaText: c.deltaText,
          },
        }))
      );
    }

    // Greedy uniqueness-aware assignment for Teams
    const assignedTeamSup = new Map<string, RunbackSuperlative>();
    const usedTeamSupIds = new Map<string, number>();
    const remainingTeams = new Set(teamMetricsList.map((tm) => tm.team.teamId));

    while (remainingTeams.size > 0) {
      let bestPick: { cand: ScoredTeamSup; adj: number } | null = null;
      for (const c of teamCandidates) {
        if (!remainingTeams.has(c.teamId)) continue;
        const usedCount = usedTeamSupIds.get(c.superlative.id) ?? 0;
        const adj = c.score - usedCount * 1.25;
        if (!bestPick || adj > bestPick.adj) bestPick = { cand: c, adj };
      }
      if (!bestPick || bestPick.adj < 0.2) break;
      assignedTeamSup.set(bestPick.cand.teamId, bestPick.cand.superlative);
      remainingTeams.delete(bestPick.cand.teamId);
      usedTeamSupIds.set(
        bestPick.cand.superlative.id,
        (usedTeamSupIds.get(bestPick.cand.superlative.id) ?? 0) + 1
      );
    }

    const TEAM_SUP_COVERED_FAMILIES: Record<string, string[]> = {
      deep_draft_bag: ["champ_pool"],
      fearless_freddy: ["champ_pool"],
      draft_diversity: ["champ_pool"],
      signature_picks: ["champ_pool"],
      action_packed: ["team_kills"],
      clown_fiesta: ["team_kills"],
      bloodbath: ["team_kills"],
      objective_hunters: ["objectives"],
      object_oriented: ["objectives"],
      dragon_tamers: ["objectives"],
      baron_bosses: ["objectives"],
      map_watchers: ["vision"],
      all_seeing: ["vision"],
      vision_squad: ["vision"],
      making_the_dream_work: ["team_kills", "champ_pool"],
      tower_topplers: ["turret_dpm"],
      tower_pressure: ["turret_dpm"],
      siege_engine: ["turret_dpm"],
      lane_diff: ["gd15"],
      lane_diffs: ["gd15"],
      speedrunners: ["avg_game"],
      play_slow: ["avg_game"],
      play_slow_scale: ["avg_game"],
      late_game_grinders: ["avg_game"],
      fast_paced: ["avg_game"],
      first_blood_squad: ["first_blood"],
      blue_side_specialist: ["side_wr"],
      red_side_specialist: ["side_wr"],
      blue_side_specialists: ["side_wr"],
      red_side_specialists: ["side_wr"],
      side_comfort: ["side_wr"],
    };

    const buildTeamIdentityFallbacks = (
      tm: TeamMetrics,
      regTm: TeamMetrics | null,
      rosterCards?: PlayerRunbackCardData[]
    ): { sup: RunbackSuperlative; score: number }[] => {
      const opts: { sup: RunbackSuperlative; score: number }[] = [];
      if (tm.uniqueChamps > 0) {
        opts.push({
          sup: {
            id: "deep_draft_bag",
            title: "Wide Pools",
            proof: `${tm.uniqueChamps} unique champions played across ${gamesWord(tm.games)}`,
            iconKey: "users",
            category: "draft",
          },
          score: evalTeamMetric(
            regTm,
            tm,
            (x) => computeRarefiedUniqueChamps(x.champCounts, teamRarefactionPicks),
            distChamps
          ).z,
        });
      }
      if (tm.totalKills > 0) {
        opts.push({
          sup: {
            id: "action_packed",
            title: "Action-Packed",
            proof: `${tm.totalKills} team kills (${tm.killsPerMin.toFixed(2)} combined kills/min)`,
            iconKey: "flame",
            category: "action",
          },
          score: evalTeamMetric(regTm, tm, (x) => x.killsPerMin, distKillsMin).z,
        });
      }
      if (tm.totalDragons + tm.totalBarons > 0) {
        opts.push({
          sup: {
            id: "objective_hunters",
            title: "Objective Hunters",
            proof: `${tm.totalDragons} dragons & ${tm.totalBarons} barons secured`,
            iconKey: "flame",
            category: "objectives",
          },
          score: evalTeamMetric(regTm, tm, (x) => x.objectivesPerGame, distObj).z,
        });
      }
      if (tm.visionPerMin > 0) {
        opts.push({
          sup: {
            id: "map_watchers",
            title: "We Can See Everything",
            proof: `${tm.visionPerMin.toFixed(1)} team vision/min across ${gamesWord(tm.games)}`,
            iconKey: "eye",
            category: "vision",
          },
          score: evalTeamMetric(regTm, tm, (x) => x.visionPerMin, distVis).z,
        });
      }
      const repeatedChamps = tm.topChampions.filter((c) => c.games >= 3);
      if (repeatedChamps.length >= 2) {
        const picked = repeatedChamps
          .slice(0, 3)
          .map((c) => `${c.name} (${c.games}g)`);
        const listStr =
          picked.length === 3
            ? `${picked[0]}, ${picked[1]} & ${picked[2]}`
            : `${picked[0]} & ${picked[1]}`;
        opts.push({
          sup: {
            id: "signature_picks",
            title: "Signature Picks",
            proof: `Go-to champs: ${listStr}`,
            iconKey: "sparkles",
            category: "draft",
          },
          score: 0.15,
        });
      }
      if (rosterCards && rosterCards.length > 0) {
        const bestLeader = [...rosterCards]
          .filter((p) => p.games >= Math.max(2, Math.floor(tm.games * 0.4)))
          .sort((a, b) => b.roleRating - a.roleRating)[0];
        if (bestLeader) {
          const kdaTile = bestLeader.coreStats.find((s) =>
            s.label.toLowerCase().includes("kda")
          );
          const kdaNum = kdaTile ? Number.parseFloat(kdaTile.value) : 0;
          const leaderProof =
            bestLeader.roleRating > 50
              ? `${bestLeader.displayName} led the roster (${bestLeader.roleRating.toFixed(1)} rating)`
              : Number.isFinite(kdaNum) && kdaNum >= 2.0
              ? `${bestLeader.displayName} led the roster (${kdaTile!.value} KDA)`
              : null;
          if (leaderProof) {
            opts.push({
              sup: {
                id: "squad_leader",
                title: "Squad Leader",
                proof: leaderProof,
                iconKey: "crown",
                category: "carry",
              },
              score: 0.22,
            });
          }
        }
      }
      if (tm.turretDpm > 0) {
        opts.push({
          sup: {
            id: "tower_pressure",
            title: "Tower Pressure",
            proof: `${Math.round(tm.turretDpm)} turret dmg/min across ${gamesWord(tm.games)}`,
            iconKey: "tower",
            category: "siege",
          },
          score: evalTeamMetric(regTm, tm, (x) => x.turretDpm, distTur).z,
        });
      }
      if (tm.lateGames >= 2 || tm.avgGameMin >= 32) {
        opts.push({
          sup: {
            id: "late_game_grinders",
            title: "Late-Game Grinders",
            proof:
              tm.lateGames >= 2
                ? `${tm.lateGames} games past 35 min \u2022 avg ${formatClock(tm.avgGameMin * 60)}`
                : `Avg game ${formatClock(tm.avgGameMin * 60)} across ${gamesWord(tm.games)}`,
            iconKey: "clock",
            category: "pace",
          },
          score: 0.05,
        });
      } else if (tm.avgGameMin > 0 && tm.avgGameMin <= 29) {
        opts.push({
          sup: {
            id: "fast_paced",
            title: "Fast-Paced",
            proof: `Avg game ${formatClock(tm.avgGameMin * 60)} across ${gamesWord(tm.games)}`,
            iconKey: "zap",
            category: "pace",
          },
          score: 0.05,
        });
      }
      const blueSideWr = tm.blueGames >= 3 ? (tm.blueWins / tm.blueGames) * 100 : -1;
      const redSideWr = tm.redGames >= 3 ? (tm.redWins / tm.redGames) * 100 : -1;
      if (blueSideWr >= 50 && blueSideWr >= redSideWr) {
        opts.push({
          sup: {
            id: "side_comfort",
            title: "Blue Side Comfort",
            proof: `${tm.blueWins}W-${Math.max(0, tm.blueGames - tm.blueWins)}L on Blue Side`,
            iconKey: "shield",
            category: "pace",
          },
          score: 0.1,
        });
      } else if (redSideWr >= 50) {
        opts.push({
          sup: {
            id: "side_comfort",
            title: "Red Side Comfort",
            proof: `${tm.redWins}W-${Math.max(0, tm.redGames - tm.redWins)}L on Red Side`,
            iconKey: "shield",
            category: "pace",
          },
          score: 0.1,
        });
      }
      return opts;
    };

    const getRosterCardsForTeam = (tid: string): PlayerRunbackCardData[] =>
      [...playerCards, ...ineligibleCards]
        .filter((p) => p.teamId === tid)
        .sort(
          (a, b) =>
            (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9) ||
            b.games - a.games
        );

    // Positive-volume/style fallback for teams that cleared 0 standard superlatives
    const usedFallbackTeamSupIds = new Map<string, number>();
    for (const tid of remainingTeams) {
      const tm = teamMetricsList.find((x) => x.team.teamId === tid);
      if (!tm) continue;
      const regTm = teamRegMetricsById.get(tid) ?? null;
      const fallbackOptions = buildTeamIdentityFallbacks(
        tm,
        regTm,
        getRosterCardsForTeam(tid)
      );
      fallbackOptions.sort(
        (a, b) =>
          b.score -
          (usedFallbackTeamSupIds.get(b.sup.id) ?? 0) * 0.75 -
          (a.score - (usedFallbackTeamSupIds.get(a.sup.id) ?? 0) * 0.75)
      );
      if (fallbackOptions[0]) {
        assignedTeamSup.set(tid, fallbackOptions[0].sup);
        usedFallbackTeamSupIds.set(
          fallbackOptions[0].sup.id,
          (usedFallbackTeamSupIds.get(fallbackOptions[0].sup.id) ?? 0) + 1
        );
      }
    }

    const teamCards: TeamRunbackCardData[] = teamMetricsList
      .map((tm) => {
        const tid = tm.team.teamId;
        const ed = getTeamEdition(tid);
        const seed = seedByTeamId.get(tid) ?? null;
        const formatOrdinal = (n: number): string => {
          const mod100 = n % 100;
          if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
          const mod10 = n % 10;
          if (mod10 === 1) return `${n}st`;
          if (mod10 === 2) return `${n}nd`;
          if (mod10 === 3) return `${n}rd`;
          return `${n}th`;
        };
        const teamNameLower = tm.team.teamName.toLowerCase();
        const teamPlayoffRounds = divPlayoffSeries
          .filter(
            (ps) =>
              ps.teamAId === tid ||
              ps.teamBId === tid ||
              ps.teamAName.toLowerCase() === teamNameLower ||
              ps.teamBName.toLowerCase() === teamNameLower
          )
          .sort((a, b) => (b.roundOrder ?? 0) - (a.roundOrder ?? 0));
        const lastPlayoffRound = teamPlayoffRounds[0]?.roundLabel?.trim() || null;

        const placementLine =
          ed.edition === "champion"
            ? isRegularOnly
              ? "1st Place"
              : "Champions"
            : ed.edition === "runner_up"
            ? isRegularOnly
              ? "2nd Place"
              : "Finalist"
            : lastPlayoffRound
            ? lastPlayoffRound
            : seed !== null
            ? `${formatOrdinal(seed)} Place`
            : div.name;

        const finalPlacementLabel =
          ed.edition === "champion"
            ? isRegularOnly
              ? "#1 Finish"
              : "Finals Winner"
            : ed.edition === "runner_up"
            ? isRegularOnly
              ? "#2 Finish"
              : "Finals Runner-Up"
            : seed !== null
            ? `#${seed} Seed`
            : div.name;

        const rosterCards = [...playerCards, ...ineligibleCards]
          .filter((p) => p.teamId === tid)
          .sort(
            (a, b) =>
              (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9) ||
              b.games - a.games
          );
        const starters: TeamRunbackStarter[] = rosterCards.slice(0, 5).map((p) => ({
          playerKey: p.playerKey,
          displayName: p.displayName,
          role: p.role,
          qualified: p.qualified,
          signatureChampionName: p.signatureChampion?.name ?? null,
        }));

        const gameMinDeltaSec = Math.round((tm.avgGameMin - distGameMin.mean) * 60);
        const gameMinDeltaText =
          Math.abs(gameMinDeltaSec) < 15
            ? "right on div avg"
            : gameMinDeltaSec < 0
            ? `${formatClock(Math.abs(gameMinDeltaSec))} faster than div avg`
            : `${formatClock(gameMinDeltaSec)} longer than div avg`;

        const primaryTeamSup: RunbackSuperlative = assignedTeamSup.get(tid) ?? {
          id: "making_the_dream_work",
          title: "Making the Dream Work",
          proof: `${tm.totalKills} team kills • ${tm.uniqueChamps} unique champs across ${gamesWord(tm.games)}`,
          iconKey: "users",
          category: "fallback",
        };
        const seenTeamSupIds = new Set<string>([primaryTeamSup.id]);
        const seenTeamSupFamilies = new Set<string>(
          TEAM_SUP_COVERED_FAMILIES[primaryTeamSup.id] ?? []
        );
        const secondaryTeamSups: RunbackSuperlative[] = [];
        const teamCandsSorted = teamCandidates
          .filter((c) => c.teamId === tid && c.score >= 0.35)
          .sort((a, b) => b.score - a.score);
        for (const cand of teamCandsSorted) {
          if (seenTeamSupIds.has(cand.superlative.id)) continue;
          seenTeamSupIds.add(cand.superlative.id);
          for (const fam of TEAM_SUP_COVERED_FAMILIES[cand.superlative.id] ?? []) {
            seenTeamSupFamilies.add(fam);
          }
          secondaryTeamSups.push(cand.superlative);
          if (secondaryTeamSups.length >= 3) break;
        }
        if (secondaryTeamSups.length < 3) {
          const regTm = teamRegMetricsById.get(tid) ?? null;
          const identityPool = buildTeamIdentityFallbacks(tm, regTm, rosterCards).sort(
            (a, b) => b.score - a.score
          );
          for (const opt of identityPool) {
            if (seenTeamSupIds.has(opt.sup.id)) continue;
            const fams = TEAM_SUP_COVERED_FAMILIES[opt.sup.id] ?? [];
            if (fams.length > 0 && fams.some((f) => seenTeamSupFamilies.has(f))) {
              continue;
            }
            seenTeamSupIds.add(opt.sup.id);
            for (const fam of fams) seenTeamSupFamilies.add(fam);
            secondaryTeamSups.push(opt.sup);
            if (secondaryTeamSups.length >= 3) break;
          }
        }

        // Avoid duplicating the primary fallback superlative's metric inside coreStats or moneyballStat
        const primaryFallbackFamilies = new Set<string>();
        if (primaryTeamSup.id === "deep_draft_bag") {
          primaryFallbackFamilies.add("champ_pool");
        } else if (primaryTeamSup.id === "action_packed") {
          primaryFallbackFamilies.add("team_kills");
        } else if (primaryTeamSup.id === "objective_hunters") {
          primaryFallbackFamilies.add("objectives");
        } else if (primaryTeamSup.id === "map_watchers") {
          primaryFallbackFamilies.add("vision");
        } else if (primaryTeamSup.id === "making_the_dream_work") {
          primaryFallbackFamilies.add("team_kills");
          primaryFallbackFamilies.add("champ_pool");
        }

        const positiveTilePool: { family: string; tile: RunbackStatTile }[] = [];
        if (tm.winRate >= 50) {
          positiveTilePool.push({
            family: "win_rate",
            tile: {
              label: "Win Rate",
              value: `${Math.round(tm.winRate)}%`,
              subtext: `${tm.wins}W-${Math.max(0, tm.games - tm.wins)}L across ${gamesWord(tm.games)}`,
            },
          });
        }
        if (tm.teamKda >= 2.5) {
          positiveTilePool.push({
            family: "team_kda",
            tile: {
              label: "Team KDA",
              value: tm.teamKda.toFixed(1),
              subtext: `${(tm.totalKills / Math.max(1, tm.games)).toFixed(1)} kills / game`,
            },
          });
        }
        if (tm.uniqueChamps > 0) {
          positiveTilePool.push({
            family: "champ_pool",
            tile: {
              label: "Champ Pool",
              value: `${tm.uniqueChamps} champs`,
              subtext: `across ${gamesWord(tm.games)}`,
            },
          });
        }
        if (tm.totalKills > 0) {
          positiveTilePool.push({
            family: "team_kills",
            tile: {
              label: "Team Kills",
              value: `${tm.totalKills}`,
              subtext: `${(tm.totalKills / Math.max(1, tm.games)).toFixed(1)} kills / game`,
            },
          });
        }
        if (tm.totalDragons + tm.totalBarons > 0) {
          positiveTilePool.push({
            family: "objectives",
            tile: {
              label: "Objectives",
              value: `${tm.totalDragons + tm.totalBarons}`,
              subtext: `${tm.totalDragons} dragons • ${tm.totalBarons} barons`,
            },
          });
        }
        if (tm.visionPerMin > 0) {
          positiveTilePool.push({
            family: "vision",
            tile: {
              label: "Vision / Min",
              value: tm.visionPerMin.toFixed(1),
              subtext: "team vision score / min",
            },
          });
        }
        if (tm.turretDpm > 0) {
          positiveTilePool.push({
            family: "turret_dpm",
            tile: {
              label: "Turret DPM",
              value: `${Math.round(tm.turretDpm)}`,
              subtext: "team turret damage / min",
            },
          });
        }

        const pickedCoreEntries: { family: string; tile: RunbackStatTile }[] = [];
        const usedFamilies = new Set<string>(primaryFallbackFamilies);
        for (const entry of positiveTilePool) {
          if (pickedCoreEntries.length >= 2) break;
          if (usedFamilies.has(entry.family)) continue;
          usedFamilies.add(entry.family);
          pickedCoreEntries.push(entry);
        }
        // Safety fallback if fewer than 2 non-overlapping tiles exist
        for (const entry of positiveTilePool) {
          if (pickedCoreEntries.length >= 2) break;
          if (pickedCoreEntries.some((x) => x.family === entry.family)) continue;
          usedFamilies.add(entry.family);
          pickedCoreEntries.push(entry);
        }

        const avgGameTile: RunbackStatTile = {
          label: "Avg Game",
          value: formatClock(tm.avgGameMin * 60),
          subtext: gameMinDeltaText,
        };
        const teamCoreStats: RunbackStatTile[] = [
          ...pickedCoreEntries.map((x) => x.tile),
          avgGameTile,
        ];

        const coreLabelsLower = new Set(
          teamCoreStats.map((t) => t.label.toLowerCase())
        );
        const mbPool = teamMoneyballCandsMap.get(tid) ?? [];
        const pickedMoneyball =
          mbPool.find(
            (c) =>
              !usedFamilies.has(c.family) &&
              !coreLabelsLower.has(c.stat.label.toLowerCase())
          )?.stat ??
          mbPool.find(
            (c) => !coreLabelsLower.has(c.stat.label.toLowerCase())
          )?.stat ??
          (() => {
            const unusedTile = positiveTilePool.find(
              (x) =>
                !usedFamilies.has(x.family) &&
                !coreLabelsLower.has(x.tile.label.toLowerCase())
            );
            if (unusedTile) {
              return {
                label: unusedTile.tile.label,
                value: unusedTile.tile.value,
                deltaText: unusedTile.tile.subtext ?? `${gamesWord(tm.games)}`,
              };
            }
            return {
              label: "Games Played",
              value: `${tm.games}`,
              deltaText: `${tm.uniqueChamps} champs`,
            };
          })();

        const allTeamSupIds = new Set<string>([
          primaryTeamSup.id,
          ...secondaryTeamSups.map((s) => s.id),
        ]);
        const coveredTeamFamilies = new Set<string>(primaryFallbackFamilies);
        for (const sid of allTeamSupIds) {
          for (const fam of TEAM_SUP_COVERED_FAMILIES[sid] ?? []) {
            coveredTeamFamilies.add(fam);
          }
        }
        const teamKeyStatPills: RunbackStatTile[] = [];
        const seenTeamPillLabels = new Set<string>();
        const pushTeamPill = (tile: RunbackStatTile) => {
          const key = tile.label.toLowerCase();
          if (seenTeamPillLabels.has(key) || teamKeyStatPills.length >= 4) return;
          seenTeamPillLabels.add(key);
          teamKeyStatPills.push(tile);
        };
        for (const c of mbPool) {
          if (coveredTeamFamilies.has(c.family)) continue;
          pushTeamPill({
            label: c.stat.label,
            value: c.stat.value,
            subtext: c.stat.deltaText,
          });
        }
        for (const entry of positiveTilePool) {
          if (coveredTeamFamilies.has(entry.family)) continue;
          pushTeamPill(entry.tile);
        }
        if (!coveredTeamFamilies.has("avg_game")) {
          pushTeamPill(avgGameTile);
        }
        // Fallback fill if fewer than 4 remain after deduping
        for (const entry of positiveTilePool) {
          pushTeamPill(entry.tile);
        }
        pushTeamPill(avgGameTile);

        const divRecordDetails = getTeamRecordCalloutDetails(tm.team.teamName);
        const teamRecordDetails = mergeTeamOtherHighlights(
          tm.signatureGame,
          divRecordDetails,
          tm.winCandidates
        );

        return {
          teamId: tid,
          teamName: tm.team.teamName,
          logoUrl: tm.team.logoUrl,
          divisionId: div.id,
          divisionName: div.name,
          divisionLogoUrl: div.logo_url ?? null,
          divisionThemeKey: div.theme_key,
          leagueName,
          leagueLogoUrl,
          seasonName,
          seasonSlug,
          seed,
          divisionTeamCount,
          finalPlacementLabel,
          placementLine,
          edition: ed.edition,
          editionLabel: ed.teamLabel,
          scope: tm.scope,
          scopeLabel:
            tm.scope === "regular_and_playoffs"
              ? "Regular + Playoffs"
              : "Regular Season",
          seriesWins: tm.seriesWins,
          seriesLosses: tm.seriesLosses,
          games: tm.games,
          wins: tm.wins,
          losses: Math.max(0, tm.games - tm.wins),
          winRate: tm.winRate,
          avgGameMinutes: tm.avgGameMin,
          teamKda: tm.teamKda,
          starters,
          topChampions: tm.topChampions,
          superlative: primaryTeamSup,
          secondarySuperlatives: secondaryTeamSups,
          coreStats: teamCoreStats,
          moneyballStat: pickedMoneyball,
          signatureGame: tm.signatureGame,
          flashback: {
            recordCallout: getTeamRecordCallout(tm.team.teamName),
            recordCalloutDetail: teamRecordDetails[0] ?? null,
            recordCalloutDetails: teamRecordDetails,
            keyStatPills: teamKeyStatPills,
            championPoolSummary:
              tm.topChampions.length >= 2
                ? {
                    champions: tm.topChampions.slice(0, 4).map((c) => ({
                      name: formatChampionDisplayName(c.name),
                      games: c.games,
                      wins: c.wins,
                      winRate: c.games > 0 ? (c.wins / c.games) * 100 : 0,
                    })),
                  }
                : null,
            bestSeriesSummary: (() => {
              const showPlacement =
                tm.scope === "regular_and_playoffs" ||
                ed.edition === "champion" ||
                ed.edition === "runner_up" ||
                (seed !== null && seed <= Math.ceil(divisionTeamCount / 2));
              if (!showPlacement && tm.winRate < 50) {
                return `${div.name} • ${gamesWordTitle(tm.games)} Played`;
              }
              if (tm.seriesWins >= tm.seriesLosses) {
                return `${placementLine} • ${tm.seriesWins}W-${tm.seriesLosses}L`;
              }
              return showPlacement
                ? placementLine
                : `${div.name} • ${gamesWordTitle(tm.games)} Played`;
            })(),
          },
        };
      })
      .sort((a, b) => {
        const edRank = (e: RunbackEdition) =>
          e === "champion" ? 0 : e === "runner_up" ? 1 : 2;
        return (
          edRank(a.edition) - edRank(b.edition) ||
          (a.seed ?? 99) - (b.seed ?? 99) ||
          b.winRate - a.winRate
        );
      });

    const PLAYER_SUP_COVERED_LABELS: Record<string, string[]> = {
      damage_dealer: ["dpm", "dmg / min"],
      im_helping: ["dpm", "dmg / min", "kill part."],
      consistency_is_key: ["kda", "takedowns", "champ pool"],
      laning_larry: ["avg gd@15", "gd@15"],
      farmville: ["cs / min"],
      farm_machine: ["cs / min"],
      tower_melter: ["turret dpm"],
      vision_god: ["vision / min"],
      map_awareness: ["vision / min"],
      solo_killer: ["solo kills"],
      snowballer: ["solo kills", "first blood"],
      first_blood: ["first blood"],
      dmg_per_gold: ["dmg / gold"],
      scaling_monster: ["post-15 gd/m"],
      crowd_controller: ["cc / min"],
      brick_wall: ["mitigated / death"],
      target_banned: ["target banned"],
      champ_ocean: ["champ pool"],
      versatile: ["champ pool"],
      kill_participation: ["kill part."],
      born_fighter: ["takedowns"],
    };

    const teamById = new Map(teamCards.map((tc) => [tc.teamId, tc]));
    const attachTeamMeta = (pc: PlayerRunbackCardData) => {
      const wp = workingPlayers.find((w) => w.base.playerKey === pc.playerKey);
      const playerChamps = wp?.applicable.topChampions ?? [];
      const tbEntry = targetBanMap.get(pc.playerKey);
      const notableBannedChamps = tbEntry
        ? [...tbEntry.byChamp.entries()]
            .map(([name, count]) => ({
              name: formatChampionDisplayName(name),
              count,
              pct: Math.round((count / Math.max(1, pc.games)) * 100),
            }))
            .filter((b) => b.count >= 3 && b.pct >= 40)
            .sort((a, b) => b.count - a.count)
        : [];
      const playerPoolSummary: RunbackChampionPoolSummary | null =
        playerChamps.length >= 2 ||
        (playerChamps.length >= 1 && notableBannedChamps.length > 0)
          ? {
              champions: playerChamps.slice(0, 6).map((c) => ({
                name: formatChampionDisplayName(c.name),
                games: c.games,
                wins: c.wins,
                winRate: c.games > 0 ? (c.wins / c.games) * 100 : 0,
              })),
              bannedChamps:
                notableBannedChamps.length > 0 ? notableBannedChamps : undefined,
              comfortCallout:
                pc.signatureChampion.games >= 2
                  ? `${pc.signatureChampion.name} (${pc.signatureChampion.wins}W-${Math.max(
                      0,
                      pc.signatureChampion.games - pc.signatureChampion.wins
                    )}L)`
                  : null,
            }
          : null;

      const coveredLabels = new Set<string>();
      const allPlayerSupIds = [
        pc.superlative.id,
        ...(pc.secondarySuperlatives ?? []).map((s) => s.id),
      ];
      for (const sid of allPlayerSupIds) {
        for (const lbl of PLAYER_SUP_COVERED_LABELS[sid] ?? []) {
          coveredLabels.add(lbl);
        }
      }
      const playerKeyStatPills: RunbackStatTile[] = [];
      const seenPlayerLabels = new Set<string>();
      const pushPlayerPill = (tile: RunbackStatTile) => {
        const key = tile.label.toLowerCase();
        if (seenPlayerLabels.has(key) || playerKeyStatPills.length >= 4) return;
        seenPlayerLabels.add(key);
        playerKeyStatPills.push(tile);
      };
      for (const c of moneyballCandidatesByPlayerKey.get(pc.playerKey) ?? []) {
        if (coveredLabels.has(c.label.toLowerCase())) continue;
        pushPlayerPill({
          label: c.label,
          value: c.value,
          subtext: c.deltaText,
        });
      }
      for (const tile of pc.coreStats) {
        if (coveredLabels.has(tile.label.toLowerCase())) continue;
        pushPlayerPill(tile);
      }
      for (const tile of pc.coreStats) {
        pushPlayerPill(tile);
      }

      const existingOtherPlayerHighlights = pc.flashback?.otherPlayerHighlights;
      if (!pc.teamId) {
        pc.flashback = {
          championPoolSummary: playerPoolSummary,
          keyStatPills: playerKeyStatPills,
          otherPlayerHighlights: existingOtherPlayerHighlights,
        };
        return;
      }
      const tc = teamById.get(pc.teamId);
      if (!tc) return;
      pc.flashback = {
        ...tc.flashback,
        championPoolSummary: playerPoolSummary,
        keyStatPills: playerKeyStatPills,
        otherPlayerHighlights: existingOtherPlayerHighlights,
      };
      const showTeamPlacement =
        tc.scope === "regular_and_playoffs" ||
        tc.edition === "champion" ||
        tc.edition === "runner_up" ||
        (tc.seed !== null &&
          (tc.divisionTeamCount
            ? tc.seed <= Math.ceil(tc.divisionTeamCount / 2)
            : true));
      pc.teamPlacementLine = showTeamPlacement
        ? tc.placementLine ?? tc.finalPlacementLabel
        : null;
    };
    for (const pc of playerCards) {
      attachTeamMeta(pc);
    }
    for (const pc of ineligibleCards) {
      attachTeamMeta(pc);
    }

    // 11. Isolated Read-Only Pass for Qualifying Sub Players
    // Evaluated strictly after all rostered player ratings, awards, peer baselines,
    // superlatives, division records, and team cards are finalized so subs never
    // mutate or take away from rostered achievements.
    const subPlayerCards: PlayerRunbackCardData[] = [];
    const divSubPlayersRaw = (sheetSummary.subPlayers ?? []).filter(
      (s) => s.divisionId === div.id && s.games > 0
    );
    if (divSubPlayersRaw.length > 0) {
      const divisionMedianRegGames =
        regPlayerGamesSorted.length > 0
          ? regPlayerGamesSorted[Math.floor(regPlayerGamesSorted.length / 2)]
          : 0;

      interface QualifyingSubEntry {
        sub: AggregatedPlayerStats;
        regularMatches: CompactRiotMatch[];
        playoffMatches: CompactRiotMatch[];
      }

      const qualifyingSubs: QualifyingSubEntry[] = [];
      for (const sub of divSubPlayersRaw) {
        const regularMatches = sub.matches.filter((m) => !isMatchPlayoff(m));
        const playoffMatches = sub.matches.filter((m) => isMatchPlayoff(m));
        const poSeriesCounts = new Map<string, Set<string>>();
        for (const m of playoffMatches) {
          const rawGid = m.matchId.replace(/^SCDL_/i, "");
          const sMeta = seriesMetaByGameId.get(rawGid);
          const sKey =
            sMeta?.seriesKey ||
            m.matchLabel?.trim() ||
            canonicalRoundKey(m.matchLabel, m.matchId);
          const gSet = poSeriesCounts.get(sKey) ?? new Set<string>();
          gSet.add(rawGid);
          poSeriesCounts.set(sKey, gSet);
        }
        let maxPlayoffSeriesGames = 0;
        for (const gSet of poSeriesCounts.values()) {
          if (gSet.size > maxPlayoffSeriesGames) {
            maxPlayoffSeriesGames = gSet.size;
          }
        }
        if (
          doesSubQualifyForRunback({
            regGames: regularMatches.length,
            poGames: playoffMatches.length,
            maxPlayoffSeriesGames,
            divisionMedianRegGames,
          })
        ) {
          qualifyingSubs.push({ sub, regularMatches, playoffMatches });
        }
      }

      if (qualifyingSubs.length > 0) {
        const allRegularSubs = filterPlayersByStage(
          sheetSummary.subPlayers ?? [],
          "regular"
        ).filter((p) => p.games > 0);
        const allPlayoffSubs = filterPlayersByStage(
          sheetSummary.subPlayers ?? [],
          "playoffs"
        ).filter((p) => p.games > 0);
        const divRegWithSubs = [
          ...divRegularRoster,
          ...allRegularSubs.filter((p) => p.divisionId === div.id),
        ];
        const divPoWithSubs = [
          ...divPlayoffRoster,
          ...allPlayoffSubs.filter((p) => p.divisionId === div.id),
        ];

        const frozenRegSubs = applyFrozenRatings(
          divRegWithSubs,
          sheetSummary.frozenRatings,
          div.id,
          "regular",
          true
        );
        const frozenPoSubs = applyFrozenRatings(
          divPoWithSubs,
          sheetSummary.frozenRatings,
          div.id,
          "playoffs",
          true
        );
        const regRatedWithSubs =
          frozenRegSubs ??
          computeRoleNormalizedRatings(divRegWithSubs, {
            anchorPool: [...allRegularRoster, ...allRegularSubs],
            anchorMeanWeight: 0.25,
            anchorSdWeight: 0.35,
            isEliminationOrShortBucket: seasonStructure === "bracket_only",
          });
        const poRatedWithSubs =
          frozenPoSubs ??
          computeRoleNormalizedRatings(divPoWithSubs, {
            anchorPool: divRegWithSubs,
            anchorMeanWeight: 0.6,
            anchorSdWeight: 0.6,
            isEliminationOrShortBucket: true,
          });

        const regSubByKey = new Map(
          regRatedWithSubs.map((p) => [p.playerKey, p])
        );
        const poSubByKey = new Map(
          poRatedWithSubs.map((p) => [p.playerKey, p])
        );

        const SUB_COVERED_LABELS: Record<string, string[]> = {
          ...PLAYER_SUP_COVERED_LABELS,
          vision_all: ["vision / min"],
          ward_warden: ["control wards"],
          solo_demon: ["solo kills"],
          bloodthirsty: ["first blood"],
          always_there: ["kill part."],
          setup_artist: ["assists / min"],
          maximum_value: ["dmg / gold"],
          boss_burner: ["obj. dpm"],
        };

        for (const { sub, regularMatches, playoffMatches } of qualifyingSubs) {
          const pk = sub.playerKey;
          const role = sub.role;
          const regOnlyAgg = rebuildPlayerWithMatches(sub, regularMatches);
          const poOnlyAgg = rebuildPlayerWithMatches(sub, playoffMatches);
          const rEntry = regSubByKey.get(pk);
          const pEntry = poSubByKey.get(pk);
          const rGames = rEntry?.games ?? 0;
          const pGames = pEntry?.games ?? 0;
          const totalStageGames = rGames + pGames;
          const subRating =
            totalStageGames > 0 && (rEntry || pEntry)
              ? Number(
                  (
                    ((rEntry ? rEntry.leagueRating * rGames : 0) +
                      (pEntry ? pEntry.leagueRating * pGames : 0)) /
                    totalStageGames
                  ).toFixed(1)
                )
              : sub.leagueRating;

          const normSubRiot = (sub.riotId || "")
            .replace(/\s+#/g, "#")
            .trim()
            .toLowerCase();
          const matchedSubMastery =
            subMasteryByKey?.[normSubRiot] ??
            subMasteryByKey?.[sub.riotId.trim().toLowerCase()] ??
            subMasteryByKey?.[sub.displayName.trim().toLowerCase()] ??
            sub.masteryTop4;

          const subCombPlayer: AggregatedPlayerStats = {
            ...sub,
            leagueRating: subRating,
            masteryTop4: matchedSubMastery,
          };
          const comb = computeDerivedMetrics(subCombPlayer);
          const reg = computeDerivedMetrics(rEntry ?? regOnlyAgg);
          const regRating = rEntry?.leagueRating ?? 0;
          const poRating = pEntry?.leagueRating ?? 0;

          const evalSubMetric = (
            getter: (d: PlayerDerivedMetrics) => number | null,
            invert = false
          ) => {
            const { mean, std } = getPeerStats(role, getter);
            const vReg = reg.games > 0 ? getter(reg) : null;
            const vComb = comb.games > 0 ? getter(comb) : null;
            const zReg = vReg !== null ? zScore(vReg, mean, std, invert) : -99;
            const zComb = vComb !== null ? zScore(vComb, mean, std, invert) : -99;
            const useComb = zComb >= zReg;
            const val = useComb ? vComb : vReg;
            const z = Math.max(zReg, zComb);
            return { val, z, mean, std };
          };

          const subCands: { sup: RunbackSuperlative; score: number }[] = [];
          const subMbCands: {
            label: string;
            value: string;
            deltaText: string;
            z: number;
          }[] = [];
          const addSubCand = (
            id: string,
            title: string,
            proof: string,
            iconKey: string,
            category: string,
            score: number
          ) => {
            subCands.push({
              sup: { id, title, proof, iconKey, category },
              score,
            });
          };

          // Individual gameplay achievements only (no MVPs, All-Pro, Target Banned, or Ironman)
          if (comb.pentas >= 1) {
            const proof =
              comb.pentas > 1
                ? `${comb.pentas} Pentakills this season (${comb.pentaChamps.join(", ")})`
                : `Pentakill on ${comb.pentaChamps[0] ?? formatChampionDisplayName(comb.topChampName)} (${comb.pentaRound ?? "Season"})`;
            addSubCand(
              "pentakill",
              "Pentakill Secured",
              proof,
              "flame",
              "prestige",
              6.8 + comb.pentas
            );
          }

          if (comb.steals >= 1) {
            const isMultiSteal = comb.steals >= 2;
            addSubCand(
              "smite_thief",
              "Smite Thief",
              `${comb.steals} stolen objective${comb.steals === 1 ? "" : "s"}`,
              "zap",
              "objectives",
              isMultiSteal ? 4.4 + comb.steals * 0.8 : 1.5
            );
          }

          const mk = evalSubMetric((d) => d.multikillsPerGame);
          if (comb.quadras > 0 || comb.triples >= 2) {
            const mkScore = Math.max(
              mk.val !== null ? mk.z : 0,
              1.3 + comb.quadras * 0.6 + comb.triples * 0.25
            );
            addSubCand(
              "multikill",
              "Multikill Machine",
              formatMultikillCounts(comb.quadras, comb.triples),
              "swords",
              "carry",
              mkScore
            );
          }

          const dmg = evalSubMetric((d) => d.dpm);
          if (role !== "support" && dmg.z > 0.45 && dmg.val !== null) {
            addSubCand(
              "damage_dealer",
              "Damage Dealer",
              `${Math.round(comb.dpm)} DPM • ${Math.round(comb.damageSharePct)}% team damage`,
              "flame",
              "carry",
              dmg.z
            );
          }

          const gd = evalSubMetric((d) => d.avgGoldDiff15);
          if (gd.val !== null && gd.val > 250 && gd.z > 0.45) {
            addSubCand(
              "laning_larry",
              "Laning Phase Larry",
              `${formatSignedInt(gd.val)} avg GD@15`,
              "trending_up",
              "laning",
              gd.z
            );
            subMbCands.push({
              label: "Avg GD@15",
              value: formatSignedInt(gd.val),
              deltaText: "gold diff @ 15 min",
              z: gd.z,
            });
          }

          const sk = evalSubMetric((d) => d.soloKillsPerGame);
          if (comb.soloKills >= 2 && sk.val !== null && sk.z > 0.45) {
            addSubCand(
              "solo_demon",
              "1v1 Demon",
              `${comb.soloKills} solo kills (${comb.soloKillsPerGame.toFixed(1)}/game)`,
              "swords",
              "laning",
              sk.z
            );
            subMbCands.push({
              label: "Solo Kills",
              value: `${comb.soloKills}`,
              deltaText: formatDeltaPct(sk.val, sk.mean),
              z: sk.z,
            });
          }

          const fb = evalSubMetric((d) => d.firstBloodPct);
          if (fb.val !== null && fb.val >= 25 && fb.z > 0.45) {
            addSubCand(
              "bloodthirsty",
              "Bloodthirsty",
              `First blood in ${Math.round(fb.val)}% of games`,
              "droplet",
              "laning",
              fb.z
            );
            subMbCands.push({
              label: "First Blood",
              value: `${Math.round(fb.val)}%`,
              deltaText: formatDeltaPct(fb.val, fb.mean),
              z: fb.z,
            });
          }

          const csm = evalSubMetric((d) => d.csPerMin);
          if (role !== "support" && csm.val !== null && csm.z > 0.45) {
            const diff = csm.val - csm.mean;
            const deltaSuffix =
              diff >= 0.1 ? ` (+${diff.toFixed(1)} vs role avg)` : "";
            addSubCand(
              "farmville",
              "Farmville, USA",
              `${csm.val.toFixed(1)} CS/min${deltaSuffix}`,
              "coins",
              "laning",
              csm.z
            );
          }

          const pl = evalSubMetric((d) =>
            d.hasPlatesData ? d.platesPerGame : null
          );
          if (comb.hasPlatesData && pl.val !== null && pl.val >= 1.5 && pl.z > 0.45) {
            addSubCand(
              "demolition_man",
              "Demolition Man",
              `${pl.val.toFixed(1)} turret plates/game`,
              "hammer",
              "laning",
              pl.z
            );
            subMbCands.push({
              label: "Plates / Game",
              value: pl.val.toFixed(1),
              deltaText: formatDeltaPct(pl.val, pl.mean),
              z: pl.z,
            });
          }

          const isVisionValuedRole = role === "support" || role === "jungle";
          const visionMinZ = isVisionValuedRole ? 0.45 : 1.1;
          const visionScoreMult = isVisionValuedRole ? 1.0 : 0.65;

          const vis = evalSubMetric((d) => d.visionPerMin);
          if (vis.val !== null && vis.z > visionMinZ) {
            addSubCand(
              "vision_all",
              "I Can See Everything",
              `${vis.val.toFixed(2)} vision/min (${formatDeltaPct(vis.val, vis.mean)})`,
              "eye",
              "vision",
              vis.z * visionScoreMult
            );
            if (role !== "support") {
              subMbCands.push({
                label: "Vision / Min",
                value: vis.val.toFixed(2),
                deltaText: formatDeltaPct(vis.val, vis.mean),
                z: vis.z * visionScoreMult,
              });
            }
          }

          const cw = evalSubMetric((d) =>
            d.hasControlWardsData ? d.controlWardsPerGame : null
          );
          if (
            comb.hasControlWardsData &&
            cw.val !== null &&
            cw.val >= 2 &&
            cw.z > visionMinZ
          ) {
            addSubCand(
              "ward_warden",
              "Ward Warden",
              `${cw.val.toFixed(1)} control wards/game`,
              "eye",
              "vision",
              cw.z * visionScoreMult
            );
            subMbCands.push({
              label: "Control Wards",
              value: `${cw.val.toFixed(1)}/g`,
              deltaText: formatDeltaPct(cw.val, cw.mean),
              z: cw.z * visionScoreMult,
            });
          }

          const obj = evalSubMetric((d) => d.objectiveDpm);
          if (obj.val !== null && obj.val > 150 && obj.z > 0.45) {
            addSubCand(
              "boss_burner",
              "Boss Burner",
              `${Math.round(obj.val)} objective DPM`,
              "flame",
              "objectives",
              obj.z
            );
            if (role !== "jungle") {
              subMbCands.push({
                label: "Obj. DPM",
                value: `${Math.round(obj.val)}`,
                deltaText: formatDeltaPct(obj.val, obj.mean),
                z: obj.z,
              });
            }
          }

          const tur = evalSubMetric((d) => d.turretDpm);
          if (tur.val !== null && tur.val > 80 && tur.z > 0.45) {
            addSubCand(
              "tower_melter",
              "Tower Melter",
              `${Math.round(tur.val)} turret DPM`,
              "tower",
              "objectives",
              tur.z
            );
            subMbCands.push({
              label: "Turret DPM",
              value: `${Math.round(tur.val)}`,
              deltaText: formatDeltaPct(tur.val, tur.mean),
              z: tur.z,
            });
          }

          const kp = evalSubMetric((d) => d.kpPct);
          if (kp.val !== null && kp.z > 0.45) {
            addSubCand(
              "always_there",
              "Always There",
              `${Math.round(kp.val)}% kill participation`,
              "users",
              "teamfight",
              kp.z
            );
          }

          const ast = evalSubMetric((d) => d.assistsPerMin);
          if (ast.val !== null && ast.z > 0.45) {
            addSubCand(
              "setup_artist",
              "Setup Artist",
              `${ast.val.toFixed(2)} assists/min (${comb.assistsPerGame.toFixed(1)}/g)`,
              "sparkles",
              "teamfight",
              ast.z
            );
            subMbCands.push({
              label: "Assists / Min",
              value: ast.val.toFixed(2),
              deltaText: formatDeltaPct(ast.val, ast.mean),
              z: ast.z,
            });
          }

          const dmgG = evalSubMetric((d) => d.dmgPerGold);
          if (
            role !== "support" &&
            dmgG.val !== null &&
            dmgG.val >= 1.75 &&
            dmgG.z > 0.5
          ) {
            addSubCand(
              "maximum_value",
              "Maximum Value",
              `${dmgG.val.toFixed(2)} damage per gold`,
              "flame",
              "damage",
              dmgG.z
            );
            subMbCands.push({
              label: "DMG / Gold",
              value: dmgG.val.toFixed(2),
              deltaText: formatDeltaPct(dmgG.val, dmgG.mean),
              z: dmgG.z,
            });
          }

          const p15Gd = evalSubMetric((d) => d.avgPostLaneGdPerMin);
          if (
            role !== "support" &&
            p15Gd.val !== null &&
            p15Gd.val >= 25 &&
            p15Gd.z > 0.5
          ) {
            addSubCand(
              "scaling_monster",
              "Scaling Monster",
              `+${Math.round(p15Gd.val)} gold diff/min post-15`,
              "trending_up",
              "laning",
              p15Gd.z
            );
            subMbCands.push({
              label: "Post-15 GD/m",
              value: `+${Math.round(p15Gd.val)}`,
              deltaText: "gold diff / min post-15",
              z: p15Gd.z,
            });
          }

          const cc = evalSubMetric((d) => (d.hasCcData ? d.ccPerMin : null));
          if (comb.hasCcData && cc.val !== null && cc.z > 0.45) {
            addSubCand(
              "crowd_controller",
              "Crowd Controller",
              `${cc.val.toFixed(1)} CC score/min`,
              "zap",
              "teamfight",
              cc.z
            );
            subMbCands.push({
              label: "CC / Min",
              value: cc.val.toFixed(1),
              deltaText: formatDeltaPct(cc.val, cc.mean),
              z: cc.z,
            });
          }

          const mit = evalSubMetric((d) => d.mitigatedPerDeath);
          if (mit.val !== null && mit.val > 2500 && mit.z > 0.45) {
            addSubCand(
              "brick_wall",
              "Brick Wall",
              `${(mit.val / 1000).toFixed(1)}k dmg mitigated/death`,
              "shield",
              "teamfight",
              mit.z
            );
            subMbCands.push({
              label: "Mitigated / Death",
              value: `${(mit.val / 1000).toFixed(1)}k`,
              deltaText: formatDeltaPct(mit.val, mit.mean),
              z: mit.z,
            });
          }

          const dth = evalSubMetric((d) => d.deathsPerGame, true);
          if (dth.val !== null && comb.kda >= 3.2 && dth.z > 0.5) {
            addSubCand(
              "hard_to_kill",
              "Hard to Kill",
              `${comb.deathsPerGame.toFixed(1)} deaths/game • ${comb.kda.toFixed(1)} KDA`,
              "shield",
              "teamfight",
              dth.z
            );
          }

          const divMetric = evalSubMetric((d) =>
            computeRarefiedUniqueChamps(d.champCounts, playerRarefactionK)
          );
          if (
            comb.uniqueChamps >= 3 &&
            divMetric.val !== null &&
            divMetric.z > 0.5
          ) {
            const depthDelta =
              divMetric.val > divMetric.mean
                ? formatDeltaPct(divMetric.val, divMetric.mean).replace(
                    "vs role avg",
                    "depth vs role avg"
                  )
                : `across ${gamesWord(comb.games)}`;
            addSubCand(
              "champ_ocean",
              "Champ Ocean",
              `${comb.uniqueChamps} unique champions across ${gamesWord(comb.games)}`,
              "users",
              "draft",
              divMetric.z
            );
            subMbCands.push({
              label: "Champ Pool",
              value: `${comb.uniqueChamps} champs`,
              deltaText: depthDelta,
              z: divMetric.z,
            });
          }

          if (
            comb.topChampGames >= 3 &&
            comb.topChampShare >= 0.42 &&
            comb.topChampWr >= 50
          ) {
            addSubCand(
              "signature_pick",
              "Signature Pick",
              `${comb.topChampGames} games on ${formatChampionDisplayName(comb.topChampName)} (${Math.round(comb.topChampWr)}% WR)`,
              "star",
              "draft",
              1.1 + comb.topChampShare
            );
          }

          const minUndefeated = medianGames >= 10 ? 3 : 2;
          if (comb.undefeatedChamp && comb.undefeatedChamp.wins >= minUndefeated) {
            addSubCand(
              "pocket_pick",
              "Pocket Pick",
              `Undefeated ${comb.undefeatedChamp.wins}-0 on ${formatChampionDisplayName(comb.undefeatedChamp.name)}`,
              "star",
              "draft",
              1.4 + comb.undefeatedChamp.wins * 0.25
            );
          }

          if (poOnlyAgg.games >= 2 && regOnlyAgg.games >= 2) {
            const ratingJump =
              poRating > 0 && regRating > 0 ? poRating - regRating : 0;
            const kdaJumpPct =
              regOnlyAgg.kda > 0
                ? Math.round(
                    ((poOnlyAgg.kda - regOnlyAgg.kda) / regOnlyAgg.kda) * 100
                  )
                : 0;
            const ratingQualifies = ratingJump >= 6.0;
            const kdaQualifies = kdaJumpPct >= 18;
            if (ratingQualifies || kdaQualifies) {
              const ratingZ = ratingQualifies
                ? 1.25 + Math.min(2.0, ratingJump / 6.0)
                : 0;
              const kdaZ = kdaQualifies
                ? 1.2 + Math.min(2.0, kdaJumpPct / 30)
                : 0;
              const useRating = ratingQualifies && ratingZ >= kdaZ;
              addSubCand(
                "clutched_up",
                "Clutched Up",
                useRating
                  ? `+${ratingJump.toFixed(1)} Rating jump in playoffs`
                  : `+${kdaJumpPct}% KDA jump in playoffs`,
                "trending_up",
                "clutch",
                Math.max(ratingZ, kdaZ)
              );
            }
          }

          subCands.sort((a, b) => b.score - a.score);
          subMbCands.sort((a, b) => b.z - a.z);

          const totalTakedowns = getPlayerTakedowns(subCombPlayer);
          const fallbackPool = buildPersonalFallbackOptions(
            comb,
            role,
            totalTakedowns
          ).sort((a, b) => b.score - a.score);

          const primarySubSup: RunbackSuperlative =
            subCands[0]?.sup ??
            fallbackPool[0]?.sup ?? {
              id: "consistency_is_key",
              title: "Consistency is Key",
              proof:
                comb.kda >= 2.5
                  ? `${comb.kda.toFixed(1)} KDA across ${gamesWord(comb.games)}`
                  : `${totalTakedowns} takedowns • ${comb.uniqueChamps} ${comb.uniqueChamps === 1 ? "champ" : "champs"} across ${gamesWord(comb.games)}`,
              iconKey: "award",
              category: "fallback",
            };

          const seenSubSupIds = new Set<string>([primarySubSup.id]);
          const secondarySubSups: RunbackSuperlative[] = [];
          for (const c of subCands) {
            if (c.score < 0.45 || seenSubSupIds.has(c.sup.id)) continue;
            seenSubSupIds.add(c.sup.id);
            secondarySubSups.push(c.sup);
            if (secondarySubSups.length >= 3) break;
          }
          if (secondarySubSups.length < 3) {
            for (const fbOpt of fallbackPool) {
              if (seenSubSupIds.has(fbOpt.sup.id)) continue;
              seenSubSupIds.add(fbOpt.sup.id);
              secondarySubSups.push(fbOpt.sup);
              if (secondarySubSups.length >= 3) break;
            }
          }

          const thirdStat: RunbackStatTile =
            role === "support"
              ? {
                  label: "Vision / Min",
                  value: comb.visionPerMin.toFixed(2),
                  subtext: comb.hasControlWardsData
                    ? `${comb.controlWardsPerGame.toFixed(1)} control wards / game`
                    : "vision score / min",
                }
              : role === "jungle"
              ? {
                  label: "Obj. DPM",
                  value: `${Math.round(comb.objectiveDpm)}`,
                  subtext: "objective damage / min",
                }
              : role === "top"
              ? comb.avgGoldDiff15 !== null && comb.avgGoldDiff15 >= 0
                ? {
                    label: "Avg GD@15",
                    value: formatSignedInt(comb.avgGoldDiff15),
                    subtext: "avg gold lead @ 15 min",
                  }
                : {
                    label: "CS / Min",
                    value: comb.csPerMin.toFixed(1),
                    subtext: "avg creep score / min",
                  }
              : {
                  label: "DPM",
                  value: `${Math.round(comb.dpm)}`,
                  subtext: `${Math.round(comb.damageSharePct)}% of team damage`,
                };

          const firstStat: RunbackStatTile =
            comb.kda >= 2.0
              ? {
                  label: "KDA",
                  value: comb.kda.toFixed(1),
                  subtext: `${subCombPlayer.killsPerGame.toFixed(1)} / ${subCombPlayer.deathsPerGame.toFixed(1)} / ${subCombPlayer.assistsPerGame.toFixed(1)} avg`,
                }
              : {
                  label: "Takedowns",
                  value: `${totalTakedowns}`,
                  subtext: `${(totalTakedowns / Math.max(1, comb.games)).toFixed(1)} kills & assists / game`,
                };

          const secondStat: RunbackStatTile =
            comb.kpPct >= 50
              ? {
                  label: "Kill Part.",
                  value: `${Math.round(comb.kpPct)}%`,
                  subtext: `of team kills (${gamesWord(comb.games)})`,
                }
              : role !== "support" &&
                comb.turretDpm >= 120 &&
                thirdStat.label !== "Turret DPM"
              ? {
                  label: "Turret DPM",
                  value: `${Math.round(comb.turretDpm)}`,
                  subtext: "avg turret damage / min",
                }
              : role !== "support" && thirdStat.label !== "CS / Min"
              ? {
                  label: "CS / Min",
                  value: comb.csPerMin.toFixed(1),
                  subtext: "avg creep score / min",
                }
              : {
                  label: "Vision / Min",
                  value: comb.visionPerMin.toFixed(2),
                  subtext: "vision score / min",
                };

          const coreStats: RunbackStatTile[] = [firstStat, secondStat, thirdStat];
          const topMb = subMbCands[0];
          const moneyballStat: RunbackMoneyballStat = topMb
            ? {
                label: topMb.label,
                value: topMb.value,
                deltaText: topMb.deltaText,
              }
            : role !== "support" && comb.dpm > 0
            ? {
                label: "DPM",
                value: `${Math.round(comb.dpm)}`,
                deltaText: gamesWord(comb.games),
              }
            : role === "support" && comb.visionPerMin > 0
            ? {
                label: "Vision / Min",
                value: comb.visionPerMin.toFixed(2),
                deltaText: gamesWord(comb.games),
              }
            : {
                label: "Champ Pool",
                value: `${comb.uniqueChamps} ${comb.uniqueChamps === 1 ? "champ" : "champs"}`,
                deltaText: gamesWord(comb.games),
              };

          // Signature champions (uses masteryTop4 when available, otherwise games -> wins -> KDA)
          const leagueChamps = subCombPlayer.topChampions.map((c) => ({
            name: c.name,
            games: c.games,
            wins: c.wins,
          }));
          const prioRanks = getPriorityPickRanks(
            leagueChamps,
            subCombPlayer.masteryTop4,
            "league"
          );
          const sigOrdered = sortLeagueChampionsBySignature(leagueChamps, {
            masteryTop4: subCombPlayer.masteryTop4,
            role,
          });
          const rankedChamps = [...sigOrdered].sort((a, b) => {
            const rA = prioRanks.get(a.name) ?? 999;
            const rB = prioRanks.get(b.name) ?? 999;
            if (rA !== rB) return rA - rB;
            return 0;
          });
          const firstChamp = rankedChamps[0] ?? {
            name: comb.topChampName,
            games: comb.topChampGames,
            wins: comb.topChampWins,
          };
          const secondChamp = rankedChamps[1] ?? null;

          const { bestGame, otherHighlights: otherPlayerHighlights } =
            pickPlayerHighlights(subCombPlayer, seriesMetaByGameId, teamLogoByName);

          // Unique teams played for across sub matches
          const teamNamesSeen = new Map<string, string>();
          for (const m of subCombPlayer.matches) {
            const tn = (m.teamName ?? "").trim();
            if (tn && !teamNamesSeen.has(tn.toLowerCase())) {
              teamNamesSeen.set(tn.toLowerCase(), tn);
            }
          }
          const uniqueTeamNames = [...teamNamesSeen.values()];
          const subTeamCount = uniqueTeamNames.length;
          const singleTeamName = subTeamCount === 1 ? uniqueTeamNames[0] : null;
          const singleTeamLogo = singleTeamName
            ? teamLogoByName.get(singleTeamName.toLowerCase()) ?? null
            : null;
          const subDisplayTeamName = singleTeamName
            ? `Sub \u2022 ${singleTeamName}`
            : subTeamCount > 1
            ? `Sub \u2022 ${subTeamCount} Teams`
            : "Substitute";

          const subPoolSummary: RunbackChampionPoolSummary | null =
            subCombPlayer.topChampions.length >= 2
              ? {
                  champions: subCombPlayer.topChampions.slice(0, 6).map((c) => ({
                    name: formatChampionDisplayName(c.name),
                    games: c.games,
                    wins: c.wins,
                    winRate: c.games > 0 ? (c.wins / c.games) * 100 : 0,
                  })),
                  comfortCallout:
                    firstChamp.games >= 2 &&
                    firstChamp.wins >= Math.max(0, firstChamp.games - firstChamp.wins)
                      ? `${formatChampionDisplayName(firstChamp.name)} (${firstChamp.wins}W-${Math.max(
                          0,
                          firstChamp.games - firstChamp.wins
                        )}L)`
                      : null,
                }
              : null;

          const coveredLabels = new Set<string>();
          for (const sid of [
            primarySubSup.id,
            ...secondarySubSups.map((s) => s.id),
          ]) {
            for (const lbl of SUB_COVERED_LABELS[sid] ?? []) {
              coveredLabels.add(lbl);
            }
          }
          const subKeyStatPills: RunbackStatTile[] = [];
          const seenSubPillLabels = new Set<string>();
          const pushSubPill = (tile: RunbackStatTile) => {
            const key = tile.label.toLowerCase();
            if (seenSubPillLabels.has(key) || subKeyStatPills.length >= 4) return;
            seenSubPillLabels.add(key);
            subKeyStatPills.push(tile);
          };
          for (const c of subMbCands) {
            if (coveredLabels.has(c.label.toLowerCase())) continue;
            pushSubPill({
              label: c.label,
              value: c.value,
              subtext: c.deltaText,
            });
          }
          for (const tile of coreStats) {
            if (coveredLabels.has(tile.label.toLowerCase())) continue;
            pushSubPill(tile);
          }
          for (const tile of coreStats) {
            pushSubPill(tile);
          }

          const urlKey = buildSubRunbackUrlKey({
            displayName: sub.displayName,
            divisionSlug: div.slug,
            role,
            includeDivision: activeDivisionCount > 1,
            usedKeys: usedSubUrlKeys,
            riotId: sub.riotId,
          });

          subPlayerCards.push({
            playerKey: pk,
            urlKey,
            isSub: true,
            subTeamCount,
            displayName: sub.displayName,
            riotId: sub.riotId,
            role,
            teamId: null,
            teamName: subDisplayTeamName,
            teamLogoUrl: singleTeamLogo,
            teamPlacementLine: null,
            divisionId: div.id,
            divisionName: div.name,
            divisionLogoUrl: div.logo_url ?? null,
            divisionThemeKey: div.theme_key,
            leagueName,
            leagueLogoUrl,
            seasonName,
            seasonSlug,
            cardNumber: 0,
            divisionCardTotal: allCardWorking.length,
            edition: "standard",
            editionLabel: "SUBSTITUTE",
            isAllPro: null,
            scope:
              playoffMatches.length > 0
                ? "regular_and_playoffs"
                : "regular_only",
            scopeLabel:
              regularMatches.length === 0
                ? "Playoffs"
                : playoffMatches.length > 0
                ? "Regular + Playoffs"
                : "Regular Season",
            playedRounds: 0,
            totalApplicableRounds: 0,
            qualified: true,
            games: comb.games,
            wins: comb.wins,
            losses: Math.max(0, comb.games - comb.wins),
            winRate: comb.games > 0 ? (comb.wins / comb.games) * 100 : 0,
            roleRating: subRating,
            roleRank: 0,
            roleTotal: 0,
            signatureChampion: {
              name: formatChampionDisplayName(firstChamp.name),
              games: firstChamp.games,
              wins: firstChamp.wins,
              winRate:
                firstChamp.games > 0
                  ? (firstChamp.wins / firstChamp.games) * 100
                  : 0,
            },
            secondarySignatureChampion: secondChamp
              ? {
                  name: formatChampionDisplayName(secondChamp.name),
                  games: secondChamp.games,
                  wins: secondChamp.wins,
                  winRate:
                    secondChamp.games > 0
                      ? (secondChamp.wins / secondChamp.games) * 100
                      : 0,
                }
              : null,
            superlative: primarySubSup,
            secondarySuperlatives: secondarySubSups,
            coreStats,
            moneyballStat,
            bestGame,
            flashback: {
              championPoolSummary: subPoolSummary,
              keyStatPills: subKeyStatPills,
              otherPlayerHighlights:
                otherPlayerHighlights.length > 0
                  ? otherPlayerHighlights
                  : undefined,
            },
          });
        }

        subPlayerCards.sort(
          (a, b) =>
            b.games - a.games ||
            b.roleRating - a.roleRating ||
            a.displayName.localeCompare(b.displayName)
        );
      }
    }

    divisionBundles.push({
      divisionId: div.id,
      divisionName: div.name,
      divisionSlug: div.slug,
      divisionThemeKey: div.theme_key,
      records,
      players: [...playerCards, ...subPlayerCards],
      ineligiblePlayers: ineligibleCards,
      teams: teamCards,
    });
  }

  const regularRoundsTarget = ctx.sheetConfig?.regularSeasonRounds ?? null;
  let isSeasonLikelyComplete = false;
  let completionReason: string | null = null;
  if (seasonStructure === "regular_only") {
    if (regularRoundsTarget !== null && maxRegularRound >= regularRoundsTarget) {
      isSeasonLikelyComplete = true;
      completionReason = `All ${regularRoundsTarget} regular rounds recorded`;
    }
  } else if (divisionsWithFinalsWinner.size > 0) {
    isSeasonLikelyComplete = true;
    completionReason = "Finals winner recorded";
  }

  return {
    divisions: divisionBundles,
    allPlayers: divisionBundles.flatMap((d) => d.players),
    allIneligiblePlayers: divisionBundles.flatMap((d) => d.ineligiblePlayers),
    allTeams: divisionBundles.flatMap((d) => d.teams),
    isSeasonLikelyComplete,
    completionReason,
  };
}
