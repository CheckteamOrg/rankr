"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronRight,
  Download,
  Flame,
  ScrollText,
  Sparkles,
  Trophy,
} from "lucide-react";
import { UserAvatar } from "@/components/UserAvatar";
import { exportElementToPngSafe, triggerPngDownload } from "@/utils/exportImage";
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
  closest_ballot: "Closest Overall",
  sharpest_oracle: "Most Precise",
  biggest_believer: "Conviction Call",
};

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
      const imgs = Array.from(exportCardRef.current.querySelectorAll("img"));
      if (imgs.length > 0) {
        await Promise.race([
          Promise.all(
            imgs.map((img) =>
              img.complete
                ? Promise.resolve()
                : new Promise<void>((res) => {
                    img.addEventListener("load", () => res(), { once: true });
                    img.addEventListener("error", () => res(), { once: true });
                  })
            )
          ),
          new Promise<void>((res) => setTimeout(res, 1500)),
        ]);
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );
      }
      const exportHeight = Math.ceil(exportCardRef.current.offsetHeight);
      const dataUrl = await exportElementToPngSafe(exportCardRef.current, {
        pixelRatio: 2,
        width: 820,
        height: exportHeight,
        style: { margin: "0" },
      });
      const safeName = `${seasonSlug || "rankr"}-${divisionSlug || "div"}-${
        editionSlug || "ed"
      }-receipts`
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-");
      await triggerPngDownload(dataUrl, `${safeName}.png`);
    } catch (err) {
      console.error("Receipts PNG export failed:", err);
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
      backupAvatarUrl?: string | null;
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
            <UserAvatar
              src={primary.avatarUrl}
              backupSrc={primary.backupAvatarUrl}
              alt={primary.username}
              sizeClass="w-6 h-6"
              roundedClass="rounded-full"
              borderClass="border border-white/20"
              iconClass="w-3 h-3"
              width={24}
              height={24}
              crossOrigin="anonymous"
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
            <span className={`text-base sm:text-lg font-black tabular-nums ${accentClass}`}>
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
            AWARD_LABELS.closest_ballot,
            "text-[#f0c020]",
            "border-[#c89b3c]/50",
            <Trophy className="w-3.5 h-3.5" />,
            closestBallot.holders
          )}
        {sharpestOracle &&
          renderCalloutCard(
            AWARD_LABELS.sharpest_oracle,
            "text-[#38bdf8]",
            "border-[#38bdf8]/40",
            <Sparkles className="w-3.5 h-3.5" />,
            sharpestOracle.holders
          )}
        {biggestBeliever &&
          renderCalloutCard(
            AWARD_LABELS.biggest_believer,
            "text-[#7cd438]",
            "border-[#3a804d]/60",
            <Flame className="w-3.5 h-3.5" />,
            biggestBeliever.holders
          )}
      </div>

      {/* Compact Hivemind Benchmark + Export */}
      <div className="rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 flex items-center justify-between gap-2 text-[11px] sm:text-xs">
        <div className="text-[#c7c5b8] tabular-nums min-w-0">
          {receipts.consensusGrade ? (
            <>
              <div className="sm:inline font-bold text-[#f0c020]">
                Consensus:{" "}
              </div>
              <div className="sm:inline">
                <span className="font-extrabold text-white">
                  {receipts.consensusGrade.accuracyPct}% accuracy
                </span>{" "}
                ({receipts.consensusGrade.mae.toFixed(2)} avg error,{" "}
                {receipts.consensusGrade.exactHits} exact)
              </div>
              <div className="sm:inline mt-0.5 sm:mt-0">
                <span className="hidden sm:inline mx-2 text-white/25">•</span>
                <span className="text-[#7cd438] font-bold">
                  {receipts.votersBeatingConsensus} of {receipts.ballots.length}
                </span>{" "}
                beat the Hivemind
              </div>
            </>
          ) : (
            <span>
              Graded against final regular-season standings (
              {receipts.ballots.length}{" "}
              {receipts.ballots.length === 1 ? "ranking" : "rankings"})
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleExportPng}
          disabled={exporting}
          title="Export receipts graphic as PNG"
          aria-label="Export receipts graphic as PNG"
          className="xp-btn xp-btn-gold text-xs shrink-0 ml-auto disabled:opacity-60"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">
            {exporting ? "Exporting..." : "PNG"}
          </span>
        </button>
      </div>

      {/* Voter Receipts Leaderboard */}
      <div className="rounded-xl border border-white/10 bg-black/30 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-base text-left border-collapse">
            <thead>
              <tr className="bg-[#121615] border-b border-white/10 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-[#c89b3c]">
                <th className="py-2.5 sm:py-3.5 pl-2.5 sm:pl-4 pr-1 sm:pr-2 w-10 sm:w-14 text-center">#</th>
                <th className="py-2.5 sm:py-3.5 px-2 sm:px-3">Voter</th>
                <th className="py-2.5 sm:py-3.5 px-1.5 sm:px-3 text-right sm:w-32">Accuracy</th>
                <th className="py-2.5 sm:py-3.5 px-1.5 sm:px-3 text-right sm:w-32">Avg Error</th>
                <th className="py-2.5 sm:py-3.5 px-1.5 sm:px-3 text-right sm:w-24">Exact</th>
                <th className="py-2.5 sm:py-3.5 pl-1.5 pr-2.5 sm:px-3 text-right sm:w-20">±1</th>
                <th className="py-2.5 sm:py-3.5 pl-2.5 sm:pl-3 pr-3 sm:pr-4">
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
                        className={`py-2.5 sm:py-3.5 pl-2.5 sm:pl-4 pr-1 sm:pr-2 text-center font-black tabular-nums ${rankClass}`}
                      >
                        <span className="inline-flex items-center gap-1 sm:gap-1.5">
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#8e9286]" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#8e9286]" />
                          )}
                          {idx + 1}
                        </span>
                      </td>
                      <td className="py-2.5 sm:py-3.5 px-2 sm:px-3">
                        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                          <UserAvatar
                            src={b.avatarUrl}
                            backupSrc={b.backupAvatarUrl}
                            alt={b.username}
                            sizeClass="w-6 h-6 sm:w-7 sm:h-7"
                            roundedClass="rounded-full"
                            borderClass="border border-white/20"
                            iconClass="w-3 h-3 sm:w-3.5 sm:h-3.5"
                            width={28}
                            height={28}
                            crossOrigin="anonymous"
                          />
                          <Link
                            href={`/rankings/${b.rankingId}`}
                            prefetch={false}
                            onClick={(e) => e.stopPropagation()}
                            className="font-extrabold text-[#f0ede0] hover:text-[#f0c020] truncate max-w-[110px] sm:max-w-none"
                          >
                            {b.username}
                          </Link>
                        </div>
                      </td>
                      <td className="py-2.5 sm:py-3.5 px-1.5 sm:px-3 text-right font-black text-white tabular-nums">
                        {b.accuracyPct}%
                      </td>
                      <td className="py-2.5 sm:py-3.5 px-1.5 sm:px-3 text-right text-[#c7c5b8] tabular-nums">
                        {b.mae.toFixed(2)}
                      </td>
                      <td className="py-2.5 sm:py-3.5 px-1.5 sm:px-3 text-right text-[#7cd438] font-extrabold tabular-nums">
                        {b.exactHits}
                      </td>
                      <td className="py-2.5 sm:py-3.5 pl-1.5 pr-2.5 sm:px-3 text-right text-[#c7c5b8] tabular-nums">
                        {b.withinOneHits}
                      </td>
                      <td className="py-2.5 sm:py-3.5 pl-2.5 sm:pl-3 pr-3 sm:pr-4 text-xs sm:text-sm text-[#e8e6dc]">
                        {b.bestCall ? (
                          <span className="inline-flex items-center gap-2 whitespace-nowrap">
                            {b.bestCall.logoUrl && (
                              <img
                                src={b.bestCall.logoUrl}
                                alt=""
                                className="w-5 h-5 object-contain shrink-0"
                              />
                            )}
                            <span className="font-bold">
                              {b.bestCall.teamName} #{b.bestCall.predictedRank}
                            </span>
                            <span className="text-[#7cd438] text-xs font-bold shrink-0">
                              (Final #{b.bestCall.finalRank})
                            </span>
                          </span>
                        ) : (
                          <span className="text-[#6e7268]">—</span>
                        )}
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr>
                        <td colSpan={7} className="pl-2 sm:pl-14 pr-2 sm:pr-4 py-2.5 sm:py-3">
                          <div className="flex flex-col gap-1.5 max-w-[calc(100vw-4.75rem)] sm:max-w-sm">
                            {b.rows.map((r) => (
                              <div
                                key={`${b.rankingId}-${r.predictedRank}-${r.teamName}`}
                                className="flex items-center justify-between gap-2 px-3 py-1.5 rounded bg-[#141a18] border border-white/10 text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="font-bold text-[#a6a89e] tabular-nums w-6 shrink-0">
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
                                      : `${
                                          r.finalRank < r.predictedRank
                                            ? "↑"
                                            : "↓"
                                        } #${r.finalRank}`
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
          <ScaledGraphicFrame designWidth={820}>
            <div ref={exportCardRef} style={{ width: "820px" }} className="p-2.5">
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
                        {leagueName} &middot; {seasonName}
                      </div>
                      <div className="wow-heading text-2xl font-extrabold text-white leading-tight">
                        Ranking Receipts
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-sm font-bold text-white/90 leading-snug">
                        {divisionName && <span>{divisionName}</span>}
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#f0c020]/15 border border-[#f0c020]/60 text-[10px] font-extrabold uppercase tracking-wider text-[#f7d560] leading-tight">
                          {editionName}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 bg-black/40 px-3 py-1.5 rounded-xl border border-[#f0c020]/45 shrink-0">
                    <div className="text-right">
                      <div className="text-[10px] font-bold uppercase text-[#f0c020]">
                        Graded Rankings
                      </div>
                      <div className="text-lg font-black text-white leading-tight tabular-nums">
                        {receipts.ballots.length}
                      </div>
                    </div>
                    <ScrollText className="w-5 h-5 text-[#f0c020] shrink-0" />
                  </div>
                </div>

                <div className="p-5 space-y-4">
                  <div className="grid grid-cols-3 gap-2.5">
                    {closestBallot?.holders[0] && (
                      <div className="rounded-xl border border-[#c89b3c]/60 bg-[#121816] p-3">
                        <div className="text-[10px] font-extrabold uppercase text-[#f0c020] flex items-center gap-1">
                          <Trophy className="w-3 h-3 shrink-0" />
                          <span>{AWARD_LABELS.closest_ballot}</span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-2 min-w-0">
                          <UserAvatar
                            src={closestBallot.holders[0].avatarUrl}
                            backupSrc={closestBallot.holders[0].backupAvatarUrl}
                            alt={closestBallot.holders[0].username}
                            sizeClass="w-5 h-5"
                            roundedClass="rounded-full"
                            borderClass="border border-white/20"
                            iconClass="w-2.5 h-2.5"
                            width={20}
                            height={20}
                            crossOrigin="anonymous"
                          />
                          <span className="text-sm font-extrabold text-white truncate">
                            {closestBallot.holders[0].username}
                          </span>
                        </div>
                        <div className="text-sm font-black text-[#f0c020] tabular-nums mt-1">
                          {closestBallot.holders[0].valueLabel}
                        </div>
                        <div className="text-[10px] text-[#a6a89e] mt-0.5 truncate">
                          {closestBallot.holders[0].detailLabel}
                        </div>
                      </div>
                    )}
                    {sharpestOracle?.holders[0] && (
                      <div className="rounded-xl border border-[#38bdf8]/50 bg-[#121816] p-3">
                        <div className="text-[10px] font-extrabold uppercase text-[#38bdf8] flex items-center gap-1">
                          <Sparkles className="w-3 h-3 shrink-0" />
                          <span>{AWARD_LABELS.sharpest_oracle}</span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-2 min-w-0">
                          <UserAvatar
                            src={sharpestOracle.holders[0].avatarUrl}
                            backupSrc={sharpestOracle.holders[0].backupAvatarUrl}
                            alt={sharpestOracle.holders[0].username}
                            sizeClass="w-5 h-5"
                            roundedClass="rounded-full"
                            borderClass="border border-white/20"
                            iconClass="w-2.5 h-2.5"
                            width={20}
                            height={20}
                            crossOrigin="anonymous"
                          />
                          <span className="text-sm font-extrabold text-white truncate">
                            {sharpestOracle.holders[0].username}
                          </span>
                        </div>
                        <div className="text-sm font-black text-[#38bdf8] tabular-nums mt-1">
                          {sharpestOracle.holders[0].valueLabel}
                        </div>
                        <div className="text-[10px] text-[#a6a89e] mt-0.5 truncate">
                          {sharpestOracle.holders[0].detailLabel}
                        </div>
                      </div>
                    )}
                    {biggestBeliever?.holders[0] && (
                      <div className="rounded-xl border border-[#3a804d]/70 bg-[#121816] p-3">
                        <div className="text-[10px] font-extrabold uppercase text-[#7cd438] flex items-center gap-1">
                          <Flame className="w-3 h-3 shrink-0" />
                          <span>{AWARD_LABELS.biggest_believer}</span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-2 min-w-0">
                          <UserAvatar
                            src={biggestBeliever.holders[0].avatarUrl}
                            backupSrc={biggestBeliever.holders[0].backupAvatarUrl}
                            alt={biggestBeliever.holders[0].username}
                            sizeClass="w-5 h-5"
                            roundedClass="rounded-full"
                            borderClass="border border-white/20"
                            iconClass="w-2.5 h-2.5"
                            width={20}
                            height={20}
                            crossOrigin="anonymous"
                          />
                          <span className="text-sm font-extrabold text-white truncate">
                            {biggestBeliever.holders[0].username}
                          </span>
                        </div>
                        <div className="text-sm font-black text-[#7cd438] truncate mt-1">
                          {biggestBeliever.holders[0].valueLabel}
                        </div>
                        <div className="text-[10px] text-[#a6a89e] mt-0.5 truncate">
                          {biggestBeliever.holders[0].detailLabel}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#121615] overflow-hidden">
                    <div className="grid grid-cols-[40px_1fr_84px_84px_64px_56px_190px] px-4 py-2 text-[11px] font-bold uppercase text-[#c89b3c] border-b border-white/10">
                      <div className="text-center">#</div>
                      <div>Voter</div>
                      <div className="text-right">Accuracy</div>
                      <div className="text-right">Avg Error</div>
                      <div className="text-right">Exact</div>
                      <div className="text-right">±1</div>
                      <div className="pl-4">Best Call</div>
                    </div>
                    {receipts.ballots.slice(0, 6).map((b, i) => {
                      const rankColor =
                        i === 0
                          ? "text-[#f0c020]"
                          : i === 1
                          ? "text-[#d1d5db]"
                          : i === 2
                          ? "text-[#cd7f32]"
                          : "text-[#8e9286]";
                      return (
                        <div
                          key={b.rankingId}
                          className="grid grid-cols-[40px_1fr_84px_84px_64px_56px_190px] px-4 py-2.5 text-sm border-b border-white/5 last:border-b-0 items-center"
                        >
                          <div className={`text-center font-black tabular-nums ${rankColor}`}>
                            {i + 1}
                          </div>
                          <div className="flex items-center gap-2 min-w-0">
                            <UserAvatar
                              src={b.avatarUrl}
                              backupSrc={b.backupAvatarUrl}
                              alt={b.username}
                              sizeClass="w-5 h-5"
                              roundedClass="rounded-full"
                              borderClass="border border-white/20"
                              iconClass="w-2.5 h-2.5"
                              width={20}
                              height={20}
                              crossOrigin="anonymous"
                            />
                            <span className="font-bold text-white truncate">
                              {b.username}
                            </span>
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
                          <div className="text-right text-[#c7c5b8] tabular-nums">
                            {b.withinOneHits}
                          </div>
                          <div className="pl-4 text-xs text-[#e8e6dc] truncate">
                            {b.bestCall ? (
                              <span className="inline-flex items-center gap-1.5 truncate">
                                {b.bestCall.logoUrl && (
                                  <img
                                    src={b.bestCall.logoUrl}
                                    alt=""
                                    crossOrigin="anonymous"
                                    className="w-4 h-4 object-contain shrink-0"
                                  />
                                )}
                                <span className="font-bold truncate">
                                  {b.bestCall.teamName} #{b.bestCall.predictedRank}
                                </span>
                                <span className="text-[#7cd438] font-bold shrink-0">
                                  (#{b.bestCall.finalRank})
                                </span>
                              </span>
                            ) : (
                              <span className="text-[#6e7268]">—</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {receipts.consensusGrade && (
                    <div className="text-center text-xs text-[#a6a89e] tabular-nums">
                      Consensus: {receipts.consensusGrade.accuracyPct}% accuracy
                      ({receipts.consensusGrade.mae.toFixed(2)} avg error) •{" "}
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
