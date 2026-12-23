"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock,
  Lock,
  MessageSquare,
  Save,
  Sparkles,
} from "lucide-react";
import type {
  CrystalBallCategory,
  CrystalBallQuestion,
  PickemConfig,
} from "@/types/database";
import {
  scoreSingleCrystalBallPick,
  type CrystalBallQuestionSummary,
} from "@/utils/pickemsCrystalBall";
import type { PickemCrystalBallOption } from "@/utils/pickemsServer";

interface CrystalBallPanelProps {
  seasonId: string;
  isLoggedIn: boolean;
  config: PickemConfig;
  questions: CrystalBallQuestion[];
  summaries: Record<string, CrystalBallQuestionSummary>;
  lockState: { locked: boolean; reason: string | null; locksAtMs: number | null };
  teamOptions: PickemCrystalBallOption[];
  playerOptions: PickemCrystalBallOption[];
  championOptions: PickemCrystalBallOption[];
  initialPicks: Record<string, { pickedValue: string; pickedLabel: string }>;
  onSaved: () => void;
}

const CATEGORY_ORDER: Array<{ key: CrystalBallCategory; label: string }> = [
  { key: "standings", label: "Final Standings" },
  { key: "team", label: "Championship" },
  { key: "award", label: "Season Awards" },
  { key: "player_stat", label: "Player Stat Leaders" },
  { key: "champion_meta", label: "Champion Meta" },
];

function formatPointsBadge(q: CrystalBallQuestion): string {
  const cfg = q.points_config ?? {};
  if (Array.isArray(cfg.podium)) {
    return `${cfg.podium.join("/")} pts`;
  }
  const val = cfg.anyMatch ?? cfg.exact ?? 2;
  return `${val} pt${val === 1 ? "" : "s"}`;
}

export function CrystalBallPanel({
  seasonId,
  isLoggedIn,
  config,
  questions,
  summaries,
  lockState,
  teamOptions,
  playerOptions,
  championOptions,
  initialPicks,
  onSaved,
}: CrystalBallPanelProps) {
  const storageKey = `rankr:pickems:cbDraft:${seasonId}`;
  const [drafts, setDrafts] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const [qId, p] of Object.entries(initialPicks)) {
      init[qId] = p.pickedValue;
    }
    return init;
  });
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    const next: Record<string, string> = {};
    const restored = new Set<string>();
    for (const [qId, p] of Object.entries(initialPicks)) {
      next[qId] = p.pickedValue;
    }
    if (!lockState.locked) {
      try {
        const raw = sessionStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Record<string, string>;
          for (const [qId, val] of Object.entries(parsed)) {
            if (val) {
              next[qId] = val;
              restored.add(qId);
            }
          }
          if (isLoggedIn) sessionStorage.removeItem(storageKey);
        }
      } catch {
        // ignore
      }
    }
    setDrafts(next);
    setDirtyIds(restored);
    setFeedback(null);
  }, [initialPicks, lockState.locked, isLoggedIn, storageKey]);

  const grouped = useMemo(() => {
    return CATEGORY_ORDER.map((cat) => ({
      ...cat,
      items: questions.filter((q) => q.category === cat.key),
    })).filter((g) => g.items.length > 0);
  }, [questions]);

  const userTotals = useMemo(() => {
    let official = 0;
    let projected = 0;
    const isFinalized = Boolean(config.crystal_ball_finalized_at);
    for (const q of questions) {
      const val = drafts[q.id];
      if (!val) continue;
      const ans = summaries[q.id]?.answer;
      const pts = scoreSingleCrystalBallPick(q, ans, val);
      projected += pts;
      if (isFinalized || ans?.source === "manual_override") {
        official += pts;
      }
    }
    return { official, projected };
  }, [questions, drafts, summaries, config.crystal_ball_finalized_at]);

  function getOptionsForQuestion(
    q: CrystalBallQuestion
  ): PickemCrystalBallOption[] {
    if (q.answer_type === "team" || q.answer_type === "standings_rank") {
      return teamOptions;
    }
    if (q.answer_type === "champion") {
      return championOptions;
    }
    if (q.role_filter) {
      const filtered = playerOptions.filter(
        (p) => p.role?.toLowerCase() === q.role_filter?.toLowerCase()
      );
      return filtered.length > 0 ? filtered : playerOptions;
    }
    return playerOptions;
  }

  function handleChange(questionId: string, value: string) {
    setFeedback(null);
    setDrafts((prev) => {
      const next = { ...prev, [questionId]: value };
      if (!isLoggedIn) {
        try {
          sessionStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // ignore
        }
      }
      return next;
    });
    setDirtyIds((prev) => new Set(prev).add(questionId));
  }

  async function handleSave() {
    const picksToSave = Array.from(dirtyIds)
      .filter((id) => Boolean(drafts[id]))
      .map((questionId) => ({
        questionId,
        pickedValue: drafts[questionId],
      }));
    if (picksToSave.length === 0) return;

    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/pickems/crystal-ball", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seasonId, picks: picksToSave }),
      });
      const json = (await res.json()) as { savedCount?: number; error?: string };
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: json.error ?? "Failed to save Crystal Ball.",
        });
        return;
      }
      setDirtyIds(new Set());
      setFeedback({
        type: "ok",
        text: `Saved ${json.savedCount ?? picksToSave.length} prediction${(json.savedCount ?? picksToSave.length) === 1 ? "" : "s"}.`,
      });
      onSaved();
    } catch {
      setFeedback({
        type: "err",
        text: "Network error while saving Crystal Ball.",
      });
    } finally {
      setSaving(false);
    }
  }

  if (questions.length === 0) {
    return (
      <div className="xp-panel p-6 text-center text-xs text-[#a6a89e]">
        No Crystal Ball predictions configured for this season yet.
      </div>
    );
  }

  const answeredCount = questions.filter((q) => Boolean(drafts[q.id])).length;
  const dirtyCount = Array.from(dirtyIds).filter((id) => Boolean(drafts[id])).length;

  return (
    <div className="space-y-4">
      {/* Summary bar */}
      <div className="xp-panel p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-bold text-[#e8e5d8]">
            {answeredCount}/{questions.length} answered
          </span>
          <span className="text-[#9be85a] font-bold">
            {userTotals.official} pts
          </span>
          {!config.crystal_ball_finalized_at && (
            <span className="text-[#ffe57f]">
              Projected: {userTotals.projected} pts
            </span>
          )}
        </div>
        <div>
          {lockState.locked ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black/40 border border-white/15 text-[11px] text-[#a6a89e] font-bold">
              <Lock className="w-3 h-3" />
              {lockState.reason ?? "Locked"}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#2d5a3f]/50 border border-[#7cd438]/35 text-[11px] text-[#c7f5a3] font-bold">
              <Clock className="w-3 h-3" />
              Open
            </span>
          )}
        </div>
      </div>

      {/* Category sections */}
      {grouped.map((group) => (
        <div key={group.key} className="xp-panel p-3 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-1.5">
            {group.label}
          </h3>

          <div className="divide-y divide-white/8">
            {group.items.map((q) => {
              const summary = summaries[q.id];
              const options = getOptionsForQuestion(q);
              const val = drafts[q.id] ?? "";
              const qLocked = lockState.locked || q.is_locked;
              const earnedPts = val
                ? scoreSingleCrystalBallPick(q, summary?.answer, val)
                : 0;
              const selectedLabel =
                options.find((o) => o.value === val)?.label ??
                initialPicks[q.id]?.pickedLabel ??
                "";

              return (
                <div
                  key={q.id}
                  className="py-2 first:pt-0 last:pb-0 grid grid-cols-1 lg:grid-cols-12 gap-2 items-center"
                >
                  {/* Prompt + point value */}
                  <div className="lg:col-span-4 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#e8e5d8] truncate">
                        {q.prompt}
                      </span>
                      <span className="shrink-0 px-1.5 py-0.2 rounded bg-white/8 text-[10px] font-bold text-[#f0c020]">
                        {formatPointsBadge(q)}
                      </span>
                    </div>
                    {summary && summary.communityPickLabel && (
                      <div className="text-[10px] text-[#a6a89e] mt-0.5 truncate">
                        Community: {summary.communityPickLabel} (
                        {summary.communityPickPct}%)
                      </div>
                    )}
                  </div>

                  {/* Selection control */}
                  <div className="lg:col-span-4">
                    {qLocked ? (
                      <div className="xp-inset px-2.5 py-1.5 text-xs flex items-center justify-between gap-2">
                        <span
                          className={
                            selectedLabel
                              ? "font-bold text-[#e8e5d8] truncate"
                              : "text-[#a6a89e] italic"
                          }
                        >
                          {selectedLabel || "No pick"}
                        </span>
                        {earnedPts > 0 && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#7cd438]/20 border border-[#7cd438]/50 text-[#b5f279] text-[10px] font-bold shrink-0">
                            <Check className="w-3 h-3" />+{earnedPts}
                          </span>
                        )}
                      </div>
                    ) : (
                      <select
                        aria-label={q.prompt}
                        value={val}
                        onChange={(e) => handleChange(q.id, e.target.value)}
                        className="w-full xp-inset px-2 py-1.5 text-xs text-[#e8e5d8]"
                      >
                        <option value="">Select...</option>
                        {options.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.sublabel
                              ? `${opt.label} (${opt.sublabel})`
                              : opt.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Live Leader / Answer */}
                  <div className="lg:col-span-4 text-[11px] min-w-0">
                    {summary && summary.answer.tiers.length > 1 ? (
                      <div className="flex flex-wrap items-center lg:justify-end gap-1">
                        {summary.answer.tiers.map((tier) => {
                          const shown = tier.labels[0] ?? "";
                          const extra = tier.labels.length - 1;
                          return (
                            <span
                              key={tier.rank}
                              title={tier.labels.join(", ")}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] ${
                                tier.rank === 1
                                  ? "bg-[#f0c020]/15 border-[#f0c020]/45 text-[#ffe57f] font-bold"
                                  : "bg-black/35 border-white/12 text-[#c7c5b8]"
                              }`}
                            >
                              <span>
                                {tier.rank === 1
                                  ? "1st"
                                  : tier.rank === 2
                                  ? "2nd"
                                  : "3rd"}
                              </span>
                              <span className="truncate max-w-[115px]">
                                {shown}
                                {extra > 0 ? ` +${extra}` : ""}
                              </span>
                              {tier.metricDisplay && (
                                <span className="text-[#a6a89e]">
                                  ({tier.metricDisplay})
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between lg:justify-end gap-2">
                        <span className="text-[#a6a89e] shrink-0">
                          {summary?.answer.source === "manual_override"
                            ? "Official:"
                            : summary?.answer.source === "live_stats"
                            ? "Live:"
                            : "Answer:"}
                        </span>
                        <span className="text-[#e8e5d8] font-medium truncate text-right">
                          {summary?.answer.displaySummary ?? "TBD"}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {/* Save bar */}
      {(dirtyCount > 0 || feedback) && !lockState.locked && (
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
              <span className="text-[#ffe57f] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                {dirtyCount} unsaved prediction{dirtyCount === 1 ? "" : "s"}
              </span>
            )}
          </div>

          {dirtyCount > 0 &&
            (isLoggedIn ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="xp-btn xp-btn-gold text-xs font-bold"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? "Saving..." : "Save Crystal Ball"}</span>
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
