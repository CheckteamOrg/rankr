import type { DivisionTheme } from "@/types/database";

export const DEFAULT_RANKR_THEME: DivisionTheme = {
  key: "rankr",
  name: "Rankr Default",
  primary_color: "#1b4332",
  secondary_color: "#c89b3c",
  accent_text_color: "#f0c020",
  default_logo_url: null,
};

export const DEFAULT_DIVISION_THEMES: Record<string, DivisionTheme> = {
  rankr: DEFAULT_RANKR_THEME,
  baron: {
    key: "baron",
    name: "Baron Theme",
    primary_color: "#6b2d8b",
    secondary_color: "#00b8c9",
    accent_text_color: "#c77dff",
    default_logo_url: "/images/leagues/scdl/divisions/baron.png",
  },
  dragon: {
    key: "dragon",
    name: "Dragon Theme",
    primary_color: "#e84a1b",
    secondary_color: "#3b1c4a",
    accent_text_color: "#ff8a5c",
    default_logo_url: "/images/leagues/scdl/divisions/dragon.png",
  },
  scdl: {
    key: "scdl",
    name: "SCDL Theme",
    primary_color: "#1b4332",
    secondary_color: "#c89b3c",
    accent_text_color: "#f0c020",
    default_logo_url: "/images/leagues/scdl/logo.png",
  },
};

function lookupThemeByKey(
  themeKey: string | null | undefined,
  themes?: DivisionTheme[] | null
): DivisionTheme | null {
  const clean = themeKey?.trim();
  if (!clean) return null;
  const fromDb = themes?.find((t) => t.key === clean);
  if (fromDb) return fromDb;
  return DEFAULT_DIVISION_THEMES[clean] ?? null;
}

/**
 * Resolves a single theme key against DB themes & built-in defaults.
 * Defaults to `fallbackKey` (`"rankr"` — neutral Rankr forest/gold with no
 * hardcoded division logo) instead of purple Baron branding.
 */
export function resolveDivisionTheme(
  themeKey: string | null | undefined,
  themes?: DivisionTheme[] | null,
  fallbackKey = "rankr"
): DivisionTheme {
  const matched = lookupThemeByKey(themeKey, themes);
  if (matched) return matched;
  return (
    lookupThemeByKey(fallbackKey, themes) ??
    DEFAULT_DIVISION_THEMES[fallbackKey] ??
    DEFAULT_RANKR_THEME
  );
}

export interface ThemeCascadeInput {
  divisionThemeKey?: string | null;
  seasonThemeKey?: string | null;
  leagueThemeKey?: string | null;
  themes?: DivisionTheme[] | null;
}

/**
 * 3-tier hierarchical theme resolution:
 *   Division theme_key -> Season theme_key -> League theme_key -> DEFAULT_RANKR_THEME
 * Any tier may be null/empty to inherit from the next level up.
 */
export function resolveEffectiveTheme(input: ThemeCascadeInput): DivisionTheme {
  const { divisionThemeKey, seasonThemeKey, leagueThemeKey, themes } = input;
  return (
    lookupThemeByKey(divisionThemeKey, themes) ??
    lookupThemeByKey(seasonThemeKey, themes) ??
    lookupThemeByKey(leagueThemeKey, themes) ??
    DEFAULT_RANKR_THEME
  );
}

export interface LogoCascadeInput {
  divisionLogoUrl?: string | null;
  divisionThemeKey?: string | null;
  leagueLogoUrl?: string | null;
  theme?: DivisionTheme | null;
  isDivisionless?: boolean;
}

/**
 * Resolves the appropriate emblem/logo URL without leaking another league's
 * or division's `default_logo_url` onto divisionless or custom-logo leagues.
 */
export function resolveEffectiveLogo(input: LogoCascadeInput): string | null {
  const {
    divisionLogoUrl,
    divisionThemeKey,
    leagueLogoUrl,
    theme,
    isDivisionless = false,
  } = input;

  if (!isDivisionless) {
    if (divisionLogoUrl?.trim()) return divisionLogoUrl.trim();
    if (divisionThemeKey?.trim() && theme?.default_logo_url?.trim()) {
      return theme.default_logo_url.trim();
    }
  }

  if (leagueLogoUrl?.trim()) return leagueLogoUrl.trim();
  if (theme?.default_logo_url?.trim()) return theme.default_logo_url.trim();
  return null;
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [27, 67, 50];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  const w = Math.min(1, Math.max(0, weightB));
  const r = Math.round(r1 * (1 - w) + r2 * w);
  const g = Math.round(g1 * (1 - w) + g2 * w);
  const b = Math.round(b1 * (1 - w) + b2 * w);
  return `rgb(${r}, ${g}, ${b})`;
}

export function getThemeGradients(theme: DivisionTheme) {
  const bannerStart = mixHex(theme.primary_color, "#0e0c14", 0.28);
  const bannerMid = mixHex(theme.primary_color, "#121018", 0.55);
  const bannerEnd = mixHex(theme.secondary_color, "#0e121c", 0.82);

  const titlebarStart = mixHex(theme.primary_color, "#0e0c14", 0.28);
  const titlebarMid = theme.primary_color;
  const titlebarEnd = mixHex(theme.secondary_color, "#161b22", 0.68);

  return {
    bannerGradient: `linear-gradient(90deg, ${bannerStart} 0%, ${bannerMid} 52%, ${bannerEnd} 100%)`,
    titlebarGradient: `linear-gradient(90deg, ${titlebarStart} 0%, ${titlebarMid} 50%, ${titlebarEnd} 100%)`,
  };
}
