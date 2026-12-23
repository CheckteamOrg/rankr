import { getOrComputeMemory } from "@/utils/serverMemoryCache";
import { createPublicClient } from "@/utils/supabase/server";
import { formatChampionDisplayName } from "@/utils/formatters";
import {
  loadPublicStatsContext,
  type StatsSeasonOption,
} from "@/utils/riotStatsServer";
import type { ChampionMasteryEntry } from "@/utils/riotApi";
import { fetchAllLeagueSeries, fetchLeagueSheetStats } from "@/utils/leagueStats";
import {
  buildSeasonRunback,
  type SeasonRunbackBundle,
} from "@/utils/runbackEngine";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";
import type { DivisionTheme } from "@/types/database";

export interface LoadedSeasonRunback {
  ddVersion: string;
  leagueId: string | null;
  leagueName: string;
  leagueLogoUrl: string | null;
  seasonName: string;
  seasonId: string | null;
  seasonSlug: string | null;
  isSeasonArchived: boolean;
  runbackEnabled: boolean;
  isRunbackLive: boolean;
  playerStatsEnabled: boolean;
  divisions: {
    id: string;
    name: string;
    slug: string;
    logo_url: string | null;
    theme_key: string | null;
  }[];
  divisionThemes: DivisionTheme[];
  allSeasons: StatsSeasonOption[];
  bundle: SeasonRunbackBundle;
}

const loadCachedSeasonRunback = async (
  seasonSlugKey: string,
  isExplicitSeason: boolean
): Promise<LoadedSeasonRunback> =>
  getOrComputeMemory(
    `${seasonSlugKey}::${isExplicitSeason ? "1" : "0"}`,
    {
      namespace: "season-runback",
      ttlMs: 21_600_000,
      maxEntries: 8,
      tags: ["public-stats"],
    },
    async () => {
      const rawCtx = await loadPublicStatsContext(seasonSlugKey || undefined, {
        includeRiotStats: false,
        isExplicitSeason,
      });
      const ctx = {
        ...rawCtx,
        players: rawCtx.players.map((p) => ({ ...p })),
      };
    const dbKeyToPlayerKey = new Map<string, string>();
    for (const p of ctx.players) {
      const pk = p.playerKey.toLowerCase();
      if (pk) dbKeyToPlayerKey.set(pk, pk);
      const rk = (p.riotId || "").replace(/\s+#/g, "#").trim().toLowerCase();
      if (rk) dbKeyToPlayerKey.set(rk, pk);
    }
    const lookupKeys = [...dbKeyToPlayerKey.keys()];
    const soloChampsByKey: Record<
      string,
      { name: string; teamPosition: string; games: number; wins: number }[]
    > = {};
    if (lookupKeys.length > 0) {
      const pub = createPublicClient();
      const BATCH_SIZE = 25;
      const keyBatches: string[][] = [];
      for (let i = 0; i < lookupKeys.length; i += BATCH_SIZE) {
        keyBatches.push(lookupKeys.slice(i, i + BATCH_SIZE));
      }
      const [riotBatches, rpcBatches] = await Promise.all([
        Promise.all(
          keyBatches.map((batch) =>
            pub
              .from("riot_player_stats")
              .select("player_key, mastery_top4")
              .in("player_key", batch)
              .then((res) => res.data ?? [], () => [])
          )
        ),
        Promise.all(
          keyBatches.map((batch) =>
            pub
              .rpc("get_solo_champ_counts", { p_player_keys: batch })
              .then((res) => (Array.isArray(res.data) ? res.data : []), () => [])
          )
        ),
      ]);
      const lightweightRiot = riotBatches.flat();
      const rpcCounts = rpcBatches.flat();
      if (Array.isArray(lightweightRiot)) {
        const masteryByKey = new Map<string, ChampionMasteryEntry[]>();
        for (const row of lightweightRiot) {
          if (row.player_key && Array.isArray(row.mastery_top4)) {
            const mappedPk =
              dbKeyToPlayerKey.get(String(row.player_key).toLowerCase()) ??
              String(row.player_key).toLowerCase();
            masteryByKey.set(
              mappedPk,
              (row.mastery_top4 as ChampionMasteryEntry[]).map((m) => ({
                ...m,
                championName: formatChampionDisplayName(m.championName),
              }))
            );
          }
        }
        for (const p of ctx.players) {
          const m = masteryByKey.get(p.playerKey.toLowerCase());
          if (m && m.length > 0) {
            p.masteryTop4 = m;
          }
        }
      }
      if (Array.isArray(rpcCounts)) {
        for (const row of rpcCounts as {
          player_key: string;
          champion_name: string;
          team_position: string;
          games: number;
          wins: number;
        }[]) {
          const mappedPk =
            dbKeyToPlayerKey.get(String(row.player_key).toLowerCase()) ??
            String(row.player_key).toLowerCase();
          if (!soloChampsByKey[mappedPk]) soloChampsByKey[mappedPk] = [];
          soloChampsByKey[mappedPk].push({
            name: formatChampionDisplayName(String(row.champion_name)),
            teamPosition: String(row.team_position || ""),
            games: Number(row.games) || 0,
            wins: Number(row.wins) || 0,
          });
        }
      }
    }
    const [sheetSummary, allSeries] = await Promise.all([
      fetchLeagueSheetStats(ctx.players, ctx.teams, ctx.sheetConfig).catch(
        () => null
      ),
      fetchAllLeagueSeries(ctx.sheetConfig).catch(() => []),
    ]);

    // Lightweight mastery_top4 lookup for unrostered subs (free for previously synced or mastery-synced subs)
    const subMasteryByKey: Record<string, ChampionMasteryEntry[]> = {};
    const subLookupKeys = [
      ...new Set(
        (sheetSummary?.subPlayers ?? [])
          .filter((s) => s.games > 0)
          .flatMap((s) => {
            const raw = (s.riotId || "").trim().toLowerCase();
            const norm = raw.replace(/\s+#/g, "#");
            return norm && norm !== raw ? [norm, raw] : norm ? [norm] : [];
          })
      ),
    ];
    if (subLookupKeys.length > 0) {
      const pub = createPublicClient();
      const SUB_BATCH = 25;
      const subBatches: string[][] = [];
      for (let i = 0; i < subLookupKeys.length; i += SUB_BATCH) {
        subBatches.push(subLookupKeys.slice(i, i + SUB_BATCH));
      }
      const subRiotRows = (
        await Promise.all(
          subBatches.map((batch) =>
            pub
              .from("riot_player_stats")
              .select("player_key, mastery_top4")
              .in("player_key", batch)
              .then((res) => res.data ?? [], () => [])
          )
        )
      ).flat();
      for (const row of subRiotRows) {
        if (row.player_key && Array.isArray(row.mastery_top4)) {
          const k = String(row.player_key).toLowerCase();
          subMasteryByKey[k] = (row.mastery_top4 as ChampionMasteryEntry[]).map(
            (m) => ({
              ...m,
              championName: formatChampionDisplayName(m.championName),
            })
          );
        }
      }
    }

    const bundle = buildSeasonRunback(
      ctx,
      sheetSummary,
      allSeries,
      soloChampsByKey,
      subMasteryByKey
    );

    const isSeasonArchived = Boolean(ctx.isSeasonArchived);
    const runbackEnabled = Boolean(ctx.runbackEnabled);
    const playerStatsEnabled = ctx.enabledFeatures?.playerStats ?? true;

    return {
      ddVersion: ctx.ddVersion,
      leagueId: ctx.leagueId ?? null,
      leagueName: ctx.leagueName,
      leagueLogoUrl: ctx.leagueLogoUrl,
      seasonName: ctx.seasonName,
      seasonId: ctx.seasonId,
      seasonSlug: ctx.seasonSlug,
      isSeasonArchived,
      runbackEnabled,
      isRunbackLive: playerStatsEnabled && (isSeasonArchived || runbackEnabled),
      playerStatsEnabled,
      divisions: ctx.divisions,
      divisionThemes: ctx.divisionThemes,
      allSeasons: (ctx.allSeasons ?? []).filter(
        (s) => s.enabledFeatures?.playerStats ?? true
      ),
      bundle,
    };
    }
  );

export async function loadSeasonRunback(
  seasonSlug?: string | null,
  isExplicitSeason = true
): Promise<LoadedSeasonRunback> {
  return loadCachedSeasonRunback(seasonSlug?.trim() || "", isExplicitSeason);
}

export interface RunbackStaffContext {
  isStaff: boolean;
  isSiteAdmin: boolean;
  operatorLeagueIds: string[];
}

export async function getRunbackStaffContext(): Promise<RunbackStaffContext> {
  const auth = await getServerAuthContext();
  if (!auth.user || auth.isBanned) {
    return { isStaff: false, isSiteAdmin: false, operatorLeagueIds: [] };
  }
  const isSiteAdmin = Boolean(auth.isAdmin);
  const operatorLeagueIds = auth.operatorLeagueIds ?? [];
  return {
    isStaff: isSiteAdmin || operatorLeagueIds.length > 0,
    isSiteAdmin,
    operatorLeagueIds,
  };
}

export async function isRunbackStaff(
  leagueId?: string | null
): Promise<boolean> {
  const staff = await getRunbackStaffContext();
  if (!staff.isStaff) return false;
  if (staff.isSiteAdmin) return true;
  if (leagueId) return staff.operatorLeagueIds.includes(leagueId);
  return staff.operatorLeagueIds.length > 0;
}

export async function canPreviewNonLiveRunback(
  isRunbackLive: boolean,
  leagueId?: string | null
): Promise<boolean> {
  if (isRunbackLive) return true;
  return isRunbackStaff(leagueId);
}
