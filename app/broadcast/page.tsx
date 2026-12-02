import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, ShieldAlert, Sparkles } from "lucide-react";
import { createClient } from "@/utils/supabase/server";
import {
  getCasterLeagueIds,
  getServerAuthContext,
} from "@/utils/supabase/serverAuth";
import { RetroWindow } from "@/components/RetroWindow";
import { SignInRequiredWindow } from "@/components/SignInRequiredWindow";
import { BroadcastStudioClient } from "@/components/broadcast/BroadcastStudioClient";
import type {
  BroadcastChannel,
  Division,
  Season,
  SeasonMatch,
  Team,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Broadcast Studio | Rankr",
  robots: { index: false, follow: false },
};

export default async function BroadcastStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ tab }, auth, supabase] = await Promise.all([
    searchParams,
    getServerAuthContext(),
    createClient(),
  ]);

  if (!auth.user) {
    return (
      <div className="space-y-4">
        <SignInRequiredWindow
          title="Broadcast Studio"
          message="Sign in with Discord to access the Rankr Broadcast Control Deck."
        />
        <div className="xp-panel p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-extrabold text-[#f0c020] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Want to try it out first?</span>
            </div>
            <p className="text-xs text-[#a6a89e]">
              Launch the interactive Broadcast Studio demo with real league stats — no sign-in required and nothing is saved.
            </p>
          </div>
          <Link
            href="/broadcast/demo"
            className="xp-btn xp-btn-primary text-xs shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Try Interactive Demo</span>
          </Link>
        </div>
      </div>
    );
  }

  const casterAccess = await getCasterLeagueIds(supabase, auth.discordId, auth);
  if (!casterAccess.hasCasterAccess) {
    return (
      <RetroWindow title="Broadcast Studio" theme="scdl">
        <div className="py-10 px-4 text-center space-y-3">
          <ShieldAlert className="w-9 h-9 mx-auto text-[#f0c020]" />
          <h1 className="text-base font-extrabold text-[#f0ede0]">
            Caster Access Required
          </h1>
          <p className="text-xs text-[#a6a89e] max-w-md mx-auto">
            Ask a League Admin or Operator to add your Discord ID to Broadcast Casters in League Access.
          </p>
          <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
            <Link
              href="/broadcast/demo"
              className="xp-btn xp-btn-primary text-xs inline-flex"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Try Interactive Demo</span>
            </Link>
            <Link href="/broadcast/guide" className="xp-btn text-xs inline-flex">
              <BookOpen className="w-3.5 h-3.5 text-[#f0c020]" />
              <span>View OBS Setup Guide</span>
            </Link>
          </div>
        </div>
      </RetroWindow>
    );
  }

  let channelQuery = supabase
    .from("broadcast_channels")
    .select("*")
    .order("updated_at", { ascending: false });

  if (!auth.isAdmin) {
    const orParts = [`owner_id.eq.${auth.user.id}`];
    if (auth.operatorLeagueIds.length > 0) {
      orParts.push(`league_id.in.(${auth.operatorLeagueIds.join(",")})`);
    }
    if (casterAccess.isAllLeagues) {
      orParts.push("is_shared.eq.true");
    } else if (casterAccess.leagueIds.length > 0) {
      orParts.push(
        `and(is_shared.eq.true,league_id.in.(${casterAccess.leagueIds.join(",")}))`
      );
      orParts.push("and(is_shared.eq.true,league_id.is.null)");
    }
    channelQuery = channelQuery.or(orParts.join(","));
  }

  const [channelsRes, seasonsRes, divisionsRes, teamsRes, matchesRes] =
    await Promise.all([
      channelQuery,
      supabase
        .from("seasons")
        .select("*")
        .eq("is_active", true)
        .order("created_at", { ascending: false }),
      supabase.from("divisions").select("*").order("name"),
      supabase.from("teams").select("*").order("default_order", { ascending: true }),
      supabase
        .from("season_matches")
        .select("*")
        .order("scheduled_at", { ascending: true, nullsFirst: false })
        .order("stage", { ascending: true })
        .order("round_number", { ascending: true }),
    ]);

  const allSeasons = (seasonsRes.data ?? []) as Season[];
  const scopedSeasons = casterAccess.isAllLeagues
    ? allSeasons
    : allSeasons.filter((s) => casterAccess.leagueIds.includes(s.league_id));

  const seasonIdSet = new Set(scopedSeasons.map((s) => s.id));
  const scopedDivisions = ((divisionsRes.data ?? []) as Division[]).filter((d) =>
    seasonIdSet.has(d.season_id)
  );
  const divIdSet = new Set(scopedDivisions.map((d) => d.id));
  const scopedTeams = ((teamsRes.data ?? []) as Team[]).filter((t) =>
    divIdSet.has(t.division_id)
  );
  const scopedMatches = ((matchesRes.data ?? []) as SeasonMatch[]).filter((m) =>
    seasonIdSet.has(m.season_id)
  );

  return (
    <BroadcastStudioClient
      initialChannels={
        !channelsRes.error ? ((channelsRes.data ?? []) as BroadcastChannel[]) : []
      }
      seasons={scopedSeasons}
      divisions={scopedDivisions}
      teams={scopedTeams}
      upcomingMatches={scopedMatches}
      defaultTab={tab === "guide" ? "guide" : "deck"}
      isAdmin={auth.isAdmin}
      operatorLeagueIds={auth.operatorLeagueIds}
    />
  );
}
