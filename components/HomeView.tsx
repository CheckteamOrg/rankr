"use client";

import React, { useEffect, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Award,
  BarChart3,
  Calendar,
  ChevronRight,
  Crown,
  Eye,
  ListOrdered,
  Pointer,
  Trophy,
} from "lucide-react";
import { PICKEMS_ADMIN_ONLY } from "@/utils/pickemsFeatureGate";
import { RetroWindow } from "@/components/RetroWindow";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import { RecentContentPanel } from "@/components/RecentContentPanel";
import { RunbackAnnouncementBanner } from "@/components/RunbackAnnouncementBanner";
import { getRankColor } from "@/utils/rankColors";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import type { HomeData } from "@/utils/homeData";
import {
  matchStatsHref,
  playerStatsHref,
  statsHref as buildStatsHref,
  teamStatsHref,
} from "@/utils/statsLinks";

const FOCUS_STORAGE_KEY = "rankr_focused_season";
const FOCUS_COOKIE_NAME = "rankr_focused_season";

export function HomeView({
  data,
  isAdmin = false,
}: {
  data: HomeData;
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const [isFocusPending, startFocusTransition] = useTransition();
  const focusedSlug = data.focusedSeason?.slug ?? "";

  useEffect(() => {
    try {
      if (focusedSlug) {
        localStorage.setItem(FOCUS_STORAGE_KEY, focusedSlug);
      } else {
        localStorage.removeItem(FOCUS_STORAGE_KEY);
      }
    } catch {}
  }, [focusedSlug]);

  function setFocus(slug: string) {
    try {
      if (slug) {
        localStorage.setItem(FOCUS_STORAGE_KEY, slug);
        document.cookie = `${FOCUS_COOKIE_NAME}=${encodeURIComponent(
          slug
        )}; path=/; max-age=2592000; SameSite=Lax`;
      } else {
        localStorage.removeItem(FOCUS_STORAGE_KEY);
        document.cookie = `${FOCUS_COOKIE_NAME}=__all__; path=/; max-age=2592000; SameSite=Lax`;
      }
    } catch {}
    startFocusTransition(() => {
      router.replace(
        slug ? `/?season=${encodeURIComponent(slug)}` : "/?season=all"
      );
    });
  }

  const statsHref = buildStatsHref("/stats", focusedSlug || undefined);
  const schedulesHref = buildStatsHref("/schedules", focusedSlug || undefined);
  const pickemsHref = buildStatsHref("/pickems", focusedSlug || undefined);
  const consensusHref = "/consensus";
  const rankHref = "/create";
  const browseHref = "/browse";
  const canAccessPickems = !PICKEMS_ADMIN_ONLY || isAdmin;
  const recentArchived = data.archivedSeasons.slice(0, 3);
  const olderArchived = data.archivedSeasons.slice(3);

  const shouldGlowFocus = !focusedSlug && data.liveSeasons.length > 1;

  return (
    <div className="space-y-5">
      {data.focusedSeason &&
        !data.focusedSeason.isArchived &&
        data.focusedSeason.runbackEnabled && (
          <RunbackAnnouncementBanner
            leagueName={data.focusedSeason.leagueName}
            seasonName={data.focusedSeason.name}
            seasonSlug={data.focusedSeason.slug}
          />
        )}

      {/* 1. Top Row: Start Menu (left, stacked in navbar order) + Seasons Directory (right) */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
        <div className="md:col-span-5 flex flex-col">
          <RetroWindow title="Start" theme="scdl" className="h-full">
            <div className="grid grid-cols-2 md:grid-cols-1 gap-2 md:h-full md:content-between">
              <Link
                href={rankHref}
                className="xp-panel px-2.5 py-2.5 md:px-3.5 md:py-3 hover:border-[#f0c020]/70 hover:bg-[#f0c020]/5 transition group flex items-center gap-2 md:gap-3"
              >
                <ListOrdered className="w-5 h-5 text-[#f0c020] shrink-0 group-hover:scale-110 transition-transform" />
                <span className="text-sm font-extrabold text-[#f0ede0] group-hover:text-[#f0c020] whitespace-nowrap truncate">
                  Create
                </span>
              </Link>

              <Link
                href={browseHref}
                className="xp-panel px-2.5 py-2.5 md:px-3.5 md:py-3 hover:border-[#f0c020]/70 hover:bg-[#f0c020]/5 transition group flex items-center gap-2 md:gap-3"
              >
                <Eye className="w-5 h-5 text-[#f0c020] shrink-0 group-hover:scale-110 transition-transform" />
                <span className="text-sm font-extrabold text-[#f0ede0] group-hover:text-[#f0c020] whitespace-nowrap truncate">
                  <span className="md:hidden">Browse</span>
                  <span className="hidden md:inline">Browse Content</span>
                </span>
              </Link>

              <Link
                href={consensusHref}
                className="xp-panel px-2.5 py-2.5 md:px-3.5 md:py-3 hover:border-[#f0c020]/70 hover:bg-[#f0c020]/5 transition group flex items-center gap-2 md:gap-3"
              >
                <Trophy className="w-5 h-5 text-[#f0c020] shrink-0 group-hover:scale-110 transition-transform" />
                <span className="text-sm font-extrabold text-[#f0ede0] group-hover:text-[#f0c020] whitespace-nowrap truncate">
                  Consensus
                </span>
              </Link>

              <Link
                href={statsHref}
                className="xp-panel px-2.5 py-2.5 md:px-3.5 md:py-3 hover:border-[#f0c020]/70 hover:bg-[#f0c020]/5 transition group flex items-center gap-2 md:gap-3"
              >
                <BarChart3 className="w-5 h-5 text-[#f0c020] shrink-0 group-hover:scale-110 transition-transform" />
                <span className="text-sm font-extrabold text-[#f0ede0] group-hover:text-[#f0c020] whitespace-nowrap truncate">
                  Stats
                </span>
              </Link>

              <Link
                href={schedulesHref}
                className="xp-panel px-2.5 py-2.5 md:px-3.5 md:py-3 hover:border-[#f0c020]/70 hover:bg-[#f0c020]/5 transition group flex items-center gap-2 md:gap-3"
              >
                <Calendar className="w-5 h-5 text-[#f0c020] shrink-0 group-hover:scale-110 transition-transform" />
                <span className="text-sm font-extrabold text-[#f0ede0] group-hover:text-[#f0c020] whitespace-nowrap truncate">
                  Schedules
                </span>
              </Link>

              {canAccessPickems ? (
                <Link
                  href={pickemsHref}
                  className="xp-panel px-2.5 py-2.5 md:px-3.5 md:py-3 hover:border-[#f0c020]/70 hover:bg-[#f0c020]/5 transition group flex items-center gap-2 md:gap-3"
                >
                  <Pointer className="w-5 h-5 text-[#f0c020] shrink-0 group-hover:scale-110 transition-transform" />
                  <span className="text-sm font-extrabold text-[#f0ede0] group-hover:text-[#f0c020] whitespace-nowrap truncate">
                    Pick&apos;ems
                  </span>
                </Link>
              ) : (
                <div
                  aria-disabled="true"
                  title="Pick'ems — Coming Soon"
                  className="xp-panel px-2.5 py-2.5 md:px-3.5 md:py-3 flex items-center justify-between gap-2 opacity-55 cursor-not-allowed select-none"
                >
                  <span className="flex items-center gap-2 md:gap-3 min-w-0">
                    <Pointer className="w-5 h-5 text-[#a6a89e] shrink-0" />
                    <span className="text-sm font-extrabold text-[#a6a89e] whitespace-nowrap truncate">
                      Pick&apos;ems
                    </span>
                  </span>
                  <span className="hidden sm:inline text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-black/40 border border-white/15 text-[#a6a89e] shrink-0">
                    Soon
                  </span>
                </div>
              )}
            </div>
          </RetroWindow>
        </div>

        <div className="md:col-span-7 flex flex-col">
          <RetroWindow title="Directory" theme="scdl" className="h-full">
            <div className="space-y-4">
              <div className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#7cd438]">
                  Live Seasons
                </div>
                {data.liveSeasons.length === 0 ? (
                  <div className="xp-inset p-4 text-xs text-[#a6a89e]">
                    No live seasons.
                  </div>
                ) : (
                  data.liveSeasons.map((season) => (
                    <div key={season.id} className="xp-panel p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {season.leagueLogoUrl && (
                            <img
                              src={season.leagueLogoUrl}
                              alt={season.leagueName}
                              width={36}
                              height={36}
                              className="w-9 h-9 object-contain shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="text-[10px] uppercase font-bold text-[#a6a89e] truncate">
                              {season.leagueName}
                            </div>
                            <div className="text-sm font-bold text-[#f0ede0]">
                              {season.name}{" "}
                              <span className="text-xs font-normal text-[#a6a89e]">
                                ({season.playerCount} players)
                              </span>
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setFocus(
                              focusedSlug === season.slug ? "" : season.slug
                            )
                          }
                          className={`xp-btn text-xs shrink-0 ${
                            focusedSlug === season.slug
                              ? "xp-btn-primary"
                              : shouldGlowFocus
                              ? "xp-btn-gold shadow-[0_0_14px_rgba(240,192,32,0.5)] animate-pulse"
                              : ""
                          }`}
                        >
                          {focusedSlug === season.slug ? "Focused ✓" : "Focus"}
                        </button>
                      </div>

                      {season.divisions.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {season.divisions.map((div) => (
                            <div
                              key={div.id}
                              style={{ borderLeftColor: div.primaryColor }}
                              className="xp-inset p-2.5 border-l-4 flex items-center gap-2.5"
                            >
                              {div.logoUrl && (
                                <img
                                  src={div.logoUrl}
                                  alt={div.name}
                                  width={32}
                                  height={32}
                                  className="w-8 h-8 object-contain shrink-0"
                                />
                              )}
                              <div className="min-w-0">
                                <div
                                  style={{ color: div.accentTextColor }}
                                  className="text-xs font-extrabold truncate"
                                >
                                  {div.name}
                                </div>
                                <div className="text-[11px] text-[#a6a89e]">
                                  {div.teamCount} teams
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#a6a89e]">
                    Past Seasons
                  </div>
                  {data.archivedSeasons.length > 0 && (
                    <Link
                      href="/past-seasons"
                      prefetch={false}
                      className="text-[11px] font-bold text-[#f0c020] hover:underline"
                    >
                      View All ({data.archivedSeasons.length}) &rarr;
                    </Link>
                  )}
                </div>
                {data.archivedSeasons.length === 0 ? (
                  <div className="xp-inset p-3 text-xs text-[#a6a89e]">
                    No past seasons yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {recentArchived.map((season) => {
                        const landingPath = season.hasStats
                          ? "/stats"
                          : season.hasContent
                          ? "/consensus"
                          : "/schedules";
                        return (
                          <Link
                            key={season.id}
                            href={`${landingPath}?season=${encodeURIComponent(
                              season.slug
                            )}`}
                            prefetch={false}
                            className="group xp-panel p-2.5 flex items-center justify-between gap-2.5 hover:border-[#f0c020]/70 hover:bg-[#f0c020]/5 transition"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {season.leagueLogoUrl ? (
                                <img
                                  src={season.leagueLogoUrl}
                                  alt={season.leagueName}
                                  width={24}
                                  height={24}
                                  loading="lazy"
                                  className="w-6 h-6 object-contain shrink-0"
                                />
                              ) : (
                                <Award
                                  aria-hidden="true"
                                  className="w-6 h-6 text-[#c89b3c] shrink-0"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="text-[10px] uppercase font-bold text-[#a6a89e] truncate">
                                  {season.leagueName}
                                </div>
                                <div className="text-xs font-bold text-[#f0ede0] group-hover:text-[#f0c020] transition-colors truncate">
                                  {season.name}
                                </div>
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-[#a6a89e] group-hover:text-[#f0c020] group-hover:translate-x-0.5 transition-all shrink-0" />
                          </Link>
                        );
                      })}
                      {olderArchived.length > 0 && (
                        <div className="xp-panel p-2.5 flex items-center gap-2">
                          <label
                            htmlFor="older-seasons-select"
                            className="sr-only"
                          >
                            Older archived seasons
                          </label>
                          <select
                            id="older-seasons-select"
                            defaultValue=""
                            onChange={(e) => {
                              const slug = e.target.value;
                              if (!slug) return;
                              const target = olderArchived.find(
                                (s) => s.slug === slug
                              );
                              if (!target) return;
                              const landingPath = target.hasStats
                                ? "/stats"
                                : target.hasContent
                                ? "/consensus"
                                : "/schedules";
                              router.push(
                                `${landingPath}?season=${encodeURIComponent(
                                  target.slug
                                )}`
                              );
                            }}
                            className="xp-inset w-full px-2 py-1 text-xs font-bold text-[#e8e5d8]"
                          >
                            <option value="">
                              Older seasons ({olderArchived.length})...
                            </option>
                            {olderArchived.map((s) => (
                              <option key={s.id} value={s.slug}>
                                {s.leagueName}: {s.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </RetroWindow>
        </div>
      </div>

      {/* 2. Recently Published Content */}
      {(!data.focusedSeason ||
        data.focusedSeason.hasContent ||
        data.recentContent.length > 0) && (
        <RetroWindow title="Recently Published Content" theme="scdl">
          <div
            className={`transition-opacity duration-150 ${
              isFocusPending ? "opacity-60 pointer-events-none" : "opacity-100"
            }`}
          >
            {data.recentContent.length === 0 ? (
              <div className="xp-inset p-4 text-xs text-[#a6a89e]">
                No published content yet for this scope.
              </div>
            ) : (
              <RecentContentPanel
                key={focusedSlug || "all"}
                initialItems={data.recentContent}
                browseHref={browseHref}
                seasonIds={data.recentSeasonIds}
              />
            )}
          </div>
        </RetroWindow>
      )}

      {/* 3. Consensus Power Ranking Snapshot */}
      {data.consensusSnapshots.length > 0 && (
        <RetroWindow title="Consensus Power Ranking" theme="scdl">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.consensusSnapshots.map((snap) => (
              <div
                key={`${snap.seasonSlug}-${snap.divisionSlug}`}
                className="rounded-2xl border-2 border-[#c89b3c]/80 overflow-hidden bg-[#181e1c]"
              >
                <div
                  style={{
                    background: `linear-gradient(135deg, ${snap.primaryColor}66 0%, #121615 72%)`,
                  }}
                  className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#c89b3c]/45"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {snap.divisionLogoUrl && (
                      <img
                        src={snap.divisionLogoUrl}
                        alt={snap.divisionName}
                        width={28}
                        height={28}
                        loading="lazy"
                        className="w-7 h-7 object-contain shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="wow-heading text-sm font-extrabold text-white tracking-wide truncate">
                        {snap.divisionName}
                      </div>
                      <div className="text-[11px] font-semibold text-[#d6d3c4] leading-snug">
                        <div>
                          {snap.seasonName} • {snap.editionName}
                          <span className="hidden sm:inline">
                            {" "}• {snap.submissionCount}{" "}
                            {snap.submissionCount === 1
                              ? "ranking"
                              : "rankings"}
                          </span>
                        </div>
                        <div className="sm:hidden">
                          {snap.submissionCount}{" "}
                          {snap.submissionCount === 1 ? "ranking" : "rankings"}
                        </div>
                      </div>
                    </div>
                  </div>
                  <Link
                    href={
                      snap.divisionSlug
                        ? `/consensus?season=${encodeURIComponent(
                            snap.seasonSlug
                          )}&division=${encodeURIComponent(snap.divisionSlug)}`
                        : `/consensus?season=${encodeURIComponent(
                            snap.seasonSlug
                          )}`
                    }
                    prefetch={false}
                    className="xp-btn text-xs shrink-0"
                  >
                    <Trophy className="w-3.5 h-3.5 text-[#f0c020] shrink-0" />
                    <span>View All</span>
                  </Link>
                </div>

                <div className="divide-y divide-white/10">
                  {(() => {
                    const topAvgDisplay = snap.topTeams[0]
                      ? snap.topTeams[0].averageRank.toFixed(2)
                      : null;
                    return snap.topTeams.map((t, idx) => {
                      const rankColor = getRankColor(idx, 8);
                      const isLeader =
                        topAvgDisplay !== null &&
                        t.averageRank.toFixed(2) === topAvgDisplay;
                      return (
                        <div
                          key={`${snap.divisionSlug}-${t.rank}-${t.teamName}`}
                          style={{ backgroundColor: rankColor.rowBg }}
                          className="flex items-center justify-between gap-3 px-4 py-2.5"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="relative flex flex-col items-center shrink-0">
                              {isLeader && (
                                <Crown className="w-3 h-3 text-[#f0c020] -mb-0.5" />
                              )}
                            <span
                              style={{ backgroundColor: rankColor.badgeBg }}
                              className="w-8 h-8 rounded-lg border border-white/20 flex items-center justify-center text-sm font-black text-white tabular-nums"
                            >
                              {t.rank}
                            </span>
                          </div>
                          {t.teamId && (snap.canScout ?? true) ? (
                            <Link
                              href={teamStatsHref(t.teamId, "/stats", snap.seasonSlug)}
                              prefetch={false}
                              className="flex items-center gap-3 min-w-0 group"
                              title={`View ${t.teamName} stats`}
                            >
                              {t.teamLogoUrl && (
                                <img
                                  src={t.teamLogoUrl}
                                  alt={t.teamName}
                                  width={36}
                                  height={36}
                                  loading="lazy"
                                  className="w-8 h-8 sm:w-9 sm:h-9 object-contain shrink-0"
                                />
                              )}
                              <span className="text-sm sm:text-base font-extrabold text-white group-hover:text-[#f0c020] transition-colors truncate">
                                {t.teamName}
                              </span>
                            </Link>
                          ) : (
                            <>
                              {t.teamLogoUrl && (
                                <img
                                  src={t.teamLogoUrl}
                                  alt={t.teamName}
                                  width={36}
                                  height={36}
                                  loading="lazy"
                                  className="w-8 h-8 sm:w-9 sm:h-9 object-contain shrink-0"
                                />
                              )}
                              <span className="text-sm sm:text-base font-extrabold text-white truncate">
                                {t.teamName}
                              </span>
                            </>
                          )}
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-black/45 border border-white/15 text-sm font-bold text-[#f0ede0] tabular-nums shrink-0">
                          {t.averageRank.toFixed(2)}{" "}
                          <span className="text-[11px] font-semibold text-[#a6a89e]">
                            avg
                          </span>
                        </span>
                      </div>
                    );
                  });
                  })()}
                </div>
              </div>
            ))}
          </div>
        </RetroWindow>
      )}

      {/* 3. Season Stats */}
      {(data.recentMatches.length > 0 ||
        data.divisionStandings.length > 0 ||
        data.divisionTopPerformers.length > 0) && (
        <RetroWindow title="Season Stats" theme="scdl">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {/* Left Col: Top Performers (top) + Standings (bottom) */}
            <div className="md:col-span-7 space-y-4">
              {data.divisionTopPerformers.length > 0 && (
                <div className="space-y-2.5">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020]">
                    Top Performers{" "}
                    <span className="text-[#a6a89e] font-bold">
                      — {data.statsStageLabel ?? "Regular Season"}
                    </span>
                  </h2>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {data.divisionTopPerformers.map((div) => (
                      <div
                        key={div.divisionId}
                        style={{
                          boxShadow: "0 0 18px rgba(240, 192, 32, 0.16)",
                          backgroundImage: `linear-gradient(135deg, ${div.primaryColor}2e 0%, rgba(23, 27, 25, 0.95) 65%)`,
                        }}
                        className="rounded-lg border-2 border-[#f0c020]/80 overflow-hidden bg-[#171b19]"
                      >
                        <div
                          style={{
                            background: `linear-gradient(90deg, ${div.primaryColor}48 0%, rgba(42, 34, 16, 0.92) 100%)`,
                          }}
                          className="bg-[#2a2210] border-b-2 border-[#f0c020]/70 px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {div.logoUrl && (
                              <img
                                src={div.logoUrl}
                                alt={div.divisionName}
                                width={20}
                                height={20}
                                loading="lazy"
                                className="w-5 h-5 object-contain shrink-0"
                              />
                            )}
                            <span
                              style={{ color: div.accentTextColor }}
                              className="text-xs font-extrabold uppercase tracking-wider truncate"
                            >
                              {div.divisionName}
                            </span>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-wider text-[#f0c020]/90 shrink-0">
                            <RankrLogoIcon className="w-4 h-3.5 text-[#f0c020] shrink-0" />
                            <span>Rating</span>
                          </span>
                        </div>
                        <div className="divide-y divide-[#f0c020]/15">
                          {div.players.map((p, idx) => {
                            const roleMeta = getRoleMeta(p.role as LeagueRole);
                            const topRating = div.players[0]?.rating;
                            const isLeader =
                              idx === 0 ||
                              (topRating !== undefined &&
                                p.rating.toFixed(1) === topRating.toFixed(1));
                            return (
                              <Link
                                key={p.playerKey}
                                href={playerStatsHref(
                                  p.playerKey,
                                  "/stats",
                                  focusedSlug || undefined
                                )}
                                prefetch={false}
                                className={`px-3 py-2 flex items-center justify-between gap-2 transition hover:bg-[#f0c020]/10 text-xs ${
                                  isLeader ? "bg-[#f0c020]/10" : ""
                                }`}
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    className={`w-4 text-center font-extrabold tabular-nums shrink-0 ${
                                      isLeader
                                        ? "text-[#f0c020]"
                                        : "text-[#c89b3c]"
                                    }`}
                                  >
                                    {idx + 1}
                                  </span>
                                  <img
                                    src={roleMeta.icon}
                                    alt={roleMeta.label}
                                    width={14}
                                    height={14}
                                    loading="lazy"
                                    className="w-3.5 h-3.5 object-contain shrink-0"
                                  />
                                  {p.teamLogoUrl && (
                                    <img
                                      src={p.teamLogoUrl}
                                      alt={p.teamName}
                                      width={16}
                                      height={16}
                                      loading="lazy"
                                      className="w-4 h-4 object-contain shrink-0"
                                    />
                                  )}
                                  <span
                                    className={`font-extrabold truncate flex items-center gap-1 ${
                                      isLeader
                                        ? "text-[#fff4cc]"
                                        : "text-[#f0ede0]"
                                    }`}
                                  >
                                    <span className="truncate">
                                      {p.displayName}
                                    </span>
                                    {isLeader && (
                                      <Crown className="w-3.5 h-3.5 text-[#f0c020] shrink-0 drop-shadow-[0_0_6px_rgba(240,192,32,0.75)]" />
                                    )}
                                  </span>
                                </div>
                                <span
                                  className={`font-black tabular-nums shrink-0 ${
                                    isLeader
                                      ? "text-[#f0c020]"
                                      : "text-[#7cd438]"
                                  }`}
                                >
                                  {p.rating.toFixed(1)}
                                </span>
                              </Link>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {data.divisionStandings.length > 0 && (
                <div className="space-y-2.5">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020]">
                    {data.statsIsSwiss
                      ? "Swiss Standings (Top 4)"
                      : "Standings (Top 4)"}{" "}
                    <span className="text-[#a6a89e] font-bold">
                      — {data.statsStageLabel ?? "Regular Season"}
                    </span>
                  </h2>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {data.divisionStandings.map((div) => (
                      <div
                        key={div.divisionId}
                        style={{
                          borderColor: `${div.primaryColor}55`,
                          borderTopColor: div.primaryColor,
                          background: `linear-gradient(135deg, ${div.primaryColor}26 0%, #121615 65%)`,
                        }}
                        className="xp-panel p-3 border-t-2 space-y-2"
                      >
                        <div className="flex items-center gap-2 pb-1.5 border-b border-white/10">
                          {div.logoUrl && (
                            <img
                              src={div.logoUrl}
                              alt={div.divisionName}
                              width={20}
                              height={20}
                              loading="lazy"
                              className="w-5 h-5 object-contain shrink-0"
                            />
                          )}
                          <span
                            style={{ color: div.accentTextColor }}
                            className="text-xs font-extrabold uppercase tracking-wider truncate"
                          >
                            {div.divisionName}
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {div.teams.map((t, idx) => {
                            const rowInner = (
                              <>
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="w-5 text-center font-black text-[#f0c020] tabular-nums shrink-0">
                                    #{t.seed ?? idx + 1}
                                  </span>
                                  {t.logoUrl && (
                                    <img
                                      src={t.logoUrl}
                                      alt={t.teamName}
                                      width={20}
                                      height={20}
                                      loading="lazy"
                                      className="w-5 h-5 object-contain shrink-0 group-hover:scale-105 transition-transform"
                                    />
                                  )}
                                  <span className="font-extrabold text-[#f0ede0] group-hover:text-[#f0c020] transition-colors truncate">
                                    {t.teamName}
                                  </span>
                                  {t.swissStatus === "qualified" && (
                                    <span className="px-1 py-0.5 rounded bg-[#7cd438]/15 border border-[#7cd438]/45 text-[9px] font-extrabold uppercase text-[#7cd438] shrink-0">
                                      Qual
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    className={`font-black tabular-nums ${
                                      t.seriesWins >= t.seriesLosses
                                        ? "text-[#7cd438]"
                                        : "text-[#ff857a]"
                                    }`}
                                  >
                                    {t.seriesWins}-{t.seriesLosses}
                                  </span>
                                  {(data.statsCanScout ?? true) && (
                                    <ChevronRight className="w-3.5 h-3.5 text-[#a6a89e] group-hover:text-[#f0c020] group-hover:translate-x-0.5 transition-all" />
                                  )}
                                </div>
                              </>
                            );
                            return (data.statsCanScout ?? true) ? (
                              <Link
                                key={t.teamId}
                                href={teamStatsHref(
                                  t.teamId,
                                  "/stats",
                                  focusedSlug || undefined
                                )}
                                prefetch={false}
                                className="group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-white/15 bg-black/40 hover:!bg-[#f0c020]/10 hover:!border-[#f0c020]/80 transition text-xs"
                              >
                                {rowInner}
                              </Link>
                            ) : (
                              <div
                                key={t.teamId}
                                className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-white/15 bg-black/40 text-xs"
                              >
                                {rowInner}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Col: Vertically Stacked Recent Match Results */}
            {data.recentMatches.length > 0 && (
              <div className="md:col-span-5 space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020]">
                  Recent Match Results
                </h2>
                <div className="space-y-2.5">
                  {data.recentMatches.map((m) => {
                    const isManualMatch = m.seriesKey.startsWith("manual:");
                    const cardStyle = {
                      borderLeftColor: m.divisionColor,
                      background: `linear-gradient(90deg, ${m.divisionColor}24 0%, #121615 55%)`,
                    };
                    const cardInner = (
                      <>
                        <div className="flex flex-col items-center text-center gap-1 min-w-0">
                          {m.teamALogoUrl && (
                            <img
                              src={m.teamALogoUrl}
                              alt={m.teamA}
                              width={36}
                              height={36}
                              loading="lazy"
                              className="w-9 h-9 object-contain"
                            />
                          )}
                          <span
                            className={`text-xs font-bold truncate w-full ${
                              m.teamAWins > m.teamBWins
                                ? "text-[#7cd438]"
                                : "text-[#e8e5d8]"
                            }`}
                          >
                            {m.teamA}
                          </span>
                        </div>

                        <div className="flex flex-col items-center text-center space-y-0.5">
                          {m.divisionName && (
                            <span
                              style={{ color: m.divisionTextColor }}
                              className="text-[10px] font-extrabold uppercase tracking-wider leading-tight"
                            >
                              {m.divisionName}
                            </span>
                          )}
                          <span className="text-xl font-black text-[#f0c020] tabular-nums leading-none">
                            {m.teamAWins} - {m.teamBWins}
                          </span>
                          <span className="text-[10px] font-semibold uppercase text-[#8e9286]">
                            {m.roundLabel}
                          </span>
                        </div>

                        <div className="flex flex-col items-center text-center gap-1 min-w-0">
                          {m.teamBLogoUrl && (
                            <img
                              src={m.teamBLogoUrl}
                              alt={m.teamB}
                              width={36}
                              height={36}
                              loading="lazy"
                              className="w-9 h-9 object-contain"
                            />
                          )}
                          <span
                            className={`text-xs font-bold truncate w-full ${
                              m.teamBWins > m.teamAWins
                                ? "text-[#7cd438]"
                                : "text-[#e8e5d8]"
                            }`}
                          >
                            {m.teamB}
                          </span>
                        </div>
                      </>
                    );

                    return isManualMatch ? (
                      <div
                        key={m.seriesKey}
                        style={cardStyle}
                        className="xp-panel p-3 border-l-4 grid grid-cols-3 items-center gap-2"
                      >
                        {cardInner}
                      </div>
                    ) : (
                      <Link
                        key={m.seriesKey}
                        href={matchStatsHref(
                          m.seriesKey,
                          "/stats",
                          focusedSlug || undefined
                        )}
                        prefetch={false}
                        style={cardStyle}
                        className="xp-panel p-3 border-l-4 hover:brightness-125 hover:!border-[#f0c020]/80 hover:shadow-[0_0_14px_rgba(240,192,32,0.22)] transition-all grid grid-cols-3 items-center gap-2"
                      >
                        {cardInner}
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <div className="flex justify-end pt-3">
            <Link href={statsHref} className="xp-btn text-xs">
              <BarChart3 className="w-3.5 h-3.5 text-[#f0c020] shrink-0" />
              <span>Full Stats Dashboard</span>
            </Link>
          </div>
        </RetroWindow>
      )}
    </div>
  );
}
