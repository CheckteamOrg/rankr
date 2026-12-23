import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import type { CrystalBallQuestion, SeasonPlayer, Team } from "@/types/database";
import { parseJsonBody } from "@/utils/apiAuth";
import { getChampionCatalog } from "@/utils/championData";
import { isCrystalBallLocked } from "@/utils/pickemsCrystalBall";
import { requirePickemParticipant } from "@/utils/pickemsServer";

interface CrystalBallPickInput {
  questionId?: string;
  pickedValue?: string;
}

interface SaveCrystalBallBody {
  seasonId?: string;
  picks?: CrystalBallPickInput[];
}

export async function POST(req: Request) {
  const body = await parseJsonBody<SaveCrystalBallBody>(
    req,
    "api/pickems/crystal-ball"
  );
  if (!body || !body.seasonId) {
    return NextResponse.json(
      { error: "seasonId and picks array are required." },
      { status: 400 }
    );
  }

  const guard = await requirePickemParticipant(body.seasonId);
  if (!guard.ok) return guard.response;
  const { auth, serviceSupabase, season, config } = guard;

  if (!Array.isArray(body.picks) || body.picks.length === 0 || body.picks.length > 60) {
    return NextResponse.json(
      { error: "Provide between 1 and 60 Crystal Ball picks." },
      { status: 400 }
    );
  }

  if (!config.crystal_ball_enabled) {
    return NextResponse.json(
      { error: "Crystal Ball is disabled for this season." },
      { status: 403 }
    );
  }

  const nowMs = Date.now();
  const globalLock = isCrystalBallLocked({
    preseasonLockAt: config.preseason_lock_at,
    crystalBallFinalizedAt: config.crystal_ball_finalized_at,
    isSeasonArchived: Boolean(season.is_archived),
    nowMs,
  });
  if (globalLock.locked) {
    return NextResponse.json(
      { error: globalLock.reason ?? "Crystal Ball is locked." },
      { status: 409 }
    );
  }

  const [qRes, divRes, playerRes] = await Promise.all([
    serviceSupabase
      .from("crystal_ball_questions")
      .select("*")
      .eq("season_id", season.id),
    serviceSupabase
      .from("divisions")
      .select("id")
      .eq("season_id", season.id),
    serviceSupabase
      .from("season_players")
      .select("id, division_id, name, role")
      .eq("season_id", season.id)
      .eq("is_active", true),
  ]);

  const questions = (qRes.data ?? []) as CrystalBallQuestion[];
  const qById = new Map(questions.map((q) => [q.id, q]));

  const divIds = (divRes.data ?? []).map((d) => String(d.id));
  const teamsRes =
    divIds.length > 0
      ? await serviceSupabase
          .from("teams")
          .select("id, division_id, name")
          .in("division_id", divIds)
          .eq("is_active", true)
      : { data: [] as Team[] };
  const teams = (teamsRes.data ?? []) as Pick<Team, "id" | "division_id" | "name">[];
  const teamById = new Map(teams.map((t) => [t.id, t]));

  const players = (playerRes.data ?? []) as Pick<
    SeasonPlayer,
    "id" | "division_id" | "name" | "role"
  >[];
  const playerLabelByKey = new Map<string, { label: string; divisionId: string | null }>();
  for (const p of players) {
    const key = p.name.trim().toLowerCase();
    playerLabelByKey.set(key, { label: p.name, divisionId: p.division_id });
    playerLabelByKey.set(p.id, { label: p.name, divisionId: p.division_id });
  }

  // Also include players from league_game_participants for stats-synced playerKeys
  const { data: participantRows } = await serviceSupabase
    .from("league_game_participants")
    .select("player_name")
    .eq("season_id", season.id)
    .limit(1000);
  for (const r of participantRows ?? []) {
    const raw = String(r.player_name ?? "").trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (!playerLabelByKey.has(key)) {
      playerLabelByKey.set(key, { label: raw, divisionId: null });
    }
  }

  let championMap: Map<string, string> | null = null;
  const needsChamps = body.picks.some((p) => {
    const q = p.questionId ? qById.get(p.questionId) : null;
    return q?.answer_type === "champion";
  });
  if (needsChamps) {
    const catalog = await getChampionCatalog().catch(() => null);
    championMap = new Map();
    for (const c of catalog?.champions ?? []) {
      championMap.set(c.name.toLowerCase(), c.name);
      championMap.set(c.id.toLowerCase(), c.name);
    }
  }

  const nowIso = new Date(nowMs).toISOString();
  const rowsToUpsert: Array<{
    season_id: string;
    question_id: string;
    user_id: string;
    picked_value: string;
    picked_label_snapshot: string;
    updated_at: string;
  }> = [];
  const lockedQuestionIds: string[] = [];

  for (const item of body.picks) {
    const qId = typeof item.questionId === "string" ? item.questionId.trim() : "";
    const rawVal =
      typeof item.pickedValue === "string" ? item.pickedValue.trim() : "";
    const q = qById.get(qId);
    if (!q) {
      return NextResponse.json(
        { error: `Unknown question: ${qId}` },
        { status: 400 }
      );
    }
    if (q.is_locked) {
      lockedQuestionIds.push(qId);
      continue;
    }
    if (!rawVal) {
      return NextResponse.json(
        { error: `Missing answer for "${q.prompt}".` },
        { status: 400 }
      );
    }

    let canonicalValue = rawVal;
    let labelSnapshot = rawVal;

    if (q.answer_type === "team" || q.answer_type === "standings_rank") {
      const team = teamById.get(rawVal);
      if (!team || (q.division_id && team.division_id !== q.division_id)) {
        return NextResponse.json(
          { error: `Invalid team selection for "${q.prompt}".` },
          { status: 400 }
        );
      }
      canonicalValue = team.id;
      labelSnapshot = team.name;
    } else if (q.answer_type === "player") {
      const match =
        playerLabelByKey.get(rawVal) ??
        playerLabelByKey.get(rawVal.toLowerCase());
      if (!match) {
        return NextResponse.json(
          { error: `Invalid player selection for "${q.prompt}".` },
          { status: 400 }
        );
      }
      canonicalValue = rawVal.toLowerCase();
      labelSnapshot = match.label;
    } else if (q.answer_type === "champion") {
      const champName = championMap?.get(rawVal.toLowerCase());
      if (!champName) {
        return NextResponse.json(
          { error: `Invalid champion selection for "${q.prompt}".` },
          { status: 400 }
        );
      }
      canonicalValue = champName;
      labelSnapshot = champName;
    }

    rowsToUpsert.push({
      season_id: season.id,
      question_id: q.id,
      user_id: auth.user.id,
      picked_value: canonicalValue,
      picked_label_snapshot: labelSnapshot,
      updated_at: nowIso,
    });
  }

  if (rowsToUpsert.length === 0 && lockedQuestionIds.length > 0) {
    return NextResponse.json(
      { error: "All selected questions are locked.", lockedQuestionIds },
      { status: 409 }
    );
  }

  const { error: upsertErr } = await serviceSupabase
    .from("crystal_ball_picks")
    .upsert(rowsToUpsert, { onConflict: "user_id,question_id" });

  if (upsertErr) {
    return NextResponse.json(
      { error: "Failed to save Crystal Ball picks." },
      { status: 500 }
    );
  }

  revalidateTag("pickems-data");

  return NextResponse.json({
    savedCount: rowsToUpsert.length,
    lockedQuestionIds,
  });
}
