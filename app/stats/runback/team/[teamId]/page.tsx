import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Lock } from "lucide-react";
import { RetroWindow } from "@/components/RetroWindow";
import { RankrRunbackCard } from "@/components/stats/RankrRunbackCard";
import { TeamRunbackCard } from "@/components/stats/TeamRunbackCard";
import { getFocusedSeasonContext } from "@/utils/focusedSeasonServer";
import { loadSeasonRunback } from "@/utils/runbackServer";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";
import { safeDecodeParam } from "@/utils/ogFonts";
import {
  runbackHref,
  statsHref,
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
    title: `${teamCard.teamName} — Rankr Runback | Rankr`,
    description,
    openGraph: {
      type: "website",
      siteName: "Rankr",
      title: `${teamCard.teamName} — Rankr Runback`,
      description,
    },
    twitter: {
      card: "summary_large_image",
      title: `${teamCard.teamName} — Rankr Runback`,
      description,
    },
  };
}

export default async function TeamRunbackPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamId: string }>;
  searchParams: Promise<{ season?: string; preview?: string }>;
}) {
  const { teamId } = await params;
  const sp = await searchParams;
  const decoded = safeDecodeParam(teamId) ?? "";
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

  const teamCard =
    data.bundle.allTeams.find((t) => t.teamId === decoded) ?? null;

  if (!teamCard) {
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
        <RetroWindow title="Team Not Found" theme="scdl">
          <div className="p-6 text-center space-y-3">
            <p className="text-xs text-[#a6a89e]">
              No Team Runback card found for this team in {data.leagueName}{" "}
              {data.seasonName}.
            </p>
          </div>
        </RetroWindow>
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
          href={runbackHref(
            data.seasonSlug,
            isStaffPreview ? { preview: "1", tab: "teams" } : { tab: "teams" }
          )}
          prefetch={false}
          className="xp-btn text-xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Runback Hub</span>
        </Link>

        <Link
          href={teamStatsHref(teamCard.teamId, "/stats", data.seasonSlug)}
          prefetch={false}
          className="xp-btn text-xs"
        >
          <span>Full Team Stats</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <RetroWindow
        title={`${teamCard.leagueName} ${teamCard.seasonName} • ${teamCard.divisionName}`}
        theme="scdl"
      >
        <div className="space-y-8 py-2">
          {/* Team Card Featured */}
          <div className="flex flex-col items-center gap-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#a6a89e]">
              Team Card
            </div>
            <TeamRunbackCard
              card={teamCard}
              divisionThemes={data.divisionThemes}
              ddVersion={data.ddVersion}
            />
          </div>

          {/* All Qualified Roster Player Cards */}
          {rosterCards.length > 0 && (
            <div className="space-y-4 pt-4 border-t border-white/10">
              <div className="text-center">
                <h2 className="wow-heading text-lg font-extrabold text-white">
                  Roster Cards ({rosterCards.length})
                </h2>
                <p className="text-xs text-[#a6a89e] mt-0.5">
                  Each qualifying player&apos;s individual Rankr Runback card.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {rosterCards.map((card) => (
                  <RankrRunbackCard
                    key={card.playerKey}
                    card={card}
                    divisionThemes={data.divisionThemes}
                    ddVersion={data.ddVersion}
                    linkToDetail
                    compactActions
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </RetroWindow>
    </div>
  );
}
