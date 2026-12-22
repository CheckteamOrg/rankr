#!/usr/bin/env node
/**
 * Automated 6-Config Synthetic E2E & Visual Audit Harness for Rankr Format Expansion.
 *
 * Seeds 6 isolated synthetic seasons under `slug = "e2e-matrix-league"` (is_active: false, is_archived: true),
 * starts a local production Next.js server on port 3099 (after ensuring fresh build if needed),
 * verifies all 6 configs across desktop (1440x900) and mobile (390x844), captures key PNG screenshots
 * for visual review, and cascade-deletes 100% of synthetic test rows in a guaranteed `finally` block.
 *
 * Flags:
 *   --cleanup-only      Remove any leftover synthetic rows and exit
 *   --skip-build        Skip `npm run build` (use existing .next build)
 *   --port=3099         Local Next.js port (default: 3099)
 */

import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import {
  launchAuditBrowser,
  attachErrorCollectors,
  waitForImagesSettled,
} from "./lib/audit-core.mjs";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "temp", "format-matrix-audit");
const LEAGUE_SLUG = "e2e-matrix-league";
const PLAYER_PREFIX = "e2e_mx_";
const GAME_PREFIX = "e2e_mx_g_";

const argv = process.argv.slice(2);
const CLEANUP_ONLY = argv.includes("--cleanup-only");
const SKIP_BUILD = argv.includes("--skip-build");
const KEEP_SCREENSHOTS = argv.includes("--keep-screenshots");
const PORT = Number(
  (argv.find((a) => a.startsWith("--port=")) || "--port=3099").slice("--port=".length)
) || 3099;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const ROLES = ["Top", "Jungle", "Mid", "Bot", "Support"];
const TEAM_LOGOS = [
  "/images/leagues/scdl/seasons/4-5/baron/bandits.png",
  "/images/leagues/scdl/seasons/4-5/baron/catboys.png",
  "/images/leagues/scdl/seasons/4-5/baron/checkmates.png",
  "/images/leagues/scdl/seasons/4-5/baron/chickens.png",
  "/images/leagues/scdl/seasons/4-5/baron/ghoulblins.png",
  "/images/leagues/scdl/seasons/4-5/baron/gunkers.png",
  "/images/leagues/scdl/seasons/4-5/baron/miners.png",
  "/images/leagues/scdl/seasons/4-5/baron/mud-newts.png",
  "/images/leagues/scdl/seasons/4-5/dragon/bandle-city.png",
  "/images/leagues/scdl/seasons/4-5/dragon/breadwinners.png",
  "/images/leagues/scdl/seasons/4-5/dragon/chudmates.png",
  "/images/leagues/scdl/seasons/4-5/dragon/duck-donuts.png",
  "/images/leagues/scdl/seasons/4-5/dragon/globetrotters.png",
  "/images/leagues/scdl/seasons/4-5/dragon/milk.png",
  "/images/leagues/scdl/seasons/4-5/dragon/milkshakes.png",
  "/images/leagues/scdl/seasons/4-5/dragon/ticks.png",
];

const CHAMP_POOL = [
  "Ornn", "LeeSin", "Ahri", "Jinx", "Thresh",
  "Renekton", "JarvanIV", "Orianna", "Kaisa", "Nautilus",
  "Aatrox", "Vi", "Syndra", "Caitlyn", "Braum",
  "Gnar", "Viego", "Azir", "Xayah", "Rakan",
  "Jax", "Sejuani", "Viktor", "Ezreal", "Leona",
  "Sion", "Maokai", "Taliyah", "Sivir", "Lulu",
  "Gwen", "XinZhao", "Sylas", "Ashe", "Rell",
  "Camille", "Poppy", "Hwei", "Lucian", "Nami",
];

function loadEnvLocal() {
  const envPath = path.join(ROOT, ".env.local");
  if (!fs.existsSync(envPath)) {
    throw new Error(".env.local not found in workspace root");
  }
  const env = {};
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

const envLocal = loadEnvLocal();
const SUPABASE_URL = envLocal.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = envLocal.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
}

const sb = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function must(promise, label) {
  const { data, error } = await promise;
  if (error) {
    throw new Error(`[DB ${label}] ${error.message}`);
  }
  return data;
}

async function cleanupSyntheticData() {
  // 1. Find synthetic league & its seasons
  const existingLeagues = await must(
    sb.from("leagues").select("id").eq("slug", LEAGUE_SLUG),
    "select synthetic league"
  );
  const leagueIds = (existingLeagues || []).map((l) => l.id);

  let seasonIds = [];
  if (leagueIds.length > 0) {
    const existingSeasons = await must(
      sb.from("seasons").select("id").in("league_id", leagueIds),
      "select synthetic seasons"
    );
    seasonIds = (existingSeasons || []).map((s) => s.id);
  }

  // 2. Delete non-cascaded or explicitly prefixed tables first
  await must(
    sb.from("riot_player_stats").delete().like("player_key", `${PLAYER_PREFIX}%`),
    "delete synthetic riot_player_stats"
  );
  await must(
    sb.from("match_drafts").delete().like("game_id", `${GAME_PREFIX}%`),
    "delete synthetic match_drafts"
  );
  if (seasonIds.length > 0) {
    await must(
      sb.from("rankings").delete().in("season_id", seasonIds),
      "delete synthetic rankings"
    );
  }
  if (leagueIds.length > 0) {
    await must(
      sb.from("admin_recovery_snapshots").delete().in("league_id", leagueIds),
      "delete synthetic admin_recovery_snapshots"
    );
    await must(
      sb.from("leagues").delete().in("id", leagueIds),
      "delete synthetic leagues"
    );
  }

  // 3. Assert 0 rows remain
  const [remLeagues, remRiot, remDrafts] = await Promise.all([
    must(sb.from("leagues").select("id").eq("slug", LEAGUE_SLUG), "verify 0 leagues"),
    must(
      sb.from("riot_player_stats").select("player_key").like("player_key", `${PLAYER_PREFIX}%`),
      "verify 0 riot_player_stats"
    ),
    must(
      sb.from("match_drafts").select("game_id").like("game_id", `${GAME_PREFIX}%`),
      "verify 0 match_drafts"
    ),
  ]);

  const leftover =
    (remLeagues?.length || 0) + (remRiot?.length || 0) + (remDrafts?.length || 0);
  if (leftover > 0) {
    throw new Error(
      `Cleanup verification failed: leagues=${remLeagues?.length}, riot=${remRiot?.length}, drafts=${remDrafts?.length}`
    );
  }
  return { cleanedLeagues: leagueIds.length, cleanedSeasons: seasonIds.length };
}

function makeRoster(prefix, teamIdx) {
  return ROLES.map((role, rIdx) => {
    const name = `${PLAYER_PREFIX}${prefix}_t${teamIdx + 1}_${role.toLowerCase()}#NA1`;
    return {
      role,
      name,
      playerKey: name.toLowerCase(),
      is_captain: rIdx === 0,
    };
  });
}

function buildSoloQRow(player, seasonId, divisionId, teamId, seedIdx) {
  const tiers = ["MASTER", "DIAMOND", "EMERALD", "PLATINUM"];
  const tier = tiers[seedIdx % tiers.length];
  const primaryChamp = CHAMP_POOL[(seedIdx * 5 + ROLES.indexOf(player.role)) % CHAMP_POOL.length];
  const altChamp = CHAMP_POOL[(seedIdx * 5 + ROLES.indexOf(player.role) + 10) % CHAMP_POOL.length];
  return {
    player_key: player.playerKey,
    riot_id: player.name,
    puuid: `puuid_${player.playerKey}`,
    season_id: seasonId,
    division_id: divisionId,
    team_id: teamId,
    role: player.role,
    solo_tier: tier,
    solo_rank: tier === "MASTER" ? "I" : "II",
    solo_lp: 45 + (seedIdx * 17) % 180,
    solo_wins: 48 + (seedIdx % 25),
    solo_losses: 36 + (seedIdx % 19),
    solo_champs_by_role: {
      [player.role]: [
        { name: primaryChamp, games: 14, wins: 9 },
        { name: altChamp, games: 8, wins: 5 },
      ],
    },
    solo_role_counts: { [player.role]: 22 },
    matches: [
      {
        matchId: `NA1_${GAME_PREFIX}solo_${seedIdx}_1`,
        championName: primaryChamp,
        teamPosition: player.role.toUpperCase(),
        teamId: 100,
        win: true,
        kills: 7,
        deaths: 2,
        assists: 9,
        cs: 215,
        gameDuration: 1860,
        queueId: 420,
        totalDamageDealtToChampions: 24500,
        goldEarned: 13400,
        visionScore: 28,
        teamKills: 26,
        teamDamage: 92000,
        teamGold: 62000,
        gameCreation: Date.now() - 86400000,
      },
      {
        matchId: `NA1_${GAME_PREFIX}solo_${seedIdx}_2`,
        championName: altChamp,
        teamPosition: player.role.toUpperCase(),
        teamId: 200,
        win: false,
        kills: 4,
        deaths: 4,
        assists: 7,
        cs: 198,
        gameDuration: 1740,
        queueId: 420,
        totalDamageDealtToChampions: 19200,
        goldEarned: 11200,
        visionScore: 24,
        teamKills: 18,
        teamDamage: 78000,
        teamGold: 54000,
        gameCreation: Date.now() - 172800000,
      },
    ],
    synced_at: new Date().toISOString(),
  };
}

let globalGameCounter = 1;
let globalRowOrder = 1;

function createGameRows({
  seasonId,
  matchLabel,
  blueTeam,
  redTeam,
  blueWins,
  champOffset = 0,
  withDraft = false,
}) {
  const gameId = `${GAME_PREFIX}${String(globalGameCounter++).padStart(4, "0")}`;
  const participants = [];
  const bluePicks = [];
  const redPicks = [];

  for (let i = 0; i < 5; i++) {
    const blueChamp = CHAMP_POOL[(champOffset + i) % CHAMP_POOL.length];
    const redChamp = CHAMP_POOL[(champOffset + 5 + i) % CHAMP_POOL.length];
    bluePicks.push(blueChamp);
    redPicks.push(redChamp);

    const bPlayer = blueTeam.roster[i];
    const rPlayer = redTeam.roster[i];

    participants.push({
      season_id: seasonId,
      game_id: gameId,
      match_label: matchLabel,
      team_name: blueTeam.name,
      player_name: bPlayer.name,
      champion: blueChamp,
      role: ROLES[i],
      side: "Blue",
      win: blueWins,
      game_length: 1920 + (globalGameCounter % 5) * 90,
      kills: blueWins ? 5 + (i % 4) : 2 + (i % 3),
      deaths: blueWins ? 2 + (i % 2) : 5 + (i % 3),
      assists: blueWins ? 8 + i : 4 + i,
      gold: blueWins ? 13200 + i * 350 : 10800 + i * 250,
      cs: i === 4 ? 38 : 225 + i * 12,
      damage_dealt: i === 4 ? 8500 : 21000 + i * 1800,
      vision_score: i === 4 ? 68 : 26 + i * 4,
      team_kills: blueWins ? 24 : 12,
      gold_diff_15: blueWins ? 650 : -650,
      dragons: i === 1 ? (blueWins ? 3 : 1) : 0,
      barons: i === 1 ? (blueWins ? 1 : 0) : 0,
      row_order: globalRowOrder++,
    });

    participants.push({
      season_id: seasonId,
      game_id: gameId,
      match_label: matchLabel,
      team_name: redTeam.name,
      player_name: rPlayer.name,
      champion: redChamp,
      role: ROLES[i],
      side: "Red",
      win: !blueWins,
      game_length: 1920 + (globalGameCounter % 5) * 90,
      kills: !blueWins ? 5 + (i % 4) : 2 + (i % 3),
      deaths: !blueWins ? 2 + (i % 2) : 5 + (i % 3),
      assists: !blueWins ? 8 + i : 4 + i,
      gold: !blueWins ? 13100 + i * 350 : 10700 + i * 250,
      cs: i === 4 ? 36 : 218 + i * 12,
      damage_dealt: i === 4 ? 8200 : 20400 + i * 1800,
      vision_score: i === 4 ? 64 : 24 + i * 4,
      team_kills: !blueWins ? 23 : 13,
      gold_diff_15: !blueWins ? 650 : -650,
      dragons: i === 1 ? (!blueWins ? 3 : 1) : 0,
      barons: i === 1 ? (!blueWins ? 1 : 0) : 0,
      row_order: globalRowOrder++,
    });
  }

  const draft = withDraft
    ? {
        game_id: gameId,
        season_id: seasonId,
        blue_team: blueTeam.name,
        red_team: redTeam.name,
        blue_bans: ["Kennen", "Yone", "Kalista", "Skarner", "Aurora"],
        red_bans: ["Rumble", "Corki", "Smolder", "Ziggs", "Milio"],
        blue_picks: bluePicks,
        red_picks: redPicks,
        source_url: null,
      }
    : null;

  return { gameId, participants, draft };
}

function createSeriesGames({
  seasonId,
  matchLabel,
  teamA,
  teamB,
  winsA,
  winsB,
  withDraft = false,
  fearlessStep = 10,
}) {
  const results = [];
  const total = winsA + winsB;
  let aRem = winsA;
  let bRem = winsB;
  const participants = [];
  const drafts = [];

  for (let g = 0; g < total; g++) {
    // Alternate wins cleanly so final game decides the series
    let aWinsGame;
    if (g === total - 1) {
      aWinsGame = winsA > winsB;
    } else if (aRem > 1 && (g % 2 === 0 || bRem === 0)) {
      aWinsGame = true;
    } else if (bRem > 0 && !(winsB > winsA && bRem === 1)) {
      aWinsGame = false;
    } else {
      aWinsGame = aRem > 0;
    }
    if (aWinsGame) aRem--;
    else bRem--;

    const blueIsA = g % 2 === 0;
    const built = createGameRows({
      seasonId,
      matchLabel,
      blueTeam: blueIsA ? teamA : teamB,
      redTeam: blueIsA ? teamB : teamA,
      blueWins: blueIsA ? aWinsGame : !aWinsGame,
      champOffset: (g * fearlessStep) % CHAMP_POOL.length,
      withDraft,
    });
    participants.push(...built.participants);
    if (built.draft) drafts.push(built.draft);
    results.push(built.gameId);
  }
  return { gameIds: results, participants, drafts };
}

function build6TeamDEBracket(teams) {
  const seeds = teams.slice(0, 6).map((t, i) => ({
    seed: i + 1,
    teamId: t.id,
    teamName: t.name,
    logoUrl: t.logo_url ?? null,
  }));
  const bySeed = (s) => seeds[s - 1].teamId;
  return {
    format: "6-team-double",
    seeds,
    matches: [
      {
        id: "ub-r1-1",
        label: "Upper R1 M1",
        roundLabel: "Upper R1",
        roundOrder: 1,
        bracketSide: "upper",
        teamASeed: 3,
        teamAId: bySeed(3),
        teamBSeed: 6,
        teamBId: bySeed(6),
      },
      {
        id: "ub-r1-2",
        label: "Upper R1 M2",
        roundLabel: "Upper R1",
        roundOrder: 1,
        bracketSide: "upper",
        teamASeed: 4,
        teamAId: bySeed(4),
        teamBSeed: 5,
        teamBId: bySeed(5),
      },
      {
        id: "ub-sf-1",
        label: "Upper Semifinal 1",
        roundLabel: "Upper Semis",
        roundOrder: 2,
        bracketSide: "upper",
        teamASeed: 1,
        teamAId: bySeed(1),
        sourceMatchB: "ub-r1-1",
      },
      {
        id: "ub-sf-2",
        label: "Upper Semifinal 2",
        roundLabel: "Upper Semis",
        roundOrder: 2,
        bracketSide: "upper",
        teamASeed: 2,
        teamAId: bySeed(2),
        sourceMatchB: "ub-r1-2",
      },
      {
        id: "ub-f",
        label: "Upper Finals",
        roundLabel: "Upper Finals",
        roundOrder: 3,
        bracketSide: "upper",
        sourceMatchA: "ub-sf-1",
        sourceMatchB: "ub-sf-2",
      },
      {
        id: "lb-r1-1",
        label: "Lower R1 M1",
        roundLabel: "Lower R1",
        roundOrder: 1,
        bracketSide: "lower",
        loserSourceMatchA: "ub-r1-1",
        loserSourceMatchB: "ub-sf-2",
      },
      {
        id: "lb-r1-2",
        label: "Lower R1 M2",
        roundLabel: "Lower R1",
        roundOrder: 1,
        bracketSide: "lower",
        loserSourceMatchA: "ub-r1-2",
        loserSourceMatchB: "ub-sf-1",
      },
      {
        id: "lb-qf",
        label: "Lower Quarters",
        roundLabel: "Lower Quarters",
        roundOrder: 2,
        bracketSide: "lower",
        sourceMatchA: "lb-r1-1",
        sourceMatchB: "lb-r1-2",
      },
      {
        id: "lb-f",
        label: "Lower Finals",
        roundLabel: "Lower Finals",
        roundOrder: 3,
        bracketSide: "lower",
        loserSourceMatchA: "ub-f",
        sourceMatchB: "lb-qf",
      },
      {
        id: "gf",
        label: "Grand Finals",
        roundLabel: "Grand Finals",
        roundOrder: 4,
        bracketSide: "grand_finals",
        sourceMatchA: "ub-f",
        sourceMatchB: "lb-f",
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

function build8TeamSEBracket(teams, customOverride1v6 = false) {
  const seeds = teams.slice(0, 8).map((t, i) => ({
    seed: i + 1,
    teamId: t.id,
    teamName: t.name,
    logoUrl: t.logo_url ?? null,
  }));
  const bySeed = (s) => seeds[s - 1].teamId;
  return {
    format: "8-team",
    seeds,
    matches: [
      {
        id: "qf-1",
        label: "Quarterfinal 1",
        roundLabel: "Quarterfinals",
        roundOrder: 1,
        bracketSide: "upper",
        teamASeed: 1,
        teamAId: bySeed(1),
        teamBSeed: customOverride1v6 ? 6 : 8,
        teamBId: bySeed(customOverride1v6 ? 6 : 8),
      },
      {
        id: "qf-2",
        label: "Quarterfinal 2",
        roundLabel: "Quarterfinals",
        roundOrder: 1,
        bracketSide: "upper",
        teamASeed: 4,
        teamAId: bySeed(4),
        teamBSeed: 5,
        teamBId: bySeed(5),
      },
      {
        id: "qf-3",
        label: "Quarterfinal 3",
        roundLabel: "Quarterfinals",
        roundOrder: 1,
        bracketSide: "upper",
        teamASeed: 2,
        teamAId: bySeed(2),
        teamBSeed: 7,
        teamBId: bySeed(7),
      },
      {
        id: "qf-4",
        label: "Quarterfinal 4",
        roundLabel: "Quarterfinals",
        roundOrder: 1,
        bracketSide: "upper",
        teamASeed: 3,
        teamAId: bySeed(3),
        teamBSeed: customOverride1v6 ? 8 : 6,
        teamBId: bySeed(customOverride1v6 ? 8 : 6),
      },
      {
        id: "sf-1",
        label: "Semifinal 1",
        roundLabel: "Semifinals",
        roundOrder: 2,
        bracketSide: "upper",
        sourceMatchA: "qf-1",
        sourceMatchB: "qf-2",
      },
      {
        id: "sf-2",
        label: "Semifinal 2",
        roundLabel: "Semifinals",
        roundOrder: 2,
        bracketSide: "upper",
        sourceMatchA: "qf-3",
        sourceMatchB: "qf-4",
      },
      {
        id: "finals",
        label: "Finals",
        roundLabel: "Finals",
        roundOrder: 3,
        bracketSide: "upper",
        sourceMatchA: "sf-1",
        sourceMatchB: "sf-2",
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

function build4TeamDEBracket(teams) {
  const seeds = teams.slice(0, 4).map((t, i) => ({
    seed: i + 1,
    teamId: t.id,
    teamName: t.name,
    logoUrl: t.logo_url ?? null,
  }));
  const bySeed = (s) => seeds[s - 1].teamId;
  return {
    format: "4-team-double",
    seeds,
    matches: [
      {
        id: "ub-sf-1",
        label: "Upper Semifinal 1",
        roundLabel: "Upper Semis",
        roundOrder: 1,
        bracketSide: "upper",
        teamASeed: 1,
        teamAId: bySeed(1),
        teamBSeed: 4,
        teamBId: bySeed(4),
      },
      {
        id: "ub-sf-2",
        label: "Upper Semifinal 2",
        roundLabel: "Upper Semis",
        roundOrder: 1,
        bracketSide: "upper",
        teamASeed: 2,
        teamAId: bySeed(2),
        teamBSeed: 3,
        teamBId: bySeed(3),
      },
      {
        id: "ub-f",
        label: "Upper Finals",
        roundLabel: "Upper Finals",
        roundOrder: 2,
        bracketSide: "upper",
        sourceMatchA: "ub-sf-1",
        sourceMatchB: "ub-sf-2",
      },
      {
        id: "lb-r1",
        label: "Lower R1",
        roundLabel: "Lower R1",
        roundOrder: 1,
        bracketSide: "lower",
        loserSourceMatchA: "ub-sf-1",
        loserSourceMatchB: "ub-sf-2",
      },
      {
        id: "lb-f",
        label: "Lower Finals",
        roundLabel: "Lower Finals",
        roundOrder: 2,
        bracketSide: "lower",
        loserSourceMatchA: "ub-f",
        sourceMatchB: "lb-r1",
      },
      {
        id: "gf",
        label: "Grand Finals",
        roundLabel: "Grand Finals",
        roundOrder: 3,
        bracketSide: "grand_finals",
        sourceMatchA: "ub-f",
        sourceMatchB: "lb-f",
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

async function seedAllConfigs() {
  // Fetch one existing profile ID to attribute synthetic rankings (read-only)
  const existingProfiles = await must(
    sb.from("profiles").select("id").limit(1),
    "fetch author profile"
  );
  const authorId = existingProfiles?.[0]?.id;
  if (!authorId) {
    throw new Error("No profile exists in profiles table for synthetic rankings");
  }

  // Create isolated synthetic league
  const [league] = await must(
    sb
      .from("leagues")
      .insert({
        name: "E2E Matrix League",
        short_name: "E2E",
        slug: LEAGUE_SLUG,
        theme_key: "baron",
      })
      .select(),
    "insert synthetic league"
  );

  const ctx = {
    league,
    configs: {},
  };

  async function createTeams(divisionId, prefix, names, seasonId, includeSoloQ = true) {
    const teamRows = names.map((name, idx) => {
      const roster = makeRoster(prefix, idx);
      return {
        division_id: divisionId,
        name,
        captain: roster[0].name,
        logo_url: TEAM_LOGOS[idx % TEAM_LOGOS.length],
        roster: roster.map((r) => ({ role: r.role, name: r.name })),
        default_order: idx + 1,
        is_active: true,
      };
    });
    const inserted = await must(
      sb.from("teams").insert(teamRows).select(),
      `insert teams ${prefix}`
    );
    const enriched = inserted.map((t, idx) => ({
      ...t,
      roster: makeRoster(prefix, idx),
    }));

    if (includeSoloQ) {
      const soloRows = [];
      enriched.forEach((t, tIdx) => {
        t.roster.forEach((p, rIdx) => {
          soloRows.push(buildSoloQRow(p, seasonId, divisionId, t.id, tIdx * 5 + rIdx));
        });
      });
      await must(
        sb.from("riot_player_stats").upsert(soloRows, { onConflict: "player_key" }),
        `upsert soloq ${prefix}`
      );
    }
    return enriched;
  }

  async function insertPublishedRanking({ season, division, edition, teams, title }) {
    const [ranking] = await must(
      sb
        .from("rankings")
        .insert({
          user_id: authorId,
          season_id: season.id,
          division_id: division.id,
          edition_id: edition.id,
          ranking_type: "team",
          title,
          author_notes: "Automated E2E verification ranking.",
          status: "published",
          published_at: new Date().toISOString(),
          league_name_snapshot: league.name,
          season_name_snapshot: season.name,
          division_name_snapshot: division.name,
          division_theme_snapshot: division.theme_key,
          edition_name_snapshot: edition.name,
        })
        .select(),
      `insert ranking ${season.slug}`
    );
    const entries = teams.map((t, idx) => ({
      ranking_id: ranking.id,
      team_id: t.id,
      rank: idx + 1,
      previous_rank: null,
      rank_change: null,
      commentary: `Rank #${idx + 1} ${t.name}`,
      team_name_snapshot: t.name,
      team_logo_snapshot: t.logo_url ?? null,
      roster_snapshot: t.roster.map((r) => ({ role: r.role, name: r.name })),
    }));
    await must(
      sb.from("ranking_entries").insert(entries),
      `insert ranking_entries ${season.slug}`
    );
    return ranking;
  }

  // =========================================================================
  // CONFIG 1: e2e-full-rr-6de (Full + Round Robin + 6-DE Rematch + Fearless)
  // =========================================================================
  {
    const [season] = await must(
      sb
        .from("seasons")
        .insert({
          league_id: league.id,
          name: "E2E Full 6-DE Fearless",
          slug: "e2e-full-rr-6de",
          is_active: false,
          is_archived: true,
          runback_enabled: true,
          roster_type: "premade",
          season_structure: "regular_playoffs",
          regular_season_format: "round_robin",
          fearless_draft: true,
          default_best_of: 3,
          stats_provider: "supabase_native",
          regular_season_rounds: 3,
          enabled_features: {
            content: true,
            schedules: true,
            standings: true,
            scouting: true,
            playerStats: true,
          },
        })
        .select(),
      "insert config 1 season"
    );
    const [div] = await must(
      sb
        .from("divisions")
        .insert({ season_id: season.id, name: "Premier", slug: "premier", theme_key: "baron" })
        .select(),
      "insert config 1 div"
    );
    const teams = await createTeams(
      div.id,
      "c1",
      ["Apex", "Vortex", "Cobalt", "Ember", "Nova", "Zenith"],
      season.id,
      true
    );
    const [ed] = await must(
      sb
        .from("editions")
        .insert({ season_id: season.id, name: "Week 1", slug: "week-1", sort_order: 1, is_open: false })
        .select(),
      "insert config 1 edition"
    );
    await insertPublishedRanking({ season, division: div, edition: ed, teams, title: "Premier Power Rankings" });

    // Build 6-team double elim bracket & save on season
    const bracket6 = build6TeamDEBracket(teams);
    await must(
      sb.from("seasons").update({ playoff_brackets: { [div.id]: bracket6 } }).eq("id", season.id),
      "save 6-de bracket"
    );

    const allParticipants = [];
    const allDrafts = [];

    // Regular season matches (3 rounds)
    const regSpecs = [
      ["W1_Apex_Zenith", 0, 5, 2, 0],
      ["W1_Vortex_Nova", 1, 4, 2, 0],
      ["W1_Cobalt_Ember", 2, 3, 2, 1],
      ["W2_Apex_Ember", 0, 3, 2, 0],
      ["W2_Vortex_Cobalt", 1, 2, 2, 1],
      ["W2_Nova_Zenith", 4, 5, 2, 1],
      ["W3_Apex_Vortex", 0, 1, 2, 1],
      ["W3_Cobalt_Nova", 2, 4, 2, 0],
      ["W3_Ember_Zenith", 3, 5, 2, 0],
    ];
    for (const [label, a, b, wa, wb] of regSpecs) {
      const s = createSeriesGames({
        seasonId: season.id,
        matchLabel: label,
        teamA: teams[a],
        teamB: teams[b],
        winsA: wa,
        winsB: wb,
      });
      allParticipants.push(...s.participants);
    }

    // 6-Team Double Elim Playoffs (including UB Finals 2-1 AND Grand Finals REMATCH 3-1 Fearless Bo5!)
    const poSpecs = [
      ["Upper R1_Cobalt_Zenith", 2, 5, 2, 0, false],
      ["Upper R1_Ember_Nova", 3, 4, 2, 1, false],
      ["Upper Semis_Apex_Cobalt", 0, 2, 2, 0, false],
      ["Upper Semis_Vortex_Ember", 1, 3, 2, 1, false],
      ["Lower R1_Zenith_Ember", 5, 3, 0, 2, false],
      ["Lower R1_Nova_Cobalt", 4, 2, 0, 2, false],
      ["Lower Quarters_Ember_Cobalt", 3, 2, 1, 2, false],
      ["Upper Finals_Apex_Vortex", 0, 1, 2, 1, true],
      ["Lower Finals_Vortex_Cobalt", 1, 2, 2, 0, false],
      ["Grand Finals_Apex_Vortex", 0, 1, 1, 3, true],
    ];
    for (const [label, a, b, wa, wb, withDraft] of poSpecs) {
      const s = createSeriesGames({
        seasonId: season.id,
        matchLabel: label,
        teamA: teams[a],
        teamB: teams[b],
        winsA: wa,
        winsB: wb,
        withDraft,
      });
      allParticipants.push(...s.participants);
      allDrafts.push(...s.drafts);
    }

    await must(sb.from("league_game_participants").insert(allParticipants), "insert c1 participants");
    await must(sb.from("match_drafts").insert(allDrafts), "insert c1 drafts");

    ctx.configs.c1 = {
      season,
      div,
      teams,
      gfSeriesKey: "Grand Finals_Apex_Vortex",
    };
  }

  // =========================================================================
  // CONFIG 2: e2e-swiss-elim (16-team Worlds Elimination Swiss 3W/3L + Custom 8-SE)
  // =========================================================================
  {
    const [season] = await must(
      sb
        .from("seasons")
        .insert({
          league_id: league.id,
          name: "E2E Worlds Swiss",
          slug: "e2e-swiss-elim",
          is_active: false,
          is_archived: true,
          runback_enabled: true,
          roster_type: "premade",
          season_structure: "regular_playoffs",
          regular_season_format: "swiss",
          swiss_config: {
            winsToQualify: 3,
            lossesToEliminate: 3,
            tiebreaker: "buchholz",
            elimPromoBestOf: 3,
          },
          fearless_draft: false,
          default_best_of: 1,
          stats_provider: "supabase_native",
          regular_season_rounds: 5,
          enabled_features: {
            content: true,
            schedules: true,
            standings: true,
            scouting: true,
            playerStats: true,
          },
        })
        .select(),
      "insert config 2 season"
    );
    const [div] = await must(
      sb
        .from("divisions")
        .insert({ season_id: season.id, name: "Swiss Stage", slug: "swiss-stage", theme_key: "dragon" })
        .select(),
      "insert config 2 div"
    );
    const teamNames = [
      "T1 Vanguard", "GenG Pulse", "HLE Forge", "BLG Spark",
      "TES Nova", "G2 Orbit", "FNC Crest", "TL Tide",
      "FLY Wing", "C9 Frost", "DK Eclipse", "KT Storm",
      "WBG Flame", "LNG Jade", "PSG Surge", "GAM Fury",
    ];
    const teams = await createTeams(div.id, "c2", teamNames, season.id, true);
    const [ed] = await must(
      sb
        .from("editions")
        .insert({ season_id: season.id, name: "Swiss Power", slug: "swiss-power", sort_order: 1, is_open: false })
        .select(),
      "insert config 2 edition"
    );
    await insertPublishedRanking({ season, division: div, edition: ed, teams, title: "Worlds 16-Team Power Rankings" });

    // Custom 8-team SE bracket with #1 vs #6 override (T1 Vanguard vs G2 Orbit)
    const bracket8Custom = build8TeamSEBracket(teams, true);
    await must(
      sb.from("seasons").update({ playoff_brackets: { [div.id]: bracket8Custom } }).eq("id", season.id),
      "save swiss custom 8-se bracket"
    );

    // Asymmetric 4 rounds of Swiss producing varied Buchholz scores within pools!
    const swissGames = [
      // Round 1 (8 Bo1s): winners = 0..7, losers = 8..15
      // Deliberately cross-pair strong & weak teams so R1 opponents end at very different records
      [1, 0, 8, 1, 0], [1, 1, 14, 1, 0], [1, 2, 9, 1, 0], [1, 3, 15, 1, 0],
      [1, 4, 10, 1, 0], [1, 5, 12, 1, 0], [1, 6, 11, 1, 0], [1, 7, 13, 1, 0],
      // Round 2:
      // 1-0 pool: 0>4, 1>5, 2>6, 3>7  => 2-0: 0,1,2,3 ; 1-1: 4,5,6,7
      [2, 0, 4, 1, 0], [2, 1, 5, 1, 0], [2, 2, 6, 1, 0], [2, 3, 7, 1, 0],
      // 0-1 pool: 8>14, 9>15, 10>12, 11>13 => 1-1: 8,9,10,11 ; 0-2: 12,13,14,15
      [2, 8, 14, 1, 0], [2, 9, 15, 1, 0], [2, 10, 12, 1, 0], [2, 11, 13, 1, 0],
      // Round 3:
      // 2-0 pool (Bo3): 0>2 (0 is 3-0 Q!), 1>3 (1 is 3-0 Q!) => 2-1: 2,3
      [3, 0, 2, 2, 0], [3, 1, 3, 2, 1],
      // 1-1 pool (Bo1): 4>10, 5>11, 8>6, 9>7 => 2-1: 4,5,8,9 ; 1-2: 6,7,10,11
      [3, 4, 10, 1, 0], [3, 5, 11, 1, 0], [3, 8, 6, 1, 0], [3, 9, 7, 1, 0],
      // 0-2 pool (Bo3): 12>14 (14 is 0-3 E!), 13>15 (15 is 0-3 E!) => 1-2: 12,13
      [3, 12, 14, 2, 0], [3, 13, 15, 2, 1],
      // Round 4 (partial so 2-1 vs 2-1, 1-2 vs 1-2, and 2-2 vs 2-2 remain live on /schedules!):
      // 2-1 pool: 2>8 (2 is 3-1 Q, 8 is 2-2!), 3>9 (3 is 3-1 Q, 9 is 2-2!) ; 4(2-1) vs 5(2-1) UPCOMING!
      [4, 2, 8, 2, 0], [4, 3, 9, 2, 1],
      // 1-2 pool: 6>12 (6 is 2-2, 12 is 1-3 E!), 7>13 (7 is 2-2, 13 is 1-3 E!) ; 10(1-2) vs 11(1-2) UPCOMING!
      [4, 6, 12, 2, 1], [4, 7, 13, 2, 0],
    ];

    const c2Participants = [];
    for (const [rnd, a, b, wa, wb] of swissGames) {
      const s = createSeriesGames({
        seasonId: season.id,
        matchLabel: `R${rnd}_${teams[a].name.replace(/\s+/g, "")}_${teams[b].name.replace(/\s+/g, "")}`,
        teamA: teams[a],
        teamB: teams[b],
        winsA: wa,
        winsB: wb,
      });
      c2Participants.push(...s.participants);
    }
    await must(sb.from("league_game_participants").insert(c2Participants), "insert c2 participants");

    // Upcoming scheduled matches: 8 matches in Week 1 (testing dense 8-card Up Next grid on desktop + mobile!)
    // + 1 match in Week 2 (testing Full Schedule deduplication).
    const tomorrow = new Date(Date.now() + 86400000).toISOString();
    const nextWeek = new Date(Date.now() + 8 * 86400000).toISOString();
    await must(
      sb.from("season_matches").insert([
        {
          season_id: season.id,
          division_id: div.id,
          stage: "regular",
          round_number: 4,
          round_label: "Round 4",
          best_of: 3,
          team_a_id: teams[4].id,
          team_b_id: teams[5].id,
          scheduled_at: tomorrow,
          status: "scheduled",
        },
        {
          season_id: season.id,
          division_id: div.id,
          stage: "regular",
          round_number: 4,
          round_label: "Round 4",
          best_of: 3,
          team_a_id: teams[10].id,
          team_b_id: teams[11].id,
          scheduled_at: tomorrow,
          status: "scheduled",
        },
        {
          season_id: season.id,
          division_id: div.id,
          stage: "regular",
          round_number: 4,
          round_label: "Round 4",
          best_of: 3,
          team_a_id: teams[6].id,
          team_b_id: teams[8].id,
          scheduled_at: tomorrow,
          status: "scheduled",
        },
        {
          season_id: season.id,
          division_id: div.id,
          stage: "regular",
          round_number: 4,
          round_label: "Round 4",
          best_of: 3,
          team_a_id: teams[7].id,
          team_b_id: teams[9].id,
          scheduled_at: tomorrow,
          status: "scheduled",
        },
        {
          season_id: season.id,
          division_id: div.id,
          stage: "regular",
          round_number: 4,
          round_label: "Round 4",
          best_of: 1,
          team_a_id: teams[0].id,
          team_b_id: teams[1].id,
          scheduled_at: tomorrow,
          status: "scheduled",
        },
        {
          season_id: season.id,
          division_id: div.id,
          stage: "regular",
          round_number: 4,
          round_label: "Round 4",
          best_of: 1,
          team_a_id: teams[2].id,
          team_b_id: teams[3].id,
          scheduled_at: tomorrow,
          status: "scheduled",
        },
        {
          season_id: season.id,
          division_id: div.id,
          stage: "regular",
          round_number: 4,
          round_label: "Round 4",
          best_of: 1,
          team_a_id: teams[12].id,
          team_b_id: teams[13].id,
          scheduled_at: tomorrow,
          status: "scheduled",
        },
        {
          season_id: season.id,
          division_id: div.id,
          stage: "regular",
          round_number: 4,
          round_label: "Round 4",
          best_of: 1,
          team_a_id: teams[14].id,
          team_b_id: teams[15].id,
          scheduled_at: tomorrow,
          status: "scheduled",
        },
        {
          season_id: season.id,
          division_id: div.id,
          stage: "regular",
          round_number: 5,
          round_label: "Round 5",
          best_of: 3,
          team_a_id: teams[6].id,
          team_b_id: teams[9].id,
          scheduled_at: nextWeek,
          status: "scheduled",
        },
      ]),
      "insert c2 swiss upcoming matches"
    );

    ctx.configs.c2 = { season, div, teams };
  }

  // =========================================================================
  // CONFIG 3: e2e-crossdiv-groups (2 Divisions + Cross-Div Season-Wide Bracket)
  // =========================================================================
  {
    const [season] = await must(
      sb
        .from("seasons")
        .insert({
          league_id: league.id,
          name: "E2E Cross-Div Groups",
          slug: "e2e-crossdiv-groups",
          is_active: false,
          is_archived: true,
          runback_enabled: true,
          roster_type: "premade",
          season_structure: "regular_playoffs",
          regular_season_format: "round_robin",
          fearless_draft: false,
          default_best_of: 3,
          stats_provider: "supabase_native",
          regular_season_rounds: 3,
          enabled_features: {
            content: true,
            schedules: true,
            standings: true,
            scouting: true,
            playerStats: true,
          },
        })
        .select(),
      "insert config 3 season"
    );
    const [divA, divB] = await must(
      sb
        .from("divisions")
        .insert([
          { season_id: season.id, name: "Group A", slug: "group-a", theme_key: "baron" },
          { season_id: season.id, name: "Group B", slug: "group-b", theme_key: "dragon" },
        ])
        .select(),
      "insert config 3 divs"
    );
    const teamsA = await createTeams(divA.id, "c3a", ["Alpha", "Bravo", "Charlie", "Delta"], season.id, true);
    const teamsB = await createTeams(divB.id, "c3b", ["Omega", "Sigma", "Titan", "Valkyrie"], season.id, true);

    // Seed order interleaved across Group A and Group B for cross-division bracket!
    const crossSeeds = [
      teamsA[0], teamsB[0], teamsA[1], teamsB[1],
      teamsA[2], teamsB[2], teamsA[3], teamsB[3],
    ];
    const bracketAll = build8TeamSEBracket(crossSeeds, false);
    await must(
      sb.from("seasons").update({ playoff_brackets: { all: bracketAll } }).eq("id", season.id),
      "save cross-div all bracket"
    );

    const c3Participants = [];
    // Regular season inside each group
    for (const [label, t1, t2, wa, wb] of [
      ["W1_Alpha_Delta", teamsA[0], teamsA[3], 2, 0],
      ["W1_Bravo_Charlie", teamsA[1], teamsA[2], 2, 1],
      ["W2_Alpha_Bravo", teamsA[0], teamsA[1], 2, 0],
      ["W1_Omega_Valkyrie", teamsB[0], teamsB[3], 2, 0],
      ["W1_Sigma_Titan", teamsB[1], teamsB[2], 2, 1],
      ["W2_Omega_Sigma", teamsB[0], teamsB[1], 2, 1],
    ]) {
      c3Participants.push(
        ...createSeriesGames({ seasonId: season.id, matchLabel: label, teamA: t1, teamB: t2, winsA: wa, winsB: wb }).participants
      );
    }

    // Cross-division Playoff Series (Group A vs Group B!)
    for (const [label, t1, t2, wa, wb] of [
      ["Quarterfinals_Alpha_Valkyrie", teamsA[0], teamsB[3], 2, 0],
      ["Quarterfinals_Sigma_Charlie", teamsB[1], teamsA[2], 2, 1],
      ["Quarterfinals_Omega_Delta", teamsB[0], teamsA[3], 2, 0],
      ["Quarterfinals_Bravo_Titan", teamsA[1], teamsB[2], 2, 0],
      ["Semifinals_Alpha_Sigma", teamsA[0], teamsB[1], 3, 1],
      ["Semifinals_Omega_Bravo", teamsB[0], teamsA[1], 3, 2],
      ["Finals_Alpha_Omega", teamsA[0], teamsB[0], 3, 2],
    ]) {
      c3Participants.push(
        ...createSeriesGames({ seasonId: season.id, matchLabel: label, teamA: t1, teamB: t2, winsA: wa, winsB: wb }).participants
      );
    }
    await must(sb.from("league_game_participants").insert(c3Participants), "insert c3 participants");

    // Cross-division season_matches with division_id: null!
    const tomorrow = new Date(Date.now() + 86400000).toISOString();
    const insertedCrossMatches = await must(
      sb
        .from("season_matches")
        .insert([
          {
            season_id: season.id,
            division_id: null,
            stage: "playoffs",
            round_number: 1,
            round_label: "Quarterfinals",
            best_of: 3,
            team_a_id: teamsA[0].id,
            team_b_id: teamsB[3].id,
            scheduled_at: tomorrow,
            status: "completed",
            bracket_slot_id: "qf-1",
            team_a_score: 2,
            team_b_score: 0,
            winner_team_id: teamsA[0].id,
          },
          {
            season_id: season.id,
            division_id: null,
            stage: "playoffs",
            round_number: 3,
            round_label: "Finals",
            best_of: 5,
            team_a_id: teamsA[0].id,
            team_b_id: teamsB[0].id,
            scheduled_at: tomorrow,
            status: "completed",
            bracket_slot_id: "finals",
            team_a_score: 3,
            team_b_score: 2,
            winner_team_id: teamsA[0].id,
          },
        ])
        .select(),
      "insert c3 cross-div season_matches"
    );

    ctx.configs.c3 = {
      season,
      divA,
      divB,
      teamsA,
      teamsB,
      crossMatches: insertedCrossMatches,
    };
  }

  // =========================================================================
  // CONFIG 4: e2e-no-stats-manual (No Stats + Manual Results + SoloQ Scouting)
  // =========================================================================
  {
    const [season] = await must(
      sb
        .from("seasons")
        .insert({
          league_id: league.id,
          name: "E2E No Stats Manual",
          slug: "e2e-no-stats-manual",
          is_active: false,
          is_archived: true,
          runback_enabled: false,
          roster_type: "premade",
          season_structure: "regular_playoffs",
          regular_season_format: "round_robin",
          default_best_of: 3,
          stats_provider: "none",
          enabled_features: {
            content: true,
            schedules: true,
            standings: true,
            scouting: true,
            playerStats: false,
          },
        })
        .select(),
      "insert config 4 season"
    );
    const [div] = await must(
      sb
        .from("divisions")
        .insert({ season_id: season.id, name: "Main", slug: "main", theme_key: "baron" })
        .select(),
      "insert config 4 div"
    );
    const teams = await createTeams(div.id, "c4", ["Knights", "Rangers", "Mages", "Rogues"], season.id, true);
    const bracket4 = build4TeamDEBracket(teams);
    await must(
      sb.from("seasons").update({ playoff_brackets: { [div.id]: bracket4 } }).eq("id", season.id),
      "save c4 4-de bracket"
    );

    const nowIso = new Date().toISOString();
    const insertedMatches = await must(
      sb
        .from("season_matches")
        .insert([
          {
            season_id: season.id,
            division_id: div.id,
            stage: "regular",
            round_number: 1,
            round_label: "Week 1",
            best_of: 3,
            team_a_id: teams[0].id,
            team_b_id: teams[1].id,
            scheduled_at: nowIso,
            status: "completed",
            team_a_score: 2,
            team_b_score: 1,
            winner_team_id: teams[0].id,
          },
          {
            season_id: season.id,
            division_id: div.id,
            stage: "regular",
            round_number: 1,
            round_label: "Week 1",
            best_of: 3,
            team_a_id: teams[2].id,
            team_b_id: teams[3].id,
            scheduled_at: nowIso,
            status: "completed",
            team_a_score: 2,
            team_b_score: 0,
            winner_team_id: teams[2].id,
          },
          {
            season_id: season.id,
            division_id: div.id,
            stage: "playoffs",
            round_number: 1,
            round_label: "Upper Semis",
            best_of: 3,
            team_a_id: teams[0].id,
            team_b_id: teams[3].id,
            scheduled_at: nowIso,
            status: "completed",
            bracket_slot_id: "ub-sf-1",
            team_a_score: 2,
            team_b_score: 0,
            winner_team_id: teams[0].id,
          },
          {
            season_id: season.id,
            division_id: div.id,
            stage: "playoffs",
            round_number: 1,
            round_label: "Upper Semis",
            best_of: 3,
            team_a_id: teams[1].id,
            team_b_id: teams[2].id,
            scheduled_at: nowIso,
            status: "completed",
            bracket_slot_id: "ub-sf-2",
            team_a_score: 2,
            team_b_score: 1,
            winner_team_id: teams[1].id,
          },
        ])
        .select(),
      "insert c4 manual matches"
    );

    ctx.configs.c4 = { season, div, teams, matches: insertedMatches };
  }

  // =========================================================================
  // CONFIG 5: e2e-standings-no-scout (Standings + Schedules Only)
  // =========================================================================
  {
    const [season] = await must(
      sb
        .from("seasons")
        .insert({
          league_id: league.id,
          name: "E2E Standings Only",
          slug: "e2e-standings-no-scout",
          is_active: false,
          is_archived: true,
          runback_enabled: false,
          roster_type: "premade",
          season_structure: "regular_playoffs",
          regular_season_format: "round_robin",
          default_best_of: 3,
          stats_provider: "none",
          enabled_features: {
            content: false,
            schedules: true,
            standings: true,
            scouting: false,
            playerStats: false,
          },
        })
        .select(),
      "insert config 5 season"
    );
    const [div] = await must(
      sb
        .from("divisions")
        .insert({ season_id: season.id, name: "Open", slug: "open", theme_key: "dragon" })
        .select(),
      "insert config 5 div"
    );
    const teams = await createTeams(div.id, "c5", ["North", "South", "East", "West"], season.id, false);
    const nowIso = new Date().toISOString();
    await must(
      sb.from("season_matches").insert([
        {
          season_id: season.id,
          division_id: div.id,
          stage: "regular",
          round_number: 1,
          round_label: "Week 1",
          best_of: 3,
          team_a_id: teams[0].id,
          team_b_id: teams[1].id,
          scheduled_at: nowIso,
          status: "completed",
          team_a_score: 2,
          team_b_score: 0,
          winner_team_id: teams[0].id,
        },
      ]),
      "insert c5 manual match"
    );
    ctx.configs.c5 = { season, div, teams };
  }

  // =========================================================================
  // CONFIG 6: e2e-content-only (Content Only)
  // =========================================================================
  {
    const [season] = await must(
      sb
        .from("seasons")
        .insert({
          league_id: league.id,
          name: "E2E Content Only",
          slug: "e2e-content-only",
          is_active: false,
          is_archived: true,
          runback_enabled: false,
          roster_type: "premade",
          season_structure: "regular_only",
          regular_season_format: "round_robin",
          stats_provider: "none",
          enabled_features: {
            content: true,
            schedules: false,
            standings: false,
            scouting: false,
            playerStats: false,
          },
        })
        .select(),
      "insert config 6 season"
    );
    const [div] = await must(
      sb
        .from("divisions")
        .insert({ season_id: season.id, name: "Editorial", slug: "editorial", theme_key: "baron" })
        .select(),
      "insert config 6 div"
    );
    const teams = await createTeams(div.id, "c6", ["Red", "Blue", "Gold", "Silver"], season.id, false);
    const [ed] = await must(
      sb
        .from("editions")
        .insert({ season_id: season.id, name: "Preseason", slug: "preseason", sort_order: 1, is_open: false })
        .select(),
      "insert config 6 edition"
    );
    await insertPublishedRanking({ season, division: div, edition: ed, teams, title: "Content Only Power Rankings" });
    ctx.configs.c6 = { season, div, teams };
  }

  return ctx;
}

async function verifyBackupDataIntegrity(ctx) {
  const checks = [];
  const check = (name, ok, detail = "") => checks.push({ name, ok, detail });

  // Verify cross-division (division_id IS NULL) matches are returned by season_id query (used by adminRecoverySnapshots.ts)
  const c3Matches = await must(
    sb
      .from("season_matches")
      .select("id, division_id, stage, team_a_score, team_b_score, winner_team_id")
      .eq("season_id", ctx.configs.c3.season.id),
    "verify c3 matches by season_id"
  );
  const nullDivMatches = c3Matches.filter((m) => m.division_id === null);
  check(
    "backup:season_matches-null-division-captured",
    nullDivMatches.length === 2,
    `expected 2 null-division matches, got ${nullDivMatches.length}`
  );

  // Verify manual scores on c4 are captured by season_id query (used by stats_data_backup)
  const c4Matches = await must(
    sb
      .from("season_matches")
      .select("id, team_a_score, team_b_score, winner_team_id")
      .eq("season_id", ctx.configs.c4.season.id),
    "verify c4 manual scores"
  );
  const scoredManual = c4Matches.filter(
    (m) => m.team_a_score != null && m.team_b_score != null
  );
  check(
    "backup:manual-scores-captured",
    scoredManual.length === 4,
    `expected 4 scored manual matches, got ${scoredManual.length}`
  );

  // Verify admin_recovery_snapshots round-trip write + read
  const [snap] = await must(
    sb
      .from("admin_recovery_snapshots")
      .insert({
        entity_type: "season",
        entity_id: ctx.configs.c3.season.id,
        entity_name: "E2E Cross-Div Backup Check",
        league_id: ctx.league.id,
        summary: { matches: c3Matches.length },
        payload: {
          seasons: [ctx.configs.c3.season],
          season_matches: c3Matches,
        },
        created_by: null,
      })
      .select("id, payload"),
    "insert test snapshot"
  );
  check(
    "backup:snapshot-roundtrip",
    Array.isArray(snap?.payload?.season_matches) &&
      snap.payload.season_matches.some((m) => m.division_id === null),
    "snapshot payload preserved division_id=null cross-div matches"
  );

  return checks;
}

async function waitForServerReady(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Local Next.js server did not become ready at ${url} within ${timeoutMs}ms`);
}

function startNextServer() {
  const nextBin = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [nextBin, "start", "-p", String(PORT), "-H", "127.0.0.1"], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, NODE_ENV: "production" },
  });
  let stderrTail = "";
  child.stderr.on("data", (buf) => {
    stderrTail = (stderrTail + buf.toString()).slice(-2000);
  });
  return { child, getStderr: () => stderrTail };
}

async function runPageAudit(browser, spec, results) {
  const viewports = spec.viewports || [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 390, height: 844 },
  ];

  for (const vp of viewports) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const detach = await attachErrorCollectors(page);
    const label = `${spec.id} [${vp.name}]`;

    try {
      const url = `${BASE_URL}${spec.path}`;
      const res = await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
      const status = res?.status() ?? 0;
      await waitForImagesSettled(page, 4000);
      await page.waitForTimeout(300);

      if (spec.beforeAssert) {
        await spec.beforeAssert(page, vp.name);
        await page.waitForTimeout(250);
      }

      // Eagerly trigger lazy images below the fold so brokenImgs never false-positives on un-scrolled loading="lazy"
      await page.evaluate(() => {
        for (const img of document.querySelectorAll('img[loading="lazy"]')) {
          img.setAttribute("loading", "eager");
        }
      });
      await waitForImagesSettled(page, 4000);

      const layoutInfo = await page.evaluate(() => {
        const doc = document.documentElement;
        const overflow = doc.scrollWidth - doc.clientWidth;
        const scrollHeight = Math.round(doc.scrollHeight);
        const imgs = [...document.querySelectorAll("img")].filter(
          (img) => img.offsetWidth > 0 && img.offsetHeight > 0
        );
        const brokenImgs = imgs
          .filter((img) => !img.complete || img.naturalWidth === 0)
          .map((img) => img.getAttribute("src") || "(no src)");
        return { overflow, scrollHeight, brokenImgs, bodyLen: (document.body.innerText || "").trim().length };
      });

      const rawErrs = detach();
      // Ignore Vercel-only edge analytics scripts when running local `next start`
      const isVercelLocalNoise = (s) =>
        /\/_vercel\/(?:insights|speed-insights)\//i.test(s);
      const server5xx = rawErrs.server5xx.filter((s) => !isVercelLocalNoise(s));
      const hadOnlyVercel500 =
        rawErrs.server5xx.length > 0 && server5xx.length === 0;
      const consoleErrors = rawErrs.consoleErrors.filter(
        (s) =>
          !isVercelLocalNoise(s) &&
          !(hadOnlyVercel500 && /status of 500 \(Request Blocked\)/i.test(s))
      );
      const errs = {
        ...rawErrs,
        server5xx,
        consoleErrors,
      };

      const customFails = [];
      if (spec.assert) {
        await spec.assert(page, vp.name, (cond, msg) => {
          if (!cond) customFails.push(msg);
        });
      }

      if (spec.screenshot && (!spec.screenshotViewport || spec.screenshotViewport === vp.name)) {
        const fileName =
          spec.screenshotViewport || viewports.length === 1
            ? `${spec.screenshot}.png`
            : `${spec.screenshot}-${vp.name}.png`;
        await page.screenshot({
          path: path.join(OUT_DIR, fileName),
          fullPage: Boolean(spec.fullPage),
        });
      }

      const fails = [];
      if (status !== 200) fails.push(`HTTP ${status}`);
      if (errs.pageErrors.length > 0) fails.push(`pageErrors: ${errs.pageErrors.join(" | ")}`);
      if (errs.consoleErrors.length > 0) fails.push(`consoleErrors: ${errs.consoleErrors.join(" | ")}`);
      if (errs.server5xx.length > 0) fails.push(`server5xx: ${errs.server5xx.join(" | ")}`);
      if (errs.failedAssets.length > 0) fails.push(`failedAssets: ${errs.failedAssets.join(" | ")}`);
      if (layoutInfo.overflow > 2) fails.push(`horizontal overflow ${layoutInfo.overflow}px`);
      if (vp.width <= 480 && layoutInfo.scrollHeight > 7500) {
        fails.push(`mobile page too tall (${layoutInfo.scrollHeight}px > 7500px; consider compacting or adding an expand toggle)`);
      }
      if (layoutInfo.brokenImgs.length > 0) fails.push(`brokenImgs: ${layoutInfo.brokenImgs.slice(0, 3).join(", ")}`);
      fails.push(...customFails);

      results.push({
        id: label,
        path: spec.path,
        ok: fails.length === 0,
        fails,
      });
    } catch (e) {
      detach();
      results.push({
        id: label,
        path: spec.path,
        ok: false,
        fails: [String(e?.message || e)],
      });
    } finally {
      await context.close().catch(() => {});
    }
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  if (CLEANUP_ONLY) {
    const res = await cleanupSyntheticData();
    console.log(`CLEANUP OK (removed leagues=${res.cleanedLeagues}, seasons=${res.cleanedSeasons})`);
    return;
  }

  let serverProc = null;
  let browser = null;

  try {
    // 1. Pre-seed orphan cleanup
    await cleanupSyntheticData();

    // 2. Seed 6 synthetic configs
    const ctx = await seedAllConfigs();

    // 3. Programmatic backup/snapshot integrity checks
    const backupChecks = await verifyBackupDataIntegrity(ctx);

    // 4. Ensure fresh production build unless --skip-build
    if (!SKIP_BUILD) {
      const buildRes = spawnSync("npm.cmd", ["run", "build"], {
        cwd: ROOT,
        stdio: "pipe",
        encoding: "utf8",
      });
      if (buildRes.status !== 0) {
        throw new Error(`npm run build failed:\n${(buildRes.stderr || buildRes.stdout).slice(-1500)}`);
      }
    }

    // 5. Clear Next.js fetch-cache so unstable_cache reads freshly seeded synthetic data
    const fetchCacheDir = path.join(ROOT, ".next", "cache", "fetch-cache");
    if (fs.existsSync(fetchCacheDir)) {
      fs.rmSync(fetchCacheDir, { recursive: true, force: true });
    }

    // 6. Start local Next.js server
    const srv = startNextServer();
    serverProc = srv.child;
    await waitForServerReady(`${BASE_URL}/`);

    // 6. Launch headless browser & run all matrix checks
    browser = await launchAuditBrowser(true);
    const results = backupChecks.map((b) => ({
      id: b.name,
      path: "(db)",
      ok: b.ok,
      fails: b.ok ? [] : [b.detail],
    }));

    const c1 = ctx.configs.c1;
    const c2 = ctx.configs.c2;
    const c3 = ctx.configs.c3;
    const c4 = ctx.configs.c4;
    const c5 = ctx.configs.c5;
    const c6 = ctx.configs.c6;

    const specs = [
      // --- CONFIG 1: 6-Team DE + Rematch + Fearless Draft ---
      {
        id: "c1:stats-6de-bracket",
        path: `/stats?season=${c1.season.slug}&tab=teams`,
        screenshot: "01-6de-bracket",
        fullPage: true,
        beforeAssert: async (page) => {
          const poBtn = page.getByRole("tab", { name: /^Playoffs\b/i }).first();
          if (await poBtn.isVisible().catch(() => false)) {
            await poBtn.click();
            await page.waitForTimeout(350);
          }
        },
        assert: async (page, vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(/upper finals/i.test(text), "Missing Upper Finals in 6-DE bracket");
          expect(/lower finals/i.test(text), "Missing Lower Finals in 6-DE bracket");
          expect(/grand finals/i.test(text), "Missing Grand Finals in 6-DE bracket");
          // Verify Apex vs Vortex rematch displays BOTH distinct series scores (2-1 in UB Finals and 3-1 in GF)
          const has21 = /2[\s\S]{0,8}1|1[\s\S]{0,8}2/.test(text);
          const has31 = /3[\s\S]{0,8}1|1[\s\S]{0,8}3/.test(text);
          expect(has21 && has31, "Expected distinct rematch scores (2-1 UB Finals & 3-1 Grand Finals)");
          if (vp === "desktop") {
            const cueCount = await page.locator('[data-testid="horizontal-scroll-cue"]').count();
            expect(cueCount === 1, `Expected 1 unified horizontal-scroll-cue for DE bracket, got ${cueCount}`);
            const rightBtn = page.locator('[data-testid="horizontal-scroll-cue"] button[aria-label="Scroll right for more"]').first();
            await rightBtn.click();
            await page.waitForTimeout(450);
            const scrolledPx = await page.evaluate(() => {
              const el = document.querySelector('[data-testid="horizontal-scroll-cue"]')?.parentElement?.querySelector('.overflow-x-auto');
              return el ? el.scrollLeft : 0;
            });
            expect(scrolledPx > 0, "Expected clicking horizontal scroll cue to scroll the bracket");
            // Scroll back to 0 so the screenshot shows the initial resting state cleanly
            await page.evaluate(() => {
              const el = document.querySelector('[data-testid="horizontal-scroll-cue"]')?.parentElement?.querySelector('.overflow-x-auto');
              if (el) el.scrollLeft = 0;
            });
            await page.waitForTimeout(150);
          }
          expect(/exit archive/i.test(text), "Expected retro Exit Archive button on archived banner");
          expect(await page.locator('a[href*="/stats/runback"]').count() > 0, "Expected Runback link on archived banner when runback_enabled=true & stats exist");
        },
      },
      {
        id: "c1:match-fearless-badge",
        path: `/stats/match/${encodeURIComponent(c1.gfSeriesKey)}?season=${c1.season.slug}`,
        screenshot: "02-fearless-series",
        fullPage: false,
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(/fearless/i.test(text), "Missing subtle Fearless indicator on series page");
          expect(
            (await page.locator('[data-testid^="fearless-locked-"]').count()) === 0,
            "Fearless locked strip should be removed"
          );
        },
      },
      {
        id: "c1:team-scouting-fearless-pool",
        path: `/stats/team/${encodeURIComponent(c1.teams[0].id)}?season=${c1.season.slug}`,
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(/\d+\s+champs?/i.test(text), "Missing per-player unique season champion count pill on team scouting page");
        },
      },
      {
        id: "c1:matchup-fearless-badge",
        path: `/stats/matchup?season=${c1.season.slug}&teamA=${c1.teams[0].id}&teamB=${c1.teams[1].id}`,
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(/fearless/i.test(text), "Missing subtle Fearless indicator on /stats/matchup");
        },
      },

      // --- CONFIG 2: 16-Team Elimination Swiss + Custom 8-SE + Stakes Pills ---
      {
        id: "c2:swiss-pools-and-table",
        path: `/stats?season=${c2.season.slug}&tab=teams`,
        screenshot: "03-swiss-pools",
        fullPage: true,
        assert: async (page, vp, expect) => {
          const panel = page.locator('[data-testid="swiss-standings-panel"]');
          expect(await panel.isVisible().catch(() => false), "Missing swiss-standings-panel");
          const poolsView = page.locator('[data-testid="swiss-pools-view"]');
          expect(await poolsView.isVisible().catch(() => false), "Missing swiss-pools-view");
          const poolText = await poolsView.innerText();
          expect(/qualified/i.test(poolText), "Missing Qualified status in Swiss pools");
          expect(/eliminated/i.test(poolText), "Missing Eliminated status in Swiss pools");
          expect(/(buchholz|\bbh\b)/i.test(poolText) && /[+-]\d+/.test(poolText), "Missing Buchholz score in Swiss pools");

          // Switch to Table view and verify
          const tableBtn = panel.getByRole("tab", { name: /^Table$/i }).first();
          await tableBtn.click();
          await page.waitForTimeout(250);
          const tableView = page.locator('[data-testid="swiss-table-view"]');
          expect(await tableView.isVisible().catch(() => false), "Swiss Table view failed to open");
          if (vp === "desktop") {
            await page.screenshot({
              path: path.join(OUT_DIR, "04-swiss-table-desktop.png"),
              fullPage: true,
            });
          }
          // Switch back to Pools for the main screenshot capture
          await panel.getByRole("tab", { name: /^Pools$/i }).first().click();
          await page.waitForTimeout(200);
        },
      },
      {
        id: "c2:swiss-custom-8se-override",
        path: `/stats?season=${c2.season.slug}&tab=teams`,
        viewports: [{ name: "desktop", width: 1440, height: 900 }],
        screenshot: "11-swiss-custom-8se",
        screenshotViewport: "desktop",
        beforeAssert: async (page) => {
          const poBtn = page.getByRole("tab", { name: /^Playoffs\b/i }).first();
          if (await poBtn.isVisible().catch(() => false)) {
            await poBtn.click();
            await page.waitForTimeout(350);
          }
        },
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(text.includes("T1 Vanguard") && text.includes("G2 Orbit"), "Missing custom #1 vs #6 matchup teams in 8-SE bracket");
          expect(/quarterfinal 1/i.test(text), "Missing Quarterfinal 1 slot");
        },
      },
      {
        id: "c2:schedules-swiss-stakes",
        path: `/schedules?season=${c2.season.slug}`,
        screenshot: "05-swiss-schedules-stakes",
        fullPage: true,
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(/up next — week 1 \(8\)/i.test(text), "Expected 8 matches in Up Next Week 1 spotlight");
          expect(/show all 8 matches/i.test(text), "Expected Show All 8 Matches expand button");
          expect(/show all match history \(28\)/i.test(text), "Expected Show All Match History (28) expand button");
          // Expand Up Next to verify all 3 stakes pills across the 8 matches
          await page.getByRole("button", { name: /show all 8 matches/i }).click();
          await page.waitForTimeout(200);
          const expandedText = await page.locator("body").innerText();
          expect(/qualify/i.test(expandedText), "Missing Qualify stakes pill on Swiss /schedules");
          expect(/elimination/i.test(expandedText), "Missing Elimination stakes pill on Swiss /schedules");
          expect(/decider/i.test(expandedText), "Missing Decider stakes pill on Swiss /schedules");
          expect(/full schedule \(1\)/i.test(expandedText), "Expected Full Schedule to contain only the 1 later-round match (deduplicated from Up Next)");
          // Collapse back so the screenshot captures the clean default collapsed state
          await page.getByRole("button", { name: /show fewer/i }).click();
          await page.waitForTimeout(150);
        },
      },
      {
        id: "c2:home-swiss-focus",
        path: `/?season=${c2.season.slug}`,
        screenshot: "12-home-swiss",
        screenshotViewport: "mobile",
        fullPage: true,
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(/swiss standings/i.test(text), "Homepage missing Swiss Standings label");
          expect(/swiss stage/i.test(text), "Homepage missing Swiss Stage label");
        },
      },
      {
        id: "c2:consensus-16-teams",
        path: `/consensus?season=${c2.season.slug}`,
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(text.includes("T1 Vanguard") && text.includes("GAM Fury"), "Expected all 16 teams to render on /consensus");
        },
      },

      // --- CONFIG 3: Cross-Division Groups + Season-Wide Bracket ---
      {
        id: "c3:crossdiv-bracket-all",
        path: `/stats?season=${c3.season.slug}&div=all&tab=teams`,
        screenshot: "06-crossdiv-bracket",
        screenshotViewport: "desktop",
        fullPage: true,
        beforeAssert: async (page) => {
          const poBtn = page.getByRole("tab", { name: /^Playoffs\b/i }).first();
          if (await poBtn.isVisible().catch(() => false)) {
            await poBtn.click();
            await page.waitForTimeout(350);
          }
        },
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(
            /season playoffs/i.test(text) && /all divisions/i.test(text),
            "Missing 'Season Playoffs — All Divisions' heading for cross-div bracket"
          );
          expect(text.includes("Alpha") && text.includes("Omega"), "Missing cross-div finalists Alpha & Omega");
        },
      },
      {
        id: "c3:crossdiv-schedules-no-tbd",
        path: `/schedules?season=${c3.season.slug}`,
        screenshot: "07-crossdiv-schedules",
        screenshotViewport: "desktop",
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(text.includes("Alpha") && text.includes("Omega"), "Missing cross-div opponent names on /schedules");
          expect(!/\bTBD\b/.test(text), "Cross-division match rendered as TBD on /schedules");
        },
      },
      {
        id: "c3:crossdiv-matchup-both-teams",
        path: `/stats/matchup?season=${c3.season.slug}&teamA=${c3.teamsA[0].id}&teamB=${c3.teamsB[0].id}`,
        screenshot: "08-crossdiv-matchup",
        fullPage: true,
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(text.includes("Alpha") && text.includes("Omega"), "Cross-div matchup missing team names");
          // Both teams' Top laners should appear in the lane matchup cards
          expect(
            text.toLowerCase().includes("c3a_t1_top") && text.toLowerCase().includes("c3b_t1_top"),
            "Cross-div matchup missing roster data for one of the divisions"
          );
        },
      },
      {
        id: "c3:crossdiv-runback",
        path: `/stats/runback?season=${c3.season.slug}`,
        viewports: [{ name: "desktop", width: 1440, height: 900 }],
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(text.includes("Runback") || text.includes("Alpha"), "Cross-div runback did not render");
        },
      },
      {
        id: "c3:home-crossdiv-focus",
        path: `/?season=${c3.season.slug}`,
        viewports: [{ name: "desktop", width: 1440, height: 900 }],
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(/cross-division/i.test(text), "Homepage recent matches missing Cross-Division label");
        },
      },

      // --- CONFIG 4: No Stats + Manual Results + SoloQ Scouting ---
      {
        id: "c4:no-stats-standings-and-bracket",
        path: `/stats?season=${c4.season.slug}`,
        screenshot: "09-no-stats-manual",
        fullPage: true,
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(text.includes("Knights") && text.includes("Rangers"), "Missing manual standings teams");
          // Players and General tabs must not be present when playerStats=false
          const playersTab = page.getByRole("button", { name: /^Players$/i });
          expect((await playersTab.count()) === 0, "Players tab should be hidden when playerStats=false");
          // Team rows must still link to /stats/team/ since scouting=true
          const teamLinks = await page.locator('a[href*="/stats/team/"]').count();
          expect(teamLinks > 0, "Expected /stats/team/ links when scouting=true");
        },
      },
      {
        id: "c4:no-stats-player-soloq-profile",
        path: `/stats/player/${encodeURIComponent(c4.teams[0].roster[0].playerKey)}?season=${c4.season.slug}`,
        screenshot: "10-no-stats-player-soloq",
        fullPage: true,
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(!text.includes("Player Match History"), "Player Match History should be hidden when playerStats=false");
          expect(text.includes("Solo") || text.includes("MASTER") || text.includes("DIAMOND"), "Expected SoloQ data on player profile");
        },
      },
      {
        id: "c4:no-stats-runback-gated",
        path: `/stats/runback?season=${c4.season.slug}`,
        viewports: [{ name: "desktop", width: 1440, height: 900 }],
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(
            /Season Stats|not enabled|doesn't track/i.test(text),
            "Expected Season Stats disabled notice on /stats/runback for No Stats season"
          );
        },
      },
      {
        id: "c4:no-stats-manual-series-boxscore",
        path: `/stats/match/${encodeURIComponent(`manual:${c4.matches[0].id}`)}?season=${c4.season.slug}`,
        viewports: [{ name: "desktop", width: 1440, height: 900 }],
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(
            /box scores|manual|not available/i.test(text),
            "Expected graceful manual-series box-score notice on /stats/match/manual:..."
          );
        },
      },

      // --- CONFIG 5: Standings + Schedules Only (No Scouting, No Stats) ---
      {
        id: "c5:standings-no-scout-stats",
        path: `/stats?season=${c5.season.slug}`,
        screenshot: "13-standings-no-scout",
        screenshotViewport: "mobile",
        fullPage: true,
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(text.includes("North") && text.includes("South"), "Missing manual standings teams in Config 5");
          const teamLinks = await page.locator('a[href*="/stats/team/"]').count();
          expect(teamLinks === 0, "Found /stats/team/ links despite scouting=false & playerStats=false");
          // Archived banner should NOT show Runback, Consensus, or Browse for Standings+Schedules-only season
          expect(await page.locator('a[href*="/stats/runback"]').count() === 0, "Archived banner leaked Runback link on no-stats season");
        },
      },
      {
        id: "c5:standings-no-scout-matchup-gated",
        path: `/stats/matchup?season=${c5.season.slug}`,
        viewports: [{ name: "desktop", width: 1440, height: 900 }],
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(/not enabled|aren't enabled/i.test(text), "Expected disabled notice on /stats/matchup when scouting=false");
        },
      },
      {
        id: "c5:standings-no-scout-schedules",
        path: `/schedules?season=${c5.season.slug}`,
        viewports: [{ name: "desktop", width: 1440, height: 900 }],
        assert: async (page, _vp, expect) => {
          const matchupLinks = await page.locator('a[href*="/stats/matchup"]').count();
          const teamLinks = await page.locator('a[href*="/stats/team/"]').count();
          expect(matchupLinks === 0 && teamLinks === 0, "Expected Matchup & Scout links hidden on /schedules when scouting=false");
        },
      },

      // --- CONFIG 6: Content Only ---
      {
        id: "c6:content-only-stats-gated",
        path: `/stats?season=${c6.season.slug}`,
        viewports: [{ name: "desktop", width: 1440, height: 900 }],
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(/Stats Not Enabled|not enabled/i.test(text), "Expected 'Stats Not Enabled' notice for Content Only season");
        },
      },
      {
        id: "c6:content-only-consensus",
        path: `/consensus?season=${c6.season.slug}`,
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(text.includes("Red") && text.includes("Blue"), "Expected Content Only rankings on /consensus");
          const teamLinks = await page.locator('a[href*="/stats/team/"]').count();
          expect(teamLinks === 0, "Found /stats/team/ links on /consensus for Content Only season");
        },
      },
      {
        id: "c6:home-content-only-focus",
        path: `/?season=${c6.season.slug}`,
        viewports: [{ name: "desktop", width: 1440, height: 900 }],
        assert: async (page, _vp, expect) => {
          const text = await page.locator("body").innerText();
          expect(text.includes("Consensus Power Ranking"), "Expected Consensus Power Ranking on Content Only homepage");
          expect(!text.includes("Season Stats"), "Season Stats panel should not appear for Content Only season");
        },
      },
    ];

    for (const spec of specs) {
      await runPageAudit(browser, spec, results);
    }

    const passed = results.filter((r) => r.ok).length;
    const failed = results.filter((r) => !r.ok);

    fs.writeFileSync(
      path.join(OUT_DIR, "report.json"),
      JSON.stringify({ timestamp: new Date().toISOString(), total: results.length, passed, failedCount: failed.length, results }, null, 2),
      "utf8"
    );

    console.log(`\nFORMAT MATRIX AUDIT: ${failed.length === 0 ? "PASS" : "FAIL"} (${passed}/${results.length} checks passed)`);
    if (failed.length > 0) {
      console.log("\nFAILURES:");
      for (const f of failed) {
        console.log(`  [FAIL] ${f.id} (${f.path})`);
        for (const msg of f.fails) {
          console.log(`         - ${msg}`);
        }
      }
      process.exitCode = 1;
    }
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    if (serverProc && !serverProc.killed) {
      serverProc.kill("SIGTERM");
      // Ensure Windows child tree dies cleanly
      if (process.platform === "win32" && serverProc.pid) {
        spawnSync("taskkill", ["/PID", String(serverProc.pid), "/T", "/F"], { stdio: "ignore" });
      }
    }
    try {
      await cleanupSyntheticData();
      console.log("CLEANUP VERIFIED: 0 synthetic rows remain in Supabase.");
    } catch (cleanErr) {
      console.error("CLEANUP ERROR:", cleanErr);
      process.exitCode = 1;
    }
    if (!KEEP_SCREENSHOTS && fs.existsSync(OUT_DIR)) {
      fs.rmSync(OUT_DIR, { recursive: true, force: true });
    }
  }
}

main().catch((err) => {
  console.error("AUDIT HARNESS FATAL:", err);
  process.exit(1);
});
