import type {
  CrystalBallAnswerType,
  CrystalBallCategory,
  CrystalBallMetricKey,
  CrystalBallPick,
  CrystalBallPointsConfig,
  CrystalBallQuestion,
} from "@/types/database";
import type { PlayoffSeriesMatchup } from "@/utils/leagueStatsTypes";
import type { AggregatedPlayerStats } from "@/utils/riotStatsAggregation";
import type { FinalStandingEntry } from "@/utils/receiptsEngine";

export type CrystalBallRoleFilter =
  | "Top"
  | "Jungle"
  | "Mid"
  | "Bot"
  | "Support";

export interface CrystalBallMetricOption {
  key: CrystalBallMetricKey;
  label: string;
  group: "Standings" | "Team" | "Player Stats" | "Champions";
  answerType: CrystalBallAnswerType;
  supportsRole?: boolean;
}

export const CRYSTAL_BALL_METRIC_OPTIONS: CrystalBallMetricOption[] = [
  // Standings
  { key: "final_rank_1", label: "Finishes 1st (Reg Season)", group: "Standings", answerType: "standings_rank" },
  { key: "final_rank_2", label: "Finishes 2nd (Reg Season)", group: "Standings", answerType: "standings_rank" },
  { key: "final_rank_3", label: "Finishes 3rd (Reg Season)", group: "Standings", answerType: "standings_rank" },
  { key: "final_rank_4", label: "Finishes 4th (Reg Season)", group: "Standings", answerType: "standings_rank" },
  { key: "final_rank_5", label: "Finishes 5th (Reg Season)", group: "Standings", answerType: "standings_rank" },
  { key: "final_rank_6", label: "Finishes 6th (Reg Season)", group: "Standings", answerType: "standings_rank" },
  { key: "final_rank_7", label: "Finishes 7th (Reg Season)", group: "Standings", answerType: "standings_rank" },
  { key: "final_rank_8", label: "Finishes 8th (Reg Season)", group: "Standings", answerType: "standings_rank" },
  // Team
  { key: "champion", label: "Division Champion (Playoffs)", group: "Team", answerType: "team" },
  { key: "team_fastest_avg_game", label: "Fastest Avg Game Time", group: "Team", answerType: "team" },
  { key: "team_longest_avg_game", label: "Longest Avg Game Time", group: "Team", answerType: "team" },
  { key: "team_most_kills_pg", label: "Most Kills / Game (Team)", group: "Team", answerType: "team" },
  { key: "team_fewest_deaths_pg", label: "Fewest Deaths / Game (Cleanest Team)", group: "Team", answerType: "team" },
  { key: "team_highest_fb_pct", label: "Highest First Blood % (Team)", group: "Team", answerType: "team" },
  { key: "team_most_unique_champs", label: "Deepest Champion Pool (Team)", group: "Team", answerType: "team" },
  { key: "team_highest_dpm", label: "Highest DPM (Team)", group: "Team", answerType: "team" },
  { key: "team_highest_kda", label: "Highest KDA (Team)", group: "Team", answerType: "team" },
  { key: "team_highest_avg_rating", label: "Highest Avg Rankr Rating (Team)", group: "Team", answerType: "team" },
  // Player Stats
  { key: "highest_rankr_rating", label: "Highest Rankr Rating (Reg Season)", group: "Player Stats", answerType: "player", supportsRole: true },
  { key: "highest_kda", label: "Highest KDA", group: "Player Stats", answerType: "player", supportsRole: true },
  { key: "highest_dpm", label: "Highest DPM", group: "Player Stats", answerType: "player", supportsRole: true },
  { key: "highest_cspm", label: "Highest CS / Min", group: "Player Stats", answerType: "player", supportsRole: true },
  { key: "highest_vspm", label: "Highest Vision Score / Min", group: "Player Stats", answerType: "player", supportsRole: true },
  { key: "highest_gpm", label: "Highest Gold / Min", group: "Player Stats", answerType: "player", supportsRole: true },
  { key: "highest_kp_pct", label: "Highest Kill Participation %", group: "Player Stats", answerType: "player", supportsRole: true },
  { key: "highest_turret_dpm", label: "Highest Turret Damage / Min", group: "Player Stats", answerType: "player", supportsRole: true },
  { key: "highest_objective_dpm", label: "Highest Objective Damage / Min", group: "Player Stats", answerType: "player", supportsRole: true },
  { key: "highest_cc_pm", label: "Highest CC Score / Min", group: "Player Stats", answerType: "player", supportsRole: true },
  { key: "highest_gd15", label: "Highest Gold Diff @ 15", group: "Player Stats", answerType: "player", supportsRole: true },
  { key: "most_solo_kills_pg", label: "Most Solo Kills / Game", group: "Player Stats", answerType: "player", supportsRole: true },
  { key: "most_kills_pg", label: "Most Kills / Game", group: "Player Stats", answerType: "player", supportsRole: true },
  { key: "most_assists_pg", label: "Most Assists / Game", group: "Player Stats", answerType: "player", supportsRole: true },
  { key: "most_unique_champs", label: "Most Unique Champions", group: "Player Stats", answerType: "player", supportsRole: true },
  { key: "highest_fb_pct", label: "Highest First Blood %", group: "Player Stats", answerType: "player", supportsRole: true },
  { key: "gets_pentakill", label: "Gets a Pentakill", group: "Player Stats", answerType: "player", supportsRole: true },
  // Champions
  { key: "most_picked_champ", label: "Most Picked Champion", group: "Champions", answerType: "champion" },
  { key: "most_banned_champ", label: "Most Banned Champion", group: "Champions", answerType: "champion" },
  { key: "highest_presence_champ", label: "Highest Presence % (Pick + Ban)", group: "Champions", answerType: "champion" },
  { key: "highest_wr_champ", label: "Highest Win Rate Champ (5+ games)", group: "Champions", answerType: "champion" },
];

export function formatCrystalBallMetricLabel(
  metric: CrystalBallMetricKey | null | undefined,
  roleFilter?: CrystalBallRoleFilter | null
): string {
  if (!metric) return "Staff entry";
  const opt = CRYSTAL_BALL_METRIC_OPTIONS.find((o) => o.key === metric);
  const base = opt ? opt.label : metric;
  if (roleFilter && opt?.supportsRole) {
    return `${base} • ${roleFilter}`;
  }
  return base;
}

export interface CrystalBallQuestionTemplate {
  category: CrystalBallCategory;
  prompt: string;
  answer_type: CrystalBallAnswerType;
  stat_metric: CrystalBallMetricKey | null;
  role_filter: CrystalBallRoleFilter | null;
  points_config: CrystalBallPointsConfig;
}

export type CrystalBallPresetKey =
  | "rankr_preset"
  | "rankr_no_stats"
  | "scdl_standard"
  | "lol_esports_meta";

export function buildCrystalBallPreset(
  preset: CrystalBallPresetKey,
  teamCount = 8
): CrystalBallQuestionTemplate[] {
  const clampedTeams = Math.max(4, Math.min(8, teamCount));
  const ordinals = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];

  // Include top half by default (1st–4th for 8 teams) to avoid noisy bottom-half guesses;
  // operators can still add final_rank_5..8 manually via Auto Grade.
  const topHalfCount = Math.max(2, Math.min(4, Math.ceil(clampedTeams / 2)));
  const standingsTemplates: CrystalBallQuestionTemplate[] = [];
  for (let i = 0; i < topHalfCount; i++) {
    standingsTemplates.push({
      category: "standings",
      prompt: `Finishes ${ordinals[i]} (Reg Season)`,
      answer_type: "standings_rank",
      stat_metric: `final_rank_${i + 1}` as CrystalBallMetricKey,
      role_filter: null,
      points_config: { exact: i === 0 ? 2 : 1 },
    });
  }

  if (preset === "rankr_no_stats") {
    return [
      ...standingsTemplates,
      {
        category: "standings",
        prompt: "Division Champion",
        answer_type: "team",
        stat_metric: "champion",
        role_filter: null,
        points_config: { exact: 4 },
      },
      {
        category: "award",
        prompt: "Season MVP",
        answer_type: "player",
        stat_metric: null,
        role_filter: null,
        points_config: { exact: 3 },
      },
      {
        category: "award",
        prompt: "Best Top",
        answer_type: "player",
        stat_metric: null,
        role_filter: "Top",
        points_config: { exact: 2 },
      },
      {
        category: "award",
        prompt: "Best Jungle",
        answer_type: "player",
        stat_metric: null,
        role_filter: "Jungle",
        points_config: { exact: 2 },
      },
      {
        category: "award",
        prompt: "Best Mid",
        answer_type: "player",
        stat_metric: null,
        role_filter: "Mid",
        points_config: { exact: 2 },
      },
      {
        category: "award",
        prompt: "Best Bot",
        answer_type: "player",
        stat_metric: null,
        role_filter: "Bot",
        points_config: { exact: 2 },
      },
      {
        category: "award",
        prompt: "Best Support",
        answer_type: "player",
        stat_metric: null,
        role_filter: "Support",
        points_config: { exact: 2 },
      },
    ];
  }

  const scdlCore: CrystalBallQuestionTemplate[] = [
    ...standingsTemplates,
    {
      category: "standings",
      prompt: "Division Champion",
      answer_type: "team",
      stat_metric: "champion",
      role_filter: null,
      points_config: { exact: 4 },
    },
    {
      category: "team",
      prompt: "Fastest Avg Game Time",
      answer_type: "team",
      stat_metric: "team_fastest_avg_game",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "team",
      prompt: "Longest Avg Game Time",
      answer_type: "team",
      stat_metric: "team_longest_avg_game",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "team",
      prompt: "Most Kills per Game (Team)",
      answer_type: "team",
      stat_metric: "team_most_kills_pg",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "team",
      prompt: "Cleanest Team (Fewest Deaths/G)",
      answer_type: "team",
      stat_metric: "team_fewest_deaths_pg",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "team",
      prompt: "Deepest Champion Pool (Team)",
      answer_type: "team",
      stat_metric: "team_most_unique_champs",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "award",
      prompt: "Season MVP (Reg Season)",
      answer_type: "player",
      stat_metric: "highest_rankr_rating",
      role_filter: null,
      points_config: { exact: 3 },
    },
    {
      category: "award",
      prompt: "Best Top (Reg Season)",
      answer_type: "player",
      stat_metric: "highest_rankr_rating",
      role_filter: "Top",
      points_config: { exact: 2 },
    },
    {
      category: "award",
      prompt: "Best Jungle (Reg Season)",
      answer_type: "player",
      stat_metric: "highest_rankr_rating",
      role_filter: "Jungle",
      points_config: { exact: 2 },
    },
    {
      category: "award",
      prompt: "Best Mid (Reg Season)",
      answer_type: "player",
      stat_metric: "highest_rankr_rating",
      role_filter: "Mid",
      points_config: { exact: 2 },
    },
    {
      category: "award",
      prompt: "Best Bot (Reg Season)",
      answer_type: "player",
      stat_metric: "highest_rankr_rating",
      role_filter: "Bot",
      points_config: { exact: 2 },
    },
    {
      category: "award",
      prompt: "Best Support (Reg Season)",
      answer_type: "player",
      stat_metric: "highest_rankr_rating",
      role_filter: "Support",
      points_config: { exact: 2 },
    },
    {
      category: "player_stat",
      prompt: "Most Solo Kills per Game",
      answer_type: "player",
      stat_metric: "most_solo_kills_pg",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "player_stat",
      prompt: "Highest Damage per Minute",
      answer_type: "player",
      stat_metric: "highest_dpm",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "player_stat",
      prompt: "Highest CS per Minute",
      answer_type: "player",
      stat_metric: "highest_cspm",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "player_stat",
      prompt: "Highest Vision Score per Minute",
      answer_type: "player",
      stat_metric: "highest_vspm",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "player_stat",
      prompt: "Most Assists per Game",
      answer_type: "player",
      stat_metric: "most_assists_pg",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "player_stat",
      prompt: "Most Unique Champions",
      answer_type: "player",
      stat_metric: "most_unique_champs",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "player_stat",
      prompt: "Highest First Blood Participation",
      answer_type: "player",
      stat_metric: "highest_fb_pct",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "player_stat",
      prompt: "Highest Turret Damage per Minute",
      answer_type: "player",
      stat_metric: "highest_turret_dpm",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "player_stat",
      prompt: "Highest Objective Damage per Minute",
      answer_type: "player",
      stat_metric: "highest_objective_dpm",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "player_stat",
      prompt: "Gets a Pentakill",
      answer_type: "player",
      stat_metric: "gets_pentakill",
      role_filter: null,
      points_config: { anyMatch: 2 },
    },
  ];

  // Combined Rankr Preset (matches LoL Esports Meta superset)
  if (preset === "scdl_standard") {
    return scdlCore;
  }

  return [
    ...scdlCore,
    {
      category: "champion_meta",
      prompt: "Most Picked Champion",
      answer_type: "champion",
      stat_metric: "most_picked_champ",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "champion_meta",
      prompt: "Most Banned Champion",
      answer_type: "champion",
      stat_metric: "most_banned_champ",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "champion_meta",
      prompt: "Highest Presence % (Pick + Ban)",
      answer_type: "champion",
      stat_metric: "highest_presence_champ",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
    {
      category: "champion_meta",
      prompt: "Highest Win Rate Champion (Min 5 Games)",
      answer_type: "champion",
      stat_metric: "highest_wr_champ",
      role_filter: null,
      points_config: { podium: [3, 2, 1] },
    },
  ];
}

export interface CrystalBallAnswerTier {
  rank: 1 | 2 | 3;
  values: string[];
  labels: string[];
  metricDisplay?: string;
}

export interface ResolvedCrystalBallAnswer {
  questionId: string;
  source: "manual_override" | "live_stats" | "pending";
  tiers: CrystalBallAnswerTier[];
  /** Flat winner set (used for exact or anyMatch scoring) */
  winners: string[];
  displaySummary: string;
}

export interface CrystalBallQuestionSummary {
  questionId: string;
  answer: ResolvedCrystalBallAnswer;
  totalPicks: number;
  communityPickValue: string | null;
  communityPickLabel: string | null;
  communityPickPct: number;
  correctCount: number;
  correctUsers: Array<{ userId: string; points: number }>;
}

export interface UserCrystalBallScore {
  userId: string;
  points: number;
  projectedPoints: number;
  correctCount: number;
  totalPicked: number;
}

export interface ChampionMetaStatInput {
  champion: string;
  picks: number;
  bans: number;
  wins: number;
}

function normVal(v: string): string {
  return v.trim().toLowerCase();
}

/** Builds top-3 podium tiers from numeric scores while cleanly grouping ties at each rank. */
export function rankTopThreeTiers(
  entries: Array<{ value: string; label: string; score: number; display?: string }>
): CrystalBallAnswerTier[] {
  const valid = entries
    .filter((e) => Number.isFinite(e.score))
    .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
  if (valid.length === 0) return [];

  const tiers: CrystalBallAnswerTier[] = [];
  let cursor = 0;
  let currentRank = 1;

  while (cursor < valid.length && currentRank <= 3) {
    const topScore = valid[cursor].score;
    const tied: typeof valid = [];
    while (
      cursor < valid.length &&
      Math.abs(valid[cursor].score - topScore) < 1e-6
    ) {
      tied.push(valid[cursor]);
      cursor += 1;
    }
    tiers.push({
      rank: currentRank as 1 | 2 | 3,
      values: tied.map((t) => t.value),
      labels: tied.map((t) => t.label),
      metricDisplay: tied[0]?.display,
    });
    currentRank += tied.length;
  }

  return tiers;
}

/** Resolves live answers (with manual_answer override precedence) for all Crystal Ball questions. */
export function resolveCrystalBallAnswers(params: {
  questions: CrystalBallQuestion[];
  players: AggregatedPlayerStats[];
  regularSeasonPlayers?: AggregatedPlayerStats[];
  standings: FinalStandingEntry[];
  playoffSeries: PlayoffSeriesMatchup[];
  championMeta?: ChampionMetaStatInput[];
  pentakillPlayerKeys?: string[];
  labelLookup?: Map<string, string>;
  minGamesForRateStats?: number;
}): Record<string, ResolvedCrystalBallAnswer> {
  const {
    questions,
    players,
    regularSeasonPlayers,
    standings,
    playoffSeries,
    championMeta = [],
    pentakillPlayerKeys = [],
    labelLookup = new Map<string, string>(),
    minGamesForRateStats = 2,
  } = params;

  const out: Record<string, ResolvedCrystalBallAnswer> = {};
  const qualifiedPlayers = players.filter(
    (p) => !p.isSub && p.games >= minGamesForRateStats
  );
  const allActivePlayers = players.filter((p) => !p.isSub && p.games > 0);
  const anyPlayersWithGames = players.filter((p) => p.games > 0);
  const playerPool =
    qualifiedPlayers.length > 0
      ? qualifiedPlayers
      : allActivePlayers.length > 0
      ? allActivePlayers
      : anyPlayersWithGames;

  const regBase =
    regularSeasonPlayers && regularSeasonPlayers.length > 0
      ? regularSeasonPlayers
      : players;
  const regQualified = regBase.filter(
    (p) => !p.isSub && p.games >= minGamesForRateStats
  );
  const regActive = regBase.filter((p) => !p.isSub && p.games > 0);
  const regularPlayerPool =
    regQualified.length > 0
      ? regQualified
      : regActive.length > 0
      ? regActive
      : playerPool;

  // Aggregate team-level stats from active player pool
  const teamStatsMap = new Map<
    string,
    {
      teamId: string;
      teamName: string;
      weightedGames: number;
      weightedDuration: number;
      totalKills: number;
      totalDeaths: number;
      totalAssists: number;
      totalDpmWeighted: number;
      fbWeightedSum: number;
      fbWeightedGames: number;
      ratingWeightedSum: number;
      ratingWeightedGames: number;
      uniqueChamps: Set<string>;
    }
  >();
  for (const p of playerPool) {
    if (!p.teamId || p.games <= 0) continue;
    const cur = teamStatsMap.get(p.teamId) ?? {
      teamId: p.teamId,
      teamName: p.teamName || labelLookup.get(p.teamId) || p.teamId,
      weightedGames: 0,
      weightedDuration: 0,
      totalKills: 0,
      totalDeaths: 0,
      totalAssists: 0,
      totalDpmWeighted: 0,
      fbWeightedSum: 0,
      fbWeightedGames: 0,
      ratingWeightedSum: 0,
      ratingWeightedGames: 0,
      uniqueChamps: new Set<string>(),
    };
    cur.weightedGames += p.games;
    if (p.avgGameMinutes > 0) {
      cur.weightedDuration += p.avgGameMinutes * p.games;
    }
    cur.totalKills += p.killsPerGame * p.games;
    cur.totalDeaths += p.deathsPerGame * p.games;
    cur.totalAssists += p.assistsPerGame * p.games;
    cur.totalDpmWeighted += p.dpm * p.games;
    if (p.firstBloodPct != null) {
      cur.fbWeightedSum += p.firstBloodPct * p.games;
      cur.fbWeightedGames += p.games;
    }
    if (p.leagueRating > 0) {
      cur.ratingWeightedSum += p.leagueRating * p.games;
      cur.ratingWeightedGames += p.games;
    }
    for (const c of p.topChampions) {
      cur.uniqueChamps.add(c.name.toLowerCase());
    }
    teamStatsMap.set(p.teamId, cur);
  }
  const teamStatsList = Array.from(teamStatsMap.values());

  const grandFinals = [...playoffSeries]
    .filter((s) => s.winnerTeamName)
    .sort((a, b) => b.roundOrder - a.roundOrder)[0];

  for (const q of questions) {
    // 1. Operator manual override always takes precedence
    if (q.manual_answer) {
      const ma = q.manual_answer;
      if (Array.isArray(ma.podium) && ma.podium.some((t) => t.length > 0)) {
        const tiers: CrystalBallAnswerTier[] = [];
        ([0, 1, 2] as const).forEach((idx) => {
          const vals = (ma.podium?.[idx] ?? []).filter(Boolean);
          if (vals.length > 0) {
            tiers.push({
              rank: (idx + 1) as 1 | 2 | 3,
              values: vals,
              labels: vals.map((v) => labelLookup.get(v) ?? v),
            });
          }
        });
        out[q.id] = {
          questionId: q.id,
          source: "manual_override",
          tiers,
          winners: tiers[0]?.values ?? [],
          displaySummary:
            ma.displayLabel ??
            tiers
              .map((t) => `${t.rank}: ${t.labels.join(" / ")}`)
              .join(" · "),
        };
        continue;
      }
      if (Array.isArray(ma.winners) && ma.winners.length > 0) {
        const labels = ma.winners.map((v) => labelLookup.get(v) ?? v);
        out[q.id] = {
          questionId: q.id,
          source: "manual_override",
          tiers: [{ rank: 1, values: ma.winners, labels }],
          winners: ma.winners,
          displaySummary: ma.displayLabel ?? labels.join(" / "),
        };
        continue;
      }
    }

    // 2. Live auto-computed metric
    const metric = q.stat_metric;
    if (!metric) {
      out[q.id] = {
        questionId: q.id,
        source: "pending",
        tiers: [],
        winners: [],
        displaySummary: "TBD",
      };
      continue;
    }

    if (metric.startsWith("final_rank_")) {
      const rankNum = Number(metric.replace("final_rank_", ""));
      const entry = standings.find((s) => s.finalRank === rankNum);
      if (entry) {
        out[q.id] = {
          questionId: q.id,
          source: "live_stats",
          tiers: [{ rank: 1, values: [entry.teamId], labels: [entry.teamName] }],
          winners: [entry.teamId],
          displaySummary: entry.teamName,
        };
      } else {
        out[q.id] = {
          questionId: q.id,
          source: "pending",
          tiers: [],
          winners: [],
          displaySummary: "TBD",
        };
      }
      continue;
    }

    if (metric === "champion") {
      if (grandFinals?.winnerTeamName) {
        const winId =
          grandFinals.winnerTeamName === grandFinals.teamAName
            ? grandFinals.teamAId
            : grandFinals.teamBId;
        const val = winId ?? grandFinals.winnerTeamName;
        out[q.id] = {
          questionId: q.id,
          source: "live_stats",
          tiers: [
            { rank: 1, values: [val], labels: [grandFinals.winnerTeamName] },
          ],
          winners: [val],
          displaySummary: grandFinals.winnerTeamName,
        };
      } else {
        out[q.id] = {
          questionId: q.id,
          source: "pending",
          tiers: [],
          winners: [],
          displaySummary: "TBD",
        };
      }
      continue;
    }

    if (metric === "gets_pentakill") {
      if (pentakillPlayerKeys.length > 0) {
        const unique = Array.from(new Set(pentakillPlayerKeys));
        const labels = unique.map((k) => labelLookup.get(k) ?? k);
        out[q.id] = {
          questionId: q.id,
          source: "live_stats",
          tiers: [{ rank: 1, values: unique, labels }],
          winners: unique,
          displaySummary: labels.join(", "),
        };
      } else {
        out[q.id] = {
          questionId: q.id,
          source: "live_stats",
          tiers: [],
          winners: [],
          displaySummary: "None yet",
        };
      }
      continue;
    }

    const matchesRole = (p: AggregatedPlayerStats) => {
      if (!q.role_filter) return true;
      const target = q.role_filter.toLowerCase();
      const playerRole = (p.role ?? "").trim().toLowerCase();
      if (target === "bot") {
        return playerRole === "bot" || playerRole === "adc" || playerRole === "bottom";
      }
      if (target === "jungle") {
        return playerRole === "jungle" || playerRole === "jg" || playerRole === "jng";
      }
      if (target === "support") {
        return playerRole === "support" || playerRole === "sup" || playerRole === "supp";
      }
      return playerRole === target;
    };
    const scopedPlayerPool = q.role_filter
      ? playerPool.filter(matchesRole)
      : playerPool;
    const scopedRegularPool = q.role_filter
      ? regularPlayerPool.filter(matchesRole)
      : regularPlayerPool;

    let tiers: CrystalBallAnswerTier[] = [];
    if (metric === "team_fastest_avg_game") {
      tiers = rankTopThreeTiers(
        teamStatsList
          .filter((t) => t.weightedDuration > 0 && t.weightedGames > 0)
          .map((t) => {
            const avgMin = t.weightedDuration / t.weightedGames;
            return {
              value: t.teamId,
              label: t.teamName,
              // Lower game time is better, so negate for descending sort
              score: -avgMin,
              display: `${avgMin.toFixed(1)}m`,
            };
          })
      );
    } else if (metric === "team_longest_avg_game") {
      tiers = rankTopThreeTiers(
        teamStatsList
          .filter((t) => t.weightedDuration > 0 && t.weightedGames > 0)
          .map((t) => {
            const avgMin = t.weightedDuration / t.weightedGames;
            return {
              value: t.teamId,
              label: t.teamName,
              score: avgMin,
              display: `${avgMin.toFixed(1)}m`,
            };
          })
      );
    } else if (metric === "team_most_kills_pg") {
      tiers = rankTopThreeTiers(
        teamStatsList
          .filter((t) => t.weightedGames > 0)
          .map((t) => {
            // Multiply by 5 players per team-game
            const teamKillsPg = (t.totalKills / t.weightedGames) * 5;
            return {
              value: t.teamId,
              label: t.teamName,
              score: teamKillsPg,
              display: `${teamKillsPg.toFixed(1)}/g`,
            };
          })
      );
    } else if (metric === "team_fewest_deaths_pg") {
      tiers = rankTopThreeTiers(
        teamStatsList
          .filter((t) => t.weightedGames > 0)
          .map((t) => {
            const teamDeathsPg = (t.totalDeaths / t.weightedGames) * 5;
            return {
              value: t.teamId,
              label: t.teamName,
              // Fewer deaths is better
              score: -teamDeathsPg,
              display: `${teamDeathsPg.toFixed(1)}/g`,
            };
          })
      );
    } else if (metric === "team_highest_fb_pct") {
      tiers = rankTopThreeTiers(
        teamStatsList
          .filter((t) => t.fbWeightedGames > 0)
          .map((t) => {
            const fbPct = t.fbWeightedSum / t.fbWeightedGames;
            return {
              value: t.teamId,
              label: t.teamName,
              score: fbPct,
              display: `${Math.round(fbPct)}%`,
            };
          })
      );
    } else if (metric === "team_most_unique_champs") {
      tiers = rankTopThreeTiers(
        teamStatsList
          .filter((t) => t.uniqueChamps.size > 0)
          .map((t) => ({
            value: t.teamId,
            label: t.teamName,
            score: t.uniqueChamps.size,
            display: `${t.uniqueChamps.size} champs`,
          }))
      );
    } else if (metric === "team_highest_dpm") {
      tiers = rankTopThreeTiers(
        teamStatsList
          .filter((t) => t.weightedGames > 0)
          .map((t) => {
            const dpm = t.totalDpmWeighted / t.weightedGames;
            return {
              value: t.teamId,
              label: t.teamName,
              score: dpm,
              display: `${Math.round(dpm)} DPM`,
            };
          })
      );
    } else if (metric === "team_highest_kda") {
      tiers = rankTopThreeTiers(
        teamStatsList
          .filter((t) => t.weightedGames > 0)
          .map((t) => {
            const kda =
              t.totalDeaths > 0
                ? (t.totalKills + t.totalAssists) / t.totalDeaths
                : t.totalKills + t.totalAssists;
            return {
              value: t.teamId,
              label: t.teamName,
              score: kda,
              display: `${kda.toFixed(2)} KDA`,
            };
          })
      );
    } else if (metric === "team_highest_avg_rating") {
      tiers = rankTopThreeTiers(
        teamStatsList
          .filter((t) => t.ratingWeightedGames > 0)
          .map((t) => {
            const avgRating = t.ratingWeightedSum / t.ratingWeightedGames;
            return {
              value: t.teamId,
              label: t.teamName,
              score: avgRating,
              display: `${avgRating.toFixed(1)} rating`,
            };
          })
      );
    } else if (metric === "highest_rankr_rating") {
      tiers = rankTopThreeTiers(
        scopedRegularPool
          .filter((p) => p.leagueRating > 0)
          .map((p) => ({
            value: p.playerKey,
            label: p.displayName,
            score: p.leagueRating,
            display: `${p.leagueRating.toFixed(1)} rating`,
          }))
      );
    } else if (metric === "highest_kda") {
      tiers = rankTopThreeTiers(
        scopedPlayerPool.map((p) => ({
          value: p.playerKey,
          label: p.displayName,
          score: p.kda,
          display: `${p.kda.toFixed(2)} KDA`,
        }))
      );
    } else if (metric === "highest_cspm") {
      tiers = rankTopThreeTiers(
        scopedPlayerPool.map((p) => ({
          value: p.playerKey,
          label: p.displayName,
          score: p.csPerMin,
          display: `${p.csPerMin.toFixed(1)} CS/m`,
        }))
      );
    } else if (metric === "highest_vspm") {
      tiers = rankTopThreeTiers(
        scopedPlayerPool.map((p) => ({
          value: p.playerKey,
          label: p.displayName,
          score: p.visionPerMin,
          display: `${p.visionPerMin.toFixed(2)} VS/m`,
        }))
      );
    } else if (metric === "highest_gpm") {
      tiers = rankTopThreeTiers(
        scopedPlayerPool.map((p) => ({
          value: p.playerKey,
          label: p.displayName,
          score: p.gpm,
          display: `${Math.round(p.gpm)} GPM`,
        }))
      );
    } else if (metric === "highest_kp_pct") {
      tiers = rankTopThreeTiers(
        scopedPlayerPool.map((p) => ({
          value: p.playerKey,
          label: p.displayName,
          score: p.kpPct,
          display: `${Math.round(p.kpPct)}% KP`,
        }))
      );
    } else if (metric === "highest_turret_dpm") {
      tiers = rankTopThreeTiers(
        scopedPlayerPool
          .filter((p) => p.turretDpm > 0)
          .map((p) => ({
            value: p.playerKey,
            label: p.displayName,
            score: p.turretDpm,
            display: `${Math.round(p.turretDpm)}/m`,
          }))
      );
    } else if (metric === "highest_objective_dpm") {
      tiers = rankTopThreeTiers(
        scopedPlayerPool
          .filter((p) => p.objectiveDpm > 0)
          .map((p) => ({
            value: p.playerKey,
            label: p.displayName,
            score: p.objectiveDpm,
            display: `${Math.round(p.objectiveDpm)}/m`,
          }))
      );
    } else if (metric === "highest_cc_pm") {
      tiers = rankTopThreeTiers(
        scopedPlayerPool
          .filter((p) => p.ccPerMin > 0)
          .map((p) => ({
            value: p.playerKey,
            label: p.displayName,
            score: p.ccPerMin,
            display: `${p.ccPerMin.toFixed(1)}/m`,
          }))
      );
    } else if (metric === "highest_gd15") {
      tiers = rankTopThreeTiers(
        scopedPlayerPool
          .filter((p) => p.avgGoldDiff15 != null)
          .map((p) => ({
            value: p.playerKey,
            label: p.displayName,
            score: p.avgGoldDiff15 ?? 0,
            display: `${(p.avgGoldDiff15 ?? 0) >= 0 ? "+" : ""}${Math.round(
              p.avgGoldDiff15 ?? 0
            )}g`,
          }))
      );
    } else if (metric === "most_solo_kills_pg") {
      tiers = rankTopThreeTiers(
        scopedPlayerPool
          .filter((p) => p.hasSoloKillsData && p.games > 0)
          .map((p) => {
            const val = p.soloKills / p.games;
            return {
              value: p.playerKey,
              label: p.displayName,
              score: val,
              display: `${val.toFixed(2)}/g`,
            };
          })
      );
    } else if (metric === "highest_dpm") {
      tiers = rankTopThreeTiers(
        scopedPlayerPool.map((p) => ({
          value: p.playerKey,
          label: p.displayName,
          score: p.dpm,
          display: `${Math.round(p.dpm)} DPM`,
        }))
      );
    } else if (metric === "most_kills_pg") {
      tiers = rankTopThreeTiers(
        scopedPlayerPool.map((p) => ({
          value: p.playerKey,
          label: p.displayName,
          score: p.killsPerGame,
          display: `${p.killsPerGame.toFixed(1)}/g`,
        }))
      );
    } else if (metric === "most_assists_pg") {
      tiers = rankTopThreeTiers(
        scopedPlayerPool.map((p) => ({
          value: p.playerKey,
          label: p.displayName,
          score: p.assistsPerGame,
          display: `${p.assistsPerGame.toFixed(1)}/g`,
        }))
      );
    } else if (metric === "most_unique_champs") {
      tiers = rankTopThreeTiers(
        scopedPlayerPool.map((p) => {
          const uniqueCount = new Set(
            p.topChampions.map((c) => c.name.toLowerCase())
          ).size;
          return {
            value: p.playerKey,
            label: p.displayName,
            score: uniqueCount,
            display: `${uniqueCount} champs`,
          };
        })
      );
    } else if (metric === "highest_fb_pct") {
      tiers = rankTopThreeTiers(
        scopedPlayerPool
          .filter((p) => p.firstBloodPct != null)
          .map((p) => ({
            value: p.playerKey,
            label: p.displayName,
            score: p.firstBloodPct ?? 0,
            display: `${Math.round(p.firstBloodPct ?? 0)}%`,
          }))
      );
    } else if (metric === "most_picked_champ") {
      tiers = rankTopThreeTiers(
        championMeta
          .filter((c) => c.picks > 0)
          .map((c) => ({
            value: c.champion,
            label: c.champion,
            score: c.picks,
            display: `${c.picks} pick${c.picks === 1 ? "" : "s"}`,
          }))
      );
    } else if (metric === "most_banned_champ") {
      tiers = rankTopThreeTiers(
        championMeta
          .filter((c) => c.bans > 0)
          .map((c) => ({
            value: c.champion,
            label: c.champion,
            score: c.bans,
            display: `${c.bans} ban${c.bans === 1 ? "" : "s"}`,
          }))
      );
    } else if (metric === "highest_presence_champ") {
      tiers = rankTopThreeTiers(
        championMeta
          .filter((c) => c.picks + c.bans > 0)
          .map((c) => ({
            value: c.champion,
            label: c.champion,
            score: c.picks + c.bans,
            display: `${c.picks + c.bans} (${c.picks}P/${c.bans}B)`,
          }))
      );
    } else if (metric === "highest_wr_champ") {
      tiers = rankTopThreeTiers(
        championMeta
          .filter((c) => c.picks >= 5)
          .map((c) => {
            const wr = (c.wins / c.picks) * 100;
            return {
              value: c.champion,
              label: c.champion,
              score: wr,
              display: `${Math.round(wr)}% (${c.wins}-${c.picks - c.wins})`,
            };
          })
      );
    }

    if (tiers.length > 0) {
      out[q.id] = {
        questionId: q.id,
        source: "live_stats",
        tiers,
        winners: tiers[0].values,
        displaySummary: tiers
          .map(
            (t) =>
              `${t.rank === 1 ? "1st" : t.rank === 2 ? "2nd" : "3rd"}: ${t.labels.join(" / ")}${t.metricDisplay ? ` (${t.metricDisplay})` : ""}`
          )
          .join(" · "),
      };
    } else {
      out[q.id] = {
        questionId: q.id,
        source: "pending",
        tiers: [],
        winners: [],
        displaySummary: "TBD",
      };
    }
  }

  return out;
}

/** Scores a single user pick against a resolved Crystal Ball answer. */
export function scoreSingleCrystalBallPick(
  question: Pick<CrystalBallQuestion, "points_config">,
  answer: ResolvedCrystalBallAnswer | undefined,
  pickedValue: string
): number {
  if (!answer || answer.source === "pending") return 0;
  const target = normVal(pickedValue);
  if (!target) return 0;

  const cfg = question.points_config ?? { exact: 2 };

  if (Array.isArray(cfg.podium) && cfg.podium.length === 3) {
    for (const tier of answer.tiers) {
      if (tier.values.some((v) => normVal(v) === target)) {
        return cfg.podium[tier.rank - 1] ?? 0;
      }
    }
    return 0;
  }

  if (typeof cfg.anyMatch === "number") {
    return answer.winners.some((v) => normVal(v) === target) ? cfg.anyMatch : 0;
  }

  const exactPts = typeof cfg.exact === "number" ? cfg.exact : 2;
  return answer.winners.some((v) => normVal(v) === target) ? exactPts : 0;
}

/** Aggregates Crystal Ball scores (official + projected) and community consensus. */
export function gradeCrystalBall(params: {
  questions: CrystalBallQuestion[];
  answersByQuestionId: Record<string, ResolvedCrystalBallAnswer>;
  picks: Pick<
    CrystalBallPick,
    "question_id" | "user_id" | "picked_value" | "picked_label_snapshot"
  >[];
  isFinalized: boolean;
  isLocked: boolean;
  showPrelockSplit?: boolean;
  minEntriesForSplit?: number;
}): {
  questionSummaries: Record<string, CrystalBallQuestionSummary>;
  userScores: UserCrystalBallScore[];
} {
  const {
    questions,
    answersByQuestionId,
    picks,
    isFinalized,
    isLocked,
    showPrelockSplit = true,
    minEntriesForSplit = 5,
  } = params;

  const questionById = new Map(questions.map((q) => [q.id, q]));
  const picksByQuestion = new Map<string, typeof picks>();
  const userAccum = new Map<
    string,
    { points: number; projectedPoints: number; correctCount: number; totalPicked: number }
  >();

  for (const p of picks) {
    if (!questionById.has(p.question_id)) continue;
    const arr = picksByQuestion.get(p.question_id) ?? [];
    arr.push(p);
    picksByQuestion.set(p.question_id, arr);
  }

  const questionSummaries: Record<string, CrystalBallQuestionSummary> = {};

  for (const q of questions) {
    const qPicks = picksByQuestion.get(q.id) ?? [];
    const answer = answersByQuestionId[q.id] ?? {
      questionId: q.id,
      source: "pending" as const,
      tiers: [],
      winners: [],
      displaySummary: "TBD",
    };

    const valueCounts = new Map<string, { count: number; label: string }>();
    const correctUsers: Array<{ userId: string; points: number }> = [];

    for (const p of qPicks) {
      const key = p.picked_value;
      const prev = valueCounts.get(key);
      if (prev) prev.count += 1;
      else valueCounts.set(key, { count: 1, label: p.picked_label_snapshot });

      const pts = scoreSingleCrystalBallPick(q, answer, p.picked_value);
      let acc = userAccum.get(p.user_id);
      if (!acc) {
        acc = { points: 0, projectedPoints: 0, correctCount: 0, totalPicked: 0 };
        userAccum.set(p.user_id, acc);
      }
      acc.totalPicked += 1;
      acc.projectedPoints += pts;
      // Manual overrides or finalized questions count toward official points immediately
      const isOfficial = isFinalized || answer.source === "manual_override";
      if (isOfficial) {
        acc.points += pts;
      }
      if (pts > 0) {
        acc.correctCount += 1;
        correctUsers.push({ userId: p.user_id, points: pts });
      }
    }

    const canShowSplit =
      isLocked ||
      q.is_locked ||
      (showPrelockSplit && qPicks.length >= minEntriesForSplit);

    let topValue: string | null = null;
    let topLabel: string | null = null;
    let topCount = 0;
    if (canShowSplit) {
      for (const [val, info] of valueCounts.entries()) {
        if (info.count > topCount) {
          topCount = info.count;
          topValue = val;
          topLabel = info.label;
        }
      }
    }

    correctUsers.sort((a, b) => b.points - a.points);

    questionSummaries[q.id] = {
      questionId: q.id,
      answer,
      totalPicks: qPicks.length,
      communityPickValue: topValue,
      communityPickLabel: topLabel,
      communityPickPct:
        canShowSplit && qPicks.length > 0
          ? Math.round((topCount / qPicks.length) * 100)
          : 0,
      correctCount: correctUsers.length,
      correctUsers: isLocked || q.is_locked ? correctUsers : [],
    };
  }

  const userScores: UserCrystalBallScore[] = Array.from(userAccum.entries())
    .map(([userId, acc]) => ({
      userId,
      points: acc.points,
      projectedPoints: acc.projectedPoints,
      correctCount: acc.correctCount,
      totalPicked: acc.totalPicked,
    }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.projectedPoints - a.projectedPoints ||
        b.correctCount - a.correctCount ||
        a.userId.localeCompare(b.userId)
    );

  return { questionSummaries, userScores };
}

export function isCrystalBallLocked(params: {
  preseasonLockAt: string | null | undefined;
  crystalBallFinalizedAt: string | null | undefined;
  questionIsLocked?: boolean;
  isSeasonArchived?: boolean;
  nowMs?: number;
}): { locked: boolean; reason: string | null; locksAtMs: number | null } {
  const {
    preseasonLockAt,
    crystalBallFinalizedAt,
    questionIsLocked = false,
    isSeasonArchived = false,
    nowMs = Date.now(),
  } = params;

  const locksAtMs =
    preseasonLockAt && !Number.isNaN(Date.parse(preseasonLockAt))
      ? Date.parse(preseasonLockAt)
      : null;

  if (isSeasonArchived) {
    return { locked: true, reason: "Season archived", locksAtMs };
  }
  if (crystalBallFinalizedAt) {
    return { locked: true, reason: "Crystal Ball finalized", locksAtMs };
  }
  if (questionIsLocked) {
    return { locked: true, reason: "Locked by organizer", locksAtMs };
  }
  if (locksAtMs != null && nowMs >= locksAtMs) {
    return { locked: true, reason: "Crystal Ball locked", locksAtMs };
  }
  return { locked: false, reason: null, locksAtMs };
}
