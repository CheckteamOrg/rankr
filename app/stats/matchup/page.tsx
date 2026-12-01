import type { Metadata } from "next";
import { loadPublicStatsContext } from "@/utils/riotStatsServer";
import { fetchAllScdlSeries, fetchScdlSheetStats } from "@/utils/leagueStats";
import { createPublicClient } from "@/utils/supabase/server";
import {
  buildMatchupBreakdown,
  type MatchupSideMode,
} from "@/utils/matchupAnalysis";
import {
  TaleOfTheTapeView,
  type MatchupDivisionOption,
  type MatchupTeamOption,
} from "@/components/stats/TaleOfTheTapeView";
import { RetroWindow } from "@/components/RetroWindow";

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
  }>;
}): Promise<Metadata> {
  const params = await searchParams;
  const qs = new URLSearchParams();
  if (params.season?.trim()) qs.set("season", params.season.trim());
  if (params.division?.trim()) qs.set("division", params.division.trim());
  if (params.teamA?.trim()) qs.set("teamA", params.teamA.trim());
  if (params.teamB?.trim()) qs.set("teamB", params.teamB.trim());
  if (params.match?.trim()) qs.set("match", params.match.trim());
  if (params.beforeSeries?.trim()) qs.set("beforeSeries", params.beforeSeries.trim());

  const ogUrl = `/api/og/matchup${qs.toString() ? `?${qs.toString()}` : ""}`;

  let title = "Matchup Breakdown | Rankr";
  let description =
    "Tale of the Tape matchup breakdown with macro comparisons, role-specific lane matchups, draft intel, and Major Key Alerts.";

  const ctx = await loadPublicStatsContext(params.season?.trim() || undefined, {
    isExplicitSeason: Boolean(params.season?.trim()),
    includeRiotStats: false,
  }).catch(() => null);

  if (ctx?.seasonId) {
    let tAId = params.teamA?.trim() || "";
    let tBId = params.teamB?.trim() || "";
    if ((!tAId || !tBId) && params.match?.trim()) {
      const pub = createPublicClient();
      const { data: matchRow } = await pub
        .from("season_matches")
        .select("team_a_id, team_b_id")
        .eq("id", params.match.trim())
        .maybeSingle();
      if (matchRow) {
        if (!tAId && matchRow.team_a_id) tAId = String(matchRow.team_a_id);
        if (!tBId && matchRow.team_b_id) tBId = String(matchRow.team_b_id);
      }
    }
    const teamA = ctx.teams.find((t) => t.teamId === tAId);
    const teamB = ctx.teams.find((t) => t.teamId === tBId);
    if (teamA && teamB) {
      const prefix = params.beforeSeries?.trim()
        ? "Pre-Match Breakdown"
        : "Matchup Breakdown";
      title = `${teamA.teamName} vs ${teamB.teamName} — ${prefix} | Rankr`;
      description = `Tale of the Tape: ${teamA.teamName} vs ${teamB.teamName} (${ctx.seasonName} • ${teamA.divisionName})`;
    }
  }

  return {
    title,
    description,
    openGraph: {
      type: "website",
      siteName: "Rankr",
      title,
      description,
      images: [{ url: ogUrl, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogUrl],
    },
  };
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
  let sideMode: MatchupSideMode = "bo1";

  if (params.match?.trim()) {
    const pub = createPublicClient();
    const { data: matchRow } = await pub
      .from("season_matches")
      .select("team_a_id, team_b_id, game1_blue_team_id, round_label, best_of")
      .eq("id", params.match.trim())
      .maybeSingle();
    if (matchRow) {
      const mA = matchRow.team_a_id ? String(matchRow.team_a_id) : "";
      const mB = matchRow.team_b_id ? String(matchRow.team_b_id) : "";
      const g1Blue = matchRow.game1_blue_team_id
        ? String(matchRow.game1_blue_team_id)
        : null;
      if (!teamAId && !teamBId) {
        if (g1Blue && (g1Blue === mA || g1Blue === mB)) {
          teamAId = g1Blue;
          teamBId = g1Blue === mA ? mB : mA;
        } else {
          teamAId = mA;
          teamBId = mB;
        }
      } else {
        if (!teamAId && mA) teamAId = mA;
        if (!teamBId && mB) teamBId = mB;
      }
      roundLabel = matchRow.round_label ? String(matchRow.round_label) : null;
      bestOf = typeof matchRow.best_of === "number" ? matchRow.best_of : null;

      const samePair =
        (teamAId === mA && teamBId === mB) ||
        (teamAId === mB && teamBId === mA);
      if (samePair) {
        if (!g1Blue) {
          sideMode = "neutral";
        } else if ((bestOf ?? 1) > 1) {
          sideMode = "game1";
        } else {
          sideMode = "bo1";
        }
      }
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

  if (!params.match?.trim() && params.beforeSeries?.trim()) {
    const targetSeries = allSeries.find(
      (s) => s.seriesKey === params.beforeSeries!.trim()
    );
    sideMode =
      targetSeries && targetSeries.games.length > 1 ? "game1" : "bo1";
  }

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
          sideMode,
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
