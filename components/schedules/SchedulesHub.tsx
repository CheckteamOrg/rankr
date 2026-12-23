"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LocalTimestamp } from "@/components/LocalTimestamp";
import { RetroWindow } from "@/components/RetroWindow";
import { ArchivedSeasonBanner } from "@/components/ArchivedSeasonBanner";
import { DivisionScheduleView } from "@/components/schedules/DivisionScheduleView";
import { resolveSeasonFeatures } from "@/utils/seasonFeatures";
import type {
  MatchHubPlayedSeries,
  MatchHubPlayerKeyMap,
  MatchHubTeamStatInfo,
} from "@/components/schedules/scheduleTypes";
export type {
  MatchHubPlayedSeries,
  MatchHubPlayerKeyMap,
  MatchHubSeriesGame,
  MatchHubTeamStatInfo,
} from "@/components/schedules/scheduleTypes";
import {
  CAPTAIN_ICON,
  getRoleMeta,
  normalizeRoster,
  type LeagueRole,
} from "@/utils/roles";
import { getChampionIconUrl } from "@/utils/riotApi";
import { resolveEffectiveTheme } from "@/utils/themes";
import { matchupStatsHref } from "@/utils/statsLinks";
import {
  deriveWeekGroupsFromSchedule,
  resolveWeekGroupsForDivision,
} from "@/utils/weeklySpotlight";
import { parsePlayoffRoundKey, playoffLabelsMatch } from "@/utils/playoffRounds";
import {
  setPreferredDivisionCookie,
  setPreferredTeamCookie,
} from "@/utils/visitorPreferences";
import type {
  Division,
  DivisionTheme,
  Season,
  SeasonMatch,
  Team,
  TournamentCode,
} from "@/types/database";
import {
  Award,
  Calendar,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  History,
  KeyRound,
  Search,
  Swords,
  Users,
} from "lucide-react";

function formatSeedRecord(stat: MatchHubTeamStatInfo): string {
  const seedPart = stat.seed != null ? `#${stat.seed} Seed · ` : "";
  return `${seedPart}${stat.wins}-${stat.losses} Record`;
}

function getMyMatchSide(
  m: SeasonMatch,
  myTeamId: string
): {
  label: string;
  shortLabel: string;
  tone: "blue" | "red" | "tbd";
  title: string;
} {
  const isSeries = (m.best_of ?? 1) > 1;
  if (!m.game1_blue_team_id) {
    return {
      label: "Side TBD",
      shortLabel: "Side TBD",
      tone: "tbd",
      title: isSeries
        ? "Game 1 side selection has not been confirmed yet"
        : "Side assignment has not been confirmed yet",
    };
  }
  if (m.game1_blue_team_id === myTeamId) {
    return {
      label: isSeries ? "G1 Blue Side" : "Blue Side",
      shortLabel: isSeries ? "G1 Blue" : "Blue",
      tone: "blue",
      title: isSeries
        ? "Your team starts on Blue Side in Game 1"
        : "Your team is on Blue Side",
    };
  }
  return {
    label: isSeries ? "G1 Red Side" : "Red Side",
    shortLabel: isSeries ? "G1 Red" : "Red",
    tone: "red",
    title: isSeries
      ? "Your team starts on Red Side in Game 1"
      : "Your team is on Red Side",
  };
}

function getSideBadgeClasses(tone: "blue" | "red" | "tbd"): string {
  if (tone === "blue") {
    return "bg-[#3b82f6]/15 border-[#3b82f6]/40 text-[#93c5fd]";
  }
  if (tone === "red") {
    return "bg-[#ef4444]/15 border-[#ef4444]/40 text-[#fca5a5]";
  }
  return "bg-white/5 border-white/15 text-[#a6a89e]";
}

function getScheduledMatchupParams(
  m: SeasonMatch,
  fallbackA: string,
  fallbackB: string
): { teamA: string; teamB: string; matchId: string } {
  const g1Blue = m.game1_blue_team_id;
  if (g1Blue && (g1Blue === m.team_a_id || g1Blue === m.team_b_id)) {
    const other = g1Blue === m.team_a_id ? m.team_b_id : m.team_a_id;
    return {
      teamA: g1Blue,
      teamB: other ?? fallbackB,
      matchId: m.id,
    };
  }
  return {
    teamA: m.team_a_id ?? fallbackA,
    teamB: m.team_b_id ?? fallbackB,
    matchId: m.id,
  };
}

function formatDurationClock(sec: number): string {
  if (!sec || sec <= 0) return "—";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

interface SchedulesHubProps {
  seasons: Season[];
  selectedSeasonSlug: string;
  divisions: Division[];
  teams: Team[];
  accessibleTeamIds: string[];
  codeAccessTeamIds: string[];
  defaultTeamId?: string;
  defaultDivisionId?: string;
  matches: SeasonMatch[];
  initialCodes: TournamentCode[];
  teamStatsMap: Record<string, MatchHubTeamStatInfo>;
  playerKeyByName: MatchHubPlayerKeyMap;
  playedSeries?: MatchHubPlayedSeries[];
  ddVersion?: string;
  divisionThemes?: DivisionTheme[];
  isOperatorOrAdmin?: boolean;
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
}

export function SchedulesHub({
  seasons,
  selectedSeasonSlug,
  divisions,
  teams,
  accessibleTeamIds,
  codeAccessTeamIds,
  defaultTeamId,
  defaultDivisionId,
  matches,
  initialCodes,
  teamStatsMap,
  playerKeyByName,
  playedSeries = [],
  ddVersion = "16.24.1",
  divisionThemes = [],
  pickemsEnabled = false,
  pickemSplitsByMatchId = {},
}: SchedulesHubProps) {
  const router = useRouter();
  const accessibleTeams = useMemo(
    () => teams.filter((t) => accessibleTeamIds.includes(t.id)),
    [teams, accessibleTeamIds]
  );
  const codeAccessSet = useMemo(
    () => new Set(codeAccessTeamIds),
    [codeAccessTeamIds]
  );

  const [selectedTeamId, setSelectedTeamId] = useState<string>(() =>
    defaultTeamId && accessibleTeams.some((t) => t.id === defaultTeamId)
      ? defaultTeamId
      : ""
  );
  const [selectedDivisionId, setSelectedDivisionId] = useState<string>(() => {
    if (defaultTeamId) {
      const t = accessibleTeams.find((x) => x.id === defaultTeamId);
      if (t) return t.division_id ?? "";
    }
    if (defaultDivisionId && divisions.some((d) => d.id === defaultDivisionId)) {
      return defaultDivisionId;
    }
    return divisions[0]?.id ?? "";
  });
  const [showPastSeasons, setShowPastSeasons] = useState(
    () =>
      seasons.filter((s) => !s.is_archived).length === 0 ||
      seasons.some((s) => s.slug === selectedSeasonSlug && s.is_archived)
  );

  useEffect(() => {
    const nextTeam =
      defaultTeamId && accessibleTeams.some((t) => t.id === defaultTeamId)
        ? defaultTeamId
        : "";
    setSelectedTeamId(nextTeam);
    if (nextTeam) {
      const t = accessibleTeams.find((x) => x.id === nextTeam);
      if (t) setSelectedDivisionId(t.division_id ?? "");
    } else if (
      defaultDivisionId &&
      divisions.some((d) => d.id === defaultDivisionId)
    ) {
      setSelectedDivisionId(defaultDivisionId);
    } else if (divisions[0]) {
      setSelectedDivisionId(divisions[0].id);
    }
  }, [defaultTeamId, defaultDivisionId, accessibleTeams, divisions]);
  const [codes, setCodes] = useState<TournamentCode[]>(initialCodes);
  const [generatingKey, setGeneratingKey] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [copiedHubLink, setCopiedHubLink] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [openDropdown, setOpenDropdown] = useState<
    "season" | "division" | "team" | null
  >(null);
  const [lobbyCodesOpen, setLobbyCodesOpen] = useState(false);
  const selectorContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLobbyCodesOpen(false);
  }, [selectedTeamId]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        selectorContainerRef.current &&
        !selectorContainerRef.current.contains(e.target as Node)
      ) {
        setOpenDropdown(null);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const myTeam = selectedTeamId
    ? accessibleTeams.find((t) => t.id === selectedTeamId) ?? null
    : null;

  const teamById = useMemo(
    () => new Map(teams.map((t) => [t.id, t])),
    [teams]
  );
  const divisionById = useMemo(
    () => new Map(divisions.map((d) => [d.id, d])),
    [divisions]
  );
  const seasonById = useMemo(
    () => new Map(seasons.map((s) => [s.id, s])),
    [seasons]
  );

  const activeSeason = useMemo(
    () => seasons.find((s) => s.slug === selectedSeasonSlug) ?? seasons[0] ?? null,
    [seasons, selectedSeasonSlug]
  );

  if (accessibleTeams.length === 0 && matches.length === 0) {
    return (
      <div className="space-y-4">
        {seasons.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            {seasons.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() =>
                  router.push(`/schedules?season=${encodeURIComponent(s.slug)}`)
                }
                className={`xp-btn text-xs ${
                  s.slug === selectedSeasonSlug ? "xp-btn-primary" : ""
                }`}
              >
                {s.name}
                {s.is_archived ? " (Past)" : ""}
              </button>
            ))}
          </div>
        )}
        <RetroWindow title="Season Schedule" theme="scdl">
          <div className="p-6 text-center text-xs text-[#a6a89e]">
            No active teams or scheduled matches found for this season.
          </div>
        </RetroWindow>
      </div>
    );
  }

  const canManageCodes = myTeam ? codeAccessSet.has(myTeam.id) : false;

  const myDiv =
    (myTeam && myTeam.division_id ? divisionById.get(myTeam.division_id) : null) ??
    divisionById.get(selectedDivisionId) ??
    divisions[0] ??
    null;
  const mySeason = (myDiv ? seasonById.get(myDiv.season_id) : null) ?? activeSeason;
  const mySeasonLeague = mySeason?.leagues
    ? Array.isArray(mySeason.leagues)
      ? mySeason.leagues[0]
      : mySeason.leagues
    : null;
  const divTheme = resolveEffectiveTheme({
    divisionThemeKey: myDiv?.theme_key,
    seasonThemeKey: mySeason?.theme_key,
    leagueThemeKey: (mySeasonLeague as { theme_key?: string | null } | null)?.theme_key,
    themes: divisionThemes,
  });
  const windowTheme =
    divTheme.key === "baron" || divTheme.key === "dragon"
      ? divTheme.key
      : "scdl";
  const seasonQuery = mySeason?.slug
    ? `?season=${encodeURIComponent(mySeason.slug)}`
    : "";

  const myTeamNameLower = myTeam ? myTeam.name.trim().toLowerCase() : "";
  const teamByNameLower = new Map(
    teams.map((t) => [t.name.trim().toLowerCase(), t])
  );

  function findPlayedSeriesForMatch(
    m: SeasonMatch
  ): MatchHubPlayedSeries | null {
    const tA = m.team_a_id
      ? teamById.get(m.team_a_id)?.name.trim().toLowerCase()
      : null;
    const tB = m.team_b_id
      ? teamById.get(m.team_b_id)?.name.trim().toLowerCase()
      : null;
    if (!tA || !tB) return null;
    const candidates = playedSeries.filter((s) => {
      const sA = s.teamA.trim().toLowerCase();
      const sB = s.teamB.trim().toLowerCase();
      const teamsMatch = (sA === tA && sB === tB) || (sA === tB && sB === tA);
      if (!teamsMatch) return false;
      if ((m.stage === "playoffs") !== s.isPlayoffs) return false;
      if (m.stage === "playoffs") {
        if (playoffLabelsMatch(m.round_label, s.roundLabel)) return true;
        const mKey = parsePlayoffRoundKey(m.round_label);
        const sKey = parsePlayoffRoundKey(s.roundLabel);
        if (mKey && sKey && mKey !== sKey) return false;
        if (m.scheduled_at) {
          const ts = Date.parse(m.scheduled_at);
          if (!Number.isNaN(ts) && ts > Date.now()) return false;
        }
        return true;
      }
      const mRound = s.roundLabel.match(/(\d+)/);
      const sRoundNum = mRound ? Number(mRound[1]) : null;
      if (sRoundNum !== null) {
        return sRoundNum === m.round_number;
      }
      if (m.scheduled_at) {
        const ts = Date.parse(m.scheduled_at);
        if (!Number.isNaN(ts) && ts > Date.now()) return false;
      }
      return true;
    });
    return candidates[0] ?? null;
  }

  const myMatches = myTeam
    ? matches
        .filter((m) => m.team_a_id === myTeam.id || m.team_b_id === myTeam.id)
        .sort((a, b) => {
          if (a.stage !== b.stage) return a.stage === "regular" ? -1 : 1;
          if (a.scheduled_at && b.scheduled_at) {
            const diff = Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at);
            if (!Number.isNaN(diff) && diff !== 0) return diff;
          } else if (a.scheduled_at && !b.scheduled_at) {
            return -1;
          } else if (!a.scheduled_at && b.scheduled_at) {
            return 1;
          }
          return a.round_number - b.round_number;
        })
    : [];

  function isMatchPastOrDone(m: SeasonMatch, idx: number): boolean {
    if (m.status === "completed") return true;
    if (findPlayedSeriesForMatch(m)) return true;
    if (m.scheduled_at) {
      const start = Date.parse(m.scheduled_at);
      if (!Number.isNaN(start)) {
        const nextDated = myMatches.slice(idx + 1).find((n) => n.scheduled_at);
        const nextStart = nextDated?.scheduled_at
          ? Date.parse(nextDated.scheduled_at)
          : null;
        let expiry = start + SIX_HOURS_MS;
        if (nextStart !== null && !Number.isNaN(nextStart)) {
          expiry =
            nextStart - SIX_HOURS_MS > start
              ? Math.min(start + SIX_HOURS_MS, nextStart - SIX_HOURS_MS)
              : nextStart;
        }
        if (Date.now() > expiry) {
          return true;
        }
      }
    }
    return false;
  }

  const upcomingMatches = myMatches.filter(
    (m, idx) => !isMatchPastOrDone(m, idx)
  );

  const nextMatch = upcomingMatches[0] ?? null;

  const nextWeekMatchIds = (() => {
    const ids = new Set<string>();
    if (!nextMatch) return ids;
    ids.add(nextMatch.id);
    const activeSeasonObj = seasons.find((s) => s.slug === selectedSeasonSlug);
    const customGroups = resolveWeekGroupsForDivision(
      activeSeasonObj?.stats_week_groups,
      nextMatch.division_id
    );
    const divScheduleMatches = matches.filter(
      (m) => m.division_id === nextMatch.division_id
    );
    const weekGroups =
      customGroups.length > 0
        ? customGroups
        : deriveWeekGroupsFromSchedule(
            (divScheduleMatches.length > 0 ? divScheduleMatches : matches).map(
              (m) => ({
                division_id: m.division_id,
                stage: m.stage,
                round_number: m.round_number,
                scheduled_at: m.scheduled_at,
              })
            )
          );
    const nextStage = nextMatch.stage === "playoffs" ? "playoffs" : "regular";
    const matchingGroup = weekGroups.find(
      (g) => g.stage === nextStage && g.rounds.includes(nextMatch.round_number)
    );
    if (matchingGroup) {
      for (const m of upcomingMatches) {
        const mStage = m.stage === "playoffs" ? "playoffs" : "regular";
        if (mStage === matchingGroup.stage && matchingGroup.rounds.includes(m.round_number)) {
          ids.add(m.id);
        }
      }
    } else if (nextMatch.scheduled_at) {
      const baseTime = new Date(nextMatch.scheduled_at).getTime();
      for (const m of upcomingMatches) {
        if (!m.scheduled_at) continue;
        if (Math.abs(new Date(m.scheduled_at).getTime() - baseTime) <= 48 * 60 * 60 * 1000) {
          ids.add(m.id);
        }
      }
    }
    return ids;
  })();

  const myPlayedSeries = myTeam
    ? playedSeries
        .filter(
          (s) =>
            s.teamA.trim().toLowerCase() === myTeamNameLower ||
            s.teamB.trim().toLowerCase() === myTeamNameLower
        )
        .sort((a, b) => {
          if (a.isPlayoffs !== b.isPlayoffs) return a.isPlayoffs ? -1 : 1;
          return b.roundOrder - a.roundOrder;
        })
    : [];
  const pastUnlinkedMatches: SeasonMatch[] = [];
  myMatches.forEach((m, idx) => {
    if (!isMatchPastOrDone(m, idx)) return;
    if (!findPlayedSeriesForMatch(m)) {
      pastUnlinkedMatches.push(m);
    }
  });
  pastUnlinkedMatches.sort((a, b) => {
    if (a.scheduled_at && b.scheduled_at) {
      return Date.parse(b.scheduled_at) - Date.parse(a.scheduled_at);
    }
    return b.round_number - a.round_number;
  });
  const historyCount = myPlayedSeries.length + pastUnlinkedMatches.length;

  const historyItems = [
    ...myPlayedSeries.map((s) => ({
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

  const myRoster = myTeam ? normalizeRoster(myTeam.roster, myTeam.captain) : [];
  const myStat = myTeam ? teamStatsMap[myTeam.id] : undefined;

  function resolveOpponent(match: SeasonMatch): Team | null {
    if (!myTeam) return null;
    const oppId =
      match.team_a_id === myTeam.id ? match.team_b_id : match.team_a_id;
    return oppId ? teamById.get(oppId) ?? null : null;
  }

  const mySeasonFeatures = resolveSeasonFeatures(mySeason);
  const canScout = mySeasonFeatures.playerStats || mySeasonFeatures.scouting;
  const hasPlayerStats = mySeasonFeatures.playerStats;
  const hasStandings = mySeasonFeatures.standings;

  function resolvePlayerHref(name: string): string | null {
    if (!canScout) return null;
    const clean = name.trim().toLowerCase();
    const key = playerKeyByName[clean] ?? playerKeyByName[clean.split("#")[0]];
    return key
      ? `/stats/player/${encodeURIComponent(key)}${seasonQuery}`
      : null;
  }

  async function handleGenerateCode(matchId: string, gameNumber: number) {
    const opKey = `${matchId}-${gameNumber}`;
    setGeneratingKey(opKey);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/matches/tournament-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matchId, gameNumber }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        codeRow?: TournamentCode;
        error?: string;
      };
      if (!res.ok || !json.codeRow) {
        throw new Error(json.error || `Failed (${res.status})`);
      }
      setCodes((prev) => {
        const filtered = prev.filter(
          (c) => !(c.match_id === matchId && c.game_number === gameNumber)
        );
        return [...filtered, json.codeRow!];
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to generate tournament code"
      );
    } finally {
      setGeneratingKey(null);
    }
  }

  function handleCopyCode(code: string) {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1800);
  }

  function selectTeamAndSyncUrl(teamId: string) {
    setSelectedTeamId(teamId);
    setPreferredTeamCookie(teamId);
    const selectedTeamObj = teamById.get(teamId);
    if (selectedTeamObj) {
      setSelectedDivisionId(selectedTeamObj.division_id ?? "");
    }
    const selectedDivObj = selectedTeamObj?.division_id
      ? divisionById.get(selectedTeamObj.division_id)
      : undefined;
    if (selectedDivObj?.slug) {
      setPreferredDivisionCookie(selectedDivObj.slug);
    }
    if (typeof window !== "undefined") {
      const slug = mySeason?.slug ?? selectedSeasonSlug;
      const params = new URLSearchParams();
      if (slug) params.set("season", slug);
      params.set("team", teamId);
      window.history.replaceState(null, "", `/schedules?${params.toString()}`);
    }
  }

  function selectDivisionScheduleAndSyncUrl(divisionId: string) {
    setSelectedTeamId("");
    if (divisionId) {
      setSelectedDivisionId(divisionId);
      const divObj = divisionById.get(divisionId);
      if (divObj?.slug) {
        setPreferredDivisionCookie(divObj.slug);
      }
    }
    if (typeof window !== "undefined") {
      const slug = mySeason?.slug ?? selectedSeasonSlug;
      const divObj = divisionId ? divisionById.get(divisionId) : myDiv;
      const params = new URLSearchParams();
      if (slug) params.set("season", slug);
      if (availableDivisions.length > 1 && divObj?.slug) {
        params.set("division", divObj.slug);
      } else {
        params.set("team", "all");
      }
      window.history.replaceState(null, "", `/schedules?${params.toString()}`);
    }
  }

  function handleCopyHubLink() {
    if (typeof window === "undefined") return;
    const slug = mySeason?.slug ?? selectedSeasonSlug;
    const params = new URLSearchParams();
    if (slug) params.set("season", slug);
    if (myTeam) {
      params.set("team", myTeam.id);
    } else if (availableDivisions.length > 1 && myDiv?.slug) {
      params.set("division", myDiv.slug);
    } else {
      params.set("team", "all");
    }
    const url = `${window.location.origin}/schedules?${params.toString()}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedHubLink(true);
    setTimeout(() => setCopiedHubLink(false), 1800);
  }

  const nextOpponent = nextMatch ? resolveOpponent(nextMatch) : null;
  const nextOppRoster = nextOpponent
    ? normalizeRoster(nextOpponent.roster, nextOpponent.captain)
    : [];
  const nextOppStat = nextOpponent ? teamStatsMap[nextOpponent.id] : undefined;

  const availableDivisions = divisions.filter((d) =>
    accessibleTeams.some((t) => t.division_id === d.id)
  );
  const activeDivId = myTeam?.division_id ?? myDiv?.id ?? "";
  const divFilteredTeams =
    availableDivisions.length > 1 && activeDivId
      ? accessibleTeams.filter((t) => t.division_id === activeDivId)
      : accessibleTeams;
  const isMultiDivision = availableDivisions.length > 1;
  const divisionScheduleLabel = isMultiDivision
    ? "Division Schedule"
    : "Season Schedule";
  const windowTitle = myTeam ? "Team Schedule" : divisionScheduleLabel;

  const divTeamIdSet = new Set(divFilteredTeams.map((t) => t.id));
  const scopeMatches =
    isMultiDivision && activeDivId
      ? matches.filter(
          (m) =>
            m.division_id === activeDivId ||
            m.division_id === null ||
            (m.team_a_id != null && divTeamIdSet.has(m.team_a_id)) ||
            (m.team_b_id != null && divTeamIdSet.has(m.team_b_id))
        )
      : matches;
  const scopeTeamNamesLower = new Set(
    divFilteredTeams.map((t) => t.name.trim().toLowerCase())
  );
  const scopePlayedSeries =
    isMultiDivision && scopeTeamNamesLower.size > 0
      ? playedSeries.filter(
          (s) =>
            scopeTeamNamesLower.has(s.teamA.trim().toLowerCase()) ||
            scopeTeamNamesLower.has(s.teamB.trim().toLowerCase())
        )
      : playedSeries;
  const scopeWeekGroups = (() => {
    const activeSeasonObj = seasons.find((s) => s.slug === selectedSeasonSlug);
    const customGroups = resolveWeekGroupsForDivision(
      activeSeasonObj?.stats_week_groups,
      activeDivId || null
    );
    if (customGroups.length > 0) return customGroups;
    return deriveWeekGroupsFromSchedule(
      scopeMatches.map((m) => ({
        division_id: m.division_id,
        stage: m.stage,
        round_number: m.round_number,
        scheduled_at: m.scheduled_at,
      }))
    );
  })();
  const activeSeasonLeague = mySeason
    ? Array.isArray(mySeason.leagues)
      ? mySeason.leagues[0]
      : (mySeason.leagues as
          | {
              name?: string;
              short_name?: string;
              logo_url?: string | null;
            }
          | null
          | undefined)
    : null;
  const activeLeagueName = activeSeasonLeague?.name ?? "League";
  const activeLeagueShortName =
    activeSeasonLeague?.short_name ?? activeLeagueName;
  const activeLeagueLogo = activeSeasonLeague?.logo_url ?? null;
  const activeDivLogo = myDiv?.logo_url ?? divTheme.default_logo_url ?? null;

  return (
    <div className="space-y-4">
      {mySeason?.is_archived && (
        <ArchivedSeasonBanner
          seasonSlug={mySeason.slug}
          seasonName={mySeason.name}
          leagueShortName={activeLeagueShortName}
          activePage="schedules"
          enabledFeatures={resolveSeasonFeatures(mySeason)}
          runbackAvailable={Boolean(
            mySeason.runback_enabled &&
              resolveSeasonFeatures(mySeason).playerStats &&
              playedSeries.some((s) => !s.isManualResult)
          )}
        />
      )}
      {/* Consensus/Stats-Style Season, Division & Team Selectors */}
      <div
        ref={selectorContainerRef}
        className={`grid grid-cols-1 ${
          availableDivisions.length === 0 ? "sm:grid-cols-2" : "sm:grid-cols-3"
        } gap-2.5 sm:gap-3`}
      >
        {/* Season Selector Card */}
        <div className="relative">
          {seasons.length > 1 ? (
            <>
              <button
                type="button"
                onClick={() =>
                  setOpenDropdown((prev) =>
                    prev === "season" ? null : "season"
                  )
                }
                className="w-full text-left rounded-xl border border-white/15 bg-[#151d1a]/95 hover:border-[#c89b3c]/70 px-3.5 py-3 flex items-center justify-between gap-3 transition shadow-md cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {activeLeagueLogo ? (
                    <img
                      src={activeLeagueLogo}
                      alt={activeLeagueName}
                      className="w-10 h-10 object-contain shrink-0"
                    />
                  ) : (
                    <Award className="w-9 h-9 text-[#f0c020] shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e] truncate">
                      {activeLeagueName}
                    </div>
                    <div className="text-sm font-extrabold text-white truncate">
                      {mySeason?.name ?? "Season"}
                    </div>
                  </div>
                </div>
                <ChevronDown className="w-4 h-4 text-[#c89b3c] shrink-0" />
              </button>
              {openDropdown === "season" && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-xl border border-[#c89b3c]/60 bg-[#121816] shadow-2xl p-1.5 max-h-72 overflow-y-auto space-y-1">
                  {seasons
                    .filter((s) => !s.is_archived)
                    .map((s) => {
                      const lObj = Array.isArray(s.leagues)
                        ? s.leagues[0]
                        : (s.leagues as
                            | {
                                name?: string;
                                short_name?: string;
                                logo_url?: string | null;
                              }
                            | null
                            | undefined);
                      const isSelected = s.slug === selectedSeasonSlug;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            setOpenDropdown(null);
                            if (!isSelected) {
                              router.push(
                                `/schedules?season=${encodeURIComponent(s.slug)}`
                              );
                            }
                          }}
                          className={`w-full text-left rounded-lg px-2.5 py-2 flex items-center gap-2.5 transition cursor-pointer ${
                            isSelected
                              ? "bg-[#2a2210] border border-[#c89b3c]/70 text-[#f0c020]"
                              : "hover:bg-white/5 text-[#e8e5d8]"
                          }`}
                        >
                          {lObj?.logo_url ? (
                            <img
                              src={lObj.logo_url}
                              alt={lObj.name ?? "League"}
                              className="w-7 h-7 object-contain shrink-0"
                            />
                          ) : (
                            <Award className="w-6 h-6 text-[#f0c020] shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] uppercase font-bold text-[#a6a89e] truncate">
                              {lObj?.name ?? "League"}
                            </div>
                            <div className="text-xs font-bold truncate">
                              {s.name}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  {(() => {
                    const archivedSeasons = seasons.filter((s) => s.is_archived);
                    if (archivedSeasons.length === 0) return null;
                    return (
                      <div className="pt-1 mt-1 border-t border-white/10">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowPastSeasons((prev) => !prev);
                          }}
                          className="w-full text-left rounded-lg px-2.5 py-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#a6a89e] hover:bg-white/5 hover:text-[#f0c020] transition cursor-pointer"
                        >
                          <span>Past Seasons ({archivedSeasons.length})</span>
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform ${
                              showPastSeasons ? "rotate-180" : ""
                            }`}
                          />
                        </button>
                        {showPastSeasons && (
                          <div className="mt-1 space-y-1 pl-1">
                            {archivedSeasons.map((s) => {
                              const lObj = Array.isArray(s.leagues)
                                ? s.leagues[0]
                                : (s.leagues as
                                    | {
                                        name?: string;
                                        short_name?: string;
                                        logo_url?: string | null;
                                      }
                                    | null
                                    | undefined);
                              const isSelected = s.slug === selectedSeasonSlug;
                              return (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => {
                                    setOpenDropdown(null);
                                    if (!isSelected) {
                                      router.push(
                                        `/schedules?season=${encodeURIComponent(s.slug)}`
                                      );
                                    }
                                  }}
                                  className={`w-full text-left rounded-lg px-2.5 py-2 flex items-center gap-2.5 transition cursor-pointer ${
                                    isSelected
                                      ? "bg-[#2a2210] border border-[#c89b3c]/70 text-[#f0c020]"
                                      : "hover:bg-white/5 text-[#e8e5d8]"
                                  }`}
                                >
                                  {lObj?.logo_url ? (
                                    <img
                                      src={lObj.logo_url}
                                      alt={lObj.name ?? "League"}
                                      className="w-7 h-7 object-contain shrink-0"
                                    />
                                  ) : (
                                    <Award className="w-6 h-6 text-[#f0c020] shrink-0" />
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[10px] uppercase font-bold text-[#a6a89e] truncate">
                                      {lObj?.name ?? "League"}
                                    </div>
                                    <div className="text-xs font-bold truncate">
                                      {s.name}
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}
            </>
          ) : (
            <div className="w-full rounded-xl border border-white/15 bg-[#151d1a]/95 px-3.5 py-3 flex items-center gap-3 shadow-md">
              {activeLeagueLogo ? (
                <img
                  src={activeLeagueLogo}
                  alt={activeLeagueName}
                  className="w-10 h-10 object-contain shrink-0"
                />
              ) : (
                <Award className="w-9 h-9 text-[#f0c020] shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e] truncate">
                  {activeLeagueName}
                </div>
                <div className="text-sm font-extrabold text-white truncate">
                  {mySeason?.name ?? "Season"}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Division Selector Card (hidden for divisionless seasons) */}
        {availableDivisions.length > 0 && (
        <div className="relative">
          {availableDivisions.length > 1 ? (
            <>
              <button
                type="button"
                onClick={() =>
                  setOpenDropdown((prev) =>
                    prev === "division" ? null : "division"
                  )
                }
                style={{ borderColor: `${divTheme.primary_color}88` }}
                className="w-full text-left rounded-xl border bg-[#151d1a]/95 hover:brightness-110 px-3.5 py-3 flex items-center justify-between gap-3 transition shadow-md cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {activeDivLogo ? (
                    <img
                      src={activeDivLogo}
                      alt={myDiv?.name ?? "Division"}
                      className="w-10 h-10 object-contain shrink-0"
                    />
                  ) : (
                    <Users className="w-8 h-8 text-[#c89b3c] shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e]">
                      Division
                    </div>
                    <div
                      className="text-sm font-extrabold truncate"
                      style={{ color: divTheme.accent_text_color }}
                    >
                      {myDiv?.name ?? "Division"}
                    </div>
                  </div>
                </div>
                <ChevronDown
                  className="w-4 h-4 shrink-0"
                  style={{ color: divTheme.accent_text_color }}
                />
              </button>
              {openDropdown === "division" && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-xl border border-[#c89b3c]/60 bg-[#121816] shadow-2xl p-1.5 max-h-72 overflow-y-auto space-y-1">
                  {availableDivisions.map((d) => {
                    const dTheme = resolveEffectiveTheme({
                      divisionThemeKey: d.theme_key,
                      seasonThemeKey: mySeason?.theme_key,
                      leagueThemeKey: (
                        mySeasonLeague as { theme_key?: string | null } | null
                      )?.theme_key,
                      themes: divisionThemes,
                    });
                    const dLogo = d.logo_url ?? dTheme.default_logo_url ?? null;
                    const isSelected = d.id === activeDivId;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          setOpenDropdown(null);
                          if (!myTeam) {
                            selectDivisionScheduleAndSyncUrl(d.id);
                          } else {
                            const firstTeam = accessibleTeams.find(
                              (t) => t.division_id === d.id
                            );
                            if (firstTeam) selectTeamAndSyncUrl(firstTeam.id);
                            else selectDivisionScheduleAndSyncUrl(d.id);
                          }
                        }}
                        className={`w-full text-left rounded-lg px-2.5 py-2 flex items-center gap-2.5 transition cursor-pointer ${
                          isSelected
                            ? "bg-[#2a2210] border border-[#c89b3c]/70"
                            : "hover:bg-white/5"
                        }`}
                      >
                        {dLogo && (
                          <img
                            src={dLogo}
                            alt={d.name}
                            className="w-6 h-6 object-contain shrink-0"
                          />
                        )}
                        <span
                          className="text-xs font-extrabold truncate"
                          style={{ color: dTheme.accent_text_color }}
                        >
                          {d.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div
              style={{ borderColor: `${divTheme.primary_color}88` }}
              className="w-full rounded-xl border bg-[#151d1a]/95 px-3.5 py-3 flex items-center gap-3 shadow-md"
            >
              {activeDivLogo && (
                <img
                  src={activeDivLogo}
                  alt={myDiv?.name ?? "Division"}
                  className="w-10 h-10 object-contain shrink-0"
                />
              )}
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e]">
                  Division
                </div>
                <div
                  className="text-sm font-extrabold truncate"
                  style={{ color: divTheme.accent_text_color }}
                >
                  {myDiv?.name ?? "Division"}
                </div>
              </div>
            </div>
          )}
        </div>
        )}

        {/* Viewing Team / Schedule Scope Selector Card */}
        <div className="relative">
          {divFilteredTeams.length > 0 ? (
            <>
              <button
                type="button"
                onClick={() =>
                  setOpenDropdown((prev) => (prev === "team" ? null : "team"))
                }
                className="w-full text-left rounded-xl border border-white/15 bg-[#151d1a]/95 hover:border-[#c89b3c]/70 px-3.5 py-3 flex items-center justify-between gap-3 transition shadow-md cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {myTeam ? (
                    myTeam.logo_url ? (
                      <img
                        src={myTeam.logo_url}
                        alt={myTeam.name}
                        className="w-10 h-10 object-contain shrink-0"
                      />
                    ) : (
                      <Users className="w-8 h-8 text-[#c89b3c] shrink-0" />
                    )
                  ) : (
                    <Calendar className="w-8 h-8 text-[#f0c020] shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e]">
                      {myTeam ? "Team" : "Schedule View"}
                    </div>
                    <div className="text-sm font-extrabold text-white truncate">
                      {myTeam ? myTeam.name : divisionScheduleLabel}
                    </div>
                  </div>
                </div>
                <ChevronDown className="w-4 h-4 text-[#c89b3c] shrink-0" />
              </button>
              {openDropdown === "team" && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-xl border border-[#c89b3c]/60 bg-[#121816] shadow-2xl p-1.5 max-h-72 overflow-y-auto space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenDropdown(null);
                      selectDivisionScheduleAndSyncUrl(activeDivId);
                    }}
                    className={`w-full text-left rounded-lg px-2.5 py-2 flex items-center gap-2.5 transition cursor-pointer ${
                      !myTeam
                        ? "bg-[#2a2210] border border-[#c89b3c]/70 text-[#f0c020]"
                        : "hover:bg-white/5 text-[#e8e5d8]"
                    }`}
                  >
                    <Calendar className="w-5 h-5 text-[#f0c020] shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold truncate">
                        {divisionScheduleLabel}
                      </div>
                      <div className="text-[10px] text-[#a6a89e] truncate">
                        All Teams · {isMultiDivision ? myDiv?.name ?? "Division" : mySeason?.name ?? "Season"}
                      </div>
                    </div>
                  </button>
                  <div className="border-t border-white/10 my-1" />
                  {divFilteredTeams.map((t) => {
                    const isSelected = myTeam?.id === t.id;
                    const tStat = teamStatsMap[t.id];
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setOpenDropdown(null);
                          selectTeamAndSyncUrl(t.id);
                        }}
                        className={`w-full text-left rounded-lg px-2.5 py-2 flex items-center gap-2.5 transition cursor-pointer ${
                          isSelected
                            ? "bg-[#2a2210] border border-[#c89b3c]/70 text-[#f0c020]"
                            : "hover:bg-white/5 text-[#e8e5d8]"
                        }`}
                      >
                        {t.logo_url && (
                          <img
                            src={t.logo_url}
                            alt={t.name}
                            className="w-6 h-6 object-contain shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold truncate">
                            {t.name}
                          </div>
                          {tStat && (
                            <div className="text-[10px] text-[#a6a89e]">
                              {formatSeedRecord(tStat)}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="w-full rounded-xl border border-white/15 bg-[#151d1a]/95 px-3.5 py-3 flex items-center gap-3 shadow-md">
              <Calendar className="w-8 h-8 text-[#f0c020] shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e]">
                  Schedule View
                </div>
                <div className="text-sm font-extrabold text-white truncate">
                  {divisionScheduleLabel}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <RetroWindow
        title={windowTitle}
        theme={windowTheme}
        customTheme={divTheme}
        statusText={errorMsg ?? undefined}
      >
        {!myTeam ? (
          <DivisionScheduleView
            scopeName={
              isMultiDivision
                ? myDiv?.name ?? "this division"
                : mySeason?.name ?? "this season"
            }
            selectedSeasonSlug={selectedSeasonSlug}
            seasonQuery={seasonQuery}
            ddVersion={ddVersion}
            matches={scopeMatches}
            playedSeries={scopePlayedSeries}
            teams={teams}
            teamStatsMap={teamStatsMap}
            weekGroups={scopeWeekGroups}
            findPlayedSeriesForMatch={findPlayedSeriesForMatch}
            onCopyLink={handleCopyHubLink}
            copiedLink={copiedHubLink}
            hasPlayerStats={hasPlayerStats}
            hasStandings={hasStandings}
            hasScouting={canScout}
            swissConfig={
              mySeason?.regular_season_format === "swiss"
                ? mySeason.swiss_config ?? null
                : null
            }
            pickemsEnabled={pickemsEnabled}
            pickemSplitsByMatchId={pickemSplitsByMatchId}
            divisionSlug={myDiv?.slug ?? null}
          />
        ) : (
        <div className="space-y-4">

        {/* Block 1: Next Match Spotlight + Block 2: My Team */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Block 1: Next Match Spotlight */}
          <div className="lg:col-span-8 xp-panel p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2">
                <Swords className="w-4 h-4 text-[#f0c020]" />
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#f0c020]">
                  Next Match Spotlight
                </h2>
              </div>
              {nextMatch && (() => {
                const spotlightSide = getMyMatchSide(nextMatch, myTeam.id);
                return (
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-black/50 border border-[#c89b3c]/50 text-[#f0c020] font-bold">
                      {nextMatch.round_label} · Bo{nextMatch.best_of}
                    </span>
                    <span
                      title={spotlightSide.title}
                      className={`px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase tracking-wider ${getSideBadgeClasses(
                        spotlightSide.tone
                      )}`}
                    >
                      {spotlightSide.label}
                    </span>
                    {nextMatch.scheduled_at && (
                      <span className="text-[#a6a89e]">
                        <LocalTimestamp iso={nextMatch.scheduled_at} includeWeekday />
                      </span>
                    )}
                  </div>
                );
              })()}
            </div>

            {!nextMatch ? (
              <div className="xp-inset p-5 text-center text-xs text-[#a6a89e]">
                No upcoming scheduled matches for <strong>{myTeam.name}</strong> yet.
              </div>
            ) : (
              <>
                {/* Opponent Header */}
                <div className="xp-inset p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {nextOpponent?.logo_url && (
                      <img
                        src={nextOpponent.logo_url}
                        alt={nextOpponent.name}
                        className="w-11 h-11 object-contain shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e]">
                        Next Opponent
                      </div>
                      <div className="text-base font-extrabold text-[#f0ede0] truncate">
                        {nextOpponent?.name ?? "TBD"}
                      </div>
                      {nextOppStat && (
                        <div className="text-[11px] text-[#c7c5b8]">
                          {formatSeedRecord(nextOppStat)}
                        </div>
                      )}
                    </div>
                  </div>
                  {nextOpponent && canScout && (
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:shrink-0 min-w-0">
                      <Link
                        href={matchupStatsHref(
                          selectedSeasonSlug,
                          getScheduledMatchupParams(
                            nextMatch,
                            myTeam.id,
                            nextOpponent.id
                          )
                        )}
                        prefetch={false}
                        className="xp-btn flex-1 sm:flex-none justify-center whitespace-nowrap text-[11px] sm:text-xs !px-2.5 sm:!px-3"
                      >
                        <Swords className="w-3.5 h-3.5 text-white shrink-0" />
                        <span>Matchup Breakdown</span>
                      </Link>
                      <Link
                        href={`/stats/team/${encodeURIComponent(
                          nextOpponent.id
                        )}${seasonQuery}`}
                        prefetch={false}
                        className="xp-btn flex-1 sm:flex-none justify-center whitespace-nowrap text-[11px] sm:text-xs !px-2.5 sm:!px-3"
                      >
                        <Search className="w-3.5 h-3.5 text-white shrink-0" />
                        <span>Scouting Sheet</span>
                      </Link>
                    </div>
                  )}
                </div>

                {/* Opponent Roster */}
                {nextOppRoster.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e]">
                      Opponent Lineup
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-1.5">
                      {nextOppRoster.map((slot, idx) => {
                        const meta = getRoleMeta(slot.role as LeagueRole);
                        const pHref = resolvePlayerHref(slot.name);
                        const displayName = slot.name.split("#")[0].trim();
                        return (
                          <div
                            key={`${slot.role}-${idx}`}
                            className="xp-inset px-2 py-1.5 flex items-center gap-1.5 min-w-0"
                          >
                            <img
                              src={meta.icon}
                              alt={meta.label}
                              className="w-4 h-4 object-contain shrink-0"
                            />
                            {pHref ? (
                              <Link
                                href={pHref}
                                prefetch={false}
                                className="text-xs font-bold text-[#f0ede0] hover:text-[#f0c020] hover:underline truncate"
                              >
                                {displayName}
                              </Link>
                            ) : (
                              <span className="text-xs font-bold text-[#c7c5b8] truncate">
                                {displayName}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Tournament Codes Dropdown (Collapsed by default; codes & actions gated to Captains / Operators / Admins) */}
                {(() => {
                  const totalGames = Math.max(1, nextMatch.best_of);
                  const generatedCount = canManageCodes
                    ? codes.filter(
                        (c) =>
                          c.match_id === nextMatch.id &&
                          c.game_number >= 1 &&
                          c.game_number <= totalGames
                      ).length
                    : 0;
                  return (
                    <div className="pt-1 border-t border-white/10">
                      <button
                        type="button"
                        aria-expanded={lobbyCodesOpen}
                        onClick={() => setLobbyCodesOpen((prev) => !prev)}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded bg-black/40 border border-white/10 hover:border-[#c89b3c]/60 transition cursor-pointer text-left"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <KeyRound className="w-3.5 h-3.5 text-[#f0c020] shrink-0" />
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#c7c5b8] truncate">
                            Tournament Lobby Codes
                          </span>
                          {canManageCodes && (
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold tabular-nums shrink-0 ${
                                generatedCount >= totalGames
                                  ? "bg-[#1a3320] border-[#7cd438]/50 text-[#7cd438]"
                                  : "bg-black/50 border-white/15 text-[#a6a89e]"
                              }`}
                            >
                              {generatedCount}/{totalGames} Generated
                            </span>
                          )}
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-[#c89b3c] shrink-0 transition-transform duration-150 ${
                            lobbyCodesOpen ? "rotate-180" : ""
                          }`}
                        />
                      </button>

                      {lobbyCodesOpen && (
                        <div className="mt-2 space-y-1.5">
                          {!canManageCodes ? (
                            <div className="px-3 py-2 rounded bg-black/40 border border-white/10 text-center italic text-[#a6a89e] text-[11px]">
                              Tournament codes are accessible only by team
                              captains and league admins.
                            </div>
                          ) : (
                            Array.from(
                              { length: totalGames },
                              (_, i) => i + 1
                            ).map((gNum) => {
                              const codeRow = codes.find(
                                (c) =>
                                  c.match_id === nextMatch.id &&
                                  c.game_number === gNum
                              );
                              const busyKey = `${nextMatch.id}-${gNum}`;
                              return (
                                <div
                                  key={busyKey}
                                  className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-black/40 border border-white/10 text-xs"
                                >
                                  <div className="flex items-center gap-2 flex-1 min-w-0">
                                    <span className="font-bold text-[#c89b3c] tabular-nums shrink-0">
                                      Game {gNum}
                                    </span>
                                    {codeRow ? (
                                      <>
                                        <code className="px-2 py-0.5 rounded bg-black/70 border border-white/15 text-[#7cd438] font-mono text-[11px]">
                                          {codeRow.code}
                                        </code>
                                        {codeRow.provider === "placeholder" && (
                                          <span className="px-1.5 py-0.5 rounded bg-[#2a2210] border border-[#c89b3c]/50 text-[9px] font-bold uppercase text-[#f0c020]">
                                            Preview Code
                                          </span>
                                        )}
                                      </>
                                    ) : (
                                      <span className="text-[#a6a89e] text-[11px]">
                                        Not generated yet
                                      </span>
                                    )}
                                  </div>
                                  {codeRow ? (
                                    <button
                                      type="button"
                                      onClick={() => handleCopyCode(codeRow.code)}
                                      className="xp-btn text-[11px] px-2.5 py-1"
                                    >
                                      {copiedCode === codeRow.code ? (
                                        <>
                                          <Check className="w-3 h-3 text-[#7cd438]" />
                                          <span>Copied</span>
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="w-3 h-3" />
                                          <span>Copy</span>
                                        </>
                                      )}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={generatingKey === busyKey}
                                      onClick={() =>
                                        handleGenerateCode(nextMatch.id, gNum)
                                      }
                                      className="xp-btn xp-btn-primary text-[11px] px-2.5 py-1"
                                    >
                                      <KeyRound className="w-3 h-3" />
                                      <span>
                                        {generatingKey === busyKey
                                          ? "Generating..."
                                          : "Generate Code"}
                                      </span>
                                    </button>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </>
            )}
          </div>

          {/* Block 2: My Team Panel */}
          <div className="lg:col-span-4 xp-panel p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-4 h-4 text-[#f0c020] shrink-0" />
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#f0c020] truncate">
                  My Team
                </h2>
              </div>
              <button
                type="button"
                onClick={handleCopyHubLink}
                className="xp-btn text-[11px] px-2 py-0.5 shrink-0 min-w-[30px]"
                title="Copy shareable link to this team's schedule"
                aria-label="Copy shareable link to this team's schedule"
              >
                {copiedHubLink ? (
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

            {canScout ? (
              <Link
                href={`/stats/team/${encodeURIComponent(
                  myTeam.id
                )}${seasonQuery}`}
                prefetch={false}
                className="xp-inset p-3 flex items-center justify-between gap-3 hover:border-[#f0c020]/70 hover:bg-[#f0c020]/5 transition group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {myTeam.logo_url && (
                    <img
                      src={myTeam.logo_url}
                      alt={myTeam.name}
                      className="w-10 h-10 object-contain shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-[#f0ede0] group-hover:text-[#f0c020] transition truncate">
                      {myTeam.name}
                    </div>
                    <div className="text-[11px] text-[#a6a89e]">
                      {myDiv?.name ?? "Division"}
                      {myStat ? ` · ${formatSeedRecord(myStat)}` : ""}
                    </div>
                  </div>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-[#a6a89e] group-hover:text-[#f0c020] shrink-0" />
              </Link>
            ) : (
              <div className="xp-inset p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {myTeam.logo_url && (
                    <img
                      src={myTeam.logo_url}
                      alt={myTeam.name}
                      className="w-10 h-10 object-contain shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-[#f0ede0] truncate">
                      {myTeam.name}
                    </div>
                    <div className="text-[11px] text-[#a6a89e]">
                      {myDiv?.name ?? "Division"}
                      {myStat ? ` · ${formatSeedRecord(myStat)}` : ""}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-5 lg:grid-cols-1 gap-1.5">
              {(() => {
                const captainClean = myTeam.captain?.trim().toLowerCase() ?? "";
                const captainShort = captainClean.split("#")[0].trim();
                const captainMatchedInRoster =
                  Boolean(captainShort) &&
                  myRoster.some((s) => {
                    const n = s.name.split("#")[0].trim().toLowerCase();
                    return n === captainShort || s.name.trim().toLowerCase() === captainClean;
                  });
                return (
                  <>
                    {myRoster.map((slot, idx) => {
                      const meta = getRoleMeta(slot.role as LeagueRole);
                      const pHref = resolvePlayerHref(slot.name);
                      const displayName = slot.name.split("#")[0].trim();
                      const isCaptain =
                        Boolean(captainShort) &&
                        (displayName.toLowerCase() === captainShort ||
                          slot.name.trim().toLowerCase() === captainClean);
                      return (
                        <div
                          key={`${slot.role}-${idx}`}
                          className="flex items-center gap-1.5 lg:gap-2 px-2 lg:px-2.5 py-1.5 rounded bg-black/35 border border-white/10 text-xs min-w-0"
                        >
                          <img
                            src={meta.icon}
                            alt={meta.label}
                            className="w-4 h-4 object-contain shrink-0"
                          />
                          <span className="sm:hidden lg:inline text-[10px] font-bold uppercase text-[#a6a89e] w-14 shrink-0">
                            {meta.label}
                          </span>
                          {pHref ? (
                            <Link
                              href={pHref}
                              prefetch={false}
                              className="font-bold text-[#f0ede0] hover:text-[#f0c020] hover:underline truncate"
                            >
                              {displayName}
                            </Link>
                          ) : (
                            <span className="font-bold text-[#c7c5b8] truncate">
                              {displayName}
                            </span>
                          )}
                          {isCaptain && (
                            <img
                              src={CAPTAIN_ICON}
                              alt="Captain"
                              title="Team Captain"
                              className="w-3.5 h-3.5 object-contain shrink-0"
                            />
                          )}
                        </div>
                      );
                    })}
                    {myTeam.captain?.trim() && !captainMatchedInRoster && (
                      <div className="sm:col-span-5 lg:col-span-1 flex items-center gap-2 px-2.5 py-1.5 rounded bg-black/35 border border-[#f0c020]/25 text-xs">
                        <img
                          src={CAPTAIN_ICON}
                          alt="Captain"
                          title="Team Captain"
                          className="w-3.5 h-3.5 object-contain shrink-0"
                        />
                        <span className="text-[10px] font-bold uppercase text-[#a6a89e] w-14 shrink-0">
                          Captain
                        </span>
                        <span className="font-bold text-[#f0c020] truncate">
                          {myTeam.captain.split("#")[0].trim()}
                        </span>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </div>

        {/* Block 3: Upcoming Schedule */}
        <div className="xp-panel p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#f0c020]" />
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#f0c020]">
                Schedule ({upcomingMatches.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() =>
                selectDivisionScheduleAndSyncUrl(myTeam.division_id ?? "")
              }
              className="xp-btn text-[11px] !px-2.5 !py-1 shrink-0"
              title={`View full ${divisionScheduleLabel.toLowerCase()}`}
            >
              <Calendar className="w-3 h-3 text-[#f0c020] shrink-0" />
              <span>{divisionScheduleLabel}</span>
            </button>
          </div>

          {upcomingMatches.length === 0 ? (
            <div className="text-xs text-[#a6a89e] py-2">
              No upcoming scheduled matches for <strong>{myTeam.name}</strong>.
            </div>
          ) : (
            <div className="space-y-1.5">
              {upcomingMatches.map((m) => {
                const opp = resolveOpponent(m);
                const oppStat = opp ? teamStatsMap[opp.id] : undefined;
                const isSpotlight = nextMatch?.id === m.id;
                const oppHref =
                  canScout && opp
                    ? `/stats/team/${encodeURIComponent(opp.id)}${seasonQuery}`
                    : null;
                const rowSide = getMyMatchSide(m, myTeam.id);

                return (
                  <div
                    key={m.id}
                    className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 lg:gap-3 px-2.5 py-2.5 md:px-4 md:py-2.5 rounded bg-black/35 border text-xs ${
                      isSpotlight
                        ? "border-[#f0c020]/40 bg-[#f0c020]/5"
                        : "border-white/10"
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-3 min-w-0 flex-1">
                      {/* Row 1 on mobile / Left pills on desktop */}
                      <div className="flex items-center gap-2 md:gap-3 min-w-0">
                        {isSpotlight ? (
                          <span className="w-[72px] lg:w-[92px] text-center px-1.5 lg:px-2.5 py-1 rounded bg-[#f0c020]/20 border border-[#f0c020]/50 text-[10px] lg:text-[11px] font-extrabold uppercase text-[#f0c020] shrink-0">
                            Next
                          </span>
                        ) : (
                          <span className="w-[72px] lg:w-[92px] text-center px-1.5 lg:px-2.5 py-1 rounded bg-white/5 border border-white/10 text-[10px] lg:text-[11px] font-extrabold uppercase text-[#a6a89e] shrink-0">
                            Upcoming
                          </span>
                        )}
                        <span className="min-w-[64px] lg:min-w-[92px] text-center px-1.5 lg:px-2.5 py-1 rounded bg-black/60 border border-white/15 text-[10px] lg:text-[11px] font-extrabold text-[#c89b3c] tabular-nums shrink-0 whitespace-nowrap">
                          {m.round_label} · Bo{m.best_of}
                        </span>
                        <span
                          title={rowSide.title}
                          className={`lg:hidden ml-auto sm:ml-0 px-2 py-1 rounded border text-[10px] font-extrabold uppercase shrink-0 whitespace-nowrap ${getSideBadgeClasses(
                            rowSide.tone
                          )}`}
                        >
                          {rowSide.shortLabel}
                        </span>
                      </div>

                      {/* Row 2 on mobile (Opponent + Meta) / Inline on desktop */}
                      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-start gap-1.5 sm:gap-x-3 sm:gap-y-1 lg:flex-nowrap lg:gap-3.5 min-w-0 lg:flex-1">
                        <div className="lg:w-[175px] lg:shrink-0 flex items-center gap-2 min-w-0">
                          {opp?.logo_url && (
                            <img
                              src={opp.logo_url}
                              alt={opp.name}
                              className="w-5 h-5 object-contain shrink-0"
                            />
                          )}
                          {oppHref ? (
                            <Link
                              href={oppHref}
                              prefetch={false}
                              className="text-sm font-bold text-[#f0ede0] hover:text-[#f0c020] hover:underline truncate"
                            >
                              vs {opp?.name ?? "TBD"}
                            </Link>
                          ) : (
                            <span className="text-sm font-bold text-[#f0ede0] truncate">
                              vs {opp?.name ?? "TBD"}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] lg:text-xs text-[#c7c5b8] tabular-nums lg:flex-1 lg:min-w-0 lg:gap-3.5 lg:pl-1">
                          <span className="whitespace-nowrap">
                            {m.scheduled_at ? (
                              <LocalTimestamp iso={m.scheduled_at} includeWeekday />
                            ) : (
                              <span className="text-[#a6a89e]">TBD</span>
                            )}
                          </span>
                          {oppStat && (
                            <span className="text-[#a6a89e] whitespace-nowrap shrink-0">
                              {formatSeedRecord(oppStat)}
                            </span>
                          )}
                          <span
                            title={rowSide.title}
                            className={`hidden lg:inline-block min-w-[56px] text-center px-2 py-1 rounded border text-[11px] font-extrabold uppercase shrink-0 whitespace-nowrap ${getSideBadgeClasses(
                              rowSide.tone
                            )}`}
                          >
                            {rowSide.shortLabel}
                          </span>
                        </div>
                      </div>
                    </div>

                    {oppHref && (
                      <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 sm:gap-1.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-white/10 sm:shrink-0">
                        {nextWeekMatchIds.has(m.id) && opp && (
                          <Link
                            href={matchupStatsHref(
                              selectedSeasonSlug,
                              getScheduledMatchupParams(m, myTeam.id, opp.id)
                            )}
                            prefetch={false}
                            className="xp-btn justify-center text-[11px] !px-2.5 !py-1.5 sm:!py-1 shrink-0"
                          >
                            <Swords className="w-3 h-3 text-white shrink-0" />
                            <span>Matchup</span>
                          </Link>
                        )}
                        <Link
                          href={oppHref}
                          prefetch={false}
                          className={`xp-btn justify-center text-[11px] !px-2.5 !py-1.5 sm:!py-1 shrink-0 ${
                            nextWeekMatchIds.has(m.id) && opp
                              ? ""
                              : "col-span-2 sm:col-span-1"
                          }`}
                        >
                          <Search className="w-3 h-3 text-white shrink-0" />
                          <span>Scout</span>
                        </Link>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Block 4: Match History */}
        <div className="xp-panel p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#f0c020]" />
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#f0c020]">
                Match History ({historyCount})
              </h2>
            </div>
          </div>

          {historyCount === 0 ? (
            <div className="text-xs text-[#a6a89e] py-2">
              No completed matches recorded for <strong>{myTeam.name}</strong> yet.
            </div>
          ) : (
            <div className="space-y-2">
              {historyItems.map((item) => {
                if (item.kind === "pending") {
                  const m = item.match;
                  const opp = resolveOpponent(m);
                  const oppHref = opp
                    ? `/stats/team/${encodeURIComponent(opp.id)}${seasonQuery}`
                    : null;
                  return (
                    <div
                      key={`past-${m.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 md:gap-3 px-2.5 py-2 md:px-4 md:py-2.5 rounded bg-black/35 border border-white/10 text-xs"
                    >
                      <div className="flex items-center gap-2 md:gap-3 min-w-0 flex-1">
                        <span className="w-[72px] md:w-[92px] text-center px-1.5 md:px-2.5 py-1 rounded bg-white/5 border border-white/15 text-[10px] md:text-[11px] font-extrabold uppercase text-[#a6a89e] shrink-0">
                          Pending
                        </span>
                        <span className="min-w-[64px] md:min-w-[92px] text-center px-1.5 md:px-2.5 py-1 rounded bg-black/60 border border-white/15 text-[10px] md:text-[11px] font-extrabold text-[#c89b3c] tabular-nums shrink-0 whitespace-nowrap">
                          {m.round_label}
                        </span>
                        <div className="flex-1 min-w-0 md:flex-none md:w-[190px] flex items-center gap-1.5 md:gap-2.5">
                          {opp?.logo_url && (
                            <img
                              src={opp.logo_url}
                              alt={opp.name}
                              className="w-5 h-5 md:w-6 md:h-6 object-contain shrink-0"
                            />
                          )}
                          {oppHref ? (
                            <Link
                              href={oppHref}
                              prefetch={false}
                              className="text-xs md:text-sm font-bold text-[#f0ede0] hover:text-[#f0c020] hover:underline truncate"
                            >
                              vs {opp?.name ?? "TBD"}
                            </Link>
                          ) : (
                            <span className="text-xs md:text-sm font-bold text-[#f0ede0] truncate">
                              vs {opp?.name ?? "TBD"}
                            </span>
                          )}
                        </div>
                        {m.scheduled_at && (
                          <span className="text-xs text-[#a6a89e] hidden md:inline pl-2 tabular-nums">
                            <LocalTimestamp iso={m.scheduled_at} includeWeekday />
                          </span>
                        )}
                      </div>
                    </div>
                  );
                }
                const s = item.series;
                const isTeamA =
                  s.teamA.trim().toLowerCase() === myTeamNameLower;
                const oppName = isTeamA ? s.teamB : s.teamA;
                const myWins = isTeamA ? s.teamAWins : s.teamBWins;
                const oppWins = isTeamA ? s.teamBWins : s.teamAWins;
                const myWon = myWins > oppWins;
                const oppTeam = teamByNameLower.get(
                  oppName.trim().toLowerCase()
                );
                const myChamps = isTeamA ? s.teamAChamps : s.teamBChamps;
                const myKills = isTeamA ? s.teamAKills : s.teamBKills;
                const oppKills = isTeamA ? s.teamBKills : s.teamAKills;
                const mySide =
                  s.teamASide === null
                    ? null
                    : isTeamA
                    ? s.teamASide
                    : s.teamASide === "Blue"
                    ? "Red"
                    : "Blue";
                const isClickableSeries =
                  hasPlayerStats &&
                  !s.isManualResult &&
                  !s.seriesKey.startsWith("manual:");
                const matchHref = `/stats/match/${encodeURIComponent(
                  s.seriesKey
                )}${seasonQuery}`;
                const oppHref =
                  canScout && oppTeam
                    ? `/stats/team/${encodeURIComponent(oppTeam.id)}${seasonQuery}`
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
                    <div className="flex items-center gap-2 md:gap-2.5 lg:gap-3 min-w-0 flex-1">
                      <span
                        className={`w-[72px] lg:w-[92px] text-center px-1.5 lg:px-2.5 py-1 rounded border text-[10px] lg:text-[11px] font-extrabold uppercase tabular-nums shrink-0 ${
                          myWon
                            ? "bg-[#7cd438]/15 border-[#7cd438]/40 text-[#7cd438]"
                            : "bg-[#ff6b5e]/15 border-[#ff6b5e]/40 text-[#ff857a]"
                        }`}
                      >
                        {myWon ? "WIN" : "LOSS"} · {myWins}-{oppWins}
                      </span>
                      <span className="min-w-[64px] lg:min-w-[92px] text-center px-1.5 lg:px-2.5 py-1 rounded bg-black/60 border border-white/15 text-[10px] lg:text-[11px] font-extrabold text-[#c89b3c] tabular-nums shrink-0 whitespace-nowrap">
                        {s.roundLabel}
                      </span>
                      <div className="flex-1 min-w-0 md:flex-none md:w-[148px] lg:w-[190px] flex items-center gap-1.5 lg:gap-2.5">
                        {oppTeam?.logo_url && (
                          <img
                            src={oppTeam.logo_url}
                            alt={oppName}
                            className="w-5 h-5 lg:w-6 lg:h-6 object-contain shrink-0"
                          />
                        )}
                        {oppHref ? (
                          <Link
                            href={oppHref}
                            prefetch={false}
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs md:text-sm font-bold text-[#f0ede0] hover:text-[#f0c020] hover:underline truncate"
                          >
                            vs {oppName}
                          </Link>
                        ) : (
                          <span className="text-xs md:text-sm font-bold text-[#f0ede0] truncate">
                            vs {oppName}
                          </span>
                        )}
                      </div>

                      <div className="hidden sm:flex items-center justify-end md:justify-between gap-3 lg:gap-4 flex-1 min-w-0 pl-1 lg:pl-2">
                        {s.games && s.games.length > 1 ? (
                          <div className="ml-auto text-[11px] font-bold text-[#a6a89e] tabular-nums">
                            {s.games.length} games
                          </div>
                        ) : (
                          <>
                            {myChamps.length > 0 ? (
                              <div className="hidden md:flex items-center gap-1 lg:gap-1.5 shrink-0">
                                {myChamps.map((champ, cIdx) => (
                                  <img
                                    key={`${s.seriesKey}-${champ}-${cIdx}`}
                                    src={getChampionIconUrl(champ, ddVersion)}
                                    alt={champ}
                                    title={champ}
                                    className="w-6 h-6 lg:w-8 lg:h-8 rounded border border-white/15 bg-black/60 object-cover"
                                  />
                                ))}
                              </div>
                            ) : (
                              <div className="hidden md:block" />
                            )}
                            <div className="flex items-center gap-2.5 lg:gap-5 shrink-0">
                              {mySide && (
                                <span
                                  className={`w-[50px] lg:w-[56px] text-center px-1.5 lg:px-2.5 py-1 rounded border text-[10px] lg:text-[11px] font-extrabold uppercase shrink-0 ${
                                    mySide === "Blue"
                                      ? "bg-[#3b82f6]/15 border-[#3b82f6]/40 text-[#93c5fd]"
                                      : "bg-[#ef4444]/15 border-[#ef4444]/40 text-[#fca5a5]"
                                  }`}
                                >
                                  {mySide}
                                </span>
                              )}
                              {(myKills > 0 || oppKills > 0) && (
                                <span
                                  className="w-[62px] lg:w-[80px] text-center text-xs font-extrabold text-[#e8e6dc] tabular-nums shrink-0"
                                  title="Team Kills vs Opponent Kills"
                                >
                                  {myKills} - {oppKills}
                                </span>
                              )}
                              {s.avgDurationSec > 0 && (
                                <span className="w-[44px] lg:w-[56px] text-right text-xs text-[#a6a89e] tabular-nums shrink-0">
                                  {formatDurationClock(s.avgDurationSec)}
                                </span>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Multi-game series per-game breakdown (Bo3 / Bo5) */}
                    {s.games && s.games.length > 1 && (
                      <div className="w-full mt-1.5 pt-1.5 border-t border-white/10 space-y-1">
                        {s.games.map((g) => {
                          const gMySide = isTeamA
                            ? g.teamASide
                            : g.teamASide === "Blue"
                            ? "Red"
                            : "Blue";
                          const gMyKills = isTeamA ? g.teamAKills : g.teamBKills;
                          const gOppKills = isTeamA ? g.teamBKills : g.teamAKills;
                          const gMyChamps = isTeamA ? g.teamAChamps : g.teamBChamps;
                          const gOppChamps = isTeamA ? g.teamBChamps : g.teamAChamps;
                          const gWon =
                            g.winnerTeam.trim().toLowerCase() === myTeamNameLower;
                          return (
                            <div
                              key={g.gameId}
                              className="flex items-center justify-between sm:grid sm:grid-cols-[1fr_auto_1fr] gap-2 lg:gap-4 px-2.5 py-1 rounded bg-black/30 border border-white/[0.06]"
                            >
                              <div className="flex items-center gap-1.5 justify-start shrink-0">
                                <span className="w-[22px] text-[10px] font-extrabold uppercase text-[#a6a89e] tabular-nums">
                                  G{g.gameNumber}
                                </span>
                                <span
                                  className={`w-[22px] text-center py-0.5 rounded border text-[10px] font-extrabold uppercase ${
                                    gWon
                                      ? "bg-[#7cd438]/15 border-[#7cd438]/40 text-[#7cd438]"
                                      : "bg-[#ff6b5e]/15 border-[#ff6b5e]/40 text-[#ff857a]"
                                  }`}
                                >
                                  {gWon ? "W" : "L"}
                                </span>
                                <span
                                  className={`w-[44px] lg:w-[50px] text-center px-1 py-0.5 rounded border text-[10px] font-extrabold uppercase shrink-0 ${
                                    gMySide === "Blue"
                                      ? "bg-[#3b82f6]/15 border-[#3b82f6]/40 text-[#93c5fd]"
                                      : "bg-[#ef4444]/15 border-[#ef4444]/40 text-[#fca5a5]"
                                  }`}
                                >
                                  {gMySide}
                                </span>
                              </div>

                              <div className="hidden sm:flex items-center justify-center gap-2">
                                <div className="flex items-center gap-1 shrink-0">
                                  {gMyChamps.map((champ, cIdx) => (
                                    <img
                                      key={`${g.gameId}-my-${champ}-${cIdx}`}
                                      src={getChampionIconUrl(champ, ddVersion)}
                                      alt={champ}
                                      title={champ}
                                      className="w-6 h-6 lg:w-7 lg:h-7 rounded border border-white/20 bg-black/60 object-cover"
                                    />
                                  ))}
                                </div>

                                {gOppChamps.length > 0 && (
                                  <div className="hidden lg:flex items-center gap-2 shrink-0">
                                    <span className="text-[10px] font-bold uppercase text-[#7c8078]">
                                      vs
                                    </span>
                                    <div className="flex items-center gap-1 opacity-80">
                                      {gOppChamps.map((champ, cIdx) => (
                                        <img
                                          key={`${g.gameId}-opp-${champ}-${cIdx}`}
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
                                <span
                                  className="w-[54px] lg:w-[80px] text-center text-[11px] lg:text-xs font-extrabold text-[#e8e6dc] tabular-nums shrink-0"
                                  title="Game Kills vs Opponent Kills"
                                >
                                  {gMyKills} - {gOppKills}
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
          )}
        </div>
      </div>
        )}
    </RetroWindow>
    </div>
  );
}
