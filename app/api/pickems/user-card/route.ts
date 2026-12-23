import { NextResponse } from "next/server";
import type { Season, Team } from "@/types/database";
import { tryCreateServiceClient } from "@/utils/supabase/server";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";
import { PICKEMS_ADMIN_ONLY } from "@/utils/pickemsFeatureGate";
import { loadLockedUserPickCard } from "@/utils/pickemsServer";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const seasonId = searchParams.get("seasonId")?.trim() ?? "";
  const divisionId = searchParams.get("divisionId")?.trim() || null;
  const userId = searchParams.get("userId")?.trim() ?? "";

  if (!seasonId || !userId) {
    return NextResponse.json(
      { error: "seasonId and userId are required." },
      { status: 400 }
    );
  }

  const sb = tryCreateServiceClient();
  if (!sb) {
    return NextResponse.json(
      { error: "Server unavailable." },
      { status: 500 }
    );
  }

  const [auth, seasonRes, divRes] = await Promise.all([
    getServerAuthContext(),
    sb
      .from("seasons")
      .select("id, slug, is_active, is_archived")
      .eq("id", seasonId)
      .maybeSingle(),
    sb.from("divisions").select("id").eq("season_id", seasonId),
  ]);

  if (PICKEMS_ADMIN_ONLY && !auth.isAdmin) {
    return NextResponse.json(
      { error: "Pick'ems is currently in admin preview." },
      { status: 403 }
    );
  }

  const season = seasonRes.data as Pick<
    Season,
    "id" | "slug" | "is_active" | "is_archived"
  > | null;
  if (!season) {
    return NextResponse.json({ error: "Season not found." }, { status: 404 });
  }
  if (!season.is_active && !season.is_archived && !auth.isAdmin) {
    return NextResponse.json({ error: "Season not found." }, { status: 404 });
  }

  const divIds = (divRes.data ?? []).map((d) => String(d.id));
  const teamsRes =
    divIds.length > 0
      ? await sb.from("teams").select("*").in("division_id", divIds)
      : { data: [] as Team[] };

  const card = await loadLockedUserPickCard({
    seasonId: season.id,
    seasonSlug: season.slug,
    divisionId,
    targetUserId: userId,
    viewerUserId: auth.user?.id ?? null,
    teams: (teamsRes.data ?? []) as Team[],
  });

  if (!card) {
    return NextResponse.json({ error: "Pick card not found." }, { status: 404 });
  }

  return NextResponse.json(card);
}
