import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";
import { RankrRunbackGallery } from "@/components/stats/RankrRunbackGallery";
import { getFocusedSeasonContext } from "@/utils/focusedSeasonServer";
import {
  getRunbackStaffContext,
  loadSeasonRunback,
} from "@/utils/runbackServer";
import { statsHref } from "@/utils/statsLinks";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Rankr Runback | Rankr",
  description:
    "Claim your Rankr Runback season recap cards for every qualifying player and team.",
  alternates: { canonical: "/stats/runback" },
  openGraph: {
    type: "website",
    siteName: "Rankr",
    title: "Rankr Runback",
    description: "Claim your season recap cards on Rankr.",
    images: [
      {
        url: "/stats/runback/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Rankr Runback — Season Recap Cards",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Rankr Runback",
    description: "Claim your season recap cards on Rankr.",
    images: ["/stats/runback/opengraph-image"],
  },
};

export default async function RunbackHubPage({
  searchParams,
}: {
  searchParams: Promise<{
    season?: string;
    division?: string;
    player?: string;
    team?: string;
    skip?: string;
  }>;
}) {
  const sp = await searchParams;
  const focusCtx = await getFocusedSeasonContext(sp.season);
  const data = await loadSeasonRunback(focusCtx.slug, focusCtx.isExplicit);

  const staff = await getRunbackStaffContext();
  const canPreviewThisSeason =
    staff.isSiteAdmin ||
    (data.leagueId
      ? staff.operatorLeagueIds.includes(data.leagueId)
      : staff.operatorLeagueIds.length > 0);
  const isStaffPreview = !data.isRunbackLive && canPreviewThisSeason;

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
            <div className="w-12 h-12 rounded-full bg-black/40 border border-white/15 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6 text-[#f0c020]" />
            </div>
            <h1 className="wow-heading text-xl font-extrabold text-white">
              Rankr Runback isn&apos;t live yet
            </h1>
            <p className="text-xs text-[#c7c5b8] leading-relaxed">
              Recap cards unlock once {data.leagueName} {data.seasonName} wraps
              up. Check back after the season finishes.
            </p>
            <div className="pt-2">
              <Link
                href={statsHref("/stats", data.seasonSlug)}
                prefetch={false}
                className="xp-btn xp-btn-primary text-xs"
              >
                Return to Stats Dashboard
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <RankrRunbackGallery
      data={data}
      initialDivision={sp.division}
      initialPlayer={sp.player}
      initialTeam={sp.team}
      initialSkipFlashback={sp.skip === "1"}
      isStaffPreview={isStaffPreview}
      isStaff={staff.isStaff}
      staffLeagueIds={staff.isSiteAdmin ? null : staff.operatorLeagueIds}
    />
  );
}