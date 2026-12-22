"use client";

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronUp,
  Info,
  RotateCcw,
  Search,
  User,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  getRunbackMuted,
  playCardArriveSfx,
  prewarmRunbackAudio,
  setRunbackMuted,
  startRunbackMusic,
  stopRunbackMusic,
} from "@/utils/runbackAudio";
import type { RunbackEdition } from "@/utils/runbackEngine";
import { ArchivedSeasonBanner } from "@/components/ArchivedSeasonBanner";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import { TeamGroupIcon } from "@/components/TeamGroupIcon";
import { RankrRunbackCard } from "@/components/stats/RankrRunbackCard";
import { RunbackFlashbackSequence } from "@/components/stats/RunbackFlashbackSequence";
import { TeamRunbackCard } from "@/components/stats/TeamRunbackCard";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import {
  playerRunbackHref,
  playerStatsHref,
  runbackHref,
  teamRunbackHref,
  teamStatsHref,
} from "@/utils/statsLinks";
import type { LoadedSeasonRunback } from "@/utils/runbackServer";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

interface RankrRunbackGalleryProps {
  data: LoadedSeasonRunback;
  initialDivision?: string;
  initialPlayer?: string;
  initialTeam?: string;
  initialSkipFlashback?: boolean;
  isStaffPreview?: boolean;
  isStaff?: boolean;
  staffLeagueIds?: string[] | null;
}

type RunbackSelection =
  | { type: "player"; playerKey: string }
  | { type: "team"; teamId: string };

type RunbackPhase = "search" | "flashback" | "reveal";

function RunbackStackedHeader({
  leagueName,
  leagueLogoUrl,
  seasonDivisionLine,
}: {
  leagueName: string;
  leagueLogoUrl?: string | null;
  seasonDivisionLine: string;
}) {
  return (
    <div className="text-center space-y-3">
      <div className="flex flex-wrap items-center justify-center gap-3">
        <div className="inline-flex items-center gap-2.5">
          <RankrLogoIcon className="w-9 h-7 sm:w-10 sm:h-8 text-[#f0c020] drop-shadow-[0_4px_12px_rgba(0,0,0,0.85)] shrink-0" />
          <span className="wow-heading text-3xl sm:text-4xl font-bold text-[#f0c020] tracking-wide leading-none drop-shadow-[0_3px_10px_rgba(0,0,0,0.85)]">
            Rankr
          </span>
        </div>
        <span className="runback-serif text-base sm:text-lg font-bold tracking-[0.36em] pl-[0.36em] uppercase text-[#f5f2e6] leading-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
          RUNBACK
        </span>
      </div>

      <div className="space-y-1">
        <h1 className="wow-heading text-lg sm:text-2xl font-extrabold text-white tracking-tight inline-flex items-center justify-center gap-2.5 max-w-full">
          {leagueLogoUrl && (
            <img
              src={leagueLogoUrl}
              alt={leagueName}
              className="w-7 h-7 sm:w-8 sm:h-8 object-contain shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]"
            />
          )}
          <span>{leagueName}</span>
        </h1>
        <div className="min-h-[20px] text-xs sm:text-sm font-extrabold uppercase tracking-[0.18em] text-[#a6a89e]">
          {seasonDivisionLine}
        </div>
      </div>
    </div>
  );
}

const ROLE_ORDER: Record<string, number> = {
  top: 0,
  jungle: 1,
  mid: 2,
  bot: 3,
  support: 4,
};

function scoreSearchMatch(
  primaryText: string,
  secondaryText: string,
  query: string
): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const tokens = q.split(/\s+/).filter(Boolean);
  const p = primaryText.toLowerCase();
  const s = secondaryText.toLowerCase();
  if (p === q) return 100;
  if (p.startsWith(q)) return 85;
  if (p.includes(q)) return 70;
  if (tokens.length > 1 && tokens.every((t) => p.includes(t))) return 60;
  if (s.startsWith(q)) return 40;
  if (s.includes(q)) return 30;
  const combined = `${p} ${s}`;
  if (tokens.every((t) => combined.includes(t))) return 20;
  return 0;
}

export function RankrRunbackGallery({
  data,
  initialDivision,
  initialPlayer,
  initialTeam,
  initialSkipFlashback = false,
  isStaffPreview = false,
  isStaff = false,
  staffLeagueIds,
}: RankrRunbackGalleryProps) {
  const router = useRouter();
  const divisions = data.bundle.divisions;

  // All rostered players (qualified + ineligible) deduped by playerKey
  const searchablePlayers = useMemo(() => {
    const seen = new Set<string>();
    const combined = [
      ...data.bundle.allPlayers,
      ...data.bundle.allIneligiblePlayers,
    ];
    return combined.filter((p) => {
      if (seen.has(p.playerKey)) return false;
      seen.add(p.playerKey);
      return true;
    });
  }, [data.bundle.allPlayers, data.bundle.allIneligiblePlayers]);

  const resolveInitialSelection = useCallback(
    (pParam?: string | null, tParam?: string | null): RunbackSelection | null => {
      if (pParam) {
        const needle = pParam.trim().toLowerCase();
        const match =
          searchablePlayers.find((p) => p.urlKey?.toLowerCase() === needle) ??
          searchablePlayers.find(
            (p) =>
              p.playerKey.toLowerCase() === needle ||
              p.displayName.toLowerCase() === needle ||
              p.riotId.toLowerCase() === needle
          );
        if (match) return { type: "player", playerKey: match.playerKey };
      }
      if (tParam) {
        const needle = tParam.trim().toLowerCase();
        const match = data.bundle.allTeams.find(
          (t) =>
            t.teamId.toLowerCase() === needle ||
            t.teamName.toLowerCase() === needle
        );
        if (match) return { type: "team", teamId: match.teamId };
      }
      return null;
    },
    [searchablePlayers, data.bundle.allTeams]
  );

  const initialSelection = useMemo(
    () => resolveInitialSelection(initialPlayer, initialTeam),
    [resolveInitialSelection, initialPlayer, initialTeam]
  );

  const [selection, setSelection] = useState<RunbackSelection | null>(
    initialSelection
  );
  const hasInitialPlayerCard =
    initialSelection?.type !== "player" ||
    data.bundle.allPlayers.some(
      (p) => p.playerKey === initialSelection.playerKey
    );
  const [phase, setPhase] = useState<RunbackPhase>(
    initialSelection
      ? initialSkipFlashback || !hasInitialPlayerCard
        ? "reveal"
        : "flashback"
      : "search"
  );
  const [rosterExpanded, setRosterExpanded] = useState(false);
  const [flashbackRunId, setFlashbackRunId] = useState(0);
  const [exitingFlashback, setExitingFlashback] = useState(false);
  const [animateHubMount, setAnimateHubMount] = useState(true);
  const [muted, setMuted] = useState(false);
  const [musicArtist, setMusicArtist] = useState<string | null>(null);
  const revealTimersRef = useRef<number[]>([]);
  const hasDualRevealRef = useRef(false);
  const revealEditionRef = useRef<RunbackEdition>("standard");
  const frameRef = useRef<HTMLDivElement>(null);
  const prevFrameHeightRef = useRef<number | null>(null);
  const heightCleanupRef = useRef<(() => void) | null>(null);

  const transitionPhase = useCallback((nextPhase: RunbackPhase) => {
    const el = frameRef.current;
    if (el) {
      prevFrameHeightRef.current = el.getBoundingClientRect().height;
    }
    setPhase(nextPhase);
  }, []);

  useIsomorphicLayoutEffect(() => {
    const fromHeight = prevFrameHeightRef.current;
    prevFrameHeightRef.current = null;
    if (fromHeight === null) return;

    const el = frameRef.current;
    if (!el) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    heightCleanupRef.current?.();
    heightCleanupRef.current = null;

    el.style.transition = "";
    el.style.height = "";
    el.style.overflowY = "";

    const toHeight = el.getBoundingClientRect().height;
    if (Math.abs(toHeight - fromHeight) < 2) {
      return;
    }

    el.style.height = `${fromHeight}px`;
    el.style.overflowY = "hidden";
    void el.offsetHeight;

    let settled = false;
    let raf1 = 0;
    let raf2 = 0;
    let fallbackTimer = 0;

    const onEnd = (e: TransitionEvent) => {
      if (e.target === el && e.propertyName === "height") {
        finish();
      }
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      if (fallbackTimer) window.clearTimeout(fallbackTimer);
      el.removeEventListener("transitionend", onEnd);
      el.style.transition = "";
      el.style.height = "";
      el.style.overflowY = "";
      if (heightCleanupRef.current === finish) {
        heightCleanupRef.current = null;
      }
    };

    heightCleanupRef.current = finish;

    const isCoarsePointer = window.matchMedia(
      "(hover: none), (pointer: coarse)"
    ).matches;
    const durationMs = isCoarsePointer ? 340 : 600;

    // Defer starting the height transition until after the new phase's first paint
    // so heavy reveals (e.g. dual TCG cards) don't consume the transition clock.
    raf1 = window.requestAnimationFrame(() => {
      raf1 = 0;
      if (settled) return;
      raf2 = window.requestAnimationFrame(() => {
        raf2 = 0;
        if (settled) return;
        el.addEventListener("transitionend", onEnd);
        el.style.transition = `height ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`;
        el.style.height = `${toHeight}px`;
        fallbackTimer = window.setTimeout(finish, durationMs + 120);
      });
    });

    return () => {
      finish();
    };
  }, [phase]);

  const isFinalistEdition = (edition?: string | null) =>
    edition === "champion" || edition === "runner_up";

  const triggerRunbackTrack = useCallback(
    (finalist: boolean, restart: boolean) => {
      void startRunbackMusic({ finalist, restart }).then((track) => {
        if (track) setMusicArtist(track.artist);
      });
    },
    []
  );

  const clearRevealTimers = useCallback(() => {
    for (const id of revealTimersRef.current) {
      window.clearTimeout(id);
    }
    revealTimersRef.current = [];
  }, []);

  useEffect(() => {
    setMuted(getRunbackMuted());
    return () => {
      clearRevealTimers();
      stopRunbackMusic(300);
    };
  }, [clearRevealTimers]);

  function handleToggleMute() {
    const next = !muted;
    setMuted(next);
    setRunbackMuted(next);
    if (!next && (phase === "flashback" || phase === "reveal")) {
      const finalist =
        isFinalistEdition(selectedPlayer?.edition) ||
        isFinalistEdition(selectedTeam?.edition);
      triggerRunbackTrack(finalist, false);
    }
  }

  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Sync browser back/forward navigation with inline state
  useEffect(() => {
    function handlePopState() {
      const sp = new URLSearchParams(window.location.search);
      const nextSel = resolveInitialSelection(sp.get("player"), sp.get("team"));
      setSelection(nextSel);
      transitionPhase(nextSel ? "reveal" : "search");
      setRosterExpanded(false);
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [resolveInitialSelection, transitionPhase]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setSearchOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const focusedDivision = useMemo(() => {
    if (initialDivision) {
      const match = divisions.find(
        (d) =>
          d.divisionId.toLowerCase() === initialDivision.toLowerCase() ||
          d.divisionSlug.toLowerCase() === initialDivision.toLowerCase()
      );
      if (match) return match;
    }
    if (divisions.length === 1) return divisions[0];
    return null;
  }, [divisions, initialDivision]);

  // Matched teams (unified relevance scoring)
  const matchedTeams = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    return data.bundle.allTeams
      .map((t) => ({
        item: t,
        score: scoreSearchMatch(t.teamName, t.divisionName, q),
      }))
      .filter((x) => x.score > 0)
      .sort(
        (a, b) =>
          b.score - a.score || a.item.teamName.localeCompare(b.item.teamName)
      )
      .slice(0, 4);
  }, [searchQuery, data.bundle.allTeams]);

  // Matched players (unified relevance scoring)
  const matchedPlayers = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    return searchablePlayers
      .map((p) => {
        const stripped = p.riotId.split("#")[0]?.trim() ?? "";
        const secondary = `${p.riotId} ${p.teamName}`;
        const score = Math.max(
          scoreSearchMatch(p.displayName, secondary, q),
          stripped ? scoreSearchMatch(stripped, secondary, q) : 0
        );
        return { item: p, score };
      })
      .filter((x) => x.score > 0)
      .sort(
        (a, b) =>
          b.score - a.score ||
          Number(Boolean(a.item.isSub)) - Number(Boolean(b.item.isSub)) ||
          a.item.displayName.localeCompare(b.item.displayName) ||
          a.item.divisionName.localeCompare(b.item.divisionName) ||
          a.item.role.localeCompare(b.item.role)
      )
      .slice(0, 6);
  }, [searchQuery, searchablePlayers]);

  const topTeamScore = matchedTeams[0]?.score ?? -1;
  const topPlayerScore = matchedPlayers[0]?.score ?? -1;
  const teamsFirst = matchedTeams.length > 0 && topTeamScore >= topPlayerScore;

  const liveOrArchivedSeasons = data.allSeasons.filter((s) => {
    if (s.isArchived || s.runbackEnabled || s.slug === data.seasonSlug) {
      return true;
    }
    if (!isStaff) return false;
    if (staffLeagueIds === null || staffLeagueIds === undefined) return true;
    return Boolean(s.leagueId && staffLeagueIds.includes(s.leagueId));
  });

  const currentSeasonMeta = data.allSeasons.find(
    (s) => s.slug === data.seasonSlug
  );

  // Selected entities for flashback & reveal
  const selectedQualifiedPlayer =
    selection?.type === "player"
      ? data.bundle.allPlayers.find(
          (p) => p.playerKey === selection.playerKey
        ) ?? null
      : null;

  const selectedIneligiblePlayer =
    selection?.type === "player" && !selectedQualifiedPlayer
      ? data.bundle.allIneligiblePlayers.find(
          (p) => p.playerKey === selection.playerKey
        ) ?? null
      : null;

  const selectedPlayer = selectedQualifiedPlayer ?? selectedIneligiblePlayer;

  const selectedTeam =
    selection?.type === "team"
      ? data.bundle.allTeams.find((t) => t.teamId === selection.teamId) ?? null
      : selectedPlayer?.teamId && !selectedPlayer.isSub
      ? data.bundle.allTeams.find((t) => t.teamId === selectedPlayer.teamId) ??
        null
      : null;

  const isSelectionFinalist =
    isFinalistEdition(selectedPlayer?.edition) ||
    isFinalistEdition(selectedTeam?.edition);

  useEffect(() => {
    if (phase === "search") {
      prewarmRunbackAudio();
    } else if (phase === "flashback" || phase === "reveal") {
      triggerRunbackTrack(isSelectionFinalist, false);
    }
  }, [phase, isSelectionFinalist, triggerRunbackTrack]);

  hasDualRevealRef.current = Boolean(
    selection?.type === "player" && selectedQualifiedPlayer && selectedTeam
  );
  revealEditionRef.current =
    selectedPlayer?.edition ?? selectedTeam?.edition ?? "standard";

  const selectedTeamAllPlayers = useMemo(() => {
    if (selection?.type !== "team" || !selectedTeam) return [];
    return searchablePlayers.filter(
      (p) => !p.isSub && p.teamId === selectedTeam.teamId
    );
  }, [selection, selectedTeam, searchablePlayers]);

  const teamRosterCards = useMemo(() => {
    if (selection?.type !== "team" || !selectedTeam) return [];
    return data.bundle.allPlayers
      .filter((p) => !p.isSub && p.teamId === selectedTeam.teamId)
      .sort(
        (a, b) =>
          (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9) ||
          b.roleRating - a.roleRating
      );
  }, [selection, selectedTeam, data.bundle.allPlayers]);

  function selectPlayerInline(playerKey: string) {
    clearRevealTimers();
    setSearchOpen(false);
    setRosterExpanded(false);
    setAnimateHubMount(false);
    setExitingFlashback(false);
    setSelection({ type: "player", playerKey });
    const matchedPlayer = data.bundle.allPlayers.find(
      (p) => p.playerKey === playerKey
    );
    const matchedTeam =
      matchedPlayer?.teamId && !matchedPlayer.isSub
        ? data.bundle.allTeams.find((t) => t.teamId === matchedPlayer.teamId) ??
          null
        : null;
    const finalist =
      isFinalistEdition(matchedPlayer?.edition) ||
      isFinalistEdition(matchedTeam?.edition);
    if (matchedPlayer) {
      setFlashbackRunId((n) => n + 1);
      transitionPhase("flashback");
      triggerRunbackTrack(finalist, true);
    } else {
      transitionPhase("reveal");
      triggerRunbackTrack(finalist, true);
    }
    if (typeof window !== "undefined") {
      window.history.pushState(
        null,
        "",
        playerRunbackHref(matchedPlayer?.urlKey ?? playerKey, data.seasonSlug)
      );
    }
  }

  function selectTeamInline(teamId: string) {
    clearRevealTimers();
    setSearchOpen(false);
    setRosterExpanded(false);
    setAnimateHubMount(false);
    setExitingFlashback(false);
    const matchedTeam = data.bundle.allTeams.find((t) => t.teamId === teamId);
    const finalist = isFinalistEdition(matchedTeam?.edition);
    setSelection({ type: "team", teamId });
    setFlashbackRunId((n) => n + 1);
    transitionPhase("flashback");
    triggerRunbackTrack(finalist, true);
    if (typeof window !== "undefined") {
      window.history.pushState(
        null,
        "",
        teamRunbackHref(teamId, data.seasonSlug)
      );
    }
  }

  function returnToSearch() {
    clearRevealTimers();
    setSelection(null);
    transitionPhase("search");
    setExitingFlashback(false);
    setAnimateHubMount(false);
    setRosterExpanded(false);
    setSearchQuery("");
    setMusicArtist(null);
    stopRunbackMusic(700);
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", runbackHref(data.seasonSlug));
    }
    window.setTimeout(() => searchInputRef.current?.focus(), 40);
  }

  function replayFlashback() {
    clearRevealTimers();
    setExitingFlashback(false);
    setFlashbackRunId((n) => n + 1);
    transitionPhase("flashback");
    triggerRunbackTrack(isSelectionFinalist, true);
  }

  const handleFlashbackComplete = useCallback(() => {
    clearRevealTimers();
    setExitingFlashback(true);
    const t1 = window.setTimeout(() => {
      setExitingFlashback(false);
      transitionPhase("reveal");
      playCardArriveSfx(revealEditionRef.current);
      if (hasDualRevealRef.current) {
        const t2 = window.setTimeout(() => {
          playCardArriveSfx("standard");
        }, 500);
        revealTimersRef.current.push(t2);
      }
    }, 560);
    revealTimersRef.current.push(t1);
  }, [clearRevealTimers, transitionPhase]);

  // Determine active division subtitle for the unified stacked header
  const activeDivisionName =
    selectedPlayer?.divisionName ??
    selectedTeam?.divisionName ??
    focusedDivision?.divisionName ??
    null;

  const seasonDivisionLine = activeDivisionName
    ? `${data.seasonName} \u2022 ${activeDivisionName}`
    : data.seasonName;

  const hasSearchHits = matchedTeams.length > 0 || matchedPlayers.length > 0;

  return (
    <div className="space-y-4">
      {data.isSeasonArchived && data.seasonSlug && (
        <ArchivedSeasonBanner
          seasonSlug={data.seasonSlug}
          seasonName={data.seasonName}
          leagueShortName={currentSeasonMeta?.leagueShortName ?? null}
          activePage="runback"
          runbackAvailable={true}
        />
      )}

      {liveOrArchivedSeasons.length > 1 && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <select
            aria-label="Select season"
            value={data.seasonSlug ?? ""}
            onChange={(e) => {
              const slug = e.target.value;
              if (slug) {
                router.push(runbackHref(slug));
              }
            }}
            className="xp-inset px-2.5 py-1 text-xs font-bold ml-auto"
          >
            {liveOrArchivedSeasons.map((s) => (
              <option key={s.id} value={s.slug}>
                {s.leagueShortName} {s.name}
                {s.isArchived
                  ? " (Archived)"
                  : !s.runbackEnabled
                  ? " (Preview)"
                  : ""}
              </option>
            ))}
          </select>
        </div>
      )}

      {isStaffPreview && !data.isRunbackLive && (
        <div className="xp-panel border border-[#f0c020]/70 bg-[#2a2210]/90 px-3.5 py-2 text-xs font-bold text-[#f0c020] flex items-center gap-2">
          <RankrLogoIcon className="w-4 h-3.5 text-[#f0c020] shrink-0" />
          <span>
            Admin Preview — Rankr Runback is not public for this season yet.
          </span>
        </div>
      )}

      {/* Consensus-Style Award Spotlight Frame */}
      <div
        ref={frameRef}
        className="relative overflow-x-clip rounded-2xl border border-[#c89b3c]/50 bg-[#0d1412] shadow-[0_20px_60px_rgba(0,0,0,0.65)]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
        >
          <div className="absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,_rgba(240,192,32,0.18),_rgba(23,59,36,0.16)_45%,_transparent_75%)]" />
        </div>

        {phase === "flashback" && selection ? (
          selection.type === "player" && selectedPlayer ? (
            <RunbackFlashbackSequence
              key={`fb-p-${selectedPlayer.playerKey}-${flashbackRunId}`}
              mode="player"
              player={selectedPlayer}
              team={selectedTeam}
              divisionThemes={data.divisionThemes}
              ddVersion={data.ddVersion}
              exiting={exitingFlashback}
              muted={muted}
              onToggleMute={handleToggleMute}
              onComplete={handleFlashbackComplete}
            />
          ) : selection.type === "team" && selectedTeam ? (
            <RunbackFlashbackSequence
              key={`fb-t-${selectedTeam.teamId}-${flashbackRunId}`}
              mode="team"
              team={selectedTeam}
              rosterPlayers={selectedTeamAllPlayers}
              divisionThemes={data.divisionThemes}
              ddVersion={data.ddVersion}
              exiting={exitingFlashback}
              muted={muted}
              onToggleMute={handleToggleMute}
              onComplete={handleFlashbackComplete}
            />
          ) : null
        ) : (
          <div className="relative z-10 min-h-[440px] px-4 sm:px-8 py-6 sm:py-8 space-y-7">
            {/* Fixed-height top action bar slot (prevents header shift between Search & Reveal) */}
            <div className="h-[32px] flex flex-nowrap items-center justify-between gap-2">
              {phase === "reveal" && selection ? (
                <>
                  <button
                    type="button"
                    onClick={returnToSearch}
                    className="xp-btn text-xs px-2 sm:px-3 whitespace-nowrap"
                  >
                    <Search className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Search
                      <span className="hidden sm:inline"> Another</span>
                    </span>
                  </button>
                  <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleToggleMute}
                      aria-label={
                        muted ? "Unmute Runback audio" : "Mute Runback audio"
                      }
                      title={muted ? "Unmute audio" : "Mute audio"}
                      className="xp-btn text-xs px-2"
                    >
                      {muted ? (
                        <VolumeX className="w-3.5 h-3.5 text-[#a6a89e]" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-[#f0c020]" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={replayFlashback}
                      className="xp-btn text-xs px-2 sm:px-3 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>
                      Replay
                      <span className="hidden sm:inline"> Flashback</span>
                    </span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="ml-auto flex items-center shrink-0">
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    aria-label={
                      muted ? "Unmute Runback audio" : "Mute Runback audio"
                    }
                    title={muted ? "Unmute audio" : "Mute audio"}
                    className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-white/15 bg-black/45 hover:bg-black/70 hover:border-[#f0c020]/60 text-[#d5e3d9] hover:text-[#f0c020] transition shrink-0"
                  >
                    {muted ? (
                      <VolumeX className="w-3.5 h-3.5 text-[#a6a89e]" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[#f0c020]" />
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Unified Stacked Header — stationary across Search & Reveal */}
            <div
              className={
                phase === "search" && animateHubMount
                  ? "runback-hub-enter"
                  : undefined
              }
            >
              <RunbackStackedHeader
                leagueName={data.leagueName}
                leagueLogoUrl={data.leagueLogoUrl}
                seasonDivisionLine={seasonDivisionLine}
              />
            </div>

            {phase === "reveal" && selection ? (
              <div className="runback-cards-enter space-y-7">

            {/* PLAYER INLINE REVEAL */}
            {selection.type === "player" && selectedPlayer && (
              <>
                {selectedQualifiedPlayer ? (
                  <div
                    className={`grid grid-cols-1 ${
                      selectedTeam ? "lg:grid-cols-2" : ""
                    } gap-10 items-start justify-items-center pt-1 pb-4`}
                  >
                    <div className="w-full flex flex-col items-center gap-7">
                      <div className="flex flex-col items-center gap-1 text-center">
                        {selectedPlayer.isSub ? (
                          <div className="wow-heading text-xl sm:text-2xl font-extrabold text-white inline-flex items-center justify-center gap-2">
                            <img
                              src={
                                getRoleMeta(selectedPlayer.role as LeagueRole)
                                  .icon
                              }
                              alt={
                                getRoleMeta(selectedPlayer.role as LeagueRole)
                                  .label
                              }
                              className="w-5 h-5 object-contain shrink-0"
                            />
                            <span>{selectedPlayer.displayName}</span>
                          </div>
                        ) : (
                          <Link
                            href={playerStatsHref(
                              selectedPlayer.playerKey,
                              "/stats",
                              data.seasonSlug
                            )}
                            prefetch={false}
                            className="wow-heading text-xl sm:text-2xl font-extrabold text-white inline-flex items-center justify-center gap-2 hover:text-[#f0c020] hover:underline underline-offset-4 transition"
                          >
                            <img
                              src={
                                getRoleMeta(selectedPlayer.role as LeagueRole)
                                  .icon
                              }
                              alt={
                                getRoleMeta(selectedPlayer.role as LeagueRole)
                                  .label
                              }
                              className="w-5 h-5 object-contain shrink-0"
                            />
                            <span>{selectedPlayer.displayName}</span>
                          </Link>
                        )}
                        <div className="text-xs font-extrabold uppercase tracking-wider text-[#a6a89e]">
                          Your Player Card
                        </div>
                      </div>
                      <RankrRunbackCard
                        card={selectedQualifiedPlayer}
                        divisionThemes={data.divisionThemes}
                        ddVersion={data.ddVersion}
                        floatDelayMs={0}
                        arriveDelayMs={0}
                      />
                    </div>

                    {selectedTeam && (
                      <div className="w-full flex flex-col items-center gap-7">
                        <div
                          style={{ animationDelay: "500ms" }}
                          className="runback-hub-enter flex flex-col items-center gap-1 text-center"
                        >
                          <Link
                            href={teamStatsHref(
                              selectedTeam.teamId,
                              "/stats",
                              data.seasonSlug
                            )}
                            prefetch={false}
                            className="wow-heading text-xl sm:text-2xl font-extrabold text-white inline-flex items-center justify-center gap-2 hover:text-[#f0c020] hover:underline underline-offset-4 transition"
                          >
                            {selectedTeam.logoUrl && (
                              <img
                                src={selectedTeam.logoUrl}
                                alt={selectedTeam.teamName}
                                className="w-5 h-5 object-contain shrink-0"
                              />
                            )}
                            <span>{selectedTeam.teamName}</span>
                          </Link>
                          <div className="text-xs font-extrabold uppercase tracking-wider text-[#a6a89e]">
                            Your Team Card
                          </div>
                        </div>
                        <TeamRunbackCard
                          card={selectedTeam}
                          divisionThemes={data.divisionThemes}
                          ddVersion={data.ddVersion}
                          floatDelayMs={650}
                          arriveDelayMs={500}
                          onPlayTeamFlashback={() =>
                            selectTeamInline(selectedTeam.teamId)
                          }
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-8 pb-4">
                    <div className="xp-inset p-5 rounded max-w-xl mx-auto text-center space-y-2 border border-white/10">
                      <Info className="w-6 h-6 text-[#f0c020] mx-auto" />
                      <div className="flex items-center justify-center gap-2">
                        <img
                          src={
                            getRoleMeta(selectedPlayer.role as LeagueRole).icon
                          }
                          alt={
                            getRoleMeta(selectedPlayer.role as LeagueRole).label
                          }
                          className="w-5 h-5 object-contain shrink-0"
                        />
                        <Link
                          href={playerStatsHref(
                            selectedPlayer.playerKey,
                            "/stats",
                            data.seasonSlug
                          )}
                          prefetch={false}
                          className="wow-heading text-lg font-extrabold text-white hover:text-[#f0c020] hover:underline underline-offset-4 transition"
                        >
                          {selectedPlayer.displayName}
                        </Link>
                      </div>
                      <h2 className="wow-heading text-base font-extrabold text-[#f0c020]">
                        Not enough rounds for a Runback card
                      </h2>
                      <p className="text-xs text-[#c7c5b8] leading-relaxed">
                        {selectedPlayer.displayName} played in{" "}
                        <strong className="text-white">
                          {selectedPlayer.playedRounds}
                        </strong>{" "}
                        of{" "}
                        <strong className="text-white">
                          {selectedPlayer.totalApplicableRounds}
                        </strong>{" "}
                        rounds this season. Players need at least 50% round
                        participation to earn a Runback card.
                      </p>
                    </div>

                    {selectedTeam && (
                      <div className="flex flex-col items-center gap-7">
                        <div className="flex flex-col items-center gap-1 text-center">
                          <Link
                            href={teamStatsHref(
                              selectedTeam.teamId,
                              "/stats",
                              data.seasonSlug
                            )}
                            prefetch={false}
                            className="wow-heading text-xl sm:text-2xl font-extrabold text-white inline-flex items-center justify-center gap-2 hover:text-[#f0c020] hover:underline underline-offset-4 transition"
                          >
                            {selectedTeam.logoUrl && (
                              <img
                                src={selectedTeam.logoUrl}
                                alt={selectedTeam.teamName}
                                className="w-5 h-5 object-contain shrink-0"
                              />
                            )}
                            <span>{selectedTeam.teamName}</span>
                          </Link>
                          <div className="text-xs font-extrabold uppercase tracking-wider text-[#a6a89e]">
                            Your Team Card
                          </div>
                        </div>
                        <TeamRunbackCard
                          card={selectedTeam}
                          divisionThemes={data.divisionThemes}
                          ddVersion={data.ddVersion}
                          onPlayTeamFlashback={() =>
                            selectTeamInline(selectedTeam.teamId)
                          }
                        />
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {/* TEAM-ONLY INLINE REVEAL WITH DEFAULT-COLLAPSED ROSTER CARDS */}
            {selection.type === "team" && selectedTeam && (
              <div className="space-y-8 pb-4">
                <div className="flex flex-col items-center gap-7">
                  <div className="flex flex-col items-center gap-1 text-center">
                    <Link
                      href={teamStatsHref(
                        selectedTeam.teamId,
                        "/stats",
                        data.seasonSlug
                      )}
                      prefetch={false}
                      className="wow-heading text-xl sm:text-2xl font-extrabold text-white inline-flex items-center justify-center gap-2 hover:text-[#f0c020] hover:underline underline-offset-4 transition"
                    >
                      {selectedTeam.logoUrl && (
                        <img
                          src={selectedTeam.logoUrl}
                          alt={selectedTeam.teamName}
                          className="w-6 h-6 object-contain shrink-0"
                        />
                      )}
                      <span>{selectedTeam.teamName}</span>
                    </Link>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-[#a6a89e]">
                      Your Team Card
                    </div>
                  </div>
                  <TeamRunbackCard
                    card={selectedTeam}
                    divisionThemes={data.divisionThemes}
                    ddVersion={data.ddVersion}
                  />
                </div>

                {teamRosterCards.length > 0 && (
                  <div className="pt-6 border-t border-white/10 space-y-6">
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => setRosterExpanded((prev) => !prev)}
                        aria-expanded={rosterExpanded}
                        className="xp-btn text-xs font-bold px-4 py-2"
                      >
                        {rosterExpanded ? (
                          <ChevronUp className="w-4 h-4 text-[#f0c020]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#f0c020]" />
                        )}
                        <span>
                          {rosterExpanded
                            ? `Hide Roster Cards (${teamRosterCards.length})`
                            : `Show Roster Cards (${teamRosterCards.length})`}
                        </span>
                      </button>
                    </div>

                    {rosterExpanded && (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 justify-items-center pt-2">
                        {teamRosterCards.map((card, idx) => {
                          const rm = getRoleMeta(card.role as LeagueRole);
                          const isCenteredLast =
                            teamRosterCards.length % 2 === 1 &&
                            idx === teamRosterCards.length - 1;
                          return (
                            <div
                              key={card.playerKey}
                              className={`w-full flex flex-col items-center gap-7 ${
                                isCenteredLast ? "lg:col-span-2" : ""
                              }`}
                            >
                              <Link
                                href={playerStatsHref(
                                  card.playerKey,
                                  "/stats",
                                  data.seasonSlug
                                )}
                                prefetch={false}
                                className="wow-heading text-lg sm:text-xl font-extrabold text-white inline-flex items-center justify-center gap-2 hover:text-[#f0c020] hover:underline underline-offset-4 transition"
                              >
                                <img
                                  src={rm.icon}
                                  alt={rm.label}
                                  className="w-5 h-5 object-contain shrink-0"
                                />
                                <span>{card.displayName}</span>
                              </Link>
                              <RankrRunbackCard
                                card={card}
                                divisionThemes={data.divisionThemes}
                                ddVersion={data.ddVersion}
                                floatDelayMs={(idx % 2) * 450}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
              </div>
            ) : (
              /* SEARCH HUB PHASE */
              <div className="pt-2 pb-12 w-full max-w-3xl mx-auto text-center">
                <div
                  ref={searchBoxRef}
                  style={
                    animateHubMount ? { animationDelay: "180ms" } : undefined
                  }
                  className={`${
                    animateHubMount ? "runback-hub-enter" : ""
                  } relative w-full max-w-xl mx-auto`}
                >
                <div className="relative flex items-center">
                  <Search className="w-5 h-5 text-[#a6a89e] absolute left-4 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onFocus={() => {
                      setSearchOpen(true);
                      prewarmRunbackAudio();
                    }}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setSearchOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        if (teamsFirst && matchedTeams.length > 0) {
                          e.preventDefault();
                          selectTeamInline(matchedTeams[0].item.teamId);
                        } else if (matchedPlayers.length > 0) {
                          e.preventDefault();
                          selectPlayerInline(matchedPlayers[0].item.playerKey);
                        } else if (matchedTeams.length > 0) {
                          e.preventDefault();
                          selectTeamInline(matchedTeams[0].item.teamId);
                        }
                      }
                    }}
                    placeholder="Search player or team name..."
                    className="w-full rounded-full bg-[#0e1512] border-2 border-[#365a44] pl-12 pr-11 py-3.5 text-sm sm:text-base font-semibold text-white placeholder:text-[#7e8781] shadow-[inset_0_2px_6px_rgba(0,0,0,0.65),0_8px_24px_rgba(0,0,0,0.45)] focus:outline-none focus:border-[#f0c020] transition"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Clear search"
                      className="absolute right-2.5 inline-flex items-center justify-center w-8 h-8 rounded-full text-[#a6a89e] hover:text-white transition"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="mt-3 inline-flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#8e968f]">
                  {muted ? (
                    <>
                      <VolumeX className="w-3.5 h-3.5 text-[#7a827b] shrink-0" />
                      <span>Runback audio is muted</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5 text-[#f0c020]/80 shrink-0" />
                      <span>Audio notice: music will play during your Runback</span>
                    </>
                  )}
                </div>

                {searchOpen && searchQuery.trim().length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-2 z-40 rounded-2xl border border-[#c89b3c]/60 bg-[#101714] shadow-2xl p-2 max-h-80 overflow-y-auto text-left space-y-2">
                    {!hasSearchHits ? (
                      <div className="px-3 py-4 text-xs text-[#a6a89e] text-center">
                        No players or teams matching &ldquo;{searchQuery.trim()}
                        &rdquo;
                      </div>
                    ) : (
                      <>
                        {(teamsFirst ? (["teams", "players"] as const) : (["players", "teams"] as const)).map((section) =>
                          section === "teams" ? (
                            matchedTeams.length > 0 ? (
                              <div key="teams">
                                <div className="px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#8e9286]">
                                  Teams
                                </div>
                                <div className="space-y-0.5">
                                  {matchedTeams.map(({ item: t }) => (
                                    <button
                                      key={t.teamId}
                                      type="button"
                                      onClick={() => selectTeamInline(t.teamId)}
                                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 text-sm transition text-left"
                                    >
                                      {t.logoUrl ? (
                                        <img
                                          src={t.logoUrl}
                                          alt={t.teamName}
                                          className="w-5 h-5 object-contain shrink-0"
                                        />
                                      ) : (
                                        <TeamGroupIcon className="w-4 h-4 text-[#a6a89e] shrink-0" />
                                      )}
                                      <span className="font-bold text-white truncate">
                                        {t.teamName}
                                      </span>
                                      <span className="text-xs text-[#a6a89e] truncate ml-auto">
                                        {t.divisionName} {"\u2022"}{" "}
                                        {t.seriesWins >= t.seriesLosses &&
                                        t.winRate >= 50
                                          ? `${t.seriesWins}W-${t.seriesLosses}L`
                                          : t.games === 1
                                          ? "1 game"
                                          : `${t.games} games`}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            ) : null
                          ) : matchedPlayers.length > 0 ? (
                            <div key="players">
                              <div className="px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#8e9286]">
                                Players
                              </div>
                              <div className="space-y-0.5">
                                {matchedPlayers.map(({ item: p }) => {
                                  const rm = getRoleMeta(p.role as LeagueRole);
                                  return (
                                    <button
                                      key={p.playerKey}
                                      type="button"
                                      onClick={() =>
                                        selectPlayerInline(p.playerKey)
                                      }
                                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 text-sm transition text-left"
                                    >
                                      <img
                                        src={rm.icon}
                                        alt={rm.label}
                                        className="w-4 h-4 object-contain shrink-0"
                                      />
                                      <span className="font-bold text-white truncate">
                                        {p.displayName}
                                      </span>
                                      <span className="inline-flex items-center gap-1.5 text-xs text-[#a6a89e] min-w-0 ml-auto shrink-0 max-w-[55%]">
                                        {p.teamLogoUrl ? (
                                          <img
                                            src={p.teamLogoUrl}
                                            alt={p.teamName}
                                            className="w-4 h-4 object-contain shrink-0"
                                          />
                                        ) : p.isSub ? (
                                          <User className="w-3.5 h-3.5 text-[#a6a89e] shrink-0" />
                                        ) : null}
                                        <span className="truncate">
                                          {p.teamName}
                                          {divisions.length > 1 && p.divisionName
                                            ? ` \u2022 ${p.divisionName}`
                                            : ""}
                                        </span>
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ) : null
                        )}
                      </>
                    )}
                  </div>
                )}
                </div>
              </div>
            )}
          </div>
        )}

        {(phase === "flashback" || phase === "reveal") && musicArtist && (
          <div
            aria-label={`Music by ${musicArtist}`}
            className="pointer-events-none select-none absolute bottom-2 right-3.5 sm:bottom-2.5 sm:right-5 z-20 text-[9px] sm:text-[10px] font-medium tracking-wide text-[#8a948e]/75"
          >
            Music: {musicArtist}
          </div>
        )}
      </div>
    </div>
  );
}
