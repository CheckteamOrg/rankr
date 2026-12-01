"use client";

import React from "react";
import { Ban, Flame, Swords } from "lucide-react";
import { OffroleBadge } from "@/components/stats/OffroleBadge";
import {
  getChampionCenteredSplashUrl,
  getChampionIconUrl,
} from "@/utils/riotApi";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import { formatMinutesSeconds } from "@/utils/riotStatsAggregation";
import { deriveLeaguePrefix } from "@/utils/formatters";
import { getThemeGradients } from "@/utils/themes";
import type { BroadcastChannel, BroadcastScene } from "@/types/database";
import type { BroadcastOverlayPayload } from "@/utils/broadcastPayloadServer";

interface LiveOverlayCanvasProps {
  channel: Pick<
    BroadcastChannel,
    "active_scene" | "scene_config" | "round_label" | "best_of" | "team_a_id" | "team_b_id"
  >;
  payload: BroadcastOverlayPayload | null;
}

function fmtGd15(v: number | null): string {
  if (v === null) return "—";
  return `${v >= 0 ? "+" : ""}${Math.round(v).toLocaleString()}`;
}

function fmtSide(w: number, g: number): string {
  return g > 0 ? `${w}–${g - w} (${Math.round((w / g) * 100)}%)` : "—";
}

function OverlayBar({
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
      leftPct = Math.min(80, Math.max(20, (leftVal / (leftVal + rightVal)) * 100));
    } else if (leftVal !== rightVal) {
      const span = Math.max(absA, absB, 1);
      leftPct = Math.min(80, Math.max(20, 50 + ((leftVal - rightVal) / (2 * span)) * 38));
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 text-[22px] leading-none">
        <span
          className={`font-black tabular-nums ${
            leftBetter ? "text-[#7cd438]" : "text-[#f0ede0]"
          }`}
        >
          {leftDisplay}
        </span>
        <span className="text-[16px] font-extrabold uppercase tracking-widest text-[#b8bab0]">
          {label}
        </span>
        <span
          className={`font-black tabular-nums text-right ${
            rightBetter ? "text-[#7cd438]" : "text-[#f0ede0]"
          }`}
        >
          {rightDisplay}
        </span>
      </div>
      <div className="h-3 w-full rounded-full overflow-hidden bg-black/60 flex border border-white/15">
        <div
          style={{
            width: `${leftPct}%`,
            backgroundColor: leftBetter ? accentColor : "#4f8ee8",
            opacity: leftBetter ? 0.95 : 0.45,
          }}
        />
        <div
          style={{
            width: `${100 - leftPct}%`,
            backgroundColor: rightBetter ? "#f0c020" : "#e85f4f",
            opacity: rightBetter ? 0.95 : 0.45,
          }}
        />
      </div>
    </div>
  );
}

export function LiveOverlayCanvas({ channel, payload }: LiveOverlayCanvasProps) {
  const scene: BroadcastScene = channel.active_scene ?? "hidden";
  if (scene === "hidden" || !payload) {
    return <div className="w-[1920px] h-[1080px] bg-transparent" />;
  }

  const { theme, ddVersion, leagueName, seasonName, divisionName, matchup, standings } =
    payload;
  const gradients = getThemeGradients(theme);
  const leaguePrefix = deriveLeaguePrefix(leagueName);
  const laneFocus = channel.scene_config?.laneFocus ?? "all";
  const roundLabel = channel.round_label || matchup?.roundLabel || null;
  const bestOf = channel.best_of || matchup?.bestOf || null;

  const headerSubtitle = [
    `${leaguePrefix} ${seasonName}`.trim(),
    divisionName || null,
    roundLabel,
    bestOf ? `Bo${bestOf}` : null,
  ]
    .filter(Boolean)
    .join(" • ");

  return (
    <div className="w-[1920px] h-[1080px] bg-transparent p-[56px] flex items-center justify-center select-none overflow-hidden">
      <div
        key={`${scene}-${laneFocus}`}
        className="broadcast-scene-enter w-full h-full rounded-2xl border-[3px] border-[#c89b3c] bg-[#121615]/95 shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col"
      >
        {/* Top Broadcast Titlebar */}
        <div
          style={{ backgroundImage: gradients.titlebarGradient }}
          className="px-8 py-4 border-b-2 border-[#c89b3c] flex items-center justify-between gap-6 shrink-0"
        >
          <div className="flex items-center gap-3.5">
            <Swords className="w-7 h-7 text-[#f0c020]" />
            <div>
              <div className="wow-heading text-[32px] font-black text-white leading-none tracking-wide">
                {scene === "overview"
                  ? "TALE OF THE TAPE"
                  : scene === "lanes"
                  ? laneFocus === "all"
                    ? "LANE MATCHUPS"
                    : `${getRoleMeta(laneFocus as LeagueRole).label.toUpperCase()} LANE SPOTLIGHT`
                  : scene === "draft"
                  ? "DRAFT INTEL"
                  : "DIVISION STANDINGS"}
              </div>
              <div className="text-[15px] font-bold uppercase tracking-widest text-[#f0c020] mt-1">
                {scene === "overview"
                  ? `Matchup Breakdown${headerSubtitle ? ` • ${headerSubtitle}` : ""}`
                  : headerSubtitle}
              </div>
            </div>
          </div>

          <div className="text-[15px] font-extrabold uppercase tracking-widest text-[#e8e5d8]/85">
            LEAGUERANKR.COM
          </div>
        </div>

        {/* Scene Body */}
        <div className="flex-1 p-7 overflow-hidden flex flex-col justify-between gap-5">
          {/* SCENE 1: OVERVIEW */}
          {scene === "overview" && matchup && (
            <>
              {/* Team Versus Row */}
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-6 px-6 py-4 rounded-xl bg-black/45 border border-white/15">
                <div className="flex items-center gap-5">
                  {matchup.teamA.logoUrl && (
                    <img
                      src={matchup.teamA.logoUrl}
                      alt={matchup.teamA.teamName}
                      className="w-24 h-24 object-contain drop-shadow"
                    />
                  )}
                  <div>
                    <div className="wow-heading text-[44px] font-black text-white leading-none">
                      {matchup.teamA.teamName}
                    </div>
                    <div className="text-[20px] font-bold text-[#c7c5b8] mt-1.5 tabular-nums flex items-center gap-3">
                      {matchup.teamA.seed != null && (
                        <span className="text-[#f0c020] font-black">
                          #{matchup.teamA.seed}
                        </span>
                      )}
                      <span>
                        {matchup.teamA.seriesWins}–{matchup.teamA.seriesLosses}
                      </span>
                      <span className="text-[#8e9286]">
                        ({matchup.teamA.wins}–{matchup.teamA.losses} games)
                      </span>
                    </div>
                  </div>
                </div>

                <div className="text-center px-6">
                  <div className="text-[36px] font-black text-[#f0c020] tracking-widest">
                    VS
                  </div>
                  {matchup.h2h.series.length > 0 && (
                    <div className="mt-1 px-3 py-1 rounded-full bg-[#2a2210] border border-[#c89b3c] text-[15px] font-extrabold text-[#f0c020]">
                      H2H: {matchup.h2h.teamAWins}–{matchup.h2h.teamBWins}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-5 text-right">
                  <div>
                    <div className="wow-heading text-[44px] font-black text-white leading-none">
                      {matchup.teamB.teamName}
                    </div>
                    <div className="text-[20px] font-bold text-[#c7c5b8] mt-1.5 tabular-nums flex items-center justify-end gap-3">
                      <span className="text-[#8e9286]">
                        ({matchup.teamB.wins}–{matchup.teamB.losses} games)
                      </span>
                      <span>
                        {matchup.teamB.seriesWins}–{matchup.teamB.seriesLosses}
                      </span>
                      {matchup.teamB.seed != null && (
                        <span className="text-[#f0c020] font-black">
                          #{matchup.teamB.seed}
                        </span>
                      )}
                    </div>
                  </div>
                  {matchup.teamB.logoUrl && (
                    <img
                      src={matchup.teamB.logoUrl}
                      alt={matchup.teamB.teamName}
                      className="w-24 h-24 object-contain drop-shadow"
                    />
                  )}
                </div>
              </div>

              {/* Macro Comparison Bars */}
              <div className="grid grid-cols-2 gap-x-14 gap-y-5 px-4">
                <OverlayBar
                  label="Avg Team GD@15"
                  leftDisplay={fmtGd15(matchup.teamA.avgTeamGd15)}
                  rightDisplay={fmtGd15(matchup.teamB.avgTeamGd15)}
                  leftVal={matchup.teamA.avgTeamGd15}
                  rightVal={matchup.teamB.avgTeamGd15}
                  accentColor={theme.primary_color}
                />
                <OverlayBar
                  label="First Blood %"
                  leftDisplay={
                    matchup.teamA.firstBloodPct !== null
                      ? `${Math.round(matchup.teamA.firstBloodPct)}%`
                      : "—"
                  }
                  rightDisplay={
                    matchup.teamB.firstBloodPct !== null
                      ? `${Math.round(matchup.teamB.firstBloodPct)}%`
                      : "—"
                  }
                  leftVal={matchup.teamA.firstBloodPct}
                  rightVal={matchup.teamB.firstBloodPct}
                  accentColor={theme.primary_color}
                />
                <OverlayBar
                  label="Turret Plates / Game"
                  leftDisplay={
                    matchup.teamA.avgTurretPlates !== null
                      ? matchup.teamA.avgTurretPlates.toFixed(1)
                      : "—"
                  }
                  rightDisplay={
                    matchup.teamB.avgTurretPlates !== null
                      ? matchup.teamB.avgTurretPlates.toFixed(1)
                      : "—"
                  }
                  leftVal={matchup.teamA.avgTurretPlates}
                  rightVal={matchup.teamB.avgTurretPlates}
                  accentColor={theme.primary_color}
                />
                <OverlayBar
                  label="Avg Game Time"
                  leftDisplay={
                    matchup.teamA.avgGameMinutes > 0
                      ? formatMinutesSeconds(matchup.teamA.avgGameMinutes)
                      : "—"
                  }
                  rightDisplay={
                    matchup.teamB.avgGameMinutes > 0
                      ? formatMinutesSeconds(matchup.teamB.avgGameMinutes)
                      : "—"
                  }
                  leftVal={
                    matchup.teamA.avgGameMinutes > 0
                      ? matchup.teamA.avgGameMinutes
                      : null
                  }
                  rightVal={
                    matchup.teamB.avgGameMinutes > 0
                      ? matchup.teamB.avgGameMinutes
                      : null
                  }
                  higherIsBetter={false}
                  accentColor={theme.primary_color}
                />
                <OverlayBar
                  label="Blue Side W–L"
                  leftDisplay={fmtSide(
                    matchup.teamA.blueWins,
                    matchup.teamA.blueGames
                  )}
                  rightDisplay={fmtSide(
                    matchup.teamB.blueWins,
                    matchup.teamB.blueGames
                  )}
                  leftVal={
                    matchup.teamA.blueGames > 0
                      ? (matchup.teamA.blueWins / matchup.teamA.blueGames) * 100
                      : null
                  }
                  rightVal={
                    matchup.teamB.blueGames > 0
                      ? (matchup.teamB.blueWins / matchup.teamB.blueGames) * 100
                      : null
                  }
                  accentColor={theme.primary_color}
                />
                <OverlayBar
                  label="Red Side W–L"
                  leftDisplay={fmtSide(
                    matchup.teamA.redWins,
                    matchup.teamA.redGames
                  )}
                  rightDisplay={fmtSide(
                    matchup.teamB.redWins,
                    matchup.teamB.redGames
                  )}
                  leftVal={
                    matchup.teamA.redGames > 0
                      ? (matchup.teamA.redWins / matchup.teamA.redGames) * 100
                      : null
                  }
                  rightVal={
                    matchup.teamB.redGames > 0
                      ? (matchup.teamB.redWins / matchup.teamB.redGames) * 100
                      : null
                  }
                  accentColor={theme.primary_color}
                />
              </div>

              {/* Major Key Alerts Footer Strip */}
              {matchup.majorKeyAlerts.length > 0 && (
                <div className="rounded-xl bg-black/50 border border-[#c89b3c]/45 p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-[16px] font-black uppercase tracking-widest text-[#f0c020]">
                    <Flame className="w-5 h-5" />
                    <span>Major Key Alerts</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {matchup.majorKeyAlerts.map((a, idx) => (
                      <div
                        key={idx}
                        className="px-4 py-2.5 rounded-lg bg-[#19201d] border border-white/10 text-[18px] leading-snug text-[#f0ede0]"
                      >
                        <span className="inline-block mr-2 px-2 py-0.5 rounded bg-[#2a2210] border border-[#c89b3c]/60 text-[13px] font-black uppercase text-[#f0c020]">
                          {a.tag}
                        </span>
                        <span>{a.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* SCENE 2: LANES (ALL 5 OR SINGLE-LANE SPOTLIGHT) */}
          {scene === "lanes" && matchup && laneFocus === "all" && (
            <div className="flex-1 flex flex-col justify-between gap-3">
              {matchup.lanes.map((lane) => {
                const meta = getRoleMeta(lane.role);
                const sA = lane.playerA?.roleStats ?? [];
                const sB = lane.playerB?.roleStats ?? [];
                return (
                  <div
                    key={lane.role}
                    className="flex-1 px-6 py-3 rounded-xl bg-black/45 border border-white/15 grid grid-cols-[1fr_420px_1fr] items-center gap-6"
                  >
                    {/* Left Player */}
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2.5">
                          <span className="text-[28px] font-black text-white truncate">
                            {lane.playerA?.displayName ?? "—"}
                          </span>
                          {lane.playerA?.roleRank && (
                            <span className="px-2 py-0.5 rounded bg-[#2a2210] border border-[#c89b3c] text-[15px] font-black text-[#f0c020]">
                              #{lane.playerA.roleRank}
                            </span>
                          )}
                          <OffroleBadge
                            status={lane.playerA?.offroleStatus}
                            compact
                          />
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          {lane.playerA?.topChampions.slice(0, 3).map((c) => (
                            <img
                              key={c.name}
                              src={getChampionIconUrl(ddVersion, c.name)}
                              alt={c.name}
                              className="w-8 h-8 rounded border border-white/20"
                            />
                          ))}
                        </div>
                      </div>
                      {lane.playerA && lane.playerA.games > 0 && (
                        <div className="text-right shrink-0">
                          <div className="text-[28px] font-black text-[#f0c020] tabular-nums leading-none">
                            {lane.playerA.leagueRating.toFixed(1)}
                          </div>
                          <div className="text-[12px] font-bold uppercase text-[#a6a89e]">
                            rating
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Center Role + 4 Critical Role Stats */}
                    <div className="border-x border-white/15 px-5 space-y-1">
                      <div className="flex items-center justify-center gap-2 text-[14px] font-black uppercase tracking-widest text-[#f0c020] mb-1">
                        <img
                          src={meta.icon}
                          alt={meta.label}
                          className="w-5 h-5 object-contain"
                        />
                        <span>{meta.label}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-6 gap-y-1">
                        {(sA.length > 0 ? sA : sB).map((col, idx) => (
                          <div
                            key={col.key}
                            className="flex items-center justify-between text-[15px] tabular-nums"
                          >
                            <span className="font-bold text-[#f0ede0]">
                              {sA[idx]?.formatted ?? "—"}
                            </span>
                            <span className="text-[12px] font-bold uppercase text-[#8e9286]">
                              {col.label}
                            </span>
                            <span className="font-bold text-[#f0ede0]">
                              {sB[idx]?.formatted ?? "—"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Right Player */}
                    <div className="flex items-center justify-between gap-4">
                      {lane.playerB && lane.playerB.games > 0 && (
                        <div className="text-left shrink-0">
                          <div className="text-[28px] font-black text-[#f0c020] tabular-nums leading-none">
                            {lane.playerB.leagueRating.toFixed(1)}
                          </div>
                          <div className="text-[12px] font-bold uppercase text-[#a6a89e]">
                            rating
                          </div>
                        </div>
                      )}
                      <div className="min-w-0 text-right ml-auto">
                        <div className="flex items-center justify-end gap-2.5">
                          <OffroleBadge
                            status={lane.playerB?.offroleStatus}
                            compact
                          />
                          {lane.playerB?.roleRank && (
                            <span className="px-2 py-0.5 rounded bg-[#2a2210] border border-[#c89b3c] text-[15px] font-black text-[#f0c020]">
                              #{lane.playerB.roleRank}
                            </span>
                          )}
                          <span className="text-[28px] font-black text-white truncate">
                            {lane.playerB?.displayName ?? "—"}
                          </span>
                        </div>
                        <div className="flex items-center justify-end gap-2 mt-1">
                          {lane.playerB?.topChampions.slice(0, 3).map((c) => (
                            <img
                              key={c.name}
                              src={getChampionIconUrl(ddVersion, c.name)}
                              alt={c.name}
                              className="w-8 h-8 rounded border border-white/20"
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* SCENE 2B: SINGLE-LANE SPOTLIGHT */}
          {scene === "lanes" && matchup && laneFocus !== "all" && (() => {
            const lane = matchup.lanes.find((l) => l.role === laneFocus);
            if (!lane) return null;
            const pA = lane.playerA;
            const pB = lane.playerB;
            const splashA = pA?.topChampions[0]?.name
              ? getChampionCenteredSplashUrl(pA.topChampions[0].name)
              : null;
            const splashB = pB?.topChampions[0]?.name
              ? getChampionCenteredSplashUrl(pB.topChampions[0].name)
              : null;
            const cols = pA?.roleStats.length ? pA.roleStats : pB?.roleStats ?? [];
            return (
              <div className="flex-1 grid grid-cols-[1fr_420px_1fr] gap-6 items-stretch">
                {/* Player A Splash Card */}
                <div className="relative rounded-xl border-2 border-[#c89b3c]/70 overflow-hidden bg-[#181d1b] flex flex-col justify-end p-7">
                  {splashA && (
                    <img
                      src={splashA}
                      alt={pA?.topChampions[0]?.name ?? ""}
                      className="absolute inset-0 w-full h-full object-cover opacity-40"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0e1311] via-[#0e1311]/75 to-transparent" />
                  <div className="relative z-10 space-y-3">
                    <div className="text-[20px] font-bold text-[#c7c5b8]">
                      {matchup.teamA.teamName}
                    </div>
                    <div className="wow-heading text-[52px] font-black text-white leading-none">
                      {pA?.displayName ?? "—"}
                    </div>
                    <div className="flex items-center gap-3">
                      {pA?.roleRank && (
                        <span className="px-3 py-1 rounded bg-[#2a2210] border border-[#c89b3c] text-[20px] font-black text-[#f0c020]">
                          #{pA.roleRank} {lane.roleLabel}
                        </span>
                      )}
                      {pA && pA.games > 0 && (
                        <span className="text-[24px] font-black text-[#7cd438] tabular-nums">
                          {pA.leagueRating.toFixed(1)} rating
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5 pt-2">
                      {pA?.topChampions.slice(0, 3).map((c) => (
                        <div
                          key={c.name}
                          className="flex items-center gap-2 px-3 py-1.5 rounded bg-black/65 border border-white/15 text-[16px] font-bold text-[#f0ede0]"
                        >
                          <img
                            src={getChampionIconUrl(ddVersion, c.name)}
                            alt={c.name}
                            className="w-7 h-7 rounded"
                          />
                          <span>{c.name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Center Role Stat Duel */}
                <div className="rounded-xl bg-black/55 border border-white/15 p-6 flex flex-col justify-center gap-6">
                  {cols.map((col, idx) => (
                    <OverlayBar
                      key={col.key}
                      label={col.label}
                      leftDisplay={pA?.roleStats[idx]?.formatted ?? "—"}
                      rightDisplay={pB?.roleStats[idx]?.formatted ?? "—"}
                      leftVal={pA?.roleStats[idx]?.value ?? null}
                      rightVal={pB?.roleStats[idx]?.value ?? null}
                      accentColor={theme.primary_color}
                    />
                  ))}
                </div>

                {/* Player B Splash Card */}
                <div className="relative rounded-xl border-2 border-[#c89b3c]/70 overflow-hidden bg-[#181d1b] flex flex-col justify-end p-7 text-right">
                  {splashB && (
                    <img
                      src={splashB}
                      alt={pB?.topChampions[0]?.name ?? ""}
                      className="absolute inset-0 w-full h-full object-cover opacity-40"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0e1311] via-[#0e1311]/75 to-transparent" />
                  <div className="relative z-10 space-y-3">
                    <div className="text-[20px] font-bold text-[#c7c5b8]">
                      {matchup.teamB.teamName}
                    </div>
                    <div className="wow-heading text-[52px] font-black text-white leading-none">
                      {pB?.displayName ?? "—"}
                    </div>
                    <div className="flex items-center justify-end gap-3">
                      {pB && pB.games > 0 && (
                        <span className="text-[24px] font-black text-[#7cd438] tabular-nums">
                          {pB.leagueRating.toFixed(1)} rating
                        </span>
                      )}
                      {pB?.roleRank && (
                        <span className="px-3 py-1 rounded bg-[#2a2210] border border-[#c89b3c] text-[20px] font-black text-[#f0c020]">
                          #{pB.roleRank} {lane.roleLabel}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-end gap-2.5 pt-2">
                      {pB?.topChampions.slice(0, 3).map((c) => (
                        <div
                          key={c.name}
                          className="flex items-center gap-2 px-3 py-1.5 rounded bg-black/65 border border-white/15 text-[16px] font-bold text-[#f0ede0]"
                        >
                          <img
                            src={getChampionIconUrl(ddVersion, c.name)}
                            alt={c.name}
                            className="w-7 h-7 rounded"
                          />
                          <span>{c.name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* SCENE 3: DRAFT INTEL */}
          {scene === "draft" && matchup && (
            <div className="flex-1 grid grid-cols-3 gap-6">
              {/* Team A Bans */}
              <div className="rounded-xl bg-black/45 border border-white/15 p-6 space-y-4">
                <div className="flex items-center gap-2.5 text-[22px] font-black uppercase text-[#f0c020] border-b border-white/15 pb-3">
                  <Ban className="w-6 h-6 text-[#ff857a]" />
                  <span>Banned vs {matchup.teamA.teamName}</span>
                </div>
                <div className="space-y-2.5">
                  {matchup.draftIntel.teamABannedAgainst.map((b) => (
                    <div
                      key={b.name}
                      className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-[#19201d] border border-[#ff857a]/30"
                    >
                      <div className="flex items-center gap-3">
                        <img
                          src={getChampionIconUrl(ddVersion, b.name)}
                          alt={b.name}
                          className="w-11 h-11 rounded"
                        />
                        <span className="text-[22px] font-extrabold text-white">
                          {b.name}
                        </span>
                      </div>
                      <span className="text-[22px] font-black text-[#ff857a] tabular-nums">
                        ×{b.total}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Contested Picks */}
              <div className="rounded-xl bg-black/45 border border-[#c89b3c]/50 p-6 space-y-4">
                <div className="text-[22px] font-black uppercase text-[#f0c020] border-b border-white/15 pb-3 text-center">
                  Contested Pool Overlaps
                </div>
                <div className="space-y-2.5">
                  {matchup.draftIntel.contestedChampions.slice(0, 7).map((c) => (
                    <div
                      key={c.name}
                      className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-2.5 rounded-lg bg-[#19201d] border border-white/10"
                    >
                      <span className="text-[16px] font-bold text-[#c7c5b8] truncate">
                        {c.teamAPlayers.map((p) => p.name).join(", ")}
                      </span>
                      <span className="inline-flex items-center gap-2 text-[18px] font-black text-[#f0c020]">
                        <img
                          src={getChampionIconUrl(ddVersion, c.name)}
                          alt={c.name}
                          className="w-9 h-9 rounded"
                        />
                        <span>{c.name}</span>
                      </span>
                      <span className="text-[16px] font-bold text-[#c7c5b8] truncate text-right">
                        {c.teamBPlayers.map((p) => p.name).join(", ")}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Team B Bans */}
              <div className="rounded-xl bg-black/45 border border-white/15 p-6 space-y-4">
                <div className="flex items-center gap-2.5 text-[22px] font-black uppercase text-[#f0c020] border-b border-white/15 pb-3">
                  <Ban className="w-6 h-6 text-[#ff857a]" />
                  <span>Banned vs {matchup.teamB.teamName}</span>
                </div>
                <div className="space-y-2.5">
                  {matchup.draftIntel.teamBBannedAgainst.map((b) => (
                    <div
                      key={b.name}
                      className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-[#19201d] border border-[#ff857a]/30"
                    >
                      <div className="flex items-center gap-3">
                        <img
                          src={getChampionIconUrl(ddVersion, b.name)}
                          alt={b.name}
                          className="w-11 h-11 rounded"
                        />
                        <span className="text-[22px] font-extrabold text-white">
                          {b.name}
                        </span>
                      </div>
                      <span className="text-[22px] font-black text-[#ff857a] tabular-nums">
                        ×{b.total}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* SCENE 4: DIVISION STANDINGS */}
          {scene === "standings" && (
            <div className="flex-1 flex flex-col justify-center">
              <div className="rounded-xl bg-black/50 border border-white/15 overflow-hidden">
                <div className="grid grid-cols-[90px_1fr_180px_180px_140px_140px] px-8 py-3.5 bg-black/60 border-b border-white/15 text-[15px] font-black uppercase tracking-widest text-[#a6a89e]">
                  <span>Seed</span>
                  <span>Team</span>
                  <span className="text-center">Series</span>
                  <span className="text-center">Games</span>
                  <span className="text-center">Win %</span>
                  <span className="text-right">Streak</span>
                </div>
                <div className="divide-y divide-white/10">
                  {standings.slice(0, 10).map((row) => {
                    const isPlaying =
                      row.teamId === channel.team_a_id ||
                      row.teamId === channel.team_b_id;
                    return (
                      <div
                        key={row.teamId}
                        className={`grid grid-cols-[90px_1fr_180px_180px_140px_140px] items-center px-8 py-3.5 text-[24px] tabular-nums ${
                          isPlaying
                            ? "bg-[#f0c020]/15 border-l-4 border-l-[#f0c020]"
                            : ""
                        }`}
                      >
                        <span className="font-black text-[#f0c020]">
                          #{row.seed}
                        </span>
                        <div className="flex items-center gap-4 min-w-0">
                          {row.logoUrl && (
                            <img
                              src={row.logoUrl}
                              alt={row.teamName}
                              className="w-10 h-10 object-contain shrink-0"
                            />
                          )}
                          <span
                            className={`font-extrabold truncate ${
                              isPlaying ? "text-[#ffe57f]" : "text-white"
                            }`}
                          >
                            {row.teamName}
                          </span>
                        </div>
                        <span className="text-center font-black text-white">
                          {row.seriesWins}–{row.seriesLosses}
                        </span>
                        <span className="text-center font-bold text-[#c7c5b8]">
                          {row.wins}–{row.losses}
                        </span>
                        <span className="text-center font-bold text-[#c7c5b8]">
                          {Math.round(row.winRate)}%
                        </span>
                        <span
                          className={`text-right font-black ${
                            row.seriesStreak > 0
                              ? "text-[#7cd438]"
                              : row.seriesStreak < 0
                              ? "text-[#ff857a]"
                              : "text-[#8e9286]"
                          }`}
                        >
                          {row.seriesStreak > 0
                            ? `W${row.seriesStreak}`
                            : row.seriesStreak < 0
                            ? `L${Math.abs(row.seriesStreak)}`
                            : "—"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
