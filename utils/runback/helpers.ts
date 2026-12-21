import type { CompactRiotMatch } from "@/utils/riotApi";
import {
  aggregatePlayerStats,
  type AggregatedPlayerStats,
  type RiotPlayerStatRow,
} from "@/utils/riotStatsAggregation";
import { formatChampionDisplayName } from "@/utils/formatters";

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

export const ROLE_ORDER: Record<string, number> = {
  top: 0,
  jungle: 1,
  mid: 2,
  bot: 3,
  support: 4,
};

export function canonicalRoundKey(
  matchLabel?: string | null,
  fallbackId?: string
): string {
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

export function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatDeltaPct(
  val: number,
  mean: number,
  scope: "role" | "div" = "role"
): string {
  const unit = scope === "div" ? "div avg" : "role avg";
  if (!Number.isFinite(mean) || Math.abs(mean) < 1e-6) return `above ${unit}`;
  const pct = Math.round(((val - mean) / Math.abs(mean)) * 100);
  return pct >= 0 ? `+${pct}% vs ${unit}` : `${pct}% vs ${unit}`;
}

export function formatSignedInt(n: number): string {
  const r = Math.round(n);
  return r >= 0 ? `+${r.toLocaleString("en-US")}` : r.toLocaleString("en-US");
}

export function computeMeanStd(values: number[]): { mean: number; std: number } {
  if (values.length === 0) return { mean: 0, std: 0 };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (values.length < 2) return { mean, std: 0 };
  const variance =
    values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / values.length;
  return { mean, std: Math.sqrt(variance) };
}

export function zScore(
  val: number,
  mean: number,
  std: number,
  invert = false
): number {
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

export function extractRoundNumber(matchLabel?: string | null): number | null {
  const raw = (matchLabel ?? "").trim();
  const m = raw.match(/^(?:round|week|r|w)\s*(\d+)/i);
  return m ? Number(m[1]) : null;
}

export function rebuildPlayerWithMatches(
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

export interface PlayerDerivedMetrics {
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

export function computeDerivedMetrics(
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
        const parts = (m.matchLabel || "")
          .split("_")
          .map((s) => s.trim())
          .filter(Boolean);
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

  const topBannedChamps = (targetBanInfo?.topChamps ?? [])
    .filter((c) => c.count >= 2)
    .slice(0, 2);
  const top1Count =
    topBannedChamps[0]?.count ?? targetBanInfo?.topChamp?.count ?? 0;
  const targetBans =
    topBannedChamps.reduce((sum, c) => sum + c.count, 0) ||
    (targetBanInfo?.total ?? 0);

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
    undefeatedChamp: undefeated
      ? { name: undefeated.name, wins: undefeated.wins }
      : null,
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
