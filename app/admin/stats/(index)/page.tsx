import type { Metadata } from "next";
import { AdminAccessDenied } from "@/components/AdminAccessDenied";
import { StatsDashboard } from "@/components/StatsDashboard";
import { fetchAllLeagueSeries, fetchLeagueSheetStats } from "@/utils/leagueStats";
import { loadAdminStatsContext } from "@/utils/riotStatsServer";
import { compactSheetSummaryForDashboard } from "@/utils/statsOverview";
import { createPublicClient } from "@/utils/supabase/server";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";

export const metadata: Metadata = {
  title: "Stats Management | Rankr",
};

export const dynamic = "force-dynamic";

export default async function AdminStatsPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string; division?: string; tab?: string }>;
}) {
  const params = await searchParams;
  const initialTab =
    params.tab === "players" ||
    params.tab === "teams" ||
    params.tab === "division"
      ? params.tab
      : undefined;
  const [ctx, auth] = await Promise.all([
    loadAdminStatsContext({
      seasonSlug: params.season?.trim() || undefined,
    }),
    getServerAuthContext(),
  ]);

  if (!ctx.authorized) {
    return (
      <AdminAccessDenied
        title="Stats Management — Access Denied"
        heading="Access Denied"
        message="You do not have permission to access this page."
      />
    );
  }

  const [sheetSummary, allSeries, scheduleRes] = await Promise.all([
    fetchLeagueSheetStats(ctx.players, ctx.teams, ctx.sheetConfig).catch(
      () => null
    ),
    fetchAllLeagueSeries(ctx.sheetConfig).catch(() => []),
    ctx.seasonId
      ? createPublicClient()
          .from("season_matches")
          .select("division_id, stage, round_number, round_label, scheduled_at, best_of")
          .eq("season_id", ctx.seasonId)
      : Promise.resolve({ data: [] }),
  ]);
  const scheduleMatches = (scheduleRes?.data ?? []) as {
    division_id?: string | null;
    stage: string;
    round_number: number;
    round_label?: string | null;
    scheduled_at: string | null;
    best_of?: number | null;
  }[];

  return (
    <StatsDashboard
      key={ctx.seasonId}
      isSiteAdmin={auth.isAdmin}
      missingTable={ctx.missingTable}
      hasRiotKey={ctx.hasRiotKey}
      ddVersion={ctx.ddVersion}
      leagueName={ctx.leagueName}
      leagueLogoUrl={ctx.leagueLogoUrl}
      leagueThemeKey={ctx.leagueThemeKey}
      seasonName={ctx.seasonName}
      seasonId={ctx.seasonId}
      seasonSlug={ctx.seasonSlug}
      seasonThemeKey={ctx.seasonThemeKey}
      statsProvider={ctx.sheetConfig?.provider ?? "google_sheet"}
      allSeasons={ctx.allSeasons}
      currentEditionName={ctx.currentEditionName}
      divisions={ctx.divisions}
      players={sheetSummary ? [] : ctx.players}
      teams={sheetSummary ? [] : ctx.teams}
      initialStatsNotice={ctx.statsNotice}
      divisionThemes={ctx.divisionThemes}
      seasonStructure={ctx.seasonStructure}
      regularSeasonFormat={ctx.regularSeasonFormat}
      swissConfig={ctx.swissConfig}
      fearlessDraft={ctx.fearlessDraft}
      playoffBrackets={ctx.playoffBrackets}
      statsRoundLabel={ctx.statsRoundLabel}
      enabledFeatures={ctx.enabledFeatures}
      initialDivision={params.division}
      initialTab={initialTab}
      initialSheetData={
        sheetSummary
          ? compactSheetSummaryForDashboard(sheetSummary, ctx.divisions, {
              manualWeekGroups: ctx.statsWeekGroups,
              scheduleMatches,
              allSeries,
            })
          : null
      }
    />
  );
}
