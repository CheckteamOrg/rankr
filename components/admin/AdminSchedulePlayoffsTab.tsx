"use client";

import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { createClient } from "@/utils/supabase/client";
import {
  AdminWeekGroupsEditor,
  type AdminWeekGroupsEditorHandle,
} from "@/components/admin/AdminWeekGroupsEditor";
import type {
  Division,
  DivisionPlayoffBracket,
  PlayoffBracketFormat,
  PlayoffBracketSeedSlot,
  Season,
  SeasonConfigBackup,
  SeasonMatch,
  StatsWeekGroup,
  Team,
  TournamentCode,
} from "@/types/database";
import {
  applyBracketSlotOverrides,
  buildStandardPlayoffBracket,
  getSeedCountForFormat,
  type BracketSlotOverride,
} from "@/utils/playoffBrackets";
import { suggestNextSwissRoundPairings } from "@/utils/swissEngine";
import {
  PLAYOFF_ROUND_PRESETS,
  suggestPlayoffRoundLabel,
} from "@/utils/playoffRounds";
import {
  ArrowLeftRight,
  Calendar,
  Check,
  Copy,
  KeyRound,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Trophy,
  X,
} from "lucide-react";

export interface AdminSchedulePlayoffsTabHandle {
  saveAll: () => Promise<boolean>;
}

interface AdminSchedulePlayoffsTabProps {
  season: Season;
  divisions: Division[];
  selectedDivId: string;
  teams: Team[];
  matches: SeasonMatch[];
  backups: SeasonConfigBackup[];
  currentUserId: string;
  busy: boolean;
  hideSaveButtons?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onSavePlayoffBracket: (
    season: Season,
    divisionId: string,
    divisionName: string,
    bracket: DivisionPlayoffBracket | null
  ) => Promise<void>;
  onRevalidate: () => void | Promise<void>;
  onRefresh: () => Promise<void>;
  onStatusMsg: (msg: string) => void;
  onWeekGroupsSaved?: (groups: StatsWeekGroup[] | null) => void;
}

function generateRoundRobinPairings(
  teamIds: string[]
): { roundNumber: number; teamAId: string; teamBId: string }[] {
  if (teamIds.length < 2) return [];
  const pool: (string | null)[] = [...teamIds];
  if (pool.length % 2 === 1) pool.push(null);
  const n = pool.length;
  const totalRounds = n - 1;
  const result: { roundNumber: number; teamAId: string; teamBId: string }[] = [];

  for (let r = 0; r < totalRounds; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = pool[i];
      const b = pool[n - 1 - i];
      if (a && b) {
        result.push({
          roundNumber: r + 1,
          teamAId: r % 2 === 0 ? a : b,
          teamBId: r % 2 === 0 ? b : a,
        });
      }
    }
    const fixed = pool[0];
    const last = pool.pop()!;
    pool.splice(1, 0, last);
    pool[0] = fixed;
  }

  return result;
}

function toDateTimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function defaultEightPmLocalValue(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T20:00`;
}

export const AdminSchedulePlayoffsTab = forwardRef<
  AdminSchedulePlayoffsTabHandle,
  AdminSchedulePlayoffsTabProps
>(function AdminSchedulePlayoffsTab(
  {
    season,
    divisions,
    selectedDivId,
    teams,
    matches,
    backups,
    currentUserId,
    busy,
    hideSaveButtons = false,
    onDirtyChange,
    onSavePlayoffBracket,
    onRevalidate,
    onRefresh,
    onStatusMsg,
    onWeekGroupsSaved,
  },
  ref
) {
  const supabase = createClient();
  const [localBusy, setLocalBusy] = useState(false);
  const weekGroupsRef = useRef<AdminWeekGroupsEditorHandle | null>(null);
  const [weekGroupsDirty, setWeekGroupsDirty] = useState(false);
  const saveAllRef = useRef<() => Promise<boolean>>(async () => true);

  useImperativeHandle(
    ref,
    () => ({
      saveAll: () => saveAllRef.current(),
    }),
    []
  );

  // Add match form state
  const [newStage, setNewStage] = useState<"regular" | "playoffs">("regular");
  const [newRoundNum, setNewRoundNum] = useState<number>(1);
  const [newBestOf, setNewBestOf] = useState<number>(
    season.default_best_of ?? 1
  );
  const [newTeamAId, setNewTeamAId] = useState<string>("");
  const [newTeamBId, setNewTeamBId] = useState<string>("");
  const [newSideChoice, setNewSideChoice] = useState<"a_blue" | "b_blue" | "tbd">("a_blue");
  const [newScheduledAt, setNewScheduledAt] = useState<string>("");

  // Playoff bracket draft state per division
  const [bracketFormat, setBracketFormat] =
    useState<PlayoffBracketFormat>("4-team");
  const [bracketScope, setBracketScope] = useState<"division" | "all">(() =>
    season.playoff_brackets?.["all"] ? "all" : "division"
  );
  const [customizeMatchups, setCustomizeMatchups] = useState(false);
  const [slotOverrides, setSlotOverrides] = useState<
    Record<string, BracketSlotOverride>
  >({});
  const [seedTeamIds, setSeedTeamIds] = useState<string[]>(["", "", "", ""]);
  const [codeModalMatch, setCodeModalMatch] = useState<SeasonMatch | null>(null);
  const [codeModalRows, setCodeModalRows] = useState<TournamentCode[]>([]);
  const [codeModalLoading, setCodeModalLoading] = useState(false);
  const [codeModalBusyKey, setCodeModalBusyKey] = useState<string | null>(null);
  const [copiedModalCode, setCopiedModalCode] = useState<string | null>(null);
  const [importGameNum, setImportGameNum] = useState<number | null>(null);
  const [importMatchIdInput, setImportMatchIdInput] = useState("");
  const [scoreDrafts, setScoreDrafts] = useState<
    Record<string, { a: string; b: string }>
  >({});

  const showTournamentCodes = (season.stats_provider ?? "google_sheet") !== "none";

  const clearScoreDraft = (matchId: string) => {
    setScoreDrafts((prev) => {
      if (!(matchId in prev)) return prev;
      const next = { ...prev };
      delete next[matchId];
      return next;
    });
  };

  async function handleCommitManualScore(m: SeasonMatch) {
    const draft = scoreDrafts[m.id];
    if (!draft) return;
    const rawA = draft.a.trim();
    const rawB = draft.b.trim();
    if (!rawA && !rawB) {
      clearScoreDraft(m.id);
      if (m.team_a_score == null && m.team_b_score == null) return;
      await handleUpdateMatch(m.id, {
        team_a_score: null,
        team_b_score: null,
        winner_team_id: null,
        status: "scheduled",
      });
      return;
    }
    const numA = rawA === "" ? 0 : Number(rawA);
    const numB = rawB === "" ? 0 : Number(rawB);
    if (
      !Number.isInteger(numA) ||
      !Number.isInteger(numB) ||
      numA < 0 ||
      numB < 0
    ) {
      onStatusMsg("Scores must be non-negative whole numbers.");
      return;
    }
    if (m.team_a_score === numA && m.team_b_score === numB) {
      clearScoreDraft(m.id);
      return;
    }
    const winnerId =
      numA > numB
        ? m.team_a_id
        : numB > numA
        ? m.team_b_id
        : null;
    await handleUpdateMatch(m.id, {
      team_a_score: numA,
      team_b_score: numB,
      winner_team_id: winnerId,
      status: numA > 0 || numB > 0 ? "completed" : "scheduled",
    });
    clearScoreDraft(m.id);
  }

  const activeDiv =
    divisions.find((d) => d.id === selectedDivId) ?? divisions[0] ?? null;
  const isDivisionless = divisions.length === 0;
  const divId: string | null = activeDiv?.id ?? null;
  const divName = activeDiv?.name ?? season.name;

  useEffect(() => {
    setNewTeamAId("");
    setNewTeamBId("");
    setScoreDrafts({});
  }, [season.id, divId]);

  const effectiveBracketScopeKey =
    isDivisionless || (bracketScope === "all" && divisions.length > 1)
      ? "all"
      : activeDiv?.id ?? "all";
  const isSeasonWideBracket = effectiveBracketScopeKey === "all";
  const bracketScopeLabel = isDivisionless
    ? season.name
    : isSeasonWideBracket
    ? "Season-Wide (All Divisions)"
    : activeDiv?.name ?? "Division";

  const savedBracket =
    season.playoff_brackets?.[effectiveBracketScopeKey] ?? null;

  const bracketDirty = (() => {
    const savedFmt = savedBracket?.format ?? "4-team";
    const savedCnt = getSeedCountForFormat(savedFmt);
    const savedSeeds = Array.from(
      { length: savedCnt },
      (_, idx) =>
        savedBracket?.seeds.find((sd) => sd.seed === idx + 1)?.teamId ?? ""
    );
    const hasCustomOverrides = Object.keys(slotOverrides).length > 0;
    if (!savedBracket) {
      return (
        seedTeamIds.some(Boolean) ||
        bracketFormat !== "4-team" ||
        hasCustomOverrides
      );
    }
    const baseStd = buildStandardPlayoffBracket(
      savedFmt,
      savedBracket.seeds
    );
    const savedDiffersFromStd = savedBracket.matches.some((m, i) => {
      const stdM = baseStd.matches[i];
      return stdM && (m.teamAId !== stdM.teamAId || m.teamBId !== stdM.teamBId);
    });
    return (
      bracketFormat !== savedFmt ||
      seedTeamIds.length !== savedSeeds.length ||
      seedTeamIds.some((id, idx) => id !== savedSeeds[idx]) ||
      (hasCustomOverrides && !savedDiffersFromStd) ||
      hasCustomOverrides
    );
  })();

  useEffect(() => {
    onDirtyChange?.(weekGroupsDirty || bracketDirty);
  }, [weekGroupsDirty, bracketDirty, onDirtyChange]);

  useEffect(() => {
    const fmt = savedBracket?.format ?? "4-team";
    const cnt = getSeedCountForFormat(fmt);
    setBracketFormat(fmt);
    setSeedTeamIds(
      Array.from({ length: cnt }, (_, idx) => {
        return savedBracket?.seeds.find((sd) => sd.seed === idx + 1)?.teamId ?? "";
      })
    );
  }, [activeDiv?.id, savedBracket]);

  const [localTzLabel, setLocalTzLabel] = useState<string>("Local");
  const [newPlayoffPreset, setNewPlayoffPreset] = useState<string>("Semifinals");
  const [newCustomRoundLabel, setNewCustomRoundLabel] = useState<string>("");

  useEffect(() => {
    try {
      const tz =
        new Intl.DateTimeFormat(undefined, { timeZoneName: "short" })
          .formatToParts(new Date())
          .find((p) => p.type === "timeZoneName")?.value ?? "Local";
      setLocalTzLabel(tz);
    } catch {
      setLocalTzLabel("Local");
    }
  }, []);

  useEffect(() => {
    setNewBestOf(season.default_best_of ?? 1);
  }, [season.id, season.default_best_of]);

  useEffect(() => {
    const divWithDates = matches.filter(
      (m) =>
        m.season_id === season.id &&
        (isDivisionless ? m.division_id === null : m.division_id === divId) &&
        Boolean(m.scheduled_at)
    );
    const latest = divWithDates[divWithDates.length - 1];
    setNewScheduledAt(
      latest?.scheduled_at
        ? toDateTimeLocalValue(latest.scheduled_at)
        : defaultEightPmLocalValue()
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [season.id, divId, isDivisionless]);

  useEffect(() => {
    const roundExisting = matches.filter(
      (m) =>
        m.season_id === season.id &&
        (isDivisionless ? m.division_id === null : m.division_id === divId) &&
        m.stage === newStage &&
        m.round_number === newRoundNum
    );
    if (roundExisting.length === 0) return;
    const dated = roundExisting.find((m) => m.scheduled_at);
    if (dated?.scheduled_at) {
      setNewScheduledAt(toDateTimeLocalValue(dated.scheduled_at));
    }
    setNewBestOf(roundExisting[0].best_of);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [season.id, divId, isDivisionless, newStage, newRoundNum]);

  const divNameById = new Map(divisions.map((d) => [d.id, d.name]));
  const seasonDivIdSet = new Set(divisions.map((d) => d.id));
  const seasonTeams = [...teams]
    .filter(
      (t) =>
        (t.season_id === season.id ||
          (t.division_id ? seasonDivIdSet.has(t.division_id) : false)) &&
        t.is_active
    )
    .sort((a, b) => a.default_order - b.default_order || a.name.localeCompare(b.name));
  const divTeams = isDivisionless
    ? seasonTeams
    : seasonTeams.filter((t) => t.division_id === divId);
  const bracketEligibleTeams = isSeasonWideBracket ? seasonTeams : divTeams;
  const teamById = new Map(seasonTeams.map((t) => [t.id, t]));

  const divMatches = matches
    .filter(
      (m) =>
        m.season_id === season.id &&
        (isDivisionless || m.division_id === divId || m.division_id === null)
    )
    .sort((a, b) => {
      if (a.stage !== b.stage) return a.stage === "regular" ? -1 : 1;
      return a.round_number - b.round_number;
    });

  const divBackups = backups
    .filter(
      (b) =>
        b.season_id === season.id &&
        (isDivisionless || isSeasonWideBracket
          ? b.division_id === null || (divId ? b.division_id === divId : true)
          : b.division_id === divId || b.division_id === null)
    )
    .slice(0, 10);

  const isDisabled = busy || localBusy;
  const roundTerm = season.stats_round_label?.trim() || "Round";

  async function saveBackupSnapshot(
    type: "schedule" | "playoff_bracket",
    label: string,
    payload: unknown
  ) {
    await supabase.from("season_config_backups").insert({
      season_id: season.id,
      division_id:
        isDivisionless || (type === "playoff_bracket" && isSeasonWideBracket)
          ? null
          : divId,
      backup_type: type,
      label,
      payload,
      created_by: currentUserId,
    });
  }

  async function handleGenerateRoundRobin() {
    if (divTeams.length < 2) {
      onStatusMsg(
        isDivisionless
          ? "Need at least 2 active teams in this season."
          : "Need at least 2 active teams in this division."
      );
      return;
    }
    const regularExisting = divMatches.filter((m) => m.stage === "regular");
    if (
      regularExisting.length > 0 &&
      !window.confirm(
        `Replace ${regularExisting.length} existing regular-season matches for ${divName}? (A backup snapshot will be saved first.)`
      )
    ) {
      return;
    }

    setLocalBusy(true);
    try {
      if (regularExisting.length > 0) {
        await saveBackupSnapshot(
          "schedule",
          `Before Round Robin (${divName})`,
          regularExisting
        );
        const delBase = supabase
          .from("season_matches")
          .delete()
          .eq("season_id", season.id)
          .eq("stage", "regular");
        const { error: delErr } = divId
          ? await delBase.eq("division_id", divId)
          : await delBase.is("division_id", null);
        if (delErr) throw new Error(delErr.message);
      }

      const pairings = generateRoundRobinPairings(divTeams.map((t) => t.id));
      const rows = pairings.map((p) => ({
        season_id: season.id,
        division_id: divId,
        stage: "regular" as const,
        round_number: p.roundNumber,
        round_label: `${roundTerm} ${p.roundNumber}`,
        best_of: season.default_best_of ?? 1,
        team_a_id: p.teamAId,
        team_b_id: p.teamBId,
        game1_blue_team_id: p.teamAId,
        status: "scheduled" as const,
      }));

      const { error: insErr } = await supabase
        .from("season_matches")
        .insert(rows);
      if (insErr) throw new Error(insErr.message);

      onStatusMsg(
        `Generated ${rows.length} regular-season matches for ${divName}.`
      );
      await onRevalidate();
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to generate schedule";
      onStatusMsg(
        msg.includes("relation")
          ? "Error: Run migration 038_schedule_captains_tournaments.sql first."
          : `Error: ${msg}`
      );
    } finally {
      setLocalBusy(false);
    }
  }

  async function handleAddMatch(e: React.FormEvent) {
    e.preventDefault();
    if (!newTeamAId || !newTeamBId || newTeamAId === newTeamBId) {
      onStatusMsg("Select two different teams.");
      return;
    }
    setLocalBusy(true);
    try {
      const label =
        newStage === "playoffs"
          ? newPlayoffPreset === "__custom__"
            ? newCustomRoundLabel.trim() || `Playoffs R${newRoundNum}`
            : newPlayoffPreset
          : `${roundTerm} ${newRoundNum}`;
      const tAObj = teamById.get(newTeamAId);
      const tBObj = teamById.get(newTeamBId);
      const isCrossDivMatch = Boolean(
        newStage === "playoffs" &&
          tAObj &&
          tBObj &&
          tAObj.division_id !== tBObj.division_id
      );
      const { error } = await supabase.from("season_matches").insert({
        season_id: season.id,
        division_id: isCrossDivMatch ? null : divId,
        stage: newStage,
        round_number: newRoundNum,
        round_label: label,
        best_of: newBestOf,
        team_a_id: newTeamAId,
        team_b_id: newTeamBId,
        game1_blue_team_id:
          newSideChoice === "a_blue"
            ? newTeamAId
            : newSideChoice === "b_blue"
            ? newTeamBId
            : null,
        scheduled_at: newScheduledAt
          ? new Date(newScheduledAt).toISOString()
          : null,
        status: "scheduled",
      });
      if (error) throw new Error(error.message);
      setNewTeamAId("");
      setNewTeamBId("");
      onStatusMsg(`Added ${label} match.`);
      await onRevalidate();
      await onRefresh();
    } catch (err) {
      onStatusMsg(
        `Error: ${err instanceof Error ? err.message : "Failed to add match"}`
      );
    } finally {
      setLocalBusy(false);
    }
  }

  async function handleUpdateMatch(
    matchId: string,
    patch: Partial<
      Pick<
        SeasonMatch,
        | "status"
        | "best_of"
        | "scheduled_at"
        | "team_a_id"
        | "team_b_id"
        | "game1_blue_team_id"
        | "team_a_score"
        | "team_b_score"
        | "winner_team_id"
      >
    >
  ) {
    setLocalBusy(true);
    const { error } = await supabase
      .from("season_matches")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", matchId);
    if (error) {
      onStatusMsg(`Error: ${error.message}`);
    } else {
      await onRevalidate();
      await onRefresh();
    }
    setLocalBusy(false);
  }

  async function handleUpdateRound(
    roundMatches: SeasonMatch[],
    patch: Partial<Pick<SeasonMatch, "best_of" | "scheduled_at" | "round_label">>
  ) {
    if (roundMatches.length === 0) return;
    setLocalBusy(true);
    try {
      const { error } = await supabase
        .from("season_matches")
        .update(patch)
        .in(
          "id",
          roundMatches.map((m) => m.id)
        );
      if (error) {
        onStatusMsg(`Error: ${error.message}`);
      } else {
        await onRevalidate();
        await onRefresh();
      }
    } finally {
      setLocalBusy(false);
    }
  }

  async function openCodeModal(match: SeasonMatch) {
    setCodeModalMatch(match);
    setCodeModalRows([]);
    setCodeModalLoading(true);
    try {
      const res = await fetch(
        `/api/matches/tournament-code?matchId=${encodeURIComponent(match.id)}`
      );
      const json = (await res.json().catch(() => null)) as {
        codes?: TournamentCode[];
        error?: string;
      } | null;
      if (!res.ok) {
        onStatusMsg(`Error loading codes: ${json?.error ?? "Request failed"}`);
        return;
      }
      setCodeModalRows(json?.codes ?? []);
    } finally {
      setCodeModalLoading(false);
    }
  }

  async function handleModalCodeAction(
    matchId: string,
    gameNumber: number,
    regenerate: boolean,
    forceReplaceCompleted = false
  ) {
    if (
      regenerate &&
      !forceReplaceCompleted &&
      !window.confirm(
        `Re-issue Game ${gameNumber} tournament code? The previous code will be superseded.`
      )
    ) {
      return;
    }
    const key = `${matchId}-${gameNumber}`;
    setCodeModalBusyKey(key);
    try {
      const res = await fetch("/api/matches/tournament-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          matchId,
          gameNumber,
          regenerate,
          forceReplaceCompleted,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        codeRow?: TournamentCode;
        requiresForce?: boolean;
        existingGameId?: string | null;
        error?: string;
      } | null;
      if (res.status === 409 && json?.requiresForce) {
        const confirmed = window.confirm(
          `Game ${gameNumber} already has completed stats (Game ID: ${
            json.existingGameId ?? "recorded"
          }). Re-issuing will supersede the old code and clear its ingested stats. Continue?`
        );
        if (confirmed) {
          setCodeModalBusyKey(null);
          await handleModalCodeAction(matchId, gameNumber, true, true);
        }
        return;
      }
      if (!res.ok || !json?.codeRow) {
        onStatusMsg(`Error: ${json?.error ?? "Failed to generate code"}`);
        return;
      }
      setCodeModalRows((prev) => [
        ...prev.filter((c) => c.game_number !== gameNumber),
        json.codeRow!,
      ]);
      onStatusMsg(
        regenerate
          ? `Re-issued Game ${gameNumber} tournament code.`
          : `Generated Game ${gameNumber} tournament code.`
      );
    } finally {
      setCodeModalBusyKey(null);
    }
  }

  async function handleModalIngestMatch(
    matchId: string,
    gameNumber: number,
    riotMatchId: string,
    tournamentCodeId?: string
  ) {
    const trimmed = riotMatchId.trim();
    if (!trimmed) return;
    const key = `${matchId}-${gameNumber}`;
    setCodeModalBusyKey(key);
    try {
      const res = await fetch("/api/admin/ingest-riot-match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seasonId: season.id,
          riotMatchId: trimmed,
          matchId,
          gameNumber,
          tournamentCodeId,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        gameId?: string;
        blueTeam?: string;
        redTeam?: string;
        error?: string;
      } | null;
      if (!res.ok) {
        onStatusMsg(`Error: ${json?.error ?? "Failed to ingest Riot match"}`);
        return;
      }
      setImportGameNum(null);
      setImportMatchIdInput("");
      onStatusMsg(
        `Ingested Game ${gameNumber} (${json?.blueTeam ?? "Blue"} vs ${
          json?.redTeam ?? "Red"
        }, ID ${json?.gameId ?? trimmed}).`
      );
      if (codeModalMatch) {
        await openCodeModal(codeModalMatch);
      }
      await onRefresh();
    } finally {
      setCodeModalBusyKey(null);
    }
  }

  async function handleDeleteMatch(matchId: string) {
    if (!window.confirm("Delete this scheduled match?")) return;
    setLocalBusy(true);
    const { error } = await supabase
      .from("season_matches")
      .delete()
      .eq("id", matchId);
    if (error) {
      onStatusMsg(`Error: ${error.message}`);
    } else {
      onStatusMsg("Deleted scheduled match.");
      await onRevalidate();
      await onRefresh();
    }
    setLocalBusy(false);
  }

  async function handleSaveBracketWithBackup(): Promise<boolean> {
    const seedCount = getSeedCountForFormat(bracketFormat);
    if (seedTeamIds.some((id) => !id)) {
      onStatusMsg(`Error: Select all ${seedCount} seed teams before saving.`);
      return false;
    }
    if (new Set(seedTeamIds).size !== seedCount) {
      onStatusMsg("Error: Each seed must be a different team.");
      return false;
    }

    const confirmedSeeds: PlayoffBracketSeedSlot[] = seedTeamIds.map(
      (tid, idx) => {
        const tm = teamById.get(tid);
        return {
          seed: idx + 1,
          teamId: tid,
          teamName: tm?.name ?? tid,
          logoUrl: tm?.logo_url ?? null,
        };
      }
    );
    const nextBracketBase = buildStandardPlayoffBracket(
      bracketFormat,
      confirmedSeeds
    );
    const nextBracket =
      Object.keys(slotOverrides).length > 0
        ? applyBracketSlotOverrides(nextBracketBase, slotOverrides)
        : nextBracketBase;

    if (savedBracket) {
      await saveBackupSnapshot(
        "playoff_bracket",
        `Before updating ${savedBracket.format} (${bracketScopeLabel})`,
        savedBracket
      );
    }
    await onSavePlayoffBracket(
      season,
      effectiveBracketScopeKey,
      bracketScopeLabel,
      nextBracket
    );
    setSlotOverrides({});
    return true;
  }

  saveAllRef.current = async () => {
    if (weekGroupsDirty || !bracketDirty) {
      const okWeeks = await weekGroupsRef.current?.save();
      if (okWeeks === false) return false;
    }
    if (bracketDirty) {
      const okBracket = await handleSaveBracketWithBackup();
      if (!okBracket) return false;
    }
    return true;
  };

  async function handleClearBracketWithBackup() {
    if (
      !window.confirm(
        `Clear the saved playoff bracket for ${bracketScopeLabel}? (A backup snapshot will be saved automatically first.)`
      )
    ) {
      return;
    }
    if (savedBracket) {
      await saveBackupSnapshot(
        "playoff_bracket",
        `Before clearing ${savedBracket.format} (${bracketScopeLabel})`,
        savedBracket
      );
    }
    await onSavePlayoffBracket(
      season,
      effectiveBracketScopeKey,
      bracketScopeLabel,
      null
    );
    setSlotOverrides({});
  }

  async function handleRestoreBackup(backup: SeasonConfigBackup) {
    if (!window.confirm(`Restore backup "${backup.label || backup.backup_type}"?`)) {
      return;
    }
    setLocalBusy(true);
    try {
      if (backup.backup_type === "playoff_bracket") {
        await onSavePlayoffBracket(
          season,
          effectiveBracketScopeKey,
          bracketScopeLabel,
          backup.payload as DivisionPlayoffBracket
        );
      } else if (backup.backup_type === "schedule" && Array.isArray(backup.payload)) {
        const delBase = supabase
          .from("season_matches")
          .delete()
          .eq("season_id", season.id)
          .eq("stage", "regular");
        if (divId) {
          await delBase.eq("division_id", divId);
        } else {
          await delBase.is("division_id", null);
        }
        const restoreRows = (backup.payload as SeasonMatch[]).map((m) => ({
          season_id: season.id,
          division_id: divId,
          stage: m.stage,
          round_number: m.round_number,
          round_label: m.round_label,
          best_of: m.best_of,
          team_a_id: m.team_a_id,
          team_b_id: m.team_b_id,
          game1_blue_team_id:
            m.game1_blue_team_id ?? (m.stage === "regular" ? m.team_a_id : null),
          scheduled_at: m.scheduled_at,
          status: m.status,
          bracket_slot_id: m.bracket_slot_id,
        }));
        if (restoreRows.length > 0) {
          const { error } = await supabase
            .from("season_matches")
            .insert(restoreRows);
          if (error) throw new Error(error.message);
        }
        onStatusMsg(`Restored ${restoreRows.length} scheduled matches.`);
        await onRevalidate();
        await onRefresh();
      }
    } catch (err) {
      onStatusMsg(
        `Error: ${err instanceof Error ? err.message : "Failed to restore backup"}`
      );
    } finally {
      setLocalBusy(false);
    }
  }

  const seedCount = getSeedCountForFormat(bracketFormat);
  const previewSlots: PlayoffBracketSeedSlot[] = seedTeamIds.map((tid, idx) => {
    const tm = teamById.get(tid);
    return {
      seed: idx + 1,
      teamId: tid,
      teamName: tm?.name ?? `Seed #${idx + 1}`,
      logoUrl: tm?.logo_url ?? null,
    };
  });
  const previewBracketBase = buildStandardPlayoffBracket(
    bracketFormat,
    previewSlots
  );
  const previewBracket =
    Object.keys(slotOverrides).length > 0
      ? applyBracketSlotOverrides(previewBracketBase, slotOverrides)
      : previewBracketBase;
  const previewMatchById = new Map(
    previewBracket.matches.map((m) => [m.id, m])
  );
  const hasLowerBracket = previewBracket.matches.some(
    (m) => m.bracketSide === "lower"
  );

  function resolvePreviewSide(
    teamId: string | null | undefined,
    seed: number | null | undefined,
    sourceMatchId?: string | null,
    loserSourceMatchId?: string | null
  ): { name: string; logo: string | null; seed: number | null; isPlaceholder: boolean } {
    if (teamId) {
      const tm = teamById.get(teamId);
      return {
        name: tm?.name ?? (seed ? `Seed #${seed}` : "TBD"),
        logo: tm?.logo_url ?? null,
        seed: seed ?? null,
        isPlaceholder: !tm,
      };
    }
    if (sourceMatchId) {
      const srcLabel =
        previewMatchById.get(sourceMatchId)?.label ?? "Previous Match";
      return {
        name: `Winner of ${srcLabel}`,
        logo: null,
        seed: null,
        isPlaceholder: true,
      };
    }
    if (loserSourceMatchId) {
      const srcLabel =
        previewMatchById.get(loserSourceMatchId)?.label ?? "Previous Match";
      return {
        name: `Loser of ${srcLabel}`,
        logo: null,
        seed: null,
        isPlaceholder: true,
      };
    }
    return {
      name: seed ? `Seed #${seed}` : "TBD",
      logo: null,
      seed: seed ?? null,
      isPlaceholder: true,
    };
  }

  function groupPreviewRounds(side: "upper" | "lower") {
    const map = new Map<
      number,
      { roundOrder: number; roundLabel: string; matches: typeof previewBracket.matches }
    >();
    for (const m of previewBracket.matches) {
      const isLower = m.bracketSide === "lower";
      if ((side === "lower" && !isLower) || (side === "upper" && isLower)) {
        continue;
      }
      const existing = map.get(m.roundOrder) ?? {
        roundOrder: m.roundOrder,
        roundLabel: m.roundLabel,
        matches: [],
      };
      existing.matches.push(m);
      map.set(m.roundOrder, existing);
    }
    return [...map.values()].sort((a, b) => a.roundOrder - b.roundOrder);
  }

  const upperPreviewRounds = groupPreviewRounds("upper");
  const lowerPreviewRounds = groupPreviewRounds("lower");

  return (
    <div className="space-y-4">
      {/* Match Schedule Section */}
      <div className="xp-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
          <div className="flex flex-wrap items-center gap-2">
            <Calendar className="w-4 h-4 text-[#f0c020]" />
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#f0c020]">
              Match Schedule
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {divisions.some(
              (d) =>
                d.id !== activeDiv.id &&
                matches.some(
                  (m) => m.season_id === season.id && m.division_id === d.id
                )
            ) && (
              <select
                value=""
                disabled={isDisabled}
                onChange={async (e) => {
                  const srcDivId = e.target.value;
                  if (!srcDivId) return;
                  const srcDiv = divisions.find((d) => d.id === srcDivId);
                  const srcMatches = matches.filter(
                    (m) =>
                      m.season_id === season.id && m.division_id === srcDivId
                  );
                  if (srcMatches.length === 0) return;
                  if (divMatches.length > 0) {
                    if (
                      !window.confirm(
                        `Apply ${srcDiv?.name ?? "selected division"}'s round dates & formats onto matching rounds in ${divName}? (Your existing matchups are preserved.)`
                      )
                    ) {
                      return;
                    }
                    setLocalBusy(true);
                    try {
                      const srcByRound = new Map<
                        string,
                        { scheduled_at: string | null; best_of: number }
                      >();
                      for (const m of srcMatches) {
                        const key = `${m.stage}:${m.round_number}`;
                        if (!srcByRound.has(key)) {
                          srcByRound.set(key, {
                            scheduled_at: m.scheduled_at,
                            best_of: m.best_of,
                          });
                        }
                      }
                      const updates: Promise<unknown>[] = [];
                      for (const [key, cfg] of srcByRound.entries()) {
                        const [stg, rNumStr] = key.split(":");
                        const targetIds = divMatches
                          .filter(
                            (m) =>
                              m.stage === stg &&
                              m.round_number === Number(rNumStr)
                          )
                          .map((m) => m.id);
                        if (targetIds.length > 0) {
                          updates.push(
                            Promise.resolve(
                              supabase
                                .from("season_matches")
                                .update({
                                  scheduled_at: cfg.scheduled_at,
                                  best_of: cfg.best_of,
                                })
                                .in("id", targetIds)
                            )
                          );
                        }
                      }
                      await Promise.all(updates);
                      onStatusMsg(
                        `Synced round dates & formats from ${srcDiv?.name ?? "division"} into ${divName}.`
                      );
                      await onRevalidate();
                      await onRefresh();
                    } catch (err) {
                      onStatusMsg(
                        `Error: ${
                          err instanceof Error
                            ? err.message
                            : "Failed to sync round dates"
                        }`
                      );
                    } finally {
                      setLocalBusy(false);
                    }
                    return;
                  }
                  setLocalBusy(true);
                  try {
                    const copyRows = srcMatches.map((m) => ({
                      season_id: season.id,
                      division_id: divId,
                      stage: m.stage,
                      round_number: m.round_number,
                      round_label: m.round_label,
                      best_of: m.best_of,
                      scheduled_at: m.scheduled_at,
                      status: "scheduled" as const,
                    }));
                    const { error } = await supabase
                      .from("season_matches")
                      .insert(copyRows);
                    if (error) throw new Error(error.message);
                    onStatusMsg(
                      `Copied ${copyRows.length} match slots from ${srcDiv?.name ?? "division"} into ${divName} (assign teams below).`
                    );
                    await onRevalidate();
                    await onRefresh();
                  } catch (err) {
                    onStatusMsg(
                      `Error: ${
                        err instanceof Error
                          ? err.message
                          : "Failed to copy schedule"
                      }`
                    );
                  } finally {
                    setLocalBusy(false);
                  }
                }}
                className="xp-inset px-2 py-1 text-xs"
              >
                <option value="">Copy round dates from...</option>
                {divisions
                  .filter(
                    (d) =>
                      d.id !== divId &&
                      matches.some(
                        (m) =>
                          m.season_id === season.id && m.division_id === d.id
                      )
                  )
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
            )}
            {season.regular_season_format === "swiss" ? (
              <button
                type="button"
                disabled={isDisabled || divTeams.length < 2}
                onClick={async () => {
                  const existingReg = divMatches.filter(
                    (m) => m.stage === "regular"
                  );
                  const maxRound = existingReg.reduce(
                    (acc, m) => Math.max(acc, m.round_number),
                    0
                  );
                  const nextRound = maxRound + 1;
                  const pairings = suggestNextSwissRoundPairings(
                    divTeams.map((t) => ({ id: t.id, name: t.name })),
                    existingReg,
                    season.swiss_config,
                    season.default_best_of ?? 1
                  );
                  if (pairings.length === 0) {
                    onStatusMsg(
                      "No active Swiss teams remain to pair for a new round."
                    );
                    return;
                  }
                  setLocalBusy(true);
                  try {
                    const rows = pairings.map((p) => ({
                      season_id: season.id,
                      division_id: divId,
                      stage: "regular" as const,
                      round_number: nextRound,
                      round_label: `${roundTerm} ${nextRound}`,
                      best_of: p.bestOf,
                      team_a_id: p.teamAId,
                      team_b_id: p.teamBId,
                      game1_blue_team_id: p.teamAId,
                      scheduled_at: null,
                      status: "scheduled" as const,
                    }));
                    const { error } = await supabase
                      .from("season_matches")
                      .insert(rows);
                    if (error) throw new Error(error.message);
                    const rematchCount = pairings.filter((p) => p.isRematch).length;
                    onStatusMsg(
                      `Generated Swiss ${roundTerm} ${nextRound} (${rows.length} matches${
                        rematchCount > 0 ? `, ${rematchCount} unavoidable rematch` : ""
                      }).`
                    );
                    await onRevalidate();
                    await onRefresh();
                  } catch (err) {
                    onStatusMsg(
                      `Error: ${
                        err instanceof Error
                          ? err.message
                          : "Failed to generate Swiss round"
                      }`
                    );
                  } finally {
                    setLocalBusy(false);
                  }
                }}
                className="xp-btn xp-btn-primary text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Suggest Next Swiss Round</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isDisabled || divTeams.length < 2}
                onClick={handleGenerateRoundRobin}
                className="xp-btn xp-btn-primary text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Auto-Generate Round Robin</span>
              </button>
            )}
          </div>
        </div>

        {/* Add individual match */}
        <form
          onSubmit={handleAddMatch}
          className="flex flex-wrap gap-2 items-end xp-inset p-2.5"
        >
          <div className="w-24">
            <label className="block text-[10px] font-bold text-[#c7c5b8]">
              Stage
            </label>
            <select
              value={newStage}
              onChange={(e) => {
                const nextStage = e.target.value as "regular" | "playoffs";
                setNewStage(nextStage);
                setNewSideChoice(nextStage === "playoffs" ? "tbd" : "a_blue");
                if (nextStage === "playoffs" && newPlayoffPreset !== "__custom__") {
                  setNewPlayoffPreset(
                    suggestPlayoffRoundLabel(newRoundNum, bracketFormat)
                  );
                }
              }}
              className="w-full xp-inset px-2 py-1 text-xs"
            >
              <option value="regular">Regular</option>
              <option value="playoffs">Playoffs</option>
            </select>
          </div>
          <div className="w-16">
            <label className="block text-[10px] font-bold text-[#c7c5b8]">
              {roundTerm} #
            </label>
            <input
              type="number"
              min={1}
              value={newRoundNum}
              onChange={(e) => {
                const nextNum = Math.max(1, Number(e.target.value));
                setNewRoundNum(nextNum);
                if (newStage === "playoffs" && newPlayoffPreset !== "__custom__") {
                  setNewPlayoffPreset(
                    suggestPlayoffRoundLabel(nextNum, bracketFormat)
                  );
                }
              }}
              className="w-full xp-inset px-2 py-1 text-xs"
            />
          </div>
          {newStage === "playoffs" && (
            <div className="w-36">
              <label className="block text-[10px] font-bold text-[#c7c5b8]">
                Round Name
              </label>
              <select
                value={newPlayoffPreset}
                onChange={(e) => setNewPlayoffPreset(e.target.value)}
                className="w-full xp-inset px-2 py-1 text-xs"
              >
                {PLAYOFF_ROUND_PRESETS.map((p) => (
                  <option key={p.key} value={p.label}>
                    {p.label}
                  </option>
                ))}
                <option value="__custom__">Custom...</option>
              </select>
            </div>
          )}
          {newStage === "playoffs" && newPlayoffPreset === "__custom__" && (
            <div className="w-32">
              <label className="block text-[10px] font-bold text-[#c7c5b8]">
                Custom Label
              </label>
              <input
                type="text"
                placeholder={`Playoffs R${newRoundNum}`}
                value={newCustomRoundLabel}
                onChange={(e) => setNewCustomRoundLabel(e.target.value)}
                className="w-full xp-inset px-2 py-1 text-xs"
              />
            </div>
          )}
          <div className="flex-1 min-w-[140px]">
            <label
              className={`block text-[10px] font-bold ${
                newStage === "regular" ? "text-[#93c5fd]" : "text-[#c7c5b8]"
              }`}
            >
              {newStage === "regular" ? "Blue Side" : "Team A"}
            </label>
            <select
              value={newTeamAId}
              onChange={(e) => setNewTeamAId(e.target.value)}
              className={`w-full xp-inset px-2 py-1 text-xs ${
                newStage === "regular" ? "border-[#3b82f6]/50" : ""
              }`}
            >
              <option value="">
                {newStage === "regular" ? "Select Blue Side" : "Select Team A"}
              </option>
              {(newStage === "playoffs" && divisions.length > 1
                ? seasonTeams
                : divTeams
              ).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {newStage === "playoffs" &&
                  divisions.length > 1 &&
                  t.division_id &&
                  divNameById.get(t.division_id)
                    ? ` (${divNameById.get(t.division_id)})`
                    : ""}
                </option>
              ))}
            </select>
          </div>
          {newStage === "regular" && (
            <button
              type="button"
              onClick={() => {
                const prevA = newTeamAId;
                setNewTeamAId(newTeamBId);
                setNewTeamBId(prevA);
              }}
              title="Swap Blue / Red sides"
              className="xp-btn px-2 py-1.5 text-xs shrink-0"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-[#f0c020]" />
            </button>
          )}
          <div className="flex-1 min-w-[140px]">
            <label
              className={`block text-[10px] font-bold ${
                newStage === "regular" ? "text-[#fca5a5]" : "text-[#c7c5b8]"
              }`}
            >
              {newStage === "regular" ? "Red Side" : "Team B"}
            </label>
            <select
              value={newTeamBId}
              onChange={(e) => setNewTeamBId(e.target.value)}
              className={`w-full xp-inset px-2 py-1 text-xs ${
                newStage === "regular" ? "border-[#ef4444]/50" : ""
              }`}
            >
              <option value="">
                {newStage === "regular" ? "Select Red Side" : "Select Team B"}
              </option>
              {(newStage === "playoffs" && divisions.length > 1
                ? seasonTeams
                : divTeams
              ).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {newStage === "playoffs" &&
                  divisions.length > 1 &&
                  t.division_id &&
                  divNameById.get(t.division_id)
                    ? ` (${divNameById.get(t.division_id)})`
                    : ""}
                </option>
              ))}
            </select>
          </div>
          {newStage === "playoffs" && (
            <div className="w-28">
              <label className="block text-[10px] font-bold text-[#c7c5b8]">
                G1 Side
              </label>
              <select
                value={newSideChoice}
                onChange={(e) =>
                  setNewSideChoice(e.target.value as "a_blue" | "b_blue" | "tbd")
                }
                className="w-full xp-inset px-1.5 py-1 text-xs"
              >
                <option value="tbd">Side TBD</option>
                <option value="a_blue">Team A Blue</option>
                <option value="b_blue">Team B Blue</option>
              </select>
            </div>
          )}
          <div className="w-16">
            <label className="block text-[10px] font-bold text-[#c7c5b8]">
              Format
            </label>
            <select
              value={newBestOf}
              onChange={(e) => setNewBestOf(Number(e.target.value))}
              className="w-full xp-inset px-1 py-1 text-xs"
            >
              <option value={1}>Bo1</option>
              <option value={3}>Bo3</option>
              <option value={5}>Bo5</option>
            </select>
          </div>
          <div className="w-[215px]">
            <label
              className="block text-[10px] font-bold text-[#c7c5b8]"
              title="Uses your browser's local timezone; stored in UTC and automatically converted to each viewer's local timezone on Schedules."
            >
              Date &amp; Time ({localTzLabel})
            </label>
            <input
              type="datetime-local"
              value={newScheduledAt}
              onChange={(e) => setNewScheduledAt(e.target.value)}
              className="w-full xp-inset px-2 py-1 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={isDisabled}
            className="xp-btn xp-btn-primary text-xs justify-center py-1.5 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Match</span>
          </button>
        </form>
        <p className="text-[11px] text-[#a6a89e]">
          Regular-season matches assign Blue Side first. Playoffs &amp; Bo3/Bo5 series stay{" "}
          <span className="font-bold text-[#c7c5b8]">Side TBD</span> until Game 1 side selection is confirmed.
        </p>

        {/* Matches List Grouped by Round/Week */}
        {divMatches.length === 0 ? (
          <div className="text-xs text-[#a6a89e] text-center py-4 xp-inset">
            No scheduled matches yet. Use <strong>Auto-Generate Round Robin</strong> or add matches above.
          </div>
        ) : (
          <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
            {(() => {
              const groups = new Map<
                string,
                {
                  key: string;
                  roundLabel: string;
                  matches: SeasonMatch[];
                }
              >();
              for (const m of divMatches) {
                const key = `${m.stage}:${m.round_number}`;
                const existing = groups.get(key) ?? {
                  key,
                  roundLabel: m.round_label,
                  matches: [],
                };
                existing.matches.push(m);
                groups.set(key, existing);
              }
              return [...groups.values()].map((grp) => {
                const firstDated = grp.matches.find((m) => m.scheduled_at);
                const roundBestOf = grp.matches[0]?.best_of ?? 1;
                return (
                  <div
                    key={grp.key}
                    className="rounded border border-white/10 bg-black/25 overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 bg-white/[0.04] border-b border-white/10 text-xs">
                      <div className="flex items-center gap-2">
                        {grp.matches[0]?.stage === "playoffs" ? (
                          <select
                            aria-label="Playoff round label"
                            value={grp.roundLabel}
                            disabled={isDisabled}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === "__custom__") {
                                const custom = window.prompt(
                                  "Enter custom playoff round name:",
                                  grp.roundLabel
                                );
                                if (custom && custom.trim()) {
                                  void handleUpdateRound(grp.matches, {
                                    round_label: custom.trim(),
                                  });
                                }
                                return;
                              }
                              void handleUpdateRound(grp.matches, {
                                round_label: val,
                              });
                            }}
                            className="px-1.5 py-0.5 rounded bg-black/60 border border-[#c89b3c]/50 text-[10px] font-extrabold text-[#f0c020] cursor-pointer"
                            title="Rename this playoff round for all matches in the round"
                          >
                            {!PLAYOFF_ROUND_PRESETS.some(
                              (p) => p.label === grp.roundLabel
                            ) && (
                              <option value={grp.roundLabel}>
                                {grp.roundLabel}
                              </option>
                            )}
                            {PLAYOFF_ROUND_PRESETS.map((p) => (
                              <option key={p.key} value={p.label}>
                                {p.label}
                              </option>
                            ))}
                            <option value="__custom__">Custom...</option>
                          </select>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-black/60 border border-[#c89b3c]/40 text-[10px] font-extrabold text-[#f0c020]">
                            {grp.roundLabel}
                          </span>
                        )}
                        <span className="text-[11px] text-[#a6a89e]">
                          {grp.matches.length}{" "}
                          {grp.matches.length === 1 ? "match" : "matches"}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase text-[#a6a89e] mr-0.5">
                          Round Default:
                        </span>
                        <select
                          value={roundBestOf}
                          disabled={isDisabled}
                          onChange={(e) =>
                            void handleUpdateRound(grp.matches, {
                              best_of: Number(e.target.value),
                            })
                          }
                          className="xp-inset px-1.5 py-0.5 text-[11px]"
                          title="Set format for all matches in this round"
                        >
                          <option value={1}>Bo1</option>
                          <option value={3}>Bo3</option>
                          <option value={5}>Bo5</option>
                        </select>
                        <input
                          type="datetime-local"
                          value={toDateTimeLocalValue(firstDated?.scheduled_at)}
                          disabled={isDisabled}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val) setNewScheduledAt(val);
                            void handleUpdateRound(grp.matches, {
                              scheduled_at: val
                                ? new Date(val).toISOString()
                                : null,
                            });
                          }}
                          className="w-[195px] xp-inset px-1.5 py-0.5 text-[11px]"
                          title={`Set date & time (${localTzLabel}) for all matches in ${grp.roundLabel}`}
                        />
                      </div>
                    </div>

                    <div className="divide-y divide-white/5">
                      {grp.matches.map((m) => {
                        const tA = m.team_a_id
                          ? teamById.get(m.team_a_id)
                          : null;
                        const tB = m.team_b_id
                          ? teamById.get(m.team_b_id)
                          : null;
                        const isSeries = (m.best_of ?? 1) > 1;
                        const g1Blue = m.game1_blue_team_id ?? null;
                        const aIsBlue = Boolean(g1Blue && g1Blue === m.team_a_id);
                        const bIsBlue = Boolean(g1Blue && g1Blue === m.team_b_id);
                        const hasSide = aIsBlue || bIsBlue;
                        const blueLbl = isSeries ? "G1 Blue" : "Blue";
                        const redLbl = isSeries ? "G1 Red" : "Red";
                        return (
                          <div
                            key={m.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 text-xs"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              {hasSide && (
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[9px] font-extrabold uppercase shrink-0 ${
                                    aIsBlue
                                      ? "bg-[#3b82f6]/15 border-[#3b82f6]/40 text-[#93c5fd]"
                                      : "bg-[#ef4444]/15 border-[#ef4444]/40 text-[#fca5a5]"
                                  }`}
                                >
                                  {aIsBlue ? blueLbl : redLbl}
                                </span>
                              )}
                              <span className="font-bold text-[#f0ede0] truncate">
                                {tA?.name ?? "TBD"}{" "}
                                <span className="text-[#a6a89e]">vs</span>{" "}
                                {tB?.name ?? "TBD"}
                              </span>
                              {hasSide ? (
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[9px] font-extrabold uppercase shrink-0 ${
                                    bIsBlue
                                      ? "bg-[#3b82f6]/15 border-[#3b82f6]/40 text-[#93c5fd]"
                                      : "bg-[#ef4444]/15 border-[#ef4444]/40 text-[#fca5a5]"
                                  }`}
                                >
                                  {bIsBlue ? blueLbl : redLbl}
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/15 text-[9px] font-extrabold uppercase text-[#a6a89e] shrink-0">
                                  Side TBD
                                </span>
                              )}
                            </div>
                            <div className="w-full sm:w-auto flex flex-col sm:flex-row sm:items-center gap-1.5">
                              {m.team_a_id && m.team_b_id && (
                                <div
                                  className="flex items-center gap-1 shrink-0"
                                  title="Manual series score (auto-marks completed & updates standings/brackets)"
                                >
                                  <input
                                    type="number"
                                    min={0}
                                    max={9}
                                    inputMode="numeric"
                                    disabled={isDisabled}
                                    aria-label={`${tA?.name ?? "Team A"} score`}
                                    value={
                                      scoreDrafts[m.id]?.a ??
                                      (m.team_a_score != null
                                        ? String(m.team_a_score)
                                        : "")
                                    }
                                    onChange={(e) =>
                                      setScoreDrafts((prev) => ({
                                        ...prev,
                                        [m.id]: {
                                          a: e.target.value,
                                          b:
                                            prev[m.id]?.b ??
                                            (m.team_b_score != null
                                              ? String(m.team_b_score)
                                              : ""),
                                        },
                                      }))
                                    }
                                    onBlur={() => void handleCommitManualScore(m)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.currentTarget.blur();
                                      }
                                    }}
                                    placeholder="–"
                                    className="w-9 text-center xp-inset px-1 py-0.5 text-[11px] font-bold tabular-nums"
                                  />
                                  <span className="text-[10px] font-bold text-[#7c8078]">
                                    -
                                  </span>
                                  <input
                                    type="number"
                                    min={0}
                                    max={9}
                                    inputMode="numeric"
                                    disabled={isDisabled}
                                    aria-label={`${tB?.name ?? "Team B"} score`}
                                    value={
                                      scoreDrafts[m.id]?.b ??
                                      (m.team_b_score != null
                                        ? String(m.team_b_score)
                                        : "")
                                    }
                                    onChange={(e) =>
                                      setScoreDrafts((prev) => ({
                                        ...prev,
                                        [m.id]: {
                                          a:
                                            prev[m.id]?.a ??
                                            (m.team_a_score != null
                                              ? String(m.team_a_score)
                                              : ""),
                                          b: e.target.value,
                                        },
                                      }))
                                    }
                                    onBlur={() => void handleCommitManualScore(m)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.currentTarget.blur();
                                      }
                                    }}
                                    placeholder="–"
                                    className="w-9 text-center xp-inset px-1 py-0.5 text-[11px] font-bold tabular-nums"
                                  />
                                  {m.team_a_score != null &&
                                    m.team_b_score != null && (
                                      <span className="px-1.5 py-0.5 rounded bg-[#7cd438]/15 border border-[#7cd438]/40 text-[9px] font-extrabold uppercase text-[#7cd438]">
                                        Final
                                      </span>
                                    )}
                                </div>
                              )}
                              <div className="flex items-center gap-1.5">
                                {m.stage === "playoffs" || isSeries ? (
                                  <select
                                    value={g1Blue ?? ""}
                                    disabled={isDisabled || !m.team_a_id || !m.team_b_id}
                                    onChange={(e) =>
                                      void handleUpdateMatch(m.id, {
                                        game1_blue_team_id: e.target.value || null,
                                      })
                                    }
                                    className="xp-inset px-1.5 py-0.5 text-[11px] min-w-0 flex-1 sm:flex-none"
                                    title="Assign Game 1 Blue Side"
                                  >
                                    <option value="">Side TBD</option>
                                    {m.team_a_id && (
                                      <option value={m.team_a_id}>
                                        G1 Blue: {tA?.name ?? "Team A"}
                                      </option>
                                    )}
                                    {m.team_b_id && (
                                      <option value={m.team_b_id}>
                                        G1 Blue: {tB?.name ?? "Team B"}
                                      </option>
                                    )}
                                  </select>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isDisabled || !m.team_a_id || !m.team_b_id}
                                    onClick={() =>
                                      void handleUpdateMatch(m.id, {
                                        team_a_id: m.team_b_id,
                                        team_b_id: m.team_a_id,
                                        game1_blue_team_id: m.team_b_id,
                                      })
                                    }
                                    className="xp-btn px-1.5 py-0.5 text-[11px] text-[#93c5fd] shrink-0"
                                    title="Swap Blue / Red sides"
                                  >
                                    <ArrowLeftRight className="w-3 h-3" />
                                  </button>
                                )}
                                <select
                                  value={m.best_of}
                                  disabled={isDisabled}
                                  onChange={(e) =>
                                    handleUpdateMatch(m.id, {
                                      best_of: Number(e.target.value),
                                    })
                                  }
                                  className="xp-inset px-1.5 py-0.5 text-[11px] shrink-0"
                                >
                                  <option value={1}>Bo1</option>
                                  <option value={3}>Bo3</option>
                                  <option value={5}>Bo5</option>
                                </select>
                                <div className="flex items-center gap-1.5 ml-auto sm:hidden">
                                  {showTournamentCodes && (
                                    <button
                                      type="button"
                                      disabled={isDisabled}
                                      onClick={() => void openCodeModal(m)}
                                      className="xp-btn px-1.5 py-0.5 text-[11px] text-[#7cd438]"
                                      title="View / generate / re-issue tournament codes"
                                    >
                                      <KeyRound className="w-3 h-3" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={isDisabled}
                                    onClick={() => handleDeleteMatch(m.id)}
                                    className="xp-btn px-1.5 py-0.5 text-[11px] text-[#ff857a]"
                                    title="Delete match"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="datetime-local"
                                  value={toDateTimeLocalValue(m.scheduled_at)}
                                  disabled={isDisabled}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    if (val) setNewScheduledAt(val);
                                    void handleUpdateMatch(m.id, {
                                      scheduled_at: val
                                        ? new Date(val).toISOString()
                                        : null,
                                    });
                                  }}
                                  className="w-full sm:w-[195px] xp-inset px-1.5 py-0.5 text-[11px]"
                                  title="Scheduled date & time"
                                />
                                <div className="hidden sm:flex items-center gap-1.5">
                                  {showTournamentCodes && (
                                    <button
                                      type="button"
                                      disabled={isDisabled}
                                      onClick={() => void openCodeModal(m)}
                                      className="xp-btn px-1.5 py-0.5 text-[11px] text-[#7cd438]"
                                      title="View / generate / re-issue tournament codes"
                                    >
                                      <KeyRound className="w-3 h-3" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={isDisabled}
                                    onClick={() => handleDeleteMatch(m.id)}
                                    className="xp-btn px-1.5 py-0.5 text-[11px] text-[#ff857a]"
                                    title="Delete match"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        )}
      </div>

      {/* Week Groupings Section */}
      <div className="xp-panel p-4">
        <AdminWeekGroupsEditor
          ref={weekGroupsRef}
          key={`${season.id}-${divId ?? "all"}`}
          seasonId={season.id}
          initialGroups={season.stats_week_groups}
          onSaved={onWeekGroupsSaved}
          divisions={divisions}
          activeDivId={divId ?? undefined}
          activeDivName={divName}
          scheduleMatches={matches}
          hideSaveButton={hideSaveButtons}
          onDirtyChange={setWeekGroupsDirty}
          standalone
        />
      </div>

      {/* Playoff Bracket Builder Section */}
      <div className="xp-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
          <div className="flex flex-wrap items-center gap-2">
            <Trophy className="w-4 h-4 text-[#f0c020]" />
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#f0c020]">
              Playoff Bracket
            </h3>
            {divisions.length > 1 && (
              <div className="xp-seg inline-flex items-center text-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    setBracketScope("division");
                    setSlotOverrides({});
                  }}
                  className={`xp-seg-item !py-0.5 !px-2 ${
                    bracketScope === "division" ? "xp-seg-active" : ""
                  }`}
                >
                  {divName}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBracketScope("all");
                    setSlotOverrides({});
                  }}
                  className={`xp-seg-item !py-0.5 !px-2 ${
                    bracketScope === "all" ? "xp-seg-active" : ""
                  }`}
                >
                  Season-Wide (All Divisions)
                </button>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCustomizeMatchups((v) => !v)}
              className={`xp-btn text-[11px] !py-1 !px-2 ${
                customizeMatchups ? "xp-btn-primary" : ""
              }`}
              title="Override bracket matchups manually (e.g., high-seed opponent pick or random draw)"
            >
              {customizeMatchups ? "Done Customizing" : "Customize Matchups"}
            </button>
            <select
              value={bracketFormat}
              onChange={(e) => {
                const nextFmt = e.target.value as PlayoffBracketFormat;
                const nextCnt = getSeedCountForFormat(nextFmt);
                setBracketFormat(nextFmt);
                setSlotOverrides({});
                setSeedTeamIds((prev) =>
                  Array.from({ length: nextCnt }, (_, idx) => prev[idx] ?? "")
                );
              }}
              className="xp-inset px-2.5 py-1 text-xs"
            >
              <option value="4-team">4-Team Single Elim (Semifinals → Finals)</option>
              <option value="6-team">6-Team Single Elim (Top 2 Bye)</option>
              <option value="8-team">8-Team Single Elim (QF → SF → Finals)</option>
              <option value="4-team-double">4-Team Double Elim (Upper + Lower)</option>
              <option value="6-team-double">6-Team Double Elim (Top 2 Bye)</option>
              <option value="8-team-double">8-Team Double Elim (Upper + Lower)</option>
            </select>
          </div>
        </div>

        <div className="space-y-4">
          {/* Seeds Grid */}
          <div className="space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e]">
              Seeds
            </div>
            <div
              className={`grid gap-2 ${
                seedCount <= 4
                  ? "grid-cols-1 max-w-sm"
                  : "grid-cols-1 sm:grid-flow-col sm:grid-rows-4 sm:auto-cols-fr"
              }`}
            >
              {seedTeamIds.slice(0, seedCount).map((tid, idx) => (
                <div key={`seed-${idx + 1}`} className="flex items-center gap-2">
                  <span className="text-xs font-black text-[#f0c020] w-6 shrink-0 tabular-nums">
                    #{idx + 1}
                  </span>
                  <select
                    value={tid}
                    onChange={(e) => {
                      const next = [...seedTeamIds];
                      next[idx] = e.target.value;
                      setSeedTeamIds(next);
                    }}
                    className={`w-full xp-inset px-2 py-1 text-xs ${
                      tid ? "!border-[#7cd438]/60" : ""
                    }`}
                  >
                    <option value="">— Select Seed #{idx + 1} Team —</option>
                    {bracketEligibleTeams.map((tm) => (
                      <option key={tm.id} value={tm.id}>
                        {tm.name}
                        {isSeasonWideBracket &&
                        tm.division_id &&
                        divNameById.get(tm.division_id)
                          ? ` (${divNameById.get(tm.division_id)})`
                          : ""}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Full Multi-Round Bracket Preview */}
          <div className="rounded border border-white/10 bg-black/35 p-3 space-y-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e]">
              Full Bracket Preview
            </div>
            {[
              ...(hasLowerBracket
                ? [
                    { title: "Upper Bracket", rounds: upperPreviewRounds },
                    { title: "Lower Bracket", rounds: lowerPreviewRounds },
                  ]
                : [{ title: null as string | null, rounds: upperPreviewRounds }]),
            ].map((section, sIdx) => (
              <div key={section.title ?? `sec-${sIdx}`} className="space-y-2">
                {section.title && (
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#c89b3c]">
                    {section.title}
                  </div>
                )}
                <div className="overflow-x-auto pb-1">
                  <div className="mx-auto w-max flex flex-row items-stretch">
                    {section.rounds.map((r, rIdx) => {
                      const nextRound = section.rounds[rIdx + 1];
                      const colW =
                        section.rounds.length <= 2
                          ? "w-[220px] sm:w-[270px]"
                          : "w-[200px] sm:w-[235px]";
                      return (
                        <React.Fragment key={r.roundLabel}>
                          <div
                            className={`flex flex-col justify-around gap-3 shrink-0 ${colW}`}
                          >
                            {r.matches.map((m) => {
                              const sideA = resolvePreviewSide(
                                m.teamAId,
                                m.teamASeed,
                                m.sourceMatchA,
                                m.loserSourceMatchA
                              );
                              const sideB = resolvePreviewSide(
                                m.teamBId,
                                m.teamBSeed,
                                m.sourceMatchB,
                                m.loserSourceMatchB
                              );
                              return (
                                <div
                                  key={m.id}
                                  className="rounded-lg border border-white/15 bg-black/45 overflow-hidden"
                                >
                                  <div className="px-2.5 py-1 bg-white/[0.03] border-b border-white/10 flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-[#a6a89e]">
                                    <span className="truncate">{m.label}</span>
                                    <span className="shrink-0">{r.roundLabel}</span>
                                  </div>
                                  {[sideA, sideB].map((side, idx) => {
                                    const sideKey = idx === 0 ? "teamAId" : "teamBId";
                                    const currentOverrideId =
                                      slotOverrides[m.id]?.[sideKey] ??
                                      (idx === 0 ? m.teamAId : m.teamBId) ??
                                      "";
                                    return (
                                      <div
                                        key={`${m.id}-${idx}`}
                                        className={`flex items-center gap-2 px-2.5 py-1.5 text-xs ${
                                          idx === 0 ? "border-b border-white/10" : ""
                                        }`}
                                      >
                                        <span className="text-[11px] font-black text-[#c89b3c] w-5 text-center shrink-0 tabular-nums">
                                          {side.seed != null ? `#${side.seed}` : "—"}
                                        </span>
                                        {customizeMatchups ? (
                                          <select
                                            aria-label={`${m.label} Side ${idx === 0 ? "A" : "B"}`}
                                            value={currentOverrideId}
                                            onChange={(e) => {
                                              const val = e.target.value || null;
                                              setSlotOverrides((prev) => ({
                                                ...prev,
                                                [m.id]: {
                                                  ...(prev[m.id] ?? {}),
                                                  [sideKey]: val,
                                                },
                                              }));
                                            }}
                                            className="w-full xp-inset px-1.5 py-0.5 text-[11px]"
                                          >
                                            <option value="">
                                              Auto ({side.isPlaceholder ? side.name : "Default"})
                                            </option>
                                            {seedTeamIds
                                              .filter(Boolean)
                                              .map((stid, sIndex) => {
                                                const stm = teamById.get(stid);
                                                return (
                                                  <option key={stid} value={stid}>
                                                    #{sIndex + 1} {stm?.name ?? stid}
                                                  </option>
                                                );
                                              })}
                                          </select>
                                        ) : (
                                          <>
                                            {side.logo && (
                                              <img
                                                src={side.logo}
                                                alt={side.name}
                                                className="w-4 h-4 object-contain shrink-0"
                                              />
                                            )}
                                            <span
                                              className={`truncate min-w-0 flex-1 pr-1 ${
                                                side.isPlaceholder
                                                  ? "text-[#a6a89e] italic font-normal"
                                                  : "text-[#f0ede0] font-bold"
                                              }`}
                                            >
                                              {side.name}
                                            </span>
                                          </>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            })}
                          </div>
                          {nextRound && (
                            <div className="w-6 sm:w-8 shrink-0 flex flex-col justify-around">
                              {Array.from({
                                length: Math.max(1, nextRound.matches.length),
                              }).map((_, cIdx) => {
                                const hasPair =
                                  r.matches.length >=
                                  nextRound.matches.length * 2;
                                return (
                                  <div
                                    key={cIdx}
                                    className="flex-1 flex items-center"
                                  >
                                    {hasPair ? (
                                      <div className="w-full h-1/2 flex items-center">
                                        <div className="w-1/2 h-full border-y border-r border-white/20 rounded-r" />
                                        <div className="w-1/2 border-t border-white/20" />
                                      </div>
                                    ) : (
                                      <div className="w-full border-t border-white/20" />
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          {savedBracket && (
            <button
              type="button"
              disabled={isDisabled}
              onClick={handleClearBracketWithBackup}
              className="xp-btn text-xs text-[#ff857a]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Bracket</span>
            </button>
          )}
          {!hideSaveButtons && (
            <button
              type="button"
              disabled={isDisabled}
              onClick={() => void handleSaveBracketWithBackup()}
              className="xp-btn xp-btn-primary text-xs"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Bracket</span>
            </button>
          )}
        </div>

        {/* Config Backups & Restore */}
        {divBackups.length > 0 && (
          <details className="pt-2 border-t border-white/10 text-xs">
            <summary className="cursor-pointer text-[#a6a89e] hover:text-[#f0c020] font-semibold select-none">
              Backups &amp; Restore ({divBackups.length})
            </summary>
            <div className="space-y-1.5 pt-2 max-h-48 overflow-y-auto">
              {divBackups.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-black/30 border border-white/10"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[#f0ede0] truncate">
                      {b.label || b.backup_type}
                    </div>
                    <div className="text-[10px] text-[#a6a89e]">
                      {new Date(b.created_at).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isDisabled}
                    onClick={() => handleRestoreBackup(b)}
                    className="xp-btn text-[11px] px-2.5 py-1 shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Restore</span>
                  </button>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>

      {codeModalMatch && (() => {
        const mA = codeModalMatch.team_a_id
          ? teamById.get(codeModalMatch.team_a_id)?.name ?? "TBD"
          : "TBD";
        const mB = codeModalMatch.team_b_id
          ? teamById.get(codeModalMatch.team_b_id)?.name ?? "TBD"
          : "TBD";
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
            onClick={() => setCodeModalMatch(null)}
          >
            <div
              className="xp-window w-full max-w-lg shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="xp-titlebar">
                <div className="flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#7cd438]" />
                  <span>
                    Tournament Codes — {codeModalMatch.round_label} ({mA} vs {mB})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setCodeModalMatch(null)}
                  className="text-[#a6a89e] hover:text-white"
                  aria-label="Close"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="xp-panel p-4 space-y-2.5 text-xs">
                {codeModalLoading ? (
                  <div className="xp-inset p-3 text-center text-[#a6a89e]">
                    Loading tournament codes...
                  </div>
                ) : (
                  Array.from(
                    { length: Math.max(1, codeModalMatch.best_of) },
                    (_, i) => i + 1
                  ).map((gNum) => {
                    const row = codeModalRows.find(
                      (c) => c.game_number === gNum
                    );
                    const busyKey = `${codeModalMatch.id}-${gNum}`;
                    const isRowBusy = codeModalBusyKey === busyKey;
                    return (
                      <div
                        key={busyKey}
                        className="xp-inset px-3 py-2 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="font-bold text-[#c89b3c] shrink-0">
                              Game {gNum}
                            </span>
                            {row ? (
                              <code className="px-2 py-0.5 rounded bg-black/70 border border-white/15 text-[#7cd438] font-mono text-[11px] truncate">
                                {row.code}
                              </code>
                            ) : (
                              <span className="text-[#a6a89e]">
                                Not generated yet
                              </span>
                            )}
                            {row?.ingested_at && (
                              <span className="px-1.5 py-0.5 rounded bg-[#22c55e]/20 border border-[#22c55e]/40 text-[#86efac] text-[10px] font-bold uppercase whitespace-nowrap">
                                Ingested
                              </span>
                            )}
                            {row?.ingest_error && (
                              <span
                                className="px-1.5 py-0.5 rounded bg-[#dc2626]/20 border border-[#dc2626]/40 text-[#fca5a5] text-[10px] font-bold uppercase whitespace-nowrap"
                                title={row.ingest_error}
                              >
                                Ingest Failed
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {row?.ingest_error && row.riot_game_id && (
                              <button
                                type="button"
                                disabled={isRowBusy}
                                onClick={() =>
                                  void handleModalIngestMatch(
                                    codeModalMatch.id,
                                    gNum,
                                    row.riot_game_id!,
                                    row.id
                                  )
                                }
                                className="xp-btn xp-btn-primary text-[11px] px-2 py-0.5"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Retry Ingest</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isRowBusy}
                              onClick={() => {
                                setImportGameNum((prev) =>
                                  prev === gNum ? null : gNum
                                );
                                setImportMatchIdInput(row?.riot_game_id ?? "");
                              }}
                              className="xp-btn text-[11px] px-2 py-0.5"
                              title="Import stats from a Riot Match ID (custom lobby without code)"
                            >
                              <span>Import ID</span>
                            </button>
                            {row ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard
                                      ?.writeText(row.code)
                                      .catch(() => {});
                                    setCopiedModalCode(row.code);
                                    setTimeout(
                                      () => setCopiedModalCode(null),
                                      1800
                                    );
                                  }}
                                  className="xp-btn text-[11px] px-2 py-0.5"
                                >
                                  {copiedModalCode === row.code ? (
                                    <>
                                      <Check className="w-3 h-3 text-[#7cd438]" />
                                      <span>Copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>Copy</span>
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() =>
                                    void handleModalCodeAction(
                                      codeModalMatch.id,
                                      gNum,
                                      true
                                    )
                                  }
                                  className="xp-btn xp-btn-danger text-[11px] px-2 py-0.5"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>
                                    {isRowBusy ? "Re-issuing..." : "Re-issue"}
                                  </span>
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={isRowBusy}
                                onClick={() =>
                                  void handleModalCodeAction(
                                    codeModalMatch.id,
                                    gNum,
                                    false
                                  )
                                }
                                className="xp-btn xp-btn-primary text-[11px] px-2 py-0.5"
                              >
                                <KeyRound className="w-3 h-3" />
                                <span>
                                  {isRowBusy ? "Generating..." : "Generate Code"}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>
                        {row?.ingest_error && (
                          <div className="text-[11px] text-[#fca5a5] break-words">
                            Last ingest error: {row.ingest_error}
                          </div>
                        )}
                        {importGameNum === gNum && (
                          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/10">
                            <input
                              type="text"
                              value={importMatchIdInput}
                              onChange={(e) =>
                                setImportMatchIdInput(e.target.value)
                              }
                              placeholder="Riot Match ID (e.g. NA1_5680663535 or 5680663535)"
                              className="flex-1 min-w-[200px] xp-inset px-2 py-1 text-[11px] font-mono"
                            />
                            <button
                              type="button"
                              disabled={isRowBusy || !importMatchIdInput.trim()}
                              onClick={() =>
                                void handleModalIngestMatch(
                                  codeModalMatch.id,
                                  gNum,
                                  importMatchIdInput,
                                  row?.id
                                )
                              }
                              className="xp-btn xp-btn-primary text-[11px] px-2.5 py-1"
                            >
                              {isRowBusy ? "Importing..." : "Import"}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
                <div className="pt-2 border-t border-white/10 flex justify-end">
                  <a
                    href={`/admin/stats?season=${encodeURIComponent(season.slug)}`}
                    className="text-[11px] font-bold text-[#f0c020] hover:underline"
                  >
                    Open Stats Management for dataset health, drafts &amp; bulk uploads &rarr;
                  </a>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
});
