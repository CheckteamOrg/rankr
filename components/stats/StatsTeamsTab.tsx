"use client";

import React from "react";
import Link from "next/link";
import { ChevronRight, Flame, Trophy } from "lucide-react";
import { TeamGroupIcon } from "@/components/TeamGroupIcon";
import { teamStatsHref } from "@/utils/statsLinks";
import { resolveEffectiveTheme } from "@/utils/themes";
import type {
  AggregatedTeamStats,
  StatsStageBucket,
} from "@/utils/riotStatsAggregation";
import type { PlayoffSeriesMatchup } from "@/utils/leagueStats";
import type {
  DivisionPlayoffBracket,
  DivisionTheme,
  PlayoffBracketMatchSlot,
  RegularSeasonFormat,
  SwissConfig,
} from "@/types/database";
import { SwissStandingsView } from "@/components/stats/SwissStandingsView";
import { HorizontalScrollContainer } from "@/components/HorizontalScrollContainer";

export interface StatsDivisionItem {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  theme_key: string | null;
}

interface StatsTeamsTabProps {
  selectedDivision: StatsDivisionItem | null;
  divisions: StatsDivisionItem[];
  seasonThemeKey?: string | null;
  leagueThemeKey?: string | null;
  divisionThemes?: DivisionTheme[];
  filteredTeams: AggregatedTeamStats[];
  activeTeams: AggregatedTeamStats[];
  basePath: string;
  seasonSlug?: string | null;
  stageBucket?: StatsStageBucket;
  playoffSeries?: PlayoffSeriesMatchup[];
  playoffBracket?: DivisionPlayoffBracket | null;
  seasonPlayoffBracket?: DivisionPlayoffBracket | null;
  regularSeasonFormat?: RegularSeasonFormat;
  swissConfig?: SwissConfig | null;
  hidePlayerStats?: boolean;
  enableScoutingLinks?: boolean;
  onNavigateTeam?: (href: string) => void;
}

export function StatsTeamsTab({
  selectedDivision,
  divisions,
  seasonThemeKey,
  leagueThemeKey,
  divisionThemes,
  filteredTeams,
  activeTeams,
  basePath,
  seasonSlug,
  stageBucket = "regular",
  playoffSeries = [],
  playoffBracket = null,
  seasonPlayoffBracket = null,
  regularSeasonFormat = "round_robin",
  swissConfig = null,
  hidePlayerStats = false,
  enableScoutingLinks,
}: StatsTeamsTabProps) {
  const isDivisionless = divisions.length === 0;
  const canLinkTeams = enableScoutingLinks ?? !hidePlayerStats;
  const usingSeasonWideBracket = Boolean(
    stageBucket === "playoffs" &&
      (isDivisionless || !selectedDivision || !playoffBracket) &&
      seasonPlayoffBracket &&
      seasonPlayoffBracket.matches.length > 0
  );
  const effectivePlayoffBracket = usingSeasonWideBracket
    ? seasonPlayoffBracket
    : playoffBracket;

  if (!selectedDivision && !isDivisionless && !usingSeasonWideBracket) {
    return (
      <div className="xp-panel p-6 text-center text-xs text-[#a6a89e] mb-6">
        Select a specific division above to view team standings and playoff
        brackets.
      </div>
    );
  }

  const divTheme = resolveEffectiveTheme({
    divisionThemeKey: selectedDivision?.theme_key,
    seasonThemeKey,
    leagueThemeKey,
    themes: divisionThemes,
  });
  const divPlayoffSeries =
    usingSeasonWideBracket || isDivisionless
      ? playoffSeries
      : playoffSeries.filter(
          (s) =>
            s.divisionId === selectedDivision?.id ||
            s.divisionId === "all" ||
            s.teamADivisionId === selectedDivision?.id ||
            s.teamBDivisionId === selectedDivision?.id
        );

  if (stageBucket === "playoffs") {
    const seriesHref = (seriesKey: string) => {
      const qp = new URLSearchParams();
      if (seasonSlug) qp.set("season", seasonSlug);
      const qs = qp.toString();
      return `${basePath}/match/${encodeURIComponent(seriesKey)}${
        qs ? `?${qs}` : ""
      }`;
    };

    interface ResolvedBracketSide {
      teamId: string | null;
      name: string;
      logo: string | null;
      seed: number | null;
      wins: number | null;
      won: boolean;
      isPlaceholder?: boolean;
    }

    interface ResolvedBracketCard {
      key: string;
      label?: string;
      seriesKey: string | null;
      bracketSide?: "upper" | "lower" | "grand_finals";
      sideA: ResolvedBracketSide;
      sideB: ResolvedBracketSide;
    }

    type BracketRoundGroup = {
      roundLabel: string;
      roundOrder: number;
      cards: ResolvedBracketCard[];
    };

    let upperRounds: BracketRoundGroup[] = [];
    let lowerRounds: BracketRoundGroup[] = [];
    const isDoubleElim = Boolean(
      effectivePlayoffBracket?.matches.some((m) => m.bracketSide === "lower")
    );

    if (effectivePlayoffBracket && effectivePlayoffBracket.matches.length > 0) {
      const teamLookup = new Map<
        string,
        { teamId: string; teamName: string; logoUrl: string | null; seed: number | null }
      >();
      for (const sd of effectivePlayoffBracket.seeds) {
        teamLookup.set(sd.teamId, {
          teamId: sd.teamId,
          teamName: sd.teamName,
          logoUrl: sd.logoUrl ?? null,
          seed: sd.seed,
        });
      }
      for (const t of [...activeTeams, ...filteredTeams]) {
        if (
          !usingSeasonWideBracket &&
          selectedDivision &&
          t.divisionId !== selectedDivision.id
        ) {
          continue;
        }
        const existing = teamLookup.get(t.teamId);
        teamLookup.set(t.teamId, {
          teamId: t.teamId,
          teamName: t.teamName,
          logoUrl: t.logoUrl ?? existing?.logoUrl ?? null,
          seed: existing?.seed ?? t.seed ?? null,
        });
      }

      const matchById = new Map<string, PlayoffBracketMatchSlot>();
      for (const m of effectivePlayoffBracket.matches) {
        matchById.set(m.id, m);
      }

      const sidePriority = (s?: "upper" | "lower" | "grand_finals") =>
        s === "lower" ? 1 : s === "grand_finals" ? 2 : 0;

      const sortedSlots = [...effectivePlayoffBracket.matches].sort(
        (a, b) =>
          sidePriority(a.bracketSide) - sidePriority(b.bracketSide) ||
          a.roundOrder - b.roundOrder
      );

      type ResolvedEntry = {
        teamId: string | null;
        teamName: string;
        logoUrl: string | null;
        seed: number | null;
      };
      const winnerByMatchId = new Map<string, ResolvedEntry>();
      const loserByMatchId = new Map<string, ResolvedEntry>();

      const upperRoundsMap = new Map<string, BracketRoundGroup>();
      const lowerRoundsMap = new Map<string, BracketRoundGroup>();

      const resolveSlotSide = (
        directTeamId: string | null | undefined,
        directSeed: number | null | undefined,
        sourceMatchId: string | null | undefined,
        loserSourceMatchId: string | null | undefined
      ) => {
        if (directTeamId) {
          const info = teamLookup.get(directTeamId);
          return {
            teamId: directTeamId,
            name: info?.teamName ?? directTeamId,
            logo: info?.logoUrl ?? null,
            seed: directSeed ?? info?.seed ?? null,
            isPlaceholder: false,
          };
        }
        if (sourceMatchId) {
          const prevWinner = winnerByMatchId.get(sourceMatchId);
          if (prevWinner) {
            return {
              teamId: prevWinner.teamId,
              name: prevWinner.teamName,
              logo: prevWinner.logoUrl,
              seed: prevWinner.seed,
              isPlaceholder: false,
            };
          }
          const srcLabel = matchById.get(sourceMatchId)?.label ?? "Previous Match";
          return {
            teamId: null,
            name: `Winner of ${srcLabel}`,
            logo: null,
            seed: null,
            isPlaceholder: true,
          };
        }
        if (loserSourceMatchId) {
          const prevLoser = loserByMatchId.get(loserSourceMatchId);
          if (prevLoser) {
            return {
              teamId: prevLoser.teamId,
              name: prevLoser.teamName,
              logo: prevLoser.logoUrl,
              seed: prevLoser.seed,
              isPlaceholder: false,
            };
          }
          const srcLabel =
            matchById.get(loserSourceMatchId)?.label ?? "Previous Match";
          return {
            teamId: null,
            name: `Loser of ${srcLabel}`,
            logo: null,
            seed: null,
            isPlaceholder: true,
          };
        }
        return {
          teamId: null,
          name: "TBD",
          logo: null,
          seed: directSeed ?? null,
          isPlaceholder: true,
        };
      };

      const matchesSide = (
        side: { teamId: string | null; name: string },
        seriesTeamId: string | null,
        seriesTeamName: string
      ) => {
        if (side.teamId && seriesTeamId && side.teamId === seriesTeamId) {
          return true;
        }
        return (
          side.name.trim().toLowerCase() === seriesTeamName.trim().toLowerCase()
        );
      };

      const usedSeriesKeys = new Set<string>();
      const roundMatchesSlot = (
        series: PlayoffSeriesMatchup,
        slot: PlayoffBracketMatchSlot
      ): boolean => {
        const sRound = series.roundLabel.trim().toLowerCase();
        const slRound = slot.roundLabel.trim().toLowerCase();
        const slLabel = slot.label.trim().toLowerCase();
        if (!sRound) return false;
        if (sRound === slRound || sRound === slLabel) return true;
        if (slot.bracketSide === "grand_finals") {
          return /grand\s*final|^finals?$/i.test(sRound);
        }
        if (slot.bracketSide === "lower") {
          return /lower|losers?|\blb\b/i.test(sRound);
        }
        if (slot.bracketSide === "upper") {
          return /upper|winners?|\bub\b/i.test(sRound);
        }
        return false;
      };

      for (const slot of sortedSlots) {
        const resA = resolveSlotSide(
          slot.teamAId,
          slot.teamASeed,
          slot.sourceMatchA,
          slot.loserSourceMatchA
        );
        const resB = resolveSlotSide(
          slot.teamBId,
          slot.teamBSeed,
          slot.sourceMatchB,
          slot.loserSourceMatchB
        );

        let matchedSeries: PlayoffSeriesMatchup | null = null;
        if (!resA.isPlaceholder && !resB.isPlaceholder) {
          const candidates = divPlayoffSeries.filter(
            (s) =>
              !usedSeriesKeys.has(s.seriesKey) &&
              ((matchesSide(resA, s.teamAId, s.teamAName) &&
                matchesSide(resB, s.teamBId, s.teamBName)) ||
                (matchesSide(resA, s.teamBId, s.teamBName) &&
                  matchesSide(resB, s.teamAId, s.teamAName)))
          );
          matchedSeries =
            candidates.find((s) => roundMatchesSlot(s, slot)) ??
            candidates[0] ??
            null;
          if (matchedSeries) {
            usedSeriesKeys.add(matchedSeries.seriesKey);
          }
        }

        let winsA: number | null = null;
        let winsB: number | null = null;
        let wonA = false;
        let wonB = false;

        if (matchedSeries) {
          const aIsSeriesA = matchesSide(
            resA,
            matchedSeries.teamAId,
            matchedSeries.teamAName
          );
          winsA = aIsSeriesA ? matchedSeries.teamAWins : matchedSeries.teamBWins;
          winsB = aIsSeriesA ? matchedSeries.teamBWins : matchedSeries.teamAWins;
          if (matchedSeries.winnerTeamName) {
            const winLower = matchedSeries.winnerTeamName.trim().toLowerCase();
            wonA = winLower === resA.name.trim().toLowerCase();
            wonB = winLower === resB.name.trim().toLowerCase();
            if (wonA) {
              winnerByMatchId.set(slot.id, {
                teamId: resA.teamId,
                teamName: resA.name,
                logoUrl: resA.logo,
                seed: resA.seed,
              });
              loserByMatchId.set(slot.id, {
                teamId: resB.teamId,
                teamName: resB.name,
                logoUrl: resB.logo,
                seed: resB.seed,
              });
            } else if (wonB) {
              winnerByMatchId.set(slot.id, {
                teamId: resB.teamId,
                teamName: resB.name,
                logoUrl: resB.logo,
                seed: resB.seed,
              });
              loserByMatchId.set(slot.id, {
                teamId: resA.teamId,
                teamName: resA.name,
                logoUrl: resA.logo,
                seed: resA.seed,
              });
            }
          }
        }

        const targetMap =
          slot.bracketSide === "lower" ? lowerRoundsMap : upperRoundsMap;
        const bucket = targetMap.get(slot.roundLabel) ?? {
          roundLabel: slot.roundLabel,
          roundOrder: slot.roundOrder,
          cards: [],
        };
        bucket.cards.push({
          key: slot.id,
          label: slot.label,
          seriesKey: matchedSeries?.seriesKey ?? null,
          bracketSide: slot.bracketSide,
          sideA: {
            ...resA,
            wins: winsA,
            won: wonA,
          },
          sideB: {
            ...resB,
            wins: winsB,
            won: wonB,
          },
        });
        targetMap.set(slot.roundLabel, bucket);
      }

      upperRounds = [...upperRoundsMap.values()].sort(
        (a, b) => a.roundOrder - b.roundOrder
      );
      lowerRounds = [...lowerRoundsMap.values()].sort(
        (a, b) => a.roundOrder - b.roundOrder
      );
    } else if (divPlayoffSeries.length > 0) {
      const roundsMap = new Map<string, BracketRoundGroup>();
      for (const m of divPlayoffSeries) {
        const existing = roundsMap.get(m.roundLabel) ?? {
          roundLabel: m.roundLabel,
          roundOrder: m.roundOrder,
          cards: [],
        };
        const aWon =
          m.winnerTeamName?.toLowerCase() === m.teamAName.toLowerCase();
        const bWon =
          m.winnerTeamName?.toLowerCase() === m.teamBName.toLowerCase();
        existing.cards.push({
          key: m.seriesKey,
          label: m.roundLabel,
          seriesKey: m.seriesKey,
          sideA: {
            teamId: m.teamAId,
            name: m.teamAName,
            logo: m.teamALogoUrl,
            seed: m.teamASeed,
            wins: m.teamAWins,
            won: aWon,
          },
          sideB: {
            teamId: m.teamBId,
            name: m.teamBName,
            logo: m.teamBLogoUrl,
            seed: m.teamBSeed,
            wins: m.teamBWins,
            won: bWon,
          },
        });
        roundsMap.set(m.roundLabel, existing);
      }
      upperRounds = [...roundsMap.values()].sort(
        (a, b) => a.roundOrder - b.roundOrder
      );
    }

    const renderBracketTree = (treeRounds: BracketRoundGroup[]) => {
      const colWidthClass =
        treeRounds.length <= 2
          ? "w-[250px] sm:w-[310px] lg:w-[370px]"
          : "w-[250px] sm:w-[295px] lg:w-[320px]";
      const connectorWidthClass = "w-6 sm:w-10 lg:w-12";

      return (
        <div className="w-max flex flex-row items-stretch">
          {treeRounds.map((r, rIdx) => {
              const nextRound = treeRounds[rIdx + 1];
              return (
                <React.Fragment key={r.roundLabel}>
                  <div
                    className={`flex flex-col justify-around gap-3 sm:gap-5 lg:gap-6 shrink-0 ${colWidthClass}`}
                  >
                    {r.cards.map((card) => {
                      const isManualCard = Boolean(
                        card.seriesKey?.startsWith("manual:")
                      );
                      const clickableSeries =
                        Boolean(card.seriesKey) &&
                        !isManualCard &&
                        !hidePlayerStats;
                      const cardHasResult =
                        card.sideA.won ||
                        card.sideB.won ||
                        (card.sideA.wins != null && card.sideB.wins != null);
                      return (
                        <div
                          key={card.key}
                          className="rounded-lg border border-white/15 bg-black/45 overflow-hidden"
                        >
                          {card.label && (
                            <div className="px-2.5 sm:px-3.5 py-1.5 bg-white/[0.03] border-b border-white/10 flex items-center justify-between gap-2 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#a6a89e]">
                              <span className="truncate">{card.label}</span>
                              {clickableSeries && card.seriesKey ? (
                                <Link
                                  href={seriesHref(card.seriesKey)}
                                  prefetch={false}
                                  className="text-[#c89b3c] hover:text-[#f0c020] hover:underline transition shrink-0"
                                >
                                  Draft &amp; Box Score &rarr;
                                </Link>
                              ) : cardHasResult ? (
                                <span className="shrink-0 text-[#7cd438]">Final</span>
                              ) : (
                                <span className="shrink-0">Upcoming</span>
                              )}
                            </div>
                          )}
                          {[card.sideA, card.sideB].map((side, idx) => (
                            <div
                              key={`${card.key}-${idx}`}
                              className={`flex items-center justify-between gap-2 sm:gap-3 px-2.5 py-2 sm:px-4 sm:py-3 lg:py-3.5 ${
                                idx === 0 ? "border-b border-white/10" : ""
                              } ${side.won ? "bg-[#f0c020]/10" : ""}`}
                            >
                              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                                <span className="text-[11px] sm:text-sm lg:text-base font-black text-[#c89b3c] w-5 sm:w-7 text-center shrink-0 tabular-nums">
                                  {side.seed != null ? `#${side.seed}` : "—"}
                                </span>
                                {side.teamId && canLinkTeams ? (
                                  <Link
                                    href={teamStatsHref(
                                      side.teamId,
                                      basePath,
                                      seasonSlug
                                    )}
                                    prefetch={false}
                                    className="flex items-center gap-2 sm:gap-3 min-w-0 group"
                                  >
                                    {side.logo && (
                                      <img
                                        src={side.logo}
                                        alt={side.name}
                                        loading="lazy"
                                        decoding="async"
                                        className="w-5 h-5 sm:w-8 sm:h-8 lg:w-10 lg:h-10 object-contain shrink-0"
                                      />
                                    )}
                                    <span
                                      className={`text-xs sm:text-base lg:text-lg font-extrabold truncate text-left group-hover:text-[#f0c020] group-hover:underline transition ${
                                        side.won
                                          ? "text-[#f0c020]"
                                          : "text-[#f0ede0]"
                                      }`}
                                    >
                                      {side.name}
                                    </span>
                                  </Link>
                                ) : (
                                  <>
                                    {side.logo && (
                                      <img
                                        src={side.logo}
                                        alt={side.name}
                                        loading="lazy"
                                        decoding="async"
                                        className="w-5 h-5 sm:w-8 sm:h-8 lg:w-10 lg:h-10 object-contain shrink-0"
                                      />
                                    )}
                                    <span
                                      className={`text-xs sm:text-sm lg:text-base truncate pr-1 ${
                                        side.isPlaceholder
                                          ? "italic text-[#a6a89e]"
                                          : side.won
                                          ? "font-extrabold text-[#f0c020]"
                                          : "font-extrabold text-[#f0ede0]"
                                      }`}
                                    >
                                      {side.name}
                                    </span>
                                  </>
                                )}
                              </div>
                              <span
                                className={`text-sm sm:text-lg lg:text-2xl font-black tabular-nums shrink-0 ${
                                  side.won
                                    ? "text-[#7cd438]"
                                    : "text-[#a6a89e]"
                                }`}
                              >
                                {side.wins != null ? side.wins : "—"}
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>

                  {nextRound && (
                    <div
                      aria-hidden="true"
                      className={`flex flex-col justify-around shrink-0 ${connectorWidthClass}`}
                    >
                      {nextRound.cards.map((nc) =>
                        nextRound.cards.length === r.cards.length ? (
                          <div
                            key={`conn-${nc.key}`}
                            className="flex items-center flex-1"
                          >
                            <div className="w-full border-t-2 border-white/20" />
                          </div>
                        ) : (
                          <div
                            key={`conn-${nc.key}`}
                            className="flex items-center flex-1"
                          >
                            <div className="w-1/2 h-1/2 border-t-2 border-b-2 border-r-2 border-white/20 rounded-r-sm" />
                            <div className="w-1/2 border-t-2 border-white/20" />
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

    return (
      <div className="space-y-5">
        <div
          style={{
            borderColor: `${divTheme.primary_color}66`,
            borderTopWidth: "3px",
            borderTopColor: divTheme.primary_color,
          }}
          className="xp-panel overflow-hidden"
        >
          <div
            style={{
              background: `linear-gradient(90deg, ${divTheme.primary_color}38 0%, #121615 70%)`,
            }}
            className="bg-[#121615] border-b border-white/10 px-4 py-2 min-h-[60px] flex flex-wrap items-center justify-between gap-2"
          >
            <h2 className="text-base font-extrabold uppercase tracking-wider text-[#f0c020] flex items-center gap-2">
              <Trophy className="w-4 h-4" />
              <span>
                {isDivisionless
                  ? "Playoff Bracket"
                  : usingSeasonWideBracket
                  ? "Season Playoffs — All Divisions"
                  : `${selectedDivision?.name ?? "League"} Playoff Bracket`}
              </span>
            </h2>
            {(canLinkTeams || !hidePlayerStats) && (
              <span className="text-[11px] text-[#a6a89e]">
                {canLinkTeams && !hidePlayerStats
                  ? "Click any team for full scouting sheet · Click any series for draft & box score"
                  : "Click any team for full scouting sheet"}
              </span>
            )}
          </div>

          <div className="p-3 sm:p-6">
            {upperRounds.length > 0 ? (
              <HorizontalScrollContainer
                className="overflow-x-auto pb-2"
                scrollStep={360}
                hintLabel="More rounds"
              >
                {isDoubleElim && lowerRounds.length > 0 ? (
                  <div className="mx-auto w-max space-y-6">
                    <div className="space-y-2.5">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#c89b3c]">
                        Upper Bracket &amp; Grand Finals
                      </div>
                      {renderBracketTree(upperRounds)}
                    </div>
                    <div className="border-t border-white/10 pt-5 space-y-2.5">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#a6a89e]">
                        Lower Bracket
                      </div>
                      {renderBracketTree(lowerRounds)}
                    </div>
                  </div>
                ) : (
                  <div className="mx-auto w-max">
                    {renderBracketTree(upperRounds)}
                  </div>
                )}
              </HorizontalScrollContainer>
            ) : (
              <div className="text-center text-xs text-[#a6a89e] py-3">
                No playoff bracket configured for {selectedDivision?.name ?? "this season"} yet — confirm seeds in Admin or add playoff games to the stats sheet.
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!selectedDivision && !isDivisionless) {
    return (
      <div className="xp-panel p-6 text-center text-xs text-[#a6a89e] mb-6">
        Select a specific division above to view regular season standings.
      </div>
    );
  }

  if (regularSeasonFormat === "swiss") {
    return (
      <SwissStandingsView
        division={selectedDivision}
        seasonThemeKey={seasonThemeKey}
        leagueThemeKey={leagueThemeKey}
        divisionThemes={divisionThemes}
        teams={filteredTeams}
        swissConfig={swissConfig}
        basePath={basePath}
        seasonSlug={seasonSlug}
        canLinkTeams={canLinkTeams}
      />
    );
  }

  const divisionGroups = [
    {
      division: selectedDivision ?? {
        id: "all",
        name: "Season",
        slug: "",
        logo_url: null,
        theme_key: null,
      },
      list: filteredTeams,
      isSingle: true,
    },
  ];

  const hasAnyTeamMatches = filteredTeams.some(
    (t) =>
      t.games > 0 || (t.seriesWins ?? 0) > 0 || (t.seriesLosses ?? 0) > 0
  );

  if (!hasAnyTeamMatches) {
    return (
      <div className="xp-panel p-6 text-center text-xs text-[#a6a89e] mb-6">
        No match history recorded for{" "}
        <strong className="text-[#f0ede0]">
          {selectedDivision?.name ?? "this season"}
        </strong>{" "}
        yet.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {divisionGroups.map(({ division, list }) => {
        const theme = resolveEffectiveTheme({
          divisionThemeKey: division.theme_key,
          seasonThemeKey,
          leagueThemeKey,
          themes: divisionThemes,
        });
        return (
          <div
            key={division.id}
            style={{
              borderColor: `${theme.primary_color}66`,
              borderTopWidth: "3px",
              borderTopColor: theme.primary_color,
            }}
            className="xp-panel overflow-hidden"
          >
            <div
              style={{
                background: `linear-gradient(90deg, ${theme.primary_color}38 0%, #121615 70%)`,
              }}
              className="bg-[#121615] border-b border-white/10 px-4 py-2 min-h-[60px] flex flex-wrap items-center justify-between gap-2"
            >
              <h2 className="text-base font-extrabold uppercase tracking-wider text-[#f0c020] flex items-center gap-2">
                <TeamGroupIcon className="w-4 h-4" />
                <span>
                  {divPlayoffSeries.length > 0
                    ? "Regular Season Standings"
                    : "Team Standings"}
                </span>
              </h2>
              {canLinkTeams && (
                <span className="text-[11px] text-[#a6a89e]">
                  Click any team for full scouting sheet
                </span>
              )}
            </div>

            <div className="p-3.5 space-y-2.5">
              {list.map((t) => {
                const gWins = t.wins;
                const gLosses = Math.max(0, t.games - t.wins);
                const sWins = t.seriesWins ?? gWins;
                const sLosses = t.seriesLosses ?? gLosses;
                const rowInner = (
                  <>
                    <div className="flex items-center gap-1.5 sm:gap-7 min-w-0 flex-1">
                      <span className="text-sm sm:text-3xl tabular-nums font-black text-[#f0c020] w-6 sm:w-14 text-center shrink-0">
                        {t.seed != null ? `#${t.seed}` : "—"}
                      </span>
                      {t.logoUrl && (
                        <img
                          src={t.logoUrl}
                          alt={t.teamName}
                          loading="lazy"
                          decoding="async"
                          className="w-8 h-8 sm:w-16 sm:h-16 object-contain shrink-0 group-hover:scale-105 transition-transform"
                        />
                      )}
                      <span className="text-[13px] sm:text-2xl md:text-3xl font-extrabold text-[#f0ede0] group-hover:text-[#f0c020] transition-colors truncate">
                        {t.teamName}
                      </span>
                    </div>

                    <div className="flex items-start gap-2.5 sm:gap-10 shrink-0">
                      <div
                        className={`flex flex-col items-center shrink-0 ${
                          (t.seriesStreak ?? 0) >= 2
                            ? "w-8 sm:w-14"
                            : "hidden sm:flex sm:w-14"
                        }`}
                      >
                        {(t.seriesStreak ?? 0) >= 2 && (
                          <>
                            <div className="text-[9px] sm:text-xs font-bold uppercase tracking-wider leading-none text-[#a6a89e]">
                              <span className="sm:hidden">Strk</span>
                              <span className="hidden sm:inline">Streak</span>
                            </div>
                            <div className="h-5 sm:h-8 flex items-center justify-center gap-0.5 sm:gap-1 text-sm sm:text-2xl tabular-nums font-black leading-none text-[#fb923c] mt-1">
                              <Flame className="w-3.5 h-3.5 sm:w-5 sm:h-5 text-[#fb923c] fill-[#fb923c]/25 shrink-0" />
                              <span>{t.seriesStreak}</span>
                            </div>
                          </>
                        )}
                      </div>
                      <div className="flex flex-col items-center">
                        <div className="text-[9px] sm:text-xs font-bold uppercase tracking-wider leading-none text-[#a6a89e]">
                          <span className="sm:hidden">Rec</span>
                          <span className="hidden sm:inline">Series</span>
                        </div>
                        <div
                          className={`h-5 sm:h-8 flex items-center text-sm sm:text-3xl tabular-nums font-black leading-none mt-1 ${
                            t.games <= 0
                              ? "text-[#a6a89e]"
                              : sWins >= sLosses
                              ? "text-[#7cd438]"
                              : "text-[#ff857a]"
                          }`}
                        >
                          {t.games > 0 ? `${sWins}-${sLosses}` : "—"}
                        </div>
                      </div>
                      <div className="flex flex-col items-center">
                        <div className="text-[9px] sm:text-xs font-bold uppercase tracking-wider leading-none text-[#a6a89e]">
                          <span className="sm:hidden">Gms</span>
                          <span className="hidden sm:inline">Games</span>
                        </div>
                        <div
                          className={`h-5 sm:h-8 flex items-center text-xs sm:text-lg tabular-nums font-bold leading-none mt-1 ${
                            t.games <= 0
                              ? "text-[#a6a89e]"
                              : "text-[#f0ede0]"
                          }`}
                        >
                          {t.games > 0 ? `${gWins}-${gLosses}` : "—"}
                        </div>
                      </div>
                      {canLinkTeams && (
                        <ChevronRight className="w-4 h-4 sm:w-7 sm:h-7 self-center text-[#a6a89e] group-hover:text-[#f0c020] group-hover:translate-x-1 transition-all" />
                      )}
                    </div>
                  </>
                );
                return !canLinkTeams ? (
                  <div
                    key={t.teamId}
                    className="w-full text-left rounded-lg border border-white/15 bg-black/40 px-2.5 py-2.5 sm:px-8 sm:py-6 flex items-center justify-between gap-2 sm:gap-6"
                  >
                    {rowInner}
                  </div>
                ) : (
                  <Link
                    key={t.teamId}
                    href={teamStatsHref(t.teamId, basePath, seasonSlug)}
                    prefetch={false}
                    className="group w-full text-left rounded-lg border border-white/15 bg-black/40 hover:!bg-[#f0c020]/10 hover:!border-[#f0c020]/80 hover:shadow-[0_0_18px_rgba(240,192,32,0.18)] transition-all duration-150 px-2.5 py-2.5 sm:px-8 sm:py-6 flex items-center justify-between gap-2 sm:gap-6 cursor-pointer"
                  >
                    {rowInner}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
