import Link from "next/link";
import { Archive, ArrowRight } from "lucide-react";

interface ArchivedSeasonBannerProps {
  seasonSlug: string;
  seasonName: string;
  leagueShortName?: string | null;
  activePage: "stats" | "consensus" | "schedules" | "browse" | "runback";
}

const ARCHIVE_LINKS: {
  key: ArchivedSeasonBannerProps["activePage"];
  label: string;
  path: string;
}[] = [
  { key: "stats", label: "Stats", path: "/stats" },
  { key: "runback", label: "Season Runback", path: "/stats/runback" },
  { key: "consensus", label: "Consensus", path: "/consensus" },
  { key: "schedules", label: "Schedules", path: "/schedules" },
  { key: "browse", label: "Browse", path: "/browse" },
];

export function ArchivedSeasonBanner({
  seasonSlug,
  seasonName,
  leagueShortName,
  activePage,
}: ArchivedSeasonBannerProps) {
  const liveHref =
    activePage === "schedules"
      ? "/schedules?season=all"
      : activePage === "consensus"
      ? "/consensus?season=all"
      : activePage === "browse"
      ? "/browse?season=all"
      : "/stats?season=all";

  return (
    <div className="xp-inset border border-[#c89b3c]/50 bg-[#2a2210]/60 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-2 min-w-0">
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#c89b3c]/20 border border-[#c89b3c]/60 text-[10px] font-extrabold uppercase text-[#f0c020] shrink-0">
          <Archive className="w-3 h-3" />
          <span>Archived</span>
        </span>
        <span className="font-bold text-[#f0ede0] truncate">
          {leagueShortName ? `${leagueShortName} · ` : ""}
          {seasonName}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {ARCHIVE_LINKS.map((item) => {
          const isCurrent = item.key === activePage;
          return (
            <Link
              key={item.key}
              href={`${item.path}?season=${encodeURIComponent(seasonSlug)}`}
              prefetch={false}
              className={`px-2 py-0.5 rounded border text-[11px] font-bold transition ${
                isCurrent
                  ? "bg-[#c89b3c]/25 border-[#f0c020]/70 text-[#f0c020]"
                  : "bg-black/35 border-white/10 text-[#c7c5b8] hover:text-white hover:border-white/30"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
        <Link
          href={liveHref}
          prefetch={false}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#173b24] border border-[#3a804d] text-[#7cd438] hover:brightness-110 text-[11px] font-bold ml-1"
        >
          <span>Live Season</span>
          <ArrowRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
}
