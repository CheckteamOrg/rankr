import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllPages } from "@/utils/supabasePagination";
import { getLatestDdragonVersion } from "@/utils/riotApi";
import { normalizeChampionKey } from "@/utils/formatters";
import {
  loadUniqueSheetRows,
  SCDL_SHEET_ID,
  type SheetSourceConfig,
} from "@/utils/leagueStats";

export interface DraftImportEntry {
  gameId: string;
  matchLabel: string;
  url: string;
  reason?: string;
}

export interface DraftImportSummary {
  totalSheetGames: number;
  alreadyCompleteCount: number;
  imported: DraftImportEntry[];
  manualReview: DraftImportEntry[];
  warnings: DraftImportEntry[];
  unmatched: { gameId: string; matchLabel: string }[];
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normTeam(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const DRAFT_SEGMENT_RE = /^[A-Za-z0-9_-]{1,80}$/;

export function sanitizeDraftPathSegment(
  raw: string | undefined | null
): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!DRAFT_SEGMENT_RE.test(trimmed)) return null;
  return trimmed;
}

function normUrl(url: string): string {
  return url.trim().replace(/\/+$/, "").toLowerCase();
}

async function buildChampionNormalizer() {
  const ver = await getLatestDdragonVersion();
  const res = await fetch(
    `https://ddragon.leagueoflegends.com/cdn/${ver}/data/en_US/champion.json`,
    { next: { revalidate: 86400 }, signal: AbortSignal.timeout(10000) }
  );
  const dd = (await res.json()) as {
    data: Record<string, { id: string; key: string; name: string }>;
  };

  const byKey = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const champ of Object.values(dd.data)) {
    byKey.set(String(champ.key), champ.id);
    byName.set(normalizeChampionKey(champ.id), champ.id);
    byName.set(normalizeChampionKey(champ.name), champ.id);
  }

  return (raw: unknown): string | null => {
    if (raw == null) return null;
    if (typeof raw === "number") return byKey.get(String(raw)) ?? String(raw);
    const s = String(raw).trim();
    if (!s || /^none$/i.test(s)) return null;
    if (/^\d+$/.test(s)) return byKey.get(s) ?? s;
    return byName.get(normalizeChampionKey(s)) ?? s;
  };
}

function parseScheduleDraftLinks(html: string): {
  byRoundAndTeams: Map<string, string>;
  byTeamsOnly: Map<string, string[]>;
} {
  const byRoundAndTeams = new Map<string, string>();
  const byTeamsOnly = new Map<string, string[]>();
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  let baronRound = 0;
  let dragonRound = 0;

  for (const rowMatch of rows) {
    const trHtml = rowMatch[1];
    const cells = [...trHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(
      (m) => m[1]
    );
    if (cells.length === 0) continue;

    cells.forEach((cellHtml, idx) => {
      const txt = stripTags(cellHtml);
      const rm = txt.match(/ROUND\s*(\d+)/i);
      if (rm) {
        const rNum = Number(rm[1]);
        if (idx < cells.length / 2) baronRound = rNum;
        else dragonRound = rNum;
      }
    });

    for (let idx = 0; idx < cells.length; idx++) {
      const urlMatch = cells[idx].match(
        /href="https:\/\/www\.google\.com\/url\?q=([^&"]+)/i
      );
      const url = urlMatch ? decodeURIComponent(urlMatch[1]) : null;
      if (!url) continue;

      const isLeft = idx < cells.length / 2;
      const startCol = isLeft ? 0 : Math.floor(cells.length / 2);
      const roundNum = isLeft ? baronRound : dragonRound;

      const textCells = cells
        .slice(startCol, idx)
        .map((c) => stripTags(c))
        .filter(
          (t) =>
            t &&
            !/^(vs|draft|\d+)$/i.test(t) &&
            !/^round\s*\d+/i.test(t)
        );
      if (textCells.length >= 2) {
        const n1 = normTeam(textCells[0]);
        const n2 = normTeam(textCells[textCells.length - 1]);
        if (roundNum > 0) {
          byRoundAndTeams.set(`${roundNum}::${n1}::${n2}`, url);
          byRoundAndTeams.set(`${roundNum}::${n2}::${n1}`, url);
        }
        const pairKey = [n1, n2].sort().join("::");
        const list = byTeamsOnly.get(pairKey) ?? [];
        if (!list.includes(url)) list.push(url);
        byTeamsOnly.set(pairKey, list);
      }
    }
  }

  return { byRoundAndTeams, byTeamsOnly };
}

async function fetchLowBudgetDraft(
  url: string,
  normalizeChamp: (raw: unknown) => string | null
) {
  const u = new URL(url);
  const parts = u.pathname.split("/").filter(Boolean);

  if (parts[0] === "fearless" && parts[1]) {
    const fearlessId = sanitizeDraftPathSegment(parts[1]);
    if (!fearlessId) throw new Error("Invalid lowbudgetlcs fearless id");
    const fRes = await fetch(
      `https://backend.lowbudgetlcs.com/draft/api/pastFearless/${encodeURIComponent(fearlessId)}`,
      { cache: "no-store", signal: AbortSignal.timeout(10000) }
    );
    if (!fRes.ok) throw new Error(`lowbudgetlcs fearless API ${fRes.status}`);
    const fJson = (await fRes.json()) as {
      draftLobbyCodes?: string[];
      team1Picks?: string[];
      team2Picks?: string[];
      team1Bans?: string[];
      team2Bans?: string[];
    };
    const lobbyCode = sanitizeDraftPathSegment(fJson?.draftLobbyCodes?.[0]);
    if (lobbyCode) {
      const dRes = await fetch(
        `https://backend.lowbudgetlcs.com/draft/api/pastDraft/${encodeURIComponent(lobbyCode)}`,
        { cache: "no-store", signal: AbortSignal.timeout(10000) }
      );
      if (dRes.ok) {
        const dJson = (await dRes.json()) as {
          isValid?: boolean;
          draftState?: {
            blueBans?: string[];
            redBans?: string[];
            bluePicks?: string[];
            redPicks?: string[];
          };
        };
        if (dJson?.isValid && dJson?.draftState) {
          const ds = dJson.draftState;
          return {
            blueBans: (ds.blueBans ?? []).map(normalizeChamp).filter(Boolean) as string[],
            redBans: (ds.redBans ?? []).map(normalizeChamp).filter(Boolean) as string[],
            bluePicks: (ds.bluePicks ?? []).map(normalizeChamp).filter(Boolean) as string[],
            redPicks: (ds.redPicks ?? []).map(normalizeChamp).filter(Boolean) as string[],
          };
        }
      }
    }
    if (Array.isArray(fJson?.team1Picks)) {
      return {
        blueBans: (fJson.team1Bans ?? []).map(normalizeChamp).filter(Boolean) as string[],
        redBans: (fJson.team2Bans ?? []).map(normalizeChamp).filter(Boolean) as string[],
        bluePicks: (fJson.team1Picks ?? []).map(normalizeChamp).filter(Boolean) as string[],
        redPicks: (fJson.team2Picks ?? []).map(normalizeChamp).filter(Boolean) as string[],
      };
    }
    throw new Error("Empty pastFearless response");
  }

  for (const rawCode of parts) {
    const code = sanitizeDraftPathSegment(rawCode);
    if (!code) continue;
    const res = await fetch(
      `https://backend.lowbudgetlcs.com/draft/api/pastDraft/${encodeURIComponent(code)}`,
      { cache: "no-store", signal: AbortSignal.timeout(10000) }
    );
    if (!res.ok) continue;
    const json = (await res.json()) as {
      isValid?: boolean;
      draftState?: {
        blueBans?: string[];
        redBans?: string[];
        bluePicks?: string[];
        redPicks?: string[];
      };
    };
    if (json?.isValid && json?.draftState) {
      const ds = json.draftState;
      const bluePicks = (ds.bluePicks ?? []).map(normalizeChamp).filter(Boolean) as string[];
      const redPicks = (ds.redPicks ?? []).map(normalizeChamp).filter(Boolean) as string[];
      if (bluePicks.length >= 5 && redPicks.length >= 5) {
        return {
          blueBans: (ds.blueBans ?? []).map(normalizeChamp).filter(Boolean) as string[],
          redBans: (ds.redBans ?? []).map(normalizeChamp).filter(Boolean) as string[],
          bluePicks,
          redPicks,
        };
      }
    }
  }
  throw new Error("No completed draftState found for lowbudgetlcs link");
}

async function fetchDraftifyDraft(
  url: string,
  normalizeChamp: (raw: unknown) => string | null
) {
  const u = new URL(url);
  const parts = u.pathname.split("/").filter(Boolean);
  const seriesId = sanitizeDraftPathSegment(parts[parts.length - 1]);
  if (!seriesId) throw new Error("Invalid draftify series id");
  const gameNum = Number(u.searchParams.get("game") ?? "1") || 1;
  const res = await fetch(
    `https://draftify.lol/api/series/${encodeURIComponent(seriesId)}/results`,
    { cache: "no-store", signal: AbortSignal.timeout(10000) }
  );
  if (!res.ok) throw new Error(`draftify API ${res.status}`);
  const json = (await res.json()) as {
    games?: {
      number?: number;
      bans?: { blue?: unknown[]; red?: unknown[] };
      picks?: { blue?: unknown[]; red?: unknown[] };
    }[];
  };
  const game =
    (json.games ?? []).find((g) => Number(g.number) === gameNum) ??
    json.games?.[0];
  if (!game) throw new Error("No game in draftify results");

  const extractIds = (arr: unknown[] | undefined): string[] =>
    (Array.isArray(arr) ? arr : [])
      .map((x) => {
        if (x && typeof x === "object") {
          const obj = x as { championId?: unknown; id?: unknown };
          return normalizeChamp(obj.championId ?? obj.id);
        }
        return normalizeChamp(x);
      })
      .filter((x): x is string => Boolean(x));

  return {
    blueBans: extractIds(game.bans?.blue),
    redBans: extractIds(game.bans?.red),
    bluePicks: extractIds(game.picks?.blue),
    redPicks: extractIds(game.picks?.red),
  };
}

export async function importMissingDraftsForSeason(
  config: SheetSourceConfig | undefined,
  supabase: SupabaseClient
): Promise<DraftImportSummary> {
  const isLegacy45 =
    !config ||
    !config.seasonSlug ||
    config.seasonSlug === "season-4-5" ||
    config.seasonSlug.includes("4-5");
  const sheetId =
    config?.sheetId?.trim() || (isLegacy45 ? SCDL_SHEET_ID : "");
  const scheduleGid =
    config?.scheduleGid?.trim() || (isLegacy45 ? "728267243" : "");

  if (!sheetId || !scheduleGid) {
    throw new Error(
      "Missing Stats Sheet ID or Schedule / Draft Links Tab GID on this season (configure in Admin → Seasons)."
    );
  }
  if (!/^[a-zA-Z0-9_-]{10,120}$/.test(sheetId) || !/^\d+$/.test(scheduleGid)) {
    throw new Error("Invalid Google Sheet ID or Schedule Tab GID format.");
  }

  const [uniqueRows, existingRes, normalizeChamp] = await Promise.all([
    loadUniqueSheetRows({ ...config, bypassCache: true }),
    fetchAllPages((from, to) =>
      supabase.from("match_drafts").select("game_id, source_url").range(from, to)
    ),
    buildChampionNormalizer(),
  ]);

  const existingGameIds = new Set<string>();
  const usedSourceUrls = new Map<string, string>();
  for (const row of existingRes.data ?? []) {
    const gid = String(row.game_id ?? "").trim();
    if (!gid) continue;
    existingGameIds.add(gid);
    const src = row.source_url ? normUrl(String(row.source_url)) : "";
    if (src && !usedSourceUrls.has(src)) {
      usedSourceUrls.set(src, gid);
    }
  }

  const gamesById = new Map<
    string,
    {
      gameId: string;
      matchLabel: string;
      roundNum: number;
      blueTeam: string;
      redTeam: string;
      playedChamps: Set<string>;
    }
  >();

  for (const r of uniqueRows) {
    if (!r.gameId) continue;
    const entry = gamesById.get(r.gameId) ?? {
      gameId: r.gameId,
      matchLabel: r.matchLabel || r.gameId,
      roundNum: Number(r.matchLabel.match(/Round\s*(\d+)/i)?.[1] ?? 0),
      blueTeam: "",
      redTeam: "",
      playedChamps: new Set<string>(),
    };
    if (r.side === "Blue" && r.teamName) entry.blueTeam = r.teamName;
    if (r.side === "Red" && r.teamName) entry.redTeam = r.teamName;
    if (r.champion) entry.playedChamps.add(normalizeChampionKey(r.champion));
    gamesById.set(r.gameId, entry);
  }

  const totalSheetGames = gamesById.size;
  const missingGames = [...gamesById.values()].filter(
    (g) => !existingGameIds.has(g.gameId)
  );
  const alreadyCompleteCount = totalSheetGames - missingGames.length;

  if (missingGames.length === 0) {
    return {
      totalSheetGames,
      alreadyCompleteCount,
      imported: [],
      manualReview: [],
      warnings: [],
      unmatched: [],
    };
  }

  const schedRes = await fetch(
    `https://docs.google.com/spreadsheets/d/${sheetId}/htmlview/sheet?gid=${scheduleGid}`,
    { cache: "no-store", signal: AbortSignal.timeout(10000) }
  );
  if (!schedRes.ok) {
    throw new Error(
      `Failed to fetch Schedule Tab (${schedRes.status}) from Google Sheets.`
    );
  }
  const { byRoundAndTeams, byTeamsOnly } = parseScheduleDraftLinks(
    await schedRes.text()
  );

  const imported: DraftImportEntry[] = [];
  const manualReview: DraftImportEntry[] = [];
  const warnings: DraftImportEntry[] = [];
  const unmatched: { gameId: string; matchLabel: string }[] = [];
  const upsertMap = new Map<string, Record<string, unknown>>();

  for (const g of missingGames) {
    let url =
      g.roundNum > 0
        ? byRoundAndTeams.get(
            `${g.roundNum}::${normTeam(g.blueTeam)}::${normTeam(g.redTeam)}`
          )
        : undefined;
    if (!url && g.roundNum === 0) {
      manualReview.push({
        gameId: g.gameId,
        matchLabel: g.matchLabel,
        url: "",
        reason:
          "Playoff game: no link in the Schedule tab. Paste its draft link in the box above to get pick order",
      });
      continue;
    }
    if (!url) {
      const pairKey = [normTeam(g.blueTeam), normTeam(g.redTeam)]
        .sort()
        .join("::");
      const candidates = byTeamsOnly.get(pairKey) ?? [];
      if (candidates.length === 1) url = candidates[0];
    }

    if (!url) {
      unmatched.push({ gameId: g.gameId, matchLabel: g.matchLabel });
      continue;
    }

    const normalizedUrl = normUrl(url);
    const existingOwner = usedSourceUrls.get(normalizedUrl);
    if (existingOwner && existingOwner !== g.gameId) {
      warnings.push({
        gameId: g.gameId,
        matchLabel: g.matchLabel,
        url,
        reason: `Duplicate draft URL (already used by game ${existingOwner})`,
      });
      continue;
    }

    let parsedHost = "";
    try {
      const parsedUrl = new URL(url);
      if (parsedUrl.protocol === "https:" || parsedUrl.protocol === "http:") {
        parsedHost = parsedUrl.hostname.toLowerCase();
      }
    } catch {
      parsedHost = "";
    }

    if (parsedHost === "drafter.lol" || parsedHost.endsWith(".drafter.lol")) {
      manualReview.push({
        gameId: g.gameId,
        matchLabel: g.matchLabel,
        url,
        reason: "drafter.lol blocks automated server fetches",
      });
      continue;
    }

    try {
      let parsed: {
        blueBans: string[];
        redBans: string[];
        bluePicks: string[];
        redPicks: string[];
      };
      if (
        parsedHost === "lowbudgetlcs.com" ||
        parsedHost.endsWith(".lowbudgetlcs.com")
      ) {
        parsed = await fetchLowBudgetDraft(url, normalizeChamp);
      } else if (
        parsedHost === "draftify.lol" ||
        parsedHost.endsWith(".draftify.lol")
      ) {
        parsed = await fetchDraftifyDraft(url, normalizeChamp);
      } else {
        manualReview.push({
          gameId: g.gameId,
          matchLabel: g.matchLabel,
          url,
          reason: "Unsupported draft site domain",
        });
        continue;
      }

      const allPicks = [...parsed.bluePicks, ...parsed.redPicks];
      if (parsed.bluePicks.length !== 5 || parsed.redPicks.length !== 5) {
        warnings.push({
          gameId: g.gameId,
          matchLabel: g.matchLabel,
          url,
          reason: `Incomplete picks (${parsed.bluePicks.length} Blue + ${parsed.redPicks.length} Red)`,
        });
        continue;
      }

      const overlap = allPicks.filter((c) =>
        g.playedChamps.has(normalizeChampionKey(c))
      ).length;
      if (g.playedChamps.size >= 8 && overlap < 7) {
        warnings.push({
          gameId: g.gameId,
          matchLabel: g.matchLabel,
          url,
          reason: `Pick mismatch (${overlap}/10 draft picks match played champions — wrong link?)`,
        });
        continue;
      }

      const allBans = [...parsed.blueBans, ...parsed.redBans];
      const seenBans = new Set<string>();
      const dupBans: string[] = [];
      for (const b of allBans) {
        const k = normalizeChampionKey(b);
        if (!k || k === "nothing" || k === "none") continue;
        if (seenBans.has(k)) dupBans.push(b);
        else seenBans.add(k);
      }
      const pickKeySet = new Set([
        ...g.playedChamps,
        ...allPicks.map(normalizeChampionKey),
      ]);
      const bannedAndPicked = allBans.filter((b) =>
        pickKeySet.has(normalizeChampionKey(b))
      );
      if (dupBans.length > 0 || bannedAndPicked.length > 0) {
        warnings.push({
          gameId: g.gameId,
          matchLabel: g.matchLabel,
          url,
          reason:
            bannedAndPicked.length > 0
              ? `Invalid draft: banned & picked in same game (${bannedAndPicked.join(", ")})`
              : `Invalid draft: duplicate ban(s) (${dupBans.join(", ")})`,
        });
        continue;
      }

      usedSourceUrls.set(normalizedUrl, g.gameId);
      upsertMap.set(g.gameId, {
        game_id: g.gameId,
        season_id: config?.seasonId ?? null,
        blue_team: g.blueTeam || "Blue",
        red_team: g.redTeam || "Red",
        blue_bans: parsed.blueBans,
        red_bans: parsed.redBans,
        blue_picks: parsed.bluePicks,
        red_picks: parsed.redPicks,
        source_url: url,
        updated_at: new Date().toISOString(),
      });
      imported.push({ gameId: g.gameId, matchLabel: g.matchLabel, url });
    } catch (err) {
      warnings.push({
        gameId: g.gameId,
        matchLabel: g.matchLabel,
        url,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const upsertRows = [...upsertMap.values()];
  if (upsertRows.length > 0) {
    const { error } = await supabase
      .from("match_drafts")
      .upsert(upsertRows, { onConflict: "game_id" });
    if (error) {
      throw new Error(`Supabase upsert error: ${error.message}`);
    }
  }

  return {
    totalSheetGames,
    alreadyCompleteCount,
    imported,
    manualReview,
    warnings,
    unmatched,
  };
}

/**
 * Fetch all games from a pasted lowbudgetlcs.com (single or /fearless/ series)
 * or draftify.lol URL, match them to missing games in the season by played
 * champions, and upsert into `match_drafts`.
 */
export async function importDraftsFromUrls(
  urls: string[],
  config: SheetSourceConfig | undefined,
  supabase: SupabaseClient
): Promise<DraftImportSummary> {
  const [uniqueRows, existingRes, normalizeChamp] = await Promise.all([
    loadUniqueSheetRows({ ...config, bypassCache: true }),
    fetchAllPages((from, to) =>
      supabase.from("match_drafts").select("game_id").range(from, to)
    ),
    buildChampionNormalizer(),
  ]);

  const existingGameIds = new Set<string>(
    (existingRes.data ?? [])
      .map((r) => String(r.game_id ?? "").trim())
      .filter(Boolean)
  );

  const gamesById = new Map<
    string,
    {
      gameId: string;
      matchLabel: string;
      blueTeam: string;
      redTeam: string;
      playedChamps: Set<string>;
    }
  >();

  for (const r of uniqueRows) {
    if (!r.gameId) continue;
    const entry = gamesById.get(r.gameId) ?? {
      gameId: r.gameId,
      matchLabel: r.matchLabel || r.gameId,
      blueTeam: "",
      redTeam: "",
      playedChamps: new Set<string>(),
    };
    if (r.side === "Blue" && r.teamName) entry.blueTeam = r.teamName;
    if (r.side === "Red" && r.teamName) entry.redTeam = r.teamName;
    if (r.champion) entry.playedChamps.add(normalizeChampionKey(r.champion));
    gamesById.set(r.gameId, entry);
  }

  const totalSheetGames = gamesById.size;
  const missingGames = [...gamesById.values()].filter(
    (g) => !existingGameIds.has(g.gameId)
  );
  const alreadyCompleteCount = totalSheetGames - missingGames.length;

  const imported: DraftImportSummary["imported"] = [];
  const manualReview: DraftImportSummary["manualReview"] = [];
  const warnings: DraftImportSummary["warnings"] = [];

  type ParsedDraftItem = {
    url: string;
    blueBans: string[];
    redBans: string[];
    bluePicks: string[];
    redPicks: string[];
  };
  const parsedDrafts: ParsedDraftItem[] = [];

  for (const rawUrl of urls.map((u) => u.trim()).filter(Boolean)) {
    let host = "";
    let u: URL;
    try {
      u = new URL(rawUrl);
      host = u.hostname.toLowerCase();
    } catch {
      warnings.push({ gameId: "", matchLabel: rawUrl, url: rawUrl, reason: "Invalid URL" });
      continue;
    }

    if (host === "drafter.lol" || host.endsWith(".drafter.lol")) {
      manualReview.push({
        gameId: "",
        matchLabel: rawUrl,
        url: rawUrl,
        reason: "drafter.lol blocks automated server fetches — use the 3B console script",
      });
      continue;
    }

    try {
      if (host === "lowbudgetlcs.com" || host.endsWith(".lowbudgetlcs.com")) {
        const parts = u.pathname.split("/").filter(Boolean);
        if (parts[0] === "fearless" && parts[1]) {
          const fearlessId = sanitizeDraftPathSegment(parts[1]);
          if (!fearlessId) throw new Error("Invalid lowbudgetlcs fearless id");
          const fRes = await fetch(
            `https://backend.lowbudgetlcs.com/draft/api/pastFearless/${encodeURIComponent(fearlessId)}`,
            { cache: "no-store", signal: AbortSignal.timeout(10000) }
          );
          if (!fRes.ok) throw new Error(`lowbudgetlcs fearless API ${fRes.status}`);
          const fJson = (await fRes.json()) as { draftLobbyCodes?: string[] };
          const codes = fJson?.draftLobbyCodes ?? [];
          for (const rawCode of codes) {
            const code = sanitizeDraftPathSegment(rawCode);
            if (!code) continue;
            const dRes = await fetch(
              `https://backend.lowbudgetlcs.com/draft/api/pastDraft/${encodeURIComponent(code)}`,
              { cache: "no-store", signal: AbortSignal.timeout(10000) }
            );
            if (!dRes.ok) continue;
            const dJson = (await dRes.json()) as {
              isValid?: boolean;
              draftState?: {
                blueBans?: string[];
                redBans?: string[];
                bluePicks?: string[];
                redPicks?: string[];
              };
            };
            const ds = dJson?.draftState;
            if (dJson?.isValid && ds) {
              const bluePicks = (ds.bluePicks ?? []).map(normalizeChamp).filter(Boolean) as string[];
              const redPicks = (ds.redPicks ?? []).map(normalizeChamp).filter(Boolean) as string[];
              if (bluePicks.length === 5 && redPicks.length === 5) {
                parsedDrafts.push({
                  url: `https://draft.lowbudgetlcs.com/fearless/${parts[1]}/${code}`,
                  blueBans: (ds.blueBans ?? []).map(normalizeChamp).filter(Boolean) as string[],
                  redBans: (ds.redBans ?? []).map(normalizeChamp).filter(Boolean) as string[],
                  bluePicks,
                  redPicks,
                });
              }
            }
          }
        } else {
          const parsed = await fetchLowBudgetDraft(rawUrl, normalizeChamp);
          parsedDrafts.push({ url: rawUrl, ...parsed });
        }
      } else if (host === "draftify.lol" || host.endsWith(".draftify.lol")) {
        const parts = u.pathname.split("/").filter(Boolean);
        const seriesId = sanitizeDraftPathSegment(parts[parts.length - 1]);
        if (!seriesId) throw new Error("Invalid draftify series id");
        const explicitGame = u.searchParams.get("game");
        const res = await fetch(
          `https://draftify.lol/api/series/${encodeURIComponent(seriesId)}/results`,
          { cache: "no-store", signal: AbortSignal.timeout(10000) }
        );
        if (!res.ok) throw new Error(`draftify API ${res.status}`);
        const json = (await res.json()) as {
          games?: {
            number?: number;
            bans?: { blue?: unknown[]; red?: unknown[] };
            picks?: { blue?: unknown[]; red?: unknown[] };
          }[];
        };
        const toIds = (arr: unknown[] | undefined): string[] =>
          (Array.isArray(arr) ? arr : [])
            .map((x) => {
              if (x && typeof x === "object") {
                const obj = x as { championId?: unknown; id?: unknown };
                return normalizeChamp(obj.championId ?? obj.id);
              }
              return normalizeChamp(x);
            })
            .filter((x): x is string => Boolean(x));

        const targetGames = explicitGame
          ? (json.games ?? []).filter((g) => Number(g.number) === Number(explicitGame))
          : json.games ?? [];
        for (const g of targetGames) {
          const bluePicks = toIds(g.picks?.blue);
          const redPicks = toIds(g.picks?.red);
          if (bluePicks.length === 5 && redPicks.length === 5) {
            parsedDrafts.push({
              url: `https://draftify.lol/draft/${seriesId}?game=${g.number ?? 1}`,
              blueBans: toIds(g.bans?.blue),
              redBans: toIds(g.bans?.red),
              bluePicks,
              redPicks,
            });
          }
        }
      } else {
        manualReview.push({
          gameId: "",
          matchLabel: rawUrl,
          url: rawUrl,
          reason: "Unsupported draft site domain",
        });
      }
    } catch (err) {
      warnings.push({
        gameId: "",
        matchLabel: rawUrl,
        url: rawUrl,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const upsertRows: {
    game_id: string;
    season_id: string | null;
    blue_team: string;
    red_team: string;
    blue_bans: string[];
    red_bans: string[];
    blue_picks: string[];
    red_picks: string[];
    source_url: string;
    updated_at: string;
  }[] = [];
  const remainingMissing = [...missingGames];

  for (const d of parsedDrafts) {
    const allPicks = [...d.bluePicks, ...d.redPicks];
    let bestIdx = -1;
    let bestScore = 0;
    for (let i = 0; i < remainingMissing.length; i++) {
      const g = remainingMissing[i];
      const overlap = allPicks.filter((c) =>
        g.playedChamps.has(normalizeChampionKey(c))
      ).length;
      if (overlap > bestScore) {
        bestScore = overlap;
        bestIdx = i;
      }
    }
    if (bestIdx < 0 || bestScore < 7) {
      warnings.push({
        gameId: "",
        matchLabel: d.url,
        url: d.url,
        reason: `No missing game matched (${bestScore}/10 picks overlap)`,
      });
      continue;
    }
    const matched = remainingMissing.splice(bestIdx, 1)[0];
    upsertRows.push({
      game_id: matched.gameId,
      season_id: config?.seasonId ?? null,
      blue_team: matched.blueTeam || "Blue",
      red_team: matched.redTeam || "Red",
      blue_bans: d.blueBans,
      red_bans: d.redBans,
      blue_picks: d.bluePicks,
      red_picks: d.redPicks,
      source_url: d.url,
      updated_at: new Date().toISOString(),
    });
    imported.push({
      gameId: matched.gameId,
      matchLabel: matched.matchLabel,
      url: d.url,
    });
  }

  if (upsertRows.length > 0) {
    const { error } = await supabase
      .from("match_drafts")
      .upsert(upsertRows, { onConflict: "game_id" });
    if (error) {
      throw new Error(`Supabase upsert error: ${error.message}`);
    }
  }

  return {
    totalSheetGames,
    alreadyCompleteCount,
    imported,
    manualReview,
    warnings,
    unmatched: remainingMissing.map((g) => ({
      gameId: g.gameId,
      matchLabel: g.matchLabel,
    })),
  };
}
