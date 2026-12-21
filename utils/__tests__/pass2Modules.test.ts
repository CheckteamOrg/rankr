import { describe, expect, it } from "vitest";
import { buildOverlayBracketRounds } from "@/components/broadcast/scenes/bracketBuilder";
import {
  attachConsensusChanges,
  computeAverageTeamRankings,
  type ConsensusRankingInput,
} from "@/utils/averageRankings";
import {
  resolveActiveKeyAlerts,
  type MatchupBreakdown,
} from "@/utils/matchupAnalysis";
import {
  canonicalRoundKey,
  computeMeanStd,
  formatClock,
  formatDeltaPct,
  zScore,
} from "@/utils/runback/helpers";
import type { DivisionPlayoffBracket } from "@/types/database";

describe("buildOverlayBracketRounds", () => {
  it("resolves double-elimination winner advancement, loser drop-down, and placeholders", () => {
    const playoffBracket: DivisionPlayoffBracket = {
      format: "4-team-double",
      seeds: [
        { seed: 1, teamId: "t1", teamName: "Alpha", logoUrl: null },
        { seed: 2, teamId: "t2", teamName: "Bravo", logoUrl: null },
        { seed: 3, teamId: "t3", teamName: "Charlie", logoUrl: null },
        { seed: 4, teamId: "t4", teamName: "Delta", logoUrl: null },
      ],
      matches: [
        {
          id: "ub1",
          label: "UB Semi 1",
          roundLabel: "Upper Semis",
          roundOrder: 1,
          bracketSide: "upper",
          teamAId: "t1",
          teamASeed: 1,
          teamBId: "t4",
          teamBSeed: 4,
        },
        {
          id: "ub2",
          label: "UB Semi 2",
          roundLabel: "Upper Semis",
          roundOrder: 1,
          bracketSide: "upper",
          teamAId: "t2",
          teamASeed: 2,
          teamBId: "t3",
          teamBSeed: 3,
        },
        {
          id: "ubf",
          label: "Upper Finals",
          roundLabel: "Upper Finals",
          roundOrder: 2,
          bracketSide: "upper",
          sourceMatchA: "ub1",
          sourceMatchB: "ub2",
        },
        {
          id: "lb1",
          label: "Lower Round 1",
          roundLabel: "Lower Semis",
          roundOrder: 1,
          bracketSide: "lower",
          loserSourceMatchA: "ub1",
          loserSourceMatchB: "ub2",
        },
      ],
    };

    const result = buildOverlayBracketRounds({
      playoffBracket,
      standings: [],
      playoffSeries: [
        {
          seriesKey: "s-ub1",
          matchLabel: "UB1_Alpha_Delta",
          roundLabel: "Upper Semis",
          roundOrder: 1,
          divisionId: "div-baron",
          teamAId: "t1",
          teamAName: "Alpha",
          teamALogoUrl: null,
          teamASeed: 1,
          teamAWins: 2,
          teamBId: "t4",
          teamBName: "Delta",
          teamBLogoUrl: null,
          teamBSeed: 4,
          teamBWins: 1,
          winnerTeamName: "Alpha",
          gamesCount: 3,
        },
      ],
    });

    expect(result.isDoubleElim).toBe(true);
    expect(result.upperRounds).toHaveLength(2);
    expect(result.lowerRounds).toHaveLength(1);

    const ubFinals = result.upperRounds[1].cards[0];
    expect(ubFinals.sideA.name).toBe("Alpha");
    expect(ubFinals.sideA.isPlaceholder).toBe(false);
    expect(ubFinals.sideB.name).toBe("Winner of UB Semi 2");
    expect(ubFinals.sideB.isPlaceholder).toBe(true);

    const lb1 = result.lowerRounds[0].cards[0];
    expect(lb1.sideA.name).toBe("Delta");
    expect(lb1.sideA.isPlaceholder).toBe(false);
    expect(lb1.sideB.name).toBe("Loser of UB Semi 2");
    expect(lb1.sideB.isPlaceholder).toBe(true);
  });

  it("falls back to playoffSeries rounds when no explicit bracket config exists", () => {
    const result = buildOverlayBracketRounds({
      playoffBracket: null,
      standings: [],
      playoffSeries: [
        {
          seriesKey: "po-f",
          matchLabel: "Finals_Alpha_Bravo",
          roundLabel: "Finals",
          roundOrder: 3,
          divisionId: "div-dragon",
          teamAId: "t1",
          teamAName: "Alpha",
          teamALogoUrl: null,
          teamASeed: 1,
          teamAWins: 3,
          teamBId: "t2",
          teamBName: "Bravo",
          teamBLogoUrl: null,
          teamBSeed: 2,
          teamBWins: 1,
          winnerTeamName: "Alpha",
          gamesCount: 4,
        },
      ],
    });

    expect(result.isDoubleElim).toBe(false);
    expect(result.lowerRounds).toHaveLength(0);
    expect(result.upperRounds).toHaveLength(1);
    expect(result.upperRounds[0].cards[0].sideA.won).toBe(true);
    expect(result.upperRounds[0].cards[0].sideB.won).toBe(false);
  });
});

describe("computeAverageTeamRankings & attachConsensusChanges", () => {
  it("applies Olympic trimmed mean when a team has 5+ rankings and tracks rank deltas", () => {
    const makeRanking = (
      id: string,
      username: string,
      ranks: { teamId: string; name: string; rank: number }[]
    ): ConsensusRankingInput => ({
      id,
      profiles: { username, avatar_url: null },
      ranking_entries: ranks.map((r) => ({
        rank: r.rank,
        team_id: r.teamId,
        team_name_snapshot: r.name,
        teams: { id: r.teamId, name: r.name, logo_url: null },
      })),
    });

    // Team A ranks: [1, 2, 2, 2, 8] -> Olympic drops 1 and 8 -> mean(2, 2, 2) = 2.0
    // Team B ranks: [1, 1, 3, 4, 4] -> Olympic drops 1 and 4 -> mean(1, 3, 4) = 2.667
    const rankings = [
      makeRanking("r1", "u1", [
        { teamId: "a", name: "Alpha", rank: 1 },
        { teamId: "b", name: "Bravo", rank: 1 },
      ]),
      makeRanking("r2", "u2", [
        { teamId: "a", name: "Alpha", rank: 2 },
        { teamId: "b", name: "Bravo", rank: 1 },
      ]),
      makeRanking("r3", "u3", [
        { teamId: "a", name: "Alpha", rank: 2 },
        { teamId: "b", name: "Bravo", rank: 3 },
      ]),
      makeRanking("r4", "u4", [
        { teamId: "a", name: "Alpha", rank: 2 },
        { teamId: "b", name: "Bravo", rank: 4 },
      ]),
      makeRanking("r5", "u5", [
        { teamId: "a", name: "Alpha", rank: 8 },
        { teamId: "b", name: "Bravo", rank: 4 },
      ]),
    ];

    const current = computeAverageTeamRankings(rankings);
    expect(current).toHaveLength(2);
    expect(current[0].teamKey).toBe("a");
    expect(current[0].averageRank).toBeCloseTo(2.0, 5);
    expect(current[0].consensusRank).toBe(1);
    expect(current[1].teamKey).toBe("b");
    expect(current[1].averageRank).toBeCloseTo(8 / 3, 5);
    expect(current[1].consensusRank).toBe(2);

    const prev = [
      { ...current[1], consensusRank: 1 },
      { ...current[0], consensusRank: 2 },
    ];
    const withChanges = attachConsensusChanges(current, prev);
    expect(withChanges[0].rankChange).toBe(1); // moved #2 -> #1
    expect(withChanges[1].rankChange).toBe(-1); // moved #1 -> #2
  });
});

describe("resolveActiveKeyAlerts", () => {
  it("filters out alerts involving subbed-out players and promotes backups", () => {
    const mockMatchup = {
      majorKeyAlerts: [
        { tag: "Headliner", text: "Top lane clash", playerKeys: ["p-top-a", "p-top-b"] },
        { tag: "Macro", text: "Fast early game" },
      ],
      majorKeyAlertPool: [
        {
          category: "lane",
          score: 95,
          alert: {
            tag: "Headliner",
            text: "Top lane clash",
            playerKeys: ["p-top-a", "p-top-b"],
          },
        },
        {
          category: "lane",
          score: 82,
          alert: {
            tag: "Mid Clash",
            text: "Mid lane mismatch",
            playerKeys: ["p-mid-a", "p-mid-b"],
          },
        },
        {
          category: "macro",
          score: 70,
          alert: { tag: "Macro", text: "Fast early game" },
        },
      ],
    } as unknown as MatchupBreakdown;

    const resolved = resolveActiveKeyAlerts(mockMatchup, ["p-top-a"]);
    expect(resolved.map((a) => a.tag)).toEqual(["Mid Clash", "Macro"]);
  });
});

describe("runback helpers", () => {
  it("computes mean/std, z-scores, clocks, deltas, and round keys deterministically", () => {
    const stats = computeMeanStd([10, 20, 30]);
    expect(stats.mean).toBe(20);
    expect(stats.std).toBeCloseTo(Math.sqrt(200 / 3), 5);
    expect(zScore(30, stats.mean, stats.std)).toBeGreaterThan(1);
    expect(zScore(10, stats.mean, stats.std, true)).toBeGreaterThan(1);
    expect(formatClock(1865)).toBe("31:05");
    expect(formatClock(-5)).toBe("0:00");
    expect(formatDeltaPct(120, 100, "role")).toBe("+20% vs role avg");
    expect(canonicalRoundKey("Week 3_Game 2")).toBe("week 3");
  });
});
