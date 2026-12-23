"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  BookOpen,
  Check,
  Copy,
  EyeOff,
  ExternalLink,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Palette,
  Plus,
  Radio,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
} from "lucide-react";
import { RetroWindow } from "@/components/RetroWindow";
import { RetroConfirmModal } from "@/components/RetroConfirmModal";
import { LocalTimestamp } from "@/components/LocalTimestamp";
import { LiveOverlayCanvas } from "@/components/broadcast/LiveOverlayCanvas";
import { CasterSetupGuide } from "@/components/broadcast/CasterSetupGuide";
import { LEAGUE_ROLES, getRoleMeta, type LeagueRole } from "@/utils/roles";
import type {
  BroadcastChannel,
  BroadcastScene,
  Division,
  Season,
  SeasonMatch,
  Team,
} from "@/types/database";
import type { BroadcastOverlayPayload } from "@/utils/broadcastPayloadServer";

interface BroadcastStudioClientProps {
  initialChannels: BroadcastChannel[];
  seasons: Season[];
  divisions: Division[];
  teams: Team[];
  upcomingMatches: SeasonMatch[];
  defaultTab?: "deck" | "guide";
  demoMode?: boolean;
  initialPayload?: BroadcastOverlayPayload | null;
  isAdmin?: boolean;
  operatorLeagueIds?: string[];
  guestPassInfo?: {
    id: string;
    label: string;
    expiresAt: string;
  } | null;
}

export function BroadcastStudioClient({
  initialChannels,
  seasons,
  divisions,
  teams,
  upcomingMatches,
  defaultTab = "deck",
  demoMode = false,
  initialPayload = null,
  isAdmin = false,
  operatorLeagueIds = [],
  guestPassInfo = null,
}: BroadcastStudioClientProps) {
  const [tab, setTab] = useState<"deck" | "guide">(defaultTab);
  const [channels, setChannels] = useState<BroadcastChannel[]>(initialChannels);
  const [activeId, setActiveId] = useState<string>(
    initialChannels[0]?.id ?? ""
  );
  const [newTitle, setNewTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [payload, setPayload] = useState<BroadcastOverlayPayload | null>(
    initialPayload
  );
  const [loadingPayload, setLoadingPayload] = useState(false);
  const [pickedMatchId, setPickedMatchId] = useState<string | null>(null);
  const [roundDraft, setRoundDraft] = useState<string>(
    initialChannels[0]?.round_label ?? ""
  );

  const previewWrapRef = useRef<HTMLDivElement | null>(null);
  const [previewScale, setPreviewScale] = useState(0.35);
  const initialChannel0 = initialChannels[0] ?? null;
  const skippedInitialPayloadKeyRef = useRef<string | null>(
    initialPayload && initialChannel0
      ? `${initialChannel0.season_id ?? ""}:${initialChannel0.division_id ?? ""}:${initialChannel0.team_a_id ?? ""}:${initialChannel0.team_b_id ?? ""}:${initialChannel0.round_label ?? ""}:${initialChannel0.best_of ?? ""}`
      : null
  );
  const demoModeRef = useRef(demoMode);
  demoModeRef.current = demoMode;

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeId) ?? channels[0] ?? null,
    [channels, activeId]
  );

  const activeChannelIdRef = useRef<string | null>(activeChannel?.id ?? null);
  activeChannelIdRef.current = activeChannel?.id ?? null;
  const inFlightRef = useRef(false);
  const pendingPatchRef = useRef<{
    channelId: string;
    patch: Record<string, unknown>;
  } | null>(null);
  const patchSeqRef = useRef(0);
  const lastConfirmedRef = useRef<Map<string, BroadcastChannel>>(
    new Map(initialChannels.map((c) => [c.id, c]))
  );

  useEffect(() => {
    setRoundDraft(activeChannel?.round_label ?? "");
  }, [activeChannel?.id, activeChannel?.round_label]);

  // Measure preview container to scale 1920x1080 canvas cleanly
  useEffect(() => {
    const el = previewWrapRef.current;
    if (!el) return;
    const syncScale = (width: number) => {
      if (width > 0) setPreviewScale(width / 1920);
    };
    syncScale(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? el.getBoundingClientRect().width;
      syncScale(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [tab, activeChannel?.id]);

  // Fetch broadcast payload when active channel's season/division/teams change
  useEffect(() => {
    if (!activeChannel?.season_id) {
      setPayload(null);
      return;
    }
    const payloadKey = `${activeChannel.season_id ?? ""}:${activeChannel.division_id ?? ""}:${activeChannel.team_a_id ?? ""}:${activeChannel.team_b_id ?? ""}:${activeChannel.round_label ?? ""}:${activeChannel.best_of ?? ""}`;
    if (skippedInitialPayloadKeyRef.current === payloadKey) {
      skippedInitialPayloadKeyRef.current = null;
      return;
    }
    const channelSeasonId = activeChannel?.season_id ?? null;
    const channelDivisionId = activeChannel?.division_id ?? null;
    const channelTeamAId = activeChannel?.team_a_id ?? null;
    const channelTeamBId = activeChannel?.team_b_id ?? null;
    const channelRoundLabel = activeChannel?.round_label ?? null;
    const channelBestOf = activeChannel?.best_of ?? null;
    let cancelled = false;
    async function loadPayload() {
      if (!channelSeasonId && !channelTeamAId && !channelTeamBId) return;
      setLoadingPayload(true);
      try {
        const qs = new URLSearchParams();
        if (channelSeasonId) qs.set("seasonId", channelSeasonId);
        if (channelDivisionId) qs.set("divisionId", channelDivisionId);
        if (channelTeamAId) qs.set("teamAId", channelTeamAId);
        if (channelTeamBId) qs.set("teamBId", channelTeamBId);
        if (channelRoundLabel) qs.set("roundLabel", channelRoundLabel);
        if (channelBestOf) qs.set("bestOf", String(channelBestOf));

        const res = await fetch(`/api/broadcast/payload?${qs.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as BroadcastOverlayPayload;
        if (!cancelled) setPayload(json);
      } finally {
        if (!cancelled) setLoadingPayload(false);
      }
    }
    void loadPayload();
    return () => {
      cancelled = true;
    };
  }, [
    activeChannel?.season_id,
    activeChannel?.division_id,
    activeChannel?.team_a_id,
    activeChannel?.team_b_id,
    activeChannel?.round_label,
    activeChannel?.best_of,
  ]);

  const patchChannel = useCallback(async (patch: Record<string, unknown>) => {
    const channelId = activeChannelIdRef.current;
    if (!channelId) return;
    setErrorMsg(null);
    patchSeqRef.current += 1;

    // Optimistic update for snappy control deck feel
    setChannels((prev) =>
      prev.map((c) => {
        if (c.id !== channelId) return c;
        return {
          ...c,
          ...(patch.title !== undefined ? { title: String(patch.title) } : {}),
          ...(patch.leagueId !== undefined
            ? { league_id: (patch.leagueId as string | null) ?? null }
            : {}),
          ...(patch.seasonId !== undefined
            ? { season_id: (patch.seasonId as string | null) ?? null }
            : {}),
          ...(patch.divisionId !== undefined
            ? { division_id: (patch.divisionId as string | null) ?? null }
            : {}),
          ...(patch.teamAId !== undefined
            ? { team_a_id: (patch.teamAId as string | null) ?? null }
            : {}),
          ...(patch.teamBId !== undefined
            ? { team_b_id: (patch.teamBId as string | null) ?? null }
            : {}),
          ...(patch.bestOf !== undefined
            ? { best_of: Number(patch.bestOf) }
            : {}),
          ...(patch.roundLabel !== undefined
            ? { round_label: (patch.roundLabel as string | null) ?? null }
            : {}),
          ...(patch.activeScene !== undefined
            ? { active_scene: patch.activeScene as BroadcastScene }
            : {}),
          ...(patch.isShared !== undefined
            ? { is_shared: Boolean(patch.isShared) }
            : {}),
          ...(patch.isMatchLocked !== undefined
            ? { is_match_locked: Boolean(patch.isMatchLocked) }
            : {}),
          ...(patch.sceneConfig !== undefined
            ? {
                scene_config: {
                  ...(c.scene_config ?? {}),
                  ...(patch.sceneConfig as Record<string, unknown>),
                },
              }
            : {}),
        };
      })
    );

    // Demo mode is 100% local in-memory: never persist anything to the database
    if (demoModeRef.current) return;

    // Coalesce rapid clicks into the single latest pending patch
    if (
      pendingPatchRef.current &&
      pendingPatchRef.current.channelId === channelId
    ) {
      const prevPatch = pendingPatchRef.current.patch;
      const mergedSceneConfig =
        prevPatch.sceneConfig || patch.sceneConfig
          ? {
              ...((prevPatch.sceneConfig as Record<string, unknown> | undefined) ??
                {}),
              ...((patch.sceneConfig as Record<string, unknown> | undefined) ??
                {}),
            }
          : undefined;
      pendingPatchRef.current = {
        channelId,
        patch: {
          ...prevPatch,
          ...patch,
          ...(mergedSceneConfig ? { sceneConfig: mergedSceneConfig } : {}),
        },
      };
    } else {
      pendingPatchRef.current = { channelId, patch };
    }

    if (inFlightRef.current) return;

    inFlightRef.current = true;
    try {
      while (pendingPatchRef.current) {
        const next = pendingPatchRef.current;
        pendingPatchRef.current = null;
        const seqAtSend = patchSeqRef.current;

        const res = await fetch("/api/broadcast/channel", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: next.channelId, ...next.patch }),
        }).catch(() => null);

        const json = (await res?.json().catch(() => null)) as {
          channel?: BroadcastChannel;
          error?: string;
        } | null;

        if (!res?.ok || !json?.channel) {
          setErrorMsg(json?.error ?? "Failed to update channel.");
          if (!pendingPatchRef.current && patchSeqRef.current === seqAtSend) {
            const confirmed = lastConfirmedRef.current.get(next.channelId);
            if (confirmed) {
              setChannels((prev) =>
                prev.map((c) => (c.id === confirmed.id ? confirmed : c))
              );
            }
          }
          continue;
        }

        lastConfirmedRef.current.set(json.channel.id, json.channel);
        if (!pendingPatchRef.current && patchSeqRef.current === seqAtSend) {
          setChannels((prev) =>
            prev.map((c) => (c.id === json.channel!.id ? json.channel! : c))
          );
        }
      }
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  async function handleCreateChannel(e: React.FormEvent) {
    e.preventDefault();
    if (demoMode) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const defaultSeason = seasons[0] ?? null;
      const defaultDiv = defaultSeason
        ? divisions.find((d) => d.season_id === defaultSeason.id) ?? null
        : null;
      const divTeams = defaultDiv
        ? teams.filter((t) => t.division_id === defaultDiv.id)
        : defaultSeason
        ? teams.filter((t) => t.season_id === defaultSeason.id)
        : [];
      const res = await fetch("/api/broadcast/channel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim() || `Stream ${channels.length + 1}`,
          leagueId: defaultSeason?.league_id ?? null,
          seasonId: defaultSeason?.id ?? null,
          divisionId: defaultDiv?.id ?? null,
          teamAId: divTeams[0]?.id ?? null,
          teamBId: divTeams[1]?.id ?? null,
          bestOf: 3,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        channel?: BroadcastChannel;
        error?: string;
      } | null;
      if (!res.ok || !json?.channel) {
        setErrorMsg(json?.error ?? "Failed to create channel.");
        return;
      }
      lastConfirmedRef.current.set(json.channel.id, json.channel);
      setChannels((prev) => [json.channel!, ...prev]);
      setActiveId(json.channel.id);
      setNewTitle("");
    } finally {
      setBusy(false);
    }
  }

  function handleDeleteChannel() {
    if (demoMode || !activeChannel) return;
    setConfirmDeleteOpen(true);
  }

  async function executeDeleteChannel() {
    if (demoMode || !activeChannel) return;
    setBusy(true);
    try {
      const res = await fetch("/api/broadcast/channel", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: activeChannel.id }),
      });
      if (!res.ok) return;
      const remaining = channels.filter((c) => c.id !== activeChannel.id);
      setChannels(remaining);
      setActiveId(remaining[0]?.id ?? "");
      setConfirmDeleteOpen(false);
    } finally {
      setBusy(false);
    }
  }

  // Keyboard hotkeys (0-4 for scenes, Q/W/E/R/T for lane spotlights)
  useEffect(() => {
    if (tab !== "deck" || !activeChannel) return;
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const k = e.key.toLowerCase();
      if (k === "0") void patchChannel({ activeScene: "hidden" });
      else if (k === "1") void patchChannel({ activeScene: "overview" });
      else if (k === "2")
        void patchChannel({
          activeScene: "lanes",
          sceneConfig: { laneFocus: "all" },
        });
      else if (k === "3") void patchChannel({ activeScene: "draft" });
      else if (k === "4")
        void patchChannel({
          activeScene: "standings",
          sceneConfig: { standingsView: "table" },
        });
      else if (k === "5")
        void patchChannel({
          activeScene: "standings",
          sceneConfig: { standingsView: "bracket" },
        });
      else if (k === "q")
        void patchChannel({ activeScene: "lanes", sceneConfig: { laneFocus: "top" } });
      else if (k === "w")
        void patchChannel({ activeScene: "lanes", sceneConfig: { laneFocus: "jungle" } });
      else if (k === "e")
        void patchChannel({ activeScene: "lanes", sceneConfig: { laneFocus: "mid" } });
      else if (k === "r")
        void patchChannel({ activeScene: "lanes", sceneConfig: { laneFocus: "bot" } });
      else if (k === "t")
        void patchChannel({ activeScene: "lanes", sceneConfig: { laneFocus: "support" } });
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [tab, activeChannel, patchChannel]);

  const obsUrl =
    typeof window !== "undefined" && activeChannel
      ? `${window.location.origin}/overlay/live?channel=${encodeURIComponent(
          activeChannel.slug
        )}`
      : activeChannel
      ? `/overlay/live?channel=${encodeURIComponent(activeChannel.slug)}`
      : null;

  const seasonDivisions = useMemo(
    () =>
      activeChannel?.season_id
        ? divisions.filter((d) => d.season_id === activeChannel.season_id)
        : divisions,
    [divisions, activeChannel?.season_id]
  );

  const teamById = useMemo(
    () => new Map(teams.map((t) => [t.id, t])),
    [teams]
  );

  const divisionTeams = useMemo(() => {
    const filtered = activeChannel?.division_id
      ? teams.filter((t) => t.division_id === activeChannel.division_id)
      : activeChannel?.season_id
      ? teams.filter(
          (t) =>
            t.season_id === activeChannel.season_id ||
            seasonDivisions.some((d) => d.id === t.division_id)
        )
      : teams;
    return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
  }, [teams, activeChannel?.division_id, activeChannel?.season_id, seasonDivisions]);

  const { upcomingDivisionMatches, pastDivisionMatches, allDivisionMatches } =
    useMemo(() => {
      const scoped = upcomingMatches.filter((m) => {
        if (activeChannel?.season_id && m.season_id !== activeChannel.season_id) {
          return false;
        }
        if (activeChannel?.division_id) {
          const matchDivId =
            m.division_id ??
            teamById.get(m.team_a_id ?? "")?.division_id ??
            teamById.get(m.team_b_id ?? "")?.division_id ??
            null;
          if (matchDivId !== activeChannel.division_id) return false;
        }
        return true;
      });

      const compareMatches = (a: SeasonMatch, b: SeasonMatch) => {
        const aTs = a.scheduled_at ? Date.parse(a.scheduled_at) : NaN;
        const bTs = b.scheduled_at ? Date.parse(b.scheduled_at) : NaN;
        const aValid = !Number.isNaN(aTs);
        const bValid = !Number.isNaN(bTs);
        if (aValid && bValid && aTs !== bTs) return aTs - bTs;
        if (aValid !== bValid) return aValid ? -1 : 1;

        const aStage = a.stage === "playoffs" ? 1 : 0;
        const bStage = b.stage === "playoffs" ? 1 : 0;
        if (aStage !== bStage) return aStage - bStage;

        if (a.round_number !== b.round_number) {
          return a.round_number - b.round_number;
        }

        const aNameA = teamById.get(a.team_a_id ?? "")?.name ?? "TBD";
        const bNameA = teamById.get(b.team_a_id ?? "")?.name ?? "TBD";
        const cmpA = aNameA.localeCompare(bNameA);
        if (cmpA !== 0) return cmpA;

        const aNameB = teamById.get(a.team_b_id ?? "")?.name ?? "TBD";
        const bNameB = teamById.get(b.team_b_id ?? "")?.name ?? "TBD";
        return aNameB.localeCompare(bNameB);
      };

      const comparePastMatchesDesc = (a: SeasonMatch, b: SeasonMatch) => {
        const aTs = a.scheduled_at ? Date.parse(a.scheduled_at) : NaN;
        const bTs = b.scheduled_at ? Date.parse(b.scheduled_at) : NaN;
        const aValid = !Number.isNaN(aTs);
        const bValid = !Number.isNaN(bTs);
        if (aValid && bValid && aTs !== bTs) return bTs - aTs;
        if (aValid !== bValid) return aValid ? -1 : 1;

        const aStage = a.stage === "playoffs" ? 1 : 0;
        const bStage = b.stage === "playoffs" ? 1 : 0;
        if (aStage !== bStage) return bStage - aStage;

        if (a.round_number !== b.round_number) {
          return b.round_number - a.round_number;
        }

        const aNameA = teamById.get(a.team_a_id ?? "")?.name ?? "TBD";
        const bNameA = teamById.get(b.team_a_id ?? "")?.name ?? "TBD";
        const cmpA = aNameA.localeCompare(bNameA);
        if (cmpA !== 0) return cmpA;

        const aNameB = teamById.get(a.team_b_id ?? "")?.name ?? "TBD";
        const bNameB = teamById.get(b.team_b_id ?? "")?.name ?? "TBD";
        return aNameB.localeCompare(bNameB);
      };

      const nowMs = Date.now();
      const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
      const upcoming: SeasonMatch[] = [];
      const past: SeasonMatch[] = [];

      for (const m of scoped) {
        const ts = m.scheduled_at ? Date.parse(m.scheduled_at) : NaN;
        const isPast =
          m.status === "completed" ||
          (!Number.isNaN(ts) && nowMs > ts + SIX_HOURS_MS);
        if (isPast) past.push(m);
        else upcoming.push(m);
      }

      upcoming.sort(compareMatches);
      past.sort(comparePastMatchesDesc);

      return {
        upcomingDivisionMatches: upcoming,
        pastDivisionMatches: past,
        allDivisionMatches: [...upcoming, ...past],
      };
    }, [
      upcomingMatches,
      activeChannel?.season_id,
      activeChannel?.division_id,
      teamById,
    ]);

  const pickFirstUpcomingMatch = useCallback(
    (seasonId: string | null, divisionId: string | null) => {
      const nowMs = Date.now();
      const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
      const candidates = upcomingMatches
        .filter((m) => {
          if (seasonId && m.season_id !== seasonId) return false;
          if (divisionId) {
            const matchDivId =
              m.division_id ??
              teamById.get(m.team_a_id ?? "")?.division_id ??
              teamById.get(m.team_b_id ?? "")?.division_id ??
              null;
            if (matchDivId !== divisionId) return false;
          }
          if (!m.team_a_id || !m.team_b_id) return false;
          const ts = m.scheduled_at ? Date.parse(m.scheduled_at) : NaN;
          const isPast =
            m.status === "completed" ||
            (!Number.isNaN(ts) && nowMs > ts + SIX_HOURS_MS);
          return !isPast;
        })
        .sort((a, b) => {
          const aTs = a.scheduled_at ? Date.parse(a.scheduled_at) : NaN;
          const bTs = b.scheduled_at ? Date.parse(b.scheduled_at) : NaN;
          const aValid = !Number.isNaN(aTs);
          const bValid = !Number.isNaN(bTs);
          if (aValid && bValid && aTs !== bTs) return aTs - bTs;
          if (aValid !== bValid) return aValid ? -1 : 1;
          const aStage = a.stage === "playoffs" ? 1 : 0;
          const bStage = b.stage === "playoffs" ? 1 : 0;
          if (aStage !== bStage) return aStage - bStage;
          return a.round_number - b.round_number;
        });
      const first = candidates[0] ?? null;
      if (!first) return null;
      let nextTeamA = first.team_a_id;
      let nextTeamB = first.team_b_id;
      if (
        first.game1_blue_team_id &&
        (first.game1_blue_team_id === first.team_a_id ||
          first.game1_blue_team_id === first.team_b_id)
      ) {
        nextTeamA = first.game1_blue_team_id;
        nextTeamB =
          first.game1_blue_team_id === first.team_a_id
            ? first.team_b_id
            : first.team_a_id;
      }
      return {
        id: first.id,
        teamAId: nextTeamA,
        teamBId: nextTeamB,
        roundLabel: first.round_label,
        bestOf: first.best_of,
      };
    },
    [upcomingMatches, teamById]
  );

  const selectedMatchId = useMemo(() => {
    if (
      pickedMatchId &&
      allDivisionMatches.some((m) => m.id === pickedMatchId)
    ) {
      return pickedMatchId;
    }
    if (!activeChannel?.team_a_id || !activeChannel?.team_b_id) return "";
    const searchPool = activeChannel.round_label
      ? allDivisionMatches
      : upcomingDivisionMatches;
    const exact = searchPool.find((m) => {
      const samePair =
        (m.team_a_id === activeChannel.team_a_id &&
          m.team_b_id === activeChannel.team_b_id) ||
        (m.team_a_id === activeChannel.team_b_id &&
          m.team_b_id === activeChannel.team_a_id);
      if (!samePair) return false;
      if (activeChannel.round_label) {
        return (
          m.round_label.trim().toLowerCase() ===
          activeChannel.round_label.trim().toLowerCase()
        );
      }
      return true;
    });
    return exact?.id ?? "";
  }, [
    pickedMatchId,
    allDivisionMatches,
    upcomingDivisionMatches,
    activeChannel?.team_a_id,
    activeChannel?.team_b_id,
    activeChannel?.round_label,
  ]);

  const formatMatchOption = (m: SeasonMatch) => {
    const tA = teamById.get(m.team_a_id ?? "")?.name ?? "TBD";
    const tB = teamById.get(m.team_b_id ?? "")?.name ?? "TBD";
    let dateStr = "";
    if (m.scheduled_at) {
      const d = new Date(m.scheduled_at);
      if (!Number.isNaN(d.getTime())) {
        dateStr = ` · ${d.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          timeZone: "America/New_York",
        })}`;
      }
    }
    return `${m.round_label} (Bo${m.best_of})${dateStr} — ${tA} vs ${tB}`;
  };

  const isOnAir = activeChannel && activeChannel.active_scene !== "hidden";
  const currentLaneFocus = activeChannel?.scene_config?.laneFocus ?? "all";
  const currentStandingsView =
    activeChannel?.scene_config?.standingsView ?? "table";
  const currentStatsStage: "regular" | "playoffs" =
    activeChannel?.scene_config?.statsStage ??
    payload?.matchup?.statsStage ??
    "regular";
  const isRankrBackdrop = activeChannel?.scene_config?.backdrop === "rankr";
  const canManageSharingAndLock = Boolean(
    !demoMode &&
      activeChannel &&
      (isAdmin ||
        (activeChannel.league_id &&
          operatorLeagueIds.includes(activeChannel.league_id)))
  );
  const isMatchLockedForUser = Boolean(
    !demoMode && activeChannel?.is_match_locked && !canManageSharingAndLock
  );
  const subbedOutKeys = useMemo(
    () => activeChannel?.scene_config?.subbedOut ?? [],
    [activeChannel?.scene_config?.subbedOut]
  );
  const subbedOutSet = useMemo(() => new Set(subbedOutKeys), [subbedOutKeys]);
  const toggleSubbedOut = useCallback(
    (playerKey: string) => {
      const next = subbedOutSet.has(playerKey)
        ? subbedOutKeys.filter((k) => k !== playerKey)
        : [...subbedOutKeys, playerKey];
      void patchChannel({ sceneConfig: { subbedOut: next } });
    },
    [subbedOutKeys, subbedOutSet, patchChannel]
  );

  const handleResetDemo = () => {
    setChannels(initialChannels);
    setActiveId(initialChannels[0]?.id ?? "");
    setPickedMatchId(null);
    setErrorMsg(null);
  };

  async function handleLeaveGuestSession() {
    setBusy(true);
    try {
      await fetch("/api/broadcast/access/logout", { method: "POST" });
      window.location.href = "/broadcast";
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {guestPassInfo && !demoMode && (
        <div className="xp-panel border border-[#c89b3c]/60 bg-[#17281e]/90 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#f0c020]/15 border border-[#f0c020]/50 text-[10px] font-extrabold uppercase tracking-wider text-[#f0c020] shrink-0">
              <KeyRound className="w-3 h-3" />
              <span>Guest Pass</span>
            </span>
            <span className="font-bold text-[#f5f2e6] truncate">
              {guestPassInfo.label}
            </span>
            <span className="text-[#a6a89e]">
              • Expires{" "}
              <strong className="text-[#f0ede0]">
                <LocalTimestamp iso={guestPassInfo.expiresAt} />
              </strong>
            </span>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleLeaveGuestSession()}
            className="xp-btn text-[11px] px-2.5 py-1 text-[#ff857a] shrink-0"
          >
            <LogOut className="w-3 h-3" />
            <span>Leave Session</span>
          </button>
        </div>
      )}

      <RetroWindow
        title={demoMode ? "Broadcast Studio — Interactive Demo" : "Broadcast Studio"}
        theme="scdl"
      >
      <div className="space-y-4">
        {/* Top Mode Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab("deck")}
              className={`xp-btn text-xs ${tab === "deck" ? "xp-btn-primary" : ""}`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Control Deck</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("guide")}
              className={`xp-btn text-xs ${tab === "guide" ? "xp-btn-primary" : ""}`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>OBS Setup Guide</span>
            </button>
          </div>

          {demoMode ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled
                title="Available in live Broadcast Studio (Caster access required)"
                className="xp-btn text-xs opacity-45 cursor-not-allowed pointer-events-none"
              >
                <Copy className="w-3.5 h-3.5 text-[#a6a89e]" />
                <span>Copy OBS URL</span>
              </button>
              <button
                type="button"
                disabled
                title="Available in live Broadcast Studio (Caster access required)"
                className="xp-btn text-xs opacity-45 cursor-not-allowed pointer-events-none"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#a6a89e]" />
                <span>Open Overlay</span>
              </button>
              <button
                type="button"
                onClick={handleResetDemo}
                className="xp-btn text-xs"
                title="Reset demo studio to initial state"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#a6a89e]" />
                <span>Reset Demo</span>
              </button>
            </div>
          ) : (
            activeChannel &&
            obsUrl && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(obsUrl).catch(() => {});
                    setCopiedUrl(true);
                    setTimeout(() => setCopiedUrl(false), 2000);
                  }}
                  className="xp-btn text-xs"
                >
                  {copiedUrl ? (
                    <Check className="w-3.5 h-3.5 text-[#7cd438]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#f0c020]" />
                  )}
                  <span>{copiedUrl ? "OBS URL Copied!" : "Copy OBS URL"}</span>
                </button>
                <a
                  href={`/overlay/live?channel=${encodeURIComponent(activeChannel.slug)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="xp-btn text-xs"
                  title="Open live overlay in a new tab"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Overlay</span>
                </a>
              </div>
            )
          )}
        </div>

        {errorMsg && (
          <div className="xp-inset border-[#ff857a]/50 bg-[#3a1616]/50 px-3 py-2 text-xs text-[#ff857a]">
            {errorMsg}
          </div>
        )}

        {tab === "guide" ? (
          <CasterSetupGuide channelUrl={demoMode ? "" : obsUrl} />
        ) : (
          <div className="space-y-4">
            {/* Channel Bar (or Demo Sandbox Banner) */}
            {demoMode ? (
              <div className="xp-panel border-[#f0c020]/35 bg-[#1b221e]/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#f0c020]/15 border border-[#f0c020]/50 text-[10px] font-black uppercase tracking-wider text-[#f0c020] shrink-0">
                    <Sparkles className="w-3 h-3" />
                    <span>Demo Mode</span>
                  </span>
                  <span className="text-[#d6d3c4]">
                    Explore the Control Deck and live 1920×1080 overlays with real league stats. Everything stays local in your browser — nothing is saved.
                  </span>
                </div>
              </div>
            ) : (
              <div className="xp-panel p-3 flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">
                  <span className="text-[11px] font-bold uppercase text-[#a6a89e] shrink-0">
                    Channel:
                  </span>
                  {channels.length > 0 ? (
                    <select
                      value={activeChannel?.id ?? ""}
                      onChange={(e) => setActiveId(e.target.value)}
                      className="xp-inset px-2.5 py-1 text-xs font-bold w-full sm:w-auto max-w-full min-w-0 sm:min-w-[180px]"
                    >
                      {channels.map((c) => {
                        const slugSuffix =
                          c.slug.split("-").pop() || c.slug.slice(-4);
                        return (
                          <option key={c.id} value={c.id}>
                            {c.is_shared ? "[Shared] " : ""}
                            {c.title} ({slugSuffix})
                          </option>
                        );
                      })}
                    </select>
                  ) : (
                    <span className="text-xs text-[#a6a89e]">
                      No channels yet — create one to get your OBS URL.
                    </span>
                  )}
                  {canManageSharingAndLock && activeChannel && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void patchChannel({ isShared: !activeChannel.is_shared })
                        }
                        title="Share this channel with all casters in this league"
                        className={`xp-btn text-xs px-2.5 py-1 ${
                          activeChannel.is_shared ? "xp-btn-primary" : ""
                        }`}
                      >
                        <Globe className="w-3.5 h-3.5" />
                        <span>{activeChannel.is_shared ? "Shared" : "Private"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void patchChannel({
                            isMatchLocked: !activeChannel.is_match_locked,
                          })
                        }
                        title="Lock matchup settings so casters can only control the Scene Deck and Roster Subs"
                        className={`xp-btn text-xs px-2.5 py-1 ${
                          activeChannel.is_match_locked
                            ? "border-[#f0c020]/70 bg-[#2a2210] text-[#f0c020]"
                            : ""
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>
                          {activeChannel.is_match_locked
                            ? "Matchup Locked"
                            : "Lock Matchup"}
                        </span>
                      </button>
                    </>
                  )}
                  {activeChannel && (!activeChannel.is_shared || canManageSharingAndLock) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleDeleteChannel}
                      className="xp-btn text-xs text-[#ff857a] px-2 py-1"
                      title="Delete channel"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <form onSubmit={handleCreateChannel} className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="New channel name..."
                    maxLength={50}
                    className="xp-inset px-2.5 py-1 text-xs flex-1 sm:w-44 min-w-0"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="xp-btn xp-btn-primary text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Channel</span>
                  </button>
                </form>
              </div>
            )}

            {activeChannel && (
              <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-4 items-start">
                {/* Left Column: Matchup & Schedule Controls */}
                <div className="xp-panel p-3.5 space-y-3 min-w-0">
                  <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020]">
                      Matchup Setup
                    </span>
                    {isMatchLockedForUser && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#2a2210] border border-[#f0c020]/50 text-[10px] font-bold uppercase text-[#f0c020]">
                        <Lock className="w-2.5 h-2.5" />
                        <span>Locked by Operator</span>
                      </span>
                    )}
                  </div>

                  <fieldset
                    disabled={isMatchLockedForUser}
                    className={`space-y-3 min-w-0 ${
                      isMatchLockedForUser ? "opacity-60" : ""
                    }`}
                  >

                  {/* Season & Division */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-[#c7c5b8] mb-1">
                        Season
                      </label>
                      <select
                        value={activeChannel.season_id ?? ""}
                        onChange={(e) => {
                          const nextSeasonId = e.target.value || null;
                          const nextSeason = seasons.find(
                            (s) => s.id === nextSeasonId
                          );
                          const nextDiv = divisions.find(
                            (d) => d.season_id === nextSeasonId
                          );
                          const firstMatch = pickFirstUpcomingMatch(
                            nextSeasonId,
                            nextDiv?.id ?? null
                          );
                          const nextTeams = nextDiv
                            ? teams
                                .filter((t) => t.division_id === nextDiv.id)
                                .sort((a, b) => a.name.localeCompare(b.name))
                            : nextSeasonId
                            ? teams
                                .filter((t) => t.season_id === nextSeasonId)
                                .sort((a, b) => a.name.localeCompare(b.name))
                            : [];
                          setPickedMatchId(firstMatch?.id ?? null);
                          void patchChannel({
                            leagueId: nextSeason?.league_id ?? null,
                            seasonId: nextSeasonId,
                            divisionId: nextDiv?.id ?? null,
                            teamAId: firstMatch?.teamAId ?? nextTeams[0]?.id ?? null,
                            teamBId: firstMatch?.teamBId ?? nextTeams[1]?.id ?? null,
                            roundLabel: firstMatch?.roundLabel ?? null,
                            ...(firstMatch?.bestOf ? { bestOf: firstMatch.bestOf } : {}),
                            sceneConfig: { subbedOut: [] },
                          });
                        }}
                        className="w-full xp-inset px-2 py-1.5 text-xs"
                      >
                        {seasons.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    {seasonDivisions.length > 0 && (
                      <div>
                        <label className="block text-[11px] font-bold text-[#c7c5b8] mb-1">
                          Division
                        </label>
                        <select
                          value={activeChannel.division_id ?? ""}
                          onChange={(e) => {
                            const nextDivId = e.target.value || null;
                            const firstMatch = pickFirstUpcomingMatch(
                              activeChannel.season_id,
                              nextDivId
                            );
                            const nextTeams = teams
                              .filter((t) => t.division_id === nextDivId)
                              .sort((a, b) => a.name.localeCompare(b.name));
                            setPickedMatchId(firstMatch?.id ?? null);
                            void patchChannel({
                              divisionId: nextDivId,
                              teamAId: firstMatch?.teamAId ?? nextTeams[0]?.id ?? null,
                              teamBId: firstMatch?.teamBId ?? nextTeams[1]?.id ?? null,
                              roundLabel: firstMatch?.roundLabel ?? null,
                              ...(firstMatch?.bestOf ? { bestOf: firstMatch.bestOf } : {}),
                              sceneConfig: { subbedOut: [] },
                            });
                          }}
                          className="w-full xp-inset px-2 py-1.5 text-xs"
                        >
                          {seasonDivisions.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Quick-Load Scheduled Match (scoped to active Division) */}
                  {allDivisionMatches.length > 0 && (
                    <div>
                      <label className="block text-[11px] font-bold text-[#c7c5b8] mb-1">
                        Quick-Load Scheduled Match
                      </label>
                      <select
                        value={selectedMatchId}
                        onChange={(e) => {
                          const matchId = e.target.value;
                          if (!matchId) {
                            setPickedMatchId(null);
                            return;
                          }
                          const m = allDivisionMatches.find(
                            (row) => row.id === matchId
                          );
                          if (!m) return;
                          setPickedMatchId(m.id);
                          const divId =
                            m.division_id ??
                            teamById.get(m.team_a_id ?? "")?.division_id ??
                            activeChannel.division_id;
                          const g1Blue = m.game1_blue_team_id;
                          let nextTeamA = m.team_a_id;
                          let nextTeamB = m.team_b_id;
                          if (
                            g1Blue &&
                            (g1Blue === m.team_a_id || g1Blue === m.team_b_id)
                          ) {
                            nextTeamA = g1Blue;
                            nextTeamB =
                              g1Blue === m.team_a_id
                                ? m.team_b_id
                                : m.team_a_id;
                          }
                          void patchChannel({
                            divisionId: divId,
                            teamAId: nextTeamA,
                            teamBId: nextTeamB,
                            roundLabel: m.round_label,
                            bestOf: m.best_of,
                            sceneConfig: { subbedOut: [] },
                          });
                        }}
                        className="w-full xp-inset px-2.5 py-1.5 text-xs"
                      >
                        <option value="">Select scheduled match...</option>
                        {upcomingDivisionMatches.length > 0 && (
                          <optgroup label="Upcoming Matches">
                            {upcomingDivisionMatches.map((m) => (
                              <option key={m.id} value={m.id}>
                                {formatMatchOption(m)}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {pastDivisionMatches.length > 0 && (
                          <optgroup label="Past Scheduled Matches">
                            {pastDivisionMatches.map((m) => (
                              <option key={m.id} value={m.id}>
                                {formatMatchOption(m)}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </div>
                  )}

                  {/* Blue Side / Red Side + Wordless Swap */}
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-1.5 items-end">
                    <div className="min-w-0">
                      <label className="block text-[11px] font-bold text-[#93c5fd] mb-1 truncate">
                        Blue Side
                      </label>
                      <select
                        aria-label="Blue Side Team"
                        value={activeChannel.team_a_id ?? ""}
                        onChange={(e) => {
                          setPickedMatchId(null);
                          const nextA = e.target.value || null;
                          if (nextA && nextA === activeChannel.team_b_id) {
                            void patchChannel({
                              teamAId: nextA,
                              teamBId: activeChannel.team_a_id,
                            });
                          } else {
                            void patchChannel({ teamAId: nextA });
                          }
                        }}
                        className="w-full xp-inset border-[#3b82f6]/55 px-2 py-1.5 text-xs font-bold min-w-0"
                      >
                        <option value="">Select Blue...</option>
                        {divisionTeams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        void patchChannel({
                          teamAId: activeChannel.team_b_id,
                          teamBId: activeChannel.team_a_id,
                        })
                      }
                      title="Swap Blue / Red sides"
                      aria-label="Swap Blue / Red sides"
                      className="xp-btn !px-2 !py-1.5 shrink-0"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5 text-[#f0c020]" />
                    </button>

                    <div className="min-w-0">
                      <label className="block text-[11px] font-bold text-[#fca5a5] mb-1 truncate">
                        Red Side
                      </label>
                      <select
                        aria-label="Red Side Team"
                        value={activeChannel.team_b_id ?? ""}
                        onChange={(e) => {
                          setPickedMatchId(null);
                          const nextB = e.target.value || null;
                          if (nextB && nextB === activeChannel.team_a_id) {
                            void patchChannel({
                              teamAId: activeChannel.team_b_id,
                              teamBId: nextB,
                            });
                          } else {
                            void patchChannel({ teamBId: nextB });
                          }
                        }}
                        className="w-full xp-inset border-[#ef4444]/55 px-2 py-1.5 text-xs font-bold min-w-0"
                      >
                        <option value="">Select Red...</option>
                        {divisionTeams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Round Label & Best-Of */}
                  <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
                    <div>
                      <label className="block text-[11px] font-bold text-[#c7c5b8] mb-1">
                        Round Label
                      </label>
                      <input
                        type="text"
                        value={roundDraft}
                        onChange={(e) => setRoundDraft(e.target.value)}
                        onBlur={() => {
                          if (roundDraft !== (activeChannel.round_label ?? "")) {
                            void patchChannel({ roundLabel: roundDraft });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.currentTarget.blur();
                          }
                        }}
                        placeholder="e.g. Semifinals"
                        className="w-full xp-inset px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      {[1, 3, 5].map((bo) => (
                        <button
                          key={bo}
                          type="button"
                          onClick={() => void patchChannel({ bestOf: bo })}
                          className={`xp-btn text-[11px] px-2 py-1.5 ${
                            activeChannel.best_of === bo ? "xp-btn-primary" : ""
                          }`}
                        >
                          Bo{bo}
                        </button>
                      ))}
                    </div>
                  </div>
                  </fieldset>

                  {/* Compact Roster Subs Toggle */}
                  {payload?.matchup && (
                    <div className="border-t border-white/10 pt-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#c7c5b8]">
                          Roster Subs
                          {subbedOutKeys.length > 0 && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#3a1616] border border-[#ff857a]/50 text-[10px] font-extrabold text-[#ff857a]">
                              {subbedOutKeys.length} out
                            </span>
                          )}
                        </span>
                        {subbedOutKeys.length > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              void patchChannel({
                                sceneConfig: { subbedOut: [] },
                              })
                            }
                            className="text-[10px] font-bold uppercase text-[#ff857a] hover:underline"
                          >
                            Clear
                          </button>
                        ) : (
                          <span className="text-[10px] text-[#8e9286]">
                            Click player to mark subbed out
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            {
                              side: "blue" as const,
                              teamName: payload.matchup.teamA.teamName,
                              headerCls: "text-[#93c5fd]",
                            },
                            {
                              side: "red" as const,
                              teamName: payload.matchup.teamB.teamName,
                              headerCls: "text-[#fca5a5]",
                            },
                          ] as const
                        ).map(({ side, teamName, headerCls }) => (
                          <div key={side} className="min-w-0 space-y-1">
                            <div
                              className={`text-[10px] font-extrabold uppercase tracking-wider truncate px-0.5 ${headerCls}`}
                            >
                              {teamName}
                            </div>
                            {payload.matchup!.lanes.map((lane) => {
                              const p =
                                side === "blue" ? lane.playerA : lane.playerB;
                              if (!p) return null;
                              const meta = getRoleMeta(lane.role);
                              const isOut = subbedOutSet.has(p.playerKey);
                              return (
                                <button
                                  key={`${side}-${lane.role}`}
                                  type="button"
                                  onClick={() => toggleSubbedOut(p.playerKey)}
                                  title={`Click to toggle Subbed Out for ${p.displayName}`}
                                  className={`w-full flex items-center gap-1.5 px-1.5 py-1 rounded border text-left text-[11px] transition-colors min-w-0 ${
                                    isOut
                                      ? "bg-[#2f1616]/85 border-[#ff857a]/60 text-[#ff857a]"
                                      : "bg-black/35 border-white/10 text-[#e8e5d8] hover:border-white/25 hover:bg-white/[0.04]"
                                  }`}
                                >
                                  <img
                                    src={meta.icon}
                                    alt={meta.label}
                                    className={`w-3.5 h-3.5 object-contain shrink-0 ${
                                      isOut ? "grayscale opacity-65" : ""
                                    }`}
                                  />
                                  <span
                                    className={`truncate flex-1 font-semibold ${
                                      isOut ? "line-through opacity-80" : ""
                                    }`}
                                  >
                                    {p.displayName}
                                  </span>
                                  {isOut && (
                                    <span className="text-[9px] font-black uppercase tracking-wider shrink-0">
                                      SUB
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Right Column: Live 16:9 Preview + Scene Deck */}
                <div className="space-y-3 min-w-0">
                  {/* Live Preview Monitor */}
                  <div className="xp-panel p-3 space-y-2 min-w-0">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-extrabold uppercase tracking-wider text-[#f0c020]">
                        Live OBS Preview (1920×1080)
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-extrabold uppercase border ${
                          demoMode
                            ? isOnAir
                              ? "bg-[#1a2c22] border-[#7cd438]/60 text-[#7cd438]"
                              : "bg-black/40 border-white/15 text-[#a6a89e]"
                            : isOnAir
                            ? "bg-[#451717] border-[#ff857a] text-[#ff857a]"
                            : "bg-black/40 border-white/15 text-[#a6a89e]"
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${
                            demoMode
                              ? isOnAir
                                ? "bg-[#7cd438]"
                                : "bg-[#666]"
                              : isOnAir
                              ? "bg-[#ff5a52] animate-pulse"
                              : "bg-[#666]"
                          }`}
                        />
                        {demoMode
                          ? isOnAir
                            ? "DEMO"
                            : "OFF AIR"
                          : isOnAir
                          ? "ON AIR"
                          : "OFF AIR"}
                      </span>
                    </div>

                    <div
                      ref={previewWrapRef}
                      style={{
                        aspectRatio: "16 / 9",
                        backgroundImage:
                          "linear-gradient(45deg, #161a18 25%, transparent 25%), linear-gradient(-45deg, #161a18 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #161a18 75%), linear-gradient(-45deg, transparent 75%, #161a18 75%)",
                        backgroundSize: "20px 20px",
                        backgroundPosition: "0 0, 0 10px, 10px -10px, -10px 0px",
                        backgroundColor: "#0d100f",
                      }}
                      className="relative w-full rounded border border-white/15 overflow-hidden"
                    >
                      {loadingPayload && (
                        <div className="absolute top-2 right-2 z-20 px-2 py-0.5 rounded bg-black/75 text-[10px] text-[#f0c020]">
                          Syncing stats...
                        </div>
                      )}
                      <div
                        className="absolute top-0 left-0"
                        style={{
                          width: 1920,
                          height: 1080,
                          transform: `scale(${previewScale})`,
                          transformOrigin: "top left",
                        }}
                      >
                        <LiveOverlayCanvas
                          channel={activeChannel}
                          payload={payload}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Scene Switcher Deck */}
                  <div className="xp-panel p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020]">
                        Scene Deck
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void patchChannel({
                              sceneConfig: {
                                backdrop: isRankrBackdrop
                                  ? "transparent"
                                  : "rankr",
                              },
                            })
                          }
                          title="Toggle full-frame Rankr gradient background behind the overlay (transparent by default)"
                          className={`xp-btn text-xs font-bold ${
                            isRankrBackdrop ? "xp-btn-primary" : ""
                          }`}
                        >
                          <Palette className="w-3.5 h-3.5 text-[#f0c020]" />
                          <span>
                            {isRankrBackdrop ? "Rankr BG: ON" : "Rankr BG"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void patchChannel({ activeScene: "hidden" })
                          }
                          className={`xp-btn text-xs font-extrabold ${
                            activeChannel.active_scene === "hidden"
                              ? "border-[#ff857a] text-[#ff857a] bg-[#451717]"
                              : "text-[#ff857a]"
                          }`}
                        >
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>HIDE OVERLAY [0]</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {(
                        [
                          {
                            id: "overview",
                            label: "Overview",
                            hotkey: "1",
                            active: activeChannel.active_scene === "overview",
                            onClick: () =>
                              void patchChannel({ activeScene: "overview" }),
                          },
                          {
                            id: "lanes",
                            label: "Matchups",
                            hotkey: "2",
                            active: activeChannel.active_scene === "lanes",
                            onClick: () =>
                              void patchChannel({
                                activeScene: "lanes",
                                sceneConfig: { laneFocus: "all" },
                              }),
                          },
                          {
                            id: "draft",
                            label: "Draft Intel",
                            hotkey: "3",
                            active: activeChannel.active_scene === "draft",
                            onClick: () =>
                              void patchChannel({ activeScene: "draft" }),
                          },
                          {
                            id: "standings",
                            label: "Standings",
                            hotkey: "4",
                            active:
                              activeChannel.active_scene === "standings" &&
                              currentStandingsView !== "bracket",
                            onClick: () =>
                              void patchChannel({
                                activeScene: "standings",
                                sceneConfig: { standingsView: "table" },
                              }),
                          },
                          {
                            id: "bracket",
                            label: "Bracket",
                            hotkey: "5",
                            active:
                              activeChannel.active_scene === "standings" &&
                              currentStandingsView === "bracket",
                            onClick: () =>
                              void patchChannel({
                                activeScene: "standings",
                                sceneConfig: { standingsView: "bracket" },
                              }),
                          },
                        ] as const
                      ).map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={s.onClick}
                          className={`xp-btn py-2.5 text-xs font-extrabold justify-between ${
                            s.active
                              ? "xp-btn-primary ring-2 ring-[#f0c020]/70"
                              : ""
                          }`}
                        >
                          <span className="truncate">{s.label}</span>
                          <kbd className="px-1.5 py-0.5 rounded bg-black/45 text-[10px] font-mono shrink-0">
                            {s.hotkey}
                          </kbd>
                        </button>
                      ))}
                    </div>

                    {/* Positional Spotlight Pills + Stats Bucket Toggle */}
                    <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-[#a6a89e] mr-1">
                          Spotlights:
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void patchChannel({
                              activeScene: "lanes",
                              sceneConfig: { laneFocus: "all" },
                            })
                          }
                          className={`xp-btn text-[11px] px-2 py-1 ${
                            activeChannel.active_scene === "lanes" &&
                            currentLaneFocus === "all"
                              ? "xp-btn-primary"
                              : ""
                          }`}
                        >
                          All 5
                        </button>
                        {LEAGUE_ROLES.map((r, idx) => {
                          const hotkeys = ["Q", "W", "E", "R", "T"];
                          const active =
                            activeChannel.active_scene === "lanes" &&
                            currentLaneFocus === r.key;
                          return (
                            <button
                              key={r.key}
                              type="button"
                              onClick={() =>
                                void patchChannel({
                                  activeScene: "lanes",
                                  sceneConfig: { laneFocus: r.key as LeagueRole },
                                })
                              }
                              className={`xp-btn text-[11px] px-2 py-1 ${
                                active ? "xp-btn-primary" : ""
                              }`}
                            >
                              <img
                                src={r.icon}
                                alt={r.label}
                                className="w-3.5 h-3.5 object-contain"
                              />
                              <span>{r.label}</span>
                              <span className="text-[10px] text-[#a6a89e] font-mono">
                                [{hotkeys[idx]}]
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {payload?.matchupPlayoffs && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-bold text-[#a6a89e]">
                            Stats:
                          </span>
                          <div
                            className="xp-seg inline-flex"
                            role="tablist"
                            aria-label="Broadcast stats bucket"
                          >
                            <button
                              type="button"
                              role="tab"
                              aria-selected={currentStatsStage === "regular"}
                              onClick={() =>
                                void patchChannel({
                                  sceneConfig: { statsStage: "regular" },
                                })
                              }
                              className={`xp-seg-item ${
                                currentStatsStage === "regular"
                                  ? "xp-seg-active"
                                  : ""
                              }`}
                            >
                              Season
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={currentStatsStage === "playoffs"}
                              onClick={() =>
                                void patchChannel({
                                  sceneConfig: { statsStage: "playoffs" },
                                })
                              }
                              className={`xp-seg-item ${
                                currentStatsStage === "playoffs"
                                  ? "xp-seg-active"
                                  : ""
                              }`}
                            >
                              <Trophy className="w-3 h-3 shrink-0" />
                              Playoffs
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </RetroWindow>
    <RetroConfirmModal
      open={confirmDeleteOpen && Boolean(activeChannel)}
      title="Delete Broadcast Channel"
      message={`Delete broadcast channel "${activeChannel?.title ?? ""}"? Any OBS browser source pointing to its URL will stop updating.`}
      confirmLabel="Delete Channel"
      danger
      loading={busy}
      onConfirm={() => void executeDeleteChannel()}
      onCancel={() => setConfirmDeleteOpen(false)}
    />
    </div>
  );
}
