"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Crown, Download, Flame } from "lucide-react";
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
      ? `PRELIMINARY — REGULAR SEASON IN PROGRESS (THROUGH ROUND ${latestRegularRound})`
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

    const leaguePrio = getPriorityPickRanks(topChampions, masteryTop4, "league");
    for (const [champ, rank] of leaguePrio.entries()) {
      if (rank === 1) return champ;
    }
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
    return topChampions[0]?.name;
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

  const titleText =
    effectiveMode === "season_all_pro"
      ? "First Team All-Pro"
      : effectiveMode === "weekly_all_pro"
      ? `Weekly All-Pro — ${activeBucket?.label ?? ""}`
      : `Top 5 of the Week — ${activeBucket?.label ?? ""}`;

  const subtitleText =
    effectiveMode === "season_all_pro"
      ? "Top-rated player per role"
      : effectiveMode === "weekly_all_pro"
      ? `Top-rated player per role • ${activeBucket?.sublabel ?? ""}`
      : `Top 5 players across all roles • ${activeBucket?.sublabel ?? ""}`;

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
        selectedDivisionTheme
          ? {
              borderColor: `${selectedDivisionTheme.primary_color}66`,
              borderTopWidth: "3px",
              borderTopColor: selectedDivisionTheme.primary_color,
            }
          : undefined
      }
      className="mb-6 xp-panel overflow-hidden"
    >
      {/* Header Bar */}
      <div
        style={
          selectedDivisionTheme
            ? {
                background: `linear-gradient(90deg, ${selectedDivisionTheme.primary_color}38 0%, #121615 70%)`,
              }
            : undefined
        }
        className="bg-[#121615] border-b border-white/10 px-4 py-2.5 min-h-[54px] flex flex-wrap items-center justify-between gap-2"
      >
        <div className="min-w-0">
          <h2 className="text-base font-extrabold uppercase tracking-wider text-[#f0c020] flex items-center gap-2">
            {effectiveMode === "weekly_top5" ? (
              <Flame className="w-4 h-4 shrink-0" />
            ) : (
              <Crown className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">{titleText}</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2 mt-0.5">
            <span className="text-[11px] text-[#a6a89e]">{subtitleText}</span>
            {exporting && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#c7c5b8]">
                • {leagueName} {seasonName}
                {divisionName ? ` • ${divisionName}` : ""}
              </span>
            )}
          </div>
        </div>

        {/* Controls (hidden during PNG export so exported graphic is clean) */}
        {!exporting && (
          <div className="flex flex-wrap items-center gap-1.5">
            {weeklyBuckets.length > 0 && (
              <div className="inline-flex items-center rounded bg-black/40 border border-white/15 p-0.5">
                <button
                  type="button"
                  onClick={() => setMode("season_all_pro")}
                  className={`px-2 py-1 rounded text-[11px] font-bold transition ${
                    effectiveMode === "season_all_pro"
                      ? "bg-[#f0c020]/20 text-[#f0c020] border border-[#f0c020]/50"
                      : "text-[#a6a89e] hover:text-white border border-transparent"
                  }`}
                >
                  Season All-Pro
                </button>
                <button
                  type="button"
                  onClick={() => setMode("weekly_all_pro")}
                  className={`px-2 py-1 rounded text-[11px] font-bold transition ${
                    effectiveMode === "weekly_all_pro"
                      ? "bg-[#f0c020]/20 text-[#f0c020] border border-[#f0c020]/50"
                      : "text-[#a6a89e] hover:text-white border border-transparent"
                  }`}
                >
                  Weekly All-Pro
                </button>
                <button
                  type="button"
                  onClick={() => setMode("weekly_top5")}
                  className={`px-2 py-1 rounded text-[11px] font-bold transition ${
                    effectiveMode === "weekly_top5"
                      ? "bg-[#f0c020]/20 text-[#f0c020] border border-[#f0c020]/50"
                      : "text-[#a6a89e] hover:text-white border border-transparent"
                  }`}
                >
                  Top 5 Week
                </button>
              </div>
            )}

            {effectiveMode !== "season_all_pro" && weeklyBuckets.length > 0 && (
              <select
                aria-label="Select stat week"
                value={activeBucket?.key ?? ""}
                onChange={(e) => setSelectedWeekKey(e.target.value)}
                className="xp-input text-[11px] py-1 px-2 max-w-[190px]"
              >
                {weeklyBuckets.map((b) => (
                  <option key={b.key} value={b.key}>
                    {b.label} ({b.sublabel})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={handleExportPng}
              disabled={exporting}
              title="Export graphic as PNG"
              className="xp-btn xp-btn-gold text-[11px] py-1 px-2"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export PNG</span>
            </button>
          </div>
        )}
      </div>

      {/* Preliminary / In-Progress Safeguard Banner (always visible on export when Season All-Pro is preliminary) */}
      {effectiveMode === "season_all_pro" && (isPreliminary || exporting) && (
        <div
          className={`px-4 py-1.5 text-[10px] font-extrabold uppercase tracking-wider border-b border-white/10 flex items-center justify-between gap-2 ${
            isPreliminary
              ? "bg-[#2a2210] text-[#f0c020]"
              : "bg-[#132219] text-[#7ee288]"
          }`}
        >
          <span>{preliminaryBadgeText}</span>
          {exporting && (
            <span className="text-[#a6a89e] font-semibold">leaguerankr.com</span>
          )}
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
                      {player.leagueRating.toFixed(1)}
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
                p.topChampion ??
                resolveSignatureChamp(p.playerKey, p.topChampions);
              const gamesWord = p.games === 1 ? "game" : "games";
              return (
                <Link
                  key={`${p.playerKey}-${idx}`}
                  prefetch={false}
                  href={playerHref(p.playerKey)}
                  className="group relative min-w-[165px] h-[175px] shrink-0 snap-start md:min-w-0 md:h-[190px] rounded-lg border border-white/15 hover:border-[#f0c020]/80 overflow-hidden bg-[#101513] flex flex-col justify-between p-2.5 transition"
                >
                  {signatureChamp && (
                    <img
                      src={getChampionCenteredSplashUrl(signatureChamp)}
                      alt={signatureChamp}
                      crossOrigin="anonymous"
                      className="absolute inset-0 w-full h-full object-cover object-top opacity-70 group-hover:opacity-85 group-hover:scale-105 transition duration-300"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0b100e]/95 via-[#0b100e]/45 to-transparent" />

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
                      {p.leagueRating.toFixed(1)}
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
                    <div className="mt-1 text-[10px] font-semibold text-[#d7d4c8] truncate">
                      {p.wins}–{p.losses} ({p.games} {gamesWord}) •{" "}
                      {p.kda.toFixed(1)} KDA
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
