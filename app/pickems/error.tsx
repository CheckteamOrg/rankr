"use client";

import React from "react";
import Link from "next/link";
import { RetroWindow } from "@/components/RetroWindow";

export default function PickemsError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      <RetroWindow title="Pick'ems">
        <div className="py-6 text-center space-y-3 text-xs">
          <p className="text-[#e8e5d8] font-bold">
            Something went wrong loading Pick&apos;ems.
          </p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={reset}
              className="xp-btn xp-btn-primary text-xs"
            >
              Try Again
            </button>
            <Link href="/schedules" className="xp-btn text-xs">
              Schedules
            </Link>
          </div>
        </div>
      </RetroWindow>
    </div>
  );
}
