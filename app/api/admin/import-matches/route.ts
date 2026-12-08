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
  double_kills?: number;
  triple_kills?: number;
  quadra_kills?: number;
  penta_kills?: number;
  solo_kills?: number;
  first_blood?: boolean;
  team_kills?: number;
  damage_taken?: number;
  damage_mitigated?: number;
  cc_score?: number;
  wards_placed?: number;
  wards_destroyed?: number;
  control_wards_bought?: number;
  damage_to_objectives?: number;
  damage_to_turrets?: number;
  dragons?: number;
  barons?: number;
  largest_killing_spree?: number;
  gold_diff_15?: number;
  turret_plates?: number;
  objectives_stolen?: number;
  question_pings?: number;
  flash_key?: "D" | "F" | string | null;
  gold_at_10?: number | null;
  gold_at_15?: number | null;
  gold_at_20?: number | null;
  cs_at_10?: number | null;
  cs_at_15?: number | null;
  cs_diff_15?: number | null;
  xp_diff_15?: number | null;
  source?: string;
  row_order?: number;
}

function normalizeRole(raw: unknown): string {
  const r = String(raw ?? "").trim().toLowerCase();
  if (r === "top") return "top";
  if (r === "jg" || r === "jungle") return "jungle";
  if (r === "mid" || r === "middle") return "mid";
  if (r === "bot" || r === "bottom" || r === "adc") return "bot";
  if (r === "sup" || r === "supp" || r === "support" || r === "utility") return "support";
  return r || "mid";
}

function nonNegInt(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}

function signedInt(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function optionalNonNegInt(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : null;
}

function optionalSignedInt(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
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
    if (rows.length > 1000) {
      return NextResponse.json(
        { error: "Batch limit exceeded (max 1000 participant rows per upload)." },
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

    const skippedRows: { row: number; reason: string }[] = [];
    const dedupMap = new Map<string, ReturnType<typeof buildRow>>();
    let inBatchDeduplicatedCount = 0;

    function buildRow(r: IncomingParticipantRow, idx: number) {
      const playerName = String(r.player_name ?? "").trim();
      const champion = String(r.champion ?? "").trim();
      const side = String(r.side ?? "Blue").toLowerCase() === "red" ? "Red" : "Blue";
      const flashRaw = String(r.flash_key ?? "").trim().toUpperCase();
      const flashKey = flashRaw === "D" || flashRaw === "F" ? flashRaw : null;

      return {
        season_id: seasonId,
        game_id: String(r.game_id ?? `upload-${idx}`).trim(),
        match_label: String(r.match_label ?? r.game_id ?? "Match").trim(),
        team_name: String(r.team_name ?? "").trim() || "Unknown",
        player_name: playerName,
        champion,
        role: normalizeRole(r.role),
        side,
        win: Boolean(r.win),
        game_length: nonNegInt(r.game_length),
        kills: nonNegInt(r.kills),
        deaths: nonNegInt(r.deaths),
        assists: nonNegInt(r.assists),
        gold: nonNegInt(r.gold),
        cs: nonNegInt(r.cs),
        damage_dealt: nonNegInt(r.damage_dealt),
        vision_score: nonNegInt(r.vision_score),
        double_kills: nonNegInt(r.double_kills),
        triple_kills: nonNegInt(r.triple_kills),
        quadra_kills: nonNegInt(r.quadra_kills),
        penta_kills: nonNegInt(r.penta_kills),
        solo_kills: nonNegInt(r.solo_kills),
        first_blood: Boolean(r.first_blood),
        team_kills: nonNegInt(r.team_kills),
        damage_taken: nonNegInt(r.damage_taken),
        damage_mitigated: nonNegInt(r.damage_mitigated),
        cc_score: nonNegInt(r.cc_score),
        wards_placed: nonNegInt(r.wards_placed),
        wards_destroyed: nonNegInt(r.wards_destroyed),
        control_wards_bought: nonNegInt(r.control_wards_bought),
        damage_to_objectives: nonNegInt(r.damage_to_objectives),
        damage_to_turrets: nonNegInt(r.damage_to_turrets),
        dragons: nonNegInt(r.dragons),
        barons: nonNegInt(r.barons),
        largest_killing_spree: nonNegInt(r.largest_killing_spree),
        gold_diff_15: signedInt(r.gold_diff_15),
        turret_plates: nonNegInt(r.turret_plates),
        objectives_stolen: nonNegInt(r.objectives_stolen),
        question_pings: nonNegInt(r.question_pings),
        flash_key: flashKey,
        gold_at_10: optionalNonNegInt(r.gold_at_10),
        gold_at_15: optionalNonNegInt(r.gold_at_15),
        gold_at_20: optionalNonNegInt(r.gold_at_20),
        cs_at_10: optionalNonNegInt(r.cs_at_10),
        cs_at_15: optionalNonNegInt(r.cs_at_15),
        cs_diff_15: optionalSignedInt(r.cs_diff_15),
        xp_diff_15: optionalSignedInt(r.xp_diff_15),
        source: String(r.source ?? "manual_csv").trim() || "manual_csv",
        row_order: nonNegInt(r.row_order ?? idx + 1),
      };
    }

    rows.forEach((r, idx) => {
      const playerName = String(r.player_name ?? "").trim();
      const champion = String(r.champion ?? "").trim();
      if (!playerName || !champion) {
        skippedRows.push({
          row: idx + 1,
          reason: !playerName ? "Missing player_name" : "Missing champion",
        });
        return;
      }
      const built = buildRow(r, idx);
      const dedupKey = `${built.game_id}::${built.player_name.toLowerCase()}`;
      if (dedupMap.has(dedupKey)) {
        inBatchDeduplicatedCount += 1;
      }
      dedupMap.set(dedupKey, built);
    });

    const insertRows = Array.from(dedupMap.values());
    if (insertRows.length === 0) {
      return NextResponse.json(
        {
          error: "No valid rows to import.",
          skippedRows,
        },
        { status: 400 }
      );
    }

    // Backfill team_kills per (game_id, side) when omitted in CSV
    const teamKillSums = new Map<string, number>();
    for (const r of insertRows) {
      const k = `${r.game_id}::${r.side}`;
      teamKillSums.set(k, (teamKillSums.get(k) ?? 0) + r.kills);
    }
    for (const r of insertRows) {
      if (r.team_kills === 0) {
        r.team_kills = teamKillSums.get(`${r.game_id}::${r.side}`) ?? 0;
      }
    }

    const gameIds = Array.from(
      new Set(insertRows.map((r) => r.game_id).filter(Boolean))
    );

    let replacedGameIds: string[] = [];
    let snapshotSaved = false;
    const snapshotLabel = `Pre-Manual Upload (${gameIds.length} game${gameIds.length === 1 ? "" : "s"})`;

    if (gameIds.length > 0) {
      const { data: existingRows } = await supabase
        .from("league_game_participants")
        .select("game_id")
        .eq("season_id", seasonId)
        .in("game_id", gameIds);

      replacedGameIds = Array.from(
        new Set(
          (existingRows ?? [])
            .map((r) => String(r.game_id ?? "").trim())
            .filter(Boolean)
        )
      );

      const adminDb = getServiceRoleClient();
      if (adminDb) {
        try {
          await captureStatsDataSnapshot(adminDb, {
            seasonId,
            gameIds,
            label: snapshotLabel,
            createdBy: auth.user.id,
          });
          snapshotSaved = true;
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

    const replacedGamesCount = replacedGameIds.length;
    const newGamesCount = Math.max(0, gameIds.length - replacedGamesCount);

    return NextResponse.json({
      ok: true,
      insertedCount: insertRows.length,
      gamesCount: gameIds.length,
      newGamesCount,
      replacedGamesCount,
      replacedGameIds,
      inBatchDeduplicatedCount,
      skippedRows,
      snapshotSaved,
      snapshotLabel,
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
