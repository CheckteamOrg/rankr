"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Calendar,
  Flame,
  GitBranch,
  Loader2,
  Share2,
  Shield,
  Sparkles,
  Trophy,
} from "lucide-react";
import type {
  Division,
  DivisionTheme,
  Team,
} from "@/types/database";
import { RetroWindow } from "@/components/RetroWindow";
import { ArchivedSeasonBanner } from "@/components/ArchivedSeasonBanner";
import { resolveEffectiveTheme } from "@/utils/themes";
import { formatLeagueSeasonScope } from "@/utils/formatters";
import {
  setPreferredDivisionCookie,
} from "@/utils/visitorPreferences";
import type {
  PickemCrystalBallOption,
  PickemsDivisionPublicPayload,
  UserPickemsState,
} from "@/utils/pickemsServer";
import { WeeklyPicksPanel } from "@/components/pickems/WeeklyPicksPanel";
import { BracketChallengePanel } from "@/components/pickems/BracketChallengePanel";
import { CrystalBallPanel } from "@/components/pickems/CrystalBallPanel";
import { PickemsLeaderboardPanel } from "@/components/pickems/PickemsLeaderboardPanel";
import { PickemShareCardModal } from "@/components/pickems/PickemShareCardModal";

export type PickemsTabKey = "matches" | "bracket" | "crystal-ball" | "leaderboard";

export interface PickemsSeasonOption {
  id: string;
  slug: string;
  name: string;
  themeKey?: string | null;
  is_active: boolean;
  is_archived: boolean;
  isSandbox?: boolean;
  leagueName: string;
  leagueShortName: string;
  leagueLogoUrl: string | null;
  leagueThemeKey?: string | null;
}

interface PickemsHubProps {
  seasons: PickemsSeasonOption[];
  selectedSeason: PickemsSeasonOption;
  divisions: Division[];
  selectedDivision: Division | null;
  divisionThemes: DivisionTheme[];
  teams: Team[];
  publicPayload: PickemsDivisionPublicPayload;
  userState: UserPickemsState;
  currentUser: {
    id: string;
    username: string;
    avatarUrl: string | null;
    backupAvatarUrl: string | null;
  } | null;
  isBanned?: boolean;
  championOptions: PickemCrystalBallOption[];
  initialTab: PickemsTabKey;
}

export function PickemsHub({
  seasons,
  selectedSeason,
  divisions,
  selectedDivision,
  divisionThemes,
  teams,
  publicPayload,
  userState,
  currentUser,
  isBanned = false,
  championOptions,
  initialTab,
}: PickemsHubProps) {
  const router = useRouter();
  const { config } = publicPayload;

  const availableTabs = useMemo(() => {
    const list: Array<{
      key: PickemsTabKey;
      label: string;
      icon: React.ReactNode;
    }> = [];
    if (config.match_pickems_enabled) {
      list.push({
        key: "matches",
        label: "Weekly Picks",
        icon: <Calendar className="w-3.5 h-3.5 shrink-0" />,
      });
    }
    if (config.bracket_enabled) {
      list.push({
        key: "bracket",
        label: "Playoff Bracket",
        icon: <GitBranch className="w-3.5 h-3.5 shrink-0" />,
      });
    }
    if (config.crystal_ball_enabled) {
      list.push({
        key: "crystal-ball",
        label: "Crystal Ball",
        icon: <Sparkles className="w-3.5 h-3.5 shrink-0" />,
      });
    }
    list.push({
      key: "leaderboard",
      label: "Leaderboard",
      icon: <Trophy className="w-3.5 h-3.5 shrink-0" />,
    });
    return list;
  }, [
    config.match_pickems_enabled,
    config.bracket_enabled,
    config.crystal_ball_enabled,
  ]);

  const resolvedInitialTab = availableTabs.some((t) => t.key === initialTab)
    ? initialTab
    : availableTabs[0]?.key ?? "leaderboard";
  const [activeTab, setActiveTab] = useState<PickemsTabKey>(resolvedInitialTab);
  const [shareOpen, setShareOpen] = useState(false);
  const [isNavigating, startTransition] = useTransition();
  const [pendingScopeKey, setPendingScopeKey] = useState<string | null>(null);

  const teamsById = useMemo(
    () => new Map(teams.map((t) => [t.id, t])),
    [teams]
  );

  const activeTheme = useMemo(
    () =>
      resolveEffectiveTheme({
        divisionThemeKey: selectedDivision?.theme_key ?? selectedDivision?.slug,
        seasonThemeKey: selectedSeason.themeKey,
        leagueThemeKey: selectedSeason.leagueThemeKey,
        themes: divisionThemes,
      }),
    [
      selectedDivision?.theme_key,
      selectedDivision?.slug,
      selectedSeason.themeKey,
      selectedSeason.leagueThemeKey,
      divisionThemes,
    ]
  );

  const myIndex = currentUser
    ? publicPayload.leaderboard.findIndex((e) => e.userId === currentUser.id)
    : -1;
  const myRank = myIndex >= 0 ? myIndex + 1 : null;
  const myStats = myIndex >= 0 ? publicPayload.leaderboard[myIndex] : null;

  const divisionLabel =
    selectedDivision?.name ?? (divisions.length > 0 ? "All Divisions" : "");
  const headerTitle = formatLeagueSeasonScope(
    selectedSeason.leagueShortName || selectedSeason.leagueName,
    selectedSeason.name,
    divisionLabel
  );

  function navigateScope(nextSeasonSlug: string, nextDivSlug?: string | null) {
    const scopeKey = `${nextSeasonSlug}:${nextDivSlug ?? "__default__"}`;
    setPendingScopeKey(scopeKey);
    const qs = new URLSearchParams();
    qs.set("season", nextSeasonSlug);
    if (nextDivSlug) {
      qs.set("division", nextDivSlug);
      setPreferredDivisionCookie(nextDivSlug);
    }
    if (activeTab) qs.set("tab", activeTab);
    startTransition(() => {
      router.push(`/pickems?${qs.toString()}`);
    });
  }

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-4 space-y-4">
      {selectedSeason.isSandbox && (
        <div className="xp-inset border border-[#f0c020]/50 bg-[#231d10]/75 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#f0c020]/20 border border-[#f0c020]/60 text-[10px] font-extrabold uppercase tracking-wider text-[#ffe57f] shrink-0">
              <Shield className="w-3 h-3" />
              <span>Admin Sandbox</span>
            </span>
            <span className="text-[#e8e5d8] truncate">
              Hidden from public visitors ·{" "}
              <strong>{selectedSeason.name}</strong>
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Link
              href={`/admin/stats?season=${encodeURIComponent(selectedSeason.slug)}`}
              className="xp-btn text-[10px] !px-2 !py-0.5"
            >
              <BarChart3 className="w-3 h-3 text-[#f0c020]" />
              <span>Admin Stats</span>
            </Link>
            <Link
              href={`/schedules?season=${encodeURIComponent(selectedSeason.slug)}`}
              className="xp-btn text-[10px] !px-2 !py-0.5"
            >
              <Calendar className="w-3 h-3 text-[#f0c020]" />
              <span>Schedules</span>
            </Link>
          </div>
        </div>
      )}

      {selectedSeason.is_archived && (
        <ArchivedSeasonBanner
          seasonSlug={selectedSeason.slug}
          seasonName={selectedSeason.name}
          leagueShortName={selectedSeason.leagueShortName}
          activePage="pickems"
        />
      )}

      <RetroWindow
        title={`Pick'ems — ${headerTitle}`}
        customTheme={activeTheme}
        iconSrc={
          selectedDivision?.logo_url ?? selectedSeason.leagueLogoUrl ?? undefined
        }
        rightSlot={
          currentUser ? (
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="xp-btn text-[11px] px-2 py-0.5"
            >
              <Share2 className="w-3 h-3" />
              <span className="hidden sm:inline">Share Card</span>
            </button>
          ) : undefined
        }
      >
        <div className="space-y-4">
          {/* Season & Division switchers (only when multiple exist) */}
          {(seasons.length > 1 || divisions.length > 1) && (
            <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-white/10">
              {seasons.length > 1 && (
                <select
                  aria-label="Select season"
                  disabled={isNavigating}
                  value={selectedSeason.slug}
                  onChange={(e) => navigateScope(e.target.value, null)}
                  className="xp-inset px-2.5 py-1.5 text-xs font-bold text-[#e8e5d8] disabled:opacity-60"
                >
                  {seasons.map((s) => (
                    <option key={s.id} value={s.slug}>
                      {s.isSandbox ? "[Sandbox] " : ""}
                      {s.leagueShortName || s.leagueName} {s.name}
                    </option>
                  ))}
                </select>
              )}

              {divisions.length > 1 && (
                <div className="flex flex-wrap items-center gap-1">
                  {divisions.map((div) => {
                    const active = selectedDivision?.id === div.id;
                    const divPending =
                      isNavigating &&
                      pendingScopeKey === `${selectedSeason.slug}:${div.slug}`;
                    return (
                      <button
                        key={div.id}
                        type="button"
                        disabled={isNavigating}
                        onClick={() => navigateScope(selectedSeason.slug, div.slug)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-bold border transition disabled:opacity-70 ${
                          active
                            ? "bg-[#2d5a3f] border-[#f0c020] text-[#ffe57f]"
                            : divPending
                            ? "bg-[#2d5a3f]/60 border-[#f0c020]/70 text-[#ffe57f]"
                            : "bg-[#1a221f] border-white/15 text-[#c7c5b8] hover:border-white/35"
                        }`}
                      >
                        {divPending ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          div.logo_url && (
                            <img
                              src={div.logo_url}
                              alt=""
                              className="w-4 h-4 object-contain"
                            />
                          )
                        )}
                        <span>{div.name}</span>
                      </button>
                    );
                  })}
                  {isNavigating && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#f0c020] font-bold ml-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Loading...</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Primary mode tabs + compact stats pill */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {availableTabs.map((t) => {
                const active = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold border transition ${
                      active
                        ? "bg-[#2d5a3f] border-[#f0c020] text-[#ffe57f] shadow-sm"
                        : "bg-[#141a18] border-white/15 text-[#c7c5b8] hover:border-white/35"
                    }`}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {myStats ? (
                <>
                  <span className="px-2 py-1 rounded bg-black/35 border border-white/12 font-bold text-[#ffe57f]">
                    #{myRank} · {myStats.totalPoints} pts
                  </span>
                  {myStats.currentStreak >= 2 && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#f5a623]/15 border border-[#f5a623]/45 text-[#ffd580] font-bold">
                      <Flame className="w-3.5 h-3.5" />
                      {myStats.currentStreak}W streak
                    </span>
                  )}
                </>
              ) : (
                <span className="px-2 py-1 rounded bg-black/30 border border-white/10 text-[11px] text-[#c7c5b8] font-bold">
                  {publicPayload.participantCount} player
                  {publicPayload.participantCount === 1 ? "" : "s"} in pool
                </span>
              )}
            </div>
          </div>

          {isBanned && (
            <div className="xp-inset border border-[#ff857a]/55 bg-[#451717]/75 px-3 py-2 text-xs text-[#ffb3ad] font-bold">
              Account suspended — you can browse Pick&apos;ems, but submitting
              or updating picks is disabled.
            </div>
          )}

          {/* Active tab content */}
          <div
            className={`transition-opacity duration-150 ${
              isNavigating ? "opacity-60 pointer-events-none" : ""
            }`}
          >
          {activeTab === "matches" && (
            <WeeklyPicksPanel
              seasonId={selectedSeason.id}
              seasonSlug={selectedSeason.slug}
              isLoggedIn={Boolean(currentUser) && !isBanned}
              config={config}
              matches={publicPayload.matches}
              teamsById={teamsById}
              teamRecordsById={publicPayload.teamRecordsById}
              outcomesByMatchId={publicPayload.outcomesByMatchId}
              locksByMatchId={publicPayload.locksByMatchId}
              consensusByMatchId={publicPayload.consensusByMatchId}
              initialPicks={userState.matchPicksByMatchId}
              onSaved={() => router.refresh()}
            />
          )}

          {activeTab === "bracket" && (
            <BracketChallengePanel
              seasonId={selectedSeason.id}
              divisionScope={publicPayload.divisionScope}
              isLoggedIn={Boolean(currentUser) && !isBanned}
              config={config}
              bracket={publicPayload.bracket}
              teamsById={teamsById}
              actualBracketWinners={publicPayload.actualBracketWinners}
              bracketOdds={publicPayload.bracketOdds}
              bracketLock={publicPayload.bracketLock}
              initialPicks={userState.bracketPick?.picks ?? {}}
              onSaved={() => router.refresh()}
            />
          )}

          {activeTab === "crystal-ball" && (
            <CrystalBallPanel
              seasonId={selectedSeason.id}
              isLoggedIn={Boolean(currentUser) && !isBanned}
              config={config}
              questions={publicPayload.crystalBallQuestions}
              summaries={publicPayload.crystalBallSummaries}
              lockState={publicPayload.crystalBallLock}
              teamOptions={publicPayload.teamOptions}
              playerOptions={publicPayload.playerOptions}
              championOptions={championOptions}
              initialPicks={userState.crystalBallPicksByQuestionId}
              onSaved={() => router.refresh()}
            />
          )}

          {activeTab === "leaderboard" && (
            <PickemsLeaderboardPanel
              seasonId={selectedSeason.id}
              divisionId={publicPayload.divisionId}
              currentUserId={currentUser?.id ?? null}
              config={config}
              entries={publicPayload.leaderboard}
              teamsById={teamsById}
              highlights={publicPayload.highlights}
            />
          )}
          </div>
        </div>
      </RetroWindow>

      {currentUser && (
        <PickemShareCardModal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          leagueName={selectedSeason.leagueShortName || selectedSeason.leagueName}
          leagueLogoUrl={selectedSeason.leagueLogoUrl}
          seasonName={selectedSeason.name}
          divisionName={divisionLabel}
          divisionLogoUrl={selectedDivision?.logo_url ?? null}
          divisionTheme={activeTheme}
          user={currentUser}
          myRank={myRank}
          myStats={myStats}
          matches={publicPayload.matches}
          teamsById={teamsById}
          outcomesByMatchId={publicPayload.outcomesByMatchId}
          userState={userState}
        />
      )}
    </div>
  );
}
