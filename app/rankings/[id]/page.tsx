import type { Metadata } from "next";
import { TeamRankingShareView } from "@/components/TeamRankingShareView";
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

  return (
    <TeamRankingShareView
      ballot={ballot}
      entries={entries}
      themes={themes}
      isOwner={isOwner}
      isAdmin={isAdmin}
      isDraftPreview={isDraftPreview}
      canModifyPublished={canModifyPublished}
    />
  );
}
