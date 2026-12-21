import { NextResponse } from "next/server";
import { parseJsonBody } from "@/utils/apiAuth";
import { createServiceClient } from "@/utils/supabase/server";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";
import {
  BROADCAST_PASS_TTL_HOURS,
  decryptBroadcastPassToken,
  encryptBroadcastPassToken,
  generateBroadcastPassToken,
} from "@/utils/broadcastAuth";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const auth = await getServerAuthContext();
  if (
    !auth.user ||
    auth.isBanned ||
    (!auth.isAdmin && auth.operatorLeagueIds.length === 0)
  ) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const leagueId = searchParams.get("leagueId")?.trim() || null;

  if (leagueId && !UUID_REGEX.test(leagueId)) {
    return NextResponse.json({ error: "Invalid leagueId." }, { status: 400 });
  }

  if (
    leagueId &&
    !auth.isAdmin &&
    !auth.operatorLeagueIds.includes(leagueId)
  ) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const service = createServiceClient();
  let query = service
    .from("broadcast_guest_passes")
    .select(
      "id, league_id, label, token_prefix, token_encrypted, created_by, expires_at, revoked_at, last_used_at, created_at"
    )
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(100);

  if (leagueId) {
    if (auth.isAdmin) {
      query = query.or(`league_id.eq.${leagueId},league_id.is.null`);
    } else {
      query = query.eq("league_id", leagueId);
    }
  } else if (!auth.isAdmin) {
    query = query.in("league_id", auth.operatorLeagueIds);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const passes = (data ?? []).map((row) => {
    const { token_encrypted, ...rest } = row as Record<string, unknown> & {
      token_encrypted?: string | null;
    };
    const raw = decryptBroadcastPassToken(token_encrypted);
    return {
      ...rest,
      access_path: raw ? `/broadcast/access/${raw}` : null,
    };
  });

  return NextResponse.json({ passes });
}

export async function POST(request: Request) {
  const auth = await getServerAuthContext();
  if (
    !auth.user ||
    auth.isBanned ||
    (!auth.isAdmin && auth.operatorLeagueIds.length === 0)
  ) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const body = await parseJsonBody<{
    leagueId?: string | null;
    label?: string;
    allLeagues?: boolean;
  }>(request, "broadcast/guest-passes");

  const wantAllLeagues = Boolean(body?.allLeagues);
  const leagueId = wantAllLeagues ? null : body?.leagueId?.trim() || null;

  if (wantAllLeagues && !auth.isAdmin) {
    return NextResponse.json(
      { error: "Only Site Admins can create All-Leagues broadcast links." },
      { status: 403 }
    );
  }

  if (!wantAllLeagues) {
    if (!leagueId) {
      return NextResponse.json(
        { error: "leagueId is required." },
        { status: 400 }
      );
    }
    if (!auth.isAdmin && !auth.operatorLeagueIds.includes(leagueId)) {
      return NextResponse.json(
        { error: "You do not have operator access for this league." },
        { status: 403 }
      );
    }
  }

  const label = (body?.label ?? "").trim().slice(0, 80) || "Guest Caster";
  const { rawToken, tokenHash, tokenPrefix } = generateBroadcastPassToken();
  const tokenEncrypted = encryptBroadcastPassToken(rawToken);
  const expiresAt = new Date(
    Date.now() + BROADCAST_PASS_TTL_HOURS * 60 * 60 * 1000
  ).toISOString();

  const service = createServiceClient();
  const { data, error } = await service
    .from("broadcast_guest_passes")
    .insert({
      league_id: leagueId,
      label,
      token_hash: tokenHash,
      token_prefix: tokenPrefix,
      token_encrypted: tokenEncrypted,
      created_by: auth.user.id,
      expires_at: expiresAt,
    })
    .select(
      "id, league_id, label, token_prefix, created_by, expires_at, revoked_at, last_used_at, created_at"
    )
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to create broadcast link." },
      { status: 500 }
    );
  }

  const accessPath = `/broadcast/access/${rawToken}`;
  return NextResponse.json(
    {
      pass: { ...data, access_path: accessPath },
      accessPath,
    },
    { status: 201 }
  );
}

export async function DELETE(request: Request) {
  const auth = await getServerAuthContext();
  if (
    !auth.user ||
    auth.isBanned ||
    (!auth.isAdmin && auth.operatorLeagueIds.length === 0)
  ) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const body = await parseJsonBody<{ id?: string }>(
    request,
    "broadcast/guest-passes"
  );
  const id = body?.id?.trim();
  if (!id) {
    return NextResponse.json({ error: "Pass id is required." }, { status: 400 });
  }

  const service = createServiceClient();
  const { data: existing } = await service
    .from("broadcast_guest_passes")
    .select("id, league_id")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Pass not found." }, { status: 404 });
  }

  const canRevoke =
    auth.isAdmin ||
    Boolean(existing.league_id && auth.operatorLeagueIds.includes(existing.league_id));

  if (!canRevoke) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const { error } = await service
    .from("broadcast_guest_passes")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
