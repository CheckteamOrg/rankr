"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Crown, Download, Flame } from "lucide-react";
import { exportElementToPng } from "@/utils/exportImage";
import { getChampionCenteredSplashUrl } from "@/utils/riotApi";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import {
  getPriorityPickRanks,
  getRoleFilteredSoloChampions,
  type AggregatedPlayerStats,
} from "@/utils/riotStatsAggregation";
import type { SoloPrioEntry } from "@/utils/riotStatsServer";
import type { DivisionTheme } from "@/types/database";
import type {
  WeeklySpotlightBucket,
  WeeklySpotlightPlayer,
} from "@/utils/weeklySpotlight";

type SpotlightMode = "season_all_pro" | "weekly_all_pro" | "weekly_top5";

interface AllProSpotlightPanelProps {
  firstTeamAllPro: {
    roleMeta: ReturnType<typeof getRoleMeta>;
    player: AggregatedPlayerStats;
  }[];
  weeklyBuckets: WeeklySpotlightBucket[];
  selectedDivisionTheme?: DivisionTheme | null;
  divisionName?: string | null;
  leagueName: string;
  seasonName: string;
  statsStage: "regular" | "playoffs";
  isSeasonArchived?: boolean;
  hasPlayoffStats?: boolean;
  latestRegularRound?: number | null;
  regularSeasonRounds?: number | null;
  soloPrioMap?: Record<string, SoloPrioEntry>;
  players: AggregatedPlayerStats[];
  seasonPlayers?: AggregatedPlayerStats[];
  playerHref: (playerKey: string) => string;
}

export function AllProSpotlightPanel({
  firstTeamAllPro,
  weeklyBuckets,
  selectedDivisionTheme,
  divisionName,
  leagueName,
  seasonName,
  statsStage,
  isSeasonArchived = false,
  hasPlayoffStats = false,
  latestRegularRound = null,
  regularSeasonRounds = null,
  soloPrioMap,
  players,
  seasonPlayers,
  playerHref,
}: AllProSpotlightPanelProps) {
  const [mode, setMode] = useState<SpotlightMode>("season_all_pro");
  const [selectedWeekKey, setSelectedWeekKey] = useState<string>(
    () => weeklyBuckets[0]?.key ?? ""
  );
  const [exporting, setExporting] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  const activeBucket = useMemo(() => {
    if (weeklyBuckets.length === 0) return null;
    return (
      weeklyBuckets.find((b) => b.key === selectedWeekKey) ?? weeklyBuckets[0]
    );
  }, [weeklyBuckets, selectedWeekKey]);

  const effectiveMode: SpotlightMode =
    mode !== "season_all_pro" && !activeBucket ? "season_all_pro" : mode;

  // Determine whether Season All-Pro is preliminary / still in progress
  const isRegularInProgress =
    statsStage === "regular" &&
    !isSeasonArchived &&
    !hasPlayoffStats &&
    (regularSeasonRounds == null ||
      (latestRegularRound ?? 0) < regularSeasonRounds);

  const isPlayoffsInProgress = statsStage === "playoffs" && !isSeasonArchived;

  const isPreliminary =
    effectiveMode === "season_all_pro" &&
    (isRegularInProgress || isPlayoffsInProgress);

  const preliminaryBadgeText = isRegularInProgress
    ? latestRegularRound
      ? `PRELIMINARY — THROUGH ROUND ${latestRegularRound}`
      : "PRELIMINARY — REGULAR SEASON IN PROGRESS"
    : isPlayoffsInProgress
    ? "PRELIMINARY — PLAYOFFS IN PROGRESS"
    : statsStage === "playoffs"
    ? "FINAL — PLAYOFFS"
    : "FINAL — REGULAR SEASON";

  function resolveSignatureChamp(
    playerKey: string,
    topChampions: { name: string; games: number; wins: number }[]
  ): string | undefined {
    const soloEntry = soloPrioMap?.[playerKey];
    const soloPlayerFallback =
      !soloEntry && players.length > 0
        ? players.find((p) => p.playerKey === playerKey)
        : undefined;
    const masteryTop4 =
      soloEntry?.masteryTop4 ?? soloPlayerFallback?.masteryTop4;

    // Always resolve against the player's full-season league champion pool first
    // so Playoffs / Weekly / Top 5 never fall through to an unplayed Solo-Q champ
    // on a 1-game-per-champ Fearless series.
    const fullSeasonPlayer = seasonPlayers?.find(
      (p) => p.playerKey === playerKey
    );
    const seasonTopChamps =
      fullSeasonPlayer?.topChampions && fullSeasonPlayer.topChampions.length > 0
        ? fullSeasonPlayer.topChampions
        : topChampions;

    // Tier 1: #1 League Priority Pick from this season
    const leaguePrio = getPriorityPickRanks(
      seasonTopChamps,
      masteryTop4,
      "league"
    );
    for (const [champ, rank] of leaguePrio.entries()) {
      if (rank === 1) return champ;
    }

    // Tier 2: Most-played / highest-WR champion actually played this season
    // (tie-broken by Solo-Q priority pick, then Account Mastery points)
    if (seasonTopChamps.length > 0) {
      const soloTopLower = soloEntry?.soloTopPrioChamp?.toLowerCase() ?? "";
      const masteryPoints = new Map<string, number>();
      for (const m of masteryTop4 ?? []) {
        masteryPoints.set(m.championName.toLowerCase(), m.championPoints);
      }
      const sorted = [...seasonTopChamps].sort((a, b) => {
        if (b.games !== a.games) return b.games - a.games;
        const wrDiff =
          (b.games > 0 ? b.wins / b.games : 0) -
          (a.games > 0 ? a.wins / a.games : 0);
        if (Math.abs(wrDiff) > 1e-6) return wrDiff;
        const aSolo = a.name.toLowerCase() === soloTopLower ? 1 : 0;
        const bSolo = b.name.toLowerCase() === soloTopLower ? 1 : 0;
        if (bSolo !== aSolo) return bSolo - aSolo;
        return (
          (masteryPoints.get(b.name.toLowerCase()) ?? 0) -
          (masteryPoints.get(a.name.toLowerCase()) ?? 0)
        );
      });
      return sorted[0]?.name;
    }

    // Tier 3: Solo-Q priority fallback only when 0 league games exist
    if (soloEntry?.soloTopPrioChamp) return soloEntry.soloTopPrioChamp;
    if (soloPlayerFallback) {
      const soloChamps = getRoleFilteredSoloChampions(
        soloPlayerFallback.matches,
        soloPlayerFallback.role,
        7
      );
      const soloPrio = getPriorityPickRanks(soloChamps, masteryTop4, "solo");
      for (const [champ, rank] of soloPrio.entries()) {
        if (rank === 1) return champ;
      }
    }
    return undefined;
  }

  async function handleExportPng() {
    if (!exportRef.current || exporting) return;
    setExporting(true);
    try {
      await new Promise((r) => setTimeout(r, 40));
      const slugBase =
        effectiveMode === "season_all_pro"
          ? `rankr-all-pro-${statsStage}`
          : effectiveMode === "weekly_all_pro"
          ? `rankr-weekly-all-pro-${activeBucket?.label ?? "week"}`
          : `rankr-top5-${activeBucket?.label ?? "week"}`;
      const filename = `${slugBase
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")}.png`;
      const dataUrl = await exportElementToPng(exportRef.current, {
        backgroundColor: "#0e1211",
        pixelRatio: 2,
      });
      const link = document.createElement("a");
      link.download = filename;
      link.href = dataUrl;
      link.click();
    } finally {
      setExporting(false);
    }
  }

  const isPlayoffsStage = statsStage === "playoffs";
  const stageAllProLabel = isPlayoffsStage ? "Playoffs All-Pro" : "Season All-Pro";
  const stageAllProShort = isPlayoffsStage ? "Playoffs" : "Season";

  const activeBucketIndex = useMemo(() => {
    if (weeklyBuckets.length === 0 || !activeBucket) return 0;
    const idx = weeklyBuckets.findIndex((b) => b.key === activeBucket.key);
    return idx >= 0 ? idx : 0;
  }, [weeklyBuckets, activeBucket]);

  // weeklyBuckets is sorted newest-first (index 0 = latest week)
  const canPrevWeek = activeBucketIndex < weeklyBuckets.length - 1;
  const canNextWeek = activeBucketIndex > 0;

  const titleText =
    effectiveMode === "season_all_pro"
      ? exporting && isPlayoffsStage
        ? "Playoffs First Team All-Pro"
        : "First Team All-Pro"
      : effectiveMode === "weekly_all_pro"
      ? exporting && activeBucket?.label
        ? `Weekly All-Pro — ${activeBucket.label}`
        : "Weekly All-Pro"
      : exporting && activeBucket?.label
      ? `Top 5 of the Week — ${activeBucket.label}`
      : "Top 5 of the Week";

  const weeklyPlayers: WeeklySpotlightPlayer[] =
    effectiveMode === "weekly_all_pro"
      ? activeBucket?.allProByRole ?? []
      : effectiveMode === "weekly_top5"
      ? activeBucket?.top5 ?? []
      : [];

  return (
    <div
      ref={exportRef}
      style={
        exporting
          ? undefined
          : selectedDivisionTheme
          ? {
              borderColor: `${selectedDivisionTheme.primary_color}66`,
              borderTopWidth: "3px",
              borderTopColor: selectedDivisionTheme.primary_color,
            }
          : undefined
      }
      className={
        exporting
          ? "mb-6 rounded-xl border-[3px] border-[#c89b3c] bg-[#101513] overflow-hidden shadow-2xl"
          : "mb-6 xp-panel overflow-hidden"
      }
    >
      {/* Header Bar */}
      <div
        style={
          selectedDivisionTheme
            ? {
                background: `linear-gradient(90deg, ${selectedDivisionTheme.primary_color}45 0%, #121615 70%)`,
              }
            : undefined
        }
        className="bg-[#121615] border-b border-white/10 px-3 sm:px-4 py-2.5 min-h-[52px] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2"
      >
        <h2 className="order-1 flex-1 min-w-0 text-base font-extrabold uppercase tracking-wider text-[#f0c020] flex items-center gap-2">
          {effectiveMode === "weekly_top5" ? (
            <Flame className="w-4 h-4 shrink-0" />
          ) : (
            <Crown className="w-4 h-4 shrink-0" />
          )}
          <span className="truncate">{titleText}</span>
        </h2>

        {exporting ? (
          <div className="order-2 shrink-0 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#d7d4c8]">
            <span>
              {leagueName} {seasonName}
              {divisionName ? ` • ${divisionName}` : ""}
            </span>
          </div>
        ) : (
          <>
            {weeklyBuckets.length > 0 && (
              <div
                className="order-3 sm:order-2 w-full sm:w-auto xp-seg grid grid-cols-3 sm:inline-flex"
                role="tablist"
                aria-label="All-Pro spotlight mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveMode === "season_all_pro"}
                  onClick={() => setMode("season_all_pro")}
                  className={`xp-seg-item ${
                    effectiveMode === "season_all_pro" ? "xp-seg-active" : ""
                  }`}
                >
                  <span className="sm:hidden">{stageAllProShort}</span>
                  <span className="hidden sm:inline">{stageAllProLabel}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveMode === "weekly_all_pro"}
                  onClick={() => setMode("weekly_all_pro")}
                  className={`xp-seg-item ${
                    effectiveMode === "weekly_all_pro" ? "xp-seg-active" : ""
                  }`}
                >
                  <span className="sm:hidden">Weekly</span>
                  <span className="hidden sm:inline">Weekly All-Pro</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveMode === "weekly_top5"}
                  onClick={() => setMode("weekly_top5")}
                  className={`xp-seg-item ${
                    effectiveMode === "weekly_top5" ? "xp-seg-active" : ""
                  }`}
                >
                  <span className="sm:hidden">Top 5</span>
                  <span className="hidden sm:inline">Top 5 Week</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleExportPng}
              disabled={exporting}
              title="Export spotlight graphic as PNG"
              aria-label="Export spotlight graphic as PNG"
              className="order-2 sm:order-3 shrink-0 xp-btn xp-btn-gold text-[11px] py-1 px-2 min-w-[32px]"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">PNG</span>
            </button>
          </>
        )}
      </div>

      {/* Fixed-height Context Sub-bar (h-[38px] in all modes/stages so cards never bounce vertically) */}
      {effectiveMode === "season_all_pro" && (
        <div
          className={`h-[38px] px-3 sm:px-4 text-[10px] font-extrabold uppercase tracking-wider border-b flex items-center justify-between gap-2 ${
            isPreliminary
              ? "bg-[#2b1215]/95 text-[#ff8e86] border-[#d94f4f]/35"
              : "bg-[#132219] text-[#7ee288] border-white/10"
          }`}
        >
          <span className="truncate">{preliminaryBadgeText}</span>
        </div>
      )}

      {/* Week Selector Sub-bar (same exact h-[38px] height; hidden during PNG export) */}
      {effectiveMode !== "season_all_pro" &&
        weeklyBuckets.length > 0 &&
        !exporting && (
          <div className="h-[38px] px-3 sm:px-4 bg-[#101513] border-b border-white/10 flex items-center justify-between sm:justify-end gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#a6a89e] shrink-0">
              Week
            </span>
            <div className="flex items-center gap-1 flex-1 sm:flex-initial justify-end min-w-0">
              <button
                type="button"
                onClick={() => {
                  const prev = weeklyBuckets[activeBucketIndex + 1];
                  if (prev) setSelectedWeekKey(prev.key);
                }}
                disabled={!canPrevWeek}
                title="Previous week"
                aria-label="Previous week"
                className="xp-btn !px-1.5 !py-0.5 min-w-[26px]"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <select
                aria-label="Select stat week"
                value={activeBucket?.key ?? ""}
                onChange={(e) => setSelectedWeekKey(e.target.value)}
                className="xp-input text-[11px] py-0.5 px-2 flex-1 sm:flex-initial sm:min-w-[175px] max-w-[240px]"
              >
                {weeklyBuckets.map((b) => (
                  <option key={b.key} value={b.key}>
                    {b.label} ({b.sublabel})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const next = weeklyBuckets[activeBucketIndex - 1];
                  if (next) setSelectedWeekKey(next.key);
                }}
                disabled={!canNextWeek}
                title="Next week"
                aria-label="Next week"
                className="xp-btn !px-1.5 !py-0.5 min-w-[26px]"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

      {/* Cards Grid */}
      <div className="p-3">
        {effectiveMode === "season_all_pro" ? (
          <div className="flex overflow-x-auto snap-x snap-mandatory gap-2.5 pb-1 lg:grid lg:grid-cols-5 lg:overflow-visible lg:pb-0">
            {firstTeamAllPro.map(({ roleMeta, player }) => {
              const signatureChamp = resolveSignatureChamp(
                player.playerKey,
                player.topChampions
              );
              const cardContent = (
                <>
                  {signatureChamp && (
                    <img
                      src={getChampionCenteredSplashUrl(signatureChamp)}
                      alt={signatureChamp}
                      crossOrigin="anonymous"
                      fetchPriority="high"
                      className="absolute inset-0 w-full h-full object-cover object-top opacity-70 group-hover:opacity-85 group-hover:scale-105 transition duration-300"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0b100e]/90 via-[#0b100e]/40 to-transparent" />

                  <div className="relative z-10 flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/65 border border-white/15 text-[10px] font-extrabold uppercase tracking-wider text-[#e8e5d8]">
                      <img
                        src={roleMeta.icon}
                        alt={roleMeta.label}
                        className="w-3.5 h-3.5 object-contain shrink-0"
                      />
                      <span>{roleMeta.label}</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-black/70 border border-[#f0c020]/50 text-[11px] font-black tabular-nums text-[#f0c020]">
                      {player.leagueRating.toFixed(1)} rating
                    </span>
                  </div>

                  <div className="relative z-10 min-w-0">
                    <div className="font-extrabold text-sm sm:text-base text-white group-hover:text-[#f0c020] transition-colors truncate drop-shadow flex items-center gap-1.5">
                      <span className="truncate">{player.displayName}</span>
                      {player.isSub && (
                        <span className="px-1 py-0.5 rounded bg-black/75 border border-white/25 text-[9px] font-bold uppercase text-[#c7c5b8] shrink-0">
                          SUB
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                      {player.teamLogoUrl && (
                        <img
                          src={player.teamLogoUrl}
                          alt={player.teamName}
                          crossOrigin="anonymous"
                          className="w-3.5 h-3.5 object-contain shrink-0"
                        />
                      )}
                      <span className="text-[11px] font-semibold text-[#c7c5b8] truncate">
                        {player.teamName}
                      </span>
                    </div>
                  </div>
                </>
              );
              if (player.isSub) {
                return (
                  <div
                    key={roleMeta.key}
                    className="relative min-w-[155px] h-[160px] shrink-0 snap-start md:min-w-0 md:h-[180px] rounded-lg border border-white/15 overflow-hidden bg-[#101513] flex flex-col justify-between p-2.5"
                  >
                    {cardContent}
                  </div>
                );
              }
              return (
                <Link
                  key={roleMeta.key}
                  prefetch={false}
                  href={playerHref(player.playerKey)}
                  className="group relative min-w-[155px] h-[160px] shrink-0 snap-start md:min-w-0 md:h-[180px] rounded-lg border border-white/15 hover:border-[#f0c020]/80 overflow-hidden bg-[#101513] flex flex-col justify-between p-2.5 transition"
                >
                  {cardContent}
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="flex overflow-x-auto snap-x snap-mandatory gap-2.5 pb-1 lg:grid lg:grid-cols-5 lg:overflow-visible lg:pb-0">
            {weeklyPlayers.map((p, idx) => {
              const roleMeta = getRoleMeta(p.role as LeagueRole);
              const signatureChamp =
                resolveSignatureChamp(p.playerKey, p.topChampions) ??
                p.topChampion;
              return (
                <Link
                  key={`${p.playerKey}-${idx}`}
                  prefetch={false}
                  href={playerHref(p.playerKey)}
                  className="group relative min-w-[155px] h-[160px] shrink-0 snap-start md:min-w-0 md:h-[180px] rounded-lg border border-white/15 hover:border-[#f0c020]/80 overflow-hidden bg-[#101513] flex flex-col justify-between p-2.5 transition"
                >
                  {signatureChamp && (
                    <img
                      src={getChampionCenteredSplashUrl(signatureChamp)}
                      alt={signatureChamp}
                      crossOrigin="anonymous"
                      className="absolute inset-0 w-full h-full object-cover object-top opacity-70 group-hover:opacity-85 group-hover:scale-105 transition duration-300"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0b100e]/90 via-[#0b100e]/40 to-transparent" />

                  <div className="relative z-10 flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/65 border border-white/15 text-[10px] font-extrabold uppercase tracking-wider text-[#e8e5d8]">
                      {effectiveMode === "weekly_top5" && (
                        <span className="text-[#f0c020] mr-0.5">#{idx + 1}</span>
                      )}
                      <img
                        src={roleMeta.icon}
                        alt={roleMeta.label}
                        className="w-3.5 h-3.5 object-contain shrink-0"
                      />
                      <span>{roleMeta.label}</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-black/70 border border-[#f0c020]/50 text-[11px] font-black tabular-nums text-[#f0c020]">
                      {p.leagueRating.toFixed(1)} rating
                    </span>
                  </div>

                  <div className="relative z-10 min-w-0">
                    <div className="font-extrabold text-sm sm:text-base text-white group-hover:text-[#f0c020] transition-colors truncate drop-shadow">
                      {p.displayName}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                      {p.teamLogoUrl && (
                        <img
                          src={p.teamLogoUrl}
                          alt={p.teamName}
                          crossOrigin="anonymous"
                          className="w-3.5 h-3.5 object-contain shrink-0"
                        />
                      )}
                      <span className="text-[11px] font-semibold text-[#c7c5b8] truncate">
                        {p.teamName}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
