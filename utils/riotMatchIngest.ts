import { revalidateTag } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getChampionIdToNameMap,
  getLatestDdragonVersion,
} from "@/utils/riotApi";
import { normalizeRoster } from "@/utils/roles";
import { captureStatsDataSnapshot } from "@/utils/adminRecoverySnapshots";

export interface IngestRiotMatchParams {
  adminDb: SupabaseClient;
  riotMatchId: string;
  seasonId: string;
  matchId?: string | null;
  gameNumber?: number | null;
  matchLabel?: string | null;
  source?: "riot_tournament_v5" | "riot_match_v5" | "manual";
}

export interface IngestRiotMatchResult {
  fullMatchId: string;
  gameId: string;
  blueTeam: string;
  redTeam: string;
  winnerTeam: string;
  insertedCount: number;
  matchStatusUpdated?: "live" | "completed" | null;
}

interface RiotMatchParticipant {
  participantId?: number;
  teamId?: number;
  puuid?: string;
  riotIdGameName?: string;
  riotIdTagline?: string;
  summonerName?: string;
  championId?: number;
  championName?: string;
  teamPosition?: string;
  individualPosition?: string;
  win?: boolean;
  kills?: number;
  deaths?: number;
  assists?: number;
  goldEarned?: number;
  totalMinionsKilled?: number;
  neutralMinionsKilled?: number;
  totalDamageDealtToChampions?: number;
  visionScore?: number;
  doubleKills?: number;
  tripleKills?: number;
  quadraKills?: number;
  pentaKills?: number;
  firstBloodKill?: boolean;
  firstBloodAssist?: boolean;
  totalDamageTaken?: number;
  damageSelfMitigated?: number;
  timeCCingOthers?: number;
  wardsPlaced?: number;
  wardsKilled?: number;
  visionWardsBoughtInGame?: number;
  damageDealtToObjectives?: number;
  damageDealtToTurrets?: number;
  largestKillingSpree?: number;
  objectivesStolen?: number;
  enemyMissingPings?: number;
  summoner1Id?: number;
  summoner2Id?: number;
  challenges?: {
    soloKills?: number;
    turretPlatesTaken?: number;
  };
}

interface RiotMatchTeam {
  teamId?: number;
  win?: boolean;
  bans?: { championId?: number; pickTurn?: number }[];
  objectives?: {
    dragon?: { kills?: number };
    baron?: { kills?: number };
  };
}

interface RiotMatchResponse {
  metadata?: { matchId?: string };
  info?: {
    gameId?: number;
    gameDuration?: number;
    participants?: RiotMatchParticipant[];
    teams?: RiotMatchTeam[];
  };
}

interface RiotTimelineResponse {
  info?: {
    frames?: {
      timestamp?: number;
      participantFrames?: Record<
        string,
        { participantId?: number; totalGold?: number }
      >;
    }[];
  };
}

export function normalizeRiotMatchId(rawId: string): {
  fullMatchId: string;
  gameId: string;
} {
  const trimmed = rawId.trim();
  if (!trimmed) {
    throw new Error("Riot match ID is required.");
  }
  if (/^\d+$/.test(trimmed)) {
    const platform =
      process.env.RIOT_TOURNAMENT_PLATFORM?.trim().toUpperCase() || "NA1";
    return {
      fullMatchId: `${platform}_${trimmed}`,
      gameId: trimmed,
    };
  }
  const parts = trimmed.split("_");
  const gameId = parts.length > 1 ? parts.slice(1).join("_") : trimmed;
  return {
    fullMatchId: trimmed.toUpperCase(),
    gameId,
  };
}

function normalizeMatchRole(pos?: string): string {
  const p = (pos ?? "").toUpperCase();
  if (p === "TOP") return "top";
  if (p === "JUNGLE") return "jungle";
  if (p === "MIDDLE" || p === "MID") return "mid";
  if (p === "BOTTOM" || p === "BOT") return "bot";
  if (p === "UTILITY" || p === "SUPPORT") return "support";
  return "mid";
}

function buildPlayerAliases(p: RiotMatchParticipant): string[] {
  const aliases: string[] = [];
  const gName = p.riotIdGameName?.trim() ?? "";
  const tag = p.riotIdTagline?.trim() ?? "";
  if (gName && tag) aliases.push(`${gName}#${tag}`.toLowerCase());
  if (gName) aliases.push(gName.toLowerCase());
  if (p.summonerName?.trim()) aliases.push(p.summonerName.trim().toLowerCase());
  return aliases;
}

function formatDisplayPlayerName(p: RiotMatchParticipant): string {
  const gName = p.riotIdGameName?.trim();
  const tag = p.riotIdTagline?.trim();
  if (gName && tag) return `${gName}#${tag}`;
  if (gName) return gName;
  return p.summonerName?.trim() || "Unknown";
}

function scoreTeamRosterMatch(
  sideParticipants: RiotMatchParticipant[],
  rosterRaw: unknown
): number {
  const roster = normalizeRoster(
    rosterRaw as Parameters<typeof normalizeRoster>[0]
  );
  const teamNames = new Set<string>();
  for (const slot of roster) {
    if (slot.name?.trim()) {
      const full = slot.name.trim().toLowerCase();
      teamNames.add(full);
      const base = full.split("#")[0]?.trim();
      if (base) teamNames.add(base);
    }
    for (const alt of slot.alt_accounts ?? []) {
      const full = alt.trim().toLowerCase();
      if (full) {
        teamNames.add(full);
        const base = full.split("#")[0]?.trim();
        if (base) teamNames.add(base);
      }
    }
  }
  let score = 0;
  for (const p of sideParticipants) {
    const aliases = buildPlayerAliases(p);
    if (aliases.some((a) => teamNames.has(a))) {
      score += 1;
    }
  }
  return score;
}

export async function ingestRiotMatchById(
  params: IngestRiotMatchParams
): Promise<IngestRiotMatchResult> {
  const apiKey =
    process.env.RIOT_TOURNAMENT_API_KEY?.trim() ||
    process.env.RIOT_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "Neither RIOT_TOURNAMENT_API_KEY nor RIOT_API_KEY is configured."
    );
  }

  const regionBase =
    process.env.RIOT_TOURNAMENT_REGION_HOST?.trim() ||
    "https://americas.api.riotgames.com";

  const { fullMatchId, gameId } = normalizeRiotMatchId(params.riotMatchId);

  const matchRes = await fetch(
    `${regionBase}/lol/match/v5/matches/${encodeURIComponent(fullMatchId)}`,
    {
      headers: { "X-Riot-Token": apiKey },
      cache: "no-store",
    }
  );
  if (!matchRes.ok) {
    const txt = await matchRes.text().catch(() => "");
    throw new Error(
      `Riot Match-V5 fetch failed (${matchRes.status}): ${txt.slice(0, 200)}`
    );
  }

  const matchJson = (await matchRes.json()) as RiotMatchResponse;
  const info = matchJson.info;
  const participants = info?.participants ?? [];
  if (participants.length === 0) {
    throw new Error("Riot Match-V5 response contained no participants.");
  }

  // Best-effort timeline fetch for gold_diff_15
  const goldAt15ByPid = new Map<number, number>();
  try {
    const tlRes = await fetch(
      `${regionBase}/lol/match/v5/matches/${encodeURIComponent(
        fullMatchId
      )}/timeline`,
      {
        headers: { "X-Riot-Token": apiKey },
        cache: "no-store",
      }
    );
    if (tlRes.ok) {
      const tlJson = (await tlRes.json()) as RiotTimelineResponse;
      const frames = tlJson.info?.frames ?? [];
      const targetFrame =
        frames[15] ??
        frames.find((f) => (f.timestamp ?? 0) >= 15 * 60 * 1000) ??
        null;
      if (targetFrame?.participantFrames) {
        for (const pf of Object.values(targetFrame.participantFrames)) {
          if (pf.participantId != null && pf.totalGold != null) {
            goldAt15ByPid.set(pf.participantId, pf.totalGold);
          }
        }
      }
    }
  } catch {
    // Non-fatal: gold_diff_15 defaults to 0
  }

  const blueParticipants = participants.filter((p) => p.teamId === 100);
  const redParticipants = participants.filter((p) => p.teamId === 200);

  // Load teams in this season to resolve Blue/Red team names
  const { data: divisions } = await params.adminDb
    .from("divisions")
    .select("id")
    .eq("season_id", params.seasonId);
  const divIds = (divisions ?? []).map((d) => d.id);
  const { data: seasonTeams } =
    divIds.length > 0
      ? await params.adminDb
          .from("teams")
          .select("id, name, roster")
          .in("division_id", divIds)
      : { data: [] };

  let matchRow: {
    id: string;
    round_label: string;
    best_of: number;
    team_a_id: string | null;
    team_b_id: string | null;
  } | null = null;

  if (params.matchId) {
    const { data } = await params.adminDb
      .from("season_matches")
      .select("id, round_label, best_of, team_a_id, team_b_id")
      .eq("id", params.matchId)
      .maybeSingle();
    matchRow = data;
  }

  const teamList = seasonTeams ?? [];
  const candidateTeams =
    matchRow && (matchRow.team_a_id || matchRow.team_b_id)
      ? teamList.filter(
          (t) => t.id === matchRow!.team_a_id || t.id === matchRow!.team_b_id
        )
      : teamList;

  let blueTeam = "Blue Side";
  let redTeam = "Red Side";

  if (candidateTeams.length > 0) {
    const blueBest = candidateTeams
      .map((t) => ({
        name: t.name,
        score: scoreTeamRosterMatch(blueParticipants, t.roster),
      }))
      .sort((a, b) => b.score - a.score)[0];
    const redBest = candidateTeams
      .map((t) => ({
        name: t.name,
        score: scoreTeamRosterMatch(redParticipants, t.roster),
      }))
      .sort((a, b) => b.score - a.score)[0];

    if (blueBest && blueBest.score > 0) {
      blueTeam = blueBest.name;
    }
    if (redBest && redBest.score > 0) {
      redTeam = redBest.name;
    }

    // If only one side matched and it's a 2-team series, infer the other
    if (candidateTeams.length === 2) {
      if (blueTeam === "Blue Side" && redTeam !== "Red Side") {
        const other = candidateTeams.find((t) => t.name !== redTeam);
        if (other) blueTeam = other.name;
      } else if (redTeam === "Red Side" && blueTeam !== "Blue Side") {
        const other = candidateTeams.find((t) => t.name !== blueTeam);
        if (other) redTeam = other.name;
      } else if (blueTeam === "Blue Side" && redTeam === "Red Side") {
        blueTeam = candidateTeams[0].name;
        redTeam = candidateTeams[1].name;
      }
    }
  }

  const teamsMeta = info?.teams ?? [];
  const blueMeta = teamsMeta.find((t) => t.teamId === 100);
  const redMeta = teamsMeta.find((t) => t.teamId === 200);

  const blueKills = blueParticipants.reduce(
    (sum, p) => sum + (p.kills ?? 0),
    0
  );
  const redKills = redParticipants.reduce((sum, p) => sum + (p.kills ?? 0), 0);

  const matchLabel =
    params.matchLabel?.trim() ||
    (matchRow
      ? `${matchRow.round_label}${
          params.gameNumber ? ` - Game ${params.gameNumber}` : ""
        }`
      : `${blueTeam} vs ${redTeam}`);

  const gameLength = Math.round(info?.gameDuration ?? 0);

  // Build gold_diff_15 by matching role on opposing side
  const blueGoldByRole = new Map<string, number>();
  const redGoldByRole = new Map<string, number>();
  for (const p of blueParticipants) {
    if (p.participantId && goldAt15ByPid.has(p.participantId)) {
      blueGoldByRole.set(
        normalizeMatchRole(p.teamPosition || p.individualPosition),
        goldAt15ByPid.get(p.participantId)!
      );
    }
  }
  for (const p of redParticipants) {
    if (p.participantId && goldAt15ByPid.has(p.participantId)) {
      redGoldByRole.set(
        normalizeMatchRole(p.teamPosition || p.individualPosition),
        goldAt15ByPid.get(p.participantId)!
      );
    }
  }

  const insertRows = participants.map((p, idx) => {
    const isBlue = p.teamId === 100;
    const role = normalizeMatchRole(p.teamPosition || p.individualPosition);
    const myGold15 =
      p.participantId != null ? goldAt15ByPid.get(p.participantId) : undefined;
    const oppGold15 = isBlue
      ? redGoldByRole.get(role)
      : blueGoldByRole.get(role);
    const goldDiff15 =
      myGold15 != null && oppGold15 != null ? myGold15 - oppGold15 : 0;

    const flashKey =
      p.summoner1Id === 4 ? "D" : p.summoner2Id === 4 ? "F" : null;

    const teamObj = isBlue ? blueMeta : redMeta;

    return {
      season_id: params.seasonId,
      game_id: gameId,
      match_label: matchLabel,
      team_name: isBlue ? blueTeam : redTeam,
      player_name: formatDisplayPlayerName(p),
      champion: p.championName?.trim() || "Unknown",
      role,
      side: isBlue ? "Blue" : "Red",
      win: Boolean(p.win),
      game_length: gameLength,
      kills: p.kills ?? 0,
      deaths: p.deaths ?? 0,
      assists: p.assists ?? 0,
      gold: p.goldEarned ?? 0,
      cs: (p.totalMinionsKilled ?? 0) + (p.neutralMinionsKilled ?? 0),
      damage_dealt: p.totalDamageDealtToChampions ?? 0,
      vision_score: p.visionScore ?? 0,
      double_kills: p.doubleKills ?? 0,
      triple_kills: p.tripleKills ?? 0,
      quadra_kills: p.quadraKills ?? 0,
      penta_kills: p.pentaKills ?? 0,
      solo_kills: p.challenges?.soloKills ?? 0,
      first_blood: Boolean(p.firstBloodKill || p.firstBloodAssist),
      team_kills: isBlue ? blueKills : redKills,
      damage_taken: p.totalDamageTaken ?? 0,
      damage_mitigated: p.damageSelfMitigated ?? 0,
      cc_score: p.timeCCingOthers ?? 0,
      wards_placed: p.wardsPlaced ?? 0,
      wards_destroyed: p.wardsKilled ?? 0,
      control_wards_bought: p.visionWardsBoughtInGame ?? 0,
      damage_to_objectives: p.damageDealtToObjectives ?? 0,
      damage_to_turrets: p.damageDealtToTurrets ?? 0,
      dragons: teamObj?.objectives?.dragon?.kills ?? 0,
      barons: teamObj?.objectives?.baron?.kills ?? 0,
      largest_killing_spree: p.largestKillingSpree ?? 0,
      gold_diff_15: goldDiff15,
      turret_plates: p.challenges?.turretPlatesTaken ?? 0,
      objectives_stolen: p.objectivesStolen ?? 0,
      question_pings: p.enemyMissingPings ?? 0,
      flash_key: flashKey,
      row_order: idx + 1,
      match_id: params.matchId ?? null,
      game_number: params.gameNumber ?? null,
      source: params.source ?? "riot_tournament_v5",
    };
  });

  // Best-effort pre-overwrite snapshot if this game already exists
  try {
    await captureStatsDataSnapshot(params.adminDb, {
      seasonId: params.seasonId,
      gameIds: [gameId],
      label: `Pre-Riot Ingest (Game ${gameId})`,
    });
  } catch {
    // Non-fatal: never block ingest if snapshot fails
  }

  // Deduplicate by (season_id, game_id)
  const { error: delErr } = await params.adminDb
    .from("league_game_participants")
    .delete()
    .eq("season_id", params.seasonId)
    .eq("game_id", gameId);
  if (delErr) {
    throw new Error(`Failed clearing prior game rows: ${delErr.message}`);
  }

  const { error: insErr } = await params.adminDb
    .from("league_game_participants")
    .insert(insertRows);
  if (insErr) {
    throw new Error(`Failed inserting game rows: ${insErr.message}`);
  }

  // Upsert match_drafts
  const ddVer = await getLatestDdragonVersion().catch(() => "16.24.1");
  const champIdMap = await getChampionIdToNameMap(ddVer).catch(
    () => new Map<number, string>()
  );
  const mapBans = (bans?: { championId?: number }[]) =>
    (bans ?? [])
      .map((b) =>
        b.championId && b.championId > 0
          ? champIdMap.get(b.championId) ?? String(b.championId)
          : null
      )
      .filter((x): x is string => Boolean(x));

  const { data: existingDraft } = await params.adminDb
    .from("match_drafts")
    .select("game_id, season_id")
    .eq("game_id", gameId)
    .maybeSingle();

  if (
    !existingDraft ||
    !existingDraft.season_id ||
    String(existingDraft.season_id) === params.seasonId
  ) {
    await params.adminDb.from("match_drafts").upsert(
      {
        game_id: gameId,
        season_id: params.seasonId,
        blue_team: blueTeam,
        red_team: redTeam,
        blue_bans: mapBans(blueMeta?.bans),
        red_bans: mapBans(redMeta?.bans),
        blue_picks: blueParticipants.map((p) => p.championName?.trim() || "Unknown"),
        red_picks: redParticipants.map((p) => p.championName?.trim() || "Unknown"),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "game_id" }
    );
  }

  // Update season_matches status if this game is linked to a scheduled match
  let matchStatusUpdated: "live" | "completed" | null = null;
  if (matchRow) {
    const { data: matchGames } = await params.adminDb
      .from("league_game_participants")
      .select("game_id, team_name, win")
      .eq("match_id", matchRow.id);

    const winsByTeam = new Map<string, Set<string>>();
    for (const g of matchGames ?? []) {
      if (!g.win) continue;
      const key = String(g.team_name ?? "");
      if (!winsByTeam.has(key)) winsByTeam.set(key, new Set());
      winsByTeam.get(key)!.add(String(g.game_id));
    }
    const needed = Math.ceil((matchRow.best_of || 1) / 2);
    const maxWins = Math.max(
      0,
      ...Array.from(winsByTeam.values()).map((s) => s.size)
    );
    matchStatusUpdated = maxWins >= needed ? "completed" : "live";

    await params.adminDb
      .from("season_matches")
      .update({
        status: matchStatusUpdated,
        updated_at: new Date().toISOString(),
      })
      .eq("id", matchRow.id);
  }

  revalidateTag("public-stats");
  revalidateTag("home-stats");
  revalidateTag("match-drafts");

  const winnerTeam = blueMeta?.win ? blueTeam : redTeam;

  return {
    fullMatchId,
    gameId,
    blueTeam,
    redTeam,
    winnerTeam,
    insertedCount: insertRows.length,
    matchStatusUpdated,
  };
}
