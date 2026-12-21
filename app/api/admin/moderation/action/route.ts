import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { parseJsonBody, requireAdminOrOperator } from "@/utils/apiAuth";
import { tryCreateServiceClient } from "@/utils/supabase/server";

export async function POST(request: Request) {
  const guard = await requireAdminOrOperator();
  if (!guard.ok) return guard.response;
  const { auth } = guard;

  const body = await parseJsonBody<{
    eventId?: string;
    action?: string;
  }>(request, "admin/moderation/action");

  const eventId = typeof body?.eventId === "string" ? body.eventId.trim() : "";
  const action = body?.action;
  if (!eventId || (action !== "unpublish" && action !== "delete")) {
    return NextResponse.json(
      { error: "Valid eventId and action ('unpublish' | 'delete') required." },
      { status: 400 }
    );
  }

  const adminDb = tryCreateServiceClient();
  if (!adminDb) {
    return NextResponse.json(
      { error: "Server configuration missing service role client." },
      { status: 500 }
    );
  }

  const { data: ev, error: evErr } = await adminDb
    .from("moderation_events")
    .select("id, league_id, content_type, content_id, title_snapshot")
    .eq("id", eventId)
    .maybeSingle();

  if (evErr) {
    return NextResponse.json({ error: evErr.message }, { status: 500 });
  }
  if (!ev) {
    return NextResponse.json(
      { error: "Moderation event not found." },
      { status: 404 }
    );
  }

  if (
    !auth.isAdmin &&
    (!ev.league_id || !auth.operatorLeagueIds.includes(String(ev.league_id)))
  ) {
    return NextResponse.json(
      { error: "Forbidden for this league." },
      { status: 403 }
    );
  }

  const table = ev.content_type === "blog" ? "blogs" : "rankings";
  if (ev.content_id) {
    if (action === "unpublish") {
      const { error: upErr } = await adminDb
        .from(table)
        .update({ status: "draft", published_at: null })
        .eq("id", ev.content_id);
      if (upErr) {
        return NextResponse.json({ error: upErr.message }, { status: 500 });
      }
    } else {
      const { error: delErr } = await adminDb
        .from(table)
        .delete()
        .eq("id", ev.content_id);
      if (delErr) {
        return NextResponse.json({ error: delErr.message }, { status: 500 });
      }
    }
  }

  const nowIso = new Date().toISOString();
  await adminDb
    .from("moderation_events")
    .update({ resolved: true, resolved_at: nowIso })
    .eq("id", ev.id);

  revalidateTag("home-stats");
  revalidateTag("browse-content");
  if (table === "rankings") {
    revalidateTag("consensus-data");
  }

  return NextResponse.json({ ok: true, resolved_at: nowIso });
}
