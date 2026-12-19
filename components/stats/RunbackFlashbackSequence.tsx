"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  Clock,
  Coins,
  Eye,
  FastForward,
  Flame,
  Medal,
  Pause,
  Play,
  Shield,
  Sparkles,
  Swords,
  TrendingUp,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import {
  getSuperlativeColor,
  SuperlativeIcon,
  usePreloadCardAssets,
} from "@/components/stats/RankrRunbackCard";
import {
  getChampionCenteredSplashUrl,
  getChampionIconUrl,
} from "@/utils/riotApi";
import { playBeatTickSfx } from "@/utils/runbackAudio";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import { getThemeGradients, resolveDivisionTheme } from "@/utils/themes";
import type { DivisionTheme } from "@/types/database";
import type {
  PlayerRunbackCardData,
  RunbackHighlightKind,
  RunbackRecordCalloutDetail,
  RunbackSuperlative,
  TeamRunbackCardData,
  TeamRunbackSignatureGame,
  TeamRunbackStarter,
} from "@/utils/runbackEngine";

interface PlayerFlashbackProps {
  mode: "player";
  player: PlayerRunbackCardData;
  team: TeamRunbackCardData | null;
  divisionThemes?: DivisionTheme[];
  ddVersion?: string;
  exiting?: boolean;
  muted?: boolean;
  onToggleMute?: () => void;
  onComplete: () => void;
}

interface TeamFlashbackProps {
  mode: "team";
  team: TeamRunbackCardData;
  rosterPlayers?: PlayerRunbackCardData[];
  divisionThemes?: DivisionTheme[];
  ddVersion?: string;
  exiting?: boolean;
  muted?: boolean;
  onToggleMute?: () => void;
  onComplete: () => void;
}

type RunbackFlashbackSequenceProps = PlayerFlashbackProps | TeamFlashbackProps;

interface FlashbackBeat {
  id: string;
  durationMs: number;
  optional?: boolean;
  backdropKey?: string;
  backdrop?: React.ReactNode;
  content: React.ReactNode;
}

const PORTRAIT_MOSAIC_SLOTS: {
  maskImage: string;
  imgBoxStyle: React.CSSProperties;
  imgObjPos: string;
  imgTransform?: string;
}[] = [
  {
    // 0: Top (narrower ±38° on portrait so Mid & Jungle get full ~84° wedges)
    maskImage:
      "conic-gradient(from 0deg at 50% 50%, black 0deg 38deg, transparent 38deg 322deg, black 322deg 360deg)",
    imgBoxStyle: { left: "0%", top: "0%", width: "100%", height: "52%" },
    imgObjPos: "50% 16%",
  },
  {
    // 1: Mid (84° wedge on right-middle)
    maskImage:
      "conic-gradient(from 0deg at 50% 50%, transparent 0deg 30deg, black 40deg 122deg, transparent 132deg)",
    imgBoxStyle: { left: "38%", top: "10%", width: "64%", height: "62%" },
    imgObjPos: "50% 20%",
    imgTransform: "scale(1.22) translate(8%, 10%)",
  },
  {
    // 2: Support (bottom-right)
    maskImage:
      "conic-gradient(from 0deg at 50% 50%, transparent 0deg 112deg, black 122deg 184deg, transparent 192deg)",
    imgBoxStyle: { left: "40%", top: "54%", width: "62%", height: "48%" },
    imgObjPos: "50% 10%",
  },
  {
    // 3: ADC / Bot (bottom-left)
    maskImage:
      "conic-gradient(from 0deg at 50% 50%, transparent 0deg 168deg, black 178deg 238deg, transparent 248deg)",
    imgBoxStyle: { left: "-2%", top: "54%", width: "62%", height: "48%" },
    imgObjPos: "50% 10%",
  },
  {
    // 4: Jungle (84° wedge on left-middle, mirror of Mid)
    maskImage:
      "conic-gradient(from 0deg at 50% 50%, transparent 0deg 228deg, black 238deg 320deg, transparent 330deg)",
    imgBoxStyle: { left: "-2%", top: "10%", width: "64%", height: "62%" },
    imgObjPos: "50% 20%",
    imgTransform: "scale(1.22) translate(-8%, 10%)",
  },
];

const CLOCKWISE_ROLE_ORDER = ["top", "mid", "support", "bot", "jungle"] as const;

const MOSAIC_SLOTS: {
  maskImage: string;
  imgBoxStyle: React.CSSProperties;
  imgObjPos: string;
  imgTransform?: string;
}[] = [
  {
    // 0: Top (12 o'clock — lowered anchor so head sits centered in wedge)
    maskImage:
      "conic-gradient(from 0deg at 50% 50%, black 0deg 60deg, transparent 60deg 300deg, black 300deg 360deg)",
    imgBoxStyle: { left: "0%", top: "0%", width: "100%", height: "56%" },
    imgObjPos: "50% 10%",
  },
  {
    // 1: Mid (2 o'clock — top aligned to 0% with full widescreen fade coverage)
    maskImage:
      "conic-gradient(from 0deg at 50% 50%, transparent 0deg 41deg, black 57deg 112deg, transparent 112deg)",
    imgBoxStyle: { left: "49%", top: "0%", width: "57%", height: "84%" },
    imgObjPos: "50% 18%",
  },
  {
    // 2: Support (4-5 o'clock — lowered slightly to center head in lower wedge)
    maskImage:
      "conic-gradient(from 0deg at 50% 50%, transparent 0deg 92deg, black 108deg 192deg, transparent 192deg)",
    imgBoxStyle: { left: "39%", top: "50%", width: "66%", height: "54%" },
    imgObjPos: "50% 15%",
  },
  {
    // 3: ADC / Bot (7-8 o'clock — lowered slightly to center head in lower wedge)
    maskImage:
      "conic-gradient(from 0deg at 50% 50%, transparent 0deg 172deg, black 188deg 272deg, transparent 272deg)",
    imgBoxStyle: { left: "-5%", top: "50%", width: "66%", height: "54%" },
    imgObjPos: "50% 18%",
  },
  {
    // 4: Jungle (10 o'clock — top aligned to 0% with full widescreen fade coverage)
    maskImage:
      "conic-gradient(from 0deg at 50% 50%, transparent 0deg 252deg, black 268deg 303deg, transparent 319deg)",
    imgBoxStyle: { left: "-6%", top: "0%", width: "57%", height: "84%" },
    imgObjPos: "50% 18%",
  },
];

function formatTeamCurtainSummary(
  team: TeamRunbackCardData,
  playerGames?: number
): string {
  const placement = team.placementLine ?? team.finalPlacementLabel;
  const hasWinningOrEvenSeries = team.seriesWins >= team.seriesLosses;
  const isPlayoffOrMedal =
    team.scope === "regular_and_playoffs" ||
    team.edition === "champion" ||
    team.edition === "runner_up";
  const isTopHalfRegular =
    team.seed !== null &&
    (team.divisionTeamCount
      ? team.seed <= Math.ceil(team.divisionTeamCount / 2)
      : true);
  const showPlacement = isPlayoffOrMedal || isTopHalfRegular;
  const gamesCount = playerGames ?? team.games;
  const gamesText =
    gamesCount === 1 ? "1 Game Played" : `${gamesCount} Games Played`;

  if (!showPlacement && team.winRate < 50) {
    return gamesText;
  }
  if (hasWinningOrEvenSeries && team.winRate >= 50) {
    return `${placement} \u2022 ${team.seriesWins}W-${team.seriesLosses}L`;
  }
  return showPlacement ? placement : gamesText;
}

function getStarterMosaicChamps(starters: TeamRunbackStarter[]): string[] {
  const remaining = [...starters];
  const ordered: string[] = [];
  for (const roleKey of CLOCKWISE_ROLE_ORDER) {
    const idx = remaining.findIndex((s) => s.role.toLowerCase() === roleKey);
    if (idx !== -1) {
      const picked = remaining.splice(idx, 1)[0];
      if (picked.signatureChampionName) ordered.push(picked.signatureChampionName);
    }
  }
  for (const leftover of remaining) {
    if (ordered.length < 5 && leftover.signatureChampionName) {
      ordered.push(leftover.signatureChampionName);
    }
  }
  return ordered.slice(0, 5);
}

function DuoChampionBackdrop({
  primary,
  secondary,
}: {
  primary?: string | null;
  secondary?: string | null;
}) {
  if (!primary) return null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <div className="absolute inset-0 opacity-[0.62]">
        {secondary ? (
          <>
            <div className="absolute inset-y-0 left-0 w-[56%] overflow-hidden">
              <img
                src={getChampionCenteredSplashUrl(primary)}
                alt=""
                className="w-full h-full object-cover object-[50%_20%] brightness-115 contrast-[1.04]"
              />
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
                src={getChampionCenteredSplashUrl(secondary)}
                alt=""
                className="w-full h-full object-cover object-[50%_20%] brightness-115 contrast-[1.04]"
              />
            </div>
          </>
        ) : (
          <img
            src={getChampionCenteredSplashUrl(primary)}
            alt=""
            className="w-full h-full object-cover object-[50%_20%] brightness-115 contrast-[1.04]"
          />
        )}
      </div>
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 50% 48%, rgba(9,18,13,0.28) 0%, rgba(9,18,13,0.62) 68%, rgba(9,18,13,0.88) 100%)",
        }}
      />
    </div>
  );
}

function SingleChampionBackdrop({ champion }: { champion?: string | null }) {
  if (!champion) return null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <img
        src={getChampionCenteredSplashUrl(champion)}
        alt=""
        className="w-full h-full object-cover object-[50%_20%] opacity-[0.62] brightness-115 contrast-[1.04]"
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 50% 48%, rgba(9,18,13,0.24) 0%, rgba(9,18,13,0.58) 68%, rgba(9,18,13,0.88) 100%)",
        }}
      />
    </div>
  );
}

function FiveChampionMosaicBackdrop({ champions }: { champions: string[] }) {
  const [isPortrait, setIsPortrait] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-aspect-ratio: 4/5)");
    const update = () => setIsPortrait(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const valid = champions.filter(Boolean).slice(0, 5);
  if (valid.length === 0) return null;
  const slots = isPortrait ? PORTRAIT_MOSAIC_SLOTS : MOSAIC_SLOTS;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <div className="absolute inset-0 opacity-[0.62]">
        {valid.map((champ, idx) => {
          const slotCfg = slots[idx] ?? slots[0];
          return (
            <div
              key={`${champ}-${idx}`}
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
                <img
                  src={getChampionCenteredSplashUrl(champ)}
                  alt=""
                  style={{
                    objectPosition: slotCfg.imgObjPos,
                    transform: slotCfg.imgTransform,
                  }}
                  className="w-full h-full object-cover brightness-115 contrast-[1.04]"
                />
              </div>
            </div>
          );
        })}
      </div>
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 50% 48%, rgba(9,18,13,0.28) 0%, rgba(9,18,13,0.62) 68%, rgba(9,18,13,0.88) 100%)",
        }}
      />
    </div>
  );
}

function getStatIcon(label: string) {
  const lower = label.toLowerCase();
  const cls = "w-3.5 h-3.5 text-[#f0c020] shrink-0";
  if (lower.includes("kda") || lower.includes("solo") || lower.includes("kill")) {
    return <Swords className={cls} />;
  }
  if (lower.includes("part") || lower.includes("pool") || lower.includes("champ")) {
    return <Users className={cls} />;
  }
  if (lower.includes("signature")) return <Sparkles className={cls} />;
  if (lower.includes("vision") || lower.includes("vis") || lower.includes("ward")) {
    return <Eye className={cls} />;
  }
  if (lower.includes("dmg") || lower.includes("dpm") || lower.includes("dragon")) {
    return <Flame className={cls} />;
  }
  if (lower.includes("gd") || lower.includes("gold") || lower.includes("cs")) {
    return <Coins className={cls} />;
  }
  if (lower.includes("first blood") || lower.includes("turret") || lower.includes("plate")) {
    return <Zap className={cls} />;
  }
  if (lower.includes("game") || lower.includes("time") || lower.includes("avg")) {
    return <Clock className={cls} />;
  }
  if (lower.includes("win")) return <Trophy className={cls} />;
  if (lower.includes("mit") || lower.includes("cc")) return <Shield className={cls} />;
  if (lower.includes("rank")) return <TrendingUp className={cls} />;
  return <Award className={cls} />;
}

const CANONICAL_ROLE_ORDER: Record<string, number> = {
  top: 0,
  jungle: 1,
  mid: 2,
  bot: 3,
  support: 4,
};

function DivisionCurtainBackdrop({
  themeKey,
  divisionName,
  divisionThemes,
}: {
  themeKey?: string | null;
  divisionName?: string | null;
  divisionThemes?: DivisionTheme[];
}) {
  if (!divisionName && !themeKey) return null;
  const resolved = resolveDivisionTheme(themeKey || "emerald", divisionThemes);
  const grads = getThemeGradients(resolved);
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <div
        className="absolute inset-0 opacity-[0.42]"
        style={{ background: grads.bannerGradient }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 50% 42%, rgba(9,18,13,0.18) 0%, rgba(9,18,13,0.68) 68%, rgba(9,18,13,0.92) 100%)",
        }}
      />
    </div>
  );
}

const BEAT_TITLE_CLASS =
  "text-sm sm:text-base font-extrabold uppercase tracking-[0.18em] text-[#f0c020] drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]";

function PrimarySuperlativeContent({ sup }: { sup: RunbackSuperlative }) {
  const color = getSuperlativeColor(sup);
  const displayTitle = sup.title.replace(/-/g, "\u2011");
  const titleLen = sup.title.trim().length;
  const titleSizeClass =
    titleLen >= 22
      ? "text-2xl sm:text-4xl"
      : titleLen >= 16
      ? "text-[26px] sm:text-[42px]"
      : "text-3xl sm:text-5xl";
  return (
    <div className="space-y-4 w-full max-w-3xl mx-auto px-2">
      <div className={BEAT_TITLE_CLASS}>Claim to Fame</div>
      <div className="flex flex-col items-center gap-3">
        <span
          style={{
            borderColor: `${color}80`,
            background: `${color}22`,
            color,
          }}
          className="w-12 h-12 sm:w-14 sm:h-14 rounded-full border-2 flex items-center justify-center shadow-[0_6px_22px_rgba(0,0,0,0.65)]"
        >
          <SuperlativeIcon
            iconKey={sup.iconKey}
            className="w-6 h-6 sm:w-7 sm:h-7"
          />
        </span>
        <div
          style={{ color }}
          className={`wow-heading ${titleSizeClass} font-extrabold leading-tight text-balance drop-shadow-[0_4px_16px_rgba(0,0,0,0.9)]`}
        >
          {displayTitle}
        </div>
      </div>
      {sup.proof && (
        <div className="text-base sm:text-xl text-[#e8ece8] font-semibold drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
          {sup.proof}
        </div>
      )}
    </div>
  );
}

function SecondarySuperlativesContent({
  superlatives,
}: {
  superlatives: RunbackSuperlative[];
}) {
  return (
    <div className="space-y-3 sm:space-y-4 w-full max-w-lg mx-auto">
      <div className={BEAT_TITLE_CLASS}>More Honors</div>
      <div className="space-y-2.5 sm:space-y-3">
        {superlatives.map((sup, i) => {
          const color = getSuperlativeColor(sup);
          return (
            <div
              key={sup.id}
              style={{ animationDelay: `${i * 150}ms` }}
              className="runback-chip-stagger rounded-xl border border-white/15 bg-[#0c1712]/84 px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center gap-3 text-left shadow-[0_8px_22px_rgba(0,0,0,0.55)]"
            >
              <span
                style={{
                  borderColor: `${color}66`,
                  background: `${color}18`,
                  color,
                }}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full border flex items-center justify-center shrink-0"
              >
                <SuperlativeIcon
                  iconKey={sup.iconKey}
                  className="w-4 h-4 sm:w-[18px] sm:h-[18px]"
                />
              </span>
              <div className="min-w-0 flex-1">
                <div
                  style={{ color }}
                  className="wow-heading text-sm sm:text-lg font-extrabold leading-tight truncate"
                >
                  {sup.title}
                </div>
                {sup.proof && (
                  <div className="text-xs sm:text-sm text-[#d5e3d9] leading-snug mt-0.5">
                    {sup.proof}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function buildSignatureGameBeat(params: {
  id: string;
  title: string;
  sigGame: TeamRunbackSignatureGame | null;
  recordDetail?: RunbackRecordCalloutDetail | null;
  fallbackChamps: string[];
  durationMs?: number;
}): FlashbackBeat | null {
  const {
    id,
    title,
    sigGame,
    recordDetail,
    fallbackChamps,
    durationMs = 7500,
  } = params;
  if (!sigGame) return null;

  const isDuplicateRecord = Boolean(
    recordDetail &&
      sigGame.seriesKey === recordDetail.seriesKey &&
      (sigGame.tag === "Bloodiest Brawl" ||
        sigGame.tag === "Speedrun Victory" ||
        sigGame.tag === "Thrilling Victory")
  );
  const primarySigTag =
    isDuplicateRecord && recordDetail ? recordDetail.title : sigGame.tag;
  const gameChamps =
    sigGame.champions && sigGame.champions.length > 0
      ? sigGame.champions
      : fallbackChamps;

  return {
    id,
    durationMs,
    backdropKey: `sig-${sigGame.seriesKey}-${sigGame.gameNumber ?? 0}`,
    backdrop: <FiveChampionMosaicBackdrop champions={gameChamps} />,
    content: (
      <div className="space-y-4 max-w-xl mx-auto">
        <div className={BEAT_TITLE_CLASS}>{title}</div>
        <div className="wow-heading text-2xl sm:text-4xl font-extrabold text-white flex flex-col items-center justify-center gap-1.5 drop-shadow-[0_4px_14px_rgba(0,0,0,0.9)]">
          <div>
            {sigGame.roundLabel}
            {sigGame.seriesGameCount &&
            sigGame.seriesGameCount > 1 &&
            sigGame.gameNumber
              ? ` \u2022 Game ${sigGame.gameNumber}`
              : ""}
          </div>
          <div className="inline-flex items-center justify-center gap-2.5 flex-wrap">
            <span>vs.</span>
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              {sigGame.opponentTeamLogoUrl && (
                <img
                  src={sigGame.opponentTeamLogoUrl}
                  alt={sigGame.opponentTeam}
                  className="w-8 h-8 sm:w-9 sm:h-9 object-contain shrink-0"
                />
              )}
              <span>{sigGame.opponentTeam}</span>
            </span>
          </div>
        </div>
        <div className="text-base sm:text-xl font-bold text-[#e8e5d8] tabular-nums">
          {sigGame.scoreline} ({sigGame.durationText}) {"\u2022"}{" "}
          <span className="text-[#f0c020]">{primarySigTag}</span>
        </div>
      </div>
    ),
  };
}

function HighlightKindIcon({ kind }: { kind: RunbackHighlightKind }) {
  switch (kind) {
    case "bloodiest":
    case "multikill":
    case "damage":
      return <Flame className="w-4 h-4 shrink-0" />;
    case "fastest":
    case "quick":
    case "steal":
      return <Zap className="w-4 h-4 shrink-0" />;
    case "longest":
    case "marathon":
      return <Clock className="w-4 h-4 shrink-0" />;
    case "clincher":
      return <Trophy className="w-4 h-4 shrink-0" />;
    case "comeback":
    case "laning":
      return <TrendingUp className="w-4 h-4 shrink-0" />;
    case "decider":
    case "solokills":
      return <Swords className="w-4 h-4 shrink-0" />;
    case "clinical":
    case "deathless":
      return <Shield className="w-4 h-4 shrink-0" />;
    case "pentakill":
      return <Sparkles className="w-4 h-4 shrink-0" />;
    case "playmaking":
    case "kp":
      return <Users className="w-4 h-4 shrink-0" />;
    case "upset":
    case "standout":
    default:
      return <Award className="w-4 h-4 shrink-0" />;
  }
}

function buildOtherHighlightsBeat(params: {
  id: string;
  mode?: "team" | "player";
  sigGame: TeamRunbackSignatureGame | null;
  records: RunbackRecordCalloutDetail[];
  fallbackChamps: string[];
}): FlashbackBeat | null {
  const { id, mode = "team", sigGame, records, fallbackChamps } = params;
  const distinct = records.filter((rec) => {
    if (!sigGame) return true;
    const sameSeries = sigGame.seriesKey === rec.seriesKey;
    const sameGame =
      !sigGame.gameNumber ||
      !rec.gameNumber ||
      sigGame.gameNumber === rec.gameNumber;
    return !(sameSeries && sameGame);
  });
  if (distinct.length === 0) return null;

  const beatTitle =
    distinct.length === 1
      ? "Another Highlight-Worthy Game"
      : "Other Highlight-Worthy Games";

  let backdrop: React.ReactNode;
  if (mode === "player") {
    const uniqChamps = [
      ...new Set(
        distinct
          .map((d) => d.champions?.[0])
          .filter((c): c is string => Boolean(c))
      ),
    ];
    const primaryChamp = uniqChamps[0] ?? fallbackChamps[0] ?? null;
    const secondaryChamp = uniqChamps[1] ?? null;
    backdrop = secondaryChamp ? (
      <DuoChampionBackdrop primary={primaryChamp} secondary={secondaryChamp} />
    ) : (
      <SingleChampionBackdrop champion={primaryChamp} />
    );
  } else {
    const firstChamps =
      distinct[0].champions && distinct[0].champions.length > 0
        ? distinct[0].champions
        : fallbackChamps;
    backdrop = <FiveChampionMosaicBackdrop champions={firstChamps} />;
  }

  return {
    id,
    durationMs: 7000 + (distinct.length - 1) * 2000,
    backdropKey: `other-${mode}-${distinct[0].seriesKey}-${distinct[0].gameNumber ?? 0}`,
    backdrop,
    content: (
      <div className="space-y-3.5 max-w-xl mx-auto w-full">
        <div className={BEAT_TITLE_CLASS}>{beatTitle}</div>
        <div className="space-y-2.5">
          {distinct.map((rec, i) => (
            <div
              key={`${rec.kind}-${rec.seriesKey}-${rec.gameNumber ?? 0}-${i}`}
              style={{ animationDelay: `${i * 160}ms` }}
              className="runback-chip-stagger rounded-xl border border-[#f0c020]/35 bg-[#0b1711]/84 px-5 py-3.5 max-w-md mx-auto space-y-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.55)]"
            >
              <div className="inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-extrabold uppercase tracking-[0.16em] text-[#f0c020]">
                <HighlightKindIcon kind={rec.kind} />
                <span>{rec.title}</span>
              </div>
              <div className="space-y-1">
                <div className="text-sm sm:text-base font-bold text-white leading-snug">
                  {rec.metricText}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs sm:text-sm font-bold text-[#d8d5c8]">
                  <span>
                    {rec.roundLabel ? rec.roundLabel : ""}
                    {rec.seriesGameCount &&
                    rec.seriesGameCount > 1 &&
                    rec.gameNumber
                      ? `${rec.roundLabel ? " " : ""}Game ${rec.gameNumber}`
                      : ""}
                    {rec.roundLabel ||
                    (rec.seriesGameCount &&
                      rec.seriesGameCount > 1 &&
                      rec.gameNumber)
                      ? " vs."
                      : "vs."}
                  </span>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    {rec.opponentTeamLogoUrl && (
                      <img
                        src={rec.opponentTeamLogoUrl}
                        alt={rec.opponentTeam}
                        className="w-5 h-5 object-contain shrink-0"
                      />
                    )}
                    <span className="text-white">{rec.opponentTeam}</span>
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
  };
}

export function RunbackFlashbackSequence(props: RunbackFlashbackSequenceProps) {
  const { onComplete } = props;
  const [beatIndex, setBeatIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [beatEnteredWhilePaused, setBeatEnteredWhilePaused] = useState(false);
  const remainingMsRef = useRef<number>(0);
  const beatStartedAtRef = useRef<number>(0);
  const timedBeatIndexRef = useRef<number>(-1);

  // Preload all front-face splashes, logos, opponent logos, and game mosaic splashes
  const preloadUrls = useMemo(() => {
    const urls: (string | null | undefined)[] = [];
    if (props.mode === "player") {
      const { player, team } = props;
      const roleMeta = getRoleMeta(player.role as LeagueRole);
      urls.push(
        player.leagueLogoUrl,
        player.divisionLogoUrl,
        player.teamLogoUrl,
        roleMeta.icon,
        player.bestGame?.opponentTeamLogoUrl,
        player.bestGame?.champion
          ? getChampionCenteredSplashUrl(player.bestGame.champion)
          : null,
        player.signatureChampion.name
          ? getChampionCenteredSplashUrl(player.signatureChampion.name)
          : null,
        player.secondarySignatureChampion?.name
          ? getChampionCenteredSplashUrl(player.secondarySignatureChampion.name)
          : null
      );
      if (team) {
        urls.push(team.logoUrl, team.signatureGame?.opponentTeamLogoUrl);
        for (const c of team.signatureGame?.champions ?? []) {
          urls.push(getChampionCenteredSplashUrl(c));
        }
        for (const st of team.starters.slice(0, 5)) {
          if (st.signatureChampionName) {
            urls.push(getChampionCenteredSplashUrl(st.signatureChampionName));
          }
          urls.push(getRoleMeta(st.role as LeagueRole).icon);
        }
      }
      if (props.ddVersion && player.flashback?.championPoolSummary) {
        for (const c of player.flashback.championPoolSummary.champions) {
          urls.push(getChampionIconUrl(c.name, props.ddVersion));
        }
        for (const b of player.flashback.championPoolSummary.bannedChamps ?? []) {
          urls.push(getChampionIconUrl(b.name, props.ddVersion));
        }
      }
    } else {
      const { team } = props;
      urls.push(
        team.leagueLogoUrl,
        team.divisionLogoUrl,
        team.logoUrl,
        team.signatureGame?.opponentTeamLogoUrl
      );
      for (const c of team.signatureGame?.champions ?? []) {
        urls.push(getChampionCenteredSplashUrl(c));
      }
      for (const rec of team.flashback?.recordCalloutDetails ?? []) {
        urls.push(rec.opponentTeamLogoUrl);
        for (const c of rec.champions ?? []) {
          urls.push(getChampionCenteredSplashUrl(c));
        }
      }
      for (const st of team.starters.slice(0, 5)) {
        if (st.signatureChampionName) {
          urls.push(getChampionCenteredSplashUrl(st.signatureChampionName));
        }
        urls.push(getRoleMeta(st.role as LeagueRole).icon);
      }
    }
    return urls;
  }, [props]);

  usePreloadCardAssets(preloadUrls);

  const beats = useMemo<FlashbackBeat[]>(() => {
    const out: FlashbackBeat[] = [];
    const ddVer = props.ddVersion ?? "16.24.1";

    if (props.mode === "player") {
      const { player, team } = props;
      const roleMeta = getRoleMeta(player.role as LeagueRole);
      const isChampion = player.edition === "champion";
      const isRunnerUp = player.edition === "runner_up";
      const duoBackdrop = (
        <DuoChampionBackdrop
          primary={player.signatureChampion.name}
          secondary={player.secondarySignatureChampion?.name}
        />
      );

      // Beat 1: Season Curtain (trimmed timing + division color grade)
      out.push({
        id: "curtain",
        durationMs: 5500,
        backdropKey: "curtain",
        backdrop: (
          <DivisionCurtainBackdrop
            themeKey={player.divisionThemeKey}
            divisionName={player.divisionName}
            divisionThemes={props.divisionThemes}
          />
        ),
        content: (
          <div className="space-y-6">
            <div className="space-y-1.5">
              <div className="wow-heading text-xl sm:text-2xl font-extrabold text-white tracking-tight inline-flex items-center justify-center gap-2.5 max-w-full">
                {player.leagueLogoUrl && (
                  <img
                    src={player.leagueLogoUrl}
                    alt={player.leagueName}
                    className="w-8 h-8 sm:w-9 sm:h-9 object-contain shrink-0 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]"
                  />
                )}
                <span>{player.leagueName}</span>
              </div>
              <div className="text-xs sm:text-sm font-extrabold uppercase tracking-[0.2em] text-[#a6a89e]">
                {player.seasonName} {"\u2022"} {player.divisionName}
              </div>
            </div>

            <div className="flex flex-col items-center justify-center gap-2">
              <div className="inline-flex items-center justify-center gap-2.5 max-w-full">
                <img
                  src={roleMeta.icon}
                  alt={roleMeta.label}
                  className="w-9 h-9 sm:w-11 sm:h-11 object-contain shrink-0 drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)]"
                />
                <span className="wow-heading text-3xl sm:text-5xl font-extrabold text-white leading-tight">
                  {player.displayName}
                </span>
              </div>
              {player.teamName && (
                <div className="inline-flex items-center justify-center gap-2.5 max-w-full">
                  {player.teamLogoUrl ? (
                    <img
                      src={player.teamLogoUrl}
                      alt={player.teamName}
                      className="w-8 h-8 sm:w-10 sm:h-10 object-contain shrink-0 drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)]"
                    />
                  ) : player.isSub ? (
                    <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#0b1911]/90 border border-[#5a916f] inline-flex items-center justify-center shrink-0">
                      <User className="w-4 h-4 sm:w-5 sm:h-5 text-[#d8e9dd]" />
                    </span>
                  ) : null}
                  <span className="wow-heading text-2xl sm:text-4xl font-extrabold text-[#f5f2e6] leading-tight">
                    {player.teamName}
                  </span>
                </div>
              )}
            </div>

            {team ? (
              <div className="inline-flex items-center justify-center gap-2 px-4 py-1.5 rounded-full border border-white/15 bg-black/45 text-base sm:text-lg font-extrabold text-[#e8e5d8] tabular-nums">
                {isChampion && (
                  <Trophy className="w-5 h-5 text-[#f0c020] shrink-0" />
                )}
                {isRunnerUp && (
                  <Medal className="w-5 h-5 text-[#cbd5e1] shrink-0" />
                )}
                <span>{formatTeamCurtainSummary(team, player.games)}</span>
              </div>
            ) : player.isSub ? (
              <div className="inline-flex items-center justify-center gap-2 px-4 py-1.5 rounded-full border border-white/15 bg-black/45 text-base sm:text-lg font-extrabold text-[#e8e5d8] tabular-nums">
                <span>
                  Substitute {"\u2022"}{" "}
                  {player.games === 1
                    ? "1 Game Played"
                    : `${player.games} Games Played`}
                </span>
              </div>
            ) : null}
          </div>
        ),
      });

      // Beat 2: Key Stats (4 best non-overlapping stat pills)
      const playerKeyPills =
        player.flashback?.keyStatPills &&
        player.flashback.keyStatPills.length > 0
          ? player.flashback.keyStatPills.slice(0, 4)
          : [
              ...player.coreStats.slice(0, 3),
              {
                label: player.moneyballStat.label,
                value: player.moneyballStat.value,
                subtext: player.moneyballStat.deltaText,
              },
            ].slice(0, 4);

      out.push({
        id: "stats",
        durationMs: 9500,
        backdropKey: "player-duo",
        backdrop: duoBackdrop,
        content: (
          <div className="space-y-3.5 sm:space-y-5 w-full max-w-2xl mx-auto">
            <div className={BEAT_TITLE_CLASS}>Key Stats</div>
            <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
              {playerKeyPills.map((chip, i) => (
                <div
                  key={chip.label}
                  style={{ animationDelay: `${i * 160}ms` }}
                  className="runback-chip-stagger rounded-xl border border-white/15 bg-[#0c1712]/82 px-2.5 py-2.5 sm:px-4 sm:py-4 text-center shadow-[0_10px_28px_rgba(0,0,0,0.55)]"
                >
                  <div className="inline-flex items-center justify-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs font-extrabold uppercase tracking-wider text-[#b7c9bd]">
                    {getStatIcon(chip.label)}
                    <span>{chip.label}</span>
                  </div>
                  <div
                    className={`wow-heading font-extrabold text-white mt-0.5 sm:mt-1 leading-snug break-words ${
                      chip.value.length > 10
                        ? "text-sm sm:text-2xl"
                        : "text-lg sm:text-2xl"
                    }`}
                  >
                    {chip.value}
                  </div>
                  {chip.subtext && (
                    <div className="text-[11px] sm:text-sm text-[#d5e3d9] mt-0.5 leading-snug">
                      {chip.subtext}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ),
      });

      // Beat 3: Champion Pool (icons + play counts + positive records + notable ban rates)
      const playerPool = player.flashback?.championPoolSummary;
      const poolEntries: {
        name: string;
        games: number;
        wins: number;
        winRate: number;
        banPct?: number;
      }[] = [];
      if (playerPool) {
        const banByLower = new Map(
          (playerPool.bannedChamps ?? []).map((b) => [b.name.toLowerCase(), b])
        );
        const addedLower = new Set<string>();
        // Put banned-only signature champs first if they were banned >= 40%
        for (const c of playerPool.champions.slice(0, 6)) {
          const lower = c.name.toLowerCase();
          addedLower.add(lower);
          const ban = banByLower.get(lower);
          poolEntries.push({
            ...c,
            banPct: ban?.pct,
          });
        }
        for (const b of playerPool.bannedChamps ?? []) {
          const lower = b.name.toLowerCase();
          if (addedLower.has(lower)) continue;
          addedLower.add(lower);
          poolEntries.unshift({
            name: b.name,
            games: 0,
            wins: 0,
            winRate: 0,
            banPct: b.pct,
          });
        }
      }
      const displayPool = poolEntries.slice(0, 6);
      if (displayPool.length > 0) {
        out.push({
          id: "player_champ_pool",
          durationMs: 8500,
          backdropKey: "player-duo",
          backdrop: duoBackdrop,
          content: (
            <div className="space-y-3.5 sm:space-y-4 w-full max-w-xl mx-auto">
              <div className={BEAT_TITLE_CLASS}>Champion Pool</div>
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                {displayPool.map((c, i) => {
                  const losses = Math.max(0, c.games - c.wins);
                  const isPositive = c.games > 0 && c.wins >= losses;
                  const gamesText =
                    c.games === 1 ? "1 game" : `${c.games} games`;
                  return (
                    <div
                      key={c.name}
                      style={{ animationDelay: `${i * 120}ms` }}
                      className="runback-chip-stagger rounded-xl border border-white/15 bg-[#0b1711]/84 px-3 py-2.5 flex items-center gap-2.5 text-left shadow-[0_8px_20px_rgba(0,0,0,0.5)]"
                    >
                      <img
                        src={getChampionIconUrl(c.name, ddVer)}
                        alt={c.name}
                        className="w-9 h-9 rounded-lg border border-white/25 object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-extrabold text-sm sm:text-base text-white truncate leading-tight">
                          {c.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs font-bold tabular-nums mt-0.5">
                          {c.games > 0 && (
                            <span className="text-[#c8d8ce]">{gamesText}</span>
                          )}
                          {isPositive && (
                            <span className="text-[#7cd438]">
                              {c.wins}W-{losses}L
                            </span>
                          )}
                          {c.banPct !== undefined && (
                            <span className="text-[#c084fc]">
                              {c.banPct}% banned
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ),
        });
      }

      // Beat 4: Player Primary Superlative (color-coded matching card, no kicker)
      if (player.superlative) {
        out.push({
          id: "player_primary_sup",
          durationMs: 6500,
          backdropKey: "player-duo",
          backdrop: duoBackdrop,
          content: <PrimarySuperlativeContent sup={player.superlative} />,
        });
      }

      // Beat 5: Player Secondary Superlatives (all together, color-coded matching card)
      const playerSecSups = player.secondarySuperlatives ?? [];
      if (playerSecSups.length > 0) {
        out.push({
          id: "player_secondary_sups",
          durationMs: 5500 + playerSecSups.length * 1500,
          backdropKey: "player-duo",
          backdrop: duoBackdrop,
          content: (
            <SecondarySuperlativesContent superlatives={playerSecSups} />
          ),
        });
      }

      // Beat 6: Standout Game Moment (when pop-off worthy)
      if (player.bestGame?.isPopOffWorthy) {
        const bg = player.bestGame;
        out.push({
          id: "popoff",
          durationMs: 7500,
          backdropKey: `popoff-${bg.champion}`,
          backdrop: <SingleChampionBackdrop champion={bg.champion} />,
          content: (
            <div className="space-y-4">
              <div className={BEAT_TITLE_CLASS}>Standout Game</div>
              <div className="flex flex-wrap items-center justify-center gap-2 text-lg sm:text-2xl font-extrabold text-[#e8e5d8]">
                <span>
                  {bg.roundLabel}
                  {bg.seriesGameCount &&
                  bg.seriesGameCount > 1 &&
                  bg.gameNumber
                    ? ` \u2022 Game ${bg.gameNumber}`
                    : ""}{" "}
                  vs.
                </span>
                {bg.opponentTeamLogoUrl && (
                  <img
                    src={bg.opponentTeamLogoUrl}
                    alt={bg.opponentTeam}
                    className="w-7 h-7 sm:w-8 sm:h-8 object-contain shrink-0 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]"
                  />
                )}
                <span className="text-white">{bg.opponentTeam}</span>
              </div>
              <div className="wow-heading text-4xl sm:text-6xl font-extrabold text-white tabular-nums drop-shadow-[0_4px_16px_rgba(0,0,0,0.9)]">
                {bg.kills} / {bg.deaths} / {bg.assists}{" "}
                <span className="text-2xl sm:text-4xl text-[#f0c020]">
                  ({bg.win ? "W" : "L"})
                </span>
              </div>
              <div className="text-base sm:text-xl font-bold text-[#f5f2e6]">
                {bg.champion} {"\u2022"}{" "}
                <span className="text-[#f0c020]">{bg.highlightLabel}</span>
              </div>
            </div>
          ),
        });
      }

      // Beat 7: Other Highlight-Worthy Games for the player
      const playerOtherHighlightsBeat = buildOtherHighlightsBeat({
        id: "player_other_highlights",
        mode: "player",
        sigGame: null,
        records: player.flashback?.otherPlayerHighlights ?? [],
        fallbackChamps: [player.signatureChampion.name],
      });
      if (playerOtherHighlightsBeat) {
        out.push(playerOtherHighlightsBeat);
      }

      // Final Beat: Reveal Cue
      out.push({
        id: "reveal_cue",
        durationMs: 2400,
        content: (
          <div className="space-y-4">
            <RankrLogoIcon className="w-14 h-12 text-[#f0c020] mx-auto drop-shadow-[0_4px_16px_rgba(0,0,0,0.9)]" />
            <div className="wow-heading text-2xl sm:text-4xl font-extrabold text-white">
              {team ? "Now loading your cards..." : "Now loading your card..."}
            </div>
          </div>
        ),
      });
    } else {
      const { team } = props;
      const isChampion = team.edition === "champion";
      const isRunnerUp = team.edition === "runner_up";
      const starterChamps = getStarterMosaicChamps(team.starters);
      const teamMosaicBackdrop = (
        <FiveChampionMosaicBackdrop champions={starterChamps} />
      );

      // Beat 1: Team Season Curtain (trimmed timing + division color grade)
      out.push({
        id: "team_curtain",
        durationMs: 5500,
        backdropKey: "curtain",
        backdrop: (
          <DivisionCurtainBackdrop
            themeKey={team.divisionThemeKey}
            divisionName={team.divisionName}
            divisionThemes={props.divisionThemes}
          />
        ),
        content: (
          <div className="space-y-6">
            <div className="space-y-1.5">
              <div className="wow-heading text-xl sm:text-2xl font-extrabold text-white tracking-tight inline-flex items-center justify-center gap-2.5 max-w-full">
                {team.leagueLogoUrl && (
                  <img
                    src={team.leagueLogoUrl}
                    alt={team.leagueName}
                    className="w-8 h-8 sm:w-9 sm:h-9 object-contain shrink-0 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]"
                  />
                )}
                <span>{team.leagueName}</span>
              </div>
              <div className="text-xs sm:text-sm font-extrabold uppercase tracking-[0.2em] text-[#a6a89e]">
                {team.seasonName} {"\u2022"} {team.divisionName}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3.5">
              {team.logoUrl && (
                <img
                  src={team.logoUrl}
                  alt={team.teamName}
                  className="w-12 h-12 sm:w-14 sm:h-14 object-contain shrink-0 drop-shadow-[0_3px_12px_rgba(0,0,0,0.9)]"
                />
              )}
              <div className="wow-heading text-3xl sm:text-5xl font-extrabold text-white">
                {team.teamName}
              </div>
            </div>

            <div className="inline-flex items-center justify-center gap-2 px-4 py-1.5 rounded-full border border-white/15 bg-black/45 text-base sm:text-lg font-extrabold text-[#e8e5d8] tabular-nums">
              {isChampion && (
                <Trophy className="w-5 h-5 text-[#f0c020] shrink-0" />
              )}
              {isRunnerUp && (
                <Medal className="w-5 h-5 text-[#cbd5e1] shrink-0" />
              )}
              <span>{formatTeamCurtainSummary(team)}</span>
            </div>
          </div>
        ),
      });

      // Beat 2: Roster Spotlight
      if (team.starters.length > 0) {
        const playerByKey = new Map(
          (props.rosterPlayers ?? []).map((p) => [p.playerKey, p])
        );
        const orderedStarters = [...team.starters]
          .sort(
            (a, b) =>
              (CANONICAL_ROLE_ORDER[a.role.toLowerCase()] ?? 9) -
              (CANONICAL_ROLE_ORDER[b.role.toLowerCase()] ?? 9)
          )
          .slice(0, 5);

        out.push({
          id: "team_roster",
          durationMs: 10500,
          backdropKey: "team-mosaic",
          backdrop: teamMosaicBackdrop,
          content: (
            <div className="space-y-3 w-full max-w-xl mx-auto">
              <div className={BEAT_TITLE_CLASS}>Roster</div>
              <div className="space-y-1.5">
                {orderedStarters.map((st, i) => {
                  const rm = getRoleMeta(st.role as LeagueRole);
                  const p = playerByKey.get(st.playerKey);
                  const hasCuratedSuperlative = Boolean(
                    p && p.superlative.id !== "consistency_is_key"
                  );

                  let badgeTitle: string;
                  let badgeSub: string | null = null;
                  let badgeColor = "#f0c020";
                  let badgeIcon: React.ReactNode;

                  if (hasCuratedSuperlative && p) {
                    badgeTitle = p.superlative.title;
                    badgeSub = p.superlative.proof;
                    badgeColor = getSuperlativeColor(p.superlative);
                    badgeIcon = (
                      <SuperlativeIcon
                        iconKey={p.superlative.iconKey}
                        className="w-3.5 h-3.5 shrink-0"
                      />
                    );
                  } else if (p) {
                    badgeTitle = `${p.moneyballStat.label}: ${p.moneyballStat.value}`;
                    const kdaVal = p.coreStats[0]?.value;
                    const sigName = p.signatureChampion?.name;
                    const parts: string[] = [];
                    if (
                      kdaVal &&
                      !p.moneyballStat.label.toLowerCase().includes("kda")
                    ) {
                      parts.push(`${kdaVal} KDA`);
                    }
                    if (sigName) {
                      parts.push(sigName);
                    }
                    badgeSub =
                      parts.length > 0
                        ? parts.join(" \u2022 ")
                        : p.moneyballStat.deltaText || null;
                    badgeIcon = getStatIcon(p.moneyballStat.label);
                  } else {
                    badgeTitle = st.signatureChampionName ?? rm.label;
                    badgeSub = st.signatureChampionName ? rm.label : null;
                    badgeIcon = (
                      <Award className="w-3.5 h-3.5 text-[#f0c020] shrink-0" />
                    );
                  }

                  return (
                    <div
                      key={st.playerKey}
                      style={{ animationDelay: `${i * 130}ms` }}
                      className="runback-chip-stagger rounded-xl border border-white/15 bg-[#0c1712]/84 px-2.5 sm:px-3.5 py-1.5 sm:py-2 flex flex-row items-center justify-between gap-2 sm:gap-3 text-left shadow-[0_8px_20px_rgba(0,0,0,0.5)]"
                    >
                      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0 max-w-[44%] sm:max-w-none">
                        <img
                          src={rm.icon}
                          alt={rm.label}
                          className="w-4 h-4 sm:w-5 sm:h-5 object-contain shrink-0"
                        />
                        <span className="wow-heading text-xs sm:text-base font-extrabold text-white truncate">
                          {st.displayName}
                        </span>
                      </div>
                      <div className="text-right min-w-0 flex-1">
                        <div
                          style={{ color: badgeColor }}
                          className="inline-flex items-center justify-end gap-1 sm:gap-1.5 text-[11px] sm:text-sm font-extrabold leading-tight max-w-full"
                        >
                          {badgeIcon}
                          <span className="truncate">{badgeTitle}</span>
                        </div>
                        {badgeSub && (
                          <div className="text-[10px] sm:text-xs text-[#d5e3d9] leading-snug truncate">
                            {badgeSub}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ),
        });
      }

      // Beat 3: Key Stats (4 best non-overlapping team stat pills)
      const teamKeyPills =
        team.flashback?.keyStatPills && team.flashback.keyStatPills.length > 0
          ? team.flashback.keyStatPills.slice(0, 4)
          : [
              ...team.coreStats.slice(0, 3),
              {
                label: team.moneyballStat.label,
                value: team.moneyballStat.value,
                subtext: team.moneyballStat.deltaText,
              },
            ].slice(0, 4);

      out.push({
        id: "team_stats",
        durationMs: 9500,
        backdropKey: "team-mosaic",
        backdrop: teamMosaicBackdrop,
        content: (
          <div className="space-y-3.5 sm:space-y-5 w-full max-w-2xl mx-auto">
            <div className={BEAT_TITLE_CLASS}>Key Stats</div>
            <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
              {teamKeyPills.map((chip, i) => (
                <div
                  key={chip.label}
                  style={{ animationDelay: `${i * 160}ms` }}
                  className="runback-chip-stagger rounded-xl border border-white/15 bg-[#0c1712]/82 px-2.5 py-2.5 sm:px-4 sm:py-4 text-center shadow-[0_10px_28px_rgba(0,0,0,0.55)]"
                >
                  <div className="inline-flex items-center justify-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs font-extrabold uppercase tracking-wider text-[#b7c9bd]">
                    {getStatIcon(chip.label)}
                    <span>{chip.label}</span>
                  </div>
                  <div
                    className={`wow-heading font-extrabold text-white mt-0.5 sm:mt-1 leading-snug break-words ${
                      chip.value.length > 10
                        ? "text-sm sm:text-2xl"
                        : "text-lg sm:text-2xl"
                    }`}
                  >
                    {chip.value}
                  </div>
                  {chip.subtext && (
                    <div className="text-[11px] sm:text-sm text-[#d5e3d9] mt-0.5 leading-snug">
                      {chip.subtext}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ),
      });

      // Beat 4: Team Primary Superlative (color-coded matching card, no kicker)
      if (team.superlative) {
        out.push({
          id: "team_primary_sup",
          durationMs: 6500,
          backdropKey: "team-mosaic",
          backdrop: teamMosaicBackdrop,
          content: <PrimarySuperlativeContent sup={team.superlative} />,
        });
      }

      // Beat 5: Team Secondary Superlatives (all together, color-coded matching card)
      const teamSecSups = team.secondarySuperlatives ?? [];
      if (teamSecSups.length > 0) {
        out.push({
          id: "team_secondary_sups",
          durationMs: 5500 + teamSecSups.length * 1500,
          backdropKey: "team-mosaic",
          backdrop: teamMosaicBackdrop,
          content: <SecondarySuperlativesContent superlatives={teamSecSups} />,
        });
      }

      // Beat 6: Most Memorable Game (quoted in flavor text)
      const teamSigBeat = buildSignatureGameBeat({
        id: "team_sig",
        title: "Most Memorable Game",
        sigGame: team.signatureGame,
        recordDetail: team.flashback?.recordCalloutDetail ?? null,
        fallbackChamps: starterChamps,
        durationMs: 7500,
      });
      if (teamSigBeat) {
        out.push(teamSigBeat);
      }

      // Beat 7: Other Highlight-Worthy Games (only if present; mosaic from first game)
      const allRecords =
        team.flashback?.recordCalloutDetails &&
        team.flashback.recordCalloutDetails.length > 0
          ? team.flashback.recordCalloutDetails
          : team.flashback?.recordCalloutDetail
          ? [team.flashback.recordCalloutDetail]
          : [];
      const otherHighlightsBeat = buildOtherHighlightsBeat({
        id: "team_other_highlights",
        sigGame: team.signatureGame,
        records: allRecords,
        fallbackChamps: starterChamps,
      });
      if (otherHighlightsBeat) {
        out.push(otherHighlightsBeat);
      }

      // Final Beat: Reveal Cue
      out.push({
        id: "team_reveal_cue",
        durationMs: 2400,
        content: (
          <div className="space-y-4">
            <RankrLogoIcon className="w-14 h-12 text-[#f0c020] mx-auto drop-shadow-[0_4px_16px_rgba(0,0,0,0.9)]" />
            <div className="wow-heading text-2xl sm:text-4xl font-extrabold text-white">
              Now loading your cards...
            </div>
          </div>
        ),
      });
    }

    return out;
  }, [props]);

  // Respect prefers-reduced-motion: skip straight to cards
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      onComplete();
    }
  }, [onComplete]);

  const currentBeat = beats[beatIndex];
  const prevBeatIndexRef = useRef(0);

  useEffect(() => {
    if (beatIndex !== prevBeatIndexRef.current) {
      prevBeatIndexRef.current = beatIndex;
      playBeatTickSfx();
    }
  }, [beatIndex]);

  // Auto-advance timer (pauses cleanly while preserving remaining beat duration)
  useEffect(() => {
    if (!currentBeat) {
      onComplete();
      return;
    }
    if (timedBeatIndexRef.current !== beatIndex) {
      remainingMsRef.current = currentBeat.durationMs;
      timedBeatIndexRef.current = beatIndex;
    }
    if (paused) return;

    beatStartedAtRef.current = Date.now();
    const waitMs = Math.max(50, remainingMsRef.current);
    const timer = window.setTimeout(() => {
      if (beatIndex + 1 >= beats.length) {
        onComplete();
      } else {
        setBeatIndex((i) => i + 1);
      }
    }, waitMs);
    return () => {
      window.clearTimeout(timer);
      const elapsed = Date.now() - beatStartedAtRef.current;
      remainingMsRef.current = Math.max(50, remainingMsRef.current - elapsed);
    };
  }, [beatIndex, beats.length, currentBeat, paused, onComplete]);

  function togglePause() {
    setPaused((prev) => {
      const next = !prev;
      if (!next) {
        setBeatEnteredWhilePaused(false);
      }
      return next;
    });
  }

  // Keyboard navigation (Space / Enter / ArrowRight advances, ArrowLeft goes back, P pauses, Escape skips)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onComplete();
      } else if (e.key === "p" || e.key === "P") {
        e.preventDefault();
        setPaused((prev) => {
          const next = !prev;
          if (!next) setBeatEnteredWhilePaused(false);
          return next;
        });
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (paused) setBeatEnteredWhilePaused(true);
        setBeatIndex((i) => Math.max(0, i - 1));
      } else if (e.key === " " || e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        if (beatIndex + 1 >= beats.length) {
          onComplete();
        } else {
          if (paused) setBeatEnteredWhilePaused(true);
          setBeatIndex((i) => i + 1);
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [beatIndex, beats.length, paused, onComplete]);

  function handleAdvance() {
    if (beatIndex + 1 >= beats.length) {
      onComplete();
    } else {
      if (paused) setBeatEnteredWhilePaused(true);
      setBeatIndex((i) => i + 1);
    }
  }

  if (!currentBeat) return null;

  return (
    <div
      role="region"
      aria-label="Season Runback Flashback"
      onClick={handleAdvance}
      className={`${
        props.exiting ? "runback-flashback-exit" : "runback-flashback-enter"
      } relative h-[480px] sm:h-[560px] lg:h-[min(640px,calc(100svh-160px))] lg:min-h-[540px] px-4 sm:px-8 py-4 sm:py-6 flex flex-col justify-between cursor-pointer select-none overflow-hidden rounded-2xl`}
    >
      {/* Crossfading Backdrops (deduplicated by backdropKey so identical consecutive beats stay steady) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        {(() => {
          const seen = new Set<string>();
          const layers: { key: string; node: React.ReactNode }[] = [];
          for (const b of beats) {
            if (!b.backdrop) continue;
            const k = b.backdropKey ?? b.id;
            if (seen.has(k)) continue;
            seen.add(k);
            layers.push({ key: k, node: b.backdrop });
          }
          const activeKey = currentBeat.backdrop
            ? currentBeat.backdropKey ?? currentBeat.id
            : null;
          return layers.map((layer) => (
            <div
              key={layer.key}
              className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
                layer.key === activeKey ? "opacity-100" : "opacity-0"
              }`}
            >
              {layer.node}
            </div>
          ));
        })()}
      </div>

      {/* Top Interactive Progress Pills + Skip Button */}
      <div className="relative z-10 flex items-center gap-3">
        <div className="flex-1 flex items-center gap-1.5">
          {beats.map((b, i) => (
            <button
              key={b.id}
              type="button"
              aria-label={`Go to step ${i + 1}`}
              onClick={(e) => {
                e.stopPropagation();
                if (paused) setBeatEnteredWhilePaused(true);
                setBeatIndex(i);
              }}
              className="flex-1 py-2 -my-2 group cursor-pointer focus:outline-none"
            >
              <div className="h-1.5 w-full rounded-full bg-white/15 group-hover:bg-white/30 overflow-hidden transition">
                {i < beatIndex ? (
                  <div className="h-full w-full bg-[#f0c020]" />
                ) : i === beatIndex ? (
                  <div
                    key={`${b.id}-${beatIndex}`}
                    style={
                      beatEnteredWhilePaused
                        ? { animation: "none", transform: "scaleX(0)" }
                        : {
                            animationDuration: `${b.durationMs}ms`,
                            animationPlayState: paused ? "paused" : "running",
                          }
                    }
                    className="runback-progress-fill h-full w-full bg-[#f0c020]"
                  />
                ) : null}
              </div>
            </button>
          ))}
        </div>

        {props.onToggleMute && (
          <button
            type="button"
            aria-label={props.muted ? "Unmute audio" : "Mute audio"}
            onClick={(e) => {
              e.stopPropagation();
              props.onToggleMute?.();
            }}
            className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-white/15 bg-black/45 hover:bg-black/70 hover:border-[#f0c020]/60 text-[#d5e3d9] hover:text-[#f0c020] transition shrink-0"
          >
            {props.muted ? (
              <VolumeX className="w-3.5 h-3.5 text-[#a6a89e]" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-[#f0c020]" />
            )}
          </button>
        )}

        <button
          type="button"
          aria-label={paused ? "Resume flashback" : "Pause flashback"}
          aria-pressed={paused}
          title={paused ? "Resume (P)" : "Pause (P)"}
          onClick={(e) => {
            e.stopPropagation();
            togglePause();
          }}
          className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-white/15 bg-black/45 hover:bg-black/70 hover:border-[#f0c020]/60 text-[#d5e3d9] hover:text-[#f0c020] transition shrink-0"
        >
          {paused ? (
            <Play className="w-3.5 h-3.5 text-[#f0c020]" />
          ) : (
            <Pause className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onComplete();
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/15 bg-black/45 hover:bg-black/70 hover:border-[#f0c020]/60 text-[11px] font-extrabold text-[#d5e3d9] hover:text-[#f0c020] transition shrink-0"
        >
          <span>Skip</span>
          <FastForward className="w-3 h-3" />
        </button>
      </div>

      {/* Centered Disappearing Beat Stage */}
      <div className="relative z-10 flex-1 flex items-center justify-center py-3 sm:py-7 text-center">
        <div
          key={`${currentBeat.id}-${beatIndex}`}
          style={
            beatEnteredWhilePaused
              ? { animation: "none", opacity: 1 }
              : {
                  animationDuration: `${currentBeat.durationMs}ms`,
                  animationPlayState: paused ? "paused" : "running",
                }
          }
          className="runback-beat-stage w-full"
        >
          {currentBeat.content}
        </div>
      </div>

      {/* Subtle Bottom Hint */}
      <div className="relative z-10 text-center text-[10px] font-bold uppercase tracking-[0.2em] text-[#8a948e] leading-relaxed">
        Tap to continue
      </div>
    </div>
  );
}
