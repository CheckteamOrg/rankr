export const PREFERRED_DIVISION_COOKIE = "rankr_preferred_division";
export const PREFERRED_TEAM_COOKIE = "rankr_team_hub_team";

const SIX_MONTHS_SEC = 60 * 60 * 24 * 180;

export function setPreferredDivisionCookie(
  divisionSlug: string | null | undefined
): void {
  if (typeof document === "undefined") return;
  const trimmed = divisionSlug?.trim();
  if (!trimmed || trimmed === "all") {
    document.cookie = `${PREFERRED_DIVISION_COOKIE}=; path=/; max-age=0; samesite=lax`;
    return;
  }
  document.cookie = `${PREFERRED_DIVISION_COOKIE}=${encodeURIComponent(
    trimmed
  )}; path=/; max-age=${SIX_MONTHS_SEC}; samesite=lax`;
}

export function setPreferredTeamCookie(
  teamId: string | null | undefined
): void {
  if (typeof document === "undefined") return;
  const trimmed = teamId?.trim();
  if (!trimmed) {
    document.cookie = `${PREFERRED_TEAM_COOKIE}=; path=/; max-age=0; samesite=lax`;
    return;
  }
  document.cookie = `${PREFERRED_TEAM_COOKIE}=${encodeURIComponent(
    trimmed
  )}; path=/; max-age=${SIX_MONTHS_SEC}; samesite=lax`;
}
