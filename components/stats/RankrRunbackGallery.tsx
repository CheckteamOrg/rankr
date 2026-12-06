"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Clock,
  Flame,
  Search,
  Sparkles,
  Swords,
  Trophy,
  Users,
  X,
  Zap,
} from "lucide-react";
import { RetroWindow } from "@/components/RetroWindow";
import { RankrRunbackCard } from "@/components/stats/RankrRunbackCard";
import { TeamRunbackCard } from "@/components/stats/TeamRunbackCard";
import { LEAGUE_ROLES, getRoleMeta, type LeagueRole } from "@/utils/roles";
import {
  matchStatsHref,
  playerRunbackHref,
  runbackHref,
  statsHref,
  teamRunbackHref,
} from "@/utils/statsLinks";
import type { LoadedSeasonRunback } from "@/utils/runbackServer";

interface RankrRunbackGalleryProps {
  data: LoadedSeasonRunback;
  initialDivision?: string;
  initialTab?: "players" | "teams";
  isStaffPreview?: boolean;
}

export function RankrRunbackGallery({
  data,
  initialDivision,
  initialTab = "players",
  isStaffPreview = false,
}: RankrRunbackGalleryProps) {
  const router = useRouter();
  const divisions = data.bundle.divisions;

  const [selectedDivId, setSelectedDivId] = useState<string>(() => {
    if (initialDivision) {
      const match = divisions.find(
        (d) =>
          d.divisionId.toLowerCase() === initialDivision.toLowerCase() ||
          d.divisionSlug.toLowerCase() === initialDivision.toLowerCase()
      );
      if (match) return match.divisionId;
    }
    return divisions[0]?.divisionId ?? "";
  });

  const [activeTab, setActiveTab] = useState<"players" | "teams">(initialTab);
  const [roleFilter, setRoleFilter] = useState<LeagueRole | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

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

  const activeDivision = useMemo(
    () =>
      divisions.find((d) => d.divisionId === selectedDivId) ??
      divisions[0] ??
      null,
    [divisions, selectedDivId]
  );

  // Scoped Runback search: ONLY Player Runbacks & Team Runbacks
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { players: [], teams: [] };
    const matchedPlayers = data.bundle.allPlayers
      .filter(
        (p) =>
          p.displayName.toLowerCase().includes(q) ||
          p.riotId.toLowerCase().includes(q) ||
          p.teamName.toLowerCase().includes(q)
      )
      .slice(0, 6);
    const matchedTeams = data.bundle.allTeams
      .filter((t) => t.teamName.toLowerCase().includes(q))
      .slice(0, 4);
    return { players: matchedPlayers, teams: matchedTeams };
  }, [searchQuery, data.bundle.allPlayers, data.bundle.allTeams]);

  const visiblePlayers = useMemo(() => {
    const list = activeDivision?.players ?? [];
    if (roleFilter === "all") return list;
    return list.filter((p) => p.role === roleFilter);
  }, [activeDivision, roleFilter]);

  const visibleTeams = activeDivision?.teams ?? [];
  const records = activeDivision?.records ?? null;

  const liveOrArchivedSeasons = data.allSeasons.filter(
    (s) => s.isArchived || s.runbackEnabled || s.slug === data.seasonSlug
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={statsHref("/stats", data.seasonSlug)}
          prefetch={false}
          className="xp-btn text-xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Stats Dashboard</span>
        </Link>

        {liveOrArchivedSeasons.length > 1 && (
          <select
            aria-label="Select season"
            value={data.seasonSlug ?? ""}
            onChange={(e) => {
              const slug = e.target.value;
              if (slug) {
                router.push(
                  runbackHref(slug, isStaffPreview ? { preview: "1" } : undefined)
                );
              }
            }}
            className="xp-inset px-2.5 py-1 text-xs font-bold"
          >
            {liveOrArchivedSeasons.map((s) => (
              <option key={s.id} value={s.slug}>
                {s.leagueShortName} {s.name}
                {s.isArchived ? " (Archived)" : ""}
              </option>
            ))}
          </select>
        )}
      </div>

      {isStaffPreview && !data.isRunbackLive && (
        <div className="xp-panel border border-[#f0c020]/70 bg-[#2a2210]/90 px-3.5 py-2 text-xs font-bold text-[#f0c020] flex items-center gap-2">
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>
            Admin Preview — Rankr Runback is not public for this season yet.
          </span>
        </div>
      )}

      <RetroWindow title="Rankr Runback" theme="scdl">
        <div className="space-y-5">
          {/* Header & Scoped Search */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-white/10">
            <div>
              <h1 className="wow-heading text-2xl sm:text-3xl font-extrabold text-white">
                Rankr Runback
              </h1>
              <p className="text-xs sm:text-sm text-[#c7c5b8] mt-1">
                <span className="font-bold text-[#f0c020]">
                  {data.leagueName} {data.seasonName}
                </span>{" "}
                • Season recap cards for every qualifying player and team.
              </p>
            </div>

            {/* Scoped Search: Players & Teams Runbacks Only */}
            <div ref={searchBoxRef} className="relative w-full md:w-80">
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-[#a6a89e] absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder="Search players or teams..."
                  className="xp-inset w-full pl-8 pr-8 py-2 text-xs font-semibold text-white placeholder:text-[#7e8781] focus:outline-none focus:border-[#c89b3c]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="absolute right-2 text-[#a6a89e] hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {searchOpen && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-lg border border-[#c89b3c]/60 bg-[#121816] shadow-2xl p-2 max-h-80 overflow-y-auto space-y-2">
                  {searchResults.players.length === 0 &&
                  searchResults.teams.length === 0 ? (
                    <div className="px-2 py-3 text-xs text-[#a6a89e] text-center">
                      No matches for &ldquo;{searchQuery.trim()}&rdquo;
                    </div>
                  ) : (
                    <>
                      {searchResults.players.length > 0 && (
                        <div>
                          <div className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#8e9286]">
                            Player Runbacks
                          </div>
                          <div className="space-y-0.5">
                            {searchResults.players.map((p) => {
                              const rm = getRoleMeta(p.role as LeagueRole);
                              return (
                                <Link
                                  key={p.playerKey}
                                  href={playerRunbackHref(
                                    p.playerKey,
                                    data.seasonSlug
                                  )}
                                  prefetch={false}
                                  onClick={() => setSearchOpen(false)}
                                  className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-white/5 text-xs transition"
                                >
                                  <img
                                    src={rm.icon}
                                    alt={rm.label}
                                    className="w-4 h-4 object-contain shrink-0"
                                  />
                                  <span className="font-bold text-white truncate">
                                    {p.displayName}
                                  </span>
                                  <span className="text-[11px] text-[#a6a89e] truncate ml-auto">
                                    {p.teamName}
                                  </span>
                                </Link>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {searchResults.teams.length > 0 && (
                        <div>
                          <div className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#8e9286]">
                            Team Runbacks
                          </div>
                          <div className="space-y-0.5">
                            {searchResults.teams.map((t) => (
                              <Link
                                key={t.teamId}
                                href={teamRunbackHref(t.teamId, data.seasonSlug)}
                                prefetch={false}
                                onClick={() => setSearchOpen(false)}
                                className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-white/5 text-xs transition"
                              >
                                {t.logoUrl ? (
                                  <img
                                    src={t.logoUrl}
                                    alt={t.teamName}
                                    loading="lazy"
                                    className="w-4 h-4 object-contain shrink-0"
                                  />
                                ) : (
                                  <Trophy className="w-3.5 h-3.5 text-[#a6a89e] shrink-0" />
                                )}
                                <span className="font-bold text-white truncate">
                                  {t.teamName}
                                </span>
                                <span className="text-[11px] text-[#a6a89e] ml-auto shrink-0">
                                  {t.divisionName}
                                </span>
                              </Link>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Division Selector Tabs (if multiple divisions) */}
          {divisions.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              {divisions.map((div) => (
                <button
                  key={div.divisionId}
                  type="button"
                  onClick={() => setSelectedDivId(div.divisionId)}
                  className={`xp-btn text-xs font-extrabold px-3 py-1.5 ${
                    activeDivision?.divisionId === div.divisionId
                      ? "xp-btn-primary"
                      : ""
                  }`}
                >
                  {div.divisionName}
                </button>
              ))}
            </div>
          )}

          {/* Division Season Records Strip */}
          {records && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {records.longestGame && (
                <Link
                  href={matchStatsHref(
                    records.longestGame.seriesKey,
                    "/stats",
                    data.seasonSlug
                  )}
                  prefetch={false}
                  className="xp-inset p-3 rounded hover:border-[#c89b3c]/60 border border-white/10 transition block"
                >
                  <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#a6a89e]">
                    <Clock className="w-3.5 h-3.5 text-[#7cd438]" />
                    <span>Longest Game</span>
                  </div>
                  <div className="text-lg font-black text-white tabular-nums mt-0.5">
                    {records.longestGame.durationText}
                  </div>
                  <div className="text-[11px] font-semibold text-[#d7d4c8] truncate">
                    {records.longestGame.teamA} vs. {records.longestGame.teamB}
                  </div>
                  <div className="text-[10px] text-[#8e9286] mt-0.5">
                    {records.longestGame.roundLabel} •{" "}
                    {records.longestGame.dragons} Dragons •{" "}
                    {records.longestGame.barons} Barons
                  </div>
                </Link>
              )}

              {records.fastestWin && (
                <Link
                  href={matchStatsHref(
                    records.fastestWin.seriesKey,
                    "/stats",
                    data.seasonSlug
                  )}
                  prefetch={false}
                  className="xp-inset p-3 rounded hover:border-[#c89b3c]/60 border border-white/10 transition block"
                >
                  <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#a6a89e]">
                    <Zap className="w-3.5 h-3.5 text-[#00b8c9]" />
                    <span>Fastest Win</span>
                  </div>
                  <div className="text-lg font-black text-white tabular-nums mt-0.5">
                    {records.fastestWin.durationText}
                  </div>
                  <div className="text-[11px] font-semibold text-[#d7d4c8] truncate">
                    {records.fastestWin.winner} over {records.fastestWin.loser}
                  </div>
                  <div className="text-[10px] text-[#8e9286] mt-0.5">
                    {records.fastestWin.roundLabel}
                  </div>
                </Link>
              )}

              {records.bloodiestBrawl && (
                <Link
                  href={matchStatsHref(
                    records.bloodiestBrawl.seriesKey,
                    "/stats",
                    data.seasonSlug
                  )}
                  prefetch={false}
                  className="xp-inset p-3 rounded hover:border-[#c89b3c]/60 border border-white/10 transition block"
                >
                  <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#a6a89e]">
                    <Swords className="w-3.5 h-3.5 text-[#ff8a5c]" />
                    <span>Bloodiest Brawl</span>
                  </div>
                  <div className="text-lg font-black text-white tabular-nums mt-0.5">
                    {records.bloodiestBrawl.totalKills} combined kills
                  </div>
                  <div className="text-[11px] font-semibold text-[#d7d4c8] truncate">
                    {records.bloodiestBrawl.teamA} vs.{" "}
                    {records.bloodiestBrawl.teamB} (
                    {records.bloodiestBrawl.scoreline})
                  </div>
                  <div className="text-[10px] text-[#8e9286] mt-0.5">
                    {records.bloodiestBrawl.roundLabel}
                  </div>
                </Link>
              )}

              <div className="xp-inset p-3 rounded border border-white/10">
                <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#a6a89e]">
                  <Flame className="w-3.5 h-3.5 text-[#f0c020]" />
                  <span>Season Totals</span>
                </div>
                <div className="text-lg font-black text-white tabular-nums mt-0.5">
                  {records.seasonTotals.totalGames} games
                </div>
                <div className="text-[11px] font-semibold text-[#d7d4c8]">
                  {records.seasonTotals.totalDragons} Dragons •{" "}
                  {records.seasonTotals.totalBarons} Barons
                  {records.seasonTotals.totalPentakills > 0
                    ? ` • ${records.seasonTotals.totalPentakills} Pentakill${
                        records.seasonTotals.totalPentakills === 1 ? "" : "s"
                      }`
                    : ""}
                </div>
                {records.seasonTotals.dFlashWinRate !== null &&
                  records.seasonTotals.fFlashWinRate !== null && (
                    <div className="text-[10px] text-[#8e9286] mt-0.5 tabular-nums">
                      D Flash {Math.round(records.seasonTotals.dFlashWinRate)}%
                      WR vs. F Flash{" "}
                      {Math.round(records.seasonTotals.fFlashWinRate)}% WR
                    </div>
                  )}
              </div>
            </div>
          )}

          {/* Players | Teams Switcher + Role Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab("players")}
                className={`xp-btn text-xs font-extrabold px-3.5 py-1.5 ${
                  activeTab === "players" ? "xp-btn-primary" : ""
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Players ({activeDivision?.players.length ?? 0})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("teams")}
                className={`xp-btn text-xs font-extrabold px-3.5 py-1.5 ${
                  activeTab === "teams" ? "xp-btn-primary" : ""
                }`}
              >
                <Trophy className="w-3.5 h-3.5" />
                <span>Teams ({visibleTeams.length})</span>
              </button>
            </div>

            {activeTab === "players" && (
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setRoleFilter("all")}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold border transition cursor-pointer ${
                    roleFilter === "all"
                      ? "bg-[#173b24] border-[#3a804d] text-[#7cd438]"
                      : "bg-black/30 border-white/10 text-[#a6a89e] hover:text-white"
                  }`}
                >
                  All Roles
                </button>
                {LEAGUE_ROLES.map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => setRoleFilter(r.key)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-bold border transition cursor-pointer ${
                      roleFilter === r.key
                        ? "bg-[#173b24] border-[#3a804d] text-[#7cd438]"
                        : "bg-black/30 border-white/10 text-[#a6a89e] hover:text-white"
                    }`}
                  >
                    <img
                      src={r.icon}
                      alt={r.label}
                      className="w-3.5 h-3.5 object-contain"
                    />
                    <span className="hidden sm:inline">{r.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Cards Grid */}
          {activeTab === "players" ? (
            visiblePlayers.length === 0 ? (
              <div className="xp-inset p-8 text-center text-xs text-[#a6a89e]">
                No qualifying player Runback cards found for this filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 pt-2">
                {visiblePlayers.map((card) => (
                  <RankrRunbackCard
                    key={card.playerKey}
                    card={card}
                    divisionThemes={data.divisionThemes}
                    ddVersion={data.ddVersion}
                    linkToDetail
                    compactActions
                  />
                ))}
              </div>
            )
          ) : visibleTeams.length === 0 ? (
            <div className="xp-inset p-8 text-center text-xs text-[#a6a89e]">
              No team Runback cards found for this division.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 pt-2">
              {visibleTeams.map((card) => (
                <TeamRunbackCard
                  key={card.teamId}
                  card={card}
                  divisionThemes={data.divisionThemes}
                  ddVersion={data.ddVersion}
                  linkToDetail
                  compactActions
                />
              ))}
            </div>
          )}
        </div>
      </RetroWindow>
    </div>
  );
}
