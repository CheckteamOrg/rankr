"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Award,
  Ban,
  ChevronDown,
  ChevronUp,
  Coins,
  Crosshair,
  Crown,
  Droplet,
  Eye,
  Flame,
  Handshake,
  Hourglass,
  Layers,
  ScanEye,
  Shield,
  ShieldCheck,
  Skull,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  Zap,
} from "lucide-react";
import { TowerIcon } from "@/components/TowerIcon";
import { getChampionIconUrl } from "@/utils/riotApi";
import { matchStatsHref, statsHref } from "@/utils/statsLinks";
import type { RecordHolderBadge } from "@/utils/seasonRecords";

interface RecordHolderBadgesProps {
  badges: RecordHolderBadge[];
  ddVersion?: string;
  seasonSlug?: string | null;
  basePath?: string;
  divisionAccentColor?: string | null;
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

interface RecordVisual {
  icon: React.ReactNode;
  cardClass: string;
  titleClass: string;
  valueClass: string;
}

function getRecordVisual(recordId: string): RecordVisual {
  switch (recordId) {
    case "pentakills":
      return {
        icon: <Crown className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#f0c020]/45 bg-gradient-to-br from-[#30240d]/85 to-[#121514]",
        titleClass: "text-[#f5d56b]",
        valueClass: "text-[#f0c020]",
      };
    case "single_game_dpm":
      return {
        icon: <Flame className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#ef4444]/40 bg-gradient-to-br from-[#341215]/85 to-[#121414]",
        titleClass: "text-[#ffa49c]",
        valueClass: "text-[#ff7b72]",
      };
    case "single_game_kills":
      return {
        icon: <Crosshair className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#ef4444]/40 bg-gradient-to-br from-[#341215]/85 to-[#121414]",
        titleClass: "text-[#ffa49c]",
        valueClass: "text-[#ff7b72]",
      };
    case "single_game_solo_kills":
      return {
        icon: <Swords className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#f0c020]/45 bg-gradient-to-br from-[#30240d]/85 to-[#121514]",
        titleClass: "text-[#f5d56b]",
        valueClass: "text-[#f0c020]",
      };
    case "single_game_assists":
      return {
        icon: <Handshake className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#00b8c9]/45 bg-gradient-to-br from-[#0c262e]/85 to-[#111516]",
        titleClass: "text-[#7dd3fc]",
        valueClass: "text-[#38bdf8]",
      };
    case "single_game_cspm":
      return {
        icon: <CreepScoreIcon className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#d97706]/45 bg-gradient-to-br from-[#2c1b0b]/85 to-[#121413]",
        titleClass: "text-[#fcd34d]",
        valueClass: "text-[#fbbf24]",
      };
    case "single_game_vspm":
      return {
        icon: <Eye className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#00b8c9]/45 bg-gradient-to-br from-[#0c262e]/85 to-[#111516]",
        titleClass: "text-[#7dd3fc]",
        valueClass: "text-[#38bdf8]",
      };
    case "single_game_gd15":
      return {
        icon: <Coins className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#3a804d]/50 bg-gradient-to-br from-[#102b1b]/85 to-[#111513]",
        titleClass: "text-[#9be663]",
        valueClass: "text-[#7cd438]",
      };
    case "objective_steals":
      return {
        icon: <Target className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#f0c020]/45 bg-gradient-to-br from-[#30240d]/85 to-[#121514]",
        titleClass: "text-[#f5d56b]",
        valueClass: "text-[#f0c020]",
      };
    case "fastest_win":
      return {
        icon: <Zap className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#3a804d]/50 bg-gradient-to-br from-[#102b1b]/85 to-[#111513]",
        titleClass: "text-[#9be663]",
        valueClass: "text-[#7cd438]",
      };
    case "cleanest_win":
      return {
        icon: <ShieldCheck className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#3a804d]/50 bg-gradient-to-br from-[#102b1b]/85 to-[#111513]",
        titleClass: "text-[#9be663]",
        valueClass: "text-[#7cd438]",
      };
    case "most_target_banned":
      return {
        icon: <Ban className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#a855f7]/45 bg-gradient-to-br from-[#261236]/85 to-[#121216]",
        titleClass: "text-[#d8b4fe]",
        valueClass: "text-[#c084fc]",
      };
    case "longest_killing_spree":
      return {
        icon: <Zap className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#ef4444]/40 bg-gradient-to-br from-[#341215]/85 to-[#121414]",
        titleClass: "text-[#ffa49c]",
        valueClass: "text-[#ff7b72]",
      };
    case "most_turret_damage":
      return {
        icon: <TowerIcon className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#d97706]/45 bg-gradient-to-br from-[#2c1b0b]/85 to-[#121413]",
        titleClass: "text-[#fcd34d]",
        valueClass: "text-[#fbbf24]",
      };
    case "most_damage_mitigated":
      return {
        icon: <Shield className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#3a804d]/50 bg-gradient-to-br from-[#102b1b]/85 to-[#111513]",
        titleClass: "text-[#9be663]",
        valueClass: "text-[#7cd438]",
      };
    case "most_cc_score":
      return {
        icon: <Sparkles className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#a855f7]/45 bg-gradient-to-br from-[#261236]/85 to-[#121216]",
        titleClass: "text-[#d8b4fe]",
        valueClass: "text-[#c084fc]",
      };
    case "most_objective_damage":
      return {
        icon: <Flame className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#f0c020]/45 bg-gradient-to-br from-[#30240d]/85 to-[#121514]",
        titleClass: "text-[#f5d56b]",
        valueClass: "text-[#f0c020]",
      };
    case "most_wards_cleared":
      return {
        icon: <ScanEye className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#00b8c9]/45 bg-gradient-to-br from-[#0c262e]/85 to-[#111516]",
        titleClass: "text-[#7dd3fc]",
        valueClass: "text-[#38bdf8]",
      };
    case "longest_game":
      return {
        icon: <Hourglass className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#00b8c9]/45 bg-gradient-to-br from-[#0c262e]/85 to-[#111516]",
        titleClass: "text-[#7dd3fc]",
        valueClass: "text-[#38bdf8]",
      };
    case "highest_team_kills":
      return {
        icon: <Skull className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#ef4444]/40 bg-gradient-to-br from-[#341215]/85 to-[#121414]",
        titleClass: "text-[#ffa49c]",
        valueClass: "text-[#ff7b72]",
      };
    case "most_team_dragons":
      return {
        icon: <Flame className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#f0c020]/45 bg-gradient-to-br from-[#30240d]/85 to-[#121514]",
        titleClass: "text-[#f5d56b]",
        valueClass: "text-[#f0c020]",
      };
    case "most_team_barons":
      return {
        icon: <Crown className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#a855f7]/45 bg-gradient-to-br from-[#261236]/85 to-[#121216]",
        titleClass: "text-[#d8b4fe]",
        valueClass: "text-[#c084fc]",
      };
    case "longest_win_streak":
      return {
        icon: <TrendingUp className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#3a804d]/50 bg-gradient-to-br from-[#102b1b]/85 to-[#111513]",
        titleClass: "text-[#9be663]",
        valueClass: "text-[#7cd438]",
      };
    case "season_champ_pool":
    case "team_champ_pool":
      return {
        icon: <Layers className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#a855f7]/45 bg-gradient-to-br from-[#261236]/85 to-[#121216]",
        titleClass: "text-[#d8b4fe]",
        valueClass: "text-[#c084fc]",
      };
    case "season_kda":
    case "team_season_kda":
      return {
        icon: <Award className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#f0c020]/45 bg-gradient-to-br from-[#30240d]/85 to-[#121514]",
        titleClass: "text-[#f5d56b]",
        valueClass: "text-[#f0c020]",
      };
    case "season_kp":
      return {
        icon: <Handshake className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#00b8c9]/45 bg-gradient-to-br from-[#0c262e]/85 to-[#111516]",
        titleClass: "text-[#7dd3fc]",
        valueClass: "text-[#38bdf8]",
      };
    case "season_dmg_share":
    case "team_season_dpm":
    case "team_red_wr":
      return {
        icon: <Flame className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#ef4444]/40 bg-gradient-to-br from-[#341215]/85 to-[#121414]",
        titleClass: "text-[#ffa49c]",
        valueClass: "text-[#ff7b72]",
      };
    case "season_fb_pct":
      return {
        icon: <Droplet className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#ef4444]/40 bg-gradient-to-br from-[#341215]/85 to-[#121414]",
        titleClass: "text-[#ffa49c]",
        valueClass: "text-[#ff7b72]",
      };
    case "season_solo_kills":
      return {
        icon: <Swords className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#f0c020]/45 bg-gradient-to-br from-[#30240d]/85 to-[#121514]",
        titleClass: "text-[#f5d56b]",
        valueClass: "text-[#f0c020]",
      };
    case "team_fastest_avg":
      return {
        icon: <Zap className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#3a804d]/50 bg-gradient-to-br from-[#102b1b]/85 to-[#111513]",
        titleClass: "text-[#9be663]",
        valueClass: "text-[#7cd438]",
      };
    case "team_blue_wr":
      return {
        icon: <Shield className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#00b8c9]/45 bg-gradient-to-br from-[#0c262e]/85 to-[#111516]",
        titleClass: "text-[#7dd3fc]",
        valueClass: "text-[#38bdf8]",
      };
    default:
      return {
        icon: <Trophy className="w-3.5 h-3.5 shrink-0" />,
        cardClass:
          "border-[#c89b3c]/45 bg-gradient-to-br from-[#2a2210]/85 to-[#121514]",
        titleClass: "text-[#f5d56b]",
        valueClass: "text-[#f0c020]",
      };
  }
}

const MAX_SEASON_RECORDS = 8;
const COLLAPSED_SEASON_RECORDS = 4;

export function RecordHolderBadges({
  badges,
  ddVersion,
  seasonSlug,
  basePath = "/stats",
  divisionAccentColor,
}: RecordHolderBadgesProps) {
  const [expanded, setExpanded] = useState(false);

  if (!badges || badges.length === 0) return null;

  const cappedBadges = badges.slice(0, MAX_SEASON_RECORDS);
  const hasOverflow = cappedBadges.length > COLLAPSED_SEASON_RECORDS;

  const gridCols =
    cappedBadges.length === 1
      ? "grid-cols-1 sm:max-w-sm"
      : cappedBadges.length === 2
      ? "grid-cols-1 sm:grid-cols-2"
      : cappedBadges.length === 3
      ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
      : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4";

  return (
    <div className="xp-panel p-3.5 space-y-2.5 mb-6">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#f0c020] flex items-center gap-1.5">
          <Trophy className="w-4 h-4 shrink-0" />
          <span>Season Records</span>
        </h3>
      </div>

      <div className={`grid ${gridCols} gap-2`}>
        {cappedBadges.map((b, idx) => {
          const isTopScope = b.scope === "league" || b.scope === "season";
          const visual = getRecordVisual(b.recordId);
          const href = b.seriesKey
            ? matchStatsHref(b.seriesKey, basePath, seasonSlug)
            : `${statsHref(basePath, seasonSlug, {
                division: b.divisionSlug ?? undefined,
                tab: "division",
              })}#hall-of-fame`;
          const visibilityClass =
            idx >= COLLAPSED_SEASON_RECORDS && !expanded
              ? "hidden xl:flex"
              : "flex";

          return (
            <Link
              key={`${b.scope}-${b.recordId}-${b.label}`}
              href={href}
              prefetch={false}
              title={b.tooltip}
              className={`group rounded-md border ${visual.cardClass} p-2.5 ${visibilityClass} flex-col justify-between gap-1.5 transition hover:brightness-115 min-w-0`}
            >
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 min-w-0">
                <span
                  className={`text-[10px] font-extrabold uppercase tracking-wide leading-tight inline-flex items-center gap-1 ${visual.titleClass}`}
                >
                  {visual.icon}
                  <span>{b.title}</span>
                </span>
                <span
                  style={
                    !isTopScope && divisionAccentColor
                      ? { color: divisionAccentColor }
                      : undefined
                  }
                  className={`text-[9.5px] font-bold uppercase tracking-wider leading-tight shrink-0 ml-auto ${
                    isTopScope ? "text-[#f0c020]" : "text-[#a6a89e]"
                  }`}
                >
                  {b.scopeLabel.replace(/\s+record$/i, "")} •{" "}
                  {b.timeframe === "single_game" ? "Single Game" : "Season"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0 min-w-0">
                    <span
                      className={`text-lg font-black leading-tight tabular-nums ${visual.valueClass}`}
                    >
                      {b.valueDisplay}
                    </span>
                    {(b.tiedCount ?? 1) > 1 && (
                      <span className="text-[10.5px] font-bold text-[#a6a89e] shrink-0">
                        (Tied)
                      </span>
                    )}
                  </div>

                  {b.contextLine && (
                    <div className="text-[11px] leading-snug text-[#c7c5b8] group-hover:text-white transition-colors">
                      {b.contextLine}
                    </div>
                  )}
                </div>

                {b.championName && ddVersion && (
                  <img
                    src={getChampionIconUrl(b.championName, ddVersion)}
                    alt={b.championName}
                    className="w-8 h-8 rounded border border-white/15 object-cover shrink-0"
                  />
                )}
              </div>
            </Link>
          );
        })}
      </div>

      {hasOverflow && (
        <div className="flex justify-center pt-0.5 xl:hidden">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="xp-btn text-xs font-bold px-3 py-1 inline-flex items-center gap-1.5"
          >
            {expanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Show less</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Show all ({cappedBadges.length})</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
