import type {
  PickemConfig,
  PickemMatchPick,
  PickemScoringRules,
  SeasonMatch,
} from "@/types/database";
import type { LeagueSeriesDetail } from "@/utils/leagueStatsTypes";
import { playoffLabelsMatch } from "@/utils/playoffRounds";

export const DEFAULT_PICKEM_SCORING_RULES: PickemScoringRules = {
  matchWinner: 1,
  exactSeriesScore: 1,
  bracketRoundPoints: [2, 4, 6, 8],
};

export function resolveScoringRules(
  rules?: Partial<PickemScoringRules> | null
): PickemScoringRules {
  const matchWinner =
    typeof rules?.matchWinner === "number" &&
    Number.isFinite(rules.matchWinner) &&
    rules.matchWinner >= 0
      ? rules.matchWinner
      : DEFAULT_PICKEM_SCORING_RULES.matchWinner;
  const exactSeriesScore =
    typeof rules?.exactSeriesScore === "number" &&
    Number.isFinite(rules.exactSeriesScore) &&
    rules.exactSeriesScore >= 0
      ? rules.exactSeriesScore
      : DEFAULT_PICKEM_SCORING_RULES.exactSeriesScore;
  const bracketRoundPoints =
    Array.isArray(rules?.bracketRoundPoints) &&
    rules.bracketRoundPoints.length > 0 &&
    rules.bracketRoundPoints.every(
      (n) => typeof n === "number" && Number.isFinite(n) && n >= 0
    )
      ? rules.bracketRoundPoints
      : [...DEFAULT_PICKEM_SCORING_RULES.bracketRoundPoints];
  return { matchWinner, exactSeriesScore, bracketRoundPoints };
}

export interface ResolvedMatchOutcome {
  matchId: string;
  winnerTeamId: string | null;
  scoreA: number | null;
  scoreB: number | null;
  isCompleted: boolean;
  source: "season_match" | "ingested_series" | "none";
}

export type PickemOutcomeTag =
  | "Expected"
  | "Toss-up"
  | "Upset"
  | "Major Upset";

export interface MatchCommunityConsensus {
  matchId: string;
  totalPicks: number;
  teamAPicks: number;
  teamBPicks: number;
  teamAPct: number;
  teamBPct: number;
  communityPickTeamId: string | null;
  pctCorrect: number | null;
  outcomeTag: PickemOutcomeTag | null;
  isSplitVisible: boolean;
}

export interface GradedMatchPick {
  matchId: string;
  userId: string;
  pickedTeamId: string;
  pickedScoreA: number | null;
  pickedScoreB: number | null;
  isWinnerCorrect: boolean | null;
  isExactScoreCorrect: boolean | null;
  points: number;
}

export interface UserMatchPickemScore {
  userId: string;
  points: number;
  correct: number;
  exactScores: number;
  gradedCount: number;
  totalPicked: number;
  accuracyPct: number;
  currentStreak: number;
  bestStreak: number;
  upsetsCalled: number;
}

/** Returns valid winning/losing score pairs for a given best-of series length. */
export function getValidSeriesScores(
  bestOf: number
): Array<{ winnerScore: number; loserScore: number }> {
  if (bestOf <= 1) return [];
  const winsNeeded = Math.floor(bestOf / 2) + 1;
  const out: Array<{ winnerScore: number; loserScore: number }> = [];
  for (let loser = 0; loser < winsNeeded; loser++) {
    out.push({ winnerScore: winsNeeded, loserScore: loser });
  }
  return out;
}

/** Validates an optional exact series score prediction against match teams and best_of. */
export function validateSeriesScorePick(params: {
  bestOf: number;
  pickedTeamId: string;
  teamAId: string | null;
  teamBId: string | null;
  scoreA: number | null | undefined;
  scoreB: number | null | undefined;
}): { ok: true; scoreA: number | null; scoreB: number | null } | { ok: false; error: string } {
  const { bestOf, pickedTeamId, teamAId, teamBId, scoreA, scoreB } = params;
  const hasA = scoreA != null;
  const hasB = scoreB != null;
  if (!hasA && !hasB) {
    return { ok: true, scoreA: null, scoreB: null };
  }
  if (!hasA || !hasB) {
    return { ok: false, error: "Both team scores are required for a series prediction." };
  }
  if (bestOf <= 1) {
    return { ok: true, scoreA: null, scoreB: null };
  }
  if (
    !Number.isInteger(scoreA) ||
    !Number.isInteger(scoreB) ||
    scoreA < 0 ||
    scoreB < 0
  ) {
    return { ok: false, error: "Series scores must be non-negative integers." };
  }
  const winsNeeded = Math.floor(bestOf / 2) + 1;
  const pickedIsA = pickedTeamId === teamAId;
  const pickedIsB = pickedTeamId === teamBId;
  if (!pickedIsA && !pickedIsB) {
    return { ok: false, error: "Picked team is not in this match." };
  }
  const winScore = pickedIsA ? scoreA : scoreB;
  const loseScore = pickedIsA ? scoreB : scoreA;
  if (winScore !== winsNeeded || loseScore >= winsNeeded) {
    return {
      ok: false,
      error: `Invalid Bo${bestOf} score for the picked winner.`,
    };
  }
  return { ok: true, scoreA, scoreB };
}

/** Computes the effective UTC lock timestamp for a match under the season's lock mode. */
export function getEffectiveMatchLockTime(
  match: Pick<
    SeasonMatch,
    "id" | "stage" | "round_number" | "scheduled_at"
  >,
  allMatches: Pick<
    SeasonMatch,
    "id" | "stage" | "round_number" | "scheduled_at" | "division_id"
  >[],
  config: Pick<
    PickemConfig,
    "lock_mode" | "preseason_lock_at" | "bracket_lock_at"
  > | null
): number | null {
  const mode = config?.lock_mode ?? "per_match";
  if (mode === "preseason" && match.stage === "regular") {
    if (config?.preseason_lock_at) {
      const ts = Date.parse(config.preseason_lock_at);
      if (!Number.isNaN(ts)) return ts;
    }
    const earliest = allMatches
      .filter((m) => m.stage === "regular" && m.scheduled_at)
      .map((m) => Date.parse(m.scheduled_at!))
      .filter((n) => !Number.isNaN(n))
      .sort((a, b) => a - b)[0];
    return earliest ?? null;
  }

  if (mode === "per_round") {
    const roundTimes = allMatches
      .filter(
        (m) =>
          m.stage === match.stage &&
          m.round_number === match.round_number &&
          m.scheduled_at
      )
      .map((m) => Date.parse(m.scheduled_at!))
      .filter((n) => !Number.isNaN(n))
      .sort((a, b) => a - b);
    if (roundTimes.length > 0) return roundTimes[0];
  }

  if (match.scheduled_at) {
    const ts = Date.parse(match.scheduled_at);
    if (!Number.isNaN(ts)) return ts;
  }
  return null;
}

/** Server- and client-consistent match pick lock check. */
export function isMatchPickLocked(params: {
  match: Pick<
    SeasonMatch,
    "id" | "stage" | "round_number" | "scheduled_at" | "status" | "team_a_id" | "team_b_id" | "winner_team_id"
  >;
  allMatches: Pick<
    SeasonMatch,
    "id" | "stage" | "round_number" | "scheduled_at" | "division_id"
  >[];
  config: Pick<
    PickemConfig,
    | "lock_mode"
    | "preseason_lock_at"
    | "bracket_lock_at"
    | "manual_locked_rounds"
    | "manual_locked_match_ids"
  > | null;
  hasResult?: boolean;
  isSeasonArchived?: boolean;
  nowMs?: number;
}): { locked: boolean; reason: string | null; locksAtMs: number | null } {
  const {
    match,
    allMatches,
    config,
    hasResult = false,
    isSeasonArchived = false,
    nowMs = Date.now(),
  } = params;

  const locksAtMs = getEffectiveMatchLockTime(match, allMatches, config);

  if (isSeasonArchived) {
    return { locked: true, reason: "Season archived", locksAtMs };
  }
  if (!match.team_a_id || !match.team_b_id) {
    return { locked: true, reason: "Matchup TBD", locksAtMs };
  }
  if (match.status !== "scheduled" || match.winner_team_id || hasResult) {
    return { locked: true, reason: "Match started or completed", locksAtMs };
  }
  if (
    Array.isArray(config?.manual_locked_match_ids) &&
    config.manual_locked_match_ids.includes(match.id)
  ) {
    return { locked: true, reason: "Locked by organizer", locksAtMs };
  }
  if (
    match.stage === "regular" &&
    Array.isArray(config?.manual_locked_rounds) &&
    config.manual_locked_rounds.includes(match.round_number)
  ) {
    return { locked: true, reason: "Round locked", locksAtMs };
  }
  if (locksAtMs != null && nowMs >= locksAtMs) {
    return { locked: true, reason: "Lock time passed", locksAtMs };
  }
  return { locked: false, reason: null, locksAtMs };
}

function normTeamName(name: string | null | undefined): string {
  return (name ?? "").trim().toLowerCase();
}

/** Resolves a match's outcome from season_matches first, falling back to ingested series. */
export function resolveMatchOutcome(
  match: Pick<
    SeasonMatch,
    | "id"
    | "stage"
    | "round_number"
    | "round_label"
    | "team_a_id"
    | "team_b_id"
    | "status"
    | "team_a_score"
    | "team_b_score"
    | "winner_team_id"
  >,
  teamNameById: Map<string, string>,
  ingestedSeries: Pick<
    LeagueSeriesDetail,
    "roundLabel" | "matchLabel" | "teamA" | "teamB" | "teamAWins" | "teamBWins"
  >[]
): ResolvedMatchOutcome {
  // 1. Explicit season_matches result takes precedence when populated
  if (match.team_a_id && match.team_b_id) {
    const scoreA =
      typeof match.team_a_score === "number" ? match.team_a_score : null;
    const scoreB =
      typeof match.team_b_score === "number" ? match.team_b_score : null;
    if (match.winner_team_id) {
      return {
        matchId: match.id,
        winnerTeamId: match.winner_team_id,
        scoreA,
        scoreB,
        isCompleted: true,
        source: "season_match",
      };
    }
    if (
      match.status === "completed" &&
      scoreA != null &&
      scoreB != null &&
      scoreA !== scoreB
    ) {
      return {
        matchId: match.id,
        winnerTeamId: scoreA > scoreB ? match.team_a_id : match.team_b_id,
        scoreA,
        scoreB,
        isCompleted: true,
        source: "season_match",
      };
    }
  }

  // 2. Fallback to ingested stats series (Google Sheet / Riot Match-V5)
  if (match.team_a_id && match.team_b_id && ingestedSeries.length > 0) {
    const nameA = normTeamName(teamNameById.get(match.team_a_id));
    const nameB = normTeamName(teamNameById.get(match.team_b_id));
    if (nameA && nameB) {
      const candidates = ingestedSeries.filter((s) => {
        const sA = normTeamName(s.teamA);
        const sB = normTeamName(s.teamB);
        return (
          (sA === nameA && sB === nameB) || (sA === nameB && sB === nameA)
        );
      });
      const matched =
        candidates.find((s) => {
          if (match.stage === "playoffs") {
            return (
              playoffLabelsMatch(s.roundLabel, match.round_label) ||
              playoffLabelsMatch(s.matchLabel.split("_")[0] ?? "", match.round_label)
            );
          }
          const numMatch =
            s.roundLabel.match(/(\d+)/) ?? s.matchLabel.match(/(\d+)/);
          return numMatch ? Number(numMatch[1]) === match.round_number : false;
        }) ??
        (candidates.length === 1 &&
        !(
          candidates[0].roundLabel.match(/(\d+)/) ??
          candidates[0].matchLabel.match(/(\d+)/)
        )
          ? candidates[0]
          : null);

      if (matched) {
        const aligned = normTeamName(matched.teamA) === nameA;
        const scoreA = aligned ? matched.teamAWins : matched.teamBWins;
        const scoreB = aligned ? matched.teamBWins : matched.teamAWins;
        if (scoreA !== scoreB && (scoreA > 0 || scoreB > 0)) {
          return {
            matchId: match.id,
            winnerTeamId: scoreA > scoreB ? match.team_a_id : match.team_b_id,
            scoreA,
            scoreB,
            isCompleted: true,
            source: "ingested_series",
          };
        }
      }
    }
  }

  return {
    matchId: match.id,
    winnerTeamId: null,
    scoreA: null,
    scoreB: null,
    isCompleted: false,
    source: "none",
  };
}

export function classifyOutcomeTag(pctCorrect: number): PickemOutcomeTag {
  if (pctCorrect < 30) return "Major Upset";
  if (pctCorrect < 45) return "Upset";
  if (pctCorrect < 55) return "Toss-up";
  return "Expected";
}

/** Computes community split, consensus winner, upset tags, and per-user scores & streaks. */
export function gradeMatchPickems(params: {
  matches: Pick<
    SeasonMatch,
    | "id"
    | "stage"
    | "round_number"
    | "best_of"
    | "scheduled_at"
    | "team_a_id"
    | "team_b_id"
  >[];
  outcomesByMatchId: Map<string, ResolvedMatchOutcome>;
  lockedByMatchId: Map<string, boolean>;
  picks: Pick<
    PickemMatchPick,
    "match_id" | "user_id" | "picked_team_id" | "picked_score_a" | "picked_score_b"
  >[];
  config: Pick<
    PickemConfig,
    "scoring_rules" | "show_prelock_split" | "min_entries_for_split"
  > | null;
}): {
  consensusByMatchId: Record<string, MatchCommunityConsensus>;
  userScores: UserMatchPickemScore[];
  gradedPicksByMatchUser: Record<string, GradedMatchPick>;
} {
  const { matches, outcomesByMatchId, lockedByMatchId, picks, config } = params;
  const rules = resolveScoringRules(config?.scoring_rules);
  const showPrelock = config?.show_prelock_split ?? true;
  const minForSplit = config?.min_entries_for_split ?? 5;

  const matchById = new Map(matches.map((m) => [m.id, m]));

  // Order matches chronologically for deterministic streak calculation
  const orderedMatchIds = [...matches]
    .sort((a, b) => {
      if (a.stage !== b.stage) return a.stage === "regular" ? -1 : 1;
      if (a.round_number !== b.round_number) return a.round_number - b.round_number;
      const tA = a.scheduled_at ? Date.parse(a.scheduled_at) : Number.MAX_SAFE_INTEGER;
      const tB = b.scheduled_at ? Date.parse(b.scheduled_at) : Number.MAX_SAFE_INTEGER;
      if (tA !== tB) return tA - tB;
      return a.id.localeCompare(b.id);
    })
    .map((m) => m.id);
  const matchOrderIndex = new Map(orderedMatchIds.map((id, i) => [id, i]));

  // Aggregate picks per match
  const countsByMatch = new Map<
    string,
    { total: number; teamA: number; teamB: number }
  >();
  for (const p of picks) {
    const m = matchById.get(p.match_id);
    if (!m || !m.team_a_id || !m.team_b_id) continue;
    let bucket = countsByMatch.get(m.id);
    if (!bucket) {
      bucket = { total: 0, teamA: 0, teamB: 0 };
      countsByMatch.set(m.id, bucket);
    }
    if (p.picked_team_id === m.team_a_id) {
      bucket.teamA += 1;
      bucket.total += 1;
    } else if (p.picked_team_id === m.team_b_id) {
      bucket.teamB += 1;
      bucket.total += 1;
    }
  }

  const consensusByMatchId: Record<string, MatchCommunityConsensus> = {};
  for (const m of matches) {
    const c = countsByMatch.get(m.id) ?? { total: 0, teamA: 0, teamB: 0 };
    const locked = Boolean(lockedByMatchId.get(m.id));
    const outcome = outcomesByMatchId.get(m.id);
    const isSplitVisible =
      locked || (showPrelock && c.total >= minForSplit);
    const teamAPct = c.total > 0 ? Math.round((c.teamA / c.total) * 100) : 0;
    const teamBPct = c.total > 0 ? 100 - teamAPct : 0;
    const communityPickTeamId =
      c.total === 0
        ? null
        : c.teamA > c.teamB
        ? m.team_a_id
        : c.teamB > c.teamA
        ? m.team_b_id
        : null;

    let pctCorrect: number | null = null;
    let outcomeTag: PickemOutcomeTag | null = null;
    if (outcome?.isCompleted && outcome.winnerTeamId && c.total > 0) {
      const winnerCount =
        outcome.winnerTeamId === m.team_a_id ? c.teamA : c.teamB;
      pctCorrect = Math.round((winnerCount / c.total) * 100);
      outcomeTag = classifyOutcomeTag(pctCorrect);
    }

    consensusByMatchId[m.id] = {
      matchId: m.id,
      totalPicks: c.total,
      teamAPicks: isSplitVisible ? c.teamA : 0,
      teamBPicks: isSplitVisible ? c.teamB : 0,
      teamAPct: isSplitVisible ? teamAPct : 0,
      teamBPct: isSplitVisible ? teamBPct : 0,
      communityPickTeamId: isSplitVisible ? communityPickTeamId : null,
      pctCorrect,
      outcomeTag,
      isSplitVisible,
    };
  }

  // Grade individual picks & roll up per user
  const picksByUser = new Map<
    string,
    Array<
      Pick<
        PickemMatchPick,
        "match_id" | "user_id" | "picked_team_id" | "picked_score_a" | "picked_score_b"
      >
    >
  >();
  for (const p of picks) {
    if (!matchById.has(p.match_id)) continue;
    const arr = picksByUser.get(p.user_id) ?? [];
    arr.push(p);
    picksByUser.set(p.user_id, arr);
  }

  const gradedPicksByMatchUser: Record<string, GradedMatchPick> = {};
  const userScores: UserMatchPickemScore[] = [];

  for (const [userId, userPicks] of picksByUser.entries()) {
    const sorted = [...userPicks].sort(
      (a, b) =>
        (matchOrderIndex.get(a.match_id) ?? 0) -
        (matchOrderIndex.get(b.match_id) ?? 0)
    );

    let points = 0;
    let correct = 0;
    let exactScores = 0;
    let gradedCount = 0;
    let currentStreak = 0;
    let bestStreak = 0;
    let upsetsCalled = 0;

    for (const p of sorted) {
      const m = matchById.get(p.match_id)!;
      const outcome = outcomesByMatchId.get(m.id);
      const consensus = consensusByMatchId[m.id];

      if (!outcome?.isCompleted || !outcome.winnerTeamId) {
        gradedPicksByMatchUser[`${m.id}:${userId}`] = {
          matchId: m.id,
          userId,
          pickedTeamId: p.picked_team_id,
          pickedScoreA: p.picked_score_a,
          pickedScoreB: p.picked_score_b,
          isWinnerCorrect: null,
          isExactScoreCorrect: null,
          points: 0,
        };
        continue;
      }

      gradedCount += 1;
      const isWinnerCorrect = p.picked_team_id === outcome.winnerTeamId;
      const hasScorePick =
        (m.best_of ?? 1) > 1 &&
        p.picked_score_a != null &&
        p.picked_score_b != null &&
        outcome.scoreA != null &&
        outcome.scoreB != null;
      const isExactScoreCorrect = hasScorePick
        ? p.picked_score_a === outcome.scoreA &&
          p.picked_score_b === outcome.scoreB
        : null;

      let earned = 0;
      if (isWinnerCorrect) {
        correct += 1;
        earned += rules.matchWinner;
        currentStreak += 1;
        if (currentStreak > bestStreak) bestStreak = currentStreak;
        if (
          consensus?.outcomeTag === "Upset" ||
          consensus?.outcomeTag === "Major Upset"
        ) {
          upsetsCalled += 1;
        }
        if (isExactScoreCorrect) {
          exactScores += 1;
          earned += rules.exactSeriesScore;
        }
      } else {
        currentStreak = 0;
      }

      points += earned;
      gradedPicksByMatchUser[`${m.id}:${userId}`] = {
        matchId: m.id,
        userId,
        pickedTeamId: p.picked_team_id,
        pickedScoreA: p.picked_score_a,
        pickedScoreB: p.picked_score_b,
        isWinnerCorrect,
        isExactScoreCorrect,
        points: earned,
      };
    }

    userScores.push({
      userId,
      points,
      correct,
      exactScores,
      gradedCount,
      totalPicked: sorted.length,
      accuracyPct:
        gradedCount > 0 ? Math.round((correct / gradedCount) * 100) : 0,
      currentStreak,
      bestStreak,
      upsetsCalled,
    });
  }

  userScores.sort(
    (a, b) =>
      b.points - a.points ||
      b.correct - a.correct ||
      b.exactScores - a.exactScores ||
      b.accuracyPct - a.accuracyPct ||
      a.userId.localeCompare(b.userId)
  );

  return { consensusByMatchId, userScores, gradedPicksByMatchUser };
}
