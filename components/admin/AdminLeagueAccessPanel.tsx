"use client";

import React, { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type {
  AllowedDiscordUser,
  BroadcastGuestPass,
  League,
  LeagueAllowedUser,
  LeagueCaster,
  LeagueOperator,
  Profile,
} from "@/types/database";
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  Plus,
  Radio,
  Shield,
  Trash2,
  Unlock,
  UserCheck,
} from "lucide-react";
import { LocalTimestamp } from "@/components/LocalTimestamp";

interface AdminLeagueAccessPanelProps {
  isSiteAdmin: boolean;
  leagues: League[];
  profiles: Profile[];
  leagueOperators: LeagueOperator[];
  leagueAllowedUsers: LeagueAllowedUser[];
  leagueCasters?: LeagueCaster[];
  globalRequireAllowlist?: boolean;
  globalAllowedUsers?: AllowedDiscordUser[];
  currentUserId: string;
  busy: boolean;
  onRefresh: () => Promise<void>;
  onStatusMsg: (msg: string) => void;
}

export function AdminLeagueAccessPanel({
  isSiteAdmin,
  leagues,
  profiles,
  leagueOperators,
  leagueAllowedUsers,
  leagueCasters = [],
  globalRequireAllowlist = false,
  globalAllowedUsers = [],
  currentUserId,
  busy,
  onRefresh,
  onStatusMsg,
}: AdminLeagueAccessPanelProps) {
  const supabase = createClient();
  const [selectedLeagueId, setSelectedLeagueId] = useState<string>(
    leagues[0]?.id ?? ""
  );
  const [newOperatorDiscordId, setNewOperatorDiscordId] = useState("");
  const [newOperatorLabel, setNewOperatorLabel] = useState("");
  const [newAllowedDiscordId, setNewAllowedDiscordId] = useState("");
  const [newAllowedLabel, setNewAllowedLabel] = useState("");
  const [newCasterDiscordId, setNewCasterDiscordId] = useState("");
  const [newCasterLabel, setNewCasterLabel] = useState("");
  const [guestPasses, setGuestPasses] = useState<BroadcastGuestPass[]>([]);
  const [loadingPasses, setLoadingPasses] = useState(false);
  const [newPassLabel, setNewPassLabel] = useState("");
  const [newPassAllLeagues, setNewPassAllLeagues] = useState(false);
  const [creatingPass, setCreatingPass] = useState(false);
  const [generatedPassUrl, setGeneratedPassUrl] = useState<string | null>(null);
  const [copiedPassUrl, setCopiedPassUrl] = useState(false);
  const [copiedPassId, setCopiedPassId] = useState<string | null>(null);
  const [showGlobalCreators, setShowGlobalCreators] = useState(false);
  const [globalCreatorSearch, setGlobalCreatorSearch] = useState("");

  useEffect(() => {
    if (!leagues.some((l) => l.id === selectedLeagueId)) {
      setSelectedLeagueId(leagues[0]?.id ?? "");
    }
  }, [leagues, selectedLeagueId]);

  const activeLeague =
    leagues.find((l) => l.id === selectedLeagueId) ?? leagues[0] ?? null;
  const activeLeagueId = activeLeague?.id ?? "";

  useEffect(() => {
    if (!activeLeagueId) {
      setGuestPasses([]);
      return;
    }
    let cancelled = false;
    async function loadPasses() {
      setLoadingPasses(true);
      try {
        const res = await fetch(
          `/api/broadcast/guest-passes?leagueId=${encodeURIComponent(
            activeLeagueId
          )}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const json = (await res.json()) as { passes?: BroadcastGuestPass[] };
        if (!cancelled) setGuestPasses(json.passes ?? []);
      } finally {
        if (!cancelled) setLoadingPasses(false);
      }
    }
    void loadPasses();
    return () => {
      cancelled = true;
    };
  }, [activeLeagueId]);

  if (!activeLeague) return null;

  const operatorsForLeague = leagueOperators.filter(
    (o) => o.league_id === activeLeague.id
  );
  const allowedForLeague = leagueAllowedUsers.filter(
    (u) => u.league_id === activeLeague.id
  );
  const castersForLeague = leagueCasters.filter(
    (c) => c.league_id === activeLeague.id
  );
  const profilesWithDiscord = profiles.filter((p) => Boolean(p.discord_id));

  async function handleAddCaster(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newCasterDiscordId.trim();
    if (!trimmed || !activeLeague) return;
    const matchedProfile = profiles.find((p) => p.discord_id === trimmed);
    const { error } = await supabase.from("league_casters").upsert(
      {
        league_id: activeLeague.id,
        discord_id: trimmed,
        label: newCasterLabel.trim() || matchedProfile?.username || null,
        added_by: currentUserId,
      },
      { onConflict: "league_id,discord_id" }
    );
    if (error) {
      onStatusMsg(
        error.message.includes("relation")
          ? "Error: Run migration 053_broadcast_suite.sql first."
          : `Error: ${error.message}`
      );
      return;
    }
    setNewCasterDiscordId("");
    setNewCasterLabel("");
    onStatusMsg(`Added broadcast user ${trimmed} for ${activeLeague.name}.`);
    await onRefresh();
  }

  async function handleRemoveCaster(row: LeagueCaster) {
    if (
      !window.confirm(
        `Remove broadcast user "${row.label || row.discord_id}"?`
      )
    ) {
      return;
    }
    const { error } = await supabase
      .from("league_casters")
      .delete()
      .eq("id", row.id);
    if (error) {
      onStatusMsg(`Error: ${error.message}`);
      return;
    }
    onStatusMsg(`Removed broadcast user ${row.label || row.discord_id}.`);
    await onRefresh();
  }

  async function handleGenerateGuestPass(e: React.FormEvent) {
    e.preventDefault();
    if (!activeLeague || creatingPass) return;
    setCreatingPass(true);
    setGeneratedPassUrl(null);
    try {
      const res = await fetch("/api/broadcast/guest-passes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leagueId: activeLeague.id,
          label: newPassLabel.trim() || `${activeLeague.short_name || activeLeague.name} Guest Caster`,
          allLeagues: isSiteAdmin && newPassAllLeagues,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        pass?: BroadcastGuestPass;
        accessPath?: string;
        error?: string;
      } | null;
      if (!res.ok || !json?.pass || !json.accessPath) {
        onStatusMsg(`Error: ${json?.error ?? "Failed to generate link."}`);
        return;
      }
      const fullUrl =
        typeof window !== "undefined"
          ? `${window.location.origin}${json.accessPath}`
          : json.accessPath;
      setGeneratedPassUrl(fullUrl);
      setCopiedPassUrl(false);
      setNewPassLabel("");
      setGuestPasses((prev) => [json.pass!, ...prev]);
      onStatusMsg(`Generated 24-hour broadcast link "${json.pass.label}".`);
    } finally {
      setCreatingPass(false);
    }
  }

  async function handleRevokeGuestPass(pass: BroadcastGuestPass) {
    if (
      !window.confirm(
        `Revoke temporary broadcast link "${pass.label}"? Anyone using it will lose access immediately.`
      )
    ) {
      return;
    }
    const res = await fetch("/api/broadcast/guest-passes", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: pass.id }),
    });
    if (!res.ok) {
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      onStatusMsg(`Error: ${json?.error ?? "Failed to revoke link."}`);
      return;
    }
    setGuestPasses((prev) => prev.filter((p) => p.id !== pass.id));
    onStatusMsg(`Revoked broadcast link "${pass.label}".`);
  }

  async function handleCopyGeneratedPass() {
    if (!generatedPassUrl) return;
    try {
      await navigator.clipboard.writeText(generatedPassUrl);
      setCopiedPassUrl(true);
      setTimeout(() => setCopiedPassUrl(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  }

  async function handleCopyPassRow(pass: BroadcastGuestPass) {
    if (!pass.access_path || typeof window === "undefined") return;
    const fullUrl = `${window.location.origin}${pass.access_path}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedPassId(pass.id);
      setTimeout(() => {
        setCopiedPassId((cur) => (cur === pass.id ? null : cur));
      }, 1800);
    } catch {
      // Clipboard fallback ignored
    }
  }

  async function handleToggleLeagueAllowlist() {
    if (!activeLeague) return;
    const nextVal = !activeLeague.require_allowlist;
    const { error } = await supabase
      .from("leagues")
      .update({ require_allowlist: nextVal })
      .eq("id", activeLeague.id);
    if (error) {
      onStatusMsg(
        error.message.includes("column")
          ? "Error: Run migration 037_multi_league_rbac.sql first."
          : `Error: ${error.message}`
      );
      return;
    }
    onStatusMsg(
      `${activeLeague.name} creator access set to ${
        nextVal ? "League-Specific Only" : "Inherit Site-Wide Policy"
      }.`
    );
    await onRefresh();
  }

  async function handleAddOperator(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newOperatorDiscordId.trim();
    if (!trimmed || !activeLeague) return;
    const matchedProfile = profiles.find((p) => p.discord_id === trimmed);
    const { error } = await supabase.from("league_operators").upsert(
      {
        league_id: activeLeague.id,
        discord_id: trimmed,
        label: newOperatorLabel.trim() || matchedProfile?.username || null,
        added_by: currentUserId,
      },
      { onConflict: "league_id,discord_id" }
    );
    if (error) {
      onStatusMsg(
        error.message.includes("relation")
          ? "Error: Run migration 037_multi_league_rbac.sql first."
          : `Error: ${error.message}`
      );
      return;
    }
    setNewOperatorDiscordId("");
    setNewOperatorLabel("");
    onStatusMsg(`Added operator ${trimmed} for ${activeLeague.name}.`);
    await onRefresh();
  }

  async function handleRemoveOperator(row: LeagueOperator) {
    if (
      !window.confirm(
        `Remove operator "${row.label || row.discord_id}"?`
      )
    ) {
      return;
    }
    const { error } = await supabase
      .from("league_operators")
      .delete()
      .eq("id", row.id);
    if (error) {
      onStatusMsg(`Error: ${error.message}`);
      return;
    }
    onStatusMsg("Removed operator.");
    await onRefresh();
  }

  async function handleAddLeagueCreator(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newAllowedDiscordId.trim();
    if (!trimmed || !activeLeague) return;
    const matchedProfile = profiles.find((p) => p.discord_id === trimmed);
    const { error } = await supabase.from("league_allowed_users").upsert(
      {
        league_id: activeLeague.id,
        discord_id: trimmed,
        label: newAllowedLabel.trim() || matchedProfile?.username || null,
        added_by: currentUserId,
      },
      { onConflict: "league_id,discord_id" }
    );
    if (error) {
      onStatusMsg(
        error.message.includes("relation")
          ? "Error: Run migration 037_multi_league_rbac.sql first."
          : `Error: ${error.message}`
      );
      return;
    }
    setNewAllowedDiscordId("");
    setNewAllowedLabel("");
    onStatusMsg(`Approved ${trimmed} for ${activeLeague.name} content.`);
    await onRefresh();
  }

  async function handleRemoveLeagueCreator(row: LeagueAllowedUser) {
    if (
      !window.confirm(
        `Remove creator approval for "${row.label || row.discord_id}"?`
      )
    ) {
      return;
    }
    const { error } = await supabase
      .from("league_allowed_users")
      .delete()
      .eq("id", row.id);
    if (error) {
      onStatusMsg(`Error: ${error.message}`);
      return;
    }
    onStatusMsg("Removed creator approval.");
    await onRefresh();
  }

  return (
    <div className="xp-panel p-4 space-y-4">
      <div className="space-y-2 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#f0c020]" />
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#f0c020]">
            Access Control
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e]">
            League
          </span>
          <select
            value={activeLeague.id}
            onChange={(e) => setSelectedLeagueId(e.target.value)}
            className="xp-inset px-2.5 py-1 text-xs font-bold"
          >
            {leagues.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Operators */}
        <div className="xp-inset p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#c89b3c] flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5" />
              <span>Operators ({operatorsForLeague.length})</span>
            </div>
          </div>

          <form onSubmit={handleAddOperator} className="space-y-1.5">
              <div className="flex flex-wrap gap-1.5">
                <input
                  type="text"
                  value={newOperatorDiscordId}
                  onChange={(e) => setNewOperatorDiscordId(e.target.value)}
                  placeholder="Discord User ID"
                  className="flex-1 min-w-[140px] xp-inset px-2 py-1 text-xs"
                />
                <input
                  type="text"
                  value={newOperatorLabel}
                  onChange={(e) => setNewOperatorLabel(e.target.value)}
                  placeholder="Note / Name (optional)"
                  className="flex-1 min-w-[120px] xp-inset px-2 py-1 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy || !newOperatorDiscordId.trim()}
                  className="xp-btn xp-btn-primary text-xs px-2.5 py-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add</span>
                </button>
              </div>
              {profilesWithDiscord.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    const p = profilesWithDiscord.find(
                      (pr) => pr.discord_id === e.target.value
                    );
                    if (p?.discord_id) {
                      setNewOperatorDiscordId(p.discord_id);
                      setNewOperatorLabel(p.username ?? "");
                    }
                  }}
                  className="w-full xp-inset px-2 py-1 text-[11px] text-[#a6a89e]"
                >
                  <option value="">Quick-pick registered user...</option>
                  {profilesWithDiscord.map((p) => (
                    <option key={p.id} value={p.discord_id ?? ""}>
                      {p.username || "User"} ({p.discord_id})
                    </option>
                  ))}
                </select>
              )}
            </form>

          <div className="space-y-1 max-h-48 overflow-y-auto">
            {operatorsForLeague.length === 0 ? (
              <div className="text-[11px] text-[#a6a89e] py-1">
                No operators assigned yet.
              </div>
            ) : (
              operatorsForLeague.map((op) => {
                const matched = profiles.find(
                  (p) => p.discord_id === op.discord_id
                );
                return (
                  <div
                    key={op.id}
                    className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-black/30 border border-white/10 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#f0ede0] truncate">
                        {op.label || matched?.username || op.discord_id}
                      </div>
                      <div className="text-[10px] text-[#a6a89e] tabular-nums">
                        {op.discord_id}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRemoveOperator(op)}
                      className="xp-btn px-2 py-0.5 text-[11px] text-[#ff857a]"
                      title="Remove operator"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Creators */}
        <div className="xp-inset p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#7cd438] flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5" />
              <span>Creators ({allowedForLeague.length})</span>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleToggleLeagueAllowlist}
              className={`xp-btn text-[11px] px-2.5 py-1 ${
                activeLeague.require_allowlist ? "xp-btn-primary" : ""
              }`}
              title="Switch between inheriting Rankr's Site-Wide creator policy and restricting to this league's own creator list"
            >
              {activeLeague.require_allowlist ? (
                <>
                  <Lock className="w-3 h-3" />
                  <span>League-Specific Only</span>
                </>
              ) : (
                <>
                  <Unlock className="w-3 h-3" />
                  <span>Inheriting Site-Wide</span>
                </>
              )}
            </button>
          </div>

          <form onSubmit={handleAddLeagueCreator} className="space-y-1.5">
            <div className="flex flex-wrap gap-1.5">
              <input
                type="text"
                value={newAllowedDiscordId}
                onChange={(e) => setNewAllowedDiscordId(e.target.value)}
                placeholder="Discord User ID"
                className="flex-1 min-w-[140px] xp-inset px-2 py-1 text-xs"
              />
              <input
                type="text"
                value={newAllowedLabel}
                onChange={(e) => setNewAllowedLabel(e.target.value)}
                placeholder="Name / Note (optional)"
                className="flex-1 min-w-[120px] xp-inset px-2 py-1 text-xs"
              />
              <button
                type="submit"
                disabled={busy || !newAllowedDiscordId.trim()}
                className="xp-btn xp-btn-primary text-xs px-2.5 py-1"
              >
                <Plus className="w-3 h-3" />
                <span>Approve</span>
              </button>
            </div>
            {profilesWithDiscord.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  const p = profilesWithDiscord.find(
                    (pr) => pr.discord_id === e.target.value
                  );
                  if (p?.discord_id) {
                    setNewAllowedDiscordId(p.discord_id);
                    setNewAllowedLabel(p.username ?? "");
                  }
                }}
                className="w-full xp-inset px-2 py-1 text-[11px] text-[#a6a89e]"
              >
                <option value="">Quick-pick registered user...</option>
                {profilesWithDiscord.map((p) => (
                  <option key={p.id} value={p.discord_id ?? ""}>
                    {p.username || "User"} ({p.discord_id})
                  </option>
                ))}
              </select>
            )}
          </form>

          {!activeLeague.require_allowlist ? (
            <div
              className={`rounded border p-2.5 space-y-2 text-[11px] ${
                globalRequireAllowlist
                  ? "bg-[#2a2210]/70 border-[#c89b3c]/50 text-[#e8e5d8]"
                  : "bg-black/30 border-white/10 text-[#a6a89e]"
              }`}
            >
              <div className="space-y-0.5">
                <div className="font-bold text-[#f0ede0]">
                  {globalRequireAllowlist
                    ? `Inheriting Site-Wide Policy: Invite-Only (${globalAllowedUsers.length} approved)`
                    : "Inheriting Site-Wide Policy: Open to All"}
                </div>
                <p className="text-[#c7c5b8]">
                  {globalRequireAllowlist
                    ? `Only Site Admins, ${activeLeague.name} Operators, and users on Rankr's Site-Wide Allowlist can create content for ${activeLeague.name}. Click "Inheriting Site-Wide" above to lock to a league-specific list.`
                    : `Any signed-in Discord user can create content for ${activeLeague.name} while Rankr's site-wide policy is open. Click "Inheriting Site-Wide" above to require league-specific approval.`}
                </p>
              </div>
              {globalRequireAllowlist && (
                <div className="space-y-1.5 pt-1 border-t border-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowGlobalCreators((v) => !v)}
                      className="xp-btn text-[11px] px-2 py-0.5"
                    >
                      {showGlobalCreators
                        ? "Hide Site-Wide Creators"
                        : `Inspect Site-Wide Creators (${globalAllowedUsers.length})`}
                    </button>
                    <span className="text-[10px] text-[#a6a89e]">
                      Read-only — managed by Site Admin
                    </span>
                  </div>
                  {showGlobalCreators && (
                    <div className="space-y-1.5">
                      {globalAllowedUsers.length > 6 && (
                        <input
                          type="text"
                          value={globalCreatorSearch}
                          onChange={(e) =>
                            setGlobalCreatorSearch(e.target.value)
                          }
                          placeholder="Filter site-wide creators..."
                          className="w-full xp-inset px-2 py-1 text-[11px]"
                        />
                      )}
                      {globalAllowedUsers.length === 0 ? (
                        <div className="text-[11px] text-[#a6a89e]">
                          No site-wide creators approved yet.
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                          {globalAllowedUsers
                            .filter((entry) => {
                              const q = globalCreatorSearch
                                .trim()
                                .toLowerCase();
                              if (!q) return true;
                              const matched = profiles.find(
                                (p) => p.discord_id === entry.discord_id
                              );
                              const label = (
                                entry.label ||
                                matched?.username ||
                                ""
                              ).toLowerCase();
                              return (
                                label.includes(q) ||
                                entry.discord_id.toLowerCase().includes(q)
                              );
                            })
                            .map((entry) => {
                              const matched = profiles.find(
                                (p) => p.discord_id === entry.discord_id
                              );
                              const displayName =
                                entry.label || matched?.username || "Approved";
                              const shortId =
                                entry.discord_id.length > 4
                                  ? `#${entry.discord_id.slice(-4)}`
                                  : entry.discord_id;
                              return (
                                <span
                                  key={entry.discord_id}
                                  title={`Discord ID: ${entry.discord_id}`}
                                  className="px-2 py-0.5 rounded bg-black/40 border border-white/10 text-[11px] text-[#f0ede0] inline-flex items-center gap-1"
                                >
                                  <span className="font-semibold">
                                    {displayName}
                                  </span>
                                  <code className="text-[10px] text-[#a6a89e] font-mono">
                                    {shortId}
                                  </code>
                                </span>
                              );
                            })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="text-[11px] text-[#a6a89e]">
              Only Site Admins, Operators, and the approved creators below can
              create content for {activeLeague.name}.
            </div>
          )}

          <div className="space-y-1 max-h-48 overflow-y-auto">
            {allowedForLeague.length === 0 ? (
              activeLeague.require_allowlist ? (
                <div className="text-[11px] text-[#a6a89e] py-1">
                  No approved creators added yet.
                </div>
              ) : null
            ) : (
              allowedForLeague.map((u) => {
                const matched = profiles.find(
                  (p) => p.discord_id === u.discord_id
                );
                return (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-black/30 border border-white/10 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#f0ede0] truncate">
                        {u.label || matched?.username || u.discord_id}
                      </div>
                      <div className="text-[10px] text-[#a6a89e] tabular-nums">
                        {u.discord_id}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRemoveLeagueCreator(u)}
                      className="xp-btn px-2 py-0.5 text-[11px] text-[#ff857a]"
                      title="Remove approval"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Broadcast */}
      <div className="xp-inset p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase text-[#f0c020] flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5" />
            <span>Broadcast ({castersForLeague.length})</span>
          </h3>
          <span className="text-[10px] text-[#a6a89e]">
            Can create &amp; control independent OBS channels on /broadcast
          </span>
        </div>

        <form onSubmit={handleAddCaster} className="space-y-1.5">
          <div className="flex flex-wrap gap-1.5">
            <input
              type="text"
              value={newCasterDiscordId}
              onChange={(e) => setNewCasterDiscordId(e.target.value)}
              placeholder="Discord User ID"
              className="flex-1 min-w-[140px] xp-inset px-2 py-1 text-xs"
            />
            <input
              type="text"
              value={newCasterLabel}
              onChange={(e) => setNewCasterLabel(e.target.value)}
              placeholder="Label (optional)"
              className="w-36 xp-inset px-2 py-1 text-xs"
            />
            <button
              type="submit"
              disabled={busy || !newCasterDiscordId.trim()}
              className="xp-btn xp-btn-primary text-xs px-2.5 py-1"
            >
              <Plus className="w-3 h-3" />
              <span>Add</span>
            </button>
          </div>
          {profilesWithDiscord.length > 0 && (
            <select
              value=""
              onChange={(e) => {
                const p = profilesWithDiscord.find(
                  (pr) => pr.discord_id === e.target.value
                );
                if (p?.discord_id) {
                  setNewCasterDiscordId(p.discord_id);
                  setNewCasterLabel(p.username ?? "");
                }
              }}
              className="w-full xp-inset px-2 py-1 text-[11px] text-[#a6a89e]"
            >
              <option value="">Quick-pick registered user...</option>
              {profilesWithDiscord.map((p) => (
                <option key={p.id} value={p.discord_id ?? ""}>
                  {p.username || "User"} ({p.discord_id})
                </option>
              ))}
            </select>
          )}
        </form>

        <div className="space-y-1 max-h-40 overflow-y-auto">
          {castersForLeague.length === 0 ? (
            <div className="text-[11px] text-[#a6a89e] py-1">
              No broadcast users assigned yet (Admins &amp; Operators always have access).
            </div>
          ) : (
            castersForLeague.map((c) => {
              const matched = profiles.find((p) => p.discord_id === c.discord_id);
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-black/30 border border-white/10 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[#f0ede0] truncate">
                      {c.label || matched?.username || c.discord_id}
                    </div>
                    <div className="text-[10px] text-[#a6a89e] tabular-nums">
                      {c.discord_id}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRemoveCaster(c)}
                    className="xp-btn px-2 py-0.5 text-[11px] text-[#ff857a]"
                    title="Remove broadcast user"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Temporary Broadcast Links (24h — No Discord Sign-In) */}
      <div className="xp-inset p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase text-[#f0c020] flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5" />
            <span>Temporary Broadcast Links ({guestPasses.length})</span>
          </h3>
          <span className="text-[10px] text-[#a6a89e]">
            24-hour reusable links — full shared channel &amp; personal channel access without Discord sign-in
          </span>
        </div>

        <form onSubmit={handleGenerateGuestPass} className="flex flex-wrap items-center gap-1.5">
          <input
            type="text"
            value={newPassLabel}
            onChange={(e) => setNewPassLabel(e.target.value)}
            placeholder="Label (e.g. Week 6 Guest Caster)"
            className="flex-1 min-w-[160px] xp-inset px-2 py-1 text-xs"
          />
          {isSiteAdmin && (
            <label className="inline-flex items-center gap-1 text-[11px] text-[#c7c5b8] px-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={newPassAllLeagues}
                onChange={(e) => setNewPassAllLeagues(e.target.checked)}
                className="accent-[#f0c020]"
              />
              <span>All Leagues</span>
            </label>
          )}
          <button
            type="submit"
            disabled={busy || creatingPass}
            className="xp-btn xp-btn-gold text-xs px-2.5 py-1 font-bold"
          >
            <Plus className="w-3 h-3" />
            <span>{creatingPass ? "Generating..." : "Generate 24h Link"}</span>
          </button>
        </form>

        {generatedPassUrl && (
          <div className="rounded border border-[#f0c020]/60 bg-[#2a2210]/80 p-2.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#f0c020]">
                Link Ready to Share Privately
              </span>
              <button
                type="button"
                onClick={() => void handleCopyGeneratedPass()}
                className="xp-btn xp-btn-primary text-[11px] px-2 py-0.5"
              >
                {copiedPassUrl ? (
                  <>
                    <Check className="w-3 h-3" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>
            </div>
            <input
              type="text"
              readOnly
              value={generatedPassUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full xp-inset px-2 py-1 text-[11px] font-mono text-[#f5f2e6]"
            />
            <div className="text-[10px] text-[#c7c5b8]">
              Reusable for 24 hours. Opening the link sets a secure session cookie and redirects to /broadcast with no token in the URL bar.
            </div>
          </div>
        )}

        <div className="space-y-1 max-h-44 overflow-y-auto">
          {loadingPasses ? (
            <div className="text-[11px] text-[#a6a89e] py-1">
              Loading active broadcast links...
            </div>
          ) : guestPasses.length === 0 ? (
            <div className="text-[11px] text-[#a6a89e] py-1">
              No active temporary broadcast links for {activeLeague.name}.
            </div>
          ) : (
            guestPasses.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-black/30 border border-white/10 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-[#f0ede0] truncate">
                      {p.label}
                    </span>
                    <span className="px-1 py-0.2 rounded bg-white/10 text-[9px] font-bold uppercase text-[#c7c5b8] shrink-0">
                      {p.league_id ? activeLeague.short_name || "League" : "All Leagues"}
                    </span>
                  </div>
                  <div className="text-[10px] text-[#a6a89e] tabular-nums">
                    Expires <LocalTimestamp iso={p.expires_at} /> •{" "}
                    {p.last_used_at ? (
                      <>
                        Last used <LocalTimestamp iso={p.last_used_at} />
                      </>
                    ) : (
                      "Unused"
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {p.access_path && (
                    <button
                      type="button"
                      onClick={() => void handleCopyPassRow(p)}
                      className="xp-btn xp-btn-primary px-2 py-0.5 text-[11px]"
                      title="Copy temporary broadcast link"
                    >
                      {copiedPassId === p.id ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRevokeGuestPass(p)}
                    className="xp-btn px-2 py-0.5 text-[11px] text-[#ff857a]"
                    title="Revoke broadcast link immediately"
                  >
                    Revoke
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
