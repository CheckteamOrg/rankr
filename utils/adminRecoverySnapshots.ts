import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllPages } from "@/utils/supabasePagination";

export type RecoveryEntityType =
  | "league"
  | "season"
  | "division"
  | "edition"
  | "team"
  | "manual_season_backup"
  | "stats_data_backup";

export interface RecoverySnapshotSummary {
  seasons: number;
  divisions: number;
  editions: number;
  teams: number;
  captains: number;
  seasonPlayers: number;
  matches: number;
  rankingsLinked: number;
  entriesLinked: number;
  blogsLinked: number;
  games?: number;
  drafts?: number;
}

export interface RecoverySnapshotPayload {
  leagues: Record<string, unknown>[];
  division_themes: Record<string, unknown>[];
  league_operators: Record<string, unknown>[];
  league_allowed_users: Record<string, unknown>[];
  seasons: Record<string, unknown>[];
  divisions: Record<string, unknown>[];
  editions: Record<string, unknown>[];
  teams: Record<string, unknown>[];
  team_captains: Record<string, unknown>[];
  season_players: Record<string, unknown>[];
  season_matches: Record<string, unknown>[];
  tournament_codes: Record<string, unknown>[];
  season_config_backups: Record<string, unknown>[];
  league_game_participants: Record<string, unknown>[];
  match_drafts_rows?: Record<string, unknown>[];
  links: {
    rankings: {
      id: string;
      season_id: string | null;
      division_id: string | null;
      edition_id: string | null;
    }[];
    ranking_entries: { id: string; team_id: string | null }[];
    blogs: { id: string; season_id: string | null }[];
    match_drafts: { game_id: string; season_id: string | null }[];
    league_match_records: {
      game_id: string;
      season_id: string | null;
      match_id: string | null;
    }[];
    season_matches_team_links: {
      id: string;
      team_a_id: string | null;
      team_b_id: string | null;
      game1_blue_team_id?: string | null;
      winner_team_id?: string | null;
    }[];
    riot_player_stats_cache: {
      id: string;
      season_id: string | null;
      division_id: string | null;
      team_id: string | null;
    }[];
  };
}

export interface AdminRecoverySnapshotRow {
  id: string;
  entity_type: RecoveryEntityType;
  entity_id: string;
  entity_name: string;
  league_id: string | null;
  summary: RecoverySnapshotSummary;
  payload: RecoverySnapshotPayload;
  restored_at: string | null;
  created_by: string | null;
  created_at: string;
}

function isMissingRelationError(err: { message?: string } | null): boolean {
  const msg = (err?.message ?? "").toLowerCase();
  return msg.includes("does not exist") || msg.includes("could not find the table");
}

async function safeSelectIn(
  adminDb: SupabaseClient,
  table: string,
  col: string,
  ids: string[],
  selectCols = "*",
  optional = false
): Promise<Record<string, unknown>[]> {
  if (ids.length === 0) return [];
  const { data, error } = await fetchAllPages<Record<string, unknown>>(
    (from, to) =>
      adminDb
        .from(table)
        .select(selectCols)
        .in(col, ids)
        .range(from, to) as unknown as PromiseLike<{
        data: Record<string, unknown>[] | null;
        error: { message: string } | null;
      }>
  );
  if (error) {
    if (optional && isMissingRelationError(error)) return [];
    throw new Error(`Snapshot read failed (${table}): ${error.message}`);
  }
  return data;
}

export async function captureEntitySnapshot(
  adminDb: SupabaseClient,
  entityType: RecoveryEntityType,
  entityId: string
): Promise<{
  entityName: string;
  leagueId: string | null;
  summary: RecoverySnapshotSummary;
  payload: RecoverySnapshotPayload;
} | null> {
  const payload: RecoverySnapshotPayload = {
    leagues: [],
    division_themes: [],
    league_operators: [],
    league_allowed_users: [],
    seasons: [],
    divisions: [],
    editions: [],
    teams: [],
    team_captains: [],
    season_players: [],
    season_matches: [],
    tournament_codes: [],
    season_config_backups: [],
    league_game_participants: [],
    links: {
      rankings: [],
      ranking_entries: [],
      blogs: [],
      match_drafts: [],
      league_match_records: [],
      season_matches_team_links: [],
      riot_player_stats_cache: [],
    },
  };

  let entityName = "";
  let leagueId: string | null = null;

  if (entityType === "league") {
    const { data, error } = await adminDb
      .from("leagues")
      .select("*")
      .eq("id", entityId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    payload.leagues = [data as Record<string, unknown>];
    entityName = String(data.name ?? "League");
    leagueId = String(data.id);

    payload.division_themes = await safeSelectIn(
      adminDb,
      "division_themes",
      "league_id",
      [leagueId],
      "*",
      true
    );
    payload.league_operators = await safeSelectIn(
      adminDb,
      "league_operators",
      "league_id",
      [leagueId],
      "*",
      true
    );
    payload.league_allowed_users = await safeSelectIn(
      adminDb,
      "league_allowed_users",
      "league_id",
      [leagueId],
      "*",
      true
    );
    payload.seasons = await safeSelectIn(
      adminDb,
      "seasons",
      "league_id",
      [leagueId]
    );
  } else if (entityType === "season" || entityType === "manual_season_backup") {
    const { data, error } = await adminDb
      .from("seasons")
      .select("*")
      .eq("id", entityId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    payload.seasons = [data as Record<string, unknown>];
    entityName = String(data.name ?? "Season");
    leagueId = data.league_id ? String(data.league_id) : null;
  } else if (entityType === "division") {
    const { data, error } = await adminDb
      .from("divisions")
      .select("*")
      .eq("id", entityId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    payload.divisions = [data as Record<string, unknown>];
    entityName = String(data.name ?? "Division");
    const { data: seasonRow } = await adminDb
      .from("seasons")
      .select("league_id")
      .eq("id", data.season_id)
      .maybeSingle();
    leagueId = seasonRow?.league_id ? String(seasonRow.league_id) : null;
  } else if (entityType === "edition") {
    const { data, error } = await adminDb
      .from("editions")
      .select("*")
      .eq("id", entityId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    payload.editions = [data as Record<string, unknown>];
    entityName = String(data.name ?? "Edition");
    const { data: seasonRow } = await adminDb
      .from("seasons")
      .select("league_id")
      .eq("id", data.season_id)
      .maybeSingle();
    leagueId = seasonRow?.league_id ? String(seasonRow.league_id) : null;
  } else if (entityType === "team") {
    const { data, error } = await adminDb
      .from("teams")
      .select("*")
      .eq("id", entityId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    payload.teams = [data as Record<string, unknown>];
    entityName = String(data.name ?? "Team");
    let resolvedSeasonId: string | null = data.season_id
      ? String(data.season_id)
      : null;
    if (!resolvedSeasonId && data.division_id) {
      const { data: divRow } = await adminDb
        .from("divisions")
        .select("season_id")
        .eq("id", data.division_id)
        .maybeSingle();
      resolvedSeasonId = divRow?.season_id ? String(divRow.season_id) : null;
    }
    if (resolvedSeasonId) {
      const { data: seasonRow } = await adminDb
        .from("seasons")
        .select("league_id")
        .eq("id", resolvedSeasonId)
        .maybeSingle();
      leagueId = seasonRow?.league_id ? String(seasonRow.league_id) : null;
    }
  }

  const seasonIds = payload.seasons.map((s) => String(s.id));

  if (seasonIds.length > 0) {
    payload.divisions = await safeSelectIn(
      adminDb,
      "divisions",
      "season_id",
      seasonIds
    );
    payload.editions = await safeSelectIn(
      adminDb,
      "editions",
      "season_id",
      seasonIds
    );
    payload.season_players = await safeSelectIn(
      adminDb,
      "season_players",
      "season_id",
      seasonIds,
      "*",
      true
    );
    payload.season_config_backups = await safeSelectIn(
      adminDb,
      "season_config_backups",
      "season_id",
      seasonIds,
      "*",
      true
    );
    payload.league_game_participants = await safeSelectIn(
      adminDb,
      "league_game_participants",
      "season_id",
      seasonIds,
      "*",
      true
    );
  }

  const divisionIds = payload.divisions.map((d) => String(d.id));
  const editionIds = payload.editions.map((e) => String(e.id));

  if (seasonIds.length > 0) {
    payload.season_matches = await safeSelectIn(
      adminDb,
      "season_matches",
      "season_id",
      seasonIds,
      "*",
      true
    );
  }

  if (seasonIds.length > 0) {
    payload.teams = await safeSelectIn(
      adminDb,
      "teams",
      "season_id",
      seasonIds
    );
  } else if (divisionIds.length > 0) {
    payload.teams = await safeSelectIn(
      adminDb,
      "teams",
      "division_id",
      divisionIds
    );
    payload.season_matches = await safeSelectIn(
      adminDb,
      "season_matches",
      "division_id",
      divisionIds,
      "*",
      true
    );
  }

  const teamIds = payload.teams.map((t) => String(t.id));
  const matchIds = payload.season_matches.map((m) => String(m.id));

  if (teamIds.length > 0) {
    payload.team_captains = await safeSelectIn(
      adminDb,
      "team_captains",
      "team_id",
      teamIds,
      "*",
      true
    );
  }

  if (matchIds.length > 0) {
    payload.tournament_codes = await safeSelectIn(
      adminDb,
      "tournament_codes",
      "match_id",
      matchIds,
      "*",
      true
    );
  }

  // Capture external ON DELETE SET NULL links
  const rankingMap = new Map<
    string,
    {
      id: string;
      season_id: string | null;
      division_id: string | null;
      edition_id: string | null;
    }
  >();
  for (const [col, ids] of [
    ["season_id", seasonIds],
    ["division_id", divisionIds],
    ["edition_id", editionIds],
  ] as const) {
    const rows = await safeSelectIn(
      adminDb,
      "rankings",
      col,
      ids,
      "id, season_id, division_id, edition_id"
    );
    for (const r of rows) {
      rankingMap.set(String(r.id), {
        id: String(r.id),
        season_id: r.season_id ? String(r.season_id) : null,
        division_id: r.division_id ? String(r.division_id) : null,
        edition_id: r.edition_id ? String(r.edition_id) : null,
      });
    }
  }
  payload.links.rankings = [...rankingMap.values()];

  if (teamIds.length > 0) {
    const entryRows = await safeSelectIn(
      adminDb,
      "ranking_entries",
      "team_id",
      teamIds,
      "id, team_id"
    );
    payload.links.ranking_entries = entryRows.map((r) => ({
      id: String(r.id),
      team_id: r.team_id ? String(r.team_id) : null,
    }));
  }

  if (seasonIds.length > 0) {
    const blogRows = await safeSelectIn(
      adminDb,
      "blogs",
      "season_id",
      seasonIds,
      "id, season_id",
      true
    );
    payload.links.blogs = blogRows.map((r) => ({
      id: String(r.id),
      season_id: r.season_id ? String(r.season_id) : null,
    }));

    const draftRows = await safeSelectIn(
      adminDb,
      "match_drafts",
      "season_id",
      seasonIds,
      "game_id, season_id",
      true
    );
    payload.links.match_drafts = draftRows.map((r) => ({
      game_id: String(r.game_id),
      season_id: r.season_id ? String(r.season_id) : null,
    }));
  }

  if (seasonIds.length > 0 || matchIds.length > 0) {
    const recMap = new Map<
      string,
      { game_id: string; season_id: string | null; match_id: string | null }
    >();
    for (const [col, ids] of [
      ["season_id", seasonIds],
      ["match_id", matchIds],
    ] as const) {
      const rows = await safeSelectIn(
        adminDb,
        "league_match_records",
        col,
        ids,
        "game_id, season_id, match_id",
        true
      );
      for (const r of rows) {
        recMap.set(String(r.game_id), {
          game_id: String(r.game_id),
          season_id: r.season_id ? String(r.season_id) : null,
          match_id: r.match_id ? String(r.match_id) : null,
        });
      }
    }
    payload.links.league_match_records = [...recMap.values()];
  }

  if (entityType === "team") {
    const { data: matchTeamRows, error: mErr } = await adminDb
      .from("season_matches")
      .select("id, team_a_id, team_b_id, game1_blue_team_id, winner_team_id")
      .or(
        `team_a_id.eq.${entityId},team_b_id.eq.${entityId},game1_blue_team_id.eq.${entityId},winner_team_id.eq.${entityId}`
      );
    if (!mErr && matchTeamRows) {
      payload.links.season_matches_team_links = matchTeamRows.map((r) => ({
        id: String(r.id),
        team_a_id: r.team_a_id ? String(r.team_a_id) : null,
        team_b_id: r.team_b_id ? String(r.team_b_id) : null,
        game1_blue_team_id: r.game1_blue_team_id
          ? String(r.game1_blue_team_id)
          : null,
        winner_team_id: r.winner_team_id ? String(r.winner_team_id) : null,
      }));
    }
  }

  const riotMap = new Map<
    string,
    {
      player_key: string;
      season_id: string | null;
      division_id: string | null;
      team_id: string | null;
    }
  >();
  for (const [col, ids] of [
    ["season_id", seasonIds],
    ["division_id", divisionIds],
    ["team_id", teamIds],
  ] as const) {
    const rows = await safeSelectIn(
      adminDb,
      "riot_player_stats",
      col,
      ids,
      "player_key, season_id, division_id, team_id",
      true
    );
    for (const r of rows) {
      const pk = String(r.player_key ?? "");
      if (!pk) continue;
      riotMap.set(pk, {
        player_key: pk,
        season_id: r.season_id ? String(r.season_id) : null,
        division_id: r.division_id ? String(r.division_id) : null,
        team_id: r.team_id ? String(r.team_id) : null,
      });
    }
  }
  payload.links.riot_player_stats_cache = [...riotMap.values()].map((r) => ({
    id: r.player_key,
    season_id: r.season_id,
    division_id: r.division_id,
    team_id: r.team_id,
  }));

  const summary: RecoverySnapshotSummary = {
    seasons: payload.seasons.length,
    divisions: payload.divisions.length,
    editions: payload.editions.length,
    teams: payload.teams.length,
    captains: payload.team_captains.length,
    seasonPlayers: payload.season_players.length,
    matches: payload.season_matches.length,
    rankingsLinked: payload.links.rankings.length,
    entriesLinked: payload.links.ranking_entries.length,
    blogsLinked: payload.links.blogs.length,
  };

  return { entityName, leagueId, summary, payload };
}

export async function captureStatsDataSnapshot(
  adminDb: SupabaseClient,
  opts: {
    seasonId: string;
    gameIds?: string[];
    label: string;
    createdBy?: string | null;
    forceSaveEmpty?: boolean;
  }
): Promise<{ snapshotId: string; games: number; drafts: number } | null> {
  const { seasonId, gameIds, label, createdBy = null, forceSaveEmpty = false } = opts;

  const { data: seasonRow } = await adminDb
    .from("seasons")
    .select("id, name, league_id")
    .eq("id", seasonId)
    .maybeSingle();

  if (!seasonRow) return null;

  const { data: partRows } = await fetchAllPages<Record<string, unknown>>(
    (from, to) => {
      let q = adminDb
        .from("league_game_participants")
        .select("*")
        .eq("season_id", seasonId)
        .range(from, to);
      if (gameIds && gameIds.length > 0) {
        q = q.in("game_id", gameIds);
      }
      return q;
    }
  );

  const { data: draftRows } = await fetchAllPages<Record<string, unknown>>(
    (from, to) => {
      let q = adminDb
        .from("match_drafts")
        .select("*")
        .eq("season_id", seasonId)
        .range(from, to);
      if (gameIds && gameIds.length > 0) {
        q = q.in("game_id", gameIds);
      }
      return q;
    }
  );

  const { data: manualScoreRows } = await adminDb
    .from("season_matches")
    .select("id, team_a_score, team_b_score, winner_team_id, status")
    .eq("season_id", seasonId)
    .not("team_a_score", "is", null)
    .not("team_b_score", "is", null);
  const scoredMatches = (manualScoreRows ?? []) as Record<string, unknown>[];

  if (
    !forceSaveEmpty &&
    partRows.length === 0 &&
    draftRows.length === 0 &&
    scoredMatches.length === 0
  ) {
    return null;
  }

  const distinctGames = new Set(
    partRows.map((r) => String(r.game_id ?? "")).filter(Boolean)
  ).size;

  const payload: RecoverySnapshotPayload = {
    leagues: [],
    division_themes: [],
    league_operators: [],
    league_allowed_users: [],
    seasons: [],
    divisions: [],
    editions: [],
    teams: [],
    team_captains: [],
    season_players: [],
    season_matches: scoredMatches,
    tournament_codes: [],
    season_config_backups: [],
    league_game_participants: partRows,
    match_drafts_rows: draftRows,
    links: {
      rankings: [],
      ranking_entries: [],
      blogs: [],
      match_drafts: [],
      league_match_records: [],
      season_matches_team_links: [],
      riot_player_stats_cache: [],
    },
  };

  const summary: RecoverySnapshotSummary = {
    seasons: 1,
    divisions: 0,
    editions: 0,
    teams: 0,
    captains: 0,
    seasonPlayers: 0,
    matches: distinctGames,
    rankingsLinked: 0,
    entriesLinked: 0,
    blogsLinked: 0,
    games: distinctGames,
    drafts: draftRows.length,
  };

  const { data: inserted, error } = await adminDb
    .from("admin_recovery_snapshots")
    .insert({
      entity_type: "stats_data_backup",
      entity_id: seasonId,
      entity_name: label,
      league_id: seasonRow.league_id ?? null,
      summary,
      payload,
      created_by: createdBy,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    throw new Error(error?.message || "Failed to save stats snapshot");
  }

  return {
    snapshotId: String(inserted.id),
    games: distinctGames,
    drafts: draftRows.length,
  };
}

async function upsertRows(
  adminDb: SupabaseClient,
  table: string,
  rows: Record<string, unknown>[],
  optional = false,
  onConflict = "id"
): Promise<void> {
  if (!rows || rows.length === 0) return;
  const { error } = await adminDb
    .from(table)
    .upsert(rows, { onConflict });
  if (error) {
    if (optional && isMissingRelationError(error)) return;
    throw new Error(`Failed restoring ${table}: ${error.message}`);
  }
}

export async function restoreEntitySnapshot(
  adminDb: SupabaseClient,
  snapshot: AdminRecoverySnapshotRow
): Promise<{ ok: boolean; error?: string }> {
  const { entity_type: entityType, payload } = snapshot;

  try {
    if (entityType === "stats_data_backup") {
      const partRows = payload.league_game_participants ?? [];
      const bySeasonGame = new Map<string, { seasonId: string; gameId: string }>();
      for (const r of partRows) {
        const sId = String(r.season_id ?? "");
        const gId = String(r.game_id ?? "");
        if (sId && gId) bySeasonGame.set(`${sId}::${gId}`, { seasonId: sId, gameId: gId });
      }
      for (const { seasonId, gameId } of bySeasonGame.values()) {
        await adminDb
          .from("league_game_participants")
          .delete()
          .eq("season_id", seasonId)
          .eq("game_id", gameId);
      }
      if (partRows.length > 0) {
        const { error: insErr } = await adminDb
          .from("league_game_participants")
          .insert(partRows);
        if (insErr) {
          throw new Error(`Failed restoring league_game_participants: ${insErr.message}`);
        }
      }
      const draftRows = payload.match_drafts_rows ?? [];
      if (draftRows.length > 0) {
        const { error: draftErr } = await adminDb
          .from("match_drafts")
          .upsert(draftRows, { onConflict: "game_id" });
        if (draftErr) {
          throw new Error(`Failed restoring match_drafts: ${draftErr.message}`);
        }
      }
      for (const sm of payload.season_matches ?? []) {
        const matchId = typeof sm.id === "string" ? sm.id : null;
        if (!matchId) continue;
        await adminDb
          .from("season_matches")
          .update({
            team_a_score:
              typeof sm.team_a_score === "number" ? sm.team_a_score : null,
            team_b_score:
              typeof sm.team_b_score === "number" ? sm.team_b_score : null,
            winner_team_id:
              typeof sm.winner_team_id === "string" ? sm.winner_team_id : null,
            status:
              typeof sm.status === "string" ? sm.status : "completed",
          })
          .eq("id", matchId);
      }
      await adminDb
        .from("admin_recovery_snapshots")
        .update({ restored_at: new Date().toISOString() })
        .eq("id", snapshot.id);
      return { ok: true };
    }

    // Verify parent existence before restoring child entities
    if (
      (entityType === "season" || entityType === "manual_season_backup") &&
      payload.seasons.length > 0
    ) {
      const parentLeagueIds = [
        ...new Set(
          payload.seasons
            .map((s) => s.league_id)
            .filter((v): v is string => typeof v === "string" && v.length > 0)
        ),
      ];
      if (parentLeagueIds.length > 0) {
        const { data: existingLeagues } = await adminDb
          .from("leagues")
          .select("id")
          .in("id", parentLeagueIds);
        if ((existingLeagues ?? []).length < parentLeagueIds.length) {
          return {
            ok: false,
            error:
              "Parent league no longer exists. Restore the parent League snapshot first.",
          };
        }
      }
    }

    if (
      (entityType === "division" || entityType === "edition") &&
      (payload.divisions.length > 0 || payload.editions.length > 0)
    ) {
      const parentSeasonIds = [
        ...new Set(
          [...payload.divisions, ...payload.editions]
            .map((r) => r.season_id)
            .filter((v): v is string => typeof v === "string" && v.length > 0)
        ),
      ];
      if (parentSeasonIds.length > 0) {
        const { data: existingSeasons } = await adminDb
          .from("seasons")
          .select("id")
          .in("id", parentSeasonIds);
        if ((existingSeasons ?? []).length < parentSeasonIds.length) {
          return {
            ok: false,
            error:
              "Parent season no longer exists. Restore the parent Season snapshot first.",
          };
        }
      }
    }

    if (entityType === "team" && payload.teams.length > 0) {
      const parentSeasonIds = [
        ...new Set(
          payload.teams
            .map((t) => t.season_id)
            .filter((v): v is string => typeof v === "string" && v.length > 0)
        ),
      ];
      if (parentSeasonIds.length > 0) {
        const { data: existingSeasons } = await adminDb
          .from("seasons")
          .select("id")
          .in("id", parentSeasonIds);
        if ((existingSeasons ?? []).length < parentSeasonIds.length) {
          return {
            ok: false,
            error:
              "Parent season no longer exists. Restore the parent Season snapshot first.",
          };
        }
      }
      const parentDivIds = [
        ...new Set(
          payload.teams
            .map((t) => t.division_id)
            .filter((v): v is string => typeof v === "string" && v.length > 0)
        ),
      ];
      if (parentDivIds.length > 0) {
        const { data: existingDivs } = await adminDb
          .from("divisions")
          .select("id")
          .in("id", parentDivIds);
        if ((existingDivs ?? []).length < parentDivIds.length) {
          return {
            ok: false,
            error:
              "Parent division no longer exists. Restore the parent Division snapshot first.",
          };
        }
      }
    }

    // Re-insert in strict parent -> child order with exact original UUIDs
    await upsertRows(adminDb, "leagues", payload.leagues);
    await upsertRows(adminDb, "division_themes", payload.division_themes, true, "key");
    await upsertRows(adminDb, "league_operators", payload.league_operators, true);
    await upsertRows(
      adminDb,
      "league_allowed_users",
      payload.league_allowed_users,
      true
    );
    await upsertRows(adminDb, "seasons", payload.seasons);
    await upsertRows(adminDb, "divisions", payload.divisions);
    await upsertRows(adminDb, "editions", payload.editions);
    await upsertRows(adminDb, "teams", payload.teams);
    await upsertRows(adminDb, "team_captains", payload.team_captains, true);
    await upsertRows(adminDb, "season_players", payload.season_players, true);
    await upsertRows(adminDb, "season_matches", payload.season_matches, true);
    await upsertRows(adminDb, "tournament_codes", payload.tournament_codes, true);
    await upsertRows(
      adminDb,
      "season_config_backups",
      payload.season_config_backups,
      true
    );
    await upsertRows(
      adminDb,
      "league_game_participants",
      payload.league_game_participants,
      true
    );

    // Re-attach external ON DELETE SET NULL links
    for (const r of payload.links.rankings) {
      const patch: Record<string, string | null> = {};
      if (r.season_id) patch.season_id = r.season_id;
      if (r.division_id) patch.division_id = r.division_id;
      if (r.edition_id) patch.edition_id = r.edition_id;
      if (Object.keys(patch).length > 0) {
        await adminDb.from("rankings").update(patch).eq("id", r.id);
      }
    }

    for (const e of payload.links.ranking_entries) {
      if (e.team_id) {
        await adminDb
          .from("ranking_entries")
          .update({ team_id: e.team_id })
          .eq("id", e.id);
      }
    }

    for (const b of payload.links.blogs) {
      if (b.season_id) {
        await adminDb
          .from("blogs")
          .update({ season_id: b.season_id })
          .eq("id", b.id);
      }
    }

    for (const d of payload.links.match_drafts) {
      if (d.season_id) {
        await adminDb
          .from("match_drafts")
          .update({ season_id: d.season_id })
          .eq("game_id", d.game_id);
      }
    }

    for (const rec of payload.links.league_match_records) {
      const patch: Record<string, string | null> = {};
      if (rec.season_id) patch.season_id = rec.season_id;
      if (rec.match_id) patch.match_id = rec.match_id;
      if (Object.keys(patch).length > 0) {
        await adminDb
          .from("league_match_records")
          .update(patch)
          .eq("game_id", rec.game_id);
      }
    }

    for (const sm of payload.links.season_matches_team_links) {
      const patch: Record<string, string | null> = {};
      if (sm.team_a_id) patch.team_a_id = sm.team_a_id;
      if (sm.team_b_id) patch.team_b_id = sm.team_b_id;
      if (sm.game1_blue_team_id) patch.game1_blue_team_id = sm.game1_blue_team_id;
      if (sm.winner_team_id) patch.winner_team_id = sm.winner_team_id;
      if (Object.keys(patch).length > 0) {
        await adminDb.from("season_matches").update(patch).eq("id", sm.id);
      }
    }

    for (const rc of payload.links.riot_player_stats_cache ?? []) {
      const patch: Record<string, string | null> = {};
      if (rc.season_id) patch.season_id = rc.season_id;
      if (rc.division_id) patch.division_id = rc.division_id;
      if (rc.team_id) patch.team_id = rc.team_id;
      if (rc.id && Object.keys(patch).length > 0) {
        await adminDb
          .from("riot_player_stats")
          .update(patch)
          .eq("player_key", rc.id);
      }
    }

    await adminDb
      .from("admin_recovery_snapshots")
      .update({ restored_at: new Date().toISOString() })
      .eq("id", snapshot.id);

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to restore snapshot.",
    };
  }
}
