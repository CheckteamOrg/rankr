"use client";

import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from "react";
import {
  Award,
  Calendar,
  Check,
  GripVertical,
  HelpCircle,
  Lock,
  Minus,
  Pencil,
  Plus,
  Pointer,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import {
  buildCrystalBallPreset,
  CRYSTAL_BALL_METRIC_OPTIONS,
  formatCrystalBallMetricLabel,
  type CrystalBallRoleFilter,
} from "@/utils/pickemsCrystalBall";
import type {
  CrystalBallMetricKey,
  CrystalBallQuestion,
  Division,
  PickemConfig,
  PickemLockMode,
  Season,
  SeasonPlayer,
  Team,
} from "@/types/database";

export interface PickemsCacheEntry {
  enabled: boolean;
  config: PickemConfig;
  questionsByDiv: Record<string, CrystalBallQuestion[]>;
}

export interface AdminPickemsTabHandle {
  save: () => Promise<boolean>;
  discard: () => void;
}

interface AdminPickemsTabProps {
  season: Season;
  divisions: Division[];
  selectedDivId: string;
  teams: Team[];
  players: SeasonPlayer[];
  championNames?: string[];
  cachedData?: PickemsCacheEntry;
  onCacheUpdate?: (seasonId: string, entry: PickemsCacheEntry) => void;
  onEnabledChange?: (enabled: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

function InfoTip({ text }: { text: string }) {
  return (
    <span
      title={text}
      aria-label={text}
      className="inline-flex items-center text-[#a6a89e] hover:text-[#f0c020] cursor-help shrink-0"
    >
      <HelpCircle className="w-3.5 h-3.5" />
    </span>
  );
}

function formatCategoryLabel(category: CrystalBallQuestion["category"]): string {
  switch (category) {
    case "standings":
      return "Standings";
    case "team":
      return "Team Stat";
    case "award":
      return "Award";
    case "player_stat":
      return "Player Stat";
    case "champion_meta":
      return "Champion Stat";
    default:
      return category;
  }
}

function formatPointsLabel(pointsConfig: CrystalBallQuestion["points_config"]): string {
  if (!pointsConfig) return "—";
  if (Array.isArray(pointsConfig.podium) && pointsConfig.podium.length > 0) {
    return `${pointsConfig.podium.join("/")} pts`;
  }
  if (typeof pointsConfig.anyMatch === "number") {
    return `${pointsConfig.anyMatch} pts`;
  }
  if (typeof pointsConfig.exact === "number") {
    return `${pointsConfig.exact} pt${pointsConfig.exact === 1 ? "" : "s"}`;
  }
  return "—";
}

function toDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function configSig(enabled: boolean, config: PickemConfig | null): string {
  if (!config) return "";
  return JSON.stringify({
    enabled,
    match_pickems_enabled: config.match_pickems_enabled,
    bracket_enabled: config.bracket_enabled,
    crystal_ball_enabled: config.crystal_ball_enabled,
    lock_mode: config.lock_mode,
    preseason_lock_at: config.preseason_lock_at ?? null,
    bracket_lock_at: config.bracket_lock_at ?? null,
    scoring_rules: config.scoring_rules,
    manual_locked_rounds: config.manual_locked_rounds ?? [],
    manual_locked_match_ids: config.manual_locked_match_ids ?? [],
    require_allowlist: config.require_allowlist,
    show_prelock_split: config.show_prelock_split,
    min_entries_for_split: config.min_entries_for_split,
    crystal_ball_finalized_at: config.crystal_ball_finalized_at ?? null,
  });
}

export const AdminPickemsTab = forwardRef<
  AdminPickemsTabHandle,
  AdminPickemsTabProps
>(function AdminPickemsTab(
  {
    season,
    divisions,
    selectedDivId,
    teams,
    players,
    championNames = [],
    cachedData,
    onCacheUpdate,
    onEnabledChange,
    onDirtyChange,
  },
  ref
) {
  const initialDivId = selectedDivId || divisions[0]?.id || "";
  const divCacheKey = (divId: string) => divId || "__all__";

  const [cbDivId, setCbDivId] = useState<string>(initialDivId);
  const [loadingConfig, setLoadingConfig] = useState(!cachedData);
  const [loadingQuestions, setLoadingQuestions] = useState(
    !(
      cachedData &&
      Object.prototype.hasOwnProperty.call(
        cachedData.questionsByDiv,
        divCacheKey(initialDivId)
      )
    )
  );
  const [mutating, setMutating] = useState(false);

  const [enabled, setEnabled] = useState(cachedData?.enabled ?? false);
  const [config, setConfig] = useState<PickemConfig | null>(
    cachedData?.config ?? null
  );
  const [baseline, setBaseline] = useState<{
    enabled: boolean;
    config: PickemConfig | null;
  }>({
    enabled: cachedData?.enabled ?? false,
    config: cachedData?.config ?? null,
  });

  const [questionsByDiv, setQuestionsByDiv] = useState<
    Record<string, CrystalBallQuestion[]>
  >(cachedData?.questionsByDiv ?? {});

  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(
    null
  );
  const [newPrompt, setNewPrompt] = useState("");
  const [newCategory, setNewCategory] =
    useState<CrystalBallQuestion["category"]>("award");
  const [newAnswerType, setNewAnswerType] =
    useState<CrystalBallQuestion["answer_type"]>("player");
  const [newPointsMode, setNewPointsMode] = useState<
    "exact" | "podium" | "anyMatch"
  >("exact");
  const [newPoints, setNewPoints] = useState(2);
  const [newPodium, setNewPodium] = useState<[number, number, number]>([
    3, 2, 1,
  ]);
  const [newMetric, setNewMetric] = useState<CrystalBallMetricKey | "">("");
  const [newRoleFilter, setNewRoleFilter] = useState<
    CrystalBallRoleFilter | ""
  >("");
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(
    null
  );
  const [editPrompt, setEditPrompt] = useState("");
  const [editMetric, setEditMetric] = useState<CrystalBallMetricKey | "">("");
  const [editRoleFilter, setEditRoleFilter] = useState<
    CrystalBallRoleFilter | ""
  >("");
  const [sortMode, setSortMode] = useState<"custom" | "alpha" | "recent">(
    "custom"
  );
  const [draggedQuestionId, setDraggedQuestionId] = useState<string | null>(
    null
  );
  const [dragOverQuestionId, setDragOverQuestionId] = useState<string | null>(
    null
  );

  // Sync division selection when parent changes
  useEffect(() => {
    setCbDivId(selectedDivId || divisions[0]?.id || "");
  }, [selectedDivId, divisions]);

  // Sync from cache when season changes
  useEffect(() => {
    if (cachedData) {
      setEnabled(cachedData.enabled);
      setConfig(cachedData.config);
      setBaseline({ enabled: cachedData.enabled, config: cachedData.config });
      setQuestionsByDiv(cachedData.questionsByDiv);
      setLoadingConfig(false);
    } else {
      setEnabled(false);
      setConfig(null);
      setBaseline({ enabled: false, config: null });
      setQuestionsByDiv({});
      setLoadingConfig(true);
    }
    setStatus(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [season.id]);

  // Hydrate when background prefetch finishes while tab is mounted
  useEffect(() => {
    if (!cachedData) return;
    if (!config) {
      setEnabled(cachedData.enabled);
      setConfig(cachedData.config);
      setBaseline({ enabled: cachedData.enabled, config: cachedData.config });
      setLoadingConfig(false);
    }
    setQuestionsByDiv((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const [k, v] of Object.entries(cachedData.questionsByDiv)) {
        if (!Object.prototype.hasOwnProperty.call(next, k)) {
          next[k] = v;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cachedData]);

  // Fetch config only if not already cached
  useEffect(() => {
    if (config) {
      setLoadingConfig(false);
      return;
    }
    let active = true;
    async function loadConfig() {
      setLoadingConfig(true);
      try {
        const res = await fetch(
          `/api/admin/pickems/config?seasonId=${season.id}`
        );
        if (!active) return;
        if (res.ok) {
          const j = (await res.json()) as {
            enabled: boolean;
            config: PickemConfig;
          };
          setEnabled(j.enabled);
          setConfig(j.config);
          setBaseline({ enabled: j.enabled, config: j.config });
          onCacheUpdate?.(season.id, {
            enabled: j.enabled,
            config: j.config,
            questionsByDiv,
          });
        }
      } finally {
        if (active) setLoadingConfig(false);
      }
    }
    void loadConfig();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [season.id, Boolean(config)]);

  const activeDivKey = divCacheKey(cbDivId);
  const hasCachedQuestions = Object.prototype.hasOwnProperty.call(
    questionsByDiv,
    activeDivKey
  );
  const questions = useMemo(
    () => questionsByDiv[activeDivKey] ?? [],
    [questionsByDiv, activeDivKey]
  );

  // Fetch questions for the active division if not cached yet
  useEffect(() => {
    if (hasCachedQuestions) {
      setLoadingQuestions(false);
      return;
    }
    let active = true;
    async function loadQuestions() {
      setLoadingQuestions(true);
      try {
        const res = await fetch(
          `/api/admin/pickems/crystal-ball?seasonId=${season.id}${cbDivId ? `&divisionId=${cbDivId}` : ""}`
        );
        if (!active) return;
        if (res.ok) {
          const j = (await res.json()) as { questions: CrystalBallQuestion[] };
          const list = j.questions ?? [];
          setQuestionsByDiv((prev) => {
            const next = { ...prev, [activeDivKey]: list };
            if (config) {
              onCacheUpdate?.(season.id, {
                enabled: baseline.enabled,
                config: baseline.config ?? config,
                questionsByDiv: next,
              });
            }
            return next;
          });
        }
      } finally {
        if (active) setLoadingQuestions(false);
      }
    }
    void loadQuestions();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [season.id, cbDivId, activeDivKey, hasCachedQuestions]);

  const isDirty = useMemo(() => {
    if (!config || !baseline.config) return false;
    return (
      configSig(enabled, config) !== configSig(baseline.enabled, baseline.config)
    );
  }, [enabled, config, baseline]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const divTeams = teams.filter(
    (t) => t.season_id === season.id && (!cbDivId || t.division_id === cbDivId)
  );
  const divPlayers = players.filter(
    (p) => p.season_id === season.id && (!cbDivId || p.division_id === cbDivId)
  );

  async function saveConfig(): Promise<boolean> {
    if (!config) return false;
    const derivedEnabled = Boolean(
      config.match_pickems_enabled ||
        config.bracket_enabled ||
        config.crystal_ball_enabled
    );
    setMutating(true);
    setStatus(null);
    try {
      const res = await fetch("/api/admin/pickems/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seasonId: season.id,
          enabled: derivedEnabled,
          match_pickems_enabled: config.match_pickems_enabled,
          bracket_enabled: config.bracket_enabled,
          crystal_ball_enabled: config.crystal_ball_enabled,
          lock_mode: config.lock_mode,
          preseason_lock_at: config.preseason_lock_at,
          bracket_lock_at: config.bracket_lock_at,
          scoring_rules: config.scoring_rules,
          manual_locked_rounds: config.manual_locked_rounds,
          manual_locked_match_ids: config.manual_locked_match_ids,
          require_allowlist: config.require_allowlist,
          show_prelock_split: config.show_prelock_split,
          min_entries_for_split: config.min_entries_for_split,
          crystal_ball_finalized_at: config.crystal_ball_finalized_at,
        }),
      });
      const j = (await res.json()) as {
        config?: PickemConfig;
        error?: string;
      };
      if (!res.ok) {
        setStatus({ ok: false, msg: j.error ?? "Failed to save settings." });
        return false;
      }
      const savedConfig = j.config ?? config;
      setConfig(savedConfig);
      setEnabled(derivedEnabled);
      setBaseline({ enabled: derivedEnabled, config: savedConfig });
      onCacheUpdate?.(season.id, {
        enabled: derivedEnabled,
        config: savedConfig,
        questionsByDiv,
      });
      onEnabledChange?.(derivedEnabled);
      return true;
    } finally {
      setMutating(false);
    }
  }

  function discardChanges() {
    setEnabled(baseline.enabled);
    setConfig(baseline.config);
    setStatus(null);
  }

  useImperativeHandle(ref, () => ({
    save: saveConfig,
    discard: discardChanges,
  }));

  function updateQuestionsList(
    updater: (prev: CrystalBallQuestion[]) => CrystalBallQuestion[]
  ) {
    setQuestionsByDiv((prev) => {
      const updated = updater(prev[activeDivKey] ?? []);
      const next = { ...prev, [activeDivKey]: updated };
      if (baseline.config) {
        onCacheUpdate?.(season.id, {
          enabled: baseline.enabled,
          config: baseline.config,
          questionsByDiv: next,
        });
      }
      return next;
    });
  }

  async function copyFromDivision(sourceDivId: string) {
    if (!sourceDivId || !cbDivId || sourceDivId === cbDivId) return;
    setMutating(true);
    setStatus(null);
    try {
      const res = await fetch("/api/admin/pickems/crystal-ball", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seasonId: season.id,
          divisionId: cbDivId,
          copyFromDivisionId: sourceDivId,
        }),
      });
      const j = (await res.json()) as {
        questions?: CrystalBallQuestion[];
        skippedDuplicates?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setStatus({ ok: false, msg: j.error ?? "Failed to import questions." });
        return;
      }
      const added = j.questions ?? [];
      if (added.length === 0) {
        setStatus({
          ok: true,
          msg: "This division already has all questions from that division.",
        });
        return;
      }
      const srcName =
        divisions.find((d) => d.id === sourceDivId)?.name ?? "other division";
      updateQuestionsList((prev) => [...prev, ...added]);
      setStatus({
        ok: true,
        msg: `Imported ${added.length} missing question${added.length === 1 ? "" : "s"} from ${srcName}.`,
      });
    } finally {
      setMutating(false);
    }
  }

  async function applyPreset(preset: "rankr_preset" | "rankr_no_stats") {
    setMutating(true);
    setStatus(null);
    try {
      const res = await fetch("/api/admin/pickems/crystal-ball", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seasonId: season.id,
          divisionId: cbDivId || null,
          applyPreset: preset,
          teamCount: Math.max(4, Math.min(8, divTeams.length || 8)),
        }),
      });
      const j = (await res.json()) as {
        questions?: CrystalBallQuestion[];
        skippedDuplicates?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setStatus({ ok: false, msg: j.error ?? "Failed to apply preset." });
        return;
      }
      const added = j.questions ?? [];
      if (added.length === 0) {
        setStatus({
          ok: true,
          msg: "All Rankr Preset questions are already added.",
        });
        return;
      }
      updateQuestionsList((prev) => [...prev, ...added]);
      setStatus({
        ok: true,
        msg: `Added ${added.length} Crystal Ball questions.`,
      });
    } finally {
      setMutating(false);
    }
  }

  async function removePreset(preset: "rankr_preset" | "rankr_no_stats") {
    if (!confirm("Remove all Rankr Preset questions from this division?")) {
      return;
    }
    setMutating(true);
    setStatus(null);
    try {
      const res = await fetch(
        `/api/admin/pickems/crystal-ball?seasonId=${season.id}&preset=${preset}${cbDivId ? `&divisionId=${cbDivId}` : ""}`,
        { method: "DELETE" }
      );
      const j = (await res.json()) as {
        deletedIds?: string[];
        error?: string;
      };
      if (!res.ok) {
        setStatus({ ok: false, msg: j.error ?? "Failed to remove preset." });
        return;
      }
      const removed = new Set(j.deletedIds ?? []);
      updateQuestionsList((prev) => prev.filter((item) => !removed.has(item.id)));
      setStatus({
        ok: true,
        msg: `Removed ${removed.size} Rankr Preset questions.`,
      });
    } finally {
      setMutating(false);
    }
  }

  async function deleteAllQuestions() {
    if (questions.length === 0) return;
    if (
      !confirm(
        `Delete all ${questions.length} Crystal Ball questions for this division?`
      )
    ) {
      return;
    }
    setMutating(true);
    setStatus(null);
    try {
      const res = await fetch(
        `/api/admin/pickems/crystal-ball?seasonId=${season.id}&deleteAll=true${cbDivId ? `&divisionId=${cbDivId}` : ""}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        setStatus({ ok: false, msg: "Failed to delete questions." });
        return;
      }
      updateQuestionsList(() => []);
      setStatus({ ok: true, msg: "Cleared all Crystal Ball questions." });
    } finally {
      setMutating(false);
    }
  }

  async function toggleLockAll(nextLocked: boolean) {
    if (questions.length === 0) return;
    setMutating(true);
    setStatus(null);
    try {
      const res = await fetch("/api/admin/pickems/crystal-ball", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seasonId: season.id,
          divisionId: cbDivId || null,
          lockAll: nextLocked,
        }),
      });
      const j = (await res.json()) as {
        questions?: CrystalBallQuestion[];
        error?: string;
      };
      if (!res.ok) {
        setStatus({ ok: false, msg: j.error ?? "Failed to update locks." });
        return;
      }
      if (j.questions) {
        updateQuestionsList(() => j.questions!);
      }
      setStatus({
        ok: true,
        msg: nextLocked
          ? "Locked all Crystal Ball questions."
          : "Unlocked all Crystal Ball questions.",
      });
    } finally {
      setMutating(false);
    }
  }

  const rankrPreset = useMemo(
    () =>
      buildCrystalBallPreset(
        "rankr_preset",
        Math.max(4, Math.min(8, divTeams.length || 8))
      ),
    [divTeams.length]
  );
  const rankrNoStatsPreset = useMemo(
    () =>
      buildCrystalBallPreset(
        "rankr_no_stats",
        Math.max(4, Math.min(8, divTeams.length || 8))
      ),
    [divTeams.length]
  );
  const hasRankrPreset = useMemo(() => {
    const prompts = new Set(questions.map((q) => q.prompt.trim().toLowerCase()));
    const metrics = new Set(questions.map((q) => q.stat_metric).filter(Boolean));
    // Detect full Rankr Preset via its stat/champion questions (or any overlap when not strictly no-stats)
    const statItems = rankrPreset.filter(
      (t) =>
        t.category === "team" ||
        t.category === "player_stat" ||
        t.category === "champion_meta" ||
        t.stat_metric === "highest_rankr_rating"
    );
    return statItems.some(
      (t) =>
        prompts.has(t.prompt.trim().toLowerCase()) ||
        (t.stat_metric && metrics.has(t.stat_metric))
    );
  }, [questions, rankrPreset]);
  const hasNoStatsPreset = useMemo(() => {
    if (hasRankrPreset) return false;
    const prompts = new Set(questions.map((q) => q.prompt.trim().toLowerCase()));
    return rankrNoStatsPreset.some((t) =>
      prompts.has(t.prompt.trim().toLowerCase())
    );
  }, [questions, rankrNoStatsPreset, hasRankrPreset]);
  async function persistQuestionOrder(ordered: CrystalBallQuestion[]) {
    const withSort = ordered.map((q, idx) => ({ ...q, sort_order: idx + 1 }));
    updateQuestionsList(() => withSort);
    try {
      const res = await fetch("/api/admin/pickems/crystal-ball", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seasonId: season.id,
          reorderIds: withSort.map((q) => q.id),
        }),
      });
      if (!res.ok) {
        setStatus({ ok: false, msg: "Failed to save question order." });
      }
    } catch {
      setStatus({ ok: false, msg: "Failed to save question order." });
    }
  }

  function handleQuickSort(mode: "custom" | "alpha" | "recent") {
    setSortMode(mode);
    if (mode === "custom" || questions.length <= 1) return;
    const sorted = [...questions].sort((a, b) => {
      if (mode === "alpha") {
        return a.prompt.localeCompare(b.prompt);
      }
      return (
        new Date(b.created_at ?? 0).getTime() -
        new Date(a.created_at ?? 0).getTime()
      );
    });
    void persistQuestionOrder(sorted);
  }

  function handleDropQuestion(targetId: string) {
    if (!draggedQuestionId || draggedQuestionId === targetId) {
      setDraggedQuestionId(null);
      setDragOverQuestionId(null);
      return;
    }
    const fromIdx = questions.findIndex((q) => q.id === draggedQuestionId);
    const toIdx = questions.findIndex((q) => q.id === targetId);
    setDraggedQuestionId(null);
    setDragOverQuestionId(null);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...questions];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setSortMode("custom");
    void persistQuestionOrder(next);
  }

  const allLocked =
    questions.length > 0 && questions.every((q) => q.is_locked);

  async function addCustomQuestion() {
    if (!newPrompt.trim()) return;
    setMutating(true);
    try {
      const res = await fetch("/api/admin/pickems/crystal-ball", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seasonId: season.id,
          divisionId: cbDivId || null,
          question: {
            category: newCategory,
            prompt: newPrompt.trim(),
            answer_type: newAnswerType,
            stat_metric: newMetric || null,
            role_filter:
              newMetric &&
              CRYSTAL_BALL_METRIC_OPTIONS.find((o) => o.key === newMetric)
                ?.supportsRole &&
              newRoleFilter
                ? newRoleFilter
                : null,
            points_config:
              newPointsMode === "podium"
                ? {
                    podium: [
                      Math.max(1, newPodium[0]),
                      Math.max(0, newPodium[1]),
                      Math.max(0, newPodium[2]),
                    ],
                  }
                : newPointsMode === "anyMatch"
                ? { anyMatch: Math.max(1, newPoints) }
                : { exact: Math.max(1, newPoints) },
            sort_order: questions.length + 1,
          },
        }),
      });
      const j = (await res.json()) as {
        question?: CrystalBallQuestion;
        error?: string;
      };
      if (res.ok && j.question) {
        updateQuestionsList((prev) => [...prev, j.question!]);
        setNewPrompt("");
        setNewMetric("");
        setNewRoleFilter("");
        setStatus({ ok: true, msg: "Question added." });
      } else {
        setStatus({ ok: false, msg: j.error ?? "Could not add question." });
      }
    } finally {
      setMutating(false);
    }
  }

  async function updateQuestion(
    q: CrystalBallQuestion,
    patch: Partial<
      Pick<
        CrystalBallQuestion,
        "manual_answer" | "is_locked" | "prompt" | "stat_metric" | "role_filter"
      >
    >
  ) {
    const res = await fetch("/api/admin/pickems/crystal-ball", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        seasonId: season.id,
        questionId: q.id,
        ...patch,
      }),
    });
    if (res.ok) {
      const j = (await res.json()) as { question: CrystalBallQuestion };
      updateQuestionsList((prev) =>
        prev.map((item) => (item.id === q.id ? j.question : item))
      );
      setStatus({ ok: true, msg: `Updated "${j.question.prompt}".` });
    }
  }

  function startEditingQuestion(q: CrystalBallQuestion) {
    setEditingQuestionId(q.id);
    setEditPrompt(q.prompt);
    setEditMetric(q.stat_metric ?? "");
    setEditRoleFilter(q.role_filter ?? "");
  }

  async function saveEditingQuestion(q: CrystalBallQuestion) {
    const trimmed = editPrompt.trim();
    if (!trimmed) {
      setEditingQuestionId(null);
      return;
    }
    const metricOpt = editMetric
      ? CRYSTAL_BALL_METRIC_OPTIONS.find((o) => o.key === editMetric)
      : undefined;
    await updateQuestion(q, {
      prompt: trimmed,
      stat_metric: editMetric || null,
      role_filter:
        metricOpt?.supportsRole && editRoleFilter ? editRoleFilter : null,
    });
    setEditingQuestionId(null);
  }

  async function deleteQuestion(qId: string) {
    const res = await fetch(
      `/api/admin/pickems/crystal-ball?seasonId=${season.id}&questionId=${qId}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      updateQuestionsList((prev) => prev.filter((item) => item.id !== qId));
    }
  }

  if (loadingConfig || !config) {
    return (
      <div className="xp-panel p-4 text-xs text-[#a6a89e]">
        Loading Pick&apos;ems configuration...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Main config card */}
      <div className="xp-panel p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <div className="flex items-center gap-2">
            <Pointer className="w-4 h-4 text-[#f0c020]" />
            <h3 className="text-xs font-bold uppercase text-[#f0c020]">
              Pick&apos;ems Settings
            </h3>
          </div>
        </div>

        {status && (
          <div
            className={`px-3 py-1.5 rounded text-xs font-bold border ${
              status.ok
                ? "bg-[#2d5a3f]/40 border-[#7cd438]/50 text-[#b5f279]"
                : "bg-[#e84a1b]/20 border-[#e84a1b]/50 text-[#ff9f87]"
            }`}
          >
            {status.msg}
          </div>
        )}

        {/* Feature module toggles (Step 1 style) — always interactive */}
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            {(
              [
                {
                  key: "match",
                  label: "Weekly Match Picks",
                  sub: "Predict winners & series scores",
                  icon: Calendar,
                  on: config.match_pickems_enabled,
                  onToggle: () =>
                    setConfig((c) =>
                      c
                        ? {
                            ...c,
                            match_pickems_enabled: !c.match_pickems_enabled,
                          }
                        : c
                    ),
                },
                {
                  key: "bracket",
                  label: "Playoff Bracket",
                  sub: "Pick winners through Grand Finals",
                  icon: Award,
                  on: config.bracket_enabled,
                  onToggle: () =>
                    setConfig((c) =>
                      c ? { ...c, bracket_enabled: !c.bracket_enabled } : c
                    ),
                },
                {
                  key: "crystal",
                  label: "Crystal Ball",
                  sub: "Preseason awards, standings & stats",
                  icon: Sparkles,
                  on: config.crystal_ball_enabled,
                  onToggle: () =>
                    setConfig((c) =>
                      c
                        ? {
                            ...c,
                            crystal_ball_enabled: !c.crystal_ball_enabled,
                          }
                        : c
                    ),
                },
              ] as const
            ).map(({ key, label, sub, icon: Icon, on, onToggle }) => (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={onToggle}
                className={`text-left px-2.5 py-2 rounded border transition cursor-pointer flex items-start gap-2 ${
                  on
                    ? "border-[#7cd438]/60 bg-[#7cd438]/10 text-[#f0ede0]"
                    : "border-white/10 bg-black/25 text-[#8a8f84] hover:border-white/25"
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    on ? "text-[#7cd438]" : "text-[#6b7068]"
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold text-[11px] truncate">
                      {label}
                    </span>
                    <span
                      className={`text-[9px] font-bold uppercase shrink-0 ${
                        on ? "text-[#7cd438]" : "text-[#6b7068]"
                      }`}
                    >
                      {on ? "ON" : "OFF"}
                    </span>
                  </div>
                  <div className="text-[10px] text-[#a6a89e] leading-snug mt-0.5">
                    {sub}
                  </div>
                </div>
              </button>
            ))}
          </div>

          {/* Lock mode & deadlines */}
          <div className="flex flex-wrap items-end gap-3 text-xs pt-1 border-t border-white/10">
            <div className="w-full sm:w-52">
              <label className="flex items-center gap-1 text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                <span>Match Lock Mode</span>
                <InfoTip text="Controls when users can no longer change weekly match picks: before each individual match, before the round's first match, or before the preseason deadline." />
              </label>
              <select
                value={config.lock_mode}
                onChange={(e) =>
                  setConfig((c) =>
                    c ? { ...c, lock_mode: e.target.value as PickemLockMode } : c
                  )
                }
                className="w-full xp-inset px-2 py-1.5 text-xs"
              >
                <option value="per_match">Per Match (at start time)</option>
                <option value="per_round">Per Round (at first match)</option>
                <option value="preseason">All Preseason (SCDL style)</option>
              </select>
            </div>
            <div className="w-full sm:w-52">
              <label className="flex items-center gap-1 text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                <span>Preseason / Crystal Ball Lock</span>
                <InfoTip text="Deadline when all Crystal Ball predictions (and preseason-mode match picks) automatically lock for everyone." />
              </label>
              <input
                type="datetime-local"
                value={toDatetimeLocal(config.preseason_lock_at)}
                onChange={(e) =>
                  setConfig((c) =>
                    c
                      ? {
                          ...c,
                          preseason_lock_at: e.target.value
                            ? new Date(e.target.value).toISOString()
                            : null,
                        }
                      : c
                  )
                }
                className="w-full xp-inset px-2 py-1 text-xs"
              />
            </div>
            <div className="w-full sm:w-52">
              <label className="flex items-center gap-1 text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                <span>Playoff Bracket Lock</span>
                <InfoTip text="Deadline when Playoff Bracket picks automatically lock. Usually set right before Round 1 of playoffs starts." />
              </label>
              <input
                type="datetime-local"
                value={toDatetimeLocal(config.bracket_lock_at)}
                onChange={(e) =>
                  setConfig((c) =>
                    c
                      ? {
                          ...c,
                          bracket_lock_at: e.target.value
                            ? new Date(e.target.value).toISOString()
                            : null,
                        }
                      : c
                  )
                }
                className="w-full xp-inset px-2 py-1 text-xs"
              />
            </div>
          </div>

          {/* Scoring & Privacy */}
          <div className="flex flex-wrap items-end gap-4 text-xs pt-1 border-t border-white/10">
            <div>
              <label className="flex items-center gap-1 text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                <span>Winner Pts</span>
                <InfoTip text="Points awarded for correctly predicting a match winner." />
              </label>
              <input
                type="number"
                min={0}
                max={10}
                value={config.scoring_rules.matchWinner}
                onChange={(e) =>
                  setConfig((c) =>
                    c
                      ? {
                          ...c,
                          scoring_rules: {
                            ...c.scoring_rules,
                            matchWinner: Math.max(
                              0,
                              Number(e.target.value) || 0
                            ),
                          },
                        }
                      : c
                  )
                }
                className="w-20 xp-inset px-2 py-1 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="flex items-center gap-1 text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                <span>Exact Score</span>
                <InfoTip text="Bonus points for predicting the exact Bo3/Bo5 series score (e.g. 2-1)." />
              </label>
              <input
                type="number"
                min={0}
                max={10}
                value={config.scoring_rules.exactSeriesScore}
                onChange={(e) =>
                  setConfig((c) =>
                    c
                      ? {
                          ...c,
                          scoring_rules: {
                            ...c.scoring_rules,
                            exactSeriesScore: Math.max(
                              0,
                              Number(e.target.value) || 0
                            ),
                          },
                        }
                      : c
                  )
                }
                className="w-20 xp-inset px-2 py-1 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="flex items-center gap-1 text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                <span>Min Split %</span>
                <InfoTip text="Minimum number of user picks required before community pick-split percentages appear on matches." />
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={config.min_entries_for_split}
                onChange={(e) =>
                  setConfig((c) =>
                    c
                      ? {
                          ...c,
                          min_entries_for_split: Math.max(
                            1,
                            Math.min(50, Number(e.target.value) || 5)
                          ),
                        }
                      : c
                  )
                }
                className="w-20 xp-inset px-2 py-1 text-xs tabular-nums"
              />
            </div>
            <div className="flex flex-wrap items-center gap-4 pb-1 sm:ml-auto">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#e8e5d8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.show_prelock_split}
                  onChange={(e) =>
                    setConfig((c) =>
                      c ? { ...c, show_prelock_split: e.target.checked } : c
                    )
                  }
                />
                <span>Show pre-lock %</span>
                <InfoTip text="If checked, shows community pick percentages before a match locks (once Min Split % is reached)." />
              </label>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#e8e5d8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(config.crystal_ball_finalized_at)}
                  onChange={(e) =>
                    setConfig((c) =>
                      c
                        ? {
                            ...c,
                            crystal_ball_finalized_at: e.target.checked
                              ? new Date().toISOString()
                              : null,
                          }
                        : c
                    )
                  }
                />
                <span>Crystal Ball finalized</span>
                <InfoTip text="Marks Crystal Ball answers as final so scores count as locked/official on the leaderboard." />
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Crystal Ball Questions & Answer Key */}
      <div className="xp-panel p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 pb-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xs font-bold uppercase text-[#f0c020] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#f0c020]" />
              Crystal Ball Questions ({questions.length})
            </h3>
            {divisions.length > 1 && (
              <select
                value={cbDivId}
                onChange={(e) => setCbDivId(e.target.value)}
                className="xp-inset px-2 py-0.5 text-xs"
              >
                {divisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
            {divisions.length > 1 && cbDivId && (
              <select
                aria-label="Import questions from another division"
                value=""
                disabled={mutating}
                onChange={(e) => {
                  const src = e.target.value;
                  if (src) void copyFromDivision(src);
                }}
                className="xp-inset px-2 py-1 text-[11px] text-[#e8e5d8]"
              >
                <option value="">Copy questions from...</option>
                {divisions
                  .filter((d) => d.id !== cbDivId)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
            )}
            {hasRankrPreset ? (
              <button
                type="button"
                disabled={mutating}
                onClick={() => void removePreset("rankr_preset")}
                className="xp-btn text-[11px] px-2 py-1"
              >
                <Minus className="w-3 h-3" />
                <span>Rankr Preset</span>
              </button>
            ) : hasNoStatsPreset ? (
              <button
                type="button"
                disabled={mutating}
                onClick={() => void removePreset("rankr_no_stats")}
                className="xp-btn text-[11px] px-2 py-1"
              >
                <Minus className="w-3 h-3" />
                <span>No-Stats Preset</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => void applyPreset("rankr_preset")}
                  className="xp-btn xp-btn-primary text-[11px] px-2 py-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Rankr Preset</span>
                </button>
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => void applyPreset("rankr_no_stats")}
                  className="xp-btn text-[11px] px-2 py-1"
                  title="Standings + playoffs + staff-entered awards (for seasons without Riot/Sheet stats)"
                >
                  <Plus className="w-3 h-3" />
                  <span>No-Stats Preset</span>
                </button>
              </>
            )}
            {questions.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => void toggleLockAll(!allLocked)}
                  className="xp-btn text-[11px] px-2 py-1"
                  title={
                    allLocked
                      ? "Unlock all questions in this division"
                      : "Lock all questions in this division"
                  }
                >
                  {allLocked ? (
                    <Unlock className="w-3 h-3 text-[#f0c020]" />
                  ) : (
                    <Lock className="w-3 h-3 text-[#a6a89e]" />
                  )}
                  <span>{allLocked ? "Unlock All" : "Lock All"}</span>
                </button>
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => void deleteAllQuestions()}
                  className="xp-btn xp-btn-danger text-[11px] px-2 py-1"
                  title="Delete all questions in this division"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Delete All</span>
                </button>
              </>
            )}
          </div>
        </div>

        {questions.length > 0 && (
          <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1.5 text-[11px] text-[#a6a89e]">
            <div className="flex items-center gap-1.5">
              <InfoTip text="Leave 'Auto / TBD' selected on Auto questions to grade automatically from live stats/standings. Picking a value manually overrides the auto winner. 'Staff entry' questions always need a manual pick. The padlock manually locks/unlocks an individual question regardless of the global deadline. Drag rows to reorder." />
              <span>Grading &amp; locks</span>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 min-w-0 max-w-full">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-1.5 h-1.5 rounded-full bg-[#7cd438] shrink-0" />
                <span>Question edits save automatically</span>
              </div>
              <select
                aria-label="Sort Crystal Ball questions"
                value={sortMode}
                onChange={(e) =>
                  handleQuickSort(
                    e.target.value as "custom" | "alpha" | "recent"
                  )
                }
                className="xp-inset px-2 py-0.5 text-[11px] text-[#e8e5d8] max-w-full"
              >
                <option value="custom">Order: Custom</option>
                <option value="alpha">Order: A–Z</option>
                <option value="recent">Order: Recently Added</option>
              </select>
            </div>
          </div>
        )}

        {/* Question list with manual Answer Key override */}
        {loadingQuestions && questions.length === 0 ? (
          <div className="text-xs text-[#a6a89e] py-2">
            Loading Crystal Ball questions...
          </div>
        ) : (
          questions.length > 0 && (
            <div
              className="divide-y divide-white/8 text-xs"
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDragOverQuestionId(null);
                }
              }}
            >
              {questions.map((q) => {
                const currentOverride = q.manual_answer?.winners?.[0] ?? "";
                const isDragging = draggedQuestionId === q.id;
                const isDragOver =
                  dragOverQuestionId === q.id && draggedQuestionId !== q.id;
                return (
                  <div
                    key={q.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggedQuestionId(q.id);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", q.id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dragOverQuestionId !== q.id) {
                        setDragOverQuestionId(q.id);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropQuestion(q.id);
                    }}
                    onDragEnd={() => {
                      setDraggedQuestionId(null);
                      setDragOverQuestionId(null);
                    }}
                    className={`py-2 flex flex-wrap items-center justify-between gap-2 md:grid md:grid-cols-[minmax(0,1fr)_92px_68px_168px_160px_auto] md:items-center md:gap-2.5 transition-colors ${
                      isDragging ? "opacity-45" : ""
                    } ${
                      isDragOver
                        ? "shadow-[inset_0_2px_0_0_#f0c020] bg-[#f0c020]/5"
                        : ""
                    }`}
                  >
                    <div className="min-w-0 flex-1 flex items-center gap-1.5">
                      <span
                        className="text-[#a6a89e] hover:text-[#f0c020] cursor-grab active:cursor-grabbing shrink-0"
                        title="Drag to reorder"
                      >
                        <GripVertical className="w-3.5 h-3.5" />
                      </span>
                      {editingQuestionId === q.id ? (
                        <input
                          type="text"
                          value={editPrompt}
                          onChange={(e) => setEditPrompt(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void saveEditingQuestion(q);
                            if (e.key === "Escape") setEditingQuestionId(null);
                          }}
                          autoFocus
                          maxLength={180}
                          className="xp-inset px-2 py-0.5 text-xs font-bold w-full min-w-0"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => startEditingQuestion(q)}
                          className="font-bold text-[#e8e5d8] hover:text-[#ffe57f] whitespace-normal break-words leading-snug md:truncate text-left cursor-pointer"
                          title="Click to edit question & auto-grading"
                        >
                          {q.prompt}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 md:contents">
                      <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-bold text-[#c7c5b8] text-center whitespace-nowrap shrink-0 md:w-full">
                        {formatCategoryLabel(q.category)}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#f0c020]/10 border border-[#f0c020]/25 text-[10px] font-bold text-[#ffe57f] text-center whitespace-nowrap shrink-0 tabular-nums md:w-full">
                        {formatPointsLabel(q.points_config)}
                      </span>
                      {editingQuestionId === q.id ? (
                        <div className="flex flex-col gap-1 md:w-full">
                          <select
                            value={editMetric}
                            onChange={(e) => {
                              const val = e.target.value as
                                | CrystalBallMetricKey
                                | "";
                              setEditMetric(val);
                              const opt = CRYSTAL_BALL_METRIC_OPTIONS.find(
                                (o) => o.key === val
                              );
                              if (!opt?.supportsRole) setEditRoleFilter("");
                            }}
                            className="xp-inset px-1.5 py-0.5 text-[10px] w-full"
                          >
                            <option value="">Manual (Staff entry)</option>
                            {(
                              [
                                "Standings",
                                "Team",
                                "Player Stats",
                                "Champions",
                              ] as const
                            ).map((grp) => (
                              <optgroup key={grp} label={grp}>
                                {CRYSTAL_BALL_METRIC_OPTIONS.filter(
                                  (o) => o.group === grp
                                ).map((o) => (
                                  <option key={o.key} value={o.key}>
                                    {o.label}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                          </select>
                          {editMetric &&
                            CRYSTAL_BALL_METRIC_OPTIONS.find(
                              (o) => o.key === editMetric
                            )?.supportsRole && (
                              <select
                                value={editRoleFilter}
                                onChange={(e) =>
                                  setEditRoleFilter(
                                    e.target.value as CrystalBallRoleFilter | ""
                                  )
                                }
                                className="xp-inset px-1.5 py-0.5 text-[10px] w-full"
                              >
                                <option value="">Any Role</option>
                                <option value="Top">Top</option>
                                <option value="Jungle">Jungle</option>
                                <option value="Mid">Mid</option>
                                <option value="Bot">Bot</option>
                                <option value="Support">Support</option>
                              </select>
                            )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startEditingQuestion(q)}
                          className="text-[10px] text-[#a6a89e] hover:text-[#e8e5d8] truncate hidden md:block text-left cursor-pointer"
                          title={formatCrystalBallMetricLabel(
                            q.stat_metric,
                            q.role_filter
                          )}
                        >
                          {q.stat_metric
                            ? `Auto: ${formatCrystalBallMetricLabel(
                                q.stat_metric,
                                q.role_filter
                              )}`
                            : "Staff entry"}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-end gap-1.5 flex-1 min-w-0 md:flex-none md:w-40">
                      {q.answer_type === "team" ||
                      q.answer_type === "standings_rank" ? (
                        <select
                          value={currentOverride}
                          onChange={(e) =>
                            void updateQuestion(q, {
                              manual_answer: e.target.value
                                ? { winners: [e.target.value] }
                                : null,
                            })
                          }
                          className="xp-inset px-2 py-1 text-[11px] w-40 max-w-full"
                        >
                          <option value="">Auto / TBD</option>
                          {divTeams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      ) : q.answer_type === "player" ? (
                        <select
                          value={currentOverride}
                          onChange={(e) =>
                            void updateQuestion(q, {
                              manual_answer: e.target.value
                                ? { winners: [e.target.value] }
                                : null,
                            })
                          }
                          className="xp-inset px-2 py-1 text-[11px] w-40 max-w-full"
                        >
                          <option value="">Auto / TBD</option>
                          {divPlayers.map((p) => (
                            <option
                              key={p.id}
                              value={p.name.trim().toLowerCase()}
                            >
                              {p.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <select
                          value={currentOverride}
                          onChange={(e) =>
                            void updateQuestion(q, {
                              manual_answer: e.target.value
                                ? { winners: [e.target.value] }
                                : null,
                            })
                          }
                          className="xp-inset px-2 py-1 text-[11px] w-40 max-w-full"
                        >
                          <option value="">Auto / TBD</option>
                          {currentOverride &&
                            !championNames.some(
                              (c) =>
                                c.toLowerCase() ===
                                currentOverride.toLowerCase()
                            ) && (
                              <option value={currentOverride}>
                                {currentOverride}
                              </option>
                            )}
                          {championNames.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div className="flex items-center justify-end gap-1.5 ml-auto md:ml-0">
                      {editingQuestionId === q.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void saveEditingQuestion(q)}
                            className="xp-btn xp-btn-primary !px-1.5 !py-1"
                            title="Save question"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingQuestionId(null)}
                            className="xp-btn !px-1.5 !py-1"
                            title="Cancel edit"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startEditingQuestion(q)}
                          className="xp-btn !px-1.5 !py-1"
                          title="Edit question & auto-grading"
                        >
                          <Pencil className="w-3 h-3 text-[#c7c5b8]" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void updateQuestion(q, { is_locked: !q.is_locked })
                        }
                        className="xp-btn !px-1.5 !py-1"
                        title={
                          q.is_locked ? "Unlock question" : "Lock question"
                        }
                      >
                        {q.is_locked ? (
                          <Lock className="w-3 h-3 text-[#f0c020]" />
                        ) : (
                          <Unlock className="w-3 h-3 text-[#a6a89e]" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteQuestion(q.id)}
                        className="xp-btn xp-btn-danger !px-1.5 !py-1"
                        title="Delete question"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}

        {/* Quick add custom question */}
        <div className="pt-2.5 border-t border-white/10 space-y-2 text-xs">
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-full sm:flex-1 sm:min-w-[220px]">
              <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                Question
              </label>
              <input
                type="text"
                value={newPrompt}
                onChange={(e) => setNewPrompt(e.target.value)}
                placeholder="Custom Crystal Ball question..."
                className="w-full xp-inset px-2 py-1 text-xs"
              />
            </div>
            <div className="w-[calc(50%-4px)] sm:w-[116px] shrink-0">
              <label className="flex items-center gap-1 text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                <span>Category</span>
                <InfoTip text="Which section groups this question on the public Crystal Ball page." />
              </label>
              <select
                value={newCategory}
                onChange={(e) =>
                  setNewCategory(e.target.value as CrystalBallQuestion["category"])
                }
                className="w-full xp-inset px-2 py-1 text-xs"
              >
                <option value="award">Award</option>
                <option value="standings">Standings</option>
                <option value="team">Team Stat</option>
                <option value="player_stat">Player Stat</option>
                <option value="champion_meta">Champion Stat</option>
              </select>
            </div>
            <div className="w-[calc(50%-4px)] sm:w-[104px] shrink-0">
              <label className="flex items-center gap-1 text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                <span>Answer Type</span>
                <InfoTip text="Which dropdown users pick from when answering (Player, Team, or Champion)." />
              </label>
              <select
                value={newAnswerType}
                onChange={(e) =>
                  setNewAnswerType(
                    e.target.value as CrystalBallQuestion["answer_type"]
                  )
                }
                className="w-full xp-inset px-2 py-1 text-xs"
              >
                <option value="player">Player</option>
                <option value="team">Team</option>
                <option value="champion">Champion</option>
              </select>
            </div>
            <button
              type="button"
              disabled={mutating || !newPrompt.trim()}
              onClick={() => void addCustomQuestion()}
              className="w-full sm:w-auto xp-btn xp-btn-primary text-xs justify-center shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <div className="w-full sm:w-[270px]">
              <label className="flex items-center gap-1 text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                <span>Auto Grade</span>
                <InfoTip text="Optionally tie this question to a live stats/standings metric so it grades automatically instead of requiring manual staff entry." />
              </label>
              <select
                value={newMetric}
                onChange={(e) => {
                  const val = e.target.value as CrystalBallMetricKey | "";
                  setNewMetric(val);
                  const opt = CRYSTAL_BALL_METRIC_OPTIONS.find(
                    (o) => o.key === val
                  );
                  if (opt) {
                    setNewAnswerType(opt.answerType);
                    if (!opt.supportsRole) setNewRoleFilter("");
                    if (val === "gets_pentakill") {
                      setNewPointsMode("anyMatch");
                    } else if (
                      val.startsWith("final_rank_") ||
                      val === "champion" ||
                      val === "highest_rankr_rating"
                    ) {
                      setNewPointsMode("exact");
                    } else {
                      setNewPointsMode("podium");
                    }
                  } else {
                    setNewRoleFilter("");
                  }
                }}
                className="w-full xp-inset px-2 py-1 text-xs"
              >
                <option value="">Manual (Staff entry)</option>
                {(
                  ["Standings", "Team", "Player Stats", "Champions"] as const
                ).map((grp) => (
                  <optgroup key={grp} label={grp}>
                    {CRYSTAL_BALL_METRIC_OPTIONS.filter(
                      (o) => o.group === grp
                    ).map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
            {newMetric &&
              CRYSTAL_BALL_METRIC_OPTIONS.find((o) => o.key === newMetric)
                ?.supportsRole && (
                <div className="w-full sm:w-[104px] shrink-0">
                  <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                    Role Filter
                  </label>
                  <select
                    value={newRoleFilter}
                    onChange={(e) =>
                      setNewRoleFilter(
                        e.target.value as CrystalBallRoleFilter | ""
                      )
                    }
                    className="w-full xp-inset px-2 py-1 text-xs"
                  >
                    <option value="">Any Role</option>
                    <option value="Top">Top</option>
                    <option value="Jungle">Jungle</option>
                    <option value="Mid">Mid</option>
                    <option value="Bot">Bot</option>
                    <option value="Support">Support</option>
                  </select>
                </div>
              )}
            <div className="w-[calc(55%-4px)] sm:w-[132px] shrink-0">
              <label className="flex items-center gap-1 text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                <span>Scoring</span>
                <InfoTip text="Exact awards points only to 1st place. Podium scales points across 1st / 2nd / 3rd. Any Match awards points if the pick appears anywhere in the answer list (e.g. Pentakills)." />
              </label>
              <select
                value={newPointsMode}
                onChange={(e) =>
                  setNewPointsMode(
                    e.target.value as "exact" | "podium" | "anyMatch"
                  )
                }
                className="w-full xp-inset px-2 py-1 text-xs"
              >
                <option value="exact">Exact (1st only)</option>
                <option value="podium">Podium (1/2/3)</option>
                <option value="anyMatch">Any Match</option>
              </select>
            </div>
            {newPointsMode === "podium" ? (
              <div className="flex items-end gap-1 shrink-0">
                {(["1st", "2nd", "3rd"] as const).map((label, idx) => (
                  <div key={label} className="w-12">
                    <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                      {label}
                    </label>
                    <input
                      type="number"
                      min={idx === 0 ? 1 : 0}
                      max={10}
                      value={newPodium[idx]}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        const val = Number.isFinite(raw) ? raw : 0;
                        setNewPodium((prev) => {
                          const next: [number, number, number] = [...prev];
                          next[idx] = val;
                          return next;
                        });
                      }}
                      className="w-full xp-inset px-1.5 py-1 text-xs tabular-nums"
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="w-16 shrink-0">
                <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                  Pts
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={newPoints}
                  onChange={(e) => setNewPoints(Number(e.target.value) || 2)}
                  className="w-full xp-inset px-2 py-1 text-xs tabular-nums"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
