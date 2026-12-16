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
import { getChampionCenteredSplashUrl } from "@/utils/riotApi";
import { playBeatTickSfx } from "@/utils/runbackAudio";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import type {
  PlayerRunbackCardData,
  RunbackRecordCalloutDetail,
  TeamRunbackCardData,
  TeamRunbackSignatureGame,
  TeamRunbackStarter,
} from "@/utils/runbackEngine";

interface PlayerFlashbackProps {
  mode: "player";
  player: PlayerRunbackCardData;
  team: TeamRunbackCardData | null;
  exiting?: boolean;
  muted?: boolean;
  onToggleMute?: () => void;
  onComplete: () => void;
}

interface TeamFlashbackProps {
  mode: "team";
  team: TeamRunbackCardData;
  rosterPlayers?: PlayerRunbackCardData[];
  exiting?: boolean;
  muted?: boolean;
  onToggleMute?: () => void;
  onComplete: () => void;
}

type RunbackFlashbackSequenceProps = PlayerFlashbackProps | TeamFlashbackProps;

interface FlashbackBeat {
  id: string;
  durationMs: number;
  backdrop?: React.ReactNode;
  content: React.ReactNode;
}

const CLOCKWISE_ROLE_ORDER = ["top", "mid", "support", "bot", "jungle"] as const;

const MOSAIC_SLOTS: {
  maskImage: string;
  imgBoxStyle: React.CSSProperties;
  imgObjPos: string;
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

  const recordFallback =
    team.seriesWins + team.seriesLosses > 0
      ? `${team.seriesWins}W-${team.seriesLosses}L \u2022 ${gamesText}`
      : gamesText;

  if (!showPlacement && team.winRate < 50) {
    return recordFallback;
  }
  if (hasWinningOrEvenSeries) {
    return `${placement} \u2022 ${team.seriesWins}W-${team.seriesLosses}L`;
  }
  return showPlacement ? placement : recordFallback;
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
  const valid = champions.filter(Boolean).slice(0, 5);
  if (valid.length === 0) return null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <div className="absolute inset-0 opacity-[0.62]">
        {valid.map((champ, idx) => {
          const slotCfg = MOSAIC_SLOTS[idx] ?? MOSAIC_SLOTS[0];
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
                  style={{ objectPosition: slotCfg.imgObjPos }}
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

function buildTeamHighlightsBeat(params: {
  id: string;
  teamName: string;
  teamLogoUrl?: string | null;
  sigGame: TeamRunbackSignatureGame | null;
  recordDetail: RunbackRecordCalloutDetail | null;
  fallbackChamps: string[];
  durationMs?: number;
}): FlashbackBeat | null {
  const {
    id,
    teamName,
    teamLogoUrl,
    sigGame,
    recordDetail,
    fallbackChamps,
    durationMs = 9000,
  } = params;
  if (!sigGame && !recordDetail) return null;

  const isDuplicateRecord = Boolean(
    sigGame &&
      recordDetail &&
      sigGame.seriesKey === recordDetail.seriesKey &&
      (sigGame.tag === "Bloodiest Brawl" ||
        sigGame.tag === "Speedrun Victory" ||
        sigGame.tag === "Thrilling Victory")
  );
  const showSecondaryRecord = Boolean(recordDetail && !isDuplicateRecord);
  const primarySigTag =
    isDuplicateRecord && recordDetail ? recordDetail.title : sigGame?.tag;
  const gameChamps =
    sigGame?.champions && sigGame.champions.length > 0
      ? sigGame.champions
      : fallbackChamps;

  return {
    id,
    durationMs,
    backdrop: <FiveChampionMosaicBackdrop champions={gameChamps} />,
    content: (
      <div className="space-y-4 max-w-xl mx-auto">
        <div className="inline-flex items-center justify-center gap-2.5 text-sm sm:text-base font-extrabold uppercase tracking-[0.18em] text-[#f0c020]">
          {teamLogoUrl ? (
            <img
              src={teamLogoUrl}
              alt={teamName}
              className="w-7 h-7 object-contain shrink-0 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]"
            />
          ) : (
            <Trophy className="w-5 h-5" />
          )}
          <span>
            {teamName}{" "}
            {sigGame && showSecondaryRecord
              ? "Team Highlights"
              : "Team Highlight"}
          </span>
        </div>
        {sigGame && (
          <>
            <div className="wow-heading text-2xl sm:text-4xl font-extrabold text-white flex flex-wrap items-center justify-center gap-2.5 drop-shadow-[0_4px_14px_rgba(0,0,0,0.9)]">
              <span>{sigGame.roundLabel} vs.</span>
              {sigGame.opponentTeamLogoUrl && (
                <img
                  src={sigGame.opponentTeamLogoUrl}
                  alt={sigGame.opponentTeam}
                  className="w-8 h-8 sm:w-9 sm:h-9 object-contain shrink-0"
                />
              )}
              <span>{sigGame.opponentTeam}</span>
            </div>
            <div className="text-base sm:text-xl font-bold text-[#e8e5d8] tabular-nums">
              {sigGame.scoreline} ({sigGame.durationText}) {"\u2022"}{" "}
              <span className="text-[#f0c020]">{primarySigTag}</span>
            </div>
          </>
        )}
        {showSecondaryRecord && recordDetail && (
          <div className="pt-2">
            <div className="rounded-xl border border-[#f0c020]/35 bg-[#0b1711]/82 px-5 py-3 max-w-md mx-auto space-y-1 shadow-[0_8px_24px_rgba(0,0,0,0.55)]">
              <div className="inline-flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.16em] text-[#f0c020]">
                {recordDetail.kind === "bloodiest" ? (
                  <Flame className="w-3.5 h-3.5 shrink-0" />
                ) : recordDetail.kind === "fastest" ? (
                  <Zap className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{recordDetail.title}</span>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5 text-sm sm:text-base font-bold text-[#e8e5d8]">
                <span>{recordDetail.metricText} vs.</span>
                {recordDetail.opponentTeamLogoUrl && (
                  <img
                    src={recordDetail.opponentTeamLogoUrl}
                    alt={recordDetail.opponentTeam}
                    className="w-5 h-5 object-contain shrink-0"
                  />
                )}
                <span className="text-white">{recordDetail.opponentTeam}</span>
              </div>
            </div>
          </div>
        )}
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

    if (props.mode === "player") {
      const { player, team } = props;
      const roleMeta = getRoleMeta(player.role as LeagueRole);
      const displayRoleRank = player.bestRoleRank ?? player.roleRank;
      const displayRoleTotal = player.bestRoleTotal ?? player.roleTotal;
      const showRoleRank = Boolean(
        player.qualified &&
          displayRoleTotal > 0 &&
          displayRoleRank <= Math.ceil(displayRoleTotal / 2)
      );
      const stageLabel =
        player.bestRoleStage === "both"
          ? "Season + Playoffs"
          : player.bestRoleStage === "playoffs"
          ? "Playoffs"
          : player.bestRoleStage === "regular"
          ? "Season"
          : player.scope === "regular_and_playoffs"
          ? "Season + Playoffs"
          : "Season";
      const isChampion = player.edition === "champion";
      const isRunnerUp = player.edition === "runner_up";

      // Beat 1: Season Curtain
      out.push({
        id: "curtain",
        durationMs: 8500,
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

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-center justify-center gap-x-4 gap-y-1.5">
              <div className="inline-flex items-center gap-2.5">
                <img
                  src={roleMeta.icon}
                  alt={roleMeta.label}
                  className="w-9 h-9 sm:w-11 sm:h-11 object-contain shrink-0 drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)]"
                />
                <span className="wow-heading text-3xl sm:text-5xl font-extrabold text-white">
                  {player.displayName}
                </span>
              </div>
              {player.teamName && (
                <>
                  <span className="hidden sm:inline text-2xl sm:text-3xl text-[#5a6c60] font-bold">
                    {"\u2022"}
                  </span>
                  <div className="inline-flex items-center gap-2.5">
                    {player.teamLogoUrl && (
                      <img
                        src={player.teamLogoUrl}
                        alt={player.teamName}
                        className="w-9 h-9 sm:w-11 sm:h-11 object-contain shrink-0 drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)]"
                      />
                    )}
                    <span className="wow-heading text-3xl sm:text-5xl font-extrabold text-[#f5f2e6]">
                      {player.teamName}
                    </span>
                  </div>
                </>
              )}
            </div>

            {team && (
              <div className="inline-flex items-center justify-center gap-2 px-4 py-1.5 rounded-full border border-white/15 bg-black/45 text-base sm:text-lg font-extrabold text-[#e8e5d8] tabular-nums">
                {isChampion && (
                  <Trophy className="w-5 h-5 text-[#f0c020] shrink-0" />
                )}
                {isRunnerUp && (
                  <Medal className="w-5 h-5 text-[#cbd5e1] shrink-0" />
                )}
                <span>{formatTeamCurtainSummary(team, player.games)}</span>
              </div>
            )}
          </div>
        ),
      });

      // Beat 2: Disappearing Stat Cascade
      const sigChamp = player.signatureChampion;
      const secChamp = player.secondarySignatureChampion ?? null;
      const sigChampsText = secChamp
        ? `${sigChamp.name} & ${secChamp.name}`
        : sigChamp.name;
      const combinedSigGames = sigChamp.games + (secChamp?.games ?? 0);
      const combinedSigWins = sigChamp.wins + (secChamp?.wins ?? 0);
      const combinedSigLosses = Math.max(0, combinedSigGames - combinedSigWins);
      const sigChampSubtext =
        secChamp && combinedSigWins >= combinedSigLosses
          ? `${combinedSigWins}W-${combinedSigLosses}L combined`
          : sigChamp.winRate >= 50
          ? `${sigChamp.wins}W-${Math.max(0, sigChamp.games - sigChamp.wins)}L on ${sigChamp.name}`
          : `Played in ${combinedSigGames} of ${player.games} games`;

      const mbLabelLower = player.moneyballStat.label.toLowerCase();
      const roleTile =
        player.coreStats[2] &&
        player.coreStats[2].label.toLowerCase() !== mbLabelLower
          ? player.coreStats[2]
          : player.coreStats[1] &&
            player.coreStats[1].label.toLowerCase() !== mbLabelLower
          ? player.coreStats[1]
          : player.coreStats[2] ?? player.coreStats[1];

      const statChips = [
        {
          label: player.coreStats[0]?.label ?? "KDA",
          value: player.coreStats[0]?.value ?? "—",
          sub: player.coreStats[0]?.subtext,
        },
        {
          label: roleTile?.label ?? "Kill Part.",
          value: roleTile?.value ?? "—",
          sub: roleTile?.subtext,
        },
        {
          label: "Signature Picks",
          value: sigChampsText,
          sub: sigChampSubtext,
        },
        {
          label: player.moneyballStat.label,
          value: player.moneyballStat.value,
          sub: player.moneyballStat.deltaText,
        },
      ];

      out.push({
        id: "stats",
        durationMs: 9500,
        backdrop: (
          <DuoChampionBackdrop
            primary={player.signatureChampion.name}
            secondary={player.secondarySignatureChampion?.name}
          />
        ),
        content: (
          <div className="space-y-3.5 sm:space-y-5 w-full max-w-2xl mx-auto">
            <div className="inline-flex items-center justify-center gap-2 sm:gap-2.5 text-sm sm:text-xl font-extrabold uppercase tracking-[0.16em] text-[#f0c020] drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              <img
                src={roleMeta.icon}
                alt={roleMeta.label}
                className="w-6 h-6 sm:w-8 sm:h-8 object-contain shrink-0"
              />
              <span>
                {showRoleRank
                  ? `#${displayRoleRank} ${roleMeta.label} (${stageLabel})`
                  : `${player.divisionName} \u2022 ${roleMeta.label}`}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
              {statChips.map((chip, i) => (
                <div
                  key={chip.label}
                  style={{ animationDelay: `${i * 180}ms` }}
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
                  {chip.sub && (
                    <div className="text-[11px] sm:text-sm text-[#d5e3d9] mt-0.5 leading-snug">
                      {chip.sub}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ),
      });

      // Beat 3: Standout Game Moment (or Primary Superlative)
      if (player.bestGame?.isPopOffWorthy) {
        const bg = player.bestGame;
        out.push({
          id: "popoff",
          durationMs: 9000,
          backdrop: <SingleChampionBackdrop champion={bg.champion} />,
          content: (
            <div className="space-y-4">
              <div className="inline-flex items-center justify-center gap-2 text-sm sm:text-base font-extrabold uppercase tracking-[0.18em] text-[#f0c020] drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
                <Sparkles className="w-4 h-4" />
                <span>Standout Game</span>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 text-lg sm:text-2xl font-extrabold text-[#e8e5d8]">
                <span>{bg.roundLabel} vs.</span>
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
      } else {
        out.push({
          id: "superlative",
          durationMs: 8500,
          backdrop: (
            <DuoChampionBackdrop
              primary={player.signatureChampion.name}
              secondary={player.secondarySignatureChampion?.name}
            />
          ),
          content: (
            <div className="space-y-4 max-w-xl mx-auto">
              <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-extrabold uppercase tracking-[0.22em] text-[#f0c020]">
                <SuperlativeIcon
                  iconKey={player.superlative.iconKey}
                  className="w-4 h-4"
                />
                <span>Season Identity</span>
              </div>
              <div className="wow-heading text-3xl sm:text-5xl font-extrabold text-white">
                {player.superlative.title}
              </div>
              <div className="text-base sm:text-xl text-[#e2ece5] font-semibold">
                {player.superlative.proof}
              </div>
            </div>
          ),
        });
      }

      // Beat 4: Team Highlights (Signature Game + Distinct Division Record)
      const playerTeamBeat = buildTeamHighlightsBeat({
        id: "team_moment",
        teamName: player.teamName,
        teamLogoUrl: player.teamLogoUrl ?? team?.logoUrl ?? null,
        sigGame: team?.signatureGame ?? null,
        recordDetail:
          player.flashback?.recordCalloutDetail ??
          team?.flashback?.recordCalloutDetail ??
          null,
        fallbackChamps: team ? getStarterMosaicChamps(team.starters) : [],
        durationMs: 9000,
      });
      if (playerTeamBeat) {
        out.push(playerTeamBeat);
      }

      // Final Beat: Reveal Cue
      out.push({
        id: "reveal_cue",
        durationMs: 2600,
        content: (
          <div className="space-y-4">
            <RankrLogoIcon className="w-14 h-12 text-[#f0c020] mx-auto drop-shadow-[0_4px_16px_rgba(0,0,0,0.9)]" />
            <div className="wow-heading text-2xl sm:text-4xl font-extrabold text-white">
              Loading your finished Runback cards...
            </div>
          </div>
        ),
      });
    } else {
      const { team } = props;
      const isChampion = team.edition === "champion";
      const isRunnerUp = team.edition === "runner_up";
      const starterChamps = getStarterMosaicChamps(team.starters);

      // Beat 1: Team Season Curtain
      out.push({
        id: "team_curtain",
        durationMs: 8500,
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

      // Beat 2: Disappearing Team Stat Cascade
      const teamChips = [
        ...team.coreStats.map((st) => ({
          label: st.label,
          value: st.value,
          sub: st.subtext,
        })),
        {
          label: team.moneyballStat.label,
          value: team.moneyballStat.value,
          sub: team.moneyballStat.deltaText,
        },
      ];
      out.push({
        id: "team_stats",
        durationMs: 9500,
        backdrop: <FiveChampionMosaicBackdrop champions={starterChamps} />,
        content: (
          <div className="space-y-3 sm:space-y-4 w-full max-w-2xl mx-auto">
            <div className="space-y-1">
              <div className="inline-flex items-center justify-center gap-2 text-sm sm:text-xl font-extrabold uppercase tracking-[0.18em] text-[#f0c020] drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
                <SuperlativeIcon
                  iconKey={team.superlative.iconKey}
                  className="w-4 h-4 sm:w-5 sm:h-5"
                />
                <span>{team.superlative.title}</span>
              </div>
              {team.superlative.proof && (
                <div className="text-[11px] sm:text-sm font-semibold text-[#d5e3d9] drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                  {team.superlative.proof}
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
              {teamChips.map((chip, i) => (
                <div
                  key={chip.label}
                  style={{ animationDelay: `${i * 180}ms` }}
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
                  {chip.sub && (
                    <div className="text-[11px] sm:text-sm text-[#d5e3d9] mt-0.5 leading-snug">
                      {chip.sub}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ),
      });

      // Beat 3: Roster Spotlight (Starting 5 with primary superlative or best fallback stat)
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
          durationMs: 10000,
          backdrop: <FiveChampionMosaicBackdrop champions={starterChamps} />,
          content: (
            <div className="space-y-3 w-full max-w-xl mx-auto">
              <div className="inline-flex items-center justify-center gap-2.5 text-sm sm:text-base font-extrabold uppercase tracking-[0.18em] text-[#f0c020]">
                {team.logoUrl ? (
                  <img
                    src={team.logoUrl}
                    alt={team.teamName}
                    className="w-7 h-7 object-contain shrink-0 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]"
                  />
                ) : (
                  <Users className="w-5 h-5" />
                )}
                <span>{team.teamName} Roster</span>
              </div>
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
                    badgeIcon = <Award className="w-3.5 h-3.5 text-[#f0c020] shrink-0" />;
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

      // Beat 4: Team Highlights (Signature Moment + Distinct Division Record)
      const teamHighlightsBeat = buildTeamHighlightsBeat({
        id: "team_sig",
        teamName: team.teamName,
        teamLogoUrl: team.logoUrl,
        sigGame: team.signatureGame,
        recordDetail: team.flashback?.recordCalloutDetail ?? null,
        fallbackChamps: starterChamps,
        durationMs: 9000,
      });
      if (teamHighlightsBeat) {
        out.push(teamHighlightsBeat);
      }

      // Final Beat: Reveal Cue
      out.push({
        id: "team_reveal_cue",
        durationMs: 2600,
        content: (
          <div className="space-y-4">
            <RankrLogoIcon className="w-14 h-12 text-[#f0c020] mx-auto drop-shadow-[0_4px_16px_rgba(0,0,0,0.9)]" />
            <div className="wow-heading text-2xl sm:text-4xl font-extrabold text-white">
              Loading your finished Runback cards...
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
      } relative h-[460px] sm:h-[520px] px-4 sm:px-8 py-4 sm:py-6 flex flex-col justify-between cursor-pointer select-none overflow-hidden rounded-2xl`}
    >
      {/* Dynamic Backdrop (Single / Duo / 5-Champ Mosaic) */}
      {currentBeat.backdrop}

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
