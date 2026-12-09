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
  mode?: "all" | "match_import" | "backup_restore";
  onGoToSafety?: () => void;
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
  double_kills?: number;
  triple_kills?: number;
  quadra_kills?: number;
  penta_kills?: number;
  solo_kills?: number;
  first_blood?: boolean;
  team_kills?: number;
  damage_taken?: number;
  damage_mitigated?: number;
  cc_score?: number;
  wards_placed?: number;
  wards_destroyed?: number;
  control_wards_bought?: number;
  damage_to_objectives?: number;
  damage_to_turrets?: number;
  dragons?: number;
  barons?: number;
  largest_killing_spree?: number;
  gold_diff_15?: number;
  turret_plates?: number;
  objectives_stolen?: number;
  question_pings?: number;
  flash_key?: "D" | "F" | null;
  gold_at_10?: number | null;
  gold_at_15?: number | null;
  gold_at_20?: number | null;
  cs_at_10?: number | null;
  cs_at_15?: number | null;
  cs_diff_15?: number | null;
  xp_diff_15?: number | null;
  source?: string;
  row_order: number;
}

interface ManualImportReport {
  insertedCount: number;
  gamesCount: number;
  newGamesCount: number;
  replacedGamesCount: number;
  replacedGameIds: string[];
  inBatchDeduplicatedCount: number;
  skippedRows: { row: number; reason: string }[];
  mappedColumnsCount: number;
  extraneousColumns: string[];
  snapshotSaved: boolean;
  snapshotLabel: string;
}

function parseDurationSeconds(raw: string): number {
  const s = raw.trim();
  if (!s) return 0;
  if (s.includes(":")) {
    const parts = s.split(":").map((p) => Number(p));
    if (parts.every((n) => Number.isFinite(n))) {
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      if (parts.length === 2) return parts[0] * 60 + parts[1];
    }
  }
  const n = Number(s.replace(/[%,$]/g, ""));
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function parseOptInt(raw: string): number | null {
  const s = raw.replace(/[%,$]/g, "").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function parseBoolLoose(raw: string): boolean {
  const s = raw.trim().toLowerCase();
  return s === "1" || s === "true" || s === "w" || s === "win" || s === "yes";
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
  mode = "all",
  onGoToSafety,
  onDataChanged,
  onError,
}: StatsDataHubPanelProps) {
  const defaultTab: DataHubTab =
    mode === "backup_restore"
      ? "backup_restore"
      : statsProvider === "google_sheet"
      ? "manual_csv"
      : "riot_id";
  const [activeTab, setActiveTab] = useState<DataHubTab>(defaultTab);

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
  const [manualReport, setManualReport] = useState<ManualImportReport | null>(null);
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
      if (!res.ok) throw new Error(json?.error || "Failed to load backups");
      setStatsSnapshots(json?.snapshots ?? []);
    } catch (err) {
      setBackupError(
        err instanceof Error ? err.message : "Failed to load backups"
      );
    } finally {
      setLoadingSnapshots(false);
    }
  }, [seasonId]);

  useEffect(() => {
    if ((activeTab === "backup_restore" || mode === "backup_restore") && seasonId) {
      void loadStatsSnapshots();
    }
  }, [activeTab, mode, seasonId, loadStatsSnapshots]);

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
        `Created backup (${gamesLabel}, ${json?.drafts ?? 0} draft(s)).`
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
    skippedRows: { line: number; reason: string }[];
    mappedColumns: string[];
    extraneousColumns: string[];
    error: string | null;
  }>(() => {
    const empty = {
      rows: [],
      gamesCount: 0,
      duplicateWarnings: [],
      skippedRows: [],
      mappedColumns: [],
      extraneousColumns: [],
      error: null,
    };
    const text = rawInput.trim();
    if (!text) return empty;

    const rows: ParsedManualRow[] = [];
    const seenKeys = new Set<string>();
    const duplicateWarnings: string[] = [];
    const skippedRows: { line: number; reason: string }[] = [];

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
              ...empty,
              error:
                "Invalid Riot Match-V5 JSON: expected an object with info.participants and a gameId/matchId.",
            };
          }
          const duration = Number(info.gameDuration ?? 0);
          info.participants.forEach((p, idx) => {
            const playerName = p.riotIdGameName
              ? `${String(p.riotIdGameName)}#${String(p.riotIdTagline || "NA1")}`
              : String(p.summonerName || "");
            if (!playerName) {
              skippedRows.push({ line: idx + 1, reason: "Missing player name in JSON" });
              return;
            }
            const key = `${gameId}::${playerName.toLowerCase()}`;
            if (seenKeys.has(key)) {
              duplicateWarnings.push(`${playerName} in Game ${gameId}`);
            } else {
              seenKeys.add(key);
            }
            const ch = (p.challenges ?? {}) as Record<string, unknown>;
            const s1 = Number(p.summoner1Id ?? 0);
            const s2 = Number(p.summoner2Id ?? 0);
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
              double_kills: Number(p.doubleKills ?? 0),
              triple_kills: Number(p.tripleKills ?? 0),
              quadra_kills: Number(p.quadraKills ?? 0),
              penta_kills: Number(p.pentaKills ?? 0),
              solo_kills: Number(ch.soloKills ?? 0),
              first_blood: Boolean(p.firstBloodKill || p.firstBloodAssist),
              damage_taken: Number(p.totalDamageTaken ?? 0),
              damage_mitigated: Number(p.damageSelfMitigated ?? 0),
              cc_score: Number(p.timeCCingOthers ?? 0),
              wards_placed: Number(p.wardsPlaced ?? 0),
              wards_destroyed: Number(p.wardsKilled ?? 0),
              control_wards_bought: Number(p.visionWardsBoughtInGame ?? 0),
              damage_to_objectives: Number(p.damageDealtToObjectives ?? 0),
              damage_to_turrets: Number(p.damageDealtToTurrets ?? 0),
              dragons: Number(p.dragonKills ?? 0),
              barons: Number(p.baronKills ?? 0),
              largest_killing_spree: Number(p.largestKillingSpree ?? 0),
              turret_plates: Number(ch.turretPlatesTaken ?? 0),
              objectives_stolen: Number(p.objectivesStolen ?? 0),
              question_pings: Number(p.enemyMissingPings ?? 0),
              flash_key: s1 === 4 ? "D" : s2 === 4 ? "F" : null,
              source: "manual_json",
              row_order: idx + 1,
            });
          });
        }
        return {
          rows,
          gamesCount: new Set(rows.map((r) => r.game_id)).size,
          duplicateWarnings,
          skippedRows,
          mappedColumns: ["Riot Match-V5 JSON (full participant schema)"],
          extraneousColumns: [],
          error:
            rows.length === 0
              ? "No valid participant rows found in JSON."
              : null,
        };
      } catch (err) {
        return {
          ...empty,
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
        ...empty,
        error: "Need a header row and at least 1 data row.",
      };
    }

    const delim = lines[0].includes("\t") ? "\t" : ",";
    const rawHeaders = splitCsvLine(lines[0], delim);
    const normHeaders = rawHeaders.map((h) =>
      h.toLowerCase().replace(/[^a-z0-9]/g, "")
    );
    const usedColIndices = new Set<number>();
    const mappedColumns: string[] = [];

    const findCol = (canonical: string, aliases: string[], exactRaw?: RegExp) => {
      const idx = normHeaders.findIndex((h, i) => {
        if (exactRaw && exactRaw.test(rawHeaders[i].trim())) return true;
        return aliases.includes(h);
      });
      if (idx >= 0) {
        usedColIndices.add(idx);
        mappedColumns.push(canonical);
      }
      return idx;
    };

    const idxGame = findCol("game_id", ["gameid", "game", "id", "matchid"]);
    const idxMatch = findCol("match_label", ["matchlabel", "match", "series", "round"]);
    const idxTeam = findCol("team_name", ["teamname", "team"]);
    const idxPlayer = findCol("player_name", ["playername", "player", "summoner", "riotid", "ign"]);
    const idxChamp = findCol("champion", ["champion", "champ", "championname"]);
    const idxRole = findCol("role", ["role", "pos", "position", "lane"]);
    const idxSide = findCol("side", ["side", "bluered", "teamside"]);
    const idxWin = findCol("win", ["win", "result", "victory"]);
    const idxLen = findCol("game_length", ["gamelength", "length", "duration", "gameduration"]);
    const idxK = findCol("kills", ["kills", "k"]);
    const idxD = findCol("deaths", ["deaths", "d"]);
    const idxA = findCol("assists", ["assists", "a"]);
    const idxGold = findCol("gold", ["gold", "goldearned", "totalgold"]);
    const idxCs = findCol("cs", ["cs", "creep", "creepscore", "totalcs"]);
    const idxDmg = findCol("damage_dealt", ["damagedealt", "damage", "dmg", "damagetochampions", "totaldamagedealttochampions"]);
    const idxVis = findCol("vision_score", ["visionscore", "vision", "vs"]);

    // Extended backend columns (all exist on league_game_participants)
    const idx2k = findCol("double_kills", ["doublekills", "doubles"]);
    const idx3k = findCol("triple_kills", ["triplekills", "triples"]);
    const idx4k = findCol("quadra_kills", ["quadrakills", "quadras"]);
    const idx5k = findCol("penta_kills", ["pentakills", "pentas"]);
    const idxSolo = findCol("solo_kills", ["solokills", "solokill"]);
    const idxFb = findCol("first_blood", ["firstbloodparticipation", "firstblood", "fb", "firstbloodkill"]);
    const idxTeamK = findCol("team_kills", ["teamkills"]);
    const idxDmgTaken = findCol("damage_taken", ["damagetaken", "totaldamagetaken"]);
    const idxDmgMit = findCol("damage_mitigated", ["damagemitigated", "damageselfmitigated"]);
    const idxCc = findCol("cc_score", ["ccscore", "timeccingothers", "cc"]);
    const idxWardsP = findCol("wards_placed", ["wardsplaced"]);
    const idxWardsD = findCol("wards_destroyed", ["wardsdestroyed", "wardskilled"]);
    const idxCtrlWards = findCol("control_wards_bought", ["controlwardsbought", "pinkwardsbought", "visionwardsbought"]);
    const idxDmgObj = findCol("damage_to_objectives", ["damagetoobjectives", "objectivedamage"]);
    const idxDmgTur = findCol("damage_to_turrets", ["damagetoturrets", "turretdamage"]);
    const idxDrag = findCol("dragons", ["dragons", "dragonkills"]);
    const idxBaron = findCol("barons", ["barons", "baronkills"]);
    const idxSpree = findCol("largest_killing_spree", ["largestkillingspree", "killingspree"]);
    const idxGd15 = findCol("gold_diff_15", ["gdiff15", "golddiff15", "gd15"]);
    const idxPlates = findCol("turret_plates", ["turretplates", "turretplatestaken", "plates"]);
    const idxObjStolen = findCol("objectives_stolen", ["objectivesstolen"]);
    const idxQPings = findCol("question_pings", ["questionpings", "enemymissingpings"], /^\?\s*pings$/i);
    const idxFlashKey = findCol("flash_key", ["flashkey"]);
    const idxSumD = findCol("summoner_d", ["summonerd", "spelld"]);
    const idxSumF = findCol("summoner_f", ["summonerf", "spellf"]);
    const idxG10 = findCol("gold_at_10", ["gold10", "goldat10"]);
    const idxG15 = findCol("gold_at_15", ["gold15", "goldat15"]);
    const idxG20 = findCol("gold_at_20", ["gold20", "goldat20"]);
    const idxCs10 = findCol("cs_at_10", ["cs10", "csat10"]);
    const idxCs15 = findCol("cs_at_15", ["cs15", "csat15"]);
    const idxCsd15 = findCol("cs_diff_15", ["csdiff15", "csd15"]);
    const idxXpd15 = findCol("xp_diff_15", ["xpdiff15", "xpd15"]);

    const extraneousColumns = rawHeaders
      .map((h, i) => ({ h: h.trim(), i }))
      .filter(({ h, i }) => h.length > 0 && !usedColIndices.has(i))
      .map(({ h }) => h);

    if (idxPlayer < 0 || idxChamp < 0) {
      return {
        ...empty,
        mappedColumns,
        extraneousColumns,
        error:
          "Missing required columns: your CSV/TSV header must include at least 'player' and 'champion'.",
      };
    }

    for (let i = 1; i < lines.length; i++) {
      const cells = splitCsvLine(lines[i], delim);
      const get = (idx: number) => (idx >= 0 ? (cells[idx] ?? "").trim() : "");
      const playerName = get(idxPlayer);
      const champion = get(idxChamp);
      if (!playerName || !champion) {
        skippedRows.push({
          line: i + 1,
          reason: !playerName ? "Missing player name" : "Missing champion",
        });
        continue;
      }
      const gameId = get(idxGame) || get(idxMatch) || `upload-${i}`;
      const key = `${gameId}::${playerName.toLowerCase()}`;
      if (seenKeys.has(key)) {
        duplicateWarnings.push(`${playerName} in Game ${gameId}`);
      } else {
        seenKeys.add(key);
      }

      let flashKey: "D" | "F" | null = null;
      const explicitFlash = get(idxFlashKey).toUpperCase();
      if (explicitFlash === "D" || explicitFlash === "F") {
        flashKey = explicitFlash;
      } else if (get(idxSumD).toLowerCase() === "flash") {
        flashKey = "D";
      } else if (get(idxSumF).toLowerCase() === "flash") {
        flashKey = "F";
      }

      const num0 = (idx: number) => parseOptInt(get(idx)) ?? 0;

      rows.push({
        game_id: gameId,
        match_label: get(idxMatch) || get(idxGame) || "Uploaded Match",
        team_name: get(idxTeam) || "Unknown",
        player_name: playerName,
        champion,
        role: (get(idxRole) || "mid").toLowerCase(),
        side: get(idxSide).toLowerCase() === "red" ? "Red" : "Blue",
        win: parseBoolLoose(get(idxWin)),
        game_length: parseDurationSeconds(get(idxLen)),
        kills: num0(idxK),
        deaths: num0(idxD),
        assists: num0(idxA),
        gold: num0(idxGold),
        cs: num0(idxCs),
        damage_dealt: num0(idxDmg),
        vision_score: num0(idxVis),
        double_kills: num0(idx2k),
        triple_kills: num0(idx3k),
        quadra_kills: num0(idx4k),
        penta_kills: num0(idx5k),
        solo_kills: num0(idxSolo),
        first_blood: parseBoolLoose(get(idxFb)),
        team_kills: num0(idxTeamK),
        damage_taken: num0(idxDmgTaken),
        damage_mitigated: num0(idxDmgMit),
        cc_score: num0(idxCc),
        wards_placed: num0(idxWardsP),
        wards_destroyed: num0(idxWardsD),
        control_wards_bought: num0(idxCtrlWards),
        damage_to_objectives: num0(idxDmgObj),
        damage_to_turrets: num0(idxDmgTur),
        dragons: num0(idxDrag),
        barons: num0(idxBaron),
        largest_killing_spree: num0(idxSpree),
        gold_diff_15: num0(idxGd15),
        turret_plates: num0(idxPlates),
        objectives_stolen: num0(idxObjStolen),
        question_pings: num0(idxQPings),
        flash_key: flashKey,
        gold_at_10: parseOptInt(get(idxG10)),
        gold_at_15: parseOptInt(get(idxG15)),
        gold_at_20: parseOptInt(get(idxG20)),
        cs_at_10: parseOptInt(get(idxCs10)),
        cs_at_15: parseOptInt(get(idxCs15)),
        cs_diff_15: parseOptInt(get(idxCsd15)),
        xp_diff_15: parseOptInt(get(idxXpd15)),
        source: "manual_csv",
        row_order: i,
      });
    }

    return {
      rows,
      gamesCount: new Set(rows.map((r) => r.game_id)).size,
      duplicateWarnings,
      skippedRows,
      mappedColumns,
      extraneousColumns,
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
    setManualReport(null);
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
        newGamesCount?: number;
        replacedGamesCount?: number;
        replacedGameIds?: string[];
        inBatchDeduplicatedCount?: number;
        skippedRows?: { row: number; reason: string }[];
        snapshotSaved?: boolean;
        snapshotLabel?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || `Upload failed (${res.status})`);
      }
      const combinedSkipped = [
        ...parsedManual.skippedRows.map((s) => ({ row: s.line, reason: s.reason })),
        ...(json.skippedRows ?? []),
      ];
      setManualReport({
        insertedCount: json.insertedCount ?? parsedManual.rows.length,
        gamesCount: json.gamesCount ?? parsedManual.gamesCount,
        newGamesCount: json.newGamesCount ?? parsedManual.gamesCount,
        replacedGamesCount: json.replacedGamesCount ?? 0,
        replacedGameIds: json.replacedGameIds ?? [],
        inBatchDeduplicatedCount: json.inBatchDeduplicatedCount ?? 0,
        skippedRows: combinedSkipped,
        mappedColumnsCount: parsedManual.mappedColumns.length,
        extraneousColumns: parsedManual.extraneousColumns,
        snapshotSaved: Boolean(json.snapshotSaved),
        snapshotLabel: json.snapshotLabel ?? "Pre-Manual Upload",
      });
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

  const effectiveTab: DataHubTab =
    mode === "backup_restore"
      ? "backup_restore"
      : mode === "match_import" &&
        activeTab !== "riot_id" &&
        activeTab !== "manual_csv"
      ? statsProvider === "google_sheet"
        ? "manual_csv"
        : "riot_id"
      : activeTab;

  const tabOptions =
    mode === "match_import"
      ? ([
          ["manual_csv", "Upload CSV / TSV / JSON", FileSpreadsheet],
          ["riot_id", "Pull Single Riot Match ID", KeyRound],
        ] as const)
      : ([
          ["riot_id", "Riot Match ID", KeyRound],
          ["manual_csv", "Manual Stats (CSV / JSON)", FileSpreadsheet],
          ["draft_override", "Manual Draft Override", Swords],
          ["backup_restore", "Backup & Restore", Archive],
        ] as const);

  const innerContent = (
      <div className={mode === "all" ? "pt-2 space-y-3 border-t border-white/10" : "space-y-3"}>
        {mode !== "backup_restore" && (
          <div className="flex flex-wrap items-center gap-1.5">
            {tabOptions.map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`xp-btn text-[11px] px-2.5 py-1 ${
                  effectiveTab === key ? "xp-btn-primary" : ""
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        )}

        {/* TAB 1: RIOT MATCH ID */}
        {effectiveTab === "riot_id" && (
          <form onSubmit={handleRiotMatchImport} className="space-y-2.5">
            <div className="p-2 rounded bg-black/30 border border-white/10 text-[11px] text-[#a6a89e] space-y-1">
              <p>
                Pulls full 10-player stats, @15 gold diff, and draft picks/bans
                directly from Riot Match-V5 into <strong>{seasonName}</strong>{" "}
                (auto-backs up &amp; replaces any existing Game ID).
              </p>
              <p className="text-[#c7c5b8]">
                <strong>Note:</strong> Riot Match-V5 only indexes{" "}
                <strong>Tournament Code</strong>, Ranked, or Normal games. For
                standard custom lobbies (<code>.rofl</code> exports), use{" "}
                <strong>Upload CSV / TSV / JSON</strong> instead.
              </p>
            </div>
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
                  {importingRiot
                    ? "Fetching Match-V5 & Saving..."
                    : "Import from Riot"}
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
        {effectiveTab === "manual_csv" && (
          <div className="space-y-2.5">
            <div className="space-y-1 text-[11px] text-[#a6a89e]">
              <p>
                Upload or paste custom match stats into{" "}
                <strong>{seasonName}</strong>. Existing DB rows with the same Game
                ID are backed up and replaced automatically.
              </p>
              {statsProvider === "google_sheet" && (
                <p className="text-[#f0c020]/90">
                  <strong>Google Sheet-backed season:</strong> Uploaded games
                  temporarily override missing or incomplete rows from the master
                  sheet and automatically bounce back once the master sheet is
                  complete.
                </p>
              )}
              <p className="break-words">
                <strong>Flexible CSV/TSV/JSON:</strong> Auto-maps standard and
                extended league columns (e.g.{" "}
                <code>Blue/Red</code>, <code>GDiff@15</code>,{" "}
                <code>Solo Kills</code>, <code>First Blood Participation</code>,{" "}
                <code>? Pings</code>, <code>Summoner D/F</code>) and ignores
                extraneous derived columns.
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
              <div className="text-[11px] text-[#c7c5b8] space-y-0.5">
                {parsedManual.error ? (
                  <span className="text-[#ff857a] font-bold">
                    {parsedManual.error}
                  </span>
                ) : parsedManual.rows.length > 0 ? (
                  <>
                    <div>
                      <strong>Pre-flight:</strong> {parsedManual.rows.length}{" "}
                      rows ({parsedManual.gamesCount} games) ready ·{" "}
                      {parsedManual.mappedColumns.length} cols mapped
                      {parsedManual.extraneousColumns.length > 0 &&
                        ` · ${parsedManual.extraneousColumns.length} extraneous ignored`}
                      {parsedManual.skippedRows.length > 0 &&
                        ` · ${parsedManual.skippedRows.length} skipped`}
                    </div>
                    <div className="text-[10px] text-[#a6a89e]">
                      Will back up existing DB rows, replace matching Game IDs,
                      and refresh public /stats.
                    </div>
                  </>
                ) : (
                  <span className="text-[#a6a89e]">
                    Select a file or paste CSV/TSV/JSON above to preview before
                    importing.
                  </span>
                )}
              </div>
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
                  {uploadingManual
                    ? "Backing up & Importing..."
                    : `Import ${parsedManual.gamesCount || ""} ${
                        parsedManual.gamesCount === 1 ? "Game" : "Games"
                      }`.trim()}
                </span>
              </button>
            </div>
            {manualReport && (
              <div className="p-2.5 bg-[#143320]/90 border border-[#3a804d] rounded text-[11px] text-[#d5f5c6] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-[#7cd438]">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Imported {manualReport.insertedCount} rows across{" "}
                      {manualReport.gamesCount} game(s) into {seasonName}
                    </span>
                  </div>
                  {onGoToSafety && manualReport.snapshotSaved && (
                    <button
                      type="button"
                      onClick={onGoToSafety}
                      className="text-[10px] underline text-[#f0c020] hover:text-white shrink-0"
                    >
                      View Backup in Stage 4 →
                    </button>
                  )}
                </div>
                <ul className="list-disc pl-5 space-y-0.5 text-[10px]">
                  <li>
                    <strong>Games:</strong> {manualReport.newGamesCount} new,{" "}
                    {manualReport.replacedGamesCount} overwritten/deduplicated
                    {manualReport.inBatchDeduplicatedCount > 0
                      ? ` (${manualReport.inBatchDeduplicatedCount} in-file duplicate row(s) collapsed)`
                      : ""}
                  </li>
                  <li>
                    <strong>Columns:</strong> {manualReport.mappedColumnsCount}{" "}
                    mapped
                    {manualReport.extraneousColumns.length > 0
                      ? `; ${manualReport.extraneousColumns.length} extraneous ignored (${manualReport.extraneousColumns
                          .slice(0, 6)
                          .join(", ")}${
                          manualReport.extraneousColumns.length > 6 ? ", ..." : ""
                        })`
                      : ""}
                  </li>
                  {manualReport.skippedRows.length > 0 && (
                    <li className="text-[#f0c020]">
                      <strong>Skipped rows ({manualReport.skippedRows.length}):</strong>{" "}
                      {manualReport.skippedRows
                        .slice(0, 3)
                        .map((s) => `Row ${s.row} (${s.reason})`)
                        .join(", ")}
                    </li>
                  )}
                  <li>
                    <strong>Safety Backup:</strong>{" "}
                    {manualReport.snapshotSaved
                      ? `Saved "${manualReport.snapshotLabel}" (reversible in Stage 4: Backup & Restore)`
                      : "Skipped (no prior DB rows or backup unavailable)"}
                  </li>
                </ul>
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
        {effectiveTab === "draft_override" && (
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
        {effectiveTab === "backup_restore" && (
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
              <div className="xp-inset px-2.5 py-2 text-[11px] text-[#c7c5b8] space-y-1 border border-white/10 flex-1">
                <div>
                  <strong className="text-[#86efac]">Backed up here:</strong>{" "}
                  All stats-related data (match results, Riot API data, drafts).
                  This also auto-saves before any manual overwrite.
                </div>
                <div>
                  <strong className="text-[#f0c020]">Not touched here:</strong>{" "}
                  Season Setup (divisions, teams, rosters, schedules, editions).
                  To back up or restore Season Setup, use{" "}
                  <strong className="text-[#f0ede0]">
                    Admin Console &rarr; Backup &amp; Restore
                  </strong>
                  .
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={creatingBackup || !seasonId}
                  onClick={() => void handleCreateStatsBackup()}
                  className="xp-btn xp-btn-primary text-xs"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>
                    {creatingBackup
                      ? "Creating Backup..."
                      : "Backup Season Stats Now"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={loadingSnapshots || !seasonId}
                  onClick={() => void loadStatsSnapshots()}
                  className="xp-btn text-xs"
                  title="Refresh backups"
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
                Loading backups...
              </div>
            ) : statsSnapshots.length === 0 ? (
              <div className="xp-inset p-3 text-[11px] text-[#a6a89e]">
                No stats backups saved for this season yet.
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
  );

  if (mode !== "all") {
    return innerContent;
  }

  return (
    <details className="p-2.5 bg-black/30 border border-white/10 rounded space-y-2.5">
      <summary className="cursor-pointer font-bold text-xs uppercase tracking-wider text-[#f0c020] select-none flex items-center gap-2">
        <Database className="w-3.5 h-3.5 shrink-0" />
        <span>Data Import &amp; Overrides</span>
      </summary>
      {innerContent}
    </details>
  );
}
