"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  BookOpen,
  Check,
  Copy,
  EyeOff,
  ExternalLink,
  Plus,
  Radio,
  Trash2,
} from "lucide-react";
import { RetroWindow } from "@/components/RetroWindow";
import { LiveOverlayCanvas } from "@/components/broadcast/LiveOverlayCanvas";
import { CasterSetupGuide } from "@/components/broadcast/CasterSetupGuide";
import { LEAGUE_ROLES, type LeagueRole } from "@/utils/roles";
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
}

export function BroadcastStudioClient({
  initialChannels,
  seasons,
  divisions,
  teams,
  upcomingMatches,
  defaultTab = "deck",
}: BroadcastStudioClientProps) {
  const [tab, setTab] = useState<"deck" | "guide">(defaultTab);
  const [channels, setChannels] = useState<BroadcastChannel[]>(initialChannels);
  const [activeId, setActiveId] = useState<string>(
    initialChannels[0]?.id ?? ""
  );
  const [newTitle, setNewTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [payload, setPayload] = useState<BroadcastOverlayPayload | null>(null);
  const [loadingPayload, setLoadingPayload] = useState(false);

  const previewWrapRef = useRef<HTMLDivElement | null>(null);
  const [previewScale, setPreviewScale] = useState(0.35);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeId) ?? channels[0] ?? null,
    [channels, activeId]
  );

  // Measure preview container to scale 1920x1080 canvas cleanly
  useEffect(() => {
    const el = previewWrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 640;
      setPreviewScale(w / 1920);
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
    let cancelled = false;
    async function loadPayload() {
      if (!activeChannel) return;
      setLoadingPayload(true);
      try {
        const qs = new URLSearchParams();
        if (activeChannel.season_id) qs.set("seasonId", activeChannel.season_id);
        if (activeChannel.division_id) qs.set("divisionId", activeChannel.division_id);
        if (activeChannel.team_a_id) qs.set("teamAId", activeChannel.team_a_id);
        if (activeChannel.team_b_id) qs.set("teamBId", activeChannel.team_b_id);
        if (activeChannel.round_label) qs.set("roundLabel", activeChannel.round_label);
        if (activeChannel.best_of) qs.set("bestOf", String(activeChannel.best_of));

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

  const patchChannel = useCallback(
    async (patch: Record<string, unknown>) => {
      if (!activeChannel) return;
      setErrorMsg(null);
      // Optimistic update for snappy control deck feel
      setChannels((prev) =>
        prev.map((c) => {
          if (c.id !== activeChannel.id) return c;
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

      const res = await fetch("/api/broadcast/channel", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: activeChannel.id, ...patch }),
      }).catch(() => null);

      const json = (await res?.json().catch(() => null)) as {
        channel?: BroadcastChannel;
        error?: string;
      } | null;

      if (!res?.ok || !json?.channel) {
        setErrorMsg(json?.error ?? "Failed to update channel.");
        return;
      }
      setChannels((prev) =>
        prev.map((c) => (c.id === json.channel!.id ? json.channel! : c))
      );
    },
    [activeChannel]
  );

  async function handleCreateChannel(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const defaultSeason = seasons[0] ?? null;
      const defaultDiv = defaultSeason
        ? divisions.find((d) => d.season_id === defaultSeason.id) ?? null
        : null;
      const divTeams = defaultDiv
        ? teams.filter((t) => t.division_id === defaultDiv.id)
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
      setChannels((prev) => [json.channel!, ...prev]);
      setActiveId(json.channel.id);
      setNewTitle("");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteChannel() {
    if (!activeChannel) return;
    if (!window.confirm(`Delete broadcast channel "${activeChannel.title}"?`)) {
      return;
    }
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
      else if (k === "4") void patchChannel({ activeScene: "standings" });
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

  const divisionTeams = useMemo(
    () =>
      activeChannel?.division_id
        ? teams.filter((t) => t.division_id === activeChannel.division_id)
        : teams.filter((t) =>
            seasonDivisions.some((d) => d.id === t.division_id)
          ),
    [teams, activeChannel?.division_id, seasonDivisions]
  );

  const seasonUpcoming = useMemo(
    () =>
      activeChannel?.season_id
        ? upcomingMatches.filter((m) => m.season_id === activeChannel.season_id)
        : upcomingMatches,
    [upcomingMatches, activeChannel?.season_id]
  );

  const teamById = useMemo(
    () => new Map(teams.map((t) => [t.id, t])),
    [teams]
  );

  const isOnAir = activeChannel && activeChannel.active_scene !== "hidden";
  const currentLaneFocus = activeChannel?.scene_config?.laneFocus ?? "all";

  return (
    <RetroWindow title="Broadcast Studio" theme="scdl">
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

          {activeChannel && obsUrl && (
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
          )}
        </div>

        {errorMsg && (
          <div className="xp-inset border-[#ff857a]/50 bg-[#3a1616]/50 px-3 py-2 text-xs text-[#ff857a]">
            {errorMsg}
          </div>
        )}

        {tab === "guide" ? (
          <CasterSetupGuide channelUrl={obsUrl} />
        ) : (
          <div className="space-y-4">
            {/* Channel Bar */}
            <div className="xp-panel p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase text-[#a6a89e]">
                  Channel:
                </span>
                {channels.length > 0 ? (
                  <select
                    value={activeChannel?.id ?? ""}
                    onChange={(e) => setActiveId(e.target.value)}
                    className="xp-inset px-2.5 py-1 text-xs font-bold min-w-[180px]"
                  >
                    {channels.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({c.slug})
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-xs text-[#a6a89e]">
                    No channels yet — create one to get your OBS URL.
                  </span>
                )}
                {activeChannel && (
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

              <form onSubmit={handleCreateChannel} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="New channel name..."
                  maxLength={50}
                  className="xp-inset px-2.5 py-1 text-xs w-44"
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

            {activeChannel && (
              <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-4 items-start">
                {/* Left Column: Matchup & Schedule Controls */}
                <div className="xp-panel p-3.5 space-y-3">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-[#f0c020] border-b border-white/10 pb-2">
                    Matchup Setup
                  </div>

                  {/* Quick-Load Upcoming Match */}
                  {seasonUpcoming.length > 0 && (
                    <div>
                      <label className="block text-[11px] font-bold text-[#c7c5b8] mb-1">
                        Quick-Load Scheduled Match
                      </label>
                      <select
                        value=""
                        onChange={(e) => {
                          const m = seasonUpcoming.find(
                            (row) => row.id === e.target.value
                          );
                          if (!m) return;
                          const divId =
                            m.division_id ??
                            teamById.get(m.team_a_id ?? "")?.division_id ??
                            activeChannel.division_id;
                          void patchChannel({
                            divisionId: divId,
                            teamAId: m.team_a_id,
                            teamBId: m.team_b_id,
                            roundLabel: m.round_label,
                            bestOf: m.best_of,
                          });
                        }}
                        className="w-full xp-inset px-2.5 py-1.5 text-xs"
                      >
                        <option value="">Select upcoming match...</option>
                        {seasonUpcoming.map((m) => {
                          const tA = teamById.get(m.team_a_id ?? "")?.name ?? "TBD";
                          const tB = teamById.get(m.team_b_id ?? "")?.name ?? "TBD";
                          return (
                            <option key={m.id} value={m.id}>
                              {m.round_label} (Bo{m.best_of}): {tA} vs {tB}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  )}

                  {/* Season & Division */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-[#c7c5b8] mb-1">
                        Season
                      </label>
                      <select
                        value={activeChannel.season_id ?? ""}
                        onChange={(e) => {
                          const nextSeason = seasons.find(
                            (s) => s.id === e.target.value
                          );
                          const nextDiv = divisions.find(
                            (d) => d.season_id === e.target.value
                          );
                          const nextTeams = nextDiv
                            ? teams.filter((t) => t.division_id === nextDiv.id)
                            : [];
                          void patchChannel({
                            leagueId: nextSeason?.league_id ?? null,
                            seasonId: e.target.value || null,
                            divisionId: nextDiv?.id ?? null,
                            teamAId: nextTeams[0]?.id ?? null,
                            teamBId: nextTeams[1]?.id ?? null,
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
                    <div>
                      <label className="block text-[11px] font-bold text-[#c7c5b8] mb-1">
                        Division
                      </label>
                      <select
                        value={activeChannel.division_id ?? ""}
                        onChange={(e) => {
                          const nextTeams = teams.filter(
                            (t) => t.division_id === e.target.value
                          );
                          void patchChannel({
                            divisionId: e.target.value || null,
                            teamAId: nextTeams[0]?.id ?? null,
                            teamBId: nextTeams[1]?.id ?? null,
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
                  </div>

                  {/* Team A / B + Swap */}
                  <div className="space-y-2">
                    <div>
                      <label className="block text-[11px] font-bold text-[#c7c5b8] mb-1">
                        Team A (Left)
                      </label>
                      <select
                        value={activeChannel.team_a_id ?? ""}
                        onChange={(e) =>
                          void patchChannel({ teamAId: e.target.value || null })
                        }
                        className="w-full xp-inset px-2.5 py-1.5 text-xs font-bold"
                      >
                        <option value="">Select Team A...</option>
                        {divisionTeams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() =>
                          void patchChannel({
                            teamAId: activeChannel.team_b_id,
                            teamBId: activeChannel.team_a_id,
                          })
                        }
                        className="xp-btn text-[11px] px-2.5 py-1"
                      >
                        <ArrowLeftRight className="w-3 h-3 text-[#f0c020]" />
                        <span>Swap Sides</span>
                      </button>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#c7c5b8] mb-1">
                        Team B (Right)
                      </label>
                      <select
                        value={activeChannel.team_b_id ?? ""}
                        onChange={(e) =>
                          void patchChannel({ teamBId: e.target.value || null })
                        }
                        className="w-full xp-inset px-2.5 py-1.5 text-xs font-bold"
                      >
                        <option value="">Select Team B...</option>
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
                        defaultValue={activeChannel.round_label ?? ""}
                        key={activeChannel.id + (activeChannel.round_label ?? "")}
                        onBlur={(e) =>
                          void patchChannel({ roundLabel: e.target.value })
                        }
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
                </div>

                {/* Right Column: Live 16:9 Preview + Scene Deck */}
                <div className="space-y-3">
                  {/* Live Preview Monitor */}
                  <div className="xp-panel p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-extrabold uppercase tracking-wider text-[#f0c020]">
                        Live OBS Preview (1920×1080)
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-extrabold uppercase border ${
                          isOnAir
                            ? "bg-[#451717] border-[#ff857a] text-[#ff857a]"
                            : "bg-black/40 border-white/15 text-[#a6a89e]"
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${
                            isOnAir ? "bg-[#ff5a52] animate-pulse" : "bg-[#666]"
                          }`}
                        />
                        {isOnAir
                          ? `ON AIR • ${activeChannel.active_scene}`
                          : "OFF AIR • HIDDEN"}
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
                      <button
                        type="button"
                        onClick={() => void patchChannel({ activeScene: "hidden" })}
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

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(
                        [
                          { key: "overview", label: "Overview", hotkey: "1" },
                          { key: "lanes", label: "Lane Matchups", hotkey: "2" },
                          { key: "draft", label: "Draft Intel", hotkey: "3" },
                          { key: "standings", label: "Standings", hotkey: "4" },
                        ] as { key: BroadcastScene; label: string; hotkey: string }[]
                      ).map((s) => {
                        const active = activeChannel.active_scene === s.key;
                        return (
                          <button
                            key={s.key}
                            type="button"
                            onClick={() =>
                              void patchChannel({
                                activeScene: s.key,
                                ...(s.key === "lanes"
                                  ? { sceneConfig: { laneFocus: "all" } }
                                  : {}),
                              })
                            }
                            className={`xp-btn py-2.5 text-xs font-extrabold justify-between ${
                              active
                                ? "xp-btn-primary ring-2 ring-[#f0c020]/70"
                                : ""
                            }`}
                          >
                            <span>{s.label}</span>
                            <kbd className="px-1.5 py-0.5 rounded bg-black/45 text-[10px] font-mono">
                              {s.hotkey}
                            </kbd>
                          </button>
                        );
                      })}
                    </div>

                    {/* Single-Lane Spotlight Pills */}
                    <div className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-[#a6a89e] mr-1">
                        Lane Spotlight:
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
                            <span className="text-[9px] text-[#a6a89e] font-mono">
                              [{hotkeys[idx]}]
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </RetroWindow>
  );
}
