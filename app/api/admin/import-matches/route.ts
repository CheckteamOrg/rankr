import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";
import { getServiceRoleClient } from "@/utils/moderationServer";
import { captureStatsDataSnapshot } from "@/utils/adminRecoverySnapshots";

interface IncomingParticipantRow {
  game_id: string;
  match_label: string;
  team_name: string;
  player_name: string;
  champion: string;
  role: string;
  side?: string;
  win?: boolean;
  game_length?: number;
  kills?: number;
  deaths?: number;
  assists?: number;
  gold?: number;
  cs?: number;
  damage_dealt?: number;
  vision_score?: number;
  row_order?: number;
}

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
      seasonId?: string;
      rows?: IncomingParticipantRow[];
    };

    const seasonId = String(body.seasonId ?? "").trim();
    const rows = Array.isArray(body.rows) ? body.rows : [];
    if (!seasonId || rows.length === 0) {
      return NextResponse.json(
        { error: "seasonId and non-empty rows are required." },
        { status: 400 }
      );
    }
    if (rows.length > 500) {
      return NextResponse.json(
        { error: "Batch limit exceeded (max 500 participant rows per upload)." },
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
      return NextResponse.json({ error: "Forbidden for this league." }, { status: 403 });
    }

    const insertRows = rows.map((r, idx) => {
      const playerName = String(r.player_name ?? "").trim();
      const champion = String(r.champion ?? "").trim();
      if (!playerName || !champion) {
        throw new Error(`Row ${idx + 1} is missing player_name or champion.`);
      }
      const num = (v: unknown) => {
        const n = Number(v ?? 0);
        return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
      };
      return {
        season_id: seasonId,
        game_id: String(r.game_id ?? `upload-${idx}`).trim(),
        match_label: String(r.match_label ?? r.game_id ?? "Match").trim(),
        team_name: String(r.team_name ?? "").trim() || "Unknown",
        player_name: playerName,
        champion,
        role: String(r.role ?? "mid").trim().toLowerCase(),
        side: String(r.side ?? "Blue").toLowerCase() === "red" ? "Red" : "Blue",
        win: Boolean(r.win),
        game_length: num(r.game_length),
        kills: num(r.kills),
        deaths: num(r.deaths),
        assists: num(r.assists),
        gold: num(r.gold),
        cs: num(r.cs),
        damage_dealt: num(r.damage_dealt),
        vision_score: num(r.vision_score),
        row_order: num(r.row_order ?? idx + 1),
      };
    });

    const gameIds = Array.from(
      new Set(insertRows.map((r) => r.game_id).filter(Boolean))
    );

    if (gameIds.length > 0) {
      const adminDb = getServiceRoleClient();
      if (adminDb) {
        try {
          await captureStatsDataSnapshot(adminDb, {
            seasonId,
            gameIds,
            label: `Pre-Manual Upload (${gameIds.length} game${gameIds.length === 1 ? "" : "s"})`,
            createdBy: auth.user.id,
          });
        } catch {
          // Non-fatal
        }
      }
      const { error: delError } = await supabase
        .from("league_game_participants")
        .delete()
        .eq("season_id", seasonId)
        .in("game_id", gameIds);
      if (delError) {
        return NextResponse.json({ error: delError.message }, { status: 500 });
      }
    }

    const { error } = await supabase
      .from("league_game_participants")
      .insert(insertRows);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    revalidateTag("public-stats");
    revalidateTag("home-stats");

    return NextResponse.json({
      ok: true,
      insertedCount: insertRows.length,
      gamesCount: gameIds.length,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to import match data",
      },
      { status: 500 }
    );
  }
}
