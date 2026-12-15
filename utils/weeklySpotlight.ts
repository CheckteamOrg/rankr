import type { StatsWeekGroup } from "@/types/database";
import { isPlayoffLabel, parsePlayoffRoundKey } from "@/utils/playoffRounds";
import { LEAGUE_ROLES } from "@/utils/roles";
import {
  aggregatePlayerStats,
  computeRoleNormalizedRatings,
  filterPlayersByStage,
  isMatchPlayoff,
  type AggregatedPlayerStats,
  type RiotPlayerStatRow,
} from "@/utils/riotStatsAggregation";

export interface ScheduleRoundHint {
  division_id?: string | null;
  stage: string;
  round_number: number;
  round_label?: string | null;
  scheduled_at: string | null;
  best_of?: number | null;
}

export function resolveWeekGroupsForDivision(
  allGroups: StatsWeekGroup[] | null | undefined,
  divisionId?: string | null
): StatsWeekGroup[] {
  const valid = (allGroups ?? []).filter(
    (g) => g && g.label?.trim() && Array.isArray(g.rounds) && g.rounds.length > 0
  );
  if (valid.length === 0) return [];

  if (divisionId && divisionId !== "all") {
    const scoped = valid.filter((g) => g.divisionId === divisionId);
    if (scoped.length > 0) return scoped;
    return valid.filter((g) => !g.divisionId);
  }

  const unscoped = valid.filter((g) => !g.divisionId);
  const hasScoped = valid.some((g) => Boolean(g.divisionId));
  if (!hasScoped) return unscoped;

  const merged = new Map<string, StatsWeekGroup>();
  for (const g of valid) {
    const key = `${g.stage}::${g.label.trim().toLowerCase()}`;
    const existing = merged.get(key);
    if (existing) {
      const unionRounds = [...new Set([...existing.rounds, ...g.rounds])].sort(
        (a, b) => a - b
      );
      existing.rounds = unionRounds;
    } else {
      merged.set(key, {
        label: g.label.trim(),
        stage: g.stage,
        rounds: [...new Set(g.rounds)].sort((a, b) => a - b),
      });
    }
  }
  return [...merged.values()];
}

export interface WeeklySpotlightPlayer {
  playerKey: string;
  riotId: string;
  displayName: string;
  teamId: string | null;
  teamName: string;
  teamLogoUrl: string | null;
  divisionId: string | null;
  divisionName: string;
  role: string;
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  kda: number;
  kpPct: number;
  dpm: number;
  csPerMin: number;
  visionPerMin: number;
  avgGoldDiff15: number | null;
  leagueRating: number;
  topChampion: string | null;
  topChampions: { name: string; games: number; wins: number }[];
  highlightLine: string;
}

export interface WeeklySpotlightBucket {
  key: string;
  label: string;
  sublabel: string;
  stage: "regular" | "playoffs";
  roundNumbers: number[];
  top5: WeeklySpotlightPlayer[];
  allProByRole: WeeklySpotlightPlayer[];
}

function extractMatchRoundNumber(matchLabel?: string | null): number | null {
  const raw = (matchLabel ?? "").trim().replace(/_/g, " ");
  if (!raw) return null;
  // For playoff labels like "Semifinals Game 2", don't mistake "Game 2" for Round 2
  const m = isPlayoffLabel(raw)
    ? raw.match(/\b(?:round|week|wk|r|w)\s*(\d+)/i)
    : raw.match(/\b(?:round|week|wk|r|w|game|match)\s*(\d+)/i) ??
      raw.match(/^\s*(\d+)\s*$/);
  if (m) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

function formatRoundSpan(rounds: number[], stage: "regular" | "playoffs"): string {
  const sorted = [...new Set(rounds)].sort((a, b) => a - b);
  if (sorted.length === 0) return stage === "playoffs" ? "Playoffs" : "Regular Season";
  const prefix = stage === "playoffs" ? "Playoff Round" : "Round";
  if (sorted.length === 1) return `${prefix} ${sorted[0]}`;
  const isContiguous = sorted[sorted.length - 1] - sorted[0] === sorted.length - 1;
  if (isContiguous) {
    return `${prefix}s ${sorted[0]}–${sorted[sorted.length - 1]}`;
  }
  return `${prefix}s ${sorted.join(", ")}`;
}

/**
 * Derives week groups automatically from `season_matches` schedule dates.
 * Regular-season rounds within 4 days of a bucket's start date merge into a single Week
 * (e.g., Bo1 multi-round gamedays like SCDL 4.5 Rounds 1-3 -> Week 1, Rounds 4-7 -> Week 2).
 * Each playoff round forms its own bucket (grouping all games of a Bo5 series together).
 */
export function deriveWeekGroupsFromSchedule(
  scheduleMatches: ScheduleRoundHint[]
): StatsWeekGroup[] {
  if (!scheduleMatches || scheduleMatches.length === 0) return [];

  const regularDatesByRound = new Map<number, number>();
  const playoffRounds = new Set<number>();
  const playoffLabelsByRound = new Map<number, string>();

  for (const m of scheduleMatches) {
    const rn = Number(m.round_number);
    if (!Number.isFinite(rn) || rn <= 0) continue;
    if (m.stage === "playoffs") {
      playoffRounds.add(rn);
      const lbl = (m.round_label ?? "").trim();
      if (lbl && !playoffLabelsByRound.has(rn)) {
        playoffLabelsByRound.set(rn, lbl);
      }
      continue;
    }
    if (m.scheduled_at) {
      const ts = Date.parse(m.scheduled_at);
      if (Number.isFinite(ts)) {
        const prev = regularDatesByRound.get(rn);
        if (prev === undefined || ts < prev) {
          regularDatesByRound.set(rn, ts);
        }
      }
    } else if (!regularDatesByRound.has(rn)) {
      regularDatesByRound.set(rn, Number.NaN);
    }
  }

  const groups: StatsWeekGroup[] = [];

  const regEntries = [...regularDatesByRound.entries()].sort((a, b) => a[0] - b[0]);
  const FOUR_DAYS_MS = 4 * 24 * 60 * 60 * 1000;
  let currentGroup: { startTs: number; rounds: number[] } | null = null;
  let weekIdx = 0;

  for (const [rn, ts] of regEntries) {
    if (
      currentGroup &&
      Number.isFinite(currentGroup.startTs) &&
      Number.isFinite(ts) &&
      Math.abs(ts - currentGroup.startTs) <= FOUR_DAYS_MS
    ) {
      currentGroup.rounds.push(rn);
    } else {
      if (currentGroup) {
        weekIdx += 1;
        groups.push({
          label: `Week ${weekIdx}`,
          stage: "regular",
          rounds: currentGroup.rounds,
        });
      }
      currentGroup = { startTs: ts, rounds: [rn] };
    }
  }
  if (currentGroup) {
    weekIdx += 1;
    groups.push({
      label: `Week ${weekIdx}`,
      stage: "regular",
      rounds: currentGroup.rounds,
    });
  }

  const sortedPlayoffs = [...playoffRounds].sort((a, b) => a - b);
  for (const rn of sortedPlayoffs) {
    groups.push({
      label: playoffLabelsByRound.get(rn) || `Playoffs Round ${rn}`,
      stage: "playoffs",
      rounds: [rn],
    });
  }

  return groups;
}

function buildHighlightLine(p: AggregatedPlayerStats): string {
  const gamesWord = p.games === 1 ? "game" : "games";
  const record = `${p.wins}–${p.losses} (${p.games} ${gamesWord})`;
  const kdaStr = `${p.kda.toFixed(1)} KDA`;
  if (p.role.toLowerCase() === "support") {
    return `${record} • ${kdaStr} • ${Math.round(p.kpPct)}% KP`;
  }
  return `${record} • ${kdaStr} • ${Math.round(p.dpm)} DPM`;
}

function toSpotlightPlayer(p: AggregatedPlayerStats): WeeklySpotlightPlayer {
  return {
    playerKey: p.playerKey,
    riotId: p.riotId,
    displayName: p.displayName,
    teamId: p.teamId,
    teamName: p.teamName,
    teamLogoUrl: p.teamLogoUrl,
    divisionId: p.divisionId,
    divisionName: p.divisionName,
    role: p.role,
    games: p.games,
    wins: p.wins,
    losses: p.losses,
    winRate: p.winRate,
    kda: p.kda,
    kpPct: p.kpPct,
    dpm: p.dpm,
    csPerMin: p.csPerMin,
    visionPerMin: p.visionPerMin,
    avgGoldDiff15: p.avgGoldDiff15,
    leagueRating: p.leagueRating,
    topChampion: p.topChampions[0]?.name ?? null,
    topChampions: p.topChampions.slice(0, 3),
    highlightLine: buildHighlightLine(p),
  };
}

export function computeWeeklySpotlightsByDiv(
  allPlayers: AggregatedPlayerStats[],
  divisions: { id: string }[],
  opts?: {
    manualWeekGroups?: StatsWeekGroup[] | null;
    scheduleMatches?: ScheduleRoundHint[] | null;
  }
): Record<string, WeeklySpotlightBucket[]> {
  const scopes = ["all", ...divisions.map((d) => d.id)];
  const result: Record<string, WeeklySpotlightBucket[]> = {};

  for (const scope of scopes) {
    const scopedPlayers =
      scope === "all"
        ? allPlayers
        : allPlayers.filter((p) => p.divisionId === scope);
    const scopedRegular = filterPlayersByStage(scopedPlayers, "regular");
    const weeklyAnchorPool = scopedRegular.some((p) => p.games > 0)
      ? scopedRegular
      : scopedPlayers;

    const manualForScope = resolveWeekGroupsForDivision(
      opts?.manualWeekGroups,
      scope
    );
    const scopedSchedule =
      scope === "all"
        ? opts?.scheduleMatches ?? []
        : (opts?.scheduleMatches ?? []).filter(
            (m) => !m.division_id || m.division_id === scope
          );
    let effectiveGroups: StatsWeekGroup[] =
      manualForScope.length > 0
        ? manualForScope
        : deriveWeekGroupsFromSchedule(scopedSchedule);

    if (effectiveGroups.length === 0) {
      const regRounds = new Set<number>();
      const poRounds = new Set<number>();
      for (const p of scopedPlayers) {
        for (const m of p.matches) {
          const rn = extractMatchRoundNumber(m.matchLabel);
          if (!rn) continue;
          if (isMatchPlayoff(m)) poRounds.add(rn);
          else regRounds.add(rn);
        }
      }
      effectiveGroups = [
        ...[...regRounds]
          .sort((a, b) => a - b)
          .map((rn) => ({
            label: `Week ${rn}`,
            stage: "regular" as const,
            rounds: [rn],
          })),
        ...[...poRounds]
          .sort((a, b) => a - b)
          .map((rn) => ({
            label: `Playoffs Round ${rn}`,
            stage: "playoffs" as const,
            rounds: [rn],
          })),
      ];
    }

    const buckets: WeeklySpotlightBucket[] = [];

    for (let idx = 0; idx < effectiveGroups.length; idx++) {
      const grp = effectiveGroups[idx];
      const roundSet = new Set(grp.rounds.map((r) => Number(r)));
      const wantPlayoffs = grp.stage === "playoffs";

      const weekAggPlayers: AggregatedPlayerStats[] = [];
      for (const p of scopedPlayers) {
        const matched = p.matches.filter((m) => {
          const isPo = isMatchPlayoff(m);
          if (isPo !== wantPlayoffs) return false;
          if (wantPlayoffs) {
            const matchPoKey = parsePlayoffRoundKey(m.matchLabel);
            const grpPoKey = parsePlayoffRoundKey(grp.label);
            if (matchPoKey && grpPoKey) return matchPoKey === grpPoKey;
          }
          const rn = extractMatchRoundNumber(m.matchLabel);
          if (rn !== null) return roundSet.has(rn);
          // If playoff match has no numeric round in label and this is the only playoff group, include it
          return wantPlayoffs && effectiveGroups.filter((g) => g.stage === "playoffs").length === 1;
        });

        if (matched.length === 0) continue;

        const syntheticRow: RiotPlayerStatRow = {
          player_key: p.playerKey,
          riot_id: p.riotId,
          puuid: null,
          season_id: null,
          division_id: p.divisionId,
          team_id: p.teamId,
          role: p.role,
          solo_tier: p.soloTier,
          solo_rank: p.soloRank,
          solo_lp: p.soloLp,
          solo_wins: null,
          solo_losses: null,
          matches: matched,
          mastery_top4: p.masteryTop4,
          deep_synced_at: p.deepSyncedAt,
          sync_error: p.syncError,
          synced_at: p.syncedAt ?? "",
        };

        weekAggPlayers.push(
          aggregatePlayerStats(syntheticRow, {
            playerKey: p.playerKey,
            riotId: p.riotId,
            teamId: p.teamId,
            teamName: p.teamName,
            teamLogoUrl: p.teamLogoUrl,
            divisionId: p.divisionId,
            divisionName: p.divisionName,
            role: p.role,
            altAccounts: p.altAccounts,
            isSub: p.isSub,
          })
        );
      }

      if (weekAggPlayers.length === 0) continue;

      const rated = computeRoleNormalizedRatings(weekAggPlayers, {
        anchorPool: weeklyAnchorPool,
        anchorMeanWeight: 0.6,
        anchorSdWeight: 0.6,
        isEliminationOrShortBucket: true,
      });

      const allProByRole: WeeklySpotlightPlayer[] = [];
      for (const roleDef of LEAGUE_ROLES) {
        const candidates = rated
          .filter((p) => p.role.toLowerCase() === roleDef.key && p.games > 0)
          .sort(
            (a, b) =>
              b.leagueRating - a.leagueRating ||
              b.winRate - a.winRate ||
              b.kda - a.kda ||
              b.kpPct - a.kpPct
          );
        if (candidates[0]) {
          allProByRole.push(toSpotlightPlayer(candidates[0]));
        }
      }

      const top5 = [...rated]
        .filter((p) => p.games > 0)
        .sort(
          (a, b) =>
            b.leagueRating - a.leagueRating ||
            b.winRate - a.winRate ||
            b.kda - a.kda ||
            b.kpPct - a.kpPct
        )
        .slice(0, 5)
        .map(toSpotlightPlayer);

      buckets.push({
        key: `${grp.stage}-${idx}-${grp.rounds.join("-")}`,
        label: grp.label.trim(),
        sublabel: formatRoundSpan(grp.rounds, grp.stage),
        stage: grp.stage,
        roundNumbers: [...new Set(grp.rounds)].sort((a, b) => a - b),
        top5,
        allProByRole,
      });
    }

    // Newest week first so latest week is selected by default
    result[scope] = buckets.reverse();
  }

  return result;
}
