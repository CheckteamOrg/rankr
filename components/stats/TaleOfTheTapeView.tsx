"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowLeftRight,
  Ban,
  Download,
  Flame,
  History,
  Swords,
} from "lucide-react";
import { RetroWindow } from "@/components/RetroWindow";
import { OffroleBadge } from "@/components/stats/OffroleBadge";
import { exportElementToPng } from "@/utils/exportImage";
import { getChampionIconUrl } from "@/utils/riotApi";
import { getRoleMeta } from "@/utils/roles";
import { formatMinutesSeconds } from "@/utils/riotStatsAggregation";
import { deriveLeaguePrefix } from "@/utils/formatters";
import { getThemeGradients, resolveDivisionTheme } from "@/utils/themes";
import {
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

export interface MatchupTeamOption {
  teamId: string;
  teamName: string;
  divisionId: string;
  divisionName: string;
  logoUrl: string | null;
}

interface TaleOfTheTapeViewProps {
  ddVersion: string;
  leagueName: string;
  seasonName: string;
  seasonSlug: string | null;
  divisionName: string;
  divisionThemeKey: string;
  divisionThemes: DivisionTheme[];
  teamOptions: MatchupTeamOption[];
  breakdown: MatchupBreakdown | null;
  selectedTeamAId: string;
  selectedTeamBId: string;
}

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

function formatSoloRank(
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

function ComparisonBar({
  label,
  leftDisplay,
  rightDisplay,
  leftVal,
  rightVal,
  higherIsBetter = true,
  accentColor,
}: {
  label: string;
  leftDisplay: string;
  rightDisplay: string;
  leftVal: number | null;
  rightVal: number | null;
  higherIsBetter?: boolean;
  accentColor: string;
}) {
  const hasBoth = leftVal !== null && rightVal !== null;
  const leftBetter =
    hasBoth &&
    leftVal !== rightVal &&
    (higherIsBetter ? leftVal > rightVal : leftVal < rightVal);
  const rightBetter =
    hasBoth &&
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
    <div className="space-y-1">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs">
        <span
          className={`tabular-nums font-bold ${
            leftBetter ? "text-[#7cd438]" : "text-[#e8e5d8]"
          }`}
        >
          {leftDisplay}
        </span>
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e] text-center">
          {label}
        </span>
        <span
          className={`tabular-nums font-bold text-right ${
            rightBetter ? "text-[#7cd438]" : "text-[#e8e5d8]"
          }`}
        >
          {rightDisplay}
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full overflow-hidden bg-black/50 flex border border-white/10">
        <div
          style={{
            width: `${leftPct}%`,
            backgroundColor: leftBetter ? accentColor : "#4f8ee8",
            opacity: leftBetter ? 0.95 : 0.45,
          }}
          className="h-full transition-all"
        />
        <div
          style={{
            width: `${100 - leftPct}%`,
            backgroundColor: rightBetter ? "#f0c020" : "#e85f4f",
            opacity: rightBetter ? 0.95 : 0.45,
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
}: {
  player: MatchupLanePlayer | null;
  align: "left" | "right";
  ddVersion: string;
  seasonSlug: string | null;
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
    <div className={`space-y-1.5 ${isRight ? "text-right" : "text-left"}`}>
      <div
        className={`flex flex-wrap items-center gap-1.5 ${
          isRight ? "justify-end" : "justify-start"
        }`}
      >
        <Link
          href={playerStatsHref(player.playerKey, "/stats", seasonSlug)}
          prefetch={false}
          className="text-sm font-extrabold text-[#f0ede0] hover:text-[#f0c020] hover:underline truncate"
        >
          {player.displayName}
        </Link>
        {player.roleRank && (
          <span className="px-1.5 py-0.5 rounded bg-black/50 border border-white/15 text-[10px] font-extrabold text-[#f0c020] tabular-nums">
            #{player.roleRank}
          </span>
        )}
        {player.games > 0 && (
          <span className="px-1.5 py-0.5 rounded bg-[#2a2210] border border-[#c89b3c]/60 text-[10px] font-black text-[#f0c020] tabular-nums">
            {player.leagueRating.toFixed(1)} rating
          </span>
        )}
      </div>

      <div
        className={`flex flex-wrap items-center gap-1.5 text-[11px] ${
          isRight ? "justify-end" : "justify-start"
        }`}
      >
        <span className={`font-bold ${solo.className}`}>{solo.label}</span>
        <OffroleBadge status={player.offroleStatus} compact />
        {player.games > 0 && (
          <span className="text-[#a6a89e] tabular-nums">
            • {player.wins}–{player.losses} ({player.games}{" "}
            {player.games === 1 ? "game" : "games"})
          </span>
        )}
      </div>

      <div
        className={`flex flex-wrap items-center gap-1.5 ${
          isRight ? "justify-end" : "justify-start"
        }`}
      >
        {player.topChampions.map((c) => (
          <span
            key={c.name}
            title={`${c.name} (${c.wins}W–${c.games - c.wins}L ${
              c.source === "league" ? "League" : "SoloQ"
            })`}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/45 border border-white/10 text-[10px] text-[#c7c5b8]"
          >
            <img
              src={getChampionIconUrl(ddVersion, c.name)}
              alt={c.name}
              width={16}
              height={16}
              className="w-4 h-4 rounded-xs object-cover"
            />
            <span>{c.name}</span>
          </span>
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
  teamOptions,
  breakdown,
  selectedTeamAId,
  selectedTeamBId,
}: TaleOfTheTapeViewProps) {
  const router = useRouter();
  const exportRef = useRef<HTMLDivElement | null>(null);
  const [exporting, setExporting] = useState(false);

  const divTheme = resolveDivisionTheme(divisionThemeKey, divisionThemes);
  const gradients = getThemeGradients(divTheme);
  const leaguePrefix = deriveLeaguePrefix(leagueName);
  const windowTheme =
    divisionThemeKey === "dragon"
      ? "dragon"
      : divisionThemeKey === "baron"
      ? "baron"
      : "scdl";

  function handleSelectTeams(nextA: string, nextB: string) {
    router.push(
      matchupStatsHref(seasonSlug, { teamA: nextA, teamB: nextB })
    );
  }

  async function handleExportPng() {
    if (!exportRef.current || !breakdown || exporting) return;
    setExporting(true);
    try {
      const dataUrl = await exportElementToPng(exportRef.current, {
        pixelRatio: 2,
      });
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `tale-of-the-tape-${breakdown.teamA.teamName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")}-vs-${breakdown.teamB.teamName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")}.png`;
      a.click();
    } finally {
      setExporting(false);
    }
  }

  const tA = breakdown?.teamA;
  const tB = breakdown?.teamB;

  const fmtGd15 = (v: number | null) =>
    v === null ? "—" : `${v >= 0 ? "+" : ""}${Math.round(v).toLocaleString()}`;
  const fmtPct = (v: number | null) =>
    v === null ? "—" : `${Math.round(v)}%`;
  const fmtSide = (w: number, g: number) =>
    g > 0 ? `${w}–${g - w} (${Math.round((w / g) * 100)}%)` : "—";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={
            breakdown?.beforeSeriesKey
              ? matchStatsHref(breakdown.beforeSeriesKey, "/stats", seasonSlug)
              : `/team-hub${seasonSlug ? `?season=${encodeURIComponent(seasonSlug)}` : ""}`
          }
          prefetch={false}
          className="xp-btn text-xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>
            {breakdown?.beforeSeriesKey ? "Back to Match Box Score" : "Back to Team Hub"}
          </span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Team A"
            value={selectedTeamAId}
            onChange={(e) => handleSelectTeams(e.target.value, selectedTeamBId)}
            className="xp-inset px-2.5 py-1 text-xs font-bold"
          >
            {teamOptions.map((t) => (
              <option key={t.teamId} value={t.teamId}>
                {t.teamName}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => handleSelectTeams(selectedTeamBId, selectedTeamAId)}
            title="Swap sides"
            className="xp-btn text-xs px-2 py-1"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#f0c020]" />
          </button>
          <select
            aria-label="Team B"
            value={selectedTeamBId}
            onChange={(e) => handleSelectTeams(selectedTeamAId, e.target.value)}
            className="xp-inset px-2.5 py-1 text-xs font-bold"
          >
            {teamOptions.map((t) => (
              <option key={t.teamId} value={t.teamId}>
                {t.teamName}
              </option>
            ))}
          </select>
          {breakdown && (
            <button
              type="button"
              onClick={handleExportPng}
              disabled={exporting}
              className="xp-btn xp-btn-primary text-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting ? "Exporting..." : "Export PNG"}</span>
            </button>
          )}
        </div>
      </div>

      {breakdown?.isPreMatchSnapshot && breakdown.snapshotLabel && (
        <div className="px-3.5 py-2 rounded border border-[#f0c020]/50 bg-[#2a2210] text-xs text-[#f0c020] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold">
            <History className="w-4 h-4 shrink-0" />
            <span>
              {breakdown.snapshotLabel} — league stats frozen prior to this match.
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
            View Current Season Matchup →
          </Link>
        </div>
      )}

      <RetroWindow
        title="Tale of the Tape — Matchup Breakdown"
        theme={windowTheme}
        customTheme={divTheme}
      >
        {!breakdown || !tA || !tB ? (
          <div className="p-8 text-center text-xs text-[#a6a89e]">
            Select two different teams above to generate a matchup breakdown.
          </div>
        ) : (
          <div
            ref={exportRef}
            className={`space-y-5 ${
              exporting
                ? "p-5 bg-[#141917] rounded-xl border-[3px] border-[#c89b3c]"
                : ""
            }`}
          >
            {/* Combative Hero Versus Banner */}
            <div
              style={{ backgroundImage: gradients.bannerGradient }}
              className="rounded-md border border-white/15 p-4 sm:p-5"
            >
              <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-4">
                {/* Team A */}
                <div className="flex items-center gap-3">
                  {tA.logoUrl && (
                    <img
                      src={tA.logoUrl}
                      alt={tA.teamName}
                      className="w-14 h-14 sm:w-16 sm:h-16 object-contain drop-shadow shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <Link
                      href={teamStatsHref(tA.teamId, "/stats", seasonSlug)}
                      prefetch={false}
                      className="wow-heading text-2xl sm:text-3xl font-extrabold text-white hover:text-[#f0c020] truncate block"
                    >
                      {tA.teamName}
                    </Link>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#c7c5b8] mt-0.5 tabular-nums">
                      {tA.seed != null && (
                        <span className="font-extrabold text-[#f0c020]">
                          #{tA.seed}
                        </span>
                      )}
                      <span className="font-bold">
                        {tA.seriesWins}–{tA.seriesLosses}
                      </span>
                      <span className="text-[#a6a89e]">
                        ({tA.wins}–{tA.losses} games)
                      </span>
                      {tA.seriesStreak !== 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                            tA.seriesStreak > 0
                              ? "bg-[#173b24] text-[#7cd438]"
                              : "bg-[#3a1616] text-[#ff857a]"
                          }`}
                        >
                          {tA.seriesStreak > 0
                            ? `W${tA.seriesStreak}`
                            : `L${Math.abs(tA.seriesStreak)}`}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Center Title */}
                <div className="text-center px-3">
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest text-[#f0c020]">
                    <Swords className="w-3.5 h-3.5" />
                    <span>
                      {leaguePrefix} {seasonName}
                      {divisionName ? ` • ${divisionName}` : ""}
                    </span>
                  </div>
                  <h1 className="wow-heading text-2xl sm:text-3xl font-black text-white tracking-wide leading-tight mt-0.5">
                    TALE OF THE TAPE
                  </h1>
                  <div className="text-[11px] font-bold uppercase tracking-widest text-[#c7c5b8]">
                    Matchup Breakdown
                    {breakdown.roundLabel ? ` • ${breakdown.roundLabel}` : ""}
                    {breakdown.bestOf ? ` • Bo${breakdown.bestOf}` : ""}
                  </div>
                  {breakdown.h2h.series.length > 0 && (
                    <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/45 border border-[#f0c020]/40 text-[11px] font-bold text-[#f0c020] tabular-nums">
                      Season H2H: {breakdown.h2h.teamAWins}–{breakdown.h2h.teamBWins}
                    </div>
                  )}
                </div>

                {/* Team B */}
                <div className="flex items-center justify-end gap-3 text-right">
                  <div className="min-w-0">
                    <Link
                      href={teamStatsHref(tB.teamId, "/stats", seasonSlug)}
                      prefetch={false}
                      className="wow-heading text-2xl sm:text-3xl font-extrabold text-white hover:text-[#f0c020] truncate block"
                    >
                      {tB.teamName}
                    </Link>
                    <div className="flex flex-wrap items-center justify-end gap-2 text-xs text-[#c7c5b8] mt-0.5 tabular-nums">
                      {tB.seriesStreak !== 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                            tB.seriesStreak > 0
                              ? "bg-[#173b24] text-[#7cd438]"
                              : "bg-[#3a1616] text-[#ff857a]"
                          }`}
                        >
                          {tB.seriesStreak > 0
                            ? `W${tB.seriesStreak}`
                            : `L${Math.abs(tB.seriesStreak)}`}
                        </span>
                      )}
                      <span className="text-[#a6a89e]">
                        ({tB.wins}–{tB.losses} games)
                      </span>
                      <span className="font-bold">
                        {tB.seriesWins}–{tB.seriesLosses}
                      </span>
                      {tB.seed != null && (
                        <span className="font-extrabold text-[#f0c020]">
                          #{tB.seed}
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

            {/* Team Macro / Tempo Comparisons + Major Key Alerts */}
            <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-4">
              <div className="xp-panel p-4 space-y-3">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-2">
                  Team Profile — Early Tempo &amp; Objectives
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                  <ComparisonBar
                    label="Avg Team GD@15"
                    leftDisplay={fmtGd15(tA.avgTeamGd15)}
                    rightDisplay={fmtGd15(tB.avgTeamGd15)}
                    leftVal={tA.avgTeamGd15}
                    rightVal={tB.avgTeamGd15}
                    accentColor={divTheme.primary_color}
                  />
                  <ComparisonBar
                    label="First Blood %"
                    leftDisplay={fmtPct(tA.firstBloodPct)}
                    rightDisplay={fmtPct(tB.firstBloodPct)}
                    leftVal={tA.firstBloodPct}
                    rightVal={tB.firstBloodPct}
                    accentColor={divTheme.primary_color}
                  />
                  <ComparisonBar
                    label="Turret Plates / Game"
                    leftDisplay={
                      tA.avgTurretPlates !== null
                        ? tA.avgTurretPlates.toFixed(1)
                        : "—"
                    }
                    rightDisplay={
                      tB.avgTurretPlates !== null
                        ? tB.avgTurretPlates.toFixed(1)
                        : "—"
                    }
                    leftVal={tA.avgTurretPlates}
                    rightVal={tB.avgTurretPlates}
                    accentColor={divTheme.primary_color}
                  />
                  <ComparisonBar
                    label="Avg Game Time"
                    leftDisplay={
                      tA.avgGameMinutes > 0
                        ? formatMinutesSeconds(tA.avgGameMinutes)
                        : "—"
                    }
                    rightDisplay={
                      tB.avgGameMinutes > 0
                        ? formatMinutesSeconds(tB.avgGameMinutes)
                        : "—"
                    }
                    leftVal={tA.avgGameMinutes > 0 ? tA.avgGameMinutes : null}
                    rightVal={tB.avgGameMinutes > 0 ? tB.avgGameMinutes : null}
                    higherIsBetter={false}
                    accentColor={divTheme.primary_color}
                  />
                  <ComparisonBar
                    label="Blue Side W–L"
                    leftDisplay={fmtSide(tA.blueWins, tA.blueGames)}
                    rightDisplay={fmtSide(tB.blueWins, tB.blueGames)}
                    leftVal={
                      tA.blueGames > 0 ? (tA.blueWins / tA.blueGames) * 100 : null
                    }
                    rightVal={
                      tB.blueGames > 0 ? (tB.blueWins / tB.blueGames) * 100 : null
                    }
                    accentColor={divTheme.primary_color}
                  />
                  <ComparisonBar
                    label="Red Side W–L"
                    leftDisplay={fmtSide(tA.redWins, tA.redGames)}
                    rightDisplay={fmtSide(tB.redWins, tB.redGames)}
                    leftVal={
                      tA.redGames > 0 ? (tA.redWins / tA.redGames) * 100 : null
                    }
                    rightVal={
                      tB.redGames > 0 ? (tB.redWins / tB.redGames) * 100 : null
                    }
                    accentColor={divTheme.primary_color}
                  />
                  <ComparisonBar
                    label="Dragons / Game"
                    leftDisplay={tA.games > 0 ? tA.avgDragonsPerGame.toFixed(1) : "—"}
                    rightDisplay={tB.games > 0 ? tB.avgDragonsPerGame.toFixed(1) : "—"}
                    leftVal={tA.games > 0 ? tA.avgDragonsPerGame : null}
                    rightVal={tB.games > 0 ? tB.avgDragonsPerGame : null}
                    accentColor={divTheme.primary_color}
                  />
                  <ComparisonBar
                    label="Barons / Game"
                    leftDisplay={tA.games > 0 ? tA.avgBaronsPerGame.toFixed(1) : "—"}
                    rightDisplay={tB.games > 0 ? tB.avgBaronsPerGame.toFixed(1) : "—"}
                    leftVal={tA.games > 0 ? tA.avgBaronsPerGame : null}
                    rightVal={tB.games > 0 ? tB.avgBaronsPerGame : null}
                    accentColor={divTheme.primary_color}
                  />
                </div>
              </div>

              {/* Major Key Alerts */}
              <div className="xp-panel p-4 flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-2 flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5" />
                    <span>Major Key Alerts</span>
                  </h2>
                  {breakdown.majorKeyAlerts.length === 0 ? (
                    <div className="text-xs text-[#a6a89e]">
                      No prior league games recorded yet — check SoloQ pools and offrole indicators below.
                    </div>
                  ) : (
                    <ul className="space-y-2">
                      {breakdown.majorKeyAlerts.map((alert, idx) => (
                        <li
                          key={idx}
                          className="xp-inset px-3 py-2 text-xs leading-snug"
                        >
                          <span className="inline-block mr-1.5 px-1.5 py-0.5 rounded bg-[#2a2210] border border-[#c89b3c]/50 text-[10px] font-extrabold uppercase text-[#f0c020]">
                            {alert.tag}
                          </span>
                          <span className="text-[#e8e5d8]">{alert.text}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {breakdown.h2h.series.length > 0 && (
                  <div className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-[#a6a89e] font-bold uppercase text-[10px]">
                      Prior Meetings:
                    </span>
                    {breakdown.h2h.series.map((s) => (
                      <Link
                        key={s.seriesKey}
                        href={matchStatsHref(s.seriesKey, "/stats", seasonSlug)}
                        prefetch={false}
                        className="px-2 py-0.5 rounded bg-black/40 border border-white/15 text-[#c7c5b8] hover:border-[#f0c020] hover:text-[#f0c020]"
                      >
                        {s.roundLabel}: {s.scoreLabel}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Lane-by-Lane Matchups */}
            <div className="xp-panel p-4 space-y-3">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-2">
                Lane-by-Lane Matchups
              </h2>
              <div className="space-y-2.5">
                {breakdown.lanes.map((lane) => {
                  const meta = getRoleMeta(lane.role);
                  const statsA = lane.playerA?.roleStats ?? [];
                  const statsB = lane.playerB?.roleStats ?? [];
                  return (
                    <div
                      key={lane.role}
                      className="xp-inset p-3 grid grid-cols-1 lg:grid-cols-[1fr_250px_1fr] items-center gap-3"
                    >
                      <LanePlayerCell
                        player={lane.playerA}
                        align="left"
                        ddVersion={ddVersion}
                        seasonSlug={seasonSlug}
                      />

                      {/* Center Role + 4 Role-Specific Stat Comparisons */}
                      <div className="border-y lg:border-y-0 lg:border-x border-white/10 py-2 lg:py-0 lg:px-3 space-y-1.5">
                        <div className="flex items-center justify-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#f0c020]">
                          <img
                            src={meta.icon}
                            alt={meta.label}
                            className="w-4 h-4 object-contain"
                          />
                          <span>{meta.label}</span>
                        </div>
                        <div className="space-y-1">
                          {(statsA.length > 0 ? statsA : statsB).map((col, idx) => {
                            const sA = statsA[idx];
                            const sB = statsB[idx];
                            const vA = sA?.value ?? null;
                            const vB = sB?.value ?? null;
                            const aBetter = vA !== null && vB !== null && vA > vB;
                            const bBetter = vA !== null && vB !== null && vB > vA;
                            return (
                              <div
                                key={col.key}
                                title={col.title}
                                className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-[11px] tabular-nums"
                              >
                                <span
                                  className={`font-bold ${
                                    aBetter ? "text-[#7cd438]" : "text-[#c7c5b8]"
                                  }`}
                                >
                                  {sA?.formatted ?? "—"}
                                </span>
                                <span className="text-[10px] font-bold uppercase text-[#8e9286]">
                                  {col.label}
                                </span>
                                <span
                                  className={`font-bold text-right ${
                                    bBetter ? "text-[#7cd438]" : "text-[#c7c5b8]"
                                  }`}
                                >
                                  {sB?.formatted ?? "—"}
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
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-2 flex items-center gap-1.5">
                  <Ban className="w-3.5 h-3.5 text-[#ff857a]" />
                  <span>Banned vs {tA.teamName}</span>
                </h2>
                {breakdown.draftIntel.teamABannedAgainst.length === 0 ? (
                  <div className="text-xs text-[#8e9286]">No draft ban history yet.</div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {breakdown.draftIntel.teamABannedAgainst.map((b) => (
                      <span
                        key={b.name}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-black/45 border border-[#ff857a]/30 text-xs text-[#f0ede0]"
                      >
                        <img
                          src={getChampionIconUrl(ddVersion, b.name)}
                          alt={b.name}
                          width={18}
                          height={18}
                          className="w-4.5 h-4.5 rounded-xs"
                        />
                        <span className="font-bold">{b.name}</span>
                        <span className="text-[10px] font-extrabold text-[#ff857a] tabular-nums">
                          ×{b.total}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Contested / Shared Picks */}
              <div className="xp-panel p-4 space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-2">
                  Contested Pool Overlaps
                </h2>
                {breakdown.draftIntel.contestedChampions.length === 0 ? (
                  <div className="text-xs text-[#8e9286]">
                    No shared priority picks detected.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {breakdown.draftIntel.contestedChampions.slice(0, 6).map((c) => (
                      <div
                        key={c.name}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px]"
                      >
                        <span className="text-[#c7c5b8] truncate">
                          {c.teamAPlayers.map((p) => p.name).join(", ")}
                        </span>
                        <span className="inline-flex items-center gap-1 font-extrabold text-[#f0c020] shrink-0">
                          <img
                            src={getChampionIconUrl(ddVersion, c.name)}
                            alt={c.name}
                            width={16}
                            height={16}
                            className="w-4 h-4 rounded-xs"
                          />
                          <span>{c.name}</span>
                        </span>
                        <span className="text-[#c7c5b8] truncate text-right">
                          {c.teamBPlayers.map((p) => p.name).join(", ")}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Team B Banned Against */}
              <div className="xp-panel p-4 space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-2 flex items-center gap-1.5">
                  <Ban className="w-3.5 h-3.5 text-[#ff857a]" />
                  <span>Banned vs {tB.teamName}</span>
                </h2>
                {breakdown.draftIntel.teamBBannedAgainst.length === 0 ? (
                  <div className="text-xs text-[#8e9286]">No draft ban history yet.</div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {breakdown.draftIntel.teamBBannedAgainst.map((b) => (
                      <span
                        key={b.name}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-black/45 border border-[#ff857a]/30 text-xs text-[#f0ede0]"
                      >
                        <img
                          src={getChampionIconUrl(ddVersion, b.name)}
                          alt={b.name}
                          width={18}
                          height={18}
                          className="w-4.5 h-4.5 rounded-xs"
                        />
                        <span className="font-bold">{b.name}</span>
                        <span className="text-[10px] font-extrabold text-[#ff857a] tabular-nums">
                          ×{b.total}
                        </span>
                      </span>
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
