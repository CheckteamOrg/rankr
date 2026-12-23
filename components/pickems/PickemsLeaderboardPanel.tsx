"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Check,
  Crown,
  Eye,
  Flame,
  Loader2,
  Sparkles,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import type { PickemConfig, Team } from "@/types/database";
import { UserAvatar } from "@/components/UserAvatar";
import type {
  LockedUserPickCardPayload,
  PickemLeaderboardEntry,
} from "@/utils/pickemsServer";

type LeaderboardTab = "combined" | "matches" | "bracket" | "crystal_ball";

interface PickemsLeaderboardPanelProps {
  seasonId: string;
  divisionId: string | null;
  currentUserId: string | null;
  config: PickemConfig;
  entries: PickemLeaderboardEntry[];
  teamsById: Map<string, Team>;
  highlights: {
    hotStreakUser: { username: string; streak: number } | null;
    upsetCallerUser: { username: string; upsets: number } | null;
    crystalBallLeader: { username: string; projected: number } | null;
  };
}

export function PickemsLeaderboardPanel({
  seasonId,
  divisionId,
  currentUserId,
  config,
  entries,
  teamsById,
  highlights,
}: PickemsLeaderboardPanelProps) {
  const [subTab, setSubTab] = useState<LeaderboardTab>("combined");
  const [inspectCard, setInspectCard] =
    useState<LockedUserPickCardPayload | null>(null);
  const [inspectLoadingUserId, setInspectLoadingUserId] = useState<
    string | null
  >(null);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const cardCacheRef = useRef<Map<string, LockedUserPickCardPayload>>(
    new Map()
  );

  const sorted = useMemo(() => {
    const list = [...entries];
    if (subTab === "matches") {
      return list.sort(
        (a, b) =>
          b.matchPoints - a.matchPoints ||
          b.matchCorrect - a.matchCorrect ||
          b.matchAccuracyPct - a.matchAccuracyPct ||
          a.username.localeCompare(b.username)
      );
    }
    if (subTab === "bracket") {
      return list.sort(
        (a, b) =>
          b.bracketPoints - a.bracketPoints ||
          b.bracketMaxPossible - a.bracketMaxPossible ||
          b.bracketCorrectSlots - a.bracketCorrectSlots ||
          a.username.localeCompare(b.username)
      );
    }
    if (subTab === "crystal_ball") {
      return list.sort(
        (a, b) =>
          b.crystalBallPoints - a.crystalBallPoints ||
          b.crystalBallProjected - a.crystalBallProjected ||
          b.crystalBallCorrect - a.crystalBallCorrect ||
          a.username.localeCompare(b.username)
      );
    }
    return list.sort(
      (a, b) =>
        b.totalPoints - a.totalPoints ||
        b.matchCorrect - a.matchCorrect ||
        b.crystalBallProjected - a.crystalBallProjected ||
        a.username.localeCompare(b.username)
    );
  }, [entries, subTab]);

  async function openInspect(userId: string) {
    const cacheKey = `${seasonId}:${divisionId ?? "all"}:${userId}`;
    const cached = cardCacheRef.current.get(cacheKey);
    if (cached) {
      setInspectError(null);
      setInspectCard(cached);
      return;
    }
    setInspectError(null);
    setInspectLoadingUserId(userId);
    try {
      const qs = new URLSearchParams({ seasonId, userId });
      if (divisionId) qs.set("divisionId", divisionId);
      const res = await fetch(`/api/pickems/user-card?${qs.toString()}`);
      if (res.ok) {
        const json = (await res.json()) as LockedUserPickCardPayload;
        cardCacheRef.current.set(cacheKey, json);
        setInspectCard(json);
      } else {
        setInspectError("Could not load picks for this participant.");
      }
    } catch {
      setInspectError("Could not load picks for this participant.");
    } finally {
      setInspectLoadingUserId(null);
    }
  }

  const tabs: Array<{ key: LeaderboardTab; label: string; show: boolean }> = [
    { key: "combined", label: "Overall", show: true },
    {
      key: "matches",
      label: "Weekly Picks",
      show: config.match_pickems_enabled,
    },
    { key: "bracket", label: "Bracket", show: config.bracket_enabled },
    {
      key: "crystal_ball",
      label: "Crystal Ball",
      show: config.crystal_ball_enabled,
    },
  ];

  return (
    <div className="space-y-3">
      {/* Celebratory highlights strip */}
      {(highlights.hotStreakUser ||
        highlights.upsetCallerUser ||
        highlights.crystalBallLeader) && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {highlights.hotStreakUser && (
            <div className="xp-panel p-2.5 flex items-center gap-2.5 border-[#f0c020]/35">
              <Flame className="w-4 h-4 text-[#f5a623] shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-[#a6a89e] font-bold">
                  Hot Streak
                </div>
                <div className="text-xs font-bold text-[#ffe57f] truncate">
                  {highlights.hotStreakUser.username} ·{" "}
                  {highlights.hotStreakUser.streak} in a row
                </div>
              </div>
            </div>
          )}
          {highlights.upsetCallerUser && (
            <div className="xp-panel p-2.5 flex items-center gap-2.5 border-[#00b8c9]/35">
              <Zap className="w-4 h-4 text-[#00b8c9] shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-[#a6a89e] font-bold">
                  Upset Caller
                </div>
                <div className="text-xs font-bold text-[#8ae9f2] truncate">
                  {highlights.upsetCallerUser.username} ·{" "}
                  {highlights.upsetCallerUser.upsets} upset
                  {highlights.upsetCallerUser.upsets === 1 ? "" : "s"}
                </div>
              </div>
            </div>
          )}
          {highlights.crystalBallLeader && (
            <div className="xp-panel p-2.5 flex items-center gap-2.5 border-[#99d930]/35">
              <Sparkles className="w-4 h-4 text-[#99d930] shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-[#a6a89e] font-bold">
                  Crystal Ball Leader
                </div>
                <div className="text-xs font-bold text-[#c7f5a3] truncate">
                  {highlights.crystalBallLeader.username} ·{" "}
                  {highlights.crystalBallLeader.projected} proj pts
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs
            .filter((t) => t.show)
            .map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setSubTab(t.key)}
                className={`px-2.5 py-1 rounded text-xs font-bold border transition ${
                  subTab === t.key
                    ? "bg-[#2d5a3f] border-[#f0c020] text-[#ffe57f]"
                    : "bg-[#1a221f] border-white/15 text-[#c7c5b8] hover:border-white/35"
                }`}
              >
                {t.label}
              </button>
            ))}
        </div>
        <span className="text-[11px] text-[#a6a89e]">
          {entries.length} participant{entries.length === 1 ? "" : "s"}
        </span>
      </div>

      {/* Leaderboard table */}
      {inspectError && (
        <div className="px-3 py-1.5 rounded text-xs font-bold border bg-[#e84a1b]/20 border-[#e84a1b]/50 text-[#ff9f87]">
          {inspectError}
        </div>
      )}
      {sorted.length === 0 ? (
        <div className="xp-panel p-6 text-center text-xs text-[#a6a89e]">
          No picks submitted yet.
        </div>
      ) : (
        <div className="xp-panel overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-white/15 bg-black/30 text-[10px] uppercase tracking-wider text-[#a6a89e]">
                <th className="py-2 px-2.5 text-left w-10">#</th>
                <th className="py-2 px-2.5 text-left">Player</th>
                {subTab === "combined" && (
                  <>
                    <th className="py-2 px-2 text-right hidden sm:table-cell">
                      Weekly
                    </th>
                    {config.bracket_enabled && (
                      <th className="py-2 px-2 text-right hidden sm:table-cell">
                        Bracket
                      </th>
                    )}
                    {config.crystal_ball_enabled && (
                      <th className="py-2 px-2 text-right hidden sm:table-cell">
                        Crystal Ball
                      </th>
                    )}
                    <th className="py-2 px-2.5 text-right text-[#f0c020]">
                      Total
                    </th>
                  </>
                )}
                {subTab === "matches" && (
                  <>
                    <th className="py-2 px-2 text-right">Correct</th>
                    <th className="py-2 px-2 text-right">Accuracy</th>
                    <th className="py-2 px-2 text-right hidden sm:table-cell">
                      Streak
                    </th>
                    <th className="py-2 px-2.5 text-right text-[#f0c020]">
                      Pts
                    </th>
                  </>
                )}
                {subTab === "bracket" && (
                  <>
                    <th className="py-2 px-2 text-left">Champion</th>
                    <th className="py-2 px-2 text-right">Max</th>
                    <th className="py-2 px-2.5 text-right text-[#f0c020]">
                      Pts
                    </th>
                  </>
                )}
                {subTab === "crystal_ball" && (
                  <>
                    <th className="py-2 px-2 text-right">Projected</th>
                    <th className="py-2 px-2.5 text-right text-[#f0c020]">
                      Official
                    </th>
                  </>
                )}
                <th className="py-2 px-2 text-right w-14">Picks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {sorted.map((row, idx) => {
                const isMe = row.userId === currentUserId;
                const champTeam = row.bracketChampionTeamId
                  ? teamsById.get(row.bracketChampionTeamId) ?? null
                  : null;
                return (
                  <tr
                    key={row.userId}
                    className={`transition hover:bg-white/5 ${
                      isMe ? "bg-[#2d5a3f]/25" : ""
                    }`}
                  >
                    <td className="py-2 px-2.5 font-bold text-[#a6a89e]">
                      {idx === 0 ? (
                        <Trophy className="w-3.5 h-3.5 text-[#f0c020] inline" />
                      ) : (
                        idx + 1
                      )}
                    </td>
                    <td className="py-2 px-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <UserAvatar
                          src={row.avatarUrl}
                          backupSrc={row.backupAvatarUrl}
                          alt={row.username}
                          sizeClass="w-6 h-6"
                        />
                        <span className="font-bold text-[#e8e5d8] truncate">
                          {row.username}
                        </span>
                        {isMe && (
                          <span className="px-1.5 py-0.2 rounded bg-[#f0c020]/20 text-[#ffe57f] text-[9px] font-bold">
                            You
                          </span>
                        )}
                      </div>
                    </td>

                    {subTab === "combined" && (
                      <>
                        <td className="py-2 px-2 text-right text-[#c7c5b8] hidden sm:table-cell">
                          {row.matchPoints}
                        </td>
                        {config.bracket_enabled && (
                          <td className="py-2 px-2 text-right text-[#c7c5b8] hidden sm:table-cell">
                            {row.bracketPoints}
                          </td>
                        )}
                        {config.crystal_ball_enabled && (
                          <td className="py-2 px-2 text-right text-[#c7c5b8] hidden sm:table-cell">
                            {row.crystalBallPoints}
                            {!config.crystal_ball_finalized_at &&
                              row.crystalBallProjected > 0 && (
                                <span className="text-[10px] text-[#a6a89e] ml-1">
                                  ({row.crystalBallProjected})
                                </span>
                              )}
                          </td>
                        )}
                        <td className="py-2 px-2.5 text-right font-bold text-[#ffe57f]">
                          {row.totalPoints}
                        </td>
                      </>
                    )}

                    {subTab === "matches" && (
                      <>
                        <td className="py-2 px-2 text-right text-[#c7c5b8]">
                          {row.matchCorrect}/{row.matchGraded}
                        </td>
                        <td className="py-2 px-2 text-right text-[#c7c5b8]">
                          {row.matchGraded > 0 ? `${row.matchAccuracyPct}%` : "—"}
                        </td>
                        <td className="py-2 px-2 text-right hidden sm:table-cell text-[#c7c5b8]">
                          {row.currentStreak > 0 ? `${row.currentStreak}W` : "—"}
                        </td>
                        <td className="py-2 px-2.5 text-right font-bold text-[#ffe57f]">
                          {row.matchPoints}
                        </td>
                      </>
                    )}

                    {subTab === "bracket" && (
                      <>
                        <td className="py-2 px-2">
                          {champTeam ? (
                            <span className="inline-flex items-center gap-1.5">
                              {champTeam.logo_url && (
                                <img
                                  src={champTeam.logo_url}
                                  alt=""
                                  className="w-4 h-4 object-contain"
                                />
                              )}
                              <span className="truncate max-w-[120px]">
                                {champTeam.name}
                              </span>
                            </span>
                          ) : (
                            <span className="text-[#a6a89e]">—</span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-right text-[#a6a89e]">
                          {row.bracketMaxPossible}
                        </td>
                        <td className="py-2 px-2.5 text-right font-bold text-[#ffe57f]">
                          {row.bracketPoints}
                        </td>
                      </>
                    )}

                    {subTab === "crystal_ball" && (
                      <>
                        <td className="py-2 px-2 text-right text-[#c7f5a3] font-bold">
                          {row.crystalBallProjected}
                        </td>
                        <td className="py-2 px-2.5 text-right font-bold text-[#ffe57f]">
                          {row.crystalBallPoints}
                        </td>
                      </>
                    )}

                    <td className="py-2 px-2 text-right">
                      <button
                        type="button"
                        disabled={inspectLoadingUserId !== null}
                        onClick={() => void openInspect(row.userId)}
                        className="xp-btn !px-1.5 !py-0.5 text-[10px]"
                        aria-label={`View ${row.username}'s locked picks`}
                      >
                        {inspectLoadingUserId === row.userId ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Eye className="w-3 h-3" />
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Read-only locked picks inspect modal */}
      {inspectCard && (
        <div
          role="presentation"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setInspectCard(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${inspectCard.user.username}'s Picks`}
            className="w-full max-w-lg max-h-[85vh] overflow-y-auto xp-window shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="xp-titlebar px-3 py-2 flex items-center justify-between sticky top-0 z-10">
              <div className="flex items-center gap-2 min-w-0">
                <UserAvatar
                  src={inspectCard.user.avatarUrl}
                  backupSrc={inspectCard.user.backupAvatarUrl}
                  alt={inspectCard.user.username}
                  sizeClass="w-5 h-5"
                />
                <span className="truncate font-bold text-xs">
                  {inspectCard.user.username}&apos;s Locked Picks
                </span>
              </div>
              <button
                type="button"
                onClick={() => setInspectCard(null)}
                className="text-white/80 hover:text-white"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 space-y-3 text-xs">
              {inspectCard.matchPicks.length === 0 &&
                !inspectCard.bracketSummary &&
                inspectCard.crystalBallPicks.length === 0 && (
                  <p className="text-[#a6a89e] text-center py-4">
                    No locked picks visible yet.
                  </p>
                )}

              {inspectCard.matchPicks.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#f0c020]">
                    Match Picks
                  </div>
                  <div className="divide-y divide-white/8 xp-inset p-2">
                    {inspectCard.matchPicks.map((mp) => (
                      <div
                        key={mp.matchId}
                        className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="text-[#a6a89e] mr-1.5">
                            {mp.roundLabel}
                          </span>
                          <span className="font-bold text-[#e8e5d8]">
                            {mp.pickedTeamName}
                          </span>
                          {mp.pickedScoreA != null && mp.pickedScoreB != null && (
                            <span className="text-[#a6a89e] ml-1">
                              ({mp.pickedScoreA}-{mp.pickedScoreB})
                            </span>
                          )}
                        </div>
                        <div className="shrink-0">
                          {mp.isCorrect === true ? (
                            <span className="text-[#9be85a] font-bold inline-flex items-center gap-0.5">
                              <Check className="w-3 h-3" />+{mp.points}
                            </span>
                          ) : mp.isCorrect === false ? (
                            <span className="text-[#ff857a] font-bold inline-flex items-center gap-0.5">
                              <X className="w-3 h-3" />0
                            </span>
                          ) : (
                            <span className="text-[#a6a89e]">Locked</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {inspectCard.bracketSummary?.graded && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#f0c020]">
                    Playoff Bracket
                  </div>
                  <div className="xp-inset p-2 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Crown className="w-3.5 h-3.5 text-[#f0c020]" />
                      Champion:{" "}
                      <strong>
                        {inspectCard.bracketSummary.graded.championTeamId
                          ? teamsById.get(
                              inspectCard.bracketSummary.graded.championTeamId
                            )?.name ?? "—"
                          : "—"}
                      </strong>
                    </span>
                    <span className="font-bold text-[#ffe57f]">
                      {inspectCard.bracketSummary.graded.earnedPoints} pts (Max{" "}
                      {inspectCard.bracketSummary.graded.maxPossiblePoints})
                    </span>
                  </div>
                </div>
              )}

              {inspectCard.crystalBallPicks.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#f0c020]">
                    Crystal Ball
                  </div>
                  <div className="divide-y divide-white/8 xp-inset p-2">
                    {inspectCard.crystalBallPicks.map((cp) => (
                      <div
                        key={cp.questionId}
                        className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[#a6a89e] text-[10px]">
                            {cp.prompt}
                          </div>
                          <div className="font-bold text-[#e8e5d8] truncate">
                            {cp.pickedLabel}
                          </div>
                        </div>
                        {cp.points > 0 && (
                          <span className="text-[#9be85a] font-bold shrink-0">
                            +{cp.points}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
