import { describe, expect, it } from "vitest";
import {
  gradeEditionReceipts,
  isRegularSeasonComplete,
  resolveFinalRegularStandings,
  type FinalStandingEntry,
} from "../receiptsEngine";
import {
  computeSeasonRecordBadges,
  computeSeasonRecords,
} from "../seasonRecords";
import type { ConsensusRankingInput } from "../averageRankings";
import type {
  AggregatedPlayerStats,
  AggregatedTeamStats,
} from "../riotStatsAggregation";
import type { ScdlSeriesDetail } from "../leagueStats";

function makeStanding(rank: number, id: string, name: string): FinalStandingEntry {
  return {
    teamId: id,
    teamName: name,
    logoUrl: null,
    finalRank: rank,
    seriesWins: 8 - rank,
    seriesLosses: rank - 1,
    gameWins: 14 - rank,
    gameLosses: rank,
  };
}

function makeBallot(
  id: string,
  username: string,
  order: string[],
  publishedAt = "2026-01-01T00:00:00Z"
): ConsensusRankingInput & { published_at: string } {
  return {
    id,
    published_at: publishedAt,
    profiles: { username, avatar_url: null },
    ranking_entries: order.map((teamId, idx) => ({
      rank: idx + 1,
      team_id: teamId,
      team_name_snapshot: teamId.toUpperCase(),
      team_logo_snapshot: null,
      teams: { id: teamId, name: teamId.toUpperCase(), logo_url: null },
    })),
  };
}

describe("receiptsEngine", () => {
  const standings = [
    makeStanding(1, "t1", "T1"),
    makeStanding(2, "t2", "T2"),
    makeStanding(3, "t3", "T3"),
    makeStanding(4, "t4", "T4"),
    makeStanding(5, "t5", "T5"),
    makeStanding(6, "t6", "T6"),
    makeStanding(7, "t7", "T7"),
    makeStanding(8, "t8", "T8"),
  ];

  it("gates ungraded, open, and incomplete editions cleanly", () => {
    const b = [makeBallot("b1", "Alice", ["t1", "t2", "t3", "t4"])];
    expect(
      gradeEditionReceipts({
        edition: { isGraded: false, isOpen: false, isArchived: true },
        isRegularSeasonComplete: true,
        finalStandings: standings,
        ballots: b,
        consensusRows: [],
      }).status
    ).toBe("ungraded");

    expect(
      gradeEditionReceipts({
        edition: { isGraded: true, isOpen: true, isArchived: false },
        isRegularSeasonComplete: true,
        finalStandings: standings,
        ballots: b,
        consensusRows: [],
      }).status
    ).toBe("pending_open");

    expect(
      gradeEditionReceipts({
        edition: { isGraded: true, isOpen: false, isArchived: true },
        isRegularSeasonComplete: false,
        finalStandings: standings,
        ballots: b,
        consensusRows: [],
      }).status
    ).toBe("pending_regular_season");
  });

  it("scores perfect (100%) and reversed (0%) ballots and computes positive callouts", () => {
    const perfect = makeBallot("b1", "Oracle", ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8"]);
    const reversed = makeBallot("b2", "Contrarian", ["t8", "t7", "t6", "t5", "t4", "t3", "t2", "t1"]);
    const believer = makeBallot("b3", "Believer", ["t2", "t1", "t3", "t4", "t5", "t6", "t7", "t8"]);
    const partial = makeBallot("b4", "TooShort", ["t1", "t2", "t3"]);

    const consensusRows = standings.map((s) => ({
      teamKey: s.teamId,
      teamName: s.teamName,
      logoUrl: null,
      consensusRank: s.finalRank === 2 ? 4 : s.finalRank === 4 ? 2 : s.finalRank,
      averageRank: s.finalRank === 2 ? 4.2 : s.finalRank,
      bestRank: 1,
      worstRank: 8,
      firstPlaceVotes: 0,
      rankingCount: 3,
      stdDev: 1,
      voterRanks: [],
    }));

    const res = gradeEditionReceipts({
      edition: { isGraded: true, isOpen: false, isArchived: true },
      isRegularSeasonComplete: true,
      finalStandings: standings,
      ballots: [reversed, believer, perfect, partial],
      consensusRows,
    });

    expect(res.status).toBe("ready");
    expect(res.ballots).toHaveLength(3);
    expect(res.ballots[0].username).toBe("Oracle");
    expect(res.ballots[0].accuracyPct).toBe(100);
    expect(res.ballots[0].mae).toBe(0);
    expect(res.ballots[0].exactHits).toBe(8);
    expect(res.ballots[2].username).toBe("Contrarian");
    expect(res.ballots[2].accuracyPct).toBe(0);
    expect(res.callouts.closestBallot?.holders[0].username).toBe("Oracle");
    expect(res.callouts.sharpestOracle?.holders[0].username).toBe("Oracle");
    expect(res.callouts.biggestBeliever?.holders[0].username).toBe("Believer");
    expect(res.callouts.biggestBeliever?.holders[0].teamName).toBe("T2");
  });

  it("honors playoff_brackets manual seeds and regular-season completion checks", () => {
    expect(
      isRegularSeasonComplete({
        isArchived: false,
        statsFrozenAt: null,
        hasPlayoffStatsForDivision: true,
        playoffBracketSeedsCount: 0,
        regularSeasonRounds: 7,
        divisionTeams: [],
      })
    ).toBe(true);

    const teams = [
      { teamId: "a", teamName: "Alpha", logoUrl: null, divisionId: "d1", divisionName: "Baron", players: [], games: 7, wins: 5, seed: 1, seriesWins: 5, seriesLosses: 2, winRate: 71, avgKda: 3, avgDpm: 500, avgGpm: 400, avgCsPerMin: 7, avgGameMinutes: 30, blueGames: 4, blueWins: 3, redGames: 3, redWins: 2, topChampions: [] },
      { teamId: "b", teamName: "Beta", logoUrl: null, divisionId: "d1", divisionName: "Baron", players: [], games: 7, wins: 5, seed: 2, seriesWins: 5, seriesLosses: 2, winRate: 71, avgKda: 2.9, avgDpm: 500, avgGpm: 400, avgCsPerMin: 7, avgGameMinutes: 30, blueGames: 4, blueWins: 3, redGames: 3, redWins: 2, topChampions: [] },
    ] as AggregatedTeamStats[];

    const resolved = resolveFinalRegularStandings(teams, [
      { seed: 1, teamId: "b", teamName: "Beta" },
      { seed: 2, teamId: "a", teamName: "Alpha" },
    ]);
    expect(resolved[0].teamId).toBe("b");
    expect(resolved[1].teamId).toBe("a");
  });
});

describe("seasonRecords", () => {
  const basePlayer = (
    overrides: Partial<AggregatedPlayerStats>
  ): AggregatedPlayerStats => ({
    playerKey: "p1",
    riotId: "P1#NA1",
    displayName: "P1",
    teamId: "t1",
    teamName: "Team One",
    teamLogoUrl: null,
    divisionId: "d1",
    divisionName: "Baron Division",
    role: "mid",
    soloTier: null,
    soloRank: null,
    soloLp: null,
    rankScore: 0,
    games: 1,
    wins: 1,
    losses: 0,
    winRate: 100,
    kda: 10,
    killsPerGame: 10,
    deathsPerGame: 1,
    assistsPerGame: 5,
    csPerMin: 9,
    dpm: 900,
    gpm: 450,
    visionPerMin: 1.5,
    kpPct: 70,
    damageSharePct: 30,
    goldSharePct: 25,
    avgGameMinutes: 30,
    avgGoldDiff: 1000,
    avgGoldDiff15: 1200,
    avgPostLaneGdPerMin: 50,
    soloKills: 3,
    hasSoloKillsData: true,
    firstBloodPct: 50,
    turretDpm: 100,
    mitigatedPerMin: 500,
    mitigatedPerDeath: 5000,
    objectiveDpm: 200,
    ccPerMin: 1,
    leagueRating: 85,
    topChampions: [{ name: "Orianna", games: 2, wins: 2 }],
    masteryTop4: [],
    matches: [],
    syncedAt: null,
    deepSyncedAt: null,
    syncError: null,
    ...overrides,
  });

  const teams = [
    { teamId: "t1", teamName: "Team One", logoUrl: null, divisionId: "d1", divisionName: "Baron Division", players: [], games: 2, wins: 2, winRate: 100, avgKda: 5, avgDpm: 500, avgGpm: 400, avgCsPerMin: 8, avgGameMinutes: 25, blueGames: 1, blueWins: 1, redGames: 1, redWins: 1, topChampions: [] },
    { teamId: "t2", teamName: "Team Two", logoUrl: null, divisionId: "d2", divisionName: "Dragon Division", players: [], games: 2, wins: 1, winRate: 50, avgKda: 3, avgDpm: 450, avgGpm: 380, avgCsPerMin: 7, avgGameMinutes: 30, blueGames: 1, blueWins: 1, redGames: 1, redWins: 0, topChampions: [] },
  ] as AggregatedTeamStats[];

  const series: ScdlSeriesDetail[] = [
    {
      seriesKey: "R1_T1_T2",
      matchLabel: "R1_T1_T2",
      roundLabel: "Round 1",
      teamA: "Team One",
      teamB: "Team Two",
      teamAWins: 2,
      teamBWins: 0,
      games: [
        {
          gameId: "remake1",
          seriesKey: "R1_T1_T2",
          matchLabel: "R1_T1_T2",
          roundLabel: "Round 1",
          gameDuration: 240,
          blueTeam: "Team One",
          redTeam: "Team Two",
          winnerTeam: "Team One",
          blueKills: 2,
          blueDeaths: 0,
          blueAssists: 2,
          blueDragons: 0,
          blueBarons: 0,
          redKills: 0,
          redDeaths: 2,
          redAssists: 0,
          redDragons: 0,
          redBarons: 0,
          draft: { blueTeam: "Team One", redTeam: "Team Two", blueBans: [], redBans: ["Orianna"], bluePicks: [], redPicks: [], bans: ["Orianna"], sourceUrl: "" },
          players: [],
        },
        {
          gameId: "g1",
          seriesKey: "R1_T1_T2",
          matchLabel: "R1_T1_T2",
          roundLabel: "Round 1",
          gameDuration: 1200,
          blueTeam: "Team One",
          redTeam: "Team Two",
          winnerTeam: "Team One",
          blueKills: 20,
          blueDeaths: 2,
          blueAssists: 40,
          blueDragons: 3,
          blueBarons: 1,
          redKills: 2,
          redDeaths: 20,
          redAssists: 4,
          redDragons: 0,
          redBarons: 0,
          draft: { blueTeam: "Team One", redTeam: "Team Two", blueBans: [], redBans: ["Orianna"], bluePicks: [], redPicks: [], bans: ["Orianna"], sourceUrl: "" },
          players: [],
        },
      ],
    },
  ];

  it("enforces >= 600s remake guard and computes target-bans + deduplicated badges", () => {
    const p1 = basePlayer({
      playerKey: "p1",
      displayName: "MidKing",
      divisionId: "d1",
      matches: [
        {
          matchId: "remake1",
          gameCreation: 1,
          gameDuration: 240,
          queueId: 0,
          win: true,
          championName: "Orianna",
          teamId: 100,
          kills: 1,
          deaths: 0,
          assists: 1,
          cs: 40,
          totalDamageDealtToChampions: 20000,
          goldEarned: 3000,
          visionScore: 10,
          teamKills: 2,
          teamDamage: 25000,
          teamGold: 10000,
        },
        {
          matchId: "g1",
          gameCreation: 2,
          gameDuration: 1200,
          queueId: 0,
          win: true,
          championName: "Orianna",
          teamId: 100,
          kills: 12,
          deaths: 0,
          assists: 8,
          cs: 220,
          totalDamageDealtToChampions: 24000,
          goldEarned: 12000,
          visionScore: 30,
          teamKills: 20,
          teamDamage: 60000,
          teamGold: 50000,
          soloKills: 4,
          pentaKills: 1,
          goldDiff15: 2500,
        },
      ],
    });

    const rec = computeSeasonRecords({
      players: [p1],
      teams,
      allSeries: series,
      divisionId: "all",
      stage: "all",
    });

    // Remake (240s) excluded from Fastest Win and DPM!
    expect(rec.fastestWin?.valueDisplay).toBe("20:00");
    expect(rec.singleGameDpm?.numericValue).toBe(1200);
    expect(rec.pentakills).toHaveLength(1);
    expect(rec.singleGameSoloKills?.numericValue).toBe(4);
    expect(rec.mostTargetBanned?.valueDisplay).toBe("2 Bans");
    expect(rec.mostTargetBanned?.holders[0].featuredPlayerName).toBe("MidKing");

    const { playerBadgesByKey, teamBadgesById } = computeSeasonRecordBadges({
      players: [p1],
      teams,
      allSeries: series,
      divisions: [
        { id: "d1", name: "Baron Division", slug: "baron" },
        { id: "d2", name: "Dragon Division", slug: "dragon" },
      ],
    });

    // League record deduplicates Baron Division record for the same stat
    const dpmBadges = (playerBadgesByKey["p1"] ?? []).filter(
      (b) => b.recordId === "single_game_dpm"
    );
    expect(dpmBadges).toHaveLength(1);
    expect(dpmBadges[0].scope).toBe("league");
    expect((teamBadgesById["t1"] ?? []).some((b) => b.recordId === "most_target_banned")).toBe(true);
  });
});
