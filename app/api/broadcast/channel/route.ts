import crypto from "crypto";
import { NextResponse } from "next/server";
import { parseJsonBody } from "@/utils/apiAuth";
import { createClient, createServiceClient } from "@/utils/supabase/server";
import { getBroadcastActor } from "@/utils/broadcastAuth";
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

  const { actor, auth } = await getBroadcastActor();
  if (!actor) {
    return NextResponse.json(
      { error: auth.user ? "Caster access required." : "Unauthorized." },
      { status: auth.user ? 403 : 401 }
    );
  }

  const db = actor.kind === "guest_pass" ? createServiceClient() : supabase;

  let query = db
    .from("broadcast_channels")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(100);

  if (!actor.isAdmin) {
    const orParts = [
      actor.kind === "user"
        ? `owner_id.eq.${actor.userId}`
        : `guest_pass_id.eq.${actor.guestPassId}`,
    ];
    if (actor.operatorLeagueIds.length > 0) {
      orParts.push(`league_id.in.(${actor.operatorLeagueIds.join(",")})`);
    }
    if (actor.isAllLeagues) {
      orParts.push("is_shared.eq.true");
    } else if (actor.casterLeagueIds.length > 0) {
      orParts.push(
        `and(is_shared.eq.true,league_id.in.(${actor.casterLeagueIds.join(",")}))`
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
  const { actor, auth } = await getBroadcastActor();
  if (!actor) {
    return NextResponse.json(
      { error: auth.user ? "Caster access required." : "Unauthorized." },
      { status: auth.user ? 403 : 401 }
    );
  }

  const db =
    actor.kind === "guest_pass" ? createServiceClient() : await createClient();

  const body = await parseJsonBody<{
    title?: string;
    leagueId?: string | null;
    seasonId?: string | null;
    divisionId?: string | null;
    teamAId?: string | null;
    teamBId?: string | null;
    bestOf?: number;
    roundLabel?: string | null;
  }>(request, "broadcast/channel");

  const title = (body?.title ?? "").trim().slice(0, 60) || "Match Broadcast";
  const leagueId = body?.leagueId?.trim() || null;

  if (
    leagueId &&
    !actor.isAllLeagues &&
    !actor.casterLeagueIds.includes(leagueId)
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

  const { data, error } = await db
    .from("broadcast_channels")
    .insert({
      slug,
      title,
      owner_id: actor.kind === "user" ? actor.userId : null,
      guest_pass_id: actor.kind === "guest_pass" ? actor.guestPassId : null,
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
  const { actor } = await getBroadcastActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const db =
    actor.kind === "guest_pass" ? createServiceClient() : await createClient();
  const body = await parseJsonBody<{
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
      statsStage?: string;
      backdrop?: string;
      subbedOut?: string[];
    };
  }>(request, "broadcast/channel:PATCH");

  const id = body?.id?.trim();
  if (!id) {
    return NextResponse.json({ error: "Channel id is required." }, { status: 400 });
  }

  const { data: existing, error: fetchErr } = await db
    .from("broadcast_channels")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr || !existing) {
    return NextResponse.json({ error: "Channel not found." }, { status: 404 });
  }

  const isAdminOrOperator =
    actor.kind === "user" &&
    (actor.isAdmin ||
      Boolean(
        existing.league_id && actor.operatorLeagueIds.includes(existing.league_id)
      ));

  const isOwner =
    (actor.kind === "user" && existing.owner_id === actor.userId) ||
    (actor.kind === "guest_pass" &&
      existing.guest_pass_id === actor.guestPassId);

  const canManageShared =
    Boolean(existing.is_shared) &&
    (actor.isAllLeagues ||
      !existing.league_id ||
      actor.casterLeagueIds.includes(existing.league_id));

  const canManage = isOwner || isAdminOrOperator || canManageShared;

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
  if (body && "leagueId" in body) {
    const nextLeagueId =
      typeof body.leagueId === "string" ? body.leagueId.trim() || null : null;
    if (
      !actor.isAllLeagues &&
      (!nextLeagueId || !actor.casterLeagueIds.includes(nextLeagueId))
    ) {
      return NextResponse.json(
        { error: "You do not have caster access for this league." },
        { status: 403 }
      );
    }
    updates.league_id = nextLeagueId;
  }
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
      body.sceneConfig.statsStage === "regular" ||
      body.sceneConfig.statsStage === "playoffs"
    ) {
      nextConfig.statsStage = body.sceneConfig.statsStage;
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

  const { data: updated, error: updateErr } = await db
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
  const { actor } = await getBroadcastActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const db =
    actor.kind === "guest_pass" ? createServiceClient() : await createClient();
  const body = await parseJsonBody<{ id?: string }>(
    request,
    "broadcast/channel:DELETE"
  );
  const id = body?.id?.trim();
  if (!id) {
    return NextResponse.json({ error: "Channel id is required." }, { status: 400 });
  }

  const { data: existing } = await db
    .from("broadcast_channels")
    .select("id, owner_id, guest_pass_id, league_id")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Channel not found." }, { status: 404 });
  }

  const isOwner =
    (actor.kind === "user" && existing.owner_id === actor.userId) ||
    (actor.kind === "guest_pass" &&
      existing.guest_pass_id === actor.guestPassId);
  const isAdminOrOperator =
    actor.kind === "user" &&
    (actor.isAdmin ||
      Boolean(
        existing.league_id && actor.operatorLeagueIds.includes(existing.league_id)
      ));

  const canDelete = isOwner || isAdminOrOperator;

  if (!canDelete) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const { error } = await db
    .from("broadcast_channels")
    .delete()
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
