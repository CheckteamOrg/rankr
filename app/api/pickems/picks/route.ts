import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import type { SeasonMatch } from "@/types/database";
import { parseJsonBody } from "@/utils/apiAuth";
import {
  isMatchPickLocked,
  validateSeriesScorePick,
} from "@/utils/pickemsScoring";
import { requirePickemParticipant } from "@/utils/pickemsServer";

interface PickItemInput {
  matchId?: string;
  pickedTeamId?: string;
  pickedScoreA?: number | null;
  pickedScoreB?: number | null;
}

interface SaveMatchPicksBody {
  seasonId?: string;
  picks?: PickItemInput[];
}

export async function POST(req: Request) {
  const body = await parseJsonBody<SaveMatchPicksBody>(req, "api/pickems/picks");
  if (!body || !body.seasonId) {
    return NextResponse.json(
      { error: "seasonId and picks array are required." },
      { status: 400 }
    );
  }

  const guard = await requirePickemParticipant(body.seasonId);
  if (!guard.ok) return guard.response;
  const { auth, serviceSupabase, season, config } = guard;

  if (!Array.isArray(body.picks) || body.picks.length === 0 || body.picks.length > 100) {
    return NextResponse.json(
      { error: "Provide between 1 and 100 picks per request." },
      { status: 400 }
    );
  }

  if (!config.match_pickems_enabled) {
    return NextResponse.json(
      { error: "Match pick'ems are disabled for this season." },
      { status: 403 }
    );
  }

  const { data: seasonMatches, error: matchErr } = await serviceSupabase
    .from("season_matches")
    .select("*")
    .eq("season_id", season.id);

  if (matchErr) {
    return NextResponse.json(
      { error: "Failed to load season matches." },
      { status: 500 }
    );
  }

  const allMatches = (seasonMatches ?? []) as SeasonMatch[];
  const matchById = new Map(allMatches.map((m) => [m.id, m]));
  const nowMs = Date.now();

  const rowsToUpsert: Array<{
    season_id: string;
    division_id: string | null;
    match_id: string;
    user_id: string;
    picked_team_id: string;
    picked_score_a: number | null;
    picked_score_b: number | null;
    updated_at: string;
  }> = [];
  const lockedMatchIds: string[] = [];
  const nowIso = new Date(nowMs).toISOString();

  for (const item of body.picks) {
    const matchId = typeof item.matchId === "string" ? item.matchId.trim() : "";
    const pickedTeamId =
      typeof item.pickedTeamId === "string" ? item.pickedTeamId.trim() : "";
    const match = matchById.get(matchId);
    if (!match) {
      return NextResponse.json(
        { error: `Unknown match: ${matchId}` },
        { status: 400 }
      );
    }

    const lock = isMatchPickLocked({
      match,
      allMatches,
      config,
      isSeasonArchived: Boolean(season.is_archived),
      nowMs,
    });
    if (lock.locked) {
      lockedMatchIds.push(matchId);
      continue;
    }

    if (
      pickedTeamId !== match.team_a_id &&
      pickedTeamId !== match.team_b_id
    ) {
      return NextResponse.json(
        { error: `Invalid team selection for match ${matchId}.` },
        { status: 400 }
      );
    }

    const scoreCheck = validateSeriesScorePick({
      bestOf: match.best_of ?? 1,
      pickedTeamId,
      teamAId: match.team_a_id,
      teamBId: match.team_b_id,
      scoreA: item.pickedScoreA,
      scoreB: item.pickedScoreB,
    });
    if (!scoreCheck.ok) {
      return NextResponse.json({ error: scoreCheck.error }, { status: 400 });
    }

    rowsToUpsert.push({
      season_id: season.id,
      division_id: match.division_id,
      match_id: match.id,
      user_id: auth.user.id,
      picked_team_id: pickedTeamId,
      picked_score_a: scoreCheck.scoreA,
      picked_score_b: scoreCheck.scoreB,
      updated_at: nowIso,
    });
  }

  if (rowsToUpsert.length === 0 && lockedMatchIds.length > 0) {
    return NextResponse.json(
      {
        error: "All selected matches are locked.",
        lockedMatchIds,
      },
      { status: 409 }
    );
  }

  const { error: upsertErr } = await serviceSupabase
    .from("pickem_match_picks")
    .upsert(rowsToUpsert, { onConflict: "user_id,match_id" });

  if (upsertErr) {
    return NextResponse.json(
      { error: "Failed to save picks." },
      { status: 500 }
    );
  }

  revalidateTag("pickems-data");

  return NextResponse.json({
    savedCount: rowsToUpsert.length,
    lockedMatchIds,
  });
}
