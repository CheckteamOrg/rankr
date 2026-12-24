import { getOrComputeMemory } from "@/utils/serverMemoryCache";
import { NextResponse } from "next/server";
import type {
  CrystalBallPick,
  CrystalBallQuestion,
  Division,
  DivisionPlayoffBracket,
  PickemBracketPick,
  PickemBracketSlotPick,
  PickemConfig,
  PickemMatchPick,
  Season,
  SeasonMatch,
  SeasonPlayer,
  Team,
} from "@/types/database";
import {
  createClient,
  createPublicClient,
  tryCreateServiceClient,
} from "@/utils/supabase/server";
import {
  getServerAuthContext,
  type ServerAuthContext,
} from "@/utils/supabase/serverAuth";
import { fetchPublicProfilesMap } from "@/utils/publicProfiles";
import { resolveSeasonFeatures } from "@/utils/seasonFeatures";
import {
  fetchAllLeagueSeries,
  fetchLeagueSheetStats,
} from "@/utils/leagueStats";
import { PICKEMS_ADMIN_ONLY } from "@/utils/pickemsFeatureGate";
import { loadPublicStatsContext } from "@/utils/riotStatsServer";
import { resolveFinalRegularStandings } from "@/utils/receiptsEngine";
import {
  DEFAULT_PICKEM_SCORING_RULES,
  gradeMatchPickems,
  isMatchPickLocked,
  resolveMatchOutcome,
  resolveScoringRules,
  type MatchCommunityConsensus,
  type ResolvedMatchOutcome,
  type UserMatchPickemScore,
} from "@/utils/pickemsScoring";
import {
  computeBracketCommunityOdds,
  gradeBracketPick,
  isBracketPickLocked,
  type BracketCommunityOdds,
  type GradedBracketSummary,
} from "@/utils/pickemsBracketEngine";
import {
  gradeCrystalBall,
  isCrystalBallLocked,
  resolveCrystalBallAnswers,
  type ChampionMetaStatInput,
  type CrystalBallQuestionSummary,
  type UserCrystalBallScore,
} from "@/utils/pickemsCrystalBall";
import {
  computeRoleNormalizedRatings,
  filterPlayersByStage,
} from "@/utils/riotStatsAggregation";

// Lightweight per-process rate limiter (SEC-RATE-001)
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_WRITES = 30;
const writeHitsByUser = new Map<string, number[]>();

export function checkPickemWriteRateLimit(userId: string): boolean {
  const now = Date.now();
  const prev = (writeHitsByUser.get(userId) ?? []).filter(
    (t) => now - t < RATE_WINDOW_MS
  );
  if (prev.length >= RATE_MAX_WRITES) {
    writeHitsByUser.set(userId, prev);
    return false;
  }
  prev.push(now);
  writeHitsByUser.set(userId, prev);
  return true;
}

export function buildDefaultPickemConfig(seasonId: string): PickemConfig {
  const nowIso = new Date().toISOString();
  return {
    season_id: seasonId,
    match_pickems_enabled: true,
    bracket_enabled: true,
    crystal_ball_enabled: false,
    lock_mode: "per_match",
    preseason_lock_at: null,
    bracket_lock_at: null,
    scoring_rules: { ...DEFAULT_PICKEM_SCORING_RULES },
    manual_locked_rounds: [],
    manual_locked_match_ids: [],
    require_allowlist: false,
    show_prelock_split: true,
    min_entries_for_split: 5,
    crystal_ball_finalized_at: null,
    updated_by: null,
    created_at: nowIso,
    updated_at: nowIso,
  };
}

export function normalizePickemConfig(
  seasonId: string,
  row: Partial<PickemConfig> | null | undefined
): PickemConfig {
  const base = buildDefaultPickemConfig(seasonId);
  if (!row) return base;
  return {
    ...base,
    ...row,
    season_id: seasonId,
    scoring_rules: resolveScoringRules(row.scoring_rules),
    manual_locked_rounds: Array.isArray(row.manual_locked_rounds)
      ? row.manual_locked_rounds.filter((n) => typeof n === "number")
      : [],
    manual_locked_match_ids: Array.isArray(row.manual_locked_match_ids)
      ? row.manual_locked_match_ids.filter((s) => typeof s === "string")
      : [],
  };
}

export interface PickemLeaderboardEntry {
  userId: string;
  username: string;
  avatarUrl: string | null;
  backupAvatarUrl: string | null;
  totalPoints: number;
  matchPoints: number;
  matchCorrect: number;
  matchGraded: number;
  matchAccuracyPct: number;
  matchExactScores: number;
  currentStreak: number;
  bestStreak: number;
  upsetsCalled: number;
  bracketPoints: number;
  bracketMaxPossible: number;
  bracketCorrectSlots: number;
  bracketChampionTeamId: string | null;
  crystalBallPoints: number;
  crystalBallProjected: number;
  crystalBallCorrect: number;
}

export interface PickemCrystalBallOption {
  value: string;
  label: string;
  sublabel?: string;
  role?: string | null;
  logoUrl?: string | null;
}

export interface PickemsDivisionPublicPayload {
  seasonId: string;
  seasonSlug: string;
  divisionId: string | null; // null = cross-division / all
  divisionScope: string; // divisionId or "all"
  config: PickemConfig;
  matches: SeasonMatch[];
  outcomesByMatchId: Record<string, ResolvedMatchOutcome>;
  locksByMatchId: Record<
    string,
    { locked: boolean; reason: string | null; locksAtMs: number | null }
  >;
  consensusByMatchId: Record<string, MatchCommunityConsensus>;
  bracket: DivisionPlayoffBracket | null;
  actualBracketWinners: Record<string, string | null>;
  bracketOdds: BracketCommunityOdds;
  bracketLock: { locked: boolean; reason: string | null; locksAtMs: number | null };
  crystalBallQuestions: CrystalBallQuestion[];
  crystalBallSummaries: Record<string, CrystalBallQuestionSummary>;
  crystalBallLock: {
    locked: boolean;
    reason: string | null;
    locksAtMs: number | null;
  };
  teamOptions: PickemCrystalBallOption[];
  playerOptions: PickemCrystalBallOption[];
  teamRecordsById: Record<string, { wins: number; losses: number; seed: number | null }>;
  leaderboard: PickemLeaderboardEntry[];
  participantCount: number;
  highlights: {
    hotStreakUser: { username: string; streak: number } | null;
    upsetCallerUser: { username: string; upsets: number } | null;
    crystalBallLeader: { username: string; projected: number } | null;
  };
}

export interface UserPickemsState {
  matchPicksByMatchId: Record<
    string,
    {
      pickedTeamId: string;
      pickedScoreA: number | null;
      pickedScoreB: number | null;
    }
  >;
  bracketPick: {
    picks: Record<string, PickemBracketSlotPick>;
    championTeamId: string | null;
    graded: GradedBracketSummary | null;
  } | null;
  crystalBallPicksByQuestionId: Record<
    string,
    { pickedValue: string; pickedLabel: string }
  >;
}

export interface LockedUserPickCardPayload {
  user: {
    userId: string;
    username: string;
    avatarUrl: string | null;
    backupAvatarUrl: string | null;
  };
  seasonId: string;
  divisionScope: string;
  matchPicks: Array<{
    matchId: string;
    roundLabel: string;
    teamAName: string;
    teamBName: string;
    pickedTeamId: string;
    pickedTeamName: string;
    pickedScoreA: number | null;
    pickedScoreB: number | null;
    winnerTeamId: string | null;
    actualScoreA: number | null;
    actualScoreB: number | null;
    isCorrect: boolean | null;
    points: number;
  }>;
  bracketSummary: {
    isLocked: boolean;
    picks: Record<string, PickemBracketSlotPick>;
    graded: GradedBracketSummary | null;
  } | null;
  crystalBallPicks: Array<{
    questionId: string;
    prompt: string;
    pickedValue: string;
    pickedLabel: string;
    answerSummary: string;
    points: number;
  }>;
}

const loadDivisionPickemsPublicCached = async (
  seasonId: string,
  seasonSlug: string,
  divisionId: string | null
): Promise<PickemsDivisionPublicPayload | null> =>
  getOrComputeMemory(
    `${seasonId}::${seasonSlug}::${divisionId ?? "all"}`,
    {
      namespace: "pickems-division-public",
      ttlMs: 300_000,
      maxEntries: 16,
      tags: ["pickems-data", "public-stats"],
    },
    async () => {
    const sb = tryCreateServiceClient() ?? createPublicClient();
    const divisionScope = divisionId ?? "all";

    const [
      seasonRes,
      allDivisionsRes,
      configRes,
      playersRes,
      matchesRes,
      questionsRes,
      matchPicksRes,
      bracketPicksRes,
      cbPicksRes,
      pentakillRes,
    ] = await Promise.all([
      sb
        .from("seasons")
        .select("*")
        .eq("id", seasonId)
        .maybeSingle(),
      sb
        .from("divisions")
        .select("id, name, slug")
        .eq("season_id", seasonId),
      sb
        .from("pickem_configs")
        .select("*")
        .eq("season_id", seasonId)
        .maybeSingle(),
      sb
        .from("season_players")
        .select("*")
        .eq("season_id", seasonId)
        .eq("is_active", true),
      sb
        .from("season_matches")
        .select("*")
        .eq("season_id", seasonId)
        .order("round_number", { ascending: true }),
      sb
        .from("crystal_ball_questions")
        .select("*")
        .eq("season_id", seasonId)
        .order("sort_order", { ascending: true }),
      sb
        .from("pickem_match_picks")
        .select("match_id, user_id, picked_team_id, picked_score_a, picked_score_b")
        .eq("season_id", seasonId),
      sb
        .from("pickem_bracket_picks")
        .select("user_id, division_scope, picks, champion_team_id")
        .eq("season_id", seasonId),
      sb
        .from("crystal_ball_picks")
        .select("question_id, user_id, picked_value, picked_label_snapshot")
        .eq("season_id", seasonId),
      sb
        .from("league_game_participants")
        .select("player_name, penta_kills")
        .eq("season_id", seasonId)
        .gt("penta_kills", 0),
    ]);

    const season = seasonRes.data as Season | null;
    if (!season) return null;

    const config = normalizePickemConfig(
      seasonId,
      configRes.data as Partial<PickemConfig> | null
    );

    const teamsRes = await sb
      .from("teams")
      .select("*")
      .eq("season_id", seasonId)
      .eq("is_active", true)
      .order("default_order", { ascending: true });

    const allSeasonTeams = (teamsRes.data ?? []) as Team[];
    const scopedTeams = divisionId
      ? allSeasonTeams.filter((t) => t.division_id === divisionId)
      : allSeasonTeams;
    const teamById = new Map(allSeasonTeams.map((t) => [t.id, t]));
    const teamNameById = new Map(allSeasonTeams.map((t) => [t.id, t.name]));

    const allSeasonMatches = (matchesRes.data ?? []) as SeasonMatch[];
    const scopedMatches = divisionId
      ? allSeasonMatches.filter(
          (m) => m.division_id === divisionId || m.division_id === null
        )
      : allSeasonMatches;

    // Load live stats/series when available for auto-grading matches & Crystal Ball
    let ingestedSeries: Awaited<ReturnType<typeof fetchAllLeagueSeries>> = [];
    let sheetSummary: Awaited<ReturnType<typeof fetchLeagueSheetStats>> | null =
      null;
    const features = resolveSeasonFeatures(season);
    if (features.standings || features.playerStats) {
      try {
        const isDraftSandbox =
          !Boolean(season.is_active) && !Boolean(season.is_archived);
        const statsCtx = await loadPublicStatsContext(seasonSlug, {
          includeRiotStats: false,
          includeInactive: isDraftSandbox,
          isExplicitSeason: true,
        });
        if (statsCtx.seasonId) {
          const [summary, series] = await Promise.all([
            fetchLeagueSheetStats(
              statsCtx.players,
              statsCtx.teams,
              statsCtx.sheetConfig
            ).catch(() => null),
            fetchAllLeagueSeries(statsCtx.sheetConfig).catch(() => []),
          ]);
          sheetSummary = summary;
          ingestedSeries = series;
        }
      } catch {
        // Non-fatal: manual/season_matches results still work
      }
    }

    // Resolve outcomes & locks per match
    const outcomesMap = new Map<string, ResolvedMatchOutcome>();
    const outcomesByMatchId: Record<string, ResolvedMatchOutcome> = {};
    const lockedMap = new Map<string, boolean>();
    const locksByMatchId: Record<
      string,
      { locked: boolean; reason: string | null; locksAtMs: number | null }
    > = {};

    const nowMs = Date.now();
    for (const m of scopedMatches) {
      const outcome = resolveMatchOutcome(m, teamNameById, ingestedSeries);
      outcomesMap.set(m.id, outcome);
      outcomesByMatchId[m.id] = outcome;

      const lockInfo = isMatchPickLocked({
        match: m,
        allMatches: scopedMatches,
        config,
        hasResult: outcome.isCompleted,
        isSeasonArchived: Boolean(season.is_archived),
        nowMs,
      });
      lockedMap.set(m.id, lockInfo.locked);
      locksByMatchId[m.id] = lockInfo;
    }

    // Filter out banned users from public leaderboards & consensus
    const allMatchPicks = (matchPicksRes.data ?? []) as Pick<
      PickemMatchPick,
      "match_id" | "user_id" | "picked_team_id" | "picked_score_a" | "picked_score_b"
    >[];
    const allBracketPicks = (bracketPicksRes.data ?? []) as Pick<
      PickemBracketPick,
      "user_id" | "division_scope" | "picks" | "champion_team_id"
    >[];
    const allCbPicks = (cbPicksRes.data ?? []) as Pick<
      CrystalBallPick,
      "question_id" | "user_id" | "picked_value" | "picked_label_snapshot"
    >[];

    const allUserIds = Array.from(
      new Set([
        ...allMatchPicks.map((p) => p.user_id),
        ...allBracketPicks.map((p) => p.user_id),
        ...allCbPicks.map((p) => p.user_id),
      ])
    );

    const [profileMap, bannedRes] = await Promise.all([
      fetchPublicProfilesMap(sb, allUserIds),
      allUserIds.length > 0
        ? sb
            .from("profiles")
            .select("id")
            .in("id", allUserIds)
            .eq("is_banned", true)
        : Promise.resolve({ data: [] as { id: string }[] }),
    ]);
    const bannedSet = new Set(
      ((bannedRes.data ?? []) as { id: string }[]).map((r) => r.id)
    );

    const scopedMatchIds = new Set(scopedMatches.map((m) => m.id));
    const cleanMatchPicks = allMatchPicks.filter(
      (p) => scopedMatchIds.has(p.match_id) && !bannedSet.has(p.user_id)
    );
    const cleanBracketPicks = allBracketPicks.filter(
      (p) => !bannedSet.has(p.user_id)
    );

    // 1. Grade Weekly Match Pick'ems
    const matchGraded = gradeMatchPickems({
      matches: scopedMatches,
      outcomesByMatchId: outcomesMap,
      lockedByMatchId: lockedMap,
      picks: cleanMatchPicks,
      config,
    });

    // 2. Resolve & Grade Playoff Bracket (supports per-division and cross-division "all")
    const bracketsMap = season.playoff_brackets ?? {};
    const effectiveBracketScope =
      divisionId && bracketsMap[divisionId]
        ? divisionId
        : bracketsMap["all"]
        ? "all"
        : divisionScope;
    const bracket: DivisionPlayoffBracket | null =
      bracketsMap[effectiveBracketScope] ?? null;
    const scopedBracketPicks = cleanBracketPicks.filter(
      (bp) => bp.division_scope === effectiveBracketScope
    );

    const actualBracketWinners: Record<string, string | null> = {};
    if (bracket) {
      for (const slot of bracket.matches) {
        const linkedMatch = scopedMatches.find(
          (m) => m.stage === "playoffs" && m.bracket_slot_id === slot.id
        );
        if (linkedMatch) {
          actualBracketWinners[slot.id] =
            outcomesMap.get(linkedMatch.id)?.winnerTeamId ?? null;
        } else {
          actualBracketWinners[slot.id] = null;
        }
      }
    }

    const playoffMatches = scopedMatches.filter((m) => m.stage === "playoffs");
    const hasAnyPlayoffResult = Object.values(actualBracketWinners).some(Boolean);
    const bracketLock = isBracketPickLocked({
      bracketLockAt: config.bracket_lock_at,
      playoffMatches,
      hasPlayoffResult: hasAnyPlayoffResult,
      isSeasonArchived: Boolean(season.is_archived),
      nowMs,
    });

    const bracketOdds = bracket
      ? computeBracketCommunityOdds(bracket, scopedBracketPicks)
      : { totalBrackets: 0, championPctByTeamId: {}, slotWinnerPctBySlotId: {} };

    const bracketScoreByUser = new Map<string, GradedBracketSummary>();
    if (bracket) {
      for (const bp of scopedBracketPicks) {
        bracketScoreByUser.set(
          bp.user_id,
          gradeBracketPick({
            bracket,
            actualWinnersBySlot: actualBracketWinners,
            userPicks: bp.picks ?? {},
            scoringRules: config.scoring_rules,
          })
        );
      }
    }

    // 3. Resolve & Grade Crystal Ball
    const allQuestions = (questionsRes.data ?? []) as CrystalBallQuestion[];
    const scopedQuestions = divisionId
      ? allQuestions.filter(
          (q) => q.division_id === divisionId || q.division_id === null
        )
      : allQuestions;
    const scopedQuestionIds = new Set(scopedQuestions.map((q) => q.id));
    const cleanCbPicks = allCbPicks.filter(
      (p) => scopedQuestionIds.has(p.question_id) && !bannedSet.has(p.user_id)
    );

    const scopedPlayers = ((playersRes.data ?? []) as SeasonPlayer[]).filter(
      (p) => !divisionId || p.division_id === divisionId
    );
    const teamOptions: PickemCrystalBallOption[] = scopedTeams.map((t) => ({
      value: t.id,
      label: t.name,
      logoUrl: t.logo_url,
    }));

    const allSummaryPlayers = [
      ...(sheetSummary?.players ?? []),
      ...(sheetSummary?.subPlayers ?? []),
    ];
    const statsPlayers = allSummaryPlayers.filter(
      (p) => !divisionId || p.divisionId === divisionId
    );
    const statsPlayerByLowerName = new Map(
      statsPlayers.map((p) => [p.displayName.trim().toLowerCase(), p])
    );

    const playerOptionsMap = new Map<string, PickemCrystalBallOption>();
    const nonSubStatsPlayers = statsPlayers.filter((sp) => !sp.isSub);

    if (nonSubStatsPlayers.length > 0) {
      // 1. Live stats players (active/rostered, excluding subs)
      for (const sp of nonSubStatsPlayers) {
        playerOptionsMap.set(sp.playerKey, {
          value: sp.playerKey,
          label: sp.displayName,
          sublabel: sp.teamName,
          role: sp.role,
        });
      }
    } else {
      // 2. Actively rostered players on teams (no undrafted mix-ins)
      for (const team of scopedTeams) {
        const roster = Array.isArray(team.roster) ? team.roster : [];
        for (const slot of roster) {
          const name = String(
            typeof slot === "string" ? slot : slot?.name ?? ""
          ).trim();
          if (!name) continue;
          const displayName = name.replace(/\s*#.*$/, "").trim() || name;
          const key = displayName.toLowerCase();
          if (!playerOptionsMap.has(key)) {
            playerOptionsMap.set(key, {
              value: key,
              label: displayName,
              sublabel: team.name,
              role: typeof slot === "string" ? undefined : slot?.role,
            });
          }
        }
      }

      // 3. Fallback to Draft Pool only when no teams have rostered players yet
      if (playerOptionsMap.size === 0) {
        for (const rp of scopedPlayers) {
          const displayName = rp.name.replace(/\s*#.*$/, "").trim() || rp.name;
          const key = displayName.toLowerCase();
          if (!playerOptionsMap.has(key)) {
            const team = rp.team_id ? teamById.get(rp.team_id) : null;
            playerOptionsMap.set(key, {
              value: key,
              label: displayName,
              sublabel: team?.name ?? undefined,
              role: rp.role,
            });
          }
        }
      }
    }
    const playerOptions = Array.from(playerOptionsMap.values()).sort((a, b) =>
      a.label.localeCompare(b.label)
    );

    const labelLookup = new Map<string, string>();
    for (const t of teamOptions) labelLookup.set(t.value, t.label);
    for (const p of playerOptions) labelLookup.set(p.value, p.label);

    // Champion meta aggregation from live stats + match_drafts
    const champMetaMap = new Map<string, ChampionMetaStatInput>();
    for (const p of statsPlayers) {
      for (const tc of p.topChampions) {
        const prev = champMetaMap.get(tc.name) ?? {
          champion: tc.name,
          picks: 0,
          bans: 0,
          wins: 0,
        };
        prev.picks += tc.games;
        prev.wins += tc.wins;
        champMetaMap.set(tc.name, prev);
      }
    }
    if (
      scopedQuestions.some((q) => q.stat_metric === "most_banned_champ")
    ) {
      const { data: draftRows } = await sb
        .from("match_drafts")
        .select("blue_bans, red_bans")
        .eq("season_id", seasonId);
      for (const dr of draftRows ?? []) {
        const bans = [
          ...((dr.blue_bans as string[] | null) ?? []),
          ...((dr.red_bans as string[] | null) ?? []),
        ];
        for (const b of bans) {
          if (!b) continue;
          const prev = champMetaMap.get(b) ?? {
            champion: b,
            picks: 0,
            bans: 0,
            wins: 0,
          };
          prev.bans += 1;
          champMetaMap.set(b, prev);
        }
      }
    }

    const pentakillPlayerKeys: string[] = [];
    for (const row of (pentakillRes.data ?? []) as { player_name: string }[]) {
      const lower = (row.player_name ?? "").trim().toLowerCase();
      if (!lower) continue;
      const matched = statsPlayerByLowerName.get(lower);
      pentakillPlayerKeys.push(matched?.playerKey ?? lower);
    }

    const divisionStatsTeams = (sheetSummary?.teams ?? []).filter(
      (t) => !divisionId || t.divisionId === divisionId
    );
    const teamRecordsById: Record<
      string,
      { wins: number; losses: number; seed: number | null }
    > = {};
    for (const st of divisionStatsTeams) {
      teamRecordsById[st.teamId] = {
        wins: st.seriesWins ?? st.wins,
        losses: st.seriesLosses ?? Math.max(0, st.games - st.wins),
        seed: st.seed ?? null,
      };
    }
    // Fallback to completed regular-season season_matches when stats teams lack records
    if (Object.keys(teamRecordsById).length === 0) {
      for (const m of scopedMatches) {
        if (m.stage !== "regular") continue;
        const outcome = outcomesMap.get(m.id);
        if (!outcome?.isCompleted || !outcome.winnerTeamId || !m.team_a_id || !m.team_b_id) {
          continue;
        }
        const a = teamRecordsById[m.team_a_id] ?? { wins: 0, losses: 0, seed: null };
        const b = teamRecordsById[m.team_b_id] ?? { wins: 0, losses: 0, seed: null };
        if (outcome.winnerTeamId === m.team_a_id) {
          a.wins += 1;
          b.losses += 1;
        } else {
          b.wins += 1;
          a.losses += 1;
        }
        teamRecordsById[m.team_a_id] = a;
        teamRecordsById[m.team_b_id] = b;
      }
    }
    const standings = resolveFinalRegularStandings(
      divisionStatsTeams,
      bracket?.seeds ?? null
    );
    const divisionPlayoffSeries = (sheetSummary?.playoffSeries ?? []).filter(
      (s) => !divisionId || s.divisionId === divisionId
    );

    const crystalBallLock = isCrystalBallLocked({
      preseasonLockAt: config.preseason_lock_at,
      crystalBallFinalizedAt: config.crystal_ball_finalized_at,
      isSeasonArchived: Boolean(season.is_archived),
      nowMs,
    });

    const allRegularRoster = filterPlayersByStage(
      (sheetSummary?.players ?? []).filter((p) => !p.isSub),
      "regular"
    );
    const scopedRegularRoster = allRegularRoster.filter(
      (p) => !divisionId || p.divisionId === divisionId
    );
    const regularRatedPlayers = computeRoleNormalizedRatings(
      scopedRegularRoster,
      {
        anchorPool: allRegularRoster,
        anchorMeanWeight: 0.25,
        anchorSdWeight: 0.35,
      }
    );

    const resolvedCbAnswers = resolveCrystalBallAnswers({
      questions: scopedQuestions,
      players: statsPlayers,
      regularSeasonPlayers: regularRatedPlayers,
      standings,
      playoffSeries: divisionPlayoffSeries,
      championMeta: Array.from(champMetaMap.values()),
      pentakillPlayerKeys,
      labelLookup,
    });

    const cbGraded = gradeCrystalBall({
      questions: scopedQuestions,
      answersByQuestionId: resolvedCbAnswers,
      picks: cleanCbPicks,
      isFinalized: Boolean(config.crystal_ball_finalized_at),
      isLocked: crystalBallLock.locked,
      showPrelockSplit: config.show_prelock_split,
      minEntriesForSplit: config.min_entries_for_split,
    });

    // 4. Combine Leaderboards
    const matchScoreByUser = new Map<string, UserMatchPickemScore>(
      matchGraded.userScores.map((s) => [s.userId, s])
    );
    const cbScoreByUser = new Map<string, UserCrystalBallScore>(
      cbGraded.userScores.map((s) => [s.userId, s])
    );

    const activeUserIds = Array.from(
      new Set([
        ...matchScoreByUser.keys(),
        ...bracketScoreByUser.keys(),
        ...cbScoreByUser.keys(),
      ])
    );

    const leaderboard: PickemLeaderboardEntry[] = activeUserIds
      .map((userId) => {
        const prof = profileMap.get(userId);
        const ms = matchScoreByUser.get(userId);
        const bs = bracketScoreByUser.get(userId);
        const cb = cbScoreByUser.get(userId);

        const matchPoints = ms?.points ?? 0;
        const bracketPoints = bs?.earnedPoints ?? 0;
        const crystalBallPoints = cb?.points ?? 0;
        return {
          userId,
          username: prof?.username ?? "Discord User",
          avatarUrl: prof?.avatar_url ?? null,
          backupAvatarUrl: prof?.backup_avatar_url ?? null,
          totalPoints: matchPoints + bracketPoints + crystalBallPoints,
          matchPoints,
          matchCorrect: ms?.correct ?? 0,
          matchGraded: ms?.gradedCount ?? 0,
          matchAccuracyPct: ms?.accuracyPct ?? 0,
          matchExactScores: ms?.exactScores ?? 0,
          currentStreak: ms?.currentStreak ?? 0,
          bestStreak: ms?.bestStreak ?? 0,
          upsetsCalled: ms?.upsetsCalled ?? 0,
          bracketPoints,
          bracketMaxPossible: bs?.maxPossiblePoints ?? 0,
          bracketCorrectSlots: bs?.correctSlots ?? 0,
          bracketChampionTeamId: bs?.championTeamId ?? null,
          crystalBallPoints,
          crystalBallProjected: cb?.projectedPoints ?? 0,
          crystalBallCorrect: cb?.correctCount ?? 0,
        };
      })
      .sort(
        (a, b) =>
          b.totalPoints - a.totalPoints ||
          b.matchCorrect - a.matchCorrect ||
          b.crystalBallProjected - a.crystalBallProjected ||
          a.username.localeCompare(b.username)
      );

    // Celebratory highlights (Riot API policy compliant: positive only)
    const topStreak = [...leaderboard]
      .filter((u) => u.bestStreak >= 3)
      .sort((a, b) => b.bestStreak - a.bestStreak || b.totalPoints - a.totalPoints)[0];
    const topUpset = [...leaderboard]
      .filter((u) => u.upsetsCalled >= 1)
      .sort((a, b) => b.upsetsCalled - a.upsetsCalled || b.totalPoints - a.totalPoints)[0];
    const topCb = [...leaderboard]
      .filter((u) => u.crystalBallProjected > 0)
      .sort((a, b) => b.crystalBallProjected - a.crystalBallProjected)[0];

    return {
      seasonId,
      seasonSlug,
      divisionId,
      divisionScope: effectiveBracketScope,
      config,
      matches: scopedMatches,
      outcomesByMatchId,
      locksByMatchId,
      consensusByMatchId: matchGraded.consensusByMatchId,
      bracket,
      actualBracketWinners,
      bracketOdds,
      bracketLock,
      crystalBallQuestions: scopedQuestions,
      crystalBallSummaries: cbGraded.questionSummaries,
      crystalBallLock,
      teamOptions,
      playerOptions,
      teamRecordsById,
      leaderboard,
      participantCount: leaderboard.length,
      highlights: {
        hotStreakUser: topStreak
          ? { username: topStreak.username, streak: topStreak.bestStreak }
          : null,
        upsetCallerUser: topUpset
          ? { username: topUpset.username, upsets: topUpset.upsetsCalled }
          : null,
        crystalBallLeader: topCb
          ? { username: topCb.username, projected: topCb.crystalBallProjected }
          : null,
      },
    };
    }
  );

export async function loadDivisionPickemsPublic(
  seasonId: string,
  seasonSlug: string,
  divisionId: string | null
): Promise<PickemsDivisionPublicPayload | null> {
  return loadDivisionPickemsPublicCached(seasonId, seasonSlug, divisionId);
}

/** Dynamic per-request loader for the signed-in user's own picks (NEVER cached globally). */
export async function loadUserPickemsState(
  seasonId: string,
  divisionScope: string,
  userId: string,
  publicPayload: PickemsDivisionPublicPayload | null
): Promise<UserPickemsState> {
  const sb = tryCreateServiceClient();
  if (!sb) {
    return {
      matchPicksByMatchId: {},
      bracketPick: null,
      crystalBallPicksByQuestionId: {},
    };
  }

  const [matchRes, bracketRes, cbRes] = await Promise.all([
    sb
      .from("pickem_match_picks")
      .select("match_id, picked_team_id, picked_score_a, picked_score_b")
      .eq("season_id", seasonId)
      .eq("user_id", userId),
    sb
      .from("pickem_bracket_picks")
      .select("picks, champion_team_id")
      .eq("season_id", seasonId)
      .eq("division_scope", divisionScope)
      .eq("user_id", userId)
      .maybeSingle(),
    sb
      .from("crystal_ball_picks")
      .select("question_id, picked_value, picked_label_snapshot")
      .eq("season_id", seasonId)
      .eq("user_id", userId),
  ]);

  const matchPicksByMatchId: UserPickemsState["matchPicksByMatchId"] = {};
  for (const r of matchRes.data ?? []) {
    matchPicksByMatchId[String(r.match_id)] = {
      pickedTeamId: String(r.picked_team_id),
      pickedScoreA:
        typeof r.picked_score_a === "number" ? r.picked_score_a : null,
      pickedScoreB:
        typeof r.picked_score_b === "number" ? r.picked_score_b : null,
    };
  }

  let bracketPick: UserPickemsState["bracketPick"] = null;
  if (bracketRes.data) {
    const picks = (bracketRes.data.picks ?? {}) as Record<
      string,
      PickemBracketSlotPick
    >;
    const graded = publicPayload?.bracket
      ? gradeBracketPick({
          bracket: publicPayload.bracket,
          actualWinnersBySlot: publicPayload.actualBracketWinners,
          userPicks: picks,
          scoringRules: publicPayload.config.scoring_rules,
        })
      : null;
    bracketPick = {
      picks,
      championTeamId:
        (bracketRes.data.champion_team_id as string | null) ?? null,
      graded,
    };
  }

  const crystalBallPicksByQuestionId: UserPickemsState["crystalBallPicksByQuestionId"] =
    {};
  for (const r of cbRes.data ?? []) {
    crystalBallPicksByQuestionId[String(r.question_id)] = {
      pickedValue: String(r.picked_value),
      pickedLabel: String(r.picked_label_snapshot),
    };
  }

  return {
    matchPicksByMatchId,
    bracketPick,
    crystalBallPicksByQuestionId,
  };
}

/** Loads ONLY locked picks for another user (or all picks if viewer === targetUserId). */
export async function loadLockedUserPickCard(params: {
  seasonId: string;
  seasonSlug: string;
  divisionId: string | null;
  targetUserId: string;
  viewerUserId: string | null;
  teams: Team[];
}): Promise<LockedUserPickCardPayload | null> {
  const { seasonId, seasonSlug, divisionId, targetUserId, viewerUserId, teams } =
    params;
  const sb = tryCreateServiceClient();
  if (!sb) return null;

  const publicData = await loadDivisionPickemsPublic(
    seasonId,
    seasonSlug,
    divisionId
  );
  if (!publicData) return null;

  const isOwner = viewerUserId === targetUserId;
  const [profileMap, userState] = await Promise.all([
    fetchPublicProfilesMap(sb, [targetUserId]),
    loadUserPickemsState(
      seasonId,
      publicData.divisionScope,
      targetUserId,
      publicData
    ),
  ]);

  const prof = profileMap.get(targetUserId);
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const rules = resolveScoringRules(publicData.config.scoring_rules);

  const matchPicks: LockedUserPickCardPayload["matchPicks"] = [];
  for (const m of publicData.matches) {
    const lock = publicData.locksByMatchId[m.id];
    if (!isOwner && !lock?.locked) continue;
    const pick = userState.matchPicksByMatchId[m.id];
    if (!pick) continue;
    const outcome = publicData.outcomesByMatchId[m.id];
    const teamA = m.team_a_id ? teamById.get(m.team_a_id) : null;
    const teamB = m.team_b_id ? teamById.get(m.team_b_id) : null;
    const pickedTeam = teamById.get(pick.pickedTeamId);
    const isCorrect = outcome?.isCompleted
      ? outcome.winnerTeamId === pick.pickedTeamId
      : null;
    let points = 0;
    if (isCorrect) {
      points += rules.matchWinner;
      if (
        (m.best_of ?? 1) > 1 &&
        pick.pickedScoreA != null &&
        pick.pickedScoreB != null &&
        outcome.scoreA === pick.pickedScoreA &&
        outcome.scoreB === pick.pickedScoreB
      ) {
        points += rules.exactSeriesScore;
      }
    }
    matchPicks.push({
      matchId: m.id,
      roundLabel: m.round_label,
      teamAName: teamA?.name ?? "TBD",
      teamBName: teamB?.name ?? "TBD",
      pickedTeamId: pick.pickedTeamId,
      pickedTeamName: pickedTeam?.name ?? "Unknown",
      pickedScoreA: pick.pickedScoreA,
      pickedScoreB: pick.pickedScoreB,
      winnerTeamId: outcome?.winnerTeamId ?? null,
      actualScoreA: outcome?.scoreA ?? null,
      actualScoreB: outcome?.scoreB ?? null,
      isCorrect,
      points,
    });
  }

  const showBracket = isOwner || publicData.bracketLock.locked;
  const bracketSummary =
    showBracket && userState.bracketPick
      ? {
          isLocked: publicData.bracketLock.locked,
          picks: userState.bracketPick.picks,
          graded: userState.bracketPick.graded,
        }
      : null;

  const crystalBallPicks: LockedUserPickCardPayload["crystalBallPicks"] = [];
  for (const q of publicData.crystalBallQuestions) {
    const qLocked = publicData.crystalBallLock.locked || q.is_locked;
    if (!isOwner && !qLocked) continue;
    const p = userState.crystalBallPicksByQuestionId[q.id];
    if (!p) continue;
    const summary = publicData.crystalBallSummaries[q.id];
    const userEntry = summary?.correctUsers.find(
      (u) => u.userId === targetUserId
    );
    crystalBallPicks.push({
      questionId: q.id,
      prompt: q.prompt,
      pickedValue: p.pickedValue,
      pickedLabel: p.pickedLabel,
      answerSummary: summary?.answer.displaySummary ?? "TBD",
      points: userEntry?.points ?? 0,
    });
  }

  return {
    user: {
      userId: targetUserId,
      username: prof?.username ?? "Discord User",
      avatarUrl: prof?.avatar_url ?? null,
      backupAvatarUrl: prof?.backup_avatar_url ?? null,
    },
    seasonId,
    divisionScope: publicData.divisionScope,
    matchPicks,
    bracketSummary,
    crystalBallPicks,
  };
}

/** Lightweight cached split map for /schedules cards. */
export const loadSchedulesPickemSplits = async (
  seasonIds: string[]
): Promise<
  Record<
    string,
    {
      teamAPct: number;
      teamBPct: number;
      totalPicks: number;
      isSplitVisible: boolean;
    }
  >
> => {
  if (seasonIds.length === 0) return {};
  const sortedKey = [...new Set(seasonIds)].sort().join(",");
  return getOrComputeMemory(
    sortedKey,
    {
      namespace: "schedules-pickem-splits",
      ttlMs: 300_000,
      maxEntries: 8,
      tags: ["pickems-data", "public-stats"],
    },
    async () => {
      const sb = tryCreateServiceClient();
      if (!sb) return {};

    const [cfgRes, matchRes, pickRes] = await Promise.all([
      sb
        .from("pickem_configs")
        .select(
          "season_id, show_prelock_split, min_entries_for_split, lock_mode, preseason_lock_at, manual_locked_rounds, manual_locked_match_ids"
        )
        .in("season_id", seasonIds),
      sb
        .from("season_matches")
        .select(
          "id, season_id, division_id, stage, round_number, scheduled_at, status, team_a_id, team_b_id, winner_team_id"
        )
        .in("season_id", seasonIds),
      sb
        .from("pickem_match_picks")
        .select("match_id, picked_team_id")
        .in("season_id", seasonIds),
    ]);

    const cfgBySeason = new Map(
      (cfgRes.data ?? []).map((c) => [
        String(c.season_id),
        normalizePickemConfig(String(c.season_id), c as Partial<PickemConfig>),
      ])
    );
    const matches = (matchRes.data ?? []) as SeasonMatch[];
    const matchById = new Map(matches.map((m) => [m.id, m]));
    const matchesBySeason = new Map<string, SeasonMatch[]>();
    for (const m of matches) {
      const arr = matchesBySeason.get(m.season_id) ?? [];
      arr.push(m);
      matchesBySeason.set(m.season_id, arr);
    }

    const counts = new Map<string, { a: number; b: number; total: number }>();
    for (const p of pickRes.data ?? []) {
      const m = matchById.get(String(p.match_id));
      if (!m) continue;
      const cur = counts.get(m.id) ?? { a: 0, b: 0, total: 0 };
      if (p.picked_team_id === m.team_a_id) {
        cur.a += 1;
        cur.total += 1;
      } else if (p.picked_team_id === m.team_b_id) {
        cur.b += 1;
        cur.total += 1;
      }
      counts.set(m.id, cur);
    }

    const out: Record<
      string,
      {
        teamAPct: number;
        teamBPct: number;
        totalPicks: number;
        isSplitVisible: boolean;
      }
    > = {};
    const nowMs = Date.now();
    for (const [matchId, c] of counts.entries()) {
      const m = matchById.get(matchId);
      if (!m) continue;
      const cfg =
        cfgBySeason.get(m.season_id) ?? buildDefaultPickemConfig(m.season_id);
      const lock = isMatchPickLocked({
        match: m,
        allMatches: matchesBySeason.get(m.season_id) ?? [m],
        config: cfg,
        nowMs,
      });
      const visible =
        lock.locked ||
        (cfg.show_prelock_split && c.total >= cfg.min_entries_for_split);
      const teamAPct = c.total > 0 ? Math.round((c.a / c.total) * 100) : 0;
      out[matchId] = {
        teamAPct: visible ? teamAPct : 0,
        teamBPct: visible ? 100 - teamAPct : 0,
        totalPicks: c.total,
        isSplitVisible: visible,
      };
    }
    return out;
    }
  );
};

/** Shared write-route auth, ban, allowlist, and rate-limit guard for /api/pickems/* */
export async function requirePickemParticipant(
  seasonId: string
): Promise<
  | {
      ok: true;
      auth: ServerAuthContext & { user: NonNullable<ServerAuthContext["user"]> };
      serviceSupabase: NonNullable<ReturnType<typeof tryCreateServiceClient>>;
      season: Season;
      config: PickemConfig;
    }
  | { ok: false; response: NextResponse }
> {
  const auth = await getServerAuthContext();
  if (!auth.user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Sign in with Discord to save picks." },
        { status: 401 }
      ),
    };
  }
  if (auth.isBanned) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Account suspended." },
        { status: 403 }
      ),
    };
  }
  if (PICKEMS_ADMIN_ONLY && !auth.isAdmin) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Pick'ems is currently in admin preview." },
        { status: 403 }
      ),
    };
  }
  if (!checkPickemWriteRateLimit(auth.user.id)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Too many updates. Wait a moment and try again." },
        { status: 429 }
      ),
    };
  }

  const serviceSupabase = tryCreateServiceClient();
  if (!serviceSupabase) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Server configuration unavailable." },
        { status: 500 }
      ),
    };
  }

  const [seasonRes, cfgRes] = await Promise.all([
    serviceSupabase
      .from("seasons")
      .select("*")
      .eq("id", seasonId)
      .maybeSingle(),
    serviceSupabase
      .from("pickem_configs")
      .select("*")
      .eq("season_id", seasonId)
      .maybeSingle(),
  ]);

  const season = seasonRes.data as Season | null;
  if (!season) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Season not found." },
        { status: 404 }
      ),
    };
  }
  const isDraftSandbox = !season.is_active && !season.is_archived;
  if (isDraftSandbox && !auth.isAdmin) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Season not available." },
        { status: 403 }
      ),
    };
  }
  if (season.is_archived) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Season is archived." },
        { status: 409 }
      ),
    };
  }

  const features = resolveSeasonFeatures(season);
  if (!features.pickems) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Pick'ems are not enabled for this season." },
        { status: 403 }
      ),
    };
  }

  const config = normalizePickemConfig(
    seasonId,
    cfgRes.data as Partial<PickemConfig> | null
  );

  return {
    ok: true,
    auth: auth as ServerAuthContext & {
      user: NonNullable<ServerAuthContext["user"]>;
    },
    serviceSupabase,
    season,
    config,
  };
}
