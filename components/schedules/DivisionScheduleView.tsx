"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LocalTimestamp } from "@/components/LocalTimestamp";
import { getChampionIconUrl } from "@/utils/riotApi";
import { matchupStatsHref } from "@/utils/statsLinks";
import type { deriveWeekGroupsFromSchedule } from "@/utils/weeklySpotlight";
import type { SeasonMatch, SwissConfig, Team } from "@/types/database";
import { getSwissMatchStake } from "@/utils/swissEngine";
import type {
  MatchHubPlayedSeries,
  MatchHubTeamStatInfo,
} from "@/components/schedules/scheduleTypes";
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  History,
  Sparkles,
  Swords,
} from "lucide-react";

interface DivisionScheduleViewProps {
  scopeName: string;
  selectedSeasonSlug: string;
  seasonQuery: string;
  ddVersion: string;
  matches: SeasonMatch[];
  playedSeries: MatchHubPlayedSeries[];
  teams: Team[];
  teamStatsMap: Record<string, MatchHubTeamStatInfo>;
  weekGroups: ReturnType<typeof deriveWeekGroupsFromSchedule>;
  findPlayedSeriesForMatch: (m: SeasonMatch) => MatchHubPlayedSeries | null;
  onCopyLink: () => void;
  copiedLink: boolean;
  hasPlayerStats?: boolean;
  hasStandings?: boolean;
  hasScouting?: boolean;
  swissConfig?: SwissConfig | null;
  pickemsEnabled?: boolean;
  pickemSplitsByMatchId?: Record<
    string,
    {
      teamAPct: number;
      teamBPct: number;
      totalPicks: number;
      isSplitVisible: boolean;
    }
  >;
  divisionSlug?: string | null;
}

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

function formatDurationClock(sec: number): string {
  if (!sec || sec <= 0) return "—";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatShortRecord(stat: MatchHubTeamStatInfo | undefined): string | null {
  if (!stat) return null;
  return stat.seed != null
    ? `#${stat.seed} · ${stat.wins}-${stat.losses}`
    : `${stat.wins}-${stat.losses}`;
}

function getOrderedTeams(
  m: SeasonMatch,
  teamById: Map<string, Team>
): { leftTeam: Team | null; rightTeam: Team | null } {
  const tA = m.team_a_id ? teamById.get(m.team_a_id) ?? null : null;
  const tB = m.team_b_id ? teamById.get(m.team_b_id) ?? null : null;
  if (m.game1_blue_team_id && m.game1_blue_team_id === m.team_b_id) {
    return { leftTeam: tB, rightTeam: tA };
  }
  return { leftTeam: tA, rightTeam: tB };
}

export function DivisionScheduleView({
  scopeName,
  selectedSeasonSlug,
  seasonQuery,
  ddVersion,
  matches,
  playedSeries,
  teams,
  teamStatsMap,
  weekGroups,
  findPlayedSeriesForMatch,
  onCopyLink,
  copiedLink,
  hasPlayerStats = true,
  hasStandings = true,
  hasScouting,
  swissConfig = null,
  pickemsEnabled = false,
  pickemSplitsByMatchId = {},
  divisionSlug = null,
}: DivisionScheduleViewProps) {
  const canScout = hasScouting ?? hasPlayerStats;
  const router = useRouter();
  const [showAllUpcoming, setShowAllUpcoming] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const teamByNameLower = new Map(
    teams.map((t) => [t.name.trim().toLowerCase(), t])
  );

  const sortedMatches = [...matches].sort((a, b) => {
    if (a.stage !== b.stage) return a.stage === "regular" ? -1 : 1;
    if (a.round_number !== b.round_number) return a.round_number - b.round_number;
    if (a.scheduled_at && b.scheduled_at) {
      const diff = Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at);
      if (!Number.isNaN(diff) && diff !== 0) return diff;
    } else if (a.scheduled_at && !b.scheduled_at) {
      return -1;
    } else if (!a.scheduled_at && b.scheduled_at) {
      return 1;
    }
    return a.id.localeCompare(b.id);
  });

  function isMatchPastOrDone(m: SeasonMatch): boolean {
    if (m.status === "completed") return true;
    if (findPlayedSeriesForMatch(m)) return true;
    if (m.scheduled_at) {
      const start = Date.parse(m.scheduled_at);
      if (!Number.isNaN(start) && Date.now() > start + SIX_HOURS_MS) {
        return true;
      }
    }
    return false;
  }

  const upcomingMatches = sortedMatches.filter((m) => !isMatchPastOrDone(m));
  const firstUpcoming = upcomingMatches[0] ?? null;

  const upcomingRoundInfo = (() => {
    if (!firstUpcoming) {
      return { label: "Upcoming Matches", matches: [] as SeasonMatch[], ids: new Set<string>() };
    }
    const firstStage = firstUpcoming.stage === "playoffs" ? "playoffs" : "regular";
    const matchingGroup = weekGroups.find(
      (g) => g.stage === firstStage && g.rounds.includes(firstUpcoming.round_number)
    );
    let selected: SeasonMatch[];
    let label: string;
    if (matchingGroup) {
      selected = upcomingMatches.filter((m) => {
        const st = m.stage === "playoffs" ? "playoffs" : "regular";
        return st === matchingGroup.stage && matchingGroup.rounds.includes(m.round_number);
      });
      label = matchingGroup.label || firstUpcoming.round_label;
    } else {
      selected = upcomingMatches.filter(
        (m) =>
          m.stage === firstUpcoming.stage &&
          m.round_number === firstUpcoming.round_number
      );
      label = firstUpcoming.round_label;
    }
    return {
      label,
      matches: selected,
      ids: new Set(selected.map((m) => m.id)),
    };
  })();

  // Group remaining (post-spotlight) upcoming matches by week/round so the Full Schedule
  // never immediately repeats the matches already featured in the Upcoming spotlight above.
  const laterScheduleMatches = upcomingMatches.filter(
    (m) => !upcomingRoundInfo.ids.has(m.id)
  );
  const groupedSchedule = (() => {
    const groups: {
      key: string;
      label: string;
      matches: SeasonMatch[];
    }[] = [];
    const byKey = new Map<string, (typeof groups)[number]>();

    for (const m of laterScheduleMatches) {
      const stage = m.stage === "playoffs" ? "playoffs" : "regular";
      const wg = weekGroups.find(
        (g) => g.stage === stage && g.rounds.includes(m.round_number)
      );
      const key = wg
        ? `wg:${wg.stage}:${wg.rounds.join(",")}`
        : `rd:${stage}:${m.round_number}:${m.round_label}`;
      const label = wg?.label || m.round_label;
      let grp = byKey.get(key);
      if (!grp) {
        grp = {
          key,
          label,
          matches: [],
        };
        byKey.set(key, grp);
        groups.push(grp);
      }
      grp.matches.push(m);
    }
    return groups;
  })();

  const pastUnlinkedMatches = sortedMatches
    .filter((m) => isMatchPastOrDone(m) && !findPlayedSeriesForMatch(m))
    .sort((a, b) => {
      if (a.scheduled_at && b.scheduled_at) {
        return Date.parse(b.scheduled_at) - Date.parse(a.scheduled_at);
      }
      return b.round_number - a.round_number;
    });

  const historyItems = [
    ...playedSeries.map((s) => ({
      kind: "series" as const,
      series: s,
      isPlayoffs: s.isPlayoffs,
      roundOrder: s.roundOrder,
      scheduledAtMs: 0,
    })),
    ...pastUnlinkedMatches.map((m) => ({
      kind: "pending" as const,
      match: m,
      isPlayoffs: m.stage === "playoffs",
      roundOrder: m.round_number,
      scheduledAtMs: m.scheduled_at ? Date.parse(m.scheduled_at) : 0,
    })),
  ].sort((a, b) => {
    if (a.isPlayoffs !== b.isPlayoffs) return a.isPlayoffs ? -1 : 1;
    if (b.roundOrder !== a.roundOrder) return b.roundOrder - a.roundOrder;
    return b.scheduledAtMs - a.scheduledAtMs;
  });

  function renderScheduledRow(m: SeasonMatch, highlight: boolean) {
    const { leftTeam, rightTeam } = getOrderedTeams(m, teamById);
    const leftStat =
      hasStandings && leftTeam
        ? formatShortRecord(teamStatsMap[leftTeam.id])
        : null;
    const rightStat =
      hasStandings && rightTeam
        ? formatShortRecord(teamStatsMap[rightTeam.id])
        : null;
    const leftHref =
      canScout && leftTeam
        ? `/stats/team/${encodeURIComponent(leftTeam.id)}${seasonQuery}`
        : null;
    const rightHref =
      canScout && rightTeam
        ? `/stats/team/${encodeURIComponent(rightTeam.id)}${seasonQuery}`
        : null;
    const showMatchup = Boolean(
      canScout && leftTeam && rightTeam && upcomingRoundInfo.ids.has(m.id)
    );

    const leftStatObj = leftTeam ? teamStatsMap[leftTeam.id] : undefined;
    const rightStatObj = rightTeam ? teamStatsMap[rightTeam.id] : undefined;
    const swissStake =
      swissConfig && m.stage === "regular"
        ? getSwissMatchStake(leftStatObj, rightStatObj, swissConfig)
        : null;

    return (
      <div
        key={m.id}
        className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 lg:gap-3 px-2.5 py-2.5 md:px-4 md:py-2.5 rounded bg-black/35 border text-xs ${
          highlight
            ? "border-[#f0c020]/40 bg-[#f0c020]/5"
            : "border-white/10"
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-3 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 shrink-0">
            <span className="min-w-[78px] lg:min-w-[96px] text-center px-2 py-1 rounded bg-black/60 border border-white/15 text-[10px] lg:text-[11px] font-extrabold text-[#c89b3c] tabular-nums whitespace-nowrap">
              {m.round_label} · Bo{m.best_of}
            </span>
            {swissStake && (
              <span
                className={`px-1.5 py-0.5 rounded border text-[9px] lg:text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${
                  swissStake === "qualify"
                    ? "bg-[#7cd438]/15 border-[#7cd438]/45 text-[#7cd438]"
                    : swissStake === "elimination"
                    ? "bg-[#ff857a]/15 border-[#ff857a]/45 text-[#ff857a]"
                    : "bg-[#f0c020]/15 border-[#f0c020]/50 text-[#f0c020]"
                }`}
              >
                {swissStake === "qualify"
                  ? "Qualify"
                  : swissStake === "elimination"
                  ? "Elimination"
                  : "Decider"}
              </span>
            )}
            <span className="lg:hidden text-[11px] text-[#c7c5b8] tabular-nums whitespace-nowrap ml-auto">
              {m.scheduled_at ? (
                <LocalTimestamp iso={m.scheduled_at} includeWeekday />
              ) : (
                <span className="text-[#a6a89e]">TBD</span>
              )}
            </span>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-2 gap-y-1 min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              {leftTeam?.logo_url && (
                <img
                  src={leftTeam.logo_url}
                  alt={leftTeam.name}
                  className="w-5 h-5 object-contain shrink-0"
                />
              )}
              {leftHref && leftTeam ? (
                <Link
                  href={leftHref}
                  prefetch={false}
                  className="text-sm font-bold text-[#f0ede0] hover:text-[#f0c020] hover:underline truncate"
                >
                  {leftTeam.name}
                </Link>
              ) : (
                <span className="text-sm font-bold text-[#f0ede0] truncate">
                  {leftTeam?.name ?? "TBD"}
                </span>
              )}
              {leftStat && (
                <span className="hidden xl:inline text-[10px] text-[#a6a89e] tabular-nums shrink-0">
                  ({leftStat})
                </span>
              )}
            </div>

            <span className="text-[10px] font-extrabold uppercase text-[#7c8078] shrink-0">
              vs
            </span>

            <div className="flex items-center gap-1.5 min-w-0">
              {rightTeam?.logo_url && (
                <img
                  src={rightTeam.logo_url}
                  alt={rightTeam.name}
                  className="w-5 h-5 object-contain shrink-0"
                />
              )}
              {rightHref && rightTeam ? (
                <Link
                  href={rightHref}
                  prefetch={false}
                  className="text-sm font-bold text-[#f0ede0] hover:text-[#f0c020] hover:underline truncate"
                >
                  {rightTeam.name}
                </Link>
              ) : (
                <span className="text-sm font-bold text-[#f0ede0] truncate">
                  {rightTeam?.name ?? "TBD"}
                </span>
              )}
              {rightStat && (
                <span className="hidden xl:inline text-[10px] text-[#a6a89e] tabular-nums shrink-0">
                  ({rightStat})
                </span>
              )}
            </div>
          </div>

          <span className="hidden lg:inline text-xs text-[#c7c5b8] tabular-nums whitespace-nowrap shrink-0">
            {m.scheduled_at ? (
              <LocalTimestamp iso={m.scheduled_at} includeWeekday />
            ) : (
              <span className="text-[#a6a89e]">TBD</span>
            )}
          </span>
        </div>

        {showMatchup && leftTeam && rightTeam && (
          <div className="flex items-center gap-1.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-white/10 sm:shrink-0">
            <Link
              href={matchupStatsHref(selectedSeasonSlug, {
                teamA: leftTeam.id,
                teamB: rightTeam.id,
                matchId: m.id,
              })}
              prefetch={false}
              className="xp-btn justify-center text-[11px] !px-2.5 !py-1.5 sm:!py-1 w-full sm:w-auto shrink-0"
            >
              <Swords className="w-3 h-3 text-white shrink-0" />
              <span>Matchup</span>
            </Link>
          </div>
        )}
      </div>
    );
  }

  function renderSpotlightCard(m: SeasonMatch) {
    const { leftTeam, rightTeam } = getOrderedTeams(m, teamById);
    const leftStat =
      hasStandings && leftTeam
        ? formatShortRecord(teamStatsMap[leftTeam.id])
        : null;
    const rightStat =
      hasStandings && rightTeam
        ? formatShortRecord(teamStatsMap[rightTeam.id])
        : null;
    const leftHref =
      canScout && leftTeam
        ? `/stats/team/${encodeURIComponent(leftTeam.id)}${seasonQuery}`
        : null;
    const rightHref =
      canScout && rightTeam
        ? `/stats/team/${encodeURIComponent(rightTeam.id)}${seasonQuery}`
        : null;
    const showMatchup = Boolean(canScout && leftTeam && rightTeam);

    const leftStatObj = leftTeam ? teamStatsMap[leftTeam.id] : undefined;
    const rightStatObj = rightTeam ? teamStatsMap[rightTeam.id] : undefined;
    const swissStake =
      swissConfig && m.stage === "regular"
        ? getSwissMatchStake(leftStatObj, rightStatObj, swissConfig)
        : null;

    const renderTeamSide = (
      team: Team | null | undefined,
      stat: string | null,
      href: string | null
    ) => {
      const inner = (
        <div className="flex flex-col items-center text-center gap-1 sm:gap-1.5 min-w-0 w-full">
          {team?.logo_url && (
            <img
              src={team.logo_url}
              alt={team.name}
              className="w-8 h-8 sm:w-11 sm:h-11 object-contain shrink-0 group-hover:scale-105 transition-transform"
            />
          )}
          <span className="text-xs sm:text-base font-extrabold text-[#f0ede0] group-hover:text-[#f0c020] transition-colors truncate max-w-full">
            {team?.name ?? "TBD"}
          </span>
          {stat && (
            <span className="text-[10px] sm:text-[11px] font-semibold text-[#a6a89e] tabular-nums">
              {stat}
            </span>
          )}
        </div>
      );
      return href && team ? (
        <Link
          href={href}
          prefetch={false}
          className="group flex flex-col items-center min-w-0 w-full"
        >
          {inner}
        </Link>
      ) : (
        <div className="flex flex-col items-center min-w-0 w-full">{inner}</div>
      );
    };

    return (
      <div
        key={`spot-${m.id}`}
        className="xp-inset p-2.5 sm:p-3.5 flex flex-col justify-between gap-2 sm:gap-3"
      >
        {/* Top Meta Bar */}
        <div className="flex items-center justify-between gap-2 pb-1.5 sm:pb-2 border-b border-white/10">
          <span className="px-1.5 sm:px-2 py-0.5 bg-black/55 border border-white/15 text-[10px] font-extrabold uppercase tracking-wider text-[#c89b3c] tabular-nums whitespace-nowrap">
            {m.round_label} · Bo{m.best_of}
          </span>
          {swissStake && (
            <span
              className={`px-1.5 py-0.5 border text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${
                swissStake === "qualify"
                  ? "bg-[#7cd438]/15 border-[#7cd438]/45 text-[#7cd438]"
                  : swissStake === "elimination"
                  ? "bg-[#ff857a]/15 border-[#ff857a]/45 text-[#ff857a]"
                  : "bg-[#f0c020]/15 border-[#f0c020]/50 text-[#f0c020]"
              }`}
            >
              {swissStake === "qualify"
                ? "Qualify"
                : swissStake === "elimination"
                ? "Elimination"
                : "Decider"}
            </span>
          )}
        </div>

        {/* Center Matchup Face-Off */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:gap-2.5 py-0.5">
          {renderTeamSide(leftTeam, leftStat, leftHref)}
          <span className="text-[10px] sm:text-xs font-black uppercase tracking-widest text-[#7c8078] px-0.5 sm:px-1">
            vs
          </span>
          {renderTeamSide(rightTeam, rightStat, rightHref)}
        </div>

        {/* Community Pick'em Split (when enabled) */}
        {pickemsEnabled && (() => {
          const split = pickemSplitsByMatchId[m.id];
          if (!split || !split.isSplitVisible || split.totalPicks === 0) return null;
          const swapped =
            m.game1_blue_team_id && m.game1_blue_team_id === m.team_b_id;
          const leftPct = swapped ? split.teamBPct : split.teamAPct;
          const rightPct = 100 - leftPct;
          return (
            <div className="space-y-1 pt-1">
              <div className="flex items-center justify-between text-[10px] text-[#a6a89e]">
                <span>{leftPct}%</span>
                <span className="text-[9px] uppercase tracking-wider text-[#f0c020]/90 font-bold">
                  Pick&apos;ems ({split.totalPicks})
                </span>
                <span>{rightPct}%</span>
              </div>
              <div className="h-1.5 rounded-full overflow-hidden bg-black/50 flex">
                <div className="h-full bg-[#3ba55c]" style={{ width: `${leftPct}%` }} />
                <div className="h-full bg-[#6b2d8b]" style={{ width: `${rightPct}%` }} />
              </div>
            </div>
          );
        })()}

        {/* Bottom Timestamp & Matchup CTA */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
          <span className="text-[10px] sm:text-[11px] text-[#c7c5b8] tabular-nums truncate">
            {m.scheduled_at ? (
              <LocalTimestamp iso={m.scheduled_at} includeWeekday />
            ) : (
              <span className="text-[#a6a89e]">Time TBD</span>
            )}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {pickemsEnabled && (
              <Link
                href={`/pickems?season=${encodeURIComponent(selectedSeasonSlug)}${divisionSlug ? `&division=${encodeURIComponent(divisionSlug)}` : ""}`}
                prefetch={false}
                className="xp-btn text-[10px] sm:text-[11px] !px-2 !py-0.5 sm:!py-1 shrink-0"
              >
                <Sparkles className="w-3 h-3 text-[#f0c020] shrink-0" />
                <span>Pick</span>
              </Link>
            )}
            {showMatchup && leftTeam && rightTeam && (
              <Link
                href={matchupStatsHref(selectedSeasonSlug, {
                  teamA: leftTeam.id,
                  teamB: rightTeam.id,
                  matchId: m.id,
                })}
                prefetch={false}
                className="xp-btn text-[10px] sm:text-[11px] !px-2 sm:!px-2.5 !py-0.5 sm:!py-1 shrink-0"
              >
                <Swords className="w-3 h-3 text-white shrink-0" />
                <span>Matchup</span>
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  const UPCOMING_COLLAPSE_LIMIT = 4;
  const HISTORY_COLLAPSE_LIMIT = 6;
  const hasMoreUpcoming = upcomingRoundInfo.matches.length > UPCOMING_COLLAPSE_LIMIT;
  const visibleUpcomingMatches =
    showAllUpcoming || !hasMoreUpcoming
      ? upcomingRoundInfo.matches
      : upcomingRoundInfo.matches.slice(0, UPCOMING_COLLAPSE_LIMIT);
  const hasMoreHistory = historyItems.length > HISTORY_COLLAPSE_LIMIT;
  const visibleHistoryItems =
    showAllHistory || !hasMoreHistory
      ? historyItems
      : historyItems.slice(0, HISTORY_COLLAPSE_LIMIT);

  return (
    <div className="space-y-4">
      {/* Block 1: Primary Upcoming Week / Round Spotlight */}
      <div className="xp-panel p-3 sm:p-4 space-y-2.5 sm:space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
          <div className="flex items-center gap-2 min-w-0">
            <Swords className="w-4 h-4 text-[#f0c020] shrink-0" />
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#f0c020] truncate">
              {upcomingRoundInfo.matches.length > 0
                ? `Up Next — ${upcomingRoundInfo.label} (${upcomingRoundInfo.matches.length})`
                : "Upcoming Matches"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCopyLink}
            className="xp-btn text-[11px] px-2 py-0.5 shrink-0 min-w-[30px]"
            title="Copy shareable link to this schedule"
            aria-label="Copy shareable link to this schedule"
          >
            {copiedLink ? (
              <>
                <Check className="w-3 h-3 text-[#7cd438]" />
                <span className="hidden sm:inline">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span className="hidden sm:inline">Copy Link</span>
              </>
            )}
          </button>
        </div>

        {upcomingRoundInfo.matches.length === 0 ? (
          <div className="xp-inset p-5 text-center text-xs text-[#a6a89e]">
            No upcoming scheduled matches for <strong>{scopeName}</strong> yet.
          </div>
        ) : (
          <>
            <div
              className={`grid gap-2.5 sm:gap-3 ${
                upcomingRoundInfo.matches.length === 1
                  ? "grid-cols-1 max-w-xl"
                  : "grid-cols-1 md:grid-cols-2"
              }`}
            >
              {visibleUpcomingMatches.map((m) => renderSpotlightCard(m))}
            </div>
            {hasMoreUpcoming && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setShowAllUpcoming((v) => !v)}
                  className="xp-btn text-[11px] !px-3 !py-1"
                >
                  {showAllUpcoming ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                      <span>Show Fewer</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Show All {upcomingRoundInfo.matches.length} Matches
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Block 2: Later Schedule Grouped by Week / Round (omits matches already in Up Next) */}
      {groupedSchedule.length > 0 && (
        <div className="xp-panel p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#c89b3c]" />
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#f0c020]">
                Full Schedule ({laterScheduleMatches.length})
              </h2>
            </div>
          </div>

          <div className="space-y-3.5">
            {groupedSchedule.map((grp) => (
              <div key={grp.key} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#c7c5b8]">
                    {grp.label}
                  </span>
                  <span className="text-[10px] font-bold text-[#a6a89e] tabular-nums">
                    {grp.matches.length}{" "}
                    {grp.matches.length === 1 ? "match" : "matches"}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {grp.matches.map((m) => renderScheduledRow(m, false))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Block 3: Complete Match History */}
      <div className="xp-panel p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#f0c020]" />
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#f0c020]">
              Match History ({historyItems.length})
            </h2>
          </div>
        </div>

        {historyItems.length === 0 ? (
          <div className="text-xs text-[#a6a89e] py-2">
            No completed matches recorded for <strong>{scopeName}</strong> yet.
          </div>
        ) : (
          <>
          <div className="space-y-2">
            {visibleHistoryItems.map((item) => {
              if (item.kind === "pending") {
                const m = item.match;
                const { leftTeam, rightTeam } = getOrderedTeams(m, teamById);
                return (
                  <div
                    key={`past-${m.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 md:gap-3 px-2.5 py-2 md:px-4 md:py-2.5 rounded bg-black/35 border border-white/10 text-xs"
                  >
                    <div className="flex items-center gap-2 md:gap-3 min-w-0 flex-1">
                      <span className="w-[72px] md:w-[84px] text-center px-1.5 py-1 rounded bg-white/5 border border-white/15 text-[10px] md:text-[11px] font-extrabold uppercase text-[#a6a89e] shrink-0">
                        Pending
                      </span>
                      <span className="min-w-[64px] md:min-w-[92px] text-center px-1.5 md:px-2.5 py-1 rounded bg-black/60 border border-white/15 text-[10px] md:text-[11px] font-extrabold text-[#c89b3c] tabular-nums shrink-0 whitespace-nowrap">
                        {m.round_label}
                      </span>
                      <div className="flex items-center gap-1.5 min-w-0">
                        {leftTeam?.logo_url && (
                          <img
                            src={leftTeam.logo_url}
                            alt={leftTeam.name}
                            className="w-5 h-5 object-contain shrink-0"
                          />
                        )}
                        <span className="text-xs md:text-sm font-bold text-[#f0ede0] truncate">
                          {leftTeam?.name ?? "TBD"}
                        </span>
                        <span className="text-[10px] font-bold uppercase text-[#7c8078]">
                          vs
                        </span>
                        {rightTeam?.logo_url && (
                          <img
                            src={rightTeam.logo_url}
                            alt={rightTeam.name}
                            className="w-5 h-5 object-contain shrink-0"
                          />
                        )}
                        <span className="text-xs md:text-sm font-bold text-[#f0ede0] truncate">
                          {rightTeam?.name ?? "TBD"}
                        </span>
                      </div>
                      {m.scheduled_at && (
                        <span className="text-xs text-[#a6a89e] hidden md:inline ml-auto tabular-nums">
                          <LocalTimestamp iso={m.scheduled_at} includeWeekday />
                        </span>
                      )}
                    </div>
                  </div>
                );
              }

              const s = item.series;
              const teamAObj = teamByNameLower.get(s.teamA.trim().toLowerCase());
              const teamBObj = teamByNameLower.get(s.teamB.trim().toLowerCase());
              const teamAWon = s.teamAWins > s.teamBWins;
              const teamBWon = s.teamBWins > s.teamAWins;
              const isClickableSeries =
                hasPlayerStats &&
                !s.isManualResult &&
                !s.seriesKey.startsWith("manual:");
              const matchHref = `/stats/match/${encodeURIComponent(
                s.seriesKey
              )}${seasonQuery}`;
              const teamAHref =
                canScout && teamAObj
                  ? `/stats/team/${encodeURIComponent(teamAObj.id)}${seasonQuery}`
                  : null;
              const teamBHref =
                canScout && teamBObj
                  ? `/stats/team/${encodeURIComponent(teamBObj.id)}${seasonQuery}`
                  : null;

              return (
                <div
                  key={s.seriesKey}
                  role={isClickableSeries ? "link" : undefined}
                  tabIndex={isClickableSeries ? 0 : undefined}
                  onClick={
                    isClickableSeries ? () => router.push(matchHref) : undefined
                  }
                  onKeyDown={
                    isClickableSeries
                      ? (e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            router.push(matchHref);
                          }
                        }
                      : undefined
                  }
                  className={`flex flex-wrap items-center justify-between gap-2 md:gap-3 px-2.5 py-2 md:px-4 md:py-2.5 rounded bg-black/35 border border-white/10 text-xs ${
                    isClickableSeries
                      ? "hover:border-[#f0c020]/60 hover:bg-[#f0c020]/5 transition cursor-pointer"
                      : ""
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 min-w-0 flex-1 w-full">
                    <div className="flex items-center justify-between sm:justify-start gap-2 shrink-0">
                      <span className="min-w-[56px] sm:min-w-[64px] lg:min-w-[92px] text-center px-1.5 lg:px-2.5 py-0.5 sm:py-1 rounded bg-black/60 border border-white/15 text-[10px] lg:text-[11px] font-extrabold text-[#c89b3c] tabular-nums shrink-0 whitespace-nowrap">
                        {s.roundLabel}
                      </span>
                      {s.games && s.games.length > 1 && (
                        <span className="sm:hidden text-[10px] font-bold text-[#a6a89e] tabular-nums">
                          {s.games.length} games
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between sm:justify-start gap-2 min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {teamAObj?.logo_url && (
                          <img
                            src={teamAObj.logo_url}
                            alt={s.teamA}
                            className="w-5 h-5 lg:w-6 lg:h-6 object-contain shrink-0"
                          />
                        )}
                        {teamAHref ? (
                          <Link
                            href={teamAHref}
                            prefetch={false}
                            onClick={(e) => e.stopPropagation()}
                            className={`text-xs md:text-sm font-bold hover:text-[#f0c020] hover:underline truncate ${
                              teamAWon ? "text-[#7cd438]" : "text-[#f0ede0]"
                            }`}
                          >
                            {s.teamA}
                          </Link>
                        ) : (
                          <span
                            className={`text-xs md:text-sm font-bold truncate ${
                              teamAWon ? "text-[#7cd438]" : "text-[#f0ede0]"
                            }`}
                          >
                            {s.teamA}
                          </span>
                        )}
                      </div>

                      <span className="px-2 py-0.5 rounded bg-black/60 border border-white/15 text-[11px] font-black text-[#f0ede0] tabular-nums shrink-0">
                        {s.teamAWins} - {s.teamBWins}
                      </span>

                      <div className="flex items-center gap-1.5 min-w-0 justify-end sm:justify-start">
                        {teamBObj?.logo_url && (
                          <img
                            src={teamBObj.logo_url}
                            alt={s.teamB}
                            className="w-5 h-5 lg:w-6 lg:h-6 object-contain shrink-0"
                          />
                        )}
                        {teamBHref ? (
                          <Link
                            href={teamBHref}
                            prefetch={false}
                            onClick={(e) => e.stopPropagation()}
                            className={`text-xs md:text-sm font-bold hover:text-[#f0c020] hover:underline truncate ${
                              teamBWon ? "text-[#7cd438]" : "text-[#f0ede0]"
                            }`}
                          >
                            {s.teamB}
                          </Link>
                        ) : (
                          <span
                            className={`text-xs md:text-sm font-bold truncate ${
                              teamBWon ? "text-[#7cd438]" : "text-[#f0ede0]"
                            }`}
                          >
                            {s.teamB}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="hidden sm:flex items-center justify-end gap-3 lg:gap-4 shrink-0">
                      {s.games && s.games.length > 1 ? (
                        <span className="text-[11px] font-bold text-[#a6a89e] tabular-nums">
                          {s.games.length} games
                        </span>
                      ) : (
                        <>
                          {s.teamAChamps.length > 0 && s.teamBChamps.length > 0 && (
                            <div className="hidden xl:flex items-center gap-2 shrink-0">
                              <div className="flex items-center gap-0.5">
                                {s.teamAChamps.map((champ, cIdx) => (
                                  <img
                                    key={`${s.seriesKey}-a-${champ}-${cIdx}`}
                                    src={getChampionIconUrl(champ, ddVersion)}
                                    alt={champ}
                                    title={champ}
                                    className="w-6 h-6 rounded border border-white/15 bg-black/60 object-cover"
                                  />
                                ))}
                              </div>
                              <span className="text-[10px] font-bold uppercase text-[#7c8078]">
                                vs
                              </span>
                              <div className="flex items-center gap-0.5">
                                {s.teamBChamps.map((champ, cIdx) => (
                                  <img
                                    key={`${s.seriesKey}-b-${champ}-${cIdx}`}
                                    src={getChampionIconUrl(champ, ddVersion)}
                                    alt={champ}
                                    title={champ}
                                    className="w-6 h-6 rounded border border-white/15 bg-black/60 object-cover"
                                  />
                                ))}
                              </div>
                            </div>
                          )}
                          {(s.teamAKills > 0 || s.teamBKills > 0) && (
                            <span
                              className="w-[62px] text-center text-xs font-extrabold text-[#e8e6dc] tabular-nums shrink-0"
                              title="Team Kills"
                            >
                              {s.teamAKills} - {s.teamBKills}
                            </span>
                          )}
                          {s.avgDurationSec > 0 && (
                            <span className="w-[44px] text-right text-xs text-[#a6a89e] tabular-nums shrink-0">
                              {formatDurationClock(s.avgDurationSec)}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Multi-game series per-game breakdown (Bo3 / Bo5) */}
                  {s.games && s.games.length > 1 && (
                    <div className="w-full mt-1.5 pt-1.5 border-t border-white/10 space-y-1">
                      {s.games.map((g) => {
                        const aWonGame =
                          g.winnerTeam.trim().toLowerCase() ===
                          s.teamA.trim().toLowerCase();
                        return (
                          <div
                            key={g.gameId}
                            className="flex items-center justify-between sm:grid sm:grid-cols-[1fr_auto_1fr] gap-2 lg:gap-4 px-2.5 py-1 rounded bg-black/30 border border-white/[0.06]"
                          >
                            <div className="flex items-center gap-1.5 justify-start min-w-0">
                              <span className="w-[22px] text-[10px] font-extrabold uppercase text-[#a6a89e] tabular-nums shrink-0">
                                G{g.gameNumber}
                              </span>
                              <span className="text-[11px] font-bold text-[#7cd438] truncate">
                                {aWonGame ? s.teamA : s.teamB}
                              </span>
                            </div>

                            <div className="hidden sm:flex items-center justify-center gap-2">
                              <div className="flex items-center gap-1 shrink-0">
                                {g.teamAChamps.map((champ, cIdx) => (
                                  <img
                                    key={`${g.gameId}-a-${champ}-${cIdx}`}
                                    src={getChampionIconUrl(champ, ddVersion)}
                                    alt={champ}
                                    title={champ}
                                    className="w-6 h-6 lg:w-7 lg:h-7 rounded border border-white/20 bg-black/60 object-cover"
                                  />
                                ))}
                              </div>
                              {g.teamBChamps.length > 0 && (
                                <div className="hidden lg:flex items-center gap-2 shrink-0">
                                  <span className="text-[10px] font-bold uppercase text-[#7c8078]">
                                    vs
                                  </span>
                                  <div className="flex items-center gap-1 opacity-85">
                                    {g.teamBChamps.map((champ, cIdx) => (
                                      <img
                                        key={`${g.gameId}-b-${champ}-${cIdx}`}
                                        src={getChampionIconUrl(champ, ddVersion)}
                                        alt={champ}
                                        title={champ}
                                        className="w-7 h-7 rounded border border-white/10 bg-black/60 object-cover"
                                      />
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center justify-end gap-2.5 lg:gap-5 shrink-0">
                              <span className="w-[54px] lg:w-[80px] text-center text-[11px] lg:text-xs font-extrabold text-[#e8e6dc] tabular-nums shrink-0">
                                {g.teamAKills} - {g.teamBKills}
                              </span>
                              <span className="w-[42px] lg:w-[56px] text-right text-[11px] lg:text-xs text-[#a6a89e] tabular-nums shrink-0">
                                {formatDurationClock(g.durationSec)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {hasMoreHistory && (
            <div className="flex justify-center pt-1.5">
              <button
                type="button"
                onClick={() => setShowAllHistory((v) => !v)}
                className="xp-btn text-[11px] !px-3 !py-1"
              >
                {showAllHistory ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                    <span>Show Recent Matches</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                    <span>Show All Match History ({historyItems.length})</span>
                  </>
                )}
              </button>
            </div>
          )}
          </>
        )}
      </div>
    </div>
  );
}
