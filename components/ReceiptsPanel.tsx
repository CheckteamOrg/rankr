"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronRight,
  Download,
  Flame,
  Sparkles,
  Trophy,
} from "lucide-react";
import { exportElementToPng } from "@/utils/exportImage";
import { ScaledGraphicFrame } from "@/components/ScaledGraphicFrame";
import { getThemeGradients } from "@/utils/themes";
import type { DivisionTheme } from "@/types/database";
import type {
  BallotReceiptGrade,
  EditionReceiptsResult,
  ReceiptAwardKey,
} from "@/utils/receiptsEngine";

interface ReceiptsPanelProps {
  receipts: EditionReceiptsResult;
  leagueName: string;
  leagueLogoUrl: string | null;
  seasonName: string;
  seasonSlug: string;
  divisionName: string;
  divisionSlug: string;
  divisionLogoUrl: string | null;
  divisionTheme: DivisionTheme;
  editionName: string;
  editionSlug: string;
}

const AWARD_LABELS: Record<ReceiptAwardKey, string> = {
  closest_ballot: "Closest Ballot",
  sharpest_oracle: "Sharpest Oracle",
  biggest_believer: "Biggest Believer",
};

function VoterAvatar({
  username,
  avatarUrl,
  size = 20,
}: {
  username: string;
  avatarUrl: string | null;
  size?: number;
}) {
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={username}
        width={size}
        height={size}
        crossOrigin="anonymous"
        style={{ width: size, height: size }}
        className="rounded-full object-cover shrink-0"
      />
    );
  }
  return (
    <span
      style={{ width: size, height: size }}
      className="rounded-full bg-[#5865f2] text-[10px] font-bold inline-flex items-center justify-center text-white shrink-0"
    >
      {username.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function ReceiptsPanel({
  receipts,
  leagueName,
  leagueLogoUrl,
  seasonName,
  seasonSlug,
  divisionName,
  divisionSlug,
  divisionLogoUrl,
  divisionTheme,
  editionName,
  editionSlug,
}: ReceiptsPanelProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [showExportCard, setShowExportCard] = useState(false);
  const exportCardRef = useRef<HTMLDivElement>(null);

  const themeGradients = getThemeGradients(divisionTheme);
  const { closestBallot, sharpestOracle, biggestBeliever } = receipts.callouts;

  async function handleExportPng() {
    setShowExportCard(true);
    setExporting(true);
    try {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
      if (!exportCardRef.current) return;
      const exportHeight = Math.ceil(exportCardRef.current.offsetHeight);
      const dataUrl = await exportElementToPng(exportCardRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        width: 860,
        height: exportHeight,
        style: { margin: "0" },
      });
      const link = document.createElement("a");
      const safeName = `${seasonSlug || "rankr"}-${divisionSlug || "div"}-${
        editionSlug || "ed"
      }-receipts`
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-");
      link.download = `${safeName}.png`;
      link.href = dataUrl;
      link.click();
    } finally {
      setExporting(false);
      setShowExportCard(false);
    }
  }

  const renderCalloutCard = (
    title: string,
    accentClass: string,
    borderClass: string,
    icon: React.ReactNode,
    holders: {
      rankingId: string;
      username: string;
      avatarUrl: string | null;
      valueLabel: string;
      detailLabel: string;
      teamLogoUrl?: string | null;
    }[]
  ) => {
    const primary = holders[0];
    if (!primary) return null;
    const extraCount = holders.length - 1;
    return (
      <div
        className={`rounded-xl border ${borderClass} bg-[#121816]/90 p-3.5 flex flex-col justify-between gap-2`}
      >
        <div
          className={`text-[10px] font-extrabold uppercase tracking-wider flex items-center justify-between gap-2 ${accentClass}`}
        >
          <span className="inline-flex items-center gap-1.5">
            {icon}
            <span>{title}</span>
          </span>
          {extraCount > 0 && (
            <span
              title={holders.map((h) => h.username).join(", ")}
              className="text-[10px] font-bold text-[#a6a89e]"
            >
              +{extraCount} tied
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 min-w-0">
          <Link
            href={`/rankings/${primary.rankingId}`}
            prefetch={false}
            className="group flex items-center gap-2 min-w-0"
          >
            <VoterAvatar
              username={primary.username}
              avatarUrl={primary.avatarUrl}
              size={26}
            />
            <span className="text-sm font-extrabold text-white group-hover:text-[#f0c020] transition-colors truncate">
              {primary.username}
            </span>
          </Link>
          <div className="flex items-center gap-1.5 shrink-0">
            {primary.teamLogoUrl && (
              <img
                src={primary.teamLogoUrl}
                alt=""
                className="w-5 h-5 object-contain shrink-0"
              />
            )}
            <span className={`text-sm font-black tabular-nums ${accentClass}`}>
              {primary.valueLabel}
            </span>
          </div>
        </div>

        <div className="text-[11px] text-[#a6a89e] tabular-nums truncate">
          {primary.detailLabel}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Spotlight Trio */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {closestBallot &&
          renderCalloutCard(
            "Closest Ballot",
            "text-[#f0c020]",
            "border-[#c89b3c]/50",
            <Trophy className="w-3.5 h-3.5" />,
            closestBallot.holders
          )}
        {sharpestOracle &&
          renderCalloutCard(
            "Sharpest Oracle",
            "text-[#38bdf8]",
            "border-[#38bdf8]/40",
            <Sparkles className="w-3.5 h-3.5" />,
            sharpestOracle.holders
          )}
        {biggestBeliever &&
          renderCalloutCard(
            "Biggest Believer",
            "text-[#7cd438]",
            "border-[#3a804d]/60",
            <Flame className="w-3.5 h-3.5" />,
            biggestBeliever.holders
          )}
      </div>

      {/* Compact Hivemind Benchmark + Export */}
      <div className="rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="text-[#c7c5b8] tabular-nums">
          {receipts.consensusGrade ? (
            <>
              <span className="font-bold text-[#f0c020]">Consensus:</span>{" "}
              <span className="font-extrabold text-white">
                {receipts.consensusGrade.accuracyPct}%
              </span>{" "}
              ({receipts.consensusGrade.mae.toFixed(2)} avg err,{" "}
              {receipts.consensusGrade.exactHits} exact)
              <span className="mx-2 text-white/25">•</span>
              <span className="text-[#7cd438] font-bold">
                {receipts.votersBeatingConsensus} of {receipts.ballots.length}
              </span>{" "}
              beat the Hivemind
            </>
          ) : (
            <span>
              Graded against final regular-season standings (
              {receipts.ballots.length}{" "}
              {receipts.ballots.length === 1 ? "ballot" : "ballots"})
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleExportPng}
          disabled={exporting}
          className="xp-btn xp-btn-gold text-xs disabled:opacity-60"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{exporting ? "Exporting..." : "Receipts PNG"}</span>
        </button>
      </div>

      {/* Voter Receipts Leaderboard */}
      <div className="rounded-xl border border-white/10 bg-black/30 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-[#121615] border-b border-white/10 text-[10px] font-bold uppercase tracking-wider text-[#c89b3c]">
                <th className="py-2.5 pl-3 pr-2 w-10 text-center">#</th>
                <th className="py-2.5 px-2">Voter</th>
                <th className="py-2.5 px-2 text-right">Accuracy</th>
                <th className="py-2.5 px-2 text-right">Avg Err</th>
                <th className="py-2.5 px-2 text-right">Exact</th>
                <th className="py-2.5 px-2 text-right">±1</th>
                <th className="py-2.5 pl-2 pr-3 hidden sm:table-cell">
                  Best Call
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {receipts.ballots.map((b: BallotReceiptGrade, idx) => {
                const isExpanded = expandedId === b.rankingId;
                const rankClass =
                  idx === 0
                    ? "text-[#f0c020]"
                    : idx === 1
                    ? "text-[#d1d5db]"
                    : idx === 2
                    ? "text-[#cd7f32]"
                    : "text-[#8e9286]";
                return (
                  <React.Fragment key={b.rankingId}>
                    <tr
                      onClick={() =>
                        setExpandedId(isExpanded ? null : b.rankingId)
                      }
                      className="hover:bg-white/[0.04] cursor-pointer transition-colors"
                    >
                      <td
                        className={`py-2.5 pl-3 pr-2 text-center font-black tabular-nums ${rankClass}`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {isExpanded ? (
                            <ChevronDown className="w-3 h-3 text-[#8e9286]" />
                          ) : (
                            <ChevronRight className="w-3 h-3 text-[#8e9286]" />
                          )}
                          {idx + 1}
                        </span>
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <VoterAvatar
                            username={b.username}
                            avatarUrl={b.avatarUrl}
                            size={20}
                          />
                          <Link
                            href={`/rankings/${b.rankingId}`}
                            prefetch={false}
                            onClick={(e) => e.stopPropagation()}
                            className="font-bold text-[#f0ede0] hover:text-[#f0c020] truncate"
                          >
                            {b.username}
                          </Link>
                          {b.awards.length > 0 && (
                            <span className="hidden md:inline text-[10px] font-bold text-[#e8c85a] shrink-0">
                              · {AWARD_LABELS[b.awards[0]]}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-extrabold text-white tabular-nums">
                        {b.accuracyPct}%
                      </td>
                      <td className="py-2.5 px-2 text-right text-[#c7c5b8] tabular-nums">
                        {b.mae.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-2 text-right text-[#7cd438] font-bold tabular-nums">
                        {b.exactHits}
                      </td>
                      <td className="py-2.5 px-2 text-right text-[#c7c5b8] tabular-nums">
                        {b.withinOneHits}
                      </td>
                      <td className="py-2.5 pl-2 pr-3 hidden sm:table-cell text-[#c7c5b8]">
                        {b.bestCall ? (
                          <span className="inline-flex items-center gap-1.5 truncate max-w-[200px]">
                            {b.bestCall.logoUrl && (
                              <img
                                src={b.bestCall.logoUrl}
                                alt=""
                                className="w-4 h-4 object-contain shrink-0"
                              />
                            )}
                            <span className="truncate">
                              {b.bestCall.teamName} #{b.bestCall.finalRank}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[#6e7268]">—</span>
                        )}
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-black/40">
                        <td colSpan={7} className="px-4 py-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5">
                            {b.rows.map((r) => (
                              <div
                                key={`${b.rankingId}-${r.predictedRank}-${r.teamName}`}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#141a18] border border-white/10 text-[11px]"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="font-bold text-[#a6a89e] tabular-nums w-5 shrink-0">
                                    #{r.predictedRank}
                                  </span>
                                  {r.logoUrl && (
                                    <img
                                      src={r.logoUrl}
                                      alt=""
                                      className="w-4 h-4 object-contain shrink-0"
                                    />
                                  )}
                                  <span className="font-semibold text-[#f0ede0] truncate">
                                    {r.teamName}
                                  </span>
                                </div>
                                <span
                                  className={`shrink-0 font-bold tabular-nums ${
                                    r.hitTier === "exact"
                                      ? "text-[#7cd438]"
                                      : r.hitTier === "close"
                                      ? "text-[#f0c020]"
                                      : "text-[#8e9286]"
                                  }`}
                                >
                                  {r.finalRank !== null
                                    ? r.hitTier === "exact"
                                      ? `EXACT #${r.finalRank}`
                                      : `→ #${r.finalRank}`
                                    : "—"}
                                </span>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Off-screen PNG Export Card (mounted only during export) */}
      {showExportCard && (
        <div className="fixed -left-[9999px] top-0 pointer-events-none">
          <ScaledGraphicFrame designWidth={860}>
            <div ref={exportCardRef} style={{ width: "860px" }} className="p-2.5">
              <div className="w-full bg-[#181e1c] border-[6px] border-[#c89b3c]/85 overflow-hidden rounded-[36px]">
                <div
                  style={{ background: themeGradients.bannerGradient }}
                  className="border-b-2 border-[#c89b3c]/60 text-white flex items-center justify-between gap-4 px-7 py-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    {leagueLogoUrl && (
                      <img
                        src={leagueLogoUrl}
                        alt={leagueName}
                        crossOrigin="anonymous"
                        className="w-14 h-11 object-contain shrink-0"
                      />
                    )}
                    {divisionLogoUrl && (
                      <img
                        src={divisionLogoUrl}
                        alt={divisionName}
                        crossOrigin="anonymous"
                        className="w-12 h-12 object-contain shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs uppercase tracking-wider font-bold text-[#e8e6b8]/85">
                        {leagueName} {seasonName} • {divisionName}
                      </div>
                      <div className="wow-heading text-2xl font-extrabold text-white leading-tight">
                        {editionName} Power Rankings Receipts
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] font-bold uppercase text-[#f0c020]">
                      Graded Ballots
                    </div>
                    <div className="text-xl font-black text-white tabular-nums">
                      {receipts.ballots.length}
                    </div>
                  </div>
                </div>

                <div className="p-6 space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    {closestBallot?.holders[0] && (
                      <div className="rounded-xl border border-[#c89b3c]/60 bg-[#121816] p-3.5">
                        <div className="text-[10px] font-extrabold uppercase text-[#f0c020]">
                          Closest Ballot
                        </div>
                        <div className="mt-1.5 text-base font-extrabold text-white truncate">
                          {closestBallot.holders[0].username}
                        </div>
                        <div className="text-sm font-black text-[#f0c020] tabular-nums">
                          {closestBallot.holders[0].valueLabel}
                        </div>
                        <div className="text-[11px] text-[#a6a89e] mt-0.5">
                          {closestBallot.holders[0].detailLabel}
                        </div>
                      </div>
                    )}
                    {sharpestOracle?.holders[0] && (
                      <div className="rounded-xl border border-[#38bdf8]/50 bg-[#121816] p-3.5">
                        <div className="text-[10px] font-extrabold uppercase text-[#38bdf8]">
                          Sharpest Oracle
                        </div>
                        <div className="mt-1.5 text-base font-extrabold text-white truncate">
                          {sharpestOracle.holders[0].username}
                        </div>
                        <div className="text-sm font-black text-[#38bdf8] tabular-nums">
                          {sharpestOracle.holders[0].valueLabel}
                        </div>
                        <div className="text-[11px] text-[#a6a89e] mt-0.5">
                          {sharpestOracle.holders[0].detailLabel}
                        </div>
                      </div>
                    )}
                    {biggestBeliever?.holders[0] && (
                      <div className="rounded-xl border border-[#3a804d]/70 bg-[#121816] p-3.5">
                        <div className="text-[10px] font-extrabold uppercase text-[#7cd438]">
                          Biggest Believer
                        </div>
                        <div className="mt-1.5 text-base font-extrabold text-white truncate">
                          {biggestBeliever.holders[0].username}
                        </div>
                        <div className="text-sm font-black text-[#7cd438] truncate">
                          {biggestBeliever.holders[0].valueLabel}
                        </div>
                        <div className="text-[11px] text-[#a6a89e] mt-0.5">
                          {biggestBeliever.holders[0].detailLabel}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#121615] overflow-hidden">
                    <div className="grid grid-cols-[44px_1fr_90px_90px_80px] px-4 py-2 text-[10px] font-bold uppercase text-[#c89b3c] border-b border-white/10">
                      <div className="text-center">#</div>
                      <div>Voter</div>
                      <div className="text-right">Accuracy</div>
                      <div className="text-right">Avg Err</div>
                      <div className="text-right">Exact</div>
                    </div>
                    {receipts.ballots.slice(0, 6).map((b, i) => (
                      <div
                        key={b.rankingId}
                        className="grid grid-cols-[44px_1fr_90px_90px_80px] px-4 py-2 text-xs border-b border-white/5 last:border-b-0 items-center"
                      >
                        <div className="text-center font-black text-[#f0c020] tabular-nums">
                          {i + 1}
                        </div>
                        <div className="font-bold text-white truncate">
                          {b.username}
                        </div>
                        <div className="text-right font-extrabold text-white tabular-nums">
                          {b.accuracyPct}%
                        </div>
                        <div className="text-right text-[#c7c5b8] tabular-nums">
                          {b.mae.toFixed(2)}
                        </div>
                        <div className="text-right font-bold text-[#7cd438] tabular-nums">
                          {b.exactHits}
                        </div>
                      </div>
                    ))}
                  </div>

                  {receipts.consensusGrade && (
                    <div className="text-center text-xs text-[#a6a89e] tabular-nums">
                      Hivemind Consensus: {receipts.consensusGrade.accuracyPct}%
                      ({receipts.consensusGrade.mae.toFixed(2)} avg err) •{" "}
                      {receipts.votersBeatingConsensus} of{" "}
                      {receipts.ballots.length} beat the Hivemind
                    </div>
                  )}
                </div>
              </div>
            </div>
          </ScaledGraphicFrame>
        </div>
      )}
    </div>
  );
}
