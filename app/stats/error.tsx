"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function StatsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[Rankr] Stats route error:", error);
  }, [error]);

  return (
    <main className="min-h-[55vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-white/15 bg-[#121614] p-6 text-center shadow-2xl">
        <div className="text-xs font-bold uppercase tracking-widest text-[#f0c020]">
          Stats Temporarily Unavailable
        </div>
        <h1 className="mt-2 text-lg font-bold text-[#f0ede0]">
          Couldn&apos;t load this stats view
        </h1>
        <p className="mt-2 text-xs text-[#a6a89e]">
          Upstream stats data may be refreshing or briefly unreachable. Try
          reloading or return to the Stats overview.
        </p>
        {error.digest && (
          <p className="mt-2 font-mono text-[11px] text-[#7a7d73]">
            Ref: {error.digest}
          </p>
        )}
        <div className="mt-5 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded border border-[#f0c020]/50 bg-[#f0c020]/15 px-4 py-2 text-xs font-bold text-[#f0c020] hover:bg-[#f0c020]/25 transition"
          >
            Retry
          </button>
          <Link
            href="/stats"
            className="rounded border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-[#f0ede0] hover:bg-white/10 transition"
          >
            Stats Home
          </Link>
        </div>
      </div>
    </main>
  );
}
