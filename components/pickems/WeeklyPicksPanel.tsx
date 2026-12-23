"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock,
  Flame,
  Lock,
  MessageSquare,
  Save,
  Sparkles,
  X,
} from "lucide-react";
import type { PickemConfig, SeasonMatch, Team } from "@/types/database";
import { LocalTimestamp } from "@/components/LocalTimestamp";
import {
  getValidSeriesScores,
  resolveScoringRules,
  type MatchCommunityConsensus,
  type PickemOutcomeTag,
  type ResolvedMatchOutcome,
} from "@/utils/pickemsScoring";

export interface LocalMatchPickDraft {
  pickedTeamId: string;
  pickedScoreA: number | null;
  pickedScoreB: number | null;
}

interface WeeklyPicksPanelProps {
  seasonId: string;
  seasonSlug: string;
  isLoggedIn: boolean;
  config: PickemConfig;
  matches: SeasonMatch[];
  teamsById: Map<string, Team>;
  teamRecordsById?: Record<string, { wins: number; losses: number; seed: number | null }>;
  outcomesByMatchId: Record<string, ResolvedMatchOutcome>;
  locksByMatchId: Record<
    string,
    { locked: boolean; reason: string | null; locksAtMs: number | null }
  >;
  consensusByMatchId: Record<string, MatchCommunityConsensus>;
  initialPicks: Record<string, LocalMatchPickDraft>;
  onSaved: () => void;
}

const DRAFT_STORAGE_PREFIX = "rankr:pickems:matchDraft:";

function formatCountdown(locksAtMs: number, nowMs: number): string {
  const diff = locksAtMs - nowMs;
  if (diff <= 0) return "Locked";
  const mins = Math.floor(diff / 60_000);
  const hrs = Math.floor(mins / 60);
  const days = Math.floor(hrs / 24);
  if (days >= 1) return `${days}d ${hrs % 24}h`;
  if (hrs >= 1) return `${hrs}h ${mins % 60}m`;
  return `${Math.max(1, mins)}m`;
}

function outcomeTagStyle(tag: PickemOutcomeTag): string {
  if (tag === "Major Upset") {
    return "bg-[#e84a1b]/25 border-[#e84a1b]/60 text-[#ffb094]";
  }
  if (tag === "Upset") {
    return "bg-[#f5a623]/20 border-[#f5a623]/55 text-[#ffd580]";
  }
  if (tag === "Toss-up") {
    return "bg-[#00b8c9]/15 border-[#00b8c9]/45 text-[#8ae9f2]";
  }
  return "bg-white/10 border-white/20 text-[#c7c5b8]";
}

export function WeeklyPicksPanel({
  seasonId,
  isLoggedIn,
  config,
  matches,
  teamsById,
  teamRecordsById = {},
  outcomesByMatchId,
  locksByMatchId,
  consensusByMatchId,
  initialPicks,
  onSaved,
}: WeeklyPicksPanelProps) {
  const storageKey = `${DRAFT_STORAGE_PREFIX}${seasonId}`;
  const rules = resolveScoringRules(config.scoring_rules);

  const [picks, setPicks] = useState<Record<string, LocalMatchPickDraft>>(
    initialPicks
  );
  const [dirtyMatchIds, setDirtyMatchIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Sync server initialPicks on season/division change & hydrate any guest draft
  useEffect(() => {
    const merged = { ...initialPicks };
    const restoredDirty = new Set<string>();
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, LocalMatchPickDraft>;
        for (const [mId, draft] of Object.entries(parsed)) {
          if (!locksByMatchId[mId]?.locked && draft?.pickedTeamId) {
            merged[mId] = draft;
            restoredDirty.add(mId);
          }
        }
        if (isLoggedIn) {
          sessionStorage.removeItem(storageKey);
        }
      }
    } catch {
      // ignore storage errors
    }
    setPicks(merged);
    setDirtyMatchIds(restoredDirty);
    setFeedback(null);
  }, [initialPicks, isLoggedIn, locksByMatchId, storageKey]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Group matches by stage + round
  const rounds = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        stage: "regular" | "playoffs";
        roundNumber: number;
        matches: SeasonMatch[];
        hasOpen: boolean;
      }
    >();

    const sorted = [...matches].sort((a, b) => {
      if (a.stage !== b.stage) return a.stage === "regular" ? -1 : 1;
      if (a.round_number !== b.round_number)
        return a.round_number - b.round_number;
      const tA = a.scheduled_at ? Date.parse(a.scheduled_at) : Number.MAX_SAFE_INTEGER;
      const tB = b.scheduled_at ? Date.parse(b.scheduled_at) : Number.MAX_SAFE_INTEGER;
      return tA - tB || a.id.localeCompare(b.id);
    });

    for (const m of sorted) {
      const key = `${m.stage}:${m.round_number}`;
      const existing = map.get(key);
      const isOpen = !locksByMatchId[m.id]?.locked;
      if (existing) {
        existing.matches.push(m);
        if (isOpen) existing.hasOpen = true;
      } else {
        map.set(key, {
          key,
          label:
            m.round_label?.trim() ||
            (m.stage === "playoffs"
              ? `Playoffs R${m.round_number}`
              : `Round ${m.round_number}`),
          stage: m.stage,
          roundNumber: m.round_number,
          matches: [m],
          hasOpen: isOpen,
        });
      }
    }
    return Array.from(map.values());
  }, [matches, locksByMatchId]);

  const defaultRoundKey = useMemo(() => {
    const firstOpen = rounds.find((r) => r.hasOpen);
    return firstOpen?.key ?? rounds[rounds.length - 1]?.key ?? "all";
  }, [rounds]);

  const [selectedRoundKey, setSelectedRoundKey] = useState<string>(defaultRoundKey);

  useEffect(() => {
    setSelectedRoundKey(defaultRoundKey);
  }, [defaultRoundKey]);

  const visibleRounds =
    selectedRoundKey === "all"
      ? rounds
      : rounds.filter((r) => r.key === selectedRoundKey);

  function selectWinner(match: SeasonMatch, teamId: string) {
    if (locksByMatchId[match.id]?.locked) return;
    setFeedback(null);
    setPicks((prev) => {
      const current = prev[match.id];
      const keepScore =
        current?.pickedTeamId === teamId ? current : undefined;
      const next: Record<string, LocalMatchPickDraft> = {
        ...prev,
        [match.id]: {
          pickedTeamId: teamId,
          pickedScoreA: keepScore?.pickedScoreA ?? null,
          pickedScoreB: keepScore?.pickedScoreB ?? null,
        },
      };
      if (!isLoggedIn) {
        try {
          sessionStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // ignore
        }
      }
      return next;
    });
    setDirtyMatchIds((prev) => new Set(prev).add(match.id));
  }

  function selectSeriesScore(
    match: SeasonMatch,
    winnerScore: number,
    loserScore: number
  ) {
    if (locksByMatchId[match.id]?.locked) return;
    const cur = picks[match.id];
    if (!cur?.pickedTeamId) return;
    const isTeamA = cur.pickedTeamId === match.team_a_id;
    const scoreA = isTeamA ? winnerScore : loserScore;
    const scoreB = isTeamA ? loserScore : winnerScore;
    setFeedback(null);
    setPicks((prev) => {
      const next = {
        ...prev,
        [match.id]: {
          ...cur,
          pickedScoreA:
            cur.pickedScoreA === scoreA && cur.pickedScoreB === scoreB
              ? null
              : scoreA,
          pickedScoreB:
            cur.pickedScoreA === scoreA && cur.pickedScoreB === scoreB
              ? null
              : scoreB,
        },
      };
      if (!isLoggedIn) {
        try {
          sessionStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // ignore
        }
      }
      return next;
    });
    setDirtyMatchIds((prev) => new Set(prev).add(match.id));
  }

  async function handleSave() {
    const ids = Array.from(dirtyMatchIds).filter(
      (id) => !locksByMatchId[id]?.locked && picks[id]?.pickedTeamId
    );
    if (ids.length === 0) return;

    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/pickems/picks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seasonId,
          picks: ids.map((matchId) => ({
            matchId,
            pickedTeamId: picks[matchId].pickedTeamId,
            pickedScoreA: picks[matchId].pickedScoreA,
            pickedScoreB: picks[matchId].pickedScoreB,
          })),
        }),
      });
      const json = (await res.json()) as {
        savedCount?: number;
        lockedMatchIds?: string[];
        error?: string;
      };
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error ?? "Could not save picks." });
        return;
      }
      setDirtyMatchIds(new Set());
      const lockedNote =
        json.lockedMatchIds && json.lockedMatchIds.length > 0
          ? ` (${json.lockedMatchIds.length} already locked)`
          : "";
      setFeedback({
        type: "ok",
        text: `Saved ${json.savedCount ?? ids.length} pick${(json.savedCount ?? ids.length) === 1 ? "" : "s"}${lockedNote}.`,
      });
      onSaved();
    } catch {
      setFeedback({ type: "err", text: "Network error while saving picks." });
    } finally {
      setSaving(false);
    }
  }

  function handleSignInRedirect() {
    const next = window.location.pathname + window.location.search;
    window.location.href = `/api/auth/discord?next=${encodeURIComponent(next)}`;
  }

  if (matches.length === 0) {
    return (
      <div className="xp-panel p-6 text-center text-xs text-[#a6a89e]">
        No scheduled matches yet for this division.
      </div>
    );
  }

  const unsavedOpenCount = Array.from(dirtyMatchIds).filter(
    (id) => !locksByMatchId[id]?.locked && picks[id]?.pickedTeamId
  ).length;

  return (
    <div className="space-y-3">
      {/* Round selector + scoring legend */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {rounds.map((r) => {
            const active = selectedRoundKey === r.key;
            return (
              <button
                key={r.key}
                type="button"
                onClick={() => setSelectedRoundKey(r.key)}
                className={`px-2.5 py-1 rounded text-xs font-bold border transition ${
                  active
                    ? "bg-[#2d5a3f] border-[#f0c020] text-[#ffe57f]"
                    : "bg-[#1a221f] border-white/15 text-[#c7c5b8] hover:border-white/35"
                }`}
              >
                <span>{r.label}</span>
                {r.hasOpen && (
                  <span
                    className="ml-1.5 inline-block w-1.5 h-1.5 rounded-full bg-[#7cd438] align-middle"
                    aria-label="Open"
                  />
                )}
              </button>
            );
          })}
          {rounds.length > 1 && (
            <button
              type="button"
              onClick={() => setSelectedRoundKey("all")}
              className={`px-2.5 py-1 rounded text-xs font-bold border transition ${
                selectedRoundKey === "all"
                  ? "bg-[#2d5a3f] border-[#f0c020] text-[#ffe57f]"
                  : "bg-[#1a221f] border-white/15 text-[#a6a89e] hover:border-white/35"
              }`}
            >
              All Rounds
            </button>
          )}
        </div>

        <div className="text-[11px] text-[#a6a89e] flex items-center gap-2">
          <span>Winner: +{rules.matchWinner} pt</span>
          {rules.exactSeriesScore > 0 && (
            <span>· Exact Bo3/Bo5: +{rules.exactSeriesScore}</span>
          )}
        </div>
      </div>

      {/* Match cards */}
      <div className="space-y-4">
        {visibleRounds.map((round) => (
          <div key={round.key} className="space-y-2">
            {selectedRoundKey === "all" && (
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#f0c020] px-0.5">
                {round.label}
              </h3>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {round.matches.map((m) => {
                const teamA = m.team_a_id ? teamsById.get(m.team_a_id) ?? null : null;
                const teamB = m.team_b_id ? teamsById.get(m.team_b_id) ?? null : null;
                const lock = locksByMatchId[m.id] ?? {
                  locked: false,
                  reason: null,
                  locksAtMs: null,
                };
                const outcome = outcomesByMatchId[m.id];
                const consensus = consensusByMatchId[m.id];
                const pick = picks[m.id];
                const isDirty = dirtyMatchIds.has(m.id);
                const isSeries = (m.best_of ?? 1) > 1;
                const validScores = isSeries
                  ? getValidSeriesScores(m.best_of)
                  : [];

                const isWinnerCorrect =
                  outcome?.isCompleted && pick?.pickedTeamId
                    ? outcome.winnerTeamId === pick.pickedTeamId
                    : null;
                const isExactCorrect =
                  isWinnerCorrect &&
                  isSeries &&
                  pick?.pickedScoreA != null &&
                  pick?.pickedScoreB != null &&
                  outcome.scoreA === pick.pickedScoreA &&
                  outcome.scoreB === pick.pickedScoreB;

                return (
                  <div
                    key={m.id}
                    className={`xp-panel p-3 space-y-2.5 border ${
                      isWinnerCorrect === true
                        ? "border-[#7cd438]/50"
                        : isWinnerCorrect === false
                        ? "border-[#e84a1b]/40"
                        : isDirty
                        ? "border-[#f0c020]/60"
                        : "border-white/12"
                    }`}
                  >
                    {/* Card top meta */}
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5 text-[#a6a89e] min-w-0">
                        <span className="font-bold text-[#e8e5d8]">
                          Bo{m.best_of ?? 1}
                        </span>
                        {m.scheduled_at && (
                          <span className="truncate">
                            · <LocalTimestamp iso={m.scheduled_at} />
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {outcome?.isCompleted ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 text-[#e8e5d8] font-bold text-[10px]">
                            Final
                            {outcome.scoreA != null && outcome.scoreB != null
                              ? ` ${outcome.scoreA}-${outcome.scoreB}`
                              : ""}
                          </span>
                        ) : lock.locked ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/40 border border-white/15 text-[#a6a89e] font-bold text-[10px]">
                            <Lock className="w-2.5 h-2.5" />
                            Locked
                          </span>
                        ) : lock.locksAtMs ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#2d5a3f]/50 border border-[#7cd438]/35 text-[#c7f5a3] font-bold text-[10px]">
                            <Clock className="w-2.5 h-2.5" />
                            {formatCountdown(lock.locksAtMs, nowMs)}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-[#2d5a3f]/40 text-[#c7f5a3] font-bold text-[10px]">
                            Open
                          </span>
                        )}

                        {isWinnerCorrect === true && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#7cd438]/20 border border-[#7cd438]/55 text-[#b5f279] font-bold text-[10px]">
                            <Check className="w-3 h-3" />+
                            {rules.matchWinner +
                              (isExactCorrect ? rules.exactSeriesScore : 0)}
                          </span>
                        )}
                        {isWinnerCorrect === false && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#e84a1b]/20 border border-[#e84a1b]/50 text-[#ff9f87] font-bold text-[10px]">
                            <X className="w-3 h-3" />0
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Team choice buttons */}
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { team: teamA, id: m.team_a_id },
                        { team: teamB, id: m.team_b_id },
                      ].map(({ team, id }, sideIdx) => {
                        const isPicked = Boolean(id && pick?.pickedTeamId === id);
                        const isActualWinner = Boolean(
                          outcome?.isCompleted && id && outcome.winnerTeamId === id
                        );
                        const disabled = lock.locked || !id;

                        return (
                          <button
                            key={id ?? sideIdx}
                            type="button"
                            disabled={disabled}
                            onClick={() => id && selectWinner(m, id)}
                            className={`relative flex items-center gap-2 p-2 rounded border text-left transition min-w-0 ${
                              isPicked
                                ? isWinnerCorrect === false
                                  ? "bg-[#e84a1b]/15 border-[#e84a1b]/70 text-white"
                                  : "bg-[#2d5a3f]/65 border-[#f0c020] text-[#ffe57f] shadow-[0_0_0_1px_rgba(240,192,32,0.35)]"
                                : isActualWinner
                                ? "bg-[#7cd438]/10 border-[#7cd438]/40 text-[#e8e5d8]"
                                : "bg-[#121615]/80 border-white/12 text-[#e8e5d8] hover:border-white/35"
                            } ${disabled ? "cursor-default opacity-90" : "cursor-pointer"}`}
                          >
                            {team?.logo_url ? (
                              <img
                                src={team.logo_url}
                                alt={team.name}
                                className="w-7 h-7 object-contain shrink-0"
                              />
                            ) : (
                              <span className="w-7 h-7 rounded bg-white/10 shrink-0" />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold truncate">
                                {team?.name ?? "TBD"}
                              </div>
                              {isActualWinner ? (
                                <div className="text-[10px] text-[#9be85a] font-bold">
                                  Winner
                                </div>
                              ) : id && teamRecordsById[id] ? (
                                <div className="text-[10px] text-[#a6a89e] tabular-nums">
                                  {teamRecordsById[id].seed != null
                                    ? `#${teamRecordsById[id].seed} · `
                                    : ""}
                                  {teamRecordsById[id].wins}-{teamRecordsById[id].losses}
                                </div>
                              ) : null}
                            </div>
                            {isPicked && (
                              <Check className="w-3.5 h-3.5 text-[#f0c020] shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Optional Bo3/Bo5 score pills */}
                    {isSeries &&
                      rules.exactSeriesScore > 0 &&
                      pick?.pickedTeamId &&
                      validScores.length > 0 && (
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="text-[10px] text-[#a6a89e]">
                            Series score (+{rules.exactSeriesScore} bonus)
                          </span>
                          <div className="flex items-center gap-1">
                            {validScores.map(({ winnerScore, loserScore }) => {
                              const pickedIsA = pick.pickedTeamId === m.team_a_id;
                              const sA = pickedIsA ? winnerScore : loserScore;
                              const sB = pickedIsA ? loserScore : winnerScore;
                              const active =
                                pick.pickedScoreA === sA &&
                                pick.pickedScoreB === sB;
                              return (
                                <button
                                  key={`${winnerScore}-${loserScore}`}
                                  type="button"
                                  disabled={lock.locked}
                                  onClick={() =>
                                    selectSeriesScore(m, winnerScore, loserScore)
                                  }
                                  className={`px-2 py-0.5 rounded text-[11px] font-bold border transition ${
                                    active
                                      ? "bg-[#f0c020]/20 border-[#f0c020] text-[#ffe57f]"
                                      : "bg-[#121615] border-white/15 text-[#c7c5b8] hover:border-white/35"
                                  } ${lock.locked ? "opacity-70 cursor-default" : ""}`}
                                >
                                  {winnerScore}-{loserScore}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                    {/* Community Split Bar */}
                    {consensus && consensus.totalPicks > 0 && (
                      <div className="pt-1 border-t border-white/8 space-y-1">
                        {consensus.isSplitVisible ? (
                          <>
                            <div className="flex items-center justify-between text-[10px] text-[#a6a89e]">
                              <span>
                                {teamA?.name ?? "Team A"} {consensus.teamAPct}%
                              </span>
                              <div className="flex items-center gap-1.5">
                                {consensus.outcomeTag && (
                                  <span
                                    className={`px-1.5 py-0.2 rounded border text-[9px] font-bold uppercase ${outcomeTagStyle(
                                      consensus.outcomeTag
                                    )}`}
                                  >
                                    {consensus.outcomeTag === "Major Upset" && (
                                      <Flame className="w-2.5 h-2.5 inline mr-0.5" />
                                    )}
                                    {consensus.outcomeTag}
                                  </span>
                                )}
                                <span>
                                  {consensus.teamBPct}% {teamB?.name ?? "Team B"}
                                </span>
                              </div>
                            </div>
                            <div className="h-1.5 rounded-full overflow-hidden bg-black/50 flex">
                              <div
                                className="h-full bg-[#3ba55c] transition-all"
                                style={{ width: `${consensus.teamAPct}%` }}
                              />
                              <div
                                className="h-full bg-[#6b2d8b] transition-all"
                                style={{ width: `${consensus.teamBPct}%` }}
                              />
                            </div>
                          </>
                        ) : (
                          <div className="text-[10px] text-[#a6a89e] flex items-center justify-between">
                            <span>Community split reveals at {config.min_entries_for_split} picks or lock</span>
                            <span>{consensus.totalPicks} picked</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Feedback & Sticky Save Bar */}
      {(unsavedOpenCount > 0 || feedback) && (
        <div className="sticky bottom-3 z-20 xp-window px-3 py-2 flex flex-wrap items-center justify-between gap-2 shadow-2xl border-[#f0c020]/70">
          <div className="text-xs flex items-center gap-2">
            {feedback ? (
              <span
                className={
                  feedback.type === "ok"
                    ? "text-[#9be85a] font-bold"
                    : "text-[#ff857a] font-bold"
                }
              >
                {feedback.text}
              </span>
            ) : (
              <span className="text-[#ffe57f] font-bold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                {unsavedOpenCount} unsaved pick
                {unsavedOpenCount === 1 ? "" : "s"}
              </span>
            )}
          </div>

          {unsavedOpenCount > 0 &&
            (isLoggedIn ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="xp-btn xp-btn-gold text-xs font-bold"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? "Saving..." : "Save Picks"}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignInRedirect}
                className="xp-btn xp-btn-discord text-xs font-bold"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Sign in with Discord to save</span>
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
