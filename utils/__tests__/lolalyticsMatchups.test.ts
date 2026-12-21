import { describe, it, expect } from "vitest";
import { selectTopMatchups, type MatchupStatEntry } from "../lolalyticsMatchups";

function makeEntry(
  championId: string,
  winRate: number,
  games: number
): MatchupStatEntry {
  return {
    championId,
    name: championId,
    iconUrl: `https://example.com/${championId}.png`,
    winRate,
    games,
  };
}

describe("selectTopMatchups", () => {
  it("filters out low-sample off-meta outliers using relative lane game share", () => {
    const entries: MatchupStatEntry[] = [
      // Rare autofill / troll picks with extreme win rates
      makeEntry("Caitlyn", 66.1, 120),
      makeEntry("Darius", 63.0, 175),
      makeEntry("Jayce", 62.3, 106),
      makeEntry("Fizz", 44.0, 240),
      makeEntry("Vi", 61.5, 290),
      makeEntry("LeeSin", 60.8, 690),
      // 14 meta support matchups (~10,000+ games each, total ~200,000+)
      makeEntry("Yuumi", 55.1, 15000),
      makeEntry("Pantheon", 54.2, 9700),
      makeEntry("TahmKench", 53.9, 7600),
      makeEntry("Karma", 53.7, 18900),
      makeEntry("Nautilus", 53.2, 30900),
      makeEntry("Lux", 53.0, 21100),
      makeEntry("Lulu", 52.3, 30300),
      makeEntry("Nami", 50.9, 29400),
      makeEntry("Alistar", 50.1, 19200),
      makeEntry("Velkoz", 49.9, 9400),
      makeEntry("Zilean", 49.8, 7000),
      makeEntry("Rakan", 49.7, 10700),
      makeEntry("Braum", 49.0, 16700),
      makeEntry("Taric", 46.9, 4200),
    ];

    const { counters, counteredBy } = selectTopMatchups(entries, 6);

    expect(counters.map((c) => c.championId)).toEqual([
      "Yuumi",
      "Pantheon",
      "TahmKench",
      "Karma",
      "Nautilus",
      "Lux",
    ]);
    expect(counteredBy.map((c) => c.championId)).toEqual([
      "Taric",
      "Braum",
      "Rakan",
      "Zilean",
      "Velkoz",
      "Alistar",
    ]);
  });

  it("falls back to the 50-game floor when the relative share pool is too small", () => {
    const entries: MatchupStatEntry[] = [
      makeEntry("ChampA", 56, 200),
      makeEntry("ChampB", 54, 180),
      makeEntry("ChampC", 52, 160),
      makeEntry("ChampD", 50, 140),
      makeEntry("ChampE", 48, 120),
      makeEntry("ChampF", 46, 100),
      makeEntry("ChampG", 55, 10000),
    ];

    const { counters, counteredBy } = selectTopMatchups(entries, 6);
    expect(counters).toHaveLength(6);
    expect(counteredBy).toHaveLength(6);
  });
});
