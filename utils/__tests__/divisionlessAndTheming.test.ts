import { describe, expect, it } from "vitest";
import {
  DEFAULT_RANKR_THEME,
  resolveDivisionTheme,
  resolveEffectiveLogo,
  resolveEffectiveTheme,
} from "@/utils/themes";
import {
  extractPaletteFromImageData,
  getContrastRatio,
  hexToHsl,
  hexToRgb,
  hslToHex,
  normalizeHex,
  rgbToHex,
  sanitizeHex,
  wcagContrastRating,
} from "@/utils/colorUtils";
import { formatLeagueSeasonScope } from "@/utils/formatters";
import { computePlayoffsCompleteByDiv } from "@/utils/statsOverview";
import { resolveWeekGroupsForDivision } from "@/utils/weeklySpotlight";
import type { DivisionTheme, StatsWeekGroup } from "@/types/database";
import type { PlayoffSeriesMatchup } from "@/utils/leagueStatsTypes";

const CUSTOM_THEMES: DivisionTheme[] = [
  {
    key: "test-gold",
    league_id: "league-1",
    name: "Championship Gold",
    primary_color: "#7c5812",
    secondary_color: "#1e293b",
    accent_text_color: "#fde047",
    default_logo_url: "https://example.com/gold.png",
  },
  {
    key: "test-crimson",
    league_id: "league-1",
    name: "Crimson Split",
    primary_color: "#881337",
    secondary_color: "#312e81",
    accent_text_color: "#fda4af",
    default_logo_url: null,
  },
];

describe("3-tier hierarchical theming (Division -> Season -> League -> Rankr Default)", () => {
  it("resolves Division first, then Season, then League, then DEFAULT_RANKR_THEME", () => {
    // 1. Division wins when set
    expect(
      resolveEffectiveTheme({
        divisionThemeKey: "baron",
        seasonThemeKey: "test-crimson",
        leagueThemeKey: "test-gold",
        themes: CUSTOM_THEMES,
      }).key
    ).toBe("baron");

    // 2. Season wins when division is null (divisionless or inheriting division)
    expect(
      resolveEffectiveTheme({
        divisionThemeKey: null,
        seasonThemeKey: "test-crimson",
        leagueThemeKey: "test-gold",
        themes: CUSTOM_THEMES,
      }).key
    ).toBe("test-crimson");

    // 3. League wins when both division and season are null
    expect(
      resolveEffectiveTheme({
        divisionThemeKey: null,
        seasonThemeKey: null,
        leagueThemeKey: "test-gold",
        themes: CUSTOM_THEMES,
      }).key
    ).toBe("test-gold");

    // 4. Falls back to neutral Rankr Default (never purple Baron!) when all null/unknown
    const fallback = resolveEffectiveTheme({
      divisionThemeKey: null,
      seasonThemeKey: null,
      leagueThemeKey: null,
      themes: CUSTOM_THEMES,
    });
    expect(fallback.key).toBe(DEFAULT_RANKR_THEME.key);
    expect(fallback.default_logo_url).toBeNull();
  });

  it("resolveDivisionTheme defaults to Rankr Default instead of Baron when null/unknown", () => {
    expect(resolveDivisionTheme(null).key).toBe("rankr");
    expect(resolveDivisionTheme(undefined).key).toBe("rankr");
    expect(resolveDivisionTheme("nonexistent-theme").key).toBe("rankr");
    expect(resolveDivisionTheme("baron").key).toBe("baron");
    expect(resolveDivisionTheme("dragon").key).toBe("dragon");
  });

  it("resolveEffectiveLogo never leaks default division logos onto divisionless custom leagues", () => {
    // Divisionless league with its own logo ignores theme default_logo_url
    expect(
      resolveEffectiveLogo({
        leagueLogoUrl: "https://example.com/custom-league.png",
        theme: CUSTOM_THEMES[0],
        isDivisionless: true,
      })
    ).toBe("https://example.com/custom-league.png");

    // Division with explicit custom logo uses division logo
    expect(
      resolveEffectiveLogo({
        divisionLogoUrl: "https://example.com/div.png",
        divisionThemeKey: "baron",
        leagueLogoUrl: "https://example.com/league.png",
        theme: resolveDivisionTheme("baron"),
      })
    ).toBe("https://example.com/div.png");

    // Inheriting division (no division logo & no division theme_key) falls back to league logo
    expect(
      resolveEffectiveLogo({
        divisionLogoUrl: null,
        divisionThemeKey: null,
        leagueLogoUrl: "https://example.com/league.png",
        theme: CUSTOM_THEMES[0],
      })
    ).toBe("https://example.com/league.png");
  });
});

describe("colorUtils", () => {
  it("normalizes and sanitizes hex strings cleanly", () => {
    expect(normalizeHex("#AbC")).toBe("#aabbcc");
    expect(normalizeHex("1b4332")).toBe("#1b4332");
    expect(normalizeHex("not-a-color")).toBeNull();
    expect(sanitizeHex("invalid", "#123456")).toBe("#123456");
  });

  it("round-trips HEX <-> RGB <-> HSL accurately", () => {
    const hex = "#6b2d8b";
    const rgb = hexToRgb(hex);
    expect(rgb).toEqual({ r: 107, g: 45, b: 139 });
    expect(rgbToHex(rgb.r, rgb.g, rgb.b)).toBe(hex);

    const hsl = hexToHsl(hex);
    const back = hexToRgb(hslToHex(hsl.h, hsl.s, hsl.l));
    expect(Math.abs(back.r - rgb.r)).toBeLessThanOrEqual(2);
    expect(Math.abs(back.g - rgb.g)).toBeLessThanOrEqual(2);
    expect(Math.abs(back.b - rgb.b)).toBeLessThanOrEqual(2);
  });

  it("computes WCAG contrast ratios and ratings", () => {
    expect(getContrastRatio("#ffffff", "#000000")).toBe(21);
    expect(wcagContrastRating(21)).toBe("AAA");
    expect(wcagContrastRating(5.0)).toBe("AA");
    expect(wcagContrastRating(3.5)).toBe("AA Large");
    expect(wcagContrastRating(2.0)).toBe("Low");
  });

  it("extracts distinct dominant palette swatches while skipping transparent pixels", () => {
    // 4 transparent pixels, 20 crimson pixels, 10 gold pixels
    const rgba: number[] = [];
    for (let i = 0; i < 4; i++) rgba.push(0, 0, 0, 0);
    for (let i = 0; i < 20; i++) rgba.push(200, 30, 50, 255);
    for (let i = 0; i < 10; i++) rgba.push(240, 192, 32, 255);

    const palette = extractPaletteFromImageData(rgba, 4);
    expect(palette.length).toBe(2);
    expect(palette).toContain("#c81e32");
    expect(palette).toContain("#f0c020");
  });
});

describe("divisionless scope helpers", () => {
  it("formatLeagueSeasonScope omits bullet when divisionName is empty", () => {
    expect(formatLeagueSeasonScope("SCDL", "Season 4.5", "Baron Division")).toBe(
      "SCDL Season 4.5 • Baron Division"
    );
    expect(formatLeagueSeasonScope("SCDL", "Sim 4", null)).toBe("SCDL Sim 4");
    expect(formatLeagueSeasonScope("TestLeague", "Season 1", "")).toBe(
      "TestLeague Season 1"
    );
  });

  it("computePlayoffsCompleteByDiv marks 'all' complete for divisionless seasons when Finals finish", () => {
    const finalsSeries = {
      seriesKey: "finals-1",
      divisionId: "all",
      roundLabel: "Finals",
      matchLabel: "Finals",
      roundOrder: 5,
      teamAId: "t1",
      teamBId: "t2",
      teamAName: "Alpha",
      teamBName: "Beta",
      teamAWins: 3,
      teamBWins: 1,
      winnerTeamName: "Alpha",
      games: [],
    } as unknown as PlayoffSeriesMatchup;

    const completeBo5 = computePlayoffsCompleteByDiv([finalsSeries], [], {
      scheduleMatches: [
        {
          stage: "playoffs",
          division_id: null,
          round_number: 5,
          round_label: "Finals",
          best_of: 5,
          scheduled_at: null,
        },
      ],
    });
    expect(completeBo5.all).toBe(true);

    const incompleteBo5 = computePlayoffsCompleteByDiv(
      [{ ...finalsSeries, teamAWins: 2, teamBWins: 1 }],
      [],
      {
        scheduleMatches: [
          {
            stage: "playoffs",
            division_id: null,
            round_number: 5,
            round_label: "Finals",
            best_of: 5,
            scheduled_at: null,
          },
        ],
      }
    );
    expect(incompleteBo5.all).toBe(false);
  });

  it("resolveWeekGroupsForDivision handles divisionless unscoped groups", () => {
    const groups: StatsWeekGroup[] = [
      { label: "Week 1", stage: "regular", rounds: [1, 2], divisionId: null },
      { label: "Week 2", stage: "regular", rounds: [3, 4], divisionId: null },
    ];
    expect(resolveWeekGroupsForDivision(groups, null)).toHaveLength(2);
    expect(resolveWeekGroupsForDivision(groups, "")).toHaveLength(2);
    expect(resolveWeekGroupsForDivision(groups, "all")).toHaveLength(2);
  });
});
