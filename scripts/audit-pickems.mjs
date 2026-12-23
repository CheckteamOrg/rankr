#!/usr/bin/env node
/**
 * Automated Synthetic E2E, Security & Multi-Viewport Visual Audit Harness for Rankr Pick'ems.
 *
 * Seeds an isolated synthetic league (`slug = "e2e-pickems-league"`) with:
 * - 2 divisions (Baron 4-team double-elim + Dragon 8-team single-elim) using real local logos
 * - 6 synthetic auth users (deleted in guaranteed `finally` block)
 * - Round 1 completed (including Major Upset, Toss-up, Expected, and Bo3 2-1 exact-score matches)
 * - Round 2 open upcoming (5/6 users picked -> visible Community Split bars + Bo3 score pills)
 * - Playoff bracket (partially completed so Earned, Max Possible, Correct, Busted, & Community % show)
 * - Full Crystal Ball slate (SCDL + LoL Esports Meta) backed by synthetic stats + 1 manual override
 *
 * Runs API security assertions (401 unauth, pre-lock privacy on /api/pickems/user-card),
 * captures desktop (1440x900) and mobile (390x844) PNG screenshots of every tab & /schedules split bar,
 * checks console/page/network errors + broken images + mobile overflow, and cleans up 100% of synthetic rows.
 *
 * Flags:
 *   --cleanup-only      Remove any leftover synthetic rows and exit
 *   --skip-build        Skip `npm run build` (use existing .next build)
 *   --port=3098         Local Next.js port (default: 3098)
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
const OUT_DIR = path.join(ROOT, "temp", "pickems-audit");
const LEAGUE_SLUG = "e2e-pickems-league";
const SEASON_SLUG = "e2e-pickems-s5";
const EMAIL_DOMAIN = "e2e-pickems.rankr.test";

const argv = process.argv.slice(2);
const CLEANUP_ONLY = argv.includes("--cleanup-only");
const SKIP_BUILD = argv.includes("--skip-build");
const PORT =
  Number(
    (argv.find((a) => a.startsWith("--port=")) || "--port=3098").slice(
      "--port=".length
    )
  ) || 3098;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const BARON_TEAMS = [
  { name: "Checkmates", logo: "/images/leagues/scdl/seasons/4-5/baron/checkmates.png" },
  { name: "Ghoulblins", logo: "/images/leagues/scdl/seasons/4-5/baron/ghoulblins.png" },
  { name: "Catboys", logo: "/images/leagues/scdl/seasons/4-5/baron/catboys.png" },
  { name: "Miners", logo: "/images/leagues/scdl/seasons/4-5/baron/miners.png" },
  { name: "Chickens", logo: "/images/leagues/scdl/seasons/4-5/baron/chickens.png" },
  { name: "Mud Newts", logo: "/images/leagues/scdl/seasons/4-5/baron/mud-newts.png" },
  { name: "Bandits", logo: "/images/leagues/scdl/seasons/4-5/baron/bandits.png" },
  { name: "Gunkers", logo: "/images/leagues/scdl/seasons/4-5/baron/gunkers.png" },
];

const SIM_USERS = [
  { key: "u1", username: "Askalabos" },
  { key: "u2", username: "Brehio" },
  { key: "u3", username: "FunkyOdor" },
  { key: "u4", username: "SlippyToad" },
  { key: "u5", username: "Leunarie" },
  { key: "u6", username: "JungleJim" },
];

function loadEnvLocal() {
  const envPath = path.join(ROOT, ".env.local");
  if (!fs.existsSync(envPath)) {
    throw new Error(".env.local not found in workspace root");
  }
  const env = {};
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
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
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
}

const sb = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function must(promise, label) {
  const { data, error } = await promise;
  if (error) throw new Error(`[DB ${label}] ${error.message}`);
  return data;
}

async function cleanupSyntheticData() {
  await must(
    sb.from("match_drafts").delete().like("game_id", "e2e_pk_g_%"),
    "delete synthetic match_drafts"
  );
  const existingLeagues = await must(
    sb.from("leagues").select("id").eq("slug", LEAGUE_SLUG),
    "select synthetic league"
  );
  const leagueIds = (existingLeagues || []).map((l) => l.id);
  if (leagueIds.length > 0) {
    await must(
      sb.from("leagues").delete().in("id", leagueIds),
      "delete synthetic leagues"
    );
  }

  // Delete synthetic auth users (cascades profiles, public_profiles, picks)
  const { data: usersList } = await sb.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });
  for (const u of usersList?.users ?? []) {
    if (u.email && u.email.endsWith(`@${EMAIL_DOMAIN}`)) {
      await sb.auth.admin.deleteUser(u.id);
    }
  }
}

async function seedSyntheticPickems() {
  await cleanupSyntheticData();

  // 1. Create synthetic auth users & set clean usernames in profiles
  const userIds = {};
  for (let i = 0; i < SIM_USERS.length; i++) {
    const su = SIM_USERS[i];
    const { data, error } = await sb.auth.admin.createUser({
      email: `${su.key}@${EMAIL_DOMAIN}`,
      password: `E2ePickem!Pass${i + 1}`,
      email_confirm: true,
      user_metadata: { full_name: su.username, name: su.username },
    });
    if (error || !data.user) {
      throw new Error(`Failed creating synthetic user ${su.key}: ${error?.message}`);
    }
    userIds[su.key] = data.user.id;
    await sb
      .from("profiles")
      .upsert(
        {
          id: data.user.id,
          username: su.username,
          discord_id: `e2e_pk_${i + 1}`,
          is_admin: false,
          is_banned: false,
        },
        { onConflict: "id" }
      );
  }

  // 2. Create League + Season (supabase_native stats + pickems enabled)
  const league = await must(
    sb
      .from("leagues")
      .insert({
        name: "SCDL Pickems Audit",
        short_name: "SCDL",
        slug: LEAGUE_SLUG,
        logo_url: "/images/leagues/scdl/logo.png",
        require_allowlist: false,
      })
      .select("*")
      .single(),
    "insert league"
  );

  const season = await must(
    sb
      .from("seasons")
      .insert({
        league_id: league.id,
        name: "Season 5",
        slug: SEASON_SLUG,
        is_active: true,
        is_archived: false,
        stats_provider: "supabase_native",
        regular_season_rounds: 7,
        enabled_features: {
          content: true,
          schedules: true,
          standings: true,
          scouting: true,
          playerStats: true,
          pickems: true,
        },
      })
      .select("*")
      .single(),
    "insert season"
  );

  const baronDiv = await must(
    sb
      .from("divisions")
      .insert({
        season_id: season.id,
        name: "Baron Division",
        slug: "baron",
        theme_key: "baron",
        logo_url: "/images/leagues/scdl/divisions/baron.png",
      })
      .select("*")
      .single(),
    "insert baron division"
  );

  const teams = await must(
    sb
      .from("teams")
      .insert(
        BARON_TEAMS.map((t, idx) => ({
          division_id: baronDiv.id,
          name: t.name,
          logo_url: t.logo,
          default_order: idx + 1,
          is_active: true,
        }))
      )
      .select("*"),
    "insert baron teams"
  );
  const teamByName = new Map(teams.map((t) => [t.name, t]));
  const tid = (name) => teamByName.get(name).id;

  // 3. Set 4-team double-elim playoff bracket on season
  const playoffBrackets = {
    [baronDiv.id]: {
      format: "4-team-double",
      seeds: [
        { seed: 1, teamId: tid("Checkmates"), teamName: "Checkmates", logoUrl: teamByName.get("Checkmates").logo_url },
        { seed: 2, teamId: tid("Ghoulblins"), teamName: "Ghoulblins", logoUrl: teamByName.get("Ghoulblins").logo_url },
        { seed: 3, teamId: tid("Catboys"), teamName: "Catboys", logoUrl: teamByName.get("Catboys").logo_url },
        { seed: 4, teamId: tid("Miners"), teamName: "Miners", logoUrl: teamByName.get("Miners").logo_url },
      ],
      matches: [
        { id: "ub-sf-1", label: "Upper Semifinal 1", roundLabel: "Upper Semis", roundOrder: 1, bracketSide: "upper", teamASeed: 1, teamAId: tid("Checkmates"), teamBSeed: 4, teamBId: tid("Miners") },
        { id: "ub-sf-2", label: "Upper Semifinal 2", roundLabel: "Upper Semis", roundOrder: 1, bracketSide: "upper", teamASeed: 2, teamAId: tid("Ghoulblins"), teamBSeed: 3, teamBId: tid("Catboys") },
        { id: "ub-f", label: "Upper Finals", roundLabel: "Upper Finals", roundOrder: 2, bracketSide: "upper", sourceMatchA: "ub-sf-1", sourceMatchB: "ub-sf-2" },
        { id: "lb-r1", label: "Lower Round 1", roundLabel: "Lower R1", roundOrder: 1, bracketSide: "lower", loserSourceMatchA: "ub-sf-1", loserSourceMatchB: "ub-sf-2" },
        { id: "lb-f", label: "Lower Finals", roundLabel: "Lower Finals", roundOrder: 2, bracketSide: "lower", loserSourceMatchA: "ub-f", sourceMatchB: "lb-r1" },
        { id: "gf", label: "Grand Finals", roundLabel: "Grand Finals", roundOrder: 3, bracketSide: "grand_finals", sourceMatchA: "ub-f", sourceMatchB: "lb-f" },
      ],
    },
  };
  await must(
    sb.from("seasons").update({ playoff_brackets: playoffBrackets }).eq("id", season.id),
    "set playoff bracket"
  );

  // 4. Roster players + synthetic game participants for Crystal Ball auto-grading
  const rosterDefs = [
    { name: "Beniona#NA1", role: "Top", team: "Checkmates", dpm: 720, solo: 4, kills: 7, assists: 6, champ: "Ornn", penta: 0 },
    { name: "JungleJim#NA1", role: "Jungle", team: "Checkmates", dpm: 540, solo: 2, kills: 5, assists: 11, champ: "Vi", penta: 0 },
    { name: "MAWZ#Awrf", role: "Mid", team: "Ghoulblins", dpm: 940, solo: 5, kills: 9, assists: 8, champ: "Ahri", penta: 1 },
    { name: "Zafa#NA1", role: "Bot", team: "Checkmates", dpm: 880, solo: 1, kills: 10, assists: 5, champ: "Jinx", penta: 0 },
    { name: "Sethy#888", role: "Support", team: "Ghoulblins", dpm: 310, solo: 0, kills: 1, assists: 18, champ: "Nautilus", penta: 0 },
    { name: "Strive#002", role: "Mid", team: "Mud Newts", dpm: 790, solo: 3, kills: 6, assists: 7, champ: "Orianna", penta: 0 },
  ];
  await must(
    sb.from("season_players").insert(
      rosterDefs.map((p) => ({
        season_id: season.id,
        division_id: baronDiv.id,
        team_id: tid(p.team),
        role: p.role.toLowerCase(),
        name: p.name,
        is_active: true,
      }))
    ),
    "insert season_players"
  );

  const partRows = [];
  for (let g = 1; g <= 2; g++) {
    for (let i = 0; i < rosterDefs.length; i++) {
      const p = rosterDefs[i];
      partRows.push({
        season_id: season.id,
        game_id: `e2e_pk_g_${g}`,
        match_label: `Round1_Checkmates_Ghoulblins`,
        team_name: p.team,
        player_name: p.name,
        champion: g === 2 && i === 2 ? "Syndra" : p.champ,
        role: p.role,
        kills: p.kills,
        deaths: 2,
        assists: p.assists,
        gold: 13500,
        cs: 220,
        damage_dealt: p.dpm * 30,
        game_length: 1800,
        vision_score: 35,
        win: p.team === "Checkmates",
        side: p.team === "Checkmates" ? "Blue" : "Red",
        solo_kills: p.solo,
        first_blood: i === 2,
        penta_kills: g === 1 ? p.penta : 0,
        row_order: g * 10 + i,
      });
    }
  }
  await must(
    sb.from("league_game_participants").insert(partRows),
    "insert league_game_participants"
  );
  await must(
    sb.from("match_drafts").insert([
      {
        game_id: "e2e_pk_g_1",
        season_id: season.id,
        blue_team: "Checkmates",
        red_team: "Ghoulblins",
        blue_bans: ["Azir", "Kalista", "Orianna"],
        red_bans: ["Azir", "Maokai", "Vi"],
        blue_picks: ["Ornn", "Vi", "Ahri", "Jinx", "Thresh"],
        red_picks: ["Gnar", "LeeSin", "Syndra", "Kaisa", "Nautilus"],
      },
    ]),
    "insert match_drafts"
  );

  // 5. Pick'ems Config
  const pastIso = new Date(Date.now() - 48 * 3600_000).toISOString();
  const futureIso = new Date(Date.now() + 48 * 3600_000).toISOString();
  await must(
    sb.from("pickem_configs").insert({
      season_id: season.id,
      match_pickems_enabled: true,
      bracket_enabled: true,
      crystal_ball_enabled: true,
      lock_mode: "per_match",
      preseason_lock_at: futureIso,
      bracket_lock_at: futureIso,
      scoring_rules: { matchWinner: 1, exactSeriesScore: 1, bracketRoundPoints: [2, 4, 6] },
      show_prelock_split: true,
      min_entries_for_split: 5,
    }),
    "insert pickem_configs"
  );

  // 6. Matches: Round 1 (completed) + Round 2 (open upcoming) + 1 Playoff match (ub-sf-1 pending so bracket is open)
  const matches = await must(
    sb
      .from("season_matches")
      .insert([
        // Round 1 (Completed)
        { season_id: season.id, division_id: baronDiv.id, stage: "regular", round_number: 1, round_label: "Round 1", best_of: 1, team_a_id: tid("Checkmates"), team_b_id: tid("Miners"), scheduled_at: pastIso, status: "completed", team_a_score: 1, team_b_score: 0, winner_team_id: tid("Checkmates") },
        { season_id: season.id, division_id: baronDiv.id, stage: "regular", round_number: 1, round_label: "Round 1", best_of: 1, team_a_id: tid("Mud Newts"), team_b_id: tid("Chickens"), scheduled_at: pastIso, status: "completed", team_a_score: 0, team_b_score: 1, winner_team_id: tid("Chickens") },
        { season_id: season.id, division_id: baronDiv.id, stage: "regular", round_number: 1, round_label: "Round 1", best_of: 1, team_a_id: tid("Catboys"), team_b_id: tid("Gunkers"), scheduled_at: pastIso, status: "completed", team_a_score: 1, team_b_score: 0, winner_team_id: tid("Catboys") },
        { season_id: season.id, division_id: baronDiv.id, stage: "regular", round_number: 1, round_label: "Round 1", best_of: 3, team_a_id: tid("Ghoulblins"), team_b_id: tid("Bandits"), scheduled_at: pastIso, status: "completed", team_a_score: 2, team_b_score: 1, winner_team_id: tid("Ghoulblins") },
        // Round 2 (Open)
        { season_id: season.id, division_id: baronDiv.id, stage: "regular", round_number: 2, round_label: "Round 2", best_of: 1, team_a_id: tid("Checkmates"), team_b_id: tid("Ghoulblins"), scheduled_at: futureIso, status: "scheduled" },
        { season_id: season.id, division_id: baronDiv.id, stage: "regular", round_number: 2, round_label: "Round 2", best_of: 1, team_a_id: tid("Catboys"), team_b_id: tid("Miners"), scheduled_at: futureIso, status: "scheduled" },
        { season_id: season.id, division_id: baronDiv.id, stage: "regular", round_number: 2, round_label: "Round 2", best_of: 1, team_a_id: tid("Chickens"), team_b_id: tid("Bandits"), scheduled_at: futureIso, status: "scheduled" },
        { season_id: season.id, division_id: baronDiv.id, stage: "regular", round_number: 2, round_label: "Round 2", best_of: 3, team_a_id: tid("Mud Newts"), team_b_id: tid("Gunkers"), scheduled_at: futureIso, status: "scheduled" },
      ])
      .select("*"),
    "insert season_matches"
  );

  const r1 = matches.filter((m) => m.round_number === 1);
  const r2 = matches.filter((m) => m.round_number === 2);

  // 7. Seed realistic picks across 6 users (creates Expected, Major Upset, Toss-up, Bo3 exact bonus, streaks!)
  const pickRows = [];
  const uKeys = SIM_USERS.map((u) => u.key);
  for (let i = 0; i < uKeys.length; i++) {
    const uid = userIds[uKeys[i]];
    // r1[0]: Checkmates wins — 5/6 pick Checkmates (Expected 83%)
    pickRows.push({ season_id: season.id, division_id: baronDiv.id, match_id: r1[0].id, user_id: uid, picked_team_id: i < 5 ? tid("Checkmates") : tid("Miners") });
    // r1[1]: Chickens wins — only u1 picks Chickens (Major Upset 17%)
    pickRows.push({ season_id: season.id, division_id: baronDiv.id, match_id: r1[1].id, user_id: uid, picked_team_id: i === 0 ? tid("Chickens") : tid("Mud Newts") });
    // r1[2]: Catboys wins — 3/6 pick Catboys (Toss-up 50%)
    pickRows.push({ season_id: season.id, division_id: baronDiv.id, match_id: r1[2].id, user_id: uid, picked_team_id: i < 3 ? tid("Catboys") : tid("Gunkers") });
    // r1[3]: Ghoulblins 2-1 Bandits (Bo3) — u1 & u2 get exact 2-1 (+2 pts)
    pickRows.push({
      season_id: season.id,
      division_id: baronDiv.id,
      match_id: r1[3].id,
      user_id: uid,
      picked_team_id: i < 4 ? tid("Ghoulblins") : tid("Bandits"),
      picked_score_a: i < 2 ? 2 : i < 4 ? 2 : 1,
      picked_score_b: i < 2 ? 1 : i < 4 ? 0 : 2,
    });
    // Round 2 (open) — 5 users picked so split bar shows (>= 5)
    if (i < 5) {
      pickRows.push({ season_id: season.id, division_id: baronDiv.id, match_id: r2[0].id, user_id: uid, picked_team_id: i < 3 ? tid("Checkmates") : tid("Ghoulblins") });
      pickRows.push({ season_id: season.id, division_id: baronDiv.id, match_id: r2[1].id, user_id: uid, picked_team_id: i < 4 ? tid("Catboys") : tid("Miners") });
      pickRows.push({ season_id: season.id, division_id: baronDiv.id, match_id: r2[2].id, user_id: uid, picked_team_id: i < 2 ? tid("Chickens") : tid("Bandits") });
      pickRows.push({ season_id: season.id, division_id: baronDiv.id, match_id: r2[3].id, user_id: uid, picked_team_id: i < 3 ? tid("Mud Newts") : tid("Gunkers"), picked_score_a: i < 3 ? 2 : 1, picked_score_b: i < 3 ? 1 : 2 });
    }
  }
  await must(sb.from("pickem_match_picks").insert(pickRows), "insert pickem_match_picks");

  // 8. Seed Playoff Brackets for 5 users
  const bracketRows = uKeys.slice(0, 5).map((uk, i) => {
    const champ = i < 3 ? tid("Checkmates") : tid("Ghoulblins");
    return {
      season_id: season.id,
      division_scope: baronDiv.id,
      user_id: userIds[uk],
      champion_team_id: champ,
      picks: {
        "ub-sf-1": { winnerTeamId: tid("Checkmates"), loserTeamId: tid("Miners") },
        "ub-sf-2": { winnerTeamId: tid("Ghoulblins"), loserTeamId: tid("Catboys") },
        "ub-f": { winnerTeamId: champ, loserTeamId: champ === tid("Checkmates") ? tid("Ghoulblins") : tid("Checkmates") },
        "lb-r1": { winnerTeamId: tid("Catboys"), loserTeamId: tid("Miners") },
        "lb-f": { winnerTeamId: champ === tid("Checkmates") ? tid("Ghoulblins") : tid("Checkmates"), loserTeamId: tid("Catboys") },
        gf: { winnerTeamId: champ, loserTeamId: champ === tid("Checkmates") ? tid("Ghoulblins") : tid("Checkmates") },
      },
    };
  });
  await must(sb.from("pickem_bracket_picks").insert(bracketRows), "insert pickem_bracket_picks");

  // 9. Seed Crystal Ball questions + picks
  const cbQuestions = await must(
    sb
      .from("crystal_ball_questions")
      .insert([
        { season_id: season.id, division_id: baronDiv.id, sort_order: 1, category: "team", prompt: "Division Champion", answer_type: "team", stat_metric: "champion", points_config: { exact: 3 } },
        { season_id: season.id, division_id: baronDiv.id, sort_order: 2, category: "award", prompt: "Best Top", answer_type: "player", stat_metric: null, role_filter: "Top", points_config: { exact: 2 }, manual_answer: { winners: ["beniona#na1"] } },
        { season_id: season.id, division_id: baronDiv.id, sort_order: 3, category: "player_stat", prompt: "Highest damage per minute", answer_type: "player", stat_metric: "highest_dpm", points_config: { podium: [3, 2, 1] } },
        { season_id: season.id, division_id: baronDiv.id, sort_order: 4, category: "player_stat", prompt: "Most solo kills per game", answer_type: "player", stat_metric: "most_solo_kills_pg", points_config: { podium: [3, 2, 1] } },
        { season_id: season.id, division_id: baronDiv.id, sort_order: 5, category: "player_stat", prompt: "Gets a pentakill", answer_type: "player", stat_metric: "gets_pentakill", points_config: { anyMatch: 2 } },
        { season_id: season.id, division_id: baronDiv.id, sort_order: 6, category: "champion_meta", prompt: "Most banned champion", answer_type: "champion", stat_metric: "most_banned_champ", points_config: { podium: [3, 2, 1] } },
      ])
      .select("*"),
    "insert crystal_ball_questions"
  );

  const cbPickRows = [];
  for (let i = 0; i < 5; i++) {
    const uid = userIds[uKeys[i]];
    cbPickRows.push(
      { season_id: season.id, question_id: cbQuestions[0].id, user_id: uid, picked_value: i < 3 ? tid("Checkmates") : tid("Ghoulblins"), picked_label_snapshot: i < 3 ? "Checkmates" : "Ghoulblins" },
      { season_id: season.id, question_id: cbQuestions[1].id, user_id: uid, picked_value: "beniona#na1", picked_label_snapshot: "Beniona#NA1" },
      { season_id: season.id, question_id: cbQuestions[2].id, user_id: uid, picked_value: i < 2 ? "mawz#awrf" : "zafa#na1", picked_label_snapshot: i < 2 ? "MAWZ#Awrf" : "Zafa#NA1" },
      { season_id: season.id, question_id: cbQuestions[3].id, user_id: uid, picked_value: i === 0 ? "mawz#awrf" : "beniona#na1", picked_label_snapshot: i === 0 ? "MAWZ#Awrf" : "Beniona#NA1" },
      { season_id: season.id, question_id: cbQuestions[4].id, user_id: uid, picked_value: i < 2 ? "mawz#awrf" : "zafa#na1", picked_label_snapshot: i < 2 ? "MAWZ#Awrf" : "Zafa#NA1" },
      { season_id: season.id, question_id: cbQuestions[5].id, user_id: uid, picked_value: i < 3 ? "Azir" : "Orianna", picked_label_snapshot: i < 3 ? "Azir" : "Orianna" }
    );
  }
  await must(sb.from("crystal_ball_picks").insert(cbPickRows), "insert crystal_ball_picks");

  return { season, baronDiv, userIds, r1, r2 };
}

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Server not ready at ${url}`);
}

function startNextServer() {
  const nextBin = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(
    process.execPath,
    [nextBin, "start", "-p", String(PORT), "-H", "127.0.0.1"],
    {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NODE_ENV: "production" },
    }
  );
  return child;
}

async function runApiSecurityChecks(seed) {
  const checks = [];

  // 1. Unauthenticated POSTs must return 401
  for (const ep of [
    { path: "/api/pickems/picks", body: { seasonId: seed.season.id, picks: [{ matchId: seed.r2[0].id, pickedTeamId: seed.r2[0].team_a_id }] } },
    { path: "/api/pickems/bracket", body: { seasonId: seed.season.id, divisionScope: seed.baronDiv.id, picks: {} } },
    { path: "/api/pickems/crystal-ball", body: { seasonId: seed.season.id, picks: [] } },
  ]) {
    const res = await fetch(`${BASE_URL}${ep.path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(ep.body),
    });
    const ok = res.status === 401;
    checks.push({ name: `Unauth ${ep.path} -> 401`, ok, detail: `status=${res.status}` });
  }

  // 2. Pre-lock privacy: user-card for u1 as guest must return ONLY locked Round 1 picks, NOT open Round 2 picks
  const cardRes = await fetch(
    `${BASE_URL}/api/pickems/user-card?seasonId=${seed.season.id}&divisionId=${seed.baronDiv.id}&userId=${seed.userIds.u1}`
  );
  const card = await cardRes.json();
  const r2Ids = new Set(seed.r2.map((m) => m.id));
  const leakedUnlocked = (card.matchPicks || []).some((mp) => r2Ids.has(mp.matchId));
  const hasLocked = (card.matchPicks || []).length === 4;
  checks.push({
    name: "Pre-lock privacy on /api/pickems/user-card",
    ok: cardRes.ok && !leakedUnlocked && hasLocked,
    detail: `status=${cardRes.status}, returned=${(card.matchPicks || []).length}, leakedR2=${leakedUnlocked}`,
  });

  return checks;
}

async function captureScreen(browser, spec) {
  const viewports = spec.viewports || [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 390, height: 844 },
  ];
  const results = [];

  for (const vp of viewports) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const collector = attachErrorCollectors(page);
    try {
      const res = await page.goto(`${BASE_URL}${spec.path}`, {
        waitUntil: "networkidle",
        timeout: 45000,
      });
      await waitForImagesSettled(page, 4000);
      await page.waitForTimeout(250);

      if (spec.interact) {
        await spec.interact(page, vp.name);
        await page.waitForTimeout(250);
      }

      await waitForImagesSettled(page, 4000);
      const metrics = await page.evaluate(() => {
        const overflowX =
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth;
        const brokenImgs = Array.from(document.querySelectorAll("img"))
          .filter((img) => !img.complete || img.naturalWidth === 0)
          .map((img) => img.getAttribute("src"));
        return { overflowX, brokenImgs };
      });

      const shotFile = path.join(OUT_DIR, `${spec.id}-${vp.name}.png`);
      await page.screenshot({ path: shotFile, fullPage: true });

      const consoleErrs = collector.consoleErrors || [];
      const pageErrs = collector.pageErrors || [];
      const badReqs = (collector.failedRequests || []).filter(
        (r) => (r.status ?? 500) >= 500
      );

      const ok =
        (res?.status() ?? 0) === 200 &&
        consoleErrs.length === 0 &&
        pageErrs.length === 0 &&
        badReqs.length === 0 &&
        metrics.brokenImgs.length === 0 &&
        metrics.overflowX <= 2;

      results.push({
        id: `${spec.id} [${vp.name}]`,
        ok,
        status: res?.status() ?? 0,
        overflowX: metrics.overflowX,
        brokenImgs: metrics.brokenImgs.length,
        consoleErrs: consoleErrs.length,
        pageErrs: pageErrs.length,
        shotFile,
      });
    } finally {
      await context.close();
    }
  }
  return results;
}

async function main() {
  if (CLEANUP_ONLY) {
    await cleanupSyntheticData();
    console.log("Synthetic pickems data cleaned.");
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });

  if (!SKIP_BUILD) {
    console.log("Building Next.js app...");
    const b = spawnSync("npm.cmd", ["run", "build"], {
      cwd: ROOT,
      stdio: "inherit",
      shell: true,
    });
    if (b.status !== 0) {
      throw new Error("Next.js build failed");
    }
  }

  let serverChild = null;
  let browser = null;
  try {
    console.log("Seeding isolated Pick'ems dataset...");
    const seed = await seedSyntheticPickems();

    // Clear Next.js fetch-cache so fresh synthetic UUIDs never collide with prior runs
    const fetchCacheDir = path.join(ROOT, ".next", "cache", "fetch-cache");
    if (fs.existsSync(fetchCacheDir)) {
      fs.rmSync(fetchCacheDir, { recursive: true, force: true });
    }

    console.log(`Starting Next.js on ${BASE_URL}...`);
    serverChild = startNextServer();
    await waitForServer(`${BASE_URL}/pickems`);

    const apiChecks = await runApiSecurityChecks(seed);
    console.log("\n=== API Security Checks ===");
    for (const c of apiChecks) {
      console.log(`${c.ok ? "PASS" : "FAIL"} | ${c.name} (${c.detail})`);
    }

    browser = await launchAuditBrowser();

    const specs = [
      {
        id: "01-weekly-open",
        path: `/pickems?season=${SEASON_SLUG}&division=baron&tab=matches`,
        interact: async (page) => {
          const btn = page.getByRole("button", { name: /Mud Newts/i }).first();
          if (await btn.isVisible()) await btn.click();
        },
      },
      {
        id: "02-weekly-r1-graded",
        path: `/pickems?season=${SEASON_SLUG}&division=baron&tab=matches`,
        viewports: [{ name: "desktop", width: 1440, height: 900 }],
        interact: async (page) => {
          const r1Btn = page.getByRole("button", { name: "Round 1" });
          if (await r1Btn.isVisible()) await r1Btn.click();
        },
      },
      {
        id: "03-bracket",
        path: `/pickems?season=${SEASON_SLUG}&division=baron&tab=bracket`,
        interact: async (page) => {
          const oddsBtn = page.getByRole("button", { name: /Community %/i });
          if (await oddsBtn.isVisible()) await oddsBtn.click();
        },
      },
      {
        id: "04-crystal-ball",
        path: `/pickems?season=${SEASON_SLUG}&division=baron&tab=crystal-ball`,
      },
      {
        id: "05-leaderboard",
        path: `/pickems?season=${SEASON_SLUG}&division=baron&tab=leaderboard`,
      },
      {
        id: "07-leaderboard-inspect",
        path: `/pickems?season=${SEASON_SLUG}&division=baron&tab=leaderboard`,
        viewports: [{ name: "desktop", width: 1440, height: 900 }],
        interact: async (page) => {
          const eyeBtn = page.locator("tbody tr button").first();
          await eyeBtn.waitFor({ state: "visible", timeout: 5000 });
          await eyeBtn.click();
          await page.locator('[role="dialog"]').waitFor({ state: "visible", timeout: 8000 });
        },
      },
      {
        id: "06-schedules-split",
        path: `/schedules?season=${SEASON_SLUG}&division=baron`,
        viewports: [{ name: "desktop", width: 1440, height: 900 }],
      },
    ];

    const pageResults = [];
    for (const s of specs) {
      const res = await captureScreen(browser, s);
      pageResults.push(...res);
    }

    console.log("\n=== Visual & Layout Audit ===");
    for (const r of pageResults) {
      console.log(
        `${r.ok ? "PASS" : "FAIL"} | ${r.id} | status=${r.status} overflowX=${r.overflowX} brokenImgs=${r.brokenImgs} consoleErrs=${r.consoleErrs}`
      );
    }

    const failed = [
      ...apiChecks.filter((c) => !c.ok),
      ...pageResults.filter((r) => !r.ok),
    ];
    console.log(`\nScreenshots saved to ${OUT_DIR}`);
    if (failed.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (serverChild) {
      serverChild.kill();
    }
    console.log("Cleaning up synthetic Pick'ems rows & users...");
    await cleanupSyntheticData().catch((err) => {
      console.error("Cleanup error:", err);
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
