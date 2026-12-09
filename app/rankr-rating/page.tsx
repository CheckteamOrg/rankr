import type { Metadata } from "next";
import Link from "next/link";
import { RetroWindow } from "@/components/RetroWindow";
import { RankrRatingGuideClient } from "@/components/RankrRatingGuideClient";

export const metadata: Metadata = {
  title: "Rankr Rating | Rankr",
  description:
    "How Rankr Rating works — role weights, playstyle fairness, and version changelog.",
  alternates: { canonical: "/rankr-rating" },
};

export default function RankrRatingPage() {
  return (
    <RetroWindow title="Rankr Rating" theme="scdl">
      <div className="space-y-4">
        <RankrRatingGuideClient />

        <div className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-2">
          <Link href="/stats" className="xp-btn text-xs">
            ← Back to Stats Dashboard
          </Link>
          <Link href="/" className="xp-btn text-xs">
            Home
          </Link>
        </div>
      </div>
    </RetroWindow>
  );
}
