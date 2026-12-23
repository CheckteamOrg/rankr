import type { Metadata } from "next";
import { TeamRankingShareView } from "@/components/TeamRankingShareView";
import { unwrap } from "@/utils/formatters";
import { loadBallotReceipt } from "@/utils/receiptsServer";
import {
  generateRankingMetadata,
  loadRankingPageView,
} from "@/utils/rankingPageLoader";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ preview?: string }>;
}): Promise<Metadata> {
  const [{ id }, { preview }] = await Promise.all([params, searchParams]);
  return generateRankingMetadata(id, "rankings", preview);
}

export default async function TeamRankingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const [{ id }, { preview }] = await Promise.all([params, searchParams]);
  const {
    ballot,
    entries,
    themes,
    isOwner,
    isAdmin,
    isDraftPreview,
    canModifyPublished,
  } = await loadRankingPageView(id, "team", preview);

  const season = unwrap(ballot.seasons);
  const division = unwrap(ballot.divisions);
  const edition = unwrap(ballot.editions);

  const receipt =
    !isDraftPreview &&
    ballot.status === "published" &&
    ballot.ranking_type !== "player" &&
    ballot.season_id &&
    season?.slug &&
    (!ballot.division_id || division?.slug) &&
    edition?.is_graded &&
    (!edition.is_open || edition.is_archived)
      ? await loadBallotReceipt({
          ballotId: ballot.id,
          seasonId: ballot.season_id,
          seasonSlug: season.slug,
          divisionId: ballot.division_id ?? null,
          divisionSlug: division?.slug ?? "",
          edition,
        }).catch(() => null)
      : null;

  return (
    <TeamRankingShareView
      ballot={ballot}
      entries={entries}
      themes={themes}
      isOwner={isOwner}
      isAdmin={isAdmin}
      isDraftPreview={isDraftPreview}
      canModifyPublished={canModifyPublished}
      receipt={receipt}
    />
  );
}
