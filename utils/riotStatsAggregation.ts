import type {
  ChampionMasteryEntry,
  CompactRiotMatch,
} from "@/utils/riotApi";
import { LEAGUE_ROLES } from "@/utils/roles";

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
  leagueRating: number;
  topChampions: { name: string; games: number; wins: number }[];
  masteryTop4: ChampionMasteryEntry[];
  matches: CompactRiotMatch[];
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
  const matches = Array.isArray(row?.matches) ? row.matches : [];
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
        postLaneGdPerMinSum += (m.goldDiff - m.goldDiff15) / (mins - 15);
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
    leagueRating: 0,
    topChampions,
    masteryTop4: Array.isArray(row?.mastery_top4) ? row.mastery_top4 : [],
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

/**
 * Detects whether a player's assigned league role accounts for <50% (yellow)
 * or <25% (red) of their synced SoloQ games (main + alts).
 */
export function computeOffroleStatus(
  matches: CompactRiotMatch[],
  assignedRole: string
): OffroleStatus | null {
  const targetPos = LEAGUE_TO_RIOT_POSITION[assignedRole.toLowerCase()];
  if (!targetPos) return null;

  const counts = new Map<string, number>();
  let total = 0;
  for (const m of matches) {
    const pos = m.teamPosition?.toUpperCase();
    if (!pos || !(pos in RIOT_POSITION_LABEL)) continue;
    total += 1;
    counts.set(pos, (counts.get(pos) ?? 0) + 1);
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
    const cur = champMap.get(m.championName) ?? { games: 0, wins: 0 };
    cur.games += 1;
    if (m.win) cur.wins += 1;
    champMap.set(m.championName, cur);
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

export const RANKR_RATING_VERSION = "v2";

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
}

/**
 * Computes a role-normalized 0–100 composite rating (Rankr Rating V2 / V3.2).
 * Balances early laning (GD@15) and post-lane macro/scaling (Post-15 GD/min),
 * supports playstyle flex paths per role, weights role baselines by sample size,
 * omits missing/zero-variance metrics gracefully, and optionally blends with a
 * broader season/division anchor pool.
 */
export function computeRoleNormalizedRatings(
  players: AggregatedPlayerStats[],
  options?: RoleRatingOptions
): AggregatedPlayerStats[] {
  type MetricDef = {
    key: string;
    fn: (p: AggregatedPlayerStats) => number | null;
  };
  type RoleTerm =
    | { kind: "single"; weight: number; metric: MetricDef }
    | { kind: "flex"; weight: number; pathA: MetricDef[]; pathB: MetricDef[] };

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
    turDpm: {
      key: "TurDPM",
      fn: (p) => (p.turretDpm > 0 ? p.turretDpm : null),
    },
    mitPerDeath: {
      key: "Mit/D",
      fn: (p) => (p.mitigatedPerDeath > 0 ? p.mitigatedPerDeath : null),
    },
    soloK: {
      key: "SoloK/g",
      fn: (p) =>
        p.hasSoloKillsData && p.games > 0 ? p.soloKills / p.games : null,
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
    negDeaths: {
      key: "-D/m",
      fn: (p) =>
        p.avgGameMinutes > 0 ? -(p.deathsPerGame / p.avgGameMinutes) : 0,
    },
    fb: { key: "FB%", fn: (p) => p.firstBloodPct },
  };

  const ROLE_SCHEMA: Record<string, RoleTerm[]> = {
    top: [
      { kind: "single", weight: 1.5, metric: M.logKDA },
      { kind: "single", weight: 1.0, metric: M.kp },
      { kind: "single", weight: 1.0, metric: M.postGd },
      { kind: "single", weight: 0.75, metric: M.gd15 },
      {
        kind: "flex",
        weight: 2.0,
        pathA: [M.dpg, M.turDpm, M.csm, M.soloK],
        pathB: [M.mitPerDeath, M.vis],
      },
    ],
    jungle: [
      { kind: "single", weight: 1.5, metric: M.logKDA },
      { kind: "single", weight: 1.25, metric: M.kp },
      { kind: "single", weight: 1.1, metric: M.objDpm },
      { kind: "single", weight: 0.75, metric: M.postGd },
      { kind: "single", weight: 0.6, metric: M.gd15 },
      { kind: "single", weight: 0.75, metric: M.vis },
      {
        kind: "flex",
        weight: 1.5,
        pathA: [M.csm, M.dpm],
        pathB: [M.astMin, M.mitPerDeath, M.fb],
      },
    ],
    mid: [
      { kind: "single", weight: 1.5, metric: M.logKDA },
      { kind: "single", weight: 1.0, metric: M.kp },
      { kind: "single", weight: 0.85, metric: M.gd15 },
      { kind: "single", weight: 0.85, metric: M.postGd },
      {
        kind: "flex",
        weight: 2.0,
        pathA: [M.dpg, M.csm],
        pathB: [M.astMin, M.soloK, M.vis],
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
        pathA: [M.negDeaths],
        pathB: [M.mitPerDeath, M.dpg],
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

  const ratingByKey = new Map<string, number>();

  for (const [roleKey, group] of activeByRole.entries()) {
    const terms = ROLE_SCHEMA[roleKey] ?? ROLE_SCHEMA.mid;
    const anchorGroup = anchorByRole.get(roleKey) ?? group;

    const metricMap = new Map<string, { mean: number; sd: number }>();
    for (const t of terms) {
      const ms = t.kind === "single" ? [t.metric] : [...t.pathA, ...t.pathB];
      for (const m of ms) {
        if (metricMap.has(m.key)) continue;
        const loc = calcWeightedStats(group, m.fn);
        const anc = calcWeightedStats(anchorGroup, m.fn);
        if (loc.sd > 0 && anc.sd > 0) {
          metricMap.set(m.key, {
            mean: (1 - ancMeanW) * loc.mean + ancMeanW * anc.mean,
            sd: Math.sqrt((1 - ancSdW) * loc.sd ** 2 + ancSdW * anc.sd ** 2),
          });
        } else {
          metricMap.set(m.key, loc.sd > 0 ? loc : anc);
        }
      }
    }

    const zOf = (p: AggregatedPlayerStats, m: MetricDef): number | null => {
      const st = metricMap.get(m.key);
      if (!st || st.sd <= 0) return null;
      const val = m.fn(p);
      if (val == null || !Number.isFinite(val)) return null;
      return Math.max(-2.5, Math.min(2.5, (val - st.mean) / st.sd));
    };

    const avgPathZ = (
      p: AggregatedPlayerStats,
      ms: MetricDef[]
    ): number | null => {
      const zs = ms
        .map((m) => zOf(p, m))
        .filter((v): v is number => v !== null);
      return zs.length > 0 ? zs.reduce((a, b) => a + b, 0) / zs.length : null;
    };

    const flexNorm = new Map<number, { mean: number; sd: number }>();
    terms.forEach((t, idx) => {
      if (t.kind !== "flex") return;
      const ref = anchorGroup.length >= 4 ? anchorGroup : group;
      const vals: { v: number; w: number }[] = [];
      for (const p of ref) {
        const a = avgPathZ(p, t.pathA);
        const b = avgPathZ(p, t.pathB);
        if (a != null && b != null) {
          vals.push({
            v: 0.7 * Math.max(a, b) + 0.3 * Math.min(a, b),
            w: Math.min(p.games, 3) / 3,
          });
        } else if (a != null || b != null) {
          vals.push({
            v: (a ?? b)!,
            w: Math.min(p.games, 3) / 3,
          });
        }
      }
      const sw = vals.reduce((s, x) => s + x.w, 0);
      if (sw > 0 && vals.length >= 2) {
        const mean = vals.reduce((s, x) => s + x.v * x.w, 0) / sw;
        const sd = Math.sqrt(
          vals.reduce((s, x) => s + x.w * (x.v - mean) ** 2, 0) / sw
        );
        flexNorm.set(idx, { mean, sd: Math.max(0.5, sd) });
      }
    });

    for (const p of group) {
      let sumWZ = 0;
      let totalW = 0;
      terms.forEach((t, idx) => {
        if (t.kind === "single") {
          const z = zOf(p, t.metric);
          if (z != null) {
            sumWZ += z * t.weight;
            totalW += t.weight;
          }
        } else {
          const a = avgPathZ(p, t.pathA);
          const b = avgPathZ(p, t.pathB);
          if (a != null || b != null) {
            const raw =
              a != null && b != null
                ? 0.7 * Math.max(a, b) + 0.3 * Math.min(a, b)
                : (a ?? b)!;
            const fn = flexNorm.get(idx);
            const zFlex = fn
              ? Math.max(-2.5, Math.min(2.5, (raw - fn.mean) / fn.sd))
              : raw;
            sumWZ += zFlex * t.weight;
            totalW += t.weight;
          }
        }
      });
      const avgZ = totalW > 0 ? sumWZ / totalW : 0;
      const confidence = Math.min(1, Math.sqrt(p.games / 3));
      const rating =
        Math.round(
          Math.max(10, Math.min(99, 50 + 18 * avgZ * confidence)) * 10
        ) / 10;
      ratingByKey.set(p.playerKey, rating);
    }
  }

  return players.map((p) => ({
    ...p,
    leagueRating: p.games > 0 ? ratingByKey.get(p.playerKey) ?? 50 : 0,
  }));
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
    masteryMap.set(m.championName.toLowerCase(), m.championPoints);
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
    const pts = masteryMap.get(c.name.toLowerCase()) ?? 0;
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
