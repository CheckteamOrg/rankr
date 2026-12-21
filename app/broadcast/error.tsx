"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function BroadcastError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[Rankr] Broadcast route error:", error);
  }, [error]);

  return (
    <main className="min-h-[55vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-white/15 bg-[#121614] p-6 text-center shadow-2xl">
        <div className="text-xs font-bold uppercase tracking-widest text-[#f0c020]">
          Broadcast Studio Error
        </div>
        <h1 className="mt-2 text-lg font-bold text-[#f0ede0]">
          Broadcast deck encountered an error
        </h1>
        <p className="mt-2 text-xs text-[#a6a89e]">
          Your OBS overlay channels remain stored safely in Supabase. Reload to
          reconnect.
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
            Reconnect
          </button>
          <Link
            href="/"
            className="rounded border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-[#f0ede0] hover:bg-white/10 transition"
          >
            Back to Home
          </Link>
        </div>
      </div>
    </main>
  );
}
