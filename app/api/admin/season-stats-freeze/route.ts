import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { getServiceRoleClient } from "@/utils/moderationServer";
import { createClient } from "@/utils/supabase/server";
import {
  assertSeasonOperatorAccess,
  getServerAuthContext,
} from "@/utils/supabase/serverAuth";
import { loadAdminStatsContext } from "@/utils/riotStatsServer";
import {
  fetchAllScdlSeries,
  fetchScdlSheetStats,
} from "@/utils/leagueStats";
import { buildFrozenSeasonPayload } from "@/utils/frozenSeasonStats";
import { RANKR_RATING_VERSION } from "@/utils/riotStatsAggregation";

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
      action?: "freeze" | "unfreeze";
    };
    const seasonId =
      typeof body.seasonId === "string" ? body.seasonId.trim() : "";
    const action = body.action;

    if (!seasonId || (action !== "freeze" && action !== "unfreeze")) {
      return NextResponse.json(
        { error: "seasonId and action ('freeze' | 'unfreeze') are required." },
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

    const db = getServiceRoleClient() ?? supabase;

    if (action === "unfreeze") {
      const { error: delErr } = await db
        .from("season_frozen_stats")
        .delete()
        .eq("season_id", seasonId);
      if (delErr) {
        return NextResponse.json({ error: delErr.message }, { status: 500 });
      }
      const { error: updErr } = await db
        .from("seasons")
        .update({ stats_frozen_at: null, stats_rating_version: null })
        .eq("id", seasonId);
      if (updErr) {
        return NextResponse.json({ error: updErr.message }, { status: 500 });
      }
      revalidateTag("public-stats");
      revalidateTag("home-stats");
      return NextResponse.json({
        ok: true,
        seasonId,
        action: "unfreeze",
        statsFrozenAt: null,
        ratingVersion: null,
      });
    }

    // action === "freeze"
    const { data: seasonRow, error: sErr } = await db
      .from("seasons")
      .select("id, slug, name")
      .eq("id", seasonId)
      .maybeSingle();
    if (sErr || !seasonRow) {
      return NextResponse.json(
        { error: sErr?.message || "Season not found." },
        { status: 404 }
      );
    }

    const ctx = await loadAdminStatsContext(seasonRow.slug);
    if (!ctx.authorized || !ctx.seasonId) {
      return NextResponse.json(
        { error: "Failed to load season stats context." },
        { status: 500 }
      );
    }

    const liveConfig = { ...ctx.sheetConfig, skipFrozen: true };
    const [sheetSummary, allSeries, scheduleRes] = await Promise.all([
      fetchScdlSheetStats(ctx.players, ctx.teams, liveConfig),
      fetchAllScdlSeries(liveConfig),
      db
        .from("season_matches")
        .select("division_id, stage, round_number, scheduled_at")
        .eq("season_id", seasonId),
    ]);

    const scheduleMatches = (scheduleRes.data ?? []) as {
      division_id?: string | null;
      stage: "regular" | "playoffs";
      round_number: number;
      scheduled_at: string | null;
    }[];

    const frozenAt = new Date().toISOString();
    const payload = buildFrozenSeasonPayload({
      sheetSummary,
      allSeries,
      divisions: ctx.divisions,
      weekOpts: {
        manualWeekGroups: ctx.statsWeekGroups,
        scheduleMatches,
      },
      frozenAt,
    });

    const { error: upsertErr } = await db
      .from("season_frozen_stats")
      .upsert(
        {
          season_id: seasonId,
          rating_version: RANKR_RATING_VERSION,
          frozen_at: frozenAt,
          frozen_by: auth.user.id,
          payload,
        },
        { onConflict: "season_id" }
      );

    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }

    const { error: seasonUpdErr } = await db
      .from("seasons")
      .update({
        stats_frozen_at: frozenAt,
        stats_rating_version: RANKR_RATING_VERSION,
      })
      .eq("id", seasonId);

    if (seasonUpdErr) {
      return NextResponse.json(
        { error: seasonUpdErr.message },
        { status: 500 }
      );
    }

    revalidateTag("public-stats");
    revalidateTag("home-stats");

    return NextResponse.json({
      ok: true,
      seasonId,
      action: "freeze",
      statsFrozenAt: frozenAt,
      ratingVersion: RANKR_RATING_VERSION,
      gamesFrozen: sheetSummary.matchCount,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to update season stats freeze state",
      },
      { status: 500 }
    );
  }
}
