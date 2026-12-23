import { getOrComputeMemory } from "@/utils/serverMemoryCache";
import { createPublicClient } from "@/utils/supabase/server";
import { attachPublicProfiles } from "@/utils/publicProfiles";
import {
  computeAverageTeamRankings,
  type ConsensusRankingInput,
} from "@/utils/averageRankings";
import { fetchLeagueSheetStats } from "@/utils/leagueStats";
import { isMatchPlayoff } from "@/utils/riotStatsAggregation";
import { loadPublicStatsContext } from "@/utils/riotStatsServer";
import {
  gradeEditionReceipts,
  isRegularSeasonComplete,
  resolveFinalRegularStandings,
  type BallotReceiptPayload,
  type FinalStandingEntry,
} from "@/utils/receiptsEngine";

const loadDivisionFinalStandingsCached = async (
  seasonSlug: string,
  divisionId: string | null
): Promise<{
  isRegularSeasonComplete: boolean;
  standings: FinalStandingEntry[];
}> =>
  getOrComputeMemory(
    `${seasonSlug}::${divisionId ?? "__all__"}`,
    {
      namespace: "division-final-standings",
      ttlMs: 3_600_000,
      maxEntries: 24,
      tags: ["consensus-data", "public-stats"],
    },
    async () => {
    const ctx = await loadPublicStatsContext(seasonSlug, {
      includeRiotStats: false,
      isExplicitSeason: true,
    });
    if (!ctx.seasonId) {
      return { isRegularSeasonComplete: false, standings: [] };
    }
    const sheetSummary = await fetchLeagueSheetStats(
      ctx.players,
      ctx.teams,
      ctx.sheetConfig
    ).catch(() => null);
    if (!sheetSummary) {
      return { isRegularSeasonComplete: false, standings: [] };
    }

    const divisionTeams = divisionId
      ? sheetSummary.teams.filter((t) => t.divisionId === divisionId)
      : sheetSummary.teams;
    const hasPlayoffStatsForDivision = sheetSummary.players.some(
      (p) =>
        (!divisionId || p.divisionId === divisionId) &&
        p.matches.some((m) => isMatchPlayoff(m))
    );
    const divTeamIds = new Set(divisionTeams.map((t) => t.teamId));
    const directSeeds =
      divisionId ? ctx.playoffBrackets?.[divisionId]?.seeds ?? null : null;
    const seasonSeeds = ctx.playoffBrackets?.["all"]?.seeds
      ? ctx.playoffBrackets["all"].seeds.filter((s) => divTeamIds.has(s.teamId))
      : null;
    const bracketSeeds =
      directSeeds && directSeeds.length > 0
        ? directSeeds
        : seasonSeeds && seasonSeeds.length > 0
        ? seasonSeeds
        : null;
    const complete = isRegularSeasonComplete({
      isArchived: ctx.isSeasonArchived,
      statsFrozenAt: sheetSummary.frozenAt ?? null,
      hasPlayoffStatsForDivision,
      playoffBracketSeedsCount: bracketSeeds?.length ?? 0,
      regularSeasonRounds: ctx.sheetConfig?.regularSeasonRounds ?? null,
      divisionTeams,
    });
    const standings = resolveFinalRegularStandings(divisionTeams, bracketSeeds);
    return { isRegularSeasonComplete: complete, standings };
    }
  );

export async function loadDivisionFinalStandings(
  seasonSlug: string,
  divisionId: string | null
) {
  if (!seasonSlug) {
    return { isRegularSeasonComplete: false, standings: [] as FinalStandingEntry[] };
  }
  return loadDivisionFinalStandingsCached(seasonSlug, divisionId);
}

const loadBallotReceiptCached = async (
  ballotId: string,
  seasonId: string,
  seasonSlug: string,
  divisionId: string | null,
  divisionSlug: string,
  editionId: string,
  editionName: string,
  editionSlug: string,
  editionIsOpen: boolean,
  editionIsArchived: boolean
): Promise<BallotReceiptPayload | null> =>
  getOrComputeMemory(
    `${ballotId}::${seasonId}::${divisionId ?? "__all__"}::${editionId}::${editionIsOpen ? "1" : "0"}::${editionIsArchived ? "1" : "0"}`,
    {
      namespace: "ballot-receipt",
      ttlMs: 3_600_000,
      maxEntries: 64,
      tags: ["consensus-data", "public-stats"],
    },
    async () => {
    const supabase = createPublicClient();
    let rankingsQ = supabase
      .from("rankings")
      .select(
        `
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
      `
      )
      .eq("status", "published")
      .eq("ranking_type", "team")
      .eq("season_id", seasonId)
      .eq("edition_id", editionId);
    rankingsQ = divisionId
      ? rankingsQ.eq("division_id", divisionId)
      : rankingsQ.is("division_id", null);

    const [{ data: rankingRows }, standingsRes] = await Promise.all([
      rankingsQ.order("published_at", { ascending: false }),
      loadDivisionFinalStandings(seasonSlug, divisionId),
    ]);

    const raw = (rankingRows ?? []) as unknown as (ConsensusRankingInput & {
      user_id?: string | null;
      published_at?: string | null;
    })[];
    if (raw.length === 0) return null;

    const hydrated = await attachPublicProfiles(supabase, raw);
    const consensusRows = computeAverageTeamRankings(hydrated);
    const result = gradeEditionReceipts({
      edition: {
        isGraded: true,
        isOpen: editionIsOpen,
        isArchived: editionIsArchived,
        isPlayersOnly: false,
      },
      isRegularSeasonComplete: standingsRes.isRegularSeasonComplete,
      finalStandings: standingsRes.standings,
      ballots: hydrated,
      consensusRows,
    });

    if (result.status !== "ready") return null;
    const idx = result.ballots.findIndex((b) => b.rankingId === ballotId);
    if (idx < 0) return null;

    return {
      ballotGrade: result.ballots[idx],
      editionRank: idx + 1,
      totalGradedBallots: result.ballots.length,
      consensusGrade: result.consensusGrade,
      finalStandings: result.finalStandings,
      editionName,
      editionSlug,
      divisionSlug,
      seasonSlug,
    };
    }
  );

export async function loadBallotReceipt(params: {
  ballotId: string;
  seasonId: string;
  seasonSlug: string;
  divisionId: string | null;
  divisionSlug: string;
  edition: {
    id: string;
    name: string;
    slug: string;
    is_graded?: boolean | null;
    is_open?: boolean | null;
    is_archived?: boolean | null;
    is_players_only?: boolean | null;
  };
}): Promise<BallotReceiptPayload | null> {
  const { edition } = params;
  if (!edition.is_graded || edition.is_players_only) return null;
  if (edition.is_open && !edition.is_archived) return null;
  return loadBallotReceiptCached(
    params.ballotId,
    params.seasonId,
    params.seasonSlug,
    params.divisionId,
    params.divisionSlug,
    edition.id,
    edition.name,
    edition.slug,
    Boolean(edition.is_open),
    Boolean(edition.is_archived)
  );
}
