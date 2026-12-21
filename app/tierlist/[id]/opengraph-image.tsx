import {
  RANKING_OG_SIZE,
  renderRankingOpenGraphImage,
} from "@/utils/rankingOgImage";

export const alt = "Rankr — Published Tier List";
export const size = RANKING_OG_SIZE;
export const contentType = "image/png";

export default async function TierListOpenGraphImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return renderRankingOpenGraphImage(id);
}
