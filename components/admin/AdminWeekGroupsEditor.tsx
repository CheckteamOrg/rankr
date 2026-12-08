"use client";

import React, { useEffect, useState } from "react";
import { Calendar, CheckCircle2, Plus, Save, Sparkles, Trash2, X, XCircle } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import type { StatsWeekGroup } from "@/types/database";
import { deriveWeekGroupsFromSchedule } from "@/utils/weeklySpotlight";

interface AdminWeekGroupsEditorProps {
  seasonId: string;
  initialGroups: StatsWeekGroup[] | null | undefined;
  onSaved?: (groups: StatsWeekGroup[] | null) => void;
  standalone?: boolean;
}

interface EditableRow {
  label: string;
  stage: "regular" | "playoffs";
  roundsText: string;
}

function toEditable(groups: StatsWeekGroup[] | null | undefined): EditableRow[] {
  return (groups ?? []).map((g) => ({
    label: g.label,
    stage: g.stage === "playoffs" ? "playoffs" : "regular",
    roundsText: (g.rounds ?? []).join(", "),
  }));
}

export function AdminWeekGroupsEditor({
  seasonId,
  initialGroups,
  onSaved,
  standalone = false,
}: AdminWeekGroupsEditorProps) {
  const [rows, setRows] = useState<EditableRow[]>(() =>
    toEditable(initialGroups)
  );
  const [sourceMode, setSourceMode] = useState<"custom" | "auto">(
    initialGroups && initialGroups.length > 0 ? "custom" : "auto"
  );
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [msgTone, setMsgTone] = useState<"success" | "error" | "info">("success");

  useEffect(() => {
    let cancelled = false;
    if (initialGroups && initialGroups.length > 0) {
      setRows(toEditable(initialGroups));
      setSourceMode("custom");
      return;
    }
    setSourceMode("auto");
    async function loadDerived() {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("season_matches")
        .select("stage, round_number, scheduled_at")
        .eq("season_id", seasonId);
      if (cancelled || error) return;
      const derived = deriveWeekGroupsFromSchedule(
        (data ?? []) as {
          stage: string;
          round_number: number;
          scheduled_at: string | null;
        }[]
      );
      if (!cancelled) {
        setRows(toEditable(derived));
      }
    }
    void loadDerived();
    return () => {
      cancelled = true;
    };
  }, [seasonId, initialGroups]);

  async function handleAutoFill() {
    setBusy(true);
    setMsg(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("season_matches")
        .select("stage, round_number, scheduled_at")
        .eq("season_id", seasonId);
      if (error) {
        setMsgTone("error");
        setMsg(`Schedule lookup failed: ${error.message}`);
        return;
      }
      const derived = deriveWeekGroupsFromSchedule(
        (data ?? []) as {
          stage: string;
          round_number: number;
          scheduled_at: string | null;
        }[]
      );
      if (derived.length === 0) {
        setMsgTone("info");
        setMsg("No scheduled matches found to auto-fill.");
        return;
      }
      setRows(toEditable(derived));
      setMsgTone("info");
      setMsg(`Loaded ${derived.length} week group(s) from schedule. Click Save Weeks to lock in.`);
    } finally {
      setBusy(false);
    }
  }

  async function handleSave() {
    setBusy(true);
    setMsg(null);
    try {
      const parsed: StatsWeekGroup[] = [];
      for (const r of rows) {
        const label = r.label.trim();
        const rounds = r.roundsText
          .split(/[\s,]+/)
          .map((x) => Number(x.trim()))
          .filter((n) => Number.isInteger(n) && n > 0);
        if (!label || rounds.length === 0) continue;
        parsed.push({
          label,
          stage: r.stage,
          rounds: [...new Set(rounds)].sort((a, b) => a - b),
        });
      }
      const payload = parsed.length > 0 ? parsed : null;
      const supabase = createClient();
      const { error } = await supabase
        .from("seasons")
        .update({ stats_week_groups: payload })
        .eq("id", seasonId);
      if (error) {
        setMsgTone("error");
        setMsg(`Save failed: ${error.message}`);
        return;
      }
      await fetch("/api/admin/revalidate-stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seasonId, scope: "all" }),
      }).catch(() => {});
      onSaved?.(payload);
      setSourceMode(payload ? "custom" : "auto");
      setMsgTone("success");
      setMsg(
        payload
          ? `Saved ${payload.length} custom week group(s) and refreshed /stats Players of the Week cache.`
          : "Cleared custom week groups — /stats is now using automatic schedule grouping."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={
        standalone
          ? "space-y-2.5"
          : "mt-3 pt-3 border-t border-white/10 space-y-2"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-[#f0c020]">
          <Calendar className="w-3.5 h-3.5" />
          <span className={standalone ? "uppercase tracking-wider" : ""}>
            {standalone
              ? "Week Groupings (Team Hub & Players of the Week)"
              : "Stat Week Groupings (Players of the Week Override)"}
          </span>
          {standalone && (
            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white/5 text-[#c7c5b8] border border-white/15">
              Season-Wide
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={handleAutoFill}
            className="xp-btn text-[11px] py-1 px-2"
            title="Derive week groups from scheduled match dates"
          >
            <Sparkles className="w-3 h-3 text-[#f0c020]" />
            <span>Auto-Fill from Schedule</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              setRows((prev) => [
                ...prev,
                {
                  label: `Week ${prev.length + 1}`,
                  stage: "regular",
                  roundsText: "",
                },
              ])
            }
            className="xp-btn text-[11px] py-1 px-2"
          >
            <Plus className="w-3 h-3" />
            <span>Add Week</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleSave}
            className="xp-btn xp-btn-primary text-[11px] py-1 px-2"
          >
            <Save className="w-3 h-3" />
            <span>{busy ? "Saving & updating /stats..." : "Save Weeks"}</span>
          </button>
        </div>
      </div>

      <p className="text-[11px] text-[#a6a89e]">
        {sourceMode === "auto" && rows.length > 0 ? (
          <>
            Showing active schedule-derived week groupings (not yet saved as a
            custom override). Controls how rounds group into Weeks on{" "}
            <strong className="text-[#f0ede0]">Team Hub</strong> and{" "}
            <strong className="text-[#f0ede0]">Players of the Week</strong> on{" "}
            <code>/stats</code>. Edit any row and click{" "}
            <strong className="text-[#f0ede0]">Save Weeks</strong> to lock in
            custom groupings.
          </>
        ) : (
          <>
            Optional override for rescheduled games or multi-round Bo1 weeks
            (e.g. <code>Week 1 → 1, 2, 3</code>). Controls how rounds group into
            Weeks on <strong className="text-[#f0ede0]">Team Hub</strong> and{" "}
            <strong className="text-[#f0ede0]">Players of the Week</strong> on{" "}
            <code>/stats</code>. Leave empty to auto-group by schedule dates.
          </>
        )}
      </p>

      {rows.length > 0 && (
        <div className="space-y-1.5">
          <div className="hidden sm:grid sm:grid-cols-[1fr_130px_1fr_34px] gap-1.5 text-[10px] font-bold uppercase tracking-wide text-[#a6a89e] px-0.5">
            <span>Week / Award Label</span>
            <span>Stage</span>
            <span>Round Numbers (comma-separated)</span>
            <span />
          </div>
          {rows.map((row, idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 sm:grid-cols-[1fr_130px_1fr_auto] gap-1.5 items-center"
            >
              <input
                type="text"
                value={row.label}
                onChange={(e) =>
                  setRows((prev) =>
                    prev.map((r, i) =>
                      i === idx ? { ...r, label: e.target.value } : r
                    )
                  )
                }
                placeholder="Week 1"
                className="w-full xp-inset text-xs py-1 px-2"
              />
              <select
                value={row.stage}
                onChange={(e) =>
                  setRows((prev) =>
                    prev.map((r, i) =>
                      i === idx
                        ? {
                            ...r,
                            stage:
                              e.target.value === "playoffs"
                                ? "playoffs"
                                : "regular",
                          }
                        : r
                    )
                  )
                }
                className="w-full xp-inset text-xs py-1 px-2"
              >
                <option value="regular">Regular</option>
                <option value="playoffs">Playoffs</option>
              </select>
              <input
                type="text"
                value={row.roundsText}
                onChange={(e) =>
                  setRows((prev) =>
                    prev.map((r, i) =>
                      i === idx ? { ...r, roundsText: e.target.value } : r
                    )
                  )
                }
                placeholder="Rounds (e.g. 1, 2, 3)"
                className="w-full xp-inset text-xs py-1 px-2"
              />
              <button
                type="button"
                onClick={() =>
                  setRows((prev) => prev.filter((_, i) => i !== idx))
                }
                className="xp-btn text-[#ff857a] text-xs py-1 px-2"
                title="Remove week group"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {msg && (
        <div
          className={`xp-inset px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2 border ${
            msgTone === "error"
              ? "bg-[#ff4d3d]/10 border-[#ff4d3d]/40 text-[#ffb3ad]"
              : msgTone === "info"
              ? "bg-[#f0c020]/10 border-[#f0c020]/40 text-[#f0c020]"
              : "bg-[#22c55e]/10 border-[#22c55e]/40 text-[#86efac]"
          }`}
        >
          <span className="flex items-center gap-1.5">
            {msgTone === "error" ? (
              <XCircle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{msg}</span>
          </span>
          <button
            type="button"
            onClick={() => setMsg(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
