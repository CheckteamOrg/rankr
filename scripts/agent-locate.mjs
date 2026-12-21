#!/usr/bin/env node
/**
 * Fast, UTF-8, PowerShell-safe regex search across Rankr source files.
 * Automatically excludes node_modules, .next, temp, .igotchu, and lockfiles.
 *
 * Usage:
 *   npm run locate -- "buildOverlayBracketRounds"
 *   npm run locate -- "window\.confirm" components
 */
import fs from "node:fs";
import path from "node:path";

const rawArgs = process.argv.slice(2);
if (rawArgs.length === 0 || rawArgs[0] === "--help" || rawArgs[0] === "-h") {
  console.log('Usage: npm run locate -- "<regex>" [subdir] [--max=40] [--cs]');
  process.exit(0);
}

let pattern = "";
let subdir = "";
let maxHits = 40;
let caseSensitive = false;

for (const arg of rawArgs) {
  if (arg === "--cs") caseSensitive = true;
  else if (arg.startsWith("--max=")) maxHits = Math.max(1, Number(arg.slice(6)) || 40);
  else if (!pattern) pattern = arg;
  else if (!subdir) subdir = arg;
}

let regex;
try {
  regex = new RegExp(pattern, caseSensitive ? "" : "i");
} catch (err) {
  console.error(`Invalid regex "${pattern}": ${err.message}`);
  process.exit(2);
}

const ROOT = process.cwd();
const DEFAULT_DIRS = ["app", "components", "hooks", "utils", "types", "scripts", "supabase"];
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "temp", ".igotchu"]);
const VALID_EXT = /\.(ts|tsx|js|mjs|cjs|sql|css|json|md)$/;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const st = fs.statSync(dir);
  if (st.isFile()) {
    out.push(dir);
    return out;
  }
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(ent.name)) continue;
    if (ent.name === "package-lock.json") continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, out);
    else if (VALID_EXT.test(ent.name)) out.push(full);
  }
  return out;
}

const roots = subdir ? [path.join(ROOT, subdir)] : DEFAULT_DIRS.map((d) => path.join(ROOT, d));
const files = roots.flatMap((r) => walk(r));

const hits = [];
let totalMatches = 0;

for (const f of files) {
  const txt = fs.readFileSync(f, "utf8");
  if (!regex.test(txt)) continue;
  const rel = path.relative(ROOT, f).replace(/\\/g, "/");
  const lines = txt.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (regex.test(lines[i])) {
      totalMatches++;
      if (hits.length < maxHits) {
        hits.push(`${rel}:${i + 1}: ${lines[i].trim().slice(0, 120)}`);
      }
    }
  }
}

if (totalMatches === 0) {
  console.log(`0 matches for /${pattern}/${caseSensitive ? "" : "i"}`);
  process.exit(0);
}

for (const h of hits) console.log(h);
if (totalMatches > hits.length) {
  console.log(`... showing ${hits.length} of ${totalMatches} matches (pass --max=N or narrow subdir)`);
}
