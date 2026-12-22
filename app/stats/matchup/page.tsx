import type { Metadata } from "next";
import { TaleOfTheTapeView } from "@/components/stats/TaleOfTheTapeView";
import { RetroWindow } from "@/components/RetroWindow";
import {
  buildMatchupPageMetadata,
  loadMatchupPageData,
} from "@/utils/matchupPageLoader";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{
    season?: string;
    division?: string;
    teamA?: string;
    teamB?: string;
    match?: string;
    beforeSeries?: string;
    swap?: string;
  }>;
}): Promise<Metadata> {
  const params = await searchParams;
  return buildMatchupPageMetadata({
    season: params.season,
    division: params.division,
    teamA: params.teamA,
    teamB: params.teamB,
    matchId: params.match,
    beforeSeries: params.beforeSeries,
    swap: params.swap === "1",
  });
}

export default async function MatchupPage({
  searchParams,
}: {
  searchParams: Promise<{
    season?: string;
    division?: string;
    teamA?: string;
    teamB?: string;
    match?: string;
    beforeSeries?: string;
    swap?: string;
  }>;
}) {
  const params = await searchParams;
  const data = await loadMatchupPageData({
    season: params.season,
    division: params.division,
    teamA: params.teamA,
    teamB: params.teamB,
    matchId: params.match,
    beforeSeries: params.beforeSeries,
    swap: params.swap === "1",
  });

  if (data.empty) {
    return (
      <RetroWindow title="Matchup Breakdown" theme="scdl">
        <div className="p-8 text-center text-xs text-[#a6a89e]">
          {data.disabledReason === "not_enabled"
            ? `Matchup Breakdowns aren't enabled for ${data.leagueName} ${data.seasonName}.`
            : "No active season teams found for matchup comparison."}
        </div>
      </RetroWindow>
    );
  }

  return (
    <TaleOfTheTapeView
      ddVersion={data.ddVersion}
      leagueName={data.leagueName}
      seasonName={data.seasonName}
      seasonSlug={data.seasonSlug}
      divisionName={data.divisionName}
      divisionThemeKey={data.divisionThemeKey}
      divisionThemes={data.divisionThemes}
      divisionOptions={data.divisionOptions}
      selectedDivisionId={data.selectedDivisionId}
      teamOptions={data.teamOptions}
      breakdown={data.breakdown}
      breakdownRegular={data.breakdownRegular}
      breakdownPlayoffs={data.breakdownPlayoffs}
      selectedTeamAId={data.selectedTeamAId}
      selectedTeamBId={data.selectedTeamBId}
      scheduledMatchId={data.scheduledMatchId}
      isSwapped={data.isSwapped}
      fearlessDraft={data.fearlessDraft}
      upcomingScheduledMatch={data.upcomingScheduledMatch}
    />
  );
}
