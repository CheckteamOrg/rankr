"use client";

import React, { useState } from "react";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import { runbackHref, statsHref } from "@/utils/statsLinks";
import type { RunbackPreviewState } from "@/utils/runbackPreviewServer";

export function RunbackPreviewBanner({
  preview,
}: {
  preview: RunbackPreviewState;
}) {
  const [exiting, setExiting] = useState(false);

  async function handleExit() {
    setExiting(true);
    try {
      await fetch("/api/admin/runback-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear" }),
      });
    } finally {
      window.location.reload();
    }
  }

  const label = preview.seasonName || preview.seasonSlug;

  return (
    <div className="bg-[#1b2a1f] border-b border-[#c89b3c] text-[#f0ede0] text-xs px-4 py-1.5 flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <RankrLogoIcon className="w-4 h-3.5 text-[#f0c020] shrink-0" />
        <span className="font-bold text-[#f0c020] uppercase tracking-wide">
          Runback Live Preview:
        </span>
        <span>
          Previewing live banners &amp; links for{" "}
          <strong className="text-white">{label}</strong>
        </span>
        <span className="text-[#a6a89e] hidden sm:inline">
          (visible only to you)
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Link
          href={`/?season=${encodeURIComponent(preview.seasonSlug)}`}
          prefetch={false}
          className="xp-btn text-[11px] px-2 py-0.5"
        >
          Home
        </Link>
        <Link
          href={statsHref("/stats", preview.seasonSlug)}
          prefetch={false}
          className="xp-btn text-[11px] px-2 py-0.5"
        >
          Stats
        </Link>
        <Link
          href={runbackHref(preview.seasonSlug)}
          prefetch={false}
          className="xp-btn text-[11px] px-2 py-0.5"
        >
          Runback Hub
        </Link>
        <button
          type="button"
          disabled={exiting}
          onClick={() => void handleExit()}
          className="xp-btn xp-btn-primary text-[11px] px-2.5 py-0.5 inline-flex items-center gap-1"
        >
          <LogOut className="w-3 h-3" />
          <span>{exiting ? "Exiting..." : "Exit Preview"}</span>
        </button>
      </div>
    </div>
  );
}
