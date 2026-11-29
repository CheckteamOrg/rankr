import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import {
  assertSeasonOperatorAccess,
  getServerAuthContext,
} from "@/utils/supabase/serverAuth";

export async function POST(req: Request) {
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

  const body = (await req.json().catch(() => null)) as {
    seasonId?: string;
    scope?: string;
  } | null;

  if (!auth.isAdmin) {
    const seasonId = body?.seasonId?.trim();
    if (seasonId) {
      const scope = await assertSeasonOperatorAccess(auth, supabase, seasonId);
      if (!scope.ok) {
        return NextResponse.json({ error: scope.error }, { status: scope.status });
      }
    } else if (auth.operatorLeagueIds.length === 0) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  if (body?.scope === "settings") {
    revalidateTag("app-settings");
  }
  if (body?.scope === "content") {
    revalidateTag("home-stats");
    revalidateTag("browse-content");
    revalidateTag("consensus-data");
  }

  revalidateTag("public-stats");
  revalidateTag("home-stats");
  return NextResponse.json({ ok: true });
}
