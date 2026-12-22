import { describe, expect, it } from "vitest";
import {
  applyBracketSlotOverrides,
  buildStandardPlayoffBracket,
  getSeedCountForFormat,
} from "@/utils/playoffBrackets";
import type { PlayoffBracketSeedSlot } from "@/types/database";

function makeSeeds(count: number): PlayoffBracketSeedSlot[] {
  return Array.from({ length: count }, (_, idx) => ({
    seed: idx + 1,
    teamId: `t-${idx + 1}`,
    teamName: `Team ${idx + 1}`,
    logoUrl: null,
  }));
}

describe("playoffBrackets", () => {
  it("supports 6-team-double with 6 seeds and 10 cross-dropped matches", () => {
    expect(getSeedCountForFormat("6-team-double")).toBe(6);

    const bracket = buildStandardPlayoffBracket("6-team-double", makeSeeds(6));
    expect(bracket.format).toBe("6-team-double");
    expect(bracket.seeds).toHaveLength(6);
    expect(bracket.matches).toHaveLength(10);

    // Upper R1: #3 vs #6, #4 vs #5
    const qf1 = bracket.matches.find((m) => m.id === "ub-qf-1")!;
    const qf2 = bracket.matches.find((m) => m.id === "ub-qf-2")!;
    expect([qf1.teamASeed, qf1.teamBSeed]).toEqual([3, 6]);
    expect([qf2.teamASeed, qf2.teamBSeed]).toEqual([4, 5]);

    // Upper Semis: #1 and #2 get byes
    const sf1 = bracket.matches.find((m) => m.id === "ub-sf-1")!;
    const sf2 = bracket.matches.find((m) => m.id === "ub-sf-2")!;
    expect(sf1.teamAId).toBe("t-1");
    expect(sf1.sourceMatchB).toBe("ub-qf-2");
    expect(sf2.teamAId).toBe("t-2");
    expect(sf2.sourceMatchB).toBe("ub-qf-1");

    // Lower R1 cross-drops to prevent immediate rematches
    const lb1 = bracket.matches.find((m) => m.id === "lb-r1-1")!;
    const lb2 = bracket.matches.find((m) => m.id === "lb-r1-2")!;
    expect(lb1.loserSourceMatchA).toBe("ub-sf-2");
    expect(lb1.loserSourceMatchB).toBe("ub-qf-2");
    expect(lb2.loserSourceMatchA).toBe("ub-sf-1");
    expect(lb2.loserSourceMatchB).toBe("ub-qf-1");

    // Grand Finals
    const gf = bracket.matches.find((m) => m.id === "gf")!;
    expect(gf.bracketSide).toBe("grand_finals");
    expect(gf.sourceMatchA).toBe("ub-f");
    expect(gf.sourceMatchB).toBe("lb-f");
  });

  it("applies manual matchup overrides and updates seed badges cleanly", () => {
    const base = buildStandardPlayoffBracket("8-team", makeSeeds(8));
    // #1 picks #6 instead of #8 in QF1 (high-seed opponent selection)
    const customized = applyBracketSlotOverrides(base, {
      "qf-1": { teamBId: "t-6" },
      "qf-4": { teamBId: "t-8" },
    });

    const qf1 = customized.matches.find((m) => m.id === "qf-1")!;
    const qf4 = customized.matches.find((m) => m.id === "qf-4")!;
    expect(qf1.teamAId).toBe("t-1");
    expect(qf1.teamBId).toBe("t-6");
    expect(qf1.teamBSeed).toBe(6);
    expect(qf4.teamAId).toBe("t-3");
    expect(qf4.teamBId).toBe("t-8");
    expect(qf4.teamBSeed).toBe(8);
  });
});
