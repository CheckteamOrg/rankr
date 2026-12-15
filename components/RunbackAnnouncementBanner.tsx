import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { RankrLogoIcon } from "@/components/RankrLogoIcon";
import { runbackHref } from "@/utils/statsLinks";

interface RunbackAnnouncementBannerProps {
  leagueName: string;
  seasonName: string;
  seasonSlug?: string | null;
}

export function RunbackAnnouncementBanner({
  leagueName,
  seasonName,
  seasonSlug,
}: RunbackAnnouncementBannerProps) {
  return (
    <div className="xp-panel border border-[#c89b3c]/70 bg-gradient-to-r from-[#173322] via-[#1c2a1f] to-[#2a2210] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs shadow-md">
      <div className="flex items-center gap-2 min-w-0">
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#f0c020]/15 border border-[#f0c020]/60 text-[10px] font-black uppercase tracking-wider text-[#f0c020] shrink-0">
          <RankrLogoIcon className="w-3.5 h-3 text-[#f0c020] shrink-0" />
          <span>Runback</span>
        </span>
        <span className="font-bold text-[#f5f2e6] leading-snug">
          {leagueName} {seasonName} Rankr Runback is live — grab your player
          &amp; team recap cards.
        </span>
      </div>

      <Link
        href={runbackHref(seasonSlug)}
        prefetch={false}
        className="xp-btn xp-btn-gold text-xs font-extrabold px-3 py-1 shrink-0"
      >
        <span>View Runback</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </Link>
    </div>
  );
}
