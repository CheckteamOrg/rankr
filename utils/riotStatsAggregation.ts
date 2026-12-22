import type {
  ChampionMasteryEntry,
  CompactRiotMatch,
  SoloChampsByRole,
  SoloRoleCounts,
} from "@/utils/riotTypes";
export type {
  SoloChampsByRole,
  SoloChampSummary,
  SoloRoleCounts,
} from "@/utils/riotTypes";
import {
  formatChampionDisplayName,
  normalizeChampionKey,
} from "@/utils/formatters";
import { LEAGUE_ROLES } from "@/utils/roles";
import { getRoleArchetypePathWeights } from "@/utils/championArchetypes";

export interface RiotPlayerStatRow {
  player_key: string;
  riot_id: string;
  puuid: string | null;
  season_id: string | null;
  division_id: string | null;
  team_id: string | null;
  role: string | null;
  solo_tier: string | null;
  solo_rank: string | null;
  solo_lp: number | null;
  solo_wins: number | null;
  solo_losses: number | null;
  matches: CompactRiotMatch[];
  mastery_top4?: ChampionMasteryEntry[];
  solo_top_prio_by_role?: Record<string, string | null> | null;
  solo_champs_by_role?: SoloChampsByRole | null;
  solo_role_counts?: SoloRoleCounts | null;
  deep_synced_at?: string | null;
  sync_error: string | null;
  synced_at: string;
}

export interface OffroleStatus {
  severity: "yellow" | "red";
  assignedRolePct: number;
  assignedRoleGames: number;
  totalSoloGames: number;
  primarySoloRole: string | null;
  primarySoloPct: number;
  tooltip: string;
}

export interface AggregatedPlayerStats {
  playerKey: string;
  riotId: string;
  displayName: string;
  teamId: string | null;
  teamName: string;
  teamLogoUrl: string | null;
  divisionId: string | null;
  divisionName: string;
  role: string;
  altAccounts?: string[];
  isSub?: boolean;
  soloTier: string | null;
  soloRank: string | null;
  soloLp: number | null;
  rankScore: number;
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  kda: number;
  killsPerGame: number;
  deathsPerGame: number;
  assistsPerGame: number;
  csPerMin: number;
  dpm: number;
  gpm: number;
  visionPerMin: number;
  kpPct: number;
  damageSharePct: number;
  goldSharePct: number;
  avgGameMinutes: number;
  avgGoldDiff: number | null;
  avgGoldDiff15: number | null;
  avgPostLaneGdPerMin: number | null;
  soloKills: number;
  hasSoloKillsData: boolean;
  firstBloodPct: number | null;
  turretDpm: number;
  mitigatedPerMin: number;
  mitigatedPerDeath: number;
  objectiveDpm: number;
  ccPerMin: number;
  leagueRating: number;
  topChampions: { name: string; games: number; wins: number }[];
  masteryTop4: ChampionMasteryEntry[];
  matches: CompactRiotMatch[];
  soloChampsByRole?: SoloChampsByRole | null;
  soloTopPrioByRole?: Record<string, string | null> | null;
  offroleStatus?: OffroleStatus | null;
  syncedAt: string | null;
  deepSyncedAt: string | null;
  syncError: string | null;
}

export interface AggregatedTeamStats {
  teamId: string;
  teamName: string;
  logoUrl: string | null;
  divisionId: string;
  divisionName: string;
  players: AggregatedPlayerStats[];
  games: number;
  wins: number;
  seed?: number;
  seriesWins?: number;
  seriesLosses?: number;
  seriesStreak?: number;
  buchholzScore?: number;
  swissStatus?: "qualified" | "eliminated" | "active";
  winRate: number;
  avgKda: number;
  avgDpm: number;
  avgGpm: number;
  avgCsPerMin: number;
  avgGameMinutes: number;
  blueGames: number;
  blueWins: number;
  redGames: number;
  redWins: number;
  topChampions: { name: string; games: number; wins: number }[];
}

const TIER_ORDER: Record<string, number> = {
  CHALLENGER: 10000,
  GRANDMASTER: 9000,
  MASTER: 8000,
  DIAMOND: 7000,
  EMERALD: 6000,
  PLATINUM: 5000,
  GOLD: 4000,
  SILVER: 3000,
  BRONZE: 2000,
  IRON: 1000,
};

const DIV_ORDER: Record<string, number> = {
  I: 400,
  II: 300,
  III: 200,
  IV: 100,
};

export function computeRankScore(
  tier: string | null,
  rank: string | null,
  lp: number | null
): number {
  if (!tier) return 0;
  const base = TIER_ORDER[tier.toUpperCase()] ?? 0;
  const div = rank ? DIV_ORDER[rank.toUpperCase()] ?? 0 : 0;
  return base + div + (lp ?? 0);
}

export function aggregatePlayerStats(
  row: RiotPlayerStatRow | undefined,
  meta: {
    playerKey: string;
    riotId: string;
    teamId: string | null;
    teamName: string;
    teamLogoUrl: string | null;
    divisionId: string | null;
    divisionName: string;
    role: string;
    altAccounts?: string[];
    isSub?: boolean;
  }
): AggregatedPlayerStats {
  const rawMatches = Array.isArray(row?.matches) ? row.matches : [];
  const matches = rawMatches.map((m) => ({
    ...m,
    championName: formatChampionDisplayName(m.championName),
    ...(m.opponentChampion
      ? { opponentChampion: formatChampionDisplayName(m.opponentChampion) }
      : {}),
    ...(Array.isArray(m.bans)
      ? { bans: m.bans.map(formatChampionDisplayName) }
      : {}),
  }));
  const games = matches.length;
  const wins = matches.filter((m) => m.win).length;
  const losses = games - wins;

  let kills = 0;
  let deaths = 0;
  let assists = 0;
  let cs = 0;
  let dmg = 0;
  let gold = 0;
  let vision = 0;
  let totalSeconds = 0;
  let kpSum = 0;
  let dmgShareSum = 0;
  let goldShareSum = 0;
  let goldDiffSum = 0;
  let goldDiffCount = 0;
  let goldDiff15Sum = 0;
  let goldDiff15Count = 0;
  let postLaneGdPerMinSum = 0;
  let postLaneGdPerMinCount = 0;
  let soloKills = 0;
  let soloKillsCount = 0;
  let firstBloodCount = 0;
  let firstBloodGames = 0;
  let turretDmg = 0;
  let mitigatedDmg = 0;
  let objectiveDmg = 0;
  let ccScore = 0;

  const champMap = new Map<string, { games: number; wins: number }>();

  for (const m of matches) {
    kills += m.kills;
    deaths += m.deaths;
    assists += m.assists;
    cs += m.cs;
    dmg += m.totalDamageDealtToChampions;
    gold += m.goldEarned;
    vision += m.visionScore;
    totalSeconds += m.gameDuration;

    if (m.teamKills > 0) kpSum += (m.kills + m.assists) / m.teamKills;
    if (m.teamDamage > 0)
      dmgShareSum += m.totalDamageDealtToChampions / m.teamDamage;
    if (m.teamGold > 0) goldShareSum += m.goldEarned / m.teamGold;
    if (typeof m.goldDiff === "number" && Number.isFinite(m.goldDiff)) {
      goldDiffSum += m.goldDiff;
      goldDiffCount += 1;
    }
    if (typeof m.goldDiff15 === "number" && Number.isFinite(m.goldDiff15)) {
      goldDiff15Sum += m.goldDiff15;
      goldDiff15Count += 1;
      const mins = m.gameDuration / 60;
      if (
        typeof m.goldDiff === "number" &&
        Number.isFinite(m.goldDiff) &&
        mins > 16
      ) {
        const rawPost15 = (m.goldDiff - m.goldDiff15) / (mins - 15);
        const adjustedPost15 =
          typeof m.teammatesPostLaneGdPerMin === "number" &&
          Number.isFinite(m.teammatesPostLaneGdPerMin)
            ? rawPost15 - 0.5 * m.teammatesPostLaneGdPerMin
            : rawPost15;
        postLaneGdPerMinSum += adjustedPost15;
        postLaneGdPerMinCount += 1;
      }
    }
    if (typeof m.soloKills === "number" && Number.isFinite(m.soloKills)) {
      soloKills += m.soloKills;
      soloKillsCount += 1;
    }
    if (typeof m.firstBlood === "boolean") {
      firstBloodGames += 1;
      if (m.firstBlood) firstBloodCount += 1;
    }
    if (typeof m.damageDealtToTurrets === "number") {
      turretDmg += m.damageDealtToTurrets;
    }
    if (typeof m.damageSelfMitigated === "number") {
      mitigatedDmg += m.damageSelfMitigated;
    }
    if (typeof m.damageDealtToObjectives === "number") {
      objectiveDmg += m.damageDealtToObjectives;
    }
    if (typeof m.timeCCingOthers === "number" && Number.isFinite(m.timeCCingOthers)) {
      ccScore += m.timeCCingOthers;
    }

    const existing = champMap.get(m.championName) ?? { games: 0, wins: 0 };
    existing.games += 1;
    if (m.win) existing.wins += 1;
    champMap.set(m.championName, existing);
  }

  const totalMinutes = totalSeconds / 60;
  const topChampions = [...champMap.entries()]
    .map(([name, val]) => ({ name, ...val }))
    .sort((a, b) => b.games - a.games || b.wins - a.wins);

  const riotId = row?.riot_id || meta.riotId;
  const displayName = riotId.split("#")[0].trim() || riotId;

  return {
    playerKey: meta.playerKey,
    riotId,
    displayName,
    teamId: meta.teamId,
    teamName: meta.teamName,
    teamLogoUrl: meta.teamLogoUrl,
    divisionId: meta.divisionId,
    divisionName: meta.divisionName,
    role: meta.role,
    isSub: meta.isSub,
    ...(meta.altAccounts && meta.altAccounts.length > 0
      ? { altAccounts: meta.altAccounts }
      : {}),
    soloTier: row?.solo_tier ?? null,
    soloRank: row?.solo_rank ?? null,
    soloLp: row?.solo_lp ?? null,
    rankScore: computeRankScore(
      row?.solo_tier ?? null,
      row?.solo_rank ?? null,
      row?.solo_lp ?? null
    ),
    games,
    wins,
    losses,
    winRate: games > 0 ? (wins / games) * 100 : 0,
    kda: deaths > 0 ? (kills + assists) / deaths : kills + assists,
    killsPerGame: games > 0 ? kills / games : 0,
    deathsPerGame: games > 0 ? deaths / games : 0,
    assistsPerGame: games > 0 ? assists / games : 0,
    csPerMin: totalMinutes > 0 ? cs / totalMinutes : 0,
    dpm: totalMinutes > 0 ? dmg / totalMinutes : 0,
    gpm: totalMinutes > 0 ? gold / totalMinutes : 0,
    visionPerMin: totalMinutes > 0 ? vision / totalMinutes : 0,
    kpPct: games > 0 ? (kpSum / games) * 100 : 0,
    damageSharePct: games > 0 ? (dmgShareSum / games) * 100 : 0,
    goldSharePct: games > 0 ? (goldShareSum / games) * 100 : 0,
    avgGameMinutes: games > 0 ? totalMinutes / games : 0,
    avgGoldDiff: goldDiffCount > 0 ? goldDiffSum / goldDiffCount : null,
    avgGoldDiff15: goldDiff15Count > 0 ? goldDiff15Sum / goldDiff15Count : null,
    avgPostLaneGdPerMin:
      postLaneGdPerMinCount > 0
        ? postLaneGdPerMinSum / postLaneGdPerMinCount
        : null,
    soloKills,
    hasSoloKillsData: soloKillsCount > 0,
    firstBloodPct:
      firstBloodGames > 0 ? (firstBloodCount / firstBloodGames) * 100 : null,
    turretDpm: totalMinutes > 0 ? turretDmg / totalMinutes : 0,
    mitigatedPerMin: totalMinutes > 0 ? mitigatedDmg / totalMinutes : 0,
    mitigatedPerDeath:
      mitigatedDmg > 0 ? mitigatedDmg / Math.max(1, deaths + games) : 0,
    objectiveDpm: totalMinutes > 0 ? objectiveDmg / totalMinutes : 0,
    ccPerMin: totalMinutes > 0 ? ccScore / totalMinutes : 0,
    leagueRating: 0,
    topChampions,
    masteryTop4: Array.isArray(row?.mastery_top4)
      ? row.mastery_top4.map((m) => ({
          ...m,
          championName: formatChampionDisplayName(m.championName),
        }))
      : [],
    matches,
    syncedAt: row?.synced_at ?? null,
    deepSyncedAt: row?.deep_synced_at ?? null,
    syncError: row?.sync_error ?? null,
  };
}

const LEAGUE_TO_RIOT_POSITION: Record<string, string> = {
  top: "TOP",
  jungle: "JUNGLE",
  mid: "MIDDLE",
  bot: "BOTTOM",
  support: "UTILITY",
};

const RIOT_POSITION_LABEL: Record<string, string> = {
  TOP: "Top",
  JUNGLE: "Jungle",
  MIDDLE: "Mid",
  BOTTOM: "Bot",
  UTILITY: "Support",
};

export function computeSoloRoleCounts(
  matches: CompactRiotMatch[]
): SoloRoleCounts {
  const counts: SoloRoleCounts = {};
  for (const m of matches) {
    const pos = m.teamPosition?.toUpperCase();
    if (!pos || !(pos in RIOT_POSITION_LABEL)) continue;
    counts[pos] = (counts[pos] ?? 0) + 1;
  }
  return counts;
}

export function computeOffroleStatusFromCounts(
  countsList: Array<SoloRoleCounts | null | undefined>,
  assignedRole: string
): OffroleStatus | null {
  const targetPos = LEAGUE_TO_RIOT_POSITION[assignedRole.toLowerCase()];
  if (!targetPos) return null;

  const counts = new Map<string, number>();
  let total = 0;
  for (const rowCounts of countsList) {
    if (!rowCounts) continue;
    for (const [rawPos, rawCnt] of Object.entries(rowCounts)) {
      const pos = rawPos.toUpperCase();
      const cnt = Number(rawCnt) || 0;
      if (!(pos in RIOT_POSITION_LABEL) || cnt <= 0) continue;
      total += cnt;
      counts.set(pos, (counts.get(pos) ?? 0) + cnt);
    }
  }

  if (total < 5) return null;

  const assignedGames = counts.get(targetPos) ?? 0;
  const assignedRolePct = (assignedGames / total) * 100;
  if (assignedRolePct >= 50) return null;

  let primaryPos: string | null = null;
  let primaryGames = 0;
  for (const [pos, cnt] of counts.entries()) {
    if (cnt > primaryGames) {
      primaryGames = cnt;
      primaryPos = pos;
    }
  }

  const assignedLabel = RIOT_POSITION_LABEL[targetPos] ?? assignedRole;
  const primarySoloRole = primaryPos ? RIOT_POSITION_LABEL[primaryPos] ?? null : null;
  const primarySoloPct = total > 0 ? (primaryGames / total) * 100 : 0;
  const severity: "yellow" | "red" = assignedRolePct < 25 ? "red" : "yellow";

  const tooltip = `Assigned ${assignedLabel}, but only ${Math.round(
    assignedRolePct
  )}% (${assignedGames} of ${total} synced SoloQ games) are in ${assignedLabel}${
    primarySoloRole && primaryPos !== targetPos
      ? ` — most played: ${primarySoloRole} (${Math.round(primarySoloPct)}%)`
      : ""
  }.`;

  return {
    severity,
    assignedRolePct,
    assignedRoleGames: assignedGames,
    totalSoloGames: total,
    primarySoloRole,
    primarySoloPct,
    tooltip,
  };
}

/**
 * Detects whether a player's assigned league role accounts for <50% (yellow)
 * or <25% (red) of their synced SoloQ games (main + alts).
 */
export function computeOffroleStatus(
  matches: CompactRiotMatch[],
  assignedRole: string
): OffroleStatus | null {
  return computeOffroleStatusFromCounts([computeSoloRoleCounts(matches)], assignedRole);
}

export function computeSoloChampsByRole(
  matches: CompactRiotMatch[],
  limit = 7
): SoloChampsByRole {
  const byRole: SoloChampsByRole = {};
  for (const roleDef of LEAGUE_ROLES) {
    byRole[roleDef.key] = getRoleFilteredSoloChampions(matches, roleDef.key, limit);
  }
  return byRole;
}

/**
 * Returns top SoloQ champions filtered strictly to the player's league role
 * (when teamPosition is available on synced matches).
 */
export function getRoleFilteredSoloChampions(
  matches: CompactRiotMatch[],
  leagueRole: string,
  limit = 7
): { name: string; games: number; wins: number; winRate: number }[] {
  const targetPos = LEAGUE_TO_RIOT_POSITION[leagueRole.toLowerCase()];
  const positioned = matches.filter((m) => Boolean(m.teamPosition));
  const scoped =
    targetPos && positioned.length > 0
      ? matches.filter((m) => m.teamPosition?.toUpperCase() === targetPos)
      : matches;

  const champMap = new Map<string, { games: number; wins: number }>();
  for (const m of scoped) {
    const champName = formatChampionDisplayName(m.championName);
    const cur = champMap.get(champName) ?? { games: 0, wins: 0 };
    cur.games += 1;
    if (m.win) cur.wins += 1;
    champMap.set(champName, cur);
  }

  return [...champMap.entries()]
    .map(([name, val]) => ({
      name,
      games: val.games,
      wins: val.wins,
      winRate: (val.wins / val.games) * 100,
    }))
    .sort((a, b) => b.games - a.games || b.wins - a.wins)
    .slice(0, limit);
}

export function sortLeagueChampionsBySignature<
  T extends { name: string; games: number; wins: number }
>(
  champs: T[],
  opts?: {
    soloTopPrioChamp?: string | null;
    soloMatches?: CompactRiotMatch[];
    role?: string | null;
    masteryTop4?: { championName: string; championPoints: number }[];
  }
): T[] {
  if (champs.length <= 1) return [...champs];

  let soloTopKey = opts?.soloTopPrioChamp
    ? normalizeChampionKey(opts.soloTopPrioChamp)
    : "";
  if (!soloTopKey && opts?.soloMatches && opts.soloMatches.length > 0 && opts.role) {
    const soloChamps = getRoleFilteredSoloChampions(
      opts.soloMatches,
      opts.role,
      7
    );
    const soloPrio = getPriorityPickRanks(soloChamps, opts.masteryTop4, "solo");
    for (const [champ, rank] of soloPrio.entries()) {
      if (rank === 1) {
        soloTopKey = normalizeChampionKey(champ);
        break;
      }
    }
  }

  const masteryPoints = new Map<string, number>();
  for (const m of opts?.masteryTop4 ?? []) {
    masteryPoints.set(normalizeChampionKey(m.championName), m.championPoints);
  }

  return [...champs].sort((a, b) => {
    if (b.games !== a.games) return b.games - a.games;
    const wrDiff =
      (b.games > 0 ? b.wins / b.games : 0) -
      (a.games > 0 ? a.wins / a.games : 0);
    if (Math.abs(wrDiff) > 1e-6) return wrDiff;
    const aKey = normalizeChampionKey(a.name);
    const bKey = normalizeChampionKey(b.name);
    const aSolo = soloTopKey && aKey === soloTopKey ? 1 : 0;
    const bSolo = soloTopKey && bKey === soloTopKey ? 1 : 0;
    if (bSolo !== aSolo) return bSolo - aSolo;
    return (masteryPoints.get(bKey) ?? 0) - (masteryPoints.get(aKey) ?? 0);
  });
}

/**
 * Unified signature champion resolver used across Dashboard All-Pro cards,
 * Weekly Spotlights, and Broadcast Overlays:
 *  - Tier 1: #1 League Priority Pick from this season
 *  - Tier 2: Most-played / highest-WR champion actually played this season
 *            (tie-broken by Solo-Q priority pick, then Account Mastery points)
 *  - Tier 3: Solo-Q priority fallback only when 0 league games exist
 */
export function resolveSignatureChampion(params: {
  leagueChamps: { name: string; games: number; wins: number }[];
  masteryTop4?: { championName: string; championPoints: number }[];
  soloTopPrioChamp?: string | null;
  soloMatches?: CompactRiotMatch[];
  role?: string | null;
}): string | undefined {
  const { leagueChamps, masteryTop4, soloTopPrioChamp, soloMatches, role } =
    params;

  if (leagueChamps.length > 0) {
    const leaguePrio = getPriorityPickRanks(leagueChamps, masteryTop4, "league");
    for (const [champ, rank] of leaguePrio.entries()) {
      if (rank === 1) return champ;
    }
    const sorted = sortLeagueChampionsBySignature(leagueChamps, {
      soloTopPrioChamp,
      soloMatches,
      role,
      masteryTop4,
    });
    return sorted[0]?.name;
  }

  if (soloTopPrioChamp) return soloTopPrioChamp;
  if (soloMatches && soloMatches.length > 0 && role) {
    const soloChamps = getRoleFilteredSoloChampions(soloMatches, role, 7);
    const soloPrio = getPriorityPickRanks(soloChamps, masteryTop4, "solo");
    for (const [champ, rank] of soloPrio.entries()) {
      if (rank === 1) return champ;
    }
    return soloChamps[0]?.name;
  }
  return undefined;
}

export const RANKR_RATING_VERSION = "v2.3";

export interface FrozenStageRatings {
  /** Map of playerKey -> frozen leagueRating (starters only) */
  ratingsByPlayerKey: Record<string, number>;
  /** Map of playerKey -> frozen leagueRating (with subs included) */
  subRatingsByPlayerKey: Record<string, number>;
}

/** Keyed by scope ("all" or divisionId) -> stage ("regular" | "playoffs") */
export type FrozenRatingsMatrix = Record<
  string,
  Partial<Record<"regular" | "playoffs", FrozenStageRatings>>
>;

/**
 * Applies frozen pre-computed Rankr Ratings for a given scope/stage if present.
 * Returns null when no frozen matrix exists for that scope/stage so callers fall
 * back to live `computeRoleNormalizedRatings`.
 */
export function applyFrozenRatings(
  players: AggregatedPlayerStats[],
  frozenRatings: FrozenRatingsMatrix | undefined,
  scope: string,
  stage: "regular" | "playoffs",
  includeSubs = false
): AggregatedPlayerStats[] | null {
  if (!frozenRatings) return null;
  const entry = frozenRatings[scope]?.[stage];
  if (!entry) return null;
  return players.map((p) => {
    if (p.games <= 0) return { ...p, leagueRating: 0 };
    const frozenVal = includeSubs
      ? entry.subRatingsByPlayerKey[p.playerKey] ??
        entry.ratingsByPlayerKey[p.playerKey]
      : entry.ratingsByPlayerKey[p.playerKey];
    return {
      ...p,
      leagueRating: frozenVal ?? p.leagueRating,
    };
  });
}

export interface RoleRatingOptions {
  /** Optional broader reference pool (e.g., all divisions' Regular Season, or division Regular Season for Playoffs/Weekly). */
  anchorPool?: AggregatedPlayerStats[];
  /** Blend weight [0..1] for the anchor pool's mean (default 0). */
  anchorMeanWeight?: number;
  /** Blend weight [0..1] for the anchor pool's variance/SD (default 0). */
  anchorSdWeight?: number;
  /**
   * When true (Playoffs, Weekly, or elimination bracket buckets), cap the
   * full-confidence games threshold at 3 games so players eliminated early
   * aren't penalized relative to deep-run finalists.
   */
  isEliminationOrShortBucket?: boolean;
}

/**
 * Computes a role-normalized 0–100 composite rating (Rankr Rating v2.3).
 * Balances early laning (GD@15) and team-adjusted post-lane macro/scaling
 * (Post-15 GD/min, alpha = 0.5), evaluates 3/4-way playstyle flex paths per-game
 * using a 50/50 hybrid of champion class archetype weights and observed game flex
 * (with log-smoothed Mit/D and clean Jungle Playmaker), weights role baselines by
 * sample size, omits missing/zero-variance metrics gracefully, blends with a
 * broader season/division anchor pool, applies square-root damped composite-SD
 * calibration (damp = 0.5) for cross-role parity, and applies gentle one-sided
 * bucket-relative low-game smoothing (g_ref = max(3, 0.75 * avgRosterGames),
 * capped at 3 for elimination/short buckets).
 */
export function computeRoleNormalizedRatings(
  players: AggregatedPlayerStats[],
  options?: RoleRatingOptions
): AggregatedPlayerStats[] {
  type MatchRow = AggregatedPlayerStats["matches"][number];
  type MetricDef = {
    key: string;
    fn: (p: AggregatedPlayerStats) => number | null;
  };
  type GameMetricDef = {
    key: string;
    fn: (m: MatchRow) => number | null;
    aggFn: (p: AggregatedPlayerStats) => number | null;
  };
  type RoleTerm =
    | { kind: "single"; weight: number; metric: MetricDef }
    | {
        kind: "flex";
        weight: number;
        paths: { name: string; metrics: GameMetricDef[] }[];
      };

  const M: Record<string, MetricDef> = {
    logKDA: {
      key: "logKDA",
      fn: (p) => Math.log1p(Math.max(0, p.kda)),
    },
    kp: { key: "KP%", fn: (p) => p.kpPct },
    dpm: { key: "DPM", fn: (p) => p.dpm },
    dpg: { key: "DMG/G", fn: (p) => (p.gpm > 0 ? p.dpm / p.gpm : 0) },
    csm: { key: "CS/m", fn: (p) => p.csPerMin },
    gd15: { key: "GD@15", fn: (p) => p.avgGoldDiff15 },
    postGd: {
      key: "Post15GD/m",
      fn: (p) =>
        p.avgPostLaneGdPerMin ??
        (p.avgGoldDiff != null && p.avgGameMinutes > 0
          ? p.avgGoldDiff / p.avgGameMinutes
          : null),
    },
    objDpm: {
      key: "ObjDPM",
      fn: (p) => (p.objectiveDpm > 0 ? p.objectiveDpm : null),
    },
    vis: { key: "Vis/m", fn: (p) => p.visionPerMin },
    astMin: {
      key: "Ast/m",
      fn: (p) =>
        p.avgGameMinutes > 0 ? p.assistsPerGame / p.avgGameMinutes : 0,
    },
    fb: { key: "FB%", fn: (p) => p.firstBloodPct },
  };

  const GM: Record<string, GameMetricDef> = {
    turDpm: {
      key: "TurDPM",
      fn: (m) => {
        const mins = m.gameDuration / 60;
        return m.damageDealtToTurrets != null &&
          m.damageDealtToTurrets > 0 &&
          mins > 0
          ? m.damageDealtToTurrets / mins
          : null;
      },
      aggFn: (p) => (p.turretDpm > 0 ? p.turretDpm : null),
    },
    csm: {
      key: "CS/m",
      fn: (m) => {
        const mins = m.gameDuration / 60;
        return mins > 0 ? m.cs / mins : null;
      },
      aggFn: (p) => p.csPerMin,
    },
    dpg: {
      key: "DMG/G",
      fn: (m) =>
        m.goldEarned > 0 ? m.totalDamageDealtToChampions / m.goldEarned : null,
      aggFn: (p) => (p.gpm > 0 ? p.dpm / p.gpm : 0),
    },
    soloK: {
      key: "SoloK/g",
      fn: (m) =>
        typeof m.soloKills === "number" && Number.isFinite(m.soloKills)
          ? m.soloKills
          : null,
      aggFn: (p) =>
        p.hasSoloKillsData && p.games > 0 ? p.soloKills / p.games : null,
    },
    logMitPerDeath: {
      key: "logMit/D",
      fn: (m) =>
        m.damageSelfMitigated != null && m.damageSelfMitigated > 0
          ? Math.log1p(m.damageSelfMitigated / (m.deaths + 1.5))
          : null,
      aggFn: (p) => (p.mitigatedPerDeath > 0 ? p.mitigatedPerDeath : null),
    },
    dpm: {
      key: "DPM",
      fn: (m) => {
        const mins = m.gameDuration / 60;
        return mins > 0 ? m.totalDamageDealtToChampions / mins : null;
      },
      aggFn: (p) => p.dpm,
    },
    cc: {
      key: "CC/m",
      fn: (m) => {
        const mins = m.gameDuration / 60;
        return m.timeCCingOthers != null && m.timeCCingOthers > 0 && mins > 0
          ? m.timeCCingOthers / mins
          : null;
      },
      aggFn: (p) => (p.ccPerMin > 0 ? p.ccPerMin : null),
    },
    astMin: {
      key: "Ast/m",
      fn: (m) => {
        const mins = m.gameDuration / 60;
        return mins > 0 ? m.assists / mins : null;
      },
      aggFn: (p) =>
        p.avgGameMinutes > 0 ? p.assistsPerGame / p.avgGameMinutes : 0,
    },
    kpm: {
      key: "K/m",
      fn: (m) => {
        const mins = m.gameDuration / 60;
        return mins > 0 ? m.kills / mins : null;
      },
      aggFn: (p) =>
        p.avgGameMinutes > 0 ? p.killsPerGame / p.avgGameMinutes : 0,
    },
    negDeaths: {
      key: "-D/m",
      fn: (m) => {
        const mins = m.gameDuration / 60;
        return mins > 0 ? -(m.deaths / mins) : null;
      },
      aggFn: (p) =>
        p.avgGameMinutes > 0 ? -(p.deathsPerGame / p.avgGameMinutes) : 0,
    },
  };

  const ROLE_SCHEMA: Record<string, RoleTerm[]> = {
    top: [
      { kind: "single", weight: 1.5, metric: M.logKDA },
      { kind: "single", weight: 1.0, metric: M.postGd },
      { kind: "single", weight: 0.9, metric: M.kp },
      { kind: "single", weight: 0.8, metric: M.gd15 },
      {
        kind: "flex",
        weight: 1.25,
        paths: [
          { name: "Split", metrics: [GM.turDpm, GM.csm] },
          { name: "Carry", metrics: [GM.dpg, GM.soloK] },
          { name: "Frontline", metrics: [GM.logMitPerDeath] },
        ],
      },
    ],
    jungle: [
      { kind: "single", weight: 1.5, metric: M.logKDA },
      { kind: "single", weight: 1.25, metric: M.kp },
      { kind: "single", weight: 1.1, metric: M.objDpm },
      { kind: "single", weight: 0.75, metric: M.postGd },
      { kind: "single", weight: 0.75, metric: M.vis },
      { kind: "single", weight: 0.6, metric: M.gd15 },
      {
        kind: "flex",
        weight: 1.2,
        paths: [
          { name: "Carry", metrics: [GM.csm, GM.dpm] },
          { name: "Tank", metrics: [GM.logMitPerDeath, GM.cc] },
          { name: "Playmaker", metrics: [GM.astMin] },
        ],
      },
    ],
    mid: [
      { kind: "single", weight: 1.5, metric: M.logKDA },
      { kind: "single", weight: 1.0, metric: M.kp },
      { kind: "single", weight: 0.85, metric: M.gd15 },
      { kind: "single", weight: 0.85, metric: M.postGd },
      {
        kind: "flex",
        weight: 1.25,
        paths: [
          { name: "Control", metrics: [GM.dpg, GM.csm] },
          { name: "Assassin", metrics: [GM.soloK, GM.kpm] },
          { name: "Roam", metrics: [GM.astMin, GM.cc] },
        ],
      },
    ],
    bot: [
      { kind: "single", weight: 1.5, metric: M.logKDA },
      { kind: "single", weight: 1.0, metric: M.kp },
      { kind: "single", weight: 0.75, metric: M.dpm },
      { kind: "single", weight: 0.75, metric: M.dpg },
      { kind: "single", weight: 0.85, metric: M.gd15 },
      { kind: "single", weight: 0.85, metric: M.postGd },
      { kind: "single", weight: 0.75, metric: M.csm },
    ],
    support: [
      { kind: "single", weight: 1.5, metric: M.logKDA },
      { kind: "single", weight: 1.5, metric: M.kp },
      { kind: "single", weight: 1.25, metric: M.vis },
      { kind: "single", weight: 0.9, metric: M.astMin },
      { kind: "single", weight: 0.25, metric: M.fb },
      {
        kind: "flex",
        weight: 1.0,
        paths: [
          { name: "Tank", metrics: [GM.logMitPerDeath] },
          { name: "Playmaker", metrics: [GM.cc] },
          { name: "Peel", metrics: [GM.negDeaths] },
          { name: "Damage", metrics: [GM.dpg, GM.kpm] },
        ],
      },
    ],
  };

  const calcWeightedStats = (
    group: AggregatedPlayerStats[],
    fn: (p: AggregatedPlayerStats) => number | null
  ): { mean: number; sd: number } => {
    const entries: { val: number; w: number }[] = [];
    for (const p of group) {
      const val = fn(p);
      if (val != null && Number.isFinite(val)) {
        entries.push({ val, w: Math.min(p.games, 3) / 3 });
      }
    }
    const sumW = entries.reduce((a, e) => a + e.w, 0);
    if (sumW <= 0 || entries.length < 2) return { mean: 0, sd: 0 };
    const mean = entries.reduce((a, e) => a + e.val * e.w, 0) / sumW;
    const variance =
      entries.reduce((a, e) => a + e.w * (e.val - mean) ** 2, 0) / sumW;
    return { mean, sd: Math.sqrt(variance) };
  };

  const calcGameStats = (
    group: AggregatedPlayerStats[],
    fn: (m: MatchRow) => number | null
  ): { mean: number; sd: number } => {
    const vals: number[] = [];
    for (const p of group) {
      for (const m of p.matches) {
        const val = fn(m);
        if (val != null && Number.isFinite(val)) vals.push(val);
      }
    }
    if (vals.length < 2) return { mean: 0, sd: 0 };
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variance =
      vals.reduce((a, v) => a + (v - mean) ** 2, 0) / vals.length;
    return { mean, sd: Math.sqrt(variance) };
  };

  const activeByRole = new Map<string, AggregatedPlayerStats[]>();
  for (const p of players) {
    if (p.games <= 0) continue;
    const roleKey = (p.role || "").trim().toLowerCase();
    const list = activeByRole.get(roleKey) ?? [];
    list.push(p);
    activeByRole.set(roleKey, list);
  }

  const anchorByRole = new Map<string, AggregatedPlayerStats[]>();
  if (options?.anchorPool && options.anchorPool.length > 0) {
    for (const p of options.anchorPool) {
      if (p.games <= 0) continue;
      const roleKey = (p.role || "").trim().toLowerCase();
      const list = anchorByRole.get(roleKey) ?? [];
      list.push(p);
      anchorByRole.set(roleKey, list);
    }
  }

  const ancMeanW = options?.anchorPool?.length
    ? Math.max(0, Math.min(1, options.anchorMeanWeight ?? 0))
    : 0;
  const ancSdW = options?.anchorPool?.length
    ? Math.max(0, Math.min(1, options.anchorSdWeight ?? 0))
    : 0;

  const activeRosterGames = players
    .filter((p) => p.games > 0 && !p.isSub)
    .map((p) => p.games);
  const activeFallbackGames =
    activeRosterGames.length > 0
      ? activeRosterGames
      : players.filter((p) => p.games > 0).map((p) => p.games);
  const avgBucketGames =
    activeFallbackGames.length > 0
      ? activeFallbackGames.reduce((a, b) => a + b, 0) /
        activeFallbackGames.length
      : 3;
  const confidenceGamesRef = options?.isEliminationOrShortBucket
    ? 3
    : Math.max(3, 0.75 * avgBucketGames);

  const ratingByKey = new Map<string, number>();

  for (const [roleKey, group] of activeByRole.entries()) {
    const terms = ROLE_SCHEMA[roleKey] ?? ROLE_SCHEMA.mid;
    const anchorGroup = anchorByRole.get(roleKey) ?? group;
    const ref = anchorGroup.length >= 4 ? anchorGroup : group;
    const hasMatchRows = group.some((p) => p.matches.length > 0);

    const metricMap = new Map<string, { mean: number; sd: number }>();
    const refMetricMap = new Map<string, { mean: number; sd: number }>();
    const gameMetricMap = new Map<string, { mean: number; sd: number }>();
    const refGameMetricMap = new Map<string, { mean: number; sd: number }>();

    for (const t of terms) {
      if (t.kind === "single") {
        if (metricMap.has(t.metric.key)) continue;
        const loc = calcWeightedStats(group, t.metric.fn);
        const anc = calcWeightedStats(anchorGroup, t.metric.fn);
        refMetricMap.set(t.metric.key, calcWeightedStats(ref, t.metric.fn));
        if (loc.sd > 0 && anc.sd > 0) {
          metricMap.set(t.metric.key, {
            mean: (1 - ancMeanW) * loc.mean + ancMeanW * anc.mean,
            sd: Math.sqrt((1 - ancSdW) * loc.sd ** 2 + ancSdW * anc.sd ** 2),
          });
        } else {
          metricMap.set(t.metric.key, loc.sd > 0 ? loc : anc);
        }
      } else {
        for (const pathDef of t.paths) {
          for (const gm of pathDef.metrics) {
            if (hasMatchRows) {
              if (gameMetricMap.has(gm.key)) continue;
              const loc = calcGameStats(group, gm.fn);
              const anc = calcGameStats(anchorGroup, gm.fn);
              refGameMetricMap.set(gm.key, calcGameStats(ref, gm.fn));
              if (loc.sd > 0 && anc.sd > 0) {
                gameMetricMap.set(gm.key, {
                  mean: (1 - ancMeanW) * loc.mean + ancMeanW * anc.mean,
                  sd: Math.sqrt(
                    (1 - ancSdW) * loc.sd ** 2 + ancSdW * anc.sd ** 2
                  ),
                });
              } else {
                gameMetricMap.set(gm.key, loc.sd > 0 ? loc : anc);
              }
            } else {
              if (metricMap.has(gm.key)) continue;
              const loc = calcWeightedStats(group, gm.aggFn);
              const anc = calcWeightedStats(anchorGroup, gm.aggFn);
              refMetricMap.set(gm.key, calcWeightedStats(ref, gm.aggFn));
              if (loc.sd > 0 && anc.sd > 0) {
                metricMap.set(gm.key, {
                  mean: (1 - ancMeanW) * loc.mean + ancMeanW * anc.mean,
                  sd: Math.sqrt(
                    (1 - ancSdW) * loc.sd ** 2 + ancSdW * anc.sd ** 2
                  ),
                });
              } else {
                metricMap.set(gm.key, loc.sd > 0 ? loc : anc);
              }
            }
          }
        }
      }
    }

    const makeZ =
      (map: Map<string, { mean: number; sd: number }>) =>
      (
        p: AggregatedPlayerStats,
        key: string,
        fn: (p: AggregatedPlayerStats) => number | null
      ): number | null => {
        const st = map.get(key);
        if (!st || st.sd <= 0) return null;
        const val = fn(p);
        if (val == null || !Number.isFinite(val)) return null;
        return Math.max(-2.5, Math.min(2.5, (val - st.mean) / st.sd));
      };

    const makeGameZ =
      (map: Map<string, { mean: number; sd: number }>) =>
      (m: MatchRow, gm: GameMetricDef): number | null => {
        const st = map.get(gm.key);
        if (!st || st.sd <= 0) return null;
        const val = gm.fn(m);
        if (val == null || !Number.isFinite(val)) return null;
        return Math.max(-2.5, Math.min(2.5, (val - st.mean) / st.sd));
      };

    const zOf = makeZ(metricMap);
    const refZOf = makeZ(refMetricMap);
    const gameZOf = makeGameZ(gameMetricMap);
    const refGameZOf = makeGameZ(refGameMetricMap);

    const evalFlexPerGame = (
      gzFn: (m: MatchRow, gm: GameMetricDef) => number | null,
      p: AggregatedPlayerStats,
      term: Extract<RoleTerm, { kind: "flex" }>
    ): number | null => {
      const gameScores: number[] = [];
      for (const m of p.matches) {
        const byPath = new Map<string, number>();
        for (const pathDef of term.paths) {
          const zs = pathDef.metrics
            .map((gm) => gzFn(m, gm))
            .filter((v): v is number => v !== null);
          if (zs.length > 0) {
            byPath.set(
              pathDef.name,
              zs.reduce((a, b) => a + b, 0) / zs.length
            );
          }
        }
        if (byPath.size === 0) continue;

        const sortedVals = [...byPath.values()].sort((a, b) => b - a);
        const statScore =
          sortedVals.length === 1
            ? sortedVals[0]
            : sortedVals.length === 2
            ? 0.65 * sortedVals[0] + 0.35 * sortedVals[1]
            : 0.6 * sortedVals[0] + 0.25 * sortedVals[1] + 0.15 * sortedVals[2];

        const archWeights = getRoleArchetypePathWeights(
          roleKey,
          m.championName
        );
        let archScore = statScore;
        if (archWeights) {
          let archNum = 0;
          let archDen = 0;
          for (const [pName, pVal] of byPath.entries()) {
            const w = archWeights[pName] ?? 0;
            if (w > 0) {
              archNum += w * pVal;
              archDen += w;
            }
          }
          if (archDen > 0) archScore = archNum / archDen;
        }

        gameScores.push(0.5 * archScore + 0.5 * statScore);
      }
      if (gameScores.length === 0) return null;
      return gameScores.reduce((a, b) => a + b, 0) / gameScores.length;
    };

    const evalFlexAggregateFallback = (
      zFn: (
        p: AggregatedPlayerStats,
        key: string,
        fn: (p: AggregatedPlayerStats) => number | null
      ) => number | null,
      p: AggregatedPlayerStats,
      term: Extract<RoleTerm, { kind: "flex" }>
    ): number | null => {
      const scores: number[] = [];
      for (const pathDef of term.paths) {
        const zs = pathDef.metrics
          .map((gm) => zFn(p, gm.key, gm.aggFn))
          .filter((v): v is number => v !== null);
        if (zs.length > 0) {
          scores.push(zs.reduce((a, b) => a + b, 0) / zs.length);
        }
      }
      if (scores.length === 0) return null;
      scores.sort((a, b) => b - a);
      if (scores.length === 1) return scores[0];
      if (scores.length === 2) return 0.65 * scores[0] + 0.35 * scores[1];
      return 0.6 * scores[0] + 0.25 * scores[1] + 0.15 * scores[2];
    };

    const sdFloor = hasMatchRows ? 0.5 : 0.85;

    const buildFlexMeta = (
      zFn: (
        p: AggregatedPlayerStats,
        key: string,
        fn: (p: AggregatedPlayerStats) => number | null
      ) => number | null,
      gzFn: (m: MatchRow, gm: GameMetricDef) => number | null
    ) => {
      const fm = new Map<number, { mean: number; sd: number }>();
      terms.forEach((t, idx) => {
        if (t.kind !== "flex") return;
        const vals: { v: number; w: number }[] = [];
        for (const p of ref) {
          const v = hasMatchRows
            ? evalFlexPerGame(gzFn, p, t)
            : evalFlexAggregateFallback(zFn, p, t);
          if (v != null) {
            vals.push({ v, w: Math.min(p.games, 3) / 3 });
          }
        }
        const sw = vals.reduce((s, x) => s + x.w, 0);
        if (sw > 0 && vals.length >= 2) {
          const mean = vals.reduce((s, x) => s + x.v * x.w, 0) / sw;
          const sd = Math.sqrt(
            vals.reduce((s, x) => s + x.w * (x.v - mean) ** 2, 0) / sw
          );
          fm.set(idx, { mean, sd: Math.max(sdFloor, sd) });
        }
      });
      return fm;
    };

    const flexMeta = buildFlexMeta(zOf, gameZOf);
    const refFlexMeta = buildFlexMeta(refZOf, refGameZOf);

    const computeAvgZ = (
      zFn: (
        p: AggregatedPlayerStats,
        key: string,
        fn: (p: AggregatedPlayerStats) => number | null
      ) => number | null,
      gzFn: (m: MatchRow, gm: GameMetricDef) => number | null,
      fmMap: Map<number, { mean: number; sd: number }>,
      p: AggregatedPlayerStats
    ): number => {
      let sumWZ = 0;
      let totalW = 0;
      terms.forEach((t, idx) => {
        if (t.kind === "single") {
          const z = zFn(p, t.metric.key, t.metric.fn);
          if (z != null) {
            sumWZ += z * t.weight;
            totalW += t.weight;
          }
        } else {
          const raw = hasMatchRows
            ? evalFlexPerGame(gzFn, p, t)
            : evalFlexAggregateFallback(zFn, p, t);
          if (raw != null) {
            const fm = fmMap.get(idx);
            const zFlex = fm
              ? Math.max(-2.5, Math.min(2.5, (raw - fm.mean) / fm.sd))
              : raw;
            sumWZ += zFlex * t.weight;
            totalW += t.weight;
          }
        }
      });
      return totalW > 0 ? sumWZ / totalW : 0;
    };

    const refComp = ref.map((p) => ({
      v: computeAvgZ(refZOf, refGameZOf, refFlexMeta, p),
      w: Math.min(p.games, 3) / 3,
    }));
    const swComp = refComp.reduce((s, x) => s + x.w, 0);
    const compMean =
      swComp > 0 ? refComp.reduce((s, x) => s + x.v * x.w, 0) / swComp : 0;
    const compVar =
      swComp > 0
        ? refComp.reduce((s, x) => s + x.w * (x.v - compMean) ** 2, 0) / swComp
        : 0.66 ** 2;
    const compSd = Math.max(
      0.45,
      Math.sqrt((swComp * compVar + 4 * 0.66 ** 2) / (swComp + 4))
    );
    const effDiv = 0.66 * Math.sqrt(compSd / 0.66);

    for (const p of group) {
      const avgZ = computeAvgZ(zOf, gameZOf, flexMeta, p);
      const scaledZ = avgZ / effDiv;
      const confidence =
        scaledZ > 0
          ? Math.min(1, Math.pow(p.games / confidenceGamesRef, 0.35))
          : Math.min(1, Math.sqrt(p.games / 3));
      const rating =
        Math.round(
          Math.max(10, Math.min(99, 50 + 12.5 * scaledZ * confidence)) * 10
        ) / 10;
      ratingByKey.set(p.playerKey, rating);
    }
  }

  return players.map((p) => ({
    ...p,
    leagueRating: p.games > 0 ? ratingByKey.get(p.playerKey) ?? 50 : 0,
  }));
}

/**
 * Pre-computes exact Rankr Ratings for every scope ("all" + each division) and
 * stage ("regular" + "playoffs", plus unified bracket-only ratings) while full
 * per-game `matches[]` are still present on each player.
 */
export function computeStageRatingsMatrix(
  sheetPlayers: AggregatedPlayerStats[],
  sheetSubPlayers: AggregatedPlayerStats[],
  divisions: { id: string }[]
): {
  ratingsMatrix: FrozenRatingsMatrix;
  bracketRatingsByScope: Record<string, FrozenStageRatings>;
} {
  const allRegularRoster = filterPlayersByStage(sheetPlayers, "regular");
  const allRegularSubs = filterPlayersByStage(
    sheetSubPlayers,
    "regular"
  ).filter((p) => p.games > 0);
  const allPlayoffRoster = filterPlayersByStage(sheetPlayers, "playoffs");
  const allPlayoffSubs = filterPlayersByStage(
    sheetSubPlayers,
    "playoffs"
  ).filter((p) => p.games > 0);
  const allSubsActive = sheetSubPlayers.filter((p) => p.games > 0);

  const toMap = (list: AggregatedPlayerStats[]) => {
    const m: Record<string, number> = {};
    for (const p of list) {
      if (p.games > 0) m[p.playerKey] = p.leagueRating;
    }
    return m;
  };

  const scopes = ["all", ...divisions.map((d) => d.id)];
  const ratingsMatrix: FrozenRatingsMatrix = {};
  const bracketRatingsByScope: Record<string, FrozenStageRatings> = {};

  for (const scope of scopes) {
    const scopeFilter = (p: AggregatedPlayerStats) =>
      scope === "all" ? true : p.divisionId === scope;

    const regRoster = allRegularRoster.filter(scopeFilter);
    const regWithSubs = [...allRegularRoster, ...allRegularSubs].filter(
      scopeFilter
    );
    const poRoster = allPlayoffRoster.filter(scopeFilter);
    const poWithSubs = [...allPlayoffRoster, ...allPlayoffSubs].filter(
      scopeFilter
    );

    const ratedReg = computeRoleNormalizedRatings(regRoster, {
      anchorPool: allRegularRoster,
      anchorMeanWeight: 0.25,
      anchorSdWeight: 0.35,
    });
    const ratedRegSubs = computeRoleNormalizedRatings(regWithSubs, {
      anchorPool: [...allRegularRoster, ...allRegularSubs],
      anchorMeanWeight: 0.25,
      anchorSdWeight: 0.35,
    });

    const ratedPo = computeRoleNormalizedRatings(poRoster, {
      anchorPool: regRoster,
      anchorMeanWeight: 0.6,
      anchorSdWeight: 0.6,
      isEliminationOrShortBucket: true,
    });
    const ratedPoSubs = computeRoleNormalizedRatings(poWithSubs, {
      anchorPool: regWithSubs,
      anchorMeanWeight: 0.6,
      anchorSdWeight: 0.6,
      isEliminationOrShortBucket: true,
    });

    ratingsMatrix[scope] = {
      regular: {
        ratingsByPlayerKey: toMap(ratedReg),
        subRatingsByPlayerKey: toMap(ratedRegSubs),
      },
      playoffs: {
        ratingsByPlayerKey: toMap(ratedPo),
        subRatingsByPlayerKey: toMap(ratedPoSubs),
      },
    };

    const allScopeRoster = sheetPlayers.filter(scopeFilter);
    const allScopeWithSubs = [...sheetPlayers, ...allSubsActive].filter(
      scopeFilter
    );
    const ratedAll = computeRoleNormalizedRatings(allScopeRoster, {
      anchorPool: sheetPlayers,
      anchorMeanWeight: 0.25,
      anchorSdWeight: 0.35,
      isEliminationOrShortBucket: true,
    });
    const ratedAllSubs = computeRoleNormalizedRatings(allScopeWithSubs, {
      anchorPool: [...sheetPlayers, ...allSubsActive],
      anchorMeanWeight: 0.25,
      anchorSdWeight: 0.35,
      isEliminationOrShortBucket: true,
    });
    bracketRatingsByScope[scope] = {
      ratingsByPlayerKey: toMap(ratedAll),
      subRatingsByPlayerKey: toMap(ratedAllSubs),
    };
  }

  return { ratingsMatrix, bracketRatingsByScope };
}

export function formatMinutesSeconds(minutesDecimal: number): string {
  if (!Number.isFinite(minutesDecimal) || minutesDecimal <= 0) return "0:00";
  const totalSec = Math.round(minutesDecimal * 60);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

const PRIO_THRESHOLDS = {
  solo: {
    minTotalGames: 12,
    minChampGames: 4,
    minWr: 0.45,
    minShare: 0.14,
    minScore: 1.15,
  },
  league: {
    minTotalGames: 3,
    minChampGames: 2,
    minWr: 0.45,
    minShare: 0.1,
    minScore: 1.0,
  },
} as const;

/**
 * Computes up to 3 High Priority pick ranks (1 = highest, 3 = lowest) for a
 * player's champion pool using median-anchored play rate, win rate, and a
 * one-way log-mastery bonus. Returns an empty map if no champion qualifies.
 */
export function getPriorityPickRanks(
  champs: { name: string; games: number; wins: number }[],
  masteryTop4?: { championName: string; championPoints: number }[],
  mode: "solo" | "league" = "solo"
): Map<string, 1 | 2 | 3> {
  const t = PRIO_THRESHOLDS[mode];
  const result = new Map<string, 1 | 2 | 3>();
  const totalGames = champs.reduce((s, c) => s + c.games, 0);
  if (totalGames < t.minTotalGames || champs.length < 2) return result;

  const sortedCounts = champs.map((c) => c.games).sort((a, b) => a - b);
  const median = sortedCounts[Math.floor(sortedCounts.length / 2)];

  const masteryMap = new Map<string, number>();
  for (const m of masteryTop4 ?? []) {
    masteryMap.set(normalizeChampionKey(m.championName), m.championPoints);
  }

  const scored: { name: string; score: number }[] = [];
  for (const c of champs) {
    if (c.games < t.minChampGames) continue;
    const wr = c.wins / c.games;
    if (wr < t.minWr) continue;
    const share = c.games / totalGames;
    if (share < t.minShare) continue;

    const relToMedian = median > 0 ? c.games / median : 1;
    const wrScore = (wr - 0.5) * 1.5;
    const pts = masteryMap.get(normalizeChampionKey(c.name)) ?? 0;
    const masteryBonus =
      pts >= 100_000
        ? Math.min(0.25, 0.1 + Math.max(0, Math.log10(pts / 100_000)) * 0.15)
        : 0;

    const score =
      share * 2.5 + Math.min(2.2, relToMedian) * 0.35 + wrScore + masteryBonus;
    if (score >= t.minScore) {
      scored.push({ name: c.name, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  scored.slice(0, 3).forEach((entry, idx) => {
    result.set(entry.name, (idx + 1) as 1 | 2 | 3);
  });
  return result;
}

export function computeSoloTopPrioByRole(
  matches: CompactRiotMatch[],
  masteryTop4?: ChampionMasteryEntry[]
): Record<string, string | null> {
  const byRole: Record<string, string | null> = {};
  for (const roleDef of LEAGUE_ROLES) {
    const soloChamps = getRoleFilteredSoloChampions(matches, roleDef.key, 7);
    const soloPrio = getPriorityPickRanks(soloChamps, masteryTop4, "solo");
    let topChamp: string | null = null;
    for (const [champ, rank] of soloPrio.entries()) {
      if (rank === 1) {
        topChamp = champ;
        break;
      }
    }
    byRole[roleDef.key] = topChamp;
  }
  return byRole;
}

export function getPriorityPickClass(rank: 1 | 2 | 3 | undefined): string {
  if (rank === 1) return "border-[#ff5a52] bg-[#ff5a52]/20";
  if (rank === 2) return "border-[#ff5a52]/65 bg-[#ff5a52]/10";
  if (rank === 3) return "border-[#ff5a52]/40 bg-[#ff5a52]/5";
  return "";
}

export type StatsStageBucket = "regular" | "playoffs";

export function isPlayoffMatchLabel(
  matchLabel?: string | null,
  regularSeasonRounds?: number | null
): boolean {
  const raw = (matchLabel ?? "").trim();
  if (!raw) return false;
  const prefix = raw.split("_")[0].trim().toLowerCase();
  if (
    /(playoff|quarter|semi|final|bracket|upper|lower|losers|winners|elim|gauntlet|play-?in)/.test(
      prefix
    )
  ) {
    return true;
  }
  if (/^(po|qf|sf|gf|ub|lb|wb|wr|lr)\d*$/.test(prefix)) {
    return true;
  }
  if (
    typeof regularSeasonRounds === "number" &&
    Number.isFinite(regularSeasonRounds) &&
    regularSeasonRounds > 0
  ) {
    const roundNumMatch = prefix.match(/^(?:round|week|r|w)\s*(\d+)$/i);
    if (roundNumMatch && Number(roundNumMatch[1]) > regularSeasonRounds) {
      return true;
    }
  }
  return false;
}

export function isMatchPlayoff(match: {
  matchLabel?: string | null;
  isPlayoff?: boolean;
}): boolean {
  return typeof match.isPlayoff === "boolean"
    ? match.isPlayoff
    : isPlayoffMatchLabel(match.matchLabel);
}

export function filterPlayersByStage(
  players: AggregatedPlayerStats[],
  stage: StatsStageBucket
): AggregatedPlayerStats[] {
  const wantPlayoffs = stage === "playoffs";
  return players.map((p) => {
    const stageMatches = p.matches.filter(
      (m) => isMatchPlayoff(m) === wantPlayoffs
    );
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
      matches: stageMatches,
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
  });
}
