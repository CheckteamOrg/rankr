import { cookies } from "next/headers";

export const FOCUSED_SEASON_COOKIE = "rankr_focused_season";
export const PREFERRED_DIVISION_COOKIE = "rankr_preferred_division";
export const PREFERRED_TEAM_COOKIE = "rankr_team_hub_team";
export const UNFOCUSED_SENTINEL = "__all__";

export async function getFocusedSeasonContext(
  explicitSeason?: string
): Promise<{ slug: string | undefined; isExplicit: boolean }> {
  if (explicitSeason !== undefined) {
    const trimmed = explicitSeason.trim();
    if (!trimmed || trimmed === "all" || trimmed === UNFOCUSED_SENTINEL) {
      return { slug: undefined, isExplicit: true };
    }
    return { slug: trimmed, isExplicit: true };
  }
  const store = await cookies();
  const fromCookie = store.get(FOCUSED_SEASON_COOKIE)?.value?.trim();
  if (!fromCookie || fromCookie === UNFOCUSED_SENTINEL || fromCookie === "all") {
    return { slug: undefined, isExplicit: false };
  }
  return { slug: fromCookie, isExplicit: false };
}

export async function getFocusedSeasonSlug(
  explicitSeason?: string
): Promise<string | undefined> {
  const ctx = await getFocusedSeasonContext(explicitSeason);
  return ctx.slug;
}

export async function getHomeFocusContext(
  explicitSeason?: string
): Promise<{ slug: string | undefined; isExplicit: boolean }> {
  if (explicitSeason !== undefined) {
    const trimmed = explicitSeason.trim();
    if (!trimmed || trimmed === "all" || trimmed === UNFOCUSED_SENTINEL) {
      return { slug: UNFOCUSED_SENTINEL, isExplicit: true };
    }
    return { slug: trimmed, isExplicit: true };
  }
  const store = await cookies();
  const fromCookie = store.get(FOCUSED_SEASON_COOKIE)?.value?.trim();
  return { slug: fromCookie || undefined, isExplicit: false };
}

export async function getHomeFocusPreference(
  explicitSeason?: string
): Promise<string | undefined> {
  const ctx = await getHomeFocusContext(explicitSeason);
  return ctx.slug;
}

export async function getPreferredDivisionSlug(
  explicitDivision?: string
): Promise<string | undefined> {
  if (explicitDivision !== undefined) {
    const trimmed = explicitDivision.trim();
    return trimmed || undefined;
  }
  const store = await cookies();
  const fromCookie = store.get(PREFERRED_DIVISION_COOKIE)?.value?.trim();
  if (!fromCookie || fromCookie === "all") {
    return undefined;
  }
  return fromCookie;
}

export async function getPreferredTeamId(
  explicitTeamId?: string
): Promise<string | undefined> {
  if (explicitTeamId !== undefined) {
    const trimmed = explicitTeamId.trim();
    return trimmed || undefined;
  }
  const store = await cookies();
  const fromCookie = store.get(PREFERRED_TEAM_COOKIE)?.value?.trim();
  return fromCookie || undefined;
}
