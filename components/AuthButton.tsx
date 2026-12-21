"use client";

import { useState } from "react";
import { Lock, LogOut, MessageSquare, X } from "lucide-react";
import { UserAvatar } from "@/components/UserAvatar";

interface AuthButtonProps {
  user: {
    id: string;
    username: string;
    avatarUrl: string | null;
    backupAvatarUrl?: string | null;
  } | null;
  requireAllowlist?: boolean;
}

export function AuthButton({ user, requireAllowlist = false }: AuthButtonProps) {
  const [loading, setLoading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function startDiscordOAuth() {
    setLoading(true);
    const next = window.location.pathname + window.location.search;
    window.location.href = `/api/auth/discord?next=${encodeURIComponent(next)}`;
  }

  function handleSignInClick() {
    if (requireAllowlist) {
      setConfirmOpen(true);
      return;
    }
    void startDiscordOAuth();
  }

  async function handleSignOut() {
    setLoading(true);
    await fetch("/api/auth/signout", { method: "POST" }).catch(() => {});
    window.location.reload();
  }

  if (!user) {
    return (
      <>
        <button
          type="button"
          onClick={handleSignInClick}
          disabled={loading}
          className="xp-btn xp-btn-discord text-xs shrink-0"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span className="sm:hidden">{loading ? "..." : "Sign in"}</span>
          <span className="hidden sm:inline">
            {loading ? "Connecting..." : "Sign in with Discord"}
          </span>
        </button>

        {confirmOpen && (
          <div
            role="presentation"
            className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
            onClick={() => !loading && setConfirmOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Authorized Creators Only"
              className="w-full max-w-sm xp-window overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="xp-titlebar px-3 py-2 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Lock className="w-3.5 h-3.5 text-[#f0c020]" />
                  <span>Authorized Creators Only</span>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setConfirmOpen(false)}
                  className="text-white/80 hover:text-white"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 space-y-4 bg-[#1a1c23] text-xs text-[#d6d3c4]">
                <p className="leading-relaxed">
                  Publishing content is currently for{" "}
                  <strong className="text-[#f0c020]">
                    authorized creators only
                  </strong>
                  . You can still browse all published content and statistics
                  without signing in.
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => setConfirmOpen(false)}
                    className="xp-btn text-xs"
                  >
                    Nevermind
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void startDiscordOAuth()}
                    className="xp-btn xp-btn-discord text-xs"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>{loading ? "Connecting..." : "Proceed"}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="flex items-center gap-2 shrink-0">
      <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-black/25 border border-white/25 text-white text-xs font-bold">
        <UserAvatar
          src={user.avatarUrl}
          backupSrc={user.backupAvatarUrl}
          alt={user.username}
          sizeClass="w-5 h-5"
          roundedClass="rounded-sm"
          borderClass="border border-white/60"
          iconClass="w-3 h-3"
          width={20}
          height={20}
        />
        <span className="max-w-[76px] lg:max-w-[96px] truncate hidden sm:inline">
          {user.username}
        </span>
      </div>
      <button
        type="button"
        onClick={handleSignOut}
        disabled={loading}
        className="xp-btn text-xs px-2 py-1"
        title="Sign out"
      >
        <LogOut className="w-3.5 h-3.5" />
        <span className="hidden lg:inline">Sign Out</span>
      </button>
    </div>
  );
}
