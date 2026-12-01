"use client";

import React from "react";
import { AlertTriangle } from "lucide-react";
import type { OffroleStatus } from "@/utils/riotStatsAggregation";

interface OffroleBadgeProps {
  status?: OffroleStatus | null;
  compact?: boolean;
  large?: boolean;
}

export function OffroleBadge({
  status,
  compact = false,
  large = false,
}: OffroleBadgeProps) {
  if (!status) return null;

  const isRed = status.severity === "red";
  const colorClasses = isRed
    ? "bg-[#351414] border-[#ff6b6b]/70 text-[#ff857a]"
    : "bg-[#2e2410] border-[#f0c020]/65 text-[#f0c020]";

  const sizeClasses = large
    ? "gap-1.5 px-3 py-1 text-[15px]"
    : compact
    ? "gap-1 px-1.5 py-0.5 text-[9px]"
    : "gap-1 px-2 py-0.5 text-[10px]";

  const iconClasses = large
    ? "w-4 h-4 shrink-0"
    : compact
    ? "w-2.5 h-2.5 shrink-0"
    : "w-3 h-3 shrink-0";

  return (
    <span
      tabIndex={0}
      title={status.tooltip}
      className={`group relative inline-flex items-center rounded border font-extrabold uppercase tracking-wider cursor-help select-none shrink-0 ${colorClasses} ${sizeClasses}`}
    >
      <AlertTriangle className={iconClasses} />
      <span>Offrole?</span>
      <span className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150 absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-60 px-2.5 py-1.5 rounded bg-[#121615] border border-[#c89b3c]/70 text-[11px] font-normal normal-case tracking-normal text-[#f0ede0] shadow-xl z-40 text-left leading-snug">
        {status.tooltip}
      </span>
    </span>
  );
}
