import type { Metadata } from "next";
import { loadConsensusPageData } from "@/utils/consensusData";
import { ConsensusRankingsView } from "@/components/ConsensusRankingsView";
import {
  getFocusedSeasonContext,
  getPreferredDivisionSlug,
} from "@/utils/focusedSeasonServer";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{
    season?: string;
    division?: string;
    edition?: string;
    view?: string;
  }>;
}): Promise<Metadata> {
  const params = await searchParams;
  const hasSpecificScope = Boolean(
    params.season || params.division || params.edition
  );

  if (!hasSpecificScope) {
    const genericTitle = "Consensus Power Ranking | Rankr";
    const genericOgTitle = "Consensus Power Ranking";
    const genericDescription = "See what the hivemind thinks.";
    const deploySha = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev";
    const genericOgUrl = `/consensus/opengraph-image?v=${deploySha}`;
    return {
      title: genericTitle,
      description: genericDescription,
      alternates: { canonical: "/consensus" },
      openGraph: {
        type: "website",
        siteName: "Rankr",
        title: genericOgTitle,
        description: genericDescription,
        images: [
          {
            url: genericOgUrl,
            width: 1200,
            height: 630,
            alt: genericOgTitle,
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title: genericOgTitle,
        description: genericDescription,
        images: [genericOgUrl],
      },
    };
  }

  const data = await loadConsensusPageData(params);

  const ogTitle =
    data.divisionName && data.editionName
      ? `${data.divisionName} — ${data.editionName} Consensus`
      : data.seasonName && data.editionName
      ? `${data.seasonName} — ${data.editionName} Consensus`
      : "Consensus Power Ranking";
  const pageTitle = `${ogTitle} | Rankr`;

  const top3 = data.rows.slice(0, 3);
  const description =
    data.submissionCount > 0
      ? `${data.submissionCount} published ${
          data.submissionCount === 1 ? "ranking" : "rankings"
        }`
      : "Community consensus power ranking.";

  const ogParams = new URLSearchParams();
  if (data.selectedSeasonSlug) ogParams.set("season", data.selectedSeasonSlug);
  if (data.selectedDivisionSlug) {
    ogParams.set("division", data.selectedDivisionSlug);
  }
  if (data.selectedEditionSlug) {
    ogParams.set("edition", data.selectedEditionSlug);
  }
  const deploySha = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev";
  ogParams.set(
    "v",
    `${deploySha}-${data.submissionCount}-${top3.map((r) => r.teamKey).join(",")}`
  );
  const ogImageUrl = `/api/og/consensus?${ogParams.toString()}`;

  return {
    title: pageTitle,
    description,
    alternates: { canonical: "/consensus" },
    openGraph: {
      type: "article",
      siteName: "Rankr",
      title: ogTitle,
      description,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: ogTitle,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description,
      images: [ogImageUrl],
    },
  };
}

export default async function ConsensusPage({
  searchParams,
}: {
  searchParams: Promise<{
    season?: string;
    division?: string;
    edition?: string;
    view?: string;
  }>;
}) {
  const params = await searchParams;
  const [seasonFocus, effectiveDivision] = await Promise.all([
    getFocusedSeasonContext(params.season),
    getPreferredDivisionSlug(params.division),
  ]);
  const data = await loadConsensusPageData({
    ...params,
    season: seasonFocus.slug,
    isExplicitSeason: seasonFocus.isExplicit,
    division: effectiveDivision,
  });

  return (
    <ConsensusRankingsView
      seasons={data.seasons}
      divisions={data.divisions}
      editions={data.editions}
      selectedSeasonSlug={data.selectedSeasonSlug}
      selectedDivisionSlug={data.selectedDivisionSlug}
      selectedEditionSlug={data.selectedEditionSlug}
      leagueName={data.leagueName}
      leagueLogoUrl={data.leagueLogoUrl}
      seasonName={data.seasonName}
      divisionName={data.divisionName}
      divisionLogoUrl={data.divisionLogoUrl}
      divisionTheme={data.divisionTheme}
      editionName={data.editionName}
      submissionCount={data.submissionCount}
      isFallbackOutdated={data.isFallbackOutdated}
      latestEditionName={data.latestEditionName}
      latestEditionCount={data.latestEditionCount}
      rows={data.rows}
      contributors={data.contributors}
      receipts={data.receipts}
      canScout={data.canScout}
      initialView={params.view === "receipts" ? "receipts" : "consensus"}
    />
  );
}
