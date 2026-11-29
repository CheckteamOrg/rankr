import { NextResponse } from "next/server";
import { getServiceRoleClient } from "@/utils/moderationServer";
import { ingestRiotMatchById } from "@/utils/riotMatchIngest";
import { createClient } from "@/utils/supabase/server";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";

export async function POST(req: Request) {
  const [auth, supabase] = await Promise.all([
    getServerAuthContext(),
    createClient(),
  ]);

  if (!auth.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!auth.isAdmin && !auth.isOperator) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const adminDb = getServiceRoleClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: "Server configuration missing service role." },
      { status: 500 }
    );
  }

  try {
    const body = (await req.json()) as {
      seasonId?: string;
      riotMatchId?: string;
      matchId?: string;
      gameNumber?: number;
      matchLabel?: string;
      tournamentCodeId?: string;
    };

    const seasonId = String(body.seasonId ?? "").trim();
    const riotMatchId = String(body.riotMatchId ?? "").trim();
    if (!seasonId || !riotMatchId) {
      return NextResponse.json(
        { error: "seasonId and riotMatchId are required." },
        { status: 400 }
      );
    }

    const { data: season } = await supabase
      .from("seasons")
      .select("id, league_id")
      .eq("id", seasonId)
      .maybeSingle();

    if (!season) {
      return NextResponse.json({ error: "Season not found." }, { status: 404 });
    }

    if (
      !auth.isAdmin &&
      !auth.operatorLeagueIds.includes(String(season.league_id))
    ) {
      return NextResponse.json(
        { error: "Forbidden for this league." },
        { status: 403 }
      );
    }

    const result = await ingestRiotMatchById({
      adminDb,
      riotMatchId,
      seasonId,
      matchId: body.matchId ?? null,
      gameNumber: body.gameNumber ?? null,
      matchLabel: body.matchLabel ?? null,
      source: body.tournamentCodeId ? "riot_tournament_v5" : "riot_match_v5",
    });

    if (body.tournamentCodeId) {
      await adminDb
        .from("tournament_codes")
        .update({
          status: "completed",
          riot_game_id: result.gameId,
          ingested_at: new Date().toISOString(),
          ingest_error: null,
        })
        .eq("id", body.tournamentCodeId);
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to ingest Riot match",
      },
      { status: 500 }
    );
  }
}
