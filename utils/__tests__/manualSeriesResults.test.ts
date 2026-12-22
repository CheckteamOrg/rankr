import { describe, expect, it } from "vitest";
import {
  buildIngestedSeriesSignatures,
  buildManualLeagueSeriesDetails,
  buildManualPlayoffSeries,
  isManualScoredMatch,
  mergeManualRegularMatchesIntoTeams,
  normalizeManualSeriesKey,
  type ManualScoredMatch,
} from "@/utils/manualSeriesResults";
import type { AggregatedTeamStats } from "@/utils/riotStatsAggregation";

function makeTeam(
  teamId: string,
  teamName: string,
  divisionId = "div-1"
): AggregatedTeamStats {
  return {
    teamId,
    teamName,
    logoUrl: null,
    divisionId,
    divisionName: "Division 1",
    players: [],
    games: 0,
    wins: 0,
    seriesWins: 0,
    seriesLosses: 0,
    winRate: 0,
    avgKda: 0,
    avgDpm: 0,
    avgGpm: 0,
    avgCsPerMin: 0,
    avgGameMinutes: 0,
    blueGames: 0,
    blueWins: 0,
    redGames: 0,
    redWins: 0,
    topChampions: [],
  };
}

function makeManualMatch(
  overrides: Partial<ManualScoredMatch> & {
    id: string;
    team_a_id: string;
    team_b_id: string;
    team_a_score: number;
    team_b_score: number;
  }
): ManualScoredMatch {
  return {
    season_id: "s-1",
    division_id: "div-1",
    stage: "regular",
    round_number: 1,
    round_label: "Round 1",
    best_of: 3,
    scheduled_at: "2026-06-01T00:00:00Z",
    status: "completed",
    bracket_slot_id: null,
    winner_team_id: null,
    ...overrides,
  };
}

describe("manualSeriesResults", () => {
  it("validates scored manual matches", () => {
    expect(
      isManualScoredMatch({
        team_a_id: "a",
        team_b_id: "b",
        team_a_score: 2,
        team_b_score: 1,
      })
    ).toBe(true);
    expect(
      isManualScoredMatch({
        team_a_id: "a",
        team_b_id: "b",
        team_a_score: 0,
        team_b_score: 0,
      })
    ).toBe(false);
    expect(
      isManualScoredMatch({
        team_a_id: "a",
        team_b_id: null,
        team_a_score: 2,
        team_b_score: 0,
      })
    ).toBe(false);
  });

  it("merges regular-season manual scores into team standings and deduplicates against ingested series", () => {
    const teams = [makeTeam("t1", "Alpha"), makeTeam("t2", "Beta")];
    const matches: ManualScoredMatch[] = [
      makeManualMatch({
        id: "m1",
        round_number: 1,
        round_label: "Round 1",
        team_a_id: "t1",
        team_b_id: "t2",
        team_a_score: 2,
        team_b_score: 1,
      }),
      makeManualMatch({
        id: "m2",
        round_number: 2,
        round_label: "Round 2",
        team_a_id: "t1",
        team_b_id: "t2",
        team_a_score: 2,
        team_b_score: 0,
      }),
    ];

    // Round 1 is already ingested via sheet/DB; Round 2 is manual-only (e.g., forfeit)
    const ingested = buildIngestedSeriesSignatures([
      {
        matchLabel: "Round1_Alpha_vs_Beta",
        roundLabel: "Round 1",
        teamA: "Alpha",
        teamB: "Beta",
      },
    ]);

    const res = mergeManualRegularMatchesIntoTeams(teams, matches, ingested);
    expect(res.mergedCount).toBe(1);

    const alpha = res.teams.find((t) => t.teamId === "t1")!;
    const beta = res.teams.find((t) => t.teamId === "t2")!;
    expect(alpha.seriesWins).toBe(1);
    expect(alpha.seriesLosses).toBe(0);
    expect(alpha.wins).toBe(2);
    expect(alpha.games).toBe(2);
    expect(beta.seriesWins).toBe(0);
    expect(beta.seriesLosses).toBe(1);
    expect(beta.wins).toBe(0);
    expect(beta.games).toBe(2);
  });

  it("synthesizes PlayoffSeriesMatchup and LeagueSeriesDetail for manual playoffs", () => {
    const teams = [
      { ...makeTeam("t1", "Alpha"), seed: 1 },
      { ...makeTeam("t2", "Beta"), seed: 2 },
    ];
    const playoffMatch = makeManualMatch({
      id: "pm-1",
      stage: "playoffs",
      round_number: 1,
      round_label: "Grand Finals",
      best_of: 5,
      team_a_id: "t1",
      team_b_id: "t2",
      team_a_score: 3,
      team_b_score: 2,
    });

    const playoffSeries = buildManualPlayoffSeries([playoffMatch], teams, []);
    expect(playoffSeries).toHaveLength(1);
    expect(playoffSeries[0].seriesKey).toBe(normalizeManualSeriesKey("pm-1"));
    expect(playoffSeries[0].winnerTeamName).toBe("Alpha");
    expect(playoffSeries[0].teamAWins).toBe(3);
    expect(playoffSeries[0].teamBWins).toBe(2);
    expect(playoffSeries[0].isManualResult).toBe(true);

    const teamMap = new Map([
      ["t1", "Alpha"],
      ["t2", "Beta"],
    ]);
    const leagueSeries = buildManualLeagueSeriesDetails(
      [playoffMatch],
      teamMap,
      []
    );
    expect(leagueSeries).toHaveLength(1);
    expect(leagueSeries[0].isManualResult).toBe(true);
    expect(leagueSeries[0].games).toEqual([]);
  });
});
