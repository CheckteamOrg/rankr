import type { Metadata } from "next";
import { createPublicClient } from "@/utils/supabase/server";
import { loadBroadcastPayload } from "@/utils/broadcastPayloadServer";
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
  title: "Broadcast Studio Demo | Rankr",
  description:
    "Try Rankr's interactive OBS Broadcast Studio with live league stats — local browser sandbox, nothing saved.",
  alternates: { canonical: "/broadcast/demo" },
  openGraph: {
    title: "Broadcast Studio Demo | Rankr",
    description:
      "Interactive OBS Broadcast Studio sandbox with live league stats — explore all scenes locally without saving.",
  },
};

export default async function BroadcastStudioDemoPage() {
  const supabase = createPublicClient();

  const [seasonsRes, divisionsRes, teamsRes, matchesRes] = await Promise.all([
    supabase
      .from("seasons")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false }),
    supabase.from("divisions").select("*").order("name"),
    supabase
      .from("teams")
      .select("*")
      .order("default_order", { ascending: true }),
    supabase
      .from("season_matches")
      .select("*")
      .order("scheduled_at", { ascending: true, nullsFirst: false })
      .order("stage", { ascending: true })
      .order("round_number", { ascending: true }),
  ]);

  const scopedSeasons = (seasonsRes.data ?? []) as Season[];
  const seasonIdSet = new Set(scopedSeasons.map((s) => s.id));
  const scopedDivisions = ((divisionsRes.data ?? []) as Division[]).filter(
    (d) => seasonIdSet.has(d.season_id)
  );
  const divIdSet = new Set(scopedDivisions.map((d) => d.id));
  const scopedTeams = ((teamsRes.data ?? []) as Team[]).filter(
    (t) =>
      (t.season_id && seasonIdSet.has(t.season_id)) ||
      (t.division_id && divIdSet.has(t.division_id))
  );
  const teamIdSet = new Set(scopedTeams.map((t) => t.id));
  const scopedMatches = ((matchesRes.data ?? []) as SeasonMatch[]).filter((m) =>
    seasonIdSet.has(m.season_id)
  );

  // Pick a rich default showcase matchup for instant preview
  const defaultSeason = scopedSeasons[0] ?? null;
  const seasonDivs = defaultSeason
    ? scopedDivisions.filter((d) => d.season_id === defaultSeason.id)
    : scopedDivisions;
  const seasonMatches = defaultSeason
    ? scopedMatches.filter(
        (m) =>
          m.season_id === defaultSeason.id &&
          m.team_a_id &&
          m.team_b_id &&
          teamIdSet.has(m.team_a_id) &&
          teamIdSet.has(m.team_b_id)
      )
    : [];

  const nowMs = Date.now();
  const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
  const upcomingSeasonMatches = seasonMatches
    .filter((m) => {
      const ts = m.scheduled_at ? Date.parse(m.scheduled_at) : NaN;
      return (
        m.status !== "completed" &&
        (Number.isNaN(ts) || nowMs <= ts + SIX_HOURS_MS)
      );
    })
    .sort((a, b) => {
      const aTs = a.scheduled_at ? Date.parse(a.scheduled_at) : NaN;
      const bTs = b.scheduled_at ? Date.parse(b.scheduled_at) : NaN;
      const aValid = !Number.isNaN(aTs);
      const bValid = !Number.isNaN(bTs);
      if (aValid && bValid && aTs !== bTs) return aTs - bTs;
      if (aValid !== bValid) return aValid ? -1 : 1;
      const aStage = a.stage === "playoffs" ? 1 : 0;
      const bStage = b.stage === "playoffs" ? 1 : 0;
      if (aStage !== bStage) return aStage - bStage;
      return a.round_number - b.round_number;
    });

  const showcaseMatch =
    upcomingSeasonMatches[0] ??
    seasonMatches[seasonMatches.length - 1] ??
    null;

  let defaultDivisionId: string | null =
    showcaseMatch?.division_id ?? seasonDivs[0]?.id ?? null;
  let defaultTeamAId: string | null = showcaseMatch?.team_a_id ?? null;
  let defaultTeamBId: string | null = showcaseMatch?.team_b_id ?? null;

  if (
    showcaseMatch?.game1_blue_team_id &&
    (showcaseMatch.game1_blue_team_id === showcaseMatch.team_a_id ||
      showcaseMatch.game1_blue_team_id === showcaseMatch.team_b_id)
  ) {
    defaultTeamAId = showcaseMatch.game1_blue_team_id;
    defaultTeamBId =
      showcaseMatch.game1_blue_team_id === showcaseMatch.team_a_id
        ? showcaseMatch.team_b_id
        : showcaseMatch.team_a_id;
  }

  if (!defaultTeamAId || !defaultTeamBId) {
    const divWithTeams =
      seasonDivs.find(
        (d) => scopedTeams.filter((t) => t.division_id === d.id).length >= 2
      ) ?? seasonDivs[0];
    if (divWithTeams) {
      defaultDivisionId = divWithTeams.id;
      const divTeams = scopedTeams
        .filter((t) => t.division_id === divWithTeams.id)
        .sort((a, b) => a.name.localeCompare(b.name));
      defaultTeamAId = divTeams[0]?.id ?? null;
      defaultTeamBId = divTeams[1]?.id ?? null;
    }
  }

  const nowIso = new Date().toISOString();
  const demoChannel: BroadcastChannel = {
    id: "demo-channel",
    slug: "demo",
    title: "Interactive Demo",
    owner_id: "demo",
    league_id: defaultSeason?.league_id ?? null,
    season_id: defaultSeason?.id ?? null,
    division_id: defaultDivisionId,
    team_a_id: defaultTeamAId,
    team_b_id: defaultTeamBId,
    best_of: showcaseMatch?.best_of ?? 3,
    round_label: showcaseMatch?.round_label ?? null,
    active_scene: "overview",
    scene_config: {
      laneFocus: "all",
      standingsView: "table",
      backdrop: "rankr",
      subbedOut: [],
    },
    created_at: nowIso,
    updated_at: nowIso,
  };

  const initialPayload = defaultSeason
    ? await loadBroadcastPayload({
        seasonSlug: defaultSeason.slug,
        seasonId: defaultSeason.id,
        divisionId: defaultDivisionId,
        teamAId: defaultTeamAId,
        teamBId: defaultTeamBId,
        roundLabel: demoChannel.round_label,
        bestOf: demoChannel.best_of,
      }).catch(() => null)
    : null;

  return (
    <BroadcastStudioClient
      demoMode
      initialChannels={[demoChannel]}
      initialPayload={initialPayload}
      seasons={scopedSeasons}
      divisions={scopedDivisions}
      teams={scopedTeams}
      upcomingMatches={scopedMatches}
    />
  );
}
