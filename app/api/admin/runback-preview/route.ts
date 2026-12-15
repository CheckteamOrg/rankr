import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import {
  assertSeasonOperatorAccess,
  getServerAuthContext,
} from "@/utils/supabase/serverAuth";
import {
  RUNBACK_PREVIEW_COOKIE_NAME,
  type RunbackPreviewState,
} from "@/utils/runbackPreviewServer";

export async function POST(request: Request) {
  const [auth, supabase] = await Promise.all([
    getServerAuthContext(),
    createClient(),
  ]);

  if (!auth.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (auth.isBanned) {
    return NextResponse.json({ error: "Account suspended." }, { status: 403 });
  }
  if (!auth.isAdmin && !auth.isOperator) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as {
    action?: string;
    seasonId?: string;
  } | null;

  if (body?.action === "clear") {
    const res = NextResponse.json({ ok: true, preview: null });
    res.cookies.set(RUNBACK_PREVIEW_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return res;
  }

  if (body?.action !== "enable" || !body.seasonId?.trim()) {
    return NextResponse.json(
      { error: "action ('enable' | 'clear') and seasonId are required." },
      { status: 400 }
    );
  }

  const seasonId = body.seasonId.trim();
  if (!auth.isAdmin) {
    const scope = await assertSeasonOperatorAccess(auth, supabase, seasonId);
    if (!scope.ok) {
      return NextResponse.json(
        { error: scope.error },
        { status: scope.status }
      );
    }
  }

  const { data: season, error } = await supabase
    .from("seasons")
    .select("id, slug, name, league_id")
    .eq("id", seasonId)
    .maybeSingle();

  if (error || !season?.slug) {
    return NextResponse.json({ error: "Season not found." }, { status: 404 });
  }

  const preview: RunbackPreviewState = {
    seasonSlug: String(season.slug),
    seasonName: season.name ? String(season.name) : undefined,
    leagueId: season.league_id ? String(season.league_id) : null,
  };

  const res = NextResponse.json({ ok: true, preview });
  res.cookies.set(RUNBACK_PREVIEW_COOKIE_NAME, JSON.stringify(preview), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 4,
  });
  return res;
}
