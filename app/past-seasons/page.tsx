import type { Metadata } from "next";
import { getOrComputeMemory } from "@/utils/serverMemoryCache";
import Link from "next/link";
import { Archive, Award } from "lucide-react";
import { RetroWindow } from "@/components/RetroWindow";
import { createPublicClient } from "@/utils/supabase/server";

export const metadata: Metadata = {
  title: "Past Seasons | Rankr",
  description: "Read-only archive of completed league seasons.",
  alternates: { canonical: "/past-seasons" },
};

export const dynamic = "force-dynamic";

const loadPastSeasonsCached = async () =>
  getOrComputeMemory(
    "all",
    {
      namespace: "past-seasons",
      ttlMs: 3_600_000,
      maxEntries: 1,
      tags: ["home-stats", "public-stats"],
    },
    async () => {
      const supabase = createPublicClient();
      const [{ data: seasonsRaw }, { data: divisionsRaw }] = await Promise.all([
        supabase
          .from("seasons")
          .select(
            "id, name, slug, is_active, is_archived, created_at, leagues ( id, name, short_name, logo_url )"
          )
          .eq("is_archived", true)
          .order("created_at", { ascending: false }),
        supabase.from("divisions").select("id, season_id"),
      ]);
      return { seasonsRaw: seasonsRaw ?? [], divisionsRaw: divisionsRaw ?? [] };
    }
  );

export default async function PastSeasonsPage() {
  const { seasonsRaw, divisionsRaw } = await loadPastSeasonsCached();

  const divCountBySeason = new Map<string, number>();
  for (const d of divisionsRaw ?? []) {
    const sid = String((d as { season_id: string }).season_id);
    divCountBySeason.set(sid, (divCountBySeason.get(sid) ?? 0) + 1);
  }

  const archived = (seasonsRaw ?? []) as unknown as {
    id: string;
    name: string;
    slug: string;
    leagues?:
      | { name?: string; short_name?: string | null; logo_url?: string | null }
      | { name?: string; short_name?: string | null; logo_url?: string | null }[]
      | null;
  }[];

  return (
    <RetroWindow title="Past Seasons" theme="scdl">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 text-xs text-[#a6a89e]">
          <span className="inline-flex items-center gap-1.5 font-bold uppercase text-[#f0c020]">
            <Archive className="w-3.5 h-3.5" />
            <span>Archived Seasons ({archived.length})</span>
          </span>
          <Link href="/" className="text-[#f0c020] hover:underline font-bold">
            &larr; Home
          </Link>
        </div>

        {archived.length === 0 ? (
          <div className="xp-inset p-6 text-center text-xs text-[#a6a89e]">
            No archived seasons yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {archived.map((s) => {
              const leagueObj = Array.isArray(s.leagues)
                ? s.leagues[0]
                : s.leagues;
              const leagueName = leagueObj?.name ?? "League";
              const logoUrl = leagueObj?.logo_url ?? null;
              const divCount = divCountBySeason.get(s.id) ?? 0;

              return (
                <div
                  key={s.id}
                  className="xp-inset p-3 space-y-2.5 text-xs border border-white/10"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {logoUrl ? (
                      <img
                        src={logoUrl}
                        alt={leagueName}
                        className="w-9 h-9 object-contain shrink-0"
                      />
                    ) : (
                      <Award className="w-8 h-8 text-[#c89b3c] shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-bold uppercase text-[#a6a89e] truncate">
                        {leagueName}
                      </div>
                      <div className="text-sm font-extrabold text-[#f0ede0] truncate">
                        {s.name}
                      </div>
                    </div>
                    {divCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-[#c89b3c]/15 border border-[#c89b3c]/50 text-[10px] font-bold uppercase text-[#f0c020] shrink-0">
                        {divCount} {divCount === 1 ? "Div" : "Divs"}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/10">
                    <Link
                      href={`/stats?season=${encodeURIComponent(s.slug)}`}
                      prefetch={false}
                      className="xp-btn text-[11px] px-2.5 py-1"
                    >
                      Stats
                    </Link>
                    <Link
                      href={`/consensus?season=${encodeURIComponent(s.slug)}`}
                      prefetch={false}
                      className="xp-btn text-[11px] px-2.5 py-1"
                    >
                      Consensus
                    </Link>
                    <Link
                      href={`/schedules?season=${encodeURIComponent(s.slug)}`}
                      prefetch={false}
                      className="xp-btn text-[11px] px-2.5 py-1"
                    >
                      Schedules
                    </Link>
                    <Link
                      href={`/browse?season=${encodeURIComponent(s.slug)}`}
                      prefetch={false}
                      className="xp-btn text-[11px] px-2.5 py-1"
                    >
                      Browse
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </RetroWindow>
  );
}
