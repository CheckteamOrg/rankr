import type { Metadata } from "next";
import { loadPublicStatsContext } from "@/utils/riotStatsServer";
import { fetchAllScdlSeries, fetchScdlSheetStats } from "@/utils/leagueStats";
import { createPublicClient } from "@/utils/supabase/server";
import { buildMatchupBreakdown } from "@/utils/matchupAnalysis";
import {
  TaleOfTheTapeView,
  type MatchupTeamOption,
} from "@/components/stats/TaleOfTheTapeView";
import { RetroWindow } from "@/components/RetroWindow";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tale of the Tape — Matchup Breakdown | Rankr",
  description:
    "Pre-game Tale of the Tape matchup breakdown with macro comparisons, role-specific lane matchups, draft intel, and Major Key Alerts.",
};

export default async function MatchupPage({
  searchParams,
}: {
  searchParams: Promise<{
    season?: string;
    teamA?: string;
    teamB?: string;
    match?: string;
    beforeSeries?: string;
  }>;
}) {
  const params = await searchParams;
  const ctx = await loadPublicStatsContext(
    params.season?.trim() || undefined,
    {
      isExplicitSeason: Boolean(params.season?.trim()),
      includeRiotStats: true,
    }
  );

  if (!ctx.seasonId || ctx.teams.length < 2) {
    return (
      <RetroWindow title="Tale of the Tape" theme="scdl">
        <div className="p-8 text-center text-xs text-[#a6a89e]">
          No active season teams found for matchup comparison.
        </div>
      </RetroWindow>
    );
  }

  let teamAId = params.teamA?.trim() || "";
  let teamBId = params.teamB?.trim() || "";
  let roundLabel: string | null = null;
  let bestOf: number | null = null;

  if (params.match?.trim()) {
    const pub = createPublicClient();
    const { data: matchRow } = await pub
      .from("season_matches")
      .select("team_a_id, team_b_id, round_label, best_of")
      .eq("id", params.match.trim())
      .maybeSingle();
    if (matchRow) {
      if (!teamAId && matchRow.team_a_id) teamAId = String(matchRow.team_a_id);
      if (!teamBId && matchRow.team_b_id) teamBId = String(matchRow.team_b_id);
      roundLabel = matchRow.round_label ? String(matchRow.round_label) : null;
      bestOf = typeof matchRow.best_of === "number" ? matchRow.best_of : null;
    }
  }

  const [sheetSummary, allSeries] = await Promise.all([
    fetchScdlSheetStats(ctx.players, ctx.teams, ctx.sheetConfig).catch(
      () => null
    ),
    fetchAllScdlSeries(ctx.sheetConfig).catch(() => []),
  ]);

  if (!teamAId) teamAId = ctx.teams[0]?.teamId ?? "";
  if (!teamBId || teamBId === teamAId) {
    const teamADiv = ctx.teams.find((t) => t.teamId === teamAId)?.divisionId;
    teamBId =
      ctx.teams.find((t) => t.teamId !== teamAId && t.divisionId === teamADiv)
        ?.teamId ??
      ctx.teams.find((t) => t.teamId !== teamAId)?.teamId ??
      "";
  }

  const teamA = ctx.teams.find((t) => t.teamId === teamAId) ?? null;
  const teamB = ctx.teams.find((t) => t.teamId === teamBId) ?? null;

  const breakdown =
    teamA && teamB && teamA.teamId !== teamB.teamId
      ? buildMatchupBreakdown({
          teamA,
          teamB,
          leagueTeams: sheetSummary?.teams ?? [],
          leaguePlayers: sheetSummary?.players ?? [],
          allSoloPlayers: ctx.players,
          allSeries,
          beforeSeriesKey: params.beforeSeries?.trim() || null,
          roundLabel,
          bestOf,
        })
      : null;

  const activeDiv =
    ctx.divisions.find((d) => d.id === (teamA?.divisionId ?? teamB?.divisionId)) ??
    ctx.divisions[0];

  const teamOptions: MatchupTeamOption[] = ctx.teams.map((t) => ({
    teamId: t.teamId,
    teamName: t.teamName,
    divisionId: t.divisionId,
    divisionName: t.divisionName,
    logoUrl: t.logoUrl,
  }));

  return (
    <TaleOfTheTapeView
      ddVersion={ctx.ddVersion}
      leagueName={ctx.leagueName}
      seasonName={ctx.seasonName}
      seasonSlug={ctx.seasonSlug}
      divisionName={activeDiv?.name ?? ""}
      divisionThemeKey={activeDiv?.theme_key ?? "baron"}
      divisionThemes={ctx.divisionThemes}
      teamOptions={teamOptions}
      breakdown={breakdown}
      selectedTeamAId={teamAId}
      selectedTeamBId={teamBId}
    />
  );
}
