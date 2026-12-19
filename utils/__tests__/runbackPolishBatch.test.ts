import { describe, expect, it } from "vitest";
import { roundOrderRank } from "@/utils/matchupAnalysis";
import {
  attributeChampionOwnerForTeam,
  buildSubRunbackUrlKey,
  computeRarefiedUniqueChamps,
  doesSubQualifyForRunback,
  formatMultikillCounts,
  mergeTeamOtherHighlights,
  pickPlayerHighlights,
  scoreTeamWinCandidate,
  type TargetBanTeamMember,
  type TeamWinCandidateInput,
} from "@/utils/runbackEngine";
import type { CompactRiotMatch } from "@/utils/riotApi";
import type { AggregatedPlayerStats } from "@/utils/riotStatsAggregation";

describe("roundOrderRank", () => {
  it("parses Round, Week, W, R, and playoff labels consistently", () => {
    expect(roundOrderRank("Round 1")).toBe(1);
    expect(roundOrderRank("Week 4")).toBe(4);
    expect(roundOrderRank("W3")).toBe(3);
    expect(roundOrderRank("R2")).toBe(2);
    expect(roundOrderRank("Quarterfinals")).toBe(1001);
    expect(roundOrderRank("Semifinals")).toBe(1002);
    expect(roundOrderRank("Finals")).toBe(1004);
    expect(roundOrderRank("Week 4")).toBeLessThan(roundOrderRank("Quarterfinals"));
  });
});

describe("attributeChampionOwnerForTeam", () => {
  const mk = (
    playerKey: string,
    league: [string, number][],
    solo: [string, number][] = []
  ): TargetBanTeamMember => ({
    playerKey,
    leagueChamps: league.map(([name, games]) => ({ name, games })),
    soloChamps: solo.map(([name, games]) => ({ name, games })),
    gameIds: new Set(["g1"]),
  });

  it("credits league leader with >= 2 games and >= 2x runner-up", () => {
    const members = [
      mk("p1", [["Orianna", 4]]),
      mk("p2", [["Orianna", 2]]),
    ];
    expect(attributeChampionOwnerForTeam("orianna", members)).toBe("p1");
  });

  it("leaves unattributed when league leader is < 2x runner-up", () => {
    const members = [
      mk("p1", [["Orianna", 3]]),
      mk("p2", [["Orianna", 2]]),
    ];
    expect(attributeChampionOwnerForTeam("orianna", members)).toBeNull();
  });

  it("falls back to SoloQ when league counts are zero or tied", () => {
    const members = [
      mk("p1", [["Ahri", 1]], [["Ahri", 6]]),
      mk("p2", [["Ahri", 1]], [["Ahri", 2]]),
    ];
    expect(attributeChampionOwnerForTeam("ahri", members)).toBe("p1");
  });

  it("leaves unattributed when neither league nor SoloQ meets threshold", () => {
    const members = [
      mk("p1", [["Azir", 1]], [["Azir", 1]]),
      mk("p2", [], []),
    ];
    expect(attributeChampionOwnerForTeam("azir", members)).toBeNull();
  });
});

describe("computeRarefiedUniqueChamps", () => {
  it("ranks genuinely deeper playoff pools above varied non-playoff pools, without rewarding raw playoff volume", () => {
    // Standardized 10-game team window (50 picks)
    const teamA_nonPlayoffVaried = [...Array(30).fill(2)]; // 12 games (60 picks), 30 unique champs
    const teamB_playoffRepetitive = [
      ...Array(10).fill(7),
      ...Array(12).fill(3),
      ...Array(12).fill(2),
    ]; // 26 games (130 picks), 34 unique champs (more raw champs than Team A, heavier repeats)
    const teamC_playoffFearless = [
      ...Array(46).fill(2),
      ...Array(12).fill(3),
      2,
    ]; // 26 games (130 picks), 59 unique champs (genuinely fearless)

    const rA = computeRarefiedUniqueChamps(teamA_nonPlayoffVaried, 50);
    const rB = computeRarefiedUniqueChamps(teamB_playoffRepetitive, 50);
    const rC = computeRarefiedUniqueChamps(teamC_playoffFearless, 50);

    expect(rB).toBeLessThan(rA);
    expect(rC).toBeGreaterThan(rA);
  });

  it("handles boundary cases cleanly", () => {
    expect(computeRarefiedUniqueChamps([], 10)).toBe(0);
    expect(computeRarefiedUniqueChamps([10], 5)).toBeCloseTo(1, 6);
    expect(computeRarefiedUniqueChamps([2, 2, 2], 10)).toBe(3);
  });
});

describe("runback highlight game selection", () => {
  const baseTeamCand = (
    overrides: Partial<TeamWinCandidateInput>
  ): TeamWinCandidateInput => ({
    seriesKey: "s1",
    roundLabel: "Week 1",
    gameNumber: 1,
    seriesGameCount: 2,
    opponentTeam: "Rivals",
    myKills: 20,
    oppKills: 10,
    durationSec: 28 * 60,
    goldDiff15: 1000,
    isChampionTeam: false,
    isRunnerUpTeam: false,
    isFinals: false,
    isSemis: false,
    isClincherGame: false,
    isDivisionBloodiest: false,
    isDivisionFastest: false,
    isDivisionLongest: false,
    mySeed: 1,
    oppSeed: 4,
    oppIsFinalist: false,
    ...overrides,
  });

  it("lets a massive comeback or division record beat a dull clincher while keeping the clincher in other highlights", () => {
    const dullClincher = scoreTeamWinCandidate(
      baseTeamCand({
        seriesKey: "finals",
        roundLabel: "Finals",
        gameNumber: 3,
        seriesGameCount: 3,
        myKills: 15,
        oppKills: 4,
        durationSec: 26 * 60,
        isChampionTeam: true,
        isFinals: true,
        isClincherGame: true,
      })
    );
    const massiveComeback = scoreTeamWinCandidate(
      baseTeamCand({
        seriesKey: "w4",
        roundLabel: "Week 4",
        gameNumber: 2,
        seriesGameCount: 2,
        myKills: 28,
        oppKills: 14,
        durationSec: 36 * 60,
        goldDiff15: -5200,
        isChampionTeam: true,
      })
    );
    expect(massiveComeback.score).toBeGreaterThan(dullClincher.score);
    expect(massiveComeback.sig.tag).toBe("Massive Comeback (-5.2k @15)");
    const others = mergeTeamOtherHighlights(massiveComeback.sig, [], [
      dullClincher,
      massiveComeback,
    ]);
    expect(others.map((o) => o.title)).toEqual(["Championship Clincher"]);
  });

  it("picks player bestGame plus up to 2 distinct pop-off otherHighlights with updated copy", () => {
    const mkMatch = (
      id: string,
      overrides: Partial<CompactRiotMatch>
    ): CompactRiotMatch => ({
      matchId: id,
      championName: "Jinx",
      kills: 10,
      deaths: 0,
      assists: 10,
      win: true,
      gameDuration: 1800,
      teamKills: 25,
      teamDamage: 100000,
      totalDamageDealtToChampions: 30000,
      visionScore: 25,
      teamId: 100,
      cs: 240,
      goldEarned: 15000,
      ...overrides,
    }) as unknown as CompactRiotMatch;

    const player = {
      playerKey: "p1",
      displayName: "Carry",
      riotId: "Carry#NA1",
      role: "bot",
      teamId: "t1",
      teamName: "Alpha",
      matches: [
        mkMatch("g1", { pentaKills: 1, kills: 14, deaths: 1, assists: 6 }),
        mkMatch("g2", { quadraKills: 1, kills: 11, deaths: 2, assists: 7 }),
        mkMatch("g3", { kills: 9, deaths: 0, assists: 8 }),
      ],
    } as unknown as AggregatedPlayerStats;

    const meta = new Map([
      ["g1", { seriesKey: "s1", roundLabel: "Week 1", blueTeam: "Alpha", redTeam: "Beta", gameNumber: 1, seriesGameCount: 2 }],
      ["g2", { seriesKey: "s2", roundLabel: "Week 2", blueTeam: "Alpha", redTeam: "Gamma", gameNumber: 2, seriesGameCount: 2 }],
      ["g3", { seriesKey: "s3", roundLabel: "Finals", blueTeam: "Alpha", redTeam: "Delta", gameNumber: 3, seriesGameCount: 3 }],
    ]);

    const { bestGame, otherHighlights } = pickPlayerHighlights(
      player,
      meta,
      new Map()
    );
    expect(bestGame?.highlightLabel).toBe("Pentakill Pop-Off");
    expect(bestGame?.gameNumber).toBe(1);
    expect(otherHighlights).toHaveLength(2);
    expect(otherHighlights.map((o) => o.title)).toEqual([
      "Multi-Kill Masterclass",
      "Deathless Run",
    ]);
  });

  it("formats Multikill Machine counts with proper singular and plural", () => {
    expect(formatMultikillCounts(1, 1)).toBe("1 Quadra & 1 Triple");
    expect(formatMultikillCounts(2, 1)).toBe("2 Quadras & 1 Triple");
    expect(formatMultikillCounts(0, 2)).toBe("2 Triples");
    expect(formatMultikillCounts(1, 0)).toBe("1 Quadra");
  });
});

describe("Sub player Runback qualification & URL keys", () => {
  it("applies relative regular-season and playoff-series thresholds", () => {
    // 7-game regular season (60% -> 5 games)
    expect(
      doesSubQualifyForRunback({
        regGames: 5,
        poGames: 0,
        maxPlayoffSeriesGames: 0,
        divisionMedianRegGames: 7,
      })
    ).toBe(true);
    expect(
      doesSubQualifyForRunback({
        regGames: 4,
        poGames: 0,
        maxPlayoffSeriesGames: 0,
        divisionMedianRegGames: 7,
      })
    ).toBe(false);

    // 14-game regular season (60% -> 9 games; a 3-game Bo3 regular sub should not qualify)
    expect(
      doesSubQualifyForRunback({
        regGames: 3,
        poGames: 0,
        maxPlayoffSeriesGames: 0,
        divisionMedianRegGames: 14,
      })
    ).toBe(false);
    expect(
      doesSubQualifyForRunback({
        regGames: 9,
        poGames: 0,
        maxPlayoffSeriesGames: 0,
        divisionMedianRegGames: 14,
      })
    ).toBe(true);

    // Playoff-only sub: 2 games in a series does not qualify; >= 3 games in a Bo5 series qualifies
    expect(
      doesSubQualifyForRunback({
        regGames: 0,
        poGames: 2,
        maxPlayoffSeriesGames: 2,
        divisionMedianRegGames: 7,
      })
    ).toBe(false);
    expect(
      doesSubQualifyForRunback({
        regGames: 0,
        poGames: 3,
        maxPlayoffSeriesGames: 3,
        divisionMedianRegGames: 14,
      })
    ).toBe(true);
    expect(
      doesSubQualifyForRunback({
        regGames: 0,
        poGames: 4,
        maxPlayoffSeriesGames: 2,
        divisionMedianRegGames: 14,
      })
    ).toBe(true);
  });

  it("generates clean collision-safe sub URL keys", () => {
    const used = new Set<string>();
    expect(
      buildSubRunbackUrlKey({
        displayName: "Sinsuedo",
        divisionSlug: "dragon-division",
        role: "support",
        includeDivision: true,
        usedKeys: used,
        riotId: "Sinsuedo#TTV",
      })
    ).toBe("sub-sinsuedo-dragon-support");

    // Same name in same division+role disambiguates cleanly via tag then numeric suffix
    expect(
      buildSubRunbackUrlKey({
        displayName: "Sinsuedo",
        divisionSlug: "dragon-division",
        role: "support",
        includeDivision: true,
        usedKeys: used,
        riotId: "Sinsuedo#NA1",
      })
    ).toBe("sub-sinsuedo-dragon-support-na1");

    // Single-division season omits division slug
    expect(
      buildSubRunbackUrlKey({
        displayName: "Sideclick",
        divisionSlug: "main-division",
        role: "support",
        includeDivision: false,
        usedKeys: used,
      })
    ).toBe("sub-sideclick-support");
  });
});
