"use client";

import React, { useEffect, useRef, useState } from "react";
import { Download, Play, Trophy } from "lucide-react";
import { useDownscaledImage } from "@/hooks/useDownscaledImage";
import { exportElementToPngSafe, triggerPngDownload } from "@/utils/exportImage";
import { playCardFlipSfx } from "@/utils/runbackAudio";
import { getChampionCenteredSplashUrl } from "@/utils/riotApi";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import { resolveDivisionTheme } from "@/utils/themes";
import { deriveLeaguePrefix } from "@/utils/formatters";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import { TeamGroupIcon } from "@/components/TeamGroupIcon";
import {
  formatRunbackRoundWithGame,
  RANKR_CARDSTOCK_BG_STYLE,
  RANKR_CARDSTOCK_NOISE_DATA_URI,
  resetHoloVars,
  RunbackCardBack,
  RunbackCardScaleFrame,
  RunbackEditionArrivalFx,
  ScrollRibbon,
  SuperlativeAbilityRow,
  updateHoloVars,
  usePreloadCardAssets,
} from "@/components/stats/RankrRunbackCard";
import type { DivisionTheme } from "@/types/database";
import type {
  TeamRunbackCardData,
  TeamRunbackStarter,
} from "@/utils/runbackEngine";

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

// Clockwise starting at Top: Top -> Mid -> Support -> ADC (bot) -> Jungle
const CLOCKWISE_ROLE_ORDER = ["top", "mid", "support", "bot", "jungle"] as const;

const CLOCKWISE_MOSAIC_SLOTS: {
  maskImage: string;
  imgBoxStyle: React.CSSProperties;
  imgObjPos: string;
  imgTransform?: string;
  labelPosClass: string;
}[] = [
  {
    // 0: Top (12 o'clock, bottom layer — balanced ±60° wedge at 50% 53%)
    maskImage:
      "conic-gradient(from 0deg at 50% 53%, black 0deg 60deg, transparent 60deg 300deg, black 300deg 360deg)",
    imgBoxStyle: { left: "0%", top: "0%", width: "100%", height: "58%" },
    imgObjPos: "50% 14%",
    labelPosClass: "top-1.5 left-1/2 -translate-x-1/2",
  },
  {
    // 1: Mid (2 o'clock)
    maskImage:
      "conic-gradient(from 0deg at 50% 53%, transparent 0deg 46deg, black 60deg 112deg, transparent 112deg)",
    imgBoxStyle: { left: "46%", top: "0%", width: "58%", height: "78%" },
    imgObjPos: "50% 18%",
    imgTransform: "scale(1.18) translate(6%, 8%)",
    labelPosClass: "top-1.5 right-1.5",
  },
  {
    // 2: Support (4-5 o'clock)
    maskImage:
      "conic-gradient(from 0deg at 50% 53%, transparent 0deg 96deg, black 110deg 190deg, transparent 190deg)",
    imgBoxStyle: { left: "44%", top: "50%", width: "60%", height: "54%" },
    imgObjPos: "50% 15%",
    imgTransform: "scale(1.18) translate(0%, 9%)",
    labelPosClass: "bottom-1.5 right-1.5",
  },
  {
    // 3: ADC / Bot (7-8 o'clock)
    maskImage:
      "conic-gradient(from 0deg at 50% 53%, transparent 0deg 170deg, black 186deg 266deg, transparent 266deg)",
    imgBoxStyle: { left: "-4%", top: "50%", width: "60%", height: "54%" },
    imgObjPos: "50% 15%",
    imgTransform: "scale(1.18) translate(0%, 9%)",
    labelPosClass: "bottom-1.5 left-1.5",
  },
  {
    // 4: Jungle (10 o'clock, topmost layer)
    maskImage:
      "conic-gradient(from 0deg at 50% 53%, transparent 0deg 250deg, black 264deg 300deg, transparent 314deg)",
    imgBoxStyle: { left: "-4%", top: "0%", width: "58%", height: "78%" },
    imgObjPos: "50% 18%",
    imgTransform: "scale(1.18) translate(-6%, 8%)",
    labelPosClass: "top-1.5 left-1.5",
  },
];

function getStarterPillTextClass(name: string): string {
  const len = name.trim().length;
  if (len >= 15) return "text-[7.5px]";
  if (len >= 12) return "text-[8px]";
  return "text-[9px]";
}

function getTeamNameplateClass(name: string): string {
  const len = name.trim().length;
  if (len >= 25) return "text-[12.5px] leading-tight";
  if (len >= 20) return "text-[14.5px] leading-tight";
  if (len >= 15) return "text-[17px] leading-tight";
  return "text-[20px] leading-tight";
}

function orderStartersClockwise(
  starters: TeamRunbackStarter[]
): TeamRunbackStarter[] {
  const remaining = [...starters];
  const ordered: TeamRunbackStarter[] = [];

  for (const roleKey of CLOCKWISE_ROLE_ORDER) {
    const idx = remaining.findIndex(
      (s) => s.role.toLowerCase() === roleKey
    );
    if (idx !== -1) {
      ordered.push(remaining.splice(idx, 1)[0]);
    }
  }
  for (const leftover of remaining) {
    if (ordered.length < 5) ordered.push(leftover);
  }
  return ordered.slice(0, 5);
}

interface TeamRunbackCardProps {
  card: TeamRunbackCardData;
  divisionThemes?: DivisionTheme[];
  ddVersion?: string;
  linkToDetail?: boolean;
  compactActions?: boolean;
  floatDelayMs?: number;
  arriveDelayMs?: number;
  onPlayTeamFlashback?: () => void;
}

export function TeamRunbackCard({
  card,
  divisionThemes = [],
  floatDelayMs = 650,
  arriveDelayMs = 0,
  onPlayTeamFlashback,
}: TeamRunbackCardProps) {
  const exportRef = useRef<HTMLDivElement>(null);
  const hoverWrapRef = useRef<HTMLDivElement>(null);
  const hasRevealedOnceRef = useRef(false);
  const glimmerTimersRef = useRef<number[]>([]);
  const downscaledLogoUrl = useDownscaledImage(card.logoUrl, 84);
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

  const leaguePrefix = deriveLeaguePrefix(card.leagueName);
  const placementText = card.placementLine ?? card.finalPlacementLabel;

  const hasWinningOrEvenSeries = card.seriesWins >= card.seriesLosses;
  const isPlayoffOrMedal =
    card.scope === "regular_and_playoffs" ||
    card.edition === "champion" ||
    card.edition === "runner_up";
  const isTopHalfRegular =
    card.seed !== null &&
    (card.divisionTeamCount
      ? card.seed <= Math.ceil(card.divisionTeamCount / 2)
      : true);
  const showPlacement = isPlayoffOrMedal || isTopHalfRegular;
  const teamRibbonText = (
    !showPlacement && card.winRate < 50
      ? [card.divisionName, `${card.games} Games Played`]
      : hasWinningOrEvenSeries
      ? [
          card.divisionName,
          placementText,
          `${card.seriesWins}W-${card.seriesLosses}L`,
        ]
      : !showPlacement
      ? [card.divisionName, `${card.games} Games Played`]
      : [card.divisionName, placementText]
  )
    .filter(Boolean)
    .join(" \u2022 ");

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
    secondarySuperlatives.length >= 3 && Boolean(card.signatureGame);
  const useNumericFallback = secondarySuperlatives.length === 0;
  const mosaicStarters = orderStartersClockwise(card.starters);

  usePreloadCardAssets([
    leagueLogoUrl,
    divisionLogoUrl,
    card.logoUrl,
    ...mosaicStarters.map((st) =>
      st.signatureChampionName
        ? getChampionCenteredSplashUrl(st.signatureChampionName)
        : null
    ),
    ...mosaicStarters.map((st) => getRoleMeta(st.role as LeagueRole).icon),
  ]);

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
      const slug = `rankr-team-runback-${card.teamName}-${card.seasonSlug ?? "season"}`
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
      console.error("Team Runback PNG export failed:", err);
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
              ? `Flip ${card.teamName} card to back`
              : `Reveal ${card.teamName} Team Runback card`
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
                        {card.logoUrl ? (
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
                              src={downscaledLogoUrl ?? card.logoUrl}
                              alt={card.teamName}
                              crossOrigin="anonymous"
                              loading="eager"
                              decoding="sync"
                              className="relative z-10 w-full h-full object-contain"
                            />
                          </span>
                        ) : (
                          <span
                            style={{
                              borderColor: headerIconRingColor,
                              color: headerIconColor,
                            }}
                            className="w-6 h-6 rounded-full bg-[#0b1911] border flex items-center justify-center shrink-0"
                          >
                            <TeamGroupIcon className="w-3.5 h-3.5" />
                          </span>
                        )}
                        <div
                          style={serifFontStyle}
                          className={`min-w-0 flex-1 ${getTeamNameplateClass(
                            card.teamName
                          )} font-bold text-[#fffdf7] truncate`}
                        >
                          {card.teamName}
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

                    {/* 2. Framed TCG Art Window (Clockwise 5-Starter Splash Mosaic) + Ribbon */}
                    <div className="relative z-10 px-3 pt-2.5 pb-1.5 shrink-0">
                      <div className="relative h-[230px] w-full rounded-[4px] overflow-hidden border border-[#07110b] bg-[#0a140e]">
                        {mosaicStarters.map((st, idx) => {
                          const slotCfg =
                            CLOCKWISE_MOSAIC_SLOTS[idx] ??
                            CLOCKWISE_MOSAIC_SLOTS[0];
                          const champName = st.signatureChampionName;
                          return (
                            <div
                              key={st.playerKey}
                              style={{
                                maskImage: slotCfg.maskImage,
                                WebkitMaskImage: slotCfg.maskImage,
                              }}
                              className="absolute inset-0 overflow-hidden"
                            >
                              <div
                                style={slotCfg.imgBoxStyle}
                                className="absolute overflow-hidden"
                              >
                                {champName ? (
                                  <img
                                    src={getChampionCenteredSplashUrl(
                                      champName
                                    )}
                                    alt={champName}
                                    crossOrigin="anonymous"
                                    loading="eager"
                                    decoding="sync"
                                    style={{
                                      objectPosition: slotCfg.imgObjPos,
                                      transform: slotCfg.imgTransform,
                                    }}
                                    className="w-full h-full object-cover brightness-105"
                                  />
                                ) : (
                                  <div
                                    style={{
                                      backgroundColor:
                                        idx % 2 === 0
                                          ? divTheme.primary_color
                                          : divTheme.secondary_color,
                                    }}
                                    className="w-full h-full opacity-55"
                                  />
                                )}
                              </div>
                            </div>
                          );
                        })}

                        <div
                          className="absolute inset-0 pointer-events-none"
                          style={{
                            background:
                              "radial-gradient(circle at 50% 50%, rgba(5,12,8,0.85) 0%, rgba(5,12,8,0.52) 22%, rgba(9,20,14,0.08) 46%, rgba(9,20,14,0.28) 100%)",
                          }}
                        />

                        {revealed && !exporting && (
                          <div
                            className="runback-holo-art"
                            aria-hidden="true"
                          />
                        )}

                        {mosaicStarters.map((st, idx) => {
                          const slotCfg =
                            CLOCKWISE_MOSAIC_SLOTS[idx] ??
                            CLOCKWISE_MOSAIC_SLOTS[0];
                          const rm = getRoleMeta(st.role as LeagueRole);
                          const nameLen = st.displayName.trim().length;
                          const pillTextClass = getStarterPillTextClass(
                            st.displayName
                          );
                          const pillPadClass =
                            nameLen >= 12 ? "px-1 py-0.5 gap-0.5" : "px-1.5 py-0.5 gap-1";
                          return (
                            <div
                              key={`pill-${st.playerKey}`}
                              className={`absolute ${slotCfg.labelPosClass} z-20 inline-flex items-center ${pillPadClass} rounded bg-[#09150e]/92 border border-white/35 max-w-[132px] overflow-hidden shadow-[0_2px_6px_rgba(0,0,0,0.85)]`}
                            >
                              <img
                                src={rm.icon}
                                alt={rm.label}
                                crossOrigin="anonymous"
                                loading="eager"
                                decoding="sync"
                                className="w-3 h-3 object-contain shrink-0 brightness-110"
                              />
                              <span
                                className={`${pillTextClass} font-extrabold text-white whitespace-nowrap leading-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]`}
                              >
                                {st.displayName}
                              </span>
                            </div>
                          );
                        })}

                        <div className="relative z-20 w-full h-full flex items-center justify-center pointer-events-none">
                          {card.logoUrl ? (
                            <img
                              src={downscaledLogoUrl ?? card.logoUrl}
                              alt={card.teamName}
                              crossOrigin="anonymous"
                              loading="eager"
                              decoding="sync"
                              className="w-20 h-20 object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,1)] drop-shadow-[0_12px_26px_rgba(0,0,0,0.98)]"
                            />
                          ) : (
                            <div className="relative w-16 h-16 flex items-center justify-center">
                              <span
                                aria-hidden="true"
                                className="absolute -inset-3 rounded-full pointer-events-none"
                                style={{
                                  background:
                                    "radial-gradient(circle, rgba(0,0,0,0.85) 36%, rgba(0,0,0,0.4) 58%, transparent 76%)",
                                }}
                              />
                              <div className="relative z-10 w-16 h-16 rounded-full bg-[#0b1911]/85 border border-white/20 flex items-center justify-center">
                                <Trophy className="w-8 h-8 text-[#c7c5b8]" />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      <ScrollRibbon edition={card.edition}>
                        <span className="block w-full text-center text-[10px] font-bold tracking-wide text-white tabular-nums truncate">
                          {teamRibbonText}
                        </span>
                      </ScrollRibbon>
                    </div>

                    {/* 3. Pokémon-Style Inline Superlative Abilities Box + Memorable Game Line */}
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

                      {card.signatureGame && (
                        <p
                          style={serifFontStyle}
                          className="text-[10px] italic text-[#c4d6c9] leading-[1.28] text-center px-1.5 pt-1 border-t border-white/10 shrink-0"
                        >
                          <span className="block truncate">
                            {formatRunbackRoundWithGame(
                              card.signatureGame.roundLabel,
                              card.signatureGame.gameNumber,
                              card.signatureGame.seriesGameCount
                            )}{" "}
                            vs. {card.signatureGame.opponentTeam}
                          </span>
                          <span className="block truncate">
                            {card.signatureGame.scoreline} (
                            {card.signatureGame.durationText}) {"\u2022"}{" "}
                            {card.signatureGame.tag}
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
        className="runback-hub-enter w-full flex flex-wrap items-center justify-center gap-2"
      >
        <button
          type="button"
          onClick={() => void handleDownloadPng()}
          disabled={exporting}
          aria-label="Export team Runback card as PNG"
          className="xp-btn xp-btn-gold text-xs disabled:opacity-60 min-w-[32px]"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{exporting ? "Exporting..." : "PNG"}</span>
        </button>
        {onPlayTeamFlashback && (
          <button
            type="button"
            onClick={onPlayTeamFlashback}
            className="xp-btn text-xs inline-flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Play Team Flashback</span>
          </button>
        )}
      </div>
    </div>
  );
}