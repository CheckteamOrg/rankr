"use client";

import React, { useEffect, useRef, useState } from "react";
import { Download, Trophy } from "lucide-react";
import { exportElementToPng } from "@/utils/exportImage";
import { getChampionCenteredSplashUrl } from "@/utils/riotApi";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import { resolveDivisionTheme } from "@/utils/themes";
import { deriveLeaguePrefix } from "@/utils/formatters";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import { TeamGroupIcon } from "@/components/TeamGroupIcon";
import {
  RANKR_CARDSTOCK_BG_STYLE,
  RANKR_CARDSTOCK_NOISE_DATA_URI,
  resetHoloVars,
  RunbackCardBack,
  RunbackCardScaleFrame,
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
      style={{ borderColor: ringColor }}
      className="w-6 h-6 rounded-full bg-[#0b1911] border flex items-center justify-center overflow-hidden shrink-0 shadow-[0_1px_4px_rgba(0,0,0,0.75)]"
      title={alt}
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
  );
}

// Clockwise starting at Top: Top -> Mid -> Support -> ADC (bot) -> Jungle
const CLOCKWISE_ROLE_ORDER = ["top", "mid", "support", "bot", "jungle"] as const;

const CLOCKWISE_MOSAIC_SLOTS: {
  clipPath: string;
  imgBoxStyle: React.CSSProperties;
  imgObjPos: string;
  labelPosClass: string;
}[] = [
  {
    // 0: Top (12 o'clock)
    clipPath: "polygon(50% 50%, 14% 0%, 86% 0%)",
    imgBoxStyle: { left: "14%", top: "0%", width: "72%", height: "54%" },
    imgObjPos: "50% 22%",
    labelPosClass: "top-1.5 left-1/2 -translate-x-1/2",
  },
  {
    // 1: Mid (2 o'clock)
    clipPath: "polygon(50% 50%, 86% 0%, 100% 0%, 100% 64%)",
    imgBoxStyle: { left: "54%", top: "4%", width: "48%", height: "60%" },
    imgObjPos: "50% 28%",
    labelPosClass: "top-2 right-2",
  },
  {
    // 2: Support (4-5 o'clock)
    clipPath: "polygon(50% 50%, 100% 64%, 100% 100%, 50% 100%)",
    imgBoxStyle: { left: "50%", top: "48%", width: "50%", height: "54%" },
    imgObjPos: "50% 22%",
    labelPosClass: "bottom-2 right-2",
  },
  {
    // 3: ADC / Bot (7-8 o'clock)
    clipPath: "polygon(50% 50%, 50% 100%, 0% 100%, 0% 64%)",
    imgBoxStyle: { left: "0%", top: "52%", width: "50%", height: "50%" },
    imgObjPos: "50% 30%",
    labelPosClass: "bottom-2 left-2",
  },
  {
    // 4: Jungle (10 o'clock)
    clipPath: "polygon(50% 50%, 0% 64%, 0% 0%, 14% 0%)",
    imgBoxStyle: { left: "-2%", top: "6%", width: "48%", height: "60%" },
    imgObjPos: "50% 28%",
    labelPosClass: "top-2 left-2",
  },
];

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
}

export function TeamRunbackCard({
  card,
  divisionThemes = [],
  floatDelayMs = 650,
}: TeamRunbackCardProps) {
  const exportRef = useRef<HTMLDivElement>(null);
  const hoverWrapRef = useRef<HTMLDivElement>(null);
  const hasRevealedOnceRef = useRef(false);
  const glimmerTimersRef = useRef<number[]>([]);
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
    const t1 = window.setTimeout(() => setGlimmerActive(true), 460);
    const t2 = window.setTimeout(() => setGlimmerActive(false), 1400);
    glimmerTimersRef.current.push(t1, t2);
  }

  function handleFlipToggle() {
    setRevealed((prev) => {
      const next = !prev;
      if (next) triggerFirstRevealGlimmer();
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
  const useNumericFallback =
    card.superlative.category === "fallback" &&
    secondarySuperlatives.length === 0;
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
      const dataUrl = await exportElementToPng(exportRef.current, {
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
      const link = document.createElement("a");
      link.download = `${slug}.png`;
      link.href = dataUrl;
      link.click();
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="w-full max-w-[404px] mx-auto flex flex-col items-center gap-6">
      <RunbackCardScaleFrame>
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
            style={
              floatDelayMs
                ? { animationDelay: `${floatDelayMs}ms` }
                : undefined
            }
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
                  className="w-full h-full rounded-[12px] p-[6px] select-none"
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
                      className="relative z-10 px-3 py-1.5 flex items-center justify-between gap-2 border-b border-[#0a1710] shrink-0"
                      style={{
                        background:
                          "linear-gradient(180deg, rgba(58,116,80,0.88) 0%, rgba(25,56,37,0.92) 100%)",
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {card.logoUrl ? (
                          <img
                            src={card.logoUrl}
                            alt={card.teamName}
                            crossOrigin="anonymous"
                            loading="eager"
                            decoding="sync"
                            className="w-7 h-7 object-contain shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]"
                          />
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
                          className="text-[20px] font-bold text-[#fffdf7] leading-tight truncate"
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
                              style={{ clipPath: slotCfg.clipPath }}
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

                        {/* Soft Feathered Seam Blending Across the 5 Mosaic Rays (60fps & PNG-safe) */}
                        <svg
                          viewBox="0 0 100 100"
                          preserveAspectRatio="none"
                          aria-hidden="true"
                          className="absolute inset-0 w-full h-full pointer-events-none z-[5]"
                        >
                          <g
                            stroke="#08140d"
                            strokeLinecap="round"
                            strokeWidth="4.8"
                            strokeOpacity="0.32"
                          >
                            <line x1="50" y1="50" x2="14" y2="0" />
                            <line x1="50" y1="50" x2="86" y2="0" />
                            <line x1="50" y1="50" x2="100" y2="64" />
                            <line x1="50" y1="50" x2="50" y2="100" />
                            <line x1="50" y1="50" x2="0" y2="64" />
                          </g>
                          <g
                            stroke="#08140d"
                            strokeLinecap="round"
                            strokeWidth="2"
                            strokeOpacity="0.48"
                          >
                            <line x1="50" y1="50" x2="14" y2="0" />
                            <line x1="50" y1="50" x2="86" y2="0" />
                            <line x1="50" y1="50" x2="100" y2="64" />
                            <line x1="50" y1="50" x2="50" y2="100" />
                            <line x1="50" y1="50" x2="0" y2="64" />
                          </g>
                        </svg>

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
                          return (
                            <div
                              key={`pill-${st.playerKey}`}
                              className={`absolute ${slotCfg.labelPosClass} z-20 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#09150e]/92 border border-white/35 max-w-[118px] shadow-[0_2px_6px_rgba(0,0,0,0.85)]`}
                            >
                              <img
                                src={rm.icon}
                                alt={rm.label}
                                loading="eager"
                                decoding="sync"
                                className="w-3 h-3 object-contain shrink-0 brightness-110"
                              />
                              <span className="text-[9px] font-extrabold text-white truncate drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">
                                {st.displayName}
                              </span>
                            </div>
                          );
                        })}

                        <div className="relative z-20 w-full h-full flex items-center justify-center pointer-events-none">
                          {card.logoUrl ? (
                            <img
                              src={card.logoUrl}
                              alt={card.teamName}
                              crossOrigin="anonymous"
                              loading="eager"
                              decoding="sync"
                              className="w-20 h-20 object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,1)] drop-shadow-[0_12px_26px_rgba(0,0,0,0.98)]"
                            />
                          ) : (
                            <div className="w-16 h-16 rounded-full bg-[#0b1911]/85 border border-white/20 flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.95)]">
                              <Trophy className="w-8 h-8 text-[#c7c5b8]" />
                            </div>
                          )}
                        </div>
                      </div>

                      <ScrollRibbon edition={card.edition}>
                        <span className="text-[10px] font-bold tracking-wide text-white tabular-nums truncate">
                          {card.divisionName} {"\u2022"} {placementText}{" "}
                          {"\u2022"} {card.seriesWins}W-{card.seriesLosses}L
                        </span>
                      </ScrollRibbon>
                    </div>

                    {/* 3. Pokémon-Style Inline Superlative Abilities Box + Memorable Game Line */}
                    <div className="relative z-10 px-3 pb-2.5 pt-1 flex-1 min-h-0 flex flex-col justify-between gap-1.5">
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
                          className="text-[10.5px] italic text-[#c4d6c9] leading-snug text-center px-1.5 pt-1 border-t border-white/10 truncate"
                        >
                          {card.signatureGame.roundLabel} vs.{" "}
                          {card.signatureGame.opponentTeam} {"\u2014"}{" "}
                          {card.signatureGame.scoreline} (
                          {card.signatureGame.durationText}) {"\u2022"}{" "}
                          {card.signatureGame.tag}
                        </p>
                      )}
                    </div>

                    {/* 4. Retro Card Footer */}
                    <div className="relative z-10 px-3 py-1.5 bg-[#0a1710]/95 border-t border-[#07110b] flex items-center justify-between gap-3 text-[9.5px] tracking-wider text-[#9eb2a4] shrink-0">
                      <span className="truncate font-semibold text-[#cdd9d0]">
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
      </RunbackCardScaleFrame>

      <div className="w-full flex items-center justify-center">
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
      </div>
    </div>
  );
}