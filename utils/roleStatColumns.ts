import type { LeagueRole } from "@/utils/roles";
import type { AggregatedPlayerStats } from "@/utils/riotStatsAggregation";

export interface RoleStatColumn {
  key: string;
  label: string;
  title: string;
  getValue: (p: AggregatedPlayerStats) => number | null;
  format: (value: number) => string;
}

export const ROLE_EXPORT_COLUMNS: Record<LeagueRole, RoleStatColumn[]> = {
  top: [
    {
      key: "kda",
      label: "KDA",
      title: "Kill / Death / Assist Ratio",
      getValue: (p) => p.kda,
      format: (v) => v.toFixed(2),
    },
    {
      key: "dpm",
      label: "DPM",
      title: "Damage to Champions / Min",
      getValue: (p) => p.dpm,
      format: (v) => Math.round(v).toString(),
    },
    {
      key: "csPerMin",
      label: "CS/m",
      title: "Creep Score / Min",
      getValue: (p) => p.csPerMin,
      format: (v) => v.toFixed(1),
    },
    {
      key: "avgGoldDiff15",
      label: "GD@15",
      title: "Average Gold Diff at 15 Minutes vs Lane Opponent",
      getValue: (p) => p.avgGoldDiff15,
      format: (v) => `${v >= 0 ? "+" : ""}${Math.round(v)}`,
    },
  ],
  jungle: [
    {
      key: "kda",
      label: "KDA",
      title: "Kill / Death / Assist Ratio",
      getValue: (p) => p.kda,
      format: (v) => v.toFixed(2),
    },
    {
      key: "kpPct",
      label: "KP%",
      title: "Kill Participation %",
      getValue: (p) => p.kpPct,
      format: (v) => `${Math.round(v)}%`,
    },
    {
      key: "csPerMin",
      label: "CS/m",
      title: "Creep Score / Min",
      getValue: (p) => p.csPerMin,
      format: (v) => v.toFixed(1),
    },
    {
      key: "visionPerMin",
      label: "VS/m",
      title: "Vision Score / Min",
      getValue: (p) => p.visionPerMin,
      format: (v) => v.toFixed(2),
    },
  ],
  mid: [
    {
      key: "kda",
      label: "KDA",
      title: "Kill / Death / Assist Ratio",
      getValue: (p) => p.kda,
      format: (v) => v.toFixed(2),
    },
    {
      key: "dpm",
      label: "DPM",
      title: "Damage to Champions / Min",
      getValue: (p) => p.dpm,
      format: (v) => Math.round(v).toString(),
    },
    {
      key: "csPerMin",
      label: "CS/m",
      title: "Creep Score / Min",
      getValue: (p) => p.csPerMin,
      format: (v) => v.toFixed(1),
    },
    {
      key: "damageSharePct",
      label: "DMG%",
      title: "Team Damage Share %",
      getValue: (p) => p.damageSharePct,
      format: (v) => `${Math.round(v)}%`,
    },
  ],
  bot: [
    {
      key: "kda",
      label: "KDA",
      title: "Kill / Death / Assist Ratio",
      getValue: (p) => p.kda,
      format: (v) => v.toFixed(2),
    },
    {
      key: "dpm",
      label: "DPM",
      title: "Damage to Champions / Min",
      getValue: (p) => p.dpm,
      format: (v) => Math.round(v).toString(),
    },
    {
      key: "csPerMin",
      label: "CS/m",
      title: "Creep Score / Min",
      getValue: (p) => p.csPerMin,
      format: (v) => v.toFixed(1),
    },
    {
      key: "gpm",
      label: "GPM",
      title: "Gold Earned / Min",
      getValue: (p) => p.gpm,
      format: (v) => Math.round(v).toString(),
    },
  ],
  support: [
    {
      key: "kda",
      label: "KDA",
      title: "Kill / Death / Assist Ratio",
      getValue: (p) => p.kda,
      format: (v) => v.toFixed(2),
    },
    {
      key: "kpPct",
      label: "KP%",
      title: "Kill Participation %",
      getValue: (p) => p.kpPct,
      format: (v) => `${Math.round(v)}%`,
    },
    {
      key: "visionPerMin",
      label: "VS/m",
      title: "Vision Score / Min",
      getValue: (p) => p.visionPerMin,
      format: (v) => v.toFixed(2),
    },
    {
      key: "assistsPerGame",
      label: "AST/G",
      title: "Assists per Game",
      getValue: (p) => p.assistsPerGame,
      format: (v) => v.toFixed(1),
    },
  ],
};
