import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { parseJsonBody } from "@/utils/apiAuth";
import { createClient, createServiceClient } from "@/utils/supabase/server";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";

export async function handlePublishDelete(
  request: Request
): Promise<NextResponse> {
  const [auth, supabase] = await Promise.all([
    getServerAuthContext(),
    createClient(),
  ]);

  if (!auth.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (auth.isBanned) {
    return NextResponse.json({ error: "Account banned." }, { status: 403 });
  }

  const body = await parseJsonBody<{ kind?: string; id?: string }>(
    request,
    "publish/delete"
  );
  const kind = body?.kind;
  const cleanId = typeof body?.id === "string" ? body.id.trim() : "";
  if ((kind !== "ranking" && kind !== "blog") || !cleanId) {
    return NextResponse.json(
      { error: "Valid kind and id are required." },
      { status: 400 }
    );
  }

  const table = kind === "blog" ? "blogs" : "rankings";
  const selectCols =
    kind === "ranking" ? "id, user_id, status, edition_id" : "id, user_id, status";
  const { data: row, error: fetchErr } = await supabase
    .from(table)
    .select(selectCols)
    .eq("id", cleanId)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  }
  if (!row) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const typedRow = row as unknown as {
    id: string;
    user_id: string;
    status: string;
    edition_id?: string | null;
  };
  if (typedRow.user_id !== auth.user.id && !auth.isAdmin) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  if (
    kind === "ranking" &&
    !auth.isAdmin &&
    typedRow.status === "published" &&
    typedRow.edition_id
  ) {
    const { data: ed } = await supabase
      .from("editions")
      .select("is_open, is_archived")
      .eq("id", typedRow.edition_id)
      .maybeSingle();
    if (!ed?.is_open || ed?.is_archived) {
      return NextResponse.json(
        {
          error:
            "This edition is closed. Published rankings in locked editions can only be removed by an admin.",
        },
        { status: 403 }
      );
    }
  }

  const { error: delErr } = await supabase
    .from(table)
    .delete()
    .eq("id", cleanId);

  if (delErr) {
    return NextResponse.json({ error: delErr.message }, { status: 400 });
  }

  revalidateTag("home-stats");
  revalidateTag("browse-content");
  if (kind === "ranking") {
    revalidateTag("consensus-data");
  }

  return NextResponse.json({ ok: true });
}

export async function handlePublishPatch(
  request: Request
): Promise<NextResponse> {
  const [auth, supabase] = await Promise.all([
    getServerAuthContext(),
    createClient(),
  ]);

  if (!auth.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (auth.isBanned) {
    return NextResponse.json({ error: "Account banned." }, { status: 403 });
  }

  const body = await parseJsonBody<{
    action?: string;
    kind?: string;
    id?: string;
  }>(request, "publish/patch");

  const action = body?.action;
  const kind = body?.kind;
  const cleanId = typeof body?.id === "string" ? body.id.trim() : "";

  if (
    (action !== "ensure_preview_token" &&
      action !== "revoke_preview_token" &&
      action !== "unpublish") ||
    (kind !== "ranking" && kind !== "blog") ||
    !cleanId
  ) {
    return NextResponse.json(
      { error: "Valid action, kind, and id are required." },
      { status: 400 }
    );
  }

  const service = createServiceClient();
  const table = kind === "blog" ? "blogs" : "rankings";
  const selectCols =
    kind === "ranking"
      ? "id, user_id, status, preview_token, ranking_type, tier_variant, edition_id, seasons ( slug ), divisions ( slug ), editions ( slug, is_open, is_archived )"
      : "id, user_id, status, preview_token";

  const { data: rawRow, error: fetchErr } = await service
    .from(table)
    .select(selectCols)
    .eq("id", cleanId)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  }
  if (!rawRow) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const row = rawRow as unknown as {
    id: string;
    user_id: string;
    status: "draft" | "published";
    preview_token?: string | null;
    ranking_type?: string | null;
    tier_variant?: string | null;
    edition_id?: string | null;
    seasons?: { slug?: string } | { slug?: string }[] | null;
    divisions?: { slug?: string } | { slug?: string }[] | null;
    editions?:
      | { slug?: string; is_open?: boolean; is_archived?: boolean }
      | { slug?: string; is_open?: boolean; is_archived?: boolean }[]
      | null;
  };

  if (row.user_id !== auth.user.id && !auth.isAdmin) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  if (action === "ensure_preview_token") {
    if (row.status !== "draft") {
      return NextResponse.json(
        { error: "Preview links are only available for saved drafts." },
        { status: 400 }
      );
    }
    const token = row.preview_token || crypto.randomUUID();
    if (!row.preview_token) {
      const { error: upErr } = await service
        .from(table)
        .update({ preview_token: token })
        .eq("id", cleanId);
      if (upErr) {
        return NextResponse.json({ error: upErr.message }, { status: 500 });
      }
    }
    const basePath =
      kind === "blog"
        ? `/blog/${cleanId}`
        : row.ranking_type === "player"
        ? `/tierlist/${cleanId}`
        : `/rankings/${cleanId}`;
    return NextResponse.json({
      ok: true,
      previewToken: token,
      previewPath: `${basePath}?preview=${encodeURIComponent(token)}`,
    });
  }

  if (action === "revoke_preview_token") {
    const { error: upErr } = await service
      .from(table)
      .update({ preview_token: null })
      .eq("id", cleanId);
    if (upErr) {
      return NextResponse.json({ error: upErr.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  // action === "unpublish"
  if (row.status !== "published") {
    return NextResponse.json(
      { error: "Item is already a draft." },
      { status: 400 }
    );
  }

  if (!auth.isAdmin) {
    const { data: settings } = await supabase
      .from("app_settings")
      .select("maintenance_mode")
      .eq("id", 1)
      .maybeSingle();
    if (settings?.maintenance_mode) {
      return NextResponse.json(
        { error: "Rankr is currently in maintenance mode." },
        { status: 503 }
      );
    }
  }

  const ed = Array.isArray(row.editions) ? row.editions[0] : row.editions;
  if (kind === "ranking" && !auth.isAdmin && row.edition_id) {
    if (!ed?.is_open || ed?.is_archived) {
      return NextResponse.json(
        {
          error:
            "This edition is closed. Published rankings in locked editions cannot be unpublished.",
        },
        { status: 403 }
      );
    }
  }

  const { error: unpubErr } = await service
    .from(table)
    .update({ status: "draft", updated_at: new Date().toISOString() })
    .eq("id", cleanId);

  if (unpubErr) {
    return NextResponse.json({ error: unpubErr.message }, { status: 500 });
  }

  revalidateTag("home-stats");
  revalidateTag("browse-content");
  if (kind === "ranking") {
    revalidateTag("consensus-data");
  }

  let editPath = `/create?type=blog&edit=${encodeURIComponent(cleanId)}`;
  if (kind === "ranking") {
    const season = Array.isArray(row.seasons) ? row.seasons[0] : row.seasons;
    const division = Array.isArray(row.divisions)
      ? row.divisions[0]
      : row.divisions;
    const qp = new URLSearchParams();
    if (row.ranking_type === "player") qp.set("type", "player");
    if (season?.slug) qp.set("season", season.slug);
    if (row.ranking_type === "player") {
      qp.set("division", division?.slug ?? "all");
    } else if (division?.slug) {
      qp.set("division", division.slug);
    }
    if (ed?.slug) qp.set("edition", ed.slug);
    if (row.ranking_type === "player" && row.tier_variant) {
      qp.set("variant", row.tier_variant);
    }
    editPath = `/create?${qp.toString()}`;
  }

  return NextResponse.json({ ok: true, editPath });
}
