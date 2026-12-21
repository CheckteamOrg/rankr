import {
  RANKING_OG_SIZE,
  renderRankingOpenGraphImage,
} from "@/utils/rankingOgImage";

export const alt = "Rankr — Published Ranking";
export const size = RANKING_OG_SIZE;
export const contentType = "image/png";

export default async function RankingOpenGraphImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return renderRankingOpenGraphImage(id);
}
