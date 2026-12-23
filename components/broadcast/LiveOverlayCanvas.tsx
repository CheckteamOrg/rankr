"use client";

import React, { useEffect, useRef, useState } from "react";
import { Ban, Flame, KeyRound, Shuffle, Trophy } from "lucide-react";
import { OffroleBadge } from "@/components/stats/OffroleBadge";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import {
  RANKR_BACKDROP_GRADIENT,
  OverlayBar,
  SubbedOutStamp,
  fmtGd15,
  fmtPct,
} from "@/components/broadcast/scenes/OverlayPrimitives";
import { StandingsBracketScene } from "@/components/broadcast/scenes/StandingsBracketScene";
import {
  getChampionCenteredSplashUrl,
  getChampionIconUrl,
} from "@/utils/riotApi";
import { getRoleMeta } from "@/utils/roles";
import { deriveLeaguePrefix } from "@/utils/formatters";
import { resolveActiveKeyAlerts } from "@/utils/matchupAnalysis";
import { getThemeGradients } from "@/utils/themes";
import {
  ALERT_TAG_STYLE,
  STAT_NOTABLE_DELTA,
  TEAM_PROFILE_MIN_DELTA,
  formatSoloRank,
  getMutedRoleStatColor,
  getRoleRankRgb,
  groupContestedByPairing,
  renderStatIcons,
} from "@/utils/matchupUi";
import type { BroadcastChannel, BroadcastScene } from "@/types/database";
import type { BroadcastOverlayPayload } from "@/utils/broadcastPayloadServer";

export { RANKR_BACKDROP_GRADIENT };

interface LiveOverlayCanvasProps {
  channel: Pick<
    BroadcastChannel,
    | "active_scene"
    | "scene_config"
    | "round_label"
    | "best_of"
    | "team_a_id"
    | "team_b_id"
  >;
  payload: BroadcastOverlayPayload | null;
  disableInnerBackdrop?: boolean;
}

const EXIT_ANIMATION_MS = 270;

export function LiveOverlayCanvas({
  channel,
  payload,
  disableInnerBackdrop = false,
}: LiveOverlayCanvasProps) {
  const incomingScene: BroadcastScene = channel.active_scene ?? "hidden";
  const incomingLaneFocus = channel.scene_config?.laneFocus ?? "all";
  const incomingStandingsView =
    channel.scene_config?.standingsView ?? "table";
  const incomingStatsStage = channel.scene_config?.statsStage;
  const isRankrBackdrop =
    !disableInnerBackdrop && channel.scene_config?.backdrop === "rankr";
  const subbedOutSet = new Set(channel.scene_config?.subbedOut ?? []);
  const isSubbedOut = (playerKey?: string | null) =>
    Boolean(playerKey && subbedOutSet.has(playerKey));

  const [renderedScene, setRenderedScene] = useState<BroadcastScene>(
    incomingScene !== "hidden" && payload ? incomingScene : "hidden"
  );
  const [renderedLaneFocus, setRenderedLaneFocus] =
    useState<string>(incomingLaneFocus);
  const [renderedStandingsView, setRenderedStandingsView] = useState<string>(
    incomingStandingsView
  );
  const [renderedStatsStage, setRenderedStatsStage] = useState<
    "regular" | "playoffs" | undefined
  >(incomingStatsStage);
  const [isExiting, setIsExiting] = useState(false);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (exitTimerRef.current) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }

    if (incomingScene !== "hidden" && payload) {
      setIsExiting(false);
      setRenderedScene(incomingScene);
      setRenderedLaneFocus(incomingLaneFocus);
      setRenderedStandingsView(incomingStandingsView);
      setRenderedStatsStage(incomingStatsStage);
      return;
    }

    if (renderedScene !== "hidden") {
      setIsExiting(true);
      exitTimerRef.current = setTimeout(() => {
        setRenderedScene("hidden");
        setIsExiting(false);
        exitTimerRef.current = null;
      }, EXIT_ANIMATION_MS);
    }

    return () => {
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, [
    incomingScene,
    incomingLaneFocus,
    incomingStandingsView,
    incomingStatsStage,
    payload,
    renderedScene,
  ]);

  if (renderedScene === "hidden" || !payload) {
    return <div className="w-[1920px] h-[1080px] bg-transparent" />;
  }

  const scene = renderedScene;
  const laneFocus = renderedLaneFocus;
  const standingsView = renderedStandingsView;
  const {
    theme,
    ddVersion,
    leagueName,
    leagueLogoUrl,
    seasonName,
    divisionName,
    divisionLogoUrl,
    matchup: defaultMatchup,
    matchupRegular,
    matchupPlayoffs,
  } = payload;
  const activeStatsStage: "regular" | "playoffs" =
    renderedStatsStage ?? (defaultMatchup?.statsStage ?? "regular");
  const matchup =
    activeStatsStage === "playoffs" && matchupPlayoffs
      ? matchupPlayoffs
      : activeStatsStage === "regular" && matchupRegular
      ? matchupRegular
      : defaultMatchup;
  const showStatsStageIndicator =
    Boolean(matchupPlayoffs) && (scene === "overview" || scene === "lanes");
  const gradients = getThemeGradients(theme);
  const leaguePrefix = deriveLeaguePrefix(leagueName);
  const roundLabel = channel.round_label || matchup?.roundLabel || null;
  const bestOf = channel.best_of || matchup?.bestOf || null;

  const seasonDivisionLine = [
    `${leaguePrefix} ${seasonName}`.trim(),
    divisionName || null,
  ]
    .filter(Boolean)
    .join(" • ");
  const roundBoLine = [
    roundLabel,
    bestOf ? `Bo${bestOf}` : null,
    showStatsStageIndicator
      ? matchup?.statsStage === "playoffs"
        ? "PLAYOFF STATS"
        : "SEASON STATS"
      : null,
  ]
    .filter(Boolean)
    .join(" • ");

  const heroBannerGradient =
    "linear-gradient(90deg, rgba(29, 78, 216, 0.52) 0%, rgba(18, 30, 54, 0.92) 32%, rgba(20, 22, 24, 0.96) 50%, rgba(56, 20, 24, 0.92) 68%, rgba(185, 28, 28, 0.52) 100%)";

  const titlebarHeading =
    scene === "overview"
      ? "TALE OF THE TAPE"
      : scene === "lanes"
      ? laneFocus === "all"
        ? "POSITIONAL MATCHUPS"
        : "POSITIONAL SPOTLIGHT"
      : scene === "draft"
      ? "DRAFT INTEL"
      : standingsView === "bracket"
      ? "PLAYOFF BRACKET"
      : payload.divisionName
      ? "DIVISION STANDINGS"
      : "STANDINGS";

  return (
    <div
      style={
        isRankrBackdrop
          ? {
              backgroundColor: "#0e1311",
              backgroundImage: RANKR_BACKDROP_GRADIENT,
            }
          : undefined
      }
      className={`w-[1920px] h-[1080px] ${
        isRankrBackdrop ? "" : "bg-transparent"
      } ${
        isExiting && isRankrBackdrop
          ? "broadcast-scene-exit pointer-events-none"
          : ""
      } p-[44px] flex items-center justify-center select-none ${
        disableInnerBackdrop ? "overflow-visible" : "overflow-hidden"
      }`}
    >
      <div
        key={`${scene}-${laneFocus}-${standingsView}`}
        className={`${
          isExiting && !isRankrBackdrop
            ? "broadcast-scene-exit pointer-events-none"
            : !isExiting
            ? "broadcast-scene-enter"
            : ""
        } w-full h-full rounded-2xl border-[5px] border-[#c89b3c] bg-[#121615]/95 shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col`}
      >
        {/* Top Broadcast Titlebar (3-column centered layout + top-right Rankr branding) */}
        <div
          style={{ backgroundImage: gradients.titlebarGradient }}
          className="px-9 py-3.5 border-b-[3px] border-[#c89b3c] grid grid-cols-[1fr_auto_1fr] items-center gap-6 shrink-0"
        >
          {/* Left: League & Division Logos */}
          <div className="flex items-center gap-4 min-w-0">
            {leagueLogoUrl && (
              <img
                src={leagueLogoUrl}
                alt={leagueName}
                className="h-12 w-auto object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)] shrink-0"
              />
            )}
            {divisionLogoUrl && (
              <img
                src={divisionLogoUrl}
                alt={divisionName || "Division"}
                className="h-12 w-auto object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)] shrink-0"
              />
            )}
          </div>

          {/* Center: Season/Division -> Round/Bo# -> Scene Title */}
          <div className="text-center">
            <div className="text-[14px] font-extrabold uppercase tracking-[0.16em] text-[#f0c020] leading-tight">
              {seasonDivisionLine}
            </div>
            {roundBoLine && (
              <div className="text-[13px] font-bold uppercase tracking-[0.16em] text-[#d6d3c4] mt-0.5 leading-tight">
                {roundBoLine}
              </div>
            )}
            <div className="wow-heading text-[34px] font-black text-white leading-none tracking-wide mt-1">
              {titlebarHeading}
            </div>
          </div>

          {/* Right: Rankr Logo + Wordmark + leaguerankr.com */}
          <div className="flex flex-col items-end justify-center shrink-0">
            <div className="flex items-center gap-2.5">
              <img
                src="/images/brand/rankr-icon.png"
                alt="Rankr"
                className="w-10 h-10 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]"
              />
              <span className="wow-heading text-[32px] font-bold text-[#f0c020] tracking-wide leading-none">
                Rankr
              </span>
            </div>
            <span className="text-[12px] font-extrabold uppercase tracking-[0.22em] text-[#e8e5d8]/85 mt-0.5">
              LEAGUERANKR.COM
            </span>
          </div>
        </div>

        {/* Scene Body */}
        <div className="flex-1 p-5 overflow-hidden flex flex-col gap-4">
          {/* SCENE 1: OVERVIEW (TALE OF THE TAPE) */}
          {scene === "overview" && matchup && (
            <>
              {/* Hero Versus Banner */}
              <div
                style={{ backgroundImage: heroBannerGradient }}
                className="px-8 py-3.5 rounded-xl border-2 border-white/20 shrink-0"
              >
                <div className="max-w-[1320px] w-full mx-auto grid grid-cols-[1fr_auto_1fr] items-center gap-6">
                  <div className="flex items-center gap-5 min-w-0">
                  {matchup.teamA.logoUrl && (
                    <img
                      src={matchup.teamA.logoUrl}
                      alt={matchup.teamA.teamName}
                      className="w-20 h-20 object-contain drop-shadow shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <span className="inline-flex items-center px-2 py-0.5 mb-1 rounded bg-[#3b82f6]/20 border border-[#3b82f6]/50 text-[12px] font-extrabold uppercase tracking-wider text-[#93c5fd]">
                      {bestOf && bestOf > 1 ? "G1 Blue" : "Blue Side"}
                    </span>
                    <div className="wow-heading text-[40px] font-black text-white leading-none truncate">
                      {matchup.teamA.teamName}
                    </div>
                    <div className="text-[19px] font-bold text-[#e8e5d8] mt-1 tabular-nums flex items-center gap-3">
                      {matchup.teamA.seed != null && (
                        <span className="text-[#f0c020] font-black">
                          #{matchup.teamA.seed} Seed
                        </span>
                      )}
                      <span>
                        {matchup.teamA.seriesWins}–{matchup.teamA.seriesLosses}{" "}
                        Record
                      </span>
                      {matchup.teamA.seriesStreak >= 2 && (
                        <span className="inline-flex items-center gap-1 font-black text-[#fb923c]">
                          <Flame className="w-5 h-5 text-[#fb923c] fill-[#fb923c]/25 shrink-0" />
                          <span>{matchup.teamA.seriesStreak}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Center VS + Enlarged H2H Pill with Leading Team Logo */}
                <div className="text-center px-6">
                  <div className="text-[34px] font-black text-[#f0c020] tracking-widest leading-none">
                    VS
                  </div>
                  {matchup.h2h.series.length > 0 && (() => {
                    const aWins = matchup.h2h.teamAWins;
                    const bWins = matchup.h2h.teamBWins;
                    const leaderLogo =
                      aWins > bWins
                        ? matchup.teamA.logoUrl
                        : bWins > aWins
                        ? matchup.teamB.logoUrl
                        : null;
                    const scoreStr =
                      aWins !== bWins
                        ? `${Math.max(aWins, bWins)}–${Math.min(aWins, bWins)}`
                        : `${aWins}–${bWins}`;
                    return (
                      <div className="mt-2 inline-flex items-center gap-2 px-5 py-1.5 rounded-full bg-black/60 border-2 border-[#f0c020]/70 text-[20px] font-black text-[#f0c020] tabular-nums">
                        <span>H2H:</span>
                        {leaderLogo && (
                          <img
                            src={leaderLogo}
                            alt=""
                            className="w-6 h-6 object-contain shrink-0"
                          />
                        )}
                        <span>{scoreStr}</span>
                      </div>
                    );
                  })()}
                </div>

                <div className="flex items-center justify-end gap-5 text-right min-w-0">
                  <div className="min-w-0">
                    <div className="flex justify-end mb-1">
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#ef4444]/20 border border-[#ef4444]/50 text-[12px] font-extrabold uppercase tracking-wider text-[#fca5a5]">
                        {bestOf && bestOf > 1 ? "G1 Red" : "Red Side"}
                      </span>
                    </div>
                    <div className="wow-heading text-[40px] font-black text-white leading-none truncate">
                      {matchup.teamB.teamName}
                    </div>
                    <div className="text-[19px] font-bold text-[#e8e5d8] mt-1 tabular-nums flex items-center justify-end gap-3">
                      {matchup.teamB.seriesStreak >= 2 && (
                        <span className="inline-flex items-center gap-1 font-black text-[#fb923c]">
                          <Flame className="w-5 h-5 text-[#fb923c] fill-[#fb923c]/25 shrink-0" />
                          <span>{matchup.teamB.seriesStreak}</span>
                        </span>
                      )}
                      <span>
                        {matchup.teamB.seriesWins}–{matchup.teamB.seriesLosses}{" "}
                        Record
                      </span>
                      {matchup.teamB.seed != null && (
                        <span className="text-[#f0c020] font-black">
                          #{matchup.teamB.seed} Seed
                        </span>
                      )}
                    </div>
                  </div>
                  {matchup.teamB.logoUrl && (
                    <img
                      src={matchup.teamB.logoUrl}
                      alt={matchup.teamB.teamName}
                      className="w-20 h-20 object-contain drop-shadow shrink-0"
                    />
                  )}
                </div>
                </div>
              </div>

              {/* Upper 2-Column Section: Tight Team Profiles + Major Key Alerts */}
              <div className="grid grid-cols-[1.42fr_1fr] gap-5 items-stretch shrink-0">
                {/* Left: Team Profiles (tight to header + Prior Meetings directly underneath) */}
                <div className="rounded-xl bg-black/45 border-2 border-white/20 p-5 space-y-3.5">
                  <div className="text-[16px] font-black uppercase tracking-widest text-[#f0c020] border-b-2 border-white/15 pb-2">
                    Team Profiles
                  </div>
                  <div className="grid grid-cols-2 gap-x-9 gap-y-3.5">
                    <OverlayBar
                      label="Assigned Side Win %"
                      minDelta={TEAM_PROFILE_MIN_DELTA.assignedSide}
                      leftDisplay={fmtPct(
                        matchup.teamA.blueGames > 0
                          ? (matchup.teamA.blueWins / matchup.teamA.blueGames) *
                              100
                          : null
                      )}
                      rightDisplay={fmtPct(
                        matchup.teamB.redGames > 0
                          ? (matchup.teamB.redWins / matchup.teamB.redGames) *
                              100
                          : null
                      )}
                      leftVal={
                        matchup.teamA.blueGames > 0
                          ? (matchup.teamA.blueWins / matchup.teamA.blueGames) *
                            100
                          : null
                      }
                      rightVal={
                        matchup.teamB.redGames > 0
                          ? (matchup.teamB.redWins / matchup.teamB.redGames) *
                            100
                          : null
                      }
                    />
                    <OverlayBar
                      label="Avg Team GD@15"
                      minDelta={TEAM_PROFILE_MIN_DELTA.gd15}
                      leftDisplay={fmtGd15(matchup.teamA.avgTeamGd15)}
                      rightDisplay={fmtGd15(matchup.teamB.avgTeamGd15)}
                      leftVal={matchup.teamA.avgTeamGd15}
                      rightVal={matchup.teamB.avgTeamGd15}
                    />
                    <OverlayBar
                      label="First Blood %"
                      minDelta={TEAM_PROFILE_MIN_DELTA.firstBlood}
                      leftDisplay={fmtPct(matchup.teamA.firstBloodPct)}
                      rightDisplay={fmtPct(matchup.teamB.firstBloodPct)}
                      leftVal={matchup.teamA.firstBloodPct}
                      rightVal={matchup.teamB.firstBloodPct}
                    />
                    <OverlayBar
                      label="Team Vision / Min"
                      minDelta={TEAM_PROFILE_MIN_DELTA.vision}
                      leftDisplay={
                        matchup.teamA.teamVisionPerMin !== null
                          ? matchup.teamA.teamVisionPerMin.toFixed(2)
                          : "—"
                      }
                      rightDisplay={
                        matchup.teamB.teamVisionPerMin !== null
                          ? matchup.teamB.teamVisionPerMin.toFixed(2)
                          : "—"
                      }
                      leftVal={matchup.teamA.teamVisionPerMin}
                      rightVal={matchup.teamB.teamVisionPerMin}
                    />
                    <OverlayBar
                      label="Comeback Rate"
                      minDelta={TEAM_PROFILE_MIN_DELTA.comeback}
                      leftDisplay={fmtPct(matchup.teamA.comebackRatePct)}
                      rightDisplay={fmtPct(matchup.teamB.comebackRatePct)}
                      leftVal={matchup.teamA.comebackRatePct}
                      rightVal={matchup.teamB.comebackRatePct}
                    />
                    <OverlayBar
                      label="Conversion Rate"
                      minDelta={TEAM_PROFILE_MIN_DELTA.conversion}
                      leftDisplay={fmtPct(matchup.teamA.conversionRatePct)}
                      rightDisplay={fmtPct(matchup.teamB.conversionRatePct)}
                      leftVal={matchup.teamA.conversionRatePct}
                      rightVal={matchup.teamB.conversionRatePct}
                    />
                    <OverlayBar
                      label="Avg Kills / Win"
                      neutral
                      leftDisplay={
                        matchup.teamA.avgKillsPerWin !== null
                          ? matchup.teamA.avgKillsPerWin.toFixed(1)
                          : "—"
                      }
                      rightDisplay={
                        matchup.teamB.avgKillsPerWin !== null
                          ? matchup.teamB.avgKillsPerWin.toFixed(1)
                          : "—"
                      }
                      leftVal={matchup.teamA.avgKillsPerWin}
                      rightVal={matchup.teamB.avgKillsPerWin}
                    />
                    <OverlayBar
                      label="Avg Dragons / Win"
                      neutral
                      leftDisplay={
                        matchup.teamA.avgDragonsPerWin !== null
                          ? matchup.teamA.avgDragonsPerWin.toFixed(1)
                          : "—"
                      }
                      rightDisplay={
                        matchup.teamB.avgDragonsPerWin !== null
                          ? matchup.teamB.avgDragonsPerWin.toFixed(1)
                          : "—"
                      }
                      leftVal={matchup.teamA.avgDragonsPerWin}
                      rightVal={matchup.teamB.avgDragonsPerWin}
                    />
                  </div>

                  {matchup.h2h.series.length > 0 && (
                    <div className="pt-2.5 border-t border-white/15 flex flex-wrap items-center gap-2.5">
                      <span className="text-[13px] font-black uppercase tracking-wider text-[#a6a89e]">
                        Prior Meetings:
                      </span>
                      {matchup.h2h.series.map((s) => (
                        <div
                          key={s.seriesKey}
                          className="inline-flex items-center gap-2 px-3 py-1 rounded bg-black/55 border border-white/20 text-[15px] font-bold text-[#f0ede0]"
                        >
                          <span>{s.roundLabel}:</span>
                          {s.winnerLogoUrl && (
                            <img
                              src={s.winnerLogoUrl}
                              alt={s.winnerTeamName ?? "Winner"}
                              className="w-5 h-5 object-contain shrink-0"
                            />
                          )}
                          <span className="tabular-nums">{s.scoreLabel}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right: Major Key Alerts */}
                <div className="rounded-xl bg-black/45 border-2 border-white/20 p-5 space-y-3">
                  <div className="flex items-center gap-2 text-[16px] font-black uppercase tracking-widest text-[#f0c020] border-b-2 border-white/15 pb-2">
                    <KeyRound className="w-5 h-5" />
                    <span>Major Key Alerts</span>
                  </div>
                  {(() => {
                    const activeKeyAlerts = resolveActiveKeyAlerts(
                      matchup,
                      channel.scene_config?.subbedOut ?? []
                    );
                    return activeKeyAlerts.length === 0 ? (
                      <div className="text-[17px] text-[#a6a89e]">
                        No prior league games recorded yet.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {activeKeyAlerts.map((a, idx) => {
                          const badgeCls =
                            ALERT_TAG_STYLE[a.tag] ??
                            "bg-[#2a2210] border-[#c89b3c]/50 text-[#f0c020]";
                          return (
                            <div
                              key={idx}
                              className="px-3.5 py-2.5 rounded-lg bg-[#19201d] border border-white/15 text-[18px] leading-snug text-[#f0ede0]"
                            >
                              <span
                                className={`inline-block mr-2 px-2 py-0.5 rounded border text-[12px] font-black uppercase align-middle ${badgeCls}`}
                              >
                                {a.tag}
                              </span>
                              <span>{a.text}</span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Lower Half: 10-Player All-Pro Style Lineup Cards (separated by team) */}
              <div className="flex-1 grid grid-cols-2 gap-5 min-h-0">
                {(
                  [
                    {
                      side: "blue" as const,
                      team: matchup.teamA,
                      borderCls: "border-[#3b82f6]/55",
                      headerColor: "text-[#93c5fd]",
                    },
                    {
                      side: "red" as const,
                      team: matchup.teamB,
                      borderCls: "border-[#ef4444]/55",
                      headerColor: "text-[#fca5a5]",
                    },
                  ] as const
                ).map(({ side, team, borderCls, headerColor }) => (
                  <div
                    key={side}
                    className={`rounded-xl bg-black/45 border-2 ${borderCls} p-3.5 flex flex-col gap-2.5 min-h-0`}
                  >
                    <div className="flex items-center gap-2.5 px-1 shrink-0">
                      {team.logoUrl && (
                        <img
                          src={team.logoUrl}
                          alt={team.teamName}
                          className="w-6 h-6 object-contain shrink-0"
                        />
                      )}
                      <span
                        className={`text-[15px] font-black uppercase tracking-widest ${headerColor}`}
                      >
                        {team.teamName} Roster
                      </span>
                    </div>
                    <div className="flex-1 grid grid-cols-5 gap-2.5 min-h-0">
                      {matchup.lanes.map((lane) => {
                        const p =
                          side === "blue" ? lane.playerA : lane.playerB;
                        const meta = getRoleMeta(lane.role);
                        const splashChamp =
                          p?.signatureChampion ?? p?.topChampions[0]?.name;
                        const splash = splashChamp
                          ? getChampionCenteredSplashUrl(splashChamp)
                          : null;
                        const rkCol =
                          p?.roleRank != null
                            ? `rgb(${getRoleRankRgb(p.roleRank, Math.max(p.roleTotal, 1)).join(", ")})`
                            : "#c7c5b8";
                        const subbed = isSubbedOut(p?.playerKey);
                        return (
                          <div
                            key={`${side}-${lane.role}`}
                            className={`relative rounded-xl border-2 overflow-hidden bg-[#151a18] flex flex-col justify-between p-2.5 min-w-0 ${
                              subbed ? "border-white/15" : "border-white/20"
                            }`}
                          >
                            {splash && (
                              <img
                                src={splash}
                                alt={p?.topChampions[0]?.name ?? ""}
                                className={`absolute inset-0 w-full h-full object-cover object-top ${
                                  subbed
                                    ? "grayscale opacity-35"
                                    : "opacity-65"
                                }`}
                              />
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-[#090d0c]/95 via-[#090d0c]/45 to-[#090d0c]/30" />

                            {/* Top: Prominent Role Icon + Name */}
                            <div
                              className={`relative z-10 inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-black/70 border border-white/20 self-start ${
                                subbed ? "grayscale opacity-45" : ""
                              }`}
                            >
                              <img
                                src={meta.icon}
                                alt={meta.label}
                                className="w-5 h-5 object-contain shrink-0"
                              />
                              <span className="text-[12px] font-black uppercase tracking-wider text-[#f0c020]">
                                {meta.label}
                              </span>
                            </div>

                            {/* Bottom: Most Prominent Player Name + Role Rank / Rating */}
                            <div
                              className={`relative z-10 min-w-0 space-y-1 ${
                                subbed ? "grayscale opacity-45" : ""
                              }`}
                            >
                              <div className="text-[19px] font-black text-white leading-[1.12] break-words drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                                {p?.displayName ?? "—"}
                              </div>
                              <div className="flex items-center justify-between text-[14px] font-extrabold tabular-nums">
                                <span style={{ color: rkCol }}>
                                  {p?.roleRank != null ? `#${p.roleRank}` : "—"}
                                </span>
                                <span
                                  style={{
                                    color: p && p.games > 0 ? rkCol : "#c7c5b8",
                                  }}
                                >
                                  {p && p.games > 0
                                    ? p.leagueRating.toFixed(1)
                                    : "—"}
                                </span>
                              </div>
                            </div>

                            {subbed && <SubbedOutStamp size="sm" />}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* SCENE 2A: POSITIONAL MATCHUPS (ALL 5 LANES) */}
          {scene === "lanes" && matchup && laneFocus === "all" && (
            <div className="flex-1 flex flex-col gap-2.5 min-h-0">
              {/* Team & Side Header Bar */}
              <div
                style={{
                  backgroundImage:
                    "linear-gradient(90deg, rgba(16, 20, 22, 0.92) 0%, rgba(16, 20, 22, 0.92) 9%, rgba(29, 78, 216, 0.48) 15%, rgba(18, 30, 54, 0.88) 42%, rgba(20, 22, 24, 0.95) 54%, rgba(56, 20, 24, 0.88) 68%, rgba(185, 28, 28, 0.48) 100%)",
                }}
                className="px-6 py-2.5 rounded-xl border-2 border-white/20 grid grid-cols-[148px_1fr_500px_1fr] items-center gap-6 shrink-0"
              >
                <div className="border-r-2 border-white/15 pr-4 text-center text-[13px] font-black uppercase tracking-[0.2em] text-[#a6a89e]">
                  Role
                </div>

                <div className="flex items-center gap-3.5 min-w-0 px-2">
                  {matchup.teamA.logoUrl && (
                    <img
                      src={matchup.teamA.logoUrl}
                      alt={matchup.teamA.teamName}
                      className="w-12 h-12 object-contain drop-shadow shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex items-center gap-3">
                    <span className="wow-heading text-[30px] font-black text-white leading-none truncate">
                      {matchup.teamA.teamName}
                    </span>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded bg-[#3b82f6]/25 border border-[#3b82f6]/60 text-[12px] font-extrabold uppercase tracking-wider text-[#93c5fd] shrink-0">
                      {bestOf && bestOf > 1 ? "G1 Blue" : "Blue Side"}
                    </span>
                  </div>
                </div>

                <div className="text-center text-[24px] font-black text-[#f0c020] tracking-[0.22em] leading-none">
                  VS
                </div>

                <div className="flex items-center justify-end gap-3.5 min-w-0 px-2">
                  <div className="min-w-0 flex items-center justify-end gap-3">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded bg-[#ef4444]/25 border border-[#ef4444]/60 text-[12px] font-extrabold uppercase tracking-wider text-[#fca5a5] shrink-0">
                      {bestOf && bestOf > 1 ? "G1 Red" : "Red Side"}
                    </span>
                    <span className="wow-heading text-[30px] font-black text-white leading-none truncate text-right">
                      {matchup.teamB.teamName}
                    </span>
                  </div>
                  {matchup.teamB.logoUrl && (
                    <img
                      src={matchup.teamB.logoUrl}
                      alt={matchup.teamB.teamName}
                      className="w-12 h-12 object-contain drop-shadow shrink-0"
                    />
                  )}
                </div>
              </div>

              <div className="flex-1 flex flex-col justify-between gap-2.5 min-h-0">
                {matchup.lanes.map((lane) => {
                const meta = getRoleMeta(lane.role);
                const pA = lane.playerA;
                const pB = lane.playerB;
                const soloA = formatSoloRank(
                  pA?.soloTier ?? null,
                  pA?.soloRank ?? null,
                  pA?.soloLp ?? null
                );
                const soloB = formatSoloRank(
                  pB?.soloTier ?? null,
                  pB?.soloRank ?? null,
                  pB?.soloLp ?? null
                );
                const rankColorA =
                  pA?.roleRank != null
                    ? `rgb(${getRoleRankRgb(pA.roleRank, Math.max(pA.roleTotal, 1)).join(", ")})`
                    : "#c7c5b8";
                const rankColorB =
                  pB?.roleRank != null
                    ? `rgb(${getRoleRankRgb(pB.roleRank, Math.max(pB.roleTotal, 1)).join(", ")})`
                    : "#c7c5b8";

                const subA = isSubbedOut(pA?.playerKey);
                const subB = isSubbedOut(pB?.playerKey);
                const hasBothRatings = Boolean(
                  pA && pB && pA.games > 0 && pB.games > 0
                );
                const ratingDiff = hasBothRatings
                  ? pA!.leagueRating - pB!.leagueRating
                  : 0;
                const hasBothRanks =
                  pA?.roleRank != null && pB?.roleRank != null;
                const rankDiff = hasBothRanks
                  ? pB!.roleRank! - pA!.roleRank!
                  : 0;
                const hasMajorDisparity =
                  !subA &&
                  !subB &&
                  ((hasBothRatings && Math.abs(ratingDiff) >= 12) ||
                    (hasBothRanks && Math.abs(rankDiff) >= 4));
                const disparityWinner: "A" | "B" | null = hasMajorDisparity
                  ? ratingDiff > 0 || (ratingDiff === 0 && rankDiff > 0)
                    ? "A"
                    : ratingDiff < 0 || (ratingDiff === 0 && rankDiff < 0)
                    ? "B"
                    : null
                  : null;
                const disparityStyle =
                  disparityWinner === "A"
                    ? {
                        backgroundImage:
                          "linear-gradient(90deg, rgba(20, 83, 45, 0.78) 0%, rgba(16, 62, 36, 0.44) 38%, rgba(8, 12, 10, 0.76) 72%, rgba(0, 0, 0, 0.56) 100%)",
                      }
                    : disparityWinner === "B"
                    ? {
                        backgroundImage:
                          "linear-gradient(270deg, rgba(20, 83, 45, 0.78) 0%, rgba(16, 62, 36, 0.44) 38%, rgba(8, 12, 10, 0.76) 72%, rgba(0, 0, 0, 0.56) 100%)",
                      }
                    : undefined;

                return (
                  <div
                    key={lane.role}
                    style={disparityStyle}
                    className={`flex-1 px-6 py-2.5 rounded-xl border-2 grid grid-cols-[148px_1fr_500px_1fr] items-center gap-6 ${
                      disparityWinner !== null
                        ? "border-[#22c55e]/40"
                        : "bg-black/45 border-white/20"
                    }`}
                  >
                    <div className="flex flex-col items-center justify-center gap-1.5 border-r-2 border-white/15 pr-4">
                      <img
                        src={meta.icon}
                        alt={meta.label}
                        className="w-11 h-11 object-contain shrink-0"
                      />
                      <span className="text-[18px] font-black uppercase tracking-wider text-[#f0c020]">
                        {meta.label}
                      </span>
                    </div>

                    <div className="relative overflow-hidden rounded-lg px-2 py-1 min-w-0">
                      <div
                        className={`flex items-center justify-between gap-4 min-w-0 ${
                          subA ? "grayscale opacity-45" : ""
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="text-[26px] font-black text-white leading-[1.08] break-words">
                            {pA?.displayName ?? "—"}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`text-[15px] font-bold ${soloA.className}`}>
                              {soloA.label}
                            </span>
                            <OffroleBadge status={pA?.offroleStatus} compact />
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          {pA?.topChampions.slice(0, 3).map((c) => (
                            <img
                              key={c.name}
                              src={getChampionIconUrl(c.name, ddVersion)}
                              alt={c.name}
                              className="w-14 h-14 rounded-md border-2 border-white/25 object-cover"
                            />
                          ))}
                        </div>
                      </div>
                      {subA && <SubbedOutStamp size="md" />}
                    </div>

                    <div className="border-x-2 border-white/15 px-5 py-1">
                      <div className="grid grid-cols-2 gap-3.5">
                        <div className="rounded-xl bg-white/[0.04] border-2 border-white/15 px-3.5 py-2.5 text-center space-y-1.5">
                          <div className="inline-flex items-center gap-1.5 text-[13px] font-bold uppercase tracking-wider text-[#a6a89e]">
                            <Trophy className="w-4 h-4 text-[#f0c020]" />
                            <span>Role Rank</span>
                          </div>
                          <div className="flex items-center justify-between px-2 text-[30px] font-black tabular-nums leading-none">
                            <span
                              style={{ color: rankColorA }}
                              className={subA ? "opacity-40 grayscale" : ""}
                            >
                              {pA?.roleRank != null ? `#${pA.roleRank}` : "—"}
                            </span>
                            <span className="text-[14px] text-[#6e7268]">vs</span>
                            <span
                              style={{ color: rankColorB }}
                              className={subB ? "opacity-40 grayscale" : ""}
                            >
                              {pB?.roleRank != null ? `#${pB.roleRank}` : "—"}
                            </span>
                          </div>
                        </div>
                        <div className="rounded-xl bg-white/[0.04] border-2 border-white/15 px-3.5 py-2.5 text-center space-y-1.5">
                          <div className="inline-flex items-center gap-1.5 text-[13px] font-bold uppercase tracking-wider text-[#a6a89e]">
                            <RankrLogoIcon className="w-4 h-3.5 text-[#f0c020]" />
                            <span>Rankr Rating</span>
                          </div>
                          <div className="flex items-center justify-between px-1.5 text-[30px] font-black tabular-nums leading-none">
                            <span
                              style={{
                                color: pA && pA.games > 0 ? rankColorA : "#c7c5b8",
                              }}
                              className={subA ? "opacity-40 grayscale" : ""}
                            >
                              {pA && pA.games > 0 ? pA.leagueRating.toFixed(1) : "—"}
                            </span>
                            <span className="text-[14px] text-[#6e7268]">vs</span>
                            <span
                              style={{
                                color: pB && pB.games > 0 ? rankColorB : "#c7c5b8",
                              }}
                              className={subB ? "opacity-40 grayscale" : ""}
                            >
                              {pB && pB.games > 0 ? pB.leagueRating.toFixed(1) : "—"}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="relative overflow-hidden rounded-lg px-2 py-1 min-w-0">
                      <div
                        className={`flex items-center justify-between gap-4 min-w-0 ${
                          subB ? "grayscale opacity-45" : ""
                        }`}
                      >
                        <div className="flex items-center gap-2.5 shrink-0">
                          {pB?.topChampions.slice(0, 3).map((c) => (
                            <img
                              key={c.name}
                              src={getChampionIconUrl(c.name, ddVersion)}
                              alt={c.name}
                              className="w-14 h-14 rounded-md border-2 border-white/25 object-cover"
                            />
                          ))}
                        </div>
                        <div className="min-w-0 text-right space-y-1 ml-auto">
                          <div className="text-[26px] font-black text-white leading-[1.08] break-words">
                            {pB?.displayName ?? "—"}
                          </div>
                          <div className="flex items-center justify-end gap-2">
                            <OffroleBadge status={pB?.offroleStatus} compact />
                            <span className={`text-[15px] font-bold ${soloB.className}`}>
                              {soloB.label}
                            </span>
                          </div>
                        </div>
                      </div>
                      {subB && <SubbedOutStamp size="md" />}
                    </div>
                  </div>
                );
              })}
              </div>
            </div>
          )}

          {/* SCENE 2B: POSITIONAL SPOTLIGHT */}
          {scene === "lanes" && matchup && laneFocus !== "all" && (() => {
            const lane = matchup.lanes.find((l) => l.role === laneFocus);
            if (!lane) return null;
            const meta = getRoleMeta(lane.role);
            const pA = lane.playerA;
            const pB = lane.playerB;
            const splashChampA =
              pA?.signatureChampion ?? pA?.topChampions[0]?.name;
            const splashChampB =
              pB?.signatureChampion ?? pB?.topChampions[0]?.name;
            const splashA = splashChampA
              ? getChampionCenteredSplashUrl(splashChampA)
              : null;
            const splashB = splashChampB
              ? getChampionCenteredSplashUrl(splashChampB)
              : null;
            const soloA = formatSoloRank(
              pA?.soloTier ?? null,
              pA?.soloRank ?? null,
              pA?.soloLp ?? null
            );
            const soloB = formatSoloRank(
              pB?.soloTier ?? null,
              pB?.soloRank ?? null,
              pB?.soloLp ?? null
            );
            const rankColorA =
              pA?.roleRank != null
                ? `rgb(${getRoleRankRgb(pA.roleRank, Math.max(pA.roleTotal, 1)).join(", ")})`
                : "#c7c5b8";
            const rankColorB =
              pB?.roleRank != null
                ? `rgb(${getRoleRankRgb(pB.roleRank, Math.max(pB.roleTotal, 1)).join(", ")})`
                : "#c7c5b8";
            const cols = pA?.roleStats.length ? pA.roleStats : pB?.roleStats ?? [];
            const subA = isSubbedOut(pA?.playerKey);
            const subB = isSubbedOut(pB?.playerKey);

            return (
              <div className="flex-1 grid grid-cols-[1fr_560px_1fr] gap-6 items-stretch min-h-0">
                {/* Player A Splash Card (Blue Side — brightened splash, no redundant game record) */}
                <div
                  className={`relative rounded-xl border-[3px] overflow-hidden bg-[#181d1b] flex flex-col justify-between p-7 ${
                    subA ? "border-white/25" : "border-[#3b82f6]/75"
                  }`}
                >
                  {splashA && (
                    <img
                      src={splashA}
                      alt={pA?.topChampions[0]?.name ?? ""}
                      className={`absolute inset-0 w-full h-full object-cover ${
                        subA ? "grayscale opacity-35" : "opacity-65"
                      }`}
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0b100e]/92 via-[#0b100e]/40 to-[#0b100e]/25" />

                  <div
                    className={`relative z-10 flex items-center gap-3 ${
                      subA ? "grayscale opacity-45" : ""
                    }`}
                  >
                    {matchup.teamA.logoUrl && (
                      <img
                        src={matchup.teamA.logoUrl}
                        alt={matchup.teamA.teamName}
                        className="w-12 h-12 object-contain drop-shadow"
                      />
                    )}
                    <div>
                      <span className="inline-flex px-2 py-0.5 rounded bg-[#3b82f6]/25 border border-[#3b82f6]/60 text-[12px] font-extrabold uppercase tracking-wider text-[#93c5fd]">
                        Blue Side
                      </span>
                      <div className="text-[22px] font-extrabold text-white leading-tight mt-0.5 drop-shadow">
                        {matchup.teamA.teamName}
                      </div>
                    </div>
                  </div>

                  <div
                    className={`relative z-10 space-y-2.5 ${
                      subA ? "grayscale opacity-45" : ""
                    }`}
                  >
                    <div className="wow-heading text-[56px] font-black text-white leading-[1.04] break-words drop-shadow">
                      {pA?.displayName ?? "—"}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={`text-[22px] font-bold ${soloA.className}`}>
                        {soloA.label}
                      </span>
                      <OffroleBadge status={pA?.offroleStatus} large />
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 pt-2">
                      {pA?.topChampions.slice(0, 3).map((c) => (
                        <div
                          key={c.name}
                          className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-black/75 border-2 border-white/20 text-[16px] font-bold text-[#f0ede0]"
                        >
                          <img
                            src={getChampionIconUrl(c.name, ddVersion)}
                            alt={c.name}
                            className="w-9 h-9 rounded object-cover"
                          />
                          <div>
                            <div className="leading-tight">{c.name}</div>
                            <div className="text-[12px] text-[#a6a89e] tabular-nums">
                              {c.wins}W–{c.games - c.wins}L
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {subA && <SubbedOutStamp size="lg" />}
                </div>

                {/* Center Comparison Card (upsized role header, rank/rating, and large stat bars) */}
                <div className="rounded-xl bg-black/55 border-2 border-white/20 p-7 flex flex-col justify-between gap-5">
                  <div className="flex items-center justify-center gap-3.5 border-b-2 border-white/15 pb-4">
                    <img
                      src={meta.icon}
                      alt={meta.label}
                      className="w-14 h-14 object-contain"
                    />
                    <span className="text-[28px] font-black uppercase tracking-widest text-[#f0c020]">
                      {meta.label}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-4 border-b-2 border-white/15 pb-5">
                    <div className="rounded-xl bg-white/[0.04] border-2 border-white/15 p-4 text-center space-y-2">
                      <div className="inline-flex items-center gap-1.5 text-[14px] font-bold uppercase tracking-wider text-[#a6a89e]">
                        <Trophy className="w-4 h-4 text-[#f0c020]" />
                        <span>Role Rank</span>
                      </div>
                      <div className="flex items-center justify-between px-3 text-[36px] font-black tabular-nums leading-none">
                        <span style={{ color: rankColorA }}>
                          {pA?.roleRank != null ? `#${pA.roleRank}` : "—"}
                        </span>
                        <span className="text-[16px] text-[#6e7268]">vs</span>
                        <span style={{ color: rankColorB }}>
                          {pB?.roleRank != null ? `#${pB.roleRank}` : "—"}
                        </span>
                      </div>
                    </div>
                    <div className="rounded-xl bg-white/[0.04] border-2 border-white/15 p-4 text-center space-y-2">
                      <div className="inline-flex items-center gap-1.5 text-[14px] font-bold uppercase tracking-wider text-[#a6a89e]">
                        <RankrLogoIcon className="w-5 h-4 text-[#f0c020]" />
                        <span>Rankr Rating</span>
                      </div>
                      <div className="flex items-center justify-between px-2 text-[36px] font-black tabular-nums leading-none">
                        <span
                          style={{
                            color: pA && pA.games > 0 ? rankColorA : "#c7c5b8",
                          }}
                        >
                          {pA && pA.games > 0 ? pA.leagueRating.toFixed(1) : "—"}
                        </span>
                        <span className="text-[16px] text-[#6e7268]">vs</span>
                        <span
                          style={{
                            color: pB && pB.games > 0 ? rankColorB : "#c7c5b8",
                          }}
                        >
                          {pB && pB.games > 0 ? pB.leagueRating.toFixed(1) : "—"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 flex flex-col justify-around gap-4">
                    {cols.map((col, idx) => {
                      const statA = pA?.roleStats[idx];
                      const statB = pB?.roleStats[idx];
                      return (
                        <OverlayBar
                          key={col.key}
                          large
                          label={col.label}
                          icon={renderStatIcons(col.key, "w-5 h-5")}
                          minDelta={STAT_NOTABLE_DELTA[col.key] ?? 0}
                          redOnLoss
                          leftMutedColor={getMutedRoleStatColor(
                            statA?.roleRank ?? null,
                            statA?.roleTotal ?? 0
                          )}
                          rightMutedColor={getMutedRoleStatColor(
                            statB?.roleRank ?? null,
                            statB?.roleTotal ?? 0
                          )}
                          leftDisplay={statA?.formatted ?? "—"}
                          rightDisplay={statB?.formatted ?? "—"}
                          leftVal={statA?.value ?? null}
                          rightVal={statB?.value ?? null}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Player B Splash Card (Red Side — brightened splash, no redundant game record) */}
                <div
                  className={`relative rounded-xl border-[3px] overflow-hidden bg-[#181d1b] flex flex-col justify-between p-7 text-right ${
                    subB ? "border-white/25" : "border-[#ef4444]/75"
                  }`}
                >
                  {splashB && (
                    <img
                      src={splashB}
                      alt={pB?.topChampions[0]?.name ?? ""}
                      className={`absolute inset-0 w-full h-full object-cover ${
                        subB ? "grayscale opacity-35" : "opacity-65"
                      }`}
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0b100e]/92 via-[#0b100e]/40 to-[#0b100e]/25" />

                  <div
                    className={`relative z-10 flex items-center justify-end gap-3 ${
                      subB ? "grayscale opacity-45" : ""
                    }`}
                  >
                    <div>
                      <span className="inline-flex px-2 py-0.5 rounded bg-[#ef4444]/25 border border-[#ef4444]/60 text-[12px] font-extrabold uppercase tracking-wider text-[#fca5a5]">
                        Red Side
                      </span>
                      <div className="text-[22px] font-extrabold text-white leading-tight mt-0.5 drop-shadow">
                        {matchup.teamB.teamName}
                      </div>
                    </div>
                    {matchup.teamB.logoUrl && (
                      <img
                        src={matchup.teamB.logoUrl}
                        alt={matchup.teamB.teamName}
                        className="w-12 h-12 object-contain drop-shadow"
                      />
                    )}
                  </div>

                  <div
                    className={`relative z-10 space-y-2.5 ${
                      subB ? "grayscale opacity-45" : ""
                    }`}
                  >
                    <div className="wow-heading text-[56px] font-black text-white leading-[1.04] break-words drop-shadow">
                      {pB?.displayName ?? "—"}
                    </div>
                    <div className="flex items-center justify-end gap-3">
                      <OffroleBadge status={pB?.offroleStatus} large />
                      <span className={`text-[22px] font-bold ${soloB.className}`}>
                        {soloB.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                      {pB?.topChampions.slice(0, 3).map((c) => (
                        <div
                          key={c.name}
                          className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-black/75 border-2 border-white/20 text-[16px] font-bold text-[#f0ede0] text-left"
                        >
                          <img
                            src={getChampionIconUrl(c.name, ddVersion)}
                            alt={c.name}
                            className="w-9 h-9 rounded object-cover"
                          />
                          <div>
                            <div className="leading-tight">{c.name}</div>
                            <div className="text-[12px] text-[#a6a89e] tabular-nums">
                              {c.wins}W–{c.games - c.wins}L
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {subB && <SubbedOutStamp size="lg" />}
                </div>
              </div>
            );
          })()}

          {/* SCENE 3: DRAFT INTEL */}
          {scene === "draft" && matchup && (() => {
            const contestedGroups = groupContestedByPairing(
              matchup.draftIntel.contestedChampions
            );
            const blueTintStyle = {
              backgroundImage:
                "linear-gradient(180deg, rgba(29, 78, 216, 0.22) 0%, rgba(12, 18, 28, 0.78) 100%)",
            };
            const redTintStyle = {
              backgroundImage:
                "linear-gradient(180deg, rgba(185, 28, 28, 0.22) 0%, rgba(28, 12, 16, 0.78) 100%)",
            };
            const renderBannedHalf = (
              side: "blue" | "red",
              team: typeof matchup.teamA,
              bans: typeof matchup.draftIntel.teamABannedAgainst
            ) => {
              const isBlue = side === "blue";
              return (
                <div
                  style={isBlue ? blueTintStyle : redTintStyle}
                  className={`flex-1 rounded-xl border-[3px] p-4 flex flex-col gap-3 min-h-0 overflow-hidden ${
                    isBlue ? "border-[#3b82f6]/75" : "border-[#ef4444]/75"
                  }`}
                >
                  <div
                    className={`flex items-center justify-between gap-2 border-b-2 pb-2 shrink-0 ${
                      isBlue ? "border-[#3b82f6]/30" : "border-[#ef4444]/30"
                    }`}
                  >
                    <div
                      className={`flex items-center gap-2 text-[19px] font-black uppercase min-w-0 ${
                        isBlue ? "text-[#93c5fd]" : "text-[#fca5a5]"
                      }`}
                    >
                      <Ban className="w-5 h-5 shrink-0" />
                      <span className="truncate">Banned vs {team.teamName}</span>
                    </div>
                    {team.logoUrl && (
                      <img
                        src={team.logoUrl}
                        alt={team.teamName}
                        className="w-7 h-7 object-contain shrink-0"
                      />
                    )}
                  </div>
                  {bans.length === 0 ? (
                    <div className="text-[16px] text-[#8e9286]">
                      No draft ban history yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5 overflow-hidden">
                      {bans.slice(0, 8).map((b) => (
                        <div
                          key={b.name}
                          className={`flex items-center justify-between gap-2 rounded-lg bg-black/50 border px-3 py-2 ${
                            isBlue
                              ? "border-[#3b82f6]/35"
                              : "border-[#ef4444]/35"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={getChampionIconUrl(b.name, ddVersion)}
                              alt={b.name}
                              className="w-10 h-10 rounded object-cover shrink-0"
                            />
                            <span className="text-[17px] font-extrabold text-white truncate leading-tight">
                              {b.name}
                            </span>
                          </div>
                          <span className="text-[24px] font-black text-[#ff857a] tabular-nums shrink-0 leading-none">
                            {b.total}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            };

            const b1Picks = matchup.draftIntel.teamAB1Picks ?? [];
            const r12Picks = matchup.draftIntel.teamBR12Picks ?? [];

            return (
              <div className="flex-1 grid grid-cols-3 gap-5 min-h-0">
                {/* Left Column: Blue Side Banned Vs + Historical B1 Picks */}
                <div className="flex flex-col gap-4 min-h-0 overflow-hidden">
                  {renderBannedHalf(
                    "blue",
                    matchup.teamA,
                    matchup.draftIntel.teamABannedAgainst
                  )}
                  <div
                    style={blueTintStyle}
                    className="flex-1 rounded-xl border-[3px] border-[#3b82f6]/75 p-4 flex flex-col gap-3 min-h-0 overflow-hidden"
                  >
                    <div className="flex items-center justify-between gap-2 border-b-2 border-[#3b82f6]/30 pb-2 shrink-0">
                      <span className="text-[19px] font-black uppercase tracking-wider text-[#93c5fd] truncate">
                        Blue 1st Picks (B1)
                      </span>
                      {matchup.teamA.logoUrl && (
                        <img
                          src={matchup.teamA.logoUrl}
                          alt={matchup.teamA.teamName}
                          className="w-7 h-7 object-contain shrink-0"
                        />
                      )}
                    </div>
                    {b1Picks.length === 0 ? (
                      <div className="text-[16px] text-[#8e9286]">
                        No Blue Side B1 history yet.
                      </div>
                    ) : (
                      <div
                        className={`grid gap-2.5 overflow-hidden ${
                          b1Picks.length > 3 ? "grid-cols-2" : "grid-cols-1"
                        }`}
                      >
                        {b1Picks.slice(0, 8).map((p, idx) => (
                          <div
                            key={`${p.champ}-${p.round}-${idx}`}
                            className="flex items-center gap-3 px-3 py-2 rounded-lg bg-black/50 border border-[#3b82f6]/35 min-w-0"
                          >
                            <img
                              src={getChampionIconUrl(p.champ, ddVersion)}
                              alt={p.champ}
                              className="w-11 h-11 rounded-md border border-[#3b82f6]/55 object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-[17px] font-extrabold text-white leading-tight truncate">
                                {p.champ}
                              </div>
                              <div className="text-[13px] font-semibold text-[#b8bab0] leading-snug truncate">
                                {p.round} vs {p.vs}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Center: Contested Champions grouped by Role & Pairing */}
                <div className="rounded-xl bg-black/45 border-[3px] border-[#c89b3c]/65 p-5 flex flex-col gap-3.5 min-h-0 overflow-hidden">
                  <div className="text-[20px] font-black uppercase text-[#f0c020] border-b-2 border-white/15 pb-2.5 text-center shrink-0">
                    Contested Champions
                  </div>
                  {contestedGroups.length === 0 ? (
                    <div className="text-[17px] text-[#8e9286] text-center my-auto">
                      No shared priority picks detected.
                    </div>
                  ) : (
                    <div className="flex-1 flex flex-col justify-around divide-y divide-white/15 overflow-hidden">
                      {contestedGroups.map((group) => {
                        const sharedMeta = group.sharedRole
                          ? getRoleMeta(group.sharedRole)
                          : null;
                        const sideASubbed =
                          group.teamAPlayerKeys.length > 0 &&
                          group.teamAPlayerKeys.every((k) =>
                            subbedOutSet.has(k)
                          );
                        const sideBSubbed =
                          group.teamBPlayerKeys.length > 0 &&
                          group.teamBPlayerKeys.every((k) =>
                            subbedOutSet.has(k)
                          );
                        const pairingSubbed = sideASubbed || sideBSubbed;
                        return (
                          <div
                            key={group.key}
                            className="relative overflow-hidden py-3 first:pt-1 last:pb-1"
                          >
                            <div
                              className={`grid grid-cols-[108px_1fr] items-center gap-4 ${
                                pairingSubbed ? "grayscale opacity-45" : ""
                              }`}
                            >
                              <div className="flex flex-col items-center justify-center gap-1 border-r-2 border-white/15 pr-3 shrink-0">
                                {sharedMeta ? (
                                  <>
                                    <img
                                      src={sharedMeta.icon}
                                      alt={sharedMeta.label}
                                      className="w-9 h-9 object-contain shrink-0"
                                    />
                                    <span className="text-[13px] font-black uppercase tracking-wider text-[#f0c020]">
                                      {sharedMeta.label}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Shuffle className="w-8 h-8 text-[#f0c020] shrink-0" />
                                    <span className="text-[13px] font-black uppercase tracking-wider text-[#f0c020]">
                                      Flex
                                    </span>
                                  </>
                                )}
                              </div>
                              <div className="min-w-0 space-y-2.5">
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 leading-[1.15]">
                                  {sharedMeta ? (
                                    <>
                                      <span className="text-[20px] font-black text-[#93c5fd] break-words">
                                        {group.teamALabel}
                                      </span>
                                      <span className="text-[14px] font-extrabold uppercase tracking-wider text-[#8e9286]">
                                        vs
                                      </span>
                                      <span className="text-[20px] font-black text-[#fca5a5] break-words">
                                        {group.teamBLabel}
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[19px] font-black text-[#93c5fd]">
                                        {group.teamAPlayers.map((p, idx) => {
                                          const rm = getRoleMeta(p.role);
                                          return (
                                            <span
                                              key={`${p.name}-${idx}`}
                                              className="inline-flex items-center gap-1.5"
                                            >
                                              <img
                                                src={rm.icon}
                                                alt={rm.label}
                                                className="w-4 h-4 object-contain shrink-0"
                                              />
                                              <span className="break-words">
                                                {p.name}
                                              </span>
                                            </span>
                                          );
                                        })}
                                      </span>
                                      <span className="text-[14px] font-extrabold uppercase tracking-wider text-[#8e9286]">
                                        vs
                                      </span>
                                      <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[19px] font-black text-[#fca5a5]">
                                        {group.teamBPlayers.map((p, idx) => {
                                          const rm = getRoleMeta(p.role);
                                          return (
                                            <span
                                              key={`${p.name}-${idx}`}
                                              className="inline-flex items-center gap-1.5"
                                            >
                                              <img
                                                src={rm.icon}
                                                alt={rm.label}
                                                className="w-4 h-4 object-contain shrink-0"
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
                                <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                                  {group.champions.map((champ) => (
                                    <div
                                      key={champ}
                                      className="inline-flex items-center gap-2.5"
                                    >
                                      <img
                                        src={getChampionIconUrl(champ, ddVersion)}
                                        alt={champ}
                                        className="w-10 h-10 rounded-md border-2 border-[#c89b3c]/60 object-cover shrink-0 shadow"
                                      />
                                      <span className="text-[18px] font-extrabold text-white">
                                        {champ}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                            {pairingSubbed && <SubbedOutStamp size="md" />}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Right Column: Red Side Banned Vs + Historical R1-2 Picks */}
                <div className="flex flex-col gap-4 min-h-0 overflow-hidden">
                  {renderBannedHalf(
                    "red",
                    matchup.teamB,
                    matchup.draftIntel.teamBBannedAgainst
                  )}
                  <div
                    style={redTintStyle}
                    className="flex-1 rounded-xl border-[3px] border-[#ef4444]/75 p-4 flex flex-col gap-3 min-h-0 overflow-hidden"
                  >
                    <div className="flex items-center justify-between gap-2 border-b-2 border-[#ef4444]/30 pb-2 shrink-0">
                      <span className="text-[19px] font-black uppercase tracking-wider text-[#fca5a5] truncate">
                        Red Openings (R1–2)
                      </span>
                      {matchup.teamB.logoUrl && (
                        <img
                          src={matchup.teamB.logoUrl}
                          alt={matchup.teamB.teamName}
                          className="w-7 h-7 object-contain shrink-0"
                        />
                      )}
                    </div>
                    {r12Picks.length === 0 ? (
                      <div className="text-[16px] text-[#8e9286]">
                        No Red Side R1–2 history yet.
                      </div>
                    ) : (
                      <div
                        className={`grid gap-2 overflow-hidden ${
                          r12Picks.length > 4 ? "grid-cols-2" : "grid-cols-1"
                        }`}
                      >
                        {r12Picks.slice(0, 6).map((p, idx) => (
                          <div
                            key={`${p.champs.join("-")}-${p.round}-${idx}`}
                            className="px-3 py-2 rounded-lg bg-black/50 border border-[#ef4444]/35 space-y-1 min-w-0"
                          >
                            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                              {p.champs.map((ch) => (
                                <div
                                  key={ch}
                                  className="inline-flex items-center gap-2 min-w-0"
                                >
                                  <img
                                    src={getChampionIconUrl(ch, ddVersion)}
                                    alt={ch}
                                    className="w-9 h-9 rounded-md border border-[#ef4444]/55 object-cover shrink-0"
                                  />
                                  <span className="text-[16px] font-extrabold text-white leading-tight">
                                    {ch}
                                  </span>
                                </div>
                              ))}
                            </div>
                            <div className="text-[13px] font-semibold text-[#b8bab0] leading-snug truncate">
                              {p.round} vs {p.vs}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* SCENE 4: DIVISION STANDINGS & PLAYOFF BRACKET */}
          {scene === "standings" && (
            <StandingsBracketScene
              standingsView={standingsView}
              payload={payload}
              teamAId={channel.team_a_id}
              teamBId={channel.team_b_id}
            />
          )}
        </div>
      </div>
    </div>
  );
}
