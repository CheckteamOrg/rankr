import type { Metadata } from "next";
import { PlayerTierShareView } from "@/components/PlayerTierShareView";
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
  return generateRankingMetadata(id, "tierlist", preview);
}

export default async function PlayerTierListPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const [{ id }, { preview }] = await Promise.all([params, searchParams]);
  const {
    ballot,
    themes,
    isOwner,
    isAdmin,
    isDraftPreview,
    canModifyPublished,
  } = await loadRankingPageView(id, "player", preview);

  return (
    <PlayerTierShareView
      ballot={ballot}
      themes={themes}
      isOwner={isOwner}
      isAdmin={isAdmin}
      isDraftPreview={isDraftPreview}
      canModifyPublished={canModifyPublished}
    />
  );
}
