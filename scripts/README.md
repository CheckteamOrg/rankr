# `scripts/` — Rankr Tooling & Audit Scripts

Committed repo scripts. Run all commands from `D:\Rankr`.

## Audits (Playwright)
All audit scripts write disposable reports/screenshots to `temp/` and reuse saved login state from `local/auth/audit-auth.json`.

```powershell
# Run all audits (functional + visual + perf)
npm run audit:all -- --prod --quiet

# Run individual suites
npm run audit:functional -- --prod
npm run audit:visual -- --prod
npm run audit:perf -- --prod
npm run audit:divisionless -- --skip-build
```

Common flags:
- `--prod` — target `https://leaguerankr.com` (default: `http://localhost:3000`)
- `--base=<url>` — custom target URL
- `--login` — open interactive browser for Discord Sign-In and save `local/auth/audit-auth.json`
- `--no-auth` — run signed-out checks only
- `--only=functional,visual,perf` — subset of suites (`audit:all`)
- `--pages=<csv>` — filter routes (e.g. `home,stats,admin`)
- `--quiet` — print summary rollup + FAILs only; full logs go to `temp/<suite>-audit/run.log`
- `--help` — list all flags

## Backups & Data Maintenance
Most read `.env.local` automatically (requiring `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`).

### `backup-supabase.mjs`
Exports a timestamped JSON snapshot of Supabase data to `local/backups/`.
```powershell
node scripts/backup-supabase.mjs
```

### `cache-champion-icons.mjs` & `cache-champion-splashes.mjs`
Downloads champion icons / splash art and uploads them to the public Supabase Storage buckets (`champion-icons`, `champion-splashes`). Pass `--force` to re-upload existing assets.
```powershell
node scripts/cache-champion-icons.mjs
node scripts/cache-champion-splashes.mjs --force
```

### `riot-deep-sync.mjs`
Fetches extended Riot Match-V5 history (up to `DEEP_SYNC_MATCH_COUNT`, default `200`). Requires `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `RIOT_API_KEY` in the environment (does **not** auto-load `.env.local`).
```powershell
node scripts/riot-deep-sync.mjs
```

## Dev & Check Helpers
```powershell
npm run check                  # tsc + lint + vitest in one summary line (--tsc, --test, --build)
npm run locate -- "<regex>"    # fast symbol/pattern search
npm run map                    # refresh code/schema reference maps
node scripts/test-moderation.mjs
```

> Private local-only tools (`.rofl` extractor, Runback ZIP exporter) live in `local/` (gitignored). See `local/README.md`.
