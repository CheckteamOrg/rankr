import type {
  SeasonMatch,
  SwissConfig,
  SwissTiebreaker,
} from "@/types/database";
import type { AggregatedTeamStats } from "@/utils/riotStatsAggregation";

export type SwissTeamStatus = "qualified" | "eliminated" | "active";
export type SwissMatchStake = "decider" | "qualify" | "elimination" | null;

export interface SwissSeriesRecord {
  teamAId?: string | null;
  teamBId?: string | null;
  teamAName: string;
  teamBName: string;
  roundNumber?: number | null;
}

export interface SuggestedSwissPairing {
  teamAId: string;
  teamBId: string;
  bestOf: number;
  stake: SwissMatchStake;
  bucketLabel: string;
  isRematch: boolean;
}

export function isEliminationSwiss(config?: SwissConfig | null): boolean {
  return Boolean(
    config &&
      ((typeof config.winsToQualify === "number" && config.winsToQualify > 0) ||
        (typeof config.lossesToEliminate === "number" &&
          config.lossesToEliminate > 0))
  );
}

export function resolveSwissStatus(
  seriesWins: number,
  seriesLosses: number,
  config?: SwissConfig | null
): SwissTeamStatus {
  const wTarget =
    typeof config?.winsToQualify === "number" && config.winsToQualify > 0
      ? config.winsToQualify
      : null;
  const lTarget =
    typeof config?.lossesToEliminate === "number" &&
    config.lossesToEliminate > 0
      ? config.lossesToEliminate
      : null;

  if (wTarget != null && seriesWins >= wTarget) return "qualified";
  if (lTarget != null && seriesLosses >= lTarget) return "eliminated";
  return "active";
}

/**
 * Computes Worlds / LoL standard Buchholz score for each team:
 * sum of (opponent.seriesWins - opponent.seriesLosses) across all regular-season
 * series played (including rematches if any occurred).
 */
export function computeBuchholzScores(
  teams: AggregatedTeamStats[],
  regularSeries: SwissSeriesRecord[]
): Map<string, number> {
  const teamById = new Map<string, AggregatedTeamStats>();
  const teamByName = new Map<string, AggregatedTeamStats>();
  for (const t of teams) {
    teamById.set(t.teamId, t);
    teamByName.set(t.teamName.trim().toLowerCase(), t);
  }

  const diffOf = (t: AggregatedTeamStats): number => {
    const sw = t.seriesWins ?? t.wins;
    const sl = t.seriesLosses ?? Math.max(0, t.games - t.wins);
    return sw - sl;
  };

  const scores = new Map<string, number>();
  for (const t of teams) {
    scores.set(t.teamId, 0);
  }

  for (const s of regularSeries) {
    const tA =
      (s.teamAId ? teamById.get(s.teamAId) : undefined) ??
      teamByName.get(s.teamAName.trim().toLowerCase());
    const tB =
      (s.teamBId ? teamById.get(s.teamBId) : undefined) ??
      teamByName.get(s.teamBName.trim().toLowerCase());
    if (!tA || !tB || tA.teamId === tB.teamId) continue;

    scores.set(tA.teamId, (scores.get(tA.teamId) ?? 0) + diffOf(tB));
    scores.set(tB.teamId, (scores.get(tB.teamId) ?? 0) + diffOf(tA));
  }

  return scores;
}

function statusRank(status: SwissTeamStatus): number {
  if (status === "qualified") return 0;
  if (status === "active") return 1;
  return 2;
}

/**
 * Sorts a division's teams under Swiss rules:
 * 1. Qualified first (fewer losses first, e.g. 3-0 > 3-1 > 3-2)
 * 2. Active next (higher wins, lower losses)
 * 3. Eliminated last (higher wins, lower losses, e.g. 2-3 > 1-3 > 0-3)
 * 4. Primary tiebreaker (buchholz | game_diff | h2h), then remaining tiebreakers.
 */
export function sortSwissStandings(
  teams: AggregatedTeamStats[],
  config?: SwissConfig | null,
  h2hRecord?: Map<string, Map<string, { wins: number; losses: number }>>
): AggregatedTeamStats[] {
  const primary: SwissTiebreaker = config?.tiebreaker ?? "buchholz";

  const gameDiff = (t: AggregatedTeamStats) => t.wins - Math.max(0, t.games - t.wins);
  const gameWr = (t: AggregatedTeamStats) => (t.games > 0 ? t.wins / t.games : 0);

  const compareH2H = (a: AggregatedTeamStats, b: AggregatedTeamStats): number => {
    if (!h2hRecord) return 0;
    const rec = h2hRecord
      .get(a.teamName.trim().toLowerCase())
      ?.get(b.teamName.trim().toLowerCase());
    if (!rec || rec.wins === rec.losses) return 0;
    return rec.losses - rec.wins; // positive means b won H2H
  };

  const compareTiebreakers = (
    a: AggregatedTeamStats,
    b: AggregatedTeamStats
  ): number => {
    const bhCmp = (b.buchholzScore ?? 0) - (a.buchholzScore ?? 0);
    const gdCmp = gameDiff(b) - gameDiff(a) || gameWr(b) - gameWr(a);
    const h2hCmp = compareH2H(a, b);

    if (primary === "game_diff") {
      return gdCmp || bhCmp || h2hCmp;
    }
    if (primary === "h2h") {
      return h2hCmp || bhCmp || gdCmp;
    }
    return bhCmp || gdCmp || h2hCmp;
  };

  return [...teams].sort((a, b) => {
    const aHas = a.games > 0 || (a.seriesWins ?? 0) > 0 || (a.seriesLosses ?? 0) > 0 ? 1 : 0;
    const bHas = b.games > 0 || (b.seriesWins ?? 0) > 0 || (b.seriesLosses ?? 0) > 0 ? 1 : 0;
    if (aHas !== bHas) return bHas - aHas;

    const aSW = a.seriesWins ?? a.wins;
    const aSL = a.seriesLosses ?? Math.max(0, a.games - a.wins);
    const bSW = b.seriesWins ?? b.wins;
    const bSL = b.seriesLosses ?? Math.max(0, b.games - b.wins);

    const aStatus = a.swissStatus ?? resolveSwissStatus(aSW, aSL, config);
    const bStatus = b.swissStatus ?? resolveSwissStatus(bSW, bSL, config);
    const sr = statusRank(aStatus) - statusRank(bStatus);
    if (sr !== 0) return sr;

    if (aStatus === "qualified") {
      // Fewer losses ranks higher (3-0 before 3-1 before 3-2)
      if (aSL !== bSL) return aSL - bSL;
      if (bSW !== aSW) return bSW - aSW;
    } else if (aStatus === "eliminated") {
      // More wins ranks higher (2-3 before 1-3 before 0-3)
      if (bSW !== aSW) return bSW - aSW;
      if (aSL !== bSL) return aSL - bSL;
    } else {
      // Active: higher wins, fewer losses, higher series differential
      const diffA = aSW - aSL;
      const diffB = bSW - bSL;
      if (diffB !== diffA) return diffB - diffA;
      if (bSW !== aSW) return bSW - aSW;
      if (aSL !== bSL) return aSL - bSL;
    }

    return (
      compareTiebreakers(a, b) ||
      a.teamName.localeCompare(b.teamName)
    );
  });
}

/**
 * Determines whether an upcoming Swiss match is a Qualification, Elimination,
 * or Decider (both qualify & eliminate) match based on teams' current records.
 */
export function getSwissMatchStake(
  teamARecord: { wins: number; losses: number } | null | undefined,
  teamBRecord: { wins: number; losses: number } | null | undefined,
  config?: SwissConfig | null
): SwissMatchStake {
  if (!teamARecord || !teamBRecord) return null;
  const wTarget =
    typeof config?.winsToQualify === "number" && config.winsToQualify > 0
      ? config.winsToQualify
      : null;
  const lTarget =
    typeof config?.lossesToEliminate === "number" &&
    config.lossesToEliminate > 0
      ? config.lossesToEliminate
      : null;
  if (wTarget == null && lTarget == null) return null;

  const aCanQual = wTarget != null && teamARecord.wins === wTarget - 1;
  const bCanQual = wTarget != null && teamBRecord.wins === wTarget - 1;
  const aCanElim = lTarget != null && teamARecord.losses === lTarget - 1;
  const bCanElim = lTarget != null && teamBRecord.losses === lTarget - 1;

  const isQual = aCanQual || bCanQual;
  const isElim = aCanElim || bCanElim;

  if (isQual && isElim) return "decider";
  if (isQual) return "qualify";
  if (isElim) return "elimination";
  return null;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}::${b}` : `${b}::${a}`;
}

/**
 * Pairs active Swiss teams for the next round, prioritizing same-record buckets,
 * avoiding prior rematches via backtracking, and setting elim/promo Best-Of.
 */
export function suggestNextSwissRoundPairings(
  teams: { id: string; name: string }[],
  existingRegularMatches: Pick<
    SeasonMatch,
    "team_a_id" | "team_b_id" | "team_a_score" | "team_b_score" | "winner_team_id" | "status"
  >[],
  config?: SwissConfig | null,
  defaultBestOf = 1
): SuggestedSwissPairing[] {
  const recordByTeam = new Map<string, { wins: number; losses: number }>();
  for (const t of teams) {
    recordByTeam.set(t.id, { wins: 0, losses: 0 });
  }

  const playedPairs = new Set<string>();
  for (const m of existingRegularMatches) {
    if (!m.team_a_id || !m.team_b_id) continue;
    playedPairs.add(pairKey(m.team_a_id, m.team_b_id));

    let winnerId: string | null = null;
    if (
      m.winner_team_id &&
      (m.winner_team_id === m.team_a_id || m.winner_team_id === m.team_b_id)
    ) {
      winnerId = m.winner_team_id;
    } else if (
      typeof m.team_a_score === "number" &&
      typeof m.team_b_score === "number" &&
      m.team_a_score !== m.team_b_score
    ) {
      winnerId = m.team_a_score > m.team_b_score ? m.team_a_id : m.team_b_id;
    }

    if (winnerId) {
      const loserId = winnerId === m.team_a_id ? m.team_b_id : m.team_a_id;
      const wRec = recordByTeam.get(winnerId);
      const lRec = recordByTeam.get(loserId);
      if (wRec) wRec.wins += 1;
      if (lRec) lRec.losses += 1;
    }
  }

  const activeTeams = teams
    .filter((t) => {
      const rec = recordByTeam.get(t.id) ?? { wins: 0, losses: 0 };
      return resolveSwissStatus(rec.wins, rec.losses, config) === "active";
    })
    .sort((a, b) => {
      const rA = recordByTeam.get(a.id) ?? { wins: 0, losses: 0 };
      const rB = recordByTeam.get(b.id) ?? { wins: 0, losses: 0 };
      const dCmp = rB.wins - rB.losses - (rA.wins - rA.losses);
      if (dCmp !== 0) return dCmp;
      if (rB.wins !== rA.wins) return rB.wins - rA.wins;
      return a.name.localeCompare(b.name);
    });

  if (activeTeams.length < 2) return [];

  // Ordered pool list: try zero-rematch backtracking within ordered pool first,
  // prioritizing adjacent same-bucket pairings; fall back to allowing rematches if impossible.
  const solvePairs = (
    pool: { id: string; name: string }[],
    allowRematches: boolean
  ): [string, string][] | null => {
    if (pool.length <= 1) return [];
    const [first, ...rest] = pool;
    // Prefer same-record opponents first, then closest record
    const fRec = recordByTeam.get(first.id) ?? { wins: 0, losses: 0 };
    const candidates = rest
      .map((cand, idx) => {
        const cRec = recordByTeam.get(cand.id) ?? { wins: 0, losses: 0 };
        const dist =
          Math.abs(fRec.wins - cRec.wins) + Math.abs(fRec.losses - cRec.losses);
        const rematch = playedPairs.has(pairKey(first.id, cand.id));
        return { cand, idx, dist, rematch };
      })
      .filter((c) => allowRematches || !c.rematch)
      .sort(
        (a, b) =>
          (a.rematch ? 1 : 0) - (b.rematch ? 1 : 0) ||
          a.dist - b.dist ||
          a.idx - b.idx
      );

    for (const c of candidates) {
      const remaining = rest.filter((_, i) => i !== c.idx);
      const sub = solvePairs(remaining, allowRematches);
      if (sub !== null) {
        return [[first.id, c.cand.id], ...sub];
      }
    }
    return null;
  };

  const pairs = solvePairs(activeTeams, false) ?? solvePairs(activeTeams, true) ?? [];
  const promoBo =
    typeof config?.elimPromoBestOf === "number" &&
    [1, 3, 5].includes(config.elimPromoBestOf)
      ? config.elimPromoBestOf
      : 3;

  return pairs.map(([aId, bId]) => {
    const recA = recordByTeam.get(aId) ?? { wins: 0, losses: 0 };
    const recB = recordByTeam.get(bId) ?? { wins: 0, losses: 0 };
    const stake = getSwissMatchStake(recA, recB, config);
    const bestOf = stake ? promoBo : defaultBestOf;
    const bucketLabel =
      recA.wins === recB.wins && recA.losses === recB.losses
        ? `${recA.wins}-${recA.losses}`
        : `${recA.wins}-${recA.losses} vs ${recB.wins}-${recB.losses}`;
    return {
      teamAId: aId,
      teamBId: bId,
      bestOf,
      stake,
      bucketLabel,
      isRematch: playedPairs.has(pairKey(aId, bId)),
    };
  });
}
