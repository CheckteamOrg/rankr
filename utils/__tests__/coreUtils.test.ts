import { describe, expect, it } from "vitest";
import {
  deriveLeaguePrefix,
  formatGameKda,
  formatSigned,
} from "../formatters";
import { sanitizeExternalUrl } from "../sanitizeUrl";
import { ROLE_EXPORT_COLUMNS } from "../roleStatColumns";
import { parsePlayoffRoundKey } from "../playoffRounds";
import { computePlayoffsCompleteByDiv } from "../statsOverview";
import type { PlayoffSeriesMatchup } from "../leagueStats";

describe("formatters", () => {
  it("formats single-game KDA as Perfect when deaths === 0", () => {
    expect(formatGameKda(5, 0, 7)).toBe("Perfect");
    expect(formatGameKda(0, 0, 0)).toBe("Perfect");
  });

  it("formats single-game KDA numerically when deaths > 0", () => {
    expect(formatGameKda(6, 2, 4)).toBe("5.00");
    expect(formatGameKda(2, 1, 3)).toBe("5.00");
  });

  it("formats signed numbers consistently", () => {
    expect(formatSigned(350)).toBe("+350");
    expect(formatSigned(-120)).toBe("-120");
    expect(formatSigned(0)).toBe("0");
    expect(formatSigned(null)).toBe("—");
  });

  it("derives league prefix acronyms", () => {
    expect(deriveLeaguePrefix("Scuttle Crab Draft League")).toBe("SCDL");
    expect(deriveLeaguePrefix("SCDL")).toBe("SCDL");
  });
});

describe("sanitizeExternalUrl", () => {
  it("allows http and https URLs", () => {
    expect(sanitizeExternalUrl("https://rankr.gg/stats")).toBe(
      "https://rankr.gg/stats"
    );
    expect(sanitizeExternalUrl("http://example.com")).toBe(
      "http://example.com/"
    );
  });

  it("rejects javascript:, data:, and protocol-relative URLs", () => {
    expect(sanitizeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeExternalUrl("data:text/html,<script>")).toBeNull();
    expect(sanitizeExternalUrl("//evil.com/phish")).toBeNull();
  });

  it("handles allowRelative safely", () => {
    expect(
      sanitizeExternalUrl("/stats/player/foo", { allowRelative: true })
    ).toBe("/stats/player/foo");
    expect(
      sanitizeExternalUrl("//evil.com", { allowRelative: true })
    ).toBeNull();
    expect(
      sanitizeExternalUrl("/\\evil.com", { allowRelative: true })
    ).toBeNull();
  });
});

describe("ROLE_EXPORT_COLUMNS", () => {
  it("defines 4 role-tailored stat columns for all 5 roles", () => {
    for (const role of ["top", "jungle", "mid", "bot", "support"] as const) {
      expect(ROLE_EXPORT_COLUMNS[role]).toHaveLength(4);
    }
  });
});

describe("playoff round parsing and completion", () => {
  it("parses underscore-delimited playoff match labels", () => {
    expect(parsePlayoffRoundKey("Finals_Checkmates_Ghoulblins")).toBe("finals");
    expect(parsePlayoffRoundKey("Semifinals_Checkmates_Catboys")).toBe(
      "semifinals"
    );
    expect(parsePlayoffRoundKey("QF1_TeamA_TeamB")).toBe("quarterfinals");
    expect(parsePlayoffRoundKey("GF_TeamA_TeamB")).toBe("grand_finals");
  });

  it("detects per-division and all-division Bo5 playoff completion", () => {
    const mkSeries = (
      divisionId: string,
      teamAWins: number,
      teamBWins: number
    ): PlayoffSeriesMatchup => ({
      seriesKey: `Finals_${divisionId}`,
      matchLabel: `Finals_${divisionId}`,
      roundLabel: "Finals",
      roundOrder: 5,
      divisionId,
      teamAId: "a",
      teamAName: "Team A",
      teamALogoUrl: null,
      teamASeed: 1,
      teamAWins,
      teamBId: "b",
      teamBName: "Team B",
      teamBLogoUrl: null,
      teamBSeed: 2,
      teamBWins,
      winnerTeamName: teamAWins > teamBWins ? "Team A" : null,
      gamesCount: teamAWins + teamBWins,
    });

    const divs = [{ id: "baron" }, { id: "dragon" }];
    const sched = [
      {
        division_id: "baron",
        stage: "playoffs",
        round_number: 2,
        round_label: "Finals",
        scheduled_at: null,
        best_of: 5,
      },
      {
        division_id: "dragon",
        stage: "playoffs",
        round_number: 2,
        round_label: "Finals",
        scheduled_at: null,
        best_of: 5,
      },
    ];

    // Baron finished 3-1, Dragon mid-series 1-0 -> Baron final, Dragon & All still in progress
    const partial = computePlayoffsCompleteByDiv(
      [mkSeries("baron", 3, 1), mkSeries("dragon", 1, 0)],
      divs,
      { scheduleMatches: sched }
    );
    expect(partial.baron).toBe(true);
    expect(partial.dragon).toBe(false);
    expect(partial.all).toBe(false);

    // Both finished 3-1 and 3-0 -> all true
    const done = computePlayoffsCompleteByDiv(
      [mkSeries("baron", 3, 1), mkSeries("dragon", 3, 0)],
      divs,
      { scheduleMatches: sched }
    );
    expect(done.baron).toBe(true);
    expect(done.dragon).toBe(true);
    expect(done.all).toBe(true);

    // Frozen season always marks all scopes complete
    const frozen = computePlayoffsCompleteByDiv([], divs, {
      frozenAt: "2026-12-15T00:00:00Z",
    });
    expect(frozen.all).toBe(true);
    expect(frozen.baron).toBe(true);
  });
});
