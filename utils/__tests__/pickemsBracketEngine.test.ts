import { describe, expect, it } from "vitest";
import { buildStandardPlayoffBracket } from "@/utils/playoffBrackets";
import {
  applyBracketSlotPick,
  computeBracketCommunityOdds,
  gradeBracketPick,
  resolveBracketEntrants,
  validateBracketSubmission,
} from "@/utils/pickemsBracketEngine";

const seeds4 = [
  { seed: 1, teamId: "t1", teamName: "Team 1" },
  { seed: 2, teamId: "t2", teamName: "Team 2" },
  { seed: 3, teamId: "t3", teamName: "Team 3" },
  { seed: 4, teamId: "t4", teamName: "Team 4" },
];

describe("pickemsBracketEngine", () => {
  it("propagates winners and losers through 4-team double elimination and prunes downstream on edits", () => {
    const bracket = buildStandardPlayoffBracket("4-team-double", seeds4);

    let picks = {};
    picks = applyBracketSlotPick(bracket, picks, "ub-sf-1", "t1");
    picks = applyBracketSlotPick(bracket, picks, "ub-sf-2", "t2");

    const afterR1 = resolveBracketEntrants(bracket, picks);
    expect(afterR1["ub-f"]).toEqual({ slotId: "ub-f", teamAId: "t1", teamBId: "t2" });
    expect(afterR1["lb-r1"]).toEqual({ slotId: "lb-r1", teamAId: "t4", teamBId: "t3" });

    picks = applyBracketSlotPick(bracket, picks, "ub-f", "t1");
    picks = applyBracketSlotPick(bracket, picks, "lb-r1", "t3");
    picks = applyBracketSlotPick(bracket, picks, "lb-f", "t2");
    picks = applyBracketSlotPick(bracket, picks, "gf", "t1");

    expect(validateBracketSubmission(bracket, picks)).toMatchObject({
      ok: true,
      championTeamId: "t1",
    });

    // Changing ub-sf-1 from t1 -> t4 must prune ub-f, lb-r1, lb-f, gf appropriately
    const updated = applyBracketSlotPick(bracket, picks, "ub-sf-1", "t4");
    expect(updated["ub-f"]).toBeUndefined();
    expect(updated["gf"]).toBeUndefined();
    expect(resolveBracketEntrants(bracket, updated)["ub-f"]).toEqual({
      slotId: "ub-f",
      teamAId: "t4",
      teamBId: "t2",
    });
  });

  it("rejects forged bracket submissions with unreachable teams", () => {
    const bracket = buildStandardPlayoffBracket("4-team", seeds4);
    const forged = {
      gf: { winnerTeamId: "t4" }, // skipped semis
    };
    const res = validateBracketSubmission(bracket, forged);
    expect(res.ok).toBe(false);
  });

  it("grades earned points, max possible points, busted picks, and community odds", () => {
    const bracket = buildStandardPlayoffBracket("4-team", seeds4);
    const semi1 = bracket.matches.find((m) => m.roundOrder === 1 && m.teamASeed === 1)!;
    const semi2 = bracket.matches.find((m) => m.roundOrder === 1 && m.teamASeed === 2)!;
    const finals = bracket.matches.find((m) => m.roundOrder === 2)!;

    let userPicks = {};
    userPicks = applyBracketSlotPick(bracket, userPicks, semi1.id, "t1");
    userPicks = applyBracketSlotPick(bracket, userPicks, semi2.id, "t3");
    userPicks = applyBracketSlotPick(bracket, userPicks, finals.id, "t1");

    // Actual: t4 upsets t1 in semi1; semi2 and finals pending
    const graded = gradeBracketPick({
      bracket,
      actualWinnersBySlot: { [semi1.id]: "t4" },
      userPicks,
      scoringRules: { bracketRoundPoints: [2, 4] },
    });

    expect(graded.earnedPoints).toBe(0);
    expect(graded.slots[semi1.id].status).toBe("busted");
    expect(graded.slots[semi2.id].status).toBe("pending");
    // t1 is eliminated in single-elim, so finals pick is busted too -> maxPossible = 2 (semi2 only)
    expect(graded.slots[finals.id].status).toBe("busted");
    expect(graded.maxPossiblePoints).toBe(2);
    expect(graded.isChampionAlive).toBe(false);

    const odds = computeBracketCommunityOdds(bracket, [
      { picks: userPicks, champion_team_id: "t1" },
      { picks: userPicks, champion_team_id: "t1" },
    ]);
    expect(odds.championPctByTeamId["t1"]).toBe(100);
  });
});
