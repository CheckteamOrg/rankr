import { getOrComputeMemory } from "@/utils/serverMemoryCache";
import { createPublicClient } from "@/utils/supabase/server";
import { formatChampionDisplayName } from "@/utils/formatters";
import {
  computeStageRatingsMatrix,
  RANKR_RATING_VERSION,
  type AggregatedPlayerStats,
  type FrozenRatingsMatrix,
} from "@/utils/riotStatsAggregation";
export {
  applyFrozenRatings,
  type FrozenRatingsMatrix,
  type FrozenStageRatings,
} from "@/utils/riotStatsAggregation";
import {
  computeWeeklySpotlightsByDiv,
  type WeeklySpotlightBucket,
} from "@/utils/weeklySpotlight";
import type {
  LeagueSeriesDetail,
  SheetSyncSummary,
} from "@/utils/leagueStatsTypes";

export const FROZEN_PAYLOAD_SCHEMA_VERSION = 2;

export interface FrozenSeasonRulesMetadata {
  seasonStructure?: string | null;
  rosterType?: string | null;
  defaultBestOf?: number | null;
  regularSeasonRounds?: number | null;
}

export interface FrozenSeasonPayload {
  schemaVersion?: number;
  ratingVersion: string;
  frozenAt: string;
  rulesMetadata?: FrozenSeasonRulesMetadata;
  sheetSummary: SheetSyncSummary;
  allSeries: LeagueSeriesDetail[];
  frozenRatings: FrozenRatingsMatrix;
  weeklySpotlightsByDiv: Record<string, WeeklySpotlightBucket[]>;
}

function normalizeFrozenPlayer(
  p: AggregatedPlayerStats
): AggregatedPlayerStats {
  return {
    ...p,
    topChampions: (p.topChampions ?? []).map((c) => ({
      ...c,
      name: formatChampionDisplayName(c.name),
    })),
    masteryTop4: (p.masteryTop4 ?? []).map((m) => ({
      ...m,
      championName: formatChampionDisplayName(m.championName),
    })),
    matches: (p.matches ?? []).map((m) => ({
      ...m,
      championName: formatChampionDisplayName(m.championName),
      ...(m.opponentChampion
        ? { opponentChampion: formatChampionDisplayName(m.opponentChampion) }
        : {}),
      ...(Array.isArray(m.bans)
        ? { bans: m.bans.map(formatChampionDisplayName) }
        : {}),
    })),
  };
}

function normalizeFrozenSeries(
  allSeries: LeagueSeriesDetail[]
): LeagueSeriesDetail[] {
  return allSeries.map((s) => ({
    ...s,
    games: (s.games ?? []).map((g) => ({
      ...g,
      draft: g.draft
        ? {
            ...g.draft,
            blueBans: (g.draft.blueBans ?? []).map(formatChampionDisplayName),
            redBans: (g.draft.redBans ?? []).map(formatChampionDisplayName),
            bluePicks: (g.draft.bluePicks ?? []).map(formatChampionDisplayName),
            redPicks: (g.draft.redPicks ?? []).map(formatChampionDisplayName),
            bans: (g.draft.bans ?? []).map(formatChampionDisplayName),
          }
        : null,
      players: (g.players ?? []).map((gp) => ({
        ...gp,
        champion: formatChampionDisplayName(gp.champion),
      })),
    })),
  }));
}

function normalizeFrozenWeeklySpotlights(
  byDiv: Record<string, WeeklySpotlightBucket[]>
): Record<string, WeeklySpotlightBucket[]> {
  const out: Record<string, WeeklySpotlightBucket[]> = {};
  for (const [divId, buckets] of Object.entries(byDiv)) {
    out[divId] = (buckets ?? []).map((b) => ({
      ...b,
      allProByRole: (b.allProByRole ?? []).map((wp) => ({
        ...wp,
        topChampion: wp.topChampion
          ? formatChampionDisplayName(wp.topChampion)
          : wp.topChampion,
        topChampions: (wp.topChampions ?? []).map((c) => ({
          ...c,
          name: formatChampionDisplayName(c.name),
        })),
      })),
      top5: (b.top5 ?? []).map((wp) => ({
        ...wp,
        topChampion: wp.topChampion
          ? formatChampionDisplayName(wp.topChampion)
          : wp.topChampion,
        topChampions: (wp.topChampions ?? []).map((c) => ({
          ...c,
          name: formatChampionDisplayName(c.name),
        })),
      })),
    }));
  }
  return out;
}

const loadFrozenSeasonStatsCached = async (
  seasonId: string
): Promise<FrozenSeasonPayload | null> =>
  getOrComputeMemory(
    seasonId,
    {
      namespace: "season-frozen-stats",
      ttlMs: 3_600_000,
      maxEntries: 8,
      tags: ["public-stats"],
    },
    async () => {
    if (!seasonId) return null;
    try {
      const supabase = createPublicClient();
      const { data, error } = await supabase
        .from("season_frozen_stats")
        .select("rating_version, frozen_at, payload")
        .eq("season_id", seasonId)
        .maybeSingle();
      if (error || !data || !data.payload) return null;
      const raw = data.payload as Partial<FrozenSeasonPayload>;
      if (!raw.sheetSummary || !Array.isArray(raw.allSeries)) return null;
      const normalizedSummary: SheetSyncSummary = {
        ...raw.sheetSummary,
        players: (raw.sheetSummary.players ?? []).map(normalizeFrozenPlayer),
        subPlayers: (raw.sheetSummary.subPlayers ?? []).map(
          normalizeFrozenPlayer
        ),
        teams: (raw.sheetSummary.teams ?? []).map((t) => ({
          ...t,
          players: (t.players ?? []).map(normalizeFrozenPlayer),
        })),
      };
      return {
        schemaVersion:
          typeof raw.schemaVersion === "number" ? raw.schemaVersion : 1,
        ratingVersion: String(data.rating_version || raw.ratingVersion || "v2"),
        frozenAt: String(data.frozen_at || raw.frozenAt || ""),
        ...(raw.rulesMetadata ? { rulesMetadata: raw.rulesMetadata } : {}),
        sheetSummary: normalizedSummary,
        allSeries: normalizeFrozenSeries(raw.allSeries),
        frozenRatings: raw.frozenRatings ?? {},
        weeklySpotlightsByDiv: normalizeFrozenWeeklySpotlights(
          raw.weeklySpotlightsByDiv ?? {}
        ),
      };
    } catch {
      return null;
    }
    }
  );

export async function loadFrozenSeasonStats(
  seasonId?: string | null
): Promise<FrozenSeasonPayload | null> {
  const id = (seasonId ?? "").trim();
  if (!id) return null;
  return loadFrozenSeasonStatsCached(id);
}

/**
 * Computes and freezes a complete season stats snapshot (sheetSummary, allSeries,
 * weekly spotlights, and exact per-scope/per-stage Rankr Ratings for both starters
 * and subs) under the current `RANKR_RATING_VERSION`.
 */
export function buildFrozenSeasonPayload(params: {
  sheetSummary: SheetSyncSummary;
  allSeries: LeagueSeriesDetail[];
  divisions: { id: string; name: string }[];
  weekOpts?: Parameters<typeof computeWeeklySpotlightsByDiv>[2];
  rulesMetadata?: FrozenSeasonRulesMetadata;
  frozenAt?: string;
}): FrozenSeasonPayload {
  const { sheetSummary, allSeries, divisions, weekOpts, rulesMetadata } = params;
  const frozenAt = params.frozenAt ?? new Date().toISOString();

  const { ratingsMatrix: frozenRatings } = computeStageRatingsMatrix(
    sheetSummary.players,
    sheetSummary.subPlayers,
    divisions
  );

  const weeklySpotlightsByDiv = computeWeeklySpotlightsByDiv(
    sheetSummary.players,
    divisions,
    weekOpts
  );

  // Strip any stale nested frozen fields from sheetSummary before storing
  const cleanSummary: SheetSyncSummary = {
    ...sheetSummary,
    frozenAt: undefined,
    frozenRatingVersion: undefined,
    frozenRatings: undefined,
    frozenWeeklySpotlightsByDiv: undefined,
  };

  return {
    schemaVersion: FROZEN_PAYLOAD_SCHEMA_VERSION,
    ratingVersion: RANKR_RATING_VERSION,
    frozenAt,
    ...(rulesMetadata ? { rulesMetadata } : {}),
    sheetSummary: cleanSummary,
    allSeries,
    frozenRatings,
    weeklySpotlightsByDiv,
  };
}
