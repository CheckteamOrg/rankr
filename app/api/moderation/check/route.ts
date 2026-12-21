import { NextResponse } from "next/server";
import { parseJsonBody } from "@/utils/apiAuth";
import { checkRateLimit } from "@/utils/rateLimit";
import {
  formatBlockedMessage,
  type ModerationFieldInput,
} from "@/utils/contentModeration";
import { evaluateContentModerationServer } from "@/utils/contentModerationServer";
import {
  logModerationEvent,
  sendModerationWebhook,
  type ModerationContentType,
} from "@/utils/moderationServer";
import { createClient } from "@/utils/supabase/server";

const MAX_FIELDS = 100;
const MAX_TOTAL_CHARS = 100_000;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("username, discord_id, is_banned")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.is_banned) {
    return NextResponse.json({ error: "Account suspended." }, { status: 403 });
  }

  const rl = checkRateLimit(`moderation:${user.id}`, 30, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Too many moderation checks. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const body = await parseJsonBody<{
    contentType?: ModerationContentType;
    contentId?: string | null;
    leagueId?: string | null;
    seasonId?: string | null;
    title?: string | null;
    fields?: ModerationFieldInput[];
    markdownContent?: string | null;
  }>(request, "moderation/check");

  if (!body?.contentType || !Array.isArray(body.fields)) {
    return NextResponse.json(
      { error: "Missing contentType or fields" },
      { status: 400 }
    );
  }

  if (body.fields.length > MAX_FIELDS) {
    return NextResponse.json(
      { error: `Too many fields (max ${MAX_FIELDS}).` },
      { status: 400 }
    );
  }

  const markdownContent =
    typeof body.markdownContent === "string"
      ? body.markdownContent.slice(0, MAX_TOTAL_CHARS)
      : null;

  const totalFieldChars = body.fields.reduce(
    (sum, f) => sum + String(f?.value ?? "").length,
    0
  );
  if (totalFieldChars > MAX_TOTAL_CHARS) {
    return NextResponse.json(
      { error: "Content exceeds maximum moderation payload size." },
      { status: 400 }
    );
  }

  const mod = await evaluateContentModerationServer(body.fields, {
    markdownContent,
  });

  if (mod.action === "block") {
    let resolvedLeagueId =
      typeof body.leagueId === "string" && body.leagueId.trim()
        ? body.leagueId.trim()
        : null;
    if (
      !resolvedLeagueId &&
      typeof body.seasonId === "string" &&
      body.seasonId.trim()
    ) {
      const { data: seasonRow } = await supabase
        .from("seasons")
        .select("league_id")
        .eq("id", body.seasonId.trim())
        .maybeSingle();
      resolvedLeagueId = seasonRow?.league_id
        ? String(seasonRow.league_id)
        : null;
    }

    await Promise.all([
      logModerationEvent({
        userId: user.id,
        contentType: body.contentType,
        contentId: body.contentId ?? null,
        leagueId: resolvedLeagueId,
        action: "blocked",
        categories: mod.categories,
        fieldNames: mod.blockedFields,
        matchedTerms: mod.matchedTerms,
        titleSnapshot: body.title ?? null,
      }),
      sendModerationWebhook({
        title: "🛡️ Blocked Publish Attempt",
        color: 0xe84a1b,
        description: `**${body.title || `Untitled (${body.contentType})`}**\nPre-publish check blocked prohibited content from going live.`,
        pingModerator: true,
        fields: [
          {
            name: "Author",
            value: `${profile?.username ?? "Unknown"} (${
              profile?.discord_id ?? "N/A"
            })`,
            inline: true,
          },
          {
            name: "Content Type",
            value: body.contentType,
            inline: true,
          },
          {
            name: "Blocked Fields",
            value: mod.blockedFields.join(", ") || "Unknown",
            inline: false,
          },
          {
            name: "Matched / Categories",
            value: (() => {
              const terms = mod.matchedTerms.filter(
                (t) => !t.startsWith("excerpt:")
              );
              return terms.length > 0
                ? `${mod.categories.join(", ")} (\`${terms.join("`, `")}\`)`
                : mod.categories.join(", ") || "prohibited";
            })(),
            inline: false,
          },
          ...(mod.flaggedExcerpts.length > 0
            ? [
                {
                  name: "Offending Excerpt",
                  value: mod.flaggedExcerpts
                    .join("\n")
                    .replace(/`/g, "'")
                    .slice(0, 300),
                  inline: false,
                },
              ]
            : []),
        ],
      }),
    ]);

    return NextResponse.json({
      action: "block",
      blockedFields: mod.blockedFields,
      message: formatBlockedMessage(mod.blockedFields),
    });
  }

  return NextResponse.json({ action: mod.action });
}
