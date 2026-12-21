import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { parseJsonBody } from "@/utils/apiAuth";
import { tryCreateServiceClient } from "@/utils/supabase/server";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";
import {
  captureEntitySnapshot,
  captureStatsDataSnapshot,
  restoreEntitySnapshot,
  type AdminRecoverySnapshotRow,
} from "@/utils/adminRecoverySnapshots";

function isMissingSnapshotTable(err: { message?: string } | null): boolean {
  const msg = (err?.message ?? "").toLowerCase();
  return (
    msg.includes("admin_recovery_snapshots") &&
    (msg.includes("does not exist") || msg.includes("could not find"))
  );
}

export async function GET(request: Request) {
  const auth = await getServerAuthContext();
  if (!auth.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (auth.isBanned) {
    return NextResponse.json({ error: "Account suspended." }, { status: 403 });
  }
  if (!auth.isAdmin && !auth.isOperator) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const adminDb = tryCreateServiceClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: "Server configuration missing service role client." },
      { status: 500 }
    );
  }

  const url = new URL(request.url);
  const downloadId = url.searchParams.get("download")?.trim();

  if (downloadId) {
    const { data, error } = await adminDb
      .from("admin_recovery_snapshots")
      .select("*")
      .eq("id", downloadId)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: "Snapshot not found." }, { status: 404 });
    }
    if (
      !auth.isAdmin &&
      (!data.league_id ||
        !auth.operatorLeagueIds.includes(String(data.league_id)))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return NextResponse.json({ snapshot: data });
  }

  const scope = url.searchParams.get("scope")?.trim();
  const filterSeasonId = url.searchParams.get("seasonId")?.trim();

  let query = adminDb
    .from("admin_recovery_snapshots")
    .select(
      "id, entity_type, entity_id, entity_name, league_id, summary, restored_at, created_by, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(40);

  if (scope === "stats") {
    query = query.eq("entity_type", "stats_data_backup");
    if (filterSeasonId) {
      query = query.eq("entity_id", filterSeasonId);
    }
  } else if (scope === "config") {
    query = query.neq("entity_type", "stats_data_backup");
  }

  if (!auth.isAdmin) {
    if (auth.operatorLeagueIds.length === 0) {
      return NextResponse.json({ snapshots: [], migrationRequired: false });
    }
    query = query.in("league_id", auth.operatorLeagueIds);
  }

  const { data, error } = await query;
  if (error) {
    if (isMissingSnapshotTable(error)) {
      return NextResponse.json({ snapshots: [], migrationRequired: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    snapshots: data ?? [],
    migrationRequired: false,
  });
}

export async function POST(request: Request) {
  const auth = await getServerAuthContext();
  if (!auth.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (auth.isBanned) {
    return NextResponse.json({ error: "Account banned." }, { status: 403 });
  }
  if (!auth.isAdmin && !auth.isOperator) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const adminDb = tryCreateServiceClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: "Server configuration missing service role client." },
      { status: 500 }
    );
  }

  const body = await parseJsonBody<{
    action?: string;
    seasonId?: string;
    snapshotId?: string;
  }>(request, "admin/snapshots");

  if (body?.action === "backup_stats") {
    const seasonId =
      typeof body.seasonId === "string" ? body.seasonId.trim() : "";
    if (!seasonId) {
      return NextResponse.json({ error: "seasonId is required." }, { status: 400 });
    }
    const { data: seasonRow } = await adminDb
      .from("seasons")
      .select("id, name, league_id")
      .eq("id", seasonId)
      .maybeSingle();
    if (!seasonRow) {
      return NextResponse.json({ error: "Season not found." }, { status: 404 });
    }
    if (
      !auth.isAdmin &&
      (!seasonRow.league_id ||
        !auth.operatorLeagueIds.includes(String(seasonRow.league_id)))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    try {
      const res = await captureStatsDataSnapshot(adminDb, {
        seasonId,
        label: `Manual Stats Backup — ${seasonRow.name}`,
        createdBy: auth.user.id,
        forceSaveEmpty: true,
      });
      return NextResponse.json({
        ok: true,
        snapshotId: res?.snapshotId ?? null,
        games: res?.games ?? 0,
        drafts: res?.drafts ?? 0,
      });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error ? err.message : "Failed to create stats backup",
        },
        { status: 500 }
      );
    }
  }

  if (body?.action === "backup_season") {
    const seasonId =
      typeof body.seasonId === "string" ? body.seasonId.trim() : "";
    if (!seasonId) {
      return NextResponse.json(
        { error: "seasonId is required." },
        { status: 400 }
      );
    }

    const captured = await captureEntitySnapshot(
      adminDb,
      "manual_season_backup",
      seasonId
    );
    if (!captured) {
      return NextResponse.json({ error: "Season not found." }, { status: 404 });
    }

    if (
      !auth.isAdmin &&
      (!captured.leagueId ||
        !auth.operatorLeagueIds.includes(String(captured.leagueId)))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { data: inserted, error: insErr } = await adminDb
      .from("admin_recovery_snapshots")
      .insert({
        entity_type: "manual_season_backup",
        entity_id: seasonId,
        entity_name: captured.entityName,
        league_id: captured.leagueId,
        summary: captured.summary,
        payload: captured.payload,
        created_by: auth.user.id,
      })
      .select(
        "id, entity_type, entity_id, entity_name, league_id, summary, restored_at, created_by, created_at"
      )
      .single();

    if (insErr) {
      return NextResponse.json({ error: insErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, snapshot: inserted });
  }

  if (body?.action === "restore") {
    const snapshotId =
      typeof body.snapshotId === "string" ? body.snapshotId.trim() : "";
    if (!snapshotId) {
      return NextResponse.json(
        { error: "snapshotId is required." },
        { status: 400 }
      );
    }

    const { data: snap, error: snapErr } = await adminDb
      .from("admin_recovery_snapshots")
      .select("*")
      .eq("id", snapshotId)
      .maybeSingle();

    if (snapErr) {
      return NextResponse.json({ error: snapErr.message }, { status: 500 });
    }
    if (!snap) {
      return NextResponse.json(
        { error: "Snapshot not found." },
        { status: 404 }
      );
    }

    if (
      !auth.isAdmin &&
      (!snap.league_id ||
        !auth.operatorLeagueIds.includes(String(snap.league_id)))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const res = await restoreEntitySnapshot(
      adminDb,
      snap as unknown as AdminRecoverySnapshotRow
    );
    if (!res.ok) {
      return NextResponse.json(
        { error: res.error ?? "Restore failed." },
        { status: 400 }
      );
    }

    revalidateTag("app-settings");
    revalidateTag("public-stats");
    revalidateTag("home-stats");
    revalidateTag("browse-content");
    revalidateTag("consensus-data");

    return NextResponse.json({
      ok: true,
      entityType: snap.entity_type,
      entityName: snap.entity_name,
    });
  }

  return NextResponse.json(
    { error: "Unsupported action." },
    { status: 400 }
  );
}

export async function DELETE(request: Request) {
  const auth = await getServerAuthContext();
  if (!auth.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (auth.isBanned) {
    return NextResponse.json({ error: "Account suspended." }, { status: 403 });
  }
  if (!auth.isAdmin) {
    return NextResponse.json(
      { error: "Only site admins can purge recovery snapshots." },
      { status: 403 }
    );
  }

  const adminDb = tryCreateServiceClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: "Server configuration missing service role client." },
      { status: 500 }
    );
  }

  const body = await parseJsonBody<{
    snapshotId?: string;
  }>(request, "admin/snapshots");
  const snapshotId =
    typeof body?.snapshotId === "string" ? body.snapshotId.trim() : "";
  if (!snapshotId) {
    return NextResponse.json(
      { error: "snapshotId is required." },
      { status: 400 }
    );
  }

  const { data: snap } = await adminDb
    .from("admin_recovery_snapshots")
    .select("id, league_id")
    .eq("id", snapshotId)
    .maybeSingle();

  if (!snap) {
    return NextResponse.json({ error: "Snapshot not found." }, { status: 404 });
  }
  if (
    !auth.isAdmin &&
    (!snap.league_id || !auth.operatorLeagueIds.includes(String(snap.league_id)))
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { error } = await adminDb
    .from("admin_recovery_snapshots")
    .delete()
    .eq("id", snapshotId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
