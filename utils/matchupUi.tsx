import React from "react";
import {
  Clock,
  Coins,
  Diff,
  Eye,
  Flame,
  Shield,
  Sparkles,
  Sword,
  Swords,
  Target,
  Zap,
} from "lucide-react";
import { TeamGroupIcon } from "@/components/TeamGroupIcon";
import { TowerIcon } from "@/components/TowerIcon";
import type { LeagueRole } from "@/utils/roles";
import type { MatchupContestedPick } from "@/utils/matchupAnalysis";

export const ROLE_ORDER: Record<LeagueRole, number> = {
  top: 0,
  jungle: 1,
  mid: 2,
  bot: 3,
  support: 4,
};

export function getSpotlightTitle(role: LeagueRole): string {
  switch (role) {
    case "top":
      return "Top Lane Spotlight";
    case "jungle":
      return "Jungle Spotlight";
    case "mid":
      return "Mid Lane Spotlight";
    case "bot":
      return "Bot Lane Spotlight";
    case "support":
      return "Support Spotlight";
  }
}

export interface ContestedPairingGroup {
  key: string;
  sharedRole: LeagueRole | null;
  role: LeagueRole;
  teamAPlayers: { name: string; role: LeagueRole; playerKey?: string }[];
  teamBPlayers: { name: string; role: LeagueRole; playerKey?: string }[];
  teamALabel: string;
  teamBLabel: string;
  teamAPlayerKeys: string[];
  teamBPlayerKeys: string[];
  champions: string[];
}

export function groupContestedByPairing(
  contested: MatchupContestedPick[]
): ContestedPairingGroup[] {
  const map = new Map<string, ContestedPairingGroup>();

  for (const c of contested) {
    const sortedA = [...c.teamAPlayers].sort(
      (x, y) =>
        (ROLE_ORDER[x.role] ?? 99) - (ROLE_ORDER[y.role] ?? 99) ||
        x.name.localeCompare(y.name)
    );
    const sortedB = [...c.teamBPlayers].sort(
      (x, y) =>
        (ROLE_ORDER[x.role] ?? 99) - (ROLE_ORDER[y.role] ?? 99) ||
        x.name.localeCompare(y.name)
    );
    const labelA = sortedA.map((p) => p.name).join(", ");
    const labelB = sortedB.map((p) => p.name).join(", ");
    const keysA = Array.from(
      new Set(
        sortedA
          .map((p) => p.playerKey)
          .filter((k): k is string => Boolean(k))
      )
    );
    const keysB = Array.from(
      new Set(
        sortedB
          .map((p) => p.playerKey)
          .filter((k): k is string => Boolean(k))
      )
    );
    const key = `${labelA}|||${labelB}`;

    const allRoleSet = new Set([...sortedA, ...sortedB].map((p) => p.role));
    const sharedRole: LeagueRole | null =
      allRoleSet.size === 1 ? ([...allRoleSet][0] as LeagueRole) : null;
    const allRoles = [...sortedA, ...sortedB]
      .map((p) => p.role)
      .sort((x, y) => (ROLE_ORDER[x] ?? 99) - (ROLE_ORDER[y] ?? 99));
    const role: LeagueRole = sharedRole ?? allRoles[0] ?? "mid";

    const existing = map.get(key);
    if (existing) {
      if (!existing.champions.includes(c.name)) {
        existing.champions.push(c.name);
      }
      for (const k of keysA) {
        if (!existing.teamAPlayerKeys.includes(k)) {
          existing.teamAPlayerKeys.push(k);
        }
      }
      for (const k of keysB) {
        if (!existing.teamBPlayerKeys.includes(k)) {
          existing.teamBPlayerKeys.push(k);
        }
      }
    } else {
      map.set(key, {
        key,
        sharedRole,
        role,
        teamAPlayers: sortedA,
        teamBPlayers: sortedB,
        teamALabel: labelA,
        teamBLabel: labelB,
        teamAPlayerKeys: keysA,
        teamBPlayerKeys: keysB,
        champions: [c.name],
      });
    }
  }

  return [...map.values()]
    .map((g) => ({
      ...g,
      champions: [...g.champions].sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => {
      const aFlex = a.sharedRole === null ? 1 : 0;
      const bFlex = b.sharedRole === null ? 1 : 0;
      if (aFlex !== bFlex) return aFlex - bFlex;
      if (a.sharedRole !== null && b.sharedRole !== null) {
        const roleDiff =
          (ROLE_ORDER[a.sharedRole] ?? 99) - (ROLE_ORDER[b.sharedRole] ?? 99);
        if (roleDiff !== 0) return roleDiff;
      }
      return (
        b.champions.length - a.champions.length ||
        (ROLE_ORDER[a.role] ?? 99) - (ROLE_ORDER[b.role] ?? 99) ||
        a.teamALabel.localeCompare(b.teamALabel)
      );
    });
}

export const RANK_COLOR_MAP: Record<string, string> = {
  CHALLENGER: "text-[#38bdf8]",
  GRANDMASTER: "text-[#f87171]",
  MASTER: "text-[#c084fc]",
  DIAMOND: "text-[#60a5fa]",
  EMERALD: "text-[#34d399]",
  PLATINUM: "text-[#9ca3af]",
  GOLD: "text-[#f0c020]",
  SILVER: "text-[#d1d5db]",
  BRONZE: "text-[#cd7f32]",
  IRON: "text-[#78716c]",
};

export const ALERT_TAG_STYLE: Record<string, string> = {
  Headliner: "bg-[#2a193d] border-[#a855f7]/60 text-[#d8b4fe]",
  "Early Tempo": "bg-[#0f2c33] border-[#06b6d4]/60 text-[#67e8f9]",
  "Early Collision": "bg-[#0f2c33] border-[#06b6d4]/60 text-[#67e8f9]",
  "Pace Clash": "bg-[#0f2c33] border-[#06b6d4]/60 text-[#67e8f9]",
  Momentum: "bg-[#331f0f] border-[#fb923c]/60 text-[#fdba74]",
  "Playoff Form": "bg-[#33270d] border-[#f0c020]/60 text-[#fde047]",
  Closer: "bg-[#113122] border-[#34d399]/60 text-[#6ee7b7]",
  "Late Scaling": "bg-[#1a1f3d] border-[#818cf8]/60 text-[#c7d2fe]",
  "Fearless Depth": "bg-[#0f2e2b] border-[#2dd4bf]/60 text-[#5eead4]",
  "Skirmish Heavy": "bg-[#3a1616] border-[#f87171]/60 text-[#fca5a5]",
  "Objective Edge": "bg-[#33230f] border-[#f59e0b]/60 text-[#fcd34d]",
  "Vision Edge": "bg-[#10283d] border-[#38bdf8]/60 text-[#7dd3fc]",
  "Side Edge": "bg-[#13243d] border-[#60a5fa]/60 text-[#93c5fd]",
  Rematch: "bg-[#38141e] border-[#fb7185]/60 text-[#fda4af]",
  "Contested Pool": "bg-[#133322] border-[#34d399]/60 text-[#6ee7b7]",
  "Target Ban": "bg-[#3a1616] border-[#f87171]/60 text-[#fca5a5]",
};

export const STAT_NOTABLE_DELTA: Record<string, number> = {
  kda: 0.75,
  dpm: 75,
  csPerMin: 0.7,
  avgGoldDiff15: 350,
  kpPct: 7,
  visionPerMin: 0.25,
  damageSharePct: 4,
  gpm: 30,
  assistsPerGame: 2.0,
  dmgPerGold: 0.25,
  avgPostLaneGdPerMin: 35,
  objectiveDpm: 150,
  assistsPerMin: 0.08,
};

export const TEAM_PROFILE_MIN_DELTA = {
  assignedSide: 10,
  gd15: 400,
  firstBlood: 15,
  vision: 0.5,
  comeback: 15,
  conversion: 15,
} as const;

export function formatSoloRank(
  tier: string | null,
  rank: string | null,
  lp: number | null
): { label: string; className: string } {
  if (!tier) return { label: "Unranked", className: "text-[#8e9286]" };
  const t = tier.toUpperCase();
  const titleTier = t.charAt(0) + t.slice(1).toLowerCase();
  const color = RANK_COLOR_MAP[t] ?? "text-[#f0c020]";
  if (t === "MASTER" || t === "GRANDMASTER" || t === "CHALLENGER") {
    return {
      label: lp != null ? `${titleTier} ${lp} LP` : titleTier,
      className: color,
    };
  }
  return {
    label: rank ? `${titleTier} ${rank}` : titleTier,
    className: color,
  };
}

export function CreepScoreIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2.2L20.5 13.5L12 21.8L3.5 13.5L12 2.2ZM7.4 11.4L10.6 12.6L9.1 14.9L7.4 11.4ZM16.6 11.4L14.9 14.9L13.4 12.6L16.6 11.4ZM10.4 15.8L12 18.4L13.6 15.8H10.4Z"
      />
    </svg>
  );
}

export function renderStatIcons(
  statKey: string,
  sizeClass = "w-3.5 h-3.5"
): React.ReactNode {
  const cls = `${sizeClass} text-[#f0c020] shrink-0`;
  switch (statKey) {
    case "kda":
      return <Swords className={cls} />;
    case "dpm":
      return (
        <>
          <Flame className={cls} />
          <Clock className={cls} />
        </>
      );
    case "csPerMin":
      return (
        <>
          <CreepScoreIcon className={cls} />
          <Clock className={cls} />
        </>
      );
    case "avgGoldDiff15":
      return (
        <>
          <Coins className={cls} />
          <Diff className={cls} />
        </>
      );
    case "kpPct":
      return (
        <>
          <TeamGroupIcon className={cls} />
          <Sword className={cls} />
        </>
      );
    case "visionPerMin":
      return (
        <>
          <Eye className={cls} />
          <Clock className={cls} />
        </>
      );
    case "damageSharePct":
      return (
        <>
          <TeamGroupIcon className={cls} />
          <Flame className={cls} />
        </>
      );
    case "gpm":
      return (
        <>
          <Coins className={cls} />
          <Clock className={cls} />
        </>
      );
    case "assistsPerGame":
      return <Sparkles className={cls} />;
    case "dmgPerGold":
      return (
        <>
          <Flame className={cls} />
          <Coins className={cls} />
        </>
      );
    case "avgPostLaneGdPerMin":
      return (
        <>
          <Coins className={cls} />
          <Diff className={cls} />
        </>
      );
    case "objectiveDpm":
      return (
        <>
          <Flame className={cls} />
          <Target className={cls} />
        </>
      );
    case "turretDpm":
      return (
        <>
          <TowerIcon className={cls} />
          <Sword className={cls} />
        </>
      );
    case "ccPerMin":
      return (
        <>
          <Zap className={cls} />
          <Clock className={cls} />
        </>
      );
    case "mitigatedPerDeath":
      return <Shield className={cls} />;
    case "assistsPerMin":
      return (
        <>
          <Sparkles className={cls} />
          <Clock className={cls} />
        </>
      );
    default:
      return null;
  }
}

export function getRoleRankRgb(
  rank: number,
  total: number
): [number, number, number] {
  const t = total <= 1 ? 0 : Math.min(1, Math.max(0, (rank - 1) / (total - 1)));
  if (t <= 0.5) {
    const u = t / 0.5;
    return [
      Math.round(74 + (166 - 74) * u),
      Math.round(222 + (168 - 222) * u),
      Math.round(128 + (158 - 128) * u),
    ];
  }
  const u = (t - 0.5) / 0.5;
  return [
    Math.round(166 + (248 - 166) * u),
    Math.round(168 + (113 - 168) * u),
    Math.round(158 + (113 - 158) * u),
  ];
}

export function getMutedRoleStatColor(
  rank: number | null,
  total: number
): string | undefined {
  if (rank == null || total <= 0) return undefined;
  const [r, g, b] = getRoleRankRgb(rank, Math.max(total, 1));
  const mix = 0.45;
  const nr = Math.round(r * (1 - mix) + 176 * mix);
  const ng = Math.round(g * (1 - mix) + 178 * mix);
  const nb = Math.round(b * (1 - mix) + 168 * mix);
  return `rgb(${nr}, ${ng}, ${nb})`;
}
