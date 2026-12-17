import { describe, expect, it } from "vitest";
import { roundOrderRank } from "@/utils/matchupAnalysis";
import {
  attributeChampionOwnerForTeam,
  type TargetBanTeamMember,
} from "@/utils/runbackEngine";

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
