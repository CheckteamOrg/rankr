"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowLeftRight,
  Ban,
  Clock,
  Coins,
  Diff,
  Eye,
  Flame,
  History,
  KeyRound,
  Shield,
  Sword,
  Swords,
  Trophy,
} from "lucide-react";
import { RetroWindow } from "@/components/RetroWindow";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import { TeamGroupIcon } from "@/components/TeamGroupIcon";
import { OffroleBadge } from "@/components/stats/OffroleBadge";
import { getChampionIconUrl } from "@/utils/riotApi";
import { getRoleMeta } from "@/utils/roles";
import { formatMinutesSeconds } from "@/utils/riotStatsAggregation";
import { deriveLeaguePrefix } from "@/utils/formatters";
import { resolveDivisionTheme } from "@/utils/themes";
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

const ALERT_TAG_STYLE: Record<string, string> = {
  Headliner: "bg-[#2a193d] border-[#a855f7]/60 text-[#d8b4fe]",
  "Early Tempo": "bg-[#0f2c33] border-[#06b6d4]/60 text-[#67e8f9]",
  "Pace Clash": "bg-[#0f2c33] border-[#06b6d4]/60 text-[#67e8f9]",
  Momentum: "bg-[#331f0f] border-[#fb923c]/60 text-[#fdba74]",
  "Side Edge": "bg-[#13243d] border-[#60a5fa]/60 text-[#93c5fd]",
  Rematch: "bg-[#38141e] border-[#fb7185]/60 text-[#fda4af]",
  "Contested Pool": "bg-[#133322] border-[#34d399]/60 text-[#6ee7b7]",
  "Target Ban": "bg-[#3a1616] border-[#f87171]/60 text-[#fca5a5]",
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

function CreepScoreIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2.2L20.5 13.5L12 21.8L3.5 13.5L12 2.2ZM7.4 11.4L10.6 12.6L9.1 14.9L7.4 11.4ZM16.6 11.4L14.9 14.9L13.4 12.6L16.6 11.4ZM10.4 15.8L12 18.4L13.6 15.8H10.4Z"
      />
    </svg>
  );
}

function renderStatIcons(statKey: string): React.ReactNode {
  const cls = "w-3.5 h-3.5 text-[#f0c020] shrink-0";
  switch (statKey) {
    case "kda":
      return <Swords className={cls} />;
    case "dpm":
      return (
        <>
          <Flame className={cls} />
          <Clock className={cls} />
        </>
      );
    case "csPerMin":
      return (
        <>
          <CreepScoreIcon className={cls} />
          <Clock className={cls} />
        </>
      );
    case "avgGoldDiff15":
      return (
        <>
          <Coins className={cls} />
          <Diff className={cls} />
        </>
      );
    case "kpPct":
      return (
        <>
          <TeamGroupIcon className={cls} />
          <Sword className={cls} />
        </>
      );
    case "visionPerMin":
      return (
        <>
          <Eye className={cls} />
          <Clock className={cls} />
        </>
      );
    case "damageSharePct":
      return (
        <>
          <TeamGroupIcon className={cls} />
          <Flame className={cls} />
        </>
      );
    case "gpm":
      return (
        <>
          <Coins className={cls} />
          <Clock className={cls} />
        </>
      );
    case "assistsPerGame":
      return <Shield className={cls} />;
    default:
      return null;
  }
}

function getRoleRankRgb(
  rank: number,
  total: number
): [number, number, number] {
  const t = total <= 1 ? 0 : Math.min(1, Math.max(0, (rank - 1) / (total - 1)));
  if (t <= 0.5) {
    const u = t / 0.5;
    return [
      Math.round(74 + (166 - 74) * u),
      Math.round(222 + (168 - 222) * u),
      Math.round(128 + (158 - 128) * u),
    ];
  }
  const u = (t - 0.5) / 0.5;
  return [
    Math.round(166 + (248 - 166) * u),
    Math.round(168 + (113 - 168) * u),
    Math.round(158 + (113 - 158) * u),
  ];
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
}: {
  label: string;
  title?: string;
  leftDisplay: string;
  rightDisplay: string;
  leftVal: number | null;
  rightVal: number | null;
  higherIsBetter?: boolean;
  neutral?: boolean;
}) {
  const hasBoth = leftVal !== null && rightVal !== null;
  const leftBetter =
    !neutral &&
    hasBoth &&
    leftVal !== rightVal &&
    (higherIsBetter ? leftVal > rightVal : leftVal < rightVal);
  const rightBetter =
    !neutral &&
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
    <div className="space-y-1" title={title}>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs">
        <span
          className={`tabular-nums font-bold inline-flex items-center gap-1 ${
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
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e] text-center">
          {label}
        </span>
        <span
          className={`tabular-nums font-bold inline-flex items-center justify-end gap-1 ${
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
            opacity: leftBetter ? 0.95 : neutral ? 0.7 : 0.55,
          }}
          className="h-full transition-all"
        />
        <div
          style={{
            width: `${100 - leftPct}%`,
            backgroundColor: "#ef4444",
            opacity: rightBetter ? 0.95 : neutral ? 0.7 : 0.55,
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
    <div className={`space-y-2.5 ${isRight ? "text-right" : "text-left"}`}>
      <div
        className={`flex flex-wrap items-center gap-2 ${
          isRight ? "justify-end" : "justify-start"
        }`}
      >
        <Link
          href={playerStatsHref(player.playerKey, "/stats", seasonSlug)}
          prefetch={false}
          className="text-xl sm:text-2xl font-black text-[#f0ede0] hover:text-[#f0c020] hover:underline truncate leading-tight"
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
          <Link
            key={c.name}
            href={championStatsHref(c.name, "/stats", seasonSlug)}
            prefetch={false}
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
          </Link>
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
  breakdown,
  selectedTeamAId,
  selectedTeamBId,
}: TaleOfTheTapeViewProps) {
  const router = useRouter();

  const divTheme = resolveDivisionTheme(divisionThemeKey, divisionThemes);
  const leaguePrefix = deriveLeaguePrefix(leagueName);
  const windowTheme =
    divisionThemeKey === "dragon"
      ? "dragon"
      : divisionThemeKey === "baron"
      ? "baron"
      : "scdl";

  const scopedTeams = selectedDivisionId
    ? teamOptions.filter((t) => t.divisionId === selectedDivisionId)
    : teamOptions;

  function handleSelectDivision(nextDivId: string) {
    const nextDivTeams = teamOptions.filter((t) => t.divisionId === nextDivId);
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
  const fmtSignedDec = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}`;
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
          {divisionOptions.length > 1 && (
            <select
              aria-label="Division"
              value={selectedDivisionId}
              onChange={(e) => handleSelectDivision(e.target.value)}
              className="xp-inset px-2.5 py-1 text-xs font-bold"
            >
              {divisionOptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label={isSided ? "Blue Side Team" : "Team A"}
            title={isSided ? "Blue Side Team" : "Team A"}
            value={selectedTeamAId}
            onChange={(e) => handleSelectTeams(e.target.value, selectedTeamBId)}
            className={`xp-inset px-2.5 py-1 text-xs font-bold ${
              isSided ? "border-[#3b82f6]/55" : ""
            }`}
          >
            {scopedTeams.map((t) => (
              <option key={t.teamId} value={t.teamId}>
                {t.teamName}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => handleSelectTeams(selectedTeamBId, selectedTeamAId)}
            title={isSided ? "Swap Blue / Red sides" : "Swap teams"}
            className="xp-btn text-xs px-2 py-1"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#f0c020]" />
          </button>
          <select
            aria-label={isSided ? "Red Side Team" : "Team B"}
            title={isSided ? "Red Side Team" : "Team B"}
            value={selectedTeamBId}
            onChange={(e) => handleSelectTeams(selectedTeamAId, e.target.value)}
            className={`xp-inset px-2.5 py-1 text-xs font-bold ${
              isSided ? "border-[#ef4444]/55" : ""
            }`}
          >
            {scopedTeams.map((t) => (
              <option key={t.teamId} value={t.teamId}>
                {t.teamName}
              </option>
            ))}
          </select>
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
                  </div>
                  {breakdown.h2h.series.length > 0 && (
                    <div className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-black/50 border border-[#f0c020]/50 text-xs sm:text-sm font-extrabold text-[#f0c020] tabular-nums">
                      H2H: {breakdown.h2h.teamAWins}–{breakdown.h2h.teamBWins}
                    </div>
                  )}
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
                    <ComparisonBar
                      label="Avg Team GD@15"
                      leftDisplay={fmtGd15(tA.avgTeamGd15)}
                      rightDisplay={fmtGd15(tB.avgTeamGd15)}
                      leftVal={tA.avgTeamGd15}
                      rightVal={tB.avgTeamGd15}
                    />
                    <ComparisonBar
                      label="First Blood %"
                      leftDisplay={fmtPct(tA.firstBloodPct)}
                      rightDisplay={fmtPct(tB.firstBloodPct)}
                      leftVal={tA.firstBloodPct}
                      rightVal={tB.firstBloodPct}
                    />
                    <ComparisonBar
                      label="Avg Kill Diff / Game"
                      leftDisplay={tA.games > 0 ? fmtSignedDec(tA.avgKillDiff) : "—"}
                      rightDisplay={tB.games > 0 ? fmtSignedDec(tB.avgKillDiff) : "—"}
                      leftVal={tA.games > 0 ? tA.avgKillDiff : null}
                      rightVal={tB.games > 0 ? tB.avgKillDiff : null}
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
                      neutral
                    />
                    {isSided ? (
                      <>
                        <ComparisonBar
                          label={
                            sideMode === "game1"
                              ? "Game 1 Side W–L"
                              : "Assigned Side W–L"
                          }
                          title="Blue Side W–L (left) vs Red Side W–L (right)"
                          leftDisplay={fmtSide(tA.blueWins, tA.blueGames)}
                          rightDisplay={fmtSide(tB.redWins, tB.redGames)}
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
                        <ComparisonBar
                          label={
                            sideMode === "game1"
                              ? "Reverse Side W–L"
                              : "Opposite Side W–L"
                          }
                          title="Red Side W–L (left) vs Blue Side W–L (right)"
                          leftDisplay={fmtSide(tA.redWins, tA.redGames)}
                          rightDisplay={fmtSide(tB.blueWins, tB.blueGames)}
                          leftVal={
                            tA.redGames > 0
                              ? (tA.redWins / tA.redGames) * 100
                              : null
                          }
                          rightVal={
                            tB.blueGames > 0
                              ? (tB.blueWins / tB.blueGames) * 100
                              : null
                          }
                        />
                      </>
                    ) : (
                      <>
                        <ComparisonBar
                          label="Blue Side W–L"
                          leftDisplay={fmtSide(tA.blueWins, tA.blueGames)}
                          rightDisplay={fmtSide(tB.blueWins, tB.blueGames)}
                          leftVal={
                            tA.blueGames > 0
                              ? (tA.blueWins / tA.blueGames) * 100
                              : null
                          }
                          rightVal={
                            tB.blueGames > 0
                              ? (tB.blueWins / tB.blueGames) * 100
                              : null
                          }
                        />
                        <ComparisonBar
                          label="Red Side W–L"
                          leftDisplay={fmtSide(tA.redWins, tA.redGames)}
                          rightDisplay={fmtSide(tB.redWins, tB.redGames)}
                          leftVal={
                            tA.redGames > 0
                              ? (tA.redWins / tA.redGames) * 100
                              : null
                          }
                          rightVal={
                            tB.redGames > 0
                              ? (tB.redWins / tB.redGames) * 100
                              : null
                          }
                        />
                      </>
                    )}
                    <ComparisonBar
                      label="Dragons / Game"
                      leftDisplay={tA.games > 0 ? tA.avgDragonsPerGame.toFixed(1) : "—"}
                      rightDisplay={tB.games > 0 ? tB.avgDragonsPerGame.toFixed(1) : "—"}
                      leftVal={tA.games > 0 ? tA.avgDragonsPerGame : null}
                      rightVal={tB.games > 0 ? tB.avgDragonsPerGame : null}
                    />
                    <ComparisonBar
                      label="Barons / Game"
                      leftDisplay={tA.games > 0 ? tA.avgBaronsPerGame.toFixed(1) : "—"}
                      rightDisplay={tB.games > 0 ? tB.avgBaronsPerGame.toFixed(1) : "—"}
                      leftVal={tA.games > 0 ? tA.avgBaronsPerGame : null}
                      rightVal={tB.games > 0 ? tB.avgBaronsPerGame : null}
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
                      className="xp-inset px-4 sm:px-5 py-3.5 grid grid-cols-1 lg:grid-cols-[1fr_320px_1fr] xl:grid-cols-[1fr_360px_1fr] items-center gap-4"
                    >
                      <LanePlayerCell
                        player={lane.playerA}
                        align="left"
                        ddVersion={ddVersion}
                        seasonSlug={seasonSlug}
                      />

                      {/* Center Role + Rank/Rating + 4 Role-Specific Stat Comparisons */}
                      <div className="border-y lg:border-y-0 lg:border-x border-white/10 py-2.5 lg:py-0 lg:px-5 space-y-2">
                        <div className="flex items-center justify-center gap-2 pb-1 text-base sm:text-lg font-black uppercase tracking-wider text-[#f0c020]">
                          <img
                            src={meta.icon}
                            alt={meta.label}
                            className="w-6 h-6 object-contain"
                          />
                          <span>{meta.label}</span>
                        </div>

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
                            <span className="inline-flex items-center justify-center gap-1 text-[11px] font-bold uppercase tracking-wide text-[#a6a89e]">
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
                            <span className="inline-flex items-center justify-center gap-1 text-[11px] font-bold uppercase tracking-wide text-[#a6a89e]">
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
                            const aBetter = vA !== null && vB !== null && vA > vB;
                            const bBetter = vA !== null && vB !== null && vB > vA;
                            return (
                              <div
                                key={col.key}
                                title={col.title}
                                className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 tabular-nums"
                              >
                                <span
                                  className={`text-sm sm:text-base font-extrabold ${
                                    aBetter ? "text-[#7cd438]" : "text-[#d8d6ca]"
                                  }`}
                                >
                                  {sA?.formatted ?? "—"}
                                </span>
                                <span className="inline-flex items-center justify-center gap-1 text-[11px] font-bold uppercase tracking-wide text-[#a6a89e]">
                                  {renderStatIcons(col.key)}
                                  <span>{col.label}</span>
                                </span>
                                <span
                                  className={`text-sm sm:text-base font-extrabold text-right ${
                                    bBetter ? "text-[#7cd438]" : "text-[#d8d6ca]"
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
                        href={championStatsHref(b.name, "/stats", seasonSlug)}
                        prefetch={false}
                        title={`${b.name}: ${b.total} bans (${b.vsBlue} on Blue Side, ${b.vsRed} on Red Side)`}
                        className="group flex items-center justify-between gap-2 bg-black/35 border border-white/10 hover:border-[#f0c020]/70 transition rounded px-2.5 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={getChampionIconUrl(b.name, ddVersion)}
                            alt={b.name}
                            width={24}
                            height={24}
                            className="w-6 h-6 rounded object-cover shrink-0"
                          />
                          <span className="font-bold text-[#f0ede0] group-hover:text-[#f0c020] transition-colors truncate">
                            {b.name}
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

              {/* Contested Champions */}
              <div className="xp-panel p-4 space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-2">
                  Contested Champions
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
                        className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-3 py-1.5 rounded bg-black/40 border border-white/10 text-xs sm:text-[13px]"
                      >
                        <span className="text-[#e8e5d8] font-semibold text-left leading-snug">
                          {c.teamAPlayers.map((p) => p.name).join(", ")}
                        </span>
                        <Link
                          href={championStatsHref(c.name, "/stats", seasonSlug)}
                          prefetch={false}
                          title={c.name}
                          className="w-8 h-8 rounded border border-[#f0c020]/45 bg-black/60 overflow-hidden hover:border-[#f0c020] transition block shrink-0"
                        >
                          <img
                            src={getChampionIconUrl(c.name, ddVersion)}
                            alt={c.name}
                            width={32}
                            height={32}
                            className="w-full h-full object-cover"
                          />
                        </Link>
                        <span className="text-[#e8e5d8] font-semibold text-right leading-snug">
                          {c.teamBPlayers.map((p) => p.name).join(", ")}
                        </span>
                      </div>
                    ))}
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
                        href={championStatsHref(b.name, "/stats", seasonSlug)}
                        prefetch={false}
                        title={`${b.name}: ${b.total} bans (${b.vsRed} on Red Side, ${b.vsBlue} on Blue Side)`}
                        className="group flex items-center justify-between gap-2 bg-black/35 border border-white/10 hover:border-[#f0c020]/70 transition rounded px-2.5 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={getChampionIconUrl(b.name, ddVersion)}
                            alt={b.name}
                            width={24}
                            height={24}
                            className="w-6 h-6 rounded object-cover shrink-0"
                          />
                          <span className="font-bold text-[#f0ede0] group-hover:text-[#f0c020] transition-colors truncate">
                            {b.name}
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
