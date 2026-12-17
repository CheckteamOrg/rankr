import type { PlayoffBracketSeedSlot } from "@/types/database";
import type {
  AverageTeamRow,
  ConsensusRankingInput,
} from "@/utils/averageRankings";
import type { AggregatedTeamStats } from "@/utils/riotStatsAggregation";

export interface FinalStandingEntry {
  teamId: string;
  teamName: string;
  logoUrl: string | null;
  finalRank: number;
  seriesWins: number;
  seriesLosses: number;
  gameWins: number;
  gameLosses: number;
}

export type ReceiptAwardKey =
  | "closest_ballot"
  | "sharpest_oracle"
  | "biggest_believer";

export interface BallotReceiptRow {
  teamId: string | null;
  teamName: string;
  logoUrl: string | null;
  predictedRank: number;
  finalRank: number | null;
  absError: number | null;
  hitTier: "exact" | "close" | "neutral" | "unmatched";
}

export interface BallotReceiptGrade {
  rankingId: string;
  username: string;
  avatarUrl: string | null;
  backupAvatarUrl?: string | null;
  publishedAt: string | null;
  matchedTeams: number;
  mae: number;
  accuracyPct: number;
  exactHits: number;
  withinOneHits: number;
  beatConsensus: boolean;
  bestCall: {
    teamName: string;
    predictedRank: number;
    finalRank: number;
    logoUrl: string | null;
  } | null;
  awards: ReceiptAwardKey[];
  rows: BallotReceiptRow[];
}

export interface ReceiptsCalloutHolder {
  rankingId: string;
  username: string;
  avatarUrl: string | null;
  backupAvatarUrl?: string | null;
  valueLabel: string;
  detailLabel: string;
}

export interface ReceiptsCallout<TExtra = object> {
  holders: (ReceiptsCalloutHolder & TExtra)[];
}

export interface BiggestBelieverExtra {
  teamName: string;
  teamLogoUrl: string | null;
  predictedRank: number;
  consensusAvgRank: number;
  finalRank: number;
}

export interface ConsensusReceiptGrade {
  mae: number;
  accuracyPct: number;
  exactHits: number;
  withinOneHits: number;
}

export interface EditionReceiptsResult {
  status: "ungraded" | "pending_open" | "pending_regular_season" | "ready";
  finalStandings: FinalStandingEntry[];
  consensusGrade: ConsensusReceiptGrade | null;
  votersBeatingConsensus: number;
  ballots: BallotReceiptGrade[];
  callouts: {
    closestBallot: ReceiptsCallout | null;
    sharpestOracle: ReceiptsCallout | null;
    biggestBeliever: ReceiptsCallout<BiggestBelieverExtra> | null;
  };
}

export interface BallotReceiptPayload {
  ballotGrade: BallotReceiptGrade;
  editionRank: number;
  totalGradedBallots: number;
  consensusGrade: ConsensusReceiptGrade | null;
  finalStandings: FinalStandingEntry[];
  editionName: string;
  editionSlug: string;
  divisionSlug: string;
  seasonSlug: string;
}

const EPS = 1e-6;

function normalizeTeamName(name: string | null | undefined): string {
  return (name ?? "").trim().toLowerCase();
}

export function computeMaxMae(n: number): number {
  if (n <= 1) return 1;
  return Math.floor((n * n) / 2) / n;
}

export function computeAccuracyPct(mae: number, n: number): number {
  if (n <= 1) return mae <= EPS ? 100 : 0;
  const maxMae = computeMaxMae(n);
  if (maxMae <= 0) return 100;
  const raw = Math.round(100 * (1 - mae / maxMae));
  return Math.max(0, Math.min(100, raw));
}

export function isRegularSeasonComplete(opts: {
  isArchived?: boolean | null;
  statsFrozenAt?: string | null;
  hasPlayoffStatsForDivision: boolean;
  playoffBracketSeedsCount: number;
  regularSeasonRounds?: number | null;
  divisionTeams: {
    games: number;
    seriesWins?: number;
    seriesLosses?: number;
  }[];
}): boolean {
  if (opts.isArchived) return true;
  if (opts.statsFrozenAt) return true;
  if (opts.hasPlayoffStatsForDivision) return true;
  if (opts.playoffBracketSeedsCount >= 2) return true;
  const rounds = opts.regularSeasonRounds ?? 0;
  if (rounds > 0 && opts.divisionTeams.length >= 2) {
    const activeTeams = opts.divisionTeams.filter((t) => t.games > 0);
    if (
      activeTeams.length >= 2 &&
      activeTeams.every(
        (t) => (t.seriesWins ?? 0) + (t.seriesLosses ?? 0) >= rounds
      )
    ) {
      return true;
    }
  }
  return false;
}

export function resolveFinalRegularStandings(
  divisionTeams: AggregatedTeamStats[],
  bracketSeeds?: PlayoffBracketSeedSlot[] | null
): FinalStandingEntry[] {
  const baseSorted = [...divisionTeams].sort((a, b) => {
    const aSeed = a.seed ?? 999;
    const bSeed = b.seed ?? 999;
    if (aSeed !== bSeed) return aSeed - bSeed;
    const aDiff =
      (a.seriesWins ?? a.wins) -
      (a.seriesLosses ?? Math.max(0, a.games - a.wins));
    const bDiff =
      (b.seriesWins ?? b.wins) -
      (b.seriesLosses ?? Math.max(0, b.games - b.wins));
    return (
      bDiff - aDiff ||
      b.winRate - a.winRate ||
      b.avgKda - a.avgKda ||
      a.teamName.localeCompare(b.teamName)
    );
  });

  if (baseSorted.length === 0) return [];

  let ordered = baseSorted;
  if (Array.isArray(bracketSeeds) && bracketSeeds.length > 0) {
    const byId = new Map(baseSorted.map((t) => [t.teamId, t]));
    const byName = new Map(
      baseSorted.map((t) => [normalizeTeamName(t.teamName), t])
    );
    const placedIds = new Set<string>();
    const seededList: AggregatedTeamStats[] = [];

    const sortedSeeds = [...bracketSeeds].sort((a, b) => a.seed - b.seed);
    for (const slot of sortedSeeds) {
      const matched =
        (slot.teamId ? byId.get(slot.teamId) : undefined) ??
        byName.get(normalizeTeamName(slot.teamName));
      if (matched && !placedIds.has(matched.teamId)) {
        placedIds.add(matched.teamId);
        seededList.push(matched);
      }
    }

    if (seededList.length > 0) {
      const remaining = baseSorted.filter((t) => !placedIds.has(t.teamId));
      ordered = [...seededList, ...remaining];
    }
  }

  return ordered.map((t, idx) => ({
    teamId: t.teamId,
    teamName: t.teamName,
    logoUrl: t.logoUrl ?? null,
    finalRank: idx + 1,
    seriesWins: t.seriesWins ?? t.wins,
    seriesLosses: t.seriesLosses ?? Math.max(0, t.games - t.wins),
    gameWins: t.wins,
    gameLosses: Math.max(0, t.games - t.wins),
  }));
}

function emptyResult(
  status: EditionReceiptsResult["status"],
  finalStandings: FinalStandingEntry[] = []
): EditionReceiptsResult {
  return {
    status,
    finalStandings,
    consensusGrade: null,
    votersBeatingConsensus: 0,
    ballots: [],
    callouts: {
      closestBallot: null,
      sharpestOracle: null,
      biggestBeliever: null,
    },
  };
}

export function gradeEditionReceipts(params: {
  edition: {
    isGraded: boolean;
    isOpen: boolean;
    isArchived: boolean;
    isPlayersOnly?: boolean;
  };
  isRegularSeasonComplete: boolean;
  finalStandings: FinalStandingEntry[];
  ballots: (ConsensusRankingInput & { published_at?: string | null })[];
  consensusRows: AverageTeamRow[];
}): EditionReceiptsResult {
  const { edition, finalStandings, ballots, consensusRows } = params;
  if (!edition.isGraded || edition.isPlayersOnly) {
    return emptyResult("ungraded");
  }
  if (edition.isOpen && !edition.isArchived) {
    return emptyResult("pending_open");
  }
  if (!params.isRegularSeasonComplete || finalStandings.length < 2) {
    return emptyResult("pending_regular_season", finalStandings);
  }

  const standingById = new Map<string, FinalStandingEntry>();
  const standingByName = new Map<string, FinalStandingEntry>();
  for (const s of finalStandings) {
    standingById.set(s.teamId, s);
    standingByName.set(normalizeTeamName(s.teamName), s);
  }

  const matchStanding = (
    teamId: string | null | undefined,
    teamName: string | null | undefined
  ): FinalStandingEntry | null => {
    if (teamId && standingById.has(teamId)) {
      return standingById.get(teamId) ?? null;
    }
    const norm = normalizeTeamName(teamName);
    return norm ? (standingByName.get(norm) ?? null) : null;
  };

  const consensusAvgById = new Map<string, number>();
  const consensusAvgByName = new Map<string, number>();
  for (const row of consensusRows) {
    if (!row.teamKey.startsWith("name:")) {
      consensusAvgById.set(row.teamKey, row.averageRank);
    }
    consensusAvgByName.set(normalizeTeamName(row.teamName), row.averageRank);
  }

  const minMatched = Math.min(4, finalStandings.length);

  // Grade Consensus itself
  let consensusGrade: ConsensusReceiptGrade | null = null;
  if (consensusRows.length > 0) {
    let cErrSum = 0;
    let cMatched = 0;
    let cExact = 0;
    let cWithinOne = 0;
    for (const row of consensusRows) {
      const st = matchStanding(
        row.teamKey.startsWith("name:") ? null : row.teamKey,
        row.teamName
      );
      if (!st) continue;
      const err = Math.abs(row.consensusRank - st.finalRank);
      cErrSum += err;
      cMatched += 1;
      if (err === 0) cExact += 1;
      if (err <= 1) cWithinOne += 1;
    }
    if (cMatched >= minMatched) {
      const mae = cErrSum / cMatched;
      consensusGrade = {
        mae,
        accuracyPct: computeAccuracyPct(mae, cMatched),
        exactHits: cExact,
        withinOneHits: cWithinOne,
      };
    }
  }

  const gradedBallots: BallotReceiptGrade[] = [];
  for (const ballot of ballots) {
    const profile = Array.isArray(ballot.profiles)
      ? ballot.profiles[0]
      : ballot.profiles;
    const username = profile?.username ?? "Voter";
    const avatarUrl = profile?.avatar_url ?? null;
    const backupAvatarUrl = profile?.backup_avatar_url ?? null;
    const entries = Array.isArray(ballot.ranking_entries)
      ? [...ballot.ranking_entries].sort((a, b) => a.rank - b.rank)
      : [];

    let errSum = 0;
    let matchedTeams = 0;
    let exactHits = 0;
    let withinOneHits = 0;
    const rows: BallotReceiptRow[] = [];

    for (const entry of entries) {
      const teamObj = Array.isArray(entry.teams) ? entry.teams[0] : entry.teams;
      const teamId = teamObj?.id ?? entry.team_id ?? null;
      const teamName = (
        teamObj?.name ??
        entry.team_name_snapshot ??
        "Team"
      ).trim();
      const logoUrl =
        teamObj?.logo_url ?? entry.team_logo_snapshot ?? null;
      const st = matchStanding(teamId, teamName);
      if (!st) {
        rows.push({
          teamId,
          teamName,
          logoUrl,
          predictedRank: entry.rank,
          finalRank: null,
          absError: null,
          hitTier: "unmatched",
        });
        continue;
      }
      const absError = Math.abs(entry.rank - st.finalRank);
      errSum += absError;
      matchedTeams += 1;
      if (absError === 0) exactHits += 1;
      if (absError <= 1) withinOneHits += 1;
      rows.push({
        teamId: st.teamId,
        teamName: st.teamName,
        logoUrl: st.logoUrl ?? logoUrl,
        predictedRank: entry.rank,
        finalRank: st.finalRank,
        absError,
        hitTier:
          absError === 0 ? "exact" : absError === 1 ? "close" : "neutral",
      });
    }

    if (matchedTeams < minMatched) continue;

    const mae = errSum / matchedTeams;
    const accuracyPct = computeAccuracyPct(mae, matchedTeams);
    const beatConsensus = consensusGrade
      ? mae < consensusGrade.mae - EPS ||
        (Math.abs(mae - consensusGrade.mae) <= EPS &&
          exactHits > consensusGrade.exactHits)
      : false;

    const matchedRows = rows.filter(
      (r): r is BallotReceiptRow & { finalRank: number; absError: number } =>
        r.finalRank !== null && r.absError !== null
    );
    const exactRows = matchedRows
      .filter((r) => r.absError === 0)
      .sort((a, b) => a.finalRank - b.finalRank);
    const closeRows = matchedRows
      .filter((r) => r.absError === 1)
      .sort((a, b) => a.finalRank - b.finalRank);
    const bestRow = exactRows[0] ?? closeRows[0] ?? null;

    gradedBallots.push({
      rankingId: ballot.id,
      username,
      avatarUrl,
      backupAvatarUrl,
      publishedAt: ballot.published_at ?? null,
      matchedTeams,
      mae,
      accuracyPct,
      exactHits,
      withinOneHits,
      beatConsensus,
      bestCall: null,
      awards: [],
      rows,
    });
  }

  if (gradedBallots.length === 0) {
    return emptyResult("pending_regular_season", finalStandings);
  }

  gradedBallots.sort((a, b) => {
    if (Math.abs(a.mae - b.mae) > EPS) return a.mae - b.mae;
    if (b.exactHits !== a.exactHits) return b.exactHits - a.exactHits;
    if (b.withinOneHits !== a.withinOneHits) {
      return b.withinOneHits - a.withinOneHits;
    }
    const aTime = a.publishedAt ? Date.parse(a.publishedAt) : Number.MAX_SAFE_INTEGER;
    const bTime = b.publishedAt ? Date.parse(b.publishedAt) : Number.MAX_SAFE_INTEGER;
    if (aTime !== bTime) return aTime - bTime;
    return a.username.localeCompare(b.username);
  });

  // 1. Closest Ballot (lowest MAE, tiebroken by exactHits, then withinOneHits)
  const bestClosest = gradedBallots[0];
  const closestHolders = gradedBallots.filter(
    (b) =>
      Math.abs(b.mae - bestClosest.mae) <= EPS &&
      b.exactHits === bestClosest.exactHits &&
      b.withinOneHits === bestClosest.withinOneHits
  );
  const closestBallot: ReceiptsCallout = {
    holders: closestHolders.map((b) => ({
      rankingId: b.rankingId,
      username: b.username,
      avatarUrl: b.avatarUrl,
      backupAvatarUrl: b.backupAvatarUrl,
      valueLabel: `${b.accuracyPct}% Accuracy`,
      detailLabel: `${b.mae.toFixed(2)} avg error`,
    })),
  };
  for (const h of closestHolders) h.awards.push("closest_ballot");

  // 2. Sharpest Oracle (most exact hits >= 1, tiebroken by lowest MAE, then withinOneHits)
  const oracleCandidates = [...gradedBallots]
    .filter((b) => b.exactHits >= 1)
    .sort((a, b) => {
      if (b.exactHits !== a.exactHits) return b.exactHits - a.exactHits;
      if (Math.abs(a.mae - b.mae) > EPS) return a.mae - b.mae;
      return b.withinOneHits - a.withinOneHits;
    });
  let sharpestOracle: ReceiptsCallout | null = null;
  if (oracleCandidates.length > 0) {
    const topOracle = oracleCandidates[0];
    const oracleHolders = oracleCandidates.filter(
      (b) =>
        b.exactHits === topOracle.exactHits &&
        Math.abs(b.mae - topOracle.mae) <= EPS &&
        b.withinOneHits === topOracle.withinOneHits
    );
    sharpestOracle = {
      holders: oracleHolders.map((b) => ({
        rankingId: b.rankingId,
        username: b.username,
        avatarUrl: b.avatarUrl,
        backupAvatarUrl: b.backupAvatarUrl,
        valueLabel: `${b.exactHits}/${b.matchedTeams} Exact`,
        detailLabel: `${b.withinOneHits}/${b.matchedTeams} within ±1`,
      })),
    };
    for (const h of oracleHolders) h.awards.push("sharpest_oracle");
  }

  // 3. Biggest Believer (highest consensusAvgRank - predictedRank >= 0.75 on top-half team that delivered)
  const topHalfCutoff = Math.ceil(finalStandings.length / 2);
  type BelieverCandidate = {
    ballot: BallotReceiptGrade;
    teamName: string;
    teamLogoUrl: string | null;
    predictedRank: number;
    consensusAvgRank: number;
    finalRank: number;
    beliefGain: number;
    absError: number;
  };
  const believerCandidates: BelieverCandidate[] = [];
  for (const b of gradedBallots) {
    const voterBelievers: BelieverCandidate[] = [];
    for (const r of b.rows) {
      if (r.finalRank === null || r.absError === null) continue;
      if (r.finalRank > topHalfCutoff) continue;
      if (r.finalRank > r.predictedRank + 1) continue;
      const cAvg =
        (r.teamId ? consensusAvgById.get(r.teamId) : undefined) ??
        consensusAvgByName.get(normalizeTeamName(r.teamName));
      if (cAvg === undefined) continue;
      const beliefGain = cAvg - r.predictedRank;
      if (beliefGain < 0.75 - EPS) continue;
      const cand: BelieverCandidate = {
        ballot: b,
        teamName: r.teamName,
        teamLogoUrl: r.logoUrl,
        predictedRank: r.predictedRank,
        consensusAvgRank: cAvg,
        finalRank: r.finalRank,
        beliefGain,
        absError: r.absError,
      };
      believerCandidates.push(cand);
      voterBelievers.push(cand);
    }
    if (voterBelievers.length > 0) {
      voterBelievers.sort((a, b) => {
        if (Math.abs(b.beliefGain - a.beliefGain) > EPS) {
          return b.beliefGain - a.beliefGain;
        }
        if (a.absError !== b.absError) return a.absError - b.absError;
        return a.finalRank - b.finalRank;
      });
      const topVoterCall = voterBelievers[0];
      b.bestCall = {
        teamName: topVoterCall.teamName,
        predictedRank: topVoterCall.predictedRank,
        finalRank: topVoterCall.finalRank,
        logoUrl: topVoterCall.teamLogoUrl,
      };
    }
  }

  let biggestBeliever: ReceiptsCallout<BiggestBelieverExtra> | null = null;
  if (believerCandidates.length > 0) {
    believerCandidates.sort((a, b) => {
      if (Math.abs(b.beliefGain - a.beliefGain) > EPS) {
        return b.beliefGain - a.beliefGain;
      }
      if (a.absError !== b.absError) return a.absError - b.absError;
      return a.finalRank - b.finalRank;
    });
    const topB = believerCandidates[0];
    const seenRankingIds = new Set<string>();
    const topBelievers = believerCandidates.filter((c) => {
      if (
        Math.abs(c.beliefGain - topB.beliefGain) > EPS ||
        c.absError !== topB.absError
      ) {
        return false;
      }
      if (seenRankingIds.has(c.ballot.rankingId)) return false;
      seenRankingIds.add(c.ballot.rankingId);
      return true;
    });
    biggestBeliever = {
      holders: topBelievers.map((c) => ({
        rankingId: c.ballot.rankingId,
        username: c.ballot.username,
        avatarUrl: c.ballot.avatarUrl,
        backupAvatarUrl: c.ballot.backupAvatarUrl,
        teamName: c.teamName,
        teamLogoUrl: c.teamLogoUrl,
        predictedRank: c.predictedRank,
        consensusAvgRank: c.consensusAvgRank,
        finalRank: c.finalRank,
        valueLabel: `${c.teamName} #${c.predictedRank}`,
        detailLabel: `Consensus ${c.consensusAvgRank.toFixed(1)} → Final #${c.finalRank}`,
      })),
    };
    for (const c of topBelievers) {
      if (!c.ballot.awards.includes("biggest_believer")) {
        c.ballot.awards.push("biggest_believer");
      }
    }
  } else {
    // Fallback: voters who called the #1 final seed highest (lowest predictedRank, tiebroken by lowest MAE)
    const champTeam = finalStandings[0];
    if (champTeam) {
      const champCallers = gradedBallots
        .map((b) => {
          const row = b.rows.find((r) => r.finalRank === 1);
          return row ? { ballot: b, row } : null;
        })
        .filter(
          (x): x is { ballot: BallotReceiptGrade; row: BallotReceiptRow } =>
            Boolean(x)
        )
        .sort((a, b) => {
          if (a.row.predictedRank !== b.row.predictedRank) {
            return a.row.predictedRank - b.row.predictedRank;
          }
          return a.ballot.mae - b.ballot.mae;
        });
      if (champCallers.length > 0) {
        const topC = champCallers[0];
        const cAvg =
          consensusAvgById.get(champTeam.teamId) ??
          consensusAvgByName.get(normalizeTeamName(champTeam.teamName)) ??
          1;
        const tiedChamp = champCallers.filter(
          (x) =>
            x.row.predictedRank === topC.row.predictedRank &&
            Math.abs(x.ballot.mae - topC.ballot.mae) <= EPS
        );
        biggestBeliever = {
          holders: tiedChamp.map((x) => ({
            rankingId: x.ballot.rankingId,
            username: x.ballot.username,
            avatarUrl: x.ballot.avatarUrl,
            teamName: champTeam.teamName,
            teamLogoUrl: champTeam.logoUrl,
            predictedRank: x.row.predictedRank,
            consensusAvgRank: cAvg,
            finalRank: 1,
            valueLabel: `${champTeam.teamName} #${x.row.predictedRank}`,
            detailLabel: `Called the #1 seed (${x.ballot.accuracyPct}% acc)`,
          })),
        };
        for (const x of tiedChamp) {
          if (!x.ballot.awards.includes("biggest_believer")) {
            x.ballot.awards.push("biggest_believer");
          }
        }
      }
    }
  }

  return {
    status: "ready",
    finalStandings,
    consensusGrade,
    votersBeatingConsensus: gradedBallots.filter((b) => b.beatConsensus).length,
    ballots: gradedBallots,
    callouts: {
      closestBallot,
      sharpestOracle,
      biggestBeliever,
    },
  };
}
