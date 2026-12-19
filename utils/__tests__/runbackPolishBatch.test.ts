import { describe, expect, it } from "vitest";
import { roundOrderRank } from "@/utils/matchupAnalysis";
import {
  attributeChampionOwnerForTeam,
  buildSeasonRunback,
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
import {
  aggregatePlayerStats,
  type AggregatedPlayerStats,
  type AggregatedTeamStats,
  type RiotPlayerStatRow,
} from "@/utils/riotStatsAggregation";
import type { LoadedStatsContext } from "@/utils/riotStatsServer";
import type { SheetSyncSummary } from "@/utils/leagueStats";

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
    // 7-game regular season (50% -> 4 games)
    expect(
      doesSubQualifyForRunback({
        regGames: 4,
        poGames: 0,
        maxPlayoffSeriesGames: 0,
        divisionMedianRegGames: 7,
      })
    ).toBe(true);
    expect(
      doesSubQualifyForRunback({
        regGames: 3,
        poGames: 0,
        maxPlayoffSeriesGames: 0,
        divisionMedianRegGames: 7,
      })
    ).toBe(false);

    // 14-game regular season (50% -> 7 games; a 3-game Bo3 regular sub should not qualify)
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
        regGames: 6,
        poGames: 0,
        maxPlayoffSeriesGames: 0,
        divisionMedianRegGames: 14,
      })
    ).toBe(false);
    expect(
      doesSubQualifyForRunback({
        regGames: 7,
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

  it("keeps rostered cards, ratings, awards, superlatives, records, and team cards invariant when subs are present", () => {
    const mkGame = (
      idx: number,
      teamName: string,
      role: string,
      opts: Partial<CompactRiotMatch> = {}
    ): CompactRiotMatch =>
      ({
        matchId: `SCDL_${idx}`,
        gameCreation: idx,
        gameDuration: 1800,
        queueId: 0,
        win: idx % 2 === 1,
        championName: idx % 2 === 1 ? "Orianna" : "Ahri",
        teamId: 100,
        teamPosition: role.toUpperCase(),
        kills: 6,
        deaths: 2,
        assists: 8,
        cs: 220,
        totalDamageDealtToChampions: 24000,
        totalDamageTaken: 16000,
        damageSelfMitigated: 12000,
        damageDealtToObjectives: 8000,
        damageDealtToTurrets: 4000,
        timeCCingOthers: 25,
        goldEarned: 13500,
        visionScore: 30,
        wardsPlaced: 12,
        wardsKilled: 4,
        controlWardsBought: 3,
        teamKills: 20,
        teamDamage: 90000,
        teamGold: 62000,
        goldDiff15: 300,
        matchLabel: `Round ${idx}`,
        isPlayoff: false,
        teamName,
        ...opts,
      }) as CompactRiotMatch;

    const buildAgg = (
      playerKey: string,
      riotId: string,
      role: string,
      teamId: string | null,
      teamName: string,
      matches: CompactRiotMatch[],
      isSub = false
    ): AggregatedPlayerStats => {
      const row: RiotPlayerStatRow = {
        player_key: playerKey,
        riot_id: riotId,
        puuid: null,
        season_id: "s1",
        division_id: "div1",
        team_id: teamId,
        role,
        solo_tier: null,
        solo_rank: null,
        solo_lp: null,
        solo_wins: null,
        solo_losses: null,
        matches,
        sync_error: null,
        synced_at: "2026-12-01T00:00:00Z",
      };
      return aggregatePlayerStats(row, {
        playerKey,
        riotId,
        teamId,
        teamName,
        teamLogoUrl: teamId ? `/logos/${teamId}.png` : null,
        divisionId: "div1",
        divisionName: "Baron Division",
        role,
        isSub,
      });
    };

    const roles = ["top", "jungle", "mid", "bot", "support"] as const;
    const rosteredPlayers: AggregatedPlayerStats[] = [];
    for (const [tIdx, team] of [
      { id: "t1", name: "Alpha" },
      { id: "t2", name: "Beta" },
    ].entries()) {
      for (const role of roles) {
        const pk = `${team.id}_${role}#na1`;
        const matches = [1, 2, 3, 4, 5, 6, 7].map((g) =>
          mkGame(g, team.name, role, {
            kills: 4 + tIdx * 3,
            deaths: 2,
            assists: 7 + (role === "support" ? 8 : 0),
            win: tIdx === 0 ? g <= 5 : g <= 2,
            championName:
              role === "top"
                ? "Gnar"
                : role === "jungle"
                ? "Vi"
                : role === "mid"
                ? "Orianna"
                : role === "bot"
                ? "Jinx"
                : "Thresh",
          })
        );
        rosteredPlayers.push(
          buildAgg(pk, pk, role, team.id, team.name, matches, false)
        );
      }
    }

    const teams: AggregatedTeamStats[] = [
      {
        teamId: "t1",
        teamName: "Alpha",
        logoUrl: "/logos/t1.png",
        divisionId: "div1",
        divisionName: "Baron Division",
        players: rosteredPlayers.filter((p) => p.teamId === "t1"),
        avgRating: 58,
        totalKills: 140,
        totalDeaths: 80,
        totalAssists: 220,
        avgKda: 4.5,
        avgCsPerMin: 7.2,
        avgDpm: 620,
        avgGpm: 420,
        avgVisionPerMin: 1.3,
        games: 7,
        wins: 5,
        losses: 2,
        winRate: (5 / 7) * 100,
      } as unknown as AggregatedTeamStats,
      {
        teamId: "t2",
        teamName: "Beta",
        logoUrl: "/logos/t2.png",
        divisionId: "div1",
        divisionName: "Baron Division",
        players: rosteredPlayers.filter((p) => p.teamId === "t2"),
        avgRating: 44,
        totalKills: 100,
        totalDeaths: 140,
        totalAssists: 160,
        avgKda: 1.9,
        avgCsPerMin: 6.5,
        avgDpm: 500,
        avgGpm: 380,
        avgVisionPerMin: 1.1,
        games: 7,
        wins: 2,
        losses: 5,
        winRate: (2 / 7) * 100,
      } as unknown as AggregatedTeamStats,
    ];

    const ctx = {
      leagueName: "Test League",
      leagueLogoUrl: null,
      seasonName: "Season 1",
      seasonSlug: "season-1",
      seasonStructure: "regular_only",
      divisions: [
        {
          id: "div1",
          name: "Baron Division",
          slug: "baron-division",
          logo_url: null,
          theme_key: "baron",
        },
      ],
      players: rosteredPlayers,
      teams,
    } as unknown as LoadedStatsContext;

    const baseSummary: SheetSyncSummary = {
      players: rosteredPlayers,
      subPlayers: [],
      teams,
      unrosteredPlayers: [],
      missingDraftGames: [],
      incompleteDataGames: [],
      draftIntegrityIssues: [],
      playoffSeries: [],
      fetchedAt: "2026-12-01T00:00:00Z",
      rowCount: 70,
      matchCount: 7,
    };

    const singleTeamQualSub = buildAgg(
      "sub::terryy#na1::div1::top",
      "A Wild Terryy#NA1",
      "top",
      null,
      "",
      [1, 2, 3, 4].map((g) =>
        mkGame(100 + g, "Alpha", "top", {
          kills: 15,
          deaths: 0,
          assists: 12,
          win: true,
          championName: "Aatrox",
          goldDiff15: 2500,
        })
      ),
      true
    );
    const multiTeamQualSub = buildAgg(
      "sub::duoowl#na1::div1::bot",
      "Duolingo Owl#NA1",
      "bot",
      null,
      "",
      [1, 2, 3, 4, 5].map((g) =>
        mkGame(200 + g, g <= 3 ? "Alpha" : "Beta", "bot", {
          kills: 8,
          deaths: 2,
          assists: 6,
          win: g <= 3,
          championName: "Kai'Sa",
        })
      ),
      true
    );
    const nonQualSub = buildAgg(
      "sub::cameo#na1::div1::mid",
      "Cameo#NA1",
      "mid",
      null,
      "",
      [1, 2].map((g) => mkGame(300 + g, "Beta", "mid")),
      true
    );

    const withoutSubs = buildSeasonRunback(ctx, baseSummary, []);
    const withSubs = buildSeasonRunback(
      ctx,
      {
        ...baseSummary,
        subPlayers: [singleTeamQualSub, multiTeamQualSub, nonQualSub],
      },
      []
    );

    // Every rostered player card, team card, and division record must be strictly identical
    const rosteredOnlyAfter = withSubs.allPlayers.filter((p) => !p.isSub);
    expect(rosteredOnlyAfter).toEqual(withoutSubs.allPlayers);
    expect(withSubs.allIneligiblePlayers).toEqual(withoutSubs.allIneligiblePlayers);
    expect(withSubs.allTeams).toEqual(withoutSubs.allTeams);
    expect(withSubs.divisions[0].records).toEqual(withoutSubs.divisions[0].records);

    // Qualifying subs appear with isolated attributes; 2-game cameo is excluded
    const subCards = withSubs.allPlayers.filter((p) => p.isSub);
    expect(subCards).toHaveLength(2);
    expect(subCards.find((p) => p.displayName === "Cameo")).toBeUndefined();

    const terry = subCards.find((p) => p.displayName === "A Wild Terryy")!;
    expect(terry.urlKey).toBe("sub-a-wild-terryy-top");
    expect(terry.teamId).toBeNull();
    expect(terry.teamName).toBe("Sub • Alpha");
    expect(terry.teamLogoUrl).toBe("/logos/t1.png");
    expect(terry.edition).toBe("standard");
    expect(terry.isAllPro).toBeNull();
    expect(terry.superlative.id).not.toMatch(/mvp|all_pro|target_banned|ironman/);

    const owl = subCards.find((p) => p.displayName === "Duolingo Owl")!;
    expect(owl.urlKey).toBe("sub-duolingo-owl-bot");
    expect(owl.teamId).toBeNull();
    expect(owl.teamName).toBe("Sub • 2 Teams");
    expect(owl.teamLogoUrl).toBeNull();
    expect(owl.subTeamCount).toBe(2);
    expect(owl.edition).toBe("standard");
  });
});
