import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { tryCreateServiceClient } from "@/utils/supabase/server";
import { ingestRiotMatchById } from "@/utils/riotMatchIngest";

function safeSecretEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Callback endpoint for Riot Tournament-V5 post-game webhooks.
 * Expects `x-rankr-webhook-secret` header (or `Authorization: Bearer <secret>`).
 */
export async function POST(req: Request) {
  const expectedSecret = process.env.RIOT_TOURNAMENT_WEBHOOK_SECRET?.trim();
  const bearerHeader = req.headers.get("authorization") ?? "";
  const bearerSecret = bearerHeader.toLowerCase().startsWith("bearer ")
    ? bearerHeader.slice(7).trim()
    : "";
  const providedSecret =
    req.headers.get("x-rankr-webhook-secret")?.trim() || bearerSecret;

  if (
    !expectedSecret ||
    !providedSecret ||
    !safeSecretEqual(providedSecret, expectedSecret)
  ) {
    return NextResponse.json({ error: "Unauthorized webhook" }, { status: 401 });
  }

  try {
    const payload = (await req.json()) as {
      gameId?: number | string;
      shortCode?: string;
      metaData?: string;
    };

    const gameId = payload.gameId ? String(payload.gameId) : null;
    const shortCode = payload.shortCode ? String(payload.shortCode) : null;
    if (!gameId && !shortCode) {
      return NextResponse.json(
        { error: "Invalid callback payload" },
        { status: 400 }
      );
    }

    const adminDb = tryCreateServiceClient();
    if (!adminDb) {
      return NextResponse.json(
        { error: "Webhook service role not configured" },
        { status: 500 }
      );
    }

    if (!shortCode) {
      return NextResponse.json({ ok: true, receivedGameId: gameId, ignored: "no_short_code" });
    }

    const { data: codeRows, error: lookupErr } = await adminDb
      .from("tournament_codes")
      .select(
        "id, match_id, game_number, status, riot_game_id, ingested_at, ingest_error"
      )
      .eq("code", shortCode)
      .order("created_at", { ascending: false })
      .limit(1);

    if (lookupErr) {
      console.error("[riot-tournament-webhook] lookup failed:", lookupErr.message);
      return NextResponse.json(
        { error: "Failed to look up tournament code" },
        { status: 500 }
      );
    }
    const codeRow = codeRows?.[0] ?? null;
    if (!codeRow) {
      return NextResponse.json(
        { error: "Tournament code not found" },
        { status: 404 }
      );
    }

    if (codeRow.status === "superseded") {
      return NextResponse.json({ ok: true, ignored: "superseded" });
    }

    if (
      codeRow.status === "completed" &&
      (codeRow.ingested_at || !codeRow.ingest_error)
    ) {
      return NextResponse.json({ ok: true, deduplicated: true });
    }

    const { data: claimedRows, error: updErr } = await adminDb
      .from("tournament_codes")
      .update({
        status: "completed",
        riot_game_id: gameId,
        ingest_error: null,
      })
      .eq("id", codeRow.id)
      .eq("status", codeRow.status)
      .is("ingested_at", null)
      .select("id");
    if (updErr) {
      console.error("[riot-tournament-webhook] claim failed:", updErr.message);
      return NextResponse.json(
        { error: "Failed to update tournament code" },
        { status: 500 }
      );
    }
    if (!claimedRows || claimedRows.length === 0) {
      return NextResponse.json({ ok: true, deduplicated: true });
    }

    if (!gameId) {
      return NextResponse.json({ ok: true, ingested: false, reason: "missing_game_id" });
    }

    const { data: matchRow } = await adminDb
      .from("season_matches")
      .select("id, season_id, round_label")
      .eq("id", codeRow.match_id)
      .maybeSingle();

    if (!matchRow) {
      return NextResponse.json({
        ok: true,
        receivedGameId: gameId,
        ingested: false,
        reason: "match_not_found",
      });
    }

    try {
      const result = await ingestRiotMatchById({
        adminDb,
        riotMatchId: gameId,
        seasonId: String(matchRow.season_id),
        matchId: matchRow.id,
        gameNumber: codeRow.game_number,
        matchLabel: `${matchRow.round_label} - Game ${codeRow.game_number}`,
        source: "riot_tournament_v5",
      });

      await adminDb
        .from("tournament_codes")
        .update({
          ingested_at: new Date().toISOString(),
          ingest_error: null,
        })
        .eq("id", codeRow.id);

      return NextResponse.json({
        ok: true,
        receivedGameId: gameId,
        ingested: true,
        result,
      });
    } catch (ingestErr) {
      const msg =
        ingestErr instanceof Error ? ingestErr.message : "Match-V5 ingest failed";
      await adminDb
        .from("tournament_codes")
        .update({ ingest_error: msg })
        .eq("id", codeRow.id);

      // Return 200 so Riot does not disable the webhook; error is recorded for one-click retry
      return NextResponse.json({
        ok: true,
        receivedGameId: gameId,
        ingested: false,
        ingestError: msg,
      });
    }
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Webhook processing failed",
      },
      { status: 500 }
    );
  }
}
