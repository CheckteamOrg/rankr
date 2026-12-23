"use client";

import React, { useRef, useState } from "react";
import { Check, Crown, Download, Trophy, X } from "lucide-react";
import type { DivisionTheme, SeasonMatch, Team } from "@/types/database";
import { ScaledGraphicFrame } from "@/components/ScaledGraphicFrame";
import { UserAvatar } from "@/components/UserAvatar";
import { getThemeGradients } from "@/utils/themes";
import { exportElementToPngSafe, triggerPngDownload } from "@/utils/exportImage";
import type { ResolvedMatchOutcome } from "@/utils/pickemsScoring";
import type {
  PickemLeaderboardEntry,
  UserPickemsState,
} from "@/utils/pickemsServer";

interface PickemShareCardModalProps {
  open: boolean;
  onClose: () => void;
  leagueName: string;
  leagueLogoUrl: string | null;
  seasonName: string;
  divisionName: string;
  divisionLogoUrl: string | null;
  divisionTheme: DivisionTheme;
  user: {
    username: string;
    avatarUrl: string | null;
    backupAvatarUrl: string | null;
  };
  myRank: number | null;
  myStats: PickemLeaderboardEntry | null;
  matches: SeasonMatch[];
  teamsById: Map<string, Team>;
  outcomesByMatchId: Record<string, ResolvedMatchOutcome>;
  userState: UserPickemsState;
}

export function PickemShareCardModal({
  open,
  onClose,
  leagueName,
  leagueLogoUrl,
  seasonName,
  divisionName,
  divisionLogoUrl,
  divisionTheme,
  user,
  myRank,
  myStats,
  matches,
  teamsById,
  outcomesByMatchId,
  userState,
}: PickemShareCardModalProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);

  if (!open) return null;

  const gradients = getThemeGradients(divisionTheme);
  const pickedMatches = matches
    .filter((m) => Boolean(userState.matchPicksByMatchId[m.id]))
    .slice(0, 12);
  const champTeam = userState.bracketPick?.championTeamId
    ? teamsById.get(userState.bracketPick.championTeamId) ?? null
    : null;

  async function handleExport() {
    if (!cardRef.current) return;
    setExporting(true);
    try {
      const dataUrl = await exportElementToPngSafe(cardRef.current, {
        pixelRatio: 2,
        backgroundColor: "#141a18",
      });
      const slug = `${leagueName}-${seasonName}-${divisionName}-pickems`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-");
      triggerPngDownload(dataUrl, `${slug}.png`);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share Pick'ems Card"
        className="w-full max-w-4xl max-h-[90vh] overflow-y-auto xp-window shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="xp-titlebar px-3 py-2 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-2 text-xs font-bold">
            <Trophy className="w-4 h-4 text-[#f0c020]" />
            <span>Share Pick&apos;ems Card</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExport()}
              className="xp-btn xp-btn-gold text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting ? "Exporting..." : "Export PNG"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-white/80 hover:text-white"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-3 sm:p-4">
          <ScaledGraphicFrame designWidth={900}>
            <div
              ref={cardRef}
              className="w-[900px] rounded-lg overflow-hidden border-2 bg-[#141a18] text-[#e8e5d8]"
              style={{ borderColor: divisionTheme.primary_color }}
            >
              {/* Header */}
              <div
                className="px-6 py-4 flex items-center justify-between gap-4 border-b-2"
                style={{
                  background: gradients.titlebarGradient,
                  borderBottomColor: divisionTheme.secondary_color,
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {(divisionLogoUrl || leagueLogoUrl) && (
                    <img
                      src={divisionLogoUrl || leagueLogoUrl || ""}
                      alt=""
                      crossOrigin="anonymous"
                      className="w-11 h-11 object-contain drop-shadow"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-bold uppercase tracking-wider text-white/85">
                      {leagueName} {seasonName}
                      {divisionName ? ` • ${divisionName}` : ""}
                    </div>
                    <h2 className="wow-heading text-2xl font-bold text-[#f0c020] leading-tight">
                      Pick&apos;ems Card
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-3 bg-black/35 border border-white/20 rounded-md px-3 py-2">
                  <UserAvatar
                    src={user.avatarUrl}
                    backupSrc={user.backupAvatarUrl}
                    alt={user.username}
                    sizeClass="w-9 h-9"
                    crossOrigin="anonymous"
                  />
                  <div>
                    <div className="text-sm font-bold text-white leading-tight">
                      {user.username}
                    </div>
                    <div className="text-[11px] text-[#ffe57f] font-bold">
                      {myRank != null ? `#${myRank} · ` : ""}
                      {myStats?.totalPoints ?? 0} pts
                      {myStats && myStats.matchGraded > 0
                        ? ` · ${myStats.matchAccuracyPct}%`
                        : ""}
                    </div>
                  </div>
                </div>
              </div>

              {/* Body */}
              <div className="p-5 space-y-4">
                {champTeam && (
                  <div className="flex items-center justify-between px-4 py-2.5 rounded bg-[#1d2622] border border-[#f0c020]/45">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#f0c020] flex items-center gap-2">
                      <Crown className="w-4 h-4" />
                      Bracket Champion Pick
                    </span>
                    <span className="flex items-center gap-2 font-bold text-sm">
                      {champTeam.logo_url && (
                        <img
                          src={champTeam.logo_url}
                          alt=""
                          crossOrigin="anonymous"
                          className="w-6 h-6 object-contain"
                        />
                      )}
                      {champTeam.name}
                    </span>
                  </div>
                )}

                {pickedMatches.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2.5">
                    {pickedMatches.map((m) => {
                      const pick = userState.matchPicksByMatchId[m.id];
                      const outcome = outcomesByMatchId[m.id];
                      const teamA = m.team_a_id
                        ? teamsById.get(m.team_a_id)
                        : null;
                      const teamB = m.team_b_id
                        ? teamsById.get(m.team_b_id)
                        : null;
                      const pickedTeam = teamsById.get(pick.pickedTeamId);
                      const ok = outcome?.isCompleted
                        ? outcome.winnerTeamId === pick.pickedTeamId
                        : null;

                      return (
                        <div
                          key={m.id}
                          className={`px-3 py-2 rounded border flex items-center justify-between gap-2 ${
                            ok === true
                              ? "bg-[#2d5a3f]/35 border-[#7cd438]/55"
                              : ok === false
                              ? "bg-[#e84a1b]/15 border-[#e84a1b]/45"
                              : "bg-[#1b2220] border-white/12"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-[10px] text-[#a6a89e]">
                              {m.round_label} · {teamA?.name ?? "TBD"} vs{" "}
                              {teamB?.name ?? "TBD"}
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              {pickedTeam?.logo_url && (
                                <img
                                  src={pickedTeam.logo_url}
                                  alt=""
                                  crossOrigin="anonymous"
                                  className="w-4 h-4 object-contain"
                                />
                              )}
                              <span className="text-xs font-bold text-[#ffe57f] truncate">
                                {pickedTeam?.name ?? "Pick"}
                              </span>
                            </div>
                          </div>
                          {ok === true && (
                            <Check className="w-4 h-4 text-[#9be85a] shrink-0" />
                          )}
                          {ok === false && (
                            <X className="w-4 h-4 text-[#ff857a] shrink-0" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-6 text-xs text-[#a6a89e]">
                    Save match picks to feature them on your card.
                  </div>
                )}

                <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[10px] text-[#a6a89e]">
                  <span>leaguerankr.com/pickems</span>
                  <span>
                    {leagueName} {seasonName}
                    {divisionName ? ` • ${divisionName}` : ""}
                  </span>
                </div>
              </div>
            </div>
          </ScaledGraphicFrame>
        </div>
      </div>
    </div>
  );
}
