"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowLeftRight,
  Ban,
  Calendar,
  Flame,
  History,
  KeyRound,
  Shuffle,
  Trophy,
} from "lucide-react";
import { RetroWindow } from "@/components/RetroWindow";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import { OffroleBadge } from "@/components/stats/OffroleBadge";
import { getChampionIconUrl } from "@/utils/riotApi";
import { getRoleMeta } from "@/utils/roles";
import {
  deriveLeaguePrefix,
  formatChampionDisplayName,
} from "@/utils/formatters";
import { resolveDivisionTheme } from "@/utils/themes";
import {
  ALERT_TAG_STYLE,
  STAT_NOTABLE_DELTA,
  formatSoloRank,
  getMutedRoleStatColor,
  getRoleRankRgb,
  groupContestedByPairing,
  renderStatIcons,
} from "@/utils/matchupUi";
import { ChampionMatchupHover } from "@/components/stats/ChampionMatchupHover";
import {
  championStatsHref,
  matchStatsHref,
  matchupStatsHref,
  playerStatsHref,
  teamStatsHref,
} from "@/utils/statsLinks";
import type { DivisionTheme } from "@/types/database";
import type {
  MatchupBreakdown,
  MatchupLanePlayer,
} from "@/utils/matchupAnalysis";

export interface MatchupDivisionOption {
  id: string;
  name: string;
  slug: string;
}

export interface MatchupTeamOption {
  teamId: string;
  teamName: string;
  divisionId: string;
  divisionName: string;
  logoUrl: string | null;
}

export interface UpcomingScheduledMatchLink {
  id: string;
  roundLabel: string;
  bestOf: number;
}

interface TaleOfTheTapeViewProps {
  ddVersion: string;
  leagueName: string;
  seasonName: string;
  seasonSlug: string | null;
  divisionName: string;
  divisionThemeKey: string;
  divisionThemes: DivisionTheme[];
  divisionOptions: MatchupDivisionOption[];
  selectedDivisionId: string;
  teamOptions: MatchupTeamOption[];
  breakdown: MatchupBreakdown | null;
  breakdownRegular?: MatchupBreakdown | null;
  breakdownPlayoffs?: MatchupBreakdown | null;
  selectedTeamAId: string;
  selectedTeamBId: string;
  scheduledMatchId?: string | null;
  isSwapped?: boolean;
  fearlessDraft?: boolean;
  upcomingScheduledMatch?: UpcomingScheduledMatchLink | null;
}

function ComparisonBar({
  label,
  title,
  leftDisplay,
  rightDisplay,
  leftVal,
  rightVal,
  higherIsBetter = true,
  neutral = false,
  showTooltipHint = false,
  minDelta = 0,
  grayscale = false,
}: {
  label: string;
  title?: string;
  leftDisplay: string;
  rightDisplay: string;
  leftVal: number | null;
  rightVal: number | null;
  higherIsBetter?: boolean;
  neutral?: boolean;
  showTooltipHint?: boolean;
  minDelta?: number;
  grayscale?: boolean;
}) {
  const isNeutral = neutral || grayscale;
  const hasBoth = leftVal !== null && rightVal !== null;
  const meetsDelta = hasBoth && Math.abs(leftVal - rightVal) >= minDelta;
  const leftBetter =
    !isNeutral &&
    meetsDelta &&
    leftVal !== rightVal &&
    (higherIsBetter ? leftVal > rightVal : leftVal < rightVal);
  const rightBetter =
    !isNeutral &&
    meetsDelta &&
    leftVal !== rightVal &&
    (higherIsBetter ? rightVal > leftVal : rightVal < leftVal);

  let leftPct = 50;
  if (hasBoth) {
    const absA = Math.abs(leftVal);
    const absB = Math.abs(rightVal);
    if (leftVal >= 0 && rightVal >= 0 && absA + absB > 0) {
      leftPct = Math.min(82, Math.max(18, (leftVal / (leftVal + rightVal)) * 100));
    } else if (leftVal !== rightVal) {
      const span = Math.max(absA, absB, 1);
      const diffNorm = (leftVal - rightVal) / (2 * span);
      leftPct = Math.min(82, Math.max(18, 50 + diffNorm * 40));
    }
  }

  return (
    <div
      className={`space-y-1 ${grayscale ? "grayscale opacity-55" : ""}`}
      title={title}
    >
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs">
        <span
          className={`tabular-nums font-bold inline-flex items-center gap-1 whitespace-nowrap ${
            leftBetter ? "text-[#7cd438]" : "text-[#e8e5d8]"
          }`}
        >
          <span>{leftDisplay}</span>
          {leftBetter && (
            <span className="text-[10px] text-[#7cd438]" aria-hidden="true">
              ◀
            </span>
          )}
        </span>
        <span
          className={`text-[10px] font-bold uppercase tracking-wider text-[#a6a89e] text-center whitespace-nowrap ${
            showTooltipHint
              ? "cursor-help underline decoration-dotted decoration-white/35 underline-offset-2"
              : ""
          }`}
        >
          {label}
        </span>
        <span
          className={`tabular-nums font-bold inline-flex items-center justify-end gap-1 whitespace-nowrap ${
            rightBetter ? "text-[#7cd438]" : "text-[#e8e5d8]"
          }`}
        >
          {rightBetter && (
            <span className="text-[10px] text-[#7cd438]" aria-hidden="true">
              ▶
            </span>
          )}
          <span>{rightDisplay}</span>
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full overflow-hidden bg-black/50 flex border border-white/10">
        <div
          style={{
            width: `${leftPct}%`,
            backgroundColor: "#3b82f6",
            opacity: leftBetter ? 0.95 : isNeutral || !meetsDelta ? 0.7 : 0.55,
          }}
          className="h-full transition-all"
        />
        <div
          style={{
            width: `${100 - leftPct}%`,
            backgroundColor: "#ef4444",
            opacity: rightBetter ? 0.95 : isNeutral || !meetsDelta ? 0.7 : 0.55,
          }}
          className="h-full transition-all"
        />
      </div>
    </div>
  );
}

function LanePlayerCell({
  player,
  align,
  ddVersion,
  seasonSlug,
  divisionSlug,
}: {
  player: MatchupLanePlayer | null;
  align: "left" | "right";
  ddVersion: string;
  seasonSlug: string | null;
  divisionSlug: string | null;
}) {
  if (!player) {
    return (
      <div
        className={`text-xs text-[#8e9286] ${
          align === "right" ? "text-right" : "text-left"
        }`}
      >
        No rostered player
      </div>
    );
  }
  const solo = formatSoloRank(player.soloTier, player.soloRank, player.soloLp);
  const isRight = align === "right";

  return (
    <div
      className={`min-w-0 space-y-2.5 ${
        isRight ? "text-right lg:pr-1.5" : "text-left"
      }`}
    >
      <div
        className={`flex flex-wrap items-center gap-2 min-w-0 max-w-full ${
          isRight ? "justify-end" : "justify-start"
        }`}
      >
        <Link
          href={playerStatsHref(player.playerKey, "/stats", seasonSlug)}
          prefetch={false}
          className="text-xl sm:text-2xl font-black text-[#f0ede0] hover:text-[#f0c020] hover:underline truncate max-w-full leading-tight"
        >
          {player.displayName}
        </Link>
      </div>

      <div
        className={`flex flex-wrap items-center gap-1.5 text-xs sm:text-sm ${
          isRight ? "justify-end" : "justify-start"
        }`}
      >
        <span className={`font-bold ${solo.className}`}>{solo.label}</span>
        <OffroleBadge status={player.offroleStatus} compact />
      </div>

      <div
        className={`flex flex-wrap items-center gap-2 ${
          isRight ? "justify-end" : "justify-start"
        }`}
      >
        {player.topChampions.map((c) => (
          <ChampionMatchupHover
            key={c.name}
            championName={c.name}
            role={player.role}
            href={championStatsHref(c.name, "/stats", seasonSlug, divisionSlug)}
            iconUrl={getChampionIconUrl(c.name, ddVersion)}
            title={`${c.name} (${c.wins}W–${c.games - c.wins}L ${
              c.source === "league" ? "League" : "SoloQ"
            })`}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-md border border-white/15 bg-black/50 overflow-hidden hover:border-[#f0c020]/70 transition shrink-0 block"
          >
            <img
              src={getChampionIconUrl(c.name, ddVersion)}
              alt={c.name}
              width={56}
              height={56}
              className="w-full h-full object-cover"
            />
          </ChampionMatchupHover>
        ))}
      </div>
    </div>
  );
}

export function TaleOfTheTapeView({
  ddVersion,
  leagueName,
  seasonName,
  seasonSlug,
  divisionName,
  divisionThemeKey,
  divisionThemes,
  divisionOptions,
  selectedDivisionId,
  teamOptions,
  breakdown: initialBreakdown,
  breakdownRegular = null,
  breakdownPlayoffs = null,
  selectedTeamAId,
  selectedTeamBId,
  scheduledMatchId = null,
  isSwapped = false,
  fearlessDraft = false,
  upcomingScheduledMatch = null,
}: TaleOfTheTapeViewProps) {
  const router = useRouter();
  const hasBothStages = Boolean(
    breakdownRegular &&
      breakdownPlayoffs &&
      breakdownRegular.teamA.playoffGames > 0 &&
      breakdownRegular.teamB.playoffGames > 0
  );
  const [stageBucket, setStageBucket] = useState<"regular" | "playoffs">(
    hasBothStages && initialBreakdown?.statsStage === "playoffs"
      ? "playoffs"
      : "regular"
  );

  useEffect(() => {
    setStageBucket(
      hasBothStages && initialBreakdown?.statsStage === "playoffs"
        ? "playoffs"
        : "regular"
    );
  }, [selectedTeamAId, selectedTeamBId, initialBreakdown?.statsStage, hasBothStages]);

  const breakdown =
    hasBothStages && stageBucket === "playoffs" && breakdownPlayoffs
      ? breakdownPlayoffs
      : breakdownRegular ?? initialBreakdown;

  const divTheme = resolveDivisionTheme(divisionThemeKey, divisionThemes);
  const leaguePrefix = deriveLeaguePrefix(leagueName);
  const windowTheme =
    divisionThemeKey === "dragon"
      ? "dragon"
      : divisionThemeKey === "baron"
      ? "baron"
      : "scdl";

  const scopedTeams =
    selectedDivisionId && selectedDivisionId !== "all"
      ? teamOptions.filter((t) => t.divisionId === selectedDivisionId)
      : teamOptions;

  function handleSelectDivision(nextDivId: string) {
    const nextDivTeams =
      nextDivId === "all"
        ? teamOptions
        : teamOptions.filter((t) => t.divisionId === nextDivId);
    const nextA = nextDivTeams[0]?.teamId ?? "";
    const nextB = nextDivTeams[1]?.teamId ?? "";
    router.push(
      `/stats/matchup?${new URLSearchParams({
        ...(seasonSlug ? { season: seasonSlug } : {}),
        division: nextDivId,
        ...(nextA ? { teamA: nextA } : {}),
        ...(nextB ? { teamB: nextB } : {}),
      }).toString()}`
    );
  }

  function handleSelectTeams(nextA: string, nextB: string) {
    router.push(
      `/stats/matchup?${new URLSearchParams({
        ...(seasonSlug ? { season: seasonSlug } : {}),
        ...(selectedDivisionId ? { division: selectedDivisionId } : {}),
        teamA: nextA,
        teamB: nextB,
      }).toString()}`
    );
  }

  function handleSwapTeams() {
    if (scheduledMatchId) {
      router.push(
        `/stats/matchup/${encodeURIComponent(scheduledMatchId)}${
          isSwapped ? "" : "?swap=1"
        }`
      );
      return;
    }
    handleSelectTeams(selectedTeamBId, selectedTeamAId);
  }

  const selectedDivisionSlug =
    divisionOptions.find((d) => d.id === selectedDivisionId)?.slug ?? null;
  const tA = breakdown?.teamA;
  const tB = breakdown?.teamB;
  const sideMode = breakdown?.sideMode ?? "bo1";
  const isSided = sideMode !== "neutral";
  const heroBannerGradient = isSided
    ? "linear-gradient(90deg, rgba(29, 78, 216, 0.52) 0%, rgba(18, 30, 54, 0.92) 32%, rgba(20, 22, 24, 0.96) 50%, rgba(56, 20, 24, 0.92) 68%, rgba(185, 28, 28, 0.52) 100%)"
    : "linear-gradient(90deg, rgba(32, 38, 36, 0.95) 0%, rgba(18, 21, 20, 0.98) 50%, rgba(32, 38, 36, 0.95) 100%)";

  const fmtGd15 = (v: number | null) =>
    v === null ? "—" : `${v >= 0 ? "+" : ""}${Math.round(v).toLocaleString()}`;
  const fmtPct = (v: number | null) =>
    v === null ? "—" : `${Math.round(v)}%`;
  const fmtRecord = (wins: number, games: number) =>
    games > 0
      ? `${wins}–${games - wins} in ${games} ${games === 1 ? "game" : "games"}`
      : "no qualifying games";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={
            breakdown?.beforeSeriesKey
              ? matchStatsHref(breakdown.beforeSeriesKey, "/stats", seasonSlug)
              : `/schedules${seasonSlug ? `?season=${encodeURIComponent(seasonSlug)}` : ""}`
          }
          prefetch={false}
          className="xp-btn text-xs shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>
            {breakdown?.beforeSeriesKey ? "Back to Match Box Score" : "Back to Schedules"}
          </span>
        </Link>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-2 max-w-full">
          {hasBothStages && (
            <div
              className="xp-seg inline-flex shrink-0"
              role="tablist"
              aria-label="Matchup stats stage"
            >
              <button
                type="button"
                role="tab"
                aria-selected={stageBucket === "regular"}
                onClick={() => setStageBucket("regular")}
                className={`xp-seg-item ${
                  stageBucket === "regular" ? "xp-seg-active" : ""
                }`}
              >
                <Calendar className="w-3 h-3 shrink-0" />
                Season
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={stageBucket === "playoffs"}
                onClick={() => setStageBucket("playoffs")}
                className={`xp-seg-item ${
                  stageBucket === "playoffs" ? "xp-seg-active" : ""
                }`}
              >
                <Trophy className="w-3 h-3 shrink-0" />
                Playoffs
              </button>
            </div>
          )}
          {divisionOptions.length > 1 && (
            <select
              aria-label="Division"
              value={selectedDivisionId}
              onChange={(e) => handleSelectDivision(e.target.value)}
              className="xp-inset px-2.5 py-1 text-xs font-bold shrink-0"
            >
              {divisionOptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
          <div className="flex flex-nowrap items-center justify-end gap-1.5 min-w-0 max-w-full">
            <select
              aria-label={isSided ? "Blue Side Team" : "Team A"}
              title={isSided ? "Blue Side Team" : "Team A"}
              value={selectedTeamAId}
              onChange={(e) => handleSelectTeams(e.target.value, selectedTeamBId)}
              className={`xp-inset px-2 sm:px-2.5 py-1 text-xs font-bold min-w-0 max-w-[138px] sm:max-w-none truncate ${
                isSided ? "border-[#3b82f6]/55" : ""
              }`}
            >
              {scopedTeams.map((t) => (
                <option key={t.teamId} value={t.teamId}>
                  {selectedDivisionId === "all"
                    ? `${t.teamName} (${t.divisionName})`
                    : t.teamName}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleSwapTeams}
              title={isSided ? "Swap Blue / Red sides" : "Swap teams"}
              className="xp-btn text-xs !px-2 !py-1 shrink-0"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-[#f0c020]" />
            </button>
            <select
              aria-label={isSided ? "Red Side Team" : "Team B"}
              title={isSided ? "Red Side Team" : "Team B"}
              value={selectedTeamBId}
              onChange={(e) => handleSelectTeams(selectedTeamAId, e.target.value)}
              className={`xp-inset px-2 sm:px-2.5 py-1 text-xs font-bold min-w-0 max-w-[138px] sm:max-w-none truncate ${
                isSided ? "border-[#ef4444]/55" : ""
              }`}
            >
              {scopedTeams.map((t) => (
                <option key={t.teamId} value={t.teamId}>
                  {selectedDivisionId === "all"
                    ? `${t.teamName} (${t.divisionName})`
                    : t.teamName}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {!scheduledMatchId &&
        !breakdown?.beforeSeriesKey &&
        upcomingScheduledMatch && (
          <div className="px-3.5 py-2 rounded border border-[#c89b3c]/45 bg-[#201c11] text-xs text-[#f0ede0] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold">
              <Calendar className="w-4 h-4 text-[#f0c020] shrink-0" />
              <span>
                Upcoming Scheduled Match:{" "}
                <span className="text-[#f0c020]">
                  {upcomingScheduledMatch.roundLabel} • Bo
                  {upcomingScheduledMatch.bestOf}
                </span>
              </span>
            </div>
            <Link
              href={matchupStatsHref(seasonSlug, {
                matchId: upcomingScheduledMatch.id,
              })}
              prefetch={false}
              className="underline font-bold text-[#f0c020] hover:text-white"
            >
              View Scheduled Breakdown →
            </Link>
          </div>
        )}

      {breakdown?.isPreMatchSnapshot && breakdown.snapshotLabel && (
        <div className="px-3.5 py-2 rounded border border-[#f0c020]/50 bg-[#2a2210] text-xs text-[#f0c020] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold">
            <History className="w-4 h-4 shrink-0" />
            <span>
              {breakdown.snapshotLabel} — league stats frozen prior to this match.{" "}
              <span className="font-normal text-[#f0c020]/75">
                (SoloQ rank &amp; pools reflect current live data.)
              </span>
            </span>
          </div>
          <Link
            href={matchupStatsHref(seasonSlug, {
              teamA: breakdown.teamA.teamId,
              teamB: breakdown.teamB.teamId,
            })}
            prefetch={false}
            className="underline font-bold hover:text-white"
          >
            Switch to Live Matchup
          </Link>
        </div>
      )}

      <RetroWindow
        title="Matchup Breakdown"
        theme={windowTheme}
        customTheme={divTheme}
      >
        {!breakdown || !tA || !tB ? (
          <div className="p-8 text-center text-xs text-[#a6a89e]">
            Select two different teams above to generate a matchup breakdown.
          </div>
        ) : (
          <div className="space-y-5">
            {/* Combative Hero Versus Banner */}
            <div
              style={{ backgroundImage: heroBannerGradient }}
              className="rounded-md border border-white/15 p-4 sm:p-5"
            >
              <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-4">
                {/* Team A */}
                <div className="flex items-center gap-3.5">
                  {tA.logoUrl && (
                    <img
                      src={tA.logoUrl}
                      alt={tA.teamName}
                      className="w-14 h-14 sm:w-16 sm:h-16 object-contain drop-shadow shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    {isSided && (
                      <span className="inline-flex items-center px-1.5 py-0.5 mb-1 rounded bg-[#3b82f6]/20 border border-[#3b82f6]/50 text-[10px] font-extrabold uppercase tracking-wider text-[#93c5fd]">
                        {sideMode === "game1" ? "G1 Blue" : "Blue Side"}
                      </span>
                    )}
                    <Link
                      href={teamStatsHref(tA.teamId, "/stats", seasonSlug)}
                      prefetch={false}
                      className="wow-heading text-2xl sm:text-3xl font-extrabold text-white hover:text-[#f0c020] truncate block"
                    >
                      {tA.teamName}
                    </Link>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm sm:text-base text-[#e8e5d8] mt-1 tabular-nums">
                      {tA.seed != null && (
                        <span className="font-extrabold text-[#f0c020]">
                          #{tA.seed} Seed
                        </span>
                      )}
                      <span className="font-bold">
                        {tA.seriesWins}–{tA.seriesLosses} Record
                      </span>
                      {tA.seriesStreak >= 2 && (
                        <span className="inline-flex items-center gap-0.5 font-black text-[#fb923c]">
                          <Flame className="w-4 h-4 text-[#fb923c] fill-[#fb923c]/25 shrink-0" />
                          <span>{tA.seriesStreak}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Center Title */}
                <div className="text-center px-3">
                  <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#f0c020]">
                    {leaguePrefix} {seasonName}
                    {divisionName ? ` • ${divisionName}` : ""}
                  </div>
                  {(breakdown.roundLabel || breakdown.bestOf || !isSided) && (
                    <div className="text-[11px] font-bold uppercase tracking-widest text-[#c7c5b8] mt-0.5">
                      {[
                        breakdown.roundLabel,
                        breakdown.bestOf ? `Bo${breakdown.bestOf}` : null,
                        !isSided ? "Sides TBD" : null,
                      ]
                        .filter(Boolean)
                        .join(" • ")}
                    </div>
                  )}
                  <h1 className="wow-heading text-2xl sm:text-3xl font-black text-white tracking-wide leading-tight mt-0.5">
                    TALE OF THE TAPE
                  </h1>
                  <div className="text-[11px] font-bold uppercase tracking-widest text-[#c7c5b8]">
                    Matchup Breakdown
                    {fearlessDraft && (
                      <>
                        {" • "}
                        <span className="text-[#c89b3c]">Fearless</span>
                      </>
                    )}
                  </div>
                  {breakdown.h2h.series.length > 0 && (() => {
                    const aWins = breakdown.h2h.teamAWins;
                    const bWins = breakdown.h2h.teamBWins;
                    const leaderLogo =
                      aWins > bWins
                        ? tA.logoUrl
                        : bWins > aWins
                        ? tB.logoUrl
                        : null;
                    const leaderName =
                      aWins > bWins
                        ? tA.teamName
                        : bWins > aWins
                        ? tB.teamName
                        : null;
                    const scoreStr =
                      aWins !== bWins
                        ? `${Math.max(aWins, bWins)}–${Math.min(aWins, bWins)}`
                        : `${aWins}–${bWins}`;
                    return (
                      <div className="mt-2.5 inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-black/55 border border-[#f0c020]/60 text-sm sm:text-base font-extrabold text-[#f0c020] tabular-nums">
                        <span>H2H:</span>
                        {leaderLogo && (
                          <img
                            src={leaderLogo}
                            alt={leaderName ?? "Leader"}
                            className="w-5 h-5 object-contain shrink-0"
                          />
                        )}
                        <span>{scoreStr}</span>
                      </div>
                    );
                  })()}
                </div>

                {/* Team B */}
                <div className="flex items-center justify-end gap-3.5 text-right">
                  <div className="min-w-0">
                    {isSided && (
                      <div className="flex justify-end mb-1">
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#ef4444]/20 border border-[#ef4444]/50 text-[10px] font-extrabold uppercase tracking-wider text-[#fca5a5]">
                          {sideMode === "game1" ? "G1 Red" : "Red Side"}
                        </span>
                      </div>
                    )}
                    <Link
                      href={teamStatsHref(tB.teamId, "/stats", seasonSlug)}
                      prefetch={false}
                      className="wow-heading text-2xl sm:text-3xl font-extrabold text-white hover:text-[#f0c020] truncate block"
                    >
                      {tB.teamName}
                    </Link>
                    <div className="flex flex-wrap items-center justify-end gap-x-2.5 gap-y-1 text-sm sm:text-base text-[#e8e5d8] mt-1 tabular-nums">
                      {tB.seriesStreak >= 2 && (
                        <span className="inline-flex items-center gap-0.5 font-black text-[#fb923c]">
                          <Flame className="w-4 h-4 text-[#fb923c] fill-[#fb923c]/25 shrink-0" />
                          <span>{tB.seriesStreak}</span>
                        </span>
                      )}
                      <span className="font-bold">
                        {tB.seriesWins}–{tB.seriesLosses} Record
                      </span>
                      {tB.seed != null && (
                        <span className="font-extrabold text-[#f0c020]">
                          #{tB.seed} Seed
                        </span>
                      )}
                    </div>
                  </div>
                  {tB.logoUrl && (
                    <img
                      src={tB.logoUrl}
                      alt={tB.teamName}
                      className="w-14 h-14 sm:w-16 sm:h-16 object-contain drop-shadow shrink-0"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Team Profiles + Major Key Alerts */}
            <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-4">
              <div className="xp-panel p-4 flex flex-col justify-between gap-3">
                <div className="space-y-3">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-2">
                    Team Profiles
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                    {/* 1: Assigned Side Win % (grayscaled preview when Sides TBD) */}
                    <ComparisonBar
                      label="Assigned Side Win %"
                      grayscale={!isSided}
                      minDelta={10}
                      title={
                        isSided
                          ? `Blue Side (${tA.teamName}: ${fmtRecord(tA.blueWins, tA.blueGames)}) vs Red Side (${tB.teamName}: ${fmtRecord(tB.redWins, tB.redGames)})`
                          : `Sides TBD — preview of Blue Side (${tA.teamName}: ${fmtRecord(tA.blueWins, tA.blueGames)}) vs Red Side (${tB.teamName}: ${fmtRecord(tB.redWins, tB.redGames)})`
                      }
                      leftDisplay={fmtPct(
                        tA.blueGames > 0
                          ? (tA.blueWins / tA.blueGames) * 100
                          : null
                      )}
                      rightDisplay={fmtPct(
                        tB.redGames > 0
                          ? (tB.redWins / tB.redGames) * 100
                          : null
                      )}
                      leftVal={
                        tA.blueGames > 0
                          ? (tA.blueWins / tA.blueGames) * 100
                          : null
                      }
                      rightVal={
                        tB.redGames > 0
                          ? (tB.redWins / tB.redGames) * 100
                          : null
                      }
                    />

                    {/* 2: Avg Team GD@15 */}
                    <ComparisonBar
                      label="Avg Team GD@15"
                      minDelta={400}
                      leftDisplay={fmtGd15(tA.avgTeamGd15)}
                      rightDisplay={fmtGd15(tB.avgTeamGd15)}
                      leftVal={tA.avgTeamGd15}
                      rightVal={tB.avgTeamGd15}
                    />

                    {/* 3: First Blood % */}
                    <ComparisonBar
                      label="First Blood %"
                      minDelta={15}
                      leftDisplay={fmtPct(tA.firstBloodPct)}
                      rightDisplay={fmtPct(tB.firstBloodPct)}
                      leftVal={tA.firstBloodPct}
                      rightVal={tB.firstBloodPct}
                    />

                    {/* 4: Team Vision / Min */}
                    <ComparisonBar
                      label="Team Vision / Min"
                      minDelta={0.5}
                      title="Combined team vision score per minute across all games"
                      leftDisplay={
                        tA.teamVisionPerMin !== null
                          ? tA.teamVisionPerMin.toFixed(2)
                          : "—"
                      }
                      rightDisplay={
                        tB.teamVisionPerMin !== null
                          ? tB.teamVisionPerMin.toFixed(2)
                          : "—"
                      }
                      leftVal={tA.teamVisionPerMin}
                      rightVal={tB.teamVisionPerMin}
                    />

                    {/* 5: Comeback Rate */}
                    <ComparisonBar
                      label="Comeback Rate"
                      minDelta={15}
                      showTooltipHint
                      title={`Win % when trailing by at least 1,000 gold at 15 min (${tA.teamName}: ${fmtRecord(tA.comebackWins, tA.comebackGames)} • ${tB.teamName}: ${fmtRecord(tB.comebackWins, tB.comebackGames)})`}
                      leftDisplay={fmtPct(tA.comebackRatePct)}
                      rightDisplay={fmtPct(tB.comebackRatePct)}
                      leftVal={tA.comebackRatePct}
                      rightVal={tB.comebackRatePct}
                    />

                    {/* 6: Conversion Rate */}
                    <ComparisonBar
                      label="Conversion Rate"
                      minDelta={15}
                      showTooltipHint
                      title={`Win % when leading by at least 1,000 gold at 15 min (${tA.teamName}: ${fmtRecord(tA.conversionWins, tA.conversionGames)} • ${tB.teamName}: ${fmtRecord(tB.conversionWins, tB.conversionGames)})`}
                      leftDisplay={fmtPct(tA.conversionRatePct)}
                      rightDisplay={fmtPct(tB.conversionRatePct)}
                      leftVal={tA.conversionRatePct}
                      rightVal={tB.conversionRatePct}
                    />

                    {/* 7: Avg Kills / Win */}
                    <ComparisonBar
                      label="Avg Kills / Win"
                      neutral
                      title="Average team-wide kills in games won"
                      leftDisplay={
                        tA.avgKillsPerWin !== null
                          ? tA.avgKillsPerWin.toFixed(1)
                          : "—"
                      }
                      rightDisplay={
                        tB.avgKillsPerWin !== null
                          ? tB.avgKillsPerWin.toFixed(1)
                          : "—"
                      }
                      leftVal={tA.avgKillsPerWin}
                      rightVal={tB.avgKillsPerWin}
                    />

                    {/* 8: Avg Dragons / Win */}
                    <ComparisonBar
                      label="Avg Dragons / Win"
                      neutral
                      title="Average dragons taken (including Elder) in games won"
                      leftDisplay={
                        tA.avgDragonsPerWin !== null
                          ? tA.avgDragonsPerWin.toFixed(1)
                          : "—"
                      }
                      rightDisplay={
                        tB.avgDragonsPerWin !== null
                          ? tB.avgDragonsPerWin.toFixed(1)
                          : "—"
                      }
                      leftVal={tA.avgDragonsPerWin}
                      rightVal={tB.avgDragonsPerWin}
                    />
                  </div>
                </div>

                {breakdown.h2h.series.length > 0 && (
                  <div className="pt-3 border-t border-white/10 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-[#a6a89e] font-extrabold uppercase tracking-wider">
                      Prior Meetings:
                    </span>
                    {breakdown.h2h.series.map((s) => (
                      <Link
                        key={s.seriesKey}
                        href={matchStatsHref(s.seriesKey, "/stats", seasonSlug)}
                        prefetch={false}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-black/45 border border-white/15 text-xs font-bold text-[#f0ede0] hover:border-[#f0c020] hover:text-[#f0c020] transition"
                      >
                        <span>{s.roundLabel}:</span>
                        {s.winnerLogoUrl && (
                          <img
                            src={s.winnerLogoUrl}
                            alt={s.winnerTeamName ?? "Winner"}
                            className="w-4 h-4 object-contain shrink-0"
                          />
                        )}
                        <span className="tabular-nums">{s.scoreLabel}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {/* Major Key Alerts */}
              <div className="xp-panel p-4 space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-2 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#f0c020]" />
                  <span>Major Key Alerts</span>
                </h2>
                {breakdown.majorKeyAlerts.length === 0 ? (
                  <div className="text-xs text-[#a6a89e]">
                    No prior league games recorded yet — check SoloQ pools and offrole indicators below.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {breakdown.majorKeyAlerts.map((alert, idx) => {
                      const badgeCls =
                        ALERT_TAG_STYLE[alert.tag] ??
                        "bg-[#2a2210] border-[#c89b3c]/50 text-[#f0c020]";
                      return (
                        <li
                          key={idx}
                          className="xp-inset px-3 py-2 text-xs leading-snug"
                        >
                          <span
                            className={`inline-block mr-1.5 px-1.5 py-0.5 rounded border text-[10px] font-extrabold uppercase ${badgeCls}`}
                          >
                            {alert.tag}
                          </span>
                          <span className="text-[#e8e5d8]">{alert.text}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>

            {/* Positional Matchups */}
            <div className="xp-panel p-4 space-y-3">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-2">
                Positional Matchups
              </h2>
              <div className="space-y-2.5">
                {breakdown.lanes.map((lane) => {
                  const meta = getRoleMeta(lane.role);
                  const statsA = lane.playerA?.roleStats ?? [];
                  const statsB = lane.playerB?.roleStats ?? [];
                  const pA = lane.playerA;
                  const pB = lane.playerB;
                  const rankColorA =
                    pA?.roleRank != null
                      ? `rgb(${getRoleRankRgb(pA.roleRank, Math.max(pA.roleTotal, 1)).join(", ")})`
                      : undefined;
                  const rankColorB =
                    pB?.roleRank != null
                      ? `rgb(${getRoleRankRgb(pB.roleRank, Math.max(pB.roleTotal, 1)).join(", ")})`
                      : undefined;
                  return (
                    <div
                      key={lane.role}
                      className="xp-inset px-4 sm:px-5 py-3.5 grid grid-cols-1 lg:grid-cols-[120px_1fr_320px_1fr] xl:grid-cols-[132px_1fr_360px_1fr] items-center gap-4"
                    >
                      {/* Role Column (Left of Blue Side Player) */}
                      <div className="flex lg:flex-col items-center justify-center gap-2 lg:gap-1.5 border-b lg:border-b-0 lg:border-r border-white/10 pb-2 lg:pb-0 lg:pr-4">
                        <img
                          src={meta.icon}
                          alt={meta.label}
                          className="w-8 h-8 lg:w-10 lg:h-10 object-contain shrink-0"
                        />
                        <span className="text-sm lg:text-base font-black uppercase tracking-wider text-[#f0c020] text-center">
                          {meta.label}
                        </span>
                      </div>

                      <LanePlayerCell
                        player={lane.playerA}
                        align="left"
                        ddVersion={ddVersion}
                        seasonSlug={seasonSlug}
                        divisionSlug={selectedDivisionSlug}
                      />

                      {/* Center Rank/Rating + 4 Role-Specific Stat Comparisons */}
                      <div className="border-y lg:border-y-0 lg:border-x border-white/10 py-2.5 lg:py-0 lg:px-5 space-y-2">
                        {/* Role Rank & Rankr Rating Rows */}
                        <div className="space-y-1 border-b border-white/10 pb-2">
                          <div
                            title="Positional Rank within division & role"
                            className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 tabular-nums"
                          >
                            <span
                              style={rankColorA ? { color: rankColorA } : undefined}
                              className="text-sm sm:text-base font-black text-[#c7c5b8]"
                            >
                              {pA?.roleRank != null ? `#${pA.roleRank}` : "—"}
                            </span>
                            <span className="inline-flex items-center justify-center gap-1 text-[11px] font-bold uppercase tracking-wide text-[#a6a89e] whitespace-nowrap">
                              <Trophy className="w-3.5 h-3.5 text-[#f0c020] shrink-0" />
                              <span>Rank</span>
                            </span>
                            <span
                              style={rankColorB ? { color: rankColorB } : undefined}
                              className="text-sm sm:text-base font-black text-right text-[#c7c5b8]"
                            >
                              {pB?.roleRank != null ? `#${pB.roleRank}` : "—"}
                            </span>
                          </div>
                          <div
                            title="Rankr Rating (vs division/role peers)"
                            className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 tabular-nums"
                          >
                            <span
                              style={
                                pA && pA.games > 0 && rankColorA
                                  ? { color: rankColorA }
                                  : undefined
                              }
                              className="text-sm sm:text-base font-black text-[#c7c5b8]"
                            >
                              {pA && pA.games > 0 ? pA.leagueRating.toFixed(1) : "—"}
                            </span>
                            <span className="inline-flex items-center justify-center gap-1 text-[11px] font-bold uppercase tracking-wide text-[#a6a89e] whitespace-nowrap">
                              <RankrLogoIcon className="w-4 h-3.5 text-[#f0c020] shrink-0" />
                              <span>Rating</span>
                            </span>
                            <span
                              style={
                                pB && pB.games > 0 && rankColorB
                                  ? { color: rankColorB }
                                  : undefined
                              }
                              className="text-sm sm:text-base font-black text-right text-[#c7c5b8]"
                            >
                              {pB && pB.games > 0 ? pB.leagueRating.toFixed(1) : "—"}
                            </span>
                          </div>
                        </div>

                        {/* 4 Role-Specific Stat Rows */}
                        <div className="space-y-1.5">
                          {(statsA.length > 0 ? statsA : statsB).map((col, idx) => {
                            const sA = statsA[idx];
                            const sB = statsB[idx];
                            const vA = sA?.value ?? null;
                            const vB = sB?.value ?? null;
                            const threshold =
                              STAT_NOTABLE_DELTA[col.key] ?? Number.POSITIVE_INFINITY;
                            const isNotable =
                              vA !== null &&
                              vB !== null &&
                              Math.abs(vA - vB) >= threshold;
                            const aNotableEdge = isNotable && vA! > vB!;
                            const bNotableEdge = isNotable && vB! > vA!;
                            const mutedA = getMutedRoleStatColor(
                              sA?.roleRank ?? null,
                              sA?.roleTotal ?? 0
                            );
                            const mutedB = getMutedRoleStatColor(
                              sB?.roleRank ?? null,
                              sB?.roleTotal ?? 0
                            );
                            const rankSuffix =
                              sA?.roleRank != null && sB?.roleRank != null
                                ? ` (Role Rank: #${sA.roleRank} vs #${sB.roleRank})`
                                : "";
                            return (
                              <div
                                key={col.key}
                                title={`${col.title}${rankSuffix}`}
                                className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 tabular-nums"
                              >
                                <span
                                  style={
                                    !isNotable && mutedA
                                      ? { color: mutedA }
                                      : undefined
                                  }
                                  className={`text-sm sm:text-base font-extrabold inline-flex items-center gap-1 ${
                                    aNotableEdge
                                      ? "text-[#7cd438]"
                                      : bNotableEdge
                                      ? "text-[#f87171]"
                                      : "text-[#c7c5b8]"
                                  }`}
                                >
                                  <span>{sA?.formatted ?? "—"}</span>
                                  {aNotableEdge && (
                                    <span
                                      className="text-[10px] text-[#7cd438]"
                                      aria-hidden="true"
                                    >
                                      ◀
                                    </span>
                                  )}
                                </span>
                                <span className="inline-flex items-center justify-center gap-1 text-[11px] font-bold uppercase tracking-wide text-[#a6a89e] whitespace-nowrap">
                                  {renderStatIcons(col.key)}
                                  <span>{col.label}</span>
                                </span>
                                <span
                                  style={
                                    !isNotable && mutedB
                                      ? { color: mutedB }
                                      : undefined
                                  }
                                  className={`text-sm sm:text-base font-extrabold inline-flex items-center justify-end gap-1 text-right ${
                                    bNotableEdge
                                      ? "text-[#7cd438]"
                                      : aNotableEdge
                                      ? "text-[#f87171]"
                                      : "text-[#c7c5b8]"
                                  }`}
                                >
                                  {bNotableEdge && (
                                    <span
                                      className="text-[10px] text-[#7cd438]"
                                      aria-hidden="true"
                                    >
                                      ▶
                                    </span>
                                  )}
                                  <span>{sB?.formatted ?? "—"}</span>
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <LanePlayerCell
                        player={lane.playerB}
                        align="right"
                        ddVersion={ddVersion}
                        seasonSlug={seasonSlug}
                        divisionSlug={selectedDivisionSlug}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Draft Intel: Target Bans & Contested Picks */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Team A Banned Against */}
              <div className="xp-panel p-4 space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#ff857a] border-b border-white/10 pb-2 flex items-center gap-1.5">
                  <Ban className="w-3.5 h-3.5 text-[#ff857a] shrink-0" />
                  <span className="truncate">Banned vs {tA.teamName}</span>
                </h2>
                {breakdown.draftIntel.teamABannedAgainst.length === 0 ? (
                  <div className="text-xs text-[#8e9286]">No draft ban history yet.</div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {breakdown.draftIntel.teamABannedAgainst.map((b) => (
                      <Link
                        key={b.name}
                        href={championStatsHref(b.name, "/stats", seasonSlug, selectedDivisionSlug)}
                        prefetch={false}
                        title={`${formatChampionDisplayName(b.name)}: ${b.total} bans (${b.vsBlue} on Blue Side, ${b.vsRed} on Red Side)`}
                        className="group flex items-center justify-between gap-2 bg-black/35 border border-white/10 hover:border-[#f0c020]/70 transition rounded px-2.5 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={getChampionIconUrl(b.name, ddVersion)}
                            alt={formatChampionDisplayName(b.name)}
                            width={24}
                            height={24}
                            className="w-6 h-6 rounded object-cover shrink-0"
                          />
                          <span className="font-bold text-[#f0ede0] group-hover:text-[#f0c020] transition-colors truncate">
                            {formatChampionDisplayName(b.name)}
                          </span>
                        </div>
                        <span className="text-base tabular-nums font-black text-[#ff857a] leading-none shrink-0">
                          {b.total}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {/* Contested Champions (grouped by role & pairing, icon-only tiles) */}
              <div className="xp-panel p-4 space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-2">
                  Contested Champions
                </h2>
                {breakdown.draftIntel.contestedChampions.length === 0 ? (
                  <div className="text-xs text-[#8e9286]">
                    No shared priority picks detected.
                  </div>
                ) : (
                  <div className="divide-y divide-white/10">
                    {groupContestedByPairing(
                      breakdown.draftIntel.contestedChampions
                    ).map((group) => {
                      const sharedMeta = group.sharedRole
                        ? getRoleMeta(group.sharedRole)
                        : null;
                      return (
                        <div
                          key={group.key}
                          className="py-2.5 first:pt-0.5 last:pb-0.5 grid grid-cols-[62px_1fr] items-center gap-3"
                        >
                          <div className="flex flex-col items-center justify-center gap-0.5 border-r border-white/10 pr-2 shrink-0">
                            {sharedMeta ? (
                              <>
                                <img
                                  src={sharedMeta.icon}
                                  alt={sharedMeta.label}
                                  title={sharedMeta.label}
                                  className="w-5 h-5 object-contain shrink-0 opacity-95"
                                />
                                <span className="text-[10px] font-black uppercase tracking-wider text-[#f0c020]">
                                  {sharedMeta.label}
                                </span>
                              </>
                            ) : (
                              <>
                                <Shuffle className="w-4 h-4 text-[#f0c020] shrink-0" />
                                <span className="text-[10px] font-black uppercase tracking-wider text-[#f0c020]">
                                  Flex
                                </span>
                              </>
                            )}
                          </div>
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs sm:text-[13px] leading-tight">
                              {sharedMeta ? (
                                <>
                                  <span className="text-[#93c5fd] font-bold break-words">
                                    {group.teamALabel}
                                  </span>
                                  <span className="text-[10px] font-extrabold uppercase text-[#8e9286]">
                                    vs
                                  </span>
                                  <span className="text-[#fca5a5] font-bold break-words">
                                    {group.teamBLabel}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[#93c5fd] font-bold">
                                    {group.teamAPlayers.map((p, idx) => {
                                      const rm = getRoleMeta(p.role);
                                      return (
                                        <span
                                          key={`${p.name}-${idx}`}
                                          className="inline-flex items-center gap-1"
                                        >
                                          <img
                                            src={rm.icon}
                                            alt={rm.label}
                                            title={rm.label}
                                            className="w-3.5 h-3.5 object-contain shrink-0"
                                          />
                                          <span className="break-words">
                                            {p.name}
                                          </span>
                                        </span>
                                      );
                                    })}
                                  </span>
                                  <span className="text-[10px] font-extrabold uppercase text-[#8e9286]">
                                    vs
                                  </span>
                                  <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[#fca5a5] font-bold">
                                    {group.teamBPlayers.map((p, idx) => {
                                      const rm = getRoleMeta(p.role);
                                      return (
                                        <span
                                          key={`${p.name}-${idx}`}
                                          className="inline-flex items-center gap-1"
                                        >
                                          <img
                                            src={rm.icon}
                                            alt={rm.label}
                                            title={rm.label}
                                            className="w-3.5 h-3.5 object-contain shrink-0"
                                          />
                                          <span className="break-words">
                                            {p.name}
                                          </span>
                                        </span>
                                      );
                                    })}
                                  </span>
                                </>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {group.champions.map((champ) => {
                                const href = championStatsHref(
                                  champ,
                                  "/stats",
                                  seasonSlug,
                                  selectedDivisionSlug
                                );
                                const icon = (
                                  <img
                                    src={getChampionIconUrl(champ, ddVersion)}
                                    alt={champ}
                                    width={32}
                                    height={32}
                                    className="w-full h-full object-cover"
                                  />
                                );
                                const cls =
                                  "w-8 h-8 rounded border border-[#f0c020]/45 bg-black/60 overflow-hidden hover:border-[#f0c020] transition block shrink-0";
                                return group.sharedRole ? (
                                  <ChampionMatchupHover
                                    key={champ}
                                    championName={champ}
                                    role={group.sharedRole}
                                    href={href}
                                    iconUrl={getChampionIconUrl(champ, ddVersion)}
                                    title={champ}
                                    className={cls}
                                  >
                                    {icon}
                                  </ChampionMatchupHover>
                                ) : (
                                  <Link
                                    key={champ}
                                    href={href}
                                    prefetch={false}
                                    title={champ}
                                    className={cls}
                                  >
                                    {icon}
                                  </Link>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Team B Banned Against */}
              <div className="xp-panel p-4 space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#ff857a] border-b border-white/10 pb-2 flex items-center gap-1.5">
                  <Ban className="w-3.5 h-3.5 text-[#ff857a] shrink-0" />
                  <span className="truncate">Banned vs {tB.teamName}</span>
                </h2>
                {breakdown.draftIntel.teamBBannedAgainst.length === 0 ? (
                  <div className="text-xs text-[#8e9286]">No draft ban history yet.</div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {breakdown.draftIntel.teamBBannedAgainst.map((b) => (
                      <Link
                        key={b.name}
                        href={championStatsHref(b.name, "/stats", seasonSlug, selectedDivisionSlug)}
                        prefetch={false}
                        title={`${formatChampionDisplayName(b.name)}: ${b.total} bans (${b.vsRed} on Red Side, ${b.vsBlue} on Blue Side)`}
                        className="group flex items-center justify-between gap-2 bg-black/35 border border-white/10 hover:border-[#f0c020]/70 transition rounded px-2.5 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={getChampionIconUrl(b.name, ddVersion)}
                            alt={formatChampionDisplayName(b.name)}
                            width={24}
                            height={24}
                            className="w-6 h-6 rounded object-cover shrink-0"
                          />
                          <span className="font-bold text-[#f0ede0] group-hover:text-[#f0c020] transition-colors truncate">
                            {formatChampionDisplayName(b.name)}
                          </span>
                        </div>
                        <span className="text-base tabular-nums font-black text-[#ff857a] leading-none shrink-0">
                          {b.total}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </RetroWindow>
    </div>
  );
}
