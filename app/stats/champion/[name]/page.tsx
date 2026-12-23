import type { Metadata } from "next";
import Link from "next/link";
import { RetroWindow } from "@/components/RetroWindow";
import { ChampionStatsContent } from "@/components/ChampionStatsContent";
import { loadPublicStatsContext } from "@/utils/riotStatsServer";
import { computeChampionStats, type ChampionStatsPayload } from "@/utils/championStats";
import { fetchAllLeagueSeries } from "@/utils/leagueStats";
import { safeDecodeParam, withOgVersion } from "@/utils/ogFonts";
import { formatChampionDisplayName } from "@/utils/formatters";
import { getFocusedSeasonSlug } from "@/utils/focusedSeasonServer";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ name: string }>;
  searchParams: Promise<{ division?: string; season?: string }>;
}): Promise<Metadata> {
  const [{ name }, { division, season }] = await Promise.all([
    params,
    searchParams,
  ]);
  const rawChampionName = safeDecodeParam(name) ?? name;
  const championName = formatChampionDisplayName(rawChampionName);
  const encodedName = encodeURIComponent(championName);
  const ogTitle = `${championName} Stats`;
  const title = `${ogTitle} | Rankr`;
  const effectiveSeason = await getFocusedSeasonSlug(season).catch(() => undefined);
  const seasonCtx = await loadPublicStatsContext(effectiveSeason, {
    includeRiotStats: false,
  }).catch(() => null);
  const description =
    [seasonCtx?.leagueName, seasonCtx?.seasonName].filter(Boolean).join(" ").trim() ||
    "Champion stats & draft presence.";

  const hasDiv = Boolean(division && division !== "all");
  const ogParams = new URLSearchParams();
  if (hasDiv && division) ogParams.set("division", division);
  if (season) ogParams.set("season", season);

  const ogUrl =
    hasDiv || season
      ? `/api/og/champion/${encodedName}?${ogParams.toString()}`
      : `/stats/champion/${encodedName}/opengraph-image`;

  return {
    title,
    description,
    alternates: { canonical: `/stats/champion/${encodedName}` },
    openGraph: {
      type: "website",
      siteName: "Rankr",
      title: ogTitle,
      description,
      images: [{ url: withOgVersion(ogUrl), width: 1200, height: 630, alt: ogTitle }],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description,
      images: [withOgVersion(ogUrl)],
    },
  };
}

export default async function PublicChampionStatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ name: string }>;
  searchParams: Promise<{ division?: string; season?: string }>;
}) {
  const [{ name }, { division, season }] = await Promise.all([
    params,
    searchParams,
  ]);
  const rawChampionName = safeDecodeParam(name) ?? name;
  const championName = formatChampionDisplayName(rawChampionName);
  const effectiveSeason = await getFocusedSeasonSlug(season);
  const ctx = await loadPublicStatsContext(effectiveSeason, {
    includeRiotStats: false,
  });
  if (!(ctx.enabledFeatures?.playerStats ?? true)) {
    return (
      <RetroWindow title="Champion Stats" theme="scdl">
        <div className="p-8 text-center space-y-3">
          <p className="text-xs text-[#a6a89e]">
            Champion Stats aren&apos;t enabled for {ctx.leagueName} {ctx.seasonName}.
          </p>
          <Link href="/stats" className="xp-btn text-xs">
            ← Back to Stats Dashboard
          </Link>
        </div>
      </RetroWindow>
    );
  }
  const series = await fetchAllLeagueSeries(ctx.sheetConfig).catch(() => []);
  const statsByDivision: Record<string, ChampionStatsPayload> = {
    all: computeChampionStats(ctx, series, championName, "all"),
  };
  for (const d of ctx.divisions) {
    statsByDivision[d.slug] = computeChampionStats(ctx, series, championName, d.slug);
  }

  return (
    <ChampionStatsContent
      meta={{
        ddVersion: ctx.ddVersion,
        leagueName: ctx.leagueName,
        leagueThemeKey: ctx.leagueThemeKey,
        seasonName: ctx.seasonName,
        seasonSlug: ctx.seasonSlug,
        seasonThemeKey: ctx.seasonThemeKey,
        divisions: ctx.divisions,
        divisionThemes: ctx.divisionThemes,
        sheetConfig: ctx.sheetConfig,
      }}
      statsByDivision={statsByDivision}
      championName={championName}
      initialDivision={division}
      basePath="/stats"
    />
  );
}
