import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL =
  process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const RIOT_API_KEY = process.env.RIOT_API_KEY?.trim();

const MATCH_COUNT = Math.min(
  200,
  Math.max(5, Number(process.env.DEEP_SYNC_MATCH_COUNT ?? "200"))
);
const MAX_AGE_DAYS = 365;

if (!SUPABASE_URL || !SUPABASE_KEY || !RIOT_API_KEY) {
  console.error(
    "Missing required env vars: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RIOT_API_KEY"
  );
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// Sliding window rate limiter: max 95 requests per 121s (safe under 100 / 120s dev key)
const WINDOW_MS = 121_000;
const MAX_REQS_PER_WINDOW = 95;
const reqTimestamps = [];

async function paceRequest() {
  while (true) {
    const now = Date.now();
    while (reqTimestamps.length > 0 && now - reqTimestamps[0] >= WINDOW_MS) {
      reqTimestamps.shift();
    }
    if (reqTimestamps.length < MAX_REQS_PER_WINDOW) {
      reqTimestamps.push(now);
      return;
    }
    const waitMs = Math.max(1000, WINDOW_MS - (now - reqTimestamps[0]) + 250);
    console.log(`[rate-limit] pausing ${Math.ceil(waitMs / 1000)}s...`);
    await new Promise((r) => setTimeout(r, waitMs));
  }
}

class RiotAuthError extends Error {}

async function riotFetch(url) {
  for (let attempt = 0; attempt < 5; attempt++) {
    await paceRequest();
    const res = await fetch(url, {
      headers: { "X-Riot-Token": RIOT_API_KEY },
    });
    if (res.status === 401 || res.status === 403) {
      const text = await res.text().catch(() => "");
      throw new RiotAuthError(
        `Riot ${res.status}: RIOT_API_KEY expired or unauthorized (${text.slice(0, 120)})`
      );
    }
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get("Retry-After") ?? "30");
      const waitSec = Math.max(2, Math.ceil(retryAfter) + 2);
      console.warn(`[429] Retry-After ${waitSec}s on ${url}`);
      await new Promise((r) => setTimeout(r, waitSec * 1000));
      continue;
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Riot ${res.status}: ${text.slice(0, 120)}`);
    }
    return res.json();
  }
  throw new Error("Exceeded 429 retries");
}

function parseRiotId(raw) {
  const trimmed = raw.trim();
  const idx = trimmed.indexOf("#");
  if (idx === -1) return { gameName: trimmed, tagLine: "NA1" };
  return {
    gameName: trimmed.slice(0, idx).trim(),
    tagLine: trimmed.slice(idx + 1).trim() || "NA1",
  };
}

const versions = await (
  await fetch("https://ddragon.leagueoflegends.com/api/versions.json")
).json();
const ddVersion = versions[0];
const champData = await (
  await fetch(
    `https://ddragon.leagueoflegends.com/cdn/${ddVersion}/data/en_US/champion.json`
  )
).json();

const champIdMap = new Map();
for (const c of Object.values(champData.data ?? {})) {
  champIdMap.set(Number(c.key), c.id);
}

const { data: seasons } = await supabase
  .from("seasons")
  .select(
    "id, name, is_active, is_archived, enabled_features, created_at, stats_provider, stats_sheet_id, stats_sheet_gids"
  )
  .order("created_at", { ascending: false });
const activeSeasons = (seasons ?? []).filter((s) => {
  if (!Boolean(s.is_active) || Boolean(s.is_archived)) return false;
  const feats = s.enabled_features;
  if (feats && typeof feats === "object" && feats.scouting === false) {
    return false;
  }
  return true;
});
const targetSeasons = activeSeasons;
const targetSeasonIds = targetSeasons.map((s) => s.id).filter(Boolean);
if (targetSeasonIds.length === 0) {
  console.log("[info] No active seasons with Scouting enabled — skipping Riot deep sync.");
  process.exit(0);
}

const { data: divisions } =
  targetSeasonIds.length > 0
    ? await supabase
        .from("divisions")
        .select("id, season_id")
        .in("season_id", targetSeasonIds)
    : { data: [] };
const divSeasonById = new Map(
  (divisions ?? []).map((d) => [d.id, d.season_id])
);
const divIds = new Set(divSeasonById.keys());

const { data: teams } = await supabase
  .from("teams")
  .select("id, division_id, roster, captain");
const seasonTeams = (teams ?? []).filter((t) => divIds.has(t.division_id));

const deepSyncedAtByKey = new Map();
const STATS_PAGE_SIZE = 1000;
for (let from = 0; ; from += STATS_PAGE_SIZE) {
  const { data: existingRows, error: existingErr } = await supabase
    .from("riot_player_stats")
    .select("player_key, deep_synced_at")
    .order("player_key", { ascending: true })
    .range(from, from + STATS_PAGE_SIZE - 1);
  if (existingErr) {
    console.warn("[warn] failed to load deep_synced_at list:", existingErr.message);
    break;
  }
  const batch = existingRows ?? [];
  for (const r of batch) {
    deepSyncedAtByKey.set(
      r.player_key,
      r.deep_synced_at ? Date.parse(r.deep_synced_at) : 0
    );
  }
  if (batch.length < STATS_PAGE_SIZE) break;
}

const players = [];
for (const team of seasonTeams) {
  const roster = Array.isArray(team.roster) ? team.roster : [];
  for (const slot of roster) {
    const name = typeof slot === "string" ? slot : slot?.name;
    const role = typeof slot === "object" && slot?.role ? slot.role : null;
    const altAccounts =
      typeof slot === "object" && Array.isArray(slot?.alt_accounts)
        ? slot.alt_accounts.map((a) => String(a).trim()).filter(Boolean)
        : [];
    if (!name || !name.trim()) continue;
    const clean = name.trim();
    players.push({
      playerKey: clean.toLowerCase(),
      riotId: clean,
      altAccounts,
      seasonId: divSeasonById.get(team.division_id) ?? null,
      divisionId: team.division_id,
      teamId: team.id,
      role,
    });
  }
}

// Process un-synced or oldest-synced players first so interrupted runs resume cleanly
players.sort(
  (a, b) =>
    (deepSyncedAtByKey.get(a.playerKey) ?? 0) -
    (deepSyncedAtByKey.get(b.playerKey) ?? 0)
);

console.log(
  `Starting deep sync for ${players.length} players (${MATCH_COUNT} games, ${MAX_AGE_DAYS}d window)...`
);

const startTimeSec = Math.floor(
  (Date.now() - MAX_AGE_DAYS * 86_400_000) / 1000
);

const TIER_SCORES = {
  CHALLENGER: 10000,
  GRANDMASTER: 9000,
  MASTER: 8000,
  DIAMOND: 7000,
  EMERALD: 6000,
  PLATINUM: 5000,
  GOLD: 4000,
  SILVER: 3000,
  BRONZE: 2000,
  IRON: 1000,
};
const DIV_SCORES = { I: 400, II: 300, III: 200, IV: 100 };

function rankScore(entry) {
  if (!entry || !entry.tier) return -1;
  const tierVal = TIER_SCORES[String(entry.tier).toUpperCase()] ?? 0;
  const divVal = DIV_SCORES[String(entry.rank ?? "").toUpperCase()] ?? 0;
  return tierVal + divVal + (entry.leaguePoints ?? 0);
}

for (let idx = 0; idx < players.length; idx++) {
  const p = players[idx];
  const nowIso = new Date().toISOString();
  const { gameName, tagLine } = parseRiotId(p.riotId);

  try {
    const account = await riotFetch(
      `https://americas.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(
        gameName
      )}/${encodeURIComponent(tagLine)}`
    );
    const puuid = account.puuid;

    const accountSources = [{ puuid, riotId: p.riotId }];
    const seenPuuids = new Set([puuid]);
    for (const altId of p.altAccounts ?? []) {
      if (!altId || altId.toLowerCase() === p.riotId.toLowerCase()) continue;
      const altParsed = parseRiotId(altId);
      try {
        const altAccount = await riotFetch(
          `https://americas.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(
            altParsed.gameName
          )}/${encodeURIComponent(altParsed.tagLine)}`
        );
        if (altAccount?.puuid && !seenPuuids.has(altAccount.puuid)) {
          seenPuuids.add(altAccount.puuid);
          accountSources.push({ puuid: altAccount.puuid, riotId: altId });
        }
      } catch (altErr) {
        if (altErr instanceof RiotAuthError) throw altErr;
        console.warn(`  [skip alt ${altId}] ${altErr.message}`);
      }
    }

    let soloEntry;
    const masterySumMap = new Map();
    for (const src of accountSources) {
      try {
        const entries = await riotFetch(
          `https://na1.api.riotgames.com/lol/league/v4/entries/by-puuid/${encodeURIComponent(
            src.puuid
          )}`
        );
        const srcSolo = Array.isArray(entries)
          ? entries.find((e) => e.queueType === "RANKED_SOLO_5x5")
          : undefined;
        if (srcSolo && rankScore(srcSolo) > rankScore(soloEntry)) {
          soloEntry = srcSolo;
        }
      } catch (rankErr) {
        if (rankErr instanceof RiotAuthError) throw rankErr;
      }

      const masteryRaw = await riotFetch(
        `https://na1.api.riotgames.com/lol/champion-mastery/v4/champion-masteries/by-puuid/${encodeURIComponent(
          src.puuid
        )}`
      ).catch((mErr) => {
        if (mErr instanceof RiotAuthError) throw mErr;
        return [];
      });
      for (const m of Array.isArray(masteryRaw) ? masteryRaw : []) {
        const championName =
          champIdMap.get(m.championId) ?? String(m.championId);
        const prev = masterySumMap.get(championName);
        if (prev) {
          prev.championPoints += m.championPoints ?? 0;
          prev.championLevel = Math.max(
            prev.championLevel ?? 0,
            m.championLevel ?? 0
          );
        } else {
          masterySumMap.set(championName, {
            championName,
            championLevel: m.championLevel ?? 0,
            championPoints: m.championPoints ?? 0,
          });
        }
      }
    }

    const mastery_top4 = [...masterySumMap.values()]
      .sort((a, b) => b.championPoints - a.championPoints)
      .slice(0, 4);

    async function fetchMatchIds(targetPuuid, typeParam) {
      const ids = [];
      for (let start = 0; start < MATCH_COUNT; start += 100) {
        const count = Math.min(100, MATCH_COUNT - start);
        const typeQuery = typeParam ? `type=${typeParam}&` : "";
        const page = await riotFetch(
          `https://americas.api.riotgames.com/lol/match/v5/matches/by-puuid/${encodeURIComponent(
            targetPuuid
          )}/ids?${typeQuery}start=${start}&count=${count}&startTime=${startTimeSec}`
        );
        if (!Array.isArray(page) || page.length === 0) break;
        ids.push(...page);
        if (page.length < count) break;
      }
      return ids;
    }

    const { data: existingPlayerRow } = await supabase
      .from("riot_player_stats")
      .select("matches")
      .eq("player_key", p.playerKey)
      .maybeSingle();
    const prevMatches = Array.isArray(existingPlayerRow?.matches)
      ? existingPlayerRow.matches
      : [];
    const prevCutoffMs =
      prevMatches.length >= MATCH_COUNT
        ? [...prevMatches]
            .map((m) => m.gameCreation ?? 0)
            .sort((a, b) => b - a)[MATCH_COUNT - 1] ?? 0
        : 0;

    const matchesMap = new Map(
      prevMatches
        .filter((m) => (m.gameCreation ?? 0) >= startTimeSec * 1000)
        .map((m) => [m.matchId, m])
    );
    let fetchedNew = 0;
    for (const src of accountSources) {
      let srcIds = await fetchMatchIds(src.puuid, "ranked");
      if (srcIds.length === 0) {
        srcIds = await fetchMatchIds(src.puuid, null);
      }
      for (const matchId of srcIds) {
        if (matchesMap.has(matchId)) {
          if (prevCutoffMs > 0) break;
          continue;
        }
        try {
          const matchData = await riotFetch(
            `https://americas.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(
              matchId
            )}`
          );
          fetchedNew += 1;
          if (
            prevCutoffMs > 0 &&
            (matchData.info?.gameCreation ?? 0) < prevCutoffMs
          ) {
            break;
          }
          const me = matchData.info.participants.find(
            (x) => x.puuid === src.puuid
          );
        if (!me || matchData.info.gameDuration < 180) continue;

        const allies = matchData.info.participants.filter(
          (x) => x.teamId === me.teamId
        );
        const teamKills = allies.reduce((s, x) => s + x.kills, 0);
        const teamDamage = allies.reduce(
          (s, x) => s + x.totalDamageDealtToChampions,
          0
        );
        const teamGold = allies.reduce((s, x) => s + x.goldEarned, 0);
        const opp = me.teamPosition
          ? matchData.info.participants.find(
              (x) => x.teamId !== me.teamId && x.teamPosition === me.teamPosition
            )
          : undefined;
        const meCs = me.totalMinionsKilled + me.neutralMinionsKilled;
        const oppCs = opp
          ? opp.totalMinionsKilled + opp.neutralMinionsKilled
          : undefined;

        const bans = [];
        for (const t of matchData.info.teams ?? []) {
          for (const b of t.bans ?? []) {
            if (b.championId > 0) {
              const cn = champIdMap.get(b.championId);
              if (cn) bans.push(cn);
            }
          }
        }

          matchesMap.set(matchData.metadata.matchId, {
            matchId: matchData.metadata.matchId,
            gameCreation: matchData.info.gameCreation,
            gameDuration: matchData.info.gameDuration,
            gameVersion: matchData.info.gameVersion,
            queueId: matchData.info.queueId,
            win: me.win,
            championName: me.championName,
            teamId: me.teamId,
            teamPosition: me.teamPosition,
            champLevel: me.champLevel,
            kills: me.kills,
            deaths: me.deaths,
            assists: me.assists,
            cs: meCs,
            totalDamageDealtToChampions: me.totalDamageDealtToChampions,
            totalDamageTaken: me.totalDamageTaken,
            damageSelfMitigated: me.damageSelfMitigated,
            damageDealtToObjectives: me.damageDealtToObjectives,
            damageDealtToTurrets: me.damageDealtToTurrets,
            timeCCingOthers: me.timeCCingOthers,
            goldEarned: me.goldEarned,
            visionScore: me.visionScore,
            wardsPlaced: me.wardsPlaced,
            wardsKilled: me.wardsKilled,
            controlWardsBought: me.visionWardsBoughtInGame,
            teamKills,
            teamDamage,
            teamGold,
            opponentChampion: opp?.championName,
            goldDiff: opp ? me.goldEarned - opp.goldEarned : undefined,
            csDiff: oppCs !== undefined ? meCs - oppCs : undefined,
            soloKills: me.challenges?.soloKills,
            firstBlood: Boolean(me.firstBloodKill || me.firstBloodAssist),
            bans,
            flashKey:
              me.summoner1Id === 4
                ? "D"
                : me.summoner2Id === 4
                ? "F"
                : undefined,
          });
        } catch (e) {
          console.warn(`  [skip match ${matchId}] ${e.message}`);
        }
      }
    }

    const matches = [...matchesMap.values()]
      .sort((a, b) => (b.gameCreation ?? 0) - (a.gameCreation ?? 0))
      .slice(0, MATCH_COUNT);

function computeSoloTopPrioByRole(matches, masteryTop4) {
  const roleMap = {
    top: "TOP",
    jungle: "JUNGLE",
    mid: "MIDDLE",
    bot: "BOTTOM",
    support: "UTILITY",
  };
  const positioned = matches.filter((m) => Boolean(m.teamPosition));
  const masteryMap = new Map();
  for (const m of masteryTop4 ?? []) {
    masteryMap.set(String(m.championName ?? "").toLowerCase(), Number(m.championPoints ?? 0));
  }
  const byRole = {};
  for (const [roleKey, targetPos] of Object.entries(roleMap)) {
    const scoped =
      positioned.length > 0
        ? matches.filter((m) => String(m.teamPosition ?? "").toUpperCase() === targetPos)
        : matches;
    const champMap = new Map();
    for (const m of scoped) {
      const cur = champMap.get(m.championName) ?? { games: 0, wins: 0 };
      cur.games += 1;
      if (m.win) cur.wins += 1;
      champMap.set(m.championName, cur);
    }
    const champs = [...champMap.entries()]
      .map(([name, val]) => ({ name, games: val.games, wins: val.wins }))
      .sort((a, b) => b.games - a.games || b.wins - a.wins)
      .slice(0, 7);
    const totalGames = champs.reduce((s, c) => s + c.games, 0);
    if (totalGames < 12 || champs.length < 2) {
      byRole[roleKey] = null;
      continue;
    }
    const sortedCounts = champs.map((c) => c.games).sort((a, b) => a - b);
    const median = sortedCounts[Math.floor(sortedCounts.length / 2)];
    const scored = [];
    for (const c of champs) {
      if (c.games < 4) continue;
      const wr = c.wins / c.games;
      if (wr < 0.45) continue;
      const share = c.games / totalGames;
      if (share < 0.14) continue;
      const relToMedian = median > 0 ? c.games / median : 1;
      const wrScore = (wr - 0.5) * 1.5;
      const pts = masteryMap.get(c.name.toLowerCase()) ?? 0;
      const masteryBonus =
        pts >= 100_000
          ? Math.min(0.25, 0.1 + Math.max(0, Math.log10(pts / 100_000)) * 0.15)
          : 0;
      const score = share * 2.5 + Math.min(2.2, relToMedian) * 0.35 + wrScore + masteryBonus;
      if (score >= 1.15) scored.push({ name: c.name, score });
    }
    scored.sort((a, b) => b.score - a.score);
    byRole[roleKey] = scored[0]?.name ?? null;
  }
  return byRole;
}

function computeSoloRoleCounts(matches) {
  const valid = new Set(["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"]);
  const counts = {};
  for (const m of matches) {
    const pos = String(m.teamPosition || "").toUpperCase();
    if (!valid.has(pos)) continue;
    counts[pos] = (counts[pos] || 0) + 1;
  }
  return counts;
}

function computeSoloChampsByRole(matches, limit = 7) {
  const roleToPos = {
    top: "TOP",
    jungle: "JUNGLE",
    mid: "MIDDLE",
    bot: "BOTTOM",
    support: "UTILITY",
  };
  const positioned = matches.filter((m) => Boolean(m.teamPosition));
  const byRole = {};
  for (const [roleKey, targetPos] of Object.entries(roleToPos)) {
    const scoped =
      positioned.length > 0
        ? matches.filter((m) => String(m.teamPosition || "").toUpperCase() === targetPos)
        : matches;
    const champMap = new Map();
    for (const m of scoped) {
      if (!m.championName) continue;
      const cur = champMap.get(m.championName) ?? { games: 0, wins: 0 };
      cur.games += 1;
      if (m.win) cur.wins += 1;
      champMap.set(m.championName, cur);
    }
    byRole[roleKey] = [...champMap.entries()]
      .map(([name, val]) => ({
        name,
        games: val.games,
        wins: val.wins,
        winRate: Math.round((val.wins / val.games) * 10000) / 100,
      }))
      .sort((a, b) => b.games - a.games || b.wins - a.wins)
      .slice(0, limit);
  }
  return byRole;
}

const { error } = await supabase.from("riot_player_stats").upsert(
      {
        player_key: p.playerKey,
        riot_id: `${account.gameName}#${account.tagLine}`,
        puuid,
        season_id: p.seasonId,
        division_id: p.divisionId,
        team_id: p.teamId,
        role: p.role,
        solo_tier: soloEntry?.tier ?? null,
        solo_rank: soloEntry?.rank ?? null,
        solo_lp: soloEntry?.leaguePoints ?? null,
        solo_wins: soloEntry?.wins ?? null,
        solo_losses: soloEntry?.losses ?? null,
        matches,
        mastery_top4,
        solo_top_prio_by_role: computeSoloTopPrioByRole(matches, mastery_top4),
        solo_champs_by_role: computeSoloChampsByRole(matches, 7),
        solo_role_counts: computeSoloRoleCounts(matches),
        deep_synced_at: nowIso,
        sync_error: null,
        synced_at: nowIso,
      },
      { onConflict: "player_key" }
    );
    if (error) throw new Error(error.message);

    console.log(
      `[${idx + 1}/${players.length}] ${p.riotId} OK — ${matches.length}G (${fetchedNew} new), mastery ${mastery_top4
        .map((m) => m.championName)
        .join("/")}`
    );
  } catch (err) {
    if (err instanceof RiotAuthError) {
      console.error(
        "::error::RIOT_API_KEY expired or unauthorized (HTTP 401/403). Regenerate your key at https://developer.riotgames.com/ and update the RIOT_API_KEY repository secret."
      );
      process.exit(1);
    }
    console.error(`[${idx + 1}/${players.length}] ${p.riotId} ERR: ${err.message}`);
  }
}

// Lightweight mastery-only pass for unrostered subs with >= 2 games across all active seasons.
// Uses only 2 Riot API calls per sub (account-v1 + champion-mastery-v4, no Match-v5 calls)
// and stores mastery_top4 for Runback splash tie-breakers without clobbering any historical rows.
for (const activeSeason of targetSeasons) {
if (activeSeason?.id) {
  const RIOT_REGIONAL = ["https:", "", "americas.api.riotgames.com"].join("/");
  const RIOT_PLATFORM = ["https:", "", "na1.api.riotgames.com"].join("/");

  const rosteredKeySet = new Set();
  for (const p of players) {
    rosteredKeySet.add(p.playerKey.replace(/\s+#/g, "#"));
    for (const alt of p.altAccounts ?? []) {
      const cleanAlt = alt.trim().replace(/\s+#/g, "#").toLowerCase();
      if (cleanAlt) {
        rosteredKeySet.add(cleanAlt);
      }
    }
  }

  function parseSimpleCsv(csvText) {
    const rows = [];
    let row = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < csvText.length; i++) {
      const ch = csvText[i];
      if (ch === '"') {
        if (inQuotes && csvText[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        row.push(cur);
        cur = "";
      } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
        if (ch === "\r" && csvText[i + 1] === "\n") i++;
        row.push(cur);
        cur = "";
        if (row.some((c) => c.trim().length > 0)) rows.push(row);
        row = [];
      } else {
        cur += ch;
      }
    }
    if (cur.length > 0 || row.length > 0) {
      row.push(cur);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
    }
    return rows;
  }

  const subCounts = new Map();
  const seenSubGameKeys = new Set();
  const recordSubAppearance = (rawName, rawRole, rawGameId) => {
    const cleanName = String(rawName ?? "").trim();
    if (!cleanName || !cleanName.includes("#")) return;
    const normKey = cleanName.replace(/\s+#/g, "#").toLowerCase();
    if (rosteredKeySet.has(normKey)) return;
    const gid = String(rawGameId ?? "").trim();
    if (gid) {
      const dedupKey = `${gid}::${normKey}`;
      if (seenSubGameKeys.has(dedupKey)) return;
      seenSubGameKeys.add(dedupKey);
    }
    const cur = subCounts.get(normKey) ?? {
      playerKey: normKey,
      riotId: cleanName.replace(/\s+#/g, "#"),
      games: 0,
      roleCounts: new Map(),
    };
    cur.games += 1;
    const rk = String(rawRole ?? "").trim().toLowerCase();
    if (rk) cur.roleCounts.set(rk, (cur.roleCounts.get(rk) ?? 0) + 1);
    subCounts.set(normKey, cur);
  };

  const useGoogleSheet =
    activeSeason.stats_provider === "google_sheet" &&
    Boolean(activeSeason.stats_sheet_id) &&
    Array.isArray(activeSeason.stats_sheet_gids) &&
    activeSeason.stats_sheet_gids.length > 0;

  if (useGoogleSheet) {
    // Scan Google Sheet CSV tabs for google_sheet seasons
    const SHEETS_HOST = ["https:", "", "docs.google.com"].join("/");
    for (const gid of activeSeason.stats_sheet_gids) {
      const cleanGid = String(gid ?? "").trim();
      if (!cleanGid) continue;
      try {
        const csvRes = await fetch(
          `${SHEETS_HOST}/spreadsheets/d/${encodeURIComponent(
            activeSeason.stats_sheet_id
          )}/export?format=csv&gid=${encodeURIComponent(cleanGid)}`
        );
        if (!csvRes.ok) {
          console.warn(`[warn] sheet gid ${cleanGid} HTTP ${csvRes.status}`);
          continue;
        }
        const rows = parseSimpleCsv(await csvRes.text());
        if (rows.length < 2) continue;
        const hdr = rows[0].map((x) => x.trim().toLowerCase());
        const pIdx = hdr.findIndex(
          (x) => x.includes("player") || x.includes("summoner") || x === "name"
        );
        const rIdx = hdr.findIndex((x) => x === "role" || x === "position");
        const gIdx = hdr.findIndex(
          (x) => x.includes("game id") || x === "game_id" || x === "gameid"
        );
        if (pIdx === -1) continue;
        for (let i = 1; i < rows.length; i++) {
          const cols = rows[i];
          recordSubAppearance(
            cols[pIdx],
            rIdx !== -1 ? cols[rIdx] : "",
            gIdx !== -1 ? cols[gIdx] : `sheet_${cleanGid}_${i}`
          );
        }
      } catch (sheetErr) {
        console.warn(
          `[warn] failed to scan sheet gid ${cleanGid} for subs:`,
          sheetErr.message
        );
      }
    }
  } else {
    // Paginate league_game_participants in 1,000-row chunks (avoid PostgREST 1,000-row cap)
    const PAGE_SIZE = 1000;
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data: partRows, error: partErr } = await supabase
        .from("league_game_participants")
        .select("game_id, player_name, role")
        .eq("season_id", activeSeason.id)
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (partErr) {
        console.warn(
          "[warn] failed to load unrostered subs from league_game_participants:",
          partErr.message
        );
        break;
      }
      const batch = partRows ?? [];
      for (const row of batch) {
        recordSubAppearance(row.player_name, row.role, row.game_id);
      }
      if (batch.length < PAGE_SIZE) break;
    }
  }

  const subsToSync = [...subCounts.values()]
    .filter((s) => s.games >= 2)
    .sort(
      (a, b) =>
        (deepSyncedAtByKey.get(a.playerKey) ?? 0) -
        (deepSyncedAtByKey.get(b.playerKey) ?? 0)
    );

  if (subsToSync.length > 0) {
    console.log(
      `Starting mastery-only sync for ${subsToSync.length} unrostered sub(s) (>= 2 games)...`
    );
    for (let i = 0; i < subsToSync.length; i++) {
      const sub = subsToSync[i];
      const nowIso = new Date().toISOString();
      const { gameName, tagLine } = parseRiotId(sub.riotId);
      const topRole =
        [...sub.roleCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ??
        null;
      try {
        const account = await riotFetch(
          `${RIOT_REGIONAL}/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(
            gameName
          )}/${encodeURIComponent(tagLine)}`
        );
        const puuid = account.puuid;
        const masteryRaw = await riotFetch(
          `${RIOT_PLATFORM}/lol/champion-mastery/v4/champion-masteries/by-puuid/${encodeURIComponent(
            puuid
          )}/top?count=4`
        ).catch((mErr) => {
          if (mErr instanceof RiotAuthError) throw mErr;
          return [];
        });
        const mastery_top4 = (Array.isArray(masteryRaw) ? masteryRaw : [])
          .map((m) => ({
            championName: champIdMap.get(Number(m.championId)) ?? null,
            championLevel: m.championLevel ?? 0,
            championPoints: m.championPoints ?? 0,
          }))
          .filter((m) => Boolean(m.championName));

        const { data: existingRow } = await supabase
          .from("riot_player_stats")
          .select("player_key")
          .eq("player_key", sub.playerKey)
          .maybeSingle();

        if (existingRow) {
          const { error: updErr } = await supabase
            .from("riot_player_stats")
            .update({
              puuid,
              mastery_top4,
              deep_synced_at: nowIso,
              synced_at: nowIso,
            })
            .eq("player_key", sub.playerKey);
          if (updErr) throw new Error(updErr.message);
        } else {
          const { error: insErr } = await supabase
            .from("riot_player_stats")
            .upsert(
              {
                player_key: sub.playerKey,
                riot_id: `${account.gameName}#${account.tagLine}`,
                puuid,
                season_id: activeSeason.id,
                division_id: null,
                team_id: null,
                role: topRole,
                matches: [],
                mastery_top4,
                solo_champs_by_role: {},
                solo_role_counts: {},
                deep_synced_at: nowIso,
                sync_error: null,
                synced_at: nowIso,
              },
              { onConflict: "player_key" }
            );
          if (insErr) throw new Error(insErr.message);
        }
        console.log(
          `[sub ${i + 1}/${subsToSync.length}] ${sub.riotId} (${sub.games} games) OK — mastery ${mastery_top4
            .map((m) => m.championName)
            .join("/")}`
        );
      } catch (err) {
        if (err instanceof RiotAuthError) {
          console.error(
            "::error::RIOT_API_KEY expired or unauthorized (HTTP 401/403)."
          );
          process.exit(1);
        }
        console.error(
          `[sub ${i + 1}/${subsToSync.length}] ${sub.riotId} ERR: ${err.message}`
        );
      }
    }
  }
}
}
