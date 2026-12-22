import { describe, expect, it } from "vitest";
import {
  DEFAULT_SEASON_FEATURES,
  detectSeasonPreset,
  formatSeasonModeSummary,
  hasAnyPublicFeature,
  hasScoutingAccess,
  hasStatsPageAccess,
  resolveSeasonFeatures,
  toggleSeasonFeature,
} from "@/utils/seasonFeatures";

describe("seasonFeatures", () => {
  it("defaults null/undefined enabled_features to all modules enabled including scouting", () => {
    expect(resolveSeasonFeatures(null)).toEqual(DEFAULT_SEASON_FEATURES);
    expect(resolveSeasonFeatures({}).scouting).toBe(true);
    expect(resolveSeasonFeatures({ enabled_features: null })).toEqual(
      DEFAULT_SEASON_FEATURES
    );
  });

  it("enforces playerStats -> standings invariant while keeping scouting independent", () => {
    const resolved = resolveSeasonFeatures({
      enabled_features: { standings: false, scouting: false, playerStats: true },
    });
    expect(resolved.playerStats).toBe(true);
    expect(resolved.standings).toBe(true);
    expect(resolved.scouting).toBe(false);
  });

  it("toggles features while maintaining invariants", () => {
    const start = {
      content: true,
      schedules: true,
      standings: false,
      scouting: true,
      playerStats: false,
    };
    const withStats = toggleSeasonFeature(start, "playerStats");
    expect(withStats.playerStats).toBe(true);
    expect(withStats.standings).toBe(true);
    expect(withStats.scouting).toBe(true);

    const withoutStandings = toggleSeasonFeature(withStats, "standings");
    expect(withoutStandings.standings).toBe(false);
    expect(withoutStandings.playerStats).toBe(false);
    expect(withoutStandings.scouting).toBe(true);

    const withoutScouting = toggleSeasonFeature(withoutStandings, "scouting");
    expect(withoutScouting.scouting).toBe(false);
  });

  it("detects built-in presets and returns null for custom mixes", () => {
    expect(detectSeasonPreset(DEFAULT_SEASON_FEATURES)).toBe("full");
    expect(
      detectSeasonPreset({
        content: true,
        schedules: true,
        standings: true,
        scouting: true,
        playerStats: false,
      })
    ).toBe("standings_content");
    expect(
      detectSeasonPreset({
        content: true,
        schedules: false,
        standings: false,
        scouting: false,
        playerStats: false,
      })
    ).toBe("content_only");
    expect(
      detectSeasonPreset({
        content: false,
        schedules: true,
        standings: true,
        scouting: false,
        playerStats: false,
      })
    ).toBeNull();
  });

  it("evaluates stats, scouting, and public visibility helpers", () => {
    const contentOnly = {
      enabled_features: {
        content: true,
        schedules: false,
        standings: false,
        scouting: false,
        playerStats: false,
      },
    };
    expect(hasStatsPageAccess(contentOnly)).toBe(false);
    expect(hasScoutingAccess(contentOnly)).toBe(false);
    expect(hasAnyPublicFeature(contentOnly)).toBe(true);

    const standingsWithScouting = {
      enabled_features: {
        content: false,
        schedules: false,
        standings: true,
        scouting: true,
        playerStats: false,
      },
    };
    expect(hasStatsPageAccess(standingsWithScouting)).toBe(true);
    expect(hasScoutingAccess(standingsWithScouting)).toBe(true);
    expect(
      formatSeasonModeSummary({ ...standingsWithScouting, stats_provider: "none" })
    ).toBe("Standings · Manual");
    expect(formatSeasonModeSummary(contentOnly)).toBe("Content Only");
  });
});
