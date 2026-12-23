import type { SupabaseClient } from "@supabase/supabase-js";
import type { ViewAsState } from "@/utils/supabase/serverAuth";

/**
 * Checks whether the currently authenticated user is permitted to author/edit
 * untagged global content (e.g. untagged blogs) under global allowlist settings.
 * Fails closed on database/RPC errors.
 */
export async function checkUserAllowlisted(
  supabase: SupabaseClient
): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_allowlisted");
  if (error) {
    return false;
  }
  return data === true;
}

/**
 * Checks whether the currently authenticated user can author/edit content
 * for a specific league (or global untagged content when `leagueId` is null).
 * Fails closed on database/RPC errors.
 */
export async function checkUserAllowlistedForLeague(
  supabase: SupabaseClient,
  leagueId: string | null | undefined
): Promise<boolean> {
  if (!leagueId) {
    return checkUserAllowlisted(supabase);
  }
  const { data, error } = await supabase.rpc("is_allowlisted_for_league", {
    target_league_id: leagueId,
  });
  if (error) {
    return false;
  }
  return data === true;
}

export interface CreatorAccessSummary {
  canCreateUntaggedBlog: boolean;
  /** null means unrestricted across all leagues (e.g. Site Admin) */
  allowedLeagueIds: string[] | null;
}

export async function getCreatorAccessSummary(
  supabase: SupabaseClient,
  isAdmin: boolean,
  discordId: string | null,
  operatorLeagueIds: string[],
  leagues: { id: string; require_allowlist?: boolean | null }[],
  viewAs?: ViewAsState | null
): Promise<CreatorAccessSummary> {
  if (viewAs) {
    if (viewAs.mode === "banned" || viewAs.mode === "captain") {
      return { canCreateUntaggedBlog: false, allowedLeagueIds: [] };
    }
    if (viewAs.mode === "operator") {
      return {
        canCreateUntaggedBlog: false,
        allowedLeagueIds: [viewAs.leagueId],
      };
    }
    const creatorAccess = viewAs.creatorAccess ?? "none";
    if (creatorAccess === "global") {
      return {
        canCreateUntaggedBlog: true,
        allowedLeagueIds: leagues
          .filter((l) => !l.require_allowlist)
          .map((l) => l.id),
      };
    }
    if (creatorAccess === "league") {
      return {
        canCreateUntaggedBlog: false,
        allowedLeagueIds: viewAs.leagueId ? [viewAs.leagueId] : [],
      };
    }
    return { canCreateUntaggedBlog: false, allowedLeagueIds: [] };
  }

  const canCreateUntaggedBlog = isAdmin
    ? true
    : await checkUserAllowlisted(supabase);

  if (isAdmin) {
    return { canCreateUntaggedBlog: true, allowedLeagueIds: null };
  }

  let leagueAllowedSet = new Set<string>();
  if (discordId) {
    const { data, error } = await supabase
      .from("league_allowed_users")
      .select("league_id")
      .eq("discord_id", discordId);
    if (!error && Array.isArray(data)) {
      leagueAllowedSet = new Set(
        data.map((r) => String(r.league_id ?? "")).filter(Boolean)
      );
    }
  }

  const operatorSet = new Set(operatorLeagueIds);
  const allowedLeagueIds = leagues
    .filter((l) => {
      if (operatorSet.has(l.id)) return true;
      if (!l.require_allowlist) return canCreateUntaggedBlog;
      return leagueAllowedSet.has(l.id);
    })
    .map((l) => l.id);

  return { canCreateUntaggedBlog, allowedLeagueIds };
}
