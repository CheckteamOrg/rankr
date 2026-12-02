import crypto from "crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import {
  getCasterLeagueIds,
  getServerAuthContext,
} from "@/utils/supabase/serverAuth";
import type { BroadcastScene } from "@/types/database";

export const dynamic = "force-dynamic";

const VALID_SCENES = new Set<BroadcastScene>([
  "hidden",
  "overview",
  "lanes",
  "draft",
  "standings",
]);

const VALID_LANE_FOCUS = new Set([
  "all",
  "top",
  "jungle",
  "mid",
  "bot",
  "support",
]);

function makeUniqueSlug(title: string): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 28);
  const suffix = crypto.randomBytes(2).toString("hex");
  return `${base || "stream"}-${suffix}`;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const slug = searchParams.get("slug")?.trim();
  const supabase = await createClient();

  if (slug) {
    const { data, error } = await supabase
      .from("broadcast_channels")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: "Channel not found." }, { status: 404 });
    }
    return NextResponse.json({ channel: data });
  }

  const auth = await getServerAuthContext();
  if (!auth.user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const casterAccess = await getCasterLeagueIds(supabase, auth.discordId, auth);
  if (!casterAccess.hasCasterAccess) {
    return NextResponse.json(
      { error: "Caster access required." },
      { status: 403 }
    );
  }

  let query = supabase
    .from("broadcast_channels")
    .select("*")
    .order("updated_at", { ascending: false });

  if (!auth.isAdmin) {
    const orParts = [`owner_id.eq.${auth.user.id}`];
    if (auth.operatorLeagueIds.length > 0) {
      orParts.push(`league_id.in.(${auth.operatorLeagueIds.join(",")})`);
    }
    if (casterAccess.isAllLeagues) {
      orParts.push("is_shared.eq.true");
    } else if (casterAccess.leagueIds.length > 0) {
      orParts.push(
        `and(is_shared.eq.true,league_id.in.(${casterAccess.leagueIds.join(",")}))`
      );
      orParts.push("and(is_shared.eq.true,league_id.is.null)");
    }
    query = query.or(orParts.join(","));
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ channels: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await getServerAuthContext();
  if (!auth.user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const supabase = await createClient();
  const casterAccess = await getCasterLeagueIds(supabase, auth.discordId, auth);
  if (!casterAccess.hasCasterAccess) {
    return NextResponse.json(
      { error: "Caster access required." },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => null)) as {
    title?: string;
    leagueId?: string | null;
    seasonId?: string | null;
    divisionId?: string | null;
    teamAId?: string | null;
    teamBId?: string | null;
    bestOf?: number;
    roundLabel?: string | null;
  } | null;

  const title = (body?.title ?? "").trim().slice(0, 60) || "Match Broadcast";
  const leagueId = body?.leagueId?.trim() || null;

  if (
    leagueId &&
    !casterAccess.isAllLeagues &&
    !casterAccess.leagueIds.includes(leagueId)
  ) {
    return NextResponse.json(
      { error: "You do not have caster access for this league." },
      { status: 403 }
    );
  }

  const bestOf =
    body?.bestOf === 1 || body?.bestOf === 3 || body?.bestOf === 5
      ? body.bestOf
      : 3;

  const slug = makeUniqueSlug(title);
  const nowIso = new Date().toISOString();

  const { data, error } = await supabase
    .from("broadcast_channels")
    .insert({
      slug,
      title,
      owner_id: auth.user.id,
      league_id: leagueId,
      season_id: body?.seasonId?.trim() || null,
      division_id: body?.divisionId?.trim() || null,
      team_a_id: body?.teamAId?.trim() || null,
      team_b_id: body?.teamBId?.trim() || null,
      best_of: bestOf,
      round_label: body?.roundLabel?.trim().slice(0, 60) || null,
      active_scene: "hidden",
      scene_config: { laneFocus: "all" },
      updated_at: nowIso,
    })
    .select("*")
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to create channel." },
      { status: 500 }
    );
  }

  return NextResponse.json({ channel: data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await getServerAuthContext();
  if (!auth.user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const supabase = await createClient();
  const body = (await request.json().catch(() => null)) as {
    id?: string;
    title?: string;
    leagueId?: string | null;
    seasonId?: string | null;
    divisionId?: string | null;
    teamAId?: string | null;
    teamBId?: string | null;
    bestOf?: number;
    roundLabel?: string | null;
    activeScene?: BroadcastScene;
    isShared?: boolean;
    isMatchLocked?: boolean;
    sceneConfig?: {
      laneFocus?: string;
      standingsView?: string;
      backdrop?: string;
      subbedOut?: string[];
    };
  } | null;

  const id = body?.id?.trim();
  if (!id) {
    return NextResponse.json({ error: "Channel id is required." }, { status: 400 });
  }

  const { data: existing, error: fetchErr } = await supabase
    .from("broadcast_channels")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr || !existing) {
    return NextResponse.json({ error: "Channel not found." }, { status: 404 });
  }

  const isAdminOrOperator =
    auth.isAdmin ||
    Boolean(
      existing.league_id && auth.operatorLeagueIds.includes(existing.league_id)
    );

  let canManage = existing.owner_id === auth.user.id || isAdminOrOperator;
  if (!canManage && existing.is_shared) {
    const casterAccess = await getCasterLeagueIds(supabase, auth.discordId, auth);
    if (
      casterAccess.hasCasterAccess &&
      (casterAccess.isAllLeagues ||
        !existing.league_id ||
        casterAccess.leagueIds.includes(existing.league_id))
    ) {
      canManage = true;
    }
  }

  if (!canManage) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  if (
    !isAdminOrOperator &&
    (body && ("isShared" in body || "isMatchLocked" in body))
  ) {
    return NextResponse.json(
      { error: "Only Admins or League Operators can change sharing or lock settings." },
      { status: 403 }
    );
  }

  const isMatchLockedForUser = Boolean(
    existing.is_match_locked && !isAdminOrOperator
  );
  if (
    isMatchLockedForUser &&
    body &&
    ("title" in body ||
      "leagueId" in body ||
      "seasonId" in body ||
      "divisionId" in body ||
      "teamAId" in body ||
      "teamBId" in body ||
      "bestOf" in body ||
      "roundLabel" in body)
  ) {
    return NextResponse.json(
      { error: "Matchup settings are locked by a League Operator." },
      { status: 403 }
    );
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (typeof body?.title === "string" && body.title.trim()) {
    updates.title = body.title.trim().slice(0, 60);
  }
  if (body && "leagueId" in body) updates.league_id = body.leagueId || null;
  if (body && "seasonId" in body) updates.season_id = body.seasonId || null;
  if (body && "divisionId" in body) updates.division_id = body.divisionId || null;
  if (body && "teamAId" in body) updates.team_a_id = body.teamAId || null;
  if (body && "teamBId" in body) updates.team_b_id = body.teamBId || null;
  if (body?.bestOf === 1 || body?.bestOf === 3 || body?.bestOf === 5) {
    updates.best_of = body.bestOf;
  }
  if (body && "roundLabel" in body) {
    updates.round_label = body.roundLabel?.trim().slice(0, 60) || null;
  }
  if (body?.activeScene && VALID_SCENES.has(body.activeScene)) {
    updates.active_scene = body.activeScene;
  }
  if (isAdminOrOperator && typeof body?.isShared === "boolean") {
    updates.is_shared = body.isShared;
  }
  if (isAdminOrOperator && typeof body?.isMatchLocked === "boolean") {
    updates.is_match_locked = body.isMatchLocked;
  }
  if (body?.sceneConfig && typeof body.sceneConfig === "object") {
    const nextConfig: Record<string, unknown> = {
      ...((existing.scene_config as Record<string, unknown> | null) ?? {}),
    };
    if (
      typeof body.sceneConfig.laneFocus === "string" &&
      VALID_LANE_FOCUS.has(body.sceneConfig.laneFocus)
    ) {
      nextConfig.laneFocus = body.sceneConfig.laneFocus;
    }
    if (
      body.sceneConfig.standingsView === "table" ||
      body.sceneConfig.standingsView === "bracket"
    ) {
      nextConfig.standingsView = body.sceneConfig.standingsView;
    }
    if (
      body.sceneConfig.backdrop === "transparent" ||
      body.sceneConfig.backdrop === "rankr"
    ) {
      nextConfig.backdrop = body.sceneConfig.backdrop;
    }
    if (Array.isArray(body.sceneConfig.subbedOut)) {
      nextConfig.subbedOut = Array.from(
        new Set(
          body.sceneConfig.subbedOut
            .filter(
              (k): k is string => typeof k === "string" && k.trim().length > 0
            )
            .map((k) => k.trim().slice(0, 120))
        )
      ).slice(0, 20);
    }
    updates.scene_config = nextConfig;
  }

  const { data: updated, error: updateErr } = await supabase
    .from("broadcast_channels")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (updateErr || !updated) {
    return NextResponse.json(
      { error: updateErr?.message ?? "Failed to update channel." },
      { status: 500 }
    );
  }

  return NextResponse.json({ channel: updated });
}

export async function DELETE(request: Request) {
  const auth = await getServerAuthContext();
  if (!auth.user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const supabase = await createClient();
  const body = (await request.json().catch(() => null)) as { id?: string } | null;
  const id = body?.id?.trim();
  if (!id) {
    return NextResponse.json({ error: "Channel id is required." }, { status: 400 });
  }

  const { data: existing } = await supabase
    .from("broadcast_channels")
    .select("id, owner_id, league_id")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Channel not found." }, { status: 404 });
  }

  const canDelete =
    existing.owner_id === auth.user.id ||
    auth.isAdmin ||
    (existing.league_id && auth.operatorLeagueIds.includes(existing.league_id));

  if (!canDelete) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const { error } = await supabase
    .from("broadcast_channels")
    .delete()
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
