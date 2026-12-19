"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Scale,
  Search,
  Swords,
  Trophy,
  X,
} from "lucide-react";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import {
  formatChampionDisplayName,
  normalizeChampionKey,
} from "@/utils/formatters";
import { getChampionIconUrl } from "@/utils/riotApi";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import {
  championStatsHref,
  matchStatsHref,
  matchupStatsHref,
  playerRunbackHref,
  playerStatsHref,
  teamRunbackHref,
  teamStatsHref,
} from "@/utils/statsLinks";
import type {
  AggregatedPlayerStats,
  AggregatedTeamStats,
} from "@/utils/riotStatsAggregation";

export interface QuickSearchSeriesItem {
  seriesKey: string;
  roundLabel: string;
  teamA: string;
  teamB: string;
  score: string;
}

export interface QuickSearchMatchupItem {
  matchId: string;
  roundLabel: string;
  teamAId: string;
  teamAName: string;
  teamBId: string;
  teamBName: string;
}

interface StatsQuickSearchProps {
  players: AggregatedPlayerStats[];
  teams: AggregatedTeamStats[];
  seriesItems?: QuickSearchSeriesItem[];
  matchupItems?: QuickSearchMatchupItem[];
  ddVersion: string;
  basePath: string;
  seasonSlug?: string | null;
  divisionSlug?: string | null;
  isRunbackLive?: boolean;
}

interface SearchHit {
  key: string;
  href: string;
  label: string;
  sublabel: string;
  iconType: "role" | "team" | "champ" | "match" | "breakdown" | "runback";
  iconSrc?: string | null;
  subIconSrc?: string | null;
  isRunback?: boolean;
}

export function StatsQuickSearch({
  players,
  teams,
  seriesItems = [],
  matchupItems = [],
  ddVersion,
  basePath,
  seasonSlug,
  divisionSlug,
  isRunbackLive = false,
}: StatsQuickSearchProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      } else if (e.key === "Escape") {
        setOpen(false);
        inputRef.current?.blur();
      }
    }
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleOutside);
    };
  }, []);

  // Build deduplicated champion index from active players
  const champions = useMemo(() => {
    const map = new Map<
      string,
      { name: string; rawName: string; games: number; wins: number }
    >();
    for (const p of players) {
      for (const c of p.topChampions) {
        const key = normalizeChampionKey(c.name);
        const displayName = formatChampionDisplayName(c.name);
        const cur = map.get(key) ?? {
          name: displayName,
          rawName: c.name,
          games: 0,
          wins: 0,
        };
        cur.games += c.games;
        cur.wins += c.wins;
        map.set(key, cur);
      }
    }
    return [...map.values()].sort((a, b) => b.games - a.games);
  }, [players]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);

    function scoreMatch(primaryText: string, secondaryText?: string): number {
      const primary = primaryText.toLowerCase();
      const secondary = (secondaryText ?? "").toLowerCase();
      const combined = secondary ? `${primary} ${secondary}` : primary;
      if (!tokens.every((t) => combined.includes(t))) return 0;
      if (primary === q) return 100;
      if (primary.startsWith(q)) return 85;
      if (primary.includes(q)) return 70;
      if (tokens.every((t) => primary.includes(t))) return 60;
      if (secondary.startsWith(q)) return 40;
      if (secondary.includes(q)) return 30;
      return 20;
    }

    const out: { title: string; hits: SearchHit[]; topScore: number; order: number }[] = [];

    // 1. Runback (only when live)
    if (isRunbackLive) {
      const rbScored: { hit: SearchHit; score: number }[] = [];
      for (const p of players) {
        const score = scoreMatch(p.displayName, p.riotId);
        if (score > 0) {
          const rm = getRoleMeta(p.role as LeagueRole);
          rbScored.push({
            score,
            hit: {
              key: `rb-p-${p.playerKey}`,
              href: playerRunbackHref(p.playerKey, seasonSlug),
              label: `${p.displayName} Runback`,
              sublabel: `${p.teamName} • ${p.divisionName}`,
              iconType: "role",
              iconSrc: rm.icon,
              subIconSrc: p.teamLogoUrl,
              isRunback: true,
            },
          });
        }
      }
      for (const t of teams) {
        const score = scoreMatch(t.teamName);
        if (score > 0) {
          rbScored.push({
            score,
            hit: {
              key: `rb-t-${t.teamId}`,
              href: teamRunbackHref(t.teamId, seasonSlug),
              label: `${t.teamName} Team Runback`,
              sublabel: t.divisionName,
              iconType: "team",
              iconSrc: t.logoUrl,
              isRunback: true,
            },
          });
        }
      }
      rbScored.sort((a, b) => b.score - a.score);
      if (rbScored.length > 0) {
        out.push({
          title: "Runbacks",
          hits: rbScored.slice(0, 4).map((x) => x.hit),
          topScore: rbScored[0].score,
          order: 0,
        });
      }
    }

    // 2. Players
    const playerScored = players
      .map((p) => ({
        p,
        score: scoreMatch(p.displayName, `${p.riotId} ${p.teamName}`),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
    if (playerScored.length > 0) {
      out.push({
        title: "Players",
        topScore: playerScored[0].score,
        order: 2,
        hits: playerScored.map(({ p }) => {
          const rm = getRoleMeta(p.role as LeagueRole);
          return {
            key: `p-${p.playerKey}`,
            href: playerStatsHref(p.playerKey, basePath, seasonSlug),
            label: p.displayName,
            sublabel: `${p.teamName} • ${p.divisionName}`,
            iconType: "role",
            iconSrc: rm.icon,
            subIconSrc: p.teamLogoUrl,
          };
        }),
      });
    }

    // 3. Teams
    const teamScored = teams
      .map((t) => ({
        t,
        score: scoreMatch(t.teamName, t.divisionName),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
    if (teamScored.length > 0) {
      out.push({
        title: "Teams",
        topScore: teamScored[0].score,
        order: 1,
        hits: teamScored.map(({ t }) => ({
          key: `t-${t.teamId}`,
          href: teamStatsHref(t.teamId, basePath, seasonSlug),
          label: t.teamName,
          sublabel: `${t.wins}W-${Math.max(0, t.games - t.wins)}L • ${t.divisionName}`,
          iconType: "team",
          iconSrc: t.logoUrl,
        })),
      });
    }

    // 4. Champions
    const champScored = champions
      .map((c) => ({
        c,
        score: scoreMatch(c.name, c.rawName),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
    if (champScored.length > 0) {
      out.push({
        title: "Champions",
        topScore: champScored[0].score,
        order: 3,
        hits: champScored.map(({ c }) => ({
          key: `c-${c.name}`,
          href: championStatsHref(c.name, basePath, seasonSlug, divisionSlug),
          label: c.name,
          sublabel: `${c.games} games • ${
            c.games > 0 ? Math.round((c.wins / c.games) * 100) : 0
          }% WR`,
          iconType: "champ",
          iconSrc: getChampionIconUrl(c.name, ddVersion),
        })),
      });
    }

    // 5. Match Results
    const seriesScored = seriesItems
      .map((s) => ({
        s,
        score: scoreMatch(`${s.teamA} vs. ${s.teamB}`, s.roundLabel),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
    if (seriesScored.length > 0) {
      out.push({
        title: "Match Results",
        topScore: seriesScored[0].score,
        order: 4,
        hits: seriesScored.map(({ s }) => ({
          key: `s-${s.seriesKey}`,
          href: matchStatsHref(s.seriesKey, basePath, seasonSlug),
          label: `${s.teamA} vs. ${s.teamB} (${s.score})`,
          sublabel: s.roundLabel,
          iconType: "match",
        })),
      });
    }

    // 6. Matchups (Tale of the Tape)
    const matchupScored = matchupItems
      .map((m) => ({
        m,
        score: scoreMatch(`${m.teamAName} vs. ${m.teamBName}`, m.roundLabel),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
    if (matchupScored.length > 0) {
      out.push({
        title: "Matchup Breakdowns",
        topScore: matchupScored[0].score,
        order: 5,
        hits: matchupScored.map(({ m }) => ({
          key: `m-${m.matchId}`,
          href: matchupStatsHref(seasonSlug, {
            matchId: m.matchId,
            teamA: m.teamAId,
            teamB: m.teamBId,
          }),
          label: `${m.teamAName} vs. ${m.teamBName}`,
          sublabel: `Matchup Breakdown • ${m.roundLabel}`,
          iconType: "breakdown",
        })),
      });
    }

    out.sort((a, b) => b.topScore - a.topScore || a.order - b.order);
    return out.map(({ title, hits }) => ({ title, hits }));
  }, [
    query,
    isRunbackLive,
    players,
    teams,
    champions,
    seriesItems,
    matchupItems,
    basePath,
    seasonSlug,
    divisionSlug,
    ddVersion,
  ]);

  const firstHitHref = groups[0]?.hits[0]?.href ?? null;

  return (
    <div ref={containerRef} className="relative h-full">
      <div className="w-full h-full rounded-xl border border-white/15 bg-[#151d1a]/95 hover:border-[#c89b3c]/70 px-3.5 py-3 flex items-center gap-2.5 transition shadow-md">
        <Search className="w-4 h-4 text-[#c89b3c] shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e]">
            Quick Search
          </div>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && firstHitHref) {
                e.preventDefault();
                setOpen(false);
                router.push(firstHitHref);
              }
            }}
            placeholder="Players, teams, champions..."
            aria-label="Quick search players, teams, champions, and matches"
            className="w-full bg-transparent text-sm font-extrabold text-white placeholder:text-[#7e8781] focus:outline-none truncate"
          />
        </div>
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="text-[#a6a89e] hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-black/50 border border-white/15 text-[10px] font-bold text-[#a6a89e] shrink-0">
            Ctrl K
          </kbd>
        )}
      </div>

      {open && query.trim().length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-xl border border-[#c89b3c]/60 bg-[#121816] shadow-2xl p-2 max-h-96 overflow-y-auto space-y-2.5">
          {groups.length === 0 ? (
            <div className="px-2 py-4 text-center text-xs text-[#a6a89e]">
              No matches for &ldquo;{query.trim()}&rdquo;
            </div>
          ) : (
            groups.map((grp) => (
              <div key={grp.title}>
                <div className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#8e9286] flex items-center gap-1.5">
                  <span>{grp.title}</span>
                </div>
                <div className="space-y-0.5">
                  {grp.hits.map((hit) => (
                    <Link
                      key={hit.key}
                      href={hit.href}
                      prefetch={false}
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/5 transition"
                    >
                      {hit.isRunback && (
                        <RankrLogoIcon className="w-4 h-3.5 text-[#f0c020] shrink-0" />
                      )}
                      {hit.iconType === "role" && hit.iconSrc ? (
                        <img
                          src={hit.iconSrc}
                          alt=""
                          className="w-4 h-4 object-contain shrink-0"
                        />
                      ) : hit.iconType === "team" && hit.iconSrc ? (
                        <img
                          src={hit.iconSrc}
                          alt=""
                          loading="lazy"
                          className="w-4 h-4 object-contain shrink-0"
                        />
                      ) : hit.iconType === "champ" && hit.iconSrc ? (
                        <img
                          src={hit.iconSrc}
                          alt=""
                          loading="lazy"
                          className="w-5 h-5 rounded-sm object-cover shrink-0 border border-white/15"
                        />
                      ) : hit.iconType === "match" ? (
                        <Swords className="w-4 h-4 text-[#c89b3c] shrink-0" />
                      ) : hit.iconType === "breakdown" ? (
                        <Scale className="w-4 h-4 text-[#f0c020] shrink-0" />
                      ) : (
                        <Trophy className="w-4 h-4 text-[#a6a89e] shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-white truncate">
                          {hit.label}
                        </div>
                        <div className="text-[10px] text-[#a6a89e] truncate flex items-center gap-1">
                          {hit.subIconSrc && (
                            <img
                              src={hit.subIconSrc}
                              alt=""
                              loading="lazy"
                              className="w-3.5 h-3.5 object-contain shrink-0"
                            />
                          )}
                          <span className="truncate">{hit.sublabel}</span>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
