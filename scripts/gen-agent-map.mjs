#!/usr/bin/env node
/**
 * Generates deterministic, timestamp-free on-demand reference maps for coding agents:
 *   - .agents/references/code-map.md  (routes, APIs, key utils, and large-file symbol line numbers)
 *   - .agents/references/db-schema.md (types/database.ts table/interface line index + latest migrations)
 *
 * Usage: npm run map
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, ".agents", "references");
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "temp", ".igotchu", ".agents"]);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function rel(p) {
  return path.relative(ROOT, p).replace(/\\/g, "/");
}

function extractExports(txt) {
  const lines = txt.split(/\r?\n/);
  const syms = [];
  const re =
    /^export\s+(?:default\s+)?(?:async\s+)?(?:function|const|class|interface|type)\s+([A-Za-z0-9_]+)/;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(re);
    if (m) syms.push(`${m[1]}:${i + 1}`);
  }
  return { lineCount: lines.length, syms };
}

function buildCodeMap() {
  const appFiles = walk(path.join(ROOT, "app")).filter((f) => /\.(ts|tsx)$/.test(f));
  const pages = [];
  const apis = [];

  for (const f of appFiles) {
    const r = rel(f);
    if (r.endsWith("/page.tsx") || r === "app/page.tsx") {
      const route =
        "/" +
        r
          .replace(/^app\//, "")
          .replace(/\/?page\.tsx$/, "")
          .replace(/\([^/]+\)\/?/g, "")
          .replace(/\/$/, "");
      pages.push(`- \`${route || "/"}\` → \`${r}\``);
    } else if (r.endsWith("/route.ts") || r.endsWith("/route.tsx")) {
      const route =
        "/" +
        r
          .replace(/^app\//, "")
          .replace(/\/route\.tsx?$/, "");
      const txt = fs.readFileSync(f, "utf8");
      const methods = ["GET", "POST", "PATCH", "PUT", "DELETE"].filter((m) =>
        new RegExp(`export\\s+(?:async\\s+)?function\\s+${m}\\b|export\\s+\\{[^}]*\\b${m}\\b`).test(txt)
      );
      apis.push(`- \`${route}\` [${methods.join(",") || "handler"}] → \`${r}\``);
    }
  }
  pages.sort();
  apis.sort();

  const srcDirs = ["components", "hooks", "utils"];
  const allSrc = srcDirs
    .flatMap((d) => walk(path.join(ROOT, d)))
    .filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes("__tests__"));

  const largeFiles = [];
  const utilIndex = [];

  for (const f of allSrc) {
    const r = rel(f);
    const txt = fs.readFileSync(f, "utf8");
    const { lineCount, syms } = extractExports(txt);
    if (lineCount >= 450) {
      largeFiles.push({ r, lineCount, syms });
    }
    if (r.startsWith("utils/")) {
      const shown = syms.slice(0, 8).join(", ") + (syms.length > 8 ? ` (+${syms.length - 8})` : "");
      utilIndex.push(`- \`${r}\` (${lineCount}L): ${shown || "(internal)"}`);
    }
  }

  largeFiles.sort((a, b) => b.lineCount - a.lineCount);
  utilIndex.sort();

  const largeSection = largeFiles.map(({ r, lineCount, syms }) => {
    const shown = syms.slice(0, 12).join(", ") + (syms.length > 12 ? ` (+${syms.length - 12})` : "");
    return `- \`${r}\` (${lineCount}L): ${shown || "(default/internal)"}`;
  });

  return [
    "# Rankr Code Map (Auto-generated via `npm run map`)",
    "",
    "> Read this on demand to jump straight to exact files & symbol line numbers instead of broad directory scans.",
    "",
    `## Page Routes (${pages.length})`,
    ...pages,
    "",
    `## API & Route Handlers (${apis.length})`,
    ...apis,
    "",
    `## Large Files (>=450L) — Read Targeted Line Ranges Only (${largeFiles.length})`,
    ...largeSection,
    "",
    `## Utils Symbol Index (${utilIndex.length})`,
    ...utilIndex,
    "",
  ].join("\n");
}

function buildDbSchemaMap() {
  const dbTypesPath = path.join(ROOT, "types", "database.ts");
  const lines = fs.existsSync(dbTypesPath)
    ? fs.readFileSync(dbTypesPath, "utf8").split(/\r?\n/)
    : [];

  const decls = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^export\s+(interface|type)\s+([A-Za-z0-9_]+)/);
    if (!m) continue;
    const kind = m[1];
    const name = m[2];
    let end = i;
    const fields = [];
    if (kind === "interface") {
      for (let j = i + 1; j < lines.length; j++) {
        if (/^\}/.test(lines[j])) {
          end = j;
          break;
        }
        const fm = lines[j].match(/^\s{2}([a-zA-Z0-9_]+)\??:/);
        if (fm) fields.push(fm[1]);
      }
    }
    const fieldPreview =
      fields.length > 0
        ? ` — \`${fields.slice(0, 10).join("`, `")}\`${fields.length > 10 ? ` (+${fields.length - 10})` : ""}`
        : "";
    decls.push(`- **${name}** (\`types/database.ts:L${i + 1}${end > i ? `-L${end + 1}` : ""}\`)${fieldPreview}`);
  }

  const migDir = path.join(ROOT, "supabase", "migrations");
  const migs = fs.existsSync(migDir)
    ? fs
        .readdirSync(migDir)
        .filter((f) => f.endsWith(".sql"))
        .sort()
    : [];
  const recentMigs = migs.slice(-15).map((f) => `- \`supabase/migrations/${f}\``);

  return [
    "# Rankr DB Schema & Types Map (Auto-generated via `npm run map`)",
    "",
    "> Read this on demand instead of dumping full `types/database.ts` or running live `list_tables` lookups.",
    "",
    `## Exported DB Interfaces & Types (${decls.length} in \`types/database.ts\`, ${lines.length}L)`,
    ...decls,
    "",
    `## Latest SQL Migrations (${migs.length} total; showing last ${recentMigs.length})`,
    ...recentMigs,
    "",
    "## Key Schema Invariants",
    "- Public author attribution: `public_profiles` table (trigger-synced from `profiles` via `067_public_profiles_table.sql`).",
    "- Precomputed SoloQ summaries on `riot_player_stats`: `solo_top_prio_by_role`, `solo_champs_by_role`, `solo_role_counts` (`065`).",
    "- RLS-only `SECURITY DEFINER` helpers live in `private` schema (`066`); intentional authenticated RPCs remain in `public`.",
    "- `draftday_*` tables/functions belong to `feat/draftday` on the same Supabase project — never drop them.",
    "",
  ].join("\n");
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const codeMap = buildCodeMap();
const dbMap = buildDbSchemaMap();

const codeOut = path.join(OUT_DIR, "code-map.md");
const dbOut = path.join(OUT_DIR, "db-schema.md");
fs.writeFileSync(codeOut, codeMap, "utf8");
fs.writeFileSync(dbOut, dbMap, "utf8");

console.log(
  `MAP OK | code-map.md (${codeMap.split("\n").length}L, ${(Buffer.byteLength(codeMap) / 1024).toFixed(1)}KB) | db-schema.md (${dbMap.split("\n").length}L, ${(Buffer.byteLength(dbMap) / 1024).toFixed(1)}KB)`
);
