import { describe, expect, it } from "vitest";
import { cleanBanName, parseCsvRecords } from "@/utils/stats/csvParser";
import {
  extractLeagueSubdomain,
  filterSeasonsByLeagueScope,
} from "@/utils/leagueScope";
import { isAllowedByLeagueCheck } from "@/utils/publish/permissions";
import {
  computeOffroleStatus,
  computeOffroleStatusFromCounts,
  computeSoloChampsByRole,
  computeSoloRoleCounts,
} from "@/utils/riotStatsAggregation";
import {
  buildFrozenSeasonPayload,
  FROZEN_PAYLOAD_SCHEMA_VERSION,
} from "@/utils/frozenSeasonStats";
import type { CompactRiotMatch } from "@/utils/riotTypes";

function makeSoloMatch(
  overrides: Partial<CompactRiotMatch> = {}
): CompactRiotMatch {
  return {
    matchId: "NA1_1",
    gameCreation: Date.now(),
    gameDuration: 1800,
    queueId: 420,
    win: true,
    championName: "Ahri",
    teamId: 100,
    teamPosition: "MIDDLE",
    kills: 7,
    deaths: 2,
    assists: 8,
    cs: 210,
    totalDamageDealtToChampions: 24000,
    goldEarned: 13000,
    visionScore: 22,
    teamKills: 25,
    teamDamage: 90000,
    teamGold: 55000,
    ...overrides,
  };
}

describe("CSV parser & ban normalization", () => {
  it("parses quoted commas, escaped quotes, and CRLF while skipping blank rows", () => {
    const csv =
      'Player,Team,Notes\r\n"A, B","Team ""One""","Clean"\r\n\r\n"Solo",Two,OK';
    expect(parseCsvRecords(csv)).toEqual([
      ["Player", "Team", "Notes"],
      ["A, B", 'Team "One"', "Clean"],
      ["Solo", "Two", "OK"],
    ]);
  });

  it("strips empty and placeholder ban labels", () => {
    expect(cleanBanName("None")).toBeUndefined();
    expect(cleanBanName("No Ban")).toBeUndefined();
    expect(cleanBanName("—")).toBeUndefined();
    expect(cleanBanName("N/A")).toBeUndefined();
    expect(cleanBanName("  Orianna  ")).toBe("Orianna");
  });
});

describe("SoloQ precomputed summary invariance", () => {
  it("computes identical offrole status from role counts as from raw matches (including alts)", () => {
    const mainMatches = [
      makeSoloMatch({ matchId: "1", teamPosition: "TOP" }),
      makeSoloMatch({ matchId: "2", teamPosition: "TOP" }),
      makeSoloMatch({ matchId: "3", teamPosition: "TOP" }),
      makeSoloMatch({ matchId: "4", teamPosition: "MIDDLE" }),
    ];
    const altMatches = [
      makeSoloMatch({ matchId: "5", teamPosition: "TOP" }),
      makeSoloMatch({ matchId: "6", teamPosition: "TOP" }),
    ];

    const fromRaw = computeOffroleStatus([...mainMatches, ...altMatches], "mid");
    const fromCounts = computeOffroleStatusFromCounts(
      [computeSoloRoleCounts(mainMatches), computeSoloRoleCounts(altMatches)],
      "mid"
    );

    expect(fromRaw).not.toBeNull();
    expect(fromCounts).toEqual(fromRaw);
    expect(fromCounts?.severity).toBe("red");
    expect(fromCounts?.primarySoloRole).toBe("Top");
  });

  it("groups role-filtered SoloQ champions cleanly per role", () => {
    const matches = [
      makeSoloMatch({ championName: "Ahri", teamPosition: "MIDDLE", win: true }),
      makeSoloMatch({ championName: "Ahri", teamPosition: "MIDDLE", win: false }),
      makeSoloMatch({ championName: "LeeSin", teamPosition: "JUNGLE", win: true }),
    ];
    const byRole = computeSoloChampsByRole(matches, 7);
    expect(byRole.mid).toHaveLength(1);
    expect(byRole.mid[0]).toMatchObject({
      name: "Ahri",
      games: 2,
      wins: 1,
      winRate: 50,
    });
    expect(byRole.jungle[0]).toMatchObject({
      name: "Lee Sin",
      games: 1,
      wins: 1,
      winRate: 100,
    });
  });
});

describe("Multi-tenant league subdomain resolver", () => {
  it("extracts valid league subdomains and ignores apex/reserved/preview hosts", () => {
    expect(extractLeagueSubdomain("scdl.leaguerankr.com")).toBe("scdl");
    expect(extractLeagueSubdomain("SCDL.leaguerankr.com:443")).toBe("scdl");
    expect(extractLeagueSubdomain("leaguerankr.com")).toBeNull();
    expect(extractLeagueSubdomain("www.leaguerankr.com")).toBeNull();
    expect(extractLeagueSubdomain("draftday.leaguerankr.com")).toBeNull();
    expect(extractLeagueSubdomain("admin.leaguerankr.com")).toBeNull();
    expect(extractLeagueSubdomain("localhost:3000")).toBeNull();
    expect(extractLeagueSubdomain("rankr-preview.vercel.app")).toBeNull();
    expect(extractLeagueSubdomain("a.b.leaguerankr.com")).toBeNull();
  });

  it("filters seasons by league slug when scoped and passes through when null", () => {
    const seasons = [
      { id: "1", leagues: { slug: "scdl" } },
      { id: "2", leagues: { slug: "lblcs" } },
    ];
    expect(filterSeasonsByLeagueScope(seasons, null)).toHaveLength(2);
    expect(filterSeasonsByLeagueScope(seasons, "scdl").map((s) => s.id)).toEqual([
      "1",
    ]);
  });
});

describe("Publish league allowlist permission matrix", () => {
  it("grants admins and league operators regardless of allowlist flags", () => {
    expect(
      isAllowedByLeagueCheck({
        isAdmin: true,
        isOperatorForLeague: false,
        leagueRequireAllowlist: true,
        globalRequireAllowlist: true,
        discordId: null,
        isUserInLeagueAllowlist: false,
        isUserInGlobalAllowlist: false,
      })
    ).toBe(true);
    expect(
      isAllowedByLeagueCheck({
        isAdmin: false,
        isOperatorForLeague: true,
        leagueRequireAllowlist: true,
        globalRequireAllowlist: true,
        discordId: "123",
        isUserInLeagueAllowlist: false,
        isUserInGlobalAllowlist: false,
      })
    ).toBe(true);
  });

  it("enforces league allowlist when required and inherits global setting otherwise", () => {
    expect(
      isAllowedByLeagueCheck({
        isAdmin: false,
        isOperatorForLeague: false,
        leagueRequireAllowlist: true,
        globalRequireAllowlist: false,
        discordId: "123",
        isUserInLeagueAllowlist: false,
        isUserInGlobalAllowlist: true,
      })
    ).toBe(false);
    expect(
      isAllowedByLeagueCheck({
        isAdmin: false,
        isOperatorForLeague: false,
        leagueRequireAllowlist: false,
        globalRequireAllowlist: false,
        discordId: null,
        isUserInLeagueAllowlist: false,
        isUserInGlobalAllowlist: false,
      })
    ).toBe(true);
  });
});

describe("Frozen season archive payload versioning", () => {
  it("stamps schemaVersion, rulesMetadata, and strips nested frozen fields", () => {
    const payload = buildFrozenSeasonPayload({
      sheetSummary: {
        players: [],
        subPlayers: [],
        teams: [],
        unrosteredPlayers: [],
        missingDraftGames: [],
        incompleteDataGames: [],
        draftIntegrityIssues: [],
        playoffSeries: [],
        fetchedAt: "2026-12-20T00:00:00.000Z",
        rowCount: 0,
        matchCount: 0,
        frozenAt: "stale",
      },
      allSeries: [],
      divisions: [{ id: "d1", name: "Baron" }],
      rulesMetadata: {
        seasonStructure: "regular_playoffs",
        rosterType: "draft",
        defaultBestOf: 3,
        regularSeasonRounds: 7,
      },
    });

    expect(payload.schemaVersion).toBe(FROZEN_PAYLOAD_SCHEMA_VERSION);
    expect(payload.rulesMetadata?.defaultBestOf).toBe(3);
    expect(payload.sheetSummary.frozenAt).toBeUndefined();
  });
});
