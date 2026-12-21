"use client";

import React from "react";
import Link from "next/link";
import {
  Ban,
  Coins,
  Crosshair,
  Crown,
  Eye,
  Flame,
  Handshake,
  HelpCircle,
  Hourglass,
  ShieldCheck,
  Skull,
  Swords,
  Target,
  Zap,
} from "lucide-react";
import {
  getChampionCenteredSplashUrl,
  getChampionIconUrl,
} from "@/utils/riotApi";
import {
  championStatsHref,
  matchStatsHref,
  playerStatsHref,
  teamStatsHref,
} from "@/utils/statsLinks";
import type {
  RecordHolderEntry,
  SeasonRecordCard,
  SeasonRecordsScopeResult,
} from "@/utils/seasonRecords";

interface SeasonHighlightsMosaicProps {
  records: SeasonRecordsScopeResult;
  ddVersion: string;
  kpiCardStyle?: React.CSSProperties;
  selectedDivisionPrimaryColor?: string | null;
  selectedDivisionSlug?: string | null;
  scopeLabel?: string;
  seasonSlug?: string | null;
  basePath?: string;
}

function CreepScoreIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2.2L20.5 13.5L12 21.8L3.5 13.5L12 2.2ZM7.4 11.4L10.6 12.6L9.1 14.9L7.4 11.4ZM16.6 11.4L14.9 14.9L13.4 12.6L16.6 11.4ZM10.4 15.8L12 18.4L13.6 15.8H10.4Z"
      />
    </svg>
  );
}

type CardTone =
  | "gold"
  | "crimson"
  | "emerald"
  | "cyan"
  | "amber"
  | "violet"
  | "playful";

const TONE_STYLES: Record<
  CardTone,
  {
    card: string;
    label: string;
    value: string;
    ring: string;
  }
> = {
  gold: {
    card: "border-[#f0c020]/50 bg-gradient-to-br from-[#34270d]/95 via-[#1b160d]/95 to-[#0f1110]",
    label: "text-[#f5d56b]",
    value: "text-[#f0c020]",
    ring: "border-[#f0c020]/40",
  },
  crimson: {
    card: "border-[#ef4444]/45 bg-gradient-to-br from-[#3a1216]/95 via-[#1c1012]/95 to-[#0f1011]",
    label: "text-[#ffa49c]",
    value: "text-[#ff7b72]",
    ring: "border-[#ef4444]/40",
  },
  emerald: {
    card: "border-[#3a804d]/60 bg-gradient-to-br from-[#102e1d]/95 via-[#0e1b14]/95 to-[#0d1110]",
    label: "text-[#9be663]",
    value: "text-[#7cd438]",
    ring: "border-[#3a804d]/50",
  },
  cyan: {
    card: "border-[#00b8c9]/50 bg-gradient-to-br from-[#0b2932]/95 via-[#0e191e]/95 to-[#0d1112]",
    label: "text-[#7dd3fc]",
    value: "text-[#38bdf8]",
    ring: "border-[#00b8c9]/45",
  },
  amber: {
    card: "border-[#d97706]/50 bg-gradient-to-br from-[#2f1d0b]/95 via-[#1a140e]/95 to-[#0f1110]",
    label: "text-[#fcd34d]",
    value: "text-[#fbbf24]",
    ring: "border-[#d97706]/45",
  },
  violet: {
    card: "border-[#a855f7]/50 bg-gradient-to-br from-[#28123a]/95 via-[#171020]/95 to-[#0f1013]",
    label: "text-[#d8b4fe]",
    value: "text-[#c084fc]",
    ring: "border-[#a855f7]/45",
  },
  playful: {
    card: "border-[#eab308]/40 bg-gradient-to-br from-[#262111]/90 via-[#151613]/95 to-[#0f1110]",
    label: "text-[#fde047]",
    value: "text-[#facc15]",
    ring: "border-[#eab308]/35",
  },
};

interface MosaicTileSpec {
  key: string;
  kind: "penta" | "record";
  card?: SeasonRecordCard;
  icon: React.ReactNode;
  tone: CardTone;
  useSplash?: boolean;
  cornerNote?: string;
}

export function SeasonHighlightsMosaic({
  records,
  ddVersion,
  selectedDivisionSlug,
  seasonSlug,
  basePath = "/stats",
}: SeasonHighlightsMosaicProps) {
  const pHref = (playerKey: string) =>
    playerStatsHref(playerKey, basePath, seasonSlug);
  const tHref = (teamId: string) =>
    teamStatsHref(teamId, basePath, seasonSlug);
  const mHref = (seriesKey: string) =>
    matchStatsHref(seriesKey, basePath, seasonSlug);
  const cHref = (champ: string) =>
    championStatsHref(champ, basePath, seasonSlug, selectedDivisionSlug);

  const hasPentas = records.pentakills.length > 0;

  const renderHolderName = (h: RecordHolderEntry, isTall: boolean) => {
    const cls = isTall
      ? "font-extrabold text-base sm:text-lg text-white hover:text-[#f0c020] transition-colors leading-snug"
      : "font-extrabold text-sm text-[#f5f3ea] hover:text-[#f0c020] transition-colors leading-snug truncate";
    if (h.entityType === "player" && h.playerKey) {
      return (
        <Link href={pHref(h.playerKey)} prefetch={false} className={cls}>
          {h.name}
        </Link>
      );
    }
    if (h.entityType === "team" && h.teamId) {
      return (
        <Link href={tHref(h.teamId)} prefetch={false} className={cls}>
          {h.name}
        </Link>
      );
    }
    if (h.seriesKey) {
      return (
        <Link href={mHref(h.seriesKey)} prefetch={false} className={cls}>
          {h.name}
        </Link>
      );
    }
    return <span className={cls}>{h.name}</span>;
  };

  const renderPentaTile = (spanClass: string, isTall: boolean) => {
    const tone = TONE_STYLES.gold;
    const lead = records.pentakills[0];
    const splash = getChampionCenteredSplashUrl(lead.championName);
    const singlePenta = records.pentakills.length === 1;

    return (
      <div
        key="pentakills"
        className={`${spanClass} relative overflow-hidden rounded-md border ${tone.card} p-4 flex flex-col justify-between gap-3 shadow-md`}
      >
        <img
          src={splash}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover object-[50%_22%] opacity-55 brightness-110 saturate-115"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090c0b]/92 via-[#090c0b]/45 to-[#090c0b]/20"
        />

        <div className="relative flex items-center justify-between gap-2">
          <div
            className={`text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1.5 drop-shadow ${tone.label}`}
          >
            <Crown className="w-3.5 h-3.5 shrink-0" />
            <span>Pentakills</span>
          </div>
        </div>

        {singlePenta ? (
          <div className="relative space-y-1.5">
            <div
              className={`${
                isTall ? "text-2xl sm:text-3xl" : "text-xl"
              } font-black leading-none text-[#f0c020] drop-shadow tabular-nums`}
            >
              {lead.championName} ({records.pentakills.length})
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {lead.teamLogoUrl && (
                <img
                  src={lead.teamLogoUrl}
                  alt={lead.teamName}
                  className="w-5 h-5 object-contain shrink-0 drop-shadow"
                />
              )}
              <Link
                href={pHref(lead.playerKey)}
                prefetch={false}
                className="text-base sm:text-lg font-extrabold text-white hover:text-[#f0c020] transition-colors"
              >
                {lead.playerName}
              </Link>
              <span className="text-xs font-bold text-[#d6d3c4] tabular-nums">
                {lead.kills}/{lead.deaths}/{lead.assists}
              </span>
            </div>
            <div className="text-[11px] text-[#d6d3c4]">
              {lead.seriesKey ? (
                <Link
                  href={mHref(lead.seriesKey)}
                  prefetch={false}
                  className="hover:text-[#f0c020] transition-colors"
                >
                  {[
                    lead.opponentTeamName ? `vs ${lead.opponentTeamName}` : null,
                    lead.roundLabel,
                  ]
                    .filter(Boolean)
                    .join(" • ")}
                </Link>
              ) : (
                lead.roundLabel
              )}
            </div>
          </div>
        ) : (
          <div className="relative space-y-2">
            <div
              className={`${
                isTall ? "text-2xl sm:text-3xl" : "text-xl"
              } font-black leading-none text-[#f0c020] drop-shadow tabular-nums`}
            >
              {records.pentakills.length}
            </div>
            {records.pentakills.slice(0, 3).map((pk, i) => (
              <div
                key={`${pk.playerKey}-${pk.championName}-${i}`}
                className="flex items-center justify-between gap-2 text-xs bg-black/40 rounded px-2.5 py-1.5 border border-white/10"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {pk.teamLogoUrl && (
                    <img
                      src={pk.teamLogoUrl}
                      alt={pk.teamName}
                      className="w-4 h-4 object-contain shrink-0"
                    />
                  )}
                  <Link
                    href={pHref(pk.playerKey)}
                    prefetch={false}
                    className="font-extrabold text-white hover:text-[#f0c020] truncate"
                  >
                    {pk.playerName}
                  </Link>
                  <Link
                    href={cHref(pk.championName)}
                    prefetch={false}
                    className="text-[#f5d56b] hover:text-[#f0c020] font-semibold truncate"
                  >
                    {pk.championName}
                  </Link>
                </div>
                <div className="text-[11px] text-[#d6d3c4] shrink-0 tabular-nums">
                  {pk.seriesKey ? (
                    <Link
                      href={mHref(pk.seriesKey)}
                      prefetch={false}
                      className="hover:text-[#f0c020]"
                    >
                      {pk.kills}/{pk.deaths}/{pk.assists}
                      {pk.roundLabel ? ` • ${pk.roundLabel}` : ""}
                    </Link>
                  ) : (
                    `${pk.kills}/${pk.deaths}/${pk.assists}`
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderRecordTile = (
    spec: MosaicTileSpec,
    spanClass: string,
    isTall: boolean
  ) => {
    const card = spec.card!;
    const primary = card.holders[0];
    const isTied = card.holders.length > 1;
    const uniqueEntityKeys = new Set(
      card.holders.map((h) =>
        h.entityType === "team" ? (h.teamId ?? h.name) : (h.playerKey ?? h.name)
      )
    );
    const sameEntityTie = isTied && uniqueEntityKeys.size === 1;
    const tiedChampions = card.holders
      .map((h) => h.championName)
      .filter((c): c is string => Boolean(c));
    const tiedTooltip = card.holders
      .map((h) => (h.championName ? `${h.name} (${h.championName})` : h.name))
      .join(", ");
    const tone = TONE_STYLES[spec.tone];
    const splash =
      !isTied && spec.useSplash && primary.championName
        ? getChampionCenteredSplashUrl(primary.championName)
        : null;

    const showSquareIcon = !isTied && !splash && Boolean(primary.championName);
    const metaLine = isTied
      ? null
      : card.id === "most_target_banned" && primary.championName
        ? null
        : card.id === "bloodiest_game"
        ? [primary.detail, primary.roundLabel].filter(Boolean).join(" • ")
        : primary.entityType === "player"
        ? [
            primary.opponentTeamName ? `vs ${primary.opponentTeamName}` : null,
            primary.roundLabel,
          ]
            .filter(Boolean)
            .join(" • ")
        : [primary.detail, primary.roundLabel].filter(Boolean).join(" • ");

    return (
      <div
        key={spec.key}
        className={`${spanClass} relative overflow-hidden rounded-md border ${tone.card} ${
          isTall ? "p-4" : "p-3.5"
        } flex flex-col justify-between gap-2 shadow-md`}
      >
        {splash &&
          (isTall ? (
            <>
              <img
                src={splash}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 w-full h-full object-cover object-[50%_22%] opacity-55 brightness-110 saturate-115"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090c0b]/92 via-[#090c0b]/45 to-[#090c0b]/20"
              />
            </>
          ) : (
            <>
              <img
                src={splash}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-[68%] h-full object-cover object-[50%_22%] opacity-60 brightness-110 saturate-115"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0b0f0e] via-[#0b0f0e]/75 via-45% to-[#0b0f0e]/10"
              />
            </>
          ))}

        {/* Top Header */}
        <div className="relative flex items-center justify-between gap-1.5">
          <div
            className={`text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1.5 drop-shadow leading-tight ${tone.label}`}
          >
            <span className="shrink-0">{spec.icon}</span>
            <span>{card.title}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {spec.cornerNote && (
              <span className="px-1.5 py-0.5 rounded bg-black/50 border border-white/10 text-[10px] font-semibold text-[#d6d3c4]">
                {spec.cornerNote}
              </span>
            )}
          </div>
        </div>

        {/* Middle Focal Content */}
        <div
          className={`relative flex items-end justify-between gap-2.5 min-w-0 ${
            isTall ? "mt-auto pt-4" : ""
          }`}
        >
          <div className="min-w-0 space-y-1 flex-1">
            <div
              className={`${
                isTall
                  ? "text-3xl sm:text-4xl"
                  : "text-xl sm:text-2xl"
              } font-black leading-none tabular-nums drop-shadow ${tone.value}`}
            >
              {card.valueDisplay}
              {isTied && (
                <span className="text-sm sm:text-base font-bold text-[#d6d3c4] ml-1.5">
                  ({card.holders.length} tied)
                </span>
              )}
            </div>

            {isTied && !sameEntityTie ? (
              <div className="min-w-0">
                <span
                  title={tiedTooltip}
                  className="text-sm font-extrabold text-white cursor-help underline decoration-dotted decoration-white/40 underline-offset-2"
                >
                  {primary.entityType === "team"
                    ? "Multiple Teams"
                    : "Multiple Players"}
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                {primary.teamLogoUrl && (
                  <img
                    src={primary.teamLogoUrl}
                    alt={primary.teamName ?? ""}
                    className={`${
                      isTall ? "w-5 h-5" : "w-4 h-4"
                    } object-contain shrink-0 drop-shadow`}
                  />
                )}
                {renderHolderName(primary, isTall)}
                {!isTied && splash && primary.championName && (
                  <Link
                    href={cHref(primary.championName)}
                    prefetch={false}
                    className="text-xs font-semibold text-[#d6d3c4] hover:text-[#f0c020] transition-colors"
                  >
                    ({primary.championName})
                  </Link>
                )}
              </div>
            )}

            {sameEntityTie &&
            card.id === "most_target_banned" &&
            tiedChampions.length > 0 ? (
              <div className="text-[11px] text-[#d6d3c4] leading-snug">
                {tiedChampions.map((champ, idx) => (
                  <React.Fragment key={champ}>
                    {idx > 0 ? ", " : ""}
                    <Link
                      href={cHref(champ)}
                      prefetch={false}
                      className="text-white font-bold hover:text-[#f0c020]"
                    >
                      {champ}
                    </Link>
                  </React.Fragment>
                ))}
                {primary.detail ? ` • ${primary.detail}` : ""}
              </div>
            ) : !isTied &&
              card.id === "most_target_banned" &&
              primary.championName ? (
              <div className="text-[11px] text-[#d6d3c4] leading-snug">
                <Link
                  href={cHref(primary.championName)}
                  prefetch={false}
                  className="text-white font-bold hover:text-[#f0c020]"
                >
                  {primary.championName}
                </Link>
                {primary.detail ? ` • ${primary.detail}` : ""}
              </div>
            ) : metaLine ? (
              <div className="text-[11px] text-[#d6d3c4] leading-snug">
                {primary.seriesKey ? (
                  <Link
                    href={mHref(primary.seriesKey)}
                    prefetch={false}
                    className="hover:text-[#f0c020] transition-colors"
                  >
                    {metaLine}
                  </Link>
                ) : (
                  metaLine
                )}
              </div>
            ) : null}
          </div>

          {showSquareIcon && primary.championName && (
            <Link
              href={cHref(primary.championName)}
              prefetch={false}
              className={`w-10 h-10 rounded border ${tone.ring} overflow-hidden shrink-0 hover:border-[#f0c020] transition shadow`}
            >
              <img
                src={getChampionIconUrl(primary.championName, ddVersion)}
                alt={primary.championName}
                className="w-full h-full object-cover"
              />
            </Link>
          )}
        </div>
      </div>
    );
  };

  // Build 3 mathematically flush 12-column bands (asymmetric, varied tall/wide/square ratios)
  const band1: MosaicTileSpec[] = [];
  if (hasPentas) {
    band1.push({
      key: "pentakills",
      kind: "penta",
      icon: <Crown className="w-3.5 h-3.5 shrink-0" />,
      tone: "gold",
      useSplash: true,
    });
  } else if (records.singleGameKills) {
    band1.push({
      key: "single_game_kills",
      kind: "record",
      card: records.singleGameKills,
      icon: <Crosshair className="w-3.5 h-3.5 shrink-0" />,
      tone: "crimson",
      useSplash: true,
    });
  }
  if (records.fastestWin) {
    band1.push({
      key: "fastest_win",
      kind: "record",
      card: records.fastestWin,
      icon: <Zap className="w-3.5 h-3.5 shrink-0" />,
      tone: "emerald",
    });
  }
  if (records.singleGameDpm) {
    band1.push({
      key: "single_game_dpm",
      kind: "record",
      card: records.singleGameDpm,
      icon: <Flame className="w-3.5 h-3.5 shrink-0" />,
      tone: "crimson",
      useSplash: true,
    });
  }
  if (records.mostTargetBanned) {
    band1.push({
      key: "most_target_banned",
      kind: "record",
      card: records.mostTargetBanned,
      icon: <Ban className="w-3.5 h-3.5 shrink-0" />,
      tone: "violet",
    });
  }

  const band2: MosaicTileSpec[] = [];
  if (hasPentas && records.singleGameKills) {
    band2.push({
      key: "single_game_kills",
      kind: "record",
      card: records.singleGameKills,
      icon: <Crosshair className="w-3.5 h-3.5 shrink-0" />,
      tone: "crimson",
      useSplash: true,
    });
  }
  if (records.singleGameSoloKills) {
    band2.push({
      key: "single_game_solo_kills",
      kind: "record",
      card: records.singleGameSoloKills,
      icon: <Swords className="w-3.5 h-3.5 shrink-0" />,
      tone: "gold",
      useSplash: true,
    });
  }
  if (records.singleGameAssists) {
    band2.push({
      key: "single_game_assists",
      kind: "record",
      card: records.singleGameAssists,
      icon: <Handshake className="w-3.5 h-3.5 shrink-0" />,
      tone: "cyan",
      useSplash: true,
    });
  }
  if (records.singleGameCspm) {
    band2.push({
      key: "single_game_cspm",
      kind: "record",
      card: records.singleGameCspm,
      icon: <CreepScoreIcon className="w-3.5 h-3.5 shrink-0" />,
      tone: "amber",
      useSplash: true,
    });
  }
  if (records.singleGameVspm) {
    band2.push({
      key: "single_game_vspm",
      kind: "record",
      card: records.singleGameVspm,
      icon: <Eye className="w-3.5 h-3.5 shrink-0" />,
      tone: "cyan",
      useSplash: true,
    });
  }

  const band3: MosaicTileSpec[] = [];
  if (records.singleGameGd15) {
    band3.push({
      key: "single_game_gd15",
      kind: "record",
      card: records.singleGameGd15,
      icon: <Coins className="w-3.5 h-3.5 shrink-0" />,
      tone: "emerald",
      useSplash: true,
    });
  }
  if (records.cleanestWin) {
    band3.push({
      key: "cleanest_win",
      kind: "record",
      card: records.cleanestWin,
      icon: <ShieldCheck className="w-3.5 h-3.5 shrink-0" />,
      tone: "emerald",
    });
  }
  if (records.bloodiestGame) {
    band3.push({
      key: "bloodiest_game",
      kind: "record",
      card: records.bloodiestGame,
      icon: <Skull className="w-3.5 h-3.5 shrink-0" />,
      tone: "crimson",
    });
  }
  if (records.longestGame) {
    band3.push({
      key: "longest_game",
      kind: "record",
      card: records.longestGame,
      icon: <Hourglass className="w-3.5 h-3.5 shrink-0" />,
      tone: "cyan",
    });
  }
  if (records.objectiveSteals) {
    band3.push({
      key: "objective_steals",
      kind: "record",
      card: records.objectiveSteals,
      icon: <Target className="w-3.5 h-3.5 shrink-0" />,
      tone: "gold",
    });
  }
  if (records.questionPings) {
    band3.push({
      key: "question_pings",
      kind: "record",
      card: records.questionPings,
      icon: <HelpCircle className="w-3.5 h-3.5 shrink-0" />,
      tone: "playful",
    });
  }

  if (band1.length === 0 && band2.length === 0 && band3.length === 0) {
    return null;
  }

  const getBand1Spans = (count: number): { span: string; tall: boolean }[] => {
    // 4 items: [5x2 left hero] [3x1 top-mid] [4x2 right hero] [3x1 bot-mid] => exact 12x2
    if (count === 4) {
      return [
        { span: "col-span-2 md:col-span-3 lg:col-span-5 lg:row-span-2", tall: true },
        { span: "col-span-1 md:col-span-3 lg:col-span-3", tall: false },
        { span: "col-span-2 md:col-span-3 lg:col-span-4 lg:row-span-2", tall: true },
        { span: "col-span-1 md:col-span-3 lg:col-span-3", tall: false },
      ];
    }
    if (count === 3) {
      return [
        { span: "col-span-2 md:col-span-3 lg:col-span-5 lg:row-span-2", tall: true },
        { span: "col-span-2 md:col-span-3 lg:col-span-7", tall: false },
        { span: "col-span-2 md:col-span-6 lg:col-span-7", tall: false },
      ];
    }
    if (count === 2) {
      return [
        { span: "col-span-2 md:col-span-3 lg:col-span-7 lg:row-span-2", tall: true },
        { span: "col-span-2 md:col-span-3 lg:col-span-5 lg:row-span-2", tall: true },
      ];
    }
    return [{ span: "col-span-2 md:col-span-6 lg:col-span-12", tall: true }];
  };

  const getBand2Spans = (count: number): { span: string; tall: boolean }[] => {
    // 5 items: [3x2 left tall] [5x1 top-mid] [4x1 top-right] [4x1 bot-mid] [5x1 bot-right] => staggered 12x2!
    if (count === 5) {
      return [
        { span: "col-span-2 md:col-span-3 lg:col-span-3 lg:row-span-2", tall: true },
        { span: "col-span-1 md:col-span-3 lg:col-span-5", tall: false },
        { span: "col-span-1 md:col-span-3 lg:col-span-4", tall: false },
        { span: "col-span-1 md:col-span-3 lg:col-span-4", tall: false },
        { span: "col-span-1 md:col-span-6 lg:col-span-5", tall: false },
      ];
    }
    if (count === 4) {
      return [
        { span: "col-span-1 md:col-span-3 lg:col-span-4", tall: false },
        { span: "col-span-1 md:col-span-3 lg:col-span-3", tall: false },
        { span: "col-span-1 md:col-span-3 lg:col-span-2", tall: false },
        { span: "col-span-1 md:col-span-3 lg:col-span-3", tall: false },
      ];
    }
    if (count === 3) {
      return [
        { span: "col-span-1 md:col-span-2 lg:col-span-5", tall: false },
        { span: "col-span-1 md:col-span-2 lg:col-span-4", tall: false },
        { span: "col-span-2 md:col-span-2 lg:col-span-3", tall: false },
      ];
    }
    if (count === 2) {
      return [
        { span: "col-span-1 md:col-span-3 lg:col-span-5", tall: false },
        { span: "col-span-1 md:col-span-3 lg:col-span-7", tall: false },
      ];
    }
    return [{ span: "col-span-2 md:col-span-6 lg:col-span-12", tall: false }];
  };

  const getBand3Spans = (count: number): { span: string; tall: boolean }[] => {
    // 6 items: [5x1 top-left] [4x1 top-mid] [3x2 right tall] [3x1] [3x1] [3x1] => exact 12x2!
    if (count === 6) {
      return [
        { span: "col-span-2 md:col-span-3 lg:col-span-5", tall: false },
        { span: "col-span-1 md:col-span-3 lg:col-span-4", tall: false },
        { span: "col-span-1 md:col-span-3 lg:col-span-3 lg:row-span-2", tall: true },
        { span: "col-span-1 md:col-span-3 lg:col-span-3", tall: false },
        { span: "col-span-1 md:col-span-3 lg:col-span-3", tall: false },
        { span: "col-span-2 md:col-span-3 lg:col-span-3", tall: false },
      ];
    }
    if (count === 5) {
      return [
        { span: "col-span-2 md:col-span-3 lg:col-span-5", tall: false },
        { span: "col-span-1 md:col-span-3 lg:col-span-4", tall: false },
        { span: "col-span-1 md:col-span-3 lg:col-span-3 lg:row-span-2", tall: true },
        { span: "col-span-1 md:col-span-3 lg:col-span-4", tall: false },
        { span: "col-span-1 md:col-span-6 lg:col-span-5", tall: false },
      ];
    }
    if (count === 4) {
      return [
        { span: "col-span-1 md:col-span-3 lg:col-span-5", tall: false },
        { span: "col-span-1 md:col-span-3 lg:col-span-7", tall: false },
        { span: "col-span-1 md:col-span-3 lg:col-span-7", tall: false },
        { span: "col-span-1 md:col-span-3 lg:col-span-5", tall: false },
      ];
    }
    if (count === 3) {
      return [
        { span: "col-span-2 md:col-span-2 lg:col-span-5", tall: false },
        { span: "col-span-1 md:col-span-2 lg:col-span-4", tall: false },
        { span: "col-span-1 md:col-span-2 lg:col-span-3", tall: false },
      ];
    }
    if (count === 2) {
      return [
        { span: "col-span-1 md:col-span-3 lg:col-span-7", tall: false },
        { span: "col-span-1 md:col-span-3 lg:col-span-5", tall: false },
      ];
    }
    return [{ span: "col-span-2 md:col-span-6 lg:col-span-12", tall: false }];
  };

  const renderBand = (
    items: MosaicTileSpec[],
    spans: { span: string; tall: boolean }[]
  ) =>
    items.map((spec, idx) => {
      const cfg = spans[idx] ?? { span: "col-span-1 lg:col-span-3", tall: false };
      if (spec.kind === "penta") {
        return renderPentaTile(cfg.span, cfg.tall);
      }
      return renderRecordTile(spec, cfg.span, cfg.tall);
    });

  return (
    <div id="hall-of-fame" className="mb-6 space-y-3">
      {band1.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-6 lg:grid-cols-12 auto-rows-[minmax(112px,auto)] grid-flow-dense gap-3">
          {renderBand(band1, getBand1Spans(band1.length))}
        </div>
      )}
      {band2.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-6 lg:grid-cols-12 auto-rows-[minmax(112px,auto)] grid-flow-dense gap-3">
          {renderBand(band2, getBand2Spans(band2.length))}
        </div>
      )}
      {band3.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-6 lg:grid-cols-12 auto-rows-[minmax(112px,auto)] grid-flow-dense gap-3">
          {renderBand(band3, getBand3Spans(band3.length))}
        </div>
      )}
    </div>
  );
}
