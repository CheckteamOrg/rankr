"use client";

import React from "react";
import Link from "next/link";
import { UserAvatar } from "@/components/UserAvatar";
import {
  Check,
  FileText,
  Plus,
  Power,
  Save,
  Shield,
  ShieldAlert,
  UserCheck,
  X,
} from "lucide-react";
import type { AdminRankingItem } from "@/utils/adminRankingActions";
import type {
  AllowedDiscordUser,
  AppSettings,
  League,
  LeagueAllowedUser,
  LeagueOperator,
  Profile,
  Season,
} from "@/types/database";

interface AdminSiteAdminTabProps {
  busy: boolean;
  currentUserId: string;
  appSettings: AppSettings;
  setAppSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  leagues: League[];
  seasons: Season[];
  leagueOperators: LeagueOperator[];
  leagueAllowedUsers: LeagueAllowedUser[];
  profiles: Profile[];
  publishedBallots: AdminRankingItem[];
  allowedUsers: AllowedDiscordUser[];
  allowedIdSet: Set<string>;
  newAllowedDiscordId: string;
  setNewAllowedDiscordId: (v: string) => void;
  newAllowedLabel: string;
  setNewAllowedLabel: (v: string) => void;
  showAllowlist: boolean;
  setShowAllowlist: React.Dispatch<React.SetStateAction<boolean>>;
  allowlistSearch: string;
  setAllowlistSearch: (v: string) => void;
  userSearch: string;
  setUserSearch: (v: string) => void;
  onToggleKillSwitch: () => void;
  onSaveMaintenanceMessage: () => void;
  onToggleAllowlistMode: () => void;
  onAddAllowedUser: (discordId: string, label?: string) => void;
  onRemoveAllowedUser: (discordId: string) => void;
  onOpenMoveEditionModal?: (ballot: AdminRankingItem) => void;
  onDeleteBallot?: (ballot: AdminRankingItem) => void;
  onToggleBanUser?: (profile: Profile) => void;
  onNavigateToAccess?: () => void;
}

export function AdminSiteAdminTab({
  busy,
  currentUserId,
  appSettings,
  setAppSettings,
  leagues,
  leagueOperators,
  leagueAllowedUsers,
  profiles,
  publishedBallots,
  allowedUsers,
  allowedIdSet,
  newAllowedDiscordId,
  setNewAllowedDiscordId,
  newAllowedLabel,
  setNewAllowedLabel,
  showAllowlist,
  setShowAllowlist,
  allowlistSearch,
  setAllowlistSearch,
  userSearch,
  setUserSearch,
  onToggleKillSwitch,
  onSaveMaintenanceMessage,
  onToggleAllowlistMode,
  onAddAllowedUser,
  onRemoveAllowedUser,
}: AdminSiteAdminTabProps) {
  const profilesWithDiscord = profiles.filter((p) => Boolean(p.discord_id));

  return (
    <div className="space-y-4">
      {/* 1. Approve Site-Wide Creators */}
      <div className="xp-panel p-3 space-y-2.5 border border-white/10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="font-bold text-xs uppercase text-[#f0c020]">
            Approve Site-Wide Creators ({Math.min(profiles.length, 4)} of{" "}
            {profiles.length})
          </h2>
          <input
            type="text"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Search user or Discord ID..."
            className="xp-inset px-2 py-1 text-xs w-full sm:w-56"
          />
        </div>
        <div className="space-y-1.5">
          {profiles
            .filter((p) => {
              const q = userSearch.trim().toLowerCase();
              if (!q) return true;
              return (
                p.username.toLowerCase().includes(q) ||
                (p.discord_id ?? "").toLowerCase().includes(q)
              );
            })
            .slice(0, 4)
            .map((p) => (
              <div
                key={p.id}
                className="xp-inset p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <UserAvatar
                    src={p.avatar_url}
                    backupSrc={p.backup_avatar_url}
                    alt={p.username}
                    sizeClass="w-6 h-6"
                    roundedClass="rounded-xs"
                    borderClass=""
                    iconClass="w-3.5 h-3.5"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-bold text-[#f0ede0] truncate">
                        {p.username}
                      </span>
                      {p.is_admin && (
                        <span className="px-1 py-0.5 text-[9px] font-bold uppercase bg-[#2d5a3f] text-[#7cd438] rounded-xs shrink-0">
                          Admin
                        </span>
                      )}
                      {p.is_banned && (
                        <span className="px-1 py-0.5 text-[9px] font-bold uppercase bg-[#451717] text-[#ff857a] rounded-xs shrink-0">
                          Banned
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-[#a6a89e] font-mono truncate">
                      Discord ID: {p.discord_id ?? "N/A"}
                    </div>
                  </div>
                </div>
                {p.id !== currentUserId && !p.is_admin && p.discord_id && (
                  <div className="flex items-center justify-end shrink-0">
                    {allowedIdSet.has(p.discord_id) ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onRemoveAllowedUser(p.discord_id!)}
                        className="xp-btn text-[11px] px-2.5 py-1"
                        title="Remove from Site-Wide Creators"
                      >
                        <X className="w-3 h-3" />
                        <span>Revoke</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          onAddAllowedUser(p.discord_id!, p.username)
                        }
                        className="xp-btn xp-btn-primary text-[11px] px-2.5 py-1"
                        title="Approve as Site-Wide Creator"
                      >
                        <Check className="w-3 h-3" />
                        <span>Approve</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
        </div>
        <Link
          href="/admin/users"
          prefetch={false}
          className="xp-btn text-xs w-full justify-center"
        >
          <span>View All Users Log ({profiles.length}) &rarr;</span>
        </Link>
      </div>

      {/* 2. Site-Wide Creators */}
      <div className="xp-panel p-3 space-y-3 border border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <UserCheck
              className={`w-5 h-5 ${
                appSettings.require_allowlist
                  ? "text-[#7cd438]"
                  : "text-[#a6a89e]"
              }`}
            />
            <div>
              <h2 className="font-bold text-xs uppercase text-[#f0c020]">
                Site-Wide Creators
              </h2>
              <p className="text-[11px] text-[#a6a89e]">
                Applies to untagged general blogs and any league set to{" "}
                <strong className="text-[#f0ede0]">Inherit Site-Wide</strong>.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onToggleAllowlistMode}
            className={`xp-btn text-xs ${
              appSettings.require_allowlist ? "xp-btn-primary" : ""
            }`}
          >
            <span>
              {appSettings.require_allowlist
                ? "Invite-Only (Click to Open)"
                : "Open (Click to Restrict)"}
            </span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onAddAllowedUser(newAllowedDiscordId, newAllowedLabel);
          }}
          className="space-y-1.5 pt-2 border-t border-white/10"
        >
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={newAllowedDiscordId}
              onChange={(e) => setNewAllowedDiscordId(e.target.value)}
              placeholder="Discord User ID (e.g. 123456789012345678)"
              className="flex-1 min-w-[200px] xp-inset px-2.5 py-1.5 text-xs font-mono"
            />
            <input
              type="text"
              value={newAllowedLabel}
              onChange={(e) => setNewAllowedLabel(e.target.value)}
              placeholder="Label / Name (optional)"
              className="w-full sm:w-48 xp-inset px-2.5 py-1.5 text-xs"
            />
            <button
              type="submit"
              disabled={busy || !newAllowedDiscordId.trim()}
              className="xp-btn xp-btn-primary text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Discord ID</span>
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

        {allowedUsers.length > 0 && (
          <div className="pt-1 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowAllowlist((prev) => !prev)}
                className="xp-btn text-xs"
              >
                <span>
                  {showAllowlist
                    ? `Hide Allowlisted IDs (${allowedUsers.length})`
                    : `Show Allowlisted IDs (${allowedUsers.length})`}
                </span>
              </button>
              <Link
                href="/admin/users"
                prefetch={false}
                className="xp-btn text-xs"
              >
                <span>Manage on Users Log &rarr;</span>
              </Link>
            </div>

            {showAllowlist && (
              <div className="xp-inset p-2 space-y-2">
                <input
                  type="text"
                  value={allowlistSearch}
                  onChange={(e) => setAllowlistSearch(e.target.value)}
                  placeholder="Filter allowlist by name or Discord ID..."
                  className="w-full xp-inset px-2.5 py-1 text-xs"
                />
                <div className="flex flex-wrap gap-1.5 max-h-[180px] overflow-y-auto pr-1">
                  {allowedUsers
                    .filter((entry) => {
                      const q = allowlistSearch.trim().toLowerCase();
                      if (!q) return true;
                      const matchedProfile = profiles.find(
                        (p) => p.discord_id === entry.discord_id
                      );
                      const displayName = (
                        entry.label ||
                        matchedProfile?.username ||
                        ""
                      ).toLowerCase();
                      return (
                        displayName.includes(q) ||
                        entry.discord_id.toLowerCase().includes(q)
                      );
                    })
                    .map((entry) => {
                      const matchedProfile = profiles.find(
                        (p) => p.discord_id === entry.discord_id
                      );
                      const displayName =
                        entry.label || matchedProfile?.username || "Approved";
                      const shortId =
                        entry.discord_id.length > 4
                          ? `#${entry.discord_id.slice(-4)}`
                          : entry.discord_id;
                      return (
                        <div
                          key={entry.discord_id}
                          title={`Discord ID: ${entry.discord_id}`}
                          className="xp-panel px-2 py-1 text-[11px] flex items-center gap-1.5"
                        >
                          <span className="font-bold text-[#f0ede0]">
                            {displayName}
                          </span>
                          <code className="text-[10px] text-[#a6a89e] font-mono">
                            {shortId}
                          </code>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              onRemoveAllowedUser(entry.discord_id)
                            }
                            className="text-[#ff857a] hover:text-white ml-0.5"
                            title={`Remove ${entry.discord_id} from allowlist`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. League-Specific Access */}
      <div className="xp-panel p-3 space-y-2.5 border border-white/10">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#f0c020]" />
          <h2 className="font-bold text-xs uppercase text-[#f0c020]">
            League-Specific Access ({leagues.length})
          </h2>
        </div>
        {leagues.length === 0 ? (
          <div className="xp-inset p-2.5 text-xs text-[#a6a89e]">
            No leagues configured yet.
          </div>
        ) : (
          <div className="space-y-1.5">
            {leagues.map((l) => {
              const opCount = leagueOperators.filter(
                (o) => o.league_id === l.id
              ).length;
              const leagueCreatorCount = leagueAllowedUsers.filter(
                (u) => u.league_id === l.id
              ).length;
              const badgeLabel = l.require_allowlist
                ? `League-Specific Creators (${leagueCreatorCount})`
                : appSettings.require_allowlist
                ? `Inheriting Site-Wide Creators (${allowedUsers.length})`
                : "Inheriting Site-Wide (Open)";
              const badgeCls = l.require_allowlist
                ? "bg-[#173b24] text-[#7cd438] border-[#3a804d]"
                : appSettings.require_allowlist
                ? "bg-[#2a2210] text-[#f0c020] border-[#c89b3c]/60"
                : "bg-white/5 text-[#c7c5b8] border-white/15";
              return (
                <div
                  key={l.id}
                  className="xp-inset px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-[#f0ede0] truncate">
                      {l.name}
                    </span>
                    <span className="text-[11px] text-[#a6a89e]">
                      {opCount} {opCount === 1 ? "operator" : "operators"}
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] font-bold ${badgeCls}`}
                  >
                    {badgeLabel}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Published Content (collapsed link card) */}
      <div className="xp-panel p-3 flex flex-wrap items-center justify-between gap-2.5 border border-white/10">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-[#f0c020]" />
          <h2 className="font-bold text-xs uppercase text-[#f0c020]">
            Published Content ({publishedBallots.length})
          </h2>
        </div>
        <Link
          href="/admin/published-content"
          prefetch={false}
          className="xp-btn text-xs"
        >
          <span>View Published Content Log &rarr;</span>
        </Link>
      </div>

      {/* 5. Global Kill Switch */}
      <div className="xp-panel p-3 space-y-3 border border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert
              className={`w-5 h-5 ${
                appSettings.maintenance_mode
                  ? "text-[#ff857a]"
                  : "text-[#7cd438]"
              }`}
            />
            <div>
              <h2 className="font-bold text-xs uppercase text-[#f0c020]">
                Global Kill Switch
              </h2>
              <p className="text-[11px] text-[#a6a89e]">
                Temporarily take Rankr offline for all non-admin users while you
                adjust safety measures.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onToggleKillSwitch}
            className={`xp-btn text-xs ${
              appSettings.maintenance_mode ? "xp-btn-primary" : "xp-btn-danger"
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>
              {appSettings.maintenance_mode
                ? "Disable Kill Switch (Go Online)"
                : "Enable Kill Switch (Go Offline)"}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
          <input
            type="text"
            value={appSettings.maintenance_message}
            onChange={(e) =>
              setAppSettings((prev) => ({
                ...prev,
                maintenance_message: e.target.value,
              }))
            }
            placeholder="Maintenance message shown to users..."
            className="flex-1 min-w-[220px] xp-inset px-2.5 py-1.5 text-xs"
          />
          <button
            type="button"
            disabled={busy}
            onClick={onSaveMaintenanceMessage}
            className="xp-btn text-xs"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Message</span>
          </button>
        </div>
      </div>
    </div>
  );
}
