"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  Award,
  Check,
  Clock,
  Coins,
  Copy,
  Crown,
  Download,
  Droplet,
  Eye,
  Flame,
  Hammer,
  MessageCircle,
  Shield,
  Sparkles,
  Star,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { exportElementToPng } from "@/utils/exportImage";
import { getChampionCenteredSplashUrl, getChampionIconUrl } from "@/utils/riotApi";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import { resolveDivisionTheme } from "@/utils/themes";
import { playerRunbackHref } from "@/utils/statsLinks";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import type { DivisionTheme } from "@/types/database";
import type { PlayerRunbackCardData } from "@/utils/runbackEngine";

export function SuperlativeIcon({
  iconKey,
  className = "w-4 h-4",
}: {
  iconKey: string;
  className?: string;
}) {
  switch (iconKey) {
    case "crown":
      return <Crown className={className} />;
    case "flame":
      return <Flame className={className} />;
    case "swords":
      return <Swords className={className} />;
    case "eye":
      return <Eye className={className} />;
    case "shield":
      return <Shield className={className} />;
    case "zap":
      return <Zap className={className} />;
    case "trending_up":
      return <TrendingUp className={className} />;
    case "droplet":
      return <Droplet className={className} />;
    case "coins":
      return <Coins className={className} />;
    case "hammer":
      return <Hammer className={className} />;
    case "users":
      return <Users className={className} />;
    case "sparkles":
      return <Sparkles className={className} />;
    case "target":
      return <Target className={className} />;
    case "star":
      return <Star className={className} />;
    case "message":
      return <MessageCircle className={className} />;
    case "clock":
      return <Clock className={className} />;
    case "trophy":
      return <Trophy className={className} />;
    default:
      return <Award className={className} />;
  }
}

interface RankrRunbackCardProps {
  card: PlayerRunbackCardData;
  divisionThemes?: DivisionTheme[];
  ddVersion?: string;
  linkToDetail?: boolean;
  compactActions?: boolean;
}

export function RankrRunbackCard({
  card,
  divisionThemes = [],
  ddVersion = "15.1.1",
  linkToDetail = false,
  compactActions = false,
}: RankrRunbackCardProps) {
  const exportRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const [copied, setCopied] = useState(false);

  const divTheme = resolveDivisionTheme(card.divisionThemeKey, divisionThemes);
  const roleMeta = getRoleMeta(card.role as LeagueRole);
  const detailHref = playerRunbackHref(card.playerKey, card.seasonSlug);

  const isChampion = card.edition === "champion";
  const isRunnerUp = card.edition === "runner_up";

  // Strict 3-Edition Material System: Gold (1st), Silver (2nd), Division Theme (3rd+)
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
      const slug = `rankr-runback-${card.displayName}-${card.seasonSlug ?? "season"}`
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

        {/* 2. Hero Champion Splash Window */}
        <div className="relative h-[240px] w-full overflow-hidden bg-[#0b0f0d] border-b border-white/10">
          {card.signatureChampion.name && (
            <img
              src={getChampionCenteredSplashUrl(card.signatureChampion.name)}
              alt={card.signatureChampion.name}
              crossOrigin="anonymous"
              className="absolute inset-0 w-full h-full object-cover object-top opacity-80"
            />
          )}
          {/* Subtle diagonal foil sheen + bottom vignette */}
          <div
            className="absolute inset-0"
            style={{
              backgroundImage:
                "repeating-linear-gradient(135deg, rgba(255,255,255,0.025) 0px, rgba(255,255,255,0.025) 1px, transparent 1px, transparent 7px)",
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d1210] via-[#0d1210]/45 to-black/25" />

          {/* Top Floating Badges: Role Pill + Rating OVR Shield */}
          <div className="relative z-10 flex items-start justify-between p-2.5">
            <div className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-black/75 border border-white/15 text-[10px] font-extrabold uppercase tracking-wider text-[#f0ede0]">
                <img
                  src={roleMeta.icon}
                  alt={roleMeta.label}
                  className="w-3.5 h-3.5 object-contain shrink-0"
                />
                <span>{roleMeta.label}</span>
              </span>
              {card.isAllPro && (
                <span
                  style={{
                    borderColor: `${accentColor}88`,
                    color: accentColor,
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/80 border text-[9px] font-extrabold uppercase tracking-wider"
                >
                  <Award className="w-2.5 h-2.5" />
                  <span>
                    {card.isAllPro === "both"
                      ? "1st Team All-Pro"
                      : card.isAllPro === "playoffs"
                      ? "Playoffs All-Pro"
                      : "Reg. All-Pro"}
                  </span>
                </span>
              )}
            </div>

            <div
              style={{
                borderColor: `${accentColor}99`,
              }}
              className="px-2.5 py-1 rounded-md bg-black/80 border text-right shadow-lg"
            >
              <div
                style={{ color: accentColor }}
                className="text-lg font-black leading-none tabular-nums"
              >
                {card.roleRating.toFixed(1)}
              </div>
              <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#c7c5b8] mt-0.5 tabular-nums">
                #{card.roleRank} {roleMeta.label}
              </div>
            </div>
          </div>

          {/* Bottom Overlay: Player Name, Team, Record & Signature Champ */}
          <div className="absolute bottom-0 inset-x-0 z-10 p-3 flex items-end justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xl font-black text-white leading-tight truncate drop-shadow">
                {card.displayName}
              </div>
              <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                {card.teamLogoUrl && (
                  <img
                    src={card.teamLogoUrl}
                    alt={card.teamName}
                    crossOrigin="anonymous"
                    className="w-4 h-4 object-contain shrink-0"
                  />
                )}
                <span className="text-xs font-bold text-[#e8e5d8] truncate">
                  {card.teamName}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-bold text-[#c7c5b8] tabular-nums">
                <span className="text-[#7cd438]">
                  {card.wins}W-{card.losses}L
                </span>
                <span>•</span>
                <span>{card.games} games</span>
                <span>•</span>
                <span className="text-[#a6a89e]">{card.scopeLabel}</span>
              </div>
            </div>

            <div className="shrink-0 text-right bg-black/75 border border-white/15 rounded px-2 py-1">
              <div className="text-[10px] font-extrabold text-white leading-tight">
                {card.signatureChampion.name}
              </div>
              <div className="text-[9px] font-bold text-[#c7c5b8] tabular-nums">
                {card.signatureChampion.games} games •{" "}
                {Math.round(card.signatureChampion.winRate)}% WR
              </div>
            </div>
          </div>
        </div>

        {/* 3. Superlative Centerpiece Plate */}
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

          {/* 4. Adaptive 4-Stat Grid (3 Core + 1 Moneyball Standout) */}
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

            {/* 4th Slot: Standout / Moneyball Outlier */}
            <div
              style={{
                borderColor: `${accentColor}55`,
              }}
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

          {/* 5. Best Game Highlight Box */}
          {card.bestGame && (
            <div className="xp-inset px-2.5 py-2 rounded-sm flex items-center gap-2.5">
              <img
                src={getChampionIconUrl(card.bestGame.champion, ddVersion)}
                alt={card.bestGame.champion}
                crossOrigin="anonymous"
                className="w-9 h-9 rounded border border-white/20 shrink-0 object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#a6a89e] truncate">
                  BEST GAME • {card.bestGame.roundLabel} vs.{" "}
                  {card.bestGame.opponentTeam}
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="text-xs font-black text-white tabular-nums">
                    {card.bestGame.kills}/{card.bestGame.deaths}/
                    {card.bestGame.assists}
                  </span>
                  <span
                    className={`text-[9px] font-extrabold uppercase px-1 py-0.2 rounded ${
                      card.bestGame.win
                        ? "bg-[#173b24] text-[#7cd438]"
                        : "bg-[#3b1a1a] text-[#fca5a5]"
                    }`}
                  >
                    {card.bestGame.win ? "WIN" : "LOSS"}
                  </span>
                  <span
                    style={{ color: accentColor }}
                    className="text-[10px] font-bold truncate ml-auto"
                  >
                    {card.bestGame.highlightLabel}
                  </span>
                </div>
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
          <span className="tabular-nums">
            #{String(card.cardNumber).padStart(2, "0")}/
            {String(card.divisionCardTotal).padStart(2, "0")} • leaguerankr.com
          </span>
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
