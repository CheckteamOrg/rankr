"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import type { ChampionMatchupsResponse } from "@/utils/lolalyticsMatchups";
import { LEAGUE_ROLES, type LeagueRole } from "@/utils/roles";

export interface MatchupAnchorRect {
  top: number;
  bottom: number;
  left: number;
  width: number;
}

const matchupCache = new Map<string, ChampionMatchupsResponse>();
const inflightMap = new Map<string, Promise<ChampionMatchupsResponse>>();

export function getCachedChampionMatchups(
  championKey: string,
  role: LeagueRole
): ChampionMatchupsResponse | undefined {
  return matchupCache.get(`${championKey.toLowerCase()}:${role}`);
}

export async function fetchChampionMatchupsCached(
  championKey: string,
  role: LeagueRole
): Promise<ChampionMatchupsResponse> {
  const key = `${championKey.toLowerCase()}:${role}`;
  const cached = matchupCache.get(key);
  if (cached) return cached;
  const existing = inflightMap.get(key);
  if (existing) return existing;

  const promise = (async () => {
    const res = await fetch(
      `/api/champions/matchups?championId=${encodeURIComponent(
        championKey
      )}&role=${encodeURIComponent(role)}`
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as ChampionMatchupsResponse;
    matchupCache.set(key, data);
    return data;
  })().finally(() => {
    inflightMap.delete(key);
  });

  inflightMap.set(key, promise);
  return promise;
}

export function ChampionMatchupPopover({
  championName,
  iconUrl,
  role,
  rect,
  data,
  isLoading,
  isError,
}: {
  championName: string;
  iconUrl?: string;
  role: LeagueRole;
  rect: MatchupAnchorRect;
  data: ChampionMatchupsResponse | null;
  isLoading: boolean;
  isError: boolean;
}) {
  if (typeof document === "undefined") return null;

  const roleLabel =
    LEAGUE_ROLES.find((r) => r.key === role)?.label ?? role.toUpperCase();
  const popoverWidth = 236;
  const left = Math.min(
    Math.max(12, rect.left + rect.width / 2 - popoverWidth / 2),
    typeof window !== "undefined" ? window.innerWidth - popoverWidth - 12 : 900
  );
  const showBelow = rect.top < 310;
  const top = showBelow ? rect.bottom + 8 : rect.top - 8;

  return createPortal(
    <div
      style={{
        position: "fixed",
        left,
        top,
        width: popoverWidth,
        transform: showBelow ? "none" : "translateY(-100%)",
      }}
      className="pointer-events-none z-50 rounded-lg border border-[#f0c020]/50 bg-[#0d1016]/95 backdrop-blur-md shadow-2xl p-3 text-xs text-[#f0ede0] space-y-2.5"
    >
      <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
        <div className="flex items-center gap-2 min-w-0">
          {iconUrl && (
            <img
              src={iconUrl}
              alt={championName}
              className="w-6 h-6 rounded border border-white/20 shrink-0"
            />
          )}
          <span className="font-black text-[#f0c020] truncate">
            {championName}
          </span>
        </div>
        <span className="text-[10px] font-bold text-[#8e93a0] shrink-0">
          {roleLabel} (Plat+)
        </span>
      </div>

      {isLoading && !data ? (
        <div className="py-3 text-center text-[11px] text-[#a6a89e]">
          Loading Lolalytics matchups...
        </div>
      ) : isError && !data ? (
        <div className="py-2 text-center text-[11px] text-[#ff857a]">
          Could not load Lolalytics matchup data.
        </div>
      ) : data ? (
        <div className="space-y-2.5">
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-[#7cd438] mb-1">
              Counters (&gt;51% WR)
            </p>
            {data.counters.length === 0 ? (
              <p className="text-[11px] text-[#7c808b] italic">
                No &gt;51% matchups found
              </p>
            ) : (
              <div className="space-y-1">
                {data.counters.map((m) => (
                  <div
                    key={m.championId}
                    className="flex items-center justify-between text-[11px]"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <img
                        src={m.iconUrl}
                        alt={m.name}
                        className="w-4 h-4 rounded shrink-0"
                      />
                      <span className="truncate font-semibold">{m.name}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-black text-[#7cd438]">
                        {m.winRate.toFixed(1)}%
                      </span>
                      <span className="text-[10px] text-[#7c808b] w-10 text-right">
                        {m.games.toLocaleString()}g
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-1.5 border-t border-white/10">
            <p className="text-[10px] font-black uppercase tracking-wider text-[#ff857a] mb-1">
              Countered By (&lt;49% WR)
            </p>
            {data.counteredBy.length === 0 ? (
              <p className="text-[11px] text-[#7c808b] italic">
                No &lt;49% matchups found
              </p>
            ) : (
              <div className="space-y-1">
                {data.counteredBy.map((m) => (
                  <div
                    key={m.championId}
                    className="flex items-center justify-between text-[11px]"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <img
                        src={m.iconUrl}
                        alt={m.name}
                        className="w-4 h-4 rounded shrink-0"
                      />
                      <span className="truncate font-semibold">{m.name}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-black text-[#ff857a]">
                        {m.winRate.toFixed(1)}%
                      </span>
                      <span className="text-[10px] text-[#7c808b] w-10 text-right">
                        {m.games.toLocaleString()}g
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>,
    document.body
  );
}

export function ChampionMatchupHover({
  championName,
  role,
  href,
  iconUrl,
  className,
  title,
  children,
}: {
  championName: string;
  role: LeagueRole | string;
  href: string;
  iconUrl?: string;
  className?: string;
  title?: string;
  children: React.ReactNode;
}) {
  const safeRole = (
    LEAGUE_ROLES.some((r) => r.key === role) ? role : "mid"
  ) as LeagueRole;
  const [rect, setRect] = useState<MatchupAnchorRect | null>(null);
  const [data, setData] = useState<ChampionMatchupsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isError, setIsError] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRef = useRef(false);

  const close = useCallback(() => {
    activeRef.current = false;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setRect(null);
  }, []);

  useEffect(() => {
    if (!rect) return;
    window.addEventListener("scroll", close, true);
    window.addEventListener("pointerdown", close, true);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("pointerdown", close, true);
    };
  }, [rect, close]);

  useEffect(() => () => close(), [close]);

  function handlePointerEnter(e: React.PointerEvent<HTMLAnchorElement>) {
    if (e.pointerType === "touch") return;
    const domRect = e.currentTarget.getBoundingClientRect();
    activeRef.current = true;
    setRect({
      top: domRect.top,
      bottom: domRect.bottom,
      left: domRect.left,
      width: domRect.width,
    });

    const cached = getCachedChampionMatchups(championName, safeRole);
    if (cached) {
      setData(cached);
      setIsLoading(false);
      setIsError(false);
      return;
    }

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      if (!activeRef.current) return;
      setIsLoading(true);
      setIsError(false);
      try {
        const res = await fetchChampionMatchupsCached(championName, safeRole);
        if (activeRef.current) setData(res);
      } catch {
        if (activeRef.current) setIsError(true);
      } finally {
        if (activeRef.current) setIsLoading(false);
      }
    }, 150);
  }

  return (
    <>
      <Link
        href={href}
        prefetch={false}
        className={className}
        title={title}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={close}
      >
        {children}
      </Link>
      {rect && (
        <ChampionMatchupPopover
          championName={championName}
          iconUrl={iconUrl}
          role={safeRole}
          rect={rect}
          data={data}
          isLoading={isLoading}
          isError={isError}
        />
      )}
    </>
  );
}
