import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { requireAdminOrOperator } from "@/utils/apiAuth";
import { captureStatsDataSnapshot } from "@/utils/adminRecoverySnapshots";
import { normalizeChampionKey } from "@/utils/formatters";
import { sanitizeExternalUrl } from "@/utils/sanitizeUrl";
import { loadAdminStatsContext } from "@/utils/riotStatsServer";
import { fetchLeagueSheetStats } from "@/utils/leagueStats";
import { cleanBanName } from "@/utils/stats/csvParser";
import { compactSheetSummaryForDashboard } from "@/utils/statsOverview";
import { tryCreateServiceClient } from "@/utils/supabase/server";
import { assertSeasonOperatorAccess } from "@/utils/supabase/serverAuth";

export async function GET(req: Request) {
  const guard = await requireAdminOrOperator();
  if (!guard.ok) return guard.response;
  const { auth, supabase } = guard;

  try {
    const { searchParams } = new URL(req.url);
    const requestedSeasonId = searchParams.get("seasonId")?.trim() || null;
    let seasonSlug: string | undefined;

    if (requestedSeasonId) {
      const scope = await assertSeasonOperatorAccess(
        auth,
        supabase,
        requestedSeasonId
      );
      if (!scope.ok) {
        return NextResponse.json({ error: scope.error }, { status: scope.status });
      }
      seasonSlug = scope.season.slug;
    }

    const ctx = await loadAdminStatsContext({
      includeRiotStats: false,
      seasonSlug,
    });
    if (!ctx.authorized) {
      return NextResponse.json(
        { error: "Forbidden for this league." },
        { status: 403 }
      );
    }

    const [summary, scheduleRes] = await Promise.all([
      fetchLeagueSheetStats(ctx.players, ctx.teams, {
        ...ctx.sheetConfig,
        bypassCache: true,
      }),
      ctx.seasonId
        ? supabase
            .from("season_matches")
            .select(
              "division_id, stage, round_number, round_label, scheduled_at, best_of"
            )
            .eq("season_id", ctx.seasonId)
        : Promise.resolve({ data: [] }),
    ]);
    const scheduleMatches = (scheduleRes?.data ?? []) as {
      division_id?: string | null;
      stage: string;
      round_number: number;
      round_label?: string | null;
      scheduled_at: string | null;
      best_of?: number | null;
    }[];
    revalidateTag("public-stats");
    revalidateTag("home-stats");
    return NextResponse.json(
      compactSheetSummaryForDashboard(summary, ctx.divisions, {
        manualWeekGroups: ctx.statsWeekGroups,
        scheduleMatches,
      })
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to load league sheet stats",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const guard = await requireAdminOrOperator();
  if (!guard.ok) return guard.response;
  const { auth, supabase } = guard;

  try {
    const body = (await req.json()) as {
      gameId?: string;
      seasonId?: string | null;
      blueTeam?: string;
      redTeam?: string;
      blueBans?: string[];
      redBans?: string[];
      bluePicks?: string[];
      redPicks?: string[];
      sourceUrl?: string;
    };

    const gameId = String(body.gameId ?? "").trim();
    const blueTeam = String(body.blueTeam ?? "").trim();
    const redTeam = String(body.redTeam ?? "").trim();
    const seasonId = body.seasonId ? String(body.seasonId).trim() : null;

    if (!gameId || !blueTeam || !redTeam) {
      return NextResponse.json(
        { error: "gameId, blueTeam, and redTeam are required." },
        { status: 400 }
      );
    }

    if (!seasonId) {
      if (!auth.isAdmin) {
        return NextResponse.json(
          { error: "seasonId is required for league operators." },
          { status: 400 }
        );
      }
    } else {
      const scope = await assertSeasonOperatorAccess(auth, supabase, seasonId);
      if (!scope.ok) {
        return NextResponse.json({ error: scope.error }, { status: scope.status });
      }
    }

    if (seasonId) {
      const adminDb = tryCreateServiceClient();
      if (adminDb) {
        try {
          await captureStatsDataSnapshot(adminDb, {
            seasonId,
            gameIds: [gameId],
            label: `Pre-Draft Override (Game ${gameId})`,
            createdBy: auth.user.id,
          });
        } catch (snapErr) {
          console.warn(
            "[league-sheet-stats] non-fatal snapshot capture failed:",
            snapErr instanceof Error ? snapErr.message : String(snapErr)
          );
        }
      }
    }

    const cleanBans = (arr: unknown): string[] =>
      Array.isArray(arr)
        ? arr
            .map((x) => cleanBanName(String(x ?? "")))
            .filter((s): s is string => Boolean(s))
        : [];
    const cleanPicks = (arr: unknown): string[] =>
      Array.isArray(arr)
        ? arr.map((x) => String(x ?? "").trim()).filter((s) => s.length > 0)
        : [];

    const blueBans = cleanBans(body.blueBans);
    const redBans = cleanBans(body.redBans);
    const bluePicks = cleanPicks(body.bluePicks);
    const redPicks = cleanPicks(body.redPicks);

    const allBans = [...blueBans, ...redBans];
    const allPicks = [...bluePicks, ...redPicks];
    const seenBan = new Set<string>();
    const dupBans: string[] = [];
    for (const b of allBans) {
      const k = normalizeChampionKey(b);
      if (seenBan.has(k)) dupBans.push(b);
      else seenBan.add(k);
    }
    const seenPick = new Set<string>();
    const dupPicks: string[] = [];
    for (const p of allPicks) {
      const k = normalizeChampionKey(p);
      if (seenPick.has(k)) dupPicks.push(p);
      else seenPick.add(k);
    }
    const overlap = allBans.filter((b) => seenPick.has(normalizeChampionKey(b)));

    if (dupBans.length > 0 || dupPicks.length > 0 || overlap.length > 0) {
      const errs: string[] = [];
      if (overlap.length > 0)
        errs.push(`banned & picked in same game (${overlap.join(", ")})`);
      if (dupBans.length > 0)
        errs.push(`duplicate ban(s) (${dupBans.join(", ")})`);
      if (dupPicks.length > 0)
        errs.push(`duplicate pick(s) (${dupPicks.join(", ")})`);
      return NextResponse.json(
        { error: `Invalid draft: ${errs.join("; ")}.` },
        { status: 400 }
      );
    }

    const { error } = await supabase.from("match_drafts").upsert(
      {
        game_id: gameId,
        season_id: seasonId,
        blue_team: blueTeam,
        red_team: redTeam,
        blue_bans: blueBans,
        red_bans: redBans,
        blue_picks: bluePicks,
        red_picks: redPicks,
        source_url: body.sourceUrl ? sanitizeExternalUrl(body.sourceUrl) : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "game_id" }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    revalidateTag("match-drafts");
    revalidateTag("public-stats");
    revalidateTag("home-stats");

    return NextResponse.json({ ok: true, gameId });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to save match draft",
      },
      { status: 500 }
    );
  }
}
