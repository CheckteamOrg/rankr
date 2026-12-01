import { type NextRequest } from "next/server";
import { renderMatchupOpenGraphImage } from "@/utils/matchupOgImage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  return renderMatchupOpenGraphImage({
    seasonSlug: sp.get("season") ?? undefined,
    division: sp.get("division") ?? undefined,
    teamA: sp.get("teamA") ?? undefined,
    teamB: sp.get("teamB") ?? undefined,
    matchId: sp.get("match") ?? undefined,
    beforeSeries: sp.get("beforeSeries") ?? undefined,
    swap: sp.get("swap") === "1",
  });
}
