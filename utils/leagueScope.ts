export const RESERVED_SUBDOMAINS = new Set([
  "www",
  "draftday",
  "api",
  "admin",
  "overlay",
  "static",
]);

const DEFAULT_ROOT_DOMAIN = "leaguerankr.com";
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * Resolves a league slug from an incoming `Host` header when Rankr serves
 * per-league subdomains (`<league>.leaguerankr.com`).
 * Returns `null` for the apex domain, reserved subdomains (`www`, `draftday`,
 * `api`, `admin`), localhost, or preview deployments (`*.vercel.app`).
 */
export function extractLeagueSubdomain(
  rawHost: string | null | undefined,
  rootDomain = DEFAULT_ROOT_DOMAIN
): string | null {
  if (!rawHost) return null;
  const host = rawHost.trim().toLowerCase().split(":")[0] ?? "";
  const root = rootDomain.trim().toLowerCase();
  if (!host || !root) return null;
  if (
    host === root ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.endsWith(".vercel.app")
  ) {
    return null;
  }

  const suffix = `.${root}`;
  if (!host.endsWith(suffix)) return null;

  const sub = host.slice(0, -suffix.length);
  if (!sub || sub.includes(".")) return null;
  if (RESERVED_SUBDOMAINS.has(sub)) return null;
  return SLUG_RE.test(sub) ? sub : null;
}

/**
 * Filters a list of season rows to a specific league slug when subdomain
 * multi-tenancy is active; returns all seasons unchanged when `leagueSlug` is null.
 */
export function filterSeasonsByLeagueScope<
  T extends {
    leagues?:
      | { slug?: string | null }
      | { slug?: string | null }[]
      | null;
  },
>(seasons: T[], leagueSlug: string | null | undefined): T[] {
  const target = leagueSlug?.trim().toLowerCase();
  if (!target) return seasons;
  return seasons.filter((s) => {
    const lg = Array.isArray(s.leagues) ? s.leagues[0] : s.leagues;
    return String(lg?.slug ?? "").trim().toLowerCase() === target;
  });
}
