"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[Rankr] Unhandled global error:", error);
  }, [error]);

  return (
    <html lang="en">
      <body className="min-h-screen bg-[#0c0f0d] text-[#f0ede0] flex items-center justify-center px-4">
        <div className="w-full max-w-md rounded-lg border border-white/15 bg-[#121614] p-6 text-center shadow-2xl">
          <div className="text-xs font-bold uppercase tracking-widest text-[#f0c020]">
            Rankr
          </div>
          <h1 className="mt-2 text-xl font-bold">
            Application Error
          </h1>
          <p className="mt-2 text-sm text-[#a6a89e]">
            An unexpected error occurred while rendering the page.
          </p>
          {error.digest && (
            <p className="mt-2 font-mono text-[11px] text-[#7a7d73]">
              Ref: {error.digest}
            </p>
          )}
          <button
            type="button"
            onClick={() => reset()}
            className="mt-5 rounded border border-[#f0c020]/50 bg-[#f0c020]/15 px-4 py-2 text-sm font-bold text-[#f0c020] hover:bg-[#f0c020]/25 transition"
          >
            Reload Page
          </button>
        </div>
      </body>
    </html>
  );
}
