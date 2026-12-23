"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ChevronRight, Flame, LayoutGrid, List } from "lucide-react";
import { TeamGroupIcon } from "@/components/TeamGroupIcon";
import { teamStatsHref } from "@/utils/statsLinks";
import { resolveEffectiveTheme } from "@/utils/themes";
import { isEliminationSwiss, resolveSwissStatus } from "@/utils/swissEngine";
import type { AggregatedTeamStats } from "@/utils/riotStatsAggregation";
import type { DivisionTheme, SwissConfig } from "@/types/database";
import type { StatsDivisionItem } from "@/components/stats/StatsTeamsTab";

interface SwissStandingsViewProps {
  division: StatsDivisionItem | null;
  seasonThemeKey?: string | null;
  leagueThemeKey?: string | null;
  divisionThemes?: DivisionTheme[];
  teams: AggregatedTeamStats[];
  swissConfig?: SwissConfig | null;
  basePath: string;
  seasonSlug?: string | null;
  canLinkTeams: boolean;
}

interface SwissPoolBucket {
  key: string;
  wins: number;
  losses: number;
  status: "qualified" | "eliminated" | "active";
  label: string;
  teams: AggregatedTeamStats[];
}

export function SwissStandingsView({
  division,
  seasonThemeKey,
  leagueThemeKey,
  divisionThemes,
  teams,
  swissConfig,
  basePath,
  seasonSlug,
  canLinkTeams,
}: SwissStandingsViewProps) {
  const [viewMode, setViewMode] = useState<"pools" | "table">("pools");
  const theme = resolveEffectiveTheme({
    divisionThemeKey: division?.theme_key,
    seasonThemeKey,
    leagueThemeKey,
    themes: divisionThemes,
  });
  const elimMode = isEliminationSwiss(swissConfig);
  const tiebreakerLabel =
    (swissConfig?.tiebreaker ?? "buchholz") === "buchholz"
      ? "Buchholz"
      : swissConfig?.tiebreaker === "game_diff"
      ? "Game Diff"
      : "H2H";

  const hasAnyMatches = teams.some(
    (t) =>
      t.games > 0 || (t.seriesWins ?? 0) > 0 || (t.seriesLosses ?? 0) > 0
  );

  if (!hasAnyMatches) {
    return (
      <div className="xp-panel p-6 text-center text-xs text-[#a6a89e] mb-6">
        No Swiss rounds recorded for{" "}
        <strong className="text-[#f0ede0]">
          {division?.name ?? "this season"}
        </strong>{" "}
        yet.
      </div>
    );
  }

  // Group teams into W-L record pools preserving sorted order
  const poolMap = new Map<string, SwissPoolBucket>();
  for (const t of teams) {
    const sw = t.seriesWins ?? t.wins;
    const sl = t.seriesLosses ?? Math.max(0, t.games - t.wins);
    const status =
      t.swissStatus ?? resolveSwissStatus(sw, sl, swissConfig);
    const key = `${status}:${sw}-${sl}`;
    let bucket = poolMap.get(key);
    if (!bucket) {
      const suffix =
        status === "qualified"
          ? " · Qualified"
          : status === "eliminated"
          ? " · Eliminated"
          : "";
      bucket = {
        key,
        wins: sw,
        losses: sl,
        status,
        label: `${sw}-${sl}${suffix}`,
        teams: [],
      };
      poolMap.set(key, bucket);
    }
    bucket.teams.push(t);
  }

  const statusOrder = (s: SwissPoolBucket["status"]) =>
    s === "qualified" ? 0 : s === "active" ? 1 : 2;

  const pools = [...poolMap.values()].sort((a, b) => {
    const sr = statusOrder(a.status) - statusOrder(b.status);
    if (sr !== 0) return sr;
    if (a.status === "qualified") return a.losses - b.losses || b.wins - a.wins;
    if (a.status === "eliminated") return b.wins - a.wins || a.losses - b.losses;
    return b.wins - b.losses - (a.wins - a.losses) || b.wins - a.wins;
  });

  const formatBuchholz = (bh: number | undefined) => {
    const val = bh ?? 0;
    return val > 0 ? `+${val}` : String(val);
  };

  return (
    <div
      style={{
        borderColor: `${theme.primary_color}66`,
        borderTopWidth: "3px",
        borderTopColor: theme.primary_color,
      }}
      className="xp-panel overflow-hidden"
      data-testid="swiss-standings-panel"
    >
      <div
        style={{
          background: `linear-gradient(90deg, ${theme.primary_color}38 0%, #121615 70%)`,
        }}
        className="bg-[#121615] border-b border-white/10 px-4 py-2.5 min-h-[60px] flex flex-wrap items-center justify-between gap-2.5"
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h2 className="text-base font-extrabold uppercase tracking-wider text-[#f0c020] flex items-center gap-2">
            <TeamGroupIcon className="w-4 h-4 shrink-0" />
            <span>Swiss Standings</span>
          </h2>
          {elimMode && (
            <span className="px-2 py-0.5 rounded bg-black/55 border border-white/15 text-[10px] font-bold uppercase tracking-wider text-[#c7c5b8]">
              {swissConfig?.winsToQualify ? `${swissConfig.winsToQualify}W Qual` : ""}
              {swissConfig?.winsToQualify && swissConfig?.lossesToEliminate ? " · " : ""}
              {swissConfig?.lossesToEliminate
                ? `${swissConfig.lossesToEliminate}L Elim`
                : ""}
            </span>
          )}
          <span className="text-[11px] text-[#a6a89e] hidden sm:inline">
            Tiebreaker: {tiebreakerLabel}
          </span>
        </div>

        <div className="xp-seg inline-flex items-center shrink-0" role="tablist" aria-label="Swiss standings layout">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "pools"}
            onClick={() => setViewMode("pools")}
            className={`xp-seg-item text-[11px] ${
              viewMode === "pools" ? "xp-seg-active" : ""
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
            <span>Pools</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "table"}
            onClick={() => setViewMode("table")}
            className={`xp-seg-item text-[11px] ${
              viewMode === "table" ? "xp-seg-active" : ""
            }`}
          >
            <List className="w-3.5 h-3.5 shrink-0" />
            <span>Table</span>
          </button>
        </div>
      </div>

      {viewMode === "pools" ? (
        <div
          className="p-3.5 sm:p-5 max-w-4xl mx-auto space-y-3.5"
          data-testid="swiss-pools-view"
        >
          {pools.map((pool) => {
            const borderCls =
              pool.status === "qualified"
                ? "border-[#7cd438]/55 bg-[#7cd438]/[0.06]"
                : pool.status === "eliminated"
                ? "border-[#ff857a]/40 bg-[#ff857a]/[0.04]"
                : "border-white/15 bg-black/35";
            const headerTextCls =
              pool.status === "qualified"
                ? "text-[#7cd438]"
                : pool.status === "eliminated"
                ? "text-[#ff857a]"
                : "text-[#f0c020]";

            return (
              <div
                key={pool.key}
                className={`rounded-lg border overflow-hidden flex flex-col ${borderCls}`}
              >
                <div className="px-4 sm:px-6 py-2.5 bg-black/45 border-b border-white/10 flex items-center justify-between gap-2">
                  <span
                    className={`text-xs sm:text-sm font-extrabold uppercase tracking-wider tabular-nums ${headerTextCls}`}
                  >
                    {pool.label}
                  </span>
                  <span className="text-[11px] sm:text-xs font-bold text-[#a6a89e] tabular-nums">
                    {pool.teams.length}{" "}
                    {pool.teams.length === 1 ? "team" : "teams"}
                  </span>
                </div>
                <div className="divide-y divide-white/10">
                  {pool.teams.map((t) => {
                    const gWins = t.wins;
                    const gLosses = Math.max(0, t.games - t.wins);
                    const bhVal = t.buchholzScore ?? 0;
                    const inner = (
                      <>
                        <div className="flex items-center gap-2.5 sm:gap-5 min-w-0 flex-1">
                          <span className="text-sm sm:text-2xl font-black text-[#f0c020] w-7 sm:w-11 text-center tabular-nums shrink-0">
                            {t.seed != null ? `#${t.seed}` : "—"}
                          </span>
                          {t.logoUrl && (
                            <img
                              src={t.logoUrl}
                              alt={t.teamName}
                              loading="lazy"
                              decoding="async"
                              className="w-8 h-8 sm:w-12 sm:h-12 object-contain shrink-0 group-hover:scale-105 transition-transform"
                            />
                          )}
                          <span className="text-sm sm:text-2xl font-extrabold text-[#f0ede0] group-hover:text-[#f0c020] transition-colors truncate">
                            {t.teamName}
                          </span>
                        </div>
                        <div className="flex items-start gap-3 sm:gap-7 shrink-0">
                          <div
                            className={`flex flex-col items-center shrink-0 ${
                              (t.seriesStreak ?? 0) >= 2
                                ? "w-8 sm:w-12"
                                : "hidden sm:flex sm:w-12"
                            }`}
                          >
                            {(t.seriesStreak ?? 0) >= 2 && (
                              <>
                                <div className="text-[9px] sm:text-[11px] font-bold uppercase tracking-wider leading-none text-[#a6a89e]">
                                  <span className="sm:hidden">Strk</span>
                                  <span className="hidden sm:inline">Streak</span>
                                </div>
                                <div className="h-5 sm:h-7 flex items-center justify-center gap-0.5 sm:gap-1 text-sm sm:text-xl tabular-nums font-black leading-none text-[#fb923c] mt-1">
                                  <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#fb923c] fill-[#fb923c]/25 shrink-0" />
                                  <span>{t.seriesStreak}</span>
                                </div>
                              </>
                            )}
                          </div>
                          <div className="flex flex-col items-center min-w-[42px] sm:min-w-[56px]">
                            <div className="text-[9px] sm:text-[11px] font-bold uppercase tracking-wider leading-none text-[#a6a89e]">
                              <span className="sm:hidden">Gms</span>
                              <span className="hidden sm:inline">Games</span>
                            </div>
                            <div className="h-5 sm:h-7 flex items-center text-sm sm:text-xl tabular-nums font-extrabold leading-none text-[#f0ede0] mt-1">
                              {gWins}-{gLosses}
                            </div>
                          </div>
                          <div
                            className="flex flex-col items-center min-w-[44px] sm:min-w-[66px]"
                            title="Buchholz score (sum of opponents' series differential)"
                          >
                            <div className="text-[9px] sm:text-[11px] font-bold uppercase tracking-wider leading-none text-[#a6a89e]">
                              <span className="sm:hidden">BH</span>
                              <span className="hidden sm:inline">Buchholz</span>
                            </div>
                            <div
                              className={`h-5 sm:h-7 flex items-center text-sm sm:text-xl tabular-nums font-black leading-none mt-1 ${
                                bhVal > 0
                                  ? "text-[#7cd438]"
                                  : bhVal < 0
                                  ? "text-[#ff857a]"
                                  : "text-[#c7c5b8]"
                              }`}
                            >
                              {formatBuchholz(bhVal)}
                            </div>
                          </div>
                          {canLinkTeams && (
                            <ChevronRight className="w-4 h-4 sm:w-6 sm:h-6 self-center text-[#a6a89e] group-hover:text-[#f0c020] group-hover:translate-x-0.5 transition-all shrink-0 hidden sm:block" />
                          )}
                        </div>
                      </>
                    );

                    return canLinkTeams ? (
                      <Link
                        key={t.teamId}
                        href={teamStatsHref(t.teamId, basePath, seasonSlug)}
                        prefetch={false}
                        className="group px-3.5 py-2.5 sm:px-6 sm:py-3.5 flex items-center justify-between gap-2 sm:gap-5 hover:bg-[#f0c020]/10 transition-colors"
                      >
                        {inner}
                      </Link>
                    ) : (
                      <div
                        key={t.teamId}
                        className="px-3.5 py-2.5 sm:px-6 sm:py-3.5 flex items-center justify-between gap-2 sm:gap-5"
                      >
                        {inner}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-3.5 space-y-2" data-testid="swiss-table-view">
          {teams.map((t) => {
            const gWins = t.wins;
            const gLosses = Math.max(0, t.games - t.wins);
            const sWins = t.seriesWins ?? gWins;
            const sLosses = t.seriesLosses ?? gLosses;
            const status =
              t.swissStatus ?? resolveSwissStatus(sWins, sLosses, swissConfig);

            const rowInner = (
              <>
                <div className="flex items-center gap-2 sm:gap-4 min-w-0 flex-1">
                  <span className="text-sm sm:text-xl tabular-nums font-black text-[#f0c020] w-7 sm:w-10 text-center shrink-0">
                    {t.seed != null ? `#${t.seed}` : "—"}
                  </span>
                  {t.logoUrl && (
                    <img
                      src={t.logoUrl}
                      alt={t.teamName}
                      loading="lazy"
                      decoding="async"
                      className="w-7 h-7 sm:w-10 sm:h-10 object-contain shrink-0"
                    />
                  )}
                  <span className="text-xs sm:text-lg font-extrabold text-[#f0ede0] group-hover:text-[#f0c020] transition-colors truncate">
                    {t.teamName}
                  </span>
                  {elimMode && status !== "active" && (
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[9px] sm:text-[10px] font-extrabold uppercase shrink-0 ${
                        status === "qualified"
                          ? "bg-[#7cd438]/15 border-[#7cd438]/45 text-[#7cd438]"
                          : "bg-[#ff857a]/15 border-[#ff857a]/45 text-[#ff857a]"
                      }`}
                    >
                      {status === "qualified" ? "Qual" : "Elim"}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 sm:gap-6 shrink-0">
                  {(t.seriesStreak ?? 0) >= 2 && (
                    <div className="hidden sm:flex items-center gap-0.5 text-sm font-black text-[#fb923c] tabular-nums">
                      <Flame className="w-4 h-4 text-[#fb923c] fill-[#fb923c]/25 shrink-0" />
                      <span>{t.seriesStreak}</span>
                    </div>
                  )}
                  <div className="text-center min-w-[44px]">
                    <div className="text-[9px] font-bold uppercase text-[#a6a89e]">
                      Series
                    </div>
                    <div
                      className={`text-sm sm:text-xl font-black tabular-nums leading-tight ${
                        sWins >= sLosses ? "text-[#7cd438]" : "text-[#ff857a]"
                      }`}
                    >
                      {sWins}-{sLosses}
                    </div>
                  </div>
                  <div className="text-center min-w-[40px]">
                    <div className="text-[9px] font-bold uppercase text-[#a6a89e]">
                      Games
                    </div>
                    <div className="text-xs sm:text-base font-bold text-[#f0ede0] tabular-nums leading-tight">
                      {gWins}-{gLosses}
                    </div>
                  </div>
                  <div
                    className="text-center min-w-[38px]"
                    title="Buchholz score (sum of opponents' series differential)"
                  >
                    <div className="text-[9px] font-bold uppercase text-[#a6a89e]">
                      BH
                    </div>
                    <div className="text-xs sm:text-base font-bold text-[#c7c5b8] tabular-nums leading-tight">
                      {formatBuchholz(t.buchholzScore)}
                    </div>
                  </div>
                  {canLinkTeams && (
                    <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5 text-[#a6a89e] group-hover:text-[#f0c020] transition-colors shrink-0" />
                  )}
                </div>
              </>
            );

            return canLinkTeams ? (
              <Link
                key={t.teamId}
                href={teamStatsHref(t.teamId, basePath, seasonSlug)}
                prefetch={false}
                className="group w-full rounded-lg border border-white/15 bg-black/40 hover:!bg-[#f0c020]/10 hover:!border-[#f0c020]/80 transition px-3 py-2.5 sm:px-5 sm:py-3.5 flex items-center justify-between gap-2"
              >
                {rowInner}
              </Link>
            ) : (
              <div
                key={t.teamId}
                className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2.5 sm:px-5 sm:py-3.5 flex items-center justify-between gap-2"
              >
                {rowInner}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
