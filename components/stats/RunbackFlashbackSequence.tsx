"use client";

import React, { useEffect, useMemo, useState } from "react";
import { FastForward, Sparkles, Trophy } from "lucide-react";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import { usePreloadCardAssets } from "@/components/stats/RankrRunbackCard";
import { getChampionCenteredSplashUrl } from "@/utils/riotApi";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import type {
  PlayerRunbackCardData,
  TeamRunbackCardData,
} from "@/utils/runbackEngine";

interface PlayerFlashbackProps {
  mode: "player";
  player: PlayerRunbackCardData;
  team: TeamRunbackCardData | null;
  onComplete: () => void;
}

interface TeamFlashbackProps {
  mode: "team";
  team: TeamRunbackCardData;
  onComplete: () => void;
}

type RunbackFlashbackSequenceProps = PlayerFlashbackProps | TeamFlashbackProps;

interface FlashbackBeat {
  id: string;
  durationMs: number;
  backdropUrl?: string | null;
  content: React.ReactNode;
}

export function RunbackFlashbackSequence(props: RunbackFlashbackSequenceProps) {
  const { onComplete } = props;
  const [beatIndex, setBeatIndex] = useState(0);

  // Preload all front-face splashes, logos, and icons while the flashback plays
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
        player.signatureChampion.name
          ? getChampionCenteredSplashUrl(player.signatureChampion.name)
          : null,
        player.secondarySignatureChampion?.name
          ? getChampionCenteredSplashUrl(player.secondarySignatureChampion.name)
          : null
      );
      if (team) {
        urls.push(team.logoUrl);
        for (const st of team.starters.slice(0, 5)) {
          if (st.signatureChampionName) {
            urls.push(getChampionCenteredSplashUrl(st.signatureChampionName));
          }
          urls.push(getRoleMeta(st.role as LeagueRole).icon);
        }
      }
    } else {
      const { team } = props;
      urls.push(team.leagueLogoUrl, team.divisionLogoUrl, team.logoUrl);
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
      const stageLabel =
        player.bestRoleStage === "both"
          ? "Season + Playoffs"
          : player.bestRoleStage === "playoffs"
          ? "Playoffs"
          : player.bestRoleStage === "regular"
          ? "Regular Season"
          : player.scopeLabel;

      // Beat 1: Season Curtain
      out.push({
        id: "curtain",
        durationMs: 2500,
        content: (
          <div className="space-y-4">
            <div className="inline-flex items-center justify-center gap-2 text-xs font-extrabold uppercase tracking-[0.2em] text-[#a6a89e]">
              {player.leagueLogoUrl && (
                <img
                  src={player.leagueLogoUrl}
                  alt={player.leagueName}
                  className="w-5 h-5 object-contain shrink-0"
                />
              )}
              <span>
                {player.leagueName} {player.seasonName} {"\u2022"}{" "}
                {player.divisionName}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <img
                src={roleMeta.icon}
                alt={roleMeta.label}
                className="w-8 h-8 object-contain shrink-0"
              />
              <div className="wow-heading text-3xl sm:text-4xl font-extrabold text-white">
                {player.displayName}
              </div>
            </div>
            {player.teamName && (
              <div className="inline-flex items-center justify-center gap-2 text-sm sm:text-base font-bold text-[#e8e5d8]">
                {player.teamLogoUrl && (
                  <img
                    src={player.teamLogoUrl}
                    alt={player.teamName}
                    className="w-5 h-5 object-contain shrink-0"
                  />
                )}
                <span>{player.teamName}</span>
              </div>
            )}
            <div className="text-xs sm:text-sm font-bold text-[#c7d6cb] tabular-nums">
              {player.games} games {"\u2022"} {player.wins}W-{player.losses}L
              {team?.placementLine
                ? ` \u2022 ${team.placementLine} (${team.seriesWins}W-${team.seriesLosses}L series)`
                : ""}
            </div>
          </div>
        ),
      });

      // Beat 2: Disappearing Stat Cascade
      const sigChampsText = player.secondarySignatureChampion
        ? `${player.signatureChampion.name} & ${player.secondarySignatureChampion.name}`
        : player.signatureChampion.name;
      const statChips = [
        {
          label: player.coreStats[0]?.label ?? "KDA",
          value: player.coreStats[0]?.value ?? "—",
          sub: player.coreStats[0]?.subtext,
        },
        {
          label: player.coreStats[1]?.label ?? "Kill Part.",
          value: player.coreStats[1]?.value ?? "—",
          sub: `${Math.round(player.winRate)}% Win Rate`,
        },
        {
          label: "Signature Picks",
          value: sigChampsText,
          sub: `${player.signatureChampion.wins}W-${Math.max(
            0,
            player.signatureChampion.games - player.signatureChampion.wins
          )}L on ${player.signatureChampion.name}`,
        },
        {
          label: player.moneyballStat.label,
          value: player.moneyballStat.value,
          sub: player.moneyballStat.deltaText,
        },
      ];

      out.push({
        id: "stats",
        durationMs: 2800,
        content: (
          <div className="space-y-4 w-full max-w-xl mx-auto">
            <div className="text-xs font-extrabold uppercase tracking-[0.22em] text-[#f0c020]">
              #{displayRoleRank} {roleMeta.label} {"\u2022"} {stageLabel}
            </div>
            <div className="grid grid-cols-2 gap-3">
              {statChips.map((chip, i) => (
                <div
                  key={chip.label}
                  style={{ animationDelay: `${i * 110}ms` }}
                  className="runback-chip-stagger rounded-xl border border-white/12 bg-[#121d17]/90 px-3.5 py-3 text-center"
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#9db0a3]">
                    {chip.label}
                  </div>
                  <div className="wow-heading text-base sm:text-lg font-extrabold text-white mt-0.5 truncate">
                    {chip.value}
                  </div>
                  {chip.sub && (
                    <div className="text-[11px] text-[#c7d6cb] mt-0.5 truncate">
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
          durationMs: 2700,
          backdropUrl: bg.champion
            ? getChampionCenteredSplashUrl(bg.champion)
            : null,
          content: (
            <div className="space-y-3">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[#f0c020]/50 bg-black/50 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#f0c020]">
                <Sparkles className="w-3 h-3" />
                <span>Standout Game</span>
              </div>
              <div className="text-xs sm:text-sm font-bold uppercase tracking-wider text-[#c7d6cb]">
                {bg.roundLabel} vs. {bg.opponentTeam}
              </div>
              <div className="wow-heading text-3xl sm:text-4xl font-extrabold text-white tabular-nums">
                {bg.kills} / {bg.deaths} / {bg.assists}{" "}
                <span className="text-xl sm:text-2xl text-[#f0c020]">
                  ({bg.win ? "W" : "L"})
                </span>
              </div>
              <div className="text-sm sm:text-base font-bold text-[#e8e5d8]">
                {bg.champion} {"\u2022"} {bg.highlightLabel}
              </div>
            </div>
          ),
        });
      } else {
        out.push({
          id: "superlative",
          durationMs: 2500,
          content: (
            <div className="space-y-3 max-w-lg mx-auto">
              <div className="text-xs font-extrabold uppercase tracking-[0.22em] text-[#f0c020]">
                Season Identity
              </div>
              <div className="wow-heading text-2xl sm:text-3xl font-extrabold text-white">
                {player.superlative.title}
              </div>
              <div className="text-sm sm:text-base text-[#d5e3d9]">
                {player.superlative.proof}
              </div>
            </div>
          ),
        });
      }

      // Beat 4: Team & Series Spotlight (conditional)
      const sigGame = team?.signatureGame ?? null;
      const recordCallout = player.flashback?.recordCallout ?? null;
      if (sigGame || recordCallout) {
        out.push({
          id: "team_moment",
          durationMs: 2600,
          content: (
            <div className="space-y-3 max-w-lg mx-auto">
              <div className="inline-flex items-center justify-center gap-2 text-xs font-extrabold uppercase tracking-[0.2em] text-[#f0c020]">
                {player.teamLogoUrl ? (
                  <img
                    src={player.teamLogoUrl}
                    alt={player.teamName}
                    className="w-5 h-5 object-contain shrink-0"
                  />
                ) : (
                  <Trophy className="w-4 h-4" />
                )}
                <span>{player.teamName} Highlight</span>
              </div>
              {sigGame && (
                <>
                  <div className="wow-heading text-xl sm:text-2xl font-extrabold text-white">
                    {sigGame.roundLabel} vs. {sigGame.opponentTeam}
                  </div>
                  <div className="text-sm sm:text-base font-bold text-[#d5e3d9] tabular-nums">
                    {sigGame.scoreline} ({sigGame.durationText}) {"\u2022"}{" "}
                    <span className="text-[#f0c020]">{sigGame.tag}</span>
                  </div>
                </>
              )}
              {recordCallout && (
                <div className="inline-block px-3 py-1 rounded-full border border-white/15 bg-black/45 text-xs font-bold text-[#e8e5d8]">
                  {recordCallout}
                </div>
              )}
            </div>
          ),
        });
      }

      // Final Beat: Reveal Cue
      out.push({
        id: "reveal_cue",
        durationMs: 1650,
        content: (
          <div className="space-y-3">
            <RankrLogoIcon className="w-12 h-10 text-[#f0c020] mx-auto drop-shadow-[0_4px_14px_rgba(0,0,0,0.85)]" />
            <div className="wow-heading text-2xl sm:text-3xl font-extrabold text-white">
              Your {player.seasonName} Runback Cards are ready
            </div>
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-[#a6a89e]">
              Click each card to reveal
            </div>
          </div>
        ),
      });
    } else {
      const { team } = props;
      const placement = team.placementLine ?? team.finalPlacementLabel;

      // Beat 1: Team Season Curtain
      out.push({
        id: "team_curtain",
        durationMs: 2500,
        content: (
          <div className="space-y-4">
            <div className="inline-flex items-center justify-center gap-2 text-xs font-extrabold uppercase tracking-[0.2em] text-[#a6a89e]">
              {team.leagueLogoUrl && (
                <img
                  src={team.leagueLogoUrl}
                  alt={team.leagueName}
                  className="w-5 h-5 object-contain shrink-0"
                />
              )}
              <span>
                {team.leagueName} {team.seasonName} {"\u2022"}{" "}
                {team.divisionName}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {team.logoUrl && (
                <img
                  src={team.logoUrl}
                  alt={team.teamName}
                  className="w-10 h-10 object-contain shrink-0"
                />
              )}
              <div className="wow-heading text-3xl sm:text-4xl font-extrabold text-white">
                {team.teamName}
              </div>
            </div>
            <div className="text-sm font-bold text-[#c7d6cb] tabular-nums">
              {placement} {"\u2022"} {team.seriesWins}W-{team.seriesLosses}L
              series ({team.wins}W-{team.losses}L games)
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
        durationMs: 2700,
        content: (
          <div className="space-y-4 w-full max-w-xl mx-auto">
            <div className="text-xs font-extrabold uppercase tracking-[0.22em] text-[#f0c020]">
              {team.superlative.title}
            </div>
            <div className="grid grid-cols-2 gap-3">
              {teamChips.map((chip, i) => (
                <div
                  key={chip.label}
                  style={{ animationDelay: `${i * 110}ms` }}
                  className="runback-chip-stagger rounded-xl border border-white/12 bg-[#121d17]/90 px-3.5 py-3 text-center"
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#9db0a3]">
                    {chip.label}
                  </div>
                  <div className="wow-heading text-base sm:text-lg font-extrabold text-white mt-0.5 truncate">
                    {chip.value}
                  </div>
                  {chip.sub && (
                    <div className="text-[11px] text-[#c7d6cb] mt-0.5 truncate">
                      {chip.sub}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ),
      });

      // Beat 3: Signature Moment / Division Record
      const sigGame = team.signatureGame;
      const recordCallout = team.flashback?.recordCallout ?? null;
      if (sigGame || recordCallout) {
        out.push({
          id: "team_sig",
          durationMs: 2600,
          content: (
            <div className="space-y-3 max-w-lg mx-auto">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[#f0c020]/50 bg-black/50 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#f0c020]">
                <Trophy className="w-3 h-3" />
                <span>Signature Moment</span>
              </div>
              {sigGame && (
                <>
                  <div className="wow-heading text-2xl sm:text-3xl font-extrabold text-white">
                    {sigGame.roundLabel} vs. {sigGame.opponentTeam}
                  </div>
                  <div className="text-sm sm:text-base font-bold text-[#d5e3d9] tabular-nums">
                    {sigGame.scoreline} ({sigGame.durationText}) {"\u2022"}{" "}
                    <span className="text-[#f0c020]">{sigGame.tag}</span>
                  </div>
                </>
              )}
              {recordCallout && (
                <div className="inline-block px-3 py-1 rounded-full border border-white/15 bg-black/45 text-xs font-bold text-[#e8e5d8]">
                  {recordCallout}
                </div>
              )}
            </div>
          ),
        });
      }

      // Final Beat: Reveal Cue
      out.push({
        id: "team_reveal_cue",
        durationMs: 1650,
        content: (
          <div className="space-y-3">
            <RankrLogoIcon className="w-12 h-10 text-[#f0c020] mx-auto drop-shadow-[0_4px_14px_rgba(0,0,0,0.85)]" />
            <div className="wow-heading text-2xl sm:text-3xl font-extrabold text-white">
              {team.teamName}&apos;s Runback Card is ready
            </div>
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-[#a6a89e]">
              Click the card to reveal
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

  // Auto-advance timer
  useEffect(() => {
    if (!currentBeat) {
      onComplete();
      return;
    }
    const timer = window.setTimeout(() => {
      if (beatIndex + 1 >= beats.length) {
        onComplete();
      } else {
        setBeatIndex((i) => i + 1);
      }
    }, currentBeat.durationMs);
    return () => window.clearTimeout(timer);
  }, [beatIndex, beats.length, currentBeat, onComplete]);

  // Keyboard navigation (Space / Enter / ArrowRight advances, Escape skips)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onComplete();
      } else if (e.key === " " || e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        if (beatIndex + 1 >= beats.length) {
          onComplete();
        } else {
          setBeatIndex((i) => i + 1);
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [beatIndex, beats.length, onComplete]);

  function handleAdvance() {
    if (beatIndex + 1 >= beats.length) {
      onComplete();
    } else {
      setBeatIndex((i) => i + 1);
    }
  }

  if (!currentBeat) return null;

  return (
    <div
      role="region"
      aria-label="Season Runback Flashback"
      onClick={handleAdvance}
      className="relative min-h-[440px] sm:min-h-[480px] px-4 sm:px-8 py-6 flex flex-col justify-between cursor-pointer select-none overflow-hidden rounded-2xl"
    >
      {/* Optional softly dimmed champion backdrop (no mix-blend-mode for mobile 60fps) */}
      {currentBeat.backdropUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <img
            src={currentBeat.backdropUrl}
            alt=""
            className="w-full h-full object-cover object-top opacity-20"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0d1412]/80 via-[#0d1412]/65 to-[#0d1412]/95" />
        </div>
      )}

      {/* Top Progress Pills + Skip Button */}
      <div className="relative z-10 flex items-center gap-3">
        <div className="flex-1 flex items-center gap-1.5">
          {beats.map((b, i) => (
            <div
              key={b.id}
              className="h-1 flex-1 rounded-full bg-white/15 overflow-hidden"
            >
              {i < beatIndex ? (
                <div className="h-full w-full bg-[#f0c020]" />
              ) : i === beatIndex ? (
                <div
                  key={`${b.id}-${beatIndex}`}
                  style={{ animationDuration: `${b.durationMs}ms` }}
                  className="runback-progress-fill h-full w-full bg-[#f0c020]"
                />
              ) : null}
            </div>
          ))}
        </div>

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
      <div className="relative z-10 flex-1 flex items-center justify-center py-10 text-center">
        <div
          key={`${currentBeat.id}-${beatIndex}`}
          style={{ animationDuration: `${currentBeat.durationMs}ms` }}
          className="runback-beat-stage w-full"
        >
          {currentBeat.content}
        </div>
      </div>

      {/* Subtle Bottom Hint */}
      <div className="relative z-10 text-center text-[10px] font-bold uppercase tracking-[0.2em] text-[#7e8781]">
        Tap anywhere to continue
      </div>
    </div>
  );
}
