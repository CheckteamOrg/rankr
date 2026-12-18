"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  Megaphone,
  RefreshCw,
  ShieldCheck,
  Swords,
  Users,
  XCircle,
} from "lucide-react";
import { RetroWindow } from "@/components/RetroWindow";
import {
  MatchDraftForm,
  type MatchDraftPrefill,
} from "@/components/stats/MatchDraftForm";
import { StatsDataHubPanel } from "@/components/stats/StatsDataHubPanel";
import { sanitizeExternalUrl } from "@/utils/sanitizeUrl";
import type { DraftImportSummary } from "@/utils/draftImporter";
import type {
  DraftIntegrityIssue,
  IncompleteDataGame,
  UnrosteredSheetPlayer,
} from "@/utils/leagueStats";
import type { AggregatedPlayerStats } from "@/utils/riotStatsAggregation";

const MIGRATION_SQL = `create table if not exists public.riot_player_stats (
  player_key text primary key,
  riot_id text not null,
  puuid text,
  season_id uuid references public.seasons(id) on delete set null,
  division_id uuid references public.divisions(id) on delete set null,
  team_id uuid references public.teams(id) on delete set null,
  role text,
  solo_tier text,
  solo_rank text,
  solo_lp integer,
  solo_wins integer,
  solo_losses integer,
  matches jsonb not null default '[]'::jsonb,
  sync_error text,
  synced_at timestamptz not null default now()
);
alter table public.riot_player_stats enable row level security;
create policy "Admins can manage riot_player_stats" on public.riot_player_stats for all
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true));`;

export interface AdminControlsSheetSummary {
  rowCount: number;
  matchCount: number;
  fetchedAt?: string;
  unrosteredPlayers: UnrosteredSheetPlayer[];
  missingDraftGames: { gameId: string; matchLabel: string }[];
  incompleteDataGames: IncompleteDataGame[];
  draftIntegrityIssues: DraftIntegrityIssue[];
  activeOverrideGameIds?: string[];
  bouncedBackGameIds?: string[];
}

export interface RefreshSyncReport {
  refreshedAt: string;
  prevGames: number;
  nextGames: number;
  prevRows: number;
  nextRows: number;
  prevIncomplete: number;
  nextIncomplete: number;
  activeOverridesCount: number;
  bouncedBackCount: number;
}

type AdminStage = "sync" | "match_data" | "drafts" | "publish";

interface StatsAdminControlsProps {
  isSiteAdmin?: boolean;
  seasonId: string | null;
  seasonName?: string;
  statsProvider?: "google_sheet" | "supabase_native" | "none";
  ddVersion: string;
  missingTable: boolean;
  sheetData: AdminControlsSheetSummary | null;
  sheetLoading: boolean;
  sheetError: string | null;
  setSheetError: (err: string | null) => void;
  lastRefreshReport?: RefreshSyncReport | null;
  onDismissRefreshReport?: () => void;
  importingDrafts: boolean;
  draftImportResult: DraftImportSummary | null;
  setDraftImportResult: (res: DraftImportSummary | null) => void;
  showIncompleteDetails: boolean;
  setShowIncompleteDetails: React.Dispatch<React.SetStateAction<boolean>>;
  missingDataPlayers: AggregatedPlayerStats[];
  statsNotice: string | null;
  noticeDraft: string;
  setNoticeDraft: (next: string) => void;
  savingNotice: boolean;
  noticeError: string | null;
  noticeSuccess?: string | null;
  onDismissNoticeSuccess?: () => void;
  onOpenUnrosteredModal: () => void;
  onImportMissingDrafts: (draftUrls?: string[]) => void;
  onRefreshSheet: () => void;
  onSaveNotice: (nextNotice: string | null) => void;
}

function formatDelta(prev: number, next: number, unit: string): string {
  const diff = next - prev;
  if (diff === 0) return `${next} ${unit} (unchanged)`;
  return `${next} ${unit} (${diff > 0 ? `+${diff}` : diff})`;
}

export function StatsAdminControls({
  isSiteAdmin = true,
  seasonId,
  seasonName = "Selected Season",
  statsProvider = "google_sheet",
  ddVersion,
  missingTable,
  sheetData,
  sheetLoading,
  sheetError,
  setSheetError,
  lastRefreshReport,
  onDismissRefreshReport,
  importingDrafts,
  draftImportResult,
  setDraftImportResult,
  showIncompleteDetails,
  setShowIncompleteDetails,
  missingDataPlayers,
  statsNotice,
  noticeDraft,
  setNoticeDraft,
  savingNotice,
  noticeError,
  noticeSuccess,
  onDismissNoticeSuccess,
  onOpenUnrosteredModal,
  onImportMissingDrafts,
  onRefreshSheet,
  onSaveNotice,
}: StatsAdminControlsProps) {
  const [activeStage, setActiveStage] = useState<AdminStage>("sync");
  const [collapsed, setCollapsed] = useState(false);
  const [directDraftUrls, setDirectDraftUrls] = useState("");
  const [draftPrefill, setDraftPrefill] = useState<MatchDraftPrefill | null>(
    null
  );

  const matchCount = sheetData?.matchCount ?? 0;
  const rowCount = sheetData?.rowCount ?? 0;
  const missingDrafts = sheetData?.missingDraftGames ?? [];
  const incompleteGames = sheetData?.incompleteDataGames ?? [];
  const draftConflicts = sheetData?.draftIntegrityIssues ?? [];
  const unrosteredCount = sheetData?.unrosteredPlayers.length ?? 0;
  const activeOverrides = sheetData?.activeOverrideGameIds ?? [];
  const bouncedBackOverrides = sheetData?.bouncedBackGameIds ?? [];

  const draftCoveragePct =
    matchCount > 0
      ? Math.round(((matchCount - missingDrafts.length) / matchCount) * 100)
      : 100;

  const completenessSeverity: "error" | "warning" | "ok" =
    incompleteGames.length >= 3
      ? "error"
      : incompleteGames.length > 0
      ? "warning"
      : "ok";

  const draftsSeverity: "error" | "warning" | "ok" =
    draftConflicts.length > 0 ||
    missingDrafts.length >= 3 ||
    (matchCount > 0 && draftCoveragePct < 90)
      ? "error"
      : missingDrafts.length > 0
      ? "warning"
      : "ok";

  const severity: "error" | "warning" | "ok" =
    completenessSeverity === "error" || draftsSeverity === "error"
      ? "error"
      : matchCount === 0 ||
        completenessSeverity === "warning" ||
        draftsSeverity === "warning"
      ? "warning"
      : "ok";

  const healthBadge =
    severity === "error"
      ? {
          className:
            "bg-[#451717]/90 border-[#9e3535] text-[#ff857a]",
          label: "Action Required",
          Icon: XCircle,
        }
      : severity === "warning"
      ? {
          className:
            "bg-[#2a2210]/90 border-[#c89b3c]/60 text-[#f0c020]",
          label: "Needs Attention",
          Icon: AlertTriangle,
        }
      : {
          className:
            "bg-[#143320]/90 border-[#3a804d] text-[#7cd438]",
          label: "All Good",
          Icon: CheckCircle2,
        };
  const HealthIcon = healthBadge.Icon;

  const syncedTimeLabel = sheetData?.fetchedAt
    ? new Date(sheetData.fetchedAt).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })
    : null;

  const stages: {
    id: AdminStage;
    step: string;
    title: string;
    subtitle: string;
    tone: "ok" | "warn" | "err" | "neutral";
    Icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: "sync",
      step: "1",
      title: "Sync & Health",
      subtitle: `${matchCount} games · ${
        incompleteGames.length + missingDrafts.length + draftConflicts.length === 0
          ? "0 issues"
          : `${
              incompleteGames.length + missingDrafts.length + draftConflicts.length
            } to review`
      }`,
      tone:
        severity === "error"
          ? "err"
          : severity === "warning"
          ? "warn"
          : "ok",
      Icon: RefreshCw,
    },
    {
      id: "match_data",
      step: "2",
      title: "Match Data",
      subtitle:
        activeOverrides.length > 0
          ? `${activeOverrides.length} active override${
              activeOverrides.length === 1 ? "" : "s"
            }`
          : "CSV / Riot ID",
      tone: activeOverrides.length > 0 ? "warn" : "neutral",
      Icon: Database,
    },
    {
      id: "drafts",
      step: "3",
      title: "Drafts",
      subtitle:
        draftConflicts.length > 0
          ? `${draftConflicts.length} conflict${
              draftConflicts.length === 1 ? "" : "s"
            }`
          : `${draftCoveragePct}% covered`,
      tone:
        draftsSeverity === "error"
          ? "err"
          : draftsSeverity === "warning"
          ? "warn"
          : "ok",
      Icon: Swords,
    },
    {
      id: "publish",
      step: "4",
      title: "Notices & Backups",
      subtitle: statsNotice ? "● Notice live" : "Notice · Backups",
      tone: statsNotice ? "ok" : "neutral",
      Icon: ShieldCheck,
    },
  ];

  return (
    <>
      <RetroWindow
        title={
          isSiteAdmin
            ? "Stats Management — Admin"
            : "Stats Management — Operations"
        }
        theme="xp"
      >
        <div className="space-y-3">
          {/* Persistent 1-Row Header */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/admin"
                prefetch={false}
                className="xp-btn text-xs justify-center"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>
                  {isSiteAdmin
                    ? "Back to Admin Console"
                    : "Back to Operations Console"}
                </span>
              </Link>
              <span className="px-2 py-0.5 rounded bg-black/40 border border-white/10 text-[11px] text-[#f0ede0] font-semibold">
                {seasonName}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {sheetData && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border text-[11px] font-bold ${healthBadge.className}`}
                >
                  <HealthIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{healthBadge.label}</span>
                </span>
              )}
              {syncedTimeLabel && (
                <span className="text-[10px] text-[#a6a89e]">
                  Synced {syncedTimeLabel}
                </span>
              )}
              <button
                type="button"
                onClick={() => setCollapsed((v) => !v)}
                className="xp-btn text-[11px] !px-2 !py-1"
              >
                {collapsed ? (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>Expand</span>
                  </>
                ) : (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>Collapse</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {!collapsed && (
            <>
              {/* 4-Stage Chronological Pipeline Stepper */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                {stages.map((st) => {
                  const isActive = activeStage === st.id;
                  const StageIcon = st.Icon;
                  const subColor =
                    st.tone === "err"
                      ? "text-[#ff857a]"
                      : st.tone === "warn"
                      ? "text-[#f0c020]"
                      : st.tone === "ok"
                      ? "text-[#7cd438]"
                      : "text-[#a6a89e]";
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setActiveStage(st.id)}
                      className={`text-left p-2.5 rounded border transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#1c2822] border-[#f0c020] shadow-inner"
                          : "bg-black/30 border-white/10 hover:border-white/25 hover:bg-black/45"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={`text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1.5 ${
                            isActive ? "text-[#f0c020]" : "text-[#e8e5d8]"
                          }`}
                        >
                          <span
                            className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-black ${
                              isActive
                                ? "bg-[#f0c020] text-[#111]"
                                : "bg-white/10 text-[#c7c5b8]"
                            }`}
                          >
                            {st.step}
                          </span>
                          <span>{st.title}</span>
                        </span>
                        <StageIcon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive ? "text-[#f0c020]" : "text-[#8e9286]"
                          }`}
                        />
                      </div>
                      <div className={`mt-1 text-[10px] font-semibold truncate ${subColor}`}>
                        {st.subtitle}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Global Error Banner (if any) */}
              {sheetError && (
                <div className="p-2.5 bg-[#451717] border border-[#9e3535] rounded text-xs text-[#ff857a] font-bold flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{sheetError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSheetError(null)}
                    className="text-[10px] text-[#e8e5d8] hover:text-white shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* STAGE 1: SYNC & HEALTH CHECK */}
              {activeStage === "sync" && (
                <div className="p-3 bg-black/30 border border-white/10 rounded space-y-3">
                  {/* Primary Sync Action */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/10">
                    <div className="space-y-0.5">
                      <div className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020]">
                        Step 1 — Sync &amp; Refresh Live Stats
                      </div>
                      <p className="text-[11px] text-[#a6a89e]">
                        {statsProvider === "google_sheet"
                          ? "Pulls the latest rows from your connected Google Sheet tabs, merges any temporary DB overrides for incomplete games, updates the backup, and refreshes public /stats."
                          : "Reloads all ingested matches and drafts from the database and refreshes public /stats."}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={sheetLoading}
                      onClick={onRefreshSheet}
                      className="xp-btn xp-btn-primary text-xs shrink-0 justify-center disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          sheetLoading ? "animate-spin" : ""
                        }`}
                      />
                      <span>
                        {sheetLoading
                          ? "Syncing & Rebuilding Cache..."
                          : "Sync & Refresh Live Stats"}
                      </span>
                    </button>
                  </div>

                  {/* After-Sync Receipt Card */}
                  {lastRefreshReport && (
                    <div className="p-2.5 bg-[#143320]/80 border border-[#3a804d] rounded text-[11px] text-[#d5f5c6] space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#7cd438] flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Synced at{" "}
                            {new Date(
                              lastRefreshReport.refreshedAt
                            ).toLocaleTimeString()}{" "}
                            · Public /stats cache refreshed
                          </span>
                        </span>
                        {onDismissRefreshReport && (
                          <button
                            type="button"
                            onClick={onDismissRefreshReport}
                            className="text-[10px] text-[#a6a89e] hover:text-white"
                          >
                            Dismiss
                          </button>
                        )}
                      </div>
                      <div className="text-[10px] flex flex-wrap gap-x-3 gap-y-0.5 text-[#c7e9bc]">
                        <span>
                          {formatDelta(
                            lastRefreshReport.prevGames,
                            lastRefreshReport.nextGames,
                            "games"
                          )}
                        </span>
                        <span>·</span>
                        <span>
                          {formatDelta(
                            lastRefreshReport.prevRows,
                            lastRefreshReport.nextRows,
                            "rows"
                          )}
                        </span>
                        <span>·</span>
                        <span>
                          Incomplete:{" "}
                          {formatDelta(
                            lastRefreshReport.prevIncomplete,
                            lastRefreshReport.nextIncomplete,
                            "games"
                          )}
                        </span>
                        {lastRefreshReport.activeOverridesCount > 0 && (
                          <>
                            <span>·</span>
                            <span className="text-[#f0c020] font-semibold">
                              {lastRefreshReport.activeOverridesCount} temporary
                              override
                              {lastRefreshReport.activeOverridesCount === 1
                                ? ""
                                : "s"}{" "}
                              active
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Interactive Health Checklist */}
                  {sheetData && (
                    <div className="space-y-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e]">
                        Data Health Checklist ({matchCount} games · {rowCount}{" "}
                        rows loaded)
                      </div>

                      {/* 1. Match Completeness */}
                      <div
                        className={`p-2 rounded border text-[11px] space-y-1.5 ${
                          completenessSeverity === "error"
                            ? "bg-[#451717]/75 border-[#9e3535] text-[#ff857a]"
                            : completenessSeverity === "warning"
                            ? "bg-[#2a2210]/70 border-[#c89b3c]/50 text-[#f0c020]"
                            : "bg-black/25 border-white/10 text-[#c7c5b8]"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {completenessSeverity === "error" ? (
                              <XCircle className="w-3.5 h-3.5 shrink-0 text-[#ff857a]" />
                            ) : completenessSeverity === "warning" ? (
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#f0c020]" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#7cd438]" />
                            )}
                            <span>
                              <strong>Match Completeness:</strong>{" "}
                              {incompleteGames.length === 0
                                ? `All ${matchCount} games have complete stat fields.`
                                : `${incompleteGames.length} ${
                                    incompleteGames.length === 1
                                      ? "game has"
                                      : "games have"
                                  } missing fields (e.g. GDiff@15, Solo Kills, First Blood).`}
                            </span>
                          </div>
                          {incompleteGames.length > 0 && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setShowIncompleteDetails((v) => !v)
                                }
                                className="xp-btn !px-2 !py-0.5 text-[10px]"
                              >
                                {showIncompleteDetails
                                  ? "Hide Fields"
                                  : "Review Fields"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setActiveStage("match_data")}
                                className="xp-btn xp-btn-primary !px-2 !py-0.5 text-[10px]"
                              >
                                <span>Upload Override in Stage 2</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                        {showIncompleteDetails && incompleteGames.length > 0 && (
                          <div className="max-h-36 overflow-y-auto space-y-1 border-t border-white/10 pt-1.5 text-[10px] text-[#e8e5d8]">
                            {incompleteGames.map((g) => (
                              <div
                                key={g.gameId}
                                className="flex flex-wrap gap-x-2"
                              >
                                <span
                                  className={`font-bold ${
                                    completenessSeverity === "error"
                                      ? "text-[#ff857a]"
                                      : "text-[#f0c020]"
                                  }`}
                                >
                                  {g.matchLabel}
                                </span>
                                <span className="text-[#a6a89e]">
                                  ({g.gameId}):
                                </span>
                                <span>{g.issues.join(", ")}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* 2. Draft Coverage & Integrity */}
                      <div
                        className={`p-2 rounded border text-[11px] space-y-1 ${
                          draftsSeverity === "error"
                            ? "bg-[#451717]/75 border-[#9e3535] text-[#ff857a]"
                            : draftsSeverity === "warning"
                            ? "bg-[#2a2210]/70 border-[#c89b3c]/50 text-[#f0c020]"
                            : "bg-black/25 border-white/10 text-[#c7c5b8]"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {draftsSeverity === "error" ? (
                              <XCircle className="w-3.5 h-3.5 shrink-0 text-[#ff857a]" />
                            ) : draftsSeverity === "warning" ? (
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#f0c020]" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#7cd438]" />
                            )}
                            <span>
                              <strong>Draft Picks &amp; Bans:</strong>{" "}
                              {draftCoveragePct}% coverage (
                              {matchCount - missingDrafts.length}/{matchCount}{" "}
                              games)
                              {draftConflicts.length > 0
                                ? ` · ${draftConflicts.length} integrity conflict(s)`
                                : " · no duplicates/conflicts"}
                            </span>
                          </div>
                          {(missingDrafts.length > 0 ||
                            draftConflicts.length > 0) && (
                            <button
                              type="button"
                              onClick={() => setActiveStage("drafts")}
                              className="xp-btn xp-btn-primary !px-2 !py-0.5 text-[10px] shrink-0"
                            >
                              <span>Fix in Stage 3</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        {draftConflicts.length > 0 && (
                          <div className="pl-5 text-[10px] space-y-0.5">
                            {draftConflicts.map((d) => (
                              <div key={`${d.gameId}-${d.issue}`}>
                                • <strong>{d.matchLabel}</strong> ({d.gameId}):{" "}
                                {d.issue}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* 3. Roster Alignment */}
                      <div className="p-2 rounded border bg-black/25 border-white/10 text-[11px] text-[#c7c5b8] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Users className="w-3.5 h-3.5 shrink-0 text-[#f0c020]" />
                          <span>
                            <strong>Roster Alignment:</strong> {unrosteredCount}{" "}
                            unrostered sub/alt{" "}
                            {unrosteredCount === 1 ? "player" : "players"} ·{" "}
                            {missingDataPlayers.length} rostered{" "}
                            {missingDataPlayers.length === 1
                              ? "player"
                              : "players"}{" "}
                            with 0 games
                          </span>
                        </div>
                        {unrosteredCount > 0 && (
                          <button
                            type="button"
                            onClick={onOpenUnrosteredModal}
                            className="xp-btn !px-2 !py-0.5 text-[10px] shrink-0"
                          >
                            Review Unrostered ({unrosteredCount})
                          </button>
                        )}
                      </div>

                      {/* 4. Temporary Manual Overrides (Google Sheet seasons) */}
                      {activeOverrides.length > 0 && (
                        <div className="p-2 rounded border bg-[#2a2210]/60 border-[#c89b3c]/40 text-[11px] text-[#f0c020] space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold">
                              Temporary Manual Overrides:{" "}
                              {activeOverrides.length} active
                              {bouncedBackOverrides.length > 0
                                ? ` · ${bouncedBackOverrides.length} auto-reverted to completed master sheet`
                                : ""}
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveStage("match_data")}
                              className="xp-btn !px-2 !py-0.5 text-[10px]"
                            >
                              Manage in Stage 2 →
                            </button>
                          </div>
                          {activeOverrides.length > 0 && (
                            <div className="text-[10px] text-[#e8e5d8]">
                              Serving DB override for incomplete/missing master
                              sheet Game IDs:{" "}
                              <code className="text-[#f0c020]">
                                {activeOverrides.slice(0, 8).join(", ")}
                                {activeOverrides.length > 8
                                  ? ` +${activeOverrides.length - 8} more`
                                  : ""}
                              </code>
                              . Will automatically bounce back once the master
                              sheet is complete.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* STAGE 2: MATCH DATA IMPORT & OVERRIDES */}
              {activeStage === "match_data" && (
                <div className="p-3 bg-black/30 border border-white/10 rounded space-y-2.5">
                  <div className="space-y-0.5">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020]">
                      Step 2 — Match Data Import &amp; Overrides
                    </div>
                    <p className="text-[11px] text-[#a6a89e]">
                      Use <strong>Upload CSV / TSV / JSON</strong> for custom
                      lobbies or <code>.rofl</code> spreadsheet exports, or{" "}
                      <strong>Pull Single Riot Match ID</strong> for Tournament
                      Code games.
                    </p>
                  </div>
                  <StatsDataHubPanel
                    seasonId={seasonId}
                    seasonName={seasonName}
                    statsProvider={statsProvider}
                    ddVersion={ddVersion}
                    mode="match_import"
                    onGoToSafety={() => setActiveStage("publish")}
                    onDataChanged={onRefreshSheet}
                    onError={(msg) => setSheetError(msg)}
                  />
                </div>
              )}

              {/* STAGE 3: DRAFT PICKS & BANS */}
              {activeStage === "drafts" && (
                <div className="p-3 bg-black/30 border border-white/10 rounded space-y-3">
                  <div className="space-y-0.5">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020]">
                      Step 3 — Draft Picks &amp; Bans ({draftCoveragePct}%
                      covered)
                    </div>
                    <p className="text-[11px] text-[#a6a89e]">
                      Fill missing champion select picks &amp; bans — run
                      auto-import first, then use the manual form below for any
                      blocked links or custom overrides.
                    </p>
                    <p className="text-[10px] text-[#a6a89e]">
                      Bans in the Match History tab are already used, but pick
                      order only comes from a draft link. Playoff games have no
                      link in the Schedule tab, so paste each series link (or
                      Fearless link) into the box below.
                      {missingDrafts.length > 0 &&
                        ` Missing picks: ${[
                          ...new Set(
                            missingDrafts.map((g) => g.matchLabel.split("_")[0])
                          ),
                        ]
                          .slice(0, 6)
                          .join(", ")}.`}
                    </p>
                  </div>

                  {/* Step 3A: Auto-Import from Schedule Sheet */}
                  {statsProvider === "google_sheet" && (
                    <div className="p-2.5 rounded bg-black/35 border border-white/10 space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="text-[11px] font-bold text-[#f0ede0]">
                            3A. Auto-Import Missing Drafts from Schedule Sheet
                          </div>
                          <p className="text-[10px] text-[#a6a89e]">
                            Scans your configured Schedule / Draft Links tab and
                            fills only missing drafts (existing complete drafts
                            are never overwritten).
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={importingDrafts || sheetLoading}
                          onClick={() => onImportMissingDrafts()}
                          className="xp-btn xp-btn-primary text-xs shrink-0 justify-center disabled:opacity-50"
                        >
                          <Download
                            className={`w-3.5 h-3.5 ${
                              importingDrafts ? "animate-pulse" : ""
                            }`}
                          />
                          <span>
                            {importingDrafts
                              ? "Scanning Schedule & Importing..."
                              : missingDrafts.length > 0
                              ? `Auto-Import (${missingDrafts.length} Missing)`
                              : "Auto-Import Missing Drafts"}
                          </span>
                        </button>
                      </div>

                      <div className="pt-2 border-t border-white/10 flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={directDraftUrls}
                          onChange={(e) => setDirectDraftUrls(e.target.value)}
                          placeholder="Paste draft.lowbudgetlcs.com or draftify.lol URL(s) (Fearless links expand all games)..."
                          className="xp-inset flex-1 px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={importingDrafts || sheetLoading || !directDraftUrls.trim()}
                          onClick={() => {
                            const urls = directDraftUrls
                              .split(/[\s,]+/)
                              .map((u) => u.trim())
                              .filter(Boolean);
                            if (urls.length > 0) {
                              onImportMissingDrafts(urls);
                              setDirectDraftUrls("");
                            }
                          }}
                          className="xp-btn xp-btn-primary text-xs shrink-0 justify-center disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Import Link(s)</span>
                        </button>
                      </div>

                      {draftImportResult && (
                        <div className="p-2 bg-black/45 border border-[#c89b3c]/50 rounded text-[11px] text-[#e8e5d8] space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#f0c020]">
                              Draft Import Receipt:{" "}
                              {draftImportResult.imported.length} imported,{" "}
                              {draftImportResult.alreadyCompleteCount}/
                              {draftImportResult.totalSheetGames} already
                              complete
                            </span>
                            <button
                              type="button"
                              onClick={() => setDraftImportResult(null)}
                              className="text-[10px] text-[#a6a89e] hover:text-white"
                            >
                              Dismiss
                            </button>
                          </div>
                          {draftImportResult.warnings.length > 0 && (
                            <div className="text-[#ff857a] space-y-0.5 text-[10px]">
                              <div className="font-bold">
                                Warnings / Validation Skips (
                                {draftImportResult.warnings.length}):
                              </div>
                              {draftImportResult.warnings.map((w) => (
                                <div key={w.gameId}>
                                  • {w.matchLabel} ({w.gameId}): {w.reason}
                                </div>
                              ))}
                            </div>
                          )}
                          {draftImportResult.manualReview.length > 0 && (
                            <div className="text-[#f0c020] space-y-1 text-[10px]">
                              <div className="font-bold">
                                Manual Entry Needed (
                                {draftImportResult.manualReview.length}):
                              </div>
                              {draftImportResult.manualReview.map((m) => {
                                const safeUrl = sanitizeExternalUrl(m.url);
                                return (
                                  <div
                                    key={m.gameId}
                                    className="flex flex-wrap items-center justify-between gap-2"
                                  >
                                    <span className="truncate">
                                      • {m.matchLabel} ({m.gameId}):{" "}
                                      {safeUrl ? (
                                        <a
                                          href={safeUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="underline"
                                        >
                                          {m.url}
                                        </a>
                                      ) : (
                                        <span>{m.url}</span>
                                      )}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDraftPrefill({
                                          gameId: m.gameId,
                                          matchLabel: m.matchLabel,
                                          sourceUrl: m.url,
                                        })
                                      }
                                      className="xp-btn !px-2 !py-0.5 text-[10px] shrink-0"
                                    >
                                      Pre-fill Form ↓
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          {draftImportResult.unmatched.length > 0 && (
                            <div className="text-[#a6a89e] text-[10px]">
                              Unmatched on schedule tab (
                              {draftImportResult.unmatched.length}):{" "}
                              {draftImportResult.unmatched
                                .map((u) => `${u.matchLabel} (${u.gameId})`)
                                .join(", ")}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Step 3B: Manual Draft Entry & Override */}
                  <div className="p-2.5 rounded bg-black/35 border border-white/10 space-y-2.5">
                    <div className="text-[11px] font-bold text-[#f0ede0]">
                      {statsProvider === "google_sheet"
                        ? "3B. Manual Draft Entry & Override"
                        : "Manual Draft Entry & Override"}
                    </div>
                    <MatchDraftForm
                      seasonId={seasonId}
                      ddVersion={ddVersion}
                      prefillGame={draftPrefill}
                      onSaved={onRefreshSheet}
                      onError={(msg) => setSheetError(msg)}
                    />
                  </div>
                </div>
              )}

              {/* STAGE 4: PUBLISH NOTICE & SAFETY (BACKUP / RESTORE) */}
              {activeStage === "publish" && (
                <div className="p-3 bg-black/30 border border-white/10 rounded space-y-3">
                  <div className="space-y-0.5">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020]">
                      Step 4 — Notices &amp; Backups
                    </div>
                    <p className="text-[11px] text-[#a6a89e]">
                      Post a notice on the Stats Dashboard or restore stats and
                      drafts from a previous backup.
                    </p>
                  </div>

                  {/* 4A: Stats Dashboard Message */}
                  <div className="p-2.5 rounded bg-black/35 border border-white/10 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-bold text-[#f0ede0] flex items-center gap-1.5">
                        <Megaphone className="w-3.5 h-3.5 text-[#f0c020]" />
                        <span>4A. Stats Dashboard Notice</span>
                      </div>
                      <span
                        className={`text-[10px] font-bold ${
                          statsNotice ? "text-[#7cd438]" : "text-[#a6a89e]"
                        }`}
                      >
                        {statsNotice ? "● Live on /stats" : "○ Hidden"}
                      </span>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={noticeDraft}
                        onChange={(e) => setNoticeDraft(e.target.value)}
                        maxLength={280}
                        placeholder="e.g., Playoff stats are being updated — check back shortly."
                        className="flex-1 xp-inset px-2.5 py-1.5 text-xs"
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] text-[#8e9286] tabular-nums">
                          {noticeDraft.length}/280
                        </span>
                        <button
                          type="button"
                          disabled={savingNotice}
                          onClick={() => onSaveNotice(noticeDraft)}
                          className="xp-btn xp-btn-primary text-xs"
                        >
                          {savingNotice ? "Publishing..." : "Publish Notice"}
                        </button>
                        {statsNotice && (
                          <button
                            type="button"
                            disabled={savingNotice}
                            onClick={() => onSaveNotice(null)}
                            className="xp-btn xp-btn-danger text-xs"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                    {noticeSuccess && (
                      <div className="p-2 bg-[#143320]/90 border border-[#3a804d] rounded text-[11px] text-[#7cd438] flex items-center justify-between gap-2 font-bold">
                        <span className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{noticeSuccess}</span>
                        </span>
                        {onDismissNoticeSuccess && (
                          <button
                            type="button"
                            onClick={onDismissNoticeSuccess}
                            className="text-[10px] text-[#a6a89e] hover:text-white"
                          >
                            Dismiss
                          </button>
                        )}
                      </div>
                    )}
                    {noticeError && (
                      <div className="text-[11px] text-[#ff857a] font-bold">
                        {noticeError}
                      </div>
                    )}
                  </div>

                  {/* 4B: Backup & Restore */}
                  <div className="p-2.5 rounded bg-black/35 border border-white/10 space-y-2">
                    <div className="text-[11px] font-bold text-[#f0ede0] flex items-center gap-1.5">
                      <Archive className="w-3.5 h-3.5 text-[#f0c020]" />
                      <span>4B. Backup &amp; Restore</span>
                    </div>
                    <StatsDataHubPanel
                      seasonId={seasonId}
                      seasonName={seasonName}
                      statsProvider={statsProvider}
                      ddVersion={ddVersion}
                      mode="backup_restore"
                      onDataChanged={onRefreshSheet}
                      onError={(msg) => setSheetError(msg)}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </RetroWindow>

      {missingTable && (
        <RetroWindow title="Setup Required — Create Stats Cache Table" theme="xp">
          <div className="space-y-3 text-xs text-[#e8e5d8]">
            <div className="flex items-start gap-2 text-[#f0c020] font-bold">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Run migration{" "}
                <code>supabase/migrations/017_riot_stats_cache.sql</code> in
                your Supabase SQL Editor to cache Riot API stats:
              </span>
            </div>
            <pre className="xp-inset p-3 text-[11px] overflow-x-auto text-[#7cd438] tabular-nums">
              {MIGRATION_SQL}
            </pre>
          </div>
        </RetroWindow>
      )}
    </>
  );
}
