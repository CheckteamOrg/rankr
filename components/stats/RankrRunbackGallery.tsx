"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Search, Sparkles, X } from "lucide-react";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import {
  playerRunbackHref,
  runbackHref,
  statsHref,
} from "@/utils/statsLinks";
import type { LoadedSeasonRunback } from "@/utils/runbackServer";

interface RankrRunbackGalleryProps {
  data: LoadedSeasonRunback;
  initialDivision?: string;
  isStaffPreview?: boolean;
  isStaff?: boolean;
  staffLeagueIds?: string[] | null;
}

export function RankrRunbackGallery({
  data,
  initialDivision,
  isStaffPreview = false,
  isStaff = false,
  staffLeagueIds,
}: RankrRunbackGalleryProps) {
  const router = useRouter();
  const divisions = data.bundle.divisions;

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

  // Players-only search by rostered summoner name (stripped of tagline or full Riot ID)
  const matchedPlayers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return searchablePlayers
      .filter((p) => {
        const display = p.displayName.toLowerCase();
        const stripped = p.riotId.split("#")[0]?.trim().toLowerCase() ?? "";
        const full = p.riotId.toLowerCase();
        return (
          display.includes(q) || stripped.includes(q) || full.includes(q)
        );
      })
      .sort((a, b) => {
        const aStarts = a.displayName.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.displayName.toLowerCase().startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.displayName.localeCompare(b.displayName);
      })
      .slice(0, 8);
  }, [searchQuery, searchablePlayers]);

  const liveOrArchivedSeasons = data.allSeasons.filter((s) => {
    if (s.isArchived || s.runbackEnabled || s.slug === data.seasonSlug) {
      return true;
    }
    if (!isStaff) return false;
    if (staffLeagueIds === null || staffLeagueIds === undefined) return true;
    return Boolean(s.leagueId && staffLeagueIds.includes(s.leagueId));
  });

  const headingTitle = focusedDivision
    ? `${data.leagueName} ${data.seasonName} • ${focusedDivision.divisionName}`
    : `${data.leagueName} ${data.seasonName}`;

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
                router.push(runbackHref(slug));
              }
            }}
            className="xp-inset px-2.5 py-1 text-xs font-bold"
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
        )}
      </div>

      {isStaffPreview && !data.isRunbackLive && (
        <div className="xp-panel border border-[#f0c020]/70 bg-[#2a2210]/90 px-3.5 py-2 text-xs font-bold text-[#f0c020] flex items-center gap-2">
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>
            Admin Preview - Rankr Runback is not public for this season yet.
          </span>
        </div>
      )}

      {/* Consensus-Style Award Spotlight Frame */}
      <div className="relative rounded-2xl border border-[#c89b3c]/50 bg-[#0d1412] shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
        >
          <div className="absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,_rgba(240,192,32,0.18),_rgba(23,59,36,0.16)_45%,_transparent_75%)]" />
        </div>

        <div className="relative z-10 min-h-[420px] py-16 px-4 sm:px-8 flex flex-col items-center justify-center text-center">
          <div className="w-full max-w-3xl space-y-6">
            {/* Brand Lockup: Gold Wireframe Logo + Rankr Wordmark + White Stylized RUNBACK */}
            <div className="flex flex-wrap items-center justify-center gap-3 pb-1">
              <div className="inline-flex items-center gap-2.5">
                <RankrLogoIcon className="w-10 h-8 sm:w-11 sm:h-9 text-[#f0c020] drop-shadow-[0_4px_12px_rgba(0,0,0,0.85)] shrink-0" />
                <span className="wow-heading text-3xl sm:text-4xl font-bold text-[#f0c020] tracking-wide leading-none drop-shadow-[0_3px_10px_rgba(0,0,0,0.85)]">
                  Rankr
                </span>
              </div>
              <span
                style={{
                  fontFamily:
                    "'PT Serif Local', 'PT Serif', 'Times New Roman', Times, serif",
                }}
                className="text-lg sm:text-xl font-bold tracking-[0.34em] pl-[0.34em] uppercase text-[#f5f2e6] leading-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]"
              >
                RUNBACK
              </span>
            </div>

            {/* League Logo + Non-Wrapping League - Season/Division Line */}
            <div className="space-y-2.5">
              <h1 className="wow-heading text-lg sm:text-2xl font-extrabold text-white tracking-tight inline-flex items-center justify-center gap-2.5 sm:whitespace-nowrap max-w-full">
                {data.leagueLogoUrl && (
                  <img
                    src={data.leagueLogoUrl}
                    alt={data.leagueName}
                    className="w-7 h-7 sm:w-8 sm:h-8 object-contain shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]"
                  />
                )}
                <span>{headingTitle}</span>
              </h1>
              <p className="text-sm sm:text-base text-[#c7c5b8]">
                Search your summoner name to claim your Runback cards for this
                season.
              </p>
            </div>

            <div ref={searchBoxRef} className="relative w-full max-w-lg mx-auto">
              <div className="relative flex items-center">
                <Search className="w-5 h-5 text-[#a6a89e] absolute left-4 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && matchedPlayers.length > 0) {
                      e.preventDefault();
                      setSearchOpen(false);
                      router.push(
                        playerRunbackHref(
                          matchedPlayers[0].playerKey,
                          data.seasonSlug
                        )
                      );
                    }
                  }}
                  placeholder="Enter your summoner name..."
                  className="w-full rounded-full bg-[#0e1512] border-2 border-[#365a44] pl-12 pr-11 py-3.5 text-sm sm:text-base font-semibold text-white placeholder:text-[#7e8781] shadow-[inset_0_2px_6px_rgba(0,0,0,0.65),0_8px_24px_rgba(0,0,0,0.45)] focus:outline-none focus:border-[#f0c020] transition"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="absolute right-4 text-[#a6a89e] hover:text-white transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {searchOpen && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-2 z-40 rounded-2xl border border-[#c89b3c]/60 bg-[#101714] shadow-2xl p-2 max-h-80 overflow-y-auto text-left">
                  {matchedPlayers.length === 0 ? (
                    <div className="px-3 py-4 text-xs text-[#a6a89e] text-center">
                      No rostered players matching &ldquo;{searchQuery.trim()}
                      &rdquo;
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      {matchedPlayers.map((p) => {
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
                            className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 text-sm transition"
                          >
                            <img
                              src={rm.icon}
                              alt={rm.label}
                              className="w-4 h-4 object-contain shrink-0"
                            />
                            <span className="font-bold text-white truncate">
                              {p.displayName}
                            </span>
                            <span className="text-xs text-[#a6a89e] truncate ml-auto">
                              {p.teamName}
                              {!focusedDivision && p.divisionName
                                ? ` \u2022 ${p.divisionName}`
                                : ""}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}