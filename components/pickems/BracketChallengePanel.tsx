"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock,
  Crown,
  Lock,
  MessageSquare,
  RotateCcw,
  Save,
  Users,
  X,
} from "lucide-react";
import type {
  DivisionPlayoffBracket,
  PickemBracketSlotPick,
  PickemConfig,
  PlayoffBracketMatchSlot,
  Team,
} from "@/types/database";
import { HorizontalScrollContainer } from "@/components/HorizontalScrollContainer";
import {
  applyBracketSlotPick,
  getSlotPoints,
  gradeBracketPick,
  resolveBracketEntrants,
  type BracketCommunityOdds,
} from "@/utils/pickemsBracketEngine";

interface BracketChallengePanelProps {
  seasonId: string;
  divisionScope: string;
  isLoggedIn: boolean;
  config: PickemConfig;
  bracket: DivisionPlayoffBracket | null;
  teamsById: Map<string, Team>;
  actualBracketWinners: Record<string, string | null>;
  bracketOdds: BracketCommunityOdds;
  bracketLock: { locked: boolean; reason: string | null; locksAtMs: number | null };
  initialPicks: Record<string, PickemBracketSlotPick>;
  onSaved: () => void;
}

const DRAFT_STORAGE_PREFIX = "rankr:pickems:bracketDraft:";

export function BracketChallengePanel({
  seasonId,
  divisionScope,
  isLoggedIn,
  config,
  bracket,
  teamsById,
  actualBracketWinners,
  bracketOdds,
  bracketLock,
  initialPicks,
  onSaved,
}: BracketChallengePanelProps) {
  const storageKey = `${DRAFT_STORAGE_PREFIX}${seasonId}:${divisionScope}`;
  const [picks, setPicks] =
    useState<Record<string, PickemBracketSlotPick>>(initialPicks);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showOdds, setShowOdds] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    let next = { ...initialPicks };
    let restored = false;
    if (!bracketLock.locked) {
      try {
        const raw = sessionStorage.getItem(storageKey);
        if (raw) {
          next = JSON.parse(raw) as Record<string, PickemBracketSlotPick>;
          restored = true;
          if (isLoggedIn) sessionStorage.removeItem(storageKey);
        }
      } catch {
        // ignore
      }
    }
    setPicks(next);
    setDirty(restored);
    setFeedback(null);
  }, [initialPicks, bracketLock.locked, isLoggedIn, storageKey]);

  const entrants = useMemo(() => {
    if (!bracket) return {};
    const effectivePicks: Record<string, PickemBracketSlotPick> =
      bracketLock.locked && Object.keys(picks).length === 0
        ? Object.fromEntries(
            Object.entries(actualBracketWinners)
              .filter(([, w]) => Boolean(w))
              .map(([slotId, w]) => [slotId, { winnerTeamId: w! }])
          )
        : picks;
    return resolveBracketEntrants(bracket, effectivePicks);
  }, [bracket, picks, bracketLock.locked, actualBracketWinners]);

  const graded = useMemo(
    () =>
      bracket
        ? gradeBracketPick({
            bracket,
            actualWinnersBySlot: actualBracketWinners,
            userPicks: picks,
            scoringRules: config.scoring_rules,
          })
        : null,
    [bracket, actualBracketWinners, picks, config.scoring_rules]
  );

  const columns = useMemo(() => {
    if (!bracket) return { upper: [], lower: [], finals: [] };
    const isDouble = bracket.format.includes("double");

    const groupByRound = (slots: PlayoffBracketMatchSlot[]) => {
      const map = new Map<number, { label: string; slots: PlayoffBracketMatchSlot[] }>();
      for (const s of slots) {
        const cur = map.get(s.roundOrder);
        if (cur) cur.slots.push(s);
        else map.set(s.roundOrder, { label: s.roundLabel, slots: [s] });
      }
      return Array.from(map.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, val]) => val);
    };

    if (!isDouble) {
      return {
        upper: groupByRound(bracket.matches),
        lower: [],
        finals: [],
      };
    }

    const upperSlots = bracket.matches.filter(
      (m) => m.bracketSide === "upper" || !m.bracketSide
    );
    const lowerSlots = bracket.matches.filter((m) => m.bracketSide === "lower");
    const finalSlots = bracket.matches.filter(
      (m) => m.bracketSide === "grand_finals"
    );

    return {
      upper: groupByRound(upperSlots),
      lower: groupByRound(lowerSlots),
      finals: groupByRound(finalSlots),
    };
  }, [bracket]);

  if (!bracket) {
    return (
      <div className="xp-panel p-6 text-center text-xs text-[#a6a89e]">
        Playoff bracket is not set up yet for this division.
      </div>
    );
  }

  const pickedCount = Object.keys(picks).length;
  const totalSlots = bracket.matches.length;
  const championTeam = graded?.championTeamId
    ? teamsById.get(graded.championTeamId) ?? null
    : null;

  function handleSlotClick(slotId: string, teamId: string) {
    if (bracketLock.locked || !bracket) return;
    setFeedback(null);
    const next = applyBracketSlotPick(bracket, picks, slotId, teamId);
    setPicks(next);
    setDirty(true);
    if (!isLoggedIn) {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  }

  function handleReset() {
    if (bracketLock.locked) return;
    setPicks({});
    setDirty(true);
    setFeedback(null);
  }

  async function handleSave() {
    if (bracketLock.locked) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/pickems/bracket", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seasonId,
          divisionScope,
          picks,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setFeedback({ type: "err", text: json.error ?? "Failed to save bracket." });
        return;
      }
      setDirty(false);
      setFeedback({ type: "ok", text: "Bracket saved." });
      onSaved();
    } catch {
      setFeedback({ type: "err", text: "Network error while saving bracket." });
    } finally {
      setSaving(false);
    }
  }

  function renderSlotCard(slot: PlayoffBracketMatchSlot) {
    const e = entrants[slot.id] ?? { slotId: slot.id, teamAId: null, teamBId: null };
    const pickedWinnerId = picks[slot.id]?.winnerTeamId ?? null;
    const slotGrade = graded?.slots[slot.id];
    const pts = getSlotPoints(slot, bracket!, config.scoring_rules);
    const slotOdds = bracketOdds.slotWinnerPctBySlotId[slot.id] ?? {};

    return (
      <div
        key={slot.id}
        className={`xp-panel p-2 w-56 shrink-0 space-y-1.5 border ${
          slotGrade?.status === "correct"
            ? "border-[#7cd438]/55"
            : slotGrade?.status === "busted"
            ? "border-[#e84a1b]/45"
            : "border-white/15"
        }`}
      >
        <div className="flex items-center justify-between text-[10px] text-[#a6a89e]">
          <span className="font-bold truncate">{slot.label}</span>
          <span className="shrink-0 font-bold text-[#f0c020]">
            {slotGrade?.status === "correct"
              ? `+${slotGrade.pointsAwarded}`
              : `${pts} pts`}
          </span>
        </div>

        {[e.teamAId, e.teamBId].map((teamId, idx) => {
          const team = teamId ? teamsById.get(teamId) ?? null : null;
          const isPicked = Boolean(teamId && pickedWinnerId === teamId);
          const isActual = Boolean(
            teamId && actualBracketWinners[slot.id] === teamId
          );
          const pct = teamId ? slotOdds[teamId] : undefined;
          const disabled = bracketLock.locked || !teamId;

          return (
            <button
              key={`${slot.id}-${idx}`}
              type="button"
              disabled={disabled}
              onClick={() => teamId && handleSlotClick(slot.id, teamId)}
              className={`w-full flex items-center gap-2 px-2 py-1.5 rounded border text-left transition ${
                isPicked
                  ? slotGrade?.status === "busted"
                    ? "bg-[#e84a1b]/15 border-[#e84a1b]/60 text-[#ffb094] line-through"
                    : "bg-[#2d5a3f]/75 border-[#f0c020] text-[#ffe57f]"
                  : isActual
                  ? "bg-[#7cd438]/12 border-[#7cd438]/40 text-[#e8e5d8]"
                  : "bg-[#121615]/85 border-white/10 text-[#e8e5d8] hover:border-white/30"
              } ${disabled ? "cursor-default opacity-80" : "cursor-pointer"}`}
            >
              {team?.logo_url ? (
                <img
                  src={team.logo_url}
                  alt={team.name}
                  className="w-5 h-5 object-contain shrink-0"
                />
              ) : (
                <span className="w-5 h-5 rounded bg-white/10 shrink-0" />
              )}
              <span className="text-xs font-bold truncate flex-1">
                {team?.name ?? "TBD"}
              </span>
              {showOdds && pct != null && (
                <span className="text-[10px] text-[#a6a89e] shrink-0">
                  {pct}%
                </span>
              )}
              {isPicked && slotGrade?.status === "correct" && (
                <Check className="w-3.5 h-3.5 text-[#9be85a] shrink-0" />
              )}
              {isPicked && slotGrade?.status === "busted" && (
                <X className="w-3.5 h-3.5 text-[#ff857a] shrink-0" />
              )}
              {isPicked && slotGrade?.status === "pending" && (
                <Check className="w-3.5 h-3.5 text-[#f0c020] shrink-0" />
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Top status bar */}
      <div className="xp-panel p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-bold text-[#e8e5d8]">
            {pickedCount}/{totalSlots} picks
          </span>
          {graded && (
            <>
              <span className="text-[#9be85a] font-bold">
                {graded.earnedPoints} pts
              </span>
              <span className="text-[#a6a89e]">
                Max: {graded.maxPossiblePoints}
              </span>
            </>
          )}
          {championTeam && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#f0c020]/15 border border-[#f0c020]/45 text-[#ffe57f] font-bold text-[11px]">
              <Crown className="w-3 h-3" />
              {championTeam.name}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {bracketOdds.totalBrackets > 0 && (
            <button
              type="button"
              onClick={() => setShowOdds((v) => !v)}
              className={`xp-btn text-[11px] px-2 py-1 ${
                showOdds ? "xp-btn-primary" : ""
              }`}
            >
              <Users className="w-3 h-3" />
              <span>Community %</span>
            </button>
          )}
          {!bracketLock.locked && pickedCount > 0 && (
            <button
              type="button"
              onClick={handleReset}
              className="xp-btn text-[11px] px-2 py-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
          {bracketLock.locked ? (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-black/40 border border-white/15 text-[11px] text-[#a6a89e] font-bold">
              <Lock className="w-3 h-3" />
              {bracketLock.reason ?? "Locked"}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#2d5a3f]/50 border border-[#7cd438]/35 text-[11px] text-[#c7f5a3] font-bold">
              <Clock className="w-3 h-3" />
              Click teams to advance
            </span>
          )}
        </div>
      </div>

      {/* Upper Bracket (+ Finals if double elim) */}
      <HorizontalScrollContainer>
        <div className="flex items-stretch gap-5 pb-2 min-w-max">
          {columns.upper.map((col, idx) => (
            <div key={`u-${idx}`} className="flex flex-col gap-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#f0c020] px-1">
                {col.label}
              </div>
              <div className="flex-1 flex flex-col justify-around gap-3">
                {col.slots.map(renderSlotCard)}
              </div>
            </div>
          ))}
          {columns.finals.map((col, idx) => (
            <div key={`gf-${idx}`} className="flex flex-col gap-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#ffe57f] px-1 flex items-center gap-1">
                <Crown className="w-3 h-3" />
                {col.label}
              </div>
              <div className="flex-1 flex flex-col justify-around gap-3">
                {col.slots.map(renderSlotCard)}
              </div>
            </div>
          ))}
        </div>
      </HorizontalScrollContainer>

      {/* Lower Bracket (double elimination only) */}
      {columns.lower.length > 0 && (
        <div className="pt-2 border-t border-white/10 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#a6a89e]">
            Lower Bracket
          </div>
          <HorizontalScrollContainer>
            <div className="flex items-stretch gap-5 pb-2 min-w-max">
              {columns.lower.map((col, idx) => (
                <div key={`l-${idx}`} className="flex flex-col gap-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#c7c5b8] px-1">
                    {col.label}
                  </div>
                  <div className="flex-1 flex flex-col justify-around gap-3">
                    {col.slots.map(renderSlotCard)}
                  </div>
                </div>
              ))}
            </div>
          </HorizontalScrollContainer>
        </div>
      )}

      {/* Community Champion Picks strip */}
      {bracketOdds.totalBrackets > 0 && (
        <div className="xp-panel p-2.5 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-bold text-[#a6a89e]">
            Community Champion Picks ({bracketOdds.totalBrackets}):
          </span>
          {Object.entries(bracketOdds.championPctByTeamId)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([teamId, pct]) => {
              const t = teamsById.get(teamId);
              return (
                <span
                  key={teamId}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black/35 border border-white/10 text-[#e8e5d8]"
                >
                  {t?.logo_url && (
                    <img
                      src={t.logo_url}
                      alt=""
                      className="w-3.5 h-3.5 object-contain"
                    />
                  )}
                  <span className="font-bold">{t?.name ?? "Team"}</span>
                  <span className="text-[#f0c020]">{pct}%</span>
                </span>
              );
            })}
        </div>
      )}

      {/* Save bar */}
      {(dirty || feedback) && !bracketLock.locked && (
        <div className="sticky bottom-3 z-20 xp-window px-3 py-2 flex flex-wrap items-center justify-between gap-2 shadow-2xl border-[#f0c020]/70">
          <div className="text-xs font-bold">
            {feedback ? (
              <span
                className={
                  feedback.type === "ok" ? "text-[#9be85a]" : "text-[#ff857a]"
                }
              >
                {feedback.text}
              </span>
            ) : (
              <span className="text-[#ffe57f]">
                Unsaved bracket ({pickedCount}/{totalSlots} slots)
              </span>
            )}
          </div>
          {dirty &&
            (isLoggedIn ? (
              <button
                type="button"
                disabled={saving || pickedCount === 0}
                onClick={() => void handleSave()}
                className="xp-btn xp-btn-gold text-xs font-bold"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? "Saving..." : "Save Bracket"}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const next = window.location.pathname + window.location.search;
                  window.location.href = `/api/auth/discord?next=${encodeURIComponent(next)}`;
                }}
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
