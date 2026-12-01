import type { Metadata } from "next";
import { loadPublicStatsContext } from "@/utils/riotStatsServer";
import { fetchAllScdlSeries, fetchScdlSheetStats } from "@/utils/leagueStats";
import { createPublicClient } from "@/utils/supabase/server";
import { buildMatchupBreakdown } from "@/utils/matchupAnalysis";
import {
  TaleOfTheTapeView,
  type MatchupDivisionOption,
  type MatchupTeamOption,
} from "@/components/stats/TaleOfTheTapeView";
import { RetroWindow } from "@/components/RetroWindow";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Matchup Breakdown | Rankr",
  description:
    "Pre-game Tale of the Tape matchup breakdown with macro comparisons, role-specific lane matchups, draft intel, and Major Key Alerts.",
};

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
  }>;
}) {
  const params = await searchParams;
  const requestedSeason = params.season?.trim() || undefined;

  // Lightweight first pass (no riot_player_stats) to resolve division & the 2 target teams
  const baseCtx = await loadPublicStatsContext(requestedSeason, {
    isExplicitSeason: Boolean(requestedSeason),
    includeRiotStats: false,
  });

  if (!baseCtx.seasonId || baseCtx.teams.length < 2) {
    return (
      <RetroWindow title="Matchup Breakdown" theme="scdl">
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

  const requestedDivParam = params.division?.trim().toLowerCase() || "";
  const explicitDiv = requestedDivParam
    ? baseCtx.divisions.find(
        (d) =>
          d.id.toLowerCase() === requestedDivParam ||
          d.slug.toLowerCase() === requestedDivParam
      ) ?? null
    : null;

  const matchedTeamA = baseCtx.teams.find((t) => t.teamId === teamAId) ?? null;
  const activeDiv =
    explicitDiv ??
    (matchedTeamA
      ? baseCtx.divisions.find((d) => d.id === matchedTeamA.divisionId) ?? null
      : null) ??
    baseCtx.divisions[0] ??
    null;

  const divTeams = activeDiv
    ? baseCtx.teams.filter((t) => t.divisionId === activeDiv.id)
    : baseCtx.teams;

  // Enforce both teams belong to the same active division
  if (!teamAId || !divTeams.some((t) => t.teamId === teamAId)) {
    teamAId = divTeams[0]?.teamId ?? "";
  }
  if (
    !teamBId ||
    teamBId === teamAId ||
    !divTeams.some((t) => t.teamId === teamBId)
  ) {
    teamBId = divTeams.find((t) => t.teamId !== teamAId)?.teamId ?? "";
  }

  const scopedTeamIds = [teamAId, teamBId].filter(Boolean);
  const ctx = await loadPublicStatsContext(requestedSeason, {
    isExplicitSeason: Boolean(requestedSeason),
    includeRiotStats: scopedTeamIds.length > 0,
    teamIdsFilter: scopedTeamIds,
  });

  const [sheetSummary, allSeries] = await Promise.all([
    fetchScdlSheetStats(ctx.players, ctx.teams, ctx.sheetConfig).catch(
      () => null
    ),
    fetchAllScdlSeries(ctx.sheetConfig).catch(() => []),
  ]);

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

  const divisionOptions: MatchupDivisionOption[] = ctx.divisions.map((d) => ({
    id: d.id,
    name: d.name,
    slug: d.slug,
  }));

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
      divisionOptions={divisionOptions}
      selectedDivisionId={activeDiv?.id ?? ""}
      teamOptions={teamOptions}
      breakdown={breakdown}
      selectedTeamAId={teamAId}
      selectedTeamBId={teamBId}
    />
  );
}
