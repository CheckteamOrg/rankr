import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Info, Lock } from "lucide-react";
import { RetroWindow } from "@/components/RetroWindow";
import { RankrRunbackCard } from "@/components/stats/RankrRunbackCard";
import { TeamRunbackCard } from "@/components/stats/TeamRunbackCard";
import { getFocusedSeasonContext } from "@/utils/focusedSeasonServer";
import { loadSeasonRunback } from "@/utils/runbackServer";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";
import { safeDecodeParam } from "@/utils/ogFonts";
import {
  playerStatsHref,
  runbackHref,
  statsHref,
  teamRunbackHref,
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

  const card =
    data.bundle.allPlayers.find(
      (p) =>
        p.playerKey === decoded ||
        p.displayName.toLowerCase() === decoded
    ) ?? null;

  if (!card) {
    return {
      title: `Rankr Runback | Rankr`,
      description: `${data.leagueName} ${data.seasonName} season recap card.`,
    };
  }

  const title = `${card.displayName} — Rankr Runback | Rankr`;
  const subtitle = `${card.leagueName} ${card.seasonName} • ${card.divisionName}`;
  const description = `${subtitle} — ${card.superlative.title} (${card.superlative.proof}).`;

  return {
    title,
    description,
    openGraph: {
      type: "website",
      siteName: "Rankr",
      title: `${card.displayName} — Rankr Runback`,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title: `${card.displayName} — Rankr Runback`,
      description,
    },
  };
}

export default async function PlayerRunbackPage({
  params,
  searchParams,
}: {
  params: Promise<{ playerKey: string }>;
  searchParams: Promise<{ season?: string; preview?: string }>;
}) {
  const { playerKey } = await params;
  const sp = await searchParams;
  const decoded = safeDecodeParam(playerKey)?.toLowerCase() ?? "";
  const focusCtx = await getFocusedSeasonContext(sp.season);
  const data = await loadSeasonRunback(focusCtx.slug, focusCtx.isExplicit);

  const wantPreview = sp.preview === "1" || sp.preview === "true";
  let isStaffPreview = false;
  if (wantPreview && !data.isRunbackLive) {
    const auth = await getServerAuthContext();
    if (auth.user && (auth.isAdmin || auth.isOperator)) {
      isStaffPreview = true;
    }
  }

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

        <RetroWindow title="Rankr Runback" theme="scdl">
          <div className="p-8 text-center space-y-3 max-w-md mx-auto">
            <Lock className="w-8 h-8 text-[#f0c020] mx-auto" />
            <h1 className="wow-heading text-xl font-extrabold text-white">
              Rankr Runback isn&apos;t live yet
            </h1>
            <p className="text-xs text-[#c7c5b8]">
              Recap cards unlock once {data.leagueName} {data.seasonName} wraps
              up. Check back after the season finishes.
            </p>
          </div>
        </RetroWindow>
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
          href={runbackHref(
            data.seasonSlug,
            isStaffPreview ? { preview: "1" } : undefined
          )}
          prefetch={false}
          className="xp-btn text-xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Runback Hub</span>
        </Link>
        <RetroWindow title="Player Not Found" theme="scdl">
          <div className="p-6 text-center space-y-3">
            <p className="text-xs text-[#a6a89e]">
              No Runback card found for this player in {data.leagueName}{" "}
              {data.seasonName}.
            </p>
            <Link
              href={runbackHref(data.seasonSlug)}
              prefetch={false}
              className="xp-btn xp-btn-primary text-xs"
            >
              Browse All Runback Cards
            </Link>
          </div>
        </RetroWindow>
      </div>
    );
  }

  const teamCard = targetPlayer.teamId
    ? data.bundle.allTeams.find((t) => t.teamId === targetPlayer.teamId) ?? null
    : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={runbackHref(
            data.seasonSlug,
            isStaffPreview ? { preview: "1" } : undefined
          )}
          prefetch={false}
          className="xp-btn text-xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Runback Hub</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={playerStatsHref(
              targetPlayer.playerKey,
              "/stats",
              data.seasonSlug
            )}
            prefetch={false}
            className="xp-btn text-xs"
          >
            <span>Full Player Stats</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          {teamCard && (
            <Link
              href={teamRunbackHref(teamCard.teamId, data.seasonSlug)}
              prefetch={false}
              className="xp-btn text-xs"
            >
              <span>Full Team Runback</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </div>

      <RetroWindow
        title={`${targetPlayer.leagueName} ${targetPlayer.seasonName} • ${targetPlayer.divisionName}`}
        theme="scdl"
      >
        <div className="space-y-6">
          {qualifiedCard ? (
            <div
              className={`grid grid-cols-1 ${
                teamCard ? "lg:grid-cols-2" : ""
              } gap-8 items-start justify-items-center py-2`}
            >
              <div className="w-full flex flex-col items-center gap-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-[#a6a89e]">
                  Your Player Card
                </div>
                <RankrRunbackCard
                  card={qualifiedCard}
                  divisionThemes={data.divisionThemes}
                  ddVersion={data.ddVersion}
                />
              </div>

              {teamCard && (
                <div className="w-full flex flex-col items-center gap-2">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-[#a6a89e]">
                    Your Team Card
                  </div>
                  <TeamRunbackCard
                    card={teamCard}
                    divisionThemes={data.divisionThemes}
                    ddVersion={data.ddVersion}
                    linkToDetail
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <div className="xp-inset p-5 rounded max-w-xl mx-auto text-center space-y-2 border border-white/10">
                <Info className="w-6 h-6 text-[#f0c020] mx-auto" />
                <h1 className="wow-heading text-lg font-extrabold text-white">
                  Not enough rounds for a Runback card
                </h1>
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
                <div className="pt-2">
                  <Link
                    href={playerStatsHref(
                      targetPlayer.playerKey,
                      "/stats",
                      data.seasonSlug
                    )}
                    prefetch={false}
                    className="xp-btn xp-btn-primary text-xs"
                  >
                    View Full Player Stats
                  </Link>
                </div>
              </div>

              {teamCard && (
                <div className="flex flex-col items-center gap-2">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-[#a6a89e]">
                    Team Runback Card
                  </div>
                  <TeamRunbackCard
                    card={teamCard}
                    divisionThemes={data.divisionThemes}
                    ddVersion={data.ddVersion}
                    linkToDetail
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </RetroWindow>
    </div>
  );
}
