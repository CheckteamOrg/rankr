import type { SeasonMatch } from "@/types/database";
import type {
  LeagueSeriesDetail,
  PlayoffSeriesMatchup,
} from "@/utils/leagueStatsTypes";
import type { AggregatedTeamStats } from "@/utils/riotStatsAggregation";
import { getPlayoffRoundOrder, isPlayoffLabel } from "@/utils/playoffRounds";

export interface ManualScoredMatch
  extends Pick<
    SeasonMatch,
    | "id"
    | "season_id"
    | "division_id"
    | "stage"
    | "round_number"
    | "round_label"
    | "best_of"
    | "team_a_id"
    | "team_b_id"
    | "scheduled_at"
    | "status"
    | "bracket_slot_id"
    | "team_a_score"
    | "team_b_score"
    | "winner_team_id"
  > {
  team_a_score: number;
  team_b_score: number;
  team_a_id: string;
  team_b_id: string;
}

export interface IngestedSeriesSignature {
  isPlayoffs: boolean;
  roundNum: number | null;
  roundLabel: string;
  teamALower: string;
  teamBLower: string;
}

export function isManualScoredMatch(
  m: Pick<
    SeasonMatch,
    "team_a_id" | "team_b_id" | "team_a_score" | "team_b_score"
  >
): m is ManualScoredMatch {
  return (
    Boolean(m.team_a_id) &&
    Boolean(m.team_b_id) &&
    typeof m.team_a_score === "number" &&
    Number.isFinite(m.team_a_score) &&
    m.team_a_score >= 0 &&
    typeof m.team_b_score === "number" &&
    Number.isFinite(m.team_b_score) &&
    m.team_b_score >= 0 &&
    (m.team_a_score > 0 || m.team_b_score > 0)
  );
}

export function normalizeManualSeriesKey(matchId: string): string {
  return `manual:${matchId}`;
}

function normTeamName(name: string | null | undefined): string {
  return (name ?? "").trim().toLowerCase();
}

function pairKey(a: string, b: string): string {
  const la = normTeamName(a);
  const lb = normTeamName(b);
  return la < lb ? `${la}::${lb}` : `${lb}::${la}`;
}

function extractRoundNum(label: string): number | null {
  const m = label.match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

export function buildIngestedSeriesSignatures(
  seriesList: Pick<LeagueSeriesDetail, "matchLabel" | "roundLabel" | "teamA" | "teamB">[]
): IngestedSeriesSignature[] {
  return seriesList.map((s) => {
    const prefix = (s.matchLabel.split("_")[0] ?? "").trim();
    const isPlayoffs =
      isPlayoffLabel(prefix) || isPlayoffLabel(s.roundLabel);
    return {
      isPlayoffs,
      roundNum: extractRoundNum(s.roundLabel) ?? extractRoundNum(prefix),
      roundLabel: s.roundLabel.trim().toLowerCase(),
      teamALower: normTeamName(s.teamA),
      teamBLower: normTeamName(s.teamB),
    };
  });
}

/**
 * Checks whether a manually-scored season_match is already represented by
 * ingested per-game stats (Google Sheet / Riot Tournament-V5).
 * Ingested stats always take precedence to avoid double-counting.
 */
export function isManualMatchCoveredByIngested(
  match: ManualScoredMatch,
  teamNameById: Map<string, string>,
  ingested: IngestedSeriesSignature[]
): boolean {
  const nameA = teamNameById.get(match.team_a_id);
  const nameB = teamNameById.get(match.team_b_id);
  if (!nameA || !nameB) return false;

  const targetPair = pairKey(nameA, nameB);
  const matchIsPlayoffs = match.stage === "playoffs";
  const matchLabelLower = (match.round_label || "").trim().toLowerCase();

  for (const sig of ingested) {
    if (sig.isPlayoffs !== matchIsPlayoffs) continue;
    if (pairKey(sig.teamALower, sig.teamBLower) !== targetPair) continue;

    if (!matchIsPlayoffs) {
      if (sig.roundNum != null && sig.roundNum === match.round_number) {
        return true;
      }
      if (matchLabelLower && sig.roundLabel === matchLabelLower) {
        return true;
      }
      // If round numbers couldn't be parsed on the ingested side, avoid double-counting the same pair
      if (sig.roundNum == null) return true;
    } else {
      // For playoffs, matching team pair + stage is sufficient unless the same two teams meet twice
      // in double-elim (in which case compare round labels when both exist).
      if (
        !matchLabelLower ||
        !sig.roundLabel ||
        sig.roundLabel === matchLabelLower
      ) {
        return true;
      }
    }
  }

  return false;
}

function resolveManualWinnerTeamId(match: ManualScoredMatch): string | null {
  if (
    match.winner_team_id &&
    (match.winner_team_id === match.team_a_id ||
      match.winner_team_id === match.team_b_id)
  ) {
    return match.winner_team_id;
  }
  if (match.team_a_score > match.team_b_score) return match.team_a_id;
  if (match.team_b_score > match.team_a_score) return match.team_b_id;
  return null;
}

/**
 * Merges uncovered regular-season manual series results into aggregated teams.
 * Mutates/returns updated team list (recalculating games, wins, winRate, seriesWins, seriesLosses, seriesStreak).
 */
export function mergeManualRegularMatchesIntoTeams(
  teams: AggregatedTeamStats[],
  manualMatches: ManualScoredMatch[],
  ingested: IngestedSeriesSignature[]
): {
  teams: AggregatedTeamStats[];
  mergedCount: number;
  mergedMatches: ManualScoredMatch[];
  h2hRecords: Map<string, Map<string, { wins: number; losses: number }>>;
} {
  const teamNameById = new Map(teams.map((t) => [t.teamId, t.teamName]));
  const teamById = new Map(
    teams.map((t) => [t.teamId, { ...t }])
  );
  const h2hRecords = new Map<
    string,
    Map<string, { wins: number; losses: number }>
  >();

  // Sort chronologically by round_number then scheduled_at so streak order is deterministic
  const regularManual = manualMatches
    .filter((m) => m.stage === "regular")
    .filter((m) => !isManualMatchCoveredByIngested(m, teamNameById, ingested))
    .sort((a, b) => {
      if (a.round_number !== b.round_number) {
        return a.round_number - b.round_number;
      }
      const ta = a.scheduled_at ? Date.parse(a.scheduled_at) : 0;
      const tb = b.scheduled_at ? Date.parse(b.scheduled_at) : 0;
      return ta - tb;
    });

  // Track recent outcomes for teams that had 0 ingested games so streaks work cleanly
  const manualOutcomesByTeam = new Map<string, boolean[]>();
  let mergedCount = 0;

  for (const m of regularManual) {
    const tA = teamById.get(m.team_a_id);
    const tB = teamById.get(m.team_b_id);
    if (!tA || !tB) continue;

    const gamesPlayed = m.team_a_score + m.team_b_score;
    const winnerId = resolveManualWinnerTeamId(m);

    tA.games += gamesPlayed;
    tA.wins += m.team_a_score;
    tA.winRate = tA.games > 0 ? Math.round((tA.wins / tA.games) * 1000) / 10 : 0;

    tB.games += gamesPlayed;
    tB.wins += m.team_b_score;
    tB.winRate = tB.games > 0 ? Math.round((tB.wins / tB.games) * 1000) / 10 : 0;

    if (winnerId === tA.teamId) {
      tA.seriesWins = (tA.seriesWins ?? 0) + 1;
      tB.seriesLosses = (tB.seriesLosses ?? 0) + 1;
      const listA = manualOutcomesByTeam.get(tA.teamId) ?? [];
      listA.push(true);
      manualOutcomesByTeam.set(tA.teamId, listA);
      const listB = manualOutcomesByTeam.get(tB.teamId) ?? [];
      listB.push(false);
      manualOutcomesByTeam.set(tB.teamId, listB);

      const hA = h2hRecords.get(tA.teamId) ?? new Map();
      const recA = hA.get(tB.teamId) ?? { wins: 0, losses: 0 };
      recA.wins += 1;
      hA.set(tB.teamId, recA);
      h2hRecords.set(tA.teamId, hA);

      const hB = h2hRecords.get(tB.teamId) ?? new Map();
      const recB = hB.get(tA.teamId) ?? { wins: 0, losses: 0 };
      recB.losses += 1;
      hB.set(tA.teamId, recB);
      h2hRecords.set(tB.teamId, hB);
    } else if (winnerId === tB.teamId) {
      tB.seriesWins = (tB.seriesWins ?? 0) + 1;
      tA.seriesLosses = (tA.seriesLosses ?? 0) + 1;
      const listA = manualOutcomesByTeam.get(tA.teamId) ?? [];
      listA.push(false);
      manualOutcomesByTeam.set(tA.teamId, listA);
      const listB = manualOutcomesByTeam.get(tB.teamId) ?? [];
      listB.push(true);
      manualOutcomesByTeam.set(tB.teamId, listB);

      const hA = h2hRecords.get(tA.teamId) ?? new Map();
      const recA = hA.get(tB.teamId) ?? { wins: 0, losses: 0 };
      recA.losses += 1;
      hA.set(tB.teamId, recA);
      h2hRecords.set(tA.teamId, hA);

      const hB = h2hRecords.get(tB.teamId) ?? new Map();
      const recB = hB.get(tA.teamId) ?? { wins: 0, losses: 0 };
      recB.wins += 1;
      hB.set(tA.teamId, recB);
      h2hRecords.set(tB.teamId, hB);
    }

    mergedCount += 1;
  }

  for (const [teamId, outcomes] of manualOutcomesByTeam.entries()) {
    const t = teamById.get(teamId);
    if (!t || outcomes.length === 0) continue;
    // Compute streak from manual outcomes if team didn't already have an ingested streak
    if (!t.seriesStreak) {
      const last = outcomes[outcomes.length - 1];
      let streak = 0;
      for (let i = outcomes.length - 1; i >= 0; i--) {
        if (outcomes[i] === last) streak += 1;
        else break;
      }
      t.seriesStreak = last ? streak : -streak;
    }
  }

  return {
    teams: teams.map((t) => teamById.get(t.teamId) ?? t),
    mergedCount,
    mergedMatches: regularManual,
    h2hRecords,
  };
}

/**
 * Synthesizes PlayoffSeriesMatchup entries for uncovered playoff manual matches
 * so StatsTeamsTab renders scores and advances winners/losers automatically.
 */
export function buildManualPlayoffSeries(
  manualMatches: ManualScoredMatch[],
  teams: AggregatedTeamStats[],
  ingestedPlayoffSeries: PlayoffSeriesMatchup[]
): PlayoffSeriesMatchup[] {
  const teamById = new Map(teams.map((t) => [t.teamId, t]));
  const teamNameById = new Map(teams.map((t) => [t.teamId, t.teamName]));
  const ingestedSigs: IngestedSeriesSignature[] = ingestedPlayoffSeries.map(
    (s) => ({
      isPlayoffs: true,
      roundNum: s.roundOrder,
      roundLabel: s.roundLabel.trim().toLowerCase(),
      teamALower: normTeamName(s.teamAName),
      teamBLower: normTeamName(s.teamBName),
    })
  );

  const out: PlayoffSeriesMatchup[] = [];
  for (const m of manualMatches) {
    if (m.stage !== "playoffs") continue;
    if (isManualMatchCoveredByIngested(m, teamNameById, ingestedSigs)) continue;

    const tA = teamById.get(m.team_a_id);
    const tB = teamById.get(m.team_b_id);
    if (!tA || !tB) continue;

    const winnerId = resolveManualWinnerTeamId(m);
    const winnerTeamName =
      winnerId === tA.teamId
        ? tA.teamName
        : winnerId === tB.teamId
        ? tB.teamName
        : null;

    const roundLabel = m.round_label?.trim() || `Playoff Round ${m.round_number}`;
    const roundOrder = getPlayoffRoundOrder(roundLabel, m.round_number);

    const isCrossDivision = Boolean(
      tA.divisionId && tB.divisionId && tA.divisionId !== tB.divisionId
    );
    const resolvedDivisionId =
      isCrossDivision || !m.division_id
        ? "all"
        : m.division_id || tA.divisionId || tB.divisionId;

    out.push({
      seriesKey: normalizeManualSeriesKey(m.id),
      matchLabel: `${roundLabel}_${tA.teamName}_vs_${tB.teamName}`,
      roundLabel,
      roundOrder,
      divisionId: resolvedDivisionId,
      teamADivisionId: tA.divisionId || null,
      teamBDivisionId: tB.divisionId || null,
      isCrossDivision: isCrossDivision || !m.division_id,
      teamAId: tA.teamId,
      teamAName: tA.teamName,
      teamALogoUrl: tA.logoUrl ?? null,
      teamASeed: tA.seed ?? null,
      teamAWins: m.team_a_score,
      teamBId: tB.teamId,
      teamBName: tB.teamName,
      teamBLogoUrl: tB.logoUrl ?? null,
      teamBSeed: tB.seed ?? null,
      teamBWins: m.team_b_score,
      winnerTeamName,
      gamesCount: m.team_a_score + m.team_b_score,
      isManualResult: true,
    });
  }

  return out;
}

/**
 * Synthesizes LeagueSeriesDetail entries for uncovered manual matches
 * (both regular season and playoffs) for /schedules Match History and Home Recent Matches.
 */
export function buildManualLeagueSeriesDetails(
  manualMatches: ManualScoredMatch[],
  teamNameById: Map<string, string>,
  ingestedSeries: LeagueSeriesDetail[]
): LeagueSeriesDetail[] {
  const ingestedSigs = buildIngestedSeriesSignatures(ingestedSeries);
  const out: LeagueSeriesDetail[] = [];

  for (const m of manualMatches) {
    if (isManualMatchCoveredByIngested(m, teamNameById, ingestedSigs)) continue;
    const teamA = teamNameById.get(m.team_a_id);
    const teamB = teamNameById.get(m.team_b_id);
    if (!teamA || !teamB) continue;

    const roundLabel =
      m.round_label?.trim() ||
      (m.stage === "playoffs"
        ? `Playoff Round ${m.round_number}`
        : `Round ${m.round_number}`);

    out.push({
      seriesKey: normalizeManualSeriesKey(m.id),
      matchLabel: `${roundLabel}_${teamA}_vs_${teamB}`,
      roundLabel,
      teamA,
      teamB,
      teamAWins: m.team_a_score,
      teamBWins: m.team_b_score,
      games: [],
      isManualResult: true,
    });
  }

  return out;
}
