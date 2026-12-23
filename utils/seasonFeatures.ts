import type { SeasonEnabledFeatures } from "@/types/database";

export type SeasonFeatures = SeasonEnabledFeatures;

export type SeasonPresetKey = "full" | "standings_content" | "content_only";

export const DEFAULT_SEASON_FEATURES: SeasonFeatures = {
  content: true,
  schedules: true,
  standings: true,
  scouting: true,
  playerStats: true,
  pickems: false,
};

export interface SeasonPresetDefinition {
  key: SeasonPresetKey;
  label: string;
  features: SeasonFeatures;
  defaultProvider: "google_sheet" | "supabase_native" | "none";
}

export const SEASON_FEATURE_PRESETS: SeasonPresetDefinition[] = [
  {
    key: "full",
    label: "Everything On",
    features: {
      content: true,
      schedules: true,
      standings: true,
      scouting: true,
      playerStats: true,
    },
    defaultProvider: "google_sheet",
  },
  {
    key: "standings_content",
    label: "No Stats",
    features: {
      content: true,
      schedules: true,
      standings: true,
      scouting: true,
      playerStats: false,
    },
    defaultProvider: "none",
  },
  {
    key: "content_only",
    label: "Content Only",
    features: {
      content: true,
      schedules: false,
      standings: false,
      scouting: false,
      playerStats: false,
    },
    defaultProvider: "none",
  },
];

/**
 * Resolves per-season module flags with 100% backward compatibility:
 * NULL / omitted `enabled_features` defaults to all modules enabled.
 * Invariant: `playerStats: true` always implies `standings: true`.
 */
export function resolveSeasonFeatures(
  season?: {
    enabled_features?: Partial<SeasonEnabledFeatures> | null;
  } | null
): SeasonFeatures {
  const raw = season?.enabled_features;
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_SEASON_FEATURES };
  }
  const content =
    typeof raw.content === "boolean" ? raw.content : DEFAULT_SEASON_FEATURES.content;
  const schedules =
    typeof raw.schedules === "boolean"
      ? raw.schedules
      : DEFAULT_SEASON_FEATURES.schedules;
  const playerStats =
    typeof raw.playerStats === "boolean"
      ? raw.playerStats
      : DEFAULT_SEASON_FEATURES.playerStats;
  const scouting =
    typeof raw.scouting === "boolean"
      ? raw.scouting
      : DEFAULT_SEASON_FEATURES.scouting;
  const standings =
    playerStats ||
    (typeof raw.standings === "boolean"
      ? raw.standings
      : DEFAULT_SEASON_FEATURES.standings);
  const pickems =
    typeof raw.pickems === "boolean"
      ? raw.pickems
      : Boolean(DEFAULT_SEASON_FEATURES.pickems);

  return { content, schedules, standings, scouting, playerStats, pickems };
}

/** True if the season should appear on the public /stats route (full stats OR standings/brackets). */
export function hasStatsPageAccess(
  season?: {
    enabled_features?: Partial<SeasonEnabledFeatures> | null;
  } | null
): boolean {
  const f = resolveSeasonFeatures(season);
  return f.standings || f.playerStats;
}

/** True if team/player scouting & simplified matchup breakdowns are accessible. */
export function hasScoutingAccess(
  season?: {
    enabled_features?: Partial<SeasonEnabledFeatures> | null;
  } | null
): boolean {
  const f = resolveSeasonFeatures(season);
  return f.scouting || f.playerStats;
}

/** True if the season has at least one public-facing module enabled. */
export function hasAnyPublicFeature(
  season?: {
    enabled_features?: Partial<SeasonEnabledFeatures> | null;
  } | null
): boolean {
  const f = resolveSeasonFeatures(season);
  return (
    f.content ||
    f.schedules ||
    f.standings ||
    f.scouting ||
    f.playerStats ||
    Boolean(f.pickems)
  );
}

/** Returns matching preset key if the features match one of the built-in presets, else null. */
export function detectSeasonPreset(
  features: SeasonFeatures
): SeasonPresetKey | null {
  for (const preset of SEASON_FEATURE_PRESETS) {
    if (
      preset.features.content === features.content &&
      preset.features.schedules === features.schedules &&
      preset.features.standings === features.standings &&
      preset.features.scouting === features.scouting &&
      preset.features.playerStats === features.playerStats
    ) {
      return preset.key;
    }
  }
  return null;
}

/** Applies a single module toggle while enforcing the playerStats -> standings invariant. */
export function toggleSeasonFeature(
  current: SeasonFeatures,
  key: keyof SeasonFeatures
): SeasonFeatures {
  const nextVal = !current[key];
  const next: SeasonFeatures = { ...current, [key]: nextVal };
  if (key === "playerStats" && nextVal) {
    next.standings = true;
  } else if (key === "standings" && !nextVal) {
    next.playerStats = false;
  }
  return next;
}

/** Compact 1-3 word summary for Admin Setup Step 1 subtitle. */
export function formatSeasonModeSummary(
  season?: {
    enabled_features?: Partial<SeasonEnabledFeatures> | null;
    stats_provider?: "google_sheet" | "supabase_native" | "none" | null;
  } | null
): string {
  const f = resolveSeasonFeatures(season);
  const provider = season?.stats_provider ?? "google_sheet";
  const providerTag =
    provider === "supabase_native"
      ? "Riot DB"
      : provider === "none"
      ? "Manual"
      : "Sheet";

  const preset = detectSeasonPreset(f);
  if (preset === "full") return `Everything · ${providerTag}`;
  if (f.playerStats) return `Season Stats · ${providerTag}`;
  if (preset === "standings_content") return `No Stats · ${providerTag}`;
  if (f.standings) return `Standings · ${providerTag}`;
  if (f.schedules && f.content) return "Content + Sched";
  if (f.schedules) return "Schedules Only";
  if (f.content) return "Content Only";
  if (f.scouting) return "Scouting Only";
  return "Hidden";
}
