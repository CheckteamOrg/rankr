import Link from "next/link";
import { RetroWindow } from "@/components/RetroWindow";
import { TeamScoutingView } from "@/components/TeamScoutingView";
import {
  loadPublicStatsContext,
  loadTeamScoutingData,
} from "@/utils/riotStatsServer";
import { getFocusedSeasonContext } from "@/utils/focusedSeasonServer";

import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ teamId: string }>;
}): Promise<Metadata> {
  const { teamId } = await params;
  const encodedId = encodeURIComponent(decodeURIComponent(teamId));
  const title = "Team Stats | Rankr";
  const ogUrl = `/stats/team/${encodedId}/opengraph-image`;

  return {
    title,
    alternates: { canonical: `/stats/team/${encodedId}` },
    openGraph: {
      type: "website",
      siteName: "Rankr",
      title,
      images: [{ url: ogUrl, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      images: [ogUrl],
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
  const seasonFocus = await getFocusedSeasonContext(season);
  const ctx = await loadPublicStatsContext(
    seasonFocus.isExplicit ? seasonFocus.slug : undefined,
    {
      teamIdFilter: decodedId,
    }
  );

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
      basePath="/stats"
    />
  );
}
