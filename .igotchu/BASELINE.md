# Engineering Baseline

> What good engineering means for THIS project, and what every developer and coding agent must
> consistently consider. Generated 2026-12-15T14:39:16+00:00 from the check catalog and repository evidence;
> the agent and developer refine it. Material changes are recorded as ADRs in `decisions/`.
> Check definitions: `igc.py checks --id <ID>` (acceptance criteria, evidence, references).

## 1. Project-specific implementation standards

Fill each applicable area with concrete, repo-specific rules (cite the file that shows the pattern).
Delete areas that do not apply. Prefer "follow `src/x.ts` pattern" over generic advice.

- Architecture & module boundaries: Next.js 15 App Router monolith (`app/`, `components/`, `utils/`). Keep `Schedules` (`/schedules`) in `components/HeaderNav.tsx`, `My Content` at `/my-content`, and admin content log at `/admin/published-content`.
- Input validation & DTO boundaries: Route all ranking/tierlist/blog mutations through `app/api/publish/route.ts` (`utils/publish/{permissions,overlays,blog,rankings,mutations}.ts`) with server-side content moderation (`utils/contentModerationServer.ts`) and URL sanitization (`utils/sanitizeUrl.ts`). Use shared `requireAdminOrOperator` / `parseJsonBody` (`utils/apiAuth.ts`) on admin/operator API routes.
- Authentication & authorization (where enforced, default-deny?): Session refresh runs globally in `middleware.ts` (`utils/supabase/middleware.ts`). Server routes enforce auth/RBAC via `getServerAuthContext()` (`utils/supabase/serverAuth.ts`). RLS-only `SECURITY DEFINER` helpers live in Postgres `private` schema (`066_private_rls_helpers.sql`). Tournament Lobby Codes must remain strictly gated on both server and client to admins, league operators, and assigned team captains.
- Data access & transactions: Use `createClient` / `createPublicClient` / `createServiceClient` / `tryCreateServiceClient` (`utils/supabase/server.ts`). Public views must use `public_profiles` (`utils/publicProfiles.ts`), never raw `profiles` rows. Preserve existing Supabase table/column/storage bucket names. Keep `cacheControl: "31536000"` on Supabase Storage uploads.
- Error handling & API error contract: Return structured `NextResponse.json({ error: ... }, { status })` without leaking stack traces; avoid empty `catch {}` blocks in API routes. Enforce explicit `AbortSignal.timeout` on outbound HTTP calls.
- Configuration & secrets: Never commit `.env*` or print secret values; document all required env vars in `.env.example` (and Riot Tournament-V5 setup in `docs/RIOT_TOURNAMENT_V5_SETUP.md`).
- Testing & verification expectations: Run `Set-Location D:\Rankr; npx.cmd tsc --noEmit`, `npm run lint`, `npm test`, and `npm run build` before pushing (automated in `.github/workflows/ci.yml`). For UI/stats/RBAC changes, run `npm run audit:visual`, `npm run audit:perf`, `npm run audit:functional`, or `npm run audit:all -- --prod`.
- Performance budgets / limits: Use `utils/statsLinks.ts` with `prefetch={false}` on dense stats cards/tables to preserve `?season=...&div=...` without triggering unneeded RSC prefetches.
- Deployment & migration rules: Additive DDL via Supabase MCP `apply_migration`; destructive/`DROP` migrations via `npx supabase db push`. Always run Next.js/tsc commands from `D:\Rankr` (capital `R`) on Windows.
- Product & ethics invariants: Stats/awards are strictly celebratory (no underperformer-shaming per Riot API policy); never abbreviate game counts as `(#G)` in viewer prose; always list `<League> <Season> • <Division>` in headers/metadata/OG cards.

## 2. Applicable checks by requirement level

### Mandatory

| Check | Severity at stake | Part | Status |
|---|---|---|---|
| AI-PI-001 Untrusted content is separated from instructions (prompt injection) | major | A | implemented |
| AI-OUT-001 Model output is treated as untrusted | major | A | implemented |
| AI-COST-001 Model usage is bounded (tokens, input size, rate, spend) | major | A | implemented |
| AI-REL-001 Model calls handle timeouts, rate limits and provider failure | major | A | agent-guided |
| AI-LOOP-001 Autonomous agent loops enforce bounded iterations and circuit breakers | blocker | A | agent-guided |
| BE-AUTH-001 Every non-public route requires authentication | blocker | A | implemented |
| BE-AUTH-002 Unauthenticated requests are rejected at runtime | blocker | B | implemented |
| BE-AUTHZ-001 Object-level authorization (ownership) is enforced | blocker | A | agent-guided |
| BE-AUTHZ-002 Function-level authorization protects privileged operations | blocker | A | agent-guided |
| BE-VAL-001 Request input is validated server-side at the boundary | major | A | implemented |
| BE-PAGE-001 List queries are bounded (pagination/limits) | major | A | implemented |
| BE-TIMEOUT-001 Outbound calls have timeouts | major | A | implemented |
| BE-TXN-001 Multi-step writes are atomic | major | A | agent-guided |
| BE-WEBHOOK-001 Inbound webhooks verify signatures | blocker | A | implemented |
| BE-WEBHOOK-002 Webhook processing handles replays, duplicates and ordering | major | A | agent-guided |
| BE-ACT-001 Server Actions and RPC endpoints enforce server-side authentication and authorization | blocker | A | implemented |
| CONTENT-001 Drafts and unpublished content are not publicly accessible | major | A | agent-guided |
| DATA-MIG-001 Migrations avoid destructive or backward-incompatible changes | major | A | implemented |
| DATA-MIG-003 Schema changes are versioned and applied by tooling | major | A | implemented |
| DATA-SCHEMA-002 Monetary values use exact types | major | A | implemented |
| DATA-BACKUP-001 Backups exist and restoration has been tested | blocker | C | designed |
| DATA-RACE-001 Read-modify-write state changes use atomic updates, row-level locks, or optimistic concurrency | blocker | A | implemented |
| DATA-VAC-001 Relational databases configure connection pool bounds and statement execution timeouts | major | A | implemented |
| FE-XSS-001 No unsanitized HTML injection | major | A | implemented |
| FE-SEC-002 Authorization is enforced server-side, not by hiding UI | blocker | A | agent-guided |
| FE-A11Y-001 Images have text alternatives | minor | A | implemented |
| FE-A11Y-002 Document language is declared | minor | A | implemented |
| FE-A11Y-003 Interactive elements are keyboard accessible | minor | A | implemented |
| FE-FORM-001 Client validation is mirrored by server validation | major | A | agent-guided |
| FS-AUTH-001 Server-rendered code paths and server actions check auth | blocker | A | implemented |
| FE-CACHE-001 RSC and edge caching do not cache user-specific or authenticated data globally | blocker | A | agent-guided |
| INF-IMDS-001 Cloud deployments enforce IMDSv2 token protection and block SSRF to metadata IP | blocker | A | implemented |
| OPS-CI-001 CI runs automated checks on every change | major | A | implemented |
| OPS-LOG-002 Logs do not contain secrets or sensitive personal data | major | A | implemented |
| OPS-ALERT-001 Alerts exist for user-impacting failures and are routed to an owner | major | C | designed |
| OPS-ROLLBACK-001 Rollback procedure exists and is compatible with migrations | major | C | designed |
| OPS-BRK-001 Outbound HTTP calls to third-party services implement circuit breakers and fallbacks | major | A | agent-guided |
| OPS-LEAK-001 Long-running event listeners, streams, and timers clean up resources on lifecycle termination | major | A | agent-guided |
| PAY-TIME-001 Payment webhook signature verification enforces timestamp tolerance against replay attacks | blocker | A | implemented |
| SEC-SECRETS-001 No hardcoded secrets in tracked files | blocker | A | implemented |
| SEC-SECRETS-002 Environment files are not committed and are git-ignored | major | A | implemented |
| SEC-SECRETS-004 No secrets exposed through client-side environment variables | blocker | A | implemented |
| SEC-INJ-001 Database queries are parameterized | blocker | A | implemented |
| SEC-INJ-002 No OS command injection | blocker | A | implemented |
| SEC-INJ-003 No dynamic code evaluation of untrusted data | blocker | A | implemented |
| SEC-DESER-001 No unsafe deserialization | blocker | A | implemented |
| SEC-TLS-001 TLS certificate verification is not disabled | major | A | implemented |
| SEC-CRYPTO-001 Security tokens use a CSPRNG and modern primitives | major | A | implemented |
| SEC-CORS-001 CORS policy is restrictive | major | A | implemented |
| SEC-CFG-001 Debug and development modes are disabled in production | major | A | implemented |
| SEC-ERR-001 Client-facing errors do not leak internals | minor | A | implemented |
| SEC-PROTO-001 Deep object merges and JSON parsing prevent prototype pollution | major | A | implemented |
| SEC-TIME-001 Secret token, signature, and password comparisons use constant-time equality checks | major | A | implemented |
| SC-DEP-001 Lockfiles are committed for every package manager | major | A | implemented |
| SC-DEP-002 No dependencies with known vulnerabilities in affected, used ranges | major | A | implemented |
| SC-CI-002 No pull_request_target workflow checks out untrusted code | blocker | A | implemented |
| SC-CI-004 No script injection from untrusted event fields | major | A | implemented |
| SC-DEP-005 Private and internal dependencies prevent dependency confusion and typosquatting | blocker | A | agent-guided |
| UNI-ERR-001 Errors are not silently swallowed | minor | A | implemented |
| UNI-VAL-001 Inputs are validated at trust boundaries | major | A | agent-guided |
| TEST-001 Automated tests exist | major | A | implemented |

### Conditionally mandatory

| Check | Severity at stake | Part | Status |
|---|---|---|---|
| AI-PRIV-001 Data sent to model providers is reviewed | major | C | designed |
| BE-IDEMP-001 Non-idempotent operations exposed to retries are idempotent | major | A | agent-guided |
| BE-CONC-001 Read-modify-write sequences are safe under concurrency | major | A | agent-guided |
| BE-API-001 Public API changes are backward compatible or versioned | minor | A | agent-guided |
| BE-GQL-001 GraphQL and flexible query endpoints enforce query depth, cost, and pagination limits | major | A | agent-guided |
| SEO-REDIR-001 Changed URLs redirect permanently | minor | A | agent-guided |
| OPS-DR-001 Disaster recovery objectives are defined and tested | major | C | designed |
| SEC-SSRF-001 Server-side requests to user-influenced URLs are restricted | major | A | implemented |
| SEC-PATH-001 File paths derived from input cannot escape their base directory | major | A | implemented |
| SEC-AUDIT-001 Security-relevant actions produce audit records | minor | A | agent-guided |

### Strongly recommended

| Check | Severity at stake | Part | Status |
|---|---|---|---|
| AI-EVAL-001 Prompts and model behaviour have an evaluation suite | major | A | implemented |
| AI-VER-001 Model identifiers and prompts are versioned | minor | A | agent-guided |
| AI-MON-001 Production AI quality, cost and drift are monitored | minor | C | designed |
| BE-ERR-001 Errors follow a consistent contract | minor | A | agent-guided |
| BE-RETRY-001 Retries are bounded, backed off and only for safe operations | major | A | agent-guided |
| BE-SHUT-001 Graceful shutdown drains in-flight work | minor | A | implemented |
| BE-HEALTH-001 Health/readiness endpoints exist | minor | A | implemented |
| SEO-META-001 Pages define unique titles and meta descriptions | minor | A | implemented |
| SEO-CRAWL-001 robots.txt exists and does not block production content | minor | A | implemented |
| SEO-CANON-001 Canonical URLs are declared for duplicate-prone pages | minor | A | implemented |
| SEO-RENDER-001 Indexable content is server-rendered or statically generated | major | A | agent-guided |
| DATA-MIG-002 Index and constraint changes do not lock large tables | major | A | implemented |
| DATA-SCHEMA-001 Invariants are enforced by database constraints | major | A | agent-guided |
| DATA-IDX-001 Foreign keys and frequent filters are indexed | minor | A | implemented |
| DATA-QUERY-001 No N+1 query patterns in request paths | minor | A | implemented |
| DATA-POOL-001 Connection usage is pooled and bounded | major | A | agent-guided |
| DATA-MIG-004 Migrations rehearsed against production-like data | minor | B | designed |
| DATA-MIG-005 Migrations on existing tables bound their lock waits | minor | A | implemented |
| FE-SEC-001 Auth tokens are not stored in web storage | major | A | implemented |
| FE-STATE-001 Async UI handles loading, empty, error and success states | minor | A | agent-guided |
| FE-ERR-001 Unexpected UI errors are contained and reported | minor | A | implemented |
| FE-A11Y-004 Automated accessibility scan passes on key pages | minor | B | designed |
| FE-PERF-001 Bundle cost is controlled | minor | A | implemented |
| FE-PERF-002 Core Web Vitals measured for key pages | minor | B | designed |
| FS-CONTRACT-001 Frontend/backend contract is typed or schema-checked | minor | A | agent-guided |
| FS-COMPAT-001 Deployments tolerate client/server version skew | minor | A | agent-guided |
| FE-ROUTE-001 Client-side routes survive deep links and refresh | minor | A | agent-guided |
| FE-HYDR-001 SSR hydration does not produce security-critical DOM mismatches | minor | A | agent-guided |
| INF-CLOUD-001 Deployed cloud configuration matches intended posture | major | C | designed |
| INF-COST-001 Cost visibility and budgets exist | minor | C | designed |
| OPS-ENV-001 Required configuration is documented | minor | A | implemented |
| OPS-ENV-002 Configuration is validated at startup | minor | A | implemented |
| OPS-LOG-001 Logging is structured and correlated | minor | A | implemented |
| OPS-OBS-001 Errors are captured by an error-tracking or alerting pipeline | major | A | implemented |
| OPS-OBS-002 Services emit metrics and traces for critical paths | minor | A | implemented |
| OPS-DEPLOY-001 Deployment is automated and repeatable | minor | A | implemented |
| OPS-RUNBOOK-001 Ownership, on-call and incident process are defined | minor | C | designed |
| OPS-SLO-001 Availability and latency expectations are explicit | minor | C | designed |
| OPS-SMOKE-001 Post-deploy smoke checks verify critical journeys | minor | B | designed |
| SEC-SECRETS-003 Git history is free of secrets | major | A | implemented |
| SEC-HDR-001 Security headers are configured | minor | A | implemented |
| SEC-HDR-002 Effective security headers verified on a running instance | minor | B | implemented |
| SEC-RATE-001 Authentication and expensive endpoints are rate-limited | major | A | implemented |
| SC-DEP-003 Dependency versions are not floating or unpinned | minor | A | implemented |
| SC-DEP-004 Automated dependency update monitoring is configured | minor | A | implemented |
| SC-CI-001 Third-party CI actions are pinned to a commit SHA | minor | A | implemented |
| SC-CI-003 Workflow token permissions are least-privilege | minor | A | implemented |
| SC-PROV-002 Automated release workflows generate cryptographically signed build provenance attestations | major | A | implemented |
| UNI-DOC-001 README explains purpose, setup, run and test | minor | A | implemented |
| UNI-LINT-001 Linting/formatting is configured | info | A | implemented |
| UNI-TYPE-001 Static type checking is enabled where the language supports it | minor | A | implemented |
| UNI-ASYNC-001 Asynchronous work is awaited or explicitly detached | minor | A | agent-guided |
| TEST-005 Critical journeys have integration or end-to-end tests | minor | A | implemented |

### Optional

| Check | Severity at stake | Part | Status |
|---|---|---|---|
| SEO-CRAWL-002 A sitemap is generated | info | A | implemented |
| SEO-SD-001 Structured data where it brings rich results | info | A | agent-guided |
| UNI-DEBT-001 Known debt markers are inventoried | info | A | implemented |

## 3. Applicability to confirm

Only weak indicators exist for these. Confirm with the developer, then move them into a level
above or record why they do not apply.

_None._

## 4. Future considerations

Relevant later, not justified for the current stage.

| Check | Severity at stake | Part | Status |
|---|---|---|---|
| BE-LOAD-001 Capacity verified against expected load | info | B | designed |
| SEO-B-001 Rendered pages pass an SEO/Lighthouse audit | info | B | designed |
| SC-BUILD-001 Release artifacts have provenance | info | C | designed |

## 5. Accepted trade-offs

Recorded in `accepted-risks.json` (machine-readable, used by audits) and explained in an ADR when
significant. Accepted issues remain visible in audits; blockers need an explicit release override.
