"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Edit3, Lock } from "lucide-react";
import { ChampionHelmetIcon } from "@/components/ChampionHelmetIcon";
import { DeleteChampionPoolButton } from "@/components/DeleteChampionPoolButton";
import { readLocalPool } from "@/utils/cryptoPool";

/**
 * Champion pools live only in this browser. `legacyUpdatedAt` is a leftover
 * server row (migrated into the browser the next time the editor opens).
 */
export function ChampionPoolHistoryCard({
  userId,
  legacyUpdatedAt,
}: {
  userId: string;
  legacyUpdatedAt: string | null;
}) {
  const [ready, setReady] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    const local = readLocalPool(userId);
    setUpdatedAt(local?.updated_at ?? legacyUpdatedAt);
    setReady(true);
  }, [userId, legacyUpdatedAt]);

  const hasPool = ready && Boolean(updatedAt);

  return (
    <div className="mb-3 p-3 rounded-lg bg-[#221d12] border border-[#c89b3c]/70 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <ChampionHelmetIcon className="w-5 h-5 text-[#f0c020] shrink-0" />
        <div>
          <p className="text-xs font-black text-[#f0ede0] flex items-center gap-1.5">
            Champion Pool
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/35 border border-[#c89b3c]/40 text-[10px] font-bold text-[#f0c020]">
              <Lock className="w-2.5 h-2.5" /> Private
            </span>
          </p>
          <p className="text-[11px] text-[#c7c5b8]">
            {ready && !hasPool
              ? "Not created yet — build your personal per-role champion tier list."
              : "Stored only in this browser."}
          </p>
        </div>
      </div>
      <div className="flex items-center justify-end gap-2.5 ml-auto">
        {hasPool && updatedAt && (
          <span className="text-[11px] text-[#a6a89e] whitespace-nowrap">
            Last updated{" "}
            {new Date(updatedAt).toLocaleDateString("en-US", {
              timeZone: "America/New_York",
            })}
          </span>
        )}
        {hasPool ? (
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/create?type=champion_pool"
              className="xp-btn text-xs w-[88px] justify-center"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit</span>
            </Link>
            <DeleteChampionPoolButton
              userId={userId}
              onDeleted={() => setUpdatedAt(null)}
            />
          </div>
        ) : (
          <Link
            href="/create?type=champion_pool"
            className="xp-btn xp-btn-primary text-xs px-3 py-1.5"
          >
            Create Champion Pool
          </Link>
        )}
      </div>
    </div>
  );
}
