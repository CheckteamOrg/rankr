"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { Check, Copy, Crown, Download, Shield, Trophy } from "lucide-react";
import { exportElementToPng } from "@/utils/exportImage";
import { getChampionIconUrl } from "@/utils/riotApi";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import { resolveDivisionTheme } from "@/utils/themes";
import { teamRunbackHref } from "@/utils/statsLinks";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import { SuperlativeIcon } from "@/components/stats/RankrRunbackCard";
import type { DivisionTheme } from "@/types/database";
import type { TeamRunbackCardData } from "@/utils/runbackEngine";

interface TeamRunbackCardProps {
  card: TeamRunbackCardData;
  divisionThemes?: DivisionTheme[];
  ddVersion?: string;
  linkToDetail?: boolean;
  compactActions?: boolean;
}

export function TeamRunbackCard({
  card,
  divisionThemes = [],
  ddVersion = "15.1.1",
  linkToDetail = false,
  compactActions = false,
}: TeamRunbackCardProps) {
  const exportRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const [copied, setCopied] = useState(false);

  const divTheme = resolveDivisionTheme(card.divisionThemeKey, divisionThemes);
  const detailHref = teamRunbackHref(card.teamId, card.seasonSlug);

  const isChampion = card.edition === "champion";
  const isRunnerUp = card.edition === "runner_up";

  const outerFrameStyle: React.CSSProperties = isChampion
    ? {
        background:
          "linear-gradient(145deg, #fef08a 0%, #c89b3c 32%, #f0c020 55%, #855e18 100%)",
        boxShadow:
          "0 12px 34px rgba(0, 0, 0, 0.65), 0 0 24px rgba(240, 192, 32, 0.22)",
      }
    : isRunnerUp
    ? {
        background:
          "linear-gradient(145deg, #f1f5f9 0%, #94a3b8 35%, #e2e8f0 58%, #475569 100%)",
        boxShadow:
          "0 12px 34px rgba(0, 0, 0, 0.65), 0 0 20px rgba(203, 213, 225, 0.16)",
      }
    : {
        background: `linear-gradient(145deg, ${divTheme.primary_color} 0%, #26312d 45%, ${divTheme.secondary_color} 100%)`,
        boxShadow: "0 12px 30px rgba(0, 0, 0, 0.6)",
      };

  const titlebarStyle: React.CSSProperties = isChampion
    ? {
        background:
          "linear-gradient(90deg, #42310c 0%, #6b4e14 50%, #2a1f08 100%)",
        borderBottom: "2px solid #f0c020",
      }
    : isRunnerUp
    ? {
        background:
          "linear-gradient(90deg, #1e293b 0%, #334155 50%, #0f172a 100%)",
        borderBottom: "2px solid #cbd5e1",
      }
    : {
        background: `linear-gradient(90deg, ${divTheme.primary_color}d9 0%, #171e1c 70%, ${divTheme.secondary_color}99 100%)`,
        borderBottom: `2px solid ${divTheme.primary_color}`,
      };

  const accentColor = isChampion
    ? "#f0c020"
    : isRunnerUp
    ? "#e2e8f0"
    : divTheme.accent_text_color;

  async function handleDownloadPng() {
    if (!exportRef.current || exporting) return;
    setExporting(true);
    try {
      await new Promise((r) => setTimeout(r, 40));
      const slug = `rankr-team-runback-${card.teamName}-${card.seasonSlug ?? "season"}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const dataUrl = await exportElementToPng(exportRef.current, {
        backgroundColor: "#0e1311",
        pixelRatio: 2,
      });
      const link = document.createElement("a");
      link.download = `${slug}.png`;
      link.href = dataUrl;
      link.click();
    } finally {
      setExporting(false);
    }
  }

  async function handleCopyLink() {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}${detailHref}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  }

  const cardInner = (
    <div
      ref={exportRef}
      style={outerFrameStyle}
      className="w-full max-w-[400px] mx-auto rounded-[14px] p-[3px] select-none"
    >
      <div className="w-full rounded-[11px] bg-[#111614] overflow-hidden flex flex-col border border-black/80">
        {/* 1. Beveled Rankr Titlebar */}
        <div
          style={titlebarStyle}
          className="px-3 py-2 flex items-center justify-between gap-2"
        >
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#f5f2e6] truncate">
            {card.leagueName} {card.seasonName} • {card.divisionName}
          </span>
          <span
            style={
              isChampion
                ? {
                    backgroundColor: "rgba(240, 192, 32, 0.2)",
                    borderColor: "#f0c020",
                    color: "#fef08a",
                  }
                : isRunnerUp
                ? {
                    backgroundColor: "rgba(226, 232, 240, 0.16)",
                    borderColor: "#cbd5e1",
                    color: "#f8fafc",
                  }
                : {
                    backgroundColor: "rgba(0, 0, 0, 0.45)",
                    borderColor: `${divTheme.accent_text_color}88`,
                    color: divTheme.accent_text_color,
                  }
            }
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-black uppercase tracking-widest shrink-0"
          >
            {isChampion && <Crown className="w-2.5 h-2.5" />}
            {isRunnerUp && <Shield className="w-2.5 h-2.5" />}
            <span>{card.editionLabel}</span>
          </span>
        </div>

        {/* 2. Hero Team Crest Window */}
        <div
          className="relative h-[240px] w-full overflow-hidden border-b border-white/10 flex flex-col justify-between p-2.5"
          style={{
            background: isChampion
              ? `radial-gradient(circle at 50% 42%, rgba(240, 192, 32, 0.28) 0%, ${divTheme.primary_color}45 45%, #0b0f0d 85%)`
              : isRunnerUp
              ? `radial-gradient(circle at 50% 42%, rgba(203, 213, 225, 0.22) 0%, ${divTheme.primary_color}40 45%, #0b0f0d 85%)`
              : `radial-gradient(circle at 50% 42%, ${divTheme.primary_color}66 0%, ${divTheme.secondary_color}33 52%, #0b0f0d 88%)`,
          }}
        >
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundImage:
                "repeating-linear-gradient(135deg, rgba(255,255,255,0.02) 0px, rgba(255,255,255,0.02) 1px, transparent 1px, transparent 7px)",
            }}
          />

          {/* Top Row: Placement Badge + Record Shield */}
          <div className="relative z-10 flex items-start justify-between gap-2">
            <span
              style={{ borderColor: `${accentColor}77`, color: accentColor }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-black/75 border text-[10px] font-extrabold uppercase tracking-wider"
            >
              <Trophy className="w-3 h-3" />
              <span>{card.finalPlacementLabel}</span>
            </span>

            <div
              style={{ borderColor: `${accentColor}88` }}
              className="px-2.5 py-1 rounded-md bg-black/80 border text-right"
            >
              <div className="text-sm font-black text-white leading-none tabular-nums">
                {card.wins}W-{card.losses}L
              </div>
              <div className="text-[9px] font-bold text-[#c7c5b8] mt-0.5 tabular-nums">
                {card.games} games • {card.scopeLabel}
              </div>
            </div>
          </div>

          {/* Center: Team Logo + Top Signature Champs */}
          <div className="relative z-10 flex flex-col items-center justify-center my-auto">
            {card.logoUrl ? (
              <img
                src={card.logoUrl}
                alt={card.teamName}
                crossOrigin="anonymous"
                className="w-20 h-20 object-contain drop-shadow-[0_6px_16px_rgba(0,0,0,0.85)]"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-black/50 border border-white/15 flex items-center justify-center">
                <Trophy className="w-8 h-8 text-[#c7c5b8]" />
              </div>
            )}
            <div className="mt-1.5 text-lg font-black text-white text-center leading-tight drop-shadow px-2 truncate max-w-full">
              {card.teamName}
            </div>
            {card.topChampions.length > 0 && (
              <div className="mt-1.5 flex items-center gap-1">
                {card.topChampions.slice(0, 5).map((c) => (
                  <img
                    key={c.name}
                    src={getChampionIconUrl(c.name, ddVersion)}
                    alt={c.name}
                    title={`${c.name} (${c.games} games)`}
                    crossOrigin="anonymous"
                    className="w-5 h-5 rounded-sm border border-white/25 object-cover"
                  />
                ))}
              </div>
            )}
          </div>

          {/* Bottom: 5-Role Starter Strip */}
          {card.starters.length > 0 && (
            <div className="relative z-10 grid grid-cols-5 gap-1 pt-1">
              {card.starters.slice(0, 5).map((st) => {
                const rm = getRoleMeta(st.role as LeagueRole);
                return (
                  <div
                    key={st.playerKey}
                    className="bg-black/70 border border-white/10 rounded px-1 py-0.5 flex items-center gap-1 min-w-0"
                  >
                    <img
                      src={rm.icon}
                      alt={rm.label}
                      className="w-2.5 h-2.5 object-contain shrink-0"
                    />
                    <span className="text-[8px] font-bold text-[#e8e5d8] truncate">
                      {st.displayName}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. Superlative + Stats + Game of the Split */}
        <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between bg-[#121816]">
          <div
            style={{
              borderLeftWidth: "3px",
              borderLeftColor: accentColor,
            }}
            className="xp-inset px-2.5 py-2 rounded-sm"
          >
            <div className="flex items-center gap-1.5">
              <span style={{ color: accentColor }} className="shrink-0">
                <SuperlativeIcon
                  iconKey={card.superlative.iconKey}
                  className="w-4 h-4"
                />
              </span>
              <span
                style={{ color: accentColor }}
                className="text-sm font-black uppercase tracking-wide truncate"
              >
                {card.superlative.title}
              </span>
            </div>
            <div className="text-[11px] font-semibold text-[#d7d4c8] mt-0.5 leading-snug">
              {card.superlative.proof}
            </div>
          </div>

          {/* 4. 4-Tile Team Stat Grid */}
          <div className="grid grid-cols-2 gap-1.5">
            {card.coreStats.map((st) => (
              <div
                key={st.label}
                className="xp-inset px-2.5 py-1.5 rounded-sm flex flex-col justify-center"
              >
                <div className="text-[9px] font-bold uppercase tracking-wider text-[#8e9286]">
                  {st.label}
                </div>
                <div className="text-sm font-black text-[#f5f2e6] tabular-nums leading-tight">
                  {st.value}
                </div>
                {st.subtext && (
                  <div className="text-[9px] font-semibold text-[#a6a89e] tabular-nums truncate">
                    {st.subtext}
                  </div>
                )}
              </div>
            ))}

            <div
              style={{ borderColor: `${accentColor}55` }}
              className="xp-inset px-2.5 py-1.5 rounded-sm flex flex-col justify-center border"
            >
              <div
                style={{ color: accentColor }}
                className="text-[9px] font-extrabold uppercase tracking-wider truncate"
              >
                {card.moneyballStat.label}
              </div>
              <div className="text-sm font-black text-white tabular-nums leading-tight">
                {card.moneyballStat.value}
              </div>
              <div className="text-[9px] font-bold text-[#7cd438] tabular-nums truncate">
                {card.moneyballStat.deltaText}
              </div>
            </div>
          </div>

          {/* 5. Game of the Split */}
          {card.signatureGame && (
            <div className="xp-inset px-2.5 py-2 rounded-sm">
              <div className="flex items-center justify-between gap-2 text-[9px] font-extrabold uppercase tracking-wider text-[#a6a89e]">
                <span className="truncate">
                  GAME OF THE SPLIT • {card.signatureGame.roundLabel} vs.{" "}
                  {card.signatureGame.opponentTeam}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 mt-0.5">
                <span className="text-xs font-black text-white tabular-nums">
                  {card.signatureGame.scoreline} •{" "}
                  {card.signatureGame.durationText}
                </span>
                <span
                  style={{ color: accentColor }}
                  className="text-[10px] font-bold truncate"
                >
                  {card.signatureGame.tag}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* 6. Footer Bar with Tiny Rankr Logo */}
        <div className="px-3 py-1.5 bg-[#0c100e] border-t border-white/10 flex items-center justify-between text-[9px] font-extrabold uppercase tracking-widest text-[#8e9286]">
          <span className="inline-flex items-center gap-1.5 text-[#c7c5b8]">
            <RankrLogoIcon className="w-3.5 h-3.5 shrink-0" />
            <span>RANKR RUNBACK</span>
          </span>
          <span>leaguerankr.com</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col items-center gap-2">
      {linkToDetail ? (
        <Link
          href={detailHref}
          prefetch={false}
          className="w-full max-w-[400px] block transition-transform hover:-translate-y-0.5"
        >
          {cardInner}
        </Link>
      ) : (
        cardInner
      )}

      <div
        className={`w-full max-w-[400px] flex items-center justify-center gap-2 ${
          compactActions ? "text-[11px]" : "text-xs"
        }`}
      >
        <button
          type="button"
          onClick={() => void handleDownloadPng()}
          disabled={exporting}
          className="xp-btn xp-btn-primary px-3 py-1.5 font-bold"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{exporting ? "Exporting..." : "Download PNG"}</span>
        </button>
        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="xp-btn px-3 py-1.5 font-bold"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#7cd438]" />
              <span>Copied!</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Link</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
