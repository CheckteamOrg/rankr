"use client";

import React from "react";
import { Download, User } from "lucide-react";
import {
  formatChampionDisplayName,
  formatSigned,
} from "@/utils/formatters";
import { getChampionIconUrl } from "@/utils/riotApi";
import { getRoleMeta, LEAGUE_ROLES, type LeagueRole } from "@/utils/roles";
import {
  getPlayerSortValue,
  type PlayerSortKey,
} from "@/utils/statsOverview";
import type { AggregatedPlayerStats } from "@/utils/riotStatsAggregation";
import type { DivisionTheme } from "@/types/database";

export interface PlayerTableColDef {
  key: PlayerSortKey;
  label: string;
  title: string;
  format: (value: number) => string;
}

const COL: Record<
  Exclude<PlayerSortKey, "leagueRating" | "games" | "damageSharePct">,
  PlayerTableColDef
> = {
  kda: {
    key: "kda",
    label: "KDA",
    title: "Kill / Death / Assist Ratio",
    format: (v) => v.toFixed(2),
  },
  kpPct: {
    key: "kpPct",
    label: "KP%",
    title: "Kill Participation %",
    format: (v) => `${v.toFixed(0)}%`,
  },
  dpm: {
    key: "dpm",
    label: "DPM",
    title: "Damage to Champions / Min",
    format: (v) => Math.round(v).toString(),
  },
  dmgPerGold: {
    key: "dmgPerGold",
    label: "DMG/G",
    title: "Damage Dealt to Champions per Gold Earned",
    format: (v) => v.toFixed(2),
  },
  gpm: {
    key: "gpm",
    label: "GPM",
    title: "Gold Earned / Min",
    format: (v) => Math.round(v).toString(),
  },
  csPerMin: {
    key: "csPerMin",
    label: "CS/M",
    title: "Creep Score / Min",
    format: (v) => v.toFixed(1),
  },
  visionPerMin: {
    key: "visionPerMin",
    label: "VS/M",
    title: "Vision Score / Min",
    format: (v) => v.toFixed(2),
  },
  avgGoldDiff15: {
    key: "avgGoldDiff15",
    label: "GD@15",
    title: "Average Gold Diff at 15 Minutes vs Lane Opponent",
    format: (v) => formatSigned(v, { round: true }),
  },
  avgPostLaneGdPerMin: {
    key: "avgPostLaneGdPerMin",
    label: "P15 GD/m",
    title: "Team-adjusted Post-15 Gold Diff / Min vs Lane Opponent",
    format: (v) => formatSigned(v, { round: true }),
  },
  objectiveDpm: {
    key: "objectiveDpm",
    label: "OBJ DPM",
    title: "Objective Damage / Min",
    format: (v) => Math.round(v).toString(),
  },
  turretDpm: {
    key: "turretDpm",
    label: "TUR DPM",
    title: "Turret Damage / Min",
    format: (v) => Math.round(v).toString(),
  },
  soloKills: {
    key: "soloKills",
    label: "SOLO K",
    title: "Total Solo Kills",
    format: (v) => Math.round(v).toString(),
  },
  assistsPerMin: {
    key: "assistsPerMin",
    label: "AST/M",
    title: "Assists / Min",
    format: (v) => v.toFixed(2),
  },
  ccPerMin: {
    key: "ccPerMin",
    label: "CC/M",
    title: "Crowd Control Score / Min",
    format: (v) => v.toFixed(2),
  },
  mitigatedPerDeath: {
    key: "mitigatedPerDeath",
    label: "MIT/D",
    title: "Damage Self-Mitigated per Death",
    format: (v) => `${(v / 1000).toFixed(1)}k`,
  },
  firstBloodPct: {
    key: "firstBloodPct",
    label: "FB%",
    title: "First Blood Participation %",
    format: (v) => `${v.toFixed(0)}%`,
  },
};

export const PLAYER_TABLE_COLUMNS: Record<
  "all" | LeagueRole,
  PlayerTableColDef[]
> = {
  all: [
    COL.kda,
    COL.kpPct,
    COL.dpm,
    COL.dmgPerGold,
    COL.csPerMin,
    COL.visionPerMin,
    COL.avgGoldDiff15,
    COL.avgPostLaneGdPerMin,
  ],
  top: [
    COL.kda,
    COL.kpPct,
    COL.avgGoldDiff15,
    COL.avgPostLaneGdPerMin,
    COL.dmgPerGold,
    COL.csPerMin,
    COL.turretDpm,
    COL.soloKills,
  ],
  jungle: [
    COL.kda,
    COL.kpPct,
    COL.objectiveDpm,
    COL.visionPerMin,
    COL.avgGoldDiff15,
    COL.avgPostLaneGdPerMin,
    COL.csPerMin,
    COL.assistsPerMin,
  ],
  mid: [
    COL.kda,
    COL.kpPct,
    COL.dpm,
    COL.dmgPerGold,
    COL.csPerMin,
    COL.avgGoldDiff15,
    COL.avgPostLaneGdPerMin,
    COL.soloKills,
  ],
  bot: [
    COL.kda,
    COL.kpPct,
    COL.dpm,
    COL.dmgPerGold,
    COL.csPerMin,
    COL.gpm,
    COL.avgGoldDiff15,
    COL.avgPostLaneGdPerMin,
  ],
  support: [
    COL.kda,
    COL.kpPct,
    COL.visionPerMin,
    COL.assistsPerMin,
    COL.ccPerMin,
    COL.mitigatedPerDeath,
    COL.firstBloodPct,
    COL.dmgPerGold,
  ],
};

interface StatsPlayersTabProps {
  ddVersion: string;
  selectedDivisionTheme: DivisionTheme | null;
  roleFilter: LeagueRole | "all";
  onSelectRoleFilter: (next: LeagueRole | "all") => void;
  sortKey: PlayerSortKey;
  onSort: (nextKey: PlayerSortKey) => void;
  tablePlayers: AggregatedPlayerStats[];
  sortColorByPlayerKey: Map<string, string>;
  roleLeaderboardPlayers: AggregatedPlayerStats[];
  exportingRoleLeaderboard: boolean;
  onExportRoleLeaderboardPng: () => void;
  showAllPlayers: boolean;
  onToggleShowAllPlayers: () => void;
  onNavigatePlayer: (playerKey: string) => void;
}

export function StatsPlayersTab({
  ddVersion,
  selectedDivisionTheme,
  roleFilter,
  onSelectRoleFilter,
  sortKey,
  onSort,
  tablePlayers,
  sortColorByPlayerKey,
  roleLeaderboardPlayers,
  exportingRoleLeaderboard,
  onExportRoleLeaderboardPng,
  showAllPlayers,
  onToggleShowAllPlayers,
  onNavigatePlayer,
}: StatsPlayersTabProps) {
  return (
    <div
      style={
        selectedDivisionTheme
          ? {
              borderColor: `${selectedDivisionTheme.primary_color}66`,
              borderTopWidth: "3px",
              borderTopColor: selectedDivisionTheme.primary_color,
            }
          : undefined
      }
      className="mb-6 xp-panel overflow-hidden"
    >
      <div
        style={
          selectedDivisionTheme
            ? {
                background: `linear-gradient(90deg, ${selectedDivisionTheme.primary_color}38 0%, #121615 70%)`,
              }
            : undefined
        }
        className="bg-[#121615] border-b border-white/10 px-3 sm:px-4 py-2.5 min-h-[56px] flex flex-wrap lg:flex-nowrap items-center justify-between gap-2"
      >
        <h2 className="order-1 flex-1 min-w-0 text-base font-extrabold uppercase tracking-wider text-[#f0c020] flex items-center gap-2">
          <User className="w-4 h-4 shrink-0" />
          <span className="truncate">Top Players ({tablePlayers.length})</span>
        </h2>
        <div
          className="order-3 lg:order-2 w-full lg:w-auto xp-seg grid grid-cols-6 lg:inline-flex"
          role="tablist"
          aria-label="Filter players by role"
        >
          <button
            type="button"
            role="tab"
            aria-selected={roleFilter === "all"}
            aria-label="All Roles"
            title="All Roles"
            onClick={() => onSelectRoleFilter("all")}
            className={`xp-seg-item ${
              roleFilter === "all" ? "xp-seg-active" : ""
            }`}
          >
            All
          </button>
          {LEAGUE_ROLES.map((r) => (
            <button
              key={r.key}
              type="button"
              role="tab"
              aria-selected={roleFilter === r.key}
              aria-label={r.label}
              title={r.label}
              onClick={() => onSelectRoleFilter(r.key)}
              className={`xp-seg-item ${
                roleFilter === r.key ? "xp-seg-active" : ""
              }`}
            >
              <img
                src={r.icon}
                alt=""
                aria-hidden="true"
                className="w-3.5 h-3.5 object-contain shrink-0"
              />
              <span className="hidden sm:inline">{r.label}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onExportRoleLeaderboardPng}
          disabled={
            roleFilter === "all" ||
            roleLeaderboardPlayers.length === 0 ||
            exportingRoleLeaderboard
          }
          title={
            roleFilter === "all"
              ? "Select a role to export its Role Leaderboard PNG"
              : `Export ${getRoleMeta(roleFilter).label} Leaderboard PNG`
          }
          aria-label={
            roleFilter === "all"
              ? "Select a role to export its Role Leaderboard PNG"
              : `Export ${getRoleMeta(roleFilter).label} Leaderboard PNG`
          }
          className="order-2 lg:order-3 shrink-0 xp-btn xp-btn-gold text-[11px] py-1 px-2 min-w-[32px]"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">
            {exportingRoleLeaderboard ? "..." : "PNG"}
          </span>
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-black/35 text-[10px] uppercase text-[#a6a89e] border-b border-white/10">
            <tr>
              <th className="px-3 py-2">Player</th>
              <th className="px-2 py-2">Team</th>
              <th
                className={`px-2 py-2 text-right cursor-pointer hover:text-white ${
                  sortKey === "games" ? "text-[#f0c020]" : ""
                }`}
                onClick={() => onSort("games")}
                title="Games Played"
              >
                Games
              </th>
              <th
                className={`px-2 py-2 text-right cursor-pointer hover:text-white ${
                  sortKey === "leagueRating" ? "text-[#f0c020]" : ""
                }`}
                onClick={() => onSort("leagueRating")}
                title="Role-normalized 0–100 Rankr Rating"
              >
                Rating
              </th>
              {PLAYER_TABLE_COLUMNS[roleFilter].map((col) => (
                <th
                  key={col.key}
                  className={`px-2 py-2 text-right whitespace-nowrap cursor-pointer hover:text-white ${
                    sortKey === col.key ? "text-[#f0c020]" : ""
                  }`}
                  onClick={() => onSort(col.key)}
                  title={col.title}
                >
                  {col.label}
                </th>
              ))}
              <th className="px-3 py-2" title="Most Played Champions">
                Top Champs
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {(showAllPlayers ? tablePlayers : tablePlayers.slice(0, 15)).map(
              (p) => {
                const roleMeta = getRoleMeta(p.role as LeagueRole);
                const sortColor = sortColorByPlayerKey.get(p.playerKey);
                const sortCellStyle = (col: PlayerSortKey) =>
                  sortKey === col && sortColor
                    ? { color: sortColor }
                    : undefined;
                return (
                  <tr
                    key={p.playerKey}
                    onClick={
                      p.isSub ? undefined : () => onNavigatePlayer(p.playerKey)
                    }
                    className={
                      p.isSub
                        ? "bg-black/20"
                        : "hover:bg-white/5 transition cursor-pointer"
                    }
                  >
                    <td className="px-3 py-2 font-bold text-[#f0ede0] whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <img
                          src={roleMeta.icon}
                          alt={roleMeta.label}
                          loading="lazy"
                          decoding="async"
                          className="w-4 h-4 object-contain shrink-0"
                        />
                        <span>{p.displayName}</span>
                        {p.isSub && (
                          <span className="px-1 py-0.5 rounded bg-black/60 border border-white/20 text-[9px] font-bold uppercase text-[#a6a89e] shrink-0">
                            SUB
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-[#c7c5b8] whitespace-nowrap">
                      {p.isSub || !p.teamName ? (
                        <span className="text-[#a6a89e]">{"\u2014"}</span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          {p.teamLogoUrl && (
                            <img
                              src={p.teamLogoUrl}
                              alt={p.teamName}
                              loading="lazy"
                              decoding="async"
                              className="w-4 h-4 object-contain shrink-0"
                            />
                          )}
                          <span>{p.teamName}</span>
                        </div>
                      )}
                    </td>
                    <td
                      style={sortCellStyle("games")}
                      className={`px-2 py-2 text-right tabular-nums ${
                        sortKey === "games" ? "font-bold" : "text-[#e8e5d8]"
                      }`}
                    >
                      {p.games}
                    </td>
                    <td
                      style={sortCellStyle("leagueRating")}
                      className={`px-2 py-2 text-right tabular-nums ${
                        sortKey === "leagueRating"
                          ? "font-bold"
                          : "text-[#e8e5d8]"
                      } ${p.games <= 0 ? "text-[#a6a89e]" : ""}`}
                    >
                      {p.games > 0 ? p.leagueRating.toFixed(1) : "\u2014"}
                    </td>
                    {PLAYER_TABLE_COLUMNS[roleFilter].map((col) => {
                      const val = getPlayerSortValue(p, col.key);
                      const hasVal = val !== null && Number.isFinite(val);
                      return (
                        <td
                          key={col.key}
                          style={sortCellStyle(col.key)}
                          className={`px-2 py-2 text-right tabular-nums whitespace-nowrap ${
                            sortKey === col.key ? "font-bold" : "text-[#e8e5d8]"
                          } ${!hasVal ? "text-[#a6a89e]" : ""}`}
                        >
                          {hasVal ? col.format(val) : "\u2014"}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1">
                        {p.topChampions.slice(0, 3).map((c) => {
                          const displayName = formatChampionDisplayName(c.name);
                          return (
                            <img
                              key={c.name}
                              src={getChampionIconUrl(c.name, ddVersion)}
                              alt={displayName}
                              title={`${displayName} (${c.games} ${c.games === 1 ? "game" : "games"})`}
                              loading="lazy"
                              decoding="async"
                              className="w-5 h-5 rounded border border-white/20 object-cover"
                            />
                          );
                        })}
                      </div>
                    </td>
                  </tr>
                );
              }
            )}
          </tbody>
        </table>
      </div>
      {tablePlayers.length > 15 && (
        <div className="bg-[#121615] border-t border-white/10 px-3 py-2 flex items-center justify-between text-xs">
          <span className="text-[11px] text-[#a6a89e]">
            Showing{" "}
            {showAllPlayers
              ? tablePlayers.length
              : Math.min(15, tablePlayers.length)}{" "}
            of {tablePlayers.length} players
          </span>
          <button
            type="button"
            onClick={onToggleShowAllPlayers}
            className="xp-btn text-xs"
          >
            {showAllPlayers
              ? "Show Top 15 \u25b2"
              : `Show All ${tablePlayers.length} Players \u25bc`}
          </button>
        </div>
      )}
    </div>
  );
}
