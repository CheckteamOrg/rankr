import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import type { SeasonMatch } from "@/types/database";
import { parseJsonBody } from "@/utils/apiAuth";
import {
  isBracketPickLocked,
  validateBracketSubmission,
} from "@/utils/pickemsBracketEngine";
import { requirePickemParticipant } from "@/utils/pickemsServer";

interface SaveBracketBody {
  seasonId?: string;
  divisionScope?: string;
  picks?: Record<string, unknown>;
}

export async function POST(req: Request) {
  const body = await parseJsonBody<SaveBracketBody>(req, "api/pickems/bracket");
  if (!body || !body.seasonId || !body.divisionScope || !body.picks) {
    return NextResponse.json(
      { error: "seasonId, divisionScope, and picks are required." },
      { status: 400 }
    );
  }

  const guard = await requirePickemParticipant(body.seasonId);
  if (!guard.ok) return guard.response;
  const { auth, serviceSupabase, season, config } = guard;

  if (!config.bracket_enabled) {
    return NextResponse.json(
      { error: "Playoff brackets are disabled for this season." },
      { status: 403 }
    );
  }

  const scope = body.divisionScope.trim();
  const bracketsMap = season.playoff_brackets ?? {};
  const bracket = bracketsMap[scope] ?? null;
  if (!bracket) {
    return NextResponse.json(
      { error: "Playoff bracket is not configured for this division." },
      { status: 404 }
    );
  }

  const { data: playoffMatches } = await serviceSupabase
    .from("season_matches")
    .select("status, scheduled_at, winner_team_id, stage, division_id")
    .eq("season_id", season.id)
    .eq("stage", "playoffs");

  const scopedPlayoffMatches = ((playoffMatches ?? []) as SeasonMatch[]).filter(
    (m) => scope === "all" || m.division_id === scope || m.division_id === null
  );

  const lock = isBracketPickLocked({
    bracketLockAt: config.bracket_lock_at,
    playoffMatches: scopedPlayoffMatches,
    isSeasonArchived: Boolean(season.is_archived),
  });
  if (lock.locked) {
    return NextResponse.json(
      { error: lock.reason ?? "Playoff bracket is locked." },
      { status: 409 }
    );
  }

  const validated = validateBracketSubmission(bracket, body.picks);
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  const { error: upsertErr } = await serviceSupabase
    .from("pickem_bracket_picks")
    .upsert(
      {
        season_id: season.id,
        division_scope: scope,
        user_id: auth.user.id,
        picks: validated.picks,
        champion_team_id: validated.championTeamId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,season_id,division_scope" }
    );

  if (upsertErr) {
    return NextResponse.json(
      { error: "Failed to save bracket." },
      { status: 500 }
    );
  }

  revalidateTag("pickems-data");

  return NextResponse.json({
    ok: true,
    pickedSlots: Object.keys(validated.picks).length,
    championTeamId: validated.championTeamId,
  });
}
