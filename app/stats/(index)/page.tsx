import type { Metadata } from "next";
import { getOrComputeMemory } from "@/utils/serverMemoryCache";
import { StatsDashboard } from "@/components/StatsDashboard";
import {
  loadPublicSoloPrioMap,
  loadPublicStatsContext,
} from "@/utils/riotStatsServer";
import { fetchAllLeagueSeries, fetchLeagueSheetStats } from "@/utils/leagueStats";
import {
  getFocusedSeasonContext,
  getPreferredDivisionSlug,
} from "@/utils/focusedSeasonServer";
import {
  getActiveRunbackPreview,
  isRunbackPreviewForSeason,
} from "@/utils/runbackPreviewServer";
import {
  computeRoleNormalizedRatings,
  filterPlayersByStage,
} from "@/utils/riotStatsAggregation";
import { applyFrozenRatings } from "@/utils/frozenSeasonStats";
import { compactSheetSummaryForDashboard } from "@/utils/statsOverview";
import { createPublicClient } from "@/utils/supabase/server";
import { LEAGUE_ROLES } from "@/utils/roles";

export const dynamic = "force-dynamic";

const deploySha = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev";
const statsTitle = "Stats Dashboard | Rankr";
const statsOgTitle = "Stats Dashboard";
const statsDescription = "Who's topping the leaderboards this week?";
const statsOgUrl = `/stats/opengraph-image?v=${deploySha}`;

export const metadata: Metadata = {
  title: statsTitle,
  description: statsDescription,
  alternates: { canonical: "/stats" },
  openGraph: {
    type: "website",
    siteName: "Rankr",
    title: statsOgTitle,
    description: statsDescription,
    images: [
      {
        url: statsOgUrl,
        width: 1200,
        height: 630,
        alt: statsOgTitle,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: statsOgTitle,
    description: statsDescription,
    images: [statsOgUrl],
  },
};

const loadCachedPublicStatsDashboard = async (
  effectiveSeasonKey: string,
  isExplicitSeason = true
) =>
  getOrComputeMemory(
    `${effectiveSeasonKey}::${isExplicitSeason ? "1" : "0"}`,
    {
      namespace: "public-stats-dashboard",
      ttlMs: 3_600_000,
      maxEntries: 8,
      tags: ["public-stats"],
    },
    async () => {
    const ctx = await loadPublicStatsContext(effectiveSeasonKey || undefined, {
      includeRiotStats: false,
      isExplicitSeason,
    });
    const [sheetSummary, allSeries, scheduleRes] = await Promise.all([
      fetchLeagueSheetStats(ctx.players, ctx.teams, ctx.sheetConfig).catch(
        () => null
      ),
      fetchAllLeagueSeries(ctx.sheetConfig).catch(() => []),
      ctx.seasonId
        ? createPublicClient()
            .from("season_matches")
            .select(
              "id, division_id, stage, round_number, round_label, scheduled_at, team_a_id, team_b_id, status, best_of"
            )
            .eq("season_id", ctx.seasonId)
        : Promise.resolve({ data: [] }),
    ]);
    const scheduleMatches = (scheduleRes?.data ?? []) as {
      id: string;
      division_id?: string | null;
      stage: string;
      round_number: number;
      round_label?: string | null;
      scheduled_at: string | null;
      team_a_id: string | null;
      team_b_id: string | null;
      status?: string | null;
      best_of?: number | null;
    }[];

    const compactSheet = sheetSummary
      ? compactSheetSummaryForDashboard(sheetSummary, ctx.divisions, {
          manualWeekGroups: ctx.statsWeekGroups,
          scheduleMatches,
          allSeries,
        })
      : null;

    const teamNameById = new Map(ctx.teams.map((t) => [t.teamId, t.teamName]));
    const quickSearchSeries = allSeries
      .filter((s) => !s.isManualResult && !s.seriesKey.startsWith("manual:"))
      .map((s) => ({
        seriesKey: s.seriesKey,
        roundLabel: s.roundLabel,
        teamA: s.teamA,
        teamB: s.teamB,
        score: `${s.teamAWins}-${s.teamBWins}`,
      }));
    const quickSearchMatchups = scheduleMatches
      .filter((m) => m.team_a_id && m.team_b_id)
      .map((m) => ({
        matchId: m.id,
        roundLabel:
          m.stage === "playoffs"
            ? `Playoffs R${m.round_number}`
            : `Round ${m.round_number}`,
        teamAId: m.team_a_id!,
        teamAName: teamNameById.get(m.team_a_id!) ?? "Team A",
        teamBId: m.team_b_id!,
        teamBName: teamNameById.get(m.team_b_id!) ?? "Team B",
      }));

    const allProCandidatesMap = new Map<
      string,
      { playerKey: string; role: string }
    >();
    if (sheetSummary && sheetSummary.matchCount > 0) {
      const allRegularPlayers = filterPlayersByStage(
        sheetSummary.players,
        "regular"
      );
      const scopes = ["all", ...ctx.divisions.map((d) => d.id)];
      for (const scope of scopes) {
        const scoped = sheetSummary.players.filter((p) =>
          scope === "all" ? true : p.divisionId === scope
        );
        const scopedRegular = filterPlayersByStage(scoped, "regular");
        for (const stage of ["regular", "playoffs"] as const) {
          const stagePool =
            stage === "regular"
              ? scopedRegular
              : filterPlayersByStage(scoped, "playoffs");
          const rated = (
            applyFrozenRatings(
              stagePool,
              sheetSummary.frozenRatings,
              scope,
              stage,
              false
            ) ??
            (stage === "playoffs"
              ? computeRoleNormalizedRatings(stagePool, {
                  anchorPool: scopedRegular,
                  anchorMeanWeight: 0.6,
                  anchorSdWeight: 0.6,
                  isEliminationOrShortBucket: true,
                })
              : computeRoleNormalizedRatings(stagePool, {
                  anchorPool: allRegularPlayers,
                  anchorMeanWeight: 0.25,
                  anchorSdWeight: 0.35,
                  isEliminationOrShortBucket:
                    ctx.seasonStructure === "bracket_only",
                }))
          ).filter((p) => p.games > 0);
          for (const roleDef of LEAGUE_ROLES) {
            const top = rated
              .filter((p) => p.role === roleDef.key)
              .sort((a, b) => b.leagueRating - a.leagueRating)[0];
            if (top) {
              allProCandidatesMap.set(top.playerKey, {
                playerKey: top.playerKey,
                role: top.role,
              });
            }
          }
        }
      }
      const weeklyByDiv = compactSheet?.precomputed?.weeklySpotlightsByDiv;
      if (weeklyByDiv) {
        for (const buckets of Object.values(weeklyByDiv)) {
          for (const bucket of buckets) {
            for (const wp of [...bucket.allProByRole, ...bucket.top5]) {
              if (!allProCandidatesMap.has(wp.playerKey)) {
                allProCandidatesMap.set(wp.playerKey, {
                  playerKey: wp.playerKey,
                  role: wp.role,
                });
              }
            }
          }
        }
      }
    }

    const soloPrioMap =
      allProCandidatesMap.size > 0
        ? await loadPublicSoloPrioMap([...allProCandidatesMap.values()]).catch(
            () => undefined
          )
        : undefined;

    return {
      ddVersion: ctx.ddVersion,
      leagueName: ctx.leagueName,
      leagueLogoUrl: ctx.leagueLogoUrl,
      leagueThemeKey: ctx.leagueThemeKey ?? null,
      seasonName: ctx.seasonName,
      seasonId: ctx.seasonId,
      seasonSlug: ctx.seasonSlug,
      seasonThemeKey: ctx.seasonThemeKey ?? null,
      isSeasonArchived: ctx.isSeasonArchived,
      runbackEnabled: ctx.runbackEnabled,
      isRunbackLive: ctx.isRunbackLive,
      quickSearchSeries,
      quickSearchMatchups,
      allSeasons: ctx.allSeasons,
      currentEditionName: ctx.currentEditionName,
      divisions: ctx.divisions,
      players: sheetSummary ? [] : ctx.players,
      teams: sheetSummary ? [] : ctx.teams,
      soloPrioMap,
      statsNotice: ctx.statsNotice,
      divisionThemes: ctx.divisionThemes,
      seasonStructure: ctx.seasonStructure,
      regularSeasonFormat: ctx.regularSeasonFormat,
      swissConfig: ctx.swissConfig,
      fearlessDraft: ctx.fearlessDraft,
      playoffBrackets: ctx.playoffBrackets,
      statsRoundLabel: ctx.statsRoundLabel,
      enabledFeatures: ctx.enabledFeatures,
      initialSheetData: compactSheet,
    };
    }
  );

export default async function PublicStatsPage({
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
  const [seasonFocus, effectiveDivision, runbackPreview] = await Promise.all([
    getFocusedSeasonContext(params.season),
    getPreferredDivisionSlug(params.division),
    getActiveRunbackPreview(),
  ]);
  const data = await loadCachedPublicStatsDashboard(
    seasonFocus.slug ?? "",
    seasonFocus.isExplicit
  );
  const previewLive = isRunbackPreviewForSeason(
    runbackPreview,
    data.seasonSlug
  );

  return (
    <StatsDashboard
      key={data.seasonId}
      missingTable={false}
      hasRiotKey={false}
      ddVersion={data.ddVersion}
      leagueName={data.leagueName}
      leagueLogoUrl={data.leagueLogoUrl}
      leagueThemeKey={data.leagueThemeKey}
      seasonName={data.seasonName}
      seasonId={data.seasonId}
      seasonSlug={data.seasonSlug}
      seasonThemeKey={data.seasonThemeKey}
      isSeasonArchived={data.isSeasonArchived}
      runbackEnabled={data.runbackEnabled || previewLive}
      isRunbackLive={data.isRunbackLive || previewLive}
      quickSearchSeries={data.quickSearchSeries}
      quickSearchMatchups={data.quickSearchMatchups}
      allSeasons={data.allSeasons}
      currentEditionName={data.currentEditionName}
      divisions={data.divisions}
      players={data.players}
      teams={data.teams}
      soloPrioMap={data.soloPrioMap}
      isAdminView={false}
      initialStatsNotice={data.statsNotice}
      divisionThemes={data.divisionThemes}
      seasonStructure={data.seasonStructure}
      regularSeasonFormat={data.regularSeasonFormat}
      swissConfig={data.swissConfig}
      fearlessDraft={data.fearlessDraft}
      playoffBrackets={data.playoffBrackets}
      statsRoundLabel={data.statsRoundLabel}
      enabledFeatures={data.enabledFeatures}
      initialDivision={effectiveDivision}
      initialTab={initialTab}
      initialSheetData={data.initialSheetData}
    />
  );
}
