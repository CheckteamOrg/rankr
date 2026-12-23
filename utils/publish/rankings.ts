import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { evaluateContentModerationServer } from "@/utils/contentModerationServer";
import {
  checkCreatorPermission,
  handleBlockedContent,
  type PublishRequestBody,
} from "@/utils/publish/permissions";
import { dispatchPublishedRankingNotification } from "@/utils/publishNotifications";
import { normalizeRoster } from "@/utils/roles";
import type { tryCreateServiceClient } from "@/utils/supabase/server";

type ServiceDb = NonNullable<ReturnType<typeof tryCreateServiceClient>>;
type RankingOrTierBody = Extract<
  PublishRequestBody,
  { kind: "team_ranking" | "player_tier" }
>;

export async function handleRankingOrTierPublish(params: {
  adminDb: ServiceDb;
  userId: string;
  origin: string;
  now: string;
  body: RankingOrTierBody;
}): Promise<NextResponse> {
  const { adminDb, userId, origin, now, body } = params;
  const seasonId = String(body.seasonId ?? "").trim();
  const editionId = String(body.editionId ?? "").trim();
  const targetStatus = body.targetStatus === "published" ? "published" : "draft";

  if (!seasonId || !editionId) {
    return NextResponse.json(
      { error: "seasonId and editionId are required." },
      { status: 400 }
    );
  }

  const [{ data: seasonRow }, { data: editionRow }] = await Promise.all([
    adminDb
      .from("seasons")
      .select("id, name, theme_key, league_id, leagues ( name, short_name, theme_key )")
      .eq("id", seasonId)
      .maybeSingle(),
    adminDb
      .from("editions")
      .select("id, name, season_id, is_open, is_archived, is_players_only")
      .eq("id", editionId)
      .maybeSingle(),
  ]);

  if (!seasonRow || !editionRow || editionRow.season_id !== seasonId) {
    return NextResponse.json(
      { error: "Season or edition not found." },
      { status: 404 }
    );
  }

  const perm = await checkCreatorPermission(
    adminDb,
    userId,
    String(seasonRow.league_id)
  );
  if (!perm.ok) {
    return NextResponse.json({ error: perm.error }, { status: perm.status });
  }

  if (editionRow.is_archived) {
    return NextResponse.json(
      { error: "This edition is archived and read-only." },
      { status: 403 }
    );
  }
  if (targetStatus === "published" && !editionRow.is_open) {
    return NextResponse.json(
      { error: "This edition is currently locked for publishing." },
      { status: 403 }
    );
  }
  if (body.kind === "team_ranking" && editionRow.is_players_only) {
    return NextResponse.json(
      { error: "This edition only accepts player tier lists." },
      { status: 400 }
    );
  }

  const resolvedAuthor =
    body.authorName?.trim() || perm.profile.username || "Discord User";
  if (resolvedAuthor !== perm.profile.username) {
    if (targetStatus === "published") {
      const nameMod = await evaluateContentModerationServer([
        { field: "Author Name", value: resolvedAuthor },
      ]);
      if (nameMod.action === "block") {
        return handleBlockedContent({
          userId,
          username: resolvedAuthor,
          discordId: perm.discordId,
          contentType: body.kind === "player_tier" ? "tierlist" : "ranking",
          contentId: body.existingId ?? null,
          leagueId: seasonRow.league_id ?? null,
          title: "Display Name",
          blockedFields: nameMod.blockedFields,
          categories: nameMod.categories,
          matchedTerms: nameMod.matchedTerms,
        });
      }
    }
    if (!body.existingId) {
      const { error: profErr } = await adminDb
        .from("profiles")
        .update({ username: resolvedAuthor, updated_at: now })
        .eq("id", userId);
      if (profErr) {
        return NextResponse.json({ error: profErr.message }, { status: 500 });
      }
    }
  }

  const leagueRel = seasonRow.leagues as
    | { name?: string; short_name?: string | null; theme_key?: string | null }
    | { name?: string; short_name?: string | null; theme_key?: string | null }[]
    | null
    | undefined;
  const currentLeague = Array.isArray(leagueRel) ? leagueRel[0] : leagueRel;
  const seasonThemeKey =
    (seasonRow as { theme_key?: string | null }).theme_key ?? null;
  const leagueThemeKey = currentLeague?.theme_key ?? null;

  if (body.kind === "team_ranking") {
    const rawDivisionId = String(body.divisionId ?? "").trim();
    const dbDivisionId: string | null = rawDivisionId || null;

    let divisionRow: {
      id: string;
      name: string;
      season_id: string;
      logo_url: string | null;
      theme_key: string | null;
    } | null = null;

    if (dbDivisionId) {
      const { data } = await adminDb
        .from("divisions")
        .select("id, name, season_id, logo_url, theme_key")
        .eq("id", dbDivisionId)
        .maybeSingle();

      if (!data || data.season_id !== seasonId) {
        return NextResponse.json(
          { error: "Division not found for this season." },
          { status: 404 }
        );
      }
      divisionRow = data;
    } else {
      // Divisionless team ranking is only permitted when the season has 0 divisions
      const { count: seasonDivCount } = await adminDb
        .from("divisions")
        .select("id", { count: "exact", head: true })
        .eq("season_id", seasonId);
      if ((seasonDivCount ?? 0) > 0) {
        return NextResponse.json(
          { error: "A division must be selected for this season." },
          { status: 400 }
        );
      }
    }

    const entries = Array.isArray(body.entries) ? body.entries : [];
    if (entries.length === 0) {
      return NextResponse.json(
        { error: "At least one ranked team entry is required." },
        { status: 400 }
      );
    }

    const teamsQuery = adminDb
      .from("teams")
      .select("id, season_id, division_id, name, logo_url, roster, captain")
      .eq("season_id", seasonId);
    const { data: divTeams } = dbDivisionId
      ? await teamsQuery.eq("division_id", dbDivisionId)
      : await teamsQuery.is("division_id", null);

    const teamMap = new Map((divTeams ?? []).map((t) => [t.id, t]));
    for (const entry of entries) {
      if (!teamMap.has(entry.teamId)) {
        return NextResponse.json(
          { error: "Invalid team included in ranking." },
          { status: 400 }
        );
      }
    }

    const leaguePrefix =
      currentLeague?.short_name?.trim() || currentLeague?.name?.trim() || "";
    const scopeTitlePrefix = divisionRow
      ? divisionRow.name
      : `${leaguePrefix} ${seasonRow.name}`.trim() || seasonRow.name;
    const defaultTitle = `${scopeTitlePrefix} — ${editionRow.name}`;
    const authorNotes = String(body.authorNotes ?? "").trim();

    let modResult: Awaited<
      ReturnType<typeof evaluateContentModerationServer>
    > | null = null;
    if (targetStatus === "published") {
      modResult = await evaluateContentModerationServer([
        { field: "Author Name", value: resolvedAuthor },
        { field: "Title", value: defaultTitle },
        { field: "General Notes", value: authorNotes },
        ...entries.map((item) => ({
          field: `${teamMap.get(item.teamId)?.name ?? "Team"} Commentary`,
          value: item.commentary,
        })),
      ]);
      if (modResult.action === "block") {
        return handleBlockedContent({
          userId,
          username: resolvedAuthor,
          discordId: perm.discordId,
          contentType: "ranking",
          contentId: body.existingId ?? null,
          leagueId: seasonRow.league_id ?? null,
          title: defaultTitle,
          blockedFields: modResult.blockedFields,
          categories: modResult.categories,
          matchedTerms: modResult.matchedTerms,
        });
      }
    }

    let targetRankingId = body.existingId ? String(body.existingId).trim() : null;
    if (targetRankingId) {
      const { data: owned } = await adminDb
        .from("rankings")
        .select("id, user_id")
        .eq("id", targetRankingId)
        .maybeSingle();
      if (!owned || (owned.user_id !== userId && !perm.isAdmin)) {
        return NextResponse.json({ error: "Forbidden." }, { status: 403 });
      }
    } else {
      let existingLookup = adminDb
        .from("rankings")
        .select("id")
        .eq("user_id", userId)
        .eq("season_id", seasonId)
        .eq("edition_id", editionId)
        .eq("ranking_type", "team");
      existingLookup = dbDivisionId
        ? existingLookup.eq("division_id", dbDivisionId)
        : existingLookup.is("division_id", null);
      const { data: existingRow } = await existingLookup.maybeSingle();
      if (existingRow?.id) targetRankingId = existingRow.id;
    }

    let existingTeamPublishedAt: string | null = null;
    if (targetRankingId) {
      const { data: existingTeamRow } = await adminDb
        .from("rankings")
        .select("published_at")
        .eq("id", targetRankingId)
        .maybeSingle();
      existingTeamPublishedAt = existingTeamRow?.published_at ?? null;
    }

    const effectiveThemeSnapshot =
      divisionRow?.theme_key ?? seasonThemeKey ?? leagueThemeKey ?? null;

    const payload = {
      ...(targetRankingId ? {} : { user_id: userId }),
      season_id: seasonId,
      division_id: dbDivisionId,
      edition_id: editionId,
      ranking_type: "team" as const,
      title: defaultTitle,
      author_notes: authorNotes,
      status: targetStatus,
      published_at:
        targetStatus === "published"
          ? existingTeamPublishedAt ?? now
          : existingTeamPublishedAt ?? null,
      ...(targetStatus === "published" ? { preview_token: null } : {}),
      league_name_snapshot: currentLeague?.name ?? null,
      season_name_snapshot: seasonRow.name ?? null,
      division_name_snapshot: divisionRow?.name ?? null,
      division_logo_snapshot: divisionRow?.logo_url ?? null,
      division_theme_snapshot: effectiveThemeSnapshot,
      edition_name_snapshot: editionRow.name ?? null,
      updated_at: now,
    };

    const rankingRes = targetRankingId
      ? await adminDb
          .from("rankings")
          .update(payload)
          .eq("id", targetRankingId)
          .select("id, status, overlays")
          .single()
      : await adminDb
          .from("rankings")
          .insert(payload)
          .select("id, status, overlays")
          .single();

    if (rankingRes.error || !rankingRes.data) {
      return NextResponse.json(
        { error: rankingRes.error?.message ?? "Failed to save ranking." },
        { status: 500 }
      );
    }

    const savedId = rankingRes.data.id;
    const entriesToInsert = entries.map((item, idx) => {
      const rank = idx + 1;
      const team = teamMap.get(item.teamId)!;
      const rankChange =
        item.previousRank !== null && item.previousRank !== undefined
          ? item.previousRank - rank
          : null;
      return {
        ranking_id: savedId,
        team_id: team.id,
        rank,
        previous_rank: item.previousRank ?? null,
        rank_change: rankChange,
        commentary: String(item.commentary ?? ""),
        team_name_snapshot: team.name,
        team_logo_snapshot: team.logo_url ?? null,
        roster_snapshot: normalizeRoster(team.roster, team.captain),
      };
    });

    const { error: repErr } = await adminDb.rpc("replace_ranking_entries", {
      p_ranking_id: savedId,
      p_entries: entriesToInsert,
    });
    if (repErr) {
      console.error("[publish] replace_ranking_entries failed:", repErr.message);
      return NextResponse.json(
        { error: "Failed to save ranking entries." },
        { status: 500 }
      );
    }

    revalidateTag("home-stats");
    revalidateTag("browse-content");
    revalidateTag("consensus-data");

    if (targetStatus === "published" && modResult) {
      const overlays = Array.isArray(rankingRes.data.overlays)
        ? rankingRes.data.overlays
        : [];
      await dispatchPublishedRankingNotification({
        origin,
        userId,
        rankingId: savedId,
        leagueId: seasonRow.league_id ?? null,
        isPlayer: false,
        title: defaultTitle,
        username: resolvedAuthor,
        discordId: perm.discordId,
        leagueNameSnapshot: currentLeague?.name ?? null,
        seasonNameSnapshot: seasonRow.name ?? null,
        overlayCount: overlays.length,
        mod: modResult,
      });
    }

    return NextResponse.json({
      ok: true,
      id: savedId,
      status: rankingRes.data.status,
    });
  }

  // Player Tier List publish / unpublish
  const divisionScope = String(body.divisionScope ?? "all").trim();
  const dbDivisionId = divisionScope === "all" ? null : divisionScope;
  const divisionRow = dbDivisionId
    ? (
        await adminDb
          .from("divisions")
          .select("id, name, season_id, logo_url, theme_key")
          .eq("id", dbDivisionId)
          .maybeSingle()
      ).data
    : null;

  if (dbDivisionId && (!divisionRow || divisionRow.season_id !== seasonId)) {
    return NextResponse.json(
      { error: "Division not found for this season." },
      { status: 404 }
    );
  }

  const scopeTitle =
    divisionScope === "all"
      ? `${currentLeague?.short_name || currentLeague?.name || seasonRow.name || "League"} Player Tier List`
      : `${divisionRow?.name ?? "Division"} Player Tier List`;
  const defaultTitle = `${scopeTitle} — ${editionRow.name}`;
  const authorNotes = String(body.authorNotes ?? "").trim();
  const tierPayload = body.tierData;

  let modResult: Awaited<
    ReturnType<typeof evaluateContentModerationServer>
  > | null = null;
  if (targetStatus === "published") {
    modResult = await evaluateContentModerationServer([
      { field: "Author Name", value: resolvedAuthor },
      { field: "Title", value: defaultTitle },
      { field: "General Notes", value: authorNotes },
      ...(tierPayload?.sections ?? []).flatMap((sec) =>
        sec.tiers.flatMap((t) => [
          {
            field: `Tier "${t.label || "Untitled"}" Name`,
            value: t.label,
          },
          {
            field: `Tier "${t.label || "Untitled"}" Notes`,
            value: t.commentary,
          },
        ])
      ),
    ]);
    if (modResult.action === "block") {
      return handleBlockedContent({
        userId,
        username: resolvedAuthor,
        discordId: perm.discordId,
        contentType: "tierlist",
        contentId: body.existingId ?? null,
        leagueId: seasonRow.league_id ?? null,
        title: defaultTitle,
        blockedFields: modResult.blockedFields,
        categories: modResult.categories,
        matchedTerms: modResult.matchedTerms,
      });
    }
  }

  let targetRankingId = body.existingId ? String(body.existingId).trim() : null;
  if (targetRankingId) {
    const { data: owned } = await adminDb
      .from("rankings")
      .select("id, user_id")
      .eq("id", targetRankingId)
      .maybeSingle();
    if (!owned || (owned.user_id !== userId && !perm.isAdmin)) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
  } else {
    let lookup = adminDb
      .from("rankings")
      .select("id")
      .eq("user_id", userId)
      .eq("season_id", seasonId)
      .eq("edition_id", editionId)
      .eq("ranking_type", "player")
      .eq("tier_variant", body.tierVariant);
    lookup = dbDivisionId
      ? lookup.eq("division_id", dbDivisionId)
      : lookup.is("division_id", null);
    const { data: existingRow } = await lookup.maybeSingle();
    if (existingRow?.id) targetRankingId = existingRow.id;
  }

  let existingTierPublishedAt: string | null = null;
  if (targetRankingId) {
    const { data: existingTierRow } = await adminDb
      .from("rankings")
      .select("published_at")
      .eq("id", targetRankingId)
      .maybeSingle();
    existingTierPublishedAt = existingTierRow?.published_at ?? null;
  }

  const payload = {
    ...(targetRankingId ? {} : { user_id: userId }),
    season_id: seasonId,
    division_id: dbDivisionId,
    edition_id: editionId,
    ranking_type: "player" as const,
    tier_variant: body.tierVariant,
    tier_data: tierPayload,
    title: defaultTitle,
    author_notes: authorNotes,
    status: targetStatus,
    published_at:
      targetStatus === "published"
        ? existingTierPublishedAt ?? now
        : existingTierPublishedAt ?? null,
    ...(targetStatus === "published" ? { preview_token: null } : {}),
    league_name_snapshot: currentLeague?.name ?? null,
    season_name_snapshot: seasonRow.name ?? null,
    division_name_snapshot:
      divisionScope === "all" ? null : divisionRow?.name ?? null,
    division_logo_snapshot:
      divisionScope === "all" ? null : divisionRow?.logo_url ?? null,
    division_theme_snapshot:
      divisionScope === "all"
        ? seasonThemeKey ?? leagueThemeKey ?? null
        : divisionRow?.theme_key ?? seasonThemeKey ?? leagueThemeKey ?? null,
    edition_name_snapshot: editionRow.name ?? null,
    updated_at: now,
  };

  const tierRes = targetRankingId
    ? await adminDb
        .from("rankings")
        .update(payload)
        .eq("id", targetRankingId)
        .select("id, status, overlays")
        .single()
    : await adminDb
        .from("rankings")
        .insert(payload)
        .select("id, status, overlays")
        .single();

  if (tierRes.error || !tierRes.data) {
    return NextResponse.json(
      { error: tierRes.error?.message ?? "Failed to save tier list." },
      { status: 500 }
    );
  }

  const savedId = tierRes.data.id;

  if (targetStatus === "published") {
    let unpubQuery = adminDb
      .from("rankings")
      .update({ status: "draft" })
      .eq("user_id", userId)
      .eq("season_id", seasonId)
      .eq("edition_id", editionId)
      .eq("ranking_type", "player")
      .eq("status", "published")
      .neq("id", savedId);
    unpubQuery = dbDivisionId
      ? unpubQuery.eq("division_id", dbDivisionId)
      : unpubQuery.is("division_id", null);
    await unpubQuery;
  }

  revalidateTag("home-stats");
  revalidateTag("browse-content");

  if (targetStatus === "published" && modResult) {
    const overlays = Array.isArray(tierRes.data.overlays)
      ? tierRes.data.overlays
      : [];
    await dispatchPublishedRankingNotification({
      origin,
      userId,
      rankingId: savedId,
      leagueId: seasonRow.league_id ?? null,
      isPlayer: true,
      title: defaultTitle,
      username: resolvedAuthor,
      discordId: perm.discordId,
      leagueNameSnapshot: currentLeague?.name ?? null,
      seasonNameSnapshot: seasonRow.name ?? null,
      overlayCount: overlays.length,
      mod: modResult,
    });
  }

  return NextResponse.json({
    ok: true,
    id: savedId,
    status: tierRes.data.status,
  });
}
