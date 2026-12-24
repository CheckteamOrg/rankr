import { describe, expect, it } from "vitest";
import {
  buildCrystalBallPreset,
  gradeCrystalBall,
  rankTopThreeTiers,
  resolveCrystalBallAnswers,
  scoreSingleCrystalBallPick,
} from "@/utils/pickemsCrystalBall";
import type { CrystalBallQuestion } from "@/types/database";
import type { AggregatedPlayerStats } from "@/utils/riotStatsAggregation";

function makePlayer(
  key: string,
  name: string,
  overrides: Partial<AggregatedPlayerStats> = {}
): AggregatedPlayerStats {
  return {
    playerKey: key,
    riotId: name,
    displayName: name,
    teamId: "t1",
    teamName: "Team 1",
    teamLogoUrl: null,
    divisionId: "d1",
    divisionName: "Baron",
    role: "Mid",
    soloTier: null,
    soloRank: null,
    soloLp: null,
    rankScore: 0,
    games: 5,
    wins: 3,
    losses: 2,
    winRate: 60,
    kda: 3,
    killsPerGame: 5,
    deathsPerGame: 3,
    assistsPerGame: 6,
    csPerMin: 8,
    dpm: 600,
    gpm: 400,
    visionPerMin: 1,
    kpPct: 65,
    damageSharePct: 25,
    goldSharePct: 22,
    avgGameMinutes: 30,
    avgGoldDiff: 0,
    avgGoldDiff15: 0,
    avgPostLaneGdPerMin: 0,
    soloKills: 5,
    hasSoloKillsData: true,
    firstBloodPct: 20,
    turretDpm: 100,
    mitigatedPerMin: 400,
    mitigatedPerDeath: 1000,
    objectiveDpm: 200,
    ccPerMin: 15,
    leagueRating: 75,
    topChampions: [
      { name: "Ahri", games: 3, wins: 2 },
      { name: "Syndra", games: 2, wins: 1 },
    ],
    masteryTop4: [],
    matches: [],
    syncedAt: null,
    deepSyncedAt: null,
    syncError: null,
    ...overrides,
  };
}

function makeQuestion(
  overrides: Partial<CrystalBallQuestion> = {}
): CrystalBallQuestion {
  return {
    id: "q1",
    season_id: "s1",
    division_id: "d1",
    sort_order: 1,
    category: "player_stat",
    prompt: "Highest DPM",
    answer_type: "player",
    stat_metric: "highest_dpm",
    role_filter: null,
    points_config: { podium: [3, 2, 1] },
    manual_answer: null,
    is_locked: false,
    created_at: "2026-05-01T00:00:00Z",
    updated_at: "2026-05-01T00:00:00Z",
    ...overrides,
  };
}

describe("pickemsCrystalBall", () => {
  it("builds SCDL and LoL Esports presets cleanly", () => {
    const scdl = buildCrystalBallPreset("scdl_standard", 8);
    const lol = buildCrystalBallPreset("lol_esports_meta", 8);
    // 4 standings (top half) + 1 champ (standings) + 5 team + 6 award + 10 player_stat = 26
    expect(scdl.length).toBe(26);
    // + 4 champion_meta = 30
    expect(lol.length).toBe(30);
    const noStats = buildCrystalBallPreset("rankr_no_stats", 8);
    // 4 standings + 1 champ + 6 staff-entry awards = 11
    expect(noStats.length).toBe(11);
    expect(
      noStats
        .filter((q) => q.category === "award")
        .every((q) => q.stat_metric === null)
    ).toBe(true);
    expect(scdl.find((q) => q.prompt === "Division Champion")?.category).toBe(
      "standings"
    );
  });

  it("grades team stats, role-filtered Rankr Rating, and champion presence", () => {
    const players = [
      makePlayer("p1", "TopA", {
        teamId: "t1",
        teamName: "Alpha",
        role: "Top",
        avgGameMinutes: 27,
        deathsPerGame: 2,
        leagueRating: 88,
      }),
      makePlayer("p2", "TopB", {
        teamId: "t2",
        teamName: "Beta",
        role: "Top",
        avgGameMinutes: 35,
        deathsPerGame: 4,
        leagueRating: 72,
      }),
      makePlayer("p3", "MidA", {
        teamId: "t1",
        teamName: "Alpha",
        role: "Mid",
        leagueRating: 95,
      }),
    ];

    const answers = resolveCrystalBallAnswers({
      questions: [
        makeQuestion({
          id: "q-fast",
          category: "team",
          answer_type: "team",
          stat_metric: "team_fastest_avg_game",
        }),
        makeQuestion({
          id: "q-clean",
          category: "team",
          answer_type: "team",
          stat_metric: "team_fewest_deaths_pg",
        }),
        makeQuestion({
          id: "q-top-rating",
          category: "award",
          answer_type: "player",
          stat_metric: "highest_rankr_rating",
          role_filter: "Top",
          points_config: { exact: 2 },
        }),
        makeQuestion({
          id: "q-pres",
          category: "champion_meta",
          answer_type: "champion",
          stat_metric: "highest_presence_champ",
        }),
      ],
      players,
      standings: [],
      playoffSeries: [],
      championMeta: [
        { champion: "Ahri", picks: 4, bans: 6, wins: 3 },
        { champion: "Azir", picks: 5, bans: 2, wins: 2 },
      ],
    });

    expect(answers["q-fast"].winners).toEqual(["t1"]);
    expect(answers["q-clean"].winners).toEqual(["t1"]);
    expect(answers["q-top-rating"].winners).toEqual(["p1"]);
    expect(answers["q-pres"].winners).toEqual(["Ahri"]);
  });

  it("handles multi-way ties in podium ranking accurately", () => {
    const tiers = rankTopThreeTiers([
      { value: "p1", label: "Alice", score: 800 },
      { value: "p2", label: "Bob", score: 800 },
      { value: "p3", label: "Cara", score: 750 },
      { value: "p4", label: "Dan", score: 700 },
    ]);
    // p1 & p2 tie for 1st, so next rank is 3rd (Cara); Dan is 4th (excluded)
    expect(tiers).toHaveLength(2);
    expect(tiers[0]).toMatchObject({ rank: 1, values: ["p1", "p2"] });
    expect(tiers[1]).toMatchObject({ rank: 3, values: ["p3"] });
  });

  it("auto-grades stats, respects manual overrides, and separates projected vs official points", () => {
    const qDpm = makeQuestion({ id: "q-dpm", stat_metric: "highest_dpm" });
    const qAward = makeQuestion({
      id: "q-top",
      category: "award",
      prompt: "Best Top",
      stat_metric: null,
      points_config: { exact: 2 },
      manual_answer: { winners: ["p1"] },
    });

    const players = [
      makePlayer("p1", "MAWZ", { dpm: 900 }),
      makePlayer("p2", "Zafa", { dpm: 820 }),
      makePlayer("p3", "Owl", { dpm: 750 }),
    ];

    const answers = resolveCrystalBallAnswers({
      questions: [qDpm, qAward],
      players,
      standings: [],
      playoffSeries: [],
      labelLookup: new Map([["p1", "MAWZ"]]),
    });

    expect(answers["q-dpm"].source).toBe("live_stats");
    expect(answers["q-top"].source).toBe("manual_override");
    expect(scoreSingleCrystalBallPick(qDpm, answers["q-dpm"], "p1")).toBe(3);
    expect(scoreSingleCrystalBallPick(qDpm, answers["q-dpm"], "p2")).toBe(2);
    expect(scoreSingleCrystalBallPick(qDpm, answers["q-dpm"], "p3")).toBe(1);

    const gradedPreFinal = gradeCrystalBall({
      questions: [qDpm, qAward],
      answersByQuestionId: answers,
      picks: [
        { question_id: "q-dpm", user_id: "u1", picked_value: "p1", picked_label_snapshot: "MAWZ" },
        { question_id: "q-top", user_id: "u1", picked_value: "p1", picked_label_snapshot: "MAWZ" },
      ],
      isFinalized: false,
      isLocked: true,
    });

    // Before finalization: manual override counts in official points (2), projected includes live DPM (2+3=5)
    expect(gradedPreFinal.userScores[0]).toMatchObject({
      userId: "u1",
      points: 2,
      projectedPoints: 5,
    });
  });
});
