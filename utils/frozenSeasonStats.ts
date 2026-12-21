import { unstable_cache } from "next/cache";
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
import type { ScdlSeriesDetail, SheetSyncSummary } from "@/utils/leagueStats";

export interface FrozenSeasonPayload {
  ratingVersion: string;
  frozenAt: string;
  sheetSummary: SheetSyncSummary;
  allSeries: ScdlSeriesDetail[];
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
  allSeries: ScdlSeriesDetail[]
): ScdlSeriesDetail[] {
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
        ratingVersion: String(data.rating_version || raw.ratingVersion || "v2"),
        frozenAt: String(data.frozen_at || raw.frozenAt || ""),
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
  },
  ["season-frozen-stats-v3"],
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
    ratingVersion: RANKR_RATING_VERSION,
    frozenAt,
    sheetSummary: cleanSummary,
    allSeries,
    frozenRatings,
    weeklySpotlightsByDiv,
  };
}
