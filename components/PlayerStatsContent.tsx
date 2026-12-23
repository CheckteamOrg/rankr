import Link from "next/link";
import { ArrowLeft, Calendar, ExternalLink } from "lucide-react";
import { ChampionMatchupHover } from "@/components/stats/ChampionMatchupHover";
import { championStatsHref, matchStatsHref, playerRunbackHref, statsHref, teamStatsHref } from "@/utils/statsLinks";
import { InfoTooltip } from "@/components/InfoTooltip";
import { LocalTimestamp } from "@/components/LocalTimestamp";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import { RetroWindow } from "@/components/RetroWindow";
import { OffroleBadge } from "@/components/stats/OffroleBadge";
import { RecordHolderBadges } from "@/components/stats/RecordHolderBadges";
import { computeSeasonRecordBadges } from "@/utils/seasonRecords";
import {
  PlayerStageStatsSection,
  type PlayerStageMetricCell,
  type PlayerStageStatsSnapshot,
} from "@/components/stats/PlayerStageStatsSection";
import { StatsDataCredits } from "@/components/stats/StatsDataCredits";
import { formatChampionDisplayName } from "@/utils/formatters";
import { getChampionIconUrl } from "@/utils/riotApi";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import {
  computeRoleNormalizedRatings,
  filterPlayersByStage,
  formatMinutesSeconds,
  getPriorityPickClass,
  getPriorityPickRanks,
  getRoleFilteredSoloChampions,
} from "@/utils/riotStatsAggregation";
import { applyFrozenRatings } from "@/utils/frozenSeasonStats";
import type { LoadedStatsContext } from "@/utils/riotStatsServer";
import {
  fetchAllLeagueSeries,
  fetchLeagueSheetStats,
  type LeagueGamePlayerRow,
} from "@/utils/leagueStats";
import { resolveEffectiveTheme } from "@/utils/themes";
import { deriveLeaguePrefix, formatGameKda, formatSigned as formatSignedBase } from "@/utils/formatters";

export const dynamic = "force-dynamic";

const RANK_COLOR_MAP: Record<string, string> = {
  CHALLENGER: "text-[#38bdf8]",
  GRANDMASTER: "text-[#f87171]",
  MASTER: "text-[#c084fc]",
  DIAMOND: "text-[#60a5fa]",
  EMERALD: "text-[#34d399]",
  PLATINUM: "text-[#9ca3af]",
  GOLD: "text-[#f0c020]",
  SILVER: "text-[#d1d5db]",
  BRONZE: "text-[#cd7f32]",
  IRON: "text-[#78716c]",
};

function formatStyledSoloRank(
  tier: string | null,
  rank: string | null,
  lp: number | null
): { label: string; className: string } {
  if (!tier) return { label: "Unranked", className: "text-[#8e9286]" };
  const t = tier.toUpperCase();
  const titleTier = t.charAt(0) + t.slice(1).toLowerCase();
  const color = RANK_COLOR_MAP[t] ?? "text-[#f0c020]";
  if (t === "MASTER" || t === "GRANDMASTER" || t === "CHALLENGER") {
    return {
      label: lp != null ? `${titleTier} ${lp} LP` : titleTier,
      className: color,
    };
  }
  return {
    label: rank ? `${titleTier} ${rank}` : titleTier,
    className: color,
  };
}

function formatMasteryPoints(pts: number): string {
  if (pts >= 1_000_000) return `${(pts / 1_000_000).toFixed(1)}M`;
  if (pts >= 1_000) return `${Math.round(pts / 1_000)}k`;
  return String(pts);
}

function getRoleRankColor(rank: number, total: number): string {
  const t = total <= 1 ? 0 : Math.min(1, Math.max(0, (rank - 1) / (total - 1)));
  let r: number;
  let g: number;
  let b: number;
  if (t <= 0.5) {
    const u = t / 0.5;
    r = Math.round(74 + (166 - 74) * u);
    g = Math.round(222 + (168 - 222) * u);
    b = Math.round(128 + (158 - 128) * u);
  } else {
    const u = (t - 0.5) / 0.5;
    r = Math.round(166 + (248 - 166) * u);
    g = Math.round(168 + (113 - 168) * u);
    b = Math.round(158 + (113 - 158) * u);
  }
  return `rgb(${r}, ${g}, ${b})`;
}

function computeStatRank<T extends { playerKey: string }>(
  sameRolePlayers: T[],
  playerKey: string,
  getter: (p: T) => number | null | undefined
): { color: string; rank: number; total: number } | null {
  const valid = sameRolePlayers
    .map((p) => ({ key: p.playerKey, val: getter(p) }))
    .filter((x): x is { key: string; val: number } => typeof x.val === "number" && Number.isFinite(x.val));
  if (valid.length === 0) return null;
  valid.sort((a, b) => b.val - a.val);
  const idx = valid.findIndex((x) => x.key === playerKey);
  if (idx < 0) return null;
  // Tie-aware rank (share rank if exact same value)
  let rank = idx + 1;
  while (rank > 1 && valid[rank - 2].val === valid[idx].val) {
    rank--;
  }
  return {
    color: getRoleRankColor(rank, valid.length),
    rank,
    total: valid.length,
  };
}

function formatSigned(val: number | null | undefined): string {
  return formatSignedBase(val, { round: true });
}

export async function PlayerStatsContent({
  ctx,
  decodedKey,
  basePath = "/admin/stats",
}: {
  ctx: LoadedStatsContext;
  decodedKey: string;
  basePath?: string;
}) {
  const isPublicView = basePath === "/stats";
  const playerStatsEnabled = ctx.enabledFeatures?.playerStats ?? true;
  const scoutingEnabled = ctx.enabledFeatures?.scouting ?? true;

  if (isPublicView && !playerStatsEnabled && !scoutingEnabled) {
    return (
      <RetroWindow title="Player Profile" theme="scdl">
        <div className="p-8 text-center space-y-3">
          <p className="text-xs text-[#a6a89e]">
            Player Profiles aren&apos;t enabled for {ctx.leagueName} {ctx.seasonName}.
          </p>
          <Link href={basePath} className="xp-btn text-xs">
            ← Back to Stats Dashboard
          </Link>
        </div>
      </RetroWindow>
    );
  }

  const soloPlayer = ctx.players.find(
    (p) =>
      p.playerKey === decodedKey ||
      p.displayName.toLowerCase() === decodedKey ||
      p.riotId.split("#")[0]?.trim().toLowerCase() === decodedKey
  );
  if (!soloPlayer) {
    return (
      <RetroWindow title="Player Not Found" theme="scdl">
        <div className="p-6 text-center space-y-3">
          <p className="text-xs text-[#a6a89e]">
            Player not found in active season.
          </p>
          <Link href={basePath} className="xp-btn text-xs">
            ← Back to Stats Dashboard
          </Link>
        </div>
      </RetroWindow>
    );
  }

  const [sheetSummary, allSeries] = await Promise.all([
    fetchLeagueSheetStats(ctx.players, ctx.teams, ctx.sheetConfig).catch(
      () => null
    ),
    fetchAllLeagueSeries(ctx.sheetConfig).catch(() => []),
  ]);

  const allSheetPlayers = sheetSummary?.players ?? [];
  const fullSeasonPlayer =
    allSheetPlayers.find((p) => p.playerKey === soloPlayer.playerKey) ?? null;
  const allRegularPlayers = filterPlayersByStage(allSheetPlayers, "regular");
  const allPlayoffPlayers = filterPlayersByStage(allSheetPlayers, "playoffs");
  const playerRegGames =
    allRegularPlayers.find((p) => p.playerKey === soloPlayer.playerKey)?.games ??
    0;
  const playerPoGames =
    allPlayoffPlayers.find((p) => p.playerKey === soloPlayer.playerKey)?.games ??
    0;
  const defaultStage: "regular" | "playoffs" =
    playerPoGames > playerRegGames ? "playoffs" : "regular";

  const divRegularPlayers = allRegularPlayers.filter(
    (p) => p.divisionId === soloPlayer.divisionId && p.games > 0
  );
  const divPlayoffPlayers = allPlayoffPlayers.filter(
    (p) => p.divisionId === soloPlayer.divisionId && p.games > 0
  );

  const roleMeta = getRoleMeta(soloPlayer.role as LeagueRole);
  const roleShortLabel =
    soloPlayer.role === "jungle"
      ? "Jgl"
      : soloPlayer.role === "support"
      ? "Sup"
      : roleMeta.label;

  const emptyMetrics: PlayerStageMetricCell[] = [
    "KDA",
    "KP%",
    "DPM",
    "GPM",
    "CS/m",
    "DMG%",
    "VS/m",
    "GD@15",
    "Solo Kills",
    "FB%",
  ].map((label) => ({ label, val: "—" }));

  const targetPlayer = soloPlayer;

  function buildStageSnapshot(
    stage: "regular" | "playoffs"
  ): PlayerStageStatsSnapshot | null {
    const targetDivPool =
      stage === "playoffs" ? divPlayoffPlayers : divRegularPlayers;
    if (targetDivPool.length === 0) return null;

    const frozenRatedDiv = applyFrozenRatings(
      targetDivPool,
      sheetSummary?.frozenRatings,
      targetPlayer.divisionId || "all",
      stage,
      false
    );
    const ratedDivPlayers =
      frozenRatedDiv ??
      (stage === "playoffs"
        ? computeRoleNormalizedRatings(divPlayoffPlayers, {
            anchorPool: divRegularPlayers,
            anchorMeanWeight: 0.6,
            anchorSdWeight: 0.6,
            isEliminationOrShortBucket: true,
          })
        : computeRoleNormalizedRatings(divRegularPlayers, {
            anchorPool: allRegularPlayers.filter((p) => p.games > 0),
            anchorMeanWeight: 0.25,
            anchorSdWeight: 0.35,
            isEliminationOrShortBucket:
              ctx.seasonStructure === "bracket_only",
          }));

    const stagePlayer =
      ratedDivPlayers.find((p) => p.playerKey === targetPlayer.playerKey) ??
      null;
    if (!stagePlayer || stagePlayer.games <= 0) return null;

    const sameRoleDiv = ratedDivPlayers
      .filter((p) => p.role === targetPlayer.role)
      .sort(
        (a, b) =>
          b.leagueRating - a.leagueRating ||
          b.games - a.games ||
          b.kda - a.kda ||
          a.displayName.localeCompare(b.displayName)
      );
    const roleRankIdx = sameRoleDiv.findIndex(
      (p) => p.playerKey === targetPlayer.playerKey
    );
    const stageRoleRank = roleRankIdx >= 0 ? roleRankIdx + 1 : null;
    const stageLabel = stage === "playoffs" ? "Playoffs" : "Regular Season";

    const makeCell = (
      label: string,
      val: string,
      rankInfo: { rank: number; total: number; color: string } | null
    ): PlayerStageMetricCell => ({
      label,
      val,
      color: rankInfo?.color,
      tooltip: rankInfo
        ? `#${rankInfo.rank} of ${rankInfo.total} ${roleMeta.label} in ${targetPlayer.divisionName} (${stageLabel})`
        : undefined,
    });

    const kdaCell = makeCell(
      "KDA",
      stagePlayer.kda.toFixed(2),
      computeStatRank(sameRoleDiv, stagePlayer.playerKey, (p) => p.kda)
    );
    const kpCell = makeCell(
      "KP%",
      `${stagePlayer.kpPct.toFixed(0)}%`,
      computeStatRank(sameRoleDiv, stagePlayer.playerKey, (p) => p.kpPct)
    );
    const dpmCell = makeCell(
      "DPM",
      `${Math.round(stagePlayer.dpm)}`,
      computeStatRank(sameRoleDiv, stagePlayer.playerKey, (p) => p.dpm)
    );
    const gpmCell = makeCell(
      "GPM",
      `${Math.round(stagePlayer.gpm)}`,
      computeStatRank(sameRoleDiv, stagePlayer.playerKey, (p) => p.gpm)
    );
    const csCell = makeCell(
      "CS/m",
      stagePlayer.csPerMin.toFixed(1),
      computeStatRank(sameRoleDiv, stagePlayer.playerKey, (p) => p.csPerMin)
    );
    const dmgPctCell = makeCell(
      "DMG%",
      `${stagePlayer.damageSharePct.toFixed(0)}%`,
      computeStatRank(
        sameRoleDiv,
        stagePlayer.playerKey,
        (p) => p.damageSharePct
      )
    );
    const dmgPerGoldVal =
      stagePlayer.gpm > 0 ? stagePlayer.dpm / stagePlayer.gpm : null;
    const dmgPerGoldCell = makeCell(
      "DMG/G",
      dmgPerGoldVal != null ? dmgPerGoldVal.toFixed(2) : "—",
      computeStatRank(sameRoleDiv, stagePlayer.playerKey, (p) =>
        p.gpm > 0 ? p.dpm / p.gpm : null
      )
    );
    const vsCell = makeCell(
      "VS/m",
      stagePlayer.visionPerMin.toFixed(2),
      computeStatRank(sameRoleDiv, stagePlayer.playerKey, (p) => p.visionPerMin)
    );
    const gd15Cell = makeCell(
      "GD@15",
      formatSigned(stagePlayer.avgGoldDiff15),
      computeStatRank(
        sameRoleDiv,
        stagePlayer.playerKey,
        (p) => p.avgGoldDiff15
      )
    );
    const p15GdCell = makeCell(
      "P15 GD/m",
      formatSigned(stagePlayer.avgPostLaneGdPerMin),
      computeStatRank(
        sameRoleDiv,
        stagePlayer.playerKey,
        (p) => p.avgPostLaneGdPerMin
      )
    );
    const soloKillsCell = makeCell(
      "Solo Kills",
      stagePlayer.hasSoloKillsData ? `${stagePlayer.soloKills ?? 0}` : "—",
      stagePlayer.hasSoloKillsData
        ? computeStatRank(sameRoleDiv, stagePlayer.playerKey, (p) =>
            p.hasSoloKillsData ? p.soloKills ?? 0 : null
          )
        : null
    );
    const fbCell = makeCell(
      "FB%",
      stagePlayer.firstBloodPct != null
        ? `${stagePlayer.firstBloodPct.toFixed(0)}%`
        : "—",
      computeStatRank(
        sameRoleDiv,
        stagePlayer.playerKey,
        (p) => p.firstBloodPct
      )
    );
    const objDpmCell = makeCell(
      "OBJ DPM",
      stagePlayer.objectiveDpm > 0
        ? `${Math.round(stagePlayer.objectiveDpm)}`
        : "—",
      computeStatRank(sameRoleDiv, stagePlayer.playerKey, (p) =>
        p.objectiveDpm > 0 ? p.objectiveDpm : null
      )
    );
    const turDpmCell = makeCell(
      "TUR DPM",
      stagePlayer.turretDpm > 0 ? `${Math.round(stagePlayer.turretDpm)}` : "—",
      computeStatRank(sameRoleDiv, stagePlayer.playerKey, (p) =>
        p.turretDpm > 0 ? p.turretDpm : null
      )
    );
    const astPerMinVal =
      stagePlayer.avgGameMinutes > 0
        ? stagePlayer.assistsPerGame / stagePlayer.avgGameMinutes
        : null;
    const astPerMinCell = makeCell(
      "AST/m",
      astPerMinVal != null ? astPerMinVal.toFixed(2) : "—",
      computeStatRank(sameRoleDiv, stagePlayer.playerKey, (p) =>
        p.avgGameMinutes > 0 ? p.assistsPerGame / p.avgGameMinutes : null
      )
    );
    const ccPerMinCell = makeCell(
      "CC/m",
      stagePlayer.ccPerMin != null ? stagePlayer.ccPerMin.toFixed(2) : "—",
      computeStatRank(sameRoleDiv, stagePlayer.playerKey, (p) => p.ccPerMin)
    );
    const mitPerDeathCell = makeCell(
      "MIT/D",
      stagePlayer.mitigatedPerDeath > 0
        ? `${(stagePlayer.mitigatedPerDeath / 1000).toFixed(1)}k`
        : "—",
      computeStatRank(sameRoleDiv, stagePlayer.playerKey, (p) =>
        p.mitigatedPerDeath > 0 ? p.mitigatedPerDeath : null
      )
    );

    const roleMetricsMap: Record<string, PlayerStageMetricCell[]> = {
      top: [
        kdaCell,
        kpCell,
        gd15Cell,
        p15GdCell,
        dpmCell,
        dmgPerGoldCell,
        csCell,
        turDpmCell,
        mitPerDeathCell,
        soloKillsCell,
      ],
      jungle: [
        kdaCell,
        kpCell,
        objDpmCell,
        vsCell,
        gd15Cell,
        p15GdCell,
        csCell,
        astPerMinCell,
        ccPerMinCell,
        fbCell,
      ],
      mid: [
        kdaCell,
        kpCell,
        dpmCell,
        dmgPerGoldCell,
        csCell,
        gd15Cell,
        p15GdCell,
        soloKillsCell,
        vsCell,
        fbCell,
      ],
      bot: [
        kdaCell,
        kpCell,
        dpmCell,
        dmgPerGoldCell,
        csCell,
        gpmCell,
        gd15Cell,
        p15GdCell,
        dmgPctCell,
        fbCell,
      ],
      support: [
        kdaCell,
        kpCell,
        vsCell,
        astPerMinCell,
        ccPerMinCell,
        mitPerDeathCell,
        fbCell,
        dmgPerGoldCell,
        dpmCell,
        gd15Cell,
      ],
    };

    return {
      stage,
      games: stagePlayer.games,
      roleRank: stageRoleRank,
      roleRankColor:
        stageRoleRank !== null
          ? getRoleRankColor(stageRoleRank, sameRoleDiv.length)
          : undefined,
      roleShortLabel,
      leagueRating: stagePlayer.leagueRating,
      metrics: roleMetricsMap[stagePlayer.role] ?? roleMetricsMap.mid,
    };
  }

  const regularSnapshot =
    playerRegGames > 0 ? buildStageSnapshot("regular") : null;
  const playoffSnapshot =
    playerPoGames > 0 ? buildStageSnapshot("playoffs") : null;

  // Player's official league games + draft scouting (bans against team, R5 counterpicks, B1/R1-2)
  const playerGames: {
    seriesKey: string;
    roundLabel: string;
    oppTeam: string;
    duration: number;
    teamKills: number;
    row: LeagueGamePlayerRow;
    oppRow: LeagueGamePlayerRow | null;
    pickSlot: string | null;
  }[] = [];

  const riotKeyNorm = soloPlayer.riotId.replace(/\s+#/g, "#").trim().toLowerCase();
  const displayLower = soloPlayer.displayName.trim().toLowerCase();

  for (const s of allSeries) {
    for (const g of s.games) {
      const myRow = g.players.find((gp) => {
        const gpKey = gp.playerName.replace(/\s+#/g, "#").trim().toLowerCase();
        return (
          gpKey === riotKeyNorm ||
          gp.displayName.trim().toLowerCase() === displayLower
        );
      });
      if (!myRow) continue;

      const isBlue = myRow.side === "Blue";
      const oppTeam = isBlue ? g.redTeam : g.blueTeam;
      const oppRow =
        g.players.find(
          (gp) => gp.side !== myRow.side && gp.role === myRow.role
        ) ?? null;

      let pickSlot: string | null = null;
      if (g.draft) {
        const myPicks = isBlue ? g.draft.bluePicks : g.draft.redPicks;
        const pIdx = myPicks.findIndex(
          (c) => c.toLowerCase() === myRow.champion.toLowerCase()
        );
        if (pIdx >= 0) {
          pickSlot = `${isBlue ? "B" : "R"}${pIdx + 1}`;
        }
      }

      playerGames.push({
        seriesKey: s.seriesKey,
        roundLabel: g.roundLabel,
        oppTeam,
        duration: g.gameDuration,
        teamKills: isBlue ? g.blueKills : g.redKills,
        row: myRow,
        oppRow,
        pickSlot,
      });
    }
  }

  const styledRank = formatStyledSoloRank(
    soloPlayer.soloTier,
    soloPlayer.soloRank,
    soloPlayer.soloLp
  );
  const leaguePrefix = deriveLeaguePrefix(ctx.leagueName);
  const playerDiv = soloPlayer.divisionId
    ? ctx.divisions.find((d) => d.id === soloPlayer.divisionId)
    : undefined;
  const divTheme = resolveEffectiveTheme({
    divisionThemeKey: playerDiv?.theme_key,
    seasonThemeKey: ctx.seasonThemeKey,
    leagueThemeKey: ctx.leagueThemeKey,
    themes: ctx.divisionThemes,
  });
  const divThemeKey = divTheme.key;
  const divisionSlug = playerDiv?.slug ?? null;
  const champHref = (name: string) =>
    championStatsHref(name, basePath, ctx.seasonSlug, divisionSlug);
  const windowTheme =
    divThemeKey === "dragon"
      ? "dragon"
      : divThemeKey === "baron"
      ? "baron"
      : "scdl";

  const leagueChamps = fullSeasonPlayer?.topChampions ?? [];
  const leaguePrioRanks = getPriorityPickRanks(
    leagueChamps,
    soloPlayer.masteryTop4,
    "league"
  );

  const soloChamps = getRoleFilteredSoloChampions(
    soloPlayer.matches,
    soloPlayer.role,
    7
  );
  const soloPrioRanks = getPriorityPickRanks(
    soloChamps,
    soloPlayer.masteryTop4
  );

  const syncIso = soloPlayer.deepSyncedAt ?? soloPlayer.syncedAt;
  const { playerBadgesByKey } = computeSeasonRecordBadges({
    players: allSheetPlayers,
    teams: sheetSummary?.teams ?? [],
    allSeries,
    divisions: ctx.divisions,
  });
  const playerRecordBadges = playerBadgesByKey[soloPlayer.playerKey] ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={statsHref(basePath, ctx.seasonSlug, {
            division: soloPlayer.divisionId ?? "all",
            tab: "players",
          })}
          prefetch={false}
          className="xp-btn text-xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Stats Dashboard</span>
        </Link>

        <div className="flex items-center gap-1.5 text-[11px] text-[#a6a89e]">
          <Calendar className="w-3.5 h-3.5 text-[#f0c020]" />
          <span>
            Last Solo/Duo Sync:{" "}
            <strong className="text-[#f0ede0]">
              <LocalTimestamp iso={syncIso} fallback="Not synced yet" />
            </strong>
          </span>
        </div>
      </div>

      <RetroWindow
        title="Player Stats"
        theme={windowTheme}
        customTheme={divTheme}
        rightSlot={
          ctx.isRunbackLive && playerStatsEnabled ? (
            <Link
              href={playerRunbackHref(soloPlayer.playerKey, ctx.seasonSlug)}
              prefetch={false}
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/45 hover:bg-black/65 border border-[#f0c020]/55 hover:border-[#f0c020] text-[11px] font-extrabold text-[#f5e7b2] hover:text-[#f0c020] transition shadow-sm"
            >
              <RankrLogoIcon className="w-3.5 h-3 text-[#f0c020] shrink-0" />
              <span>Season Runback</span>
            </Link>
          ) : undefined
        }
      >
        {isPublicView && !playerStatsEnabled ? (
          <div className="mb-6 flex items-center gap-4">
            <img
              src={roleMeta.icon}
              alt={roleMeta.label}
              className="w-12 h-12 object-contain shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                <h1 className="wow-heading text-2xl sm:text-4xl font-extrabold text-white break-words max-w-full">
                  {soloPlayer.displayName}
                </h1>
                <span className="text-xs sm:text-sm tabular-nums text-[#a6a89e] break-all">
                  {soloPlayer.riotId}
                </span>
              </div>
              <div className="mt-1 space-y-0.5 text-sm">
                {soloPlayer.teamId ? (
                  <Link
                    href={teamStatsHref(soloPlayer.teamId, basePath, ctx.seasonSlug)}
                    prefetch={false}
                    className="inline-flex items-center gap-2 text-base sm:text-lg font-extrabold text-[#f0ede0] hover:text-[#f0c020] transition-colors group"
                  >
                    {soloPlayer.teamLogoUrl && (
                      <img
                        src={soloPlayer.teamLogoUrl}
                        alt={soloPlayer.teamName}
                        className="w-5 h-5 sm:w-6 sm:h-6 object-contain shrink-0"
                      />
                    )}
                    <span className="group-hover:text-[#f0c020] transition-colors">
                      {soloPlayer.teamName}
                    </span>
                  </Link>
                ) : (
                  <div className="flex items-center gap-2 text-base sm:text-lg font-extrabold text-[#f0ede0]">
                    {soloPlayer.teamLogoUrl && (
                      <img
                        src={soloPlayer.teamLogoUrl}
                        alt={soloPlayer.teamName}
                        className="w-5 h-5 sm:w-6 sm:h-6 object-contain shrink-0"
                      />
                    )}
                    <span>{soloPlayer.teamName}</span>
                  </div>
                )}
                <div className="font-bold text-[#f0c020]">
                  {leaguePrefix} {ctx.seasonName}
                  {soloPlayer.divisionName && (
                    <>
                      {" "}•{" "}
                      <span style={{ color: divTheme.accent_text_color }}>
                        {soloPlayer.divisionName}
                      </span>
                    </>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 font-bold text-[#a6a89e]">
                  <span>
                    Current Rank:{" "}
                    <span className={styledRank.className}>
                      {styledRank.label}
                    </span>
                  </span>
                  <OffroleBadge status={soloPlayer.offroleStatus} compact />
                </div>
              </div>
            </div>
          </div>
        ) : (
        <PlayerStageStatsSection
          regularStats={regularSnapshot}
          playoffStats={playoffSnapshot}
          emptyMetrics={emptyMetrics}
          defaultStage={defaultStage}
          identityHeader={
            <div className="flex items-center gap-4">
              <img
                src={roleMeta.icon}
                alt={roleMeta.label}
                className="w-12 h-12 object-contain shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <h1 className="wow-heading text-2xl sm:text-4xl font-extrabold text-white break-words max-w-full">
                    {soloPlayer.displayName}
                  </h1>
                  <span className="text-xs sm:text-sm tabular-nums text-[#a6a89e] break-all">
                    {soloPlayer.riotId}
                  </span>
                </div>
                <div className="mt-1 space-y-0.5 text-sm">
                  {soloPlayer.teamId ? (
                    <Link
                      href={teamStatsHref(soloPlayer.teamId, basePath, ctx.seasonSlug)}
                      prefetch={false}
                      className="group inline-flex items-center gap-2 text-base sm:text-lg font-extrabold text-[#f0ede0] hover:text-[#f0c020] transition-colors"
                    >
                      {soloPlayer.teamLogoUrl && (
                        <img
                          src={soloPlayer.teamLogoUrl}
                          alt={soloPlayer.teamName}
                          className="w-5 h-5 sm:w-6 sm:h-6 object-contain shrink-0"
                        />
                      )}
                      <span className="group-hover:text-[#f0c020] transition-colors">
                        {soloPlayer.teamName}
                      </span>
                    </Link>
                  ) : (
                    <div className="flex items-center gap-2 text-base sm:text-lg font-extrabold text-[#f0ede0]">
                      {soloPlayer.teamLogoUrl && (
                        <img
                          src={soloPlayer.teamLogoUrl}
                          alt={soloPlayer.teamName}
                          className="w-5 h-5 sm:w-6 sm:h-6 object-contain shrink-0"
                        />
                      )}
                      <span>{soloPlayer.teamName}</span>
                    </div>
                  )}
                  <div className="font-bold text-[#f0c020]">
                    {leaguePrefix} {ctx.seasonName}
                    {soloPlayer.divisionName && (
                      <>
                        {" "}•{" "}
                        <span style={{ color: divTheme.accent_text_color }}>
                          {soloPlayer.divisionName}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-bold text-[#a6a89e]">
                    <span>
                      Current Rank:{" "}
                      <span className={styledRank.className}>
                        {styledRank.label}
                      </span>
                    </span>
                    <OffroleBadge status={soloPlayer.offroleStatus} compact />
                  </div>
                </div>
              </div>
            </div>
          }
        />
        )}

        <RecordHolderBadges
          badges={playerRecordBadges}
          ddVersion={ctx.ddVersion}
          seasonSlug={ctx.seasonSlug}
          basePath={basePath}
          divisionAccentColor={divTheme.accent_text_color}
        />

        {/* 12-Col Champion & Mastery Breakdown */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 mb-6">
          {/* 1. This Season Champions (hidden in SoloQ-only scouting mode) */}
          {(!isPublicView || playerStatsEnabled) && (
          <div className="xp-panel p-3.5 space-y-2.5 md:col-span-1 lg:col-span-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#f0c020]">
                This Season
              </h3>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-[#ff5a52]">
                  <span className="w-2.5 h-2.5 rounded-xs border border-[#ff5a52] bg-[#ff5a52]/25 inline-block" />
                  High Priority
                </span>
              </div>
            </div>
            {leagueChamps.length > 0 ? (
              <div className="space-y-1.5">
                {leagueChamps.map((c) => {
                  const prioRank = leaguePrioRanks.get(c.name);
                  const losses = c.games - c.wins;
                  return (
                    <ChampionMatchupHover
                      key={c.name}
                      championName={c.name}
                      role={soloPlayer.role}
                      href={champHref(c.name)}
                      iconUrl={getChampionIconUrl(c.name, ctx.ddVersion)}
                      className={`group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border text-xs sm:text-[13px] hover:border-[#f0c020]/70 transition ${
                        prioRank !== undefined
                          ? getPriorityPickClass(prioRank)
                          : "border-white/10 bg-black/30"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={getChampionIconUrl(c.name, ctx.ddVersion)}
                          alt={formatChampionDisplayName(c.name)}
                          className="w-6 h-6 rounded object-cover shrink-0"
                        />
                        <span className="font-bold text-[#f0ede0] group-hover:text-[#f0c020] transition-colors truncate">
                          {formatChampionDisplayName(c.name)}
                        </span>
                      </div>
                      <span className="tabular-nums font-bold text-[#7cd438] shrink-0">
                        {c.wins}-{losses}
                      </span>
                    </ChampionMatchupHover>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-[#a6a89e] italic">
                No {leaguePrefix} games played yet.
              </div>
            )}
          </div>
          )}

          {/* 2. Role-Filtered SoloQ Top 7 */}
          <div
            className={`xp-panel p-3.5 space-y-2.5 md:col-span-1 ${
              isPublicView && !playerStatsEnabled
                ? "lg:col-span-7"
                : "lg:col-span-5"
            }`}
          >
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#f0c020] inline-flex items-center gap-1.5">
              <span>Solo/Duo Top 7 ({roleMeta.label})</span>
              <InfoTooltip
                text="Analyzes up to the 200 most recent Solo/Duo games (within the last year)"
                label="Solo/Duo Top 7 info"
              />
            </h3>
            {soloChamps.length > 0 ? (
              <div className="space-y-1.5">
                {soloChamps.map((c) => {
                  const prioRank = soloPrioRanks.get(c.name);
                  const wr = (c.wins / c.games) * 100;
                  return (
                    <ChampionMatchupHover
                      key={c.name}
                      championName={c.name}
                      role={soloPlayer.role}
                      href={champHref(c.name)}
                      iconUrl={getChampionIconUrl(c.name, ctx.ddVersion)}
                      className={`group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border text-xs sm:text-[13px] hover:border-[#f0c020]/70 transition ${
                        prioRank !== undefined
                          ? getPriorityPickClass(prioRank)
                          : "border-white/10 bg-black/30"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={getChampionIconUrl(c.name, ctx.ddVersion)}
                          alt={formatChampionDisplayName(c.name)}
                          className="w-6 h-6 rounded object-cover shrink-0"
                        />
                        <span className="font-bold text-[#f0ede0] group-hover:text-[#f0c020] transition-colors truncate">
                          {formatChampionDisplayName(c.name)}
                        </span>
                      </div>
                      <span className="inline-flex items-center text-xs shrink-0 tabular-nums">
                        <span className="w-6 text-right text-[#c7c5b8]">
                          {c.games}
                        </span>
                        <span className="w-4 text-center text-[#a6a89e]/50">
                          /
                        </span>
                        <span
                          className={`w-8 text-right font-bold ${
                            wr >= 50 ? "text-[#7cd438]" : "text-[#ff857a]"
                          }`}
                        >
                          {wr.toFixed(0)}%
                        </span>
                      </span>
                    </ChampionMatchupHover>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-[#a6a89e] italic">
                No {roleMeta.label} Solo/Duo games synced.
              </div>
            )}
          </div>

          {/* 3. Account Mastery Top 4 (2x2 Grid) */}
          <div
            className={`xp-panel p-3.5 space-y-2.5 md:col-span-2 ${
              isPublicView && !playerStatsEnabled
                ? "lg:col-span-5"
                : "lg:col-span-3"
            }`}
          >
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#f0c020]">
              Account Mastery Top 4
            </h3>
            {soloPlayer.masteryTop4.length > 0 ? (
              <div className="grid grid-cols-4 lg:grid-cols-2 gap-2.5">
                {soloPlayer.masteryTop4.map((m) => (
                  <Link
                    key={m.championName}
                    href={champHref(m.championName)}
                    prefetch={false}
                    title={`${formatChampionDisplayName(m.championName)} • ${m.championPoints.toLocaleString()} pts`}
                    className="bg-black/40 border border-white/10 hover:border-[#f0c020]/70 transition rounded overflow-hidden text-center block"
                  >
                    <img
                      src={getChampionIconUrl(m.championName, ctx.ddVersion)}
                      alt={formatChampionDisplayName(m.championName)}
                      className="w-full aspect-square object-cover block"
                    />
                    <div className="text-xs font-bold text-[#f0c020] py-1">
                      {formatMasteryPoints(m.championPoints)}
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="text-xs text-[#a6a89e] italic">
                Pending deep sync
              </div>
            )}
          </div>
        </div>

        {/* League Match History (hidden in SoloQ-only scouting mode) */}
        {(!isPublicView || playerStatsEnabled) && (
        <div className="xp-panel p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm sm:text-base font-extrabold uppercase tracking-wider text-[#f0c020]">
              Player Match History ({playerGames.length})
            </h2>
            <span className="text-xs text-[#a6a89e]">
              Click any game for full series draft &amp; box score
            </span>
          </div>

          {playerGames.length > 0 ? (
            <div className="divide-y divide-white/10">
              {[...playerGames].reverse().map((g, idx) => {
                const mins = Math.max(g.duration / 60, 1);
                const dpm = Math.round(g.row.damageDealt / mins);
                const kda = formatGameKda(
                  g.row.kills,
                  g.row.deaths,
                  g.row.assists
                );
                const isSupport = soloPlayer.role === "support";
                const isJungle = soloPlayer.role === "jungle";
                const kpPct =
                  g.teamKills > 0
                    ? ((g.row.kills + g.row.assists) / g.teamKills) * 100
                    : 0;
                const vspm = g.row.visionScore / mins;
                const dmgPerGold =
                  g.row.gold > 0 ? g.row.damageDealt / g.row.gold : null;
                return (
                  <Link
                    key={`${g.seriesKey}-${idx}`}
                    href={matchStatsHref(g.seriesKey, basePath, ctx.seasonSlug)}
                    prefetch={false}
                    className="py-3 px-2.5 flex flex-wrap items-center justify-between gap-3 hover:bg-white/5 transition rounded text-sm"
                  >
                    <div className="flex items-center gap-3 min-w-[240px]">
                      <span
                        className={`w-1.5 h-11 rounded-full shrink-0 ${
                          g.row.win ? "bg-[#7cd438]" : "bg-[#ff857a]"
                        }`}
                      />
                      <img
                        src={getChampionIconUrl(g.row.champion, ctx.ddVersion)}
                        alt={formatChampionDisplayName(g.row.champion)}
                        className="w-11 h-11 rounded border border-white/20 object-cover shrink-0"
                      />
                      <div>
                        <div className="flex items-center gap-2 font-bold text-[#f0ede0] text-sm sm:text-[15px]">
                          <span>{formatChampionDisplayName(g.row.champion)}</span>
                          {g.pickSlot && (
                            <span
                              className={`text-[11px] tabular-nums px-1.5 py-0.5 rounded ${
                                g.pickSlot.startsWith("B")
                                  ? "bg-[#5ea3ff]/20 text-[#5ea3ff]"
                                  : "bg-[#ff7b72]/20 text-[#ff7b72]"
                              }`}
                            >
                              {g.pickSlot}
                            </span>
                          )}
                          {g.oppRow && (
                            <span className="text-xs sm:text-[13px] font-normal text-[#a6a89e]">
                              vs{" "}
                              <strong className="text-[#ff857a]">
                                {formatChampionDisplayName(g.oppRow.champion)}
                              </strong>
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#a6a89e] mt-0.5">
                          <span
                            className={
                              g.row.win ? "text-[#7cd438] font-bold" : "text-[#ff857a] font-bold"
                            }
                          >
                            {g.row.win ? "Win" : "Loss"}
                          </span>{" "}
                          • {g.roundLabel} vs {g.oppTeam} •{" "}
                          {formatMinutesSeconds(mins)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 sm:gap-5 tabular-nums text-xs sm:text-[13px]">
                      <div>
                        <strong className="text-white">
                          {g.row.kills}/{g.row.deaths}/{g.row.assists}
                        </strong>{" "}
                        <span className="text-[#a6a89e]">({kda})</span>
                      </div>
                      {isSupport ? (
                        <>
                          <div className="text-[#5ea3ff] font-bold">
                            {g.teamKills > 0 ? `${kpPct.toFixed(0)}%` : "—"} KP
                          </div>
                          <div className="text-[#f0c020] font-bold">
                            {vspm.toFixed(2)} VS/m
                          </div>
                          <div className="text-[#7cd438] font-bold">
                            {(g.row.assists / mins).toFixed(2)} AST/m
                          </div>
                        </>
                      ) : isJungle ? (
                        <>
                          <div className="text-[#5ea3ff] font-bold">
                            {g.teamKills > 0 ? `${kpPct.toFixed(0)}%` : "—"} KP
                          </div>
                          <div className="text-[#c7c5b8]">
                            {g.row.cs} CS ({(g.row.cs / mins).toFixed(1)}/m)
                          </div>
                          <div className="text-[#7cd438] font-bold">
                            {vspm.toFixed(2)} VS/m
                          </div>
                          <div className="text-[#f0c020] font-bold">
                            GD@15 {formatSigned(g.row.goldDiff15)}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-[#c7c5b8]">
                            {g.row.cs} CS ({(g.row.cs / mins).toFixed(1)}/m)
                          </div>
                          <div className="text-[#ff857a] font-bold">
                            {dpm} DPM
                            {dmgPerGold != null
                              ? ` (${dmgPerGold.toFixed(2)}/g)`
                              : ""}
                          </div>
                          <div className="text-[#f0c020] font-bold">
                            GD@15 {formatSigned(g.row.goldDiff15)}
                          </div>
                        </>
                      )}
                      <ExternalLink className="w-4 h-4 text-[#a6a89e]" />
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-[#a6a89e] italic py-3">
              No {leaguePrefix} games recorded yet.
            </div>
          )}
        </div>
        )}
        <div className="mt-4">
          <StatsDataCredits
            leagueName={ctx.leagueName}
            seasonName={ctx.seasonName}
            sheetConfig={ctx.sheetConfig}
            variant="compact"
          />
        </div>
      </RetroWindow>
    </div>
  );
}
