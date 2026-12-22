"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Crown,
  Download,
  Flame,
  Medal,
} from "lucide-react";
import { HorizontalScrollContainer } from "@/components/HorizontalScrollContainer";
import { exportElementToPngSafe, triggerPngDownload } from "@/utils/exportImage";
import { getChampionCenteredSplashUrl } from "@/utils/riotApi";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import { getThemeGradients } from "@/utils/themes";
import {
  resolveSignatureChampion,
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
  divisionLogoUrl?: string | null;
  leagueName: string;
  leagueLogoUrl?: string | null;
  seasonName: string;
  bannerGradient?: string;
  statsStage: "regular" | "playoffs";
  isSeasonArchived?: boolean;
  isPlayoffsComplete?: boolean;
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
  divisionLogoUrl = null,
  leagueName,
  leagueLogoUrl = null,
  seasonName,
  bannerGradient,
  statsStage,
  isSeasonArchived = false,
  isPlayoffsComplete = false,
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

  const isPlayoffsInProgress =
    statsStage === "playoffs" && !isSeasonArchived && !isPlayoffsComplete;

  const isPreliminary =
    effectiveMode === "season_all_pro" &&
    (isRegularInProgress || isPlayoffsInProgress);

  const preliminaryBadgeText = isPreliminary
    ? "PRELIMINARY — IN PROGRESS"
    : "FINAL";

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

    const fullSeasonPlayer = seasonPlayers?.find(
      (p) => p.playerKey === playerKey
    );
    const seasonTopChamps =
      fullSeasonPlayer?.topChampions && fullSeasonPlayer.topChampions.length > 0
        ? fullSeasonPlayer.topChampions
        : topChampions;

    return resolveSignatureChampion({
      leagueChamps: seasonTopChamps,
      masteryTop4,
      soloTopPrioChamp: soloEntry?.soloTopPrioChamp,
      soloMatches: soloPlayerFallback?.matches,
      role: soloPlayerFallback?.role,
    });
  }

  async function handleExportPng() {
    if (exporting) return;
    setExporting(true);
    try {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
      if (typeof document !== "undefined" && "fonts" in document) {
        await document.fonts.ready;
      }
      const node = exportRef.current;
      if (!node) return;

      const imgs = Array.from(node.querySelectorAll("img"));
      if (imgs.length > 0) {
        await Promise.race([
          Promise.all(
            imgs.map(
              (img) =>
                img.complete
                  ? Promise.resolve()
                  : new Promise<void>((resolve) => {
                      const done = () => resolve();
                      img.addEventListener("load", done, { once: true });
                      img.addEventListener("error", done, { once: true });
                    })
            )
          ),
          new Promise<void>((resolve) => setTimeout(resolve, 3000)),
        ]);
      }

      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve())
      );

      const exportWidth = Math.ceil(node.offsetWidth);
      const exportHeight = Math.ceil(node.offsetHeight);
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
      const dataUrl = await exportElementToPngSafe(node, {
        backgroundColor: "#0e1211",
        pixelRatio: 2,
        width: exportWidth,
        height: exportHeight,
        style: { margin: "0" },
      });
      await triggerPngDownload(dataUrl, filename);
    } catch (err) {
      console.error("All-Pro PNG export failed:", err);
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
      ? "First Team All-Pro"
      : effectiveMode === "weekly_all_pro"
      ? "Weekly All-Pro Team"
      : "Top 5 Players of the Week";

  const exportPillText =
    effectiveMode === "season_all_pro"
      ? isPlayoffsStage
        ? "Playoffs"
        : "Regular Season"
      : activeBucket?.label ?? null;

  const resolvedBannerGradient =
    bannerGradient ??
    (selectedDivisionTheme
      ? getThemeGradients(selectedDivisionTheme).bannerGradient
      : "linear-gradient(135deg, #1b3626 0%, #121615 100%)");

  function renderModeIcon(sizeClass: string) {
    if (effectiveMode === "weekly_top5") {
      return <Flame className={`${sizeClass} text-[#fb923c] shrink-0`} />;
    }
    if (effectiveMode === "weekly_all_pro") {
      return <Medal className={`${sizeClass} text-[#38bdf8] shrink-0`} />;
    }
    return <Crown className={`${sizeClass} text-[#f0c020] shrink-0`} />;
  }

  const weeklyPlayers: WeeklySpotlightPlayer[] =
    effectiveMode === "weekly_all_pro"
      ? activeBucket?.allProByRole ?? []
      : effectiveMode === "weekly_top5"
      ? activeBucket?.top5 ?? []
      : [];

  const cards =
    effectiveMode === "season_all_pro"
      ? firstTeamAllPro.map(({ roleMeta, player }) => ({
          key: roleMeta.key,
          roleMeta,
          playerKey: player.playerKey,
          displayName: player.displayName,
          teamName: player.teamName,
          teamLogoUrl: player.teamLogoUrl,
          rating: player.leagueRating,
          isSub: Boolean(player.isSub),
          rankNumber: null as number | null,
          fetchPriorityHigh: true,
          signatureChamp: resolveSignatureChamp(
            player.playerKey,
            player.topChampions
          ),
        }))
      : weeklyPlayers.map((p, idx) => ({
          key: `${p.playerKey}-${idx}`,
          roleMeta: getRoleMeta(p.role as LeagueRole),
          playerKey: p.playerKey,
          displayName: p.displayName,
          teamName: p.teamName,
          teamLogoUrl: p.teamLogoUrl,
          rating: p.leagueRating,
          isSub: false,
          rankNumber: effectiveMode === "weekly_top5" ? idx + 1 : null,
          fetchPriorityHigh: false,
          signatureChamp:
            resolveSignatureChamp(p.playerKey, p.topChampions) ??
            p.topChampion,
        }));

  function renderCardContent(
    card: (typeof cards)[number],
    isExport = false
  ) {
    return (
      <>
        {card.signatureChamp && (
          <img
            src={getChampionCenteredSplashUrl(card.signatureChamp)}
            alt={card.signatureChamp}
            crossOrigin="anonymous"
            fetchPriority={
              !isExport && card.fetchPriorityHigh ? "high" : undefined
            }
            className={
              isExport
                ? "absolute inset-0 w-full h-full object-cover object-top opacity-70"
                : "absolute inset-0 w-full h-full object-cover object-top opacity-70 group-hover:opacity-85 group-hover:scale-105 transition duration-300"
            }
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0b100e]/90 via-[#0b100e]/40 to-transparent" />

        <div className="relative z-10 flex items-start justify-between gap-1">
          <div className="flex flex-col items-start gap-1 min-w-0">
            <span
              className={
                isExport
                  ? "inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/65 border border-white/15 text-[10px] font-extrabold uppercase tracking-wider text-[#e8e5d8] whitespace-nowrap"
                  : "inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/65 border border-white/15 text-[9.5px] lg:text-[10px] font-extrabold uppercase tracking-normal lg:tracking-wider text-[#e8e5d8] whitespace-nowrap"
              }
            >
              <img
                src={card.roleMeta.icon}
                alt={card.roleMeta.label}
                className={
                  isExport
                    ? "w-3.5 h-3.5 object-contain shrink-0"
                    : "w-3 h-3 lg:w-3.5 lg:h-3.5 object-contain shrink-0"
                }
              />
              <span>{card.roleMeta.label}</span>
            </span>
            {card.rankNumber != null && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-black/75 border border-[#f0c020]/50 text-[10px] font-black tabular-nums text-[#f0c020] leading-none">
                #{card.rankNumber}
              </span>
            )}
          </div>
          <span
            className={
              isExport
                ? "px-1.5 py-0.5 rounded bg-black/70 border border-[#f0c020]/50 text-[11px] font-black tabular-nums text-[#f0c020] shrink-0 whitespace-nowrap"
                : "px-1.5 py-0.5 rounded bg-black/70 border border-[#f0c020]/50 text-[10px] lg:text-[11px] font-black tabular-nums text-[#f0c020] shrink-0 whitespace-nowrap"
            }
          >
            {card.rating.toFixed(1)}
            {isExport ? (
              <span> rating</span>
            ) : (
              <span className="hidden xl:inline"> rating</span>
            )}
          </span>
        </div>

        <div className="relative z-10 min-w-0">
          <div
            className={
              isExport
                ? "font-extrabold text-base text-white drop-shadow flex items-center gap-1.5 min-w-0"
                : "font-extrabold text-sm sm:text-base text-white group-hover:text-[#f0c020] transition-colors drop-shadow flex items-center gap-1.5 min-w-0"
            }
          >
            <span className="min-w-0 flex-1 truncate">{card.displayName}</span>
            {card.isSub && (
              <span className="px-1 py-0.5 rounded bg-black/75 border border-white/25 text-[9px] font-bold uppercase text-[#c7c5b8] shrink-0">
                SUB
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
            {card.teamLogoUrl && (
              <img
                src={card.teamLogoUrl}
                alt={card.teamName}
                crossOrigin="anonymous"
                className="w-3.5 h-3.5 object-contain shrink-0"
              />
            )}
            <span className="min-w-0 flex-1 text-[11px] font-semibold text-[#c7c5b8] truncate">
              {card.teamName}
            </span>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div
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
                  background: `linear-gradient(90deg, ${selectedDivisionTheme.primary_color}45 0%, #121615 70%)`,
                }
              : undefined
          }
          className="bg-[#121615] border-b border-white/10 px-3 sm:px-4 py-2.5 min-h-[52px] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2"
        >
          <h2 className="order-1 flex-1 min-w-0 text-base font-extrabold uppercase tracking-wider text-[#f0c020] flex items-center gap-2">
            {renderModeIcon("w-4 h-4")}
            <span className="truncate">{titleText}</span>
          </h2>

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
            className="order-2 sm:order-3 shrink-0 xp-btn xp-btn-gold text-[11px] py-1 px-2 min-w-[32px] disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">PNG</span>
          </button>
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

        {/* Week Selector Sub-bar (same exact h-[38px] height) */}
        {effectiveMode !== "season_all_pro" && weeklyBuckets.length > 0 && (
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
          <HorizontalScrollContainer
            className="flex overflow-x-auto snap-x snap-mandatory gap-2 md:gap-2.5 pb-1.5 [scrollbar-width:thin] md:grid md:grid-cols-5 md:overflow-visible md:pb-0"
            scrollStep={200}
          >
            {cards.map((card) => {
              const baseCardClass =
                "relative w-[168px] md:w-auto min-w-0 h-[165px] md:h-[180px] shrink-0 md:shrink snap-start rounded-lg border border-white/15 overflow-hidden bg-[#101513] flex flex-col justify-between p-2 lg:p-2.5";

              if (card.isSub) {
                return (
                  <div key={card.key} className={baseCardClass}>
                    {renderCardContent(card, false)}
                  </div>
                );
              }

              return (
                <Link
                  key={card.key}
                  prefetch={false}
                  href={playerHref(card.playerKey)}
                  className={`group ${baseCardClass} hover:border-[#f0c020]/80 transition`}
                >
                  {renderCardContent(card, false)}
                </Link>
              );
            })}
          </HorizontalScrollContainer>
        </div>
      </div>

      {/* Dedicated fixed-width 5-column offscreen card for PNG export (matches broadcast-card export aesthetic) */}
      {exporting && (
        <div
          aria-hidden="true"
          className="fixed -left-[9999px] top-0 pointer-events-none"
        >
          <div ref={exportRef} className="w-[1040px] bg-[#0e1211] p-2.5">
            <div
              style={{ borderRadius: "36px" }}
              className="w-full rounded-[36px] border-[6px] border-[#c89b3c]/85 bg-[#171b19] overflow-hidden"
            >
              {/* Unified Export Header Banner */}
              <div
                style={{ background: resolvedBannerGradient }}
                className="border-b-2 border-[#4d5652] text-white flex flex-row items-center justify-between gap-4 px-7 py-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  {leagueLogoUrl && (
                    <img
                      src={leagueLogoUrl}
                      alt={leagueName}
                      crossOrigin="anonymous"
                      className="w-16 h-12 object-contain drop-shadow shrink-0"
                    />
                  )}
                  {divisionLogoUrl && (
                    <img
                      src={divisionLogoUrl}
                      alt={divisionName ?? leagueName}
                      crossOrigin="anonymous"
                      className="w-12 h-12 object-contain drop-shadow shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs uppercase tracking-wider font-bold text-[#e8e6b8]/85">
                      {leagueName} &middot; {seasonName}
                    </div>
                    <div className="wow-heading text-2xl font-extrabold text-white leading-tight truncate">
                      {titleText}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold text-white/90">
                      {divisionName && <span>{divisionName}</span>}
                      {exportPillText && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#f0c020]/15 border border-[#f0c020]/60 text-[11px] font-extrabold uppercase tracking-wider text-[#f7d560] leading-tight">
                          {exportPillText}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 opacity-95 drop-shadow">
                  {renderModeIcon("w-10 h-10")}
                </div>
              </div>

              {effectiveMode === "season_all_pro" && isPreliminary && (
                <div className="h-[34px] px-7 text-[10px] font-extrabold uppercase tracking-wider border-b flex items-center justify-between gap-2 bg-[#2b1215]/95 text-[#ff8e86] border-[#d94f4f]/35">
                  <span className="truncate">{preliminaryBadgeText}</span>
                </div>
              )}

              <div className="p-4">
                <div className="grid grid-cols-5 gap-2.5">
                  {cards.map((card) => (
                    <div
                      key={card.key}
                      className="relative min-w-0 h-[188px] rounded-xl border border-white/15 overflow-hidden bg-[#101513] flex flex-col justify-between p-2.5"
                    >
                      {renderCardContent(card, true)}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
