"use client";

import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useState,
} from "react";
import {
  Calendar,
  CheckCircle2,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import type { StatsWeekGroup } from "@/types/database";
import {
  deriveWeekGroupsFromSchedule,
  resolveWeekGroupsForDivision,
} from "@/utils/weeklySpotlight";

export interface AdminWeekGroupsEditorHandle {
  save: () => Promise<boolean>;
}

interface AdminWeekGroupsEditorProps {
  seasonId: string;
  initialGroups: StatsWeekGroup[] | null | undefined;
  onSaved?: (groups: StatsWeekGroup[] | null) => void;
  standalone?: boolean;
  hideSaveButton?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  divisions?: { id: string; name: string }[];
  activeDivId?: string;
  activeDivName?: string;
  scheduleMatches?: {
    division_id?: string | null;
    stage: string;
    round_number: number;
    round_label?: string | null;
    scheduled_at: string | null;
  }[];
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

export const AdminWeekGroupsEditor = forwardRef<
  AdminWeekGroupsEditorHandle,
  AdminWeekGroupsEditorProps
>(function AdminWeekGroupsEditor(
  {
    seasonId,
    initialGroups,
    onSaved,
    standalone = false,
    hideSaveButton = false,
    onDirtyChange,
    divisions = [],
    activeDivId,
    activeDivName,
    scheduleMatches,
  },
  ref
) {
  const isMultiDiv = divisions.length > 1 && Boolean(activeDivId);

  const initialResolved = resolveWeekGroupsForDivision(
    initialGroups,
    isMultiDiv ? activeDivId : null
  );

  const [rows, setRows] = useState<EditableRow[]>(() =>
    toEditable(initialResolved)
  );
  const [baselineJson, setBaselineJson] = useState<string>(() =>
    JSON.stringify(toEditable(initialResolved))
  );
  const [sourceMode, setSourceMode] = useState<"custom" | "auto">(
    initialResolved.length > 0 ? "custom" : "auto"
  );
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [msgTone, setMsgTone] = useState<"success" | "error" | "info">(
    "success"
  );

  const isDirty = JSON.stringify(rows) !== baselineJson;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    let cancelled = false;
    const resolved = resolveWeekGroupsForDivision(
      initialGroups,
      isMultiDiv ? activeDivId : null
    );
    if (resolved.length > 0) {
      const nextRows = toEditable(resolved);
      setRows(nextRows);
      setBaselineJson(JSON.stringify(nextRows));
      setSourceMode("custom");
      return;
    }
    setSourceMode("auto");

    if (scheduleMatches && scheduleMatches.length > 0) {
      const scoped = isMultiDiv
        ? scheduleMatches.filter((m) => m.division_id === activeDivId)
        : scheduleMatches;
      const derived = deriveWeekGroupsFromSchedule(scoped);
      const nextRows = toEditable(derived);
      setRows(nextRows);
      setBaselineJson(JSON.stringify(nextRows));
      return;
    }

    async function loadDerived() {
      const supabase = createClient();
      let query = supabase
        .from("season_matches")
        .select("division_id, stage, round_number, round_label, scheduled_at")
        .eq("season_id", seasonId);
      if (isMultiDiv && activeDivId) {
        query = query.eq("division_id", activeDivId);
      }
      const { data, error } = await query;
      if (cancelled || error) return;
      const derived = deriveWeekGroupsFromSchedule(
        (data ?? []) as {
          division_id?: string | null;
          stage: string;
          round_number: number;
          round_label?: string | null;
          scheduled_at: string | null;
        }[]
      );
      if (!cancelled) {
        const nextRows = toEditable(derived);
        setRows(nextRows);
        setBaselineJson(JSON.stringify(nextRows));
      }
    }
    void loadDerived();
    return () => {
      cancelled = true;
    };
  }, [seasonId, activeDivId, isMultiDiv, initialGroups, scheduleMatches]);

  async function handleAutoFill() {
    setBusy(true);
    setMsg(null);
    try {
      const supabase = createClient();
      let query = supabase
        .from("season_matches")
        .select("division_id, stage, round_number, round_label, scheduled_at")
        .eq("season_id", seasonId);
      if (isMultiDiv && activeDivId) {
        query = query.eq("division_id", activeDivId);
      }
      const { data, error } = await query;
      if (error) {
        setMsgTone("error");
        setMsg(`Schedule lookup failed: ${error.message}`);
        return;
      }
      const derived = deriveWeekGroupsFromSchedule(
        (data ?? []) as {
          division_id?: string | null;
          stage: string;
          round_number: number;
          round_label?: string | null;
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
      setMsg(
        `Loaded ${derived.length} week group(s) from schedule. Click ${
          hideSaveButton ? "Save Schedule above" : "Save Weeks"
        } to lock in.`
      );
    } finally {
      setBusy(false);
    }
  }

  function handleCopyFromDivision(srcDivId: string) {
    if (!srcDivId) return;
    const srcDiv = divisions.find((d) => d.id === srcDivId);
    const srcName = srcDiv?.name ?? "selected division";
    const fromSaved = resolveWeekGroupsForDivision(initialGroups, srcDivId);
    let sourceGroups = fromSaved;
    if (sourceGroups.length === 0 && scheduleMatches) {
      sourceGroups = deriveWeekGroupsFromSchedule(
        scheduleMatches.filter((m) => m.division_id === srcDivId)
      );
    }
    if (sourceGroups.length === 0) {
      setMsgTone("info");
      setMsg(`No week groupings found for ${srcName} to copy.`);
      return;
    }
    setRows(toEditable(sourceGroups));
    setMsgTone("info");
    setMsg(
      `Copied ${sourceGroups.length} week group(s) from ${srcName}. Click ${
        hideSaveButton ? "Save Schedule above" : "Save Weeks"
      } to apply.`
    );
  }

  async function handleSave(): Promise<boolean> {
    setBusy(true);
    setMsg(null);
    try {
      const parsedForActive: StatsWeekGroup[] = [];
      for (const r of rows) {
        const label = r.label.trim();
        const rounds = r.roundsText
          .split(/[\s,]+/)
          .map((x) => Number(x.trim()))
          .filter((n) => Number.isInteger(n) && n > 0);
        if (!label || rounds.length === 0) continue;
        parsedForActive.push({
          label,
          stage: r.stage,
          rounds: [...new Set(rounds)].sort((a, b) => a - b),
          ...(isMultiDiv && activeDivId ? { divisionId: activeDivId } : {}),
        });
      }

      let payload: StatsWeekGroup[] | null;
      if (isMultiDiv && activeDivId) {
        const existing = initialGroups ?? [];
        const otherExplicit = existing.filter(
          (g) => g.divisionId && g.divisionId !== activeDivId
        );
        const legacyUnscoped = existing.filter((g) => !g.divisionId);
        const preservedOther: StatsWeekGroup[] = [...otherExplicit];
        if (legacyUnscoped.length > 0) {
          const explicitDivIds = new Set(
            otherExplicit.map((g) => g.divisionId).filter(Boolean)
          );
          for (const d of divisions) {
            if (d.id === activeDivId || explicitDivIds.has(d.id)) continue;
            for (const g of legacyUnscoped) {
              preservedOther.push({ ...g, divisionId: d.id });
            }
          }
        }
        const merged = [...preservedOther, ...parsedForActive];
        payload = merged.length > 0 ? merged : null;
      } else {
        payload = parsedForActive.length > 0 ? parsedForActive : null;
      }

      const supabase = createClient();
      const { error } = await supabase
        .from("seasons")
        .update({ stats_week_groups: payload })
        .eq("id", seasonId);
      if (error) {
        setMsgTone("error");
        setMsg(`Save failed: ${error.message}`);
        return false;
      }
      await fetch("/api/admin/revalidate-stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seasonId, scope: "all" }),
      }).catch(() => {});
      onSaved?.(payload);
      const savedEditable = toEditable(parsedForActive);
      setRows(savedEditable);
      setBaselineJson(JSON.stringify(savedEditable));
      setSourceMode(parsedForActive.length > 0 ? "custom" : "auto");
      setMsgTone("success");
      const scopeLabel =
        isMultiDiv && activeDivName ? ` for ${activeDivName}` : "";
      setMsg(
        parsedForActive.length > 0
          ? `Saved ${parsedForActive.length} week group(s)${scopeLabel} and refreshed /stats cache.`
          : `Cleared custom week groups${scopeLabel} — using automatic schedule grouping.`
      );
      return true;
    } finally {
      setBusy(false);
    }
  }

  useImperativeHandle(ref, () => ({
    save: handleSave,
  }));

  return (
    <div
      className={
        standalone
          ? "space-y-3"
          : "mt-3 pt-3 border-t border-white/10 space-y-2"
      }
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 ${
          standalone ? "border-b border-white/10 pb-2" : ""
        }`}
      >
        <div className="flex items-center gap-2">
          <Calendar
            className={
              standalone
                ? "w-4 h-4 text-[#f0c020]"
                : "w-3.5 h-3.5 text-[#f0c020]"
            }
          />
          {standalone ? (
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#f0c020]">
              Week Groupings
            </h3>
          ) : (
            <span className="text-xs font-bold text-[#f0c020]">
              Week Groupings
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {isMultiDiv && (
            <select
              value=""
              disabled={busy}
              onChange={(e) => {
                handleCopyFromDivision(e.target.value);
                e.target.value = "";
              }}
              className="xp-inset px-2 py-1 text-[11px]"
              title="Copy week groupings from another division in this season"
            >
              <option value="">Copy groupings from...</option>
              {divisions
                .filter((d) => d.id !== activeDivId)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    Copy from {d.name}
                  </option>
                ))}
            </select>
          )}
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
          {!hideSaveButton && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSave()}
              className="xp-btn xp-btn-primary text-[11px] py-1 px-2"
            >
              <Save className="w-3 h-3" />
              <span>{busy ? "Saving & updating /stats..." : "Save Weeks"}</span>
            </button>
          )}
        </div>
      </div>

      <p className="text-[11px] text-[#a6a89e]">
        {sourceMode === "auto" && rows.length > 0 ? (
          <>
            Showing schedule-derived groupings
            {isMultiDiv && activeDivName ? ` for ${activeDivName}` : ""} (not
            yet saved). Groups multiple rounds or matches into a single Week /
            Stat Edition for{" "}
            <strong className="text-[#f0ede0]">Schedules</strong> and{" "}
            <strong className="text-[#f0ede0]">Players of the Week</strong> on{" "}
            <code>/stats</code>. Edit any row and click{" "}
            <strong className="text-[#f0ede0]">
              {hideSaveButton ? "Save Schedule" : "Save Weeks"}
            </strong>{" "}
            to lock in.
          </>
        ) : (
          <>
            Group rounds or matches into a single Week / Stat Edition (e.g.{" "}
            <code>Week 1 → 1, 2, 3</code>) for{" "}
            <strong className="text-[#f0ede0]">Schedules</strong> and{" "}
            <strong className="text-[#f0ede0]">Players of the Week</strong> on{" "}
            <code>/stats</code>, regardless of when games were played. Leave
            empty to auto-group from schedule dates.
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
});
