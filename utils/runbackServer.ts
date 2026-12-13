import { unstable_cache } from "next/cache";
import {
  loadPublicStatsContext,
  type StatsSeasonOption,
} from "@/utils/riotStatsServer";
import { fetchAllScdlSeries, fetchScdlSheetStats } from "@/utils/leagueStats";
import {
  buildSeasonRunback,
  type SeasonRunbackBundle,
} from "@/utils/runbackEngine";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";
import type { DivisionTheme } from "@/types/database";

export interface LoadedSeasonRunback {
  ddVersion: string;
  leagueName: string;
  leagueLogoUrl: string | null;
  seasonName: string;
  seasonId: string | null;
  seasonSlug: string | null;
  isSeasonArchived: boolean;
  runbackEnabled: boolean;
  isRunbackLive: boolean;
  divisions: {
    id: string;
    name: string;
    slug: string;
    logo_url: string | null;
    theme_key: string;
  }[];
  divisionThemes: DivisionTheme[];
  allSeasons: StatsSeasonOption[];
  bundle: SeasonRunbackBundle;
}

const loadCachedSeasonRunback = unstable_cache(
  async (
    seasonSlugKey: string,
    isExplicitSeason: boolean
  ): Promise<LoadedSeasonRunback> => {
    const ctx = await loadPublicStatsContext(seasonSlugKey || undefined, {
      includeRiotStats: false,
      isExplicitSeason,
    });
    const [sheetSummary, allSeries] = await Promise.all([
      fetchScdlSheetStats(ctx.players, ctx.teams, ctx.sheetConfig).catch(
        () => null
      ),
      fetchAllScdlSeries(ctx.sheetConfig).catch(() => []),
    ]);
    const bundle = buildSeasonRunback(ctx, sheetSummary, allSeries);

    const isSeasonArchived = Boolean(ctx.isSeasonArchived);
    const runbackEnabled = Boolean(ctx.runbackEnabled);

    return {
      ddVersion: ctx.ddVersion,
      leagueName: ctx.leagueName,
      leagueLogoUrl: ctx.leagueLogoUrl,
      seasonName: ctx.seasonName,
      seasonId: ctx.seasonId,
      seasonSlug: ctx.seasonSlug,
      isSeasonArchived,
      runbackEnabled,
      isRunbackLive: isSeasonArchived || runbackEnabled,
      divisions: ctx.divisions,
      divisionThemes: ctx.divisionThemes,
      allSeasons: ctx.allSeasons ?? [],
      bundle,
    };
  },
  ["season-runback-v7"],
  { revalidate: 1800, tags: ["public-stats"] }
);

export async function loadSeasonRunback(
  seasonSlug?: string | null,
  isExplicitSeason = true
): Promise<LoadedSeasonRunback> {
  return loadCachedSeasonRunback(seasonSlug?.trim() || "", isExplicitSeason);
}

export async function isRunbackStaff(): Promise<boolean> {
  const auth = await getServerAuthContext();
  return Boolean(
    auth.user && !auth.isBanned && (auth.isAdmin || auth.isOperator)
  );
}

export async function canPreviewNonLiveRunback(
  isRunbackLive: boolean
): Promise<boolean> {
  if (isRunbackLive) return true;
  return isRunbackStaff();
}
