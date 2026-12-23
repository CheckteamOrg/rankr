import type { Metadata } from "next";
import Link from "next/link";
import type { Division, DivisionTheme, Season, Team } from "@/types/database";
import {
  loadCachedDivisionThemes,
  loadCachedTeamHubPublicData,
} from "@/utils/cachedConfig";
import {
  getFocusedSeasonContext,
  getPreferredDivisionSlug,
} from "@/utils/focusedSeasonServer";
import { resolveSeasonFeatures } from "@/utils/seasonFeatures";
import { PICKEMS_ADMIN_ONLY } from "@/utils/pickemsFeatureGate";
import { getServerAuthContext } from "@/utils/supabase/serverAuth";
import { getChampionCatalog } from "@/utils/championData";
import {
  loadDivisionPickemsPublic,
  loadUserPickemsState,
  type PickemCrystalBallOption,
} from "@/utils/pickemsServer";
import { RetroWindow } from "@/components/RetroWindow";
import {
  PickemsHub,
  type PickemsSeasonOption,
  type PickemsTabKey,
} from "@/components/pickems/PickemsHub";

export const metadata: Metadata = {
  title: "Pick'ems | Rankr",
  alternates: { canonical: "/pickems" },
};

export const dynamic = "force-dynamic";

type SeasonWithLeague = Season & {
  leagues?: {
    id: string;
    name: string;
    short_name: string | null;
    slug: string;
    logo_url: string | null;
  } | null;
};

const VALID_TABS = new Set<PickemsTabKey>([
  "matches",
  "bracket",
  "crystal-ball",
  "leaderboard",
]);

export default async function PickemsPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string; division?: string; tab?: string }>;
}) {
  const [
    params,
    auth,
    seasonFocus,
    preferredDivSlug,
    hubData,
    divisionThemes,
  ] = await Promise.all([
    searchParams,
    getServerAuthContext(),
    getFocusedSeasonContext(undefined),
    getPreferredDivisionSlug(),
    loadCachedTeamHubPublicData(),
    loadCachedDivisionThemes(),
  ]);

  if (PICKEMS_ADMIN_ONLY && !auth.isAdmin) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-8">
        <RetroWindow title="Pick'ems — Coming Soon">
          <div className="py-8 text-center space-y-3 text-xs">
            <p className="text-[#ffe57f] font-bold text-sm">
              Pick&apos;ems, Playoff Brackets &amp; Crystal Ball are coming soon.
            </p>
            <p className="text-[#a6a89e]">
              This feature is currently in preview testing and will open before the next split.
            </p>
            <div className="flex justify-center gap-2 pt-1">
              <Link href="/schedules" className="xp-btn xp-btn-primary text-xs">
                Schedules
              </Link>
              <Link href="/stats" className="xp-btn text-xs">
                Stats
              </Link>
            </div>
          </div>
        </RetroWindow>
      </div>
    );
  }

  const allSeasons = (hubData.seasons as SeasonWithLeague[]).filter((s) => {
    const isVisible =
      Boolean(s.is_active) || Boolean(s.is_archived) || auth.isAdmin;
    return isVisible && resolveSeasonFeatures(s).pickems;
  });

  if (allSeasons.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8">
        <RetroWindow title="Pick'ems">
          <div className="py-8 text-center space-y-3 text-xs">
            <p className="text-[#e8e5d8] font-bold">
              No active seasons have Pick&apos;ems enabled yet.
            </p>
            <p className="text-[#a6a89e]">
              Check back before the next round, or browse schedules and stats in the meantime.
            </p>
            <div className="flex justify-center gap-2 pt-1">
              <Link href="/schedules" className="xp-btn xp-btn-primary text-xs">
                Schedules
              </Link>
              <Link href="/stats" className="xp-btn text-xs">
                Stats
              </Link>
            </div>
          </div>
        </RetroWindow>
      </div>
    );
  }

  const reqSeason = params.season?.trim().toLowerCase() ?? "";
  const selectedSeasonRow =
    allSeasons.find((s) => s.slug.toLowerCase() === reqSeason) ??
    allSeasons.find(
      (s) =>
        seasonFocus.slug &&
        s.slug.toLowerCase() === seasonFocus.slug.toLowerCase()
    ) ??
    allSeasons.find((s) => s.is_active && !s.is_archived) ??
    allSeasons[0];

  const seasonDivisions = (hubData.divisions as Division[]).filter(
    (d) => d.season_id === selectedSeasonRow.id
  );
  const reqDiv = params.division?.trim().toLowerCase() ?? "";
  const selectedDivision =
    seasonDivisions.find((d) => d.slug.toLowerCase() === reqDiv) ??
    seasonDivisions.find(
      (d) =>
        preferredDivSlug &&
        d.slug.toLowerCase() === preferredDivSlug.toLowerCase()
    ) ??
    seasonDivisions[0] ??
    null;

  const publicPayload = await loadDivisionPickemsPublic(
    selectedSeasonRow.id,
    selectedSeasonRow.slug,
    selectedDivision?.id ?? null
  );

  if (!publicPayload) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8">
        <RetroWindow title="Pick'ems">
          <div className="py-6 text-center text-xs text-[#a6a89e]">
            Unable to load Pick&apos;ems for this season.
          </div>
        </RetroWindow>
      </div>
    );
  }

  const needsChampions = publicPayload.crystalBallQuestions.some(
    (q) => q.answer_type === "champion"
  );

  const [userState, champCatalog] = await Promise.all([
    auth.user
      ? loadUserPickemsState(
          selectedSeasonRow.id,
          publicPayload.divisionScope,
          auth.user.id,
          publicPayload
        )
      : Promise.resolve({
          matchPicksByMatchId: {},
          bracketPick: null,
          crystalBallPicksByQuestionId: {},
        }),
    needsChampions ? getChampionCatalog().catch(() => null) : Promise.resolve(null),
  ]);

  const championOptions: PickemCrystalBallOption[] = (
    champCatalog?.champions ?? []
  )
    .map((c) => ({ value: c.name, label: c.name }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const seasonOptions: PickemsSeasonOption[] = allSeasons.map((s) => ({
    id: s.id,
    slug: s.slug,
    name: s.name,
    themeKey: s.theme_key ?? null,
    is_active: Boolean(s.is_active),
    is_archived: Boolean(s.is_archived),
    isSandbox: !Boolean(s.is_active) && !Boolean(s.is_archived),
    leagueName: s.leagues?.name ?? "League",
    leagueShortName: s.leagues?.short_name ?? s.leagues?.name ?? "League",
    leagueLogoUrl: s.leagues?.logo_url ?? null,
    leagueThemeKey:
      (s.leagues as { theme_key?: string | null } | null)?.theme_key ?? null,
  }));

  const selectedSeasonOption =
    seasonOptions.find((s) => s.id === selectedSeasonRow.id) ?? seasonOptions[0];

  const divIds = new Set(seasonDivisions.map((d) => d.id));
  const seasonTeams = (hubData.teams as Team[]).filter(
    (t) =>
      t.season_id === selectedSeasonRow.id ||
      (t.division_id ? divIds.has(t.division_id) : false)
  );

  const rawTab = params.tab?.trim().toLowerCase() as PickemsTabKey | undefined;
  const initialTab: PickemsTabKey =
    rawTab && VALID_TABS.has(rawTab) ? rawTab : "matches";

  return (
    <PickemsHub
      seasons={seasonOptions}
      selectedSeason={selectedSeasonOption}
      divisions={seasonDivisions}
      selectedDivision={selectedDivision}
      divisionThemes={divisionThemes as DivisionTheme[]}
      teams={seasonTeams}
      publicPayload={publicPayload}
      userState={userState}
      currentUser={
        auth.user
          ? {
              id: auth.user.id,
              username:
                auth.profile?.username ??
                (auth.user.user_metadata?.full_name as string | undefined) ??
                "Discord User",
              avatarUrl: auth.profile?.avatar_url ?? null,
              backupAvatarUrl: auth.profile?.backup_avatar_url ?? null,
            }
          : null
      }
      isBanned={auth.isBanned}
      championOptions={championOptions}
      initialTab={initialTab}
    />
  );
}
