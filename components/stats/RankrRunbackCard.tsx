"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Clock,
  Coins,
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
  User,
  Users,
  Zap,
} from "lucide-react";
import { useDownscaledImage } from "@/hooks/useDownscaledImage";
import { exportElementToPngSafe, triggerPngDownload } from "@/utils/exportImage";
import { playCardFlipSfx } from "@/utils/runbackAudio";
import { getChampionCenteredSplashUrl } from "@/utils/riotApi";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import { resolveDivisionTheme } from "@/utils/themes";
import { deriveLeaguePrefix } from "@/utils/formatters";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import { TowerIcon } from "@/components/TowerIcon";
import type { DivisionTheme } from "@/types/database";
import type {
  PlayerRunbackCardData,
  RunbackEdition,
  RunbackSuperlative,
} from "@/utils/runbackEngine";

export const RUNBACK_CARD_DIMENSIONS_CLASS = "w-full max-w-[404px] h-[590px]";

export function formatRunbackRoundWithGame(
  roundLabel: string,
  gameNumber?: number,
  seriesGameCount?: number
): string {
  if (seriesGameCount && seriesGameCount > 1 && gameNumber) {
    return `${roundLabel} G${gameNumber}`;
  }
  return roundLabel;
}

/**
 * Keeps the 404x590 TCG card locked to its exact aspect ratio on narrow
 * viewports (< 404px inner width) while leaving desktop (>= 404px) completely
 * untransformed for razor-sharp text.
 */
export function RunbackCardScaleFrame({
  children,
}: {
  children: React.ReactNode;
}) {
  const outerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = outerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setScale(w < 404 ? w / 404 : 1);
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scaledHeight = Math.round(590 * scale);
  const isScaled = scale < 0.999;

  return (
    <div
      ref={outerRef}
      className="w-full max-w-[404px] mx-auto"
      style={{ height: `${scaledHeight}px` }}
    >
      <div
        className="w-[404px] h-[590px] runback-card-scene"
        style={
          isScaled
            ? {
                transform: `scale(${scale})`,
                transformOrigin: "top left",
              }
            : undefined
        }
      >
        {children}
      </div>
    </div>
  );
}

/**
 * Eagerly downloads & decodes all front-face card images on mount so nothing
 * pops in or decodes late when the user clicks to flip the card.
 */
export function usePreloadCardAssets(urls: (string | null | undefined)[]) {
  const key = urls.filter(Boolean).join("|");
  useEffect(() => {
    if (typeof window === "undefined") return;
    const unique = [...new Set(urls.filter((u): u is string => Boolean(u)))];
    const imgs: HTMLImageElement[] = [];
    for (const url of unique) {
      const img = new window.Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.src = url;
      if (typeof img.decode === "function") {
        img.decode().catch(() => {});
      }
      imgs.push(img);
    }
    return () => {
      imgs.length = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

export function updateHoloVars(
  el: HTMLElement | null,
  e: React.PointerEvent<HTMLElement>
) {
  if (!el || e.pointerType !== "mouse") return;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const px = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
  const py = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
  // Shift the prism background across a wider range than the glare hotspot for depth
  const bgX = 20 + px * 0.6;
  const bgY = 20 + py * 0.6;
  el.style.setProperty("--holo-x", `${px.toFixed(1)}%`);
  el.style.setProperty("--holo-y", `${py.toFixed(1)}%`);
  el.style.setProperty("--holo-bg-x", `${bgX.toFixed(1)}%`);
  el.style.setProperty("--holo-bg-y", `${bgY.toFixed(1)}%`);
}

export function resetHoloVars(el: HTMLElement | null) {
  if (!el) return;
  el.style.setProperty("--holo-x", "50%");
  el.style.setProperty("--holo-y", "50%");
  el.style.setProperty("--holo-bg-x", "50%");
  el.style.setProperty("--holo-bg-y", "50%");
}

export const RANKR_CARDSTOCK_NOISE_DATA_URI =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E\")";

export const RANKR_CARDSTOCK_BG_STYLE: React.CSSProperties = {
  backgroundColor: "#142c1e",
  backgroundImage: [
    "radial-gradient(ellipse 85% 65% at 18% 12%, rgba(92, 168, 118, 0.34) 0%, transparent 62%)",
    "radial-gradient(ellipse 75% 55% at 86% 28%, rgba(200, 155, 60, 0.14) 0%, transparent 60%)",
    "radial-gradient(ellipse 90% 70% at 24% 78%, rgba(62, 134, 88, 0.28) 0%, transparent 64%)",
    "radial-gradient(ellipse 70% 60% at 82% 88%, rgba(8, 22, 14, 0.62) 0%, transparent 65%)",
    "repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.022) 0px, rgba(255, 255, 255, 0.022) 1px, transparent 1px, transparent 9px)",
    "repeating-linear-gradient(45deg, rgba(0, 0, 0, 0.04) 0px, rgba(0, 0, 0, 0.04) 1px, transparent 1px, transparent 11px)",
    "linear-gradient(168deg, #2b5c3e 0%, #1b3b27 45%, #0c1b12 100%)",
  ].join(", "),
};

/**
 * Semantic color-coding for superlative titles/icons based on stat category.
 */
export function getSuperlativeColor(sup: RunbackSuperlative): string {
  if (sup.id === "blue_side_specialist") return "#60a5fa";
  if (sup.id === "red_side_specialist") return "#f87171";

  switch (sup.category) {
    case "prestige":
    case "dominance":
      return "#facc15";
    case "carry":
    case "action":
      return "#fb7185";
    case "laning":
    case "early":
      return "#fb923c";
    case "objectives":
      return "#f59e0b";
    case "siege":
      return "#f97316";
    case "vision":
      return "#38bdf8";
    case "teamfight":
      return "#60a5fa";
    case "draft":
      return "#c084fc";
    case "clutch":
      return "#4ade80";
    case "pace":
      return "#2dd4bf";
    case "highlight":
      return "#fde047";
    default:
      return "#cbd5e1";
  }
}

export function ScrollRibbon({
  children,
  edition = "standard",
}: {
  children: React.ReactNode;
  edition?: RunbackEdition;
}) {
  const gradId = useId();

  const strokeColor =
    edition === "champion"
      ? "#f0c020"
      : edition === "runner_up"
      ? "#cbd5e1"
      : "#5c9472";

  const [stopTop, stopMid, stopBot] =
    edition === "champion"
      ? ["#2b230d", "#191508", "#110e05"]
      : edition === "runner_up"
      ? ["#242d37", "#151b23", "#0e1319"]
      : ["#1d462e", "#112c1c", "#0b1e13"];

  return (
    <div
      className="runback-ribbon-wrap relative mt-2 w-[336px] max-w-full h-[22px] mx-auto flex items-center justify-center"
      style={{ filter: "drop-shadow(0 2px 4px rgba(0, 0, 0, 0.72))" }}
    >
      <svg
        viewBox="0 0 336 22"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={stopTop} />
            <stop offset="52%" stopColor={stopMid} />
            <stop offset="100%" stopColor={stopBot} />
          </linearGradient>
        </defs>
        <path
          d="M 1.5 1 L 334.5 1 L 327.5 11 L 334.5 21 L 1.5 21 L 8.5 11 Z"
          fill={`url(#${gradId})`}
          stroke={strokeColor}
          strokeOpacity="0.72"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        <line
          x1="4"
          y1="2.2"
          x2="332"
          y2="2.2"
          stroke="#ffffff"
          strokeOpacity="0.14"
          strokeWidth="0.9"
        />
      </svg>
      <div className="relative z-10 px-4 w-full flex items-center justify-center min-w-0">
        {children}
      </div>
    </div>
  );
}

export function SuperlativeAbilityRow({
  sup,
  isPrimary = false,
  compact = false,
  serifFontStyle,
}: {
  sup: RunbackSuperlative;
  isPrimary?: boolean;
  compact?: boolean;
  serifFontStyle: React.CSSProperties;
}) {
  const color = getSuperlativeColor(sup);
  return (
    <div
      className={`flex items-center gap-2.5 ${
        isPrimary
          ? compact
            ? "px-3 py-1.5 bg-[#091810]/65"
            : "px-3 py-2 bg-[#091810]/65"
          : compact
          ? "px-3 py-1"
          : "px-3 py-1.5"
      }`}
    >
      <div className="relative w-9 flex items-center justify-center shrink-0">
        {isPrimary && (
          <span
            aria-hidden="true"
            className="absolute -inset-1.5 rounded-full pointer-events-none"
            style={{
              background: `radial-gradient(circle, ${color}38 0%, ${color}14 48%, transparent 74%)`,
            }}
          />
        )}
        <span
          style={{
            color,
            borderColor: isPrimary ? `${color}77` : `${color}55`,
            backgroundColor: isPrimary ? `${color}20` : `${color}16`,
          }}
          className={`relative z-10 rounded-full border flex items-center justify-center shrink-0 ${
            isPrimary ? "w-9 h-9" : "w-6 h-6"
          }`}
        >
          <SuperlativeIcon
            iconKey={sup.iconKey}
            className={isPrimary ? "w-5 h-5" : "w-3.5 h-3.5"}
          />
        </span>
      </div>
      <div className="min-w-0 flex-1 flex flex-col">
        <div
          style={{ color, ...serifFontStyle }}
          className={`font-bold tracking-wide leading-tight truncate ${
            isPrimary
              ? compact
                ? "text-[15.5px]"
                : "text-[16.5px]"
              : compact
              ? "text-[11.5px]"
              : "text-[12px]"
          }`}
        >
          {sup.title}
        </div>
        <div
          className={`text-[10.5px] leading-[1.24] line-clamp-2 ${
            isPrimary ? "text-[#edf4ef]" : "text-[#d5e3d9]"
          }`}
        >
          {sup.proof}
        </div>
      </div>
    </div>
  );
}

const EDITION_SPARKLES: {
  top: string;
  left: string;
  size: number;
  delay: number;
  dx: number;
  dy: number;
}[] = [
  { top: "-5%", left: "17%", size: 13, delay: 120, dx: -11, dy: -16 },
  { top: "-3%", left: "63%", size: 10, delay: 310, dx: 7, dy: -19 },
  { top: "6%", left: "96%", size: 14, delay: 190, dx: 13, dy: -14 },
  { top: "14%", left: "-4%", size: 9, delay: 440, dx: -14, dy: -8 },
  { top: "33%", left: "104%", size: 11, delay: 260, dx: 15, dy: -6 },
  { top: "48%", left: "-6%", size: 13, delay: 520, dx: -12, dy: -11 },
  { top: "69%", left: "101%", size: 10, delay: 390, dx: 12, dy: 7 },
  { top: "82%", left: "-3%", size: 11, delay: 610, dx: -10, dy: 9 },
  { top: "97%", left: "29%", size: 9, delay: 480, dx: -5, dy: 13 },
  { top: "95%", left: "84%", size: 12, delay: 560, dx: 11, dy: 11 },
];

export function RunbackEditionArrivalFx({
  edition,
  arriveDelayMs = 0,
}: {
  edition: RunbackEdition;
  arriveDelayMs?: number;
}) {
  const [showSparkles, setShowSparkles] = useState(
    edition === "champion" || edition === "runner_up"
  );

  useEffect(() => {
    if (edition !== "champion" && edition !== "runner_up") return;
    setShowSparkles(true);
    const id = window.setTimeout(() => {
      setShowSparkles(false);
    }, arriveDelayMs + 2600);
    return () => window.clearTimeout(id);
  }, [edition, arriveDelayMs]);

  if (edition !== "champion" && edition !== "runner_up") return null;
  const isChampion = edition === "champion";
  const primary = isChampion ? "#fde047" : "#f1f5f9";
  const spotlightGradient = isChampion
    ? "radial-gradient(ellipse 68% 58% at 50% 42%, rgba(253, 224, 71, 0.42) 0%, rgba(240, 192, 32, 0.2) 42%, rgba(200, 155, 60, 0) 76%)"
    : "radial-gradient(ellipse 68% 58% at 50% 42%, rgba(241, 245, 249, 0.36) 0%, rgba(203, 213, 225, 0.16) 42%, rgba(148, 163, 184, 0) 76%)";
  const beamGradient = isChampion
    ? "conic-gradient(from 180deg at 50% 0%, transparent 152deg, rgba(254, 240, 138, 0.28) 172deg, rgba(253, 224, 71, 0.36) 180deg, rgba(254, 240, 138, 0.28) 188deg, transparent 208deg)"
    : "conic-gradient(from 180deg at 50% 0%, transparent 152deg, rgba(226, 232, 240, 0.24) 172deg, rgba(248, 250, 252, 0.32) 180deg, rgba(226, 232, 240, 0.24) 188deg, transparent 208deg)";

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-visible"
      aria-hidden="true"
    >
      <div
        className="runback-edition-spotlight absolute -inset-x-16 -top-24 -bottom-12"
        style={{
          backgroundImage: `${beamGradient}, ${spotlightGradient}`,
          animationDelay: `${arriveDelayMs}ms`,
        }}
      />
      {showSparkles &&
        EDITION_SPARKLES.map((s, idx) => (
          <svg
            key={idx}
            width={s.size}
            height={s.size}
            viewBox="0 0 24 24"
            className="runback-edition-sparkle absolute z-30"
            style={
              {
                top: s.top,
                left: s.left,
                animationDelay: `${arriveDelayMs + s.delay}ms`,
                "--sp-dx": `${s.dx}px`,
                "--sp-dy": `${s.dy}px`,
              } as React.CSSProperties
            }
          >
            <path
              d="M12 1.5L14.4 9.6L22.5 12L14.4 14.4L12 22.5L9.6 14.4L1.5 12L9.6 9.6L12 1.5Z"
              fill={idx % 2 === 0 ? primary : "#ffffff"}
            />
          </svg>
        ))}
    </div>
  );
}

export function RunbackCardBack({
  outerFrameStyle,
  serifFontStyle,
}: {
  outerFrameStyle: React.CSSProperties;
  edition?: RunbackEdition;
  serifFontStyle: React.CSSProperties;
}) {
  const filigreeColor = "#68a880";
  const logoColor = "#f0c020";
  const subtitleColor = "#f5f2e6";

  return (
    <div
      style={outerFrameStyle}
      className="runback-card-outer-frame w-full h-full rounded-[12px] p-[6px] select-none"
    >
      <div
        className="relative w-full h-full rounded-[7px] border border-[#07110b] overflow-hidden flex flex-col items-center justify-center p-4 text-center"
        style={{
          backgroundColor: "#0c1e14",
          backgroundImage: [
            "radial-gradient(ellipse 68% 58% at 50% 48%, rgba(62, 134, 88, 0.36) 0%, rgba(16, 40, 26, 0.25) 55%, rgba(6, 15, 10, 0.92) 100%)",
            "repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.025) 0px, rgba(255, 255, 255, 0.025) 1px, transparent 1px, transparent 10px)",
            "repeating-linear-gradient(45deg, rgba(0, 0, 0, 0.06) 0px, rgba(0, 0, 0, 0.06) 1px, transparent 1px, transparent 10px)",
            "linear-gradient(168deg, #1f472f 0%, #11291b 50%, #08150e 100%)",
          ].join(", "),
        }}
      >
        {/* Tactile Cardstock Grit Overlay */}
        <div
          className="runback-card-noise absolute inset-0 pointer-events-none opacity-[0.08]"
          style={{
            backgroundImage: RANKR_CARDSTOCK_NOISE_DATA_URI,
            backgroundRepeat: "repeat",
          }}
        />
        {/* Subtle Foil Sheen on Card Back (normal blend so 2nd-click flip stays pre-composited) */}
        <div className="runback-holo-back" aria-hidden="true" />

        {/* Classic TCG Ornate Double Border */}
        <div
          className="absolute inset-3 rounded-[6px] border pointer-events-none"
          style={{ borderColor: `${filigreeColor}66` }}
        />
        <div
          className="absolute inset-[18px] rounded-[4px] border pointer-events-none"
          style={{ borderColor: `${filigreeColor}33` }}
        />

        {/* Four Corner Diamonds */}
        <span
          className="absolute top-2 left-2 w-2.5 h-2.5 rotate-45 border bg-[#0c1e14]"
          style={{ borderColor: `${filigreeColor}99` }}
          aria-hidden="true"
        />
        <span
          className="absolute top-2 right-2 w-2.5 h-2.5 rotate-45 border bg-[#0c1e14]"
          style={{ borderColor: `${filigreeColor}99` }}
          aria-hidden="true"
        />
        <span
          className="absolute bottom-2 left-2 w-2.5 h-2.5 rotate-45 border bg-[#0c1e14]"
          style={{ borderColor: `${filigreeColor}99` }}
          aria-hidden="true"
        />
        <span
          className="absolute bottom-2 right-2 w-2.5 h-2.5 rotate-45 border bg-[#0c1e14]"
          style={{ borderColor: `${filigreeColor}99` }}
          aria-hidden="true"
        />

        {/* Center Vintage TCG Medallion */}
        <div
          className="relative z-10 w-[264px] h-[340px] rounded-[132px] border flex flex-col items-center justify-center px-6"
          style={{
            borderColor: `${filigreeColor}66`,
            background:
              "radial-gradient(ellipse at 50% 45%, rgba(30, 72, 47, 0.72) 0%, rgba(11, 28, 18, 0.92) 72%, rgba(7, 17, 11, 0.96) 100%)",
            boxShadow:
              "inset 0 0 28px rgba(0, 0, 0, 0.75), 0 10px 28px rgba(0, 0, 0, 0.65)",
          }}
        >
          <div
            className="absolute inset-2.5 rounded-[122px] border pointer-events-none"
            style={{ borderColor: `${filigreeColor}30` }}
          />

          <div
            style={{ color: logoColor }}
            className="drop-shadow-[0_6px_16px_rgba(0,0,0,0.85)]"
          >
            <RankrLogoIcon className="w-20 h-16" />
          </div>

          <div
            style={{ color: logoColor }}
            className="wow-heading mt-3 text-[40px] font-bold tracking-wide leading-none drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)]"
          >
            Rankr
          </div>

          <div className="my-3 flex items-center justify-center gap-2 w-36">
            <span
              className="h-[1px] flex-1"
              style={{
                background: `linear-gradient(90deg, transparent, ${filigreeColor}99)`,
              }}
            />
            <span
              className="w-1.5 h-1.5 rotate-45"
              style={{ backgroundColor: filigreeColor }}
            />
            <span
              className="h-[1px] flex-1"
              style={{
                background: `linear-gradient(90deg, ${filigreeColor}99, transparent)`,
              }}
            />
          </div>

          <div
            style={{ ...serifFontStyle, color: subtitleColor }}
            className="text-[15px] font-bold tracking-[0.36em] pl-[0.36em] uppercase leading-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]"
          >
            RUNBACK
          </div>
        </div>

        {/* Subtle Bottom Prompt */}
        <div className="absolute bottom-7 inset-x-0 z-10 text-[10px] font-extrabold uppercase tracking-[0.22em] text-[#b4ccb9]/80">
          Click to Reveal
        </div>
      </div>
    </div>
  );
}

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
    case "arrow_left":
      return <ArrowLeft className={className} />;
    case "arrow_right":
      return <ArrowRight className={className} />;
    case "tower":
      return <TowerIcon className={className} />;
    default:
      return <Award className={className} />;
  }
}

function ManaOrb({
  src,
  alt,
  fallbackText,
  ringColor,
}: {
  src?: string | null;
  alt: string;
  fallbackText: string;
  ringColor: string;
}) {
  return (
    <span
      className="relative w-6 h-6 inline-flex items-center justify-center shrink-0"
      title={alt}
    >
      <span
        aria-hidden="true"
        className="absolute -inset-0.5 rounded-full pointer-events-none"
        style={{
          background:
            "radial-gradient(circle, rgba(0,0,0,0.55) 45%, transparent 74%)",
        }}
      />
      <span
        style={{ borderColor: ringColor }}
        className="relative z-10 w-6 h-6 rounded-full bg-[#0b1911] border flex items-center justify-center overflow-hidden"
      >
        {src ? (
          <img
            src={src}
            alt={alt}
            crossOrigin="anonymous"
            loading="eager"
            decoding="sync"
            className="w-full h-full object-contain p-[1px]"
          />
        ) : (
          <span className="text-[8px] font-black uppercase text-[#f0ede0]">
            {fallbackText}
          </span>
        )}
      </span>
    </span>
  );
}

interface RankrRunbackCardProps {
  card: PlayerRunbackCardData;
  divisionThemes?: DivisionTheme[];
  ddVersion?: string;
  linkToDetail?: boolean;
  compactActions?: boolean;
  floatDelayMs?: number;
  arriveDelayMs?: number;
}

export function RankrRunbackCard({
  card,
  divisionThemes = [],
  floatDelayMs = 0,
  arriveDelayMs = 0,
}: RankrRunbackCardProps) {
  const exportRef = useRef<HTMLDivElement>(null);
  const hoverWrapRef = useRef<HTMLDivElement>(null);
  const hasRevealedOnceRef = useRef(false);
  const glimmerTimersRef = useRef<number[]>([]);
  const downscaledTeamLogoUrl = useDownscaledImage(card.teamLogoUrl, 84);
  const [exporting, setExporting] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [glimmerActive, setGlimmerActive] = useState(false);

  useEffect(() => {
    const timers = glimmerTimersRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  function triggerFirstRevealGlimmer() {
    if (hasRevealedOnceRef.current) return;
    hasRevealedOnceRef.current = true;
    const t1 = window.setTimeout(() => setGlimmerActive(true), 620);
    const t2 = window.setTimeout(() => setGlimmerActive(false), 1560);
    glimmerTimersRef.current.push(t1, t2);
  }

  function handleFlipToggle() {
    setRevealed((prev) => {
      const next = !prev;
      if (next) {
        triggerFirstRevealGlimmer();
        playCardFlipSfx(card.edition);
      }
      return next;
    });
  }

  const divTheme = resolveDivisionTheme(card.divisionThemeKey, divisionThemes);
  const matchedDivision = divisionThemes.find(
    (t) =>
      t.key.toLowerCase() === (card.divisionThemeKey ?? "").toLowerCase() ||
      t.name.toLowerCase() === card.divisionName.toLowerCase()
  );
  const divisionLogoUrl =
    card.divisionLogoUrl ?? matchedDivision?.default_logo_url ?? null;
  const leagueLogoUrl = card.leagueLogoUrl ?? null;

  const roleMeta = getRoleMeta(card.role as LeagueRole);
  const leaguePrefix = deriveLeaguePrefix(card.leagueName);

  const leftChamp = card.signatureChampion;
  const rightChamp = card.secondarySignatureChampion ?? null;

  const formatChampPillMeta = (c: { games: number; wins: number }) => {
    const losses = Math.max(0, c.games - c.wins);
    if (c.wins >= losses) return `${c.wins}W-${losses}L`;
    return c.games === 1 ? "1 Game" : `${c.games} Games`;
  };

  usePreloadCardAssets([
    leagueLogoUrl,
    divisionLogoUrl,
    card.teamLogoUrl,
    roleMeta.icon,
    leftChamp.name ? getChampionCenteredSplashUrl(leftChamp.name) : null,
    rightChamp?.name ? getChampionCenteredSplashUrl(rightChamp.name) : null,
  ]);

  const displayRoleRank = card.bestRoleRank ?? card.roleRank;
  const displayRoleTotal = card.bestRoleTotal ?? card.roleTotal;
  const showRoleRank = Boolean(
    card.qualified &&
      displayRoleTotal > 0 &&
      displayRoleRank <= Math.ceil(displayRoleTotal / 2)
  );
  const displayRoleStageLabel =
    card.bestRoleStage === "both"
      ? "Season + Playoffs"
      : card.bestRoleStage === "playoffs"
      ? "Playoffs"
      : card.bestRoleStage === "regular"
      ? "Season"
      : card.scope === "regular_and_playoffs"
      ? "Season + Playoffs"
      : "Season";
  const playerRibbonParts: string[] = card.divisionName
    ? [card.divisionName]
    : [];
  if (card.isSub) {
    playerRibbonParts.push(roleMeta.label);
    playerRibbonParts.push(
      card.games === 1 ? "1 Game" : `${card.games} Games`
    );
  } else {
    if (card.teamPlacementLine) {
      playerRibbonParts.push(card.teamPlacementLine);
    }
    playerRibbonParts.push(
      showRoleRank
        ? `#${displayRoleRank} ${roleMeta.label} (${displayRoleStageLabel})`
        : roleMeta.label
    );
  }
  const playerRibbonText = playerRibbonParts.join(" \u2022 ");

  const playerNameLen = card.displayName.trim().length;
  const playerNameSizeClass =
    playerNameLen >= 23
      ? "text-[12.5px]"
      : playerNameLen >= 19
      ? "text-[14.5px]"
      : playerNameLen >= 15
      ? "text-[16.5px]"
      : "text-[19px]";
  const teamSubLen = (card.teamName ?? "").trim().length;
  const teamSubSizeClass =
    teamSubLen >= 33
      ? "text-[7.5px]"
      : teamSubLen >= 25
      ? "text-[8.5px]"
      : "text-[9.5px]";

  const isChampion = card.edition === "champion";
  const isRunnerUp = card.edition === "runner_up";

  const outerFrameStyle: React.CSSProperties = isChampion
    ? {
        background:
          "linear-gradient(145deg, #fde047 0%, #c89b3c 28%, #fef08a 52%, #926614 80%, #f0c020 100%)",
        boxShadow:
          "0 24px 52px rgba(0, 0, 0, 0.85), 0 8px 22px rgba(0, 0, 0, 0.72), 0 0 26px rgba(240, 192, 32, 0.26)",
      }
    : isRunnerUp
    ? {
        background:
          "linear-gradient(145deg, #f8fafc 0%, #94a3b8 32%, #e2e8f0 56%, #475569 84%, #cbd5e1 100%)",
        boxShadow:
          "0 24px 52px rgba(0, 0, 0, 0.85), 0 8px 22px rgba(0, 0, 0, 0.72), 0 0 22px rgba(203, 213, 225, 0.18)",
      }
    : {
        background: `linear-gradient(145deg, ${divTheme.primary_color} 0%, #193624 48%, ${divTheme.secondary_color} 100%)`,
        boxShadow:
          "0 24px 50px rgba(0, 0, 0, 0.85), 0 8px 20px rgba(0, 0, 0, 0.7)",
      };

  const orbAccentColor = isChampion
    ? "#f0c020"
    : isRunnerUp
    ? "#cbd5e1"
    : divTheme.accent_text_color;

  const headerIconRingColor = isChampion
    ? "#f0c020"
    : isRunnerUp
    ? "#cbd5e1"
    : "#5a916f";

  const headerIconColor = isChampion
    ? "#f0c020"
    : isRunnerUp
    ? "#e2e8f0"
    : "#d8e9dd";

  const leagueOrbRingColor = isChampion
    ? "#f0c020"
    : isRunnerUp
    ? "#cbd5e1"
    : "#5a916f";

  const serifFontStyle: React.CSSProperties = {
    fontFamily:
      "'PT Serif Local', 'PT Serif', 'Times New Roman', Times, serif",
  };

  const secondarySuperlatives = (card.secondarySuperlatives ?? []).slice(0, 3);
  const compactAbilities =
    secondarySuperlatives.length >= 3 && Boolean(card.bestGame?.isPopOffWorthy);
  const useNumericFallback = secondarySuperlatives.length === 0;

  async function handleDownloadPng() {
    if (!exportRef.current || exporting) return;
    setExporting(true);
    try {
      if (!revealed) {
        setRevealed(true);
        await new Promise((r) => setTimeout(r, 780));
      } else {
        await new Promise((r) => setTimeout(r, 40));
      }
      if (typeof document !== "undefined" && "fonts" in document) {
        await document.fonts.ready;
      }
      const rawSlug = card.isSub
        ? `rankr-runback-${card.displayName}-${card.divisionName}-${card.role}-${card.seasonSlug ?? "season"}`
        : `rankr-runback-${card.displayName}-${card.seasonSlug ?? "season"}`;
      const slug = rawSlug
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const dataUrl = await exportElementToPngSafe(exportRef.current, {
        backgroundColor: "#0c1b12",
        pixelRatio: 2,
        width: 404,
        height: 590,
        style: {
          width: "404px",
          maxWidth: "404px",
          height: "590px",
          margin: "0",
        },
      });
      await triggerPngDownload(dataUrl, `${slug}.png`);
    } catch (err) {
      console.error("Player Runback PNG export failed:", err);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="w-full max-w-[404px] mx-auto flex flex-col items-center gap-6">
      <RunbackCardScaleFrame>
        <div
          className="runback-card-arrive relative w-full h-full"
          style={
            arriveDelayMs
              ? { animationDelay: `${arriveDelayMs}ms` }
              : undefined
          }
        >
          <RunbackEditionArrivalFx
            edition={card.edition}
            arriveDelayMs={arriveDelayMs}
          />
        <div
          ref={hoverWrapRef}
          role="button"
          tabIndex={0}
          aria-pressed={revealed}
          aria-label={
            revealed
              ? `Flip ${card.displayName} card to back`
              : `Reveal ${card.displayName} Runback card`
          }
          onClick={handleFlipToggle}
          onPointerMove={(e) => updateHoloVars(hoverWrapRef.current, e)}
          onPointerLeave={() => resetHoloVars(hoverWrapRef.current)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              handleFlipToggle();
            }
          }}
          className="runback-card-hover-wrap outline-none focus-visible:ring-2 focus-visible:ring-[#f0c020] rounded-[12px]"
        >
          <div
            className="runback-card-float"
            style={{
              animationDelay: `${860 + arriveDelayMs + floatDelayMs}ms`,
            }}
          >
            <div
              className={`runback-card-flipper ${
                revealed ? "is-revealed" : "is-unrevealed"
              }`}
            >
              {/* FRONT FACE */}
              <div className="runback-card-face runback-card-front">
                <div
                  ref={exportRef}
                  style={{
                    ...outerFrameStyle,
                    fontFamily: "'Inter Local', sans-serif",
                  }}
                  className="runback-card-outer-frame w-full h-full rounded-[12px] p-[6px] select-none"
                >
                  <div
                    style={RANKR_CARDSTOCK_BG_STYLE}
                    className="relative w-full h-full rounded-[7px] border border-[#07110b] overflow-hidden flex flex-col text-[#f5f0e1]"
                  >
                    {/* Tactile Rankr Emerald Cardstock Grit Overlay */}
                    <div
                      className="runback-card-noise absolute inset-0 pointer-events-none opacity-[0.07]"
                      style={{
                        backgroundImage: RANKR_CARDSTOCK_NOISE_DATA_URI,
                        backgroundRepeat: "repeat",
                      }}
                    />
                    {revealed && !exporting && (
                      <div
                        className="runback-holo-cardstock"
                        aria-hidden="true"
                      />
                    )}
                    {glimmerActive && !exporting && (
                      <div
                        className="runback-reveal-glimmer"
                        aria-hidden="true"
                      />
                    )}

                    {/* 1. Classic TCG Nameplate */}
                    <div
                      className="relative z-10 px-3 py-1.5 h-[46px] flex items-center justify-between gap-2 border-b border-[#0a1710] shrink-0"
                      style={{
                        background:
                          "linear-gradient(180deg, rgba(58,116,80,0.88) 0%, rgba(25,56,37,0.92) 100%)",
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {card.teamLogoUrl ? (
                          <span className="relative w-7 h-7 inline-flex items-center justify-center shrink-0">
                            <span
                              aria-hidden="true"
                              className="absolute -inset-1 rounded-full pointer-events-none"
                              style={{
                                background:
                                  "radial-gradient(circle, rgba(0,0,0,0.45) 0%, transparent 72%)",
                              }}
                            />
                            <img
                              src={downscaledTeamLogoUrl ?? card.teamLogoUrl}
                              alt={card.teamName}
                              crossOrigin="anonymous"
                              loading="eager"
                              decoding="sync"
                              className="relative z-10 w-full h-full object-contain"
                            />
                          </span>
                        ) : (
                          <span
                            style={{ borderColor: headerIconRingColor }}
                            className="w-6 h-6 rounded-full bg-[#0b1911] border flex items-center justify-center shrink-0"
                          >
                            <User
                              style={{ color: headerIconColor }}
                              className="w-3.5 h-3.5"
                            />
                          </span>
                        )}
                        <div className="min-w-0 flex-1 flex flex-col">
                          <div
                            style={serifFontStyle}
                            className={`${playerNameSizeClass} font-bold text-[#fffdf7] leading-[1.2] pb-[1px] truncate`}
                          >
                            {card.displayName}
                          </div>
                          {card.teamName && (
                            <div
                              className={`${teamSubSizeClass} font-bold uppercase tracking-[0.12em] text-[#b4ccb9] leading-tight mt-0 truncate`}
                            >
                              {card.teamName}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <ManaOrb
                          src={leagueLogoUrl}
                          alt={card.leagueName}
                          fallbackText={leaguePrefix.slice(0, 2)}
                          ringColor={leagueOrbRingColor}
                        />
                        <ManaOrb
                          src={divisionLogoUrl}
                          alt={card.divisionName}
                          fallbackText={card.divisionName.slice(0, 2)}
                          ringColor={orbAccentColor}
                        />
                      </div>
                    </div>

                    {/* 2. Framed Duo-Pane TCG Art Window + Ribbon */}
                    <div className="relative z-10 px-3 pt-2.5 pb-1.5 shrink-0">
                      <div className="relative h-[230px] w-full rounded-[4px] overflow-hidden border border-[#07110b] bg-[#0a140e]">
                        {rightChamp ? (
                          <div className="absolute inset-0">
                            <div className="absolute inset-y-0 left-0 w-[56%] overflow-hidden">
                              {leftChamp.name && (
                                <img
                                  src={getChampionCenteredSplashUrl(
                                    leftChamp.name
                                  )}
                                  alt={leftChamp.name}
                                  crossOrigin="anonymous"
                                  loading="eager"
                                  decoding="sync"
                                  className="w-full h-full object-cover object-[50%_20%] origin-top scale-[1.05] brightness-105"
                                />
                              )}
                            </div>
                            <div
                              className="absolute inset-y-0 right-0 w-[56%] overflow-hidden"
                              style={{
                                maskImage:
                                  "linear-gradient(to right, transparent 0%, black 22%)",
                                WebkitMaskImage:
                                  "linear-gradient(to right, transparent 0%, black 22%)",
                              }}
                            >
                              <img
                                src={getChampionCenteredSplashUrl(
                                  rightChamp.name
                                )}
                                alt={rightChamp.name}
                                crossOrigin="anonymous"
                                loading="eager"
                                decoding="sync"
                                className="w-full h-full object-cover object-[50%_20%] origin-top scale-[1.05] brightness-105"
                              />
                            </div>
                          </div>
                        ) : (
                          leftChamp.name && (
                            <img
                              src={getChampionCenteredSplashUrl(leftChamp.name)}
                              alt={leftChamp.name}
                              crossOrigin="anonymous"
                              loading="eager"
                              decoding="sync"
                              className="absolute inset-0 w-full h-full object-cover object-top origin-top scale-[1.05] brightness-105"
                            />
                          )
                        )}

                        <div
                          className="absolute inset-0 pointer-events-none"
                          style={{
                            background:
                              "radial-gradient(circle at 50% 50%, rgba(5,12,8,0.82) 0%, rgba(5,12,8,0.45) 18%, rgba(9,20,14,0.06) 44%, rgba(9,20,14,0.28) 100%)",
                          }}
                        />

                        {revealed && !exporting && (
                          <div
                            className="runback-holo-art"
                            aria-hidden="true"
                          />
                        )}

                        {/* Centered Role Icon */}
                        <div className="relative z-10 w-full h-full flex items-center justify-center pointer-events-none">
                          <img
                            src={roleMeta.icon}
                            alt={roleMeta.label}
                            crossOrigin="anonymous"
                            loading="eager"
                            decoding="sync"
                            className="w-12 h-12 object-contain drop-shadow-[0_3px_8px_rgba(0,0,0,1)] drop-shadow-[0_10px_22px_rgba(0,0,0,0.95)]"
                          />
                        </div>

                        {/* Lower-Left Champion #1 Pill */}
                        <div className="absolute bottom-2 left-2 z-20 max-w-[47%]">
                          <div className="inline-flex items-center gap-1.5 bg-[#0b1911]/88 border border-white/15 rounded px-2 py-0.5 max-w-full overflow-hidden">
                            <span className="text-[10px] font-extrabold text-white leading-tight whitespace-nowrap">
                              {leftChamp.name}
                            </span>
                            <span className="text-[9px] font-bold text-[#c7d6cb] tabular-nums leading-tight shrink-0 whitespace-nowrap">
                              {formatChampPillMeta(leftChamp)}
                            </span>
                          </div>
                        </div>

                        {/* Lower-Right Champion #2 Pill */}
                        {rightChamp && (
                          <div className="absolute bottom-2 right-2 z-20 max-w-[47%]">
                            <div className="inline-flex items-center gap-1.5 bg-[#0b1911]/88 border border-white/15 rounded px-2 py-0.5 max-w-full overflow-hidden">
                              <span className="text-[10px] font-extrabold text-white leading-tight whitespace-nowrap">
                                {rightChamp.name}
                              </span>
                              <span className="text-[9px] font-bold text-[#c7d6cb] tabular-nums leading-tight shrink-0 whitespace-nowrap">
                                {formatChampPillMeta(rightChamp)}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>

                      <ScrollRibbon edition={card.edition}>
                        <span
                          className={`block w-full text-center ${
                            playerRibbonText.length > 52
                              ? "text-[9px]"
                              : "text-[10px]"
                          } font-bold tracking-wide text-white truncate tabular-nums`}
                        >
                          {playerRibbonText}
                        </span>
                      </ScrollRibbon>
                    </div>

                    {/* 3. Pokémon-Style Inline Superlative Abilities Box + Pop-Off Line */}
                    <div
                      className={`relative z-10 px-3 pt-1 flex-1 min-h-0 flex flex-col justify-between ${
                        compactAbilities ? "pb-2 gap-1" : "pb-2.5 gap-1.5"
                      }`}
                    >
                      <div className="flex-1 min-h-0 flex flex-col justify-center gap-2">
                        <div className="rounded-[5px] bg-[#0b1c13]/72 border border-[#325e43]/75 divide-y divide-[#3c6f50]/45 overflow-hidden">
                          <SuperlativeAbilityRow
                            sup={card.superlative}
                            isPrimary
                            compact={compactAbilities}
                            serifFontStyle={serifFontStyle}
                          />

                          {secondarySuperlatives.map((sup) => (
                            <SuperlativeAbilityRow
                              key={sup.id}
                              sup={sup}
                              compact={compactAbilities}
                              serifFontStyle={serifFontStyle}
                            />
                          ))}
                        </div>

                        {useNumericFallback && (
                          <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                            {card.coreStats.map((st) => (
                              <div
                                key={st.label}
                                className="rounded-[3px] bg-[#0a1710]/90 border border-white/10 px-1.5 py-1 text-center"
                              >
                                <div className="text-[8px] font-bold uppercase tracking-wider text-[#9db0a3]">
                                  {st.label}
                                </div>
                                <div className="text-xs font-black text-white tabular-nums">
                                  {st.value}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {card.bestGame?.isPopOffWorthy && (
                        <p
                          style={serifFontStyle}
                          className="text-[10px] italic text-[#c4d6c9] leading-[1.28] text-center px-1.5 pt-1 border-t border-white/10 shrink-0"
                        >
                          <span className="block truncate">
                            {formatRunbackRoundWithGame(
                              card.bestGame.roundLabel,
                              card.bestGame.gameNumber,
                              card.bestGame.seriesGameCount
                            )}{" "}
                            vs. {card.bestGame.opponentTeam}
                          </span>
                          <span className="block truncate">
                            {card.bestGame.kills}/{card.bestGame.deaths}/
                            {card.bestGame.assists} (
                            {card.bestGame.win ? "W" : "L"}) on{" "}
                            {card.bestGame.champion} {"\u2022"}{" "}
                            {card.bestGame.highlightLabel}
                          </span>
                        </p>
                      )}
                    </div>

                    {/* 4. Retro Card Footer */}
                    <div className="relative z-10 px-3 py-1.5 bg-[#0a1710]/95 border-t border-[#07110b] flex items-center justify-between gap-3 text-[9.5px] tracking-wider text-[#9eb2a4] shrink-0">
                      <span className="min-w-0 flex-1 truncate font-semibold text-[#cdd9d0]">
                        {leaguePrefix}: {card.seasonName}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-extrabold uppercase text-[#eef4ef] shrink-0">
                        <span>RANKR RUNBACK</span>
                        <RankrLogoIcon className="w-3.5 h-3.5 shrink-0" />
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* BACK FACE */}
              <div className="runback-card-face runback-card-back">
                <RunbackCardBack
                  outerFrameStyle={outerFrameStyle}
                  edition={card.edition}
                  serifFontStyle={serifFontStyle}
                />
              </div>
            </div>
          </div>
        </div>
        </div>
      </RunbackCardScaleFrame>

      <div
        style={{ animationDelay: `${arriveDelayMs + 220}ms` }}
        className="runback-hub-enter w-full flex items-center justify-center"
      >
        <button
          type="button"
          onClick={() => void handleDownloadPng()}
          disabled={exporting}
          aria-label="Export player Runback card as PNG"
          className="xp-btn xp-btn-gold text-xs disabled:opacity-60 min-w-[32px]"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{exporting ? "Exporting..." : "PNG"}</span>
        </button>
      </div>
    </div>
  );
}