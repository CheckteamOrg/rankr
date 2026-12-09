import { unstable_cache } from "next/cache";
import { createPublicClient } from "@/utils/supabase/server";
import {
  computeRoleNormalizedRatings,
  filterPlayersByStage,
  RANKR_RATING_VERSION,
  type AggregatedPlayerStats,
  type FrozenRatingsMatrix,
  type FrozenStageRatings,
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
import type { ScdlSeriesDetail, SheetSyncSummary } from "@/utils/leagueStats";

export interface FrozenSeasonPayload {
  ratingVersion: string;
  frozenAt: string;
  sheetSummary: SheetSyncSummary;
  allSeries: ScdlSeriesDetail[];
  frozenRatings: FrozenRatingsMatrix;
  weeklySpotlightsByDiv: Record<string, WeeklySpotlightBucket[]>;
}

const loadFrozenSeasonStatsCached = unstable_cache(
  async (seasonId: string): Promise<FrozenSeasonPayload | null> => {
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
      return {
        ratingVersion: String(data.rating_version || raw.ratingVersion || "v2"),
        frozenAt: String(data.frozen_at || raw.frozenAt || ""),
        sheetSummary: raw.sheetSummary,
        allSeries: raw.allSeries,
        frozenRatings: raw.frozenRatings ?? {},
        weeklySpotlightsByDiv: raw.weeklySpotlightsByDiv ?? {},
      };
    } catch {
      return null;
    }
  },
  ["season-frozen-stats-v1"],
  { revalidate: 3600, tags: ["public-stats"] }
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
  allSeries: ScdlSeriesDetail[];
  divisions: { id: string; name: string }[];
  weekOpts?: Parameters<typeof computeWeeklySpotlightsByDiv>[2];
  frozenAt?: string;
}): FrozenSeasonPayload {
  const { sheetSummary, allSeries, divisions, weekOpts } = params;
  const frozenAt = params.frozenAt ?? new Date().toISOString();

  const allRegularRoster = filterPlayersByStage(sheetSummary.players, "regular");
  const allRegularSubs = filterPlayersByStage(
    sheetSummary.subPlayers,
    "regular"
  ).filter((p) => p.games > 0);
  const allPlayoffRoster = filterPlayersByStage(
    sheetSummary.players,
    "playoffs"
  );
  const allPlayoffSubs = filterPlayersByStage(
    sheetSummary.subPlayers,
    "playoffs"
  ).filter((p) => p.games > 0);

  const scopes = ["all", ...divisions.map((d) => d.id)];
  const frozenRatings: FrozenRatingsMatrix = {};

  for (const scope of scopes) {
    const scopeFilter = (p: AggregatedPlayerStats) =>
      scope === "all" ? true : p.divisionId === scope;

    const regRoster = allRegularRoster.filter(scopeFilter);
    const regWithSubs = [...allRegularRoster, ...allRegularSubs].filter(
      scopeFilter
    );
    const poRoster = allPlayoffRoster.filter(scopeFilter);
    const poWithSubs = [...allPlayoffRoster, ...allPlayoffSubs].filter(
      scopeFilter
    );

    const ratedReg = computeRoleNormalizedRatings(regRoster, {
      anchorPool: allRegularRoster,
      anchorMeanWeight: 0.25,
      anchorSdWeight: 0.35,
    });
    const ratedRegSubs = computeRoleNormalizedRatings(regWithSubs, {
      anchorPool: [...allRegularRoster, ...allRegularSubs],
      anchorMeanWeight: 0.25,
      anchorSdWeight: 0.35,
    });

    const ratedPo = computeRoleNormalizedRatings(poRoster, {
      anchorPool: regRoster,
      anchorMeanWeight: 0.6,
      anchorSdWeight: 0.6,
    });
    const ratedPoSubs = computeRoleNormalizedRatings(poWithSubs, {
      anchorPool: regWithSubs,
      anchorMeanWeight: 0.6,
      anchorSdWeight: 0.6,
    });

    const toMap = (list: AggregatedPlayerStats[]) => {
      const m: Record<string, number> = {};
      for (const p of list) {
        if (p.games > 0) m[p.playerKey] = p.leagueRating;
      }
      return m;
    };

    frozenRatings[scope] = {
      regular: {
        ratingsByPlayerKey: toMap(ratedReg),
        subRatingsByPlayerKey: toMap(ratedRegSubs),
      },
      playoffs: {
        ratingsByPlayerKey: toMap(ratedPo),
        subRatingsByPlayerKey: toMap(ratedPoSubs),
      },
    };
  }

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
    ratingVersion: RANKR_RATING_VERSION,
    frozenAt,
    sheetSummary: cleanSummary,
    allSeries,
    frozenRatings,
    weeklySpotlightsByDiv,
  };
}
