import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { parseJsonBody, requireAdminOrOperator } from "@/utils/apiAuth";
import { assertSeasonOperatorAccess } from "@/utils/supabase/serverAuth";

export async function POST(req: Request) {
  const guard = await requireAdminOrOperator();
  if (!guard.ok) return guard.response;
  const { auth, supabase } = guard;

  const body = await parseJsonBody<{
    seasonId?: string;
    scope?: string;
  }>(req, "admin/revalidate-stats");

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
    revalidateTag("browse-content");
    revalidateTag("consensus-data");
    revalidateTag("pickems-data");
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
