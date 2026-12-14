import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Info, Lock, Sparkles } from "lucide-react";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import { RankrRunbackCard } from "@/components/stats/RankrRunbackCard";
import { TeamRunbackCard } from "@/components/stats/TeamRunbackCard";
import { getFocusedSeasonContext } from "@/utils/focusedSeasonServer";
import {
  canPreviewNonLiveRunback,
  loadSeasonRunback,
} from "@/utils/runbackServer";
import { safeDecodeParam } from "@/utils/ogFonts";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import {
  playerRunbackHref,
  playerStatsHref,
  runbackHref,
  statsHref,
  teamStatsHref,
} from "@/utils/statsLinks";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ playerKey: string }>;
  searchParams: Promise<{ season?: string }>;
}): Promise<Metadata> {
  const { playerKey } = await params;
  const sp = await searchParams;
  const decoded = safeDecodeParam(playerKey)?.toLowerCase() ?? "";
  const focusCtx = await getFocusedSeasonContext(sp.season);
  const data = await loadSeasonRunback(focusCtx.slug, focusCtx.isExplicit);

  if (!(await canPreviewNonLiveRunback(data.isRunbackLive, data.leagueId))) {
    return {
      title: "Rankr Runback | Rankr",
      description: `${data.leagueName} ${data.seasonName} season recap card.`,
    };
  }

  const card =
    data.bundle.allPlayers.find(
      (p) =>
        p.playerKey === decoded ||
        p.displayName.toLowerCase() === decoded
    ) ?? null;

  if (!card) {
    return {
      title: "Rankr Runback | Rankr",
      description: `${data.leagueName} ${data.seasonName} season recap card.`,
    };
  }

  const subtitle = `${card.leagueName} ${card.seasonName} • ${card.divisionName}`;
  const description = `${subtitle} — ${card.superlative.title} (${card.superlative.proof}).`;

  return {
    title: `${card.displayName} - Rankr Runback | Rankr`,
    description,
    alternates: { canonical: playerRunbackHref(card.playerKey) },
    openGraph: {
      type: "website",
      siteName: "Rankr",
      title: `${card.displayName} - Rankr Runback`,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title: `${card.displayName} - Rankr Runback`,
      description,
    },
  };
}

export default async function PlayerRunbackPage({
  params,
  searchParams,
}: {
  params: Promise<{ playerKey: string }>;
  searchParams: Promise<{ season?: string }>;
}) {
  const { playerKey } = await params;
  const sp = await searchParams;
  const decoded = safeDecodeParam(playerKey)?.toLowerCase() ?? "";
  const focusCtx = await getFocusedSeasonContext(sp.season);
  const data = await loadSeasonRunback(focusCtx.slug, focusCtx.isExplicit);

  const canPreview = await canPreviewNonLiveRunback(
    data.isRunbackLive,
    data.leagueId
  );
  const isStaffPreview = !data.isRunbackLive && canPreview;

  if (!data.isRunbackLive && !isStaffPreview) {
    return (
      <div className="space-y-4">
        <Link
          href={statsHref("/stats", data.seasonSlug)}
          prefetch={false}
          className="xp-btn text-xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Stats Dashboard</span>
        </Link>

        <div className="relative rounded-2xl border border-[#c89b3c]/50 bg-[#0d1412] overflow-hidden shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,_rgba(240,192,32,0.18),_rgba(23,59,36,0.16)_45%,_transparent_75%)]"
          />
          <div className="relative z-10 p-10 text-center space-y-3 max-w-md mx-auto">
            <Lock className="w-8 h-8 text-[#f0c020] mx-auto" />
            <h1 className="wow-heading text-xl font-extrabold text-white">
              Rankr Runback isn&apos;t live yet
            </h1>
            <p className="text-xs text-[#c7c5b8]">
              Recap cards unlock once {data.leagueName} {data.seasonName} wraps
              up. Check back after the season finishes.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const qualifiedCard =
    data.bundle.allPlayers.find(
      (p) =>
        p.playerKey === decoded || p.displayName.toLowerCase() === decoded
    ) ?? null;

  const ineligibleCard = !qualifiedCard
    ? data.bundle.allIneligiblePlayers.find(
        (p) =>
          p.playerKey === decoded || p.displayName.toLowerCase() === decoded
      ) ?? null
    : null;

  const targetPlayer = qualifiedCard ?? ineligibleCard;

  if (!targetPlayer) {
    return (
      <div className="space-y-4">
        <Link
          href={runbackHref(data.seasonSlug)}
          prefetch={false}
          className="xp-btn text-xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Runback Hub</span>
        </Link>
        <div className="relative rounded-2xl border border-[#c89b3c]/50 bg-[#0d1412] overflow-hidden shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,_rgba(240,192,32,0.18),_rgba(23,59,36,0.16)_45%,_transparent_75%)]"
          />
          <div className="relative z-10 p-8 text-center space-y-3">
            <p className="text-xs text-[#a6a89e]">
              No Runback card found for this player in {data.leagueName}{" "}
              {data.seasonName}.
            </p>
            <Link
              href={runbackHref(data.seasonSlug)}
              prefetch={false}
              className="xp-btn xp-btn-primary text-xs"
            >
              Return to Runback Search
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const roleMeta = getRoleMeta(targetPlayer.role as LeagueRole);
  const teamCard = targetPlayer.teamId
    ? data.bundle.allTeams.find((t) => t.teamId === targetPlayer.teamId) ?? null
    : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={runbackHref(data.seasonSlug)}
          prefetch={false}
          className="xp-btn text-xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Runback Hub</span>
        </Link>
      </div>

      {isStaffPreview && !data.isRunbackLive && (
        <div className="xp-panel border border-[#f0c020]/70 bg-[#2a2210]/90 px-3.5 py-2 text-xs font-bold text-[#f0c020] flex items-center gap-2">
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>
            Admin Preview — Rankr Runback is not public for this season yet.
          </span>
        </div>
      )}

      {/* Consensus-Style Award Spotlight Frame */}
      <div className="relative rounded-2xl border border-[#c89b3c]/50 bg-[#0d1412] overflow-hidden shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,_rgba(240,192,32,0.18),_rgba(23,59,36,0.16)_45%,_transparent_75%)]"
        />

        <div className="relative z-10 px-4 sm:px-8 py-7 sm:py-9 space-y-8">
          {/* Centered Brand + League / Season + Division Header */}
          <div className="text-center space-y-3">
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <div className="inline-flex items-center gap-2">
                <RankrLogoIcon className="w-8 h-6 sm:w-9 sm:h-7 text-[#f0c020] drop-shadow-[0_4px_12px_rgba(0,0,0,0.85)] shrink-0" />
                <span className="wow-heading text-2xl sm:text-3xl font-bold text-[#f0c020] tracking-wide leading-none drop-shadow-[0_3px_10px_rgba(0,0,0,0.85)]">
                  Rankr
                </span>
              </div>
              <span
                style={{
                  fontFamily:
                    "'PT Serif Local', 'PT Serif', 'Times New Roman', Times, serif",
                }}
                className="text-sm sm:text-base font-bold tracking-[0.34em] pl-[0.34em] uppercase text-[#f5f2e6] leading-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]"
              >
                RUNBACK
              </span>
            </div>

            <div className="space-y-1">
              <h1 className="wow-heading text-lg sm:text-2xl font-extrabold text-white tracking-tight inline-flex items-center justify-center gap-2.5 max-w-full">
                {targetPlayer.leagueLogoUrl && (
                  <img
                    src={targetPlayer.leagueLogoUrl}
                    alt={targetPlayer.leagueName}
                    className="w-7 h-7 sm:w-8 sm:h-8 object-contain shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]"
                  />
                )}
                <span>{targetPlayer.leagueName}</span>
              </h1>
              <div className="text-xs sm:text-sm font-extrabold uppercase tracking-[0.18em] text-[#a6a89e]">
                {targetPlayer.seasonName} {"\u2022"} {targetPlayer.divisionName}
              </div>
            </div>
          </div>

          {qualifiedCard ? (
            <div
              className={`grid grid-cols-1 ${
                teamCard ? "lg:grid-cols-2" : ""
              } gap-10 items-start justify-items-center pt-1 pb-4`}
            >
              <div className="w-full flex flex-col items-center gap-7">
                <div className="flex flex-col items-center gap-1 text-center">
                  <Link
                    href={playerStatsHref(
                      targetPlayer.playerKey,
                      "/stats",
                      data.seasonSlug
                    )}
                    prefetch={false}
                    className="wow-heading text-xl sm:text-2xl font-extrabold text-white inline-flex items-center justify-center gap-2 hover:text-[#f0c020] hover:underline underline-offset-4 transition"
                  >
                    <img
                      src={roleMeta.icon}
                      alt={roleMeta.label}
                      className="w-5 h-5 object-contain shrink-0"
                    />
                    <span>{targetPlayer.displayName}</span>
                  </Link>
                  <div className="text-xs font-extrabold uppercase tracking-wider text-[#a6a89e]">
                    Your Player Card
                  </div>
                </div>
                <RankrRunbackCard
                  card={qualifiedCard}
                  divisionThemes={data.divisionThemes}
                  ddVersion={data.ddVersion}
                  floatDelayMs={0}
                />
              </div>

              {teamCard && (
                <div className="w-full flex flex-col items-center gap-7">
                  <div className="flex flex-col items-center gap-1 text-center">
                    <Link
                      href={teamStatsHref(
                        teamCard.teamId,
                        "/stats",
                        data.seasonSlug
                      )}
                      prefetch={false}
                      className="wow-heading text-xl sm:text-2xl font-extrabold text-white inline-flex items-center justify-center gap-2 hover:text-[#f0c020] hover:underline underline-offset-4 transition"
                    >
                      {targetPlayer.teamLogoUrl && (
                        <img
                          src={targetPlayer.teamLogoUrl}
                          alt={targetPlayer.teamName}
                          className="w-5 h-5 object-contain shrink-0"
                        />
                      )}
                      <span>{targetPlayer.teamName}</span>
                    </Link>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-[#a6a89e]">
                      Your Team Card
                    </div>
                  </div>
                  <TeamRunbackCard
                    card={teamCard}
                    divisionThemes={data.divisionThemes}
                    ddVersion={data.ddVersion}
                    floatDelayMs={650}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-8 pb-4">
              <div className="xp-inset p-5 rounded max-w-xl mx-auto text-center space-y-2 border border-white/10">
                <Info className="w-6 h-6 text-[#f0c020] mx-auto" />
                <div className="flex items-center justify-center gap-2">
                  <img
                    src={roleMeta.icon}
                    alt={roleMeta.label}
                    className="w-5 h-5 object-contain shrink-0"
                  />
                  <Link
                    href={playerStatsHref(
                      targetPlayer.playerKey,
                      "/stats",
                      data.seasonSlug
                    )}
                    prefetch={false}
                    className="wow-heading text-lg font-extrabold text-white hover:text-[#f0c020] hover:underline underline-offset-4 transition"
                  >
                    {targetPlayer.displayName}
                  </Link>
                </div>
                <h2 className="wow-heading text-base font-extrabold text-[#f0c020]">
                  Not enough rounds for a Runback card
                </h2>
                <p className="text-xs text-[#c7c5b8] leading-relaxed">
                  {targetPlayer.displayName} played in{" "}
                  <strong className="text-white">
                    {targetPlayer.playedRounds}
                  </strong>{" "}
                  of{" "}
                  <strong className="text-white">
                    {targetPlayer.totalApplicableRounds}
                  </strong>{" "}
                  rounds this season. Players need at least 50% round
                  participation to earn a Runback card.
                </p>
              </div>

              {teamCard && (
                <div className="flex flex-col items-center gap-7">
                  <div className="flex flex-col items-center gap-1 text-center">
                    <Link
                      href={teamStatsHref(
                        teamCard.teamId,
                        "/stats",
                        data.seasonSlug
                      )}
                      prefetch={false}
                      className="wow-heading text-xl sm:text-2xl font-extrabold text-white inline-flex items-center justify-center gap-2 hover:text-[#f0c020] hover:underline underline-offset-4 transition"
                    >
                      {targetPlayer.teamLogoUrl && (
                        <img
                          src={targetPlayer.teamLogoUrl}
                          alt={targetPlayer.teamName}
                          className="w-5 h-5 object-contain shrink-0"
                        />
                      )}
                      <span>{targetPlayer.teamName}</span>
                    </Link>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-[#a6a89e]">
                      Team Runback Card
                    </div>
                  </div>
                  <TeamRunbackCard
                    card={teamCard}
                    divisionThemes={data.divisionThemes}
                    ddVersion={data.ddVersion}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}