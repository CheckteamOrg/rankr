"use client";

import React from "react";
import { Flame } from "lucide-react";
import type { BroadcastOverlayPayload } from "@/utils/broadcastPayloadServer";
import {
  buildOverlayBracketRounds,
  type BracketRoundGroup,
} from "@/components/broadcast/scenes/bracketBuilder";

interface StandingsBracketSceneProps {
  standingsView: string;
  payload: BroadcastOverlayPayload;
  teamAId: string | null;
  teamBId: string | null;
}

export function StandingsBracketScene({
  standingsView,
  payload,
  teamAId,
  teamBId,
}: StandingsBracketSceneProps) {
  const { standings, divisionName } = payload;

  const renderBracketTree = (
    treeRounds: BracketRoundGroup[],
    compact = false
  ) => {
    const colWidth = compact
      ? treeRounds.length <= 2
        ? "w-[500px]"
        : treeRounds.length === 3
        ? "w-[420px]"
        : "w-[340px]"
      : treeRounds.length <= 2
      ? "w-[650px]"
      : treeRounds.length === 3
      ? "w-[510px]"
      : "w-[380px]";

    const connWidth = compact
      ? "w-14"
      : treeRounds.length <= 2
      ? "w-24"
      : treeRounds.length === 3
      ? "w-16"
      : "w-14";

    return (
      <div
        className={`mx-auto w-max flex flex-row items-stretch ${
          compact ? "" : "flex-1 h-full"
        }`}
      >
        {treeRounds.map((r, rIdx) => {
          const nextRound = treeRounds[rIdx + 1];
          return (
            <React.Fragment key={r.roundLabel}>
              <div
                className={`flex flex-col justify-around shrink-0 ${
                  compact ? "gap-5" : "gap-10"
                } ${colWidth}`}
              >
                {r.cards.map((card) => {
                  const isActiveCastMatch =
                    Boolean(teamAId && teamBId) &&
                    ((card.sideA.teamId === teamAId &&
                      card.sideB.teamId === teamBId) ||
                      (card.sideA.teamId === teamBId &&
                        card.sideB.teamId === teamAId));

                  return (
                    <div
                      key={card.key}
                      className={
                        isActiveCastMatch
                          ? "rounded-xl border-[3px] border-[#f0c020] bg-[#211c0c]/95 overflow-hidden shadow-[0_0_34px_rgba(240,192,32,0.42)] ring-2 ring-[#f0c020]/35"
                          : "rounded-xl border-2 border-white/25 bg-black/55 overflow-hidden shadow-lg"
                      }
                    >
                      {(card.label || isActiveCastMatch) && (
                        <div
                          className={`flex items-center justify-between gap-3 font-black uppercase tracking-widest ${
                            compact
                              ? "px-4 py-1.5 text-[13px]"
                              : "px-5 py-2.5 text-[15px]"
                          } ${
                            isActiveCastMatch
                              ? "bg-[#f0c020]/15 border-b-2 border-[#f0c020]/45 text-[#ffe57f]"
                              : "bg-white/[0.04] border-b-2 border-white/15 text-[#c89b3c]"
                          }`}
                        >
                          <span className="truncate">{card.label ?? ""}</span>
                          {isActiveCastMatch && (
                            <span className="px-2.5 py-0.5 rounded bg-[#f0c020]/20 border border-[#f0c020]/70 text-[12px] font-black uppercase tracking-widest text-[#ffe57f] shrink-0">
                              Featured Match
                            </span>
                          )}
                        </div>
                      )}
                      {[card.sideA, card.sideB].map((side, idx) => {
                        const isTeamA = side.teamId && side.teamId === teamAId;
                        const isTeamB = side.teamId && side.teamId === teamBId;
                        return (
                          <div
                            key={`${card.key}-${idx}`}
                            className={`flex items-center justify-between gap-3 ${
                              compact ? "px-4 py-3" : "px-5 py-5"
                            } ${
                              idx === 0 ? "border-b-2 border-white/15" : ""
                            } ${side.won ? "bg-[#f0c020]/15" : ""}`}
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <span
                                className={`font-black text-[#c89b3c] text-center shrink-0 tabular-nums ${
                                  compact
                                    ? "text-[18px] w-8"
                                    : "text-[22px] w-10"
                                }`}
                              >
                                {side.seed != null ? `#${side.seed}` : "—"}
                              </span>
                              {side.logo && (
                                <img
                                  src={side.logo}
                                  alt={side.name}
                                  className={`object-contain shrink-0 ${
                                    compact ? "w-10 h-10" : "w-14 h-14"
                                  }`}
                                />
                              )}
                              <span
                                className={`truncate ${
                                  compact ? "text-[21px]" : "text-[28px]"
                                } ${
                                  side.isPlaceholder
                                    ? "italic text-[#a6a89e] font-semibold pr-2"
                                    : side.won
                                    ? "font-black text-[#f0c020]"
                                    : "font-extrabold text-white"
                                }`}
                              >
                                {side.name}
                              </span>
                              {isTeamA && (
                                <span className="px-2 py-0.5 rounded bg-[#3b82f6]/20 border border-[#3b82f6]/50 text-[12px] font-extrabold uppercase text-[#93c5fd] shrink-0">
                                  Blue
                                </span>
                              )}
                              {isTeamB && (
                                <span className="px-2 py-0.5 rounded bg-[#ef4444]/20 border border-[#ef4444]/50 text-[12px] font-extrabold uppercase text-[#fca5a5] shrink-0">
                                  Red
                                </span>
                              )}
                            </div>
                            <span
                              className={`font-black tabular-nums shrink-0 ${
                                compact ? "text-[28px]" : "text-[36px]"
                              } ${
                                side.won ? "text-[#7cd438]" : "text-[#a6a89e]"
                              }`}
                            >
                              {side.wins != null ? side.wins : "—"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
              {nextRound && (
                <div
                  aria-hidden="true"
                  className={`flex flex-col justify-around shrink-0 ${connWidth}`}
                >
                  {nextRound.cards.map((nc) =>
                    nextRound.cards.length === r.cards.length ? (
                      <div
                        key={`conn-${nc.key}`}
                        className="flex items-center flex-1"
                      >
                        <div className="w-full border-t-[3px] border-white/25" />
                      </div>
                    ) : (
                      <div
                        key={`conn-${nc.key}`}
                        className="flex items-center flex-1"
                      >
                        <div className="w-1/2 h-1/2 border-t-[3px] border-b-[3px] border-r-[3px] border-white/25 rounded-r-sm" />
                        <div className="w-1/2 border-t-[3px] border-white/25" />
                      </div>
                    )
                  )}
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    );
  };

  if (standingsView !== "bracket") {
    return (
      <div className="flex-1 flex flex-col justify-center min-h-0">
        <div className="max-w-[1060px] w-full mx-auto flex-1 rounded-xl bg-black/50 border-2 border-white/20 overflow-hidden flex flex-col">
          <div className="grid grid-cols-[90px_minmax(260px,1fr)_200px_135px_125px] px-7 py-4 bg-black/60 border-b-2 border-white/15 text-[15px] font-black uppercase tracking-widest text-[#a6a89e] shrink-0">
            <span>Seed</span>
            <span>Team</span>
            <span className="grid grid-cols-[72px_1fr] items-center gap-2">
              <span aria-hidden="true" />
              <span className="text-center">Series</span>
            </span>
            <span className="text-center">Games</span>
            <span className="text-center">Win %</span>
          </div>
          <div className="flex-1 flex flex-col divide-y divide-white/15">
            {standings.slice(0, 10).map((row) => {
              const isTeamA = row.teamId === teamAId;
              const isTeamB = row.teamId === teamBId;
              const isPlaying = isTeamA || isTeamB;
              return (
                <div
                  key={row.teamId}
                  className={`flex-1 grid grid-cols-[90px_minmax(260px,1fr)_200px_135px_125px] items-center px-7 text-[26px] tabular-nums ${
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
                        className="w-11 h-11 object-contain shrink-0"
                      />
                    )}
                    <span
                      className={`font-extrabold truncate ${
                        isPlaying ? "text-[#ffe57f]" : "text-white"
                      }`}
                    >
                      {row.teamName}
                    </span>
                    {isTeamA && (
                      <span className="px-2 py-0.5 rounded bg-[#3b82f6]/20 border border-[#3b82f6]/50 text-[12px] font-extrabold uppercase tracking-wider text-[#93c5fd] shrink-0">
                        Blue
                      </span>
                    )}
                    {isTeamB && (
                      <span className="px-2 py-0.5 rounded bg-[#ef4444]/20 border border-[#ef4444]/50 text-[12px] font-extrabold uppercase tracking-wider text-[#fca5a5] shrink-0">
                        Red
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-[72px_1fr] items-center gap-2">
                    <span className="flex items-center justify-end font-black">
                      {row.seriesStreak >= 2 && (
                        <span className="inline-flex items-center gap-1 text-[#fb923c]">
                          <Flame className="w-6 h-6 text-[#fb923c] fill-[#fb923c]/25 shrink-0" />
                          <span>{row.seriesStreak}</span>
                        </span>
                      )}
                    </span>
                    <span
                      className={`text-center font-black ${
                        row.seriesWins >= row.seriesLosses
                          ? "text-[#7cd438]"
                          : "text-[#ff857a]"
                      }`}
                    >
                      {row.seriesWins}–{row.seriesLosses}
                    </span>
                  </div>
                  <span className="text-center font-bold text-[#c7c5b8]">
                    {row.wins}–{row.losses}
                  </span>
                  <span className="text-center font-bold text-[#c7c5b8]">
                    {Math.round(row.winRate)}%
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  const { upperRounds, lowerRounds, isDoubleElim } =
    buildOverlayBracketRounds(payload);

  return (
    <div className="flex-1 rounded-xl bg-black/45 border-2 border-white/20 p-7 flex flex-col justify-center gap-6 min-h-0 overflow-hidden">
      {upperRounds.length === 0 ? (
        <div className="text-center text-[22px] text-[#a6a89e]">
          No playoff bracket configured for {divisionName || "this division"} yet.
        </div>
      ) : isDoubleElim && lowerRounds.length > 0 ? (
        <div className="space-y-6">
          <div className="space-y-3">
            <div className="text-[14px] font-black uppercase tracking-widest text-[#f0c020] text-center">
              Upper Bracket &amp; Grand Finals
            </div>
            {renderBracketTree(upperRounds, true)}
          </div>
          <div className="border-t-2 border-white/15 pt-5 space-y-3">
            <div className="text-[14px] font-black uppercase tracking-widest text-[#a6a89e] text-center">
              Lower Bracket
            </div>
            {renderBracketTree(lowerRounds, true)}
          </div>
        </div>
      ) : (
        renderBracketTree(upperRounds)
      )}
    </div>
  );
}
