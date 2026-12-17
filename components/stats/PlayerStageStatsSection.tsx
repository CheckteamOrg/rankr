"use client";

import React, { useState } from "react";
import { Calendar, Trophy } from "lucide-react";

export interface PlayerStageMetricCell {
  label: string;
  val: string;
  color?: string;
  tooltip?: string;
}

export interface PlayerStageStatsSnapshot {
  stage: "regular" | "playoffs";
  games: number;
  roleRank: number | null;
  roleRankColor?: string;
  roleShortLabel: string;
  leagueRating: number | null;
  metrics: PlayerStageMetricCell[];
}

interface PlayerStageStatsSectionProps {
  identityHeader: React.ReactNode;
  regularStats: PlayerStageStatsSnapshot | null;
  playoffStats: PlayerStageStatsSnapshot | null;
  emptyMetrics: PlayerStageMetricCell[];
  defaultStage: "regular" | "playoffs";
}

export function PlayerStageStatsSection({
  identityHeader,
  regularStats,
  playoffStats,
  emptyMetrics,
  defaultStage,
}: PlayerStageStatsSectionProps) {
  const [stage, setStage] = useState<"regular" | "playoffs">(defaultStage);

  const hasBoth = Boolean(
    regularStats &&
      regularStats.games > 0 &&
      playoffStats &&
      playoffStats.games > 0
  );

  const active =
    stage === "playoffs"
      ? playoffStats ?? regularStats
      : regularStats ?? playoffStats;

  const metrics = active?.metrics ?? emptyMetrics;

  return (
    <>
      {/* Player Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 mb-5 border-b border-white/10">
        {identityHeader}

        <div className="flex flex-col items-stretch gap-1.5 w-full sm:w-[248px] shrink-0">
          {hasBoth && regularStats && playoffStats ? (
            <div
              className="w-full xp-seg grid grid-cols-2"
              role="tablist"
              aria-label="Player stats competition stage"
            >
              <button
                type="button"
                role="tab"
                aria-selected={stage === "regular"}
                onClick={() => setStage("regular")}
                className={`xp-seg-item ${
                  stage === "regular" ? "xp-seg-active" : ""
                }`}
              >
                <Calendar className="w-3 h-3 shrink-0" />
                <span>Season</span>
                <span className="opacity-75 text-[10px] tabular-nums">
                  ({regularStats.games})
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={stage === "playoffs"}
                onClick={() => setStage("playoffs")}
                className={`xp-seg-item ${
                  stage === "playoffs" ? "xp-seg-active" : ""
                }`}
              >
                <Trophy className="w-3 h-3 shrink-0" />
                <span>Playoffs</span>
                <span className="opacity-75 text-[10px] tabular-nums">
                  ({playoffStats.games})
                </span>
              </button>
            </div>
          ) : (
            active &&
            active.games > 0 && (
              <div className="flex items-center justify-end">
                <span
                  title={`Stats, Role Rank, and Rankr Rating shown for ${
                    active.stage === "playoffs" ? "Playoffs" : "Regular Season"
                  }`}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide border ${
                    active.stage === "playoffs"
                      ? "bg-[#2a2210] text-[#f0c020] border-[#c89b3c]/60"
                      : "bg-white/5 text-[#c7c5b8] border-white/15"
                  }`}
                >
                  {active.stage === "playoffs"
                    ? "Playoffs Stats"
                    : "Season Stats"}
                </span>
              </div>
            )
          )}

          <div className="w-full grid grid-cols-2 gap-2.5 text-center">
            <div className="xp-inset px-3 py-2.5 min-w-0">
              <div className="text-[11px] uppercase text-[#a6a89e]">
                Role Rank
              </div>
              <div
                style={
                  active?.roleRankColor
                    ? { color: active.roleRankColor }
                    : undefined
                }
                className="text-xl sm:text-2xl font-black text-white tabular-nums whitespace-nowrap"
              >
                {active && active.roleRank !== null
                  ? `#${active.roleRank} ${active.roleShortLabel}`
                  : "—"}
              </div>
            </div>
            <div className="xp-inset px-3 py-2.5 min-w-0">
              <div className="text-[11px] uppercase text-[#a6a89e]">
                Rankr Rating
              </div>
              <div
                style={
                  active?.roleRankColor
                    ? { color: active.roleRankColor }
                    : undefined
                }
                className="text-xl sm:text-2xl font-black text-white tabular-nums whitespace-nowrap"
              >
                {active && active.leagueRating !== null
                  ? active.leagueRating.toFixed(1)
                  : "—"}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Stage-Scoped Individual Stats Strip (Strictly League Data, Color-Coded vs Role Peers) */}
      <div className="mb-6">
        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2.5 text-center">
          {metrics.map((s) => (
            <div
              key={s.label}
              title={s.tooltip}
              className="xp-inset px-2.5 py-2.5"
            >
              <div className="text-[11px] font-bold uppercase text-[#a6a89e]">
                {s.label}
              </div>
              <div
                style={s.color ? { color: s.color } : undefined}
                className="text-lg sm:text-xl font-black text-white mt-0.5 tabular-nums"
              >
                {s.val}
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
