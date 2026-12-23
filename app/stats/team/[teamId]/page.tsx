import { withOgVersion } from "@/utils/ogFonts";
import Link from "next/link";
import { RetroWindow } from "@/components/RetroWindow";
import { TeamScoutingView } from "@/components/TeamScoutingView";
import {
  loadPublicStatsContext,
  loadTeamScoutingData,
} from "@/utils/riotStatsServer";
import { getFocusedSeasonContext } from "@/utils/focusedSeasonServer";
import {
  getActiveRunbackPreview,
  isRunbackPreviewForSeason,
} from "@/utils/runbackPreviewServer";
import { createPublicClient } from "@/utils/supabase/server";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ teamId: string }>;
}): Promise<Metadata> {
  const { teamId } = await params;
  const decodedId = decodeURIComponent(teamId);
  const encodedId = encodeURIComponent(decodedId);
  let teamName: string | null = null;
  let description = "Team scouting & statistics.";
  try {
    const pub = createPublicClient();
    const { data } = await pub
      .from("teams")
      .select(
        "name, seasons(name, leagues(short_name, name)), divisions(seasons(name, leagues(short_name, name)))"
      )
      .eq("id", decodedId)
      .maybeSingle();
    if (data?.name) teamName = String(data.name);
    const directSeason = data?.seasons as
      | { name?: string; leagues?: { short_name?: string | null; name?: string } | null }
      | null
      | undefined;
    const divRel = data?.divisions as
      | { seasons?: { name?: string; leagues?: { short_name?: string | null; name?: string } | null } | null }
      | null
      | undefined;
    const seasonObj = directSeason ?? divRel?.seasons;
    const seasonName = seasonObj?.name ?? "";
    const leagueLabel =
      seasonObj?.leagues?.short_name || seasonObj?.leagues?.name || "";
    const ls = [leagueLabel, seasonName].filter(Boolean).join(" ").trim();
    if (ls) description = ls;
  } catch {
    // Fallback to generic Team Stats title
  }
  const ogTitle = teamName ? `${teamName} — Team Stats` : "Team Stats";
  const title = `${ogTitle} | Rankr`;
  const ogUrl = `/stats/team/${encodedId}/opengraph-image`;

  return {
    title,
    description,
    alternates: { canonical: `/stats/team/${encodedId}` },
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

export default async function PublicTeamStatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ season?: string }>;
}) {
  const [{ teamId }, { season }] = await Promise.all([params, searchParams]);
  const decodedId = decodeURIComponent(teamId);
  const [seasonFocus, runbackPreview] = await Promise.all([
    getFocusedSeasonContext(season),
    getActiveRunbackPreview(),
  ]);
  const ctx = await loadPublicStatsContext(
    seasonFocus.isExplicit ? seasonFocus.slug : undefined,
    {
      teamIdFilter: decodedId,
    }
  );
  const previewLive = isRunbackPreviewForSeason(
    runbackPreview,
    ctx.seasonSlug
  );

  const canViewTeamScouting =
    (ctx.enabledFeatures?.playerStats ?? true) ||
    (ctx.enabledFeatures?.scouting ?? true);
  if (!canViewTeamScouting) {
    return (
      <RetroWindow title="Team Scouting" theme="scdl">
        <div className="p-8 text-center space-y-3">
          <p className="text-xs text-[#a6a89e]">
            Team Scouting isn&apos;t enabled for {ctx.leagueName} {ctx.seasonName}.
          </p>
          <Link href="/stats" className="xp-btn text-xs">
            ← Back to Stats Dashboard
          </Link>
        </div>
      </RetroWindow>
    );
  }

  const scouting = await loadTeamScoutingData(ctx, decodedId);
  if (!scouting) {
    return (
      <RetroWindow title="Team Not Found" theme="scdl">
        <div className="p-6 text-center space-y-3">
          <p className="text-xs text-[#a6a89e]">
            Team not found in active season.
          </p>
          <Link href="/stats" className="xp-btn text-xs">
            ← Back to Stats Dashboard
          </Link>
        </div>
      </RetroWindow>
    );
  }

  return (
    <TeamScoutingView
      ddVersion={ctx.ddVersion}
      leagueName={ctx.leagueName}
      seasonName={ctx.seasonName}
      seasonSlug={ctx.seasonSlug}
      divisionThemeKey={scouting.divisionThemeKey}
      divisionThemes={ctx.divisionThemes}
      team={scouting.team}
      leagueTeam={scouting.leagueTeam}
      seriesHistory={scouting.seriesHistory}
      teamLogoMap={scouting.teamLogoMap}
      roleRankByPlayerKey={scouting.roleRankByPlayerKey}
      soloChampsByPlayerKey={scouting.soloChampsByPlayerKey}
      statsStageBucket={scouting.statsStageBucket}
      basePath="/stats"
      isRunbackLive={
        (ctx.enabledFeatures?.playerStats ?? true) &&
        (Boolean(ctx.isRunbackLive) || previewLive)
      }
      fearlessDraft={Boolean(ctx.fearlessDraft)}
      teamRecordBadges={scouting.teamRecordBadges}
    />
  );
}
