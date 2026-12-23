#!/usr/bin/env node
/**
 * Automated End-to-End Auditor for Divisionless Seasons, 3-Tier Nullable Theming,
 * Admin Themes Studio, 6-Step Season Setup, Operator RLS, and Public Regressions.
 *
 * Covers:
 *  - Suite A: DB schema invariants (Sim 4 divisionless, Sim 2 single-div, SCDL 4.5 multi-div),
 *             cross-season (season_id, division_id) trigger enforcement, live League Operator &
 *             Public User PostgREST JWT RLS tests, and recovery snapshot round-trip.
 *  - Suite B: Live Sim 4 (divisionless) public pages (/stats, Team Scouting, /schedules,
 *             /pickems + Crystal Ball scoping, /consensus, /browse, /broadcast) plus
 *             SCDL 4.5 & Sim 2 & Home regression checks (desktop 1440x900 & mobile 390x844).
 *  - Suite C: 3-tier nullable theme & logo cascade (Division -> Season -> League -> Rankr Default)
 *             verified on live rendered pages with cache revalidation between every tier flip.
 *  - Suite D: Authenticated Admin Console UI E2E (Themes Studio HEX/RGB/HSL + Logo Eyedropper +
 *             WCAG badge + creating a theme through UI; Leagues & Seasons inline Divisions with
 *             null theme; 6-step Season Setup on Sim 4 + divisionless Add Team & Step 6 scoping).
 *  - Suite E: Authenticated Create -> Publish (divisionId: null + negative 400 on divisioned
 *             season) -> Share (/rankings/[id]) -> OG Image -> Consensus -> Browse.
 *
 * Flags:
 *   --skip-build            Skip `npm run build` (reuse existing .next build)
 *   --cleanup-only          Remove any leftover synthetic rows/users and exit
 *   --port=3097             Local Next.js port when spawning locally (default: 3097)
 *   --base=<url>            Target an already-running server instead of spawning Next.js
 *   --prod                  Target https://leaguerankr.com (skips local server spawn)
 *   --screenshots=all|issues|none   Screenshot capture mode (default: all)
 *   --quiet                 Print compact summary + FAILs; write verbose log to run.log
 */

import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import {
  launchAuditBrowser,
  attachErrorCollectors,
  waitForImagesSettled,
} from "./lib/audit-core.mjs";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "temp", "divisionless-audit");
const LEAGUE_SLUG = "e2e-divless-audit";
const DIVLESS_SEASON_SLUG = "e2e-divless-open";
const DIVISIONED_SEASON_SLUG = "e2e-divless-dived";
const THEME_PREFIX = "e2e_dl_";
const EMAIL_DOMAIN = "e2e-divless.rankr.test";

const argv = process.argv.slice(2);
const CLEANUP_ONLY = argv.includes("--cleanup-only");
const SKIP_BUILD = argv.includes("--skip-build");
const QUIET = argv.includes("--quiet") || argv.includes("--summary-only");
const IS_PROD = argv.includes("--prod");
const rawBase = (argv.find((a) => a.startsWith("--base=")) || "").slice("--base=".length);
const PORT =
  Number((argv.find((a) => a.startsWith("--port=")) || "--port=3097").slice("--port=".length)) ||
  3097;
const EXTERNAL_BASE = IS_PROD
  ? "https://leaguerankr.com"
  : rawBase
  ? rawBase.replace(/\/$/, "")
  : null;
const BASE_URL = EXTERNAL_BASE || `http://127.0.0.1:${PORT}`;
const SCREENSHOT_MODE = (
  (argv.find((a) => a.startsWith("--screenshots=")) || "--screenshots=all").slice(
    "--screenshots=".length
  ) || "all"
).toLowerCase();

const LOG_LINES = [];
function log(line = "") {
  LOG_LINES.push(line);
  if (!QUIET) console.log(line);
}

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
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

const envLocal = loadEnvLocal();
const SUPABASE_URL = envLocal.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = envLocal.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || envLocal.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_KEY = envLocal.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) {
  throw new Error(
    "Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, or SUPABASE_SERVICE_ROLE_KEY in .env.local"
  );
}

const sb = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const checks = [];
function record(suite, category, name, ok, detail = "", extra = {}) {
  const status = ok ? "PASS" : "FAIL";
  checks.push({ suite, category, name, status, detail, ...extra });
  log(`  [${status}] ${suite}/${category} — ${name}${detail ? ` (${detail})` : ""}`);
  return ok;
}

async function must(promise, label) {
  const { data, error } = await promise;
  if (error) throw new Error(`[DB ${label}] ${error.message}`);
  return data;
}

function hexToRgbString(hex) {
  const clean = hex.replace("#", "").toLowerCase();
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgb(${r}, ${g}, ${b})`;
}

async function cleanupSyntheticData() {
  const existingLeagues = await must(
    sb.from("leagues").select("id").eq("slug", LEAGUE_SLUG),
    "select synthetic league"
  );
  const leagueIds = (existingLeagues || []).map((l) => l.id);

  if (leagueIds.length > 0) {
    const existingSeasons = await must(
      sb.from("seasons").select("id").in("league_id", leagueIds),
      "select synthetic seasons"
    );
    const seasonIds = (existingSeasons || []).map((s) => s.id);

    if (seasonIds.length > 0) {
      await must(
        sb.from("rankings").delete().in("season_id", seasonIds),
        "delete synthetic rankings"
      );
    }
    await must(
      sb.from("admin_recovery_snapshots").delete().in("league_id", leagueIds),
      "delete synthetic league snapshots"
    );
    await must(
      sb.from("league_operators").delete().in("league_id", leagueIds),
      "delete synthetic league operators"
    );
    await must(
      sb.from("league_allowed_users").delete().in("league_id", leagueIds),
      "delete synthetic league allowed users"
    );
    await must(
      sb.from("division_themes").delete().in("league_id", leagueIds),
      "delete synthetic league themes"
    );
    await must(
      sb.from("leagues").delete().in("id", leagueIds),
      "delete synthetic leagues"
    );
  }

  // Also clean any synthetic themes created by key prefix
  await must(
    sb.from("division_themes").delete().like("key", `${THEME_PREFIX}%`),
    "delete synthetic prefixed themes"
  );
  await must(
    sb.from("division_themes").delete().like("name", "E2E Studio%"),
    "delete synthetic UI-created themes"
  );

  // Clean synthetic auth users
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

async function createSyntheticUser({ key, username, isAdmin }) {
  const email = `${key}@${EMAIL_DOMAIN}`;
  const password = `E2eDivless!Pass_${key}_99`;
  const { data, error } = await sb.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: username, name: username },
  });
  if (error || !data.user) {
    throw new Error(`Failed creating synthetic user ${key}: ${error?.message}`);
  }
  await must(
    sb
      .from("profiles")
      .upsert(
        {
          id: data.user.id,
          username,
          discord_id: `e2e_dl_${key}`,
          is_admin: Boolean(isAdmin),
          is_banned: false,
        },
        { onConflict: "id" }
      ),
    `upsert profile ${key}`
  );
  return { id: data.user.id, email, password, username, discordId: `e2e_dl_${key}` };
}

/**
 * Generates exact @supabase/ssr session cookies for Playwright browser contexts
 * AND returns an authenticated supabase-js client for direct PostgREST RLS testing.
 */
async function signInUserForBrowserAndDb(user, baseUrl) {
  const jar = new Map();
  const ssrClient = createServerClient(SUPABASE_URL, ANON_KEY, {
    cookies: {
      getAll() {
        return Array.from(jar.values()).map(({ name, value }) => ({ name, value }));
      },
      setAll(cookiesToSet) {
        for (const c of cookiesToSet) {
          if (!c.value || c.options?.maxAge === 0) {
            jar.delete(c.name);
          } else {
            jar.set(c.name, { name: c.name, value: c.value, options: c.options || {} });
          }
        }
      },
    },
  });

  const { data, error } = await ssrClient.auth.signInWithPassword({
    email: user.email,
    password: user.password,
  });
  if (error || !data.session) {
    throw new Error(`signInWithPassword failed for ${user.email}: ${error?.message}`);
  }

  const parsedUrl = new URL(baseUrl);
  const playwrightCookies = Array.from(jar.values()).map((c) => ({
    name: c.name,
    value: c.value,
    domain: parsedUrl.hostname,
    path: c.options?.path || "/",
    httpOnly: Boolean(c.options?.httpOnly),
    secure: parsedUrl.protocol === "https:",
    sameSite: "Lax",
  }));

  const rlsClient = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: { Authorization: `Bearer ${data.session.access_token}` },
    },
  });

  return { playwrightCookies, rlsClient, session: data.session };
}

async function seedSyntheticFixture() {
  await cleanupSyntheticData();

  const adminUser = await createSyntheticUser({
    key: "admin",
    username: "E2EAdminUser",
    isAdmin: true,
  });
  const operatorUser = await createSyntheticUser({
    key: "operator",
    username: "E2EOperatorUser",
    isAdmin: false,
  });
  const publicUser = await createSyntheticUser({
    key: "public",
    username: "E2EPublicUser",
    isAdmin: false,
  });

  const league = await must(
    sb
      .from("leagues")
      .insert({
        name: "E2E Divisionless Audit League",
        short_name: "E2EDL",
        slug: LEAGUE_SLUG,
        logo_url: "/images/leagues/scdl/logo.png",
        theme_key: null,
        require_allowlist: true,
      })
      .select("*")
      .single(),
    "insert synthetic league"
  );

  // Assign operator & allowlisted public creator to synthetic league (by discord_id)
  await must(
    sb.from("league_operators").insert({
      league_id: league.id,
      discord_id: operatorUser.discordId,
      label: "E2E Synthetic Operator",
    }),
    "assign synthetic operator"
  );
  await must(
    sb.from("league_allowed_users").insert({
      league_id: league.id,
      discord_id: publicUser.discordId,
      label: "E2E Synthetic Creator",
    }),
    "allowlist synthetic public creator"
  );

  // Create 3 distinct synthetic themes for 3-tier cascade testing
  const themesToInsert = [
    {
      key: `${THEME_PREFIX}league`,
      league_id: league.id,
      name: "E2E League Emerald",
      primary_color: "#11aa66",
      secondary_color: "#0b6e42",
      accent_text_color: "#6ee7b7",
      default_logo_url: "/images/leagues/scdl/logo.png",
    },
    {
      key: `${THEME_PREFIX}season`,
      league_id: league.id,
      name: "E2E Season Magenta",
      primary_color: "#cc3388",
      secondary_color: "#881f5a",
      accent_text_color: "#f9a8d4",
      default_logo_url: "/images/leagues/scdl/seasons/4-5/baron/checkmates.png",
    },
    {
      key: `${THEME_PREFIX}division`,
      league_id: league.id,
      name: "E2E Division Cobalt",
      primary_color: "#2266ee",
      secondary_color: "#143d99",
      accent_text_color: "#93c5fd",
      default_logo_url: "/images/leagues/scdl/seasons/4-5/dragon/milk.png",
    },
  ];
  await must(
    sb.from("division_themes").insert(themesToInsert),
    "insert synthetic themes"
  );

  // 1. Divisionless synthetic season (0 divisions)
  const divlessSeason = await must(
    sb
      .from("seasons")
      .insert({
        league_id: league.id,
        name: "Open Cup 2026",
        slug: DIVLESS_SEASON_SLUG,
        is_active: true,
        is_archived: false,
        theme_key: null,
        stats_provider: "supabase_native",
        regular_season_rounds: 3,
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
    "insert synthetic divisionless season"
  );

  const divlessTeams = await must(
    sb
      .from("teams")
      .insert(
        ["Aurora Five", "Cobalt Vanguard", "Crimson Spire", "Verdant Pulse"].map(
          (name, idx) => ({
            season_id: divlessSeason.id,
            division_id: null,
            name,
            logo_url: [
              "/images/leagues/scdl/seasons/4-5/baron/checkmates.png",
              "/images/leagues/scdl/seasons/4-5/baron/miners.png",
              "/images/leagues/scdl/seasons/4-5/baron/bandits.png",
              "/images/leagues/scdl/seasons/4-5/baron/catboys.png",
            ][idx],
            default_order: idx + 1,
            is_active: true,
            roster: [
              { role: "Top", name: `${name.split(" ")[0]}Top#NA1`, is_captain: true },
              { role: "Jungle", name: `${name.split(" ")[0]}Jng#NA1` },
              { role: "Mid", name: `${name.split(" ")[0]}Mid#NA1` },
              { role: "Bot", name: `${name.split(" ")[0]}Bot#NA1` },
              { role: "Support", name: `${name.split(" ")[0]}Sup#NA1` },
            ],
          })
        )
      )
      .select("*"),
    "insert synthetic divisionless teams"
  );

  const divlessEdition = await must(
    sb
      .from("editions")
      .insert({
        season_id: divlessSeason.id,
        name: "Preseason Power Rankings",
        slug: "preseason-pr",
        sort_order: 1,
        is_open: true,
        is_archived: false,
        is_players_only: false,
      })
      .select("*")
      .single(),
    "insert synthetic divisionless edition"
  );

  // Add a match on divisionless season so Schedules/Pick'ems have content
  const futureDate = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
  await must(
    sb.from("season_matches").insert({
      season_id: divlessSeason.id,
      division_id: null,
      stage: "regular",
      round_number: 1,
      round_label: "Week 1",
      team_a_id: divlessTeams[0].id,
      team_b_id: divlessTeams[1].id,
      status: "scheduled",
      best_of: 3,
      scheduled_at: futureDate,
    }),
    "insert synthetic divisionless match"
  );

  // 2. Divisioned synthetic season (1 division with theme_key: null)
  const divedSeason = await must(
    sb
      .from("seasons")
      .insert({
        league_id: league.id,
        name: "Divisioned Cup 2026",
        slug: DIVISIONED_SEASON_SLUG,
        is_active: true,
        is_archived: false,
        theme_key: null,
        stats_provider: "supabase_native",
        regular_season_rounds: 3,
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
    "insert synthetic divisioned season"
  );

  const divedDivision = await must(
    sb
      .from("divisions")
      .insert({
        season_id: divedSeason.id,
        name: "Alpha Division",
        slug: "alpha",
        theme_key: null,
        logo_url: null,
      })
      .select("*")
      .single(),
    "insert synthetic alpha division"
  );

  const divedTeams = await must(
    sb
      .from("teams")
      .insert(
        ["Alpha Hawks", "Alpha Wolves"].map((name, idx) => ({
          season_id: divedSeason.id,
          division_id: divedDivision.id,
          name,
          logo_url: "/images/leagues/scdl/seasons/4-5/dragon/milk.png",
          default_order: idx + 1,
          is_active: true,
        }))
      )
      .select("*"),
    "insert synthetic divisioned teams"
  );

  const divedEdition = await must(
    sb
      .from("editions")
      .insert({
        season_id: divedSeason.id,
        name: "Alpha Rankings",
        slug: "alpha-pr",
        sort_order: 1,
        is_open: true,
        is_archived: false,
        is_players_only: false,
      })
      .select("*")
      .single(),
    "insert synthetic divisioned edition"
  );

  await must(
    sb.from("season_matches").insert({
      season_id: divedSeason.id,
      division_id: divedDivision.id,
      stage: "regular",
      round_number: 1,
      round_label: "Week 1",
      team_a_id: divedTeams[0].id,
      team_b_id: divedTeams[1].id,
      status: "scheduled",
      best_of: 3,
      scheduled_at: futureDate,
    }),
    "insert synthetic divisioned match"
  );

  await must(
    sb.from("pickem_configs").insert([
      {
        season_id: divlessSeason.id,
        match_pickems_enabled: true,
        bracket_enabled: false,
        crystal_ball_enabled: false,
        lock_mode: "per_match",
      },
      {
        season_id: divedSeason.id,
        match_pickems_enabled: true,
        bracket_enabled: false,
        crystal_ball_enabled: false,
        lock_mode: "per_match",
      },
    ]),
    "insert synthetic pickem_configs"
  );

  return {
    adminUser,
    operatorUser,
    publicUser,
    league,
    divlessSeason,
    divlessTeams,
    divlessEdition,
    divedSeason,
    divedDivision,
    divedTeams,
    divedEdition,
  };
}

function startNextServer() {
  const nextBin = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
  return spawn(
    process.execPath,
    [nextBin, "start", "-p", String(PORT), "-H", "127.0.0.1"],
    {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NODE_ENV: "production" },
    }
  );
}

async function waitForServer(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { redirect: "manual" });
      if (res.status >= 200 && res.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

async function revalidateSettingsCache(adminCookies) {
  const cookieHeader = adminCookies.map((c) => `${c.name}=${c.value}`).join("; ");
  const res = await fetch(`${BASE_URL}/api/admin/revalidate-stats`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookieHeader,
    },
    body: JSON.stringify({ scope: "settings" }),
  });
  return res.ok;
}

async function attachLocalVercelStub(context) {
  if (IS_PROD) return;
  await context.route("**/_vercel/insights/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/javascript", body: "" })
  );
}

async function runPageCheck(browser, opts) {
  const {
    suite,
    category,
    id,
    route,
    cookies = [],
    viewports = [{ name: "desktop", width: 1440, height: 900 }],
    assertPage,
  } = opts;

  for (const vp of viewports) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
    });
    await attachLocalVercelStub(context);
    if (cookies.length > 0) {
      await context.addCookies(cookies);
    }
    const page = await context.newPage();
    const detach = await attachErrorCollectors(page);
    try {
      const res = await page.goto(`${BASE_URL}${route}`, {
        waitUntil: "networkidle",
        timeout: 45000,
      });
      await waitForImagesSettled(page, 4000);
      await page.waitForTimeout(300);

      let customOk = true;
      let customDetail = "";
      if (assertPage) {
        const out = await assertPage(page, vp.name);
        if (out && typeof out === "object") {
          customOk = Boolean(out.ok);
          customDetail = out.detail || "";
        }
      }

      await waitForImagesSettled(page, 3000);
      const metrics = await page.evaluate(() => {
        const overflowX =
          document.documentElement.scrollWidth - document.documentElement.clientWidth;
        const brokenImgs = Array.from(document.querySelectorAll("img"))
          .filter((img) => {
            const rect = img.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return false;
            const inViewport = rect.top < window.innerHeight + 100 && rect.bottom > -100;
            // Off-screen loading="lazy" images legitimately remain unstarted until scrolled into view
            if (img.loading === "lazy" && !inViewport && !img.complete) return false;
            return !img.complete || img.naturalWidth === 0;
          })
          .map((img) => img.getAttribute("src"));
        return { overflowX, brokenImgs };
      });

      const collector = detach();
      const status = res?.status() ?? 0;
      const pageOk =
        status === 200 &&
        collector.consoleErrors.length === 0 &&
        collector.pageErrors.length === 0 &&
        collector.server5xx.length === 0 &&
        metrics.brokenImgs.length === 0 &&
        metrics.overflowX <= 4 &&
        customOk;

      let shotPath = null;
      if (SCREENSHOT_MODE === "all" || (SCREENSHOT_MODE === "issues" && !pageOk)) {
        shotPath = path.join(OUT_DIR, `${id}-${vp.name}.png`);
        await page.screenshot({ path: shotPath, fullPage: true }).catch(() => {});
      }

      const detailParts = [
        `status=${status}`,
        `overflowX=${metrics.overflowX}`,
        `brokenImgs=${metrics.brokenImgs.length}`,
        `consoleErrs=${collector.consoleErrors.length}`,
        `pageErrs=${collector.pageErrors.length}`,
        `5xx=${collector.server5xx.length}`,
      ];
      if (customDetail) detailParts.push(customDetail);
      if (collector.server5xx.length > 0) {
        detailParts.push(`5xxUrls=[${collector.server5xx.slice(0, 2).join(" | ")}]`);
      }
      if (collector.consoleErrors.length > 0) {
        detailParts.push(`console=[${collector.consoleErrors.slice(0, 2).join(" | ")}]`);
      }
      if (collector.pageErrors.length > 0) {
        detailParts.push(`pageErr=[${collector.pageErrors[0]}]`);
      }
      if (metrics.brokenImgs.length > 0) {
        detailParts.push(`broken=[${metrics.brokenImgs.slice(0, 2).join(", ")}]`);
      }

      record(suite, category, `${id} [${vp.name}] (${route})`, pageOk, detailParts.join(", "), {
        shotPath,
      });
    } catch (err) {
      record(suite, category, `${id} [${vp.name}] (${route})`, false, String(err));
    } finally {
      await context.close();
    }
  }
}

// ============================================================================
// SUITE A: DB Schema, Trigger, RLS & Recovery Snapshot Verification
// ============================================================================
async function runSuiteA(seed, authSessions) {
  log("\n=== Suite A: Database Invariants, Trigger, Operator RLS & Recovery ===");

  // A1: Live Sim 4 invariants
  const sim4 = await must(
    sb.from("seasons").select("id, slug, name, theme_key, playoff_brackets").eq("slug", "sim-preseason-open").single(),
    "fetch sim4"
  );
  const [sim4Divs, sim4Teams, sim4Matches, sim4Cb] = await Promise.all([
    must(sb.from("divisions").select("id").eq("season_id", sim4.id), "sim4 divs"),
    must(sb.from("teams").select("id, name, season_id, division_id").eq("season_id", sim4.id), "sim4 teams"),
    must(sb.from("season_matches").select("id, division_id").eq("season_id", sim4.id), "sim4 matches"),
    must(sb.from("crystal_ball_questions").select("id, division_id").eq("season_id", sim4.id), "sim4 cb"),
  ]);
  const sim4AllTeamsNullDiv = sim4Teams.every((t) => t.division_id === null && t.season_id === sim4.id);
  const sim4BracketKeys = Object.keys(sim4.playoff_brackets || {});
  record(
    "A",
    "DB-Sim4",
    "Sim 4 is truly divisionless (0 divs, 8 teams, 28 matches, 15 CB, 'all' bracket)",
    sim4Divs.length === 0 &&
      sim4Teams.length === 8 &&
      sim4AllTeamsNullDiv &&
      sim4Matches.length === 28 &&
      sim4Cb.length === 15 &&
      sim4BracketKeys.includes("all"),
    `divs=${sim4Divs.length}, teams=${sim4Teams.length}, allNullDiv=${sim4AllTeamsNullDiv}, matches=${sim4Matches.length}, cb=${sim4Cb.length}, bracketKeys=[${sim4BracketKeys.join(",")}]`
  );

  // A2: Sim 2 (1 div) & SCDL 4.5 (2 divs) + zero null season_id globally
  const [sim2Season, scdl45Season, nullSeasonTeams] = await Promise.all([
    must(sb.from("seasons").select("id").eq("slug", "sim-swiss-playoffs").single(), "sim2"),
    must(sb.from("seasons").select("id").eq("slug", "season-4-5").single(), "scdl45"),
    must(sb.from("teams").select("id").is("season_id", null), "teams null season_id"),
  ]);
  const [sim2Divs, scdl45Divs] = await Promise.all([
    must(sb.from("divisions").select("id").eq("season_id", sim2Season.id), "sim2 divs"),
    must(sb.from("divisions").select("id").eq("season_id", scdl45Season.id), "scdl45 divs"),
  ]);
  record(
    "A",
    "DB-Regression",
    "Sim 2 (1 div), SCDL 4.5 (2 divs), and 0 teams missing season_id",
    sim2Divs.length === 1 && scdl45Divs.length === 2 && nullSeasonTeams.length === 0,
    `sim2Divs=${sim2Divs.length}, scdl45Divs=${scdl45Divs.length}, nullSeasonTeams=${nullSeasonTeams.length}`
  );

  // A3: Cross-season trigger guard
  const { error: triggerErr } = await sb.from("teams").insert({
    season_id: seed.divlessSeason.id,
    division_id: seed.divedDivision.id, // belongs to divedSeason, NOT divlessSeason!
    name: "Mismatched Trigger Test Team",
    is_active: true,
    default_order: 99,
  });
  record(
    "A",
    "DB-Trigger",
    "Trigger rejects cross-season (season_id, division_id) mismatch on teams",
    Boolean(triggerErr),
    triggerErr ? `rejected: ${triggerErr.message.slice(0, 90)}` : "ERROR: insert unexpectedly succeeded!"
  );

  // A4: Real League Operator RLS on divisionless teams, team_captains, and season_matches
  const opDb = authSessions.operator.rlsClient;
  const { data: opTeam, error: opTeamInsErr } = await opDb
    .from("teams")
    .insert({
      season_id: seed.divlessSeason.id,
      division_id: null,
      name: "Operator RLS Test Squad",
      default_order: 99,
      is_active: true,
    })
    .select("id, season_id, division_id")
    .single();
  record(
    "A",
    "RLS-Operator",
    "Operator JWT can INSERT divisionless team in own league",
    Boolean(opTeam && !opTeamInsErr && opTeam.division_id === null),
    opTeamInsErr ? opTeamInsErr.message : `teamId=${opTeam?.id}`
  );

  if (opTeam) {
    const { error: opCapErr } = await opDb.from("team_captains").insert({
      team_id: opTeam.id,
      discord_id: seed.publicUser.discordId,
      label: "E2E Synthetic Captain",
    });
    record(
      "A",
      "RLS-Operator",
      "Operator JWT can INSERT team_captains on divisionless team",
      !opCapErr,
      opCapErr ? opCapErr.message : "inserted"
    );

    const { data: opMatch, error: opMatchErr } = await opDb
      .from("season_matches")
      .insert({
        season_id: seed.divlessSeason.id,
        division_id: null,
        stage: "regular",
        round_number: 2,
        round_label: "Week 2",
        team_a_id: opTeam.id,
        team_b_id: seed.divlessTeams[0].id,
        status: "scheduled",
        best_of: 1,
      })
      .select("id")
      .single();
    record(
      "A",
      "RLS-Operator",
      "Operator JWT can INSERT divisionless season_match in own league",
      Boolean(opMatch && !opMatchErr),
      opMatchErr ? opMatchErr.message : `matchId=${opMatch?.id}`
    );

    // Cleanup operator-created rows via operator JWT (also proves DELETE RLS!)
    if (opMatch) {
      const { error: delMErr } = await opDb.from("season_matches").delete().eq("id", opMatch.id);
      record("A", "RLS-Operator", "Operator JWT can DELETE own divisionless season_match", !delMErr, delMErr?.message || "deleted");
    }
    const { error: delTErr } = await opDb.from("teams").delete().eq("id", opTeam.id);
    record("A", "RLS-Operator", "Operator JWT can DELETE own divisionless team", !delTErr, delTErr?.message || "deleted");
  }

  // Operator cross-league isolation check (must be denied on Sim 4!)
  const { error: crossLeagueErr } = await opDb.from("teams").insert({
    season_id: sim4.id,
    division_id: null,
    name: "Unauthorized Cross-League Team",
    default_order: 999,
    is_active: true,
  });
  record(
    "A",
    "RLS-Isolation",
    "Operator JWT DENIED inserting divisionless team into another league (Sim 4)",
    Boolean(crossLeagueErr),
    crossLeagueErr ? `denied: ${crossLeagueErr.message.slice(0, 80)}` : "SECURITY BREACH: insert succeeded!"
  );

  // A5: Public user RLS denial
  const pubDb = authSessions.public.rlsClient;
  const { error: pubTeamErr } = await pubDb.from("teams").insert({
    season_id: seed.divlessSeason.id,
    division_id: null,
    name: "Public Unauthorized Team",
    default_order: 999,
    is_active: true,
  });
  const { error: pubThemeErr } = await pubDb.from("division_themes").insert({
    key: `${THEME_PREFIX}pub_hack`,
    league_id: seed.league.id,
    name: "Public Hack Theme",
    primary_color: "#ff0000",
    secondary_color: "#990000",
    accent_text_color: "#ff9999",
  });
  record(
    "A",
    "RLS-Public",
    "Public user JWT DENIED mutating teams and division_themes",
    Boolean(pubTeamErr && pubThemeErr),
    `teamDenied=${Boolean(pubTeamErr)}, themeDenied=${Boolean(pubThemeErr)}`
  );

  // A6: Recovery snapshot round-trip with divisionless teams
  const snapPayload = {
    seasons: [seed.divlessSeason],
    divisions: [],
    teams: seed.divlessTeams,
  };
  const snap = await must(
    sb
      .from("admin_recovery_snapshots")
      .insert({
        entity_type: "manual_season_backup",
        entity_id: seed.divlessSeason.id,
        entity_name: seed.divlessSeason.name,
        league_id: seed.league.id,
        summary: {
          seasons: 1,
          divisions: 0,
          editions: 1,
          teams: seed.divlessTeams.length,
          captains: 0,
          seasonPlayers: 0,
          matches: 1,
          rankingsLinked: 0,
          entriesLinked: 0,
          blogsLinked: 0,
        },
        payload: snapPayload,
        created_by: seed.adminUser.id,
      })
      .select("id, payload")
      .single(),
    "insert recovery snapshot"
  );
  const snapTeams = snap?.payload?.teams || [];
  const snapValid =
    snapTeams.length === 4 &&
    snapTeams.every((t) => t.season_id === seed.divlessSeason.id && t.division_id === null);
  record(
    "A",
    "Recovery",
    "Recovery snapshot round-trip preserves divisionless teams (season_id set, division_id null)",
    snapValid,
    `teams=${snapTeams.length}`
  );

  return { sim4, sim4Teams };
}

// ============================================================================
// SUITE B: Live Sim 4 (Divisionless) + SCDL 4.5 & Sim 2 Public Regressions
// ============================================================================
async function runSuiteB(browser, { sim4Teams }, seed, adminCookies) {
  log("\n=== Suite B: Live Sim 4 Divisionless & SCDL 4.5 / Sim 2 Public Pages ===");
  const sim4TeamNames = new Set(sim4Teams.map((t) => t.name.trim()));
  const bothVps = [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 390, height: 844 },
  ];

  // B1: Sim 4 Admin Sandbox Stats Dashboard (division selector hidden, Leaderboards & All-Pro unblocked, no Baron logo)
  await runPageCheck(browser, {
    suite: "B",
    category: "Sim4-Stats",
    id: "b01-sim4-admin-stats",
    route: "/admin/stats?season=sim-preseason-open",
    cookies: adminCookies,
    viewports: bothVps,
    assertPage: async (page, vpName) => {
      const check = await page.evaluate(() => {
        const imgs = Array.from(document.querySelectorAll("img")).map((i) => i.getAttribute("src") || "");
        const hasBaronLogo = imgs.some((s) => s.includes("/divisions/baron.png"));
        const headings = Array.from(document.querySelectorAll("h1, h2")).map((h) => h.textContent || "");
        const hasStrayBullet = headings.some((h) => h.includes("•") && h.toLowerCase().includes("sim 4"));
        const hasDivLabel = Array.from(document.querySelectorAll("label, div, span")).some(
          (el) => el.childElementCount === 0 && (el.textContent || "").trim() === "Division"
        );
        return { hasBaronLogo, hasStrayBullet, hasDivLabel };
      });

      // On desktop, click Leaderboards & All-Pro to ensure they aren't gated behind selecting a division
      let tabsOk = true;
      if (vpName === "desktop") {
        for (const tabName of [/Leaderboards/i, /All-Pro/i]) {
          const btn = page.getByRole("button", { name: tabName }).first();
          if (await btn.isVisible()) {
            await btn.click();
            await page.waitForTimeout(250);
            const bodyText = await page.locator("body").innerText();
            if (/select a division/i.test(bodyText)) {
              tabsOk = false;
            }
          }
        }
      }
      return {
        ok: !check.hasBaronLogo && !check.hasStrayBullet && !check.hasDivLabel && tabsOk,
        detail: `baronLogo=${check.hasBaronLogo}, strayBullet=${check.hasStrayBullet}, divCard=${check.hasDivLabel}, tabsUnblocked=${tabsOk}`,
      };
    },
  });

  // B2: Active Public Divisionless Stats & Team Scouting page (synthetic active divisionless season)
  await runPageCheck(browser, {
    suite: "B",
    category: "Public-Divless-Stats",
    id: "b02a-public-divless-stats",
    route: `/stats?season=${DIVLESS_SEASON_SLUG}`,
    assertPage: async (page) => {
      const check = await page.evaluate(() => {
        const imgs = Array.from(document.querySelectorAll("img")).map((i) => i.getAttribute("src") || "");
        const hasBaronLogo = imgs.some((s) => s.includes("/divisions/baron.png"));
        const hasDivLabel = Array.from(document.querySelectorAll("label, div, span")).some(
          (el) => el.childElementCount === 0 && (el.textContent || "").trim() === "Division"
        );
        const bodyText = document.body.innerText;
        const hasSeasonName = bodyText.includes("Open Cup 2026");
        return { hasBaronLogo, hasDivLabel, hasSeasonName };
      });
      return {
        ok: check.hasSeasonName && !check.hasBaronLogo && !check.hasDivLabel,
        detail: `seasonFound=${check.hasSeasonName}, baronLogo=${check.hasBaronLogo}, divCard=${check.hasDivLabel}`,
      };
    },
  });

  if (seed.divlessTeams[0]) {
    await runPageCheck(browser, {
      suite: "B",
      category: "Public-Divless-Scouting",
      id: "b02b-public-divless-team-scouting",
      route: `/stats/team/${seed.divlessTeams[0].id}?season=${DIVLESS_SEASON_SLUG}`,
      assertPage: async (page) => {
        const text = await page.locator("body").innerText();
        const hasTeam = text.includes(seed.divlessTeams[0].name);
        const hasBaronLogo = await page.evaluate(() =>
          Array.from(document.querySelectorAll("img")).some((i) =>
            (i.getAttribute("src") || "").includes("/divisions/baron.png")
          )
        );
        return { ok: hasTeam && !hasBaronLogo, detail: `teamFound=${hasTeam}, baronLogo=${hasBaronLogo}` };
      },
    });
  }

  // B3: Sim 4 Schedules
  await runPageCheck(browser, {
    suite: "B",
    category: "Sim4-Schedules",
    id: "b03-sim4-schedules",
    route: "/schedules?season=sim-preseason-open",
    cookies: adminCookies,
    viewports: bothVps,
    assertPage: async (page) => {
      const bodyText = await page.locator("body").innerText();
      const hasAnySim4Team = sim4Teams.some((t) => bodyText.includes(t.name));
      const hasBaronLogo = await page.evaluate(() =>
        Array.from(document.querySelectorAll("img")).some((i) =>
          (i.getAttribute("src") || "").includes("/divisions/baron.png")
        )
      );
      return {
        ok: hasAnySim4Team && !hasBaronLogo,
        detail: `matchesVisible=${hasAnySim4Team}, baronLogo=${hasBaronLogo}`,
      };
    },
  });

  // B4: Sim 4 Pick'ems (Matches, Bracket, Crystal Ball team scoping, Leaderboard)
  await runPageCheck(browser, {
    suite: "B",
    category: "Sim4-Pickems",
    id: "b04-sim4-pickems-matches",
    route: "/pickems?season=sim-preseason-open&tab=matches",
    cookies: adminCookies,
    viewports: bothVps,
    assertPage: async (page) => {
      const hasBaronLogo = await page.evaluate(() =>
        Array.from(document.querySelectorAll("img")).some((i) =>
          (i.getAttribute("src") || "").includes("/divisions/baron.png")
        )
      );
      const bodyText = await page.locator("body").innerText();
      const hasTeams = sim4Teams.some((t) => bodyText.includes(t.name));
      return { ok: hasTeams && !hasBaronLogo, detail: `hasTeams=${hasTeams}, baronLogo=${hasBaronLogo}` };
    },
  });

  await runPageCheck(browser, {
    suite: "B",
    category: "Sim4-Pickems",
    id: "b05-sim4-pickems-bracket",
    route: "/pickems?season=sim-preseason-open&tab=bracket",
    cookies: adminCookies,
    assertPage: async (page) => {
      const bodyText = await page.locator("body").innerText();
      const noEmptyErr = !/no bracket configured/i.test(bodyText);
      return { ok: noEmptyErr, detail: `bracketRendered=${noEmptyErr}` };
    },
  });

  await runPageCheck(browser, {
    suite: "B",
    category: "Sim4-Pickems",
    id: "b06-sim4-pickems-crystal-ball",
    route: "/pickems?season=sim-preseason-open&tab=crystal-ball",
    cookies: adminCookies,
    assertPage: async (page) => {
      // Inspect team select dropdowns on Crystal Ball to confirm zero cross-season team leaks
      const analysis = await page.evaluate((allowedArr) => {
        const allowed = new Set(allowedArr);
        const selects = Array.from(document.querySelectorAll("select"));
        let teamSelectCount = 0;
        const leakedOptions = [];
        for (const sel of selects) {
          const opts = Array.from(sel.options)
            .map((o) => o.text.trim())
            .filter((t) => t && !/^(select|pick|choose|--|all)/i.test(t));
          const hits = opts.filter((o) => allowed.has(o));
          if (hits.length >= 2) {
            teamSelectCount++;
            for (const o of opts) {
              if (!allowed.has(o)) leakedOptions.push(o);
            }
          }
        }
        return { teamSelectCount, leakedOptions };
      }, Array.from(sim4TeamNames));
      return {
        ok: analysis.leakedOptions.length === 0,
        detail: `teamSelects=${analysis.teamSelectCount}, leaked=${analysis.leakedOptions.length}`,
      };
    },
  });

  // B5: Sim 4 Consensus, Browse & Broadcast Studio
  await runPageCheck(browser, {
    suite: "B",
    category: "Sim4-Public",
    id: "b07-sim4-consensus",
    route: "/consensus?season=sim-preseason-open",
    cookies: adminCookies,
  });
  await runPageCheck(browser, {
    suite: "B",
    category: "Sim4-Public",
    id: "b08-sim4-browse",
    route: "/browse?season=sim-preseason-open",
    cookies: adminCookies,
  });
  await runPageCheck(browser, {
    suite: "B",
    category: "Sim4-Broadcast",
    id: "b09-broadcast-studio",
    route: "/broadcast",
    cookies: adminCookies,
  });

  // B6: Regression checks on SCDL 4.5 (2 divs), Sim 2 (1 div), and Home
  await runPageCheck(browser, {
    suite: "B",
    category: "Regression-SCDL45",
    id: "b10-scdl45-stats",
    route: "/stats?season=season-4-5",
    assertPage: async (page) => {
      const text = await page.locator("body").innerText();
      const hasBaronAndDragon = text.includes("Baron") && text.includes("Dragon");
      return { ok: hasBaronAndDragon, detail: `baronAndDragon=${hasBaronAndDragon}` };
    },
  });
  await runPageCheck(browser, {
    suite: "B",
    category: "Regression-Sim2",
    id: "b11-sim2-admin-stats",
    route: "/admin/stats?season=sim-swiss-playoffs",
    cookies: adminCookies,
  });
  await runPageCheck(browser, {
    suite: "B",
    category: "Regression-SCDL45",
    id: "b12-scdl45-schedules",
    route: "/schedules?season=season-4-5",
  });
  await runPageCheck(browser, {
    suite: "B",
    category: "Regression-SCDL45",
    id: "b13-scdl45-pickems",
    route: "/pickems?season=season-4-5",
    cookies: adminCookies,
  });
  await runPageCheck(browser, {
    suite: "B",
    category: "Regression-Home",
    id: "b14-home",
    route: "/",
  });
}

// ============================================================================
// SUITE C: 3-Tier Nullable Theme Cascade (Division -> Season -> League -> Rankr)
// ============================================================================
async function inspectRenderedThemeColor(browser, route, expectedHex, forbiddenHexes = [], cookies = []) {
  const expectedRgb = hexToRgbString(expectedHex);
  const expectedLower = expectedHex.toLowerCase();
  const forbiddenChecks = forbiddenHexes.map((h) => ({
    hex: h.toLowerCase(),
    rgb: hexToRgbString(h),
  }));

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  if (cookies.length > 0) await context.addCookies(cookies);
  const page = await context.newPage();
  try {
    const res = await page.goto(`${BASE_URL}${route}`, {
      waitUntil: "networkidle",
      timeout: 45000,
    });
    await page.waitForTimeout(250);
    const scan = await page.evaluate(
      ({ expHex, expRgb, forb }) => {
        const html = document.documentElement.outerHTML.toLowerCase();
        const foundExpectedInHtml = html.includes(expHex) || html.includes(expRgb);
        let foundExpectedInStyle = foundExpectedInHtml;
        if (!foundExpectedInStyle) {
          for (const el of document.querySelectorAll("[style]")) {
            const s = (el.getAttribute("style") || "").toLowerCase();
            if (s.includes(expHex) || s.includes(expRgb)) {
              foundExpectedInStyle = true;
              break;
            }
          }
        }
        const foundForbidden = forb
          .filter((f) => html.includes(f.hex) || html.includes(f.rgb))
          .map((f) => f.hex);
        const hasBaronLogo = Array.from(document.querySelectorAll("img")).some((i) =>
          (i.getAttribute("src") || "").includes("/divisions/baron.png")
        );
        return { foundExpectedInStyle, foundForbidden, hasBaronLogo };
      },
      { expHex: expectedLower, expRgb: expectedRgb, forb: forbiddenChecks }
    );
    return { status: res?.status() ?? 0, ...scan };
  } finally {
    await context.close();
  }
}

async function runSuiteC(browser, seed, adminCookies) {
  log("\n=== Suite C: 3-Tier Nullable Theme Cascade (Division -> Season -> League -> Rankr) ===");

  const LEAGUE_HEX = "#11aa66";
  const SEASON_HEX = "#cc3388";
  const DIV_HEX = "#2266ee";
  const RANKR_HEX = "#1b4332";

  const divlessRoute = `/pickems?season=${DIVLESS_SEASON_SLUG}`;
  const divedRoute = `/pickems?season=${DIVISIONED_SEASON_SLUG}&division=alpha`;

  // C1: All null -> Rankr default (#1b4332), no Baron logo
  await revalidateSettingsCache(adminCookies);
  const c1Divless = await inspectRenderedThemeColor(browser, divlessRoute, RANKR_HEX, [LEAGUE_HEX, SEASON_HEX, DIV_HEX], adminCookies);
  const c1Dived = await inspectRenderedThemeColor(browser, divedRoute, RANKR_HEX, [LEAGUE_HEX, SEASON_HEX, DIV_HEX], adminCookies);
  record(
    "C",
    "Cascade-L0",
    "All theme_keys null -> Rankr default (#1b4332) on both divisionless & divisioned seasons (no Baron logo)",
    c1Divless.status === 200 &&
      c1Divless.foundExpectedInStyle &&
      !c1Divless.hasBaronLogo &&
      c1Dived.status === 200 &&
      c1Dived.foundExpectedInStyle &&
      !c1Dived.hasBaronLogo,
    `divless=${c1Divless.foundExpectedInStyle}/baron=${c1Divless.hasBaronLogo}, dived=${c1Dived.foundExpectedInStyle}/baron=${c1Dived.hasBaronLogo}`
  );

  // C2: Set League theme only -> both seasons inherit League theme (#11aa66)
  await must(
    sb.from("leagues").update({ theme_key: `${THEME_PREFIX}league` }).eq("id", seed.league.id),
    "set league theme"
  );
  await revalidateSettingsCache(adminCookies);
  const c2Divless = await inspectRenderedThemeColor(browser, divlessRoute, LEAGUE_HEX, [SEASON_HEX, DIV_HEX], adminCookies);
  const c2Dived = await inspectRenderedThemeColor(browser, divedRoute, LEAGUE_HEX, [SEASON_HEX, DIV_HEX], adminCookies);
  record(
    "C",
    "Cascade-L1",
    "League theme set (Season & Div null) -> both seasons inherit League theme (#11aa66)",
    c2Divless.foundExpectedInStyle && c2Dived.foundExpectedInStyle,
    `divless=${c2Divless.foundExpectedInStyle}, dived=${c2Dived.foundExpectedInStyle}`
  );

  // C3: Set Season theme on both seasons -> overrides League theme (#cc3388)
  await must(
    sb
      .from("seasons")
      .update({ theme_key: `${THEME_PREFIX}season` })
      .in("id", [seed.divlessSeason.id, seed.divedSeason.id]),
    "set season themes"
  );
  await revalidateSettingsCache(adminCookies);
  const c3Divless = await inspectRenderedThemeColor(browser, divlessRoute, SEASON_HEX, [DIV_HEX], adminCookies);
  const c3Dived = await inspectRenderedThemeColor(browser, divedRoute, SEASON_HEX, [DIV_HEX], adminCookies);
  record(
    "C",
    "Cascade-L2",
    "Season theme set (Div null) -> overrides League theme (#cc3388) on both seasons",
    c3Divless.foundExpectedInStyle && c3Dived.foundExpectedInStyle,
    `divless=${c3Divless.foundExpectedInStyle}, dived=${c3Dived.foundExpectedInStyle}`
  );

  // C4: Set Division theme on Alpha Division -> overrides Season theme (#2266ee) on Alpha only
  await must(
    sb.from("divisions").update({ theme_key: `${THEME_PREFIX}division` }).eq("id", seed.divedDivision.id),
    "set division theme"
  );
  await revalidateSettingsCache(adminCookies);
  const c4Dived = await inspectRenderedThemeColor(browser, divedRoute, DIV_HEX, [], adminCookies);
  const c4Divless = await inspectRenderedThemeColor(browser, divlessRoute, SEASON_HEX, [DIV_HEX], adminCookies);
  record(
    "C",
    "Cascade-L3",
    "Division theme set -> overrides Season theme (#2266ee) on Alpha while divisionless stays Season (#cc3388)",
    c4Dived.foundExpectedInStyle && c4Divless.foundExpectedInStyle,
    `alphaDiv=${c4Dived.foundExpectedInStyle}, divlessStillSeason=${c4Divless.foundExpectedInStyle}`
  );

  // C5: Clear Division theme back to null -> falls cleanly back to Season theme (#cc3388), never Baron
  await must(
    sb.from("divisions").update({ theme_key: null }).eq("id", seed.divedDivision.id),
    "clear division theme"
  );
  await revalidateSettingsCache(adminCookies);
  const c5Dived = await inspectRenderedThemeColor(browser, divedRoute, SEASON_HEX, [DIV_HEX], adminCookies);
  record(
    "C",
    "Cascade-Fallback",
    "Clearing Division theme back to null falls back to Season theme (#cc3388, no Baron logo)",
    c5Dived.foundExpectedInStyle && !c5Dived.hasBaronLogo,
    `seasonRestored=${c5Dived.foundExpectedInStyle}, baronLogo=${c5Dived.hasBaronLogo}`
  );
}

// ============================================================================
// SUITE D: Authenticated Admin Console UI E2E (Themes Studio, Leagues & Seasons, 6-Step Setup)
// ============================================================================
async function runSuiteD(browser, seed, adminCookies) {
  log("\n=== Suite D: Authenticated Admin Console UI E2E ===");

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await attachLocalVercelStub(context);
  await context.addCookies(adminCookies);
  const page = await context.newPage();
  const detach = await attachErrorCollectors(page);

  try {
    const res = await page.goto(`${BASE_URL}/admin`, { waitUntil: "networkidle", timeout: 45000 });
    await page.waitForTimeout(400);
    record(
      "D",
      "Admin-Load",
      "Authenticated Admin Console loads cleanly (200 OK)",
      (res?.status() ?? 0) === 200,
      `status=${res?.status()}`
    );

    // D1: Verify top-level Themes Studio tab, color modes (HEX/RGB/HSL), Logo Eyedropper, WCAG badge, & UI theme creation
    const themesTabBtn = page.getByRole("button", { name: /^Themes$/i }).first();
    await themesTabBtn.click();
    await page.waitForTimeout(500);

    const studioVisible = await page.getByText(/Themes Studio/i).first().isVisible();
    const eyedropperSection = await page.getByText(/Logo Eyedropper/i).first().isVisible();
    const contrastVisible =
      (await page.getByText(/Accent Text Contrast/i).first().isVisible()) &&
      (await page.getByText(/\((AAA|AA|AA Large|Fail)\)/i).first().isVisible());
    const rgbToggle = page.getByRole("button", { name: /^rgb$/i }).first();
    const hslToggle = page.getByRole("button", { name: /^hsl$/i }).first();
    const hexToggle = page.getByRole("button", { name: /^hex$/i }).first();
    const colorModesExist =
      (await rgbToggle.isVisible()) && (await hslToggle.isVisible()) && (await hexToggle.isVisible());

    // Toggle RGB -> HSL -> HEX to verify interactive controls don't throw
    if (colorModesExist) {
      await rgbToggle.click();
      await page.waitForTimeout(100);
      await hslToggle.click();
      await page.waitForTimeout(100);
      await hexToggle.click();
      await page.waitForTimeout(100);
    }

    if (SCREENSHOT_MODE === "all") {
      await page.screenshot({
        path: path.join(OUT_DIR, "d01-admin-themes-studio-desktop.png"),
        fullPage: true,
      });
    }

    record(
      "D",
      "Themes-Studio",
      "Themes Studio renders HEX/RGB/HSL controls, Logo Eyedropper & WCAG contrast badge",
      studioVisible && eyedropperSection && contrastVisible && colorModesExist,
      `studio=${studioVisible}, sampler=${eyedropperSection}, contrast=${contrastVisible}, modes=${colorModesExist}`
    );

    // Create a theme directly through the Themes Studio UI on our synthetic league
    const leagueSelect = page
      .locator("select")
      .filter({ has: page.locator(`option[value="${seed.league.id}"]`, { hasText: /E2EDL/i }) })
      .last();
    if (await leagueSelect.isVisible()) {
      await leagueSelect.selectOption(seed.league.id);
      await page.waitForTimeout(250);
    }
    const newThemeBtn = page.getByRole("button", { name: /New Theme/i }).first();
    if (await newThemeBtn.isVisible()) {
      await newThemeBtn.click();
      await page.waitForTimeout(200);
    }
    const themeNameInput = page.locator('input[placeholder*="Theme" i], input[placeholder*="Emerald" i], input[placeholder*="Baron" i]').first();
    const createdThemeName = "E2E Studio Sunset";
    if (await themeNameInput.isVisible()) {
      await themeNameInput.fill(createdThemeName);
      const createBtn = page.getByRole("button", { name: /Create Theme/i }).first();
      await createBtn.click();
      await page.waitForTimeout(900);
    }
    const createdThemeRow = await must(
      sb.from("division_themes").select("key, name, league_id").eq("name", createdThemeName),
      "verify UI-created theme"
    );
    record(
      "D",
      "Themes-Studio",
      "Creating a custom theme through Themes Studio UI persists to division_themes",
      createdThemeRow.length === 1 && createdThemeRow[0].league_id === seed.league.id,
      `rows=${createdThemeRow.length}, key=${createdThemeRow[0]?.key || "none"}, leagueMatch=${createdThemeRow[0]?.league_id === seed.league.id}`
    );

    // D2: Leagues & Seasons tab + inline Divisions drawer (including nullable theme creation)
    const seasonsTabBtn = page.getByRole("button", { name: /Leagues & Seasons/i }).first();
    await seasonsTabBtn.click();
    await page.waitForTimeout(500);

    // Expand inline Divisions drawer on our synthetic divisioned season card
    const synthSeasonCard = page.locator("div").filter({ hasText: seed.divedSeason.name }).filter({
      has: page.getByRole("button", { name: /Divisions \(\d+\)/i }),
    }).last();
    const expandDivBtn = synthSeasonCard.getByRole("button", { name: /Divisions \(\d+\)/i }).first();
    if (await expandDivBtn.isVisible()) {
      await expandDivBtn.click();
      await page.waitForTimeout(300);
    }
    const addDivInput = page.locator('input[placeholder*="Add division" i]').first();
    const hasInlineAddDiv = await addDivInput.isVisible();
    const hasThemeNoneOption = await page.evaluate(() =>
      Array.from(document.querySelectorAll("select option")).some((o) =>
        /none|inherit|rankr default/i.test(o.textContent || "")
      )
    );
    let createdNullThemeDiv = false;
    if (hasInlineAddDiv) {
      await addDivInput.fill("Beta Inherit Division");
      const addDivSubmit = page.getByRole("button", { name: /^Add Division$/i }).first();
      await addDivSubmit.click();
      await page.waitForTimeout(900);
      const betaRows = await must(
        sb
          .from("divisions")
          .select("id, name, theme_key")
          .eq("season_id", seed.divedSeason.id)
          .eq("name", "Beta Inherit Division"),
        "verify inline null-theme division"
      );
      createdNullThemeDiv = betaRows.length === 1 && betaRows[0].theme_key === null;
    }
    if (SCREENSHOT_MODE === "all") {
      await page.screenshot({
        path: path.join(OUT_DIR, "d02-admin-leagues-seasons-desktop.png"),
        fullPage: true,
      });
    }
    record(
      "D",
      "Leagues-Seasons",
      "Leagues & Seasons inline Divisions drawer creates a nullable-theme division cleanly",
      hasInlineAddDiv && hasThemeNoneOption && createdNullThemeDiv,
      `inlineAddDiv=${hasInlineAddDiv}, nullableThemeOption=${hasThemeNoneOption}, createdNullThemeDiv=${createdNullThemeDiv}`
    );

    // D3: 6-step Season Setup verification on Sim 4
    const seasonSetupSelect = page.locator('select[aria-label="Season to configure"]');
    const sim4OptionVal = await seasonSetupSelect.evaluate((sel) => {
      const opt = Array.from(sel.options).find((o) => /sim 4|preseason open/i.test(o.text));
      return opt ? opt.value : "";
    });
    if (sim4OptionVal) {
      await seasonSetupSelect.selectOption(sim4OptionVal);
      await page.waitForTimeout(400);
    }

    const stepCheck = await page.evaluate(() => {
      const stepLabels = ["Format & Sources", "Draft Pool", "Teams", "Schedule", "Content Editions", "Pick'ems"];
      const found = stepLabels.filter((lbl) =>
        Array.from(document.querySelectorAll("button")).some((b) => (b.textContent || "").includes(lbl))
      );
      const hasOldDivisionsStep = Array.from(document.querySelectorAll("button")).some((b) =>
        /2\s+Divisions/i.test((b.textContent || "").replace(/\s+/g, " "))
      );
      return { foundCount: found.length, hasOldDivisionsStep };
    });
    record(
      "D",
      "Season-Setup-6Steps",
      "Season Setup has exactly 6 steps (no separate Divisions step)",
      stepCheck.foundCount === 6 && !stepCheck.hasOldDivisionsStep,
      `foundSteps=${stepCheck.foundCount}/6, oldDivStep=${stepCheck.hasOldDivisionsStep}`
    );

    // Inspect Step 3 (Teams), Step 4 (Schedule), and Step 6 (Pick'ems) on Sim 4
    await page.getByRole("button", { name: /3\s*Teams/i }).first().click();
    await page.waitForTimeout(500);
    const sim4TeamsVisible = await page.evaluate(() => {
      const txt = document.body.innerText;
      return !/at least one division is required/i.test(txt) && txt.includes("Add Team");
    });
    if (SCREENSHOT_MODE === "all") {
      await page.screenshot({
        path: path.join(OUT_DIR, "d03-admin-sim4-step3-teams.png"),
        fullPage: true,
      });
    }
    record(
      "D",
      "Sim4-Admin",
      "Step 3 (Teams) on divisionless Sim 4 unblocked & renders teams without division gate",
      sim4TeamsVisible,
      `unblocked=${sim4TeamsVisible}`
    );

    await page.getByRole("button", { name: /4\s*Schedule/i }).first().click();
    await page.waitForTimeout(500);
    const sim4SchedOk = await page.evaluate(() => !/at least one division is required/i.test(document.body.innerText));
    record("D", "Sim4-Admin", "Step 4 (Schedule & Playoffs) loads cleanly on divisionless Sim 4", sim4SchedOk);

    await page.getByRole("button", { name: /6\s*Pick'ems/i }).first().click();
    await page.waitForTimeout(600);
    // Verify Step 6 Crystal Ball team dropdowns on Sim 4 contain zero teams from other seasons (like Checkmates from SCDL 4.5 or Aurora Five from synthetic league)
    const step6Check = await page.evaluate(() => {
      const options = Array.from(document.querySelectorAll("select option")).map((o) => o.text.trim());
      const leakedOtherSeasonTeam = options.some((t) => t === "Aurora Five" || t === "Alpha Hawks");
      return { optionCount: options.length, leakedOtherSeasonTeam };
    });
    record(
      "D",
      "Sim4-Admin",
      "Step 6 (Pick'ems) on Sim 4 has zero cross-season team leaks in Crystal Ball pickers",
      !step6Check.leakedOtherSeasonTeam,
      `options=${step6Check.optionCount}, leakedOtherSeason=${step6Check.leakedOtherSeasonTeam}`
    );

    // D4: Switch Season Setup to synthetic divisionless season and Add Team through Admin UI
    await seasonSetupSelect.selectOption(seed.divlessSeason.id);
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: /3\s*Teams/i }).first().click();
    await page.waitForTimeout(400);

    const teamNameField = page.locator('input[placeholder*="Team name" i], input[placeholder*="New team" i]').first();
    const uiTeamName = "E2E UI Divisionless Team";
    if (await teamNameField.isVisible()) {
      await teamNameField.fill(uiTeamName);
      await page.getByRole("button", { name: /Add Team/i }).first().click();
      await page.waitForTimeout(900);
    }
    const addedTeam = await must(
      sb
        .from("teams")
        .select("id, name, season_id, division_id")
        .eq("season_id", seed.divlessSeason.id)
        .eq("name", uiTeamName),
      "verify UI-added divisionless team"
    );
    record(
      "D",
      "Admin-AddTeam",
      "Adding a team on a divisionless season via Step 3 UI sets season_id and division_id=null",
      addedTeam.length === 1 && addedTeam[0].division_id === null,
      `rows=${addedTeam.length}, divId=${addedTeam[0]?.division_id}`
    );

    const collector = detach();
    record(
      "D",
      "Admin-Errors",
      "Zero console/page/5xx errors across entire Admin Console E2E flow",
      collector.consoleErrors.length === 0 && collector.pageErrors.length === 0 && collector.server5xx.length === 0,
      `console=${collector.consoleErrors.length}, pageErr=${collector.pageErrors.length}, 5xx=${collector.server5xx.length}${collector.server5xx.length ? `, 5xxUrls=[${collector.server5xx.slice(0, 2).join(" | ")}]` : ""}`
    );
  } finally {
    await context.close();
  }
}

// ============================================================================
// SUITE E: Authenticated Create -> Publish (divisionId: null) -> Share -> OG -> Consensus
// ============================================================================
async function runSuiteE(browser, seed, publicCookies) {
  log("\n=== Suite E: Divisionless Create -> Publish -> Share -> OG Image -> Consensus ===");
  const cookieHeader = publicCookies.map((c) => `${c.name}=${c.value}`).join("; ");

  // E1: Negative guard — publishing with divisionId: null on a DIVISIONED season MUST return 400
  const negRes = await fetch(`${BASE_URL}/api/publish`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookieHeader },
    body: JSON.stringify({
      kind: "team_ranking",
      targetStatus: "published",
      seasonId: seed.divedSeason.id,
      divisionId: null,
      editionId: seed.divedEdition.id,
      authorName: seed.publicUser.username,
      entries: seed.divedTeams.map((t) => ({ teamId: t.id, previousRank: null, commentary: "" })),
    }),
  });
  record(
    "E",
    "Publish-Guard",
    "POST /api/publish rejects divisionId=null on a divisioned season with 400",
    negRes.status === 400,
    `status=${negRes.status}`
  );

  // E2: Positive publish — divisionId: null on a DIVISIONLESS season MUST succeed
  const pubRes = await fetch(`${BASE_URL}/api/publish`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookieHeader },
    body: JSON.stringify({
      kind: "team_ranking",
      targetStatus: "published",
      seasonId: seed.divlessSeason.id,
      divisionId: null,
      editionId: seed.divlessEdition.id,
      authorName: seed.publicUser.username,
      authorNotes: "Divisionless E2E power ranking verification.",
      entries: seed.divlessTeams.map((t, idx) => ({
        teamId: t.id,
        previousRank: idx + 1,
        commentary: `Strong showing from ${t.name}.`,
      })),
    }),
  });
  const pubJson = await pubRes.json().catch(() => ({}));
  const rankingId = pubJson.id || pubJson.rankingId || null;
  let dbRanking = null;
  if (rankingId) {
    dbRanking = await must(
      sb.from("rankings").select("id, season_id, division_id, status").eq("id", rankingId).single(),
      "fetch published divisionless ranking"
    );
  }
  record(
    "E",
    "Publish-Divless",
    "POST /api/publish succeeds with divisionId=null on a divisionless season",
    pubRes.ok && Boolean(rankingId) && dbRanking?.division_id === null && dbRanking?.status === "published",
    `status=${pubRes.status}, id=${rankingId}, dbDivId=${dbRanking?.division_id}`
  );

  // E3: Verify /create renders cleanly for synthetic user
  await runPageCheck(browser, {
    suite: "E",
    category: "Create-UI",
    id: "e01-create-page",
    route: `/create?season=${DIVLESS_SEASON_SLUG}`,
    cookies: publicCookies,
  });

  if (rankingId) {
    // E4: Share view /rankings/[id] renders clean League Season header (no stray bullet, no Baron logo)
    await runPageCheck(browser, {
      suite: "E",
      category: "Share-View",
      id: "e02-ranking-share",
      route: `/rankings/${rankingId}`,
      assertPage: async (page) => {
        const res = await page.evaluate(() => {
          const text = document.body.innerText;
          const hasAllTeams = text.includes("Aurora Five") && text.includes("Cobalt Vanguard");
          const hasBaronLogo = Array.from(document.querySelectorAll("img")).some((i) =>
            (i.getAttribute("src") || "").includes("/divisions/baron.png")
          );
          const h1 = (document.querySelector("h1")?.textContent || "").trim();
          const hasStrayBullet = h1.includes("•");
          return { hasAllTeams, hasBaronLogo, hasStrayBullet, h1 };
        });
        return {
          ok: res.hasAllTeams && !res.hasBaronLogo && !res.hasStrayBullet,
          detail: `teams=${res.hasAllTeams}, baronLogo=${res.hasBaronLogo}, h1="${res.h1}"`,
        };
      },
    });

    // E5: OG Images return 200 image/png
    const [rankOg, consensusOg] = await Promise.all([
      fetch(`${BASE_URL}/rankings/${rankingId}/opengraph-image`),
      fetch(`${BASE_URL}/api/og/consensus?season=${DIVLESS_SEASON_SLUG}`),
    ]);
    record(
      "E",
      "OG-Images",
      "Divisionless Ranking & Consensus OG images return 200 image/png",
      rankOg.status === 200 &&
        (rankOg.headers.get("content-type") || "").includes("image/png") &&
        consensusOg.status === 200 &&
        (consensusOg.headers.get("content-type") || "").includes("image/png"),
      `rankingOg=${rankOg.status} (${rankOg.headers.get("content-type")}), consensusOg=${consensusOg.status} (${consensusOg.headers.get("content-type")})`
    );

    // E6: Consensus & Browse show the published divisionless ranking
    await runPageCheck(browser, {
      suite: "E",
      category: "Consensus",
      id: "e03-divless-consensus",
      route: `/consensus?season=${DIVLESS_SEASON_SLUG}`,
      assertPage: async (page) => {
        const text = await page.locator("body").innerText();
        const hasTeam = text.includes("Aurora Five");
        return { ok: hasTeam, detail: `consensusHasTeam=${hasTeam}` };
      },
    });
    await runPageCheck(browser, {
      suite: "E",
      category: "Browse",
      id: "e04-divless-browse",
      route: `/browse?season=${DIVLESS_SEASON_SLUG}`,
      assertPage: async (page) => {
        const text = await page.locator("body").innerText();
        const hasAuthor = text.includes(seed.publicUser.username);
        return { ok: hasAuthor, detail: `browseHasAuthor=${hasAuthor}` };
      },
    });
  }
}

function writeReports(elapsedSec) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const passCount = checks.filter((c) => c.status === "PASS").length;
  const failCount = checks.filter((c) => c.status === "FAIL").length;
  const summary = { passCount, warnCount: 0, failCount, total: checks.length, elapsedSec };

  fs.writeFileSync(
    path.join(OUT_DIR, "report.json"),
    JSON.stringify({ baseUrl: BASE_URL, generatedAt: new Date().toISOString(), summary, checks }, null, 2),
    "utf8"
  );

  const md = [
    `# Rankr Divisionless & 3-Tier Theming E2E Audit Report`,
    ``,
    `- **Target:** ${BASE_URL}`,
    `- **Generated:** ${new Date().toISOString()}`,
    `- **Duration:** ${elapsedSec}s`,
    `- **Totals:** **${passCount} PASS** · **${failCount} FAIL** (${checks.length} checks)`,
    ``,
    `| Status | Suite | Category | Check | Details |`,
    `| :---: | :---: | :--- | :--- | :--- |`,
    ...checks.map(
      (c) =>
        `| ${c.status} | ${c.suite} | ${c.category} | ${c.name.replace(/\|/g, "\\|")} | ${(c.detail || "").replace(/\|/g, "\\|")} |`
    ),
  ];
  fs.writeFileSync(path.join(OUT_DIR, "report.md"), md.join("\n"), "utf8");
  fs.writeFileSync(path.join(OUT_DIR, "run.log"), LOG_LINES.join("\n"), "utf8");

  return summary;
}

async function main() {
  if (CLEANUP_ONLY) {
    await cleanupSyntheticData();
    console.log("Synthetic divisionless audit data cleaned.");
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const t0 = Date.now();

  if (!EXTERNAL_BASE && !SKIP_BUILD) {
    log("Building Next.js app...");
    const b = spawnSync("npm.cmd", ["run", "build"], {
      cwd: ROOT,
      stdio: QUIET ? "pipe" : "inherit",
      shell: true,
    });
    if (b.status !== 0) {
      throw new Error("Next.js build failed");
    }
  }

  let serverChild = null;
  let browser = null;
  try {
    log("Seeding isolated synthetic divisionless/divisioned fixture & auth users...");
    const seed = await seedSyntheticFixture();

    if (!EXTERNAL_BASE) {
      const fetchCacheDir = path.join(ROOT, ".next", "cache", "fetch-cache");
      if (fs.existsSync(fetchCacheDir)) {
        fs.rmSync(fetchCacheDir, { recursive: true, force: true });
      }
      log(`Starting local Next.js production server on ${BASE_URL}...`);
      serverChild = startNextServer();
      await waitForServer(`${BASE_URL}/`);
    }

    log("Signing in synthetic Admin, Operator, and Public users via @supabase/ssr...");
    const [adminAuth, operatorAuth, publicAuth] = await Promise.all([
      signInUserForBrowserAndDb(seed.adminUser, BASE_URL),
      signInUserForBrowserAndDb(seed.operatorUser, BASE_URL),
      signInUserForBrowserAndDb(seed.publicUser, BASE_URL),
    ]);
    const authSessions = { admin: adminAuth, operator: operatorAuth, public: publicAuth };

    browser = await launchAuditBrowser(true);

    const dbContext = await runSuiteA(seed, authSessions);
    await runSuiteB(browser, dbContext, seed, adminAuth.playwrightCookies);
    await runSuiteC(browser, seed, adminAuth.playwrightCookies);
    await runSuiteD(browser, seed, adminAuth.playwrightCookies);
    await runSuiteE(browser, seed, publicAuth.playwrightCookies);

    const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(1));
    const summary = writeReports(elapsedSec);

    console.log(
      `\n[DIVISIONLESS AUDIT] ${summary.passCount} PASS | ${summary.failCount} FAIL (${elapsedSec}s) -> temp/divisionless-audit/report.md`
    );
    for (const f of checks.filter((c) => c.status === "FAIL")) {
      console.log(`  FAIL [${f.suite}/${f.category}] ${f.name} — ${f.detail}`);
    }
    if (summary.failCount > 0) {
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (serverChild) {
      serverChild.kill();
    }
    log("Cleaning up 100% of synthetic audit data & users...");
    await cleanupSyntheticData().catch((err) => {
      console.error("Cleanup error:", err);
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
