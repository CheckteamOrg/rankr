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
      key: "avgGoldDiff15",
      label: "GD@15",
      title: "Average Gold Diff at 15 Minutes vs Lane Opponent",
      getValue: (p) => p.avgGoldDiff15,
      format: (v) => `${v >= 0 ? "+" : ""}${Math.round(v)}`,
    },
    {
      key: "avgPostLaneGdPerMin",
      label: "P15/m",
      title: "Team-adjusted Post-15 Gold Diff / Min",
      getValue: (p) => p.avgPostLaneGdPerMin,
      format: (v) => `${v >= 0 ? "+" : ""}${Math.round(v)}`,
    },
    {
      key: "dmgPerGold",
      label: "DMG/G",
      title: "Damage Dealt to Champions per Gold Earned",
      getValue: (p) => (p.gpm > 0 ? p.dpm / p.gpm : null),
      format: (v) => v.toFixed(2),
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
      key: "objectiveDpm",
      label: "OBJ/m",
      title: "Objective Damage / Min",
      getValue: (p) => (p.objectiveDpm > 0 ? p.objectiveDpm : null),
      format: (v) => Math.round(v).toString(),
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
      key: "kpPct",
      label: "KP%",
      title: "Kill Participation %",
      getValue: (p) => p.kpPct,
      format: (v) => `${Math.round(v)}%`,
    },
    {
      key: "dpm",
      label: "DPM",
      title: "Damage to Champions / Min",
      getValue: (p) => p.dpm,
      format: (v) => Math.round(v).toString(),
    },
    {
      key: "dmgPerGold",
      label: "DMG/G",
      title: "Damage Dealt to Champions per Gold Earned",
      getValue: (p) => (p.gpm > 0 ? p.dpm / p.gpm : null),
      format: (v) => v.toFixed(2),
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
      key: "avgGoldDiff15",
      label: "GD@15",
      title: "Average Gold Diff at 15 Minutes vs Lane Opponent",
      getValue: (p) => p.avgGoldDiff15,
      format: (v) => `${v >= 0 ? "+" : ""}${Math.round(v)}`,
    },
    {
      key: "csPerMin",
      label: "CS/m",
      title: "Creep Score / Min",
      getValue: (p) => p.csPerMin,
      format: (v) => v.toFixed(1),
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
      key: "assistsPerMin",
      label: "AST/m",
      title: "Assists / Min",
      getValue: (p) =>
        p.avgGameMinutes > 0 ? p.assistsPerGame / p.avgGameMinutes : null,
      format: (v) => v.toFixed(2),
    },
  ],
};
