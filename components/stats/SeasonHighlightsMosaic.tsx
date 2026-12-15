"use client";

import React from "react";
import Link from "next/link";
import {
  Ban,
  Clock,
  Coins,
  Crown,
  Eye,
  Flame,
  HelpCircle,
  ShieldCheck,
  Skull,
  Sparkles,
  Sword,
  Swords,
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
  kpiCardStyle: React.CSSProperties;
  selectedDivisionPrimaryColor?: string | null;
  selectedDivisionSlug?: string | null;
  scopeLabel: string;
  seasonSlug?: string | null;
  basePath?: string;
}

export function SeasonHighlightsMosaic({
  records,
  ddVersion,
  kpiCardStyle,
  selectedDivisionPrimaryColor,
  selectedDivisionSlug,
  scopeLabel,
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
  const leftHeroIsKills = !hasPentas && Boolean(records.singleGameKills);

  const compactCards: {
    card: SeasonRecordCard | null;
    icon: React.ReactNode;
    accent: string;
  }[] = [
    ...(leftHeroIsKills
      ? []
      : [
          {
            card: records.singleGameKills,
            icon: <Skull className="w-3.5 h-3.5 text-[#ff857a]" />,
            accent: "text-[#f0c020]",
          },
        ]),
    {
      card: records.singleGameAssists,
      icon: <Sparkles className="w-3.5 h-3.5 text-[#38bdf8]" />,
      accent: "text-[#38bdf8]",
    },
    {
      card: records.singleGameCspm,
      icon: <Coins className="w-3.5 h-3.5 text-[#f0c020]" />,
      accent: "text-[#f0c020]",
    },
    {
      card: records.singleGameVspm,
      icon: <Eye className="w-3.5 h-3.5 text-[#00b8c9]" />,
      accent: "text-[#00b8c9]",
    },
    {
      card: records.singleGameGd15,
      icon: <Coins className="w-3.5 h-3.5 text-[#7cd438]" />,
      accent: "text-[#7cd438]",
    },
    {
      card: records.longestGame,
      icon: <Clock className="w-3.5 h-3.5 text-[#00b8c9]" />,
      accent: "text-[#f0c020]",
    },
    {
      card: records.cleanestWin,
      icon: <ShieldCheck className="w-3.5 h-3.5 text-[#7cd438]" />,
      accent: "text-[#7cd438]",
    },
    {
      card: records.bloodiestGame,
      icon: <Flame className="w-3.5 h-3.5 text-[#ff857a]" />,
      accent: "text-[#ff857a]",
    },
    {
      card: records.objectiveSteals,
      icon: <Swords className="w-3.5 h-3.5 text-[#f0c020]" />,
      accent: "text-[#f0c020]",
    },
    {
      card: records.questionPings,
      icon: <HelpCircle className="w-3.5 h-3.5 text-[#f0c020]" />,
      accent: "text-[#f0c020]",
    },
  ];

  const renderHolderName = (h: RecordHolderEntry, large = false) => {
    const cls = large
      ? "font-extrabold text-base text-white hover:text-[#f0c020] transition-colors truncate"
      : "font-extrabold text-sm text-[#f0ede0] hover:text-[#f0c020] transition-colors truncate";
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

  const renderTiedTag = (card: SeasonRecordCard) => {
    if (card.holders.length <= 1) return null;
    const names = card.holders.map((h) => h.name).join(", ");
    return (
      <span
        title={`Tied: ${names}`}
        className="text-[10px] font-bold text-[#a6a89e] shrink-0"
      >
        +{card.holders.length - 1} tied
      </span>
    );
  };

  const renderHeroCard = (
    card: SeasonRecordCard,
    icon: React.ReactNode,
    accentClass: string,
    cornerNote?: string
  ) => {
    const primary = card.holders[0];
    const splash = primary.championName
      ? getChampionCenteredSplashUrl(primary.championName)
      : null;
    return (
      <div
        style={kpiCardStyle}
        className="lg:col-span-6 xp-panel relative overflow-hidden p-4 min-h-[132px] flex flex-col justify-between gap-2"
      >
        {splash && (
          <img
            src={splash}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-20 object-top"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0e1412]/95 via-[#0e1412]/80 to-[#0e1412]/45"
        />

        <div className="relative flex items-center justify-between gap-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e] flex items-center gap-1.5">
            {icon}
            <span>{card.title}</span>
          </div>
          <div className="flex items-center gap-2">
            {cornerNote && (
              <span className="text-[10px] text-[#8e9286]">{cornerNote}</span>
            )}
            {renderTiedTag(card)}
          </div>
        </div>

        <div className="relative flex items-end justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div
              className={`text-2xl sm:text-3xl font-black leading-none tabular-nums ${accentClass}`}
            >
              {card.valueDisplay}
            </div>
            <div className="flex items-center gap-2 min-w-0">
              {primary.teamLogoUrl && (
                <img
                  src={primary.teamLogoUrl}
                  alt={primary.teamName ?? ""}
                  className="w-5 h-5 object-contain shrink-0"
                />
              )}
              {renderHolderName(primary, true)}
              {primary.championName && (
                <Link
                  href={cHref(primary.championName)}
                  prefetch={false}
                  className="text-xs font-semibold text-[#c7c5b8] hover:text-[#f0c020] truncate"
                >
                  ({primary.championName})
                </Link>
              )}
            </div>
          </div>

          <div className="text-right text-[11px] text-[#a6a89e] shrink-0 space-y-0.5">
            {primary.detail && (
              <div className="font-bold text-[#e8e6dc] tabular-nums">
                {primary.detail}
              </div>
            )}
            {primary.seriesKey ? (
              <Link
                href={mHref(primary.seriesKey)}
                prefetch={false}
                className="block hover:text-[#f0c020] transition-colors"
              >
                {primary.opponentTeamName
                  ? `vs ${primary.opponentTeamName}`
                  : primary.roundLabel || "View Match"}
                {primary.roundLabel && primary.opponentTeamName
                  ? ` • ${primary.roundLabel}`
                  : ""}
              </Link>
            ) : (
              primary.roundLabel && <div>{primary.roundLabel}</div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderFeatureCard = (
    card: SeasonRecordCard,
    icon: React.ReactNode,
    accentClass: string
  ) => {
    const primary = card.holders[0];
    return (
      <div
        style={kpiCardStyle}
        className="lg:col-span-4 xp-panel p-3.5 flex flex-col justify-between gap-2"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e] flex items-center gap-1.5">
            {icon}
            <span>{card.title}</span>
          </div>
          {renderTiedTag(card)}
        </div>

        <div className="flex items-center justify-between gap-2.5 min-w-0">
          <div className="min-w-0 space-y-1">
            <div
              className={`text-xl font-black leading-none tabular-nums ${accentClass}`}
            >
              {card.valueDisplay}
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              {primary.teamLogoUrl && (
                <img
                  src={primary.teamLogoUrl}
                  alt={primary.teamName ?? ""}
                  className="w-4 h-4 object-contain shrink-0"
                />
              )}
              {renderHolderName(primary)}
            </div>
            <div className="text-[11px] text-[#a6a89e] truncate">
              {primary.championName && card.id === "most_target_banned" ? (
                <>
                  <Link
                    href={cHref(primary.championName)}
                    prefetch={false}
                    className="text-[#f0ede0] font-semibold hover:text-[#f0c020]"
                  >
                    {primary.championName}
                  </Link>
                  {primary.detail ? ` • ${primary.detail}` : ""}
                  {primary.featuredPlayerName
                    ? ` • feat. ${primary.featuredPlayerName}`
                    : ""}
                </>
              ) : primary.seriesKey ? (
                <Link
                  href={mHref(primary.seriesKey)}
                  prefetch={false}
                  className="hover:text-[#f0c020] transition-colors"
                >
                  {[primary.detail, primary.roundLabel]
                    .filter(Boolean)
                    .join(" • ") || "View Match"}
                </Link>
              ) : (
                [primary.detail, primary.roundLabel].filter(Boolean).join(" • ")
              )}
            </div>
          </div>

          {primary.championName && (
            <Link
              href={cHref(primary.championName)}
              prefetch={false}
              className="w-10 h-10 rounded border border-white/15 overflow-hidden shrink-0 hover:border-[#f0c020]/70 transition"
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

  const renderCompactCard = (
    card: SeasonRecordCard,
    icon: React.ReactNode,
    accentClass: string
  ) => {
    const primary = card.holders[0];
    return (
      <div
        key={card.id}
        style={kpiCardStyle}
        className="lg:col-span-3 xp-panel p-3 flex flex-col justify-between gap-1.5"
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="text-[10px] font-bold uppercase text-[#a6a89e] flex items-center gap-1.5 truncate">
            {icon}
            <span className="truncate">{card.title}</span>
          </div>
          {renderTiedTag(card)}
        </div>

        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <div className={`text-lg font-black leading-tight tabular-nums ${accentClass}`}>
              {card.valueDisplay}
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
              {primary.teamLogoUrl && (
                <img
                  src={primary.teamLogoUrl}
                  alt={primary.teamName ?? ""}
                  className="w-3.5 h-3.5 object-contain shrink-0"
                />
              )}
              {renderHolderName(primary)}
            </div>
          </div>
          {primary.championName && (
            <Link
              href={cHref(primary.championName)}
              prefetch={false}
              className="w-8 h-8 rounded border border-white/15 overflow-hidden shrink-0 hover:border-[#f0c020]/70 transition"
            >
              <img
                src={getChampionIconUrl(primary.championName, ddVersion)}
                alt={primary.championName}
                className="w-full h-full object-cover"
              />
            </Link>
          )}
        </div>

        {(primary.detail || primary.roundLabel) && (
          <div className="text-[10px] text-[#8e9286] truncate">
            {primary.seriesKey ? (
              <Link
                href={mHref(primary.seriesKey)}
                prefetch={false}
                className="hover:text-[#f0c020] transition-colors"
              >
                {[primary.detail, primary.roundLabel].filter(Boolean).join(" • ")}
              </Link>
            ) : (
              [primary.detail, primary.roundLabel].filter(Boolean).join(" • ")
            )}
          </div>
        )}
      </div>
    );
  };

  const hasAnyRecord = Boolean(
    hasPentas ||
      records.singleGameDpm ||
      records.fastestWin ||
      records.mostTargetBanned ||
      records.singleGameSoloKills ||
      compactCards.some((c) => Boolean(c.card))
  );

  if (!hasAnyRecord) return null;

  return (
    <div
      id="hall-of-fame"
      style={
        selectedDivisionPrimaryColor
          ? {
              borderColor: `${selectedDivisionPrimaryColor}66`,
              borderTopWidth: "3px",
              borderTopColor: selectedDivisionPrimaryColor,
            }
          : undefined
      }
      className="mb-6 xp-panel overflow-hidden"
    >
      <div
        style={
          selectedDivisionPrimaryColor
            ? {
                background: `linear-gradient(90deg, ${selectedDivisionPrimaryColor}38 0%, #121615 70%)`,
              }
            : undefined
        }
        className="bg-[#121615] border-b border-white/10 px-4 py-2 min-h-[52px] flex flex-wrap items-center justify-between gap-2"
      >
        <h2 className="text-base font-extrabold uppercase tracking-wider text-[#f0c020]">
          Season Highlights &amp; Records
        </h2>
        <span className="text-[11px] text-[#a6a89e]">
          {scopeLabel} Single-Game Feats
        </span>
      </div>

      <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
        {/* Hero Row */}
        {hasPentas ? (
          <div
            style={kpiCardStyle}
            className="lg:col-span-6 xp-panel relative overflow-hidden p-4 min-h-[132px] flex flex-col justify-between gap-2"
          >
            <img
              src={getChampionCenteredSplashUrl(records.pentakills[0].championName)}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-20 object-top"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0e1412]/95 via-[#0e1412]/80 to-[#0e1412]/50"
            />
            <div className="relative flex items-center justify-between gap-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#f0c020] flex items-center gap-1.5">
                <Crown className="w-3.5 h-3.5" />
                <span>
                  Pentakills ({records.pentakills.length})
                </span>
              </div>
              {records.quadraCount > 0 && (
                <span className="text-[10px] text-[#a6a89e] tabular-nums">
                  {records.quadraCount}{" "}
                  {records.quadraCount === 1 ? "quadra" : "quadras"}
                </span>
              )}
            </div>

            <div className="relative space-y-1.5">
              {records.pentakills.slice(0, 3).map((pk, i) => (
                <div
                  key={`${pk.playerKey}-${pk.championName}-${i}`}
                  className="flex items-center justify-between gap-2 text-xs"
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
                      className="text-[#c7c5b8] hover:text-[#f0c020] truncate"
                    >
                      ({pk.championName})
                    </Link>
                  </div>
                  <div className="text-[11px] text-[#a6a89e] shrink-0 tabular-nums">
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
          </div>
        ) : (
          records.singleGameKills &&
          renderHeroCard(
            records.singleGameKills,
            <Crown className="w-3.5 h-3.5 text-[#f0c020]" />,
            "text-[#f0c020]",
            records.quadraCount > 0
              ? `0 Pentakills • ${records.quadraCount} ${
                  records.quadraCount === 1 ? "Quadra" : "Quadras"
                }`
              : "0 Pentakills yet"
          )
        )}

        {records.singleGameDpm &&
          renderHeroCard(
            records.singleGameDpm,
            <Flame className="w-3.5 h-3.5 text-[#ff857a]" />,
            "text-[#ff857a]"
          )}

        {/* Feature Row */}
        {records.fastestWin &&
          renderFeatureCard(
            records.fastestWin,
            <Zap className="w-3.5 h-3.5 text-[#7cd438]" />,
            "text-[#7cd438]"
          )}
        {records.mostTargetBanned &&
          renderFeatureCard(
            records.mostTargetBanned,
            <Ban className="w-3.5 h-3.5 text-[#ff857a]" />,
            "text-[#ff857a]"
          )}
        {records.singleGameSoloKills &&
          renderFeatureCard(
            records.singleGameSoloKills,
            <Sword className="w-3.5 h-3.5 text-[#f0c020]" />,
            "text-[#f0c020]"
          )}

        {/* Compact Editorial Row */}
        {compactCards.map((item) =>
          item.card
            ? renderCompactCard(item.card, item.icon, item.accent)
            : null
        )}
      </div>
    </div>
  );
}
