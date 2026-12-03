import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { RetroWindow } from "@/components/RetroWindow";
import { CasterSetupGuide } from "@/components/broadcast/CasterSetupGuide";

export const metadata: Metadata = {
  title: "OBS Caster Setup Guide | Rankr",
  description:
    "Step-by-step OBS Browser Source setup guide for Rankr Broadcast Overlays.",
  alternates: { canonical: "/broadcast/guide" },
};

export default function BroadcastGuidePage() {
  return (
    <div className="space-y-4">
      <Link href="/broadcast" className="xp-btn text-xs inline-flex">
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Broadcast Studio</span>
      </Link>
      <RetroWindow title="OBS Caster Setup Guide" theme="scdl">
        <CasterSetupGuide />
      </RetroWindow>
    </div>
  );
}
