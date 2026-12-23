import Link from "next/link";
import { Archive, ArrowRight } from "lucide-react";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import {
  DEFAULT_SEASON_FEATURES,
  type SeasonFeatures,
} from "@/utils/seasonFeatures";
import { PICKEMS_ADMIN_ONLY } from "@/utils/pickemsFeatureGate";

interface ArchivedSeasonBannerProps {
  seasonSlug: string;
  seasonName: string;
  leagueShortName?: string | null;
  activePage:
    | "stats"
    | "consensus"
    | "schedules"
    | "browse"
    | "runback"
    | "pickems";
  enabledFeatures?: Partial<SeasonFeatures> | null;
  /** True only when Runback is genuinely active & backed by recorded season stats. */
  runbackAvailable?: boolean;
}

const ARCHIVE_LINKS: {
  key: ArchivedSeasonBannerProps["activePage"];
  label: string;
  path: string;
}[] = [
  { key: "stats", label: "Stats", path: "/stats" },
  { key: "runback", label: "Runback", path: "/stats/runback" },
  { key: "consensus", label: "Consensus", path: "/consensus" },
  { key: "schedules", label: "Schedules", path: "/schedules" },
  { key: "pickems", label: "Pick'ems", path: "/pickems" },
  { key: "browse", label: "Browse", path: "/browse" },
];

export function ArchivedSeasonBanner({
  seasonSlug,
  seasonName,
  leagueShortName,
  activePage,
  enabledFeatures,
  runbackAvailable = false,
}: ArchivedSeasonBannerProps) {
  const features: SeasonFeatures = {
    ...DEFAULT_SEASON_FEATURES,
    ...(enabledFeatures ?? {}),
  };

  const visibleLinks = ARCHIVE_LINKS.filter((item) => {
    if (item.key === activePage) return true;
    if (item.key === "stats") return features.standings || features.playerStats;
    if (item.key === "runback") return features.playerStats && runbackAvailable;
    if (item.key === "consensus" || item.key === "browse") {
      return features.content;
    }
    if (item.key === "schedules") return features.schedules;
    if (item.key === "pickems") return !PICKEMS_ADMIN_ONLY && Boolean(features.pickems);
    return true;
  });

  const liveHref =
    activePage === "schedules"
      ? "/schedules?season=all"
      : activePage === "pickems"
      ? "/pickems"
      : activePage === "consensus"
      ? "/consensus?season=all"
      : activePage === "browse"
      ? "/browse?season=all"
      : "/stats?season=all";

  return (
    <div className="xp-inset border border-[#c89b3c]/50 bg-[#231d10]/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-2 min-w-0">
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#c89b3c]/20 border border-[#c89b3c]/60 text-[10px] font-extrabold uppercase tracking-wider text-[#f0c020] shrink-0">
          <Archive className="w-3 h-3" />
          <span>Archived</span>
        </span>
        <span className="font-bold text-[#f0ede0] truncate">
          {leagueShortName ? `${leagueShortName} · ` : ""}
          {seasonName}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {visibleLinks.map((item) => {
          const isCurrent = item.key === activePage;
          return (
            <Link
              key={item.key}
              href={`${item.path}?season=${encodeURIComponent(seasonSlug)}`}
              prefetch={false}
              className={`xp-btn !text-[11px] !px-2.5 !py-0.5 ${
                isCurrent ? "xp-btn-gold" : ""
              }`}
            >
              {item.key === "runback" && (
                <RankrLogoIcon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isCurrent ? "text-[#1a1508]" : "text-[#f0c020]"
                  }`}
                />
              )}
              <span>{item.label}</span>
            </Link>
          );
        })}
        <Link
          href={liveHref}
          prefetch={false}
          className="xp-btn xp-btn-primary !text-[11px] !px-2.5 !py-0.5 ml-0.5"
        >
          <span>Exit Archive</span>
          <ArrowRight className="w-3 h-3 shrink-0" />
        </Link>
      </div>
    </div>
  );
}
