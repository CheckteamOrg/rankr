import type { SupabaseClient } from "@supabase/supabase-js";
import { sanitizeExternalUrl } from "@/utils/sanitizeUrl";

const ALLOWED_EXT = new Set(["png", "jpg", "jpeg", "webp", "gif"]);

export async function mirrorUserAvatarBackup(
  adminDb: SupabaseClient,
  userId: string,
  rawAvatarUrl: string | null | undefined
): Promise<string | null> {
  const safeUrl = sanitizeExternalUrl(rawAvatarUrl);
  if (!safeUrl || !userId) return null;

  try {
    const parsed = new URL(safeUrl);
    if (parsed.hostname !== "cdn.discordapp.com") return null;

    const res = await fetch(safeUrl, {
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (!res.ok) return null;

    const contentType = res.headers.get("content-type")?.split(";")[0]?.trim() || "image/png";
    const extFromPath = parsed.pathname.split(".").pop()?.toLowerCase() ?? "png";
    const ext = ALLOWED_EXT.has(extFromPath) ? extFromPath : "png";

    const bytes = await res.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > 2 * 1024 * 1024) {
      return null;
    }

    const storagePath = `${userId}.${ext}`;
    const { error: uploadErr } = await adminDb.storage
      .from("user-avatars")
      .upload(storagePath, bytes, {
        upsert: true,
        contentType,
        cacheControl: "31536000",
      });

    if (uploadErr) return null;

    const { data: pub } = adminDb.storage
      .from("user-avatars")
      .getPublicUrl(storagePath);

    const backupUrl = sanitizeExternalUrl(`${pub.publicUrl}?v=${Date.now()}`);
    if (!backupUrl) return null;

    await adminDb
      .from("profiles")
      .update({ backup_avatar_url: backupUrl })
      .eq("id", userId);

    return backupUrl;
  } catch {
    return null;
  }
}
