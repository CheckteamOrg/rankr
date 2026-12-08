import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { getServiceRoleClient } from "@/utils/moderationServer";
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

  try {
    const body = (await req.json()) as {
      seasonId?: string | null;
      notice?: string | null;
    };
    const seasonId =
      typeof body.seasonId === "string" ? body.seasonId.trim() : "";
    if (!seasonId) {
      return NextResponse.json(
        { error: "seasonId is required." },
        { status: 400 }
      );
    }

    const scope = await assertSeasonOperatorAccess(auth, supabase, seasonId);
    if (!scope.ok) {
      return NextResponse.json(
        { error: scope.error },
        { status: scope.status }
      );
    }

    const trimmed = typeof body.notice === "string" ? body.notice.trim() : "";
    const notice = trimmed ? trimmed.slice(0, 280) : null;

    const db = getServiceRoleClient() ?? supabase;
    const { error } = await db
      .from("seasons")
      .update({ stats_notice: notice })
      .eq("id", seasonId);

    if (error) {
      const missingCol =
        error.message.includes("stats_notice") &&
        (error.code === "42703" || error.message.includes("column"));
      return NextResponse.json(
        {
          error: missingCol
            ? "Run migration supabase/migrations/059_season_stats_notice.sql in your Supabase SQL Editor first."
            : error.message,
        },
        { status: 500 }
      );
    }

    revalidateTag("public-stats");
    return NextResponse.json({ ok: true, seasonId, statsNotice: notice });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to save stats notice",
      },
      { status: 500 }
    );
  }
}
