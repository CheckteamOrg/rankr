import { createClient } from "@/utils/supabase/server";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";
import { getCreatorAccessSummary } from "@/utils/allowlist";
import { CreateWorkspace } from "@/components/CreateWorkspace";
import { RetroWindow } from "@/components/RetroWindow";
import { getFocusedSeasonSlug } from "@/utils/focusedSeasonServer";
import { resolveSeasonFeatures } from "@/utils/seasonFeatures";
import type { Blog, CreateContentType } from "@/types/database";
import { Lock } from "lucide-react";

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create Content | Rankr",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function RankPage({
  searchParams,
}: {
  searchParams: Promise<{
    type?: string;
    season?: string;
    division?: string;
    edition?: string;
    edit?: string;
  }>;
}) {
  const params = await searchParams;
  const [effectiveSeason, auth, supabase] = await Promise.all([
    getFocusedSeasonSlug(params.season),
    getServerAuthContext(),
    createClient(),
  ]);
  const user = auth.user;

  if (!user) {
    const { data: appSettings } = await supabase
      .from("app_settings")
      .select("require_allowlist")
      .eq("id", 1)
      .maybeSingle();

    const guestInitialType: CreateContentType =
      params.type === "blog" || params.edit
        ? "blog"
        : params.type === "player"
        ? "player"
        : params.type === "team"
        ? "team"
        : "champion_pool";

    return (
      <CreateWorkspace
        userId={null}
        initialAuthorName=""
        initialAuthorAvatarUrl={null}
        discordDefaultName=""
        requireAllowlist={Boolean(appSettings?.require_allowlist)}
        seasons={[]}
        divisions={[]}
        themes={[]}
        editions={[]}
        teams={[]}
        seasonPlayers={[]}
        initialType={guestInitialType}
      />
    );
  }

  const [
    { data: leagues },
    { data: seasons },
    { data: divisions },
    { data: divisionThemes },
    { data: editions },
    { data: teams },
    { data: seasonPlayers },
  ] = await Promise.all([
    supabase.from("leagues").select("id, require_allowlist"),
    supabase
      .from("seasons")
      .select("*, leagues ( * )")
      .order("is_active", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase.from("divisions").select("*").order("name"),
    supabase.from("division_themes").select("*").order("name"),
    supabase
      .from("editions")
      .select("*")
      .order("sort_order", { ascending: true }),
    supabase
      .from("teams")
      .select("*")
      .eq("is_active", true)
      .order("default_order", { ascending: true }),
    supabase
      .from("season_players")
      .select("*")
      .order("name", { ascending: true }),
  ]);

  const profile = auth.profile;

  const access = await getCreatorAccessSummary(
    supabase,
    auth.isAdmin,
    auth.discordId,
    auth.operatorLeagueIds,
    (leagues ?? []) as { id: string; require_allowlist?: boolean | null }[],
    auth.viewAs
  );

  const activeNonArchivedSeasons = (seasons ?? []).filter(
    (s) =>
      Boolean(s.is_active) &&
      !Boolean((s as { is_archived?: boolean | null }).is_archived) &&
      resolveSeasonFeatures(s).content
  );
  const allowedSeasons =
    access.allowedLeagueIds === null
      ? activeNonArchivedSeasons
      : activeNonArchivedSeasons.filter((s) =>
          access.allowedLeagueIds!.includes(s.league_id)
        );

  if (auth.isBanned) {
    const { data: banRow } = await supabase
      .from("profiles")
      .select("ban_reason")
      .eq("id", user.id)
      .maybeSingle();

    return (
      <RetroWindow title="Account Suspended" theme="scdl">
        <div className="py-8 px-4 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded xp-inset flex items-center justify-center">
            <Lock className="w-6 h-6 text-[#ff857a]" />
          </div>
          <h1 className="text-lg font-bold text-[#ff857a]">
            Your account has been suspended
          </h1>
          <p className="text-xs text-[#c7c5b8] max-w-md mx-auto">
            {banRow?.ban_reason
              ? `Reason: ${banRow.ban_reason}`
              : "You are no longer permitted to create, edit, or publish content on Rankr."}
          </p>
        </div>
      </RetroWindow>
    );
  }

  const isFullyBlocked =
    !access.canCreateUntaggedBlog &&
    access.allowedLeagueIds !== null &&
    access.allowedLeagueIds.length === 0;

  if (isFullyBlocked) {
    const blockedInitialType: CreateContentType =
      params.type === "blog" || params.edit
        ? "blog"
        : params.type === "player"
        ? "player"
        : params.type === "team"
        ? "team"
        : "champion_pool";

    return (
      <CreateWorkspace
        userId={user.id}
        initialAuthorName={profile?.username ?? "Discord User"}
        initialAuthorAvatarUrl={profile?.avatar_url ?? null}
        initialAuthorBackupAvatarUrl={profile?.backup_avatar_url ?? null}
        discordDefaultName={profile?.username ?? "Discord User"}
        blockedUser={{
          id: user.id,
          username: profile?.username ?? "Discord User",
          avatarUrl: profile?.avatar_url ?? null,
          backupAvatarUrl: profile?.backup_avatar_url ?? null,
          discordId: profile?.discord_id ?? null,
        }}
        seasons={[]}
        divisions={[]}
        themes={[]}
        editions={[]}
        teams={[]}
        seasonPlayers={[]}
        initialType={blockedInitialType}
      />
    );
  }

  const meta = (user.user_metadata ?? {}) as Record<string, string | undefined>;
  const discordDefaultName: string =
    meta.full_name ||
    meta.name ||
    meta.user_name ||
    meta.preferred_username ||
    "Discord User";

  const matchedSeason = effectiveSeason
    ? (seasons ?? []).find((s) => s.slug === effectiveSeason)
    : undefined;
  const matchedEdition =
    matchedSeason && params.edition
      ? (editions ?? []).find(
          (e) => e.season_id === matchedSeason.id && e.slug === params.edition
        )
      : undefined;

  const initialType: CreateContentType =
    params.type === "champion_pool"
      ? "champion_pool"
      : params.type === "blog" || params.edit
      ? "blog"
      : params.type === "player"
      ? "player"
      : params.type === "team"
      ? "team"
      : matchedEdition?.is_players_only
      ? "player"
      : "team";

  let initialBlog: Blog | null = null;
  if (params.edit) {
    const { data: existingBlog } = await supabase
      .from("blogs")
      .select("*")
      .eq("id", params.edit)
      .eq("user_id", user.id)
      .maybeSingle();
    initialBlog = (existingBlog as Blog | null) ?? null;
  }

  const allowedSeasonIdSet = new Set(allowedSeasons.map((s) => s.id));
  const scopedDivisions = (divisions ?? []).filter((d) =>
    allowedSeasonIdSet.has(d.season_id)
  );
  const scopedDivIdSet = new Set(scopedDivisions.map((d) => d.id));
  const scopedEditions = (editions ?? []).filter((e) =>
    allowedSeasonIdSet.has(e.season_id)
  );
  const scopedTeams = (teams ?? []).filter(
    (t) =>
      (t.season_id && allowedSeasonIdSet.has(t.season_id)) ||
      (t.division_id && scopedDivIdSet.has(t.division_id))
  );
  const scopedSeasonPlayers = (seasonPlayers ?? []).filter((sp) =>
    allowedSeasonIdSet.has(sp.season_id)
  );

  return (
    <CreateWorkspace
      userId={user.id}
      initialAuthorName={profile?.username ?? discordDefaultName}
      initialAuthorAvatarUrl={
        profile?.avatar_url ??
        (user.user_metadata?.avatar_url as string | undefined) ??
        null
      }
      initialAuthorBackupAvatarUrl={profile?.backup_avatar_url ?? null}
      discordDefaultName={discordDefaultName}
      canCreateUntaggedBlog={access.canCreateUntaggedBlog}
      seasons={allowedSeasons}
      divisions={scopedDivisions}
      themes={divisionThemes ?? []}
      editions={scopedEditions}
      teams={scopedTeams}
      seasonPlayers={scopedSeasonPlayers}
      initialType={initialType}
      initialSeasonSlug={effectiveSeason}
      initialDivisionSlug={params.division}
      initialEditionSlug={params.edition}
      initialBlog={initialBlog}
    />
  );
}
