import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";
import { RetroWindow } from "@/components/RetroWindow";
import { RankrRunbackGallery } from "@/components/stats/RankrRunbackGallery";
import { getFocusedSeasonContext } from "@/utils/focusedSeasonServer";
import { loadSeasonRunback } from "@/utils/runbackServer";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";
import { statsHref } from "@/utils/statsLinks";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Rankr Runback | Rankr",
  description:
    "Season recap cards for every qualifying player and team on Rankr.",
  alternates: { canonical: "/stats/runback" },
};

export default async function RunbackHubPage({
  searchParams,
}: {
  searchParams: Promise<{
    season?: string;
    division?: string;
    tab?: string;
    preview?: string;
  }>;
}) {
  const sp = await searchParams;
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
        </RetroWindow>
      </div>
    );
  }

  const initialTab = sp.tab === "teams" ? "teams" : "players";

  return (
    <RankrRunbackGallery
      data={data}
      initialDivision={sp.division}
      initialTab={initialTab}
      isStaffPreview={isStaffPreview}
    />
  );
}
