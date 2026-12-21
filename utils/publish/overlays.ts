import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { cleanupRankingOverlays } from "@/utils/blogMedia";
import type { ModerationFieldInput } from "@/utils/contentModeration";
import { evaluateContentModerationServer } from "@/utils/contentModerationServer";
import {
  checkCreatorPermission,
  type PublishRequestBody,
} from "@/utils/publish/permissions";
import { dispatchPublishedRankingNotification } from "@/utils/publishNotifications";
import { sanitizeExternalUrl } from "@/utils/sanitizeUrl";
import type { tryCreateServiceClient } from "@/utils/supabase/server";
import type { PlayerTierListPayload, RankingOverlay } from "@/types/database";

type ServiceDb = NonNullable<ReturnType<typeof tryCreateServiceClient>>;
type OverlaysBody = Extract<PublishRequestBody, { kind: "overlays" }>;

export async function handleOverlaysPublish(params: {
  adminDb: ServiceDb;
  userId: string;
  origin: string;
  now: string;
  body: OverlaysBody;
}): Promise<NextResponse> {
  const { adminDb, userId, origin, now, body } = params;
  const rankingId = String(body.rankingId ?? "").trim();
  if (!rankingId) {
    return NextResponse.json(
      { error: "rankingId is required." },
      { status: 400 }
    );
  }

  const { data: existing } = await adminDb
    .from("rankings")
    .select(
      "id, user_id, season_id, status, ranking_type, title, author_notes, tier_data, overlays, league_name_snapshot, season_name_snapshot"
    )
    .eq("id", rankingId)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Ranking not found." }, { status: 404 });
  }

  const { data: seasonRow } = existing.season_id
    ? await adminDb
        .from("seasons")
        .select("league_id")
        .eq("id", existing.season_id)
        .maybeSingle()
    : { data: null };

  const perm = await checkCreatorPermission(
    adminDb,
    userId,
    seasonRow?.league_id ?? null
  );
  if (!perm.ok) {
    return NextResponse.json({ error: perm.error }, { status: perm.status });
  }

  if (existing.user_id !== userId && !perm.isAdmin) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const incomingOverlays = Array.isArray(body.overlays)
    ? body.overlays.slice(0, 12)
    : [];
  const sanitizedOverlays: RankingOverlay[] = [];
  for (const o of incomingOverlays) {
    const safeUrl = sanitizeExternalUrl(o?.url);
    if (!safeUrl) continue;
    const rawX = Number(o.x);
    const rawY = Number(o.y);
    const rawW = Number(o.width);
    sanitizedOverlays.push({
      id: String(o.id ?? "").slice(0, 64) || crypto.randomUUID(),
      url: safeUrl,
      x: Math.max(-10, Math.min(100, Number.isFinite(rawX) ? rawX : 38)),
      y: Math.max(-10, Math.min(100, Number.isFinite(rawY) ? rawY : 25)),
      width: Math.max(4, Math.min(80, Number.isFinite(rawW) ? rawW : 18)),
    });
  }

  const keptUrls = new Set(sanitizedOverlays.map((o) => o.url));
  const oldOverlays = Array.isArray(existing.overlays)
    ? (existing.overlays as { url?: string | null }[])
    : [];
  const removedOverlays = oldOverlays.filter(
    (o) => o?.url && !keptUrls.has(o.url)
  );
  if (removedOverlays.length > 0) {
    await cleanupRankingOverlays(adminDb, removedOverlays);
  }

  const { error: upErr } = await adminDb
    .from("rankings")
    .update({
      overlays: sanitizedOverlays,
      updated_at: now,
    })
    .eq("id", rankingId);

  if (upErr) {
    return NextResponse.json({ error: upErr.message }, { status: 500 });
  }

  revalidateTag("home-stats");
  revalidateTag("browse-content");

  if (sanitizedOverlays.length > 0 && existing.status === "published") {
    const isPlayer = existing.ranking_type === "player";
    const tierData = existing.tier_data as PlayerTierListPayload | null;
    const fields: ModerationFieldInput[] = [
      { field: "Username", value: perm.profile.username },
      { field: "Title", value: existing.title },
      { field: "General Notes", value: existing.author_notes },
      ...(tierData?.sections ?? []).flatMap((sec) =>
        sec.tiers.flatMap((t) => [
          { field: `Tier Name (${t.label || "Untitled"})`, value: t.label },
          {
            field: `Tier Notes (${t.label || "Untitled"})`,
            value: t.commentary,
          },
        ])
      ),
    ];
    const mod = await evaluateContentModerationServer(fields);
    await dispatchPublishedRankingNotification({
      origin,
      userId,
      rankingId,
      leagueId: seasonRow?.league_id ?? null,
      isPlayer,
      title:
        existing.title ||
        (isPlayer ? "Player Tier List" : "Team Power Ranking"),
      username: perm.profile.username,
      discordId: perm.discordId,
      leagueNameSnapshot: existing.league_name_snapshot ?? null,
      seasonNameSnapshot: existing.season_name_snapshot ?? null,
      overlayCount: sanitizedOverlays.length,
      mod,
    });
  }

  return NextResponse.json({ ok: true, overlays: sanitizedOverlays });
}
