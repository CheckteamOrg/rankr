#!/usr/bin/env node
/**
 * Ultra-terse verification runner for coding agents.
 * Runs tsc, eslint, and vitest (and optional --build) in one call and emits:
 *   - 1 single line on full PASS
 *   - Only the failing stage + first 30 actionable lines on failure
 *
 * Usage:
 *   npm run check                (tsc + lint + test)
 *   npm run check -- --tsc       (tsc only)
 *   npm run check -- --test      (vitest only)
 *   npm run check -- --build     (tsc + lint + test + next build)
 */
import { spawnSync } from "node:child_process";

const args = new Set(process.argv.slice(2));
const explicit = args.has("--tsc") || args.has("--lint") || args.has("--test");
const runTsc = explicit ? args.has("--tsc") : true;
const runLint = explicit ? args.has("--lint") : true;
const runTest = explicit ? args.has("--test") : true;
const runBuild = args.has("--build");

const isWin = process.platform === "win32";
const MAX_ERR_LINES = 30;

function exec(bin, binArgs) {
  const cmd = isWin ? `${bin}.cmd` : bin;
  const t0 = Date.now();
  const res = spawnSync(cmd, binArgs, {
    cwd: process.cwd(),
    encoding: "utf8",
    shell: isWin,
  });
  return {
    status: res.status ?? 1,
    ms: Date.now() - t0,
    stdout: res.stdout || "",
    stderr: res.stderr || "",
  };
}

function trimLines(text, max = MAX_ERR_LINES) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  if (lines.length <= max) return lines.join("\n");
  return [...lines.slice(0, max), `... (+${lines.length - max} more lines)`].join("\n");
}

const summary = [];
const failures = [];

if (runTsc) {
  const r = exec("npx", ["tsc", "--noEmit"]);
  if (r.status === 0) {
    summary.push(`tsc: 0 (${r.ms}ms)`);
  } else {
    const out = `${r.stdout}\n${r.stderr}`;
    const count = (out.match(/error TS\d+:/g) || []).length;
    summary.push(`tsc: FAIL (${count || "?"} errs)`);
    failures.push(`=== TSC FAIL ===\n${trimLines(out)}`);
  }
}

if (runLint) {
  const r = exec("npm", ["run", "lint"]);
  const out = `${r.stdout}\n${r.stderr}`;
  const warnMatch = out.match(/(\d+)\s+warnings?/);
  const warnings = warnMatch ? Number(warnMatch[1]) : 0;
  if (r.status === 0) {
    summary.push(`lint: 0 (${warnings}w, ${r.ms}ms)`);
  } else {
    summary.push(`lint: FAIL`);
    failures.push(`=== LINT FAIL ===\n${trimLines(out)}`);
  }
}

if (runTest) {
  const r = exec("npm", ["test"]);
  const out = `${r.stdout}\n${r.stderr}`;
  const cleanOut = out.replace(/\x1b\[[0-9;]*m/g, "");
  const passMatch = cleanOut.match(/Tests\s+(\d+)\s+passed\s+\((\d+)\)/);
  if (r.status === 0) {
    const label = passMatch ? `${passMatch[1]}/${passMatch[2]}` : "ok";
    summary.push(`test: ${label} (${r.ms}ms)`);
  } else {
    summary.push(`test: FAIL`);
    failures.push(`=== TEST FAIL ===\n${trimLines(cleanOut)}`);
  }
}

if (runBuild && failures.length === 0) {
  const r = exec("npm", ["run", "build"]);
  if (r.status === 0) {
    summary.push(`build: ok (${(r.ms / 1000).toFixed(1)}s)`);
  } else {
    summary.push(`build: FAIL`);
    failures.push(`=== BUILD FAIL ===\n${trimLines(`${r.stdout}\n${r.stderr}`)}`);
  }
}

if (failures.length === 0) {
  console.log(`PASS | ${summary.join(" | ")}`);
  process.exit(0);
} else {
  console.log(`FAIL | ${summary.join(" | ")}`);
  for (const f of failures) console.log(f);
  process.exit(1);
}
