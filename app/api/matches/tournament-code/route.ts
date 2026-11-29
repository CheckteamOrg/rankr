import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { getServiceRoleClient } from "@/utils/moderationServer";
import { captureStatsDataSnapshot } from "@/utils/adminRecoverySnapshots";
import { generateTournamentCodeForMatch } from "@/utils/riotTournamentApi";
import { createClient } from "@/utils/supabase/server";
import {
  getCaptainTeamIds,
  getServerAuthContext,
} from "@/utils/supabase/serverAuth";

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

export async function GET(req: Request) {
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

  const url = new URL(req.url);
  const matchId = url.searchParams.get("matchId")?.trim() ?? "";
  if (!matchId) {
    return NextResponse.json({ error: "matchId is required." }, { status: 400 });
  }

  const { data: match } = await supabase
    .from("season_matches")
    .select("id, seasons ( league_id )")
    .eq("id", matchId)
    .maybeSingle();

  if (!match) {
    return NextResponse.json({ error: "Match not found." }, { status: 404 });
  }

  const seasonObj = Array.isArray(match.seasons)
    ? match.seasons[0]
    : match.seasons;
  const leagueId = String(
    (seasonObj as { league_id?: string } | null)?.league_id ?? ""
  );
  if (
    !auth.isAdmin &&
    (!leagueId || !auth.operatorLeagueIds.includes(leagueId))
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const adminDb = getServiceRoleClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: "Server configuration missing service role." },
      { status: 500 }
    );
  }

  const { data: codes, error } = await adminDb
    .from("tournament_codes")
    .select("*")
    .eq("match_id", matchId)
    .neq("status", "superseded")
    .order("game_number", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ codes: codes ?? [] });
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

  const adminDb = getServiceRoleClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: "Server configuration missing service role." },
      { status: 500 }
    );
  }

  try {
    const body = (await req.json()) as {
      matchId?: string;
      gameNumber?: number;
      regenerate?: boolean;
      forceReplaceCompleted?: boolean;
    };

    const matchId = String(body.matchId ?? "").trim();
    const rawGameNum = Number(body.gameNumber ?? 1);
    const gameNumber = Number.isFinite(rawGameNum)
      ? Math.max(1, Math.min(7, Math.trunc(rawGameNum)))
      : 1;
    const regenerate = Boolean(body.regenerate);
    const forceReplaceCompleted = Boolean(body.forceReplaceCompleted);

    if (!matchId) {
      return NextResponse.json(
        { error: "matchId is required." },
        { status: 400 }
      );
    }

    const [{ data: match, error: matchErr }, captainTeamIds] = await Promise.all([
      supabase
        .from("season_matches")
        .select(
          "id, season_id, stage, round_number, round_label, scheduled_at, status, team_a_id, team_b_id, seasons ( id, league_id, name, riot_tournament_id )"
        )
        .eq("id", matchId)
        .maybeSingle(),
      getCaptainTeamIds(supabase, auth.discordId, auth),
    ]);

    const hasAnyCodeRole =
      auth.isAdmin ||
      auth.operatorLeagueIds.length > 0 ||
      captainTeamIds.length > 0;
    if (!hasAnyCodeRole) {
      return NextResponse.json(
        {
          error:
            "Only site admins, league operators, or assigned team captains can generate tournament codes.",
        },
        { status: 403 }
      );
    }

    if (matchErr || !match) {
      return NextResponse.json(
        { error: matchErr?.message || "Match not found." },
        { status: 404 }
      );
    }

    const seasonObj = Array.isArray(match.seasons)
      ? match.seasons[0]
      : match.seasons;
    const leagueId = String(
      (seasonObj as { league_id?: string } | null)?.league_id ?? ""
    );

    const isLeagueOperator =
      auth.isAdmin ||
      (Boolean(leagueId) && auth.operatorLeagueIds.includes(leagueId));
    const isMatchCaptain =
      (match.team_a_id && captainTeamIds.includes(match.team_a_id)) ||
      (match.team_b_id && captainTeamIds.includes(match.team_b_id));

    if (!isLeagueOperator && !isMatchCaptain) {
      return NextResponse.json(
        {
          error:
            "Only site admins, league operators, or assigned team captains can generate tournament codes.",
        },
        { status: 403 }
      );
    }

    // Captains may only generate codes for their current spotlight match
    if (!isLeagueOperator) {
      if (match.status === "completed") {
        return NextResponse.json(
          { error: "Cannot generate codes for a completed match." },
          { status: 403 }
        );
      }
      const capTeamId =
        match.team_a_id && captainTeamIds.includes(match.team_a_id)
          ? match.team_a_id
          : match.team_b_id;
      if (capTeamId) {
        const { data: teamMatches } = await supabase
          .from("season_matches")
          .select("id, stage, round_number, scheduled_at, status")
          .eq("season_id", match.season_id)
          .or(`team_a_id.eq.${capTeamId},team_b_id.eq.${capTeamId}`)
          .neq("status", "completed");

        const sorted = (teamMatches ?? []).sort((a, b) => {
          if (a.stage !== b.stage) return a.stage === "regular" ? -1 : 1;
          if (a.scheduled_at && b.scheduled_at) {
            const diff = Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at);
            if (!Number.isNaN(diff) && diff !== 0) return diff;
          } else if (a.scheduled_at && !b.scheduled_at) return -1;
          else if (!a.scheduled_at && b.scheduled_at) return 1;
          return a.round_number - b.round_number;
        });

        const now = Date.now();
        const spotlight = sorted.find((m, idx) => {
          if (!m.scheduled_at) return true;
          const start = Date.parse(m.scheduled_at);
          if (Number.isNaN(start)) return true;
          const nextDated = sorted.slice(idx + 1).find((n) => n.scheduled_at);
          const nextStart = nextDated?.scheduled_at
            ? Date.parse(nextDated.scheduled_at)
            : null;
          let expiry = start + SIX_HOURS_MS;
          if (nextStart !== null && !Number.isNaN(nextStart)) {
            expiry =
              nextStart - SIX_HOURS_MS > start
                ? Math.min(start + SIX_HOURS_MS, nextStart - SIX_HOURS_MS)
                : nextStart;
          }
          return now <= expiry;
        });

        if (!spotlight || spotlight.id !== match.id) {
          return NextResponse.json(
            {
              error:
                "Captains can only generate tournament codes for their current spotlight match.",
            },
            { status: 403 }
          );
        }
      }
    }

    const { data: existing } = await adminDb
      .from("tournament_codes")
      .select("*")
      .eq("match_id", matchId)
      .eq("game_number", gameNumber)
      .neq("status", "superseded")
      .maybeSingle();

    if (!regenerate) {
      if (existing) {
        return NextResponse.json({
          codeRow: existing,
          isStub: existing.provider === "placeholder",
        });
      }
    } else if (!isLeagueOperator) {
      return NextResponse.json(
        { error: "Only operators or admins can regenerate an existing code." },
        { status: 403 }
      );
    } else if (existing?.status === "completed" && !forceReplaceCompleted) {
      return NextResponse.json(
        {
          error:
            "This game already has completed stats. Pass forceReplaceCompleted to replace it.",
          requiresForce: true,
          existingGameId: existing.riot_game_id,
        },
        { status: 409 }
      );
    }

    const [{ data: teamA }, { data: teamB }] = await Promise.all([
      match.team_a_id
        ? supabase.from("teams").select("name").eq("id", match.team_a_id).maybeSingle()
        : Promise.resolve({ data: null }),
      match.team_b_id
        ? supabase.from("teams").select("name").eq("id", match.team_b_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const existingSeasonRiotTournamentId =
      (seasonObj as { riot_tournament_id?: string | null } | null)
        ?.riot_tournament_id ?? null;
    const seasonName =
      (seasonObj as { name?: string | null } | null)?.name ?? undefined;

    const generated = await generateTournamentCodeForMatch({
      matchId,
      gameNumber,
      seasonId: String(match.season_id),
      roundLabel: String(match.round_label || "Match"),
      teamAName: teamA?.name || "Blue",
      teamBName: teamB?.name || "Red",
      seasonName,
      existingRiotTournamentId: existingSeasonRiotTournamentId,
    });

    if (
      generated.provider === "riot_tournament_v5" &&
      generated.riotTournamentId &&
      !existingSeasonRiotTournamentId
    ) {
      await adminDb
        .from("seasons")
        .update({ riot_tournament_id: generated.riotTournamentId })
        .eq("id", match.season_id)
        .is("riot_tournament_id", null);
    }

    if (regenerate && existing) {
      const { error: supErr } = await adminDb
        .from("tournament_codes")
        .update({
          status: "superseded",
          superseded_at: new Date().toISOString(),
        })
        .eq("id", existing.id);
      if (supErr) {
        return NextResponse.json({ error: supErr.message }, { status: 500 });
      }
      if (forceReplaceCompleted && existing.riot_game_id) {
        try {
          await captureStatsDataSnapshot(adminDb, {
            seasonId: String(match.season_id),
            gameIds: [existing.riot_game_id],
            label: `Pre-Code Re-issue (Game ${existing.riot_game_id})`,
            createdBy: auth.user.id,
          });
        } catch {
          // Non-fatal
        }
        await adminDb
          .from("league_game_participants")
          .delete()
          .eq("season_id", match.season_id)
          .eq("game_id", existing.riot_game_id);
        revalidateTag("public-stats");
        revalidateTag("home-stats");
      }
    }

    const { data: inserted, error: insErr } = await adminDb
      .from("tournament_codes")
      .insert({
        match_id: matchId,
        game_number: gameNumber,
        code: generated.code,
        provider: generated.provider,
        riot_tournament_id: generated.riotTournamentId,
        status: "generated",
        created_by: auth.user.id,
      })
      .select("*")
      .single();

    if (insErr) {
      if (insErr.code === "23505") {
        const { data: winner } = await adminDb
          .from("tournament_codes")
          .select("*")
          .eq("match_id", matchId)
          .eq("game_number", gameNumber)
          .neq("status", "superseded")
          .maybeSingle();
        if (winner) {
          return NextResponse.json({
            codeRow: winner,
            isStub: winner.provider === "placeholder",
          });
        }
      }
      return NextResponse.json({ error: insErr.message }, { status: 500 });
    }

    return NextResponse.json({
      codeRow: inserted,
      isStub: inserted.provider === "placeholder",
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to generate tournament code",
      },
      { status: 500 }
    );
  }
}
