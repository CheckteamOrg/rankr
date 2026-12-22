import { describe, expect, it } from "vitest";
import {
  computeBuchholzScores,
  getSwissMatchStake,
  resolveSwissStatus,
  sortSwissStandings,
  suggestNextSwissRoundPairings,
} from "@/utils/swissEngine";
import type { AggregatedTeamStats } from "@/utils/riotStatsAggregation";
import type { SeasonMatch, SwissConfig } from "@/types/database";

function makeTeam(
  id: string,
  name: string,
  sw: number,
  sl: number,
  gw = sw,
  gl = sl
): AggregatedTeamStats {
  const games = gw + gl;
  return {
    teamId: id,
    teamName: name,
    logoUrl: null,
    divisionId: "div-1",
    divisionName: "Swiss",
    players: [],
    games,
    wins: gw,
    seriesWins: sw,
    seriesLosses: sl,
    winRate: games > 0 ? Math.round((gw / games) * 1000) / 10 : 0,
    avgKda: 3,
    avgDpm: 500,
    avgGpm: 400,
    avgCsPerMin: 8,
    avgGameMinutes: 30,
    blueGames: 0,
    blueWins: 0,
    redGames: 0,
    redWins: 0,
    topChampions: [],
  };
}

describe("swissEngine", () => {
  const worldsConfig: SwissConfig = {
    winsToQualify: 3,
    lossesToEliminate: 3,
    tiebreaker: "buchholz",
    elimPromoBestOf: 3,
  };

  it("classifies qualified, eliminated, and active teams accurately", () => {
    expect(resolveSwissStatus(3, 0, worldsConfig)).toBe("qualified");
    expect(resolveSwissStatus(3, 2, worldsConfig)).toBe("qualified");
    expect(resolveSwissStatus(0, 3, worldsConfig)).toBe("eliminated");
    expect(resolveSwissStatus(2, 3, worldsConfig)).toBe("eliminated");
    expect(resolveSwissStatus(2, 2, worldsConfig)).toBe("active");
    // Fixed-round Swiss (no thresholds) keeps everyone active
    expect(resolveSwissStatus(3, 0, { tiebreaker: "buchholz" })).toBe("active");
  });

  it("computes Buchholz scores and sorts Swiss standings accurately", () => {
    // T1 (3-0) beat T3 (2-1) and T4 (1-2) => BH = (2-1) + (1-2) = 0
    // T2 (3-0) beat T5 (3-1) and T6 (2-1) => BH = (3-1) + (2-1) = +3
    const teams = [
      makeTeam("t1", "Alpha", 3, 0, 4, 0),
      makeTeam("t2", "Beta", 3, 0, 4, 0),
      makeTeam("t3", "Gamma", 2, 1),
      makeTeam("t4", "Delta", 1, 2),
      makeTeam("t5", "Epsilon", 3, 1),
      makeTeam("t6", "Zeta", 2, 1),
      makeTeam("t7", "Omega", 0, 3),
    ];
    const pairs = [
      { teamAId: "t1", teamBId: "t3", teamAName: "Alpha", teamBName: "Gamma" },
      { teamAId: "t1", teamBId: "t4", teamAName: "Alpha", teamBName: "Delta" },
      { teamAId: "t2", teamBId: "t5", teamAName: "Beta", teamBName: "Epsilon" },
      { teamAId: "t2", teamBId: "t6", teamAName: "Beta", teamBName: "Zeta" },
    ];
    const bh = computeBuchholzScores(teams, pairs);
    expect(bh.get("t1")).toBe(0);
    expect(bh.get("t2")).toBe(3);

    for (const t of teams) {
      t.buchholzScore = bh.get(t.teamId) ?? 0;
      t.swissStatus = resolveSwissStatus(
        t.seriesWins ?? 0,
        t.seriesLosses ?? 0,
        worldsConfig
      );
    }

    const sorted = sortSwissStandings(teams, worldsConfig);
    // Beta (3-0, BH +3) beats Alpha (3-0, BH 0), both beat Epsilon (3-1), Omega (0-3) is last
    expect(sorted[0].teamId).toBe("t2");
    expect(sorted[1].teamId).toBe("t1");
    expect(sorted[2].teamId).toBe("t5");
    expect(sorted[sorted.length - 1].teamId).toBe("t7");
  });

  it("identifies qualify, elimination, and decider stakes cleanly", () => {
    expect(
      getSwissMatchStake({ wins: 2, losses: 0 }, { wins: 2, losses: 0 }, worldsConfig)
    ).toBe("qualify");
    expect(
      getSwissMatchStake({ wins: 0, losses: 2 }, { wins: 0, losses: 2 }, worldsConfig)
    ).toBe("elimination");
    expect(
      getSwissMatchStake({ wins: 2, losses: 2 }, { wins: 2, losses: 2 }, worldsConfig)
    ).toBe("decider");
    expect(
      getSwissMatchStake({ wins: 1, losses: 1 }, { wins: 1, losses: 1 }, worldsConfig)
    ).toBeNull();
  });

  it("simulates a full 5-round 16-team Worlds Swiss without rematches and assigns Bo3 to elim/promo matches", () => {
    const teams = Array.from({ length: 16 }, (_, i) => ({
      id: `team-${i + 1}`,
      name: `Team ${String(i + 1).padStart(2, "0")}`,
    }));
    const matches: Pick<
      SeasonMatch,
      "team_a_id" | "team_b_id" | "team_a_score" | "team_b_score" | "winner_team_id" | "status"
    >[] = [];

    for (let round = 1; round <= 5; round++) {
      const pairings = suggestNextSwissRoundPairings(
        teams,
        matches,
        worldsConfig,
        1
      );
      expect(pairings.length).toBeGreaterThan(0);
      for (const p of pairings) {
        expect(p.isRematch).toBe(false);
        if (p.stake) {
          expect(p.bestOf).toBe(3);
        } else {
          expect(p.bestOf).toBe(1);
        }
        // Deterministically let teamA win
        matches.push({
          team_a_id: p.teamAId,
          team_b_id: p.teamBId,
          team_a_score: p.bestOf === 3 ? 2 : 1,
          team_b_score: 0,
          winner_team_id: p.teamAId,
          status: "completed",
        });
      }
    }

    // After 5 rounds of 16-team 3W/3L Swiss, 0 active teams should remain!
    const round6 = suggestNextSwissRoundPairings(teams, matches, worldsConfig, 1);
    expect(round6).toHaveLength(0);
  });
});
