import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Lock, Sparkles } from "lucide-react";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import { RankrRunbackCard } from "@/components/stats/RankrRunbackCard";
import { TeamRunbackCard } from "@/components/stats/TeamRunbackCard";
import { getFocusedSeasonContext } from "@/utils/focusedSeasonServer";
import {
  canPreviewNonLiveRunback,
  loadSeasonRunback,
} from "@/utils/runbackServer";
import { safeDecodeParam } from "@/utils/ogFonts";
import {
  runbackHref,
  statsHref,
  teamRunbackHref,
  teamStatsHref,
} from "@/utils/statsLinks";

export const dynamic = "force-dynamic";

const ROLE_ORDER: Record<string, number> = {
  top: 0,
  jungle: 1,
  mid: 2,
  bot: 3,
  support: 4,
};

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ season?: string }>;
}): Promise<Metadata> {
  const { teamId } = await params;
  const sp = await searchParams;
  const decoded = safeDecodeParam(teamId) ?? "";
  const focusCtx = await getFocusedSeasonContext(sp.season);
  const data = await loadSeasonRunback(focusCtx.slug, focusCtx.isExplicit);

  if (!(await canPreviewNonLiveRunback(data.isRunbackLive, data.leagueId))) {
    return {
      title: "Team Runback | Rankr",
      description: `${data.leagueName} ${data.seasonName} team recap card.`,
    };
  }

  const teamCard =
    data.bundle.allTeams.find((t) => t.teamId === decoded) ?? null;

  if (!teamCard) {
    return {
      title: "Team Runback | Rankr",
      description: `${data.leagueName} ${data.seasonName} team recap card.`,
    };
  }

  const subtitle = `${teamCard.leagueName} ${teamCard.seasonName} • ${teamCard.divisionName}`;
  const description = `${subtitle} — ${teamCard.superlative.title} (${teamCard.superlative.proof}).`;

  return {
    title: `${teamCard.teamName} - Rankr Runback | Rankr`,
    description,
    alternates: { canonical: teamRunbackHref(teamCard.teamId) },
    openGraph: {
      type: "website",
      siteName: "Rankr",
      title: `${teamCard.teamName} - Rankr Runback`,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title: `${teamCard.teamName} - Rankr Runback`,
      description,
    },
  };
}

export default async function TeamRunbackPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ season?: string }>;
}) {
  const { teamId } = await params;
  const sp = await searchParams;
  const decoded = safeDecodeParam(teamId) ?? "";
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

  const teamCard =
    data.bundle.allTeams.find((t) => t.teamId === decoded) ?? null;

  if (!teamCard) {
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
              No Team Runback card found for this team in {data.leagueName}{" "}
              {data.seasonName}.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const rosterCards = data.bundle.allPlayers
    .filter((p) => p.teamId === teamCard.teamId)
    .sort(
      (a, b) =>
        (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9) ||
        b.roleRating - a.roleRating
    );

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
                {teamCard.leagueLogoUrl && (
                  <img
                    src={teamCard.leagueLogoUrl}
                    alt={teamCard.leagueName}
                    className="w-7 h-7 sm:w-8 sm:h-8 object-contain shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]"
                  />
                )}
                <span>{teamCard.leagueName}</span>
              </h1>
              <div className="text-xs sm:text-sm font-extrabold uppercase tracking-[0.18em] text-[#a6a89e]">
                {teamCard.seasonName} {"\u2022"} {teamCard.divisionName}
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center gap-7 pb-2">
            <div className="flex flex-col items-center gap-1 text-center">
              <Link
                href={teamStatsHref(teamCard.teamId, "/stats", data.seasonSlug)}
                prefetch={false}
                className="wow-heading text-xl sm:text-2xl font-extrabold text-white inline-flex items-center justify-center gap-2 hover:text-[#f0c020] hover:underline underline-offset-4 transition"
              >
                {teamCard.logoUrl && (
                  <img
                    src={teamCard.logoUrl}
                    alt={teamCard.teamName}
                    className="w-6 h-6 object-contain shrink-0"
                  />
                )}
                <span>{teamCard.teamName}</span>
              </Link>
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#a6a89e]">
                Team Card
              </div>
            </div>
            <TeamRunbackCard
              card={teamCard}
              divisionThemes={data.divisionThemes}
              ddVersion={data.ddVersion}
            />
          </div>

          {rosterCards.length > 0 && (
            <div className="space-y-6 pt-6 border-t border-white/10">
              <div className="text-center">
                <h2 className="wow-heading text-lg font-extrabold text-white">
                  Roster Cards ({rosterCards.length})
                </h2>
                <p className="text-xs text-[#a6a89e] mt-0.5">
                  Each qualifying player&apos;s individual Rankr Runback card.
                </p>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 justify-items-center pb-4">
                {rosterCards.map((card, idx) => (
                  <RankrRunbackCard
                    key={card.playerKey}
                    card={card}
                    divisionThemes={data.divisionThemes}
                    ddVersion={data.ddVersion}
                    floatDelayMs={(idx % 2) * 450}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}