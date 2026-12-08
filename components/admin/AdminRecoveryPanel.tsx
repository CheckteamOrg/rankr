"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Archive,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import type { Season } from "@/types/database";
import type {
  RecoveryEntityType,
  RecoverySnapshotSummary,
} from "@/utils/adminRecoverySnapshots";

interface SnapshotListItem {
  id: string;
  entity_type: RecoveryEntityType;
  entity_id: string;
  entity_name: string;
  league_id: string | null;
  summary: Partial<RecoverySnapshotSummary> | null;
  restored_at: string | null;
  created_at: string;
}

interface AdminRecoveryPanelProps {
  isSiteAdmin: boolean;
  selectedSeason: Season | null;
  refreshKey: number;
  onRestored: () => Promise<void>;
  onStatusMsg: (msg: string) => void;
}

const ENTITY_BADGE: Record<RecoveryEntityType, { label: string; cls: string }> =
  {
    league: {
      label: "LEAGUE",
      cls: "bg-[#ff4d3d]/20 text-[#ffb3ad] border-[#ff6b5e]/40",
    },
    season: {
      label: "SEASON",
      cls: "bg-[#ff9800]/20 text-[#ffd27a] border-[#ff9800]/40",
    },
    division: {
      label: "DIVISION",
      cls: "bg-[#c89b3c]/20 text-[#f0c020] border-[#c89b3c]/40",
    },
    edition: {
      label: "EDITION",
      cls: "bg-[#3b82f6]/20 text-[#93c5fd] border-[#3b82f6]/40",
    },
    team: {
      label: "TEAM",
      cls: "bg-[#10b981]/20 text-[#6ee7b7] border-[#10b981]/40",
    },
    manual_season_backup: {
      label: "MANUAL BACKUP",
      cls: "bg-[#22c55e]/20 text-[#86efac] border-[#22c55e]/40",
    },
    stats_data_backup: {
      label: "STATS BACKUP",
      cls: "bg-[#38bdf8]/20 text-[#7dd3fc] border-[#38bdf8]/40",
    },
  };

function formatSummary(s: Partial<RecoverySnapshotSummary> | null): string {
  if (!s) return "";
  const parts: string[] = [];
  if (s.seasons) parts.push(`${s.seasons} season${s.seasons === 1 ? "" : "s"}`);
  if (s.divisions)
    parts.push(`${s.divisions} div${s.divisions === 1 ? "" : "s"}`);
  if (s.editions) parts.push(`${s.editions} ed${s.editions === 1 ? "" : "s"}`);
  if (s.teams) parts.push(`${s.teams} team${s.teams === 1 ? "" : "s"}`);
  if (s.rankingsLinked)
    parts.push(
      `${s.rankingsLinked} ranking${s.rankingsLinked === 1 ? "" : "s"} linked`
    );
  return parts.join(" · ");
}

export function AdminRecoveryPanel({
  isSiteAdmin,
  selectedSeason,
  refreshKey,
  onRestored,
  onStatusMsg,
}: AdminRecoveryPanelProps) {
  const [snapshots, setSnapshots] = useState<SnapshotListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [panelReceipt, setPanelReceipt] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const backupSeasonId = selectedSeason?.id ?? "";

  const loadSnapshots = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/snapshots?scope=config");
      const json = (await res.json().catch(() => null)) as {
        snapshots?: SnapshotListItem[];
        migrationRequired?: boolean;
        error?: string;
      } | null;
      if (res.ok && json) {
        setSnapshots(json.snapshots ?? []);
        setMigrationRequired(Boolean(json.migrationRequired));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshots();
  }, [loadSnapshots, refreshKey]);

  async function handleManualBackup() {
    if (!backupSeasonId) return;
    setCreatingBackup(true);
    setPanelReceipt(null);
    try {
      const res = await fetch("/api/admin/snapshots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "backup_season",
          seasonId: backupSeasonId,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!res.ok) {
        const msg = `Backup failed: ${json?.error ?? "Request failed"}`;
        setPanelReceipt({ ok: false, message: msg });
        onStatusMsg(msg);
        return;
      }
      const msg = `Created structural recovery snapshot for ${selectedSeason?.name ?? "season"} (config, divisions, editions, teams, rosters, schedules & ranking links).`;
      setPanelReceipt({ ok: true, message: msg });
      onStatusMsg(msg);
      await loadSnapshots();
    } finally {
      setCreatingBackup(false);
    }
  }

  async function handleRestore(snap: SnapshotListItem) {
    if (
      !window.confirm(
        `Restore ${snap.entity_type.replace(/_/g, " ")} "${snap.entity_name}" with its exact original IDs and re-link published rankings/stats?`
      )
    ) {
      return;
    }
    setBusyId(snap.id);
    setPanelReceipt(null);
    try {
      const res = await fetch("/api/admin/snapshots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore", snapshotId: snap.id }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!res.ok) {
        const msg = `Restore failed: ${json?.error ?? "Request failed"}`;
        setPanelReceipt({ ok: false, message: msg });
        onStatusMsg(msg);
        return;
      }
      const msg = `Restored "${snap.entity_name}" with original IDs and re-linked published content.`;
      setPanelReceipt({ ok: true, message: msg });
      onStatusMsg(msg);
      await onRestored();
      await loadSnapshots();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDownloadJson(snap: SnapshotListItem) {
    setBusyId(snap.id);
    try {
      const res = await fetch(
        `/api/admin/snapshots?download=${encodeURIComponent(snap.id)}`
      );
      const json = (await res.json().catch(() => null)) as {
        snapshot?: unknown;
        error?: string;
      } | null;
      if (!res.ok || !json?.snapshot) {
        onStatusMsg(`Download failed: ${json?.error ?? "Request failed"}`);
        return;
      }
      const blob = new Blob([JSON.stringify(json.snapshot, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeName = snap.entity_name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      a.download = `${snap.entity_type}-${safeName || "snapshot"}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusyId(null);
    }
  }

  async function handlePurge(snap: SnapshotListItem) {
    if (
      !window.confirm(
        `Permanently purge recovery snapshot for "${snap.entity_name}"?`
      )
    ) {
      return;
    }
    setBusyId(snap.id);
    try {
      const res = await fetch("/api/admin/snapshots", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshotId: snap.id }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        const msg = `Purge failed: ${json?.error ?? "Request failed"}`;
        setPanelReceipt({ ok: false, message: msg });
        onStatusMsg(msg);
        return;
      }
      setSnapshots((prev) => prev.filter((s) => s.id !== snap.id));
      const msg = `Purged structural snapshot for "${snap.entity_name}".`;
      setPanelReceipt({ ok: true, message: msg });
      onStatusMsg(msg);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="xp-panel p-3 sm:p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-white/10 pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Archive className="w-4 h-4 text-[#f0c020]" />
          <h3 className="font-bold text-xs uppercase text-[#f0c020]">
            Structural Season Recovery &amp; Backups
          </h3>
          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white/5 text-[#c7c5b8] border border-white/15">
            Setup &amp; Roster Structure
          </span>
          <span className="text-[11px] text-[#a6a89e]">
            ({snapshots.length})
          </span>
        </div>

        <div className="flex items-center gap-2">
          {selectedSeason && (
            <button
              type="button"
              disabled={creatingBackup || !backupSeasonId || migrationRequired}
              onClick={() => void handleManualBackup()}
              className="xp-btn xp-btn-primary text-xs flex-1 sm:flex-initial justify-center"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>
                {creatingBackup
                  ? "Creating Snapshot..."
                  : `Snapshot ${selectedSeason.name} Now`}
              </span>
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadSnapshots()}
            className="xp-btn text-xs shrink-0"
            title="Refresh recovery snapshots"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="xp-inset px-3 py-2 text-[11px] text-[#c7c5b8] space-y-1 border border-white/10">
        <div>
          <strong className="text-[#86efac]">Backed up here:</strong> Season
          format/settings, Divisions, Content Editions, Teams, Rosters/Alts,
          Schedules, and links to published Rankings (also auto-saved before any
          structural deletion).
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong className="text-[#f0c020]">Not touched here:</strong> Raw
            per-game match stats rows and champion select drafts. To back up or
            restore match stats, use{" "}
            <strong className="text-[#f0ede0]">
              Stats Management &rarr; Stage 4: Publish &amp; Safety
            </strong>
            .
          </span>
          <Link
            href="/admin/stats"
            className="xp-btn text-[10px] px-2 py-0.5 border-[#c89b3c]/70 text-[#f0c020] shrink-0"
          >
            <span>Open Stats Management</span>
            <ExternalLink className="w-3 h-3" />
          </Link>
        </div>
      </div>

      {panelReceipt && (
        <div
          className={`xp-inset px-3 py-2 text-xs flex items-center justify-between gap-2 border ${
            panelReceipt.ok
              ? "bg-[#22c55e]/10 border-[#22c55e]/40 text-[#86efac]"
              : "bg-[#ff4d3d]/10 border-[#ff4d3d]/40 text-[#ffb3ad]"
          }`}
        >
          <span className="flex items-center gap-2">
            {panelReceipt.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{panelReceipt.message}</span>
          </span>
          <button
            type="button"
            onClick={() => setPanelReceipt(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {migrationRequired ? (
        <div className="xp-inset border border-[#f0c020]/40 bg-[#f0c020]/10 px-3 py-2 flex items-center gap-2 text-xs text-[#f0c020]">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>
            Run migration{" "}
            <code className="font-mono font-bold">
              supabase/migrations/043_admin_recovery_snapshots.sql
            </code>{" "}
            in the Supabase SQL Editor to enable 1-click Undo &amp; Recovery
            Backups.
          </span>
        </div>
      ) : snapshots.length === 0 ? (
        <div className="xp-inset p-3 text-xs text-[#a6a89e]">
          No recovery snapshots yet. Automatic snapshots are saved before any
          League, Season, Division, Edition, or Team deletion, or you can
          create a manual season checkpoint above.
        </div>
      ) : (
        <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
          {snapshots.map((snap) => {
            const badge = ENTITY_BADGE[snap.entity_type] ?? {
              label: snap.entity_type.toUpperCase(),
              cls: "bg-white/10 text-[#e8e6dc] border-white/20",
            };
            const summaryText = formatSummary(snap.summary);
            const isBusy = busyId === snap.id;

            return (
              <div
                key={snap.id}
                className="xp-inset px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 border whitespace-nowrap shrink-0 ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                    <span className="font-bold text-[#e8e6dc] truncate">
                      {snap.entity_name}
                    </span>
                    {snap.restored_at && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 bg-[#22c55e]/15 text-[#86efac] border border-[#22c55e]/30 whitespace-nowrap shrink-0">
                        RESTORED
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#a6a89e]">
                    {new Date(snap.created_at).toLocaleString()}
                    {summaryText ? ` · ${summaryText}` : ""}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 w-full sm:w-auto shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleRestore(snap)}
                    className="xp-btn xp-btn-primary text-[11px] px-2.5 py-1 flex-1 sm:flex-none justify-center"
                    title="Restore with exact original UUIDs and re-link content"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{isBusy ? "Restoring..." : "Restore"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDownloadJson(snap)}
                    className="xp-btn text-[11px] px-2 py-1"
                    title="Download JSON snapshot"
                  >
                    <Download className="w-3 h-3" />
                  </button>
                  {isSiteAdmin && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handlePurge(snap)}
                      className="xp-btn xp-btn-danger text-[11px] px-2 py-1"
                      title="Permanently purge this snapshot"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
