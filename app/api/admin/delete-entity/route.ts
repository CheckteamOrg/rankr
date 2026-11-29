import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { getServiceRoleClient } from "@/utils/moderationServer";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";
import {
  captureEntitySnapshot,
  type RecoveryEntityType,
} from "@/utils/adminRecoverySnapshots";

const ALLOWED_TYPES = new Set<RecoveryEntityType>([
  "league",
  "season",
  "division",
  "edition",
  "team",
]);

const TABLE_BY_TYPE: Record<
  Exclude<RecoveryEntityType, "manual_season_backup" | "stats_data_backup">,
  string
> = {
  league: "leagues",
  season: "seasons",
  division: "divisions",
  edition: "editions",
  team: "teams",
};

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

  const body = (await request.json().catch(() => null)) as {
    entityType?: string;
    entityId?: string;
  } | null;

  const entityType = body?.entityType as RecoveryEntityType | undefined;
  const entityId = typeof body?.entityId === "string" ? body.entityId.trim() : "";

  if (
    !entityType ||
    !ALLOWED_TYPES.has(entityType) ||
    entityType === "manual_season_backup" ||
    !entityId
  ) {
    return NextResponse.json(
      { error: "Valid entityType and entityId are required." },
      { status: 400 }
    );
  }

  if (entityType === "league" && !auth.isAdmin) {
    return NextResponse.json(
      { error: "Only site admins can delete leagues." },
      { status: 403 }
    );
  }

  const adminDb = getServiceRoleClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: "Server configuration missing service role client." },
      { status: 500 }
    );
  }

  try {
    const captured = await captureEntitySnapshot(adminDb, entityType, entityId);
    if (!captured) {
      return NextResponse.json(
        { error: `${entityType} not found.` },
        { status: 404 }
      );
    }

    if (
      !auth.isAdmin &&
      (!captured.leagueId ||
        !auth.operatorLeagueIds.includes(String(captured.leagueId)))
    ) {
      return NextResponse.json(
        { error: "Forbidden: you do not operate this league." },
        { status: 403 }
      );
    }

    const { data: snapRow, error: snapErr } = await adminDb
      .from("admin_recovery_snapshots")
      .insert({
        entity_type: entityType,
        entity_id: entityId,
        entity_name: captured.entityName,
        league_id: captured.leagueId,
        summary: captured.summary,
        payload: captured.payload,
        created_by: auth.user.id,
      })
      .select("id")
      .single();

    if (snapErr || !snapRow) {
      return NextResponse.json(
        {
          error: `Failed to save recovery snapshot — deletion aborted: ${
            snapErr?.message ?? "Unknown error"
          }`,
        },
        { status: 500 }
      );
    }

    const tableName = TABLE_BY_TYPE[entityType as keyof typeof TABLE_BY_TYPE];
    const { error: delErr } = await adminDb
      .from(tableName)
      .delete()
      .eq("id", entityId);

    if (delErr) {
      return NextResponse.json(
        { error: `Delete failed: ${delErr.message}` },
        { status: 500 }
      );
    }

    revalidateTag("app-settings");
    revalidateTag("public-stats");
    revalidateTag("home-stats");
    revalidateTag("browse-content");
    revalidateTag("consensus-data");

    return NextResponse.json({
      ok: true,
      snapshotId: snapRow.id,
      entityType,
      entityName: captured.entityName,
      summary: captured.summary,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to snapshot and delete entity.",
      },
      { status: 500 }
    );
  }
}
