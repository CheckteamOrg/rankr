import type {
  DivisionPlayoffBracket,
  PickemBracketSlotPick,
  PickemScoringRules,
  PlayoffBracketMatchSlot,
  SeasonMatch,
} from "@/types/database";
import { resolveScoringRules } from "@/utils/pickemsScoring";

export interface ResolvedBracketSlotTeams {
  slotId: string;
  teamAId: string | null;
  teamBId: string | null;
}

export type BracketSlotGradeStatus = "correct" | "busted" | "pending";

export interface GradedBracketSlot {
  slotId: string;
  pickedWinnerId: string | null;
  actualWinnerId: string | null;
  status: BracketSlotGradeStatus;
  pointsAwarded: number;
  potentialPoints: number;
}

export interface GradedBracketSummary {
  earnedPoints: number;
  maxPossiblePoints: number;
  correctSlots: number;
  gradedSlots: number;
  totalSlots: number;
  championTeamId: string | null;
  isChampionAlive: boolean;
  slots: Record<string, GradedBracketSlot>;
}

export interface BracketCommunityOdds {
  totalBrackets: number;
  championPctByTeamId: Record<string, number>;
  slotWinnerPctBySlotId: Record<string, Record<string, number>>;
}

function getOrderedSlots(
  bracket: DivisionPlayoffBracket
): PlayoffBracketMatchSlot[] {
  const sideOrder = (side?: string) =>
    side === "upper" ? 0 : side === "lower" ? 1 : side === "grand_finals" ? 2 : 0;
  return [...bracket.matches].sort(
    (a, b) =>
      a.roundOrder - b.roundOrder ||
      sideOrder(a.bracketSide) - sideOrder(b.bracketSide) ||
      a.id.localeCompare(b.id)
  );
}

/** Resolves the two entrant team IDs for every slot in a bracket given a picks map. */
export function resolveBracketEntrants(
  bracket: DivisionPlayoffBracket,
  picks: Record<string, PickemBracketSlotPick>
): Record<string, ResolvedBracketSlotTeams> {
  const seedTeamByNum = new Map<number, string>();
  for (const s of bracket.seeds) {
    if (s.teamId) seedTeamByNum.set(s.seed, s.teamId);
  }

  const slotById = new Map(bracket.matches.map((m) => [m.id, m]));
  const memo = new Map<string, ResolvedBracketSlotTeams>();
  const visiting = new Set<string>();

  function getWinnerAndLoser(sourceId: string | null | undefined): {
    winner: string | null;
    loser: string | null;
  } {
    if (!sourceId) return { winner: null, loser: null };
    const entrants = resolveSlot(sourceId);
    const pick = picks[sourceId];
    if (!pick?.winnerTeamId) return { winner: null, loser: null };
    const { teamAId, teamBId } = entrants;
    if (teamAId && pick.winnerTeamId === teamAId) {
      return { winner: teamAId, loser: teamBId ?? null };
    }
    if (teamBId && pick.winnerTeamId === teamBId) {
      return { winner: teamBId, loser: teamAId ?? null };
    }
    return { winner: null, loser: null };
  }

  function resolveSlot(slotId: string): ResolvedBracketSlotTeams {
    const cached = memo.get(slotId);
    if (cached) return cached;
    if (visiting.has(slotId)) {
      return { slotId, teamAId: null, teamBId: null };
    }
    visiting.add(slotId);
    const slot = slotById.get(slotId);
    if (!slot) {
      visiting.delete(slotId);
      return { slotId, teamAId: null, teamBId: null };
    }

    let teamAId: string | null =
      slot.teamAId ??
      (slot.teamASeed != null ? seedTeamByNum.get(slot.teamASeed) ?? null : null);
    let teamBId: string | null =
      slot.teamBId ??
      (slot.teamBSeed != null ? seedTeamByNum.get(slot.teamBSeed) ?? null : null);

    if (!teamAId && slot.sourceMatchA) {
      teamAId = getWinnerAndLoser(slot.sourceMatchA).winner;
    } else if (!teamAId && slot.loserSourceMatchA) {
      teamAId = getWinnerAndLoser(slot.loserSourceMatchA).loser;
    }

    if (!teamBId && slot.sourceMatchB) {
      teamBId = getWinnerAndLoser(slot.sourceMatchB).winner;
    } else if (!teamBId && slot.loserSourceMatchB) {
      teamBId = getWinnerAndLoser(slot.loserSourceMatchB).loser;
    }

    const res = { slotId, teamAId, teamBId };
    memo.set(slotId, res);
    visiting.delete(slotId);
    return res;
  }

  const result: Record<string, ResolvedBracketSlotTeams> = {};
  for (const slot of getOrderedSlots(bracket)) {
    result[slot.id] = resolveSlot(slot.id);
  }
  return result;
}

/**
 * Sets a user's winner pick on `slotId` and automatically prunes any downstream
 * slot picks that become invalid after the change.
 */
export function applyBracketSlotPick(
  bracket: DivisionPlayoffBracket,
  currentPicks: Record<string, PickemBracketSlotPick>,
  slotId: string,
  winnerTeamId: string
): Record<string, PickemBracketSlotPick> {
  const entrantsBefore = resolveBracketEntrants(bracket, currentPicks);
  const slotEntrants = entrantsBefore[slotId];
  if (
    !slotEntrants ||
    (winnerTeamId !== slotEntrants.teamAId &&
      winnerTeamId !== slotEntrants.teamBId)
  ) {
    return currentPicks;
  }

  const loserTeamId =
    winnerTeamId === slotEntrants.teamAId
      ? slotEntrants.teamBId
      : slotEntrants.teamAId;

  const next: Record<string, PickemBracketSlotPick> = {
    ...currentPicks,
    [slotId]: {
      ...(currentPicks[slotId] ?? {}),
      winnerTeamId,
      loserTeamId,
    },
  };

  // Iteratively prune any downstream slots whose picked winner is no longer an entrant
  for (let pass = 0; pass < bracket.matches.length + 1; pass++) {
    const resolved = resolveBracketEntrants(bracket, next);
    let changed = false;
    for (const slot of bracket.matches) {
      const pick = next[slot.id];
      if (!pick) continue;
      const e = resolved[slot.id];
      const valid =
        e &&
        (pick.winnerTeamId === e.teamAId || pick.winnerTeamId === e.teamBId);
      if (!valid) {
        delete next[slot.id];
        changed = true;
      } else {
        const expectedLoser =
          pick.winnerTeamId === e.teamAId ? e.teamBId : e.teamAId;
        if (pick.loserTeamId !== expectedLoser) {
          next[slot.id] = { ...pick, loserTeamId: expectedLoser };
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  return next;
}

/** Server-side validator ensuring every picked slot in a submitted bracket is reachable and legal. */
export function validateBracketSubmission(
  bracket: DivisionPlayoffBracket,
  rawPicks: unknown
):
  | {
      ok: true;
      picks: Record<string, PickemBracketSlotPick>;
      championTeamId: string | null;
    }
  | { ok: false; error: string } {
  if (!rawPicks || typeof rawPicks !== "object" || Array.isArray(rawPicks)) {
    return { ok: false, error: "Invalid bracket picks payload." };
  }

  const validSlotIds = new Set(bracket.matches.map((m) => m.id));
  const cleaned: Record<string, PickemBracketSlotPick> = {};

  for (const [slotId, val] of Object.entries(
    rawPicks as Record<string, unknown>
  )) {
    if (!validSlotIds.has(slotId)) {
      return { ok: false, error: `Unknown bracket slot: ${slotId}` };
    }
    if (!val || typeof val !== "object" || Array.isArray(val)) {
      return { ok: false, error: `Invalid pick object for slot ${slotId}` };
    }
    const obj = val as Record<string, unknown>;
    const winnerTeamId =
      typeof obj.winnerTeamId === "string" ? obj.winnerTeamId.trim() : "";
    if (!winnerTeamId) {
      return { ok: false, error: `Missing winnerTeamId for slot ${slotId}` };
    }
    cleaned[slotId] = { winnerTeamId };
  }

  // Verify reachability in topological order
  const resolved = resolveBracketEntrants(bracket, cleaned);
  for (const [slotId, pick] of Object.entries(cleaned)) {
    const entrants = resolved[slotId];
    if (
      !entrants ||
      (pick.winnerTeamId !== entrants.teamAId &&
        pick.winnerTeamId !== entrants.teamBId)
    ) {
      return {
        ok: false,
        error: `Selected winner is not a valid entrant for bracket slot ${slotId}.`,
      };
    }
    pick.loserTeamId =
      pick.winnerTeamId === entrants.teamAId
        ? entrants.teamBId
        : entrants.teamAId;
  }

  const finalSlot = getFinalBracketSlot(bracket);
  const championTeamId = finalSlot
    ? cleaned[finalSlot.id]?.winnerTeamId ?? null
    : null;

  return { ok: true, picks: cleaned, championTeamId };
}

export function getFinalBracketSlot(
  bracket: DivisionPlayoffBracket
): PlayoffBracketMatchSlot | null {
  if (bracket.matches.length === 0) return null;
  const gf = bracket.matches.find((m) => m.bracketSide === "grand_finals");
  if (gf) return gf;
  return [...bracket.matches].sort((a, b) => b.roundOrder - a.roundOrder)[0];
}

export function getSlotPoints(
  slot: PlayoffBracketMatchSlot,
  bracket: DivisionPlayoffBracket,
  rules?: Partial<PickemScoringRules> | null
): number {
  const { bracketRoundPoints } = resolveScoringRules(rules);
  const maxRound = Math.max(1, ...bracket.matches.map((m) => m.roundOrder));
  if (slot.bracketSide === "grand_finals") {
    return (
      bracketRoundPoints[
        Math.min(maxRound - 1, bracketRoundPoints.length - 1)
      ] ?? 6
    );
  }
  const idx = Math.max(0, Math.min(slot.roundOrder - 1, bracketRoundPoints.length - 1));
  return bracketRoundPoints[idx] ?? 2;
}

/** Determines whether a team has been eliminated from the real playoff bracket. */
export function computeEliminatedTeams(
  bracket: DivisionPlayoffBracket,
  actualWinnersBySlot: Record<string, string | null>
): Set<string> {
  const eliminated = new Set<string>();
  const actualPicks: Record<string, PickemBracketSlotPick> = {};
  for (const [slotId, winnerId] of Object.entries(actualWinnersBySlot)) {
    if (winnerId) actualPicks[slotId] = { winnerTeamId: winnerId };
  }
  const entrants = resolveBracketEntrants(bracket, actualPicks);

  // Track which slots feed their loser into a lower bracket match
  const slotsWithLoserFeed = new Set<string>();
  for (const m of bracket.matches) {
    if (m.loserSourceMatchA) slotsWithLoserFeed.add(m.loserSourceMatchA);
    if (m.loserSourceMatchB) slotsWithLoserFeed.add(m.loserSourceMatchB);
  }

  for (const slot of bracket.matches) {
    const winner = actualWinnersBySlot[slot.id];
    if (!winner) continue;
    const e = entrants[slot.id];
    const loser =
      winner === e?.teamAId
        ? e?.teamBId
        : winner === e?.teamBId
        ? e?.teamAId
        : null;
    if (loser && !slotsWithLoserFeed.has(slot.id)) {
      eliminated.add(loser);
    }
  }
  return eliminated;
}

/** Grades a user's playoff bracket against actual slot winners and computes max possible points. */
export function gradeBracketPick(params: {
  bracket: DivisionPlayoffBracket;
  actualWinnersBySlot: Record<string, string | null>;
  userPicks: Record<string, PickemBracketSlotPick>;
  scoringRules?: Partial<PickemScoringRules> | null;
}): GradedBracketSummary {
  const { bracket, actualWinnersBySlot, userPicks, scoringRules } = params;
  const eliminated = computeEliminatedTeams(bracket, actualWinnersBySlot);

  let earnedPoints = 0;
  let maxPossiblePoints = 0;
  let correctSlots = 0;
  let gradedSlots = 0;
  const slots: Record<string, GradedBracketSlot> = {};

  for (const slot of bracket.matches) {
    const pts = getSlotPoints(slot, bracket, scoringRules);
    const pickedWinnerId = userPicks[slot.id]?.winnerTeamId ?? null;
    const actualWinnerId = actualWinnersBySlot[slot.id] ?? null;

    if (actualWinnerId) {
      gradedSlots += 1;
      const isCorrect = pickedWinnerId != null && pickedWinnerId === actualWinnerId;
      if (isCorrect) {
        correctSlots += 1;
        earnedPoints += pts;
        maxPossiblePoints += pts;
      }
      slots[slot.id] = {
        slotId: slot.id,
        pickedWinnerId,
        actualWinnerId,
        status: isCorrect ? "correct" : "busted",
        pointsAwarded: isCorrect ? pts : 0,
        potentialPoints: isCorrect ? pts : 0,
      };
    } else {
      const stillAlive =
        pickedWinnerId != null && !eliminated.has(pickedWinnerId);
      const potential = stillAlive ? pts : 0;
      maxPossiblePoints += potential;
      slots[slot.id] = {
        slotId: slot.id,
        pickedWinnerId,
        actualWinnerId: null,
        status: pickedWinnerId && !stillAlive ? "busted" : "pending",
        pointsAwarded: 0,
        potentialPoints: potential,
      };
    }
  }

  const finalSlot = getFinalBracketSlot(bracket);
  const championTeamId = finalSlot
    ? userPicks[finalSlot.id]?.winnerTeamId ?? null
    : null;
  const actualChamp = finalSlot ? actualWinnersBySlot[finalSlot.id] ?? null : null;
  const isChampionAlive = Boolean(
    championTeamId &&
      (actualChamp ? actualChamp === championTeamId : !eliminated.has(championTeamId))
  );

  return {
    earnedPoints,
    maxPossiblePoints,
    correctSlots,
    gradedSlots,
    totalSlots: bracket.matches.length,
    championTeamId,
    isChampionAlive,
    slots,
  };
}

/** Computes community pick percentages per slot and for overall champion. */
export function computeBracketCommunityOdds(
  bracket: DivisionPlayoffBracket,
  allUserBrackets: Array<{
    picks: Record<string, PickemBracketSlotPick>;
    champion_team_id: string | null;
  }>
): BracketCommunityOdds {
  const totalBrackets = allUserBrackets.length;
  const champCounts: Record<string, number> = {};
  const slotCounts: Record<string, Record<string, number>> = {};

  for (const entry of allUserBrackets) {
    if (entry.champion_team_id) {
      champCounts[entry.champion_team_id] =
        (champCounts[entry.champion_team_id] ?? 0) + 1;
    }
    for (const slot of bracket.matches) {
      const winnerId = entry.picks?.[slot.id]?.winnerTeamId;
      if (!winnerId) continue;
      if (!slotCounts[slot.id]) slotCounts[slot.id] = {};
      slotCounts[slot.id][winnerId] = (slotCounts[slot.id][winnerId] ?? 0) + 1;
    }
  }

  const championPctByTeamId: Record<string, number> = {};
  if (totalBrackets > 0) {
    for (const [teamId, count] of Object.entries(champCounts)) {
      championPctByTeamId[teamId] = Math.round((count / totalBrackets) * 100);
    }
  }

  const slotWinnerPctBySlotId: Record<string, Record<string, number>> = {};
  for (const [slotId, teamCounts] of Object.entries(slotCounts)) {
    const slotTotal = Object.values(teamCounts).reduce((a, b) => a + b, 0);
    slotWinnerPctBySlotId[slotId] = {};
    if (slotTotal > 0) {
      for (const [teamId, count] of Object.entries(teamCounts)) {
        slotWinnerPctBySlotId[slotId][teamId] = Math.round(
          (count / slotTotal) * 100
        );
      }
    }
  }

  return { totalBrackets, championPctByTeamId, slotWinnerPctBySlotId };
}

/** Checks whether the playoff bracket challenge is locked for a given season/division. */
export function isBracketPickLocked(params: {
  bracketLockAt: string | null | undefined;
  playoffMatches: Pick<
    SeasonMatch,
    "status" | "scheduled_at" | "winner_team_id" | "stage"
  >[];
  hasPlayoffResult?: boolean;
  isSeasonArchived?: boolean;
  nowMs?: number;
}): { locked: boolean; reason: string | null; locksAtMs: number | null } {
  const {
    bracketLockAt,
    playoffMatches,
    hasPlayoffResult = false,
    isSeasonArchived = false,
    nowMs = Date.now(),
  } = params;

  const explicitLock = bracketLockAt ? Date.parse(bracketLockAt) : NaN;
  const earliestPlayoff = playoffMatches
    .filter((m) => m.stage === "playoffs" && m.scheduled_at)
    .map((m) => Date.parse(m.scheduled_at!))
    .filter((n) => !Number.isNaN(n))
    .sort((a, b) => a - b)[0];

  const locksAtMs = !Number.isNaN(explicitLock)
    ? explicitLock
    : earliestPlayoff ?? null;

  if (isSeasonArchived) {
    return { locked: true, reason: "Season archived", locksAtMs };
  }
  if (
    hasPlayoffResult ||
    playoffMatches.some(
      (m) =>
        m.stage === "playoffs" &&
        (m.status !== "scheduled" || Boolean(m.winner_team_id))
    )
  ) {
    return { locked: true, reason: "Playoffs underway", locksAtMs };
  }
  if (locksAtMs != null && nowMs >= locksAtMs) {
    return { locked: true, reason: "Bracket lock passed", locksAtMs };
  }
  return { locked: false, reason: null, locksAtMs };
}
