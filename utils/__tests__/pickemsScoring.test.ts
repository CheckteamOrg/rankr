import { describe, expect, it } from "vitest";
import {
  classifyOutcomeTag,
  getValidSeriesScores,
  gradeMatchPickems,
  isMatchPickLocked,
  resolveMatchOutcome,
  validateSeriesScorePick,
} from "@/utils/pickemsScoring";
import type { SeasonMatch } from "@/types/database";

function makeMatch(overrides: Partial<SeasonMatch> = {}): SeasonMatch {
  return {
    id: "m1",
    season_id: "s1",
    division_id: "d1",
    stage: "regular",
    round_number: 1,
    round_label: "Round 1",
    best_of: 1,
    team_a_id: "tA",
    team_b_id: "tB",
    scheduled_at: "2026-06-01T20:00:00Z",
    status: "scheduled",
    bracket_slot_id: null,
    team_a_score: null,
    team_b_score: null,
    winner_team_id: null,
    created_at: "2026-05-01T00:00:00Z",
    updated_at: "2026-05-01T00:00:00Z",
    ...overrides,
  };
}

describe("pickemsScoring", () => {
  it("enforces lock boundaries accurately (1s before vs exact lock time)", () => {
    const m = makeMatch({ scheduled_at: "2026-06-01T20:00:00Z" });
    const lockMs = Date.parse("2026-06-01T20:00:00Z");

    expect(
      isMatchPickLocked({
        match: m,
        allMatches: [m],
        config: null,
        nowMs: lockMs - 1000,
      }).locked
    ).toBe(false);

    expect(
      isMatchPickLocked({
        match: m,
        allMatches: [m],
        config: null,
        nowMs: lockMs,
      }).locked
    ).toBe(true);

    expect(
      isMatchPickLocked({
        match: makeMatch({ status: "live", scheduled_at: "2026-06-01T20:00:00Z" }),
        allMatches: [m],
        config: null,
        nowMs: lockMs - 60_000,
      }).locked
    ).toBe(true);

    expect(
      isMatchPickLocked({
        match: m,
        allMatches: [m],
        config: {
          lock_mode: "per_match",
          preseason_lock_at: null,
          bracket_lock_at: null,
          manual_locked_rounds: [1],
          manual_locked_match_ids: [],
        },
        nowMs: lockMs - 60_000,
      }).locked
    ).toBe(true);
  });

  it("validates Bo3 and Bo5 series score picks strictly", () => {
    expect(getValidSeriesScores(3)).toEqual([
      { winnerScore: 2, loserScore: 0 },
      { winnerScore: 2, loserScore: 1 },
    ]);
    expect(
      validateSeriesScorePick({
        bestOf: 3,
        pickedTeamId: "tA",
        teamAId: "tA",
        teamBId: "tB",
        scoreA: 2,
        scoreB: 1,
      })
    ).toEqual({ ok: true, scoreA: 2, scoreB: 1 });

    // Winner cannot have fewer games than loser
    expect(
      validateSeriesScorePick({
        bestOf: 3,
        pickedTeamId: "tA",
        teamAId: "tA",
        teamBId: "tB",
        scoreA: 1,
        scoreB: 2,
      }).ok
    ).toBe(false);

    // Impossible Bo5 score
    expect(
      validateSeriesScorePick({
        bestOf: 5,
        pickedTeamId: "tB",
        teamAId: "tA",
        teamBId: "tB",
        scoreA: 0,
        scoreB: 2,
      }).ok
    ).toBe(false);
  });

  it("resolves outcomes from season_matches or falls back to ingested series", () => {
    const m1 = makeMatch({
      id: "m1",
      status: "completed",
      team_a_score: 2,
      team_b_score: 1,
      winner_team_id: "tA",
    });
    const m2 = makeMatch({ id: "m2", round_number: 2, round_label: "Round 2" });
    const teamNames = new Map([
      ["tA", "Checkmates"],
      ["tB", "Miners"],
    ]);

    expect(resolveMatchOutcome(m1, teamNames, [])).toMatchObject({
      winnerTeamId: "tA",
      scoreA: 2,
      scoreB: 1,
      source: "season_match",
    });

    expect(
      resolveMatchOutcome(m2, teamNames, [
        {
          roundLabel: "Round 2",
          matchLabel: "Round2_Miners_Checkmates",
          teamA: "Miners",
          teamB: "Checkmates",
          teamAWins: 1,
          teamBWins: 0,
        },
      ])
    ).toMatchObject({
      winnerTeamId: "tB",
      scoreA: 0,
      scoreB: 1,
      source: "ingested_series",
    });

    // Must NOT match a Round 1 ingested game against a Round 2 rematch
    expect(
      resolveMatchOutcome(m2, teamNames, [
        {
          roundLabel: "Round 1",
          matchLabel: "Round1_Miners_Checkmates",
          teamA: "Miners",
          teamB: "Checkmates",
          teamAWins: 1,
          teamBWins: 0,
        },
      ]).isCompleted
    ).toBe(false);
  });

  it("grades match picks with exact score bonuses, streaks, and upset tags", () => {
    const m1 = makeMatch({ id: "m1", round_number: 1, best_of: 1 });
    const m2 = makeMatch({ id: "m2", round_number: 2, best_of: 3 });

    const outcomes = new Map([
      [
        "m1",
        {
          matchId: "m1",
          winnerTeamId: "tB",
          scoreA: 0,
          scoreB: 1,
          isCompleted: true,
          source: "season_match" as const,
        },
      ],
      [
        "m2",
        {
          matchId: "m2",
          winnerTeamId: "tA",
          scoreA: 2,
          scoreB: 1,
          isCompleted: true,
          source: "season_match" as const,
        },
      ],
    ]);

    const locked = new Map([
      ["m1", true],
      ["m2", true],
    ]);

    // 5 users pick m1: only u1 picks tB (20% -> Major Upset)
    const picks = [
      { match_id: "m1", user_id: "u1", picked_team_id: "tB", picked_score_a: null, picked_score_b: null },
      { match_id: "m1", user_id: "u2", picked_team_id: "tA", picked_score_a: null, picked_score_b: null },
      { match_id: "m1", user_id: "u3", picked_team_id: "tA", picked_score_a: null, picked_score_b: null },
      { match_id: "m1", user_id: "u4", picked_team_id: "tA", picked_score_a: null, picked_score_b: null },
      { match_id: "m1", user_id: "u5", picked_team_id: "tA", picked_score_a: null, picked_score_b: null },
      // m2 Bo3: u1 gets exact 2-1 (+2 pts), u2 gets winner only 2-0 (+1 pt)
      { match_id: "m2", user_id: "u1", picked_team_id: "tA", picked_score_a: 2, picked_score_b: 1 },
      { match_id: "m2", user_id: "u2", picked_team_id: "tA", picked_score_a: 2, picked_score_b: 0 },
    ];

    const res = gradeMatchPickems({
      matches: [m1, m2],
      outcomesByMatchId: outcomes,
      lockedByMatchId: locked,
      picks,
      config: {
        scoring_rules: { matchWinner: 1, exactSeriesScore: 1, bracketRoundPoints: [2, 4, 6] },
        show_prelock_split: true,
        min_entries_for_split: 5,
      },
    });

    expect(res.consensusByMatchId["m1"].outcomeTag).toBe("Major Upset");
    expect(res.consensusByMatchId["m1"].pctCorrect).toBe(20);
    expect(classifyOutcomeTag(50)).toBe("Toss-up");
    expect(classifyOutcomeTag(75)).toBe("Expected");

    const u1 = res.userScores.find((u) => u.userId === "u1")!;
    const u2 = res.userScores.find((u) => u.userId === "u2")!;
    expect(u1).toMatchObject({
      points: 3,
      correct: 2,
      exactScores: 1,
      currentStreak: 2,
      upsetsCalled: 1,
    });
    expect(u2).toMatchObject({
      points: 1,
      correct: 1,
      exactScores: 0,
      currentStreak: 1,
    });
  });
});
