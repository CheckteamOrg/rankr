"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ArchiveRestore, Check, Link2, ShieldAlert, X } from "lucide-react";
import { RetroConfirmModal } from "@/components/RetroConfirmModal";

export function PrivateDraftBanner() {
  return (
    <div className="mb-4 px-4 py-3.5 rounded-md border-2 border-[#f0c020]/70 bg-[#2a2210] text-[#f0c020] text-sm sm:text-base font-extrabold uppercase tracking-wider flex items-center justify-center gap-2.5 text-center shadow-sm">
      <ShieldAlert className="w-5 h-5 shrink-0" />
      <span>PRIVATE DRAFT — Do Not Distribute</span>
    </div>
  );
}

interface DraftReviewLinkButtonProps {
  kind: "ranking" | "blog";
  id: string;
  initialHasToken?: boolean;
  compact?: boolean;
  label?: string;
}

export function DraftReviewLinkButton({
  kind,
  id,
  initialHasToken = false,
  compact = false,
  label = "Review Link",
}: DraftReviewLinkButtonProps) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hasToken, setHasToken] = useState(initialHasToken);
  const [revoking, setRevoking] = useState(false);

  async function handleCopyReviewLink() {
    setBusy(true);
    try {
      const res = await fetch("/api/publish", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ensure_preview_token", kind, id }),
      });
      const json = (await res.json().catch(() => null)) as {
        previewPath?: string;
        error?: string;
      } | null;
      if (!res.ok || !json?.previewPath) {
        return;
      }
      setHasToken(true);
      const url = `${window.location.origin}${json.previewPath}`;
      await navigator.clipboard.writeText(url).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke() {
    setRevoking(true);
    try {
      const res = await fetch("/api/publish", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke_preview_token", kind, id }),
      });
      if (res.ok) {
        setHasToken(false);
        setCopied(false);
      }
    } finally {
      setRevoking(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        disabled={busy || revoking}
        onClick={handleCopyReviewLink}
        title="Copy a private draft review link for moderators before publishing"
        className={`xp-btn ${compact ? "text-[11px] py-1 px-2" : "text-xs"}`}
      >
        {copied ? (
          <Check className="w-3.5 h-3.5 text-[#7ee288]" />
        ) : (
          <Link2 className="w-3.5 h-3.5 text-[#f0c020]" />
        )}
        <span>{copied ? "Copied!" : busy ? "..." : label}</span>
      </button>
      {hasToken && (
        <button
          type="button"
          disabled={revoking || busy}
          onClick={handleRevoke}
          title="Revoke private draft review link"
          aria-label="Revoke private draft review link"
          className={`xp-btn text-[#ff857a] ${
            compact ? "text-[11px] py-1 px-1.5" : "text-xs px-2"
          }`}
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </span>
  );
}

interface UnpublishButtonProps {
  kind: "ranking" | "blog";
  id: string;
  redirectToEdit?: boolean;
  compact?: boolean;
  iconOnlyOnMobile?: boolean;
  className?: string;
}

export function UnpublishButton({
  kind,
  id,
  redirectToEdit = false,
  compact = false,
  iconOnlyOnMobile = false,
  className = "",
}: UnpublishButtonProps) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/publish", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unpublish", kind, id }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        editPath?: string;
        error?: string;
      } | null;
      if (!res.ok) {
        setError(json?.error ?? "Failed to unpublish.");
        setLoading(false);
        return;
      }
      setConfirmOpen(false);
      if (redirectToEdit && json?.editPath) {
        router.push(json.editPath);
      }
      router.refresh();
    } catch {
      setError("Network error while unpublishing.");
      setLoading(false);
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={loading}
        onClick={() => {
          setError(null);
          setConfirmOpen(true);
        }}
        title="Move back to Draft so you can edit and republish without deleting"
        aria-label="Unpublish"
        className={`xp-btn ${compact ? "text-[11px] py-1 px-2" : "text-xs"}${
          className ? ` ${className}` : ""
        }`}
      >
        <ArchiveRestore className="w-3.5 h-3.5 text-[#f0c020]" />
        <span className={iconOnlyOnMobile ? "hidden sm:inline" : undefined}>
          Unpublish
        </span>
      </button>
      <RetroConfirmModal
        open={confirmOpen}
        title="Unpublish to Draft?"
        message="This will move your content back to Draft and hide it from Browse and Consensus until you republish it. None of your entries or edits will be lost."
        confirmLabel={loading ? "Unpublishing..." : "Unpublish to Draft"}
        loading={loading}
        error={error}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
