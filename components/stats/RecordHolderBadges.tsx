"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Award, Trophy } from "lucide-react";
import { matchStatsHref, statsHref } from "@/utils/statsLinks";
import type { RecordHolderBadge } from "@/utils/seasonRecords";

interface RecordHolderBadgesProps {
  badges: RecordHolderBadge[];
  seasonSlug?: string | null;
  basePath?: string;
  divisionAccentColor?: string | null;
}

export function RecordHolderBadges({
  badges,
  seasonSlug,
  basePath = "/stats",
  divisionAccentColor,
}: RecordHolderBadgesProps) {
  const [expanded, setExpanded] = useState(false);

  if (!badges || badges.length === 0) return null;

  const visible = expanded ? badges : badges.slice(0, 3);
  const hiddenCount = badges.length - visible.length;

  return (
    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
      {visible.map((b) => {
        const isTopScope = b.scope === "league" || b.scope === "season";
        const href = b.seriesKey
          ? matchStatsHref(b.seriesKey, basePath, seasonSlug)
          : `${statsHref(basePath, seasonSlug, {
              division: b.divisionSlug ?? undefined,
              tab: "division",
            })}#hall-of-fame`;

        return (
          <Link
            key={`${b.scope}-${b.recordId}-${b.label}`}
            href={href}
            prefetch={false}
            title={b.tooltip}
            style={
              !isTopScope && divisionAccentColor
                ? {
                    borderColor: `${divisionAccentColor}66`,
                    color: divisionAccentColor,
                  }
                : undefined
            }
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xs border text-[10px] font-bold transition hover:brightness-115 ${
              isTopScope
                ? "border-[#c89b3c]/60 bg-[#2a2210]/85 text-[#f0c020]"
                : "border-white/20 bg-black/35 text-[#e8e6dc]"
            }`}
          >
            {isTopScope ? (
              <Trophy className="w-2.5 h-2.5 shrink-0" />
            ) : (
              <Award className="w-2.5 h-2.5 shrink-0" />
            )}
            <span>{b.label}</span>
          </Link>
        );
      })}
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="px-1.5 py-0.5 rounded-xs border border-white/15 bg-black/30 text-[10px] font-bold text-[#a6a89e] hover:text-white transition cursor-pointer"
        >
          +{hiddenCount} more
        </button>
      )}
    </div>
  );
}
