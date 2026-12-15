import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { checkRateLimit } from "@/utils/rateLimit";
import {
  RiotRateLimitError,
  syncPlayerFromRiot,
  type SyncedPlayerInput,
} from "@/utils/riotApi";
import { createClient } from "@/utils/supabase/server";
import {
  assertSeasonOperatorAccess,
  getServerAuthContext,
} from "@/utils/supabase/serverAuth";

export async function POST(request: Request) {
  const apiKey = process.env.RIOT_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "RIOT_API_KEY is not configured in environment variables." },
      { status: 500 }
    );
  }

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

  const rl = checkRateLimit(`riot-sync:${auth.user.id}`, 20, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Too many sync requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const body = (await request.json().catch(() => null)) as {
    seasonId?: string;
    players?: SyncedPlayerInput[];
    matchCount?: number;
  } | null;

  const seasonId = body?.seasonId?.trim() || null;
  if (!auth.isAdmin) {
    if (!seasonId) {
      return NextResponse.json(
        { error: "seasonId is required for league operators." },
        { status: 400 }
      );
    }
    const scope = await assertSeasonOperatorAccess(auth, supabase, seasonId);
    if (!scope.ok) {
      return NextResponse.json({ error: scope.error }, { status: scope.status });
    }
  }

  const rawPlayers = Array.isArray(body?.players) ? body.players.slice(0, 5) : [];
  const matchCount = Math.min(Math.max(Number(body?.matchCount ?? 5), 1), 10);

  if (rawPlayers.length === 0) {
    return NextResponse.json(
      { error: "No players provided in batch." },
      { status: 400 }
    );
  }

  let players = rawPlayers;
  if (!auth.isAdmin && seasonId) {
    const [{ data: seasonDivs }, { data: seasonTeams }] = await Promise.all([
      supabase.from("divisions").select("id").eq("season_id", seasonId),
      supabase.from("teams").select("id").eq("season_id", seasonId),
    ]);
    const allowedDivIds = new Set((seasonDivs ?? []).map((d) => String(d.id)));
    const allowedTeamIds = new Set((seasonTeams ?? []).map((t) => String(t.id)));

    for (const p of rawPlayers) {
      if (p.seasonId && p.seasonId !== seasonId) {
        return NextResponse.json(
          { error: "Player seasonId does not match authorized season." },
          { status: 403 }
        );
      }
      if (p.divisionId && !allowedDivIds.has(p.divisionId)) {
        return NextResponse.json(
          { error: "Player divisionId does not belong to authorized season." },
          { status: 403 }
        );
      }
      if (p.teamId && !allowedTeamIds.has(p.teamId)) {
        return NextResponse.json(
          { error: "Player teamId does not belong to authorized season." },
          { status: 403 }
        );
      }
    }
    players = rawPlayers.map((p) => ({ ...p, seasonId }));
  }

  const results = [];
  try {
    for (const player of players) {
      const synced = await syncPlayerFromRiot(player, apiKey, matchCount);
      if (synced.sync_error) {
        console.warn("[riot-sync] player_error", {
          riotId: synced.riot_id,
          error: synced.sync_error,
        });
      } else {
        console.info("[riot-sync] player_ok", {
          riotId: synced.riot_id,
          solo: synced.solo_tier
            ? `${synced.solo_tier} ${synced.solo_rank ?? ""} ${
                synced.solo_lp ?? 0
              }LP`
            : "Unranked",
          matches: synced.matches.length,
        });
      }
      results.push(synced);
    }
  } catch (err) {
    if (err instanceof RiotRateLimitError) {
      console.warn("[riot-sync] rate_limited", {
        retryAfterSeconds: err.retryAfterSeconds,
      });
      if (results.length > 0) {
        const okResults = results.filter((r) => !r.sync_error);
        const errResults = results.filter((r) => Boolean(r.sync_error));
        if (okResults.length > 0) {
          await supabase
            .from("riot_player_stats")
            .upsert(okResults, { onConflict: "player_key" });
          revalidateTag("public-stats");
          revalidateTag("home-stats");
        }
        if (errResults.length > 0) {
          await Promise.all(
            errResults.map((r) =>
              supabase
                .from("riot_player_stats")
                .update({ sync_error: r.sync_error })
                .eq("player_key", r.player_key)
            )
          );
        }
      }
      return NextResponse.json(
        {
          error: err.message,
          retryAfterSeconds: err.retryAfterSeconds,
        },
        { status: 429 }
      );
    }
    throw err;
  }

  const okResults = results.filter((r) => !r.sync_error);
  const errResults = results.filter((r) => Boolean(r.sync_error));

  let upsertErr: { message: string; code?: string } | null = null;
  if (okResults.length > 0) {
    const res = await supabase
      .from("riot_player_stats")
      .upsert(okResults, { onConflict: "player_key" });
    upsertErr = res.error;
  }

  if (!upsertErr && okResults.length > 0) {
    revalidateTag("public-stats");
    revalidateTag("home-stats");
  }

  if (!upsertErr && errResults.length > 0) {
    await Promise.all(
      errResults.map((r) =>
        supabase
          .from("riot_player_stats")
          .update({ sync_error: r.sync_error })
          .eq("player_key", r.player_key)
      )
    );
  }

  if (upsertErr) {
    return NextResponse.json(
      {
        error: `Supabase cache error: ${upsertErr.message}`,
        needsMigration:
          upsertErr.message.includes("riot_player_stats") ||
          upsertErr.code === "42P01",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, results });
}
