import { cache } from "react";
import { getOrComputeMemory } from "@/utils/serverMemoryCache";
import { createPublicClient } from "@/utils/supabase/server";
import type { ContentCardData } from "@/components/ContentCard";
import {
  compactRankingCardRow,
  RECENT_BLOG_SELECT,
  RECENT_CONTENT_PAGE_SIZE,
  RECENT_CONTENT_SELECT,
} from "@/utils/recentContentQuery";
import type { BlogCardData } from "@/components/BlogCard";
import type { ContentItem } from "@/components/ContentListGrid";
import {
  computeAverageTeamRankings,
  type ConsensusRankingInput,
} from "@/utils/averageRankings";
import { attachPublicProfiles } from "@/utils/publicProfiles";
import { loadPublicStatsContext } from "@/utils/riotStatsServer";
import {
  computeRoleNormalizedRatings,
  filterPlayersByStage,
} from "@/utils/riotStatsAggregation";
import { applyFrozenRatings } from "@/utils/frozenSeasonStats";
import {
  fetchAllLeagueSeries,
  fetchLeagueSheetStats,
} from "@/utils/leagueStats";
import {
  resolveEffectiveLogo,
  resolveEffectiveTheme,
} from "@/utils/themes";
import {
  hasScoutingAccess,
  hasStatsPageAccess,
  resolveSeasonFeatures,
} from "@/utils/seasonFeatures";

export interface HomeSeasonSummary {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  isArchived: boolean;
  runbackEnabled: boolean;
  hasContent: boolean;
  hasSchedules: boolean;
  hasStats: boolean;
  leagueName: string;
  leagueShortName: string;
  leagueLogoUrl: string | null;
  seasonThemeKey?: string | null;
  leagueThemeKey?: string | null;
  teamCount?: number;
  playerCount: number;
  divisions: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    themeKey: string | null;
    primaryColor: string;
    accentTextColor: string;
    teamCount: number;
  }[];
}

export interface HomeStandingRow {
  teamId: string;
  teamName: string;
  logoUrl: string | null;
  seed: number | null;
  seriesWins: number;
  seriesLosses: number;
  gamesWins: number;
  gamesLosses: number;
  swissStatus?: "qualified" | "eliminated" | "active";
}

export interface HomeDivisionStandings {
  divisionId: string;
  divisionName: string;
  divisionSlug: string;
  logoUrl: string | null;
  primaryColor: string;
  accentTextColor: string;
  teams: HomeStandingRow[];
}

export interface HomeTopPerformer {
  playerKey: string;
  displayName: string;
  role: string;
  teamName: string;
  teamLogoUrl: string | null;
  rating: number;
  games: number;
  kda: number;
  dpm: number;
}

export interface HomeDivisionTopPerformers {
  divisionId: string;
  divisionName: string;
  divisionSlug: string;
  logoUrl: string | null;
  primaryColor: string;
  accentTextColor: string;
  players: HomeTopPerformer[];
}

export interface HomeRecentMatch {
  seriesKey: string;
  roundLabel: string;
  teamA: string;
  teamALogoUrl: string | null;
  teamAWins: number;
  teamB: string;
  teamBLogoUrl: string | null;
  teamBWins: number;
  divisionName: string | null;
  divisionColor: string;
  divisionTextColor: string;
}

export interface HomeConsensusSnapshot {
  seasonSlug: string;
  seasonName: string;
  canScout?: boolean;
  divisionName: string;
  divisionSlug: string;
  divisionLogoUrl: string | null;
  primaryColor: string;
  editionName: string;
  submissionCount: number;
  topTeams: {
    rank: number;
    teamName: string;
    teamId: string | null;
    teamLogoUrl: string | null;
    averageRank: number;
  }[];
}

export interface HomeData {
  allSeasons: HomeSeasonSummary[];
  liveSeasons: HomeSeasonSummary[];
  archivedSeasons: HomeSeasonSummary[];
  focusedSeason: HomeSeasonSummary | null;
  recentContent: ContentItem[];
  recentSeasonIds: string[];
  statsSeasonLabel: string | null;
  statsStageLabel?: string | null;
  statsIsSwiss?: boolean;
  statsCanScout?: boolean;
  divisionStandings: HomeDivisionStandings[];
  divisionTopPerformers: HomeDivisionTopPerformers[];
  topPerformers: HomeTopPerformer[];
  recentMatches: HomeRecentMatch[];
  consensusSnapshots: HomeConsensusSnapshot[];
}

function unwrap<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? val[0] ?? null : val;
}

const loadCachedHomeStatsBlock = async (statsSeasonSlug: string | undefined) =>
  getOrComputeMemory(
    statsSeasonSlug ?? "",
    {
      namespace: "home-stats-block",
      ttlMs: 3_600_000,
      maxEntries: 8,
      tags: ["public-stats", "home-stats"],
    },
    async () => {
    const statsCtx = await loadPublicStatsContext(statsSeasonSlug, {
      includeRiotStats: false,
    }).catch(() => null);

    let divisionStandings: HomeDivisionStandings[] = [];
    let divisionTopPerformers: HomeDivisionTopPerformers[] = [];
    let topPerformers: HomeTopPerformer[] = [];
    let recentMatches: HomeRecentMatch[] = [];
    let statsStageLabel = "Regular Season";
    let statsIsSwiss = false;

    if (statsCtx && statsCtx.teams.length > 0) {
      const [sheetSummary, allSeries] = await Promise.all([
        fetchLeagueSheetStats(
          statsCtx.players,
          statsCtx.teams,
          statsCtx.sheetConfig
        ).catch(() => null),
        fetchAllLeagueSeries(statsCtx.sheetConfig).catch(() => []),
      ]);

      const activeTeams = sheetSummary?.teams ?? statsCtx.teams;
      const rawPlayers = sheetSummary?.players ?? statsCtx.players;
      const regularOnly = filterPlayersByStage(rawPlayers, "regular");
      const hasRegularPlayers = regularOnly.some((p) => p.games > 0);
      const stagePlayers = hasRegularPlayers ? regularOnly : rawPlayers;
      const isEliminationOrShort =
        statsCtx.seasonStructure === "bracket_only" ||
        (statsCtx.regularSeasonFormat === "swiss" &&
          Boolean(
            (statsCtx.swissConfig?.winsToQualify ?? 0) > 0 ||
              (statsCtx.swissConfig?.lossesToEliminate ?? 0) > 0
          ));
      statsIsSwiss = statsCtx.regularSeasonFormat === "swiss";
      statsStageLabel =
        statsCtx.seasonStructure === "bracket_only" || !hasRegularPlayers
          ? "Playoffs"
          : statsIsSwiss
          ? "Swiss Stage"
          : "Regular Season";

      const ratedPlayers =
        applyFrozenRatings(
          stagePlayers,
          sheetSummary?.frozenRatings,
          "all",
          "regular",
          false
        ) ??
        computeRoleNormalizedRatings(stagePlayers, {
          anchorPool: stagePlayers,
          anchorMeanWeight: 0.25,
          anchorSdWeight: 0.35,
          isEliminationOrShortBucket: isEliminationOrShort,
        });

      const teamLogoByName = new Map(
        activeTeams.map((t) => [t.teamName.toLowerCase(), t.logoUrl])
      );
      const teamDivByName = new Map(
        activeTeams.map((t) => [t.teamName.toLowerCase(), t.divisionId])
      );

      const statsFeatures = statsCtx.enabledFeatures;
      const allowStandings = statsFeatures ? statsFeatures.standings : true;
      const allowPlayerStats = statsFeatures ? statsFeatures.playerStats : true;

      if (allowStandings || allowPlayerStats) {
        const isDivisionless = statsCtx.divisions.length === 0;
        if (isDivisionless) {
          const effTheme = resolveEffectiveTheme({
            seasonThemeKey: statsCtx.seasonThemeKey,
            leagueThemeKey: statsCtx.leagueThemeKey,
            themes: statsCtx.divisionThemes,
          });
          const seasonStandingsTeams = [...activeTeams]
            .sort((a, b) => {
              const sa = a.seed ?? 999;
              const sb = b.seed ?? 999;
              if (sa !== sb) return sa - sb;
              return (b.seriesWins ?? b.wins) - (a.seriesWins ?? a.wins);
            })
            .slice(0, 4)
            .map((t) => ({
              teamId: t.teamId,
              teamName: t.teamName,
              logoUrl: t.logoUrl,
              seed: t.seed ?? null,
              seriesWins: t.seriesWins ?? t.wins,
              seriesLosses: t.seriesLosses ?? Math.max(0, t.games - t.wins),
              gamesWins: t.wins,
              gamesLosses: Math.max(0, t.games - t.wins),
              swissStatus: t.swissStatus,
            }));
          if (
            seasonStandingsTeams.some(
              (t) =>
                t.gamesWins > 0 ||
                t.gamesLosses > 0 ||
                t.seriesWins > 0 ||
                t.seriesLosses > 0
            )
          ) {
            divisionStandings = [
              {
                divisionId: "",
                divisionName: statsCtx.seasonName,
                divisionSlug: "",
                logoUrl: resolveEffectiveLogo({
                  leagueLogoUrl: statsCtx.leagueLogoUrl,
                  theme: effTheme,
                  isDivisionless: true,
                }),
                primaryColor: effTheme.primary_color,
                accentTextColor: effTheme.accent_text_color,
                teams: seasonStandingsTeams,
              },
            ];
          }
        } else {
          divisionStandings = statsCtx.divisions
            .map((d) => {
              const divTheme = resolveEffectiveTheme({
                divisionThemeKey: d.theme_key,
                seasonThemeKey: statsCtx.seasonThemeKey,
                leagueThemeKey: statsCtx.leagueThemeKey,
                themes: statsCtx.divisionThemes,
              });
              const divTeams = activeTeams
                .filter((t) => t.divisionId === d.id)
                .sort((a, b) => {
                  const sa = a.seed ?? 999;
                  const sb = b.seed ?? 999;
                  if (sa !== sb) return sa - sb;
                  return (b.seriesWins ?? b.wins) - (a.seriesWins ?? a.wins);
                })
                .slice(0, 4)
                .map((t) => ({
                  teamId: t.teamId,
                  teamName: t.teamName,
                  logoUrl: t.logoUrl,
                  seed: t.seed ?? null,
                  seriesWins: t.seriesWins ?? t.wins,
                  seriesLosses: t.seriesLosses ?? Math.max(0, t.games - t.wins),
                  gamesWins: t.wins,
                  gamesLosses: Math.max(0, t.games - t.wins),
                  swissStatus: t.swissStatus,
                }));

              return {
                divisionId: d.id,
                divisionName: d.name,
                divisionSlug: d.slug,
                logoUrl: resolveEffectiveLogo({
                  divisionLogoUrl: d.logo_url,
                  divisionThemeKey: d.theme_key,
                  leagueLogoUrl: statsCtx.leagueLogoUrl,
                  theme: divTheme,
                }),
                primaryColor: divTheme.primary_color,
                accentTextColor: divTheme.accent_text_color,
                teams: divTeams,
              };
            })
            .filter((d) =>
              d.teams.some(
                (t) =>
                  t.gamesWins > 0 ||
                  t.gamesLosses > 0 ||
                  t.seriesWins > 0 ||
                  t.seriesLosses > 0
              )
            );
        }
      }

      if (allowPlayerStats) {
        const isDivisionless = statsCtx.divisions.length === 0;
        if (isDivisionless) {
          const effTheme = resolveEffectiveTheme({
            seasonThemeKey: statsCtx.seasonThemeKey,
            leagueThemeKey: statsCtx.leagueThemeKey,
            themes: statsCtx.divisionThemes,
          });
          const topAllPlayers = ratedPlayers
            .filter((p) => p.games > 0)
            .sort((a, b) => (b.leagueRating ?? 0) - (a.leagueRating ?? 0))
            .slice(0, 5)
            .map((p) => ({
              playerKey: p.playerKey,
              displayName: p.displayName,
              role: p.role,
              teamName: p.teamName,
              teamLogoUrl: p.teamLogoUrl,
              rating: p.leagueRating ?? 0,
              games: p.games,
              kda: p.kda,
              dpm: p.dpm,
            }));
          if (topAllPlayers.length > 0) {
            divisionTopPerformers = [
              {
                divisionId: "",
                divisionName: statsCtx.seasonName,
                divisionSlug: "",
                logoUrl: resolveEffectiveLogo({
                  leagueLogoUrl: statsCtx.leagueLogoUrl,
                  theme: effTheme,
                  isDivisionless: true,
                }),
                primaryColor: effTheme.primary_color,
                accentTextColor: effTheme.accent_text_color,
                players: topAllPlayers,
              },
            ];
          }
        } else {
          divisionTopPerformers = statsCtx.divisions
            .map((d) => {
              const divTheme = resolveEffectiveTheme({
                divisionThemeKey: d.theme_key,
                seasonThemeKey: statsCtx.seasonThemeKey,
                leagueThemeKey: statsCtx.leagueThemeKey,
                themes: statsCtx.divisionThemes,
              });
              const divPool = stagePlayers.filter((p) => p.divisionId === d.id);
              const divRated =
                applyFrozenRatings(
                  divPool,
                  sheetSummary?.frozenRatings,
                  d.id,
                  "regular",
                  false
                ) ??
                computeRoleNormalizedRatings(divPool, {
                  anchorPool: stagePlayers,
                  anchorMeanWeight: 0.25,
                  anchorSdWeight: 0.35,
                  isEliminationOrShortBucket: isEliminationOrShort,
                });
              const topDivPlayers = divRated
                .filter((p) => p.games > 0)
                .sort((a, b) => (b.leagueRating ?? 0) - (a.leagueRating ?? 0))
                .slice(0, 5)
                .map((p) => ({
                  playerKey: p.playerKey,
                  displayName: p.displayName,
                  role: p.role,
                  teamName: p.teamName,
                  teamLogoUrl: p.teamLogoUrl,
                  rating: p.leagueRating ?? 0,
                  games: p.games,
                  kda: p.kda,
                  dpm: p.dpm,
                }));

              return {
                divisionId: d.id,
                divisionName: d.name,
                divisionSlug: d.slug,
                logoUrl: resolveEffectiveLogo({
                  divisionLogoUrl: d.logo_url,
                  divisionThemeKey: d.theme_key,
                  leagueLogoUrl: statsCtx.leagueLogoUrl,
                  theme: divTheme,
                }),
                primaryColor: divTheme.primary_color,
                accentTextColor: divTheme.accent_text_color,
                players: topDivPlayers,
              };
            })
            .filter((d) => d.players.length > 0);
        }

        topPerformers = ratedPlayers
          .filter((p) => p.games > 0)
          .sort((a, b) => (b.leagueRating ?? 0) - (a.leagueRating ?? 0))
          .slice(0, 5)
          .map((p) => ({
            playerKey: p.playerKey,
            displayName: p.displayName,
            role: p.role,
            teamName: p.teamName,
            teamLogoUrl: p.teamLogoUrl,
            rating: p.leagueRating ?? 0,
            games: p.games,
            kda: p.kda,
            dpm: p.dpm,
          }));
      }

      if (allowStandings || allowPlayerStats) {
        recentMatches = [...allSeries]
          .reverse()
          .slice(0, 4)
          .map((s) => {
            const divAId = teamDivByName.get(s.teamA.toLowerCase()) ?? null;
            const divBId = teamDivByName.get(s.teamB.toLowerCase()) ?? null;
            const isCrossDiv = Boolean(divAId && divBId && divAId !== divBId);
            const divId = isCrossDiv ? null : divAId ?? divBId;
            const div = divId
              ? statsCtx.divisions.find((d) => d.id === divId)
              : null;
            const theme = resolveEffectiveTheme({
              divisionThemeKey: isCrossDiv ? null : div?.theme_key,
              seasonThemeKey: statsCtx.seasonThemeKey,
              leagueThemeKey: statsCtx.leagueThemeKey,
              themes: statsCtx.divisionThemes,
            });
            return {
              seriesKey: s.seriesKey,
              roundLabel: s.roundLabel,
              teamA: s.teamA,
              teamALogoUrl: teamLogoByName.get(s.teamA.toLowerCase()) ?? null,
              teamAWins: s.teamAWins,
              teamB: s.teamB,
              teamBLogoUrl: teamLogoByName.get(s.teamB.toLowerCase()) ?? null,
              teamBWins: s.teamBWins,
              divisionName: isCrossDiv ? "Cross-Division" : div?.name ?? null,
              divisionColor: isCrossDiv ? "#c89b3c" : theme.primary_color,
              divisionTextColor: isCrossDiv ? "#f0c020" : theme.accent_text_color,
            };
          });
      }
    }

    return {
      divisionStandings,
      divisionTopPerformers,
      topPerformers,
      recentMatches,
      statsStageLabel,
      statsIsSwiss,
    };
    }
  );

const fetchHomeDataStable = async (
  focusedSlugKey: string,
  isExplicitFocus = true
): Promise<HomeData> =>
  getOrComputeMemory(
    `${focusedSlugKey}::${isExplicitFocus ? "1" : "0"}`,
    {
      namespace: "home-data",
      ttlMs: 1_800_000,
      maxEntries: 12,
      tags: ["home-stats", "public-stats"],
    },
    async () => {
    const focusedSeasonSlug = focusedSlugKey || undefined;
    const supabase = createPublicClient();

  const [
    { data: seasonsRaw },
    { data: divisionsRaw },
    { data: divisionThemesRaw },
    { data: activeTeamsRaw },
    { data: seasonPlayersRaw },
    { data: editionsRaw },
  ] = await Promise.all([
    supabase
      .from("seasons")
      .select("id, name, slug, theme_key, is_active, is_archived, runback_enabled, stats_sheet_id, enabled_features, created_at, leagues ( * )")
      .order("is_active", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("divisions")
      .select("id, season_id, name, slug, logo_url, theme_key")
      .order("name"),
    supabase.from("division_themes").select("*").order("name"),
    supabase.from("teams").select("id, season_id, division_id").eq("is_active", true),
    supabase
      .from("season_players")
      .select("id, season_id")
      .eq("is_active", true),
    supabase
      .from("editions")
      .select(
        "id, season_id, name, slug, is_open, is_archived, sort_order, created_at"
      )
      .order("sort_order", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);

  const allSeasons: HomeSeasonSummary[] = (seasonsRaw ?? [])
    .filter(
      (s) =>
        Boolean(s.is_active) ||
        Boolean((s as { is_archived?: boolean | null }).is_archived)
    )
    .map((s) => {
    const league = unwrap(
      s.leagues as unknown as
        | { name?: string; short_name?: string; logo_url?: string | null; theme_key?: string | null }
        | { name?: string; short_name?: string; logo_url?: string | null; theme_key?: string | null }[]
        | null
    );
    const seasonThemeKey =
      (s as { theme_key?: string | null }).theme_key ?? null;
    const leagueThemeKey = league?.theme_key ?? null;
    const seasonDivs = (divisionsRaw ?? [])
      .filter((d) => d.season_id === s.id)
      .map((d) => {
        const theme = resolveEffectiveTheme({
          divisionThemeKey: d.theme_key,
          seasonThemeKey,
          leagueThemeKey,
          themes: divisionThemesRaw,
        });
        const teamCount = (activeTeamsRaw ?? []).filter(
          (t) => t.division_id === d.id
        ).length;
        return {
          id: d.id,
          name: d.name,
          slug: d.slug,
          logoUrl: resolveEffectiveLogo({
            divisionLogoUrl: d.logo_url,
            divisionThemeKey: d.theme_key,
            leagueLogoUrl: league?.logo_url,
            theme,
          }),
          themeKey: d.theme_key ?? null,
          primaryColor: theme.primary_color,
          accentTextColor: theme.accent_text_color,
          teamCount,
        };
      });
    const seasonTeamCount = (activeTeamsRaw ?? []).filter(
      (t) => t.season_id === s.id
    ).length;
    const playerCount = (seasonPlayersRaw ?? []).filter(
      (p) => p.season_id === s.id
    ).length;

    const features = resolveSeasonFeatures(s);

    return {
      id: s.id,
      name: s.name,
      slug: s.slug,
      isActive: Boolean(s.is_active),
      isArchived: Boolean((s as { is_archived?: boolean }).is_archived),
      runbackEnabled:
        Boolean((s as { runback_enabled?: boolean | null }).runback_enabled) &&
        features.playerStats,
      hasContent: features.content,
      hasSchedules: features.schedules,
      hasStats: hasStatsPageAccess(s),
      leagueName: league?.name ?? "League",
      leagueShortName: league?.short_name ?? league?.name ?? "League",
      leagueLogoUrl: league?.logo_url ?? null,
      seasonThemeKey,
      leagueThemeKey,
      teamCount: seasonTeamCount,
      playerCount,
      divisions: seasonDivs,
    };
  });

  const liveSeasons = allSeasons.filter((s) => s.isActive && !s.isArchived);
  const archivedSeasons = allSeasons.filter((s) => s.isArchived);

  const isExplicitUnfocus = focusedSeasonSlug === "__all__";
  const autoFocusSeasonRaw =
    !focusedSeasonSlug && liveSeasons.length > 1
      ? (seasonsRaw ?? []).find(
          (sr) =>
            sr.is_active &&
            !Boolean((sr as { is_archived?: boolean | null }).is_archived) &&
            Boolean((sr as { stats_sheet_id?: string | null }).stats_sheet_id)
        )
      : null;

  const focusedSeason = isExplicitUnfocus
    ? null
    : focusedSeasonSlug
    ? (isExplicitFocus ? allSeasons : liveSeasons).find(
        (s) => s.slug === focusedSeasonSlug
      ) ?? null
    : liveSeasons.length === 1
    ? liveSeasons[0]
    : autoFocusSeasonRaw
    ? allSeasons.find((s) => s.id === autoFocusSeasonRaw.id) ?? null
    : null;

  const targetSeasons = focusedSeason
    ? [focusedSeason]
    : liveSeasons.length > 0
    ? liveSeasons
    : allSeasons.slice(0, 1);
  const targetSeasonIds = targetSeasons.map((s) => s.id);

  // Query recent published ballots scoped to targetSeasons
  let ballotsQuery = supabase
    .from("rankings")
    .select(RECENT_CONTENT_SELECT)
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(RECENT_CONTENT_PAGE_SIZE);

  if (targetSeasonIds.length > 0) {
    ballotsQuery = ballotsQuery.in("season_id", targetSeasonIds);
  }

  let blogsQuery = supabase
    .from("blogs")
    .select(RECENT_BLOG_SELECT)
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(RECENT_CONTENT_PAGE_SIZE);

  if (targetSeasonIds.length > 0) {
    blogsQuery = blogsQuery.or(
      `season_id.in.(${targetSeasonIds.join(",")}),season_id.is.null`
    );
  }

  const contentSeasonIdSet = new Set(
    (seasonsRaw ?? [])
      .filter((sr) => resolveSeasonFeatures(sr).content)
      .map((sr) => String(sr.id))
  );
  const contentTargetSeasonIds = targetSeasonIds.filter((id) =>
    contentSeasonIdSet.has(id)
  );

  // Fetch all published team rankings for targetSeasons in ONE single query
  let consensusRankingsQuery = supabase
    .from("rankings")
    .select(
      `
      id,
      season_id,
      division_id,
      edition_id,
      ranking_entries (
        rank,
        team_id,
        team_name_snapshot,
        teams ( id, name, logo_url )
      )
    `
    )
    .eq("status", "published")
    .eq("ranking_type", "team")
    .order("published_at", { ascending: false });

  if (contentTargetSeasonIds.length > 0) {
    consensusRankingsQuery = consensusRankingsQuery.in(
      "season_id",
      contentTargetSeasonIds
    );
  } else if (targetSeasonIds.length > 0) {
    // Focused season has content disabled — return empty consensus set cleanly
    consensusRankingsQuery = consensusRankingsQuery.eq("season_id", "00000000-0000-0000-0000-000000000000");
  }

  const statsEligibleSeasonIdSet = new Set(
    (seasonsRaw ?? [])
      .filter((sr) => hasStatsPageAccess(sr))
      .map((sr) => String(sr.id))
  );
  const rawStatsCandidates = (
    focusedSeason
      ? [focusedSeason]
      : liveSeasons.length > 0
      ? liveSeasons
      : allSeasons.slice(0, 2)
  ).filter((s) => statsEligibleSeasonIdSet.has(s.id));

  const sheetSeasonIdSet = new Set(
    (seasonsRaw ?? [])
      .filter((sr) => Boolean((sr as { stats_sheet_id?: string | null }).stats_sheet_id))
      .map((sr) => String(sr.id))
  );
  const statsCandidates = [...rawStatsCandidates].sort((a, b) => {
    const aHas = sheetSeasonIdSet.has(a.id) ? 1 : 0;
    const bHas = sheetSeasonIdSet.has(b.id) ? 1 : 0;
    return bHas - aHas;
  });

  const loadFirstPopulatedStats = async () => {
    let firstEntry: {
      season: (typeof statsCandidates)[number];
      stats: Awaited<ReturnType<typeof loadCachedHomeStatsBlock>>;
    } | null = null;
    for (const s of statsCandidates) {
      const stats = await loadCachedHomeStatsBlock(s.slug);
      const entry = { season: s, stats };
      if (!firstEntry) firstEntry = entry;
      if (
        stats.divisionTopPerformers.length > 0 ||
        stats.divisionStandings.length > 0 ||
        stats.recentMatches.length > 0
      ) {
        return entry;
      }
    }
    return firstEntry;
  };

  const [
    { data: recentBallotsRaw },
    { data: recentBlogsRaw },
    { data: consensusRankingsRaw },
    pickedStats,
  ] = await Promise.all([
    ballotsQuery,
    blogsQuery,
    consensusRankingsQuery,
    loadFirstPopulatedStats(),
  ]);

  const divisionStandings = pickedStats?.stats.divisionStandings ?? [];
  const divisionTopPerformers = pickedStats?.stats.divisionTopPerformers ?? [];
  const topPerformers = pickedStats?.stats.topPerformers ?? [];
  const recentMatches = pickedStats?.stats.recentMatches ?? [];
  const statsSeasonLabel = pickedStats
    ? `${
        pickedStats.season.leagueShortName || pickedStats.season.leagueName
      } — ${pickedStats.season.name}`
    : null;

  type ConsensusRowWithScope = ConsensusRankingInput & {
    season_id: string | null;
    division_id: string | null;
    edition_id: string | null;
  };
  const allConsensusRankings = (consensusRankingsRaw ?? []).map((r) => ({
    ...(r as unknown as Omit<ConsensusRowWithScope, "profiles">),
    profiles: null,
  })) as ConsensusRowWithScope[];

  const consensusSnapshots: HomeConsensusSnapshot[] = [];
  for (const s of targetSeasons) {
    const seasonEditionsDesc = (editionsRaw ?? []).filter(
      (ed) => ed.season_id === s.id
    );
    const latestOpenEdition =
      seasonEditionsDesc.find((ed) => ed.is_open && !ed.is_archived) ?? null;

    const snapshotScopes =
      s.divisions.length > 0
        ? s.divisions.map((d) => ({
            divId: d.id as string | null,
            name: d.name,
            slug: d.slug,
            logoUrl: d.logoUrl,
            primaryColor: d.primaryColor,
          }))
        : (() => {
            const effTheme = resolveEffectiveTheme({
              seasonThemeKey: s.seasonThemeKey,
              leagueThemeKey: s.leagueThemeKey,
              themes: divisionThemesRaw,
            });
            return [
              {
                divId: null as string | null,
                name: `${s.leagueShortName || s.leagueName} ${s.name}`.trim(),
                slug: "",
                logoUrl: resolveEffectiveLogo({
                  leagueLogoUrl: s.leagueLogoUrl,
                  theme: effTheme,
                  isDivisionless: true,
                }),
                primaryColor: effTheme.primary_color,
              },
            ];
          })();

    for (const d of snapshotScopes) {
      const divRankings = allConsensusRankings.filter(
        (r) =>
          r.season_id === s.id &&
          (d.divId ? r.division_id === d.divId : r.division_id === null)
      );
      const countByEdition = new Map<string, number>();
      for (const r of divRankings) {
        if (r.edition_id) {
          countByEdition.set(
            r.edition_id,
            (countByEdition.get(r.edition_id) ?? 0) + 1
          );
        }
      }
      const mostRecentWithMin2 =
        seasonEditionsDesc.find(
          (ed) => (countByEdition.get(ed.id) ?? 0) >= 2
        ) ?? null;
      const selectedEdition =
        mostRecentWithMin2 ??
        latestOpenEdition ??
        seasonEditionsDesc.find((ed) => !ed.is_archived) ??
        seasonEditionsDesc[0] ??
        null;

      if (!selectedEdition) continue;

      const editionRankings = divRankings.filter(
        (r) => r.edition_id === selectedEdition.id
      );
      if (editionRankings.length === 0) continue;

      const avgRows = computeAverageTeamRankings(editionRankings);
      if (avgRows.length === 0) continue;

      const rawSeasonForSnap = (seasonsRaw ?? []).find((sr) => sr.id === s.id);
      consensusSnapshots.push({
        seasonSlug: s.slug,
        seasonName: s.name,
        canScout: hasScoutingAccess(rawSeasonForSnap),
        divisionName: d.name,
        divisionSlug: d.slug,
        divisionLogoUrl: d.logoUrl,
        primaryColor: d.primaryColor,
        editionName: selectedEdition.name,
        submissionCount: editionRankings.length,
        topTeams: avgRows.slice(0, 3).map((r) => ({
          rank: r.consensusRank,
          teamName: r.teamName,
          teamId: r.teamKey.startsWith("name:") ? null : r.teamKey,
          teamLogoUrl: r.logoUrl,
          averageRank: r.averageRank,
        })),
      });
    }
  }

  const [recentBallots, recentBlogs] = await Promise.all([
    attachPublicProfiles(
      supabase,
      ((recentBallotsRaw ?? []) as unknown as (ContentCardData & {
        user_id?: string | null;
      })[]).map(compactRankingCardRow)
    ),
    attachPublicProfiles(
      supabase,
      (recentBlogsRaw ?? []) as unknown as (BlogCardData & {
        user_id?: string | null;
      })[]
    ),
  ]);

  const recentContent: ContentItem[] = [
    ...recentBallots.map((b) => ({
      kind: "ballot" as const,
      id: b.id,
      publishedAt: b.published_at,
      data: b as ContentCardData,
    })),
    ...recentBlogs.map((b) => ({
      kind: "blog" as const,
      id: b.id,
      publishedAt: b.published_at,
      data: b as BlogCardData,
    })),
  ]
    .sort((a, b) => {
      const ta = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
      const tb = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
      return tb - ta;
    })
    .slice(0, RECENT_CONTENT_PAGE_SIZE);

  const statsSeasonRaw = pickedStats?.season
    ? (seasonsRaw ?? []).find((sr) => sr.id === pickedStats.season.id)
    : null;

  return {
    allSeasons,
    liveSeasons,
    archivedSeasons,
    focusedSeason,
    recentContent,
    recentSeasonIds: targetSeasonIds,
    statsSeasonLabel,
    statsStageLabel: pickedStats?.stats.statsStageLabel ?? "Regular Season",
    statsIsSwiss: Boolean(pickedStats?.stats.statsIsSwiss),
    statsCanScout: statsSeasonRaw ? hasScoutingAccess(statsSeasonRaw) : true,
    divisionStandings,
    divisionTopPerformers,
    topPerformers,
    recentMatches,
    consensusSnapshots,
  };
    }
  );

export const loadHomeData = cache(
  (focusedSeasonSlug?: string, isExplicitFocus = true) =>
    fetchHomeDataStable(focusedSeasonSlug ?? "", isExplicitFocus)
);
