import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, ShieldAlert, Sparkles } from "lucide-react";
import { createClient, createServiceClient } from "@/utils/supabase/server";
import { getBroadcastActor } from "@/utils/broadcastAuth";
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
  searchParams: Promise<{ tab?: string; pass?: string }>;
}) {
  const [{ tab, pass }, actorResult] = await Promise.all([
    searchParams,
    getBroadcastActor(),
  ]);
  const { actor, auth, invalidPassCookie } = actorResult;
  const showExpiredBanner = pass === "expired" || invalidPassCookie;

  if (!actor) {
    if (!auth.user) {
      return (
        <div className="space-y-4">
          {showExpiredBanner && (
            <div className="xp-panel border border-[#ff857a]/60 bg-[#451717]/80 px-4 py-3 text-xs text-[#ffece8] flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-[#ff857a] shrink-0 mt-0.5" />
              <div>
                <div className="font-extrabold text-[#ff857a]">
                  Broadcast Link Expired or Revoked
                </div>
                <p className="text-[#f0ede0]/90 mt-0.5">
                  Ask a League Admin or Operator for a fresh 24-hour broadcast link, or sign in with Discord below.
                </p>
              </div>
            </div>
          )}
          <SignInRequiredWindow
            title="Broadcast Studio"
            message="Sign in with Discord or open a temporary 24-hour broadcast link to access the Rankr Broadcast Control Deck."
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

    return (
      <RetroWindow title="Broadcast Studio" theme="scdl">
        <div className="py-10 px-4 text-center space-y-3">
          <ShieldAlert className="w-9 h-9 mx-auto text-[#f0c020]" />
          <h1 className="text-base font-extrabold text-[#f0ede0]">
            {showExpiredBanner
              ? "Broadcast Link Expired or Revoked"
              : "Caster Access Required"}
          </h1>
          <p className="text-xs text-[#a6a89e] max-w-md mx-auto">
            Ask a League Admin or Operator to add your Discord ID to Broadcast Casters or send you a fresh 24-hour broadcast link.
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

  const db =
    actor.kind === "guest_pass" ? createServiceClient() : await createClient();

  let channelQuery = db
    .from("broadcast_channels")
    .select("*")
    .order("updated_at", { ascending: false });

  if (!actor.isAdmin) {
    const orParts = [
      actor.kind === "user"
        ? `owner_id.eq.${actor.userId}`
        : `guest_pass_id.eq.${actor.guestPassId}`,
    ];
    if (actor.operatorLeagueIds.length > 0) {
      orParts.push(`league_id.in.(${actor.operatorLeagueIds.join(",")})`);
    }
    if (actor.isAllLeagues) {
      orParts.push("is_shared.eq.true");
    } else if (actor.casterLeagueIds.length > 0) {
      orParts.push(
        `and(is_shared.eq.true,league_id.in.(${actor.casterLeagueIds.join(",")}))`
      );
      orParts.push("and(is_shared.eq.true,league_id.is.null)");
    }
    channelQuery = channelQuery.or(orParts.join(","));
  }

  const [channelsRes, seasonsRes, divisionsRes, teamsRes, matchesRes] =
    await Promise.all([
      channelQuery,
      db
        .from("seasons")
        .select("*")
        .eq("is_active", true)
        .order("created_at", { ascending: false }),
      db.from("divisions").select("*").order("name"),
      db.from("teams").select("*").order("default_order", { ascending: true }),
      db
        .from("season_matches")
        .select("*")
        .order("scheduled_at", { ascending: true, nullsFirst: false })
        .order("stage", { ascending: true })
        .order("round_number", { ascending: true }),
    ]);

  const allSeasons = (seasonsRes.data ?? []) as Season[];
  const scopedSeasons = actor.isAllLeagues
    ? allSeasons
    : allSeasons.filter((s) => actor.casterLeagueIds.includes(s.league_id));

  const seasonIdSet = new Set(scopedSeasons.map((s) => s.id));
  const scopedDivisions = ((divisionsRes.data ?? []) as Division[]).filter((d) =>
    seasonIdSet.has(d.season_id)
  );
  const divIdSet = new Set(scopedDivisions.map((d) => d.id));
  const scopedTeams = ((teamsRes.data ?? []) as Team[]).filter(
    (t) =>
      (t.season_id && seasonIdSet.has(t.season_id)) ||
      (t.division_id && divIdSet.has(t.division_id))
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
      isAdmin={actor.isAdmin}
      operatorLeagueIds={actor.operatorLeagueIds}
      guestPassInfo={
        actor.kind === "guest_pass"
          ? {
              id: actor.guestPassId,
              label: actor.label,
              expiresAt: actor.expiresAt,
            }
          : null
      }
    />
  );
}
