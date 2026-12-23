import { NextResponse } from "next/server";
import { formatBlockedMessage } from "@/utils/contentModeration";
import {
  logModerationEvent,
  sendModerationWebhook,
} from "@/utils/moderationServer";
import type { tryCreateServiceClient } from "@/utils/supabase/server";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";
import type {
  PlayerTierListPayload,
  RankingOverlay,
  TierVariant,
} from "@/types/database";

export interface TeamRankingEntryInput {
  teamId: string;
  previousRank: number | null;
  commentary: string;
}

export type PublishRequestBody =
  | {
      kind: "team_ranking";
      targetStatus: "draft" | "published";
      existingId?: string | null;
      seasonId: string;
      divisionId: string | null;
      editionId: string;
      authorName?: string | null;
      authorNotes?: string;
      entries: TeamRankingEntryInput[];
    }
  | {
      kind: "player_tier";
      targetStatus: "draft" | "published";
      existingId?: string | null;
      seasonId: string;
      divisionScope: string;
      editionId: string;
      tierVariant: TierVariant;
      tierData: PlayerTierListPayload;
      authorName?: string | null;
      authorNotes?: string;
    }
  | {
      kind: "blog";
      targetStatus: "draft" | "published";
      existingId?: string | null;
      seasonId?: string | null;
      authorName?: string | null;
      title: string;
      subtitle?: string | null;
      bannerUrl?: string | null;
      content: string;
    }
  | {
      kind: "overlays";
      rankingId: string;
      overlays: RankingOverlay[];
    };

export function isAllowedByLeagueCheck(params: {
  isAdmin: boolean;
  isOperatorForLeague: boolean;
  leagueRequireAllowlist: boolean;
  globalRequireAllowlist: boolean;
  discordId: string | null;
  isUserInLeagueAllowlist: boolean;
  isUserInGlobalAllowlist: boolean;
}): boolean {
  if (params.isAdmin || params.isOperatorForLeague) return true;
  if (params.leagueRequireAllowlist) {
    return Boolean(params.discordId && params.isUserInLeagueAllowlist);
  }
  if (!params.globalRequireAllowlist) return true;
  return Boolean(params.discordId && params.isUserInGlobalAllowlist);
}

export async function checkCreatorPermission(
  adminDb: NonNullable<ReturnType<typeof tryCreateServiceClient>>,
  userId: string,
  leagueId: string | null
) {
  const [{ data: profile }, { data: settings }] = await Promise.all([
    adminDb
      .from("profiles")
      .select("id, discord_id, username, is_admin, is_banned")
      .eq("id", userId)
      .maybeSingle(),
    adminDb
      .from("app_settings")
      .select("maintenance_mode, require_allowlist")
      .eq("id", 1)
      .maybeSingle(),
  ]);

  if (!profile) {
    return { ok: false as const, status: 403, error: "Profile not found." };
  }
  const auth = await getServerAuthContext();
  const activeViewAs =
    auth.realIsAdmin && auth.user?.id === userId ? auth.viewAs : null;

  if (profile.is_banned || activeViewAs?.mode === "banned") {
    return {
      ok: false as const,
      status: 403,
      error: "Your account has been suspended from posting or editing.",
    };
  }
  const isAdmin = activeViewAs ? false : Boolean(profile.is_admin);
  if (settings?.maintenance_mode && !isAdmin) {
    return {
      ok: false as const,
      status: 403,
      error: "Rankr is temporarily offline for maintenance.",
    };
  }

  const discordId = profile.discord_id ? String(profile.discord_id) : null;

  if (activeViewAs) {
    if (activeViewAs.mode === "captain") {
      return {
        ok: false as const,
        status: 403,
        error: "You do not have creator access for this league.",
      };
    }
    if (activeViewAs.mode === "operator") {
      if (!leagueId || leagueId !== activeViewAs.leagueId) {
        return {
          ok: false as const,
          status: 403,
          error: "You do not have creator access for this league.",
        };
      }
      return { ok: true as const, profile, discordId, isAdmin: false };
    }
    const creatorAccess = activeViewAs.creatorAccess ?? "none";
    if (creatorAccess === "none") {
      return {
        ok: false as const,
        status: 403,
        error: "Rankr creator access is currently invite-only.",
      };
    }
    if (creatorAccess === "league") {
      if (!leagueId || leagueId !== activeViewAs.leagueId) {
        return {
          ok: false as const,
          status: 403,
          error: "You do not have creator access for this league.",
        };
      }
      return { ok: true as const, profile, discordId, isAdmin: false };
    }
    if (leagueId) {
      const { data: league } = await adminDb
        .from("leagues")
        .select("id, require_allowlist")
        .eq("id", leagueId)
        .maybeSingle();
      if (!league) {
        return { ok: false as const, status: 404, error: "League not found." };
      }
      if (league.require_allowlist) {
        return {
          ok: false as const,
          status: 403,
          error: "You do not have creator access for this league.",
        };
      }
    }
    return { ok: true as const, profile, discordId, isAdmin: false };
  }

  if (!leagueId) {
    if (!isAdmin && settings?.require_allowlist) {
      if (!discordId) {
        return { ok: false as const, status: 403, error: "Not authorized." };
      }
      const { data: globalRow } = await adminDb
        .from("allowed_discord_users")
        .select("discord_id")
        .eq("discord_id", discordId)
        .maybeSingle();
      if (!globalRow) {
        return { ok: false as const, status: 403, error: "Not authorized." };
      }
    }
    return {
      ok: true as const,
      profile,
      discordId,
      isAdmin,
    };
  }

  const [{ data: league }, opRes, allowedRes, globalAllowedRes] =
    await Promise.all([
      adminDb
        .from("leagues")
        .select("id, require_allowlist")
        .eq("id", leagueId)
        .maybeSingle(),
      discordId
        ? adminDb
            .from("league_operators")
            .select("id")
            .eq("league_id", leagueId)
            .eq("discord_id", discordId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      discordId
        ? adminDb
            .from("league_allowed_users")
            .select("id")
            .eq("league_id", leagueId)
            .eq("discord_id", discordId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      discordId
        ? adminDb
            .from("allowed_discord_users")
            .select("discord_id")
            .eq("discord_id", discordId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

  if (!league) {
    return { ok: false as const, status: 404, error: "League not found." };
  }

  const allowed = isAllowedByLeagueCheck({
    isAdmin,
    isOperatorForLeague: Boolean(opRes.data),
    leagueRequireAllowlist: Boolean(league.require_allowlist),
    globalRequireAllowlist: Boolean(settings?.require_allowlist),
    discordId,
    isUserInLeagueAllowlist: Boolean(allowedRes.data),
    isUserInGlobalAllowlist: Boolean(globalAllowedRes.data),
  });

  if (!allowed) {
    return {
      ok: false as const,
      status: 403,
      error: league.require_allowlist
        ? "You do not have creator access for this league."
        : "Rankr creator access is currently invite-only.",
    };
  }

  return {
    ok: true as const,
    profile,
    discordId,
    isAdmin,
  };
}

export async function handleBlockedContent(params: {
  userId: string;
  username: string;
  discordId: string | null;
  contentType: "ranking" | "tierlist" | "blog";
  contentId?: string | null;
  leagueId?: string | null;
  title: string;
  blockedFields: string[];
  categories: string[];
  matchedTerms: string[];
}) {
  const {
    userId,
    username,
    discordId,
    contentType,
    contentId,
    leagueId,
    title,
    blockedFields,
    categories,
    matchedTerms,
  } = params;

  await Promise.all([
    logModerationEvent({
      userId,
      contentType,
      contentId: contentId ?? null,
      leagueId: leagueId ?? null,
      action: "blocked",
      categories,
      fieldNames: blockedFields,
      matchedTerms,
      titleSnapshot: title,
    }),
    sendModerationWebhook({
      title: "🛡️ Blocked Publish Attempt",
      color: 0xe84a1b,
      description: `**${title || `Untitled (${contentType})`}**\nServer publish check blocked prohibited content from going live.`,
      pingModerator: true,
      fields: [
        {
          name: "Author",
          value: `${username} (${discordId ?? "N/A"})`,
          inline: true,
        },
        {
          name: "Content Type",
          value: contentType,
          inline: true,
        },
        {
          name: "Blocked Fields",
          value: blockedFields.join(", ") || "Unknown",
          inline: false,
        },
        {
          name: "Matched / Categories",
          value: (() => {
            const terms = matchedTerms.filter((t) => !t.startsWith("excerpt:"));
            return terms.length > 0
              ? `${categories.join(", ")} (\`${terms.join("`, `")}\`)`
              : categories.join(", ") || "prohibited";
          })(),
          inline: false,
        },
        ...(() => {
          const excerpts = matchedTerms
            .filter((t) => t.startsWith("excerpt:"))
            .map((t) => t.slice("excerpt:".length).trim())
            .filter(Boolean);
          return excerpts.length > 0
            ? [
                {
                  name: "Offending Excerpt",
                  value: excerpts.join("\n").replace(/`/g, "'").slice(0, 300),
                  inline: false,
                },
              ]
            : [];
        })(),
      ],
    }),
  ]);

  const message = formatBlockedMessage(blockedFields);
  return NextResponse.json(
    {
      ok: false,
      blocked: true,
      blockedFields,
      message,
      error: message,
    },
    { status: 422 }
  );
}
