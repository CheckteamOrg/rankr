#!/usr/bin/env node
/**
 * Idempotent Admin-Sandbox Multi-Season Simulator for Rankr (under SCDL).
 *
 * Creates 4 hidden Draft/Sandbox seasons (`is_active: false, is_archived: false`)
 * under the real SCDL league reusing authentic SCDL 4.5 team logos, team names,
 * and player rosters — completely invisible to normal visitors, accessible only
 * to Site Admins on `/pickems`, `/admin/stats`, `/schedules?season=...`, and `/admin`.
 *
 * Simulated Seasons:
 *   1. `sim-rr-double-live`   — 2 Divs (Baron+Dragon), 7-Rd Round Robin Bo1 (R1–R4 done, R5–R7 open),
 *                               4-Team Double Elim bracket (open), full Crystal Ball (open)
 *   2. `sim-swiss-playoffs`   — 1 Div (Baron), Swiss 3W/3L Fearless Draft (complete),
 *                               8-Team Single Elim playoffs (QFs done, Semis+Finals open), Crystal Ball (locked, live projected)
 *   3. `sim-bo3-completed`    — 2 Divs (4+4), Bo3 regular season + Cross-Division 6-Team Double Elim Bo5
 *                               (100% completed + Crystal Ball finalized)
 *   4. `sim-preseason-open`   — 1 Div (Dragon), Preseason All-In lock mode (Day 0 — all 7 rounds + CB open)
 *
 * Flags:
 *   --cleanup   Remove all `sim-*` seasons, their drafts, and `@sim.leaguerankr.test` users
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const ROOT = process.cwd();
const CLEANUP_ONLY = process.argv.includes("--cleanup");
const SIM_SLUGS = [
  "sim-rr-double-live",
  "sim-swiss-playoffs",
  "sim-bo3-completed",
  "sim-preseason-open",
];
const SIM_GAME_PREFIX = "sim_s5_";
const SIM_EMAIL_DOMAIN = "sim.leaguerankr.test";

const SIM_USERS = [
  { key: "u1", username: "Sim_Askalabos" },
  { key: "u2", username: "Sim_Brehio" },
  { key: "u3", username: "Sim_FunkyOdor" },
  { key: "u4", username: "Sim_Slippy" },
  { key: "u5", username: "Sim_Leunarie" },
  { key: "u6", username: "Sim_JungleJim" },
  { key: "u7", username: "Sim_Sideclick" },
  { key: "u8", username: "Sim_Beniona" },
];

const CHAMPS_BY_ROLE = {
  top: ["Ornn", "KSante", "Ambessa", "Renekton", "Aatrox", "Gnar", "Jax", "Sion", "Gwen", "Camille", "Rumble", "Mordekaiser"],
  jungle: ["Vi", "LeeSin", "JarvanIV", "Viego", "Sejuani", "Maokai", "XinZhao", "Poppy", "Khazix", "Pantheon", "Wukong", "Nocturne"],
  mid: ["Ahri", "Orianna", "Syndra", "Azir", "Viktor", "Taliyah", "Sylas", "Hwei", "Veigar", "LeBlanc", "Corki", "Akali"],
  bot: ["Jinx", "Kaisa", "Xayah", "Caitlyn", "Ezreal", "Ashe", "Lucian", "Sivir", "Zeri", "Varus", "Aphelios", "MissFortune"],
  support: ["Thresh", "Nautilus", "Braum", "Rakan", "Leona", "Rell", "Lulu", "Milio", "Seraphine", "Nami", "Alistar", "Bard"],
};
const ALL_BANS = [
  "Azir", "Kalista", "Orianna", "Vi", "KSante", "Maokai", "Rumble", "Ahri",
  "Sejuani", "Lucian", "Ashe", "Syndra", "Renekton", "Nautilus", "Jinx", "Viego",
];

// Deterministic PRNG so stats are realistic, varied, and reproducible
function makeRng(seedNum) {
  let s = seedNum >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function loadEnvLocal() {
  const envPath = path.join(ROOT, ".env.local");
  if (!fs.existsSync(envPath)) throw new Error(".env.local not found");
  const env = {};
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim();
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    env[k] = v;
  }
  return env;
}

const envLocal = loadEnvLocal();
const sb = createClient(
  envLocal.NEXT_PUBLIC_SUPABASE_URL,
  envLocal.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

async function must(promise, label) {
  const { data, error } = await promise;
  if (error) throw new Error(`[DB ${label}] ${error.message}`);
  return data;
}

async function cleanupAllSimData() {
  await must(
    sb.from("match_drafts").delete().like("game_id", `${SIM_GAME_PREFIX}%`),
    "delete sim match_drafts"
  );
  const existing = await must(
    sb.from("seasons").select("id").in("slug", SIM_SLUGS),
    "find existing sim seasons"
  );
  if (existing.length > 0) {
    await must(
      sb.from("seasons").delete().in("id", existing.map((s) => s.id)),
      "delete existing sim seasons"
    );
  }
  const { data: usersList } = await sb.auth.admin.listUsers({ page: 1, perPage: 200 });
  for (const u of usersList?.users ?? []) {
    if (u.email && u.email.endsWith(`@${SIM_EMAIL_DOMAIN}`)) {
      await sb.auth.admin.deleteUser(u.id);
    }
  }
}

async function loadScdlSourceData() {
  const league = await must(
    sb.from("leagues").select("*").eq("slug", "scdl").single(),
    "load scdl league"
  );
  const s45 = await must(
    sb
      .from("seasons")
      .select("id")
      .eq("league_id", league.id)
      .eq("slug", "season-4-5")
      .single(),
    "load scdl 4.5 season"
  );
  const divs = await must(
    sb.from("divisions").select("*").eq("season_id", s45.id).order("name"),
    "load scdl 4.5 divisions"
  );
  const baronDiv = divs.find((d) => d.slug === "baron") ?? divs[0];
  const dragonDiv = divs.find((d) => d.slug === "dragon") ?? divs[1] ?? divs[0];

  const teams = await must(
    sb
      .from("teams")
      .select("*")
      .in("division_id", [baronDiv.id, dragonDiv.id])
      .eq("is_active", true)
      .order("default_order"),
    "load scdl 4.5 teams"
  );

  const normalizeTeam = (t) => {
    const rawRoster = Array.isArray(t.roster) ? t.roster : [];
    const roles = ["top", "jungle", "mid", "bot", "support"];
    const roster = roles.map((role, idx) => {
      const hit = rawRoster.find(
        (r) => String(r.role || "").toLowerCase() === role
      ) ?? rawRoster[idx];
      return {
        name: hit?.name || `${t.name}_${role}#NA1`,
        role,
        is_captain: Boolean(hit?.is_captain),
      };
    });
    return { name: t.name, logo_url: t.logo_url, roster };
  };

  return {
    league,
    baronTemplate: {
      name: baronDiv.name,
      slug: "baron",
      logo_url: baronDiv.logo_url,
      theme_key: baronDiv.theme_key || "baron",
      teams: teams.filter((t) => t.division_id === baronDiv.id).map(normalizeTeam),
    },
    dragonTemplate: {
      name: dragonDiv.name,
      slug: "dragon",
      logo_url: dragonDiv.logo_url,
      theme_key: dragonDiv.theme_key || "dragon",
      teams: teams.filter((t) => t.division_id === dragonDiv.id).map(normalizeTeam),
    },
  };
}

async function createSimUsers() {
  const userIds = {};
  for (let i = 0; i < SIM_USERS.length; i++) {
    const su = SIM_USERS[i];
    const { data, error } = await sb.auth.admin.createUser({
      email: `${su.key}@${SIM_EMAIL_DOMAIN}`,
      password: `SimPass!2026#${i + 1}`,
      email_confirm: true,
      user_metadata: { full_name: su.username, name: su.username },
    });
    if (error || !data.user) {
      throw new Error(`Failed creating ${su.username}: ${error?.message}`);
    }
    userIds[su.key] = data.user.id;
    await must(
      sb.from("profiles").upsert(
        {
          id: data.user.id,
          username: su.username,
          discord_id: `sim_pk_${i + 1}`,
          is_admin: false,
          is_banned: false,
        },
        { onConflict: "id" }
      ),
      `upsert profile ${su.username}`
    );
  }
  return userIds;
}

/** Standard Berger circle algorithm for N-team single round robin (N even). */
function generateRoundRobinPairings(teamList) {
  const n = teamList.length;
  const arr = [...teamList];
  const rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i];
      const b = arr[n - 1 - i];
      pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    const last = arr.pop();
    arr.splice(1, 0, last);
  }
  return rounds;
}

/** Generates full 10-player stats + 10-ban/10-pick draft for one simulated LoL game. */
function simulateGame({
  seasonId,
  gameId,
  matchLabel,
  blueTeam,
  redTeam,
  blueWins,
  rng,
  usedChamps,
  rowOrderBase,
  givePentakill,
}) {
  const durationSec = Math.round(1560 + rng() * 900); // 26–41 min
  const mins = durationSec / 60;
  const winKills = Math.round(16 + rng() * 14);
  const loseKills = Math.round(6 + rng() * 11);
  const blueKillsTotal = blueWins ? winKills : loseKills;
  const redKillsTotal = blueWins ? loseKills : winKills;

  // Pick 10 unique bans
  const bans = [];
  const banPool = [...ALL_BANS];
  while (bans.length < 10 && banPool.length > 0) {
    const idx = Math.floor(rng() * banPool.length);
    const c = banPool.splice(idx, 1)[0];
    if (!bans.includes(c)) bans.push(c);
  }
  const blueBans = bans.slice(0, 5);
  const redBans = bans.slice(5, 10);

  const pickedInGame = new Set(bans);
  const pickChampFor = (role) => {
    const pool = CHAMPS_BY_ROLE[role] || CHAMPS_BY_ROLE.mid;
    const avail = pool.filter((c) => !pickedInGame.has(c) && !usedChamps?.has(c));
    const fallback = pool.filter((c) => !pickedInGame.has(c));
    const list = avail.length > 0 ? avail : fallback.length > 0 ? fallback : pool;
    const chosen = list[Math.floor(rng() * list.length)];
    pickedInGame.add(chosen);
    usedChamps?.add(chosen);
    return chosen;
  };

  const roleShare = {
    top: { k: 0.19, d: 0.21, a: 0.16, csm: 7.7, dpm: 620, vis: 0.9 },
    jungle: { k: 0.18, d: 0.20, a: 0.24, csm: 6.1, dpm: 480, vis: 1.3 },
    mid: { k: 0.26, d: 0.18, a: 0.19, csm: 8.3, dpm: 740, vis: 1.0 },
    bot: { k: 0.30, d: 0.18, a: 0.16, csm: 8.7, dpm: 790, vis: 0.9 },
    support: { k: 0.07, d: 0.23, a: 0.25, csm: 1.2, dpm: 250, vis: 2.6 },
  };

  const fbSide = rng() < (blueWins ? 0.62 : 0.38) ? "Blue" : "Red";
  const fbRoleIdx = Math.floor(rng() * 5);

  const buildSide = (team, side, isWin, teamKills, oppKills, orderOffset) => {
    const champs = [];
    const rows = team.roster.map((p, idx) => {
      const role = p.role;
      const champ = pickChampFor(role);
      champs.push(champ);
      const s = roleShare[role] || roleShare.mid;
      const starBoost = (team.powerBias || 0) * 0.06 + (p.starFactor || 0);
      const kills = Math.max(0, Math.round(teamKills * s.k * (0.75 + rng() * 0.55 + starBoost)));
      const deaths = Math.max(0, Math.round(oppKills * s.d * (0.7 + rng() * 0.6)));
      const assists = Math.max(0, Math.round(teamKills * (0.45 + s.a) * (0.75 + rng() * 0.45)));
      const cs = Math.max(18, Math.round(mins * s.csm * (0.88 + rng() * 0.22)));
      const gpm = (isWin ? 430 : 355) * (role === "support" ? 0.68 : 1.05) * (0.9 + rng() * 0.2);
      const gold = Math.round(mins * gpm);
      const dmg = Math.round(mins * s.dpm * (isWin ? 1.12 : 0.92) * (0.82 + rng() * 0.38 + starBoost));
      const vis = Math.round(mins * s.vis * (0.85 + rng() * 0.35));
      const soloKills = role === "support" ? 0 : rng() < 0.38 + starBoost ? Math.ceil(rng() * 2) : 0;
      const penta = givePentakill && isWin && (role === "bot" || role === "mid") && idx === (role === "bot" ? 3 : 2) ? 1 : 0;
      const gd15 = Math.round(((isWin ? 450 : -450) + (rng() - 0.5) * 1400) * (role === "support" ? 0.4 : 1));
      const dragons = isWin ? (idx === 1 ? Math.round(2 + rng() * 2) : 0) : (idx === 1 ? Math.round(rng() * 2) : 0);
      const barons = isWin ? (idx === 1 ? Math.round(1 + rng()) : 0) : 0;

      return {
        season_id: seasonId,
        game_id: gameId,
        match_label: matchLabel,
        team_name: team.name,
        player_name: p.name,
        champion: champ,
        role: role.charAt(0).toUpperCase() + role.slice(1),
        side,
        win: isWin,
        game_length: durationSec,
        kills,
        deaths,
        assists,
        gold,
        cs,
        damage_dealt: dmg,
        vision_score: vis,
        double_kills: kills >= 5 ? 1 : 0,
        triple_kills: kills >= 8 && rng() < 0.35 ? 1 : 0,
        quadra_kills: penta ? 1 : 0,
        penta_kills: penta,
        solo_kills: soloKills,
        first_blood: side === fbSide && idx === fbRoleIdx,
        team_kills: teamKills,
        damage_taken: Math.round(dmg * (role === "top" || role === "jungle" ? 1.35 : 0.85)),
        damage_mitigated: Math.round(dmg * (role === "top" || role === "support" ? 1.25 : 0.55)),
        cc_score: Math.round(mins * (role === "support" || role === "jungle" ? 1.4 : 0.65)),
        wards_placed: Math.round(vis * 0.55),
        wards_destroyed: Math.round(vis * 0.22),
        control_wards_bought: Math.round(1 + rng() * (role === "support" ? 8 : 3)),
        damage_to_objectives: Math.round(mins * (role === "jungle" || role === "bot" ? 420 : 180)),
        damage_to_turrets: Math.round(mins * (role === "bot" || role === "top" ? 210 : 110)),
        dragons,
        barons,
        largest_killing_spree: Math.min(kills, Math.max(1, Math.round(kills * 0.6))),
        gold_diff_15: gd15,
        turret_plates: Math.max(0, Math.round((isWin ? 1.8 : 0.7) + rng() * 1.6)),
        objectives_stolen: idx === 1 && rng() < 0.08 ? 1 : 0,
        row_order: rowOrderBase + orderOffset + idx,
      };
    });
    return { rows, champs };
  };

  const blue = buildSide(blueTeam, "Blue", blueWins, blueKillsTotal, redKillsTotal, 0);
  const red = buildSide(redTeam, "Red", !blueWins, redKillsTotal, blueKillsTotal, 5);

  const draft = {
    game_id: gameId,
    season_id: seasonId,
    blue_team: blueTeam.name,
    red_team: redTeam.name,
    blue_bans: blueBans,
    red_bans: redBans,
    blue_picks: blue.champs,
    red_picks: red.champs,
  };

  return { participantRows: [...blue.rows, ...red.rows], draft };
}

/** Inserts division, teams, and season_players and returns enriched team objects. */
async function createDivisionWithTeams(seasonId, template, teamSubsetCount, rng) {
  const div = await must(
    sb
      .from("divisions")
      .insert({
        season_id: seasonId,
        name: template.name,
        slug: template.slug,
        logo_url: template.logo_url,
        theme_key: template.theme_key,
      })
      .select("*")
      .single(),
    `insert division ${template.slug}`
  );

  const chosenTeams = template.teams.slice(0, teamSubsetCount);
  const insertedTeams = await must(
    sb
      .from("teams")
      .insert(
        chosenTeams.map((t, idx) => ({
          division_id: div.id,
          name: t.name,
          logo_url: t.logo_url,
          roster: t.roster,
          default_order: idx + 1,
          is_active: true,
        }))
      )
      .select("*"),
    `insert teams for ${template.slug}`
  );

  const playerRows = [];
  const enrichedTeams = insertedTeams.map((row, idx) => {
    const src = chosenTeams[idx];
    const powerBias = 1.6 - (idx / Math.max(1, chosenTeams.length - 1)) * 2.2;
    const roster = src.roster.map((p, pIdx) => {
      playerRows.push({
        season_id: seasonId,
        division_id: div.id,
        team_id: row.id,
        role: p.role,
        name: p.name,
        is_captain: p.is_captain,
        is_active: true,
      });
      return {
        ...p,
        starFactor: pIdx === 2 || pIdx === 3 ? (rng() - 0.3) * 0.25 : (rng() - 0.5) * 0.15,
      };
    });
    return {
      id: row.id,
      division_id: div.id,
      name: row.name,
      logo_url: row.logo_url,
      roster,
      powerBias,
      wins: 0,
      losses: 0,
    };
  });

  await must(sb.from("season_players").insert(playerRows), `insert players ${template.slug}`);
  return { div, teams: enrichedTeams };
}

/** Inserts match + simulates games if completed, returning match row & game rows. */
async function simulateSeries({
  seasonId,
  divisionId,
  stage,
  roundNumber,
  roundLabel,
  bestOf,
  teamA,
  teamB,
  scheduledAt,
  completed,
  bracketSlotId = null,
  fearless = false,
  rng,
  gameCounterRef,
  matchLabelPrefix,
  allowPentakill = false,
}) {
  let scoreA = null;
  let scoreB = null;
  let winnerId = null;
  const participantRows = [];
  const draftRows = [];

  if (completed) {
    const winsNeeded = Math.floor(bestOf / 2) + 1;
    let wA = 0;
    let wB = 0;
    const usedChamps = fearless ? new Set() : null;
    const probA = 1 / (1 + Math.exp(-(teamA.powerBias - teamB.powerBias) * 0.55));
    const matchLabel = `${matchLabelPrefix}_${teamA.name}_${teamB.name}`;

    while (wA < winsNeeded && wB < winsNeeded) {
      const aWinsGame = rng() < probA;
      if (aWinsGame) wA += 1;
      else wB += 1;
      const gIdx = ++gameCounterRef.count;
      const gameId = `${SIM_GAME_PREFIX}${seasonId.slice(0, 8)}_${gIdx}`;
      const blueIsA = (wA + wB) % 2 === 1;
      const res = simulateGame({
        seasonId,
        gameId,
        matchLabel,
        blueTeam: blueIsA ? teamA : teamB,
        redTeam: blueIsA ? teamB : teamA,
        blueWins: blueIsA ? aWinsGame : !aWinsGame,
        rng,
        usedChamps,
        rowOrderBase: gIdx * 10,
        givePentakill: allowPentakill && gIdx % 7 === 0,
      });
      participantRows.push(...res.participantRows);
      draftRows.push(res.draft);
    }
    scoreA = wA;
    scoreB = wB;
    winnerId = wA > wB ? teamA.id : teamB.id;
    if (stage === "regular") {
      if (wA > wB) {
        teamA.wins += 1;
        teamB.losses += 1;
      } else {
        teamB.wins += 1;
        teamA.losses += 1;
      }
    }
  }

  const matchRow = await must(
    sb
      .from("season_matches")
      .insert({
        season_id: seasonId,
        division_id: divisionId,
        stage,
        round_number: roundNumber,
        round_label: roundLabel,
        best_of: bestOf,
        team_a_id: teamA.id,
        team_b_id: teamB.id,
        game1_blue_team_id: teamA.id,
        scheduled_at: scheduledAt,
        status: completed ? "completed" : "scheduled",
        bracket_slot_id: bracketSlotId,
        team_a_score: scoreA,
        team_b_score: scoreB,
        winner_team_id: winnerId,
      })
      .select("*")
      .single(),
    `insert match ${roundLabel}`
  );

  return { matchRow, participantRows, draftRows, winnerTeam: winnerId === teamA.id ? teamA : winnerId === teamB.id ? teamB : null };
}

/** Seeds realistic community match picks for 8 simulated users (including intentional upsets & exact scores). */
async function seedCommunityMatchPicks(seasonId, matches, userIds, rng, pickOpenCount = 6) {
  const uKeys = Object.keys(userIds);
  const rows = [];
  for (let mIdx = 0; mIdx < matches.length; mIdx++) {
    const m = matches[mIdx];
    const isCompleted = m.status === "completed";
    const participants = isCompleted ? uKeys : uKeys.slice(0, pickOpenCount);
    // Make every 5th completed match an upset by biasing community toward the loser
    const forceUpset = isCompleted && mIdx % 5 === 1;
    for (let uIdx = 0; uIdx < participants.length; uIdx++) {
      const uid = userIds[participants[uIdx]];
      const skill = 0.78 - uIdx * 0.06; // u1 is sharpest, u8 is most chaotic
      let pickTeamId;
      if (isCompleted && m.winner_team_id) {
        const loserId = m.winner_team_id === m.team_a_id ? m.team_b_id : m.team_a_id;
        if (forceUpset) {
          pickTeamId = uIdx <= 1 ? m.winner_team_id : loserId;
        } else {
          pickTeamId = rng() < skill ? m.winner_team_id : loserId;
        }
      } else {
        pickTeamId = rng() < 0.58 ? m.team_a_id : m.team_b_id;
      }

      let scoreA = null;
      let scoreB = null;
      if (m.best_of > 1) {
        const winsNeeded = Math.floor(m.best_of / 2) + 1;
        const pickedIsA = pickTeamId === m.team_a_id;
        const loserScore =
          isCompleted && pickTeamId === m.winner_team_id && uIdx < 3
            ? Math.min(m.team_a_score ?? 0, m.team_b_score ?? 0)
            : Math.floor(rng() * winsNeeded);
        scoreA = pickedIsA ? winsNeeded : loserScore;
        scoreB = pickedIsA ? loserScore : winsNeeded;
      }

      rows.push({
        season_id: seasonId,
        division_id: m.division_id,
        match_id: m.id,
        user_id: uid,
        picked_team_id: pickTeamId,
        picked_score_a: scoreA,
        picked_score_b: scoreB,
      });
    }
  }
  if (rows.length > 0) {
    await must(sb.from("pickem_match_picks").insert(rows), "insert pickem_match_picks");
  }
}

/** Seeds SCDL + LoL Esports Crystal Ball questions + community picks for a division. */
async function seedCrystalBallSlate({
  seasonId,
  divisionId,
  teams,
  userIds,
  rng,
  includeStandings = true,
  includeAwardsOverrides = false,
  pickUserCount = 6,
}) {
  const ordinals = ["1st", "2nd", "3rd", "4th"];
  const qDefs = [];
  let sort = 1;

  if (includeStandings) {
    for (let i = 0; i < Math.min(4, teams.length); i++) {
      qDefs.push({
        season_id: seasonId,
        division_id: divisionId,
        sort_order: sort++,
        category: "standings",
        prompt: `Finishes ${ordinals[i]}`,
        answer_type: "standings_rank",
        stat_metric: `final_rank_${i + 1}`,
        role_filter: null,
        points_config: { exact: 1 },
      });
    }
  }

  qDefs.push(
    { season_id: seasonId, division_id: divisionId, sort_order: sort++, category: "team", prompt: "Division Champion", answer_type: "team", stat_metric: "champion", role_filter: null, points_config: { exact: 3 } },
    { season_id: seasonId, division_id: divisionId, sort_order: sort++, category: "award", prompt: "Best Top", answer_type: "player", stat_metric: null, role_filter: "Top", points_config: { exact: 2 }, manual_answer: includeAwardsOverrides ? { winners: [teams[0].roster[0].name.toLowerCase()] } : null },
    { season_id: seasonId, division_id: divisionId, sort_order: sort++, category: "award", prompt: "Best Mid", answer_type: "player", stat_metric: null, role_filter: "Mid", points_config: { exact: 2 }, manual_answer: includeAwardsOverrides ? { winners: [teams[1].roster[2].name.toLowerCase()] } : null },
    { season_id: seasonId, division_id: divisionId, sort_order: sort++, category: "player_stat", prompt: "Highest damage per minute", answer_type: "player", stat_metric: "highest_dpm", role_filter: null, points_config: { podium: [3, 2, 1] } },
    { season_id: seasonId, division_id: divisionId, sort_order: sort++, category: "player_stat", prompt: "Most solo kills per game", answer_type: "player", stat_metric: "most_solo_kills_pg", role_filter: null, points_config: { podium: [3, 2, 1] } },
    { season_id: seasonId, division_id: divisionId, sort_order: sort++, category: "player_stat", prompt: "Most kills per game", answer_type: "player", stat_metric: "most_kills_pg", role_filter: null, points_config: { podium: [3, 2, 1] } },
    { season_id: seasonId, division_id: divisionId, sort_order: sort++, category: "player_stat", prompt: "Most assists per game", answer_type: "player", stat_metric: "most_assists_pg", role_filter: null, points_config: { podium: [3, 2, 1] } },
    { season_id: seasonId, division_id: divisionId, sort_order: sort++, category: "player_stat", prompt: "Most unique champions", answer_type: "player", stat_metric: "most_unique_champs", role_filter: null, points_config: { podium: [3, 2, 1] } },
    { season_id: seasonId, division_id: divisionId, sort_order: sort++, category: "player_stat", prompt: "Gets a pentakill", answer_type: "player", stat_metric: "gets_pentakill", role_filter: null, points_config: { anyMatch: 2 } },
    { season_id: seasonId, division_id: divisionId, sort_order: sort++, category: "champion_meta", prompt: "Most picked champion", answer_type: "champion", stat_metric: "most_picked_champ", role_filter: null, points_config: { podium: [3, 2, 1] } },
    { season_id: seasonId, division_id: divisionId, sort_order: sort++, category: "champion_meta", prompt: "Most banned champion", answer_type: "champion", stat_metric: "most_banned_champ", role_filter: null, points_config: { podium: [3, 2, 1] } }
  );

  const insertedQs = await must(
    sb.from("crystal_ball_questions").insert(qDefs).select("*"),
    "insert crystal_ball_questions"
  );

  const allPlayers = teams.flatMap((t) => t.roster);
  const pickRows = [];
  const uKeys = Object.keys(userIds).slice(0, pickUserCount);
  for (const q of insertedQs) {
    for (let i = 0; i < uKeys.length; i++) {
      const uid = userIds[uKeys[i]];
      let val = "";
      let label = "";
      if (q.answer_type === "team" || q.answer_type === "standings_rank") {
        const t = teams[Math.min(teams.length - 1, Math.floor(rng() * Math.min(4, teams.length)))];
        val = t.id;
        label = t.name;
      } else if (q.answer_type === "champion") {
        const c = ALL_BANS[Math.floor(rng() * 6)];
        val = c;
        label = c;
      } else {
        const rolePool = q.role_filter
          ? allPlayers.filter((p) => p.role === q.role_filter.toLowerCase())
          : allPlayers;
        const p = rolePool[Math.floor(rng() * Math.min(6, rolePool.length))];
        val = p.name.toLowerCase();
        label = p.name;
      }
      pickRows.push({
        season_id: seasonId,
        question_id: q.id,
        user_id: uid,
        picked_value: val,
        picked_label_snapshot: label,
      });
    }
  }
  await must(sb.from("crystal_ball_picks").insert(pickRows), "insert crystal_ball_picks");
}

function build4TeamDoubleBracket(seeds4) {
  const s = (n) => seeds4[n - 1];
  return {
    format: "4-team-double",
    seeds: seeds4.map((t, i) => ({ seed: i + 1, teamId: t.id, teamName: t.name, logoUrl: t.logo_url })),
    matches: [
      { id: "ub-sf-1", label: "Upper Semifinal 1", roundLabel: "Upper Semis", roundOrder: 1, bracketSide: "upper", teamASeed: 1, teamAId: s(1).id, teamBSeed: 4, teamBId: s(4).id },
      { id: "ub-sf-2", label: "Upper Semifinal 2", roundLabel: "Upper Semis", roundOrder: 1, bracketSide: "upper", teamASeed: 2, teamAId: s(2).id, teamBSeed: 3, teamBId: s(3).id },
      { id: "ub-f", label: "Upper Finals", roundLabel: "Upper Finals", roundOrder: 2, bracketSide: "upper", sourceMatchA: "ub-sf-1", sourceMatchB: "ub-sf-2" },
      { id: "lb-r1", label: "Lower Round 1", roundLabel: "Lower R1", roundOrder: 1, bracketSide: "lower", loserSourceMatchA: "ub-sf-1", loserSourceMatchB: "ub-sf-2" },
      { id: "lb-f", label: "Lower Finals", roundLabel: "Lower Finals", roundOrder: 2, bracketSide: "lower", loserSourceMatchA: "ub-f", sourceMatchB: "lb-r1" },
      { id: "gf", label: "Grand Finals", roundLabel: "Grand Finals", roundOrder: 3, bracketSide: "grand_finals", sourceMatchA: "ub-f", sourceMatchB: "lb-f" },
    ],
  };
}

function build8TeamSingleBracket(seeds8) {
  const s = (n) => seeds8[n - 1];
  return {
    format: "8-team",
    seeds: seeds8.map((t, i) => ({ seed: i + 1, teamId: t.id, teamName: t.name, logoUrl: t.logo_url })),
    matches: [
      { id: "qf-1", label: "Quarterfinal 1", roundLabel: "Quarterfinals", roundOrder: 1, teamASeed: 1, teamAId: s(1).id, teamBSeed: 8, teamBId: s(8).id },
      { id: "qf-2", label: "Quarterfinal 2", roundLabel: "Quarterfinals", roundOrder: 1, teamASeed: 4, teamAId: s(4).id, teamBSeed: 5, teamBId: s(5).id },
      { id: "qf-3", label: "Quarterfinal 3", roundLabel: "Quarterfinals", roundOrder: 1, teamASeed: 2, teamAId: s(2).id, teamBSeed: 7, teamBId: s(7).id },
      { id: "qf-4", label: "Quarterfinal 4", roundLabel: "Quarterfinals", roundOrder: 1, teamASeed: 3, teamAId: s(3).id, teamBSeed: 6, teamBId: s(6).id },
      { id: "sf-1", label: "Semifinal 1", roundLabel: "Semifinals", roundOrder: 2, sourceMatchA: "qf-1", sourceMatchB: "qf-2" },
      { id: "sf-2", label: "Semifinal 2", roundLabel: "Semifinals", roundOrder: 2, sourceMatchA: "qf-3", sourceMatchB: "qf-4" },
      { id: "gf", label: "Grand Finals", roundLabel: "Grand Finals", roundOrder: 3, bracketSide: "grand_finals", sourceMatchA: "sf-1", sourceMatchB: "sf-2" },
    ],
  };
}

function build6TeamDoubleBracket(seeds6) {
  const s = (n) => seeds6[n - 1];
  return {
    format: "6-team-double",
    seeds: seeds6.map((t, i) => ({ seed: i + 1, teamId: t.id, teamName: t.name, logoUrl: t.logo_url })),
    matches: [
      { id: "ub-qf-1", label: "Upper Round 1A", roundLabel: "Upper R1", roundOrder: 1, bracketSide: "upper", teamASeed: 4, teamAId: s(4).id, teamBSeed: 5, teamBId: s(5).id },
      { id: "ub-qf-2", label: "Upper Round 1B", roundLabel: "Upper R1", roundOrder: 1, bracketSide: "upper", teamASeed: 3, teamAId: s(3).id, teamBSeed: 6, teamBId: s(6).id },
      { id: "ub-sf-1", label: "Upper Semifinal 1", roundLabel: "Upper Semis", roundOrder: 2, bracketSide: "upper", teamASeed: 1, teamAId: s(1).id, sourceMatchB: "ub-qf-1" },
      { id: "ub-sf-2", label: "Upper Semifinal 2", roundLabel: "Upper Semis", roundOrder: 2, bracketSide: "upper", teamASeed: 2, teamAId: s(2).id, sourceMatchB: "ub-qf-2" },
      { id: "ub-f", label: "Upper Finals", roundLabel: "Upper Finals", roundOrder: 3, bracketSide: "upper", sourceMatchA: "ub-sf-1", sourceMatchB: "ub-sf-2" },
      { id: "lb-r1-1", label: "Lower R1A", roundLabel: "Lower R1", roundOrder: 1, bracketSide: "lower", loserSourceMatchA: "ub-sf-2", loserSourceMatchB: "ub-qf-1" },
      { id: "lb-r1-2", label: "Lower R1B", roundLabel: "Lower R1", roundOrder: 1, bracketSide: "lower", loserSourceMatchA: "ub-sf-1", loserSourceMatchB: "ub-qf-2" },
      { id: "lb-sf", label: "Lower Semifinal", roundLabel: "Lower Semis", roundOrder: 2, bracketSide: "lower", sourceMatchA: "lb-r1-1", sourceMatchB: "lb-r1-2" },
      { id: "lb-f", label: "Lower Finals", roundLabel: "Lower Finals", roundOrder: 3, bracketSide: "lower", loserSourceMatchA: "ub-f", sourceMatchB: "lb-sf" },
      { id: "gf", label: "Grand Finals", roundLabel: "Grand Finals", roundOrder: 4, bracketSide: "grand_finals", sourceMatchA: "ub-f", sourceMatchB: "lb-f" },
    ],
  };
}

function build4TeamSingleBracket(seeds4) {
  const s = (n) => seeds4[n - 1];
  return {
    format: "4-team",
    seeds: seeds4.map((t, i) => ({ seed: i + 1, teamId: t.id, teamName: t.name, logoUrl: t.logo_url })),
    matches: [
      { id: "sf-1", label: "Semifinal 1", roundLabel: "Semifinals", roundOrder: 1, teamASeed: 1, teamAId: s(1).id, teamBSeed: 4, teamBId: s(4).id },
      { id: "sf-2", label: "Semifinal 2", roundLabel: "Semifinals", roundOrder: 1, teamASeed: 2, teamAId: s(2).id, teamBSeed: 3, teamBId: s(3).id },
      { id: "gf", label: "Grand Finals", roundLabel: "Grand Finals", roundOrder: 2, bracketSide: "grand_finals", sourceMatchA: "sf-1", sourceMatchB: "sf-2" },
    ],
  };
}

async function flushBatches(partRows, draftRows) {
  for (let i = 0; i < partRows.length; i += 250) {
    await must(
      sb.from("league_game_participants").insert(partRows.slice(i, i + 250)),
      `insert league_game_participants batch ${i}`
    );
  }
  for (let i = 0; i < draftRows.length; i += 100) {
    await must(
      sb.from("match_drafts").insert(draftRows.slice(i, i + 100)),
      `insert match_drafts batch ${i}`
    );
  }
}

async function main() {
  console.log("Cleaning any prior simulation seasons...");
  await cleanupAllSimData();
  if (CLEANUP_ONLY) {
    console.log("Cleanup complete.");
    return;
  }

  const scdl = await loadScdlSourceData();
  const userIds = await createSimUsers();
  const now = Date.now();
  const dayMs = 24 * 3600_000;
  const gameCounterRef = { count: 0 };

  // =========================================================================
  // SIM 1: Classic 2-Division Round Robin Bo1 + 4-Team Double Elim (LIVE MID-SEASON)
  // =========================================================================
  {
    const rng = makeRng(101);
    console.log("Seeding Sim 1: Classic RR + 4-Team Double Elim (Live Mid-Season)...");
    const season = await must(
      sb
        .from("seasons")
        .insert({
          league_id: scdl.league.id,
          name: "Sim 1 · Classic RR (Live Mid-Season)",
          slug: "sim-rr-double-live",
          is_active: false,
          is_archived: false,
          stats_provider: "supabase_native",
          regular_season_format: "round_robin",
          regular_season_rounds: 7,
          enabled_features: {
            content: false,
            schedules: true,
            standings: true,
            scouting: true,
            playerStats: true,
            pickems: true,
          },
        })
        .select("*")
        .single(),
      "insert sim1"
    );

    const baron = await createDivisionWithTeams(season.id, scdl.baronTemplate, 8, rng);
    const dragon = await createDivisionWithTeams(season.id, scdl.dragonTemplate, 8, rng);

    const partRows = [];
    const draftRows = [];
    const allMatches = [];
    const brackets = {};

    for (const bundle of [baron, dragon]) {
      const rrRounds = generateRoundRobinPairings(bundle.teams);
      for (let rIdx = 0; rIdx < rrRounds.length; rIdx++) {
        const roundNum = rIdx + 1;
        const completed = roundNum <= 4;
        const schedIso = new Date(
          completed ? now - (5 - roundNum) * 4 * dayMs : now + (roundNum - 4) * 5 * dayMs
        ).toISOString();
        for (const [tA, tB] of rrRounds[rIdx]) {
          const res = await simulateSeries({
            seasonId: season.id,
            divisionId: bundle.div.id,
            stage: "regular",
            roundNumber: roundNum,
            roundLabel: `Round ${roundNum}`,
            bestOf: roundNum === 7 ? 3 : 1, // R7 finale Bo3 so you can test Bo3 score pills live!
            teamA: tA,
            teamB: tB,
            scheduledAt: schedIso,
            completed,
            rng,
            gameCounterRef,
            matchLabelPrefix: `Round${roundNum}`,
            allowPentakill: true,
          });
          allMatches.push(res.matchRow);
          partRows.push(...res.participantRows);
          draftRows.push(...res.draftRows);
        }
      }

      const sortedSeeds = [...bundle.teams].sort((a, b) => b.wins - a.wins).slice(0, 4);
      brackets[bundle.div.id] = build4TeamDoubleBracket(sortedSeeds);

      // Seed 6 community brackets for this division
      const uKeys = Object.keys(userIds).slice(0, 6);
      const bRows = uKeys.map((uk, idx) => {
        const champ = idx < 3 ? sortedSeeds[0] : idx < 5 ? sortedSeeds[1] : sortedSeeds[2];
        const runner = champ.id === sortedSeeds[0].id ? sortedSeeds[1] : sortedSeeds[0];
        return {
          season_id: season.id,
          division_scope: bundle.div.id,
          user_id: userIds[uk],
          champion_team_id: champ.id,
          picks: {
            "ub-sf-1": { winnerTeamId: sortedSeeds[0].id, loserTeamId: sortedSeeds[3].id },
            "ub-sf-2": { winnerTeamId: sortedSeeds[1].id, loserTeamId: sortedSeeds[2].id },
            "ub-f": { winnerTeamId: champ.id, loserTeamId: runner.id },
            "lb-r1": { winnerTeamId: sortedSeeds[2].id, loserTeamId: sortedSeeds[3].id },
            "lb-f": { winnerTeamId: runner.id, loserTeamId: sortedSeeds[2].id },
            gf: { winnerTeamId: champ.id, loserTeamId: runner.id },
          },
        };
      });
      await must(sb.from("pickem_bracket_picks").insert(bRows), "sim1 brackets");

      await seedCrystalBallSlate({
        seasonId: season.id,
        divisionId: bundle.div.id,
        teams: bundle.teams,
        userIds,
        rng,
        includeStandings: true,
        includeAwardsOverrides: false,
        pickUserCount: 6,
      });
    }

    await must(
      sb.from("seasons").update({ playoff_brackets: brackets }).eq("id", season.id),
      "sim1 playoff_brackets"
    );
    await must(
      sb.from("pickem_configs").insert({
        season_id: season.id,
        match_pickems_enabled: true,
        bracket_enabled: true,
        crystal_ball_enabled: true,
        lock_mode: "per_match",
        preseason_lock_at: new Date(now + 21 * dayMs).toISOString(),
        bracket_lock_at: new Date(now + 21 * dayMs).toISOString(),
        scoring_rules: { matchWinner: 1, exactSeriesScore: 1, bracketRoundPoints: [2, 4, 6] },
        show_prelock_split: true,
        min_entries_for_split: 5,
      }),
      "sim1 config"
    );

    await flushBatches(partRows, draftRows);
    await seedCommunityMatchPicks(season.id, allMatches, userIds, rng, 6);
    console.log(`  -> Sim 1 done (${allMatches.length} matches, ${partRows.length} stat rows)`);
  }

  // =========================================================================
  // SIM 2: Swiss Fearless Bo1/Bo3 + 8-Team Single Elim (PLAYOFFS UNDERWAY)
  // =========================================================================
  {
    const rng = makeRng(202);
    console.log("Seeding Sim 2: Swiss Fearless + 8-Team Single Elim (Playoffs Live)...");
    const season = await must(
      sb
        .from("seasons")
        .insert({
          league_id: scdl.league.id,
          name: "Sim 2 · Swiss Fearless (Playoffs Live)",
          slug: "sim-swiss-playoffs",
          is_active: false,
          is_archived: false,
          stats_provider: "supabase_native",
          regular_season_format: "swiss",
          regular_season_rounds: 5,
          fearless_draft: true,
          swiss_config: {
            winsToQualify: 3,
            lossesToEliminate: 3,
            totalRounds: 5,
            tiebreaker: "buchholz",
            elimPromoBestOf: 3,
          },
          enabled_features: {
            content: false,
            schedules: true,
            standings: true,
            scouting: true,
            playerStats: true,
            pickems: true,
          },
        })
        .select("*")
        .single(),
      "insert sim2"
    );

    const baron = await createDivisionWithTeams(season.id, scdl.baronTemplate, 8, rng);
    const partRows = [];
    const draftRows = [];
    const allMatches = [];

    // Simulate 5-round Swiss (all active teams with <3W and <3L paired by record)
    const playedPairs = new Set();
    for (let r = 1; r <= 5; r++) {
      const alive = baron.teams
        .filter((t) => t.wins < 3 && t.losses < 3)
        .sort((a, b) => b.wins - a.wins || a.losses - b.losses);
      const paired = new Set();
      const schedIso = new Date(now - (10 - r) * 2 * dayMs).toISOString();
      for (let i = 0; i < alive.length; i++) {
        const a = alive[i];
        if (paired.has(a.id)) continue;
        let opp = alive.find(
          (b) =>
            b.id !== a.id &&
            !paired.has(b.id) &&
            !playedPairs.has([a.id, b.id].sort().join(":"))
        );
        if (!opp) opp = alive.find((b) => b.id !== a.id && !paired.has(b.id));
        if (!opp) continue;
        paired.add(a.id);
        paired.add(opp.id);
        playedPairs.add([a.id, opp.id].sort().join(":"));

        const isDecider = a.wins === 2 || a.losses === 2 || opp.wins === 2 || opp.losses === 2;
        const res = await simulateSeries({
          seasonId: season.id,
          divisionId: baron.div.id,
          stage: "regular",
          roundNumber: r,
          roundLabel: `Round ${r}`,
          bestOf: isDecider ? 3 : 1,
          teamA: a,
          teamB: opp,
          scheduledAt: schedIso,
          completed: true,
          fearless: true,
          rng,
          gameCounterRef,
          matchLabelPrefix: `Round${r}`,
          allowPentakill: true,
        });
        allMatches.push(res.matchRow);
        partRows.push(...res.participantRows);
        draftRows.push(...res.draftRows);
      }
    }

    // 8-Team Single Elim: QFs COMPLETED, Semis OPEN, Finals TBD
    const seeds8 = [...baron.teams].sort((a, b) => b.wins - a.wins || a.losses - b.losses);
    const bracket8 = build8TeamSingleBracket(seeds8);
    const qfPairs = [
      { slot: "qf-1", a: seeds8[0], b: seeds8[7] },
      { slot: "qf-2", a: seeds8[3], b: seeds8[4] },
      { slot: "qf-3", a: seeds8[1], b: seeds8[6] },
      { slot: "qf-4", a: seeds8[2], b: seeds8[5] },
    ];
    const qfWinners = {};
    for (const qf of qfPairs) {
      const res = await simulateSeries({
        seasonId: season.id,
        divisionId: baron.div.id,
        stage: "playoffs",
        roundNumber: 1,
        roundLabel: "Quarterfinals",
        bestOf: 3,
        teamA: qf.a,
        teamB: qf.b,
        scheduledAt: new Date(now - 2 * dayMs).toISOString(),
        completed: true,
        bracketSlotId: qf.slot,
        fearless: true,
        rng,
        gameCounterRef,
        matchLabelPrefix: "Quarterfinals",
      });
      allMatches.push(res.matchRow);
      partRows.push(...res.participantRows);
      draftRows.push(...res.draftRows);
      qfWinners[qf.slot] = res.winnerTeam;
    }

    // Open Semifinals
    for (const [idx, pair] of [
      { slot: "sf-1", a: qfWinners["qf-1"], b: qfWinners["qf-2"] },
      { slot: "sf-2", a: qfWinners["qf-3"], b: qfWinners["qf-4"] },
    ].entries()) {
      const res = await simulateSeries({
        seasonId: season.id,
        divisionId: baron.div.id,
        stage: "playoffs",
        roundNumber: 2,
        roundLabel: "Semifinals",
        bestOf: 5,
        teamA: pair.a,
        teamB: pair.b,
        scheduledAt: new Date(now + (idx + 3) * dayMs).toISOString(),
        completed: false,
        bracketSlotId: pair.slot,
        fearless: true,
        rng,
        gameCounterRef,
        matchLabelPrefix: "Semifinals",
      });
      allMatches.push(res.matchRow);
    }

    await must(
      sb.from("seasons").update({ playoff_brackets: { [baron.div.id]: bracket8 } }).eq("id", season.id),
      "sim2 playoff_brackets"
    );
    await must(
      sb.from("pickem_configs").insert({
        season_id: season.id,
        match_pickems_enabled: true,
        bracket_enabled: true,
        crystal_ball_enabled: true,
        lock_mode: "per_match",
        preseason_lock_at: new Date(now - 14 * dayMs).toISOString(),
        bracket_lock_at: new Date(now - 3 * dayMs).toISOString(),
        scoring_rules: { matchWinner: 1, exactSeriesScore: 1, bracketRoundPoints: [2, 4, 8] },
        show_prelock_split: true,
        min_entries_for_split: 5,
      }),
      "sim2 config"
    );

    // Seed 8 community brackets (mix of alive & busted)
    const uKeys = Object.keys(userIds);
    const bRows = uKeys.map((uk, i) => {
      const pQf1 = i < 5 ? seeds8[0] : seeds8[7];
      const pQf2 = i < 4 ? seeds8[3] : seeds8[4];
      const pQf3 = i < 6 ? seeds8[1] : seeds8[6];
      const pQf4 = i < 5 ? seeds8[2] : seeds8[5];
      const pSf1 = i % 2 === 0 ? pQf1 : pQf2;
      const pSf2 = i % 3 === 0 ? pQf4 : pQf3;
      const pGf = i < 4 ? pSf1 : pSf2;
      return {
        season_id: season.id,
        division_scope: baron.div.id,
        user_id: userIds[uk],
        champion_team_id: pGf.id,
        picks: {
          "qf-1": { winnerTeamId: pQf1.id },
          "qf-2": { winnerTeamId: pQf2.id },
          "qf-3": { winnerTeamId: pQf3.id },
          "qf-4": { winnerTeamId: pQf4.id },
          "sf-1": { winnerTeamId: pSf1.id },
          "sf-2": { winnerTeamId: pSf2.id },
          gf: { winnerTeamId: pGf.id },
        },
      };
    });
    await must(sb.from("pickem_bracket_picks").insert(bRows), "sim2 brackets");

    await seedCrystalBallSlate({
      seasonId: season.id,
      divisionId: baron.div.id,
      teams: baron.teams,
      userIds,
      rng,
      includeStandings: true,
      includeAwardsOverrides: true,
      pickUserCount: 8,
    });

    await flushBatches(partRows, draftRows);
    await seedCommunityMatchPicks(season.id, allMatches, userIds, rng, 6);
    console.log(`  -> Sim 2 done (${allMatches.length} matches, ${partRows.length} stat rows)`);
  }

  // =========================================================================
  // SIM 3: Cross-Division Bo3 + 6-Team Double Elim Bo5 (100% COMPLETED)
  // =========================================================================
  {
    const rng = makeRng(303);
    console.log("Seeding Sim 3: Cross-Div Bo3 + 6-Team Double Elim (Full Completed)...");
    const season = await must(
      sb
        .from("seasons")
        .insert({
          league_id: scdl.league.id,
          name: "Sim 3 · Cross-Div Bo3 (Completed)",
          slug: "sim-bo3-completed",
          is_active: false,
          is_archived: false,
          stats_provider: "supabase_native",
          regular_season_format: "round_robin",
          regular_season_rounds: 3,
          enabled_features: {
            content: false,
            schedules: true,
            standings: true,
            scouting: true,
            playerStats: true,
            pickems: true,
          },
        })
        .select("*")
        .single(),
      "insert sim3"
    );

    const baron = await createDivisionWithTeams(season.id, scdl.baronTemplate, 4, rng);
    const dragon = await createDivisionWithTeams(season.id, scdl.dragonTemplate, 4, rng);
    const partRows = [];
    const draftRows = [];
    const allMatches = [];

    for (const bundle of [baron, dragon]) {
      const rrRounds = generateRoundRobinPairings(bundle.teams);
      for (let rIdx = 0; rIdx < rrRounds.length; rIdx++) {
        const rNum = rIdx + 1;
        const schedIso = new Date(now - (25 - rNum * 3) * dayMs).toISOString();
        for (const [tA, tB] of rrRounds[rIdx]) {
          const res = await simulateSeries({
            seasonId: season.id,
            divisionId: bundle.div.id,
            stage: "regular",
            roundNumber: rNum,
            roundLabel: `Round ${rNum}`,
            bestOf: 3,
            teamA: tA,
            teamB: tB,
            scheduledAt: schedIso,
            completed: true,
            rng,
            gameCounterRef,
            matchLabelPrefix: `Round${rNum}`,
            allowPentakill: true,
          });
          allMatches.push(res.matchRow);
          partRows.push(...res.participantRows);
          draftRows.push(...res.draftRows);
        }
      }
    }

    // Cross-division top 6 seeds (top 3 from Baron + top 3 from Dragon)
    const topBaron = [...baron.teams].sort((a, b) => b.wins - a.wins).slice(0, 3);
    const topDragon = [...dragon.teams].sort((a, b) => b.wins - a.wins).slice(0, 3);
    const seeds6 = [topBaron[0], topDragon[0], topBaron[1], topDragon[1], topBaron[2], topDragon[2]];
    const bracket6 = build6TeamDoubleBracket(seeds6);

    const playSlot = async (slotId, roundNum, label, bestOf, a, b, daysAgo) => {
      const res = await simulateSeries({
        seasonId: season.id,
        divisionId: null, // cross-division!
        stage: "playoffs",
        roundNumber: roundNum,
        roundLabel: label,
        bestOf,
        teamA: a,
        teamB: b,
        scheduledAt: new Date(now - daysAgo * dayMs).toISOString(),
        completed: true,
        bracketSlotId: slotId,
        rng,
        gameCounterRef,
        matchLabelPrefix: label.replace(/\s+/g, ""),
      });
      allMatches.push(res.matchRow);
      partRows.push(...res.participantRows);
      draftRows.push(...res.draftRows);
      const loser = res.winnerTeam.id === a.id ? b : a;
      return { winner: res.winnerTeam, loser };
    };

    const uqf1 = await playSlot("ub-qf-1", 1, "Upper R1", 3, seeds6[3], seeds6[4], 12);
    const uqf2 = await playSlot("ub-qf-2", 1, "Upper R1", 3, seeds6[2], seeds6[5], 12);
    const usf1 = await playSlot("ub-sf-1", 2, "Upper Semis", 5, seeds6[0], uqf1.winner, 10);
    const usf2 = await playSlot("ub-sf-2", 2, "Upper Semis", 5, seeds6[1], uqf2.winner, 10);
    const uf = await playSlot("ub-f", 3, "Upper Finals", 5, usf1.winner, usf2.winner, 8);
    const lr1 = await playSlot("lb-r1-1", 2, "Lower R1", 3, usf2.loser, uqf1.loser, 9);
    const lr2 = await playSlot("lb-r1-2", 2, "Lower R1", 3, usf1.loser, uqf2.loser, 9);
    const lsf = await playSlot("lb-sf", 3, "Lower Semis", 5, lr1.winner, lr2.winner, 7);
    const lf = await playSlot("lb-f", 4, "Lower Finals", 5, uf.loser, lsf.winner, 5);
    const gf = await playSlot("gf", 5, "Grand Finals", 5, uf.winner, lf.winner, 3);

    await must(
      sb.from("seasons").update({ playoff_brackets: { all: bracket6 } }).eq("id", season.id),
      "sim3 cross-div bracket"
    );
    await must(
      sb.from("pickem_configs").insert({
        season_id: season.id,
        match_pickems_enabled: true,
        bracket_enabled: true,
        crystal_ball_enabled: true,
        lock_mode: "per_match",
        preseason_lock_at: new Date(now - 30 * dayMs).toISOString(),
        bracket_lock_at: new Date(now - 14 * dayMs).toISOString(),
        crystal_ball_finalized_at: new Date(now - 2 * dayMs).toISOString(),
        scoring_rules: { matchWinner: 1, exactSeriesScore: 1, bracketRoundPoints: [2, 4, 6, 10] },
        show_prelock_split: true,
        min_entries_for_split: 5,
      }),
      "sim3 config"
    );

    // Seed 8 community cross-div brackets
    const uKeys = Object.keys(userIds);
    const bRows = uKeys.map((uk, i) => {
      const picks = {
        "ub-qf-1": { winnerTeamId: i < 5 ? uqf1.winner.id : uqf1.loser.id },
        "ub-qf-2": { winnerTeamId: i < 4 ? uqf2.winner.id : uqf2.loser.id },
        "ub-sf-1": { winnerTeamId: i < 6 ? usf1.winner.id : usf1.loser.id },
        "ub-sf-2": { winnerTeamId: i < 5 ? usf2.winner.id : usf2.loser.id },
        "ub-f": { winnerTeamId: i < 4 ? uf.winner.id : uf.loser.id },
        "lb-r1-1": { winnerTeamId: i < 5 ? lr1.winner.id : lr1.loser.id },
        "lb-r1-2": { winnerTeamId: i < 4 ? lr2.winner.id : lr2.loser.id },
        "lb-sf": { winnerTeamId: i < 5 ? lsf.winner.id : lsf.loser.id },
        "lb-f": { winnerTeamId: i < 4 ? lf.winner.id : lf.loser.id },
        gf: { winnerTeamId: i < 3 ? gf.winner.id : gf.loser.id },
      };
      return {
        season_id: season.id,
        division_scope: "all",
        user_id: userIds[uk],
        champion_team_id: picks.gf.winnerTeamId,
        picks,
      };
    });
    await must(sb.from("pickem_bracket_picks").insert(bRows), "sim3 brackets");

    await seedCrystalBallSlate({
      seasonId: season.id,
      divisionId: null,
      teams: [...baron.teams, ...dragon.teams],
      userIds,
      rng,
      includeStandings: false,
      includeAwardsOverrides: true,
      pickUserCount: 8,
    });

    await flushBatches(partRows, draftRows);
    await seedCommunityMatchPicks(season.id, allMatches, userIds, rng, 8);
    console.log(`  -> Sim 3 done (${allMatches.length} matches, ${partRows.length} stat rows, Champ: ${gf.winner.name})`);
  }

  // =========================================================================
  // SIM 4: Preseason All-In Lock + 4-Team Single Elim (DAY 0 OPEN)
  // =========================================================================
  {
    const rng = makeRng(404);
    console.log("Seeding Sim 4: Preseason All-In Lock (Day 0 Open)...");
    const season = await must(
      sb
        .from("seasons")
        .insert({
          league_id: scdl.league.id,
          name: "Sim 4 · Preseason All-In (Day 0 Open)",
          slug: "sim-preseason-open",
          is_active: false,
          is_archived: false,
          stats_provider: "supabase_native",
          regular_season_format: "round_robin",
          regular_season_rounds: 7,
          enabled_features: {
            content: false,
            schedules: true,
            standings: true,
            scouting: true,
            playerStats: true,
            pickems: true,
          },
        })
        .select("*")
        .single(),
      "insert sim4"
    );

    const dragon = await createDivisionWithTeams(season.id, scdl.dragonTemplate, 8, rng);
    const rrRounds = generateRoundRobinPairings(dragon.teams);
    const allMatches = [];
    for (let rIdx = 0; rIdx < rrRounds.length; rIdx++) {
      const rNum = rIdx + 1;
      const schedIso = new Date(now + (rNum + 2) * 4 * dayMs).toISOString();
      for (const [tA, tB] of rrRounds[rIdx]) {
        const res = await simulateSeries({
          seasonId: season.id,
          divisionId: dragon.div.id,
          stage: "regular",
          roundNumber: rNum,
          roundLabel: `Round ${rNum}`,
          bestOf: 1,
          teamA: tA,
          teamB: tB,
          scheduledAt: schedIso,
          completed: false,
          rng,
          gameCounterRef,
          matchLabelPrefix: `Round${rNum}`,
        });
        allMatches.push(res.matchRow);
      }
    }

    const bracket4 = build4TeamSingleBracket(dragon.teams.slice(0, 4));
    await must(
      sb.from("seasons").update({ playoff_brackets: { [dragon.div.id]: bracket4 } }).eq("id", season.id),
      "sim4 playoff_brackets"
    );
    await must(
      sb.from("pickem_configs").insert({
        season_id: season.id,
        match_pickems_enabled: true,
        bracket_enabled: true,
        crystal_ball_enabled: true,
        lock_mode: "preseason",
        preseason_lock_at: new Date(now + 14 * dayMs).toISOString(),
        bracket_lock_at: new Date(now + 40 * dayMs).toISOString(),
        scoring_rules: { matchWinner: 1, exactSeriesScore: 0, bracketRoundPoints: [2, 4] },
        show_prelock_split: true,
        min_entries_for_split: 5,
      }),
      "sim4 config"
    );

    await seedCommunityMatchPicks(season.id, allMatches, userIds, rng, 5);
    await seedCrystalBallSlate({
      seasonId: season.id,
      divisionId: dragon.div.id,
      teams: dragon.teams,
      userIds,
      rng,
      includeStandings: true,
      includeAwardsOverrides: false,
      pickUserCount: 5,
    });
    console.log(`  -> Sim 4 done (${allMatches.length} scheduled matches, 0 played)`);
  }

  console.log("\nAll 4 admin-only sandbox simulations seeded cleanly under SCDL!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
