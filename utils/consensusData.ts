import { cache } from "react";
import { getOrComputeMemory } from "@/utils/serverMemoryCache";
import { createPublicClient } from "@/utils/supabase/server";
import { attachPublicProfiles } from "@/utils/publicProfiles";
import {
  attachConsensusChanges,
  computeAverageTeamRankings,
  type AverageTeamRow,
  type ConsensusRankingInput,
} from "@/utils/averageRankings";
import {
  resolveEffectiveLogo,
  resolveEffectiveTheme,
} from "@/utils/themes";
import type { DivisionTheme } from "@/types/database";
import {
  gradeEditionReceipts,
  type EditionReceiptsResult,
} from "@/utils/receiptsEngine";
import { loadDivisionFinalStandings } from "@/utils/receiptsServer";
import { hasScoutingAccess, resolveSeasonFeatures } from "@/utils/seasonFeatures";

function unwrap<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? val[0] ?? null : val;
}

export interface ConsensusDataResult {
  seasons: {
    id: string;
    name: string;
    slug: string;
    isActive: boolean;
    leagueName: string;
    leagueShortName: string;
    leagueLogoUrl: string | null;
  }[];
  divisions: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    accentColor: string;
    primaryColor: string;
    themeKey: string | null;
  }[];
  editions: {
    id: string;
    name: string;
    slug: string;
    isOpen: boolean;
    isArchived: boolean;
    isGraded: boolean;
    rankingCount: number;
  }[];
  selectedSeasonSlug: string;
  selectedDivisionSlug: string;
  selectedEditionSlug: string;
  leagueName: string;
  leagueLogoUrl: string | null;
  seasonName: string;
  divisionName: string;
  divisionLogoUrl: string | null;
  divisionTheme: DivisionTheme;
  editionName: string;
  submissionCount: number;
  isFallbackOutdated: boolean;
  latestEditionName: string | null;
  latestEditionCount: number;
  rows: AverageTeamRow[];
  contributors: {
    rankingId: string;
    username: string;
    avatarUrl: string | null;
  }[];
  receipts: EditionReceiptsResult | null;
  canScout?: boolean;
}

const fetchConsensusPageData = async (
  season: string,
  division: string,
  edition: string,
  isExplicitSeason = true
): Promise<ConsensusDataResult> =>
  getOrComputeMemory(
    `${season}::${division}::${edition}::${isExplicitSeason ? "1" : "0"}`,
    {
      namespace: "consensus-page",
      ttlMs: 1_800_000,
      maxEntries: 32,
      tags: ["consensus-data", "public-stats"],
    },
    async () => {
    const params = {
      season: season || undefined,
      division: division || undefined,
      edition: edition || undefined,
      isExplicitSeason,
    };
    const supabase = createPublicClient();

  const [
    { data: seasons },
    { data: divisions },
    { data: editions },
    { data: themesData },
  ] = await Promise.all([
    supabase
      .from("seasons")
      .select("*, leagues ( * )")
      .order("is_active", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase.from("divisions").select("*").order("name"),
    supabase
      .from("editions")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase.from("division_themes").select("*"),
  ]);

  const divisionThemes = (themesData ?? []) as DivisionTheme[];
  const allSeasons = (seasons ?? []).filter(
    (s) =>
      (Boolean(s.is_active) ||
        Boolean((s as { is_archived?: boolean | null }).is_archived)) &&
      resolveSeasonFeatures(s).content
  );
  const allDivisions = divisions ?? [];
  const allEditions = editions ?? [];

  const activeSeasons = allSeasons.filter(
    (s) => s.is_active && !Boolean((s as { is_archived?: boolean | null }).is_archived)
  );
  let defaultActiveSeason = activeSeasons[0] ?? null;
  if (!params.season && activeSeasons.length > 1) {
    const activeIds = activeSeasons.map((s) => s.id);
    const { data: activeRankingRows } = await supabase
      .from("rankings")
      .select("season_id")
      .eq("status", "published")
      .eq("ranking_type", "team")
      .in("season_id", activeIds);
    const countsBySeason = new Map<string, number>();
    for (const row of activeRankingRows ?? []) {
      if (!row.season_id) continue;
      countsBySeason.set(
        row.season_id,
        (countsBySeason.get(row.season_id) ?? 0) + 1
      );
    }
    defaultActiveSeason =
      [...activeSeasons].sort(
        (a, b) =>
          (countsBySeason.get(b.id) ?? 0) - (countsBySeason.get(a.id) ?? 0)
      )[0] ?? defaultActiveSeason;
  }

  const selectedSeason =
    (params.season
      ? (params.isExplicitSeason !== false || activeSeasons.length === 0
          ? allSeasons
          : activeSeasons
        ).find((s) => s.slug === params.season)
      : null) ??
    defaultActiveSeason ??
    allSeasons[0] ??
    null;

  const seasonDivisions = selectedSeason
    ? allDivisions.filter((d) => d.season_id === selectedSeason.id)
    : [];

  const selectedDivision =
    (params.division
      ? seasonDivisions.find((d) => d.slug === params.division)
      : null) ??
    seasonDivisions[0] ??
    null;

  const seasonEditionsAsc = selectedSeason
    ? allEditions
        .filter((e) => e.season_id === selectedSeason.id && !e.is_players_only)
        .sort(
          (a, b) =>
            a.sort_order - b.sort_order ||
            a.created_at.localeCompare(b.created_at)
        )
    : [];

  const seasonEditionsDesc = [...seasonEditionsAsc].reverse();

  const isDivisionless = Boolean(selectedSeason) && seasonDivisions.length === 0;
  const rankingCountByEditionId = new Map<string, number>();
  if (selectedSeason && (selectedDivision || isDivisionless)) {
    let countQ = supabase
      .from("rankings")
      .select("edition_id")
      .eq("status", "published")
      .eq("ranking_type", "team")
      .eq("season_id", selectedSeason.id);
    countQ = selectedDivision
      ? countQ.eq("division_id", selectedDivision.id)
      : countQ.is("division_id", null);
    const { data: countRows } = await countQ;

    for (const row of countRows ?? []) {
      if (!row.edition_id) continue;
      rankingCountByEditionId.set(
        row.edition_id,
        (rankingCountByEditionId.get(row.edition_id) ?? 0) + 1
      );
    }
  }

  const latestOpenEdition =
    seasonEditionsDesc.find((ed) => ed.is_open && !ed.is_archived) ?? null;

  const explicitEdition = params.edition
    ? seasonEditionsDesc.find((ed) => ed.slug === params.edition) ?? null
    : null;

  const mostRecentWithMin2 =
    seasonEditionsDesc.find(
      (ed) => (rankingCountByEditionId.get(ed.id) ?? 0) >= 2
    ) ?? null;

  const selectedEdition =
    explicitEdition ??
    mostRecentWithMin2 ??
    latestOpenEdition ??
    seasonEditionsDesc.find((ed) => !ed.is_archived) ??
    seasonEditionsDesc[0] ??
    null;

  const latestEditionCount = latestOpenEdition
    ? rankingCountByEditionId.get(latestOpenEdition.id) ?? 0
    : 0;

  const isFallbackOutdated = Boolean(
    latestOpenEdition &&
      selectedEdition &&
      selectedEdition.id !== latestOpenEdition.id &&
      latestEditionCount < 2
  );

  const selectedIdx = selectedEdition
    ? seasonEditionsDesc.findIndex((ed) => ed.id === selectedEdition.id)
    : -1;
  const previousEdition =
    selectedIdx >= 0
      ? seasonEditionsDesc
          .slice(selectedIdx + 1)
          .find((ed) => (rankingCountByEditionId.get(ed.id) ?? 0) >= 1) ?? null
      : null;

  const rankingSelectQuery = `
    id,
    user_id,
    published_at,
    ranking_entries (
      rank,
      team_id,
      team_name_snapshot,
      team_logo_snapshot,
      teams ( id, name, logo_url )
    )
  `;

  let rankings: (ConsensusRankingInput & { published_at?: string | null })[] = [];
  let prevRankings: ConsensusRankingInput[] = [];
  if (selectedSeason && (selectedDivision || isDivisionless) && selectedEdition) {
    let currQ = supabase
      .from("rankings")
      .select(rankingSelectQuery)
      .eq("status", "published")
      .eq("ranking_type", "team")
      .eq("season_id", selectedSeason.id)
      .eq("edition_id", selectedEdition.id);
    currQ = selectedDivision
      ? currQ.eq("division_id", selectedDivision.id)
      : currQ.is("division_id", null);

    let prevPromise: PromiseLike<{ data: unknown[] | null }> = Promise.resolve({
      data: [],
    });
    if (previousEdition) {
      let prevQ = supabase
        .from("rankings")
        .select(rankingSelectQuery)
        .eq("status", "published")
        .eq("ranking_type", "team")
        .eq("season_id", selectedSeason.id)
        .eq("edition_id", previousEdition.id);
      prevQ = selectedDivision
        ? prevQ.eq("division_id", selectedDivision.id)
        : prevQ.is("division_id", null);
      prevPromise = prevQ.then((r) => ({ data: r.data ?? [] }));
    }

    const [{ data: rankingRows }, prevRes] = await Promise.all([
      currQ.order("published_at", { ascending: false }),
      prevPromise,
    ]);

    const rawCurrent = (rankingRows ?? []) as unknown as (ConsensusRankingInput & {
      user_id?: string | null;
    })[];
    const rawPrev = (prevRes.data ?? []) as unknown as (ConsensusRankingInput & {
      user_id?: string | null;
    })[];
    rankings = await attachPublicProfiles(supabase, rawCurrent);
    prevRankings = rawPrev.map((r) => ({ ...r, profiles: null }));
  }

  const averageRows = attachConsensusChanges(
    computeAverageTeamRankings(rankings),
    computeAverageTeamRankings(prevRankings)
  );

  const contributors = rankings.map((b) => {
    const prof = unwrap(b.profiles);
    return {
      rankingId: b.id,
      username: prof?.username ?? "Voter",
      avatarUrl: prof?.avatar_url ?? null,
      backupAvatarUrl: prof?.backup_avatar_url ?? null,
    };
  });

  const seasonOptions = allSeasons.map((s) => {
    const league = unwrap(
      s.leagues as
        | {
            name?: string;
            short_name?: string | null;
            slug?: string;
            logo_url?: string | null;
          }
        | {
            name?: string;
            short_name?: string | null;
            slug?: string;
            logo_url?: string | null;
          }[]
        | null
    );
    return {
      id: s.id,
      name: s.name,
      slug: s.slug,
      isActive: s.is_active,
      isArchived: Boolean((s as { is_archived?: boolean | null }).is_archived),
      leagueName: league?.name ?? "League",
      leagueShortName:
        league?.short_name ||
        (league?.slug === "scdl" ? "SCDL" : league?.name ?? ""),
      leagueLogoUrl: league?.logo_url ?? null,
    };
  });

  const selectedSeasonLeague = selectedSeason
    ? unwrap(
        selectedSeason.leagues as
          | {
              name?: string;
              short_name?: string | null;
              slug?: string;
              logo_url?: string | null;
              theme_key?: string | null;
            }
          | null
      )
    : null;
  const selectedSeasonThemeKey =
    (selectedSeason as { theme_key?: string | null } | null)?.theme_key ?? null;
  const selectedLeagueThemeKey = selectedSeasonLeague?.theme_key ?? null;

  const divisionOptions = seasonDivisions.map((d) => {
    const theme = resolveEffectiveTheme({
      divisionThemeKey: d.theme_key,
      seasonThemeKey: selectedSeasonThemeKey,
      leagueThemeKey: selectedLeagueThemeKey,
      themes: divisionThemes,
    });
    return {
      id: d.id,
      name: d.name,
      slug: d.slug,
      logoUrl: resolveEffectiveLogo({
        divisionLogoUrl: d.logo_url,
        divisionThemeKey: d.theme_key,
        leagueLogoUrl: selectedSeasonLeague?.logo_url,
        theme,
      }),
      accentColor: theme.accent_text_color,
      primaryColor: theme.primary_color,
      themeKey: d.theme_key ?? null,
    };
  });

  const editionOptions = seasonEditionsAsc.map((ed) => ({
    id: ed.id,
    name: ed.name,
    slug: ed.slug,
    isOpen: ed.is_open,
    isArchived: Boolean(ed.is_archived),
    isGraded: Boolean((ed as { is_graded?: boolean | null }).is_graded),
    rankingCount: rankingCountByEditionId.get(ed.id) ?? 0,
  }));

  let receipts: EditionReceiptsResult | null = null;
  const selectedIsGraded = Boolean(
    (selectedEdition as { is_graded?: boolean | null } | null)?.is_graded
  );
  if (
    selectedSeason &&
    (selectedDivision || isDivisionless) &&
    selectedEdition &&
    selectedIsGraded &&
    (!selectedEdition.is_open || Boolean(selectedEdition.is_archived)) &&
    rankings.length > 0
  ) {
    const standingsRes = await loadDivisionFinalStandings(
      selectedSeason.slug,
      selectedDivision?.id ?? null
    ).catch(() => ({ isRegularSeasonComplete: false, standings: [] }));
    receipts = gradeEditionReceipts({
      edition: {
        isGraded: true,
        isOpen: selectedEdition.is_open,
        isArchived: Boolean(selectedEdition.is_archived),
        isPlayersOnly: Boolean(selectedEdition.is_players_only),
      },
      isRegularSeasonComplete: standingsRes.isRegularSeasonComplete,
      finalStandings: standingsRes.standings,
      ballots: rankings,
      consensusRows: averageRows,
    });
  }

  const selectedDivTheme = resolveEffectiveTheme({
    divisionThemeKey: selectedDivision?.theme_key,
    seasonThemeKey: selectedSeasonThemeKey,
    leagueThemeKey: selectedLeagueThemeKey,
    themes: divisionThemes,
  });

  return {
    seasons: seasonOptions,
    divisions: divisionOptions,
    editions: editionOptions,
    selectedSeasonSlug: selectedSeason?.slug ?? "",
    selectedDivisionSlug: selectedDivision?.slug ?? "",
    selectedEditionSlug: selectedEdition?.slug ?? "",
    leagueName: selectedSeasonLeague?.name ?? "Scuttle Crab Draft League",
    leagueLogoUrl: selectedSeasonLeague?.logo_url ?? null,
    seasonName: selectedSeason?.name ?? "",
    divisionName: selectedDivision?.name ?? "",
    divisionLogoUrl: isDivisionless
      ? null
      : resolveEffectiveLogo({
          divisionLogoUrl: selectedDivision?.logo_url,
          divisionThemeKey: selectedDivision?.theme_key,
          leagueLogoUrl: null,
          theme: selectedDivTheme,
        }),
    divisionTheme: selectedDivTheme,
    editionName: selectedEdition?.name ?? "",
    submissionCount: rankings.length,
    isFallbackOutdated,
    latestEditionName: latestOpenEdition?.name ?? null,
    latestEditionCount,
    rows: averageRows,
    contributors,
    receipts,
    canScout: hasScoutingAccess(selectedSeason),
  };
    }
  );

const loadConsensusPageDataCached = cache(
  (
    season?: string,
    division?: string,
    edition?: string,
    isExplicitSeason = true
  ) =>
    fetchConsensusPageData(
      season ?? "",
      division ?? "",
      edition ?? "",
      isExplicitSeason
    )
);

export function loadConsensusPageData(params: {
  season?: string;
  isExplicitSeason?: boolean;
  division?: string;
  edition?: string;
}): Promise<ConsensusDataResult> {
  return loadConsensusPageDataCached(
    params.season,
    params.division,
    params.edition,
    params.isExplicitSeason ?? true
  );
}
