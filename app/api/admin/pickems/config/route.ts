import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import type { PickemConfig, PickemLockMode, Season } from "@/types/database";
import { parseJsonBody, requireAdminOrOperator } from "@/utils/apiAuth";
import { assertSeasonOperatorAccess } from "@/utils/supabase/serverAuth";
import { resolveScoringRules } from "@/utils/pickemsScoring";
import { normalizePickemConfig } from "@/utils/pickemsServer";
import { resolveSeasonFeatures } from "@/utils/seasonFeatures";

export async function GET(req: Request) {
  const guard = await requireAdminOrOperator();
  if (!guard.ok) return guard.response;
  const { auth, supabase } = guard;

  const { searchParams } = new URL(req.url);
  const seasonId = searchParams.get("seasonId")?.trim() ?? "";
  const access = await assertSeasonOperatorAccess(auth, supabase, seasonId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const [cfgRes, seasonRes] = await Promise.all([
    supabase
      .from("pickem_configs")
      .select("*")
      .eq("season_id", access.season.id)
      .maybeSingle(),
    supabase
      .from("seasons")
      .select("enabled_features")
      .eq("id", access.season.id)
      .maybeSingle(),
  ]);

  const config = normalizePickemConfig(
    access.season.id,
    cfgRes.data as Partial<PickemConfig> | null
  );
  const enabled = Boolean(
    resolveSeasonFeatures(seasonRes.data as Pick<Season, "enabled_features"> | null)
      .pickems
  );

  return NextResponse.json({ enabled, config });
}

interface UpdatePickemConfigBody {
  seasonId?: string;
  enabled?: boolean;
  match_pickems_enabled?: boolean;
  bracket_enabled?: boolean;
  crystal_ball_enabled?: boolean;
  lock_mode?: PickemLockMode;
  preseason_lock_at?: string | null;
  bracket_lock_at?: string | null;
  scoring_rules?: Partial<PickemConfig["scoring_rules"]>;
  manual_locked_rounds?: number[];
  manual_locked_match_ids?: string[];
  require_allowlist?: boolean;
  show_prelock_split?: boolean;
  min_entries_for_split?: number;
  crystal_ball_finalized_at?: string | null;
}

const VALID_LOCK_MODES = new Set<PickemLockMode>([
  "per_match",
  "per_round",
  "preseason",
]);

export async function PUT(req: Request) {
  const guard = await requireAdminOrOperator();
  if (!guard.ok) return guard.response;
  const { auth, supabase } = guard;

  const body = await parseJsonBody<UpdatePickemConfigBody>(
    req,
    "api/admin/pickems/config"
  );
  if (!body?.seasonId) {
    return NextResponse.json(
      { error: "seasonId is required." },
      { status: 400 }
    );
  }

  const access = await assertSeasonOperatorAccess(auth, supabase, body.seasonId);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const lockMode: PickemLockMode =
    body.lock_mode && VALID_LOCK_MODES.has(body.lock_mode)
      ? body.lock_mode
      : "per_match";
  const minEntries =
    typeof body.min_entries_for_split === "number" &&
    Number.isInteger(body.min_entries_for_split) &&
    body.min_entries_for_split >= 1 &&
    body.min_entries_for_split <= 100
      ? body.min_entries_for_split
      : 5;

  const nowIso = new Date().toISOString();
  const payload = {
    season_id: access.season.id,
    match_pickems_enabled: body.match_pickems_enabled ?? true,
    bracket_enabled: body.bracket_enabled ?? true,
    crystal_ball_enabled: body.crystal_ball_enabled ?? false,
    lock_mode: lockMode,
    preseason_lock_at: body.preseason_lock_at || null,
    bracket_lock_at: body.bracket_lock_at || null,
    scoring_rules: resolveScoringRules(body.scoring_rules),
    manual_locked_rounds: Array.isArray(body.manual_locked_rounds)
      ? body.manual_locked_rounds.filter(
          (n) => typeof n === "number" && Number.isInteger(n)
        )
      : [],
    manual_locked_match_ids: Array.isArray(body.manual_locked_match_ids)
      ? body.manual_locked_match_ids.filter((s) => typeof s === "string")
      : [],
    require_allowlist: Boolean(body.require_allowlist),
    show_prelock_split: body.show_prelock_split ?? true,
    min_entries_for_split: minEntries,
    crystal_ball_finalized_at: body.crystal_ball_finalized_at || null,
    updated_by: auth.user.id,
    updated_at: nowIso,
  };

  const { data: saved, error } = await supabase
    .from("pickem_configs")
    .upsert(payload, { onConflict: "season_id" })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Failed to save Pick'ems config." },
      { status: 500 }
    );
  }

  // Sync seasons.enabled_features.pickems when provided
  if (typeof body.enabled === "boolean") {
    const { data: seasonRow } = await supabase
      .from("seasons")
      .select("enabled_features")
      .eq("id", access.season.id)
      .maybeSingle();
    const current = resolveSeasonFeatures(
      seasonRow as Pick<Season, "enabled_features"> | null
    );
    await supabase
      .from("seasons")
      .update({
        enabled_features: { ...current, pickems: body.enabled },
      })
      .eq("id", access.season.id);
  }

  revalidateTag("pickems-data");
  revalidateTag("public-stats");
  revalidateTag("app-settings");

  return NextResponse.json({
    enabled: body.enabled,
    config: normalizePickemConfig(
      access.season.id,
      saved as Partial<PickemConfig>
    ),
  });
}
