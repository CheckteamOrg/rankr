import { cache } from "react";
import { cookies } from "next/headers";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";

export const RUNBACK_PREVIEW_COOKIE_NAME = "rankr_preview_runback";

export interface RunbackPreviewState {
  seasonSlug: string;
  seasonName?: string;
  leagueId?: string | null;
}

function parsePreviewCookie(raw: string | undefined): RunbackPreviewState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object") return null;
    const seasonSlug =
      typeof parsed.seasonSlug === "string" ? parsed.seasonSlug.trim() : "";
    if (!seasonSlug) return null;
    const seasonName =
      typeof parsed.seasonName === "string" && parsed.seasonName.trim()
        ? parsed.seasonName.trim().slice(0, 80)
        : undefined;
    const leagueId =
      typeof parsed.leagueId === "string" && parsed.leagueId.trim()
        ? parsed.leagueId.trim()
        : null;
    return { seasonSlug, seasonName, leagueId };
  } catch {
    return null;
  }
}

/**
 * Returns the active admin/operator Runback Live Site preview state for the
 * current request, or null if not set or if the viewer is not authorized staff.
 * Zero overhead for public visitors without the preview cookie.
 */
export const getActiveRunbackPreview = cache(
  async (): Promise<RunbackPreviewState | null> => {
    const cookieStore = await cookies();
    const raw = cookieStore.get(RUNBACK_PREVIEW_COOKIE_NAME)?.value;
    const parsed = parsePreviewCookie(raw);
    if (!parsed) return null;

    const auth = await getServerAuthContext();
    if (!auth.user || auth.isBanned) return null;
    if (auth.isAdmin) return parsed;
    if (
      parsed.leagueId &&
      auth.operatorLeagueIds.includes(parsed.leagueId)
    ) {
      return parsed;
    }
    if (!parsed.leagueId && auth.isOperator) {
      return parsed;
    }
    return null;
  }
);

export function isRunbackPreviewForSeason(
  preview: RunbackPreviewState | null,
  seasonSlug?: string | null
): boolean {
  if (!preview || !seasonSlug) return false;
  return preview.seasonSlug.toLowerCase() === seasonSlug.trim().toLowerCase();
}
