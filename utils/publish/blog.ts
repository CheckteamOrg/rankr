import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { evaluateContentModerationServer } from "@/utils/contentModerationServer";
import {
  checkCreatorPermission,
  handleBlockedContent,
  type PublishRequestBody,
} from "@/utils/publish/permissions";
import { dispatchPublishedBlogNotification } from "@/utils/publishNotifications";
import { sanitizeExternalUrl } from "@/utils/sanitizeUrl";
import type { tryCreateServiceClient } from "@/utils/supabase/server";

type ServiceDb = NonNullable<ReturnType<typeof tryCreateServiceClient>>;
type BlogBody = Extract<PublishRequestBody, { kind: "blog" }>;

export async function handleBlogPublish(params: {
  adminDb: ServiceDb;
  userId: string;
  origin: string;
  now: string;
  body: BlogBody;
}): Promise<NextResponse> {
  const { adminDb, userId, origin, now, body } = params;
  const trimmedTitle = String(body.title ?? "").trim();
  const content = String(body.content ?? "");
  const targetStatus = body.targetStatus === "published" ? "published" : "draft";
  const seasonId = body.seasonId ? String(body.seasonId).trim() : null;

  if (!trimmedTitle) {
    return NextResponse.json(
      { error: "Please enter a title for your blog post." },
      { status: 400 }
    );
  }
  if (targetStatus === "published" && !content.trim()) {
    return NextResponse.json(
      { error: "Please write some content before publishing." },
      { status: 400 }
    );
  }

  const { data: seasonRow } = seasonId
    ? await adminDb
        .from("seasons")
        .select("id, name, league_id, leagues ( name )")
        .eq("id", seasonId)
        .maybeSingle()
    : { data: null };

  if (seasonId && !seasonRow) {
    return NextResponse.json({ error: "Season not found." }, { status: 404 });
  }

  const perm = await checkCreatorPermission(
    adminDb,
    userId,
    seasonRow?.league_id ?? null
  );
  if (!perm.ok) {
    return NextResponse.json({ error: perm.error }, { status: perm.status });
  }

  const displayAuthor =
    body.authorName?.trim() || perm.profile.username || "Discord User";
  const cleanSubtitle = body.subtitle?.trim() || null;
  const cleanBanner = body.bannerUrl?.trim()
    ? sanitizeExternalUrl(body.bannerUrl.trim(), { allowRelative: true })
    : null;
  if (body.bannerUrl?.trim() && !cleanBanner) {
    return NextResponse.json(
      { error: "Banner URL must be a valid http(s) URL." },
      { status: 400 }
    );
  }

  let modResult: Awaited<
    ReturnType<typeof evaluateContentModerationServer>
  > | null = null;
  if (targetStatus === "published") {
    modResult = await evaluateContentModerationServer(
      [
        { field: "Username", value: perm.profile.username },
        { field: "Author Name", value: displayAuthor },
        { field: "Title", value: trimmedTitle },
        { field: "Subtitle", value: cleanSubtitle },
        { field: "Blog Body", value: content },
      ],
      { markdownContent: content }
    );
    if (modResult.action === "block") {
      return handleBlockedContent({
        userId,
        username: perm.profile.username,
        discordId: perm.discordId,
        contentType: "blog",
        contentId: body.existingId ?? null,
        leagueId: seasonRow?.league_id ?? null,
        title: trimmedTitle,
        blockedFields: modResult.blockedFields,
        categories: modResult.categories,
        matchedTerms: modResult.matchedTerms,
      });
    }
  }

  let publishedAtValue: string | null = null;
  if (body.existingId) {
    const { data: existingBlog } = await adminDb
      .from("blogs")
      .select("id, user_id, published_at")
      .eq("id", body.existingId)
      .maybeSingle();

    if (!existingBlog) {
      return NextResponse.json({ error: "Blog not found." }, { status: 404 });
    }
    if (existingBlog.user_id !== userId && !perm.isAdmin) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    publishedAtValue =
      targetStatus === "published"
        ? existingBlog.published_at ?? now
        : existingBlog.published_at ?? null;
  } else if (targetStatus === "published") {
    publishedAtValue = now;
  }

  const leagueRel = seasonRow?.leagues as
    | { name?: string }
    | { name?: string }[]
    | null
    | undefined;
  const leagueNameSnapshot = Array.isArray(leagueRel)
    ? leagueRel[0]?.name ?? null
    : leagueRel?.name ?? null;
  const seasonNameSnapshot = seasonRow?.name ?? null;

  const payload = {
    ...(body.existingId ? {} : { user_id: userId }),
    author_name: displayAuthor,
    title: trimmedTitle,
    subtitle: cleanSubtitle,
    banner_url: cleanBanner,
    content,
    season_id: seasonId,
    season_name_snapshot: seasonNameSnapshot,
    league_name_snapshot: leagueNameSnapshot,
    status: targetStatus,
    published_at: publishedAtValue,
    ...(targetStatus === "published" ? { preview_token: null } : {}),
    updated_at: now,
  };

  let savedId = body.existingId ? String(body.existingId) : null;
  if (savedId) {
    const { error } = await adminDb
      .from("blogs")
      .update(payload)
      .eq("id", savedId);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
  } else {
    const { data: inserted, error } = await adminDb
      .from("blogs")
      .insert(payload)
      .select("id")
      .single();
    if (error || !inserted) {
      return NextResponse.json(
        { error: error?.message ?? "Failed to create blog." },
        { status: 500 }
      );
    }
    savedId = inserted.id;
  }

  revalidateTag("home-stats");
  revalidateTag("browse-content");

  if (targetStatus === "published" && modResult && savedId) {
    await dispatchPublishedBlogNotification({
      origin,
      userId,
      blogId: savedId,
      leagueId: seasonRow?.league_id ?? null,
      title: trimmedTitle,
      authorDisplay: displayAuthor || perm.profile.username,
      discordId: perm.discordId,
      leagueNameSnapshot,
      seasonNameSnapshot,
      hasBanner: Boolean(cleanBanner),
      mod: modResult,
    });
  }

  return NextResponse.json({ ok: true, id: savedId, status: targetStatus });
}
