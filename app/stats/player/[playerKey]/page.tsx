import { withOgVersion } from "@/utils/ogFonts";
import type { Metadata } from "next";
import { PlayerStatsContent } from "@/components/PlayerStatsContent";
import { loadPublicStatsContext } from "@/utils/riotStatsServer";
import { getFocusedSeasonSlug } from "@/utils/focusedSeasonServer";
import {
  getActiveRunbackPreview,
  isRunbackPreviewForSeason,
} from "@/utils/runbackPreviewServer";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ playerKey: string }>;
  searchParams: Promise<{ season?: string }>;
}): Promise<Metadata> {
  const [{ playerKey }, { season }] = await Promise.all([params, searchParams]);
  const decoded = decodeURIComponent(playerKey);
  const displayName = decoded.split("#")[0]?.trim() || decoded;
  const encodedKey = encodeURIComponent(decoded.toLowerCase());
  const ogTitle = `${displayName} Stats`;
  const title = `${ogTitle} | Rankr`;
  const effectiveSeason = await getFocusedSeasonSlug(season).catch(() => undefined);
  const seasonCtx = await loadPublicStatsContext(effectiveSeason, {
    includeRiotStats: false,
  }).catch(() => null);
  const description =
    [seasonCtx?.leagueName, seasonCtx?.seasonName].filter(Boolean).join(" ").trim() ||
    "Player scouting & statistics.";

  const ogUrl = season
    ? `/api/og/player/${encodedKey}?season=${encodeURIComponent(season)}`
    : `/stats/player/${encodedKey}/opengraph-image`;

  return {
    title,
    description,
    alternates: { canonical: `/stats/player/${encodedKey}` },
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

export default async function PublicPlayerStatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ playerKey: string }>;
  searchParams: Promise<{ season?: string }>;
}) {
  const [{ playerKey }, { season }] = await Promise.all([params, searchParams]);
  const decodedKey = decodeURIComponent(playerKey).toLowerCase();
  const [effectiveSeason, runbackPreview] = await Promise.all([
    getFocusedSeasonSlug(season),
    getActiveRunbackPreview(),
  ]);
  const rawCtx = await loadPublicStatsContext(effectiveSeason, {
    playerKeyFilter: decodedKey,
  });
  const ctx = isRunbackPreviewForSeason(runbackPreview, rawCtx.seasonSlug)
    ? { ...rawCtx, runbackEnabled: true, isRunbackLive: true }
    : rawCtx;

  return (
    <PlayerStatsContent ctx={ctx} decodedKey={decodedKey} basePath="/stats" />
  );
}
