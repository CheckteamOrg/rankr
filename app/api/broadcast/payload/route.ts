import { NextResponse } from "next/server";
import { createPublicClient } from "@/utils/supabase/server";
import { loadBroadcastPayload } from "@/utils/broadcastPayloadServer";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const seasonId = searchParams.get("seasonId")?.trim() || null;
  let seasonSlug = searchParams.get("seasonSlug")?.trim() || null;
  const divisionId = searchParams.get("divisionId")?.trim() || null;
  const teamAId = searchParams.get("teamAId")?.trim() || null;
  const teamBId = searchParams.get("teamBId")?.trim() || null;
  const roundLabel = searchParams.get("roundLabel")?.trim() || null;
  const bestOfRaw = Number(searchParams.get("bestOf"));
  const bestOf =
    bestOfRaw === 1 || bestOfRaw === 3 || bestOfRaw === 5 ? bestOfRaw : null;

  if (!seasonSlug && seasonId) {
    const pub = createPublicClient();
    const { data } = await pub
      .from("seasons")
      .select("slug")
      .eq("id", seasonId)
      .maybeSingle();
    if (data?.slug) seasonSlug = String(data.slug);
  }

  const payload = await loadBroadcastPayload({
    seasonSlug,
    seasonId,
    divisionId,
    teamAId,
    teamBId,
    roundLabel,
    bestOf,
  });

  if (!payload) {
    return NextResponse.json(
      { error: "Season stats context not available." },
      { status: 404 }
    );
  }

  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
    },
  });
}
