"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Swords,
  Upload,
} from "lucide-react";
import { MatchDraftForm } from "@/components/stats/MatchDraftForm";

interface StatsDataHubPanelProps {
  seasonId: string | null;
  seasonName: string;
  statsProvider?: "google_sheet" | "supabase_native" | "none";
  ddVersion: string;
  onDataChanged: () => void;
  onError: (msg: string) => void;
}

type DataHubTab = "riot_id" | "manual_csv" | "draft_override" | "backup_restore";

interface StatsSnapshotItem {
  id: string;
  entity_name: string;
  summary: { games?: number; drafts?: number } | null;
  restored_at: string | null;
  created_at: string;
}

interface ParsedManualRow {
  game_id: string;
  match_label: string;
  team_name: string;
  player_name: string;
  champion: string;
  role: string;
  side: "Blue" | "Red";
  win: boolean;
  game_length: number;
  kills: number;
  deaths: number;
  assists: number;
  gold: number;
  cs: number;
  damage_dealt: number;
  vision_score: number;
  row_order: number;
}

function splitCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === delim && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function StatsDataHubPanel({
  seasonId,
  seasonName,
  statsProvider = "google_sheet",
  ddVersion,
  onDataChanged,
  onError,
}: StatsDataHubPanelProps) {
  const [activeTab, setActiveTab] = useState<DataHubTab>("riot_id");

  // Tab 1: Riot Match ID
  const [riotMatchId, setRiotMatchId] = useState("");
  const [matchLabel, setMatchLabel] = useState("");
  const [importingRiot, setImportingRiot] = useState(false);
  const [riotSuccess, setRiotSuccess] = useState<string | null>(null);
  const [riotError, setRiotError] = useState<string | null>(null);

  // Tab 2: Manual CSV / JSON
  const [rawInput, setRawInput] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [uploadingManual, setUploadingManual] = useState(false);
  const [manualSuccess, setManualSuccess] = useState<string | null>(null);
  const [manualError, setManualError] = useState<string | null>(null);

  // Tab 4: Stats Backup & Restore
  const [statsSnapshots, setStatsSnapshots] = useState<StatsSnapshotItem[]>([]);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [backupSuccess, setBackupSuccess] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  const loadStatsSnapshots = useCallback(async () => {
    if (!seasonId) return;
    setLoadingSnapshots(true);
    setBackupError(null);
    try {
      const res = await fetch(
        `/api/admin/snapshots?scope=stats&seasonId=${encodeURIComponent(seasonId)}`
      );
      const json = (await res.json().catch(() => null)) as {
        snapshots?: StatsSnapshotItem[];
        error?: string;
      } | null;
      if (!res.ok) throw new Error(json?.error || "Failed to load restore points");
      setStatsSnapshots(json?.snapshots ?? []);
    } catch (err) {
      setBackupError(
        err instanceof Error ? err.message : "Failed to load restore points"
      );
    } finally {
      setLoadingSnapshots(false);
    }
  }, [seasonId]);

  useEffect(() => {
    if (activeTab === "backup_restore" && seasonId) {
      void loadStatsSnapshots();
    }
  }, [activeTab, seasonId, loadStatsSnapshots]);

  async function handleCreateStatsBackup() {
    if (!seasonId) return;
    setCreatingBackup(true);
    setBackupError(null);
    setBackupSuccess(null);
    try {
      const res = await fetch("/api/admin/snapshots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "backup_stats", seasonId }),
      });
      const json = (await res.json().catch(() => null)) as {
        games?: number;
        drafts?: number;
        error?: string;
      } | null;
      if (!res.ok) throw new Error(json?.error || "Backup failed");
      const gamesCount = json?.games ?? 0;
      const gamesLabel =
        statsProvider === "google_sheet" && gamesCount === 0
          ? "0 native DB games (Google Sheet-backed)"
          : `${gamesCount} game(s)`;
      setBackupSuccess(
        `Saved restore point (${gamesLabel}, ${json?.drafts ?? 0} draft(s)).`
      );
      await loadStatsSnapshots();
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : "Backup failed");
    } finally {
      setCreatingBackup(false);
    }
  }

  async function handleRestoreStatsSnapshot(snap: StatsSnapshotItem) {
    if (
      !window.confirm(
        `Restore "${snap.entity_name}"? This will replace the affected games' stats and drafts with this restore point.`
      )
    ) {
      return;
    }
    setRestoringId(snap.id);
    setBackupError(null);
    setBackupSuccess(null);
    try {
      const res = await fetch("/api/admin/snapshots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore", snapshotId: snap.id }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) throw new Error(json?.error || "Restore failed");
      setBackupSuccess(`Restored "${snap.entity_name}".`);
      await loadStatsSnapshots();
      onDataChanged();
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : "Restore failed");
    } finally {
      setRestoringId(null);
    }
  }

  async function handleDownloadStatsSnapshot(snap: StatsSnapshotItem) {
    try {
      const res = await fetch(
        `/api/admin/snapshots?download=${encodeURIComponent(snap.id)}`
      );
      const json = (await res.json().catch(() => null)) as {
        snapshot?: unknown;
        error?: string;
      } | null;
      if (!res.ok || !json?.snapshot) {
        throw new Error(json?.error || "Download failed");
      }
      const blob = new Blob([JSON.stringify(json.snapshot, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `stats-backup-${snap.id.slice(0, 8)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : "Download failed");
    }
  }

  const parsedManual = useMemo<{
    rows: ParsedManualRow[];
    gamesCount: number;
    duplicateWarnings: string[];
    error: string | null;
  }>(() => {
    const text = rawInput.trim();
    if (!text) {
      return { rows: [], gamesCount: 0, duplicateWarnings: [], error: null };
    }

    const rows: ParsedManualRow[] = [];
    const seenKeys = new Set<string>();
    const duplicateWarnings: string[] = [];

    if (text.startsWith("{") || text.startsWith("[")) {
      try {
        const parsed = JSON.parse(text);
        const matches = Array.isArray(parsed) ? parsed : [parsed];
        for (const m of matches) {
          const info = (m?.info ?? m) as {
            gameId?: number | string;
            gameName?: string;
            gameDuration?: number;
            participants?: Array<Record<string, unknown>>;
          };
          const gameId = String(info?.gameId ?? m?.metadata?.matchId ?? "");
          if (!gameId || !Array.isArray(info?.participants)) {
            return {
              rows: [],
              gamesCount: 0,
              duplicateWarnings: [],
              error:
                "Invalid Riot Match-V5 JSON: expected an object with info.participants and a gameId/matchId.",
            };
          }
          const duration = Number(info.gameDuration ?? 0);
          info.participants.forEach((p, idx) => {
            const playerName = p.riotIdGameName
              ? `${String(p.riotIdGameName)}#${String(p.riotIdTagline || "NA1")}`
              : String(p.summonerName || "");
            if (!playerName) return;
            const key = `${gameId}::${playerName.toLowerCase()}`;
            if (seenKeys.has(key)) {
              duplicateWarnings.push(`${playerName} in Game ${gameId}`);
            } else {
              seenKeys.add(key);
            }
            rows.push({
              game_id: gameId,
              match_label: String(info.gameName || gameId),
              team_name: String(p.teamId === 100 ? "Blue" : "Red"),
              player_name: playerName,
              champion: String(p.championName || "Unknown"),
              role: String(
                p.teamPosition || p.individualPosition || "mid"
              ).toLowerCase(),
              side: p.teamId === 100 ? "Blue" : "Red",
              win: Boolean(p.win),
              game_length: duration,
              kills: Number(p.kills ?? 0),
              deaths: Number(p.deaths ?? 0),
              assists: Number(p.assists ?? 0),
              gold: Number(p.goldEarned ?? 0),
              cs:
                Number(p.totalMinionsKilled ?? 0) +
                Number(p.neutralMinionsKilled ?? 0),
              damage_dealt: Number(p.totalDamageDealtToChampions ?? 0),
              vision_score: Number(p.visionScore ?? 0),
              row_order: idx + 1,
            });
          });
        }
        return {
          rows,
          gamesCount: new Set(rows.map((r) => r.game_id)).size,
          duplicateWarnings,
          error:
            rows.length === 0
              ? "No valid participant rows found in JSON."
              : null,
        };
      } catch (err) {
        return {
          rows: [],
          gamesCount: 0,
          duplicateWarnings: [],
          error: `Malformed JSON: ${
            err instanceof Error ? err.message : "Could not parse"
          }`,
        };
      }
    }

    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      return {
        rows: [],
        gamesCount: 0,
        duplicateWarnings: [],
        error: "Need a header row and at least 1 data row.",
      };
    }

    const delim = lines[0].includes("\t") ? "\t" : ",";
    const headers = splitCsvLine(lines[0], delim).map((h) =>
      h.toLowerCase().replace(/[^a-z0-9]/g, "")
    );
    const findCol = (names: string[]) =>
      headers.findIndex((h) => names.includes(h));

    const idxGame = findCol(["gameid", "game", "id"]);
    const idxMatch = findCol(["matchlabel", "match", "series"]);
    const idxTeam = findCol(["teamname", "team"]);
    const idxPlayer = findCol(["playername", "player", "summoner", "riotid"]);
    const idxChamp = findCol(["champion", "champ"]);
    const idxRole = findCol(["role", "pos", "position"]);
    const idxSide = findCol(["side"]);
    const idxWin = findCol(["win", "result"]);
    const idxLen = findCol(["gamelength", "length", "duration"]);
    const idxK = findCol(["kills", "k"]);
    const idxD = findCol(["deaths", "d"]);
    const idxA = findCol(["assists", "a"]);
    const idxGold = findCol(["gold", "goldearned"]);
    const idxCs = findCol(["cs", "creep"]);
    const idxDmg = findCol(["damagedealt", "damage", "dmg"]);
    const idxVis = findCol(["visionscore", "vision"]);

    if (idxPlayer < 0 || idxChamp < 0) {
      return {
        rows: [],
        gamesCount: 0,
        duplicateWarnings: [],
        error:
          "Missing required columns: your CSV/TSV header must include at least 'player' and 'champion'.",
      };
    }

    for (let i = 1; i < lines.length; i++) {
      const cells = splitCsvLine(lines[i], delim);
      const get = (idx: number) => (idx >= 0 ? cells[idx] ?? "" : "");
      const playerName = get(idxPlayer);
      if (!playerName) continue;
      const gameId = get(idxGame) || get(idxMatch) || `upload-${i}`;
      const key = `${gameId}::${playerName.toLowerCase()}`;
      if (seenKeys.has(key)) {
        duplicateWarnings.push(`${playerName} in Game ${gameId}`);
      } else {
        seenKeys.add(key);
      }
      const winRaw = get(idxWin).toLowerCase();
      rows.push({
        game_id: gameId,
        match_label: get(idxMatch) || get(idxGame) || "Uploaded Match",
        team_name: get(idxTeam) || "Unknown",
        player_name: playerName,
        champion: get(idxChamp) || "Unknown",
        role: (get(idxRole) || "mid").toLowerCase(),
        side: get(idxSide).toLowerCase() === "red" ? "Red" : "Blue",
        win:
          winRaw === "1" ||
          winRaw === "true" ||
          winRaw === "w" ||
          winRaw === "win",
        game_length: Number(get(idxLen) || 0),
        kills: Number(get(idxK) || 0),
        deaths: Number(get(idxD) || 0),
        assists: Number(get(idxA) || 0),
        gold: Number(get(idxGold) || 0),
        cs: Number(get(idxCs) || 0),
        damage_dealt: Number(get(idxDmg) || 0),
        vision_score: Number(get(idxVis) || 0),
        row_order: i,
      });
    }

    return {
      rows,
      gamesCount: new Set(rows.map((r) => r.game_id)).size,
      duplicateWarnings,
      error: rows.length === 0 ? "No valid player rows found." : null,
    };
  }, [rawInput]);

  async function handleRiotMatchImport(e: React.FormEvent) {
    e.preventDefault();
    if (!seasonId || !riotMatchId.trim()) return;
    setImportingRiot(true);
    setRiotError(null);
    setRiotSuccess(null);
    try {
      const res = await fetch("/api/admin/ingest-riot-match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seasonId,
          riotMatchId: riotMatchId.trim(),
          matchLabel: matchLabel.trim() || undefined,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        gameId?: string;
        blueTeam?: string;
        redTeam?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || `Import failed (${res.status})`);
      }
      setRiotSuccess(
        `Imported Game ${json.gameId ?? riotMatchId.trim()} (${
          json.blueTeam ?? "Blue"
        } vs ${json.redTeam ?? "Red"}) into ${seasonName}.`
      );
      setRiotMatchId("");
      setMatchLabel("");
      onDataChanged();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to import Riot match";
      setRiotError(msg);
      onError(msg);
    } finally {
      setImportingRiot(false);
    }
  }

  async function handleManualUpload() {
    if (!seasonId || parsedManual.rows.length === 0) return;
    setUploadingManual(true);
    setManualError(null);
    setManualSuccess(null);
    try {
      const res = await fetch("/api/admin/import-matches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seasonId,
          rows: parsedManual.rows,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        insertedCount?: number;
        gamesCount?: number;
      };
      if (!res.ok) {
        throw new Error(json.error || `Upload failed (${res.status})`);
      }
      setManualSuccess(
        `Imported ${json.insertedCount ?? parsedManual.rows.length} player rows across ${
          json.gamesCount ?? parsedManual.gamesCount
        } game(s) into ${seasonName}.`
      );
      setRawInput("");
      setFileName(null);
      onDataChanged();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to import match data";
      setManualError(msg);
      onError(msg);
    } finally {
      setUploadingManual(false);
    }
  }

  return (
    <details className="p-2.5 bg-black/30 border border-white/10 rounded space-y-2.5">
      <summary className="cursor-pointer font-bold text-xs uppercase tracking-wider text-[#f0c020] select-none flex items-center gap-2">
        <Database className="w-3.5 h-3.5 shrink-0" />
        <span>Data Import &amp; Overrides</span>
      </summary>

      <div className="pt-2 space-y-3 border-t border-white/10">
        {/* Segmented 3-Tab Switcher */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["riot_id", "Riot Match ID", KeyRound],
              ["manual_csv", "Manual Stats (CSV / JSON)", FileSpreadsheet],
              ["draft_override", "Manual Draft Override", Swords],
              ["backup_restore", "Backup & Restore", Archive],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`xp-btn text-[11px] px-2.5 py-1 ${
                activeTab === key ? "xp-btn-primary" : ""
              }`}
            >
              <Icon className="w-3 h-3" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* TAB 1: RIOT MATCH ID */}
        {activeTab === "riot_id" && (
          <form onSubmit={handleRiotMatchImport} className="space-y-2.5">
            <p className="text-[11px] text-[#a6a89e]">
              Pulls full 10-player stats, @15 gold diff, and draft picks/bans
              directly from Riot Match-V5 into <strong>{seasonName}</strong>.
              Re-importing an existing Game ID safely replaces that game&apos;s
              data without duplicates.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={riotMatchId}
                onChange={(e) => setRiotMatchId(e.target.value)}
                placeholder="Riot Match ID (e.g. NA1_5680663535 or 5680663535)"
                className="flex-1 min-w-0 xp-inset px-2.5 py-1.5 text-xs font-mono"
              />
              <input
                type="text"
                value={matchLabel}
                onChange={(e) => setMatchLabel(e.target.value)}
                placeholder="Optional Match Label (e.g. Round 3 - Game 2)"
                className="flex-1 min-w-0 xp-inset px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={importingRiot || !seasonId || !riotMatchId.trim()}
                className="xp-btn xp-btn-primary text-xs shrink-0 justify-center disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {importingRiot ? "Importing..." : "Import from Riot"}
                </span>
              </button>
            </div>
            {riotSuccess && (
              <div className="p-2 bg-[#143320]/90 border border-[#3a804d] rounded text-[11px] text-[#7cd438] flex items-center gap-2 font-bold">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{riotSuccess}</span>
              </div>
            )}
            {riotError && (
              <div className="p-2 bg-[#451717]/90 border border-[#9e3535] rounded text-[11px] text-[#ff857a] flex items-center gap-2 font-bold break-words">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{riotError}</span>
              </div>
            )}
          </form>
        )}

        {/* TAB 2: MANUAL CSV / JSON */}
        {activeTab === "manual_csv" && (
          <div className="space-y-2.5">
            <div className="space-y-1 text-[11px] text-[#a6a89e]">
              <p>
                Upload or paste custom match stats into{" "}
                <strong>{seasonName}</strong>. Existing rows with the same Game
                ID are replaced automatically.
              </p>
              <p className="break-words">
                <strong>CSV/TSV headers:</strong>{" "}
                <code>
                  game_id, match, team, player, champion, role, kills, deaths,
                  assists, gold, cs, damage, vision, length, win, side
                </code>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="xp-btn text-xs cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Choose File (.csv, .tsv, .json)</span>
                <input
                  type="file"
                  accept=".csv,.tsv,.json"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setFileName(file.name);
                      setRawInput(await file.text());
                    }
                  }}
                  className="hidden"
                />
              </label>
              <span className="text-[11px] text-[#a6a89e] truncate">
                {fileName || "No file chosen"}
              </span>
            </div>
            <textarea
              rows={5}
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder="Paste CSV (with headers) or Riot Match-V5 JSON..."
              className="w-full xp-inset p-2 text-xs font-mono"
            />
            {parsedManual.duplicateWarnings.length > 0 && (
              <div className="p-2 bg-[#2a2210]/90 border border-[#c89b3c]/50 rounded text-[11px] text-[#f0c020] flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  <strong>Duplicate player rows detected</strong> in this
                  upload ({parsedManual.duplicateWarnings.slice(0, 3).join(", ")}
                  {parsedManual.duplicateWarnings.length > 3
                    ? ` +${parsedManual.duplicateWarnings.length - 3} more`
                    : ""}
                  ). Remove duplicates before importing.
                </span>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-[#c7c5b8]">
                {parsedManual.error ? (
                  <span className="text-[#ff857a] font-bold">
                    {parsedManual.error}
                  </span>
                ) : (
                  `${parsedManual.rows.length} rows (${parsedManual.gamesCount} games) ready`
                )}
              </span>
              <button
                type="button"
                disabled={
                  uploadingManual ||
                  !seasonId ||
                  parsedManual.rows.length === 0 ||
                  parsedManual.duplicateWarnings.length > 0
                }
                onClick={() => void handleManualUpload()}
                className="xp-btn xp-btn-primary text-xs disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {uploadingManual ? "Importing..." : "Import Manual Stats"}
                </span>
              </button>
            </div>
            {manualSuccess && (
              <div className="p-2 bg-[#143320]/90 border border-[#3a804d] rounded text-[11px] text-[#7cd438] flex items-center gap-2 font-bold">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{manualSuccess}</span>
              </div>
            )}
            {manualError && (
              <div className="p-2 bg-[#451717]/90 border border-[#9e3535] rounded text-[11px] text-[#ff857a] flex items-center gap-2 font-bold break-words">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{manualError}</span>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: MANUAL DRAFT OVERRIDE */}
        {activeTab === "draft_override" && (
          <div className="space-y-2">
            <p className="text-[11px] text-[#a6a89e]">
              Add or override champion picks and bans for any Game ID in{" "}
              <strong>{seasonName}</strong>.
            </p>
            <MatchDraftForm
              seasonId={seasonId}
              ddVersion={ddVersion}
              onSaved={onDataChanged}
              onError={onError}
            />
          </div>
        )}

        {/* TAB 4: BACKUP & RESTORE */}
        {activeTab === "backup_restore" && (
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-[11px] text-[#a6a89e]">
                Automatic restore points are saved whenever existing match stats
                are overwritten. You can also create a manual restore point for{" "}
                <strong>{seasonName}</strong> anytime.
              </p>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={creatingBackup || !seasonId}
                  onClick={() => void handleCreateStatsBackup()}
                  className="xp-btn xp-btn-primary text-xs"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>
                    {creatingBackup ? "Saving..." : "Snapshot Season Stats Now"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={loadingSnapshots || !seasonId}
                  onClick={() => void loadStatsSnapshots()}
                  className="xp-btn text-xs"
                  title="Refresh restore points"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      loadingSnapshots ? "animate-spin" : ""
                    }`}
                  />
                </button>
              </div>
            </div>

            {backupSuccess && (
              <div className="p-2 bg-[#143320]/90 border border-[#3a804d] rounded text-[11px] text-[#7cd438] flex items-center gap-2 font-bold">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{backupSuccess}</span>
              </div>
            )}
            {backupError && (
              <div className="p-2 bg-[#451717]/90 border border-[#9e3535] rounded text-[11px] text-[#ff857a] flex items-center gap-2 font-bold break-words">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{backupError}</span>
              </div>
            )}

            {loadingSnapshots ? (
              <div className="text-[11px] text-[#a6a89e] py-2">
                Loading restore points...
              </div>
            ) : statsSnapshots.length === 0 ? (
              <div className="xp-inset p-3 text-[11px] text-[#a6a89e]">
                No stats restore points saved for this season yet.
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {statsSnapshots.map((snap) => (
                  <div
                    key={snap.id}
                    className="xp-inset p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-bold text-[#f0ede0] truncate">
                        {snap.entity_name}
                      </div>
                      <div className="text-[10px] text-[#a6a89e] flex flex-wrap gap-x-2">
                        <span>
                          {new Date(snap.created_at).toLocaleString()}
                        </span>
                        <span>
                          {statsProvider === "google_sheet" &&
                          (snap.summary?.games ?? 0) === 0
                            ? "0 native DB games (Google Sheet-backed)"
                            : `${snap.summary?.games ?? 0} game(s)`}{" "}
                          · {snap.summary?.drafts ?? 0} draft(s)
                        </span>
                        {snap.restored_at && (
                          <span className="text-[#7cd438] font-bold">
                            Restored
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={restoringId === snap.id}
                        onClick={() => void handleRestoreStatsSnapshot(snap)}
                        className="xp-btn xp-btn-primary text-[11px] px-2.5 py-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>
                          {restoringId === snap.id ? "Restoring..." : "Restore"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownloadStatsSnapshot(snap)}
                        className="xp-btn text-[11px] px-2 py-1"
                        title="Download JSON backup"
                      >
                        <Download className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
