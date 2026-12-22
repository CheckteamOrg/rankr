import type { Metadata } from "next";
import { RetroWindow } from "@/components/RetroWindow";
import { TaleOfTheTapeView } from "@/components/stats/TaleOfTheTapeView";
import {
  buildMatchupPageMetadata,
  loadMatchupPageData,
} from "@/utils/matchupPageLoader";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<{ swap?: string }>;
}): Promise<Metadata> {
  const [{ matchId }, sp] = await Promise.all([params, searchParams]);
  return buildMatchupPageMetadata({
    matchId: decodeURIComponent(matchId),
    swap: sp.swap === "1",
  });
}

export default async function ScheduledMatchupPage({
  params,
  searchParams,
}: {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<{ swap?: string }>;
}) {
  const [{ matchId }, sp] = await Promise.all([params, searchParams]);
  const data = await loadMatchupPageData({
    matchId: decodeURIComponent(matchId),
    swap: sp.swap === "1",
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
