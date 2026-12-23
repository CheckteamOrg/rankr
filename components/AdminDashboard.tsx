"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { optimizeBlogImageForUpload } from "@/utils/blogMedia";
import type {
  AllowedDiscordUser,
  AppSettings,
  Division,
  DivisionPlayoffBracket,
  DivisionTheme,
  Edition,
  League,
  LeagueAllowedUser,
  LeagueCaster,
  LeagueOperator,
  Profile,
  Season,
  SeasonConfigBackup,
  SeasonMatch,
  SeasonPlayoffBrackets,
  SeasonPlayer,
  Team,
  TeamCaptain,
} from "@/types/database";
import { AdminDivisionsEditionsTab } from "@/components/admin/AdminDivisionsEditionsTab";
import {
  formatSeasonModeSummary,
  resolveSeasonFeatures,
} from "@/utils/seasonFeatures";
import { AdminSeasonConfigPanel } from "@/components/admin/AdminSeasonConfigPanel";
import {
  ConfirmDeleteModal,
  type ConfirmDeleteConfig,
} from "@/components/ConfirmDeleteModal";
import type { ModerationEventRow } from "@/components/admin/AdminModerationTab";
import { AdminPlayersTab } from "@/components/admin/AdminPlayersTab";
import {
  AdminSchedulePlayoffsTab,
  type AdminSchedulePlayoffsTabHandle,
} from "@/components/admin/AdminSchedulePlayoffsTab";

const AdminLeagueAccessPanel = dynamic(
  () =>
    import("@/components/admin/AdminLeagueAccessPanel").then(
      (m) => m.AdminLeagueAccessPanel
    ),
  { ssr: false }
);
const AdminRecoveryPanel = dynamic(
  () =>
    import("@/components/admin/AdminRecoveryPanel").then(
      (m) => m.AdminRecoveryPanel
    ),
  { ssr: false }
);
const AdminSiteAdminTab = dynamic(
  () =>
    import("@/components/admin/AdminSiteAdminTab").then(
      (m) => m.AdminSiteAdminTab
    ),
  { ssr: false }
);
const AdminModerationTab = dynamic(
  () =>
    import("@/components/admin/AdminModerationTab").then(
      (m) => m.AdminModerationTab
    ),
  { ssr: false }
);
const AdminThemesTab = dynamic(
  () =>
    import("@/components/admin/AdminThemesTab").then((m) => m.AdminThemesTab),
  { ssr: false }
);
import {
  AdminPickemsTab,
  type AdminPickemsTabHandle,
  type PickemsCacheEntry,
} from "@/components/admin/AdminPickemsTab";
import { RetroConfirmModal } from "@/components/RetroConfirmModal";
import { useUnsavedChangesGuard } from "@/utils/useUnsavedChangesGuard";
import {
  AdminSeasonsTab,
  type SeasonLifecycleStatus,
} from "@/components/admin/AdminSeasonsTab";
import { AdminTeamsTab } from "@/components/admin/AdminTeamsTab";
import { RetroWindow } from "@/components/RetroWindow";
import {
  LEAGUE_ROLES,
  normalizeRoster,
  type LeagueRole,
} from "@/utils/roles";
import { DEFAULT_DIVISION_THEMES } from "@/utils/themes";
import {
  Archive,
  ArrowRightLeft,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  Eye,
  Gavel,
  Lock,
  Palette,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  Trophy,
  User,
  X,
  XCircle,
} from "lucide-react";

import {
  buildMovedRankingTitle,
  deleteAdminRanking,
  executeMoveRankingEdition,
  findTargetEditionConflict,
  getEligibleTargetEditions as computeEligibleTargetEditions,
  type AdminRankingItem,
  type ConflictingRankingInfo,
} from "@/utils/adminRankingActions";

type AdminPublishedBallot = AdminRankingItem;
type ConflictingBallotInfo = ConflictingRankingInfo;

interface AdminDashboardProps {
  currentUserId: string;
  isSiteAdmin: boolean;
  initialLeagues: League[];
  initialSeasons: Season[];
  initialDivisions: Division[];
  initialThemes: DivisionTheme[];
  initialEditions: Edition[];
  initialTeams: Team[];
  initialSeasonPlayers: SeasonPlayer[];
  initialAppSettings: AppSettings;
  initialProfiles: Profile[];
  initialPublishedBallots: AdminPublishedBallot[];
  initialAllowedUsers: AllowedDiscordUser[];
  initialLeagueOperators: LeagueOperator[];
  initialLeagueAllowedUsers: LeagueAllowedUser[];
  initialLeagueCasters?: LeagueCaster[];
  initialTeamCaptains: TeamCaptain[];
  initialSeasonMatches: SeasonMatch[];
  initialSeasonBackups: SeasonConfigBackup[];
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function AdminDashboard({
  currentUserId,
  isSiteAdmin,
  initialLeagues,
  initialSeasons,
  initialDivisions,
  initialThemes,
  initialEditions,
  initialTeams,
  initialSeasonPlayers,
  initialAppSettings,
  initialProfiles,
  initialPublishedBallots,
  initialAllowedUsers,
  initialLeagueOperators,
  initialLeagueAllowedUsers,
  initialLeagueCasters = [],
  initialTeamCaptains,
  initialSeasonMatches,
  initialSeasonBackups,
}: AdminDashboardProps) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const validTabs = [
    "seasons",
    "themes",
    "access",
    "moderation",
    "site-admin",
    "config",
    "players",
    "teams",
    "schedule",
    "editions",
    "pickems",
    "recovery",
  ] as const;
  type AdminTab = (typeof validTabs)[number];
  const initialTabParam = searchParams.get("tab");
  const normalizedInitialTab =
    initialTabParam === "divisions" ? "seasons" : initialTabParam;
  const [tab, setTab] = useState<AdminTab>(
    validTabs.includes(normalizedInitialTab as AdminTab) &&
      (isSiteAdmin || normalizedInitialTab !== "site-admin")
      ? (normalizedInitialTab as AdminTab)
      : "seasons"
  );

  type PendingAdminNav =
    | { type: "tab"; tab: AdminTab }
    | { type: "season"; seasonId: string }
    | { type: "division"; divisionId: string }
    | null;
  const [pendingNav, setPendingNav] = useState<PendingAdminNav>(null);
  const [saveReceipt, setSaveReceipt] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const scheduleTabRef = useRef<AdminSchedulePlayoffsTabHandle | null>(null);
  const [scheduleDirty, setScheduleDirty] = useState(false);
  const pickemsTabRef = useRef<AdminPickemsTabHandle | null>(null);
  const [pickemsDirty, setPickemsDirty] = useState(false);
  const [pickemsCache, setPickemsCache] = useState<
    Record<string, PickemsCacheEntry>
  >({});

  function commitSelectTab(nextTab: AdminTab) {
    setTab(nextTab);
    setSaveReceipt(null);
    const params = new URLSearchParams(searchParams.toString());
    if (nextTab === "seasons") {
      params.delete("tab");
    } else {
      params.set("tab", nextTab);
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }
  const [leagues, setLeagues] = useState<League[]>(initialLeagues);
  const [seasons, setSeasons] = useState<Season[]>(initialSeasons);
  const [divisions, setDivisions] = useState<Division[]>(initialDivisions);
  const [themes, setThemes] = useState<DivisionTheme[]>(
    initialThemes.length > 0
      ? initialThemes
      : Object.values(DEFAULT_DIVISION_THEMES)
  );
  const [editions, setEditions] = useState<Edition[]>(initialEditions);
  const [teams, setTeams] = useState<Team[]>(initialTeams);
  const [savedBaseline, setSavedBaseline] = useState<{
    leagues: League[];
    seasons: Season[];
    divisions: Division[];
    themes: DivisionTheme[];
    editions: Edition[];
    teams: Team[];
  }>(() => ({
    leagues: initialLeagues,
    seasons: initialSeasons,
    divisions: initialDivisions,
    themes:
      initialThemes.length > 0
        ? initialThemes
        : Object.values(DEFAULT_DIVISION_THEMES),
    editions: initialEditions,
    teams: initialTeams,
  }));
  const [seasonPlayers, setSeasonPlayers] =
    useState<SeasonPlayer[]>(initialSeasonPlayers);
  const [appSettings, setAppSettings] =
    useState<AppSettings>(initialAppSettings);
  const [existingBlogIds, setExistingBlogIds] = useState<Set<string>>(
    () => new Set()
  );
  const [profiles, setProfiles] = useState<Profile[]>(initialProfiles);
  const [publishedBallots, setPublishedBallots] = useState<
    AdminPublishedBallot[]
  >(initialPublishedBallots);
  const [allowedUsers, setAllowedUsers] =
    useState<AllowedDiscordUser[]>(initialAllowedUsers);
  const [leagueOperators, setLeagueOperators] =
    useState<LeagueOperator[]>(initialLeagueOperators);
  const [leagueAllowedUsers, setLeagueAllowedUsers] = useState<
    LeagueAllowedUser[]
  >(initialLeagueAllowedUsers);
  const [leagueCasters, setLeagueCasters] =
    useState<LeagueCaster[]>(initialLeagueCasters);
  const [teamCaptains, setTeamCaptains] =
    useState<TeamCaptain[]>(initialTeamCaptains);
  const [seasonMatches, setSeasonMatches] =
    useState<SeasonMatch[]>(initialSeasonMatches);
  const [seasonBackups, setSeasonBackups] =
    useState<SeasonConfigBackup[]>(initialSeasonBackups);
  const [newCaptainDiscordByTeam, setNewCaptainDiscordByTeam] = useState<
    Record<string, string>
  >({});
  const [moderationEvents, setModerationEvents] = useState<
    ModerationEventRow[]
  >([]);
  const [previewRole, setPreviewRole] = useState<
    "operator" | "captain" | "public" | "banned"
  >("operator");
  const [previewCreatorAccess, setPreviewCreatorAccess] = useState<
    "none" | "league" | "global"
  >("none");
  const [previewLeagueId, setPreviewLeagueId] = useState<string>(
    initialLeagues[0]?.id ?? ""
  );
  const [previewSeasonId, setPreviewSeasonId] = useState<string>(
    initialSeasons[0]?.id ?? ""
  );
  const [previewTeamId, setPreviewTeamId] = useState<string>(
    initialTeams[0]?.id ?? ""
  );
  const [previewBusy, setPreviewBusy] = useState(false);
  const [moderationLoading, setModerationLoading] = useState(false);
  const [moderationError, setModerationError] = useState<string | null>(null);
  const [moderationRules, setModerationRules] = useState<
    { id: string; term: string; rule_type: "allow" | "block" | "flag" }[]
  >([]);
  const [moderationRulesError, setModerationRulesError] = useState<
    string | null
  >(null);
  const [newRuleTerm, setNewRuleTerm] = useState("");
  const [newRuleType, setNewRuleType] = useState<"allow" | "block" | "flag">(
    "allow"
  );
  const [newAllowedDiscordId, setNewAllowedDiscordId] = useState("");
  const [newAllowedLabel, setNewAllowedLabel] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [showAllowlist, setShowAllowlist] = useState(false);
  const [allowlistSearch, setAllowlistSearch] = useState("");
  const [movingBallot, setMovingBallot] = useState<AdminPublishedBallot | null>(
    null
  );
  const [targetEditionId, setTargetEditionId] = useState("");
  const [moveTitle, setMoveTitle] = useState("");
  const [conflictBallot, setConflictBallot] =
    useState<ConflictingBallotInfo | null>(null);
  const [checkingConflict, setCheckingConflict] = useState(false);
  const [confirmOverwriteChecked, setConfirmOverwriteChecked] = useState(false);
  const [altModal, setAltModal] = useState<{
    teamId: string;
    teamName: string;
    slotIdx: number;
    playerName: string;
    alts: string[];
  } | null>(null);
  const [altInput, setAltInput] = useState("");

  const allowedIdSet = useMemo(
    () => new Set(allowedUsers.map((u) => u.discord_id)),
    [allowedUsers]
  );

  const [selectedSeasonId, setSelectedSeasonId] = useState<string>(
    initialSeasons.find((s) => s.is_active)?.id ?? initialSeasons[0]?.id ?? ""
  );
  const seasonDivisions = useMemo(
    () => divisions.filter((d) => d.season_id === selectedSeasonId),
    [divisions, selectedSeasonId]
  );
  const [selectedDivisionId, setSelectedDivisionId] = useState<string>(
    divisionsForInit(initialDivisions, initialSeasons)
  );

  function divisionsForInit(divs: Division[], seas: Season[]) {
    const firstSeasonId =
      seas.find((s) => s.is_active)?.id ?? seas[0]?.id ?? "";
    return divs.find((d) => d.season_id === firstSeasonId)?.id ?? "";
  }

  // Ensure selectedSeasonId stays valid if the selected season or its league is deleted
  useEffect(() => {
    if (seasons.length === 0) {
      if (selectedSeasonId !== "") setSelectedSeasonId("");
    } else if (!seasons.some((s) => s.id === selectedSeasonId)) {
      const fallback =
        seasons.find((s) => s.is_active)?.id ?? seasons[0]?.id ?? "";
      setSelectedSeasonId(fallback);
    }
  }, [seasons, selectedSeasonId]);

  // Ensure selectedDivisionId never leaks from another season
  useEffect(() => {
    if (seasonDivisions.length === 0) {
      if (selectedDivisionId !== "") setSelectedDivisionId("");
    } else if (!seasonDivisions.some((d) => d.id === selectedDivisionId)) {
      setSelectedDivisionId(seasonDivisions[0].id);
    }
  }, [selectedSeasonId, seasonDivisions, selectedDivisionId]);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] =
    useState<ConfirmDeleteConfig | null>(null);
  const [lastDeletedSnapshot, setLastDeletedSnapshot] = useState<{
    id: string;
    entityType: string;
    entityName: string;
  } | null>(null);
  const [recoveryRefreshKey, setRecoveryRefreshKey] = useState(0);

  const [newLeagueName, setNewLeagueName] = useState("");
  const [newLeagueShortName, setNewLeagueShortName] = useState("");
  const [newSeasonName, setNewSeasonName] = useState("");
  const [newSeasonLeagueId, setNewSeasonLeagueId] = useState("");

  // Ensure league/team ID selectors stay valid if a league or team is deleted
  useEffect(() => {
    if (leagues.length === 0) {
      if (newSeasonLeagueId !== "") setNewSeasonLeagueId("");
    } else if (
      newSeasonLeagueId !== "" &&
      !leagues.some((l) => l.id === newSeasonLeagueId)
    ) {
      setNewSeasonLeagueId(leagues[0].id);
    }
  }, [leagues, newSeasonLeagueId]);

  useEffect(() => {
    if (leagues.length === 0) {
      if (previewLeagueId !== "") setPreviewLeagueId("");
    } else if (!leagues.some((l) => l.id === previewLeagueId)) {
      setPreviewLeagueId(leagues[0].id);
    }
  }, [leagues, previewLeagueId]);

  useEffect(() => {
    if (teams.length === 0) {
      if (previewTeamId !== "") setPreviewTeamId("");
    } else if (!teams.some((t) => t.id === previewTeamId)) {
      setPreviewTeamId(teams[0].id);
    }
  }, [teams, previewTeamId]);
  const [newDivName, setNewDivName] = useState("");
  const [newDivTheme, setNewDivTheme] = useState<string>("baron");
  const [newThemeName, setNewThemeName] = useState("");
  const [newThemePrimary, setNewThemePrimary] = useState("#dc2626");
  const [newThemeSecondary, setNewThemeSecondary] = useState("#16a34a");
  const [newThemeText, setNewThemeText] = useState("#2563eb");
  const [newEditionName, setNewEditionName] = useState("");
  const [newEditionPlayersOnly, setNewEditionPlayersOnly] = useState(false);
  const [newEditionGraded, setNewEditionGraded] = useState(false);
  const [newTeamName, setNewTeamName] = useState("");
  const [bulkPasteByRole, setBulkPasteByRole] = useState<Record<LeagueRole, string>>({
    top: "",
    jungle: "",
    mid: "",
    bot: "",
    support: "",
  });

  async function loadModerationEvents() {
    setModerationLoading(true);
    setModerationError(null);
    setModerationRulesError(null);
    try {
      const leagueIds = leagues.map((l) => l.id).filter(Boolean);
      if (!isSiteAdmin && leagueIds.length === 0) {
        setModerationEvents([]);
        setExistingBlogIds(new Set());
        return;
      }

      const evQuery = supabase
        .from("moderation_events")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(40);
      const scopedEvQuery = !isSiteAdmin
        ? evQuery.in("league_id", leagueIds)
        : evQuery;

      const [evRes, rulesRes] = await Promise.all([
        scopedEvQuery,
        isSiteAdmin
          ? supabase
              .from("moderation_rules")
              .select("id, term, rule_type")
              .order("created_at", { ascending: false })
          : Promise.resolve({ data: null, error: null }),
      ]);
      if (evRes.error) {
        setModerationError(evRes.error.message);
      } else if (evRes.data) {
        setModerationEvents(evRes.data);
        const blogIds = Array.from(
          new Set(
            evRes.data
              .filter((e) => e.content_type === "blog" && e.content_id)
              .map((e) => e.content_id as string)
          )
        );
        if (blogIds.length > 0) {
          const { data: blogRows } = await supabase
            .from("blogs")
            .select("id")
            .in("id", blogIds);
          setExistingBlogIds(new Set((blogRows ?? []).map((b) => b.id)));
        } else {
          setExistingBlogIds(new Set());
        }
      }
      if (rulesRes.error) {
        setModerationRulesError(rulesRes.error.message);
      } else if (rulesRes.data) {
        setModerationRules(rulesRes.data);
      }
    } finally {
      setModerationLoading(false);
    }
  }

  async function handleModerateAlertContent(
    ev: ModerationEventRow,
    action: "unpublish" | "delete"
  ) {
    const label = ev.title_snapshot || ev.content_type;
    const prompt =
      action === "unpublish"
        ? `Unpublish "${label}" back to draft and resolve this alert?`
        : `Permanently DELETE "${label}" and resolve this alert? This cannot be undone.`;
    if (!window.confirm(prompt)) return;

    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/moderation/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: ev.id, action }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        resolved_at?: string;
      };
      if (!res.ok) {
        setStatusMsg(json.error || `Failed to ${action} content.`);
        return;
      }
      setModerationEvents((prev) =>
        prev.map((row) =>
          row.id === ev.id
            ? {
                ...row,
                resolved: true,
                resolved_at: json.resolved_at ?? new Date().toISOString(),
              }
            : row
        )
      );
      if (ev.content_id) {
        if (ev.content_type === "blog") {
          setExistingBlogIds((prev) => {
            const next = new Set(prev);
            next.delete(ev.content_id!);
            return next;
          });
        } else {
          setPublishedBallots((prev) =>
            prev.filter((b) => b.id !== ev.content_id)
          );
        }
      }
      setStatusMsg(
        action === "unpublish"
          ? `Unpublished "${label}" to draft and resolved alert.`
          : `Deleted "${label}" and resolved alert.`
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleStartViewAs() {
    setPreviewBusy(true);
    setStatusMsg(null);
    try {
      let payload: Record<string, string>;
      let redirectTo = "/";
      if (previewRole === "operator") {
        const league = leagues.find((l) => l.id === previewLeagueId);
        if (!league) {
          setStatusMsg("Select a league to preview as operator.");
          return;
        }
        payload = {
          mode: "operator",
          leagueId: league.id,
          label: league.short_name || league.name,
        };
        redirectTo = "/admin";
      } else if (previewRole === "captain") {
        const effectiveSeasonId = previewSeasonId || selectedSeasonId;
        const seasonDivIds = new Set(
          divisions
            .filter((d) => d.season_id === effectiveSeasonId)
            .map((d) => d.id)
        );
        const seasonTeams = teams.filter(
          (t) =>
            t.season_id === effectiveSeasonId ||
            (t.division_id ? seasonDivIds.has(t.division_id) : false)
        );
        const team =
          seasonTeams.find((t) => t.id === previewTeamId) ?? seasonTeams[0];
        if (!team) {
          setStatusMsg("No teams in the selected season to preview as captain.");
          return;
        }
        payload = {
          mode: "captain",
          teamId: team.id,
          label: team.name,
        };
        redirectTo = "/schedules";
      } else if (previewRole === "banned") {
        payload = { mode: "banned", label: "Banned User" };
        redirectTo = "/";
      } else {
        if (previewCreatorAccess === "league") {
          const league = leagues.find((l) => l.id === previewLeagueId);
          if (!league) {
            setStatusMsg("Select a league for league creator preview.");
            return;
          }
          payload = {
            mode: "public",
            creatorAccess: "league",
            leagueId: league.id,
            label: league.short_name || league.name,
          };
        } else {
          payload = {
            mode: "public",
            creatorAccess: previewCreatorAccess,
            label: "Regular User (Signed-in)",
          };
        }
        redirectTo = "/";
      }

      const res = await fetch("/api/admin/view-as", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setStatusMsg(json.error || "Failed to start role preview.");
        return;
      }
      window.location.href = redirectTo;
    } finally {
      setPreviewBusy(false);
    }
  }

  async function handleAddModerationRule(e: React.FormEvent) {
    e.preventDefault();
    const clean = newRuleTerm.trim();
    if (!clean) return;
    setBusy(true);
    const { data, error } = await supabase
      .from("moderation_rules")
      .insert({ term: clean, rule_type: newRuleType })
      .select("id, term, rule_type")
      .single();
    if (error) {
      setStatusMsg(`Rule error: ${error.message}`);
    } else if (data) {
      setModerationRules((prev) => [data, ...prev]);
      setNewRuleTerm("");
      setStatusMsg(`Added ${newRuleType} rule "${clean}".`);
    }
    setBusy(false);
  }

  async function handleDeleteModerationRule(ruleId: string) {
    const rule = moderationRules.find((r) => r.id === ruleId);
    if (
      !window.confirm(
        `Delete moderation rule${rule ? ` "${rule.term}"` : ""}?`
      )
    ) {
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from("moderation_rules")
      .delete()
      .eq("id", ruleId);
    if (!error) {
      setModerationRules((prev) => prev.filter((r) => r.id !== ruleId));
    }
    setBusy(false);
  }

  useEffect(() => {
    if (tab === "moderation") {
      void loadModerationEvents();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  async function handleToggleModerationResolved(
    evId: string,
    currentResolved: boolean
  ) {
    setBusy(true);
    const nextResolved = !currentResolved;
    const resolvedAt = nextResolved ? new Date().toISOString() : null;
    const { error } = await supabase
      .from("moderation_events")
      .update({ resolved: nextResolved, resolved_at: resolvedAt })
      .eq("id", evId);
    if (!error) {
      setModerationEvents((prev) =>
        prev.map((row) =>
          row.id === evId
            ? { ...row, resolved: nextResolved, resolved_at: resolvedAt }
            : row
        )
      );
    }
    setBusy(false);
  }

  async function handleDeleteModerationEvent(evId: string, label: string) {
    if (
      !window.confirm(
        `Permanently remove the moderation alert for "${label}" from the log?`
      )
    ) {
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from("moderation_events")
      .delete()
      .eq("id", evId);
    if (!error) {
      setModerationEvents((prev) => prev.filter((row) => row.id !== evId));
    }
    setBusy(false);
  }

  async function refreshAll() {
    const [
      l,
      s,
      d,
      th,
      e,
      t,
      sp,
      cfg,
      prof,
      bal,
      allow,
      lOps,
      lAllow,
      lCasters,
      tCaps,
      sMatches,
      sBackups,
    ] = await Promise.all([
      supabase.from("leagues").select("*").order("created_at", { ascending: true }),
      supabase.from("seasons").select("*").order("created_at", { ascending: false }),
      supabase.from("divisions").select("*").order("name"),
      supabase.from("division_themes").select("*").order("name"),
      supabase.from("editions").select("*").order("sort_order", { ascending: true }),
      supabase.from("teams").select("*").order("default_order", { ascending: true }),
      supabase
        .from("season_players")
        .select("*")
        .order("name", { ascending: true }),
      supabase.from("app_settings").select("*").eq("id", 1).maybeSingle(),
      supabase.from("profiles").select("*").order("created_at", { ascending: false }),
      supabase
        .from("rankings")
        .select(
          "id, title, status, ranking_type, tier_variant, published_at, user_id, season_id, division_id, edition_id, division_name_snapshot, edition_name_snapshot, profiles ( id, username, discord_id, is_banned )"
        )
        .eq("status", "published")
        .order("published_at", { ascending: false })
        .limit(50),
      supabase
        .from("allowed_discord_users")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("league_operators")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("league_allowed_users")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("league_casters")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("team_captains")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("season_matches")
        .select("*")
        .order("round_number", { ascending: true }),
      supabase
        .from("season_config_backups")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(60),
    ]);
    const opLeagueSet = isSiteAdmin
      ? null
      : new Set(initialLeagues.map((row) => row.id));
    const scopedSeasons = s.data
      ? opLeagueSet
        ? s.data.filter((row) => opLeagueSet.has(row.league_id))
        : s.data
      : null;
    const opSeasonSet = opLeagueSet
      ? new Set((scopedSeasons ?? []).map((row) => row.id))
      : null;
    const scopedDivisions = d.data
      ? opSeasonSet
        ? d.data.filter((row) => opSeasonSet.has(row.season_id))
        : d.data
      : null;
    const opDivSet = opSeasonSet
      ? new Set((scopedDivisions ?? []).map((row) => row.id))
      : null;
    const scopedTeams = t.data
      ? opSeasonSet
        ? t.data.filter(
            (row) =>
              (row.season_id && opSeasonSet.has(row.season_id)) ||
              (row.division_id && opDivSet?.has(row.division_id))
          )
        : t.data
      : null;
    const opTeamSet = opSeasonSet
      ? new Set((scopedTeams ?? []).map((row) => row.id))
      : null;

    const scopedLeagues = l.data
      ? opLeagueSet
        ? l.data.filter((row) => opLeagueSet.has(row.id))
        : l.data
      : null;
    if (scopedLeagues) {
      setLeagues(scopedLeagues);
    }
    const scopedEditions = e.data
      ? opSeasonSet
        ? e.data.filter((row) => opSeasonSet.has(row.season_id))
        : e.data
      : null;
    if (scopedSeasons) setSeasons(scopedSeasons);
    if (scopedDivisions) setDivisions(scopedDivisions);
    if (th.data && th.data.length > 0) setThemes(th.data);
    if (scopedEditions) setEditions(scopedEditions);
    if (scopedTeams) setTeams(scopedTeams);
    setSavedBaseline((prev) => ({
      leagues: scopedLeagues ?? prev.leagues,
      seasons: scopedSeasons ?? prev.seasons,
      divisions: scopedDivisions ?? prev.divisions,
      themes: th.data && th.data.length > 0 ? th.data : prev.themes,
      editions: scopedEditions ?? prev.editions,
      teams: scopedTeams ?? prev.teams,
    }));
    if (sp.data) {
      setSeasonPlayers(
        opSeasonSet
          ? sp.data.filter((row) => opSeasonSet.has(row.season_id))
          : sp.data
      );
    }
    if (cfg.data) setAppSettings(cfg.data);
    if (prof.data) setProfiles(prof.data);
    if (bal.data) {
      setPublishedBallots(
        opSeasonSet
          ? bal.data.filter(
              (row) => Boolean(row.season_id && opSeasonSet.has(row.season_id))
            )
          : bal.data
      );
    }
    if (allow.data) setAllowedUsers(allow.data);
    if (!lOps.error && lOps.data) {
      setLeagueOperators(
        opLeagueSet
          ? lOps.data.filter((row) => opLeagueSet.has(row.league_id))
          : lOps.data
      );
    }
    if (!lAllow.error && lAllow.data) {
      setLeagueAllowedUsers(
        opLeagueSet
          ? lAllow.data.filter((row) => opLeagueSet.has(row.league_id))
          : lAllow.data
      );
    }
    if (!lCasters.error && lCasters.data) {
      setLeagueCasters(
        opLeagueSet
          ? lCasters.data.filter((row) => opLeagueSet.has(row.league_id))
          : lCasters.data
      );
    }
    if (!tCaps.error && tCaps.data) {
      setTeamCaptains(
        opTeamSet
          ? tCaps.data.filter((row) => opTeamSet.has(row.team_id))
          : tCaps.data
      );
    }
    if (!sMatches.error && sMatches.data) {
      setSeasonMatches(
        opSeasonSet
          ? sMatches.data.filter((row) => opSeasonSet.has(row.season_id))
          : sMatches.data
      );
    }
    if (!sBackups.error && sBackups.data) {
      setSeasonBackups(
        opSeasonSet
          ? sBackups.data.filter((row) => opSeasonSet.has(row.season_id))
          : sBackups.data
      );
    }
    router.refresh();
  }

  async function handleAddTeamCaptain(teamId: string, discordId: string) {
    const trimmed = discordId.trim();
    if (!trimmed) return;
    setBusy(true);
    const matchedProfile = profiles.find((p) => p.discord_id === trimmed);
    const { error } = await supabase.from("team_captains").upsert(
      {
        team_id: teamId,
        discord_id: trimmed,
        label: matchedProfile?.username || null,
        added_by: currentUserId,
      },
      { onConflict: "team_id,discord_id" }
    );
    if (error) {
      setStatusMsg(
        error.message.includes("relation")
          ? "Error: Run migration 038_schedule_captains_tournaments.sql first."
          : `Error: ${error.message}`
      );
    } else {
      setNewCaptainDiscordByTeam((prev) => ({ ...prev, [teamId]: "" }));
      setStatusMsg(`Added team captain ${trimmed}.`);
      await refreshAll();
    }
    setBusy(false);
  }

  async function handleRemoveTeamCaptain(captainId: string) {
    if (!window.confirm("Remove this team captain?")) return;
    setBusy(true);
    const { error } = await supabase
      .from("team_captains")
      .delete()
      .eq("id", captainId);
    if (error) {
      setStatusMsg(`Error: ${error.message}`);
    } else {
      setStatusMsg("Removed team captain.");
      await refreshAll();
    }
    setBusy(false);
  }

  async function handleAddLeague(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = newLeagueName.trim();
    const trimmedShort = newLeagueShortName.trim().toUpperCase();
    if (!trimmedName || !trimmedShort) {
      setStatusMsg("League name and shorthand are required.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("leagues").insert({
      name: trimmedName,
      short_name: trimmedShort,
      slug: slugify(trimmedName),
      theme_key: null,
    });
    if (!error) {
      setNewLeagueName("");
      setNewLeagueShortName("");
      setStatusMsg("League created.");
      revalidateStatsCache({ scope: "settings" });
      await refreshAll();
    } else {
      setStatusMsg(`Error: ${error.message}`);
    }
    setBusy(false);
  }

  async function handleSaveLeague(league: League) {
    const trimmedName = league.name.trim();
    const trimmedShort = (league.short_name ?? "").trim().toUpperCase();
    if (!trimmedName || !trimmedShort) {
      setStatusMsg("League name and shorthand are required.");
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from("leagues")
      .update({
        name: trimmedName,
        short_name: trimmedShort,
        logo_url: league.logo_url?.trim() || null,
        theme_key: league.theme_key?.trim() || null,
        slug: slugify(trimmedName),
      })
      .eq("id", league.id);
    setStatusMsg(error ? `Error: ${error.message}` : `Saved ${league.name}.`);
    if (!error) revalidateStatsCache({ scope: "settings" });
    await refreshAll();
    setBusy(false);
  }


  async function uploadLogoAsset(pathPrefix: string, file: File): Promise<string | null> {
    setBusy(true);
    setStatusMsg(null);
    const optimized = await optimizeBlogImageForUpload(file, "logo");
    const ext = optimized.name.split(".").pop() ?? "webp";
    const path = `${pathPrefix}-${Date.now()}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from("team-logos")
      .upload(path, optimized, { upsert: true, cacheControl: "31536000" });

    if (uploadErr) {
      setStatusMsg(`Upload failed: ${uploadErr.message}`);
      setBusy(false);
      return null;
    }

    const { data: pub } = supabase.storage.from("team-logos").getPublicUrl(path);
    return pub.publicUrl;
  }

  async function handleLeagueLogoUpload(leagueId: string, file: File) {
    const publicUrl = await uploadLogoAsset(`league-${leagueId}`, file);
    if (!publicUrl) return;
    setLeagues((prev) =>
      prev.map((l) => (l.id === leagueId ? { ...l, logo_url: publicUrl } : l))
    );
    setStatusMsg("League logo uploaded. Click Save.");
    setBusy(false);
  }

  function revalidateStatsCache(opts?: {
    seasonId?: string | null;
    scope?: "settings" | "content";
  }): Promise<void> {
    const payload: Record<string, string> = {};
    if (opts?.scope) {
      payload.scope = opts.scope;
    } else {
      const targetSeasonId = opts?.seasonId ?? selectedSeasonId;
      if (targetSeasonId) payload.seasonId = targetSeasonId;
    }
    return fetch("/api/admin/revalidate-stats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then(() => undefined)
      .catch(() => undefined);
  }

  async function handleSaveTeam(team: Team) {
    setBusy(true);
    setStatusMsg(null);
    const normalized = normalizeRoster(team.roster, team.captain);
    const captainSlot = normalized.find((s) => s.is_captain);
    const derivedCaptain = captainSlot?.name
      ? captainSlot.name.split("#")[0].trim()
      : team.captain;

    const { error } = await supabase
      .from("teams")
      .update({
        division_id: team.division_id || null,
        name: team.name,
        captain: derivedCaptain || null,
        logo_url: team.logo_url,
        roster: normalized,
        default_order: team.default_order,
        is_active: team.is_active,
        updated_at: new Date().toISOString(),
      })
      .eq("id", team.id);

    setStatusMsg(error ? `Error: ${error.message}` : `Saved ${team.name}.`);
    if (!error) revalidateStatsCache();
    await refreshAll();
    setBusy(false);
  }


  async function handleLogoUpload(teamId: string, file: File) {
    const publicUrl = await uploadLogoAsset(teamId, file);
    if (!publicUrl) return;
    setTeams((prev) =>
      prev.map((t) => (t.id === teamId ? { ...t, logo_url: publicUrl } : t))
    );
    setStatusMsg("Logo uploaded. Click Save Teams* above.");
    setBusy(false);
  }

  async function handleAddTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSeasonId || !newTeamName.trim()) return;
    setBusy(true);
    const targetDivisionId =
      seasonDivisions.length > 0 &&
      selectedDivisionId &&
      selectedDivisionId !== "__unassigned__"
        ? selectedDivisionId
        : null;
    const scopeTeams = targetDivisionId
      ? teams.filter((t) => t.division_id === targetDivisionId)
      : teams.filter((t) => t.season_id === selectedSeasonId);
    const { error } = await supabase.from("teams").insert({
      season_id: selectedSeasonId,
      division_id: targetDivisionId,
      name: newTeamName.trim(),
      captain: null,
      roster: LEAGUE_ROLES.map((r, i) => ({
        role: r.key,
        name: `Player ${i + 1}`,
        is_captain: false,
      })),
      default_order: scopeTeams.length + 1,
    });
    if (!error) {
      setNewTeamName("");
      setStatusMsg("Team added.");
      revalidateStatsCache();
      await refreshAll();
    } else {
      setStatusMsg(`Error: ${error.message}`);
    }
    setBusy(false);
  }

  async function handleAddSeason(
    e: React.FormEvent,
    explicitLeagueId?: string
  ) {
    e.preventDefault();
    const targetLeagueId =
      explicitLeagueId || newSeasonLeagueId || leagues[0]?.id;
    if (!newSeasonName.trim() || !targetLeagueId) return;
    setBusy(true);
    const { error } = await supabase.from("seasons").insert({
      league_id: targetLeagueId,
      name: newSeasonName.trim(),
      slug: slugify(newSeasonName),
      is_active: false,
    });
    if (!error) {
      setNewSeasonName("");
      setStatusMsg("Season created (inactive by default).");
      await refreshAll();
    } else {
      setStatusMsg(`Error: ${error.message}`);
    }
    setBusy(false);
  }

  async function handleSaveSeason(
    season: Season
  ): Promise<{ ok: boolean; message: string }> {
    if (!season.name.trim()) {
      return { ok: false, message: "Season name is required." };
    }
    setBusy(true);
    const basePayload: Record<string, unknown> = {
      name: season.name.trim(),
      slug: slugify(season.name),
      theme_key: season.theme_key?.trim() || null,
      is_active: season.is_active,
      stats_provider: season.stats_provider ?? "google_sheet",
      riot_tournament_id: season.riot_tournament_id?.trim() || null,
      stats_sheet_id: season.stats_sheet_id?.trim() || null,
      stats_sheet_gids:
        season.stats_sheet_gids && season.stats_sheet_gids.length > 0
          ? season.stats_sheet_gids.map((g) => g.trim()).filter(Boolean)
          : null,
      stats_playoff_gids:
        season.stats_playoff_gids && season.stats_playoff_gids.length > 0
          ? season.stats_playoff_gids.map((g) => g.trim()).filter(Boolean)
          : null,
      stats_schedule_gid: season.stats_schedule_gid?.trim() || null,
      regular_season_rounds:
        typeof season.regular_season_rounds === "number" &&
        Number.isFinite(season.regular_season_rounds) &&
        season.regular_season_rounds > 0
          ? Math.floor(season.regular_season_rounds)
          : null,
      stats_round_label: season.stats_round_label?.trim() || null,
      stats_credits_label: season.stats_credits_label?.trim() || null,
      stats_credits_url: season.stats_credits_url?.trim() || null,
      stats_credits_attribution:
        season.stats_credits_attribution?.trim() || null,
    };
    const fullPayload: Record<string, unknown> = {
      ...basePayload,
      roster_type: season.roster_type ?? "draft",
      season_structure: season.season_structure ?? "regular_playoffs",
      regular_season_format: season.regular_season_format ?? "round_robin",
      swiss_config:
        season.regular_season_format === "swiss"
          ? season.swiss_config ?? {
              winsToQualify: 3,
              lossesToEliminate: 3,
              tiebreaker: "buchholz",
              elimPromoBestOf: 3,
            }
          : null,
      fearless_draft: Boolean(season.fearless_draft),
      default_best_of:
        typeof season.default_best_of === "number" &&
        [1, 3, 5].includes(season.default_best_of)
          ? season.default_best_of
          : 1,
      enabled_features: resolveSeasonFeatures(season),
    };
    let { error } = await supabase
      .from("seasons")
      .update(fullPayload)
      .eq("id", season.id);
    if (error && error.message.includes("column")) {
      const midFallback = await supabase
        .from("seasons")
        .update(basePayload)
        .eq("id", season.id);
      error = midFallback.error;
      if (error && error.message.includes("column")) {
        const fallback = await supabase
          .from("seasons")
          .update({
            name: season.name.trim(),
            slug: slugify(season.name),
            is_active: season.is_active,
          })
          .eq("id", season.id);
        error = fallback.error;
      }
    }
    const msg = error
      ? `Error: ${error.message}`
      : `Saved Format & Data Sources for ${season.name} and queued /stats cache refresh.`;
    setStatusMsg(msg);
    if (!error) revalidateStatsCache();
    await refreshAll();
    setBusy(false);
    return { ok: !error, message: msg };
  }

  async function handleSavePlayoffBracket(
    season: Season,
    divisionId: string,
    divisionName: string,
    bracket: DivisionPlayoffBracket | null
  ) {
    setBusy(true);
    const nextBrackets: SeasonPlayoffBrackets = {
      ...(season.playoff_brackets ?? {}),
    };
    if (bracket) {
      nextBrackets[divisionId] = bracket;
    } else {
      delete nextBrackets[divisionId];
    }
    const payload =
      Object.keys(nextBrackets).length > 0 ? nextBrackets : null;

    const { error } = await supabase
      .from("seasons")
      .update({ playoff_brackets: payload })
      .eq("id", season.id);

    if (error) {
      if (
        error.message.includes("playoff_brackets") ||
        error.message.includes("column")
      ) {
        setStatusMsg(
          "Error: playoff_brackets column missing — run migration 034_season_playoff_brackets.sql in Supabase first."
        );
      } else {
        setStatusMsg(`Error saving playoff bracket: ${error.message}`);
      }
      setBusy(false);
      return;
    }

    setSeasons((prev) =>
      prev.map((item) =>
        item.id === season.id ? { ...item, playoff_brackets: payload } : item
      )
    );
    setStatusMsg(
      bracket
        ? `Saved ${bracket.format} playoff bracket for ${divisionName} (${season.name}).`
        : `Cleared playoff bracket for ${divisionName} (${season.name}).`
    );
    revalidateStatsCache();
    await refreshAll();
    setBusy(false);
  }


  async function handleSetSeasonStatus(
    season: Season,
    nextStatus: SeasonLifecycleStatus
  ) {
    if (
      nextStatus === "archived" &&
      !window.confirm(
        `Archive "${season.name}"? This will freeze all current stats, match history, and Rankr Ratings as a permanent historical snapshot in Past Seasons.`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      if (nextStatus === "archived" && !season.stats_frozen_at) {
        const freezeRes = await fetch("/api/admin/season-stats-freeze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ seasonId: season.id, action: "freeze" }),
        });
        const freezeJson = (await freezeRes.json().catch(() => ({}))) as {
          error?: string;
        };
        if (!freezeRes.ok) {
          setStatusMsg(
            `Archive aborted — failed to freeze season stats: ${
              freezeJson.error || freezeRes.status
            }`
          );
          setBusy(false);
          return;
        }
      }

      await supabase
        .from("seasons")
        .update({
          is_active: nextStatus === "active",
          is_archived: nextStatus === "archived",
        })
        .eq("id", season.id);

      if (nextStatus !== "archived" && season.stats_frozen_at) {
        setStatusMsg(
          `Unarchived "${season.name}" — stats remain frozen (${
            season.stats_rating_version ?? "locked"
          }). Click Unfreeze Stats if you want to resume live recalculation.`
        );
      } else if (nextStatus === "archived") {
        setStatusMsg(
          `Archived "${season.name}" and froze its stats & Rankr Ratings.`
        );
      }

      revalidateStatsCache({ seasonId: season.id });
      revalidateStatsCache({ scope: "content" });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleSeasonStatsFreeze(
    season: Season,
    action: "freeze" | "unfreeze"
  ) {
    if (
      action === "unfreeze" &&
      !window.confirm(
        `Unfreeze stats for "${season.name}"? This will remove the frozen snapshot (${
          season.stats_rating_version ?? "locked"
        }) and recalculate stats/Rankr Ratings live under the current algorithm.`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/season-stats-freeze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seasonId: season.id, action }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        ratingVersion?: string | null;
      };
      if (!res.ok) {
        setStatusMsg(
          `Failed to ${action} stats: ${json.error || res.status}`
        );
      } else {
        setStatusMsg(
          action === "freeze"
            ? `Froze stats & Rankr Ratings (${json.ratingVersion ?? "v2"}) for "${season.name}".`
            : `Unfroze stats for "${season.name}" — live recalculation resumed.`
        );
        await refreshAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleSeasonRunback(season: Season) {
    const nextEnabled = !Boolean(season.runback_enabled);
    const confirmMsg = nextEnabled
      ? `Publish Rankr Runback for "${season.name}"? This will make Runback banners, links, and cards publicly visible to everyone for this season.`
      : `Unpublish Rankr Runback for "${season.name}"? This will hide Runback banners and cards from the public until republished or archived.`;
    if (!window.confirm(confirmMsg)) {
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase
        .from("seasons")
        .update({ runback_enabled: nextEnabled })
        .eq("id", season.id);
      if (error) {
        setStatusMsg(
          `Failed to update Runback status for "${season.name}": ${error.message}`
        );
        return;
      }
      await Promise.all([
        revalidateStatsCache({ seasonId: season.id }),
        revalidateStatsCache({ scope: "content" }),
      ]);
      setStatusMsg(
        nextEnabled
          ? `Published Rankr Runback for "${season.name}".`
          : `Unpublished Rankr Runback for "${season.name}".`
      );
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handlePreviewRunbackLiveSite(season: Season) {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/runback-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "enable", seasonId: season.id }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setStatusMsg(
          `Failed to start Runback Live Preview: ${json.error || res.status}`
        );
        return;
      }
      window.location.href = `/?season=${encodeURIComponent(season.slug)}`;
    } finally {
      setBusy(false);
    }
  }


  async function handleAddDivisionForSeason(
    seasonId: string,
    name: string,
    themeKey: string | null
  ) {
    if (!seasonId || !name.trim()) return;
    setBusy(true);
    const matchedTheme = themeKey
      ? themes.find((t) => t.key === themeKey)
      : undefined;
    const logoUrl = matchedTheme?.default_logo_url ?? null;
    const { error } = await supabase.from("divisions").insert({
      season_id: seasonId,
      name: name.trim(),
      slug: slugify(name),
      logo_url: logoUrl,
      theme_key: themeKey?.trim() || null,
    });
    if (!error) {
      setStatusMsg("Division created.");
      revalidateStatsCache({ scope: "settings" });
      await refreshAll();
    } else {
      setStatusMsg(`Error: ${error.message}`);
    }
    setBusy(false);
  }

  async function handleSaveDivision(division: Division) {
    if (!division.name.trim()) return;
    setBusy(true);
    const { error } = await supabase
      .from("divisions")
      .update({
        name: division.name.trim(),
        slug: slugify(division.name),
        logo_url: division.logo_url?.trim() || null,
        theme_key: division.theme_key?.trim() || null,
      })
      .eq("id", division.id);
    setStatusMsg(
      error ? `Error: ${error.message}` : `Saved ${division.name}.`
    );
    if (!error) revalidateStatsCache({ scope: "settings" });
    await refreshAll();
    setBusy(false);
  }


  async function handleDivisionLogoUpload(divisionId: string, file: File) {
    const publicUrl = await uploadLogoAsset(`division-${divisionId}`, file);
    if (!publicUrl) return;
    setDivisions((prev) =>
      prev.map((d) =>
        d.id === divisionId ? { ...d, logo_url: publicUrl } : d
      )
    );
    setStatusMsg("Division logo uploaded. Click Save on that division.");
    setBusy(false);
  }

  async function handleSaveTheme(theme: DivisionTheme) {
    if (!theme.name.trim()) return;
    setBusy(true);
    const { error } = await supabase.from("division_themes").upsert({
      key: theme.key,
      league_id: theme.league_id ?? selectedSeason?.league_id ?? null,
      scope: theme.scope ?? "division",
      name: theme.name.trim(),
      primary_color: theme.primary_color,
      secondary_color: theme.secondary_color,
      accent_text_color: theme.accent_text_color,
      default_logo_url: theme.default_logo_url?.trim() || null,
    });
    setStatusMsg(
      error ? `Error: ${error.message}` : `Saved ${theme.name}.`
    );
    if (!error) revalidateStatsCache({ scope: "settings" });
    await refreshAll();
    setBusy(false);
  }


  async function handleThemeLogoUpload(
    themeKey: string,
    file: File
  ): Promise<string | null> {
    const publicUrl = await uploadLogoAsset(`theme-${themeKey}`, file);
    if (!publicUrl) return null;
    setThemes((prev) =>
      prev.map((t) =>
        t.key === themeKey ? { ...t, default_logo_url: publicUrl } : t
      )
    );
    setStatusMsg("Theme logo uploaded. Click Save Theme.");
    setBusy(false);
    return publicUrl;
  }

  async function handleCreateTheme(draft: {
    league_id: string | null;
    scope: "league" | "season" | "division";
    name: string;
    primary_color: string;
    secondary_color: string;
    accent_text_color: string;
    default_logo_url: string | null;
  }): Promise<string | null> {
    if (!draft.name.trim()) return null;
    const baseSlug = slugify(draft.name);
    if (!baseSlug) return null;
    const targetLeague = draft.league_id
      ? leagues.find((l) => l.id === draft.league_id)
      : null;
    const leagueSlug = targetLeague?.slug?.trim();
    const key = leagueSlug ? `${leagueSlug}-${baseSlug}` : baseSlug;
    setBusy(true);
    const { error } = await supabase.from("division_themes").insert({
      key,
      league_id: draft.league_id,
      scope: draft.scope,
      name: draft.name.trim(),
      primary_color: draft.primary_color,
      secondary_color: draft.secondary_color,
      accent_text_color: draft.accent_text_color,
      default_logo_url: draft.default_logo_url?.trim() || null,
    });
    if (!error) {
      setStatusMsg(`Created theme "${draft.name.trim()}".`);
      revalidateStatsCache({ scope: "settings" });
      await refreshAll();
      setBusy(false);
      return key;
    }
    setStatusMsg(`Error: ${error.message}`);
    setBusy(false);
    return null;
  }

  async function handleDeleteTheme(theme: DivisionTheme) {
    if (!confirm(`Delete theme "${theme.name}"?`)) return;
    setBusy(true);
    const { error } = await supabase
      .from("division_themes")
      .delete()
      .eq("key", theme.key);
    if (!error) {
      await Promise.all([
        supabase
          .from("leagues")
          .update({ theme_key: null })
          .eq("theme_key", theme.key),
        supabase
          .from("seasons")
          .update({ theme_key: null })
          .eq("theme_key", theme.key),
        supabase
          .from("divisions")
          .update({ theme_key: null })
          .eq("theme_key", theme.key),
      ]);
      revalidateStatsCache({ scope: "settings" });
    }
    setStatusMsg(error ? `Error: ${error.message}` : "Theme deleted.");
    await refreshAll();
    setBusy(false);
  }


  async function handleToggleKillSwitch() {
    const nextMode = !appSettings.maintenance_mode;
    if (
      nextMode &&
      !confirm(
        "Enable the Global Kill Switch? Non-admin users will see the offline maintenance screen and cannot publish."
      )
    ) {
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("app_settings").upsert({
      id: 1,
      maintenance_mode: nextMode,
      maintenance_message: appSettings.maintenance_message,
      updated_at: new Date().toISOString(),
    });
    setStatusMsg(
      error
        ? `Error: ${error.message}`
        : nextMode
        ? "Kill switch ENABLED — App is offline for non-admins."
        : "Kill switch DISABLED — App is back online."
    );
    if (!error) revalidateStatsCache({ scope: "settings" });
    await refreshAll();
    setBusy(false);
  }


  async function handleSaveMaintenanceMessage() {
    setBusy(true);
    const { error } = await supabase.from("app_settings").upsert({
      id: 1,
      maintenance_mode: appSettings.maintenance_mode,
      maintenance_message: appSettings.maintenance_message.trim(),
      updated_at: new Date().toISOString(),
    });
    setStatusMsg(
      error ? `Error: ${error.message}` : "Maintenance message saved."
    );
    if (!error) revalidateStatsCache({ scope: "settings" });
    await refreshAll();
    setBusy(false);
  }


  async function handleToggleAllowlistMode() {
    const nextRequire = !appSettings.require_allowlist;
    setBusy(true);
    const { error } = await supabase.from("app_settings").upsert({
      id: 1,
      maintenance_mode: appSettings.maintenance_mode,
      maintenance_message: appSettings.maintenance_message,
      require_allowlist: nextRequire,
      updated_at: new Date().toISOString(),
    });
    setStatusMsg(
      error
        ? `Error: ${error.message}`
        : nextRequire
        ? "Discord Allowlist ENABLED — only allowlisted Discord IDs & admins can sign in and rank."
        : "Discord Allowlist DISABLED — anyone can sign in with Discord."
    );
    if (!error) revalidateStatsCache({ scope: "settings" });
    await refreshAll();
    setBusy(false);
  }


  async function handleAddAllowedUser(discordId: string, label?: string | null) {
    const trimmed = discordId.trim();
    if (!trimmed) return;
    setBusy(true);
    const { error } = await supabase.from("allowed_discord_users").upsert({
      discord_id: trimmed,
      label: label?.trim() || null,
      added_by: currentUserId,
    });
    if (error) {
      setStatusMsg(`Error: ${error.message}`);
    } else {
      setNewAllowedDiscordId("");
      setNewAllowedLabel("");
      setStatusMsg(`Allowlisted Discord ID ${trimmed}.`);
      await refreshAll();
    }
    setBusy(false);
  }

  async function handleRemoveAllowedUser(discordId: string) {
    if (
      !window.confirm(
        `Remove Discord ID ${discordId} from the global allowlist?`
      )
    ) {
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from("allowed_discord_users")
      .delete()
      .eq("discord_id", discordId);
    setStatusMsg(
      error
        ? `Error: ${error.message}`
        : `Removed Discord ID ${discordId} from allowlist.`
    );
    await refreshAll();
    setBusy(false);
  }


  async function handleToggleBanUser(target: Profile) {
    if (target.id === currentUserId) return;
    const nextBanned = !target.is_banned;
    let reason: string | null = null;
    if (nextBanned) {
      const input = prompt(
        `Ban "${target.username}"? Enter an optional reason (or leave blank):`,
        target.ban_reason ?? ""
      );
      if (input === null) return;
      reason = input.trim() || null;
    }
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({
        is_banned: nextBanned,
        ban_reason: nextBanned ? reason : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", target.id);
    setStatusMsg(
      error
        ? `Error: ${error.message}`
        : nextBanned
        ? `Banned ${target.username}.`
        : `Unbanned ${target.username}.`
    );
    await refreshAll();
    setBusy(false);
  }


  async function handleAdminDeleteBallot(ballot: AdminPublishedBallot) {
    if (
      !confirm(
        `Permanently delete "${ballot.title || "this ranking"}"? This cannot be undone.`
      )
    ) {
      return;
    }
    setBusy(true);
    const res = await deleteAdminRanking(supabase, ballot);
    setStatusMsg(res.statusMessage);
    if (res.ok) await refreshAll();
    setBusy(false);
  }

  async function checkTargetEditionConflict(
    ballot: AdminPublishedBallot,
    nextEditionId: string
  ) {
    if (!nextEditionId) {
      setConflictBallot(null);
      return;
    }
    setCheckingConflict(true);
    const conflict = await findTargetEditionConflict(
      supabase,
      ballot,
      nextEditionId
    );
    setConflictBallot(conflict);
    setCheckingConflict(false);
  }

  function getEligibleTargetEditions(ballot: AdminPublishedBallot) {
    return computeEligibleTargetEditions(ballot, editions);
  }

  async function openMoveEditionModal(ballot: AdminPublishedBallot) {
    const seasonEds = getEligibleTargetEditions(ballot);
    const firstTarget = seasonEds[0];
    setMovingBallot(ballot);
    setTargetEditionId(firstTarget?.id ?? "");
    setMoveTitle(buildMovedRankingTitle(ballot, firstTarget));
    setConflictBallot(null);
    setConfirmOverwriteChecked(false);
    if (firstTarget) {
      await checkTargetEditionConflict(ballot, firstTarget.id);
    }
  }

  async function handleTargetEditionChange(nextEditionId: string) {
    setTargetEditionId(nextEditionId);
    setConfirmOverwriteChecked(false);
    if (!movingBallot) return;
    const nextEd = editions.find((e) => e.id === nextEditionId);
    setMoveTitle(buildMovedRankingTitle(movingBallot, nextEd));
    await checkTargetEditionConflict(movingBallot, nextEditionId);
  }

  async function handleConfirmMoveEdition() {
    if (!movingBallot || !targetEditionId) return;
    const targetEd = editions.find((e) => e.id === targetEditionId);
    if (!targetEd) return;

    setBusy(true);
    try {
      const targetSeasonRow = seasons.find((s) => s.id === targetEd.season_id);
      const targetLeagueRow = targetSeasonRow
        ? leagues.find((l) => l.id === targetSeasonRow.league_id)
        : undefined;
      const res = await executeMoveRankingEdition(supabase, {
        movingRanking: movingBallot,
        targetEdition: targetEd,
        targetSeason: targetSeasonRow
          ? {
              id: targetSeasonRow.id,
              name: targetSeasonRow.name,
              leagueName: targetLeagueRow?.name ?? null,
            }
          : null,
        moveTitle,
        conflictRanking: conflictBallot,
        confirmOverwrite: confirmOverwriteChecked,
      });
      if (res.statusMessage) setStatusMsg(res.statusMessage);
      if (res.ok) {
        setMovingBallot(null);
        await refreshAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleAddEdition(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSeasonId || !newEditionName.trim()) return;
    setBusy(true);
    const seasonEds = editions.filter((ed) => ed.season_id === selectedSeasonId);
    const nextOrder =
      seasonEds.length > 0
        ? Math.max(...seasonEds.map((ed) => ed.sort_order)) + 1
        : 0;
    const { error } = await supabase.from("editions").insert({
      season_id: selectedSeasonId,
      name: newEditionName.trim(),
      slug: slugify(newEditionName),
      sort_order: nextOrder,
      is_open: true,
      is_players_only: newEditionPlayersOnly,
      is_graded: newEditionPlayersOnly ? false : newEditionGraded,
    });
    if (!error) {
      setNewEditionName("");
      setNewEditionPlayersOnly(false);
      setNewEditionGraded(false);
      setStatusMsg("Edition created.");
      void fetch("/api/admin/revalidate-stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "content", seasonId: selectedSeasonId }),
      }).catch(() => {});
      await refreshAll();
    } else {
      setStatusMsg(`Error: ${error.message}`);
    }
    setBusy(false);
  }

  async function handleToggleEditionPlayersOnly(ed: Edition) {
    const nextVal = !Boolean(ed.is_players_only);
    setBusy(true);
    const { error } = await supabase
      .from("editions")
      .update(
        nextVal
          ? { is_players_only: true, is_graded: false }
          : { is_players_only: false }
      )
      .eq("id", ed.id);
    setStatusMsg(
      error
        ? `Error: ${error.message}`
        : nextVal
        ? `Set ${ed.name} to Players-Only (Draft Day / pre-team player tier lists only).`
        : `Set ${ed.name} to allow both Team Power Rankings and Player Tier Lists.`
    );
    if (!error) {
      void fetch("/api/admin/revalidate-stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "content", seasonId: ed.season_id }),
      }).catch(() => {});
    }
    await refreshAll();
    setBusy(false);
  }

  async function handleToggleEditionGraded(ed: Edition) {
    if (ed.is_players_only) return;
    const nextVal = !Boolean(ed.is_graded);
    setBusy(true);
    const { error } = await supabase
      .from("editions")
      .update({ is_graded: nextVal })
      .eq("id", ed.id);
    setStatusMsg(
      error
        ? `Error: ${error.message}`
        : nextVal
        ? `Marked ${ed.name} as Graded at End of Season (Receipts).`
        : `Removed Graded status from ${ed.name}.`
    );
    if (!error) {
      void fetch("/api/admin/revalidate-stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "content", seasonId: ed.season_id }),
      }).catch(() => {});
    }
    await refreshAll();
    setBusy(false);
  }

  async function handleBulkAddRolePlayers(role: LeagueRole) {
    if (!selectedSeasonId) return;
    const raw = bulkPasteByRole[role] ?? "";
    const parsed = raw
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parsed.length === 0) return;

    const existingForSeason = seasonPlayers.filter(
      (p) => p.season_id === selectedSeasonId
    );
    const seen = new Set(
      existingForSeason.map((p) => p.name.trim().toLowerCase())
    );

    const toInsert: {
      season_id: string;
      name: string;
      role: LeagueRole;
    }[] = [];
    let skipped = 0;

    for (const name of parsed) {
      const key = name.toLowerCase();
      if (seen.has(key)) {
        skipped++;
        continue;
      }
      seen.add(key);
      toInsert.push({
        season_id: selectedSeasonId,
        name,
        role,
      });
    }

    if (toInsert.length === 0) {
      setStatusMsg(
        `No new players added (${skipped} already existed in this season pool).`
      );
      return;
    }

    setBusy(true);
    const { error } = await supabase.from("season_players").insert(toInsert);
    if (!error) {
      setBulkPasteByRole((prev) => ({ ...prev, [role]: "" }));
      setStatusMsg(
        `Added ${toInsert.length} ${role} player${
          toInsert.length === 1 ? "" : "s"
        }${skipped > 0 ? ` (${skipped} duplicates skipped)` : ""}.`
      );
      await refreshAll();
    } else {
      setStatusMsg(`Error: ${error.message}`);
    }
    setBusy(false);
  }

  async function handleToggleSeasonPlayerCaptain(player: SeasonPlayer) {
    const nextCaptain = !player.is_captain;
    setSeasonPlayers((prev) =>
      prev.map((p) =>
        p.id === player.id ? { ...p, is_captain: nextCaptain } : p
      )
    );
    const { error } = await supabase
      .from("season_players")
      .update({ is_captain: nextCaptain })
      .eq("id", player.id);
    if (error) {
      setSeasonPlayers((prev) =>
        prev.map((p) =>
          p.id === player.id ? { ...p, is_captain: !nextCaptain } : p
        )
      );
      setStatusMsg(`Failed to update captain status: ${error.message}`);
      return;
    }
    setStatusMsg(
      nextCaptain
        ? `Marked ${player.name} as captain.`
        : `Removed captain status from ${player.name}.`
    );
  }

  async function handleDeleteSeasonPlayer(player: SeasonPlayer) {
    if (
      !window.confirm(
        `Remove "${player.name}" from this season's draft pool?`
      )
    ) {
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from("season_players")
      .delete()
      .eq("id", player.id);
    setStatusMsg(
      error
        ? `Error: ${error.message}`
        : `Removed ${player.name} from pool.`
    );
    await refreshAll();
    setBusy(false);
  }

  async function handleClearRolePlayers(role: LeagueRole, roleLabel: string) {
    if (!selectedSeasonId) return;
    const count = seasonPlayers.filter(
      (p) => p.season_id === selectedSeasonId && p.role === role
    ).length;
    if (count === 0) return;
    if (
      !window.confirm(
        `Remove all ${count} ${roleLabel} players from this season's pool?`
      )
    ) {
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from("season_players")
      .delete()
      .eq("season_id", selectedSeasonId)
      .eq("role", role);
    setStatusMsg(
      error
        ? `Error: ${error.message}`
        : `Cleared ${count} ${roleLabel} players from season pool.`
    );
    await refreshAll();
    setBusy(false);
  }

  async function handleStripPlayerTaglines() {
    if (!selectedSeasonId) return;
    const toUpdate = filteredSeasonPlayers
      .map((p) => ({
        id: p.id,
        oldName: p.name,
        newName: p.name.replace(/\s*#.*$/, "").trim(),
      }))
      .filter((item) => item.newName.length > 0 && item.newName !== item.oldName);

    if (toUpdate.length === 0) {
      setStatusMsg("No player names contain #taglines to strip.");
      return;
    }

    if (
      !window.confirm(
        `Strip #taglines from ${toUpdate.length} player${
          toUpdate.length === 1 ? "" : "s"
        } in this season's pool?`
      )
    ) {
      return;
    }

    setBusy(true);
    const results = await Promise.all(
      toUpdate.map((item) =>
        supabase
          .from("season_players")
          .update({ name: item.newName })
          .eq("id", item.id)
      )
    );
    const firstErr = results.find((r) => r.error)?.error;
    setStatusMsg(
      firstErr
        ? `Error: ${firstErr.message}`
        : `Stripped #taglines from ${toUpdate.length} player${
            toUpdate.length === 1 ? "" : "s"
          }.`
    );
    await refreshAll();
    setBusy(false);
  }

  async function handleSaveEdition(ed: Edition) {
    if (!ed.name.trim()) return;
    setBusy(true);
    const { error } = await supabase
      .from("editions")
      .update({
        name: ed.name.trim(),
        slug: slugify(ed.name),
      })
      .eq("id", ed.id);
    setStatusMsg(error ? `Error: ${error.message}` : `Saved ${ed.name}.`);
    await refreshAll();
    setBusy(false);
  }


  async function handleMoveEdition(index: number, direction: -1 | 1) {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= filteredEditions.length) return;
    const a = filteredEditions[index];
    const b = filteredEditions[targetIdx];

    setBusy(true);
    setStatusMsg(null);
    const { error: e1 } = await supabase
      .from("editions")
      .update({ sort_order: -999999 })
      .eq("id", a.id);
    const { error: e2 } = !e1
      ? await supabase
          .from("editions")
          .update({ sort_order: a.sort_order })
          .eq("id", b.id)
      : { error: e1 };
    const { error: e3 } = !e2
      ? await supabase
          .from("editions")
          .update({ sort_order: b.sort_order })
          .eq("id", a.id)
      : { error: e2 };

    setStatusMsg(e3 ? `Error: ${e3.message}` : "Edition order updated.");
    await refreshAll();
    setBusy(false);
  }


  async function executeSnapshotDelete(
    entityType: "league" | "season" | "division" | "edition" | "team",
    entityId: string,
    entityName: string
  ) {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/delete-entity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entityType, entityId }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        snapshotId?: string;
        error?: string;
      } | null;
      if (!res.ok || !json?.ok) {
        setStatusMsg(`Error: ${json?.error ?? "Delete failed."}`);
        return;
      }
      if (json.snapshotId) {
        setLastDeletedSnapshot({
          id: json.snapshotId,
          entityType,
          entityName,
        });
      }
      setRecoveryRefreshKey((k) => k + 1);
      setStatusMsg(`Deleted ${entityName} (backup saved).`);
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleUndoLastDelete() {
    if (!lastDeletedSnapshot) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/snapshots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "restore",
          snapshotId: lastDeletedSnapshot.id,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!res.ok || !json?.ok) {
        setStatusMsg(`Restore failed: ${json?.error ?? "Request failed."}`);
        return;
      }
      setStatusMsg(
        `Restored ${lastDeletedSnapshot.entityType} "${lastDeletedSnapshot.entityName}".`
      );
      setLastDeletedSnapshot(null);
      setRecoveryRefreshKey((k) => k + 1);
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  function handleDeleteLeague(league: League) {
    const leagueSeasons = seasons.filter((s) => s.league_id === league.id);
    const leagueSeasonIds = new Set(leagueSeasons.map((s) => s.id));
    const leagueDivs = divisions.filter((d) => leagueSeasonIds.has(d.season_id));
    const leagueDivIds = new Set(leagueDivs.map((d) => d.id));
    const leagueTeams = teams.filter(
      (t) =>
        leagueSeasonIds.has(t.season_id) ||
        (t.division_id ? leagueDivIds.has(t.division_id) : false)
    );
    const hasActiveSeason = leagueSeasons.some((s) => s.is_active);

    setPendingDelete({
      title: "Delete League",
      entityLabel: "League",
      requiredName: league.name,
      isHighRiskActive: hasActiveSeason,
      activeWarningText: "This league contains an ACTIVE season on the live site!",
      summary: `You are about to permanently delete league "${league.name}".`,
      impacts: [
        `Permanently deletes ${leagueSeasons.length} season(s), ${leagueDivs.length} division(s), ${leagueTeams.length} team(s), plus all editions, draft pools, schedules, backups, themes, and league access roles.`,
        "Published rankings and blog posts are preserved as snapshots (unassigned from this league).",
      ],
      onConfirm: async () => {
        await executeSnapshotDelete("league", league.id, league.name);
      },
    });
  }

  function handleDeleteSeason(season: Season) {
    const sDivs = divisions.filter((d) => d.season_id === season.id);
    const sDivIds = new Set(sDivs.map((d) => d.id));
    const sEds = editions.filter((e) => e.season_id === season.id);
    const sTeams = teams.filter(
      (t) =>
        t.season_id === season.id ||
        (t.division_id ? sDivIds.has(t.division_id) : false)
    );
    const sPlayers = seasonPlayers.filter((p) => p.season_id === season.id);

    setPendingDelete({
      title: "Delete Season",
      entityLabel: "Season",
      requiredName: season.name,
      isHighRiskActive: season.is_active,
      activeWarningText: "This season is currently ACTIVE on the live site!",
      summary: `You are about to permanently delete season "${season.name}".`,
      impacts: [
        `Permanently deletes ${sDivs.length} division(s), ${sEds.length} edition(s), ${sTeams.length} team(s), ${sPlayers.length} draft pool player(s), plus schedules, playoff brackets, and config backups.`,
        "Published rankings and blog posts are preserved as snapshots (unassigned from this season).",
      ],
      onConfirm: async () => {
        await executeSnapshotDelete("season", season.id, season.name);
      },
    });
  }

  function handleDeleteDivision(division: Division) {
    const divTeams = teams.filter((t) => t.division_id === division.id);
    const parentSeason = seasons.find((s) => s.id === division.season_id);

    setPendingDelete({
      title: "Delete Division",
      entityLabel: "Division",
      requiredName: division.name,
      isHighRiskActive: Boolean(parentSeason?.is_active && divTeams.length > 0),
      activeWarningText:
        "This division belongs to an ACTIVE season and has active teams.",
      summary: `You are about to permanently delete division "${division.name}".`,
      impacts: [
        `Permanently deletes ${divTeams.length} team(s), their captains, and scheduled matches in this division.`,
        "Published rankings are preserved as snapshots.",
      ],
      onConfirm: async () => {
        await executeSnapshotDelete("division", division.id, division.name);
      },
    });
  }

  function handleDeleteTeam(team: Team) {
    const parentDiv = team.division_id
      ? divisions.find((d) => d.id === team.division_id)
      : undefined;
    const parentSeason =
      seasons.find((s) => s.id === team.season_id) ??
      (parentDiv ? seasons.find((s) => s.id === parentDiv.season_id) : undefined);

    setPendingDelete({
      title: "Delete Team",
      entityLabel: "Team",
      requiredName: team.name,
      isHighRiskActive: Boolean(parentSeason?.is_active),
      activeWarningText: "This team belongs to an ACTIVE season.",
      summary: `You are about to permanently delete team "${team.name}".`,
      impacts: [
        "Team captains for this team are removed, and the team drops from active Stats standings (historical synced match data is kept and reconnects if the team is re-added).",
        "Published rankings and Consensus keep the team's name and roster snapshot.",
      ],
      onConfirm: async () => {
        await executeSnapshotDelete("team", team.id, team.name);
      },
    });
  }

  function handleDeleteEdition(ed: Edition) {
    const assignedCount = publishedBallots.filter(
      (b) => b.edition_id === ed.id
    ).length;

    setPendingDelete({
      title: "Delete Content Edition",
      entityLabel: "Edition",
      requiredName: ed.name,
      isHighRiskActive: Boolean(ed.is_open && !ed.is_archived),
      activeWarningText: "This edition is currently OPEN for submissions.",
      summary: `You are about to permanently delete content edition "${ed.name}".`,
      impacts: [
        assignedCount > 0
          ? `${assignedCount} published ranking(s) in this edition will NOT be deleted — they remain viewable via their links with snapshot metadata.`
          : "Any published rankings in this edition will NOT be deleted — they remain viewable via their links with snapshot metadata.",
        "However, they become unassigned from this edition and will drop out of Consensus until reassigned using Moderation → Move Ballot.",
      ],
      onConfirm: async () => {
        await executeSnapshotDelete("edition", ed.id, ed.name);
      },
    });
  }


  async function handleToggleEditionOpen(ed: Edition) {
    setBusy(true);
    const { error } = await supabase
      .from("editions")
      .update({ is_open: !ed.is_open })
      .eq("id", ed.id);
    if (!error) {
      void fetch("/api/admin/revalidate-stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "content", seasonId: ed.season_id }),
      }).catch(() => {});
    }
    await refreshAll();
    setBusy(false);
  }


  async function handleToggleEditionArchived(ed: Edition) {
    const nextArchived = !ed.is_archived;
    setBusy(true);
    const { error } = await supabase
      .from("editions")
      .update({
        is_archived: nextArchived,
        ...(nextArchived ? { is_open: false } : {}),
      })
      .eq("id", ed.id);
    setStatusMsg(
      error
        ? `Error: ${error.message}`
        : nextArchived
        ? `Archived ${ed.name} (drafts & edits disabled).`
        : `Unarchived ${ed.name} (remains locked until unlocked).`
    );
    if (!error) {
      void fetch("/api/admin/revalidate-stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "content", seasonId: ed.season_id }),
      }).catch(() => {});
    }
    await refreshAll();
    setBusy(false);
  }


  const selectedSeason =
    seasons.find((s) => s.id === selectedSeasonId) ?? null;
  const selectedSeasonLeague =
    leagues.find((l) => l.id === selectedSeason?.league_id) ?? null;
  const isSelectedLeagueScdl = selectedSeasonLeague?.slug === "scdl";
  const visibleThemes = useMemo(() => {
    const selectedLeagueId = selectedSeason?.league_id ?? null;
    const usedThemeKeysInSeason = new Set(
      seasonDivisions.map((d) => d.theme_key).filter(Boolean)
    );
    return themes.filter((t) => {
      if (t.league_id) {
        return selectedLeagueId ? t.league_id === selectedLeagueId : false;
      }
      if (t.key === "baron" || t.key === "dragon") {
        return isSelectedLeagueScdl;
      }
      return (
        isSelectedLeagueScdl || usedThemeKeysInSeason.has(t.key)
      );
    });
  }, [themes, selectedSeason?.league_id, seasonDivisions, isSelectedLeagueScdl]);
  useEffect(() => {
    if (visibleThemes.length === 0) {
      if (newDivTheme !== "") setNewDivTheme("");
    } else if (!visibleThemes.some((t) => t.key === newDivTheme)) {
      setNewDivTheme(visibleThemes[0].key);
    }
  }, [visibleThemes, newDivTheme]);
  const isSelectedSeasonDraft =
    (selectedSeason?.roster_type ?? "draft") === "draft";
  const seasonAllTeams = useMemo(() => {
    const divIdSet = new Set(seasonDivisions.map((d) => d.id));
    return teams.filter(
      (t) =>
        t.season_id === selectedSeasonId ||
        (t.division_id ? divIdSet.has(t.division_id) : false)
    );
  }, [teams, selectedSeasonId, seasonDivisions]);
  const unassignedSeasonTeamsCount = useMemo(
    () => seasonAllTeams.filter((t) => !t.division_id).length,
    [seasonAllTeams]
  );
  const filteredTeams =
    seasonDivisions.length === 0
      ? seasonAllTeams
      : selectedDivisionId === "__unassigned__"
      ? seasonAllTeams.filter((t) => !t.division_id)
      : selectedDivisionId
      ? seasonAllTeams.filter((t) => t.division_id === selectedDivisionId)
      : seasonAllTeams;
  const filteredEditions = editions
    .filter((e) => e.season_id === selectedSeasonId)
    .sort((a, b) => a.sort_order - b.sort_order);
  const filteredSeasonPlayers = selectedSeasonId
    ? seasonPlayers.filter((p) => p.season_id === selectedSeasonId)
    : [];

  const seasonConfigSig = (s: Season) =>
    JSON.stringify([
      s.roster_type ?? "draft",
      s.season_structure ?? "regular_playoffs",
      s.regular_season_format ?? "round_robin",
      s.swiss_config ?? null,
      Boolean(s.fearless_draft),
      s.default_best_of ?? 1,
      s.stats_round_label ?? "",
      s.stats_provider ?? "google_sheet",
      s.riot_tournament_id ?? "",
      s.stats_sheet_id ?? "",
      s.stats_sheet_gids ?? [],
      s.stats_playoff_gids ?? [],
      s.stats_schedule_gid ?? "",
      s.regular_season_rounds ?? null,
      s.stats_credits_label ?? "",
      s.stats_credits_url ?? "",
      s.stats_credits_attribution ?? "",
      resolveSeasonFeatures(s),
    ]);
  const divisionSig = (d: Division) =>
    JSON.stringify([d.name, d.theme_key, d.logo_url ?? ""]);
  const themeSig = (t: DivisionTheme) =>
    JSON.stringify([
      t.name,
      t.scope ?? "division",
      t.primary_color,
      t.secondary_color,
      t.accent_text_color,
      t.default_logo_url ?? "",
    ]);
  const teamSig = (t: Team) =>
    JSON.stringify([
      t.division_id ?? "",
      t.name,
      t.captain ?? "",
      t.logo_url ?? "",
      t.roster ?? [],
      t.default_order ?? 0,
      t.is_active ?? true,
    ]);
  const editionSig = (e: Edition) => JSON.stringify([e.name]);

  const isConfigDirty = (() => {
    if (!selectedSeason) return false;
    const base = savedBaseline.seasons.find((s) => s.id === selectedSeason.id);
    if (!base) return false;
    return seasonConfigSig(selectedSeason) !== seasonConfigSig(base);
  })();

  const dirtyDivisions = seasonDivisions.filter((d) => {
    const base = savedBaseline.divisions.find((b) => b.id === d.id);
    return base ? divisionSig(d) !== divisionSig(base) : false;
  });
  const dirtyThemes = visibleThemes.filter((th) => {
    const base = savedBaseline.themes.find((b) => b.key === th.key);
    return base ? themeSig(th) !== themeSig(base) : false;
  });
  const allDirtyThemeKeys = themes
    .filter((th) => {
      const base = savedBaseline.themes.find((b) => b.key === th.key);
      return base ? themeSig(th) !== themeSig(base) : false;
    })
    .map((th) => th.key);
  const isDivisionsDirty = dirtyDivisions.length > 0 || dirtyThemes.length > 0;

  const dirtyTeams = filteredTeams.filter((t) => {
    const base = savedBaseline.teams.find((b) => b.id === t.id);
    return base ? teamSig(t) !== teamSig(base) : false;
  });
  const isTeamsDirty = dirtyTeams.length > 0;

  const dirtyEditions = filteredEditions.filter((ed) => {
    const base = savedBaseline.editions.find((b) => b.id === ed.id);
    return base ? editionSig(ed) !== editionSig(base) : false;
  });
  const isEditionsDirty = dirtyEditions.length > 0;

  const leagueSig = (l: League) =>
    JSON.stringify([l.name, l.short_name, l.logo_url ?? "", l.theme_key ?? ""]);
  const isLeaguesDirty = leagues.some((l) => {
    const base = savedBaseline.leagues.find((b) => b.id === l.id);
    return base ? leagueSig(l) !== leagueSig(base) : false;
  });

  const isActiveTabDirty =
    tab === "seasons"
      ? isLeaguesDirty || dirtyDivisions.length > 0
      : tab === "themes"
      ? allDirtyThemeKeys.length > 0
      : tab === "config"
      ? isConfigDirty
      : tab === "teams"
      ? isTeamsDirty
      : tab === "schedule"
      ? scheduleDirty
      : tab === "editions"
      ? isEditionsDirty
      : tab === "pickems"
      ? pickemsDirty
      : false;

  useEffect(() => {
    if (!selectedSeasonId || pickemsCache[selectedSeasonId]) return;
    let active = true;
    const divId = selectedDivisionId || seasonDivisions[0]?.id || "";
    const divKey = divId || "__all__";
    Promise.all([
      fetch(`/api/admin/pickems/config?seasonId=${selectedSeasonId}`),
      fetch(
        `/api/admin/pickems/crystal-ball?seasonId=${selectedSeasonId}${divId ? `&divisionId=${divId}` : ""}`
      ),
    ])
      .then(async ([cfgRes, qRes]) => {
        if (!active || !cfgRes.ok) return;
        const cfgJson = (await cfgRes.json()) as {
          enabled: boolean;
          config: PickemsCacheEntry["config"];
        };
        let qList: PickemsCacheEntry["questionsByDiv"][string] | undefined;
        if (qRes.ok) {
          const qJson = (await qRes.json()) as {
            questions: PickemsCacheEntry["questionsByDiv"][string];
          };
          qList = qJson.questions ?? [];
        }
        setPickemsCache((prev) => {
          if (prev[selectedSeasonId]) return prev;
          return {
            ...prev,
            [selectedSeasonId]: {
              enabled: cfgJson.enabled,
              config: cfgJson.config,
              questionsByDiv: qList !== undefined ? { [divKey]: qList } : {},
            },
          };
        });
      })
      .catch(() => {
        // AdminPickemsTab will retry on mount if prefetch fails
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSeasonId]);

  useUnsavedChangesGuard(isActiveTabDirty);

  function discardUnsavedEdits() {
    setLeagues(savedBaseline.leagues);
    setSeasons(savedBaseline.seasons);
    setDivisions(savedBaseline.divisions);
    setThemes(savedBaseline.themes);
    setEditions(savedBaseline.editions);
    setTeams(savedBaseline.teams);
    setScheduleDirty(false);
    pickemsTabRef.current?.discard();
    setPickemsDirty(false);
    setSaveReceipt(null);
  }

  function commitNav(nav: NonNullable<PendingAdminNav>) {
    if (nav.type === "tab") {
      commitSelectTab(nav.tab);
    } else if (nav.type === "season") {
      setSaveReceipt(null);
      setSelectedSeasonId(nav.seasonId);
      const firstDiv = divisions.find((d) => d.season_id === nav.seasonId);
      setSelectedDivisionId(firstDiv?.id ?? "");
    } else if (nav.type === "division") {
      setSaveReceipt(null);
      setSelectedDivisionId(nav.divisionId);
    }
  }

  function handleSelectTab(nextTab: AdminTab) {
    if (nextTab === tab) return;
    if (isActiveTabDirty) {
      setPendingNav({ type: "tab", tab: nextTab });
      return;
    }
    commitSelectTab(nextTab);
  }

  function handleSelectSeason(nextSeasonId: string) {
    if (nextSeasonId === selectedSeasonId) return;
    if (isActiveTabDirty) {
      setPendingNav({ type: "season", seasonId: nextSeasonId });
      return;
    }
    commitNav({ type: "season", seasonId: nextSeasonId });
  }

  function handleSelectDivision(nextDivId: string) {
    if (nextDivId === selectedDivisionId) return;
    if (isActiveTabDirty) {
      setPendingNav({ type: "division", divisionId: nextDivId });
      return;
    }
    commitNav({ type: "division", divisionId: nextDivId });
  }

  async function handleSaveAllDivisions() {
    if (dirtyDivisions.length === 0 && dirtyThemes.length === 0) {
      setSaveReceipt({ ok: true, message: "No unsaved changes on Divisions." });
      return;
    }
    setBusy(true);
    setSaveReceipt(null);
    try {
      const divResults = await Promise.all(
        dirtyDivisions.map((d) =>
          supabase
            .from("divisions")
            .update({
              name: d.name.trim(),
              slug: slugify(d.name),
              logo_url: d.logo_url?.trim() || null,
              theme_key: d.theme_key,
            })
            .eq("id", d.id)
        )
      );
      const themeResults = await Promise.all(
        dirtyThemes.map((th) =>
          supabase.from("division_themes").upsert({
            key: th.key,
            league_id: th.league_id ?? selectedSeason?.league_id ?? null,
            name: th.name.trim(),
            primary_color: th.primary_color,
            secondary_color: th.secondary_color,
            accent_text_color: th.accent_text_color,
            default_logo_url: th.default_logo_url?.trim() || null,
          })
        )
      );
      const firstErr =
        divResults.find((r) => r.error)?.error ??
        themeResults.find((r) => r.error)?.error;
      if (firstErr) {
        const msg = `Error: ${firstErr.message}`;
        setStatusMsg(msg);
        setSaveReceipt({ ok: false, message: msg });
        return;
      }
      const parts: string[] = [];
      if (dirtyDivisions.length > 0) {
        parts.push(
          `${dirtyDivisions.length} division${
            dirtyDivisions.length === 1 ? "" : "s"
          }`
        );
      }
      if (dirtyThemes.length > 0) {
        parts.push(
          `${dirtyThemes.length} theme${dirtyThemes.length === 1 ? "" : "s"}`
        );
      }
      const msg = `Saved ${parts.join(" and ")}.`;
      setStatusMsg(msg);
      setSaveReceipt({ ok: true, message: msg });
      revalidateStatsCache();
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveAllTeams() {
    if (dirtyTeams.length === 0) {
      setSaveReceipt({ ok: true, message: "No unsaved changes on Teams." });
      return;
    }
    setBusy(true);
    setSaveReceipt(null);
    try {
      const results = await Promise.all(
        dirtyTeams.map((team) => {
          const normalized = normalizeRoster(team.roster, team.captain);
          const captainSlot = normalized.find((s) => s.is_captain);
          const derivedCaptain = captainSlot?.name
            ? captainSlot.name.split("#")[0].trim()
            : team.captain;
          return supabase
            .from("teams")
            .update({
              division_id: team.division_id || null,
              name: team.name,
              captain: derivedCaptain || null,
              logo_url: team.logo_url,
              roster: normalized,
              default_order: team.default_order,
              is_active: team.is_active,
              updated_at: new Date().toISOString(),
            })
            .eq("id", team.id);
        })
      );
      const firstErr = results.find((r) => r.error)?.error;
      if (firstErr) {
        const msg = `Error: ${firstErr.message}`;
        setStatusMsg(msg);
        setSaveReceipt({ ok: false, message: msg });
        return;
      }
      const msg =
        dirtyTeams.length === 1
          ? `Saved ${dirtyTeams[0].name}.`
          : `Saved ${dirtyTeams.length} teams.`;
      setStatusMsg(msg);
      setSaveReceipt({ ok: true, message: msg });
      revalidateStatsCache();
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveAllEditions() {
    if (dirtyEditions.length === 0) {
      setSaveReceipt({ ok: true, message: "No unsaved changes on Editions." });
      return;
    }
    setBusy(true);
    setSaveReceipt(null);
    try {
      const results = await Promise.all(
        dirtyEditions.map((ed) =>
          supabase
            .from("editions")
            .update({
              name: ed.name.trim(),
              slug: slugify(ed.name),
            })
            .eq("id", ed.id)
        )
      );
      const firstErr = results.find((r) => r.error)?.error;
      if (firstErr) {
        const msg = `Error: ${firstErr.message}`;
        setStatusMsg(msg);
        setSaveReceipt({ ok: false, message: msg });
        return;
      }
      const msg =
        dirtyEditions.length === 1
          ? `Saved ${dirtyEditions[0].name}.`
          : `Saved ${dirtyEditions.length} editions.`;
      setStatusMsg(msg);
      setSaveReceipt({ ok: true, message: msg });
      await refreshAll();
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveActiveTab() {
    if (tab === "config") {
      if (!selectedSeason) return;
      const res = await handleSaveSeason(selectedSeason);
      setSaveReceipt(res);
    } else if (tab === "teams") {
      await handleSaveAllTeams();
    } else if (tab === "schedule") {
      setBusy(true);
      setSaveReceipt(null);
      try {
        const ok = await scheduleTabRef.current?.saveAll();
        if (ok) {
          setSaveReceipt({ ok: true, message: "Saved Schedule changes." });
        }
      } finally {
        setBusy(false);
      }
    } else if (tab === "editions") {
      await handleSaveAllEditions();
    } else if (tab === "pickems") {
      setBusy(true);
      setSaveReceipt(null);
      try {
        const ok = await pickemsTabRef.current?.save();
        if (ok) {
          setSaveReceipt({ ok: true, message: "Saved Pick'ems settings." });
        }
      } finally {
        setBusy(false);
      }
    }
  }

  const activeSaveLabel =
    tab === "config"
      ? "Save Format & Sources"
      : tab === "teams"
      ? "Save Teams"
      : tab === "schedule"
      ? "Save Schedule"
      : tab === "editions"
      ? "Save Editions"
      : tab === "pickems"
      ? "Save Pick'ems"
      : null;

  return (
    <RetroWindow
      title={isSiteAdmin ? "Admin Console" : "Operations Console"}
      theme="scdl"
      statusText={statusMsg ?? undefined}
    >
      {isSiteAdmin && (
        <details className="mb-3 rounded bg-black/30 border border-white/10 text-xs group">
          <summary className="px-2.5 py-2 flex items-center justify-between gap-2 cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-1.5 text-[#f0c020] font-bold">
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>Preview As Role</span>
            </span>
            <span className="text-[10px] text-[#a6a89e] group-open:rotate-180 transition-transform">
              &#9662;
            </span>
          </summary>
          <div className="px-2.5 pb-2.5 pt-1.5 border-t border-white/10 flex flex-wrap items-center gap-2">
            <select
              value={previewRole}
              onChange={(e) =>
                setPreviewRole(
                  e.target.value as "operator" | "captain" | "public" | "banned"
                )
              }
              className="xp-inset px-2 py-1 text-xs"
            >
              <option value="operator">League Operator</option>
              <option value="captain">Team Captain</option>
              <option value="public">Regular User (Signed-in)</option>
              <option value="banned">Banned User</option>
            </select>
            {(previewRole === "operator" ||
              (previewRole === "public" &&
                previewCreatorAccess === "league")) && (
              <select
                value={previewLeagueId}
                onChange={(e) => setPreviewLeagueId(e.target.value)}
                className="xp-inset px-2 py-1 text-xs max-w-full"
              >
                {leagues.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.short_name ? `${l.short_name} — ${l.name}` : l.name}
                  </option>
                ))}
              </select>
            )}
            {previewRole === "public" && (
              <select
                aria-label="Creator access level for signed-in preview"
                value={previewCreatorAccess}
                onChange={(e) =>
                  setPreviewCreatorAccess(
                    e.target.value as "none" | "league" | "global"
                  )
                }
                className="xp-inset px-2 py-1 text-xs"
              >
                <option value="none">No Creator Access</option>
                <option value="league">League Creator Only</option>
                <option value="global">Global Creator</option>
              </select>
            )}
            {previewRole === "captain" && (() => {
              const effectiveSeasonId = previewSeasonId || selectedSeasonId;
              const captainDivs = divisions
                .filter((d) => d.season_id === effectiveSeasonId)
                .sort((a, b) => a.name.localeCompare(b.name));
              const divIds = new Set(captainDivs.map((d) => d.id));
              const seasonTeams = teams.filter(
                (t) =>
                  t.season_id === effectiveSeasonId ||
                  (t.division_id ? divIds.has(t.division_id) : false)
              );
              const effectiveTeamId = seasonTeams.some(
                (t) => t.id === previewTeamId
              )
                ? previewTeamId
                : seasonTeams[0]?.id ?? "";

              return (
                <>
                  <select
                    aria-label="Season for captain preview"
                    value={effectiveSeasonId}
                    onChange={(e) => {
                      const nextSeasonId = e.target.value;
                      setPreviewSeasonId(nextSeasonId);
                      const nextDivIds = new Set(
                        divisions
                          .filter((d) => d.season_id === nextSeasonId)
                          .map((d) => d.id)
                      );
                      const firstTeam = teams
                        .filter(
                          (t) =>
                            t.season_id === nextSeasonId ||
                            (t.division_id ? nextDivIds.has(t.division_id) : false)
                        )
                        .sort((a, b) => a.name.localeCompare(b.name))[0];
                      setPreviewTeamId(firstTeam?.id ?? "");
                    }}
                    className="xp-inset px-2 py-1 text-xs max-w-[260px]"
                  >
                    {seasons.map((s) => {
                      const league = leagues.find((l) => l.id === s.league_id);
                      const prefix =
                        league?.short_name ||
                        (league?.slug === "scdl" ? "SCDL" : league?.name);
                      return (
                        <option key={s.id} value={s.id}>
                          {prefix ? `${prefix}: ` : ""}
                          {s.name}
                          {s.is_archived
                            ? " (Archived)"
                            : !s.is_active
                            ? " (Inactive)"
                            : ""}
                        </option>
                      );
                    })}
                  </select>
                  <select
                    aria-label="Team for captain preview"
                    value={effectiveTeamId}
                    disabled={seasonTeams.length === 0}
                    onChange={(e) => setPreviewTeamId(e.target.value)}
                    className="xp-inset px-2 py-1 text-xs max-w-[220px]"
                  >
                    {seasonTeams.length === 0 ? (
                      <option value="">No teams in this season</option>
                    ) : captainDivs.length === 0 ? (
                      [...seasonTeams]
                        .sort((a, b) => a.name.localeCompare(b.name))
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))
                    ) : (
                      captainDivs.map((div) => {
                        const divTeams = seasonTeams
                          .filter((t) => t.division_id === div.id)
                          .sort((a, b) => a.name.localeCompare(b.name));
                        if (divTeams.length === 0) return null;
                        return (
                          <optgroup key={div.id} label={div.name}>
                            {divTeams.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                          </optgroup>
                        );
                      })
                    )}
                  </select>
                </>
              );
            })()}
            <button
              type="button"
              disabled={previewBusy}
              onClick={() => void handleStartViewAs()}
              className="xp-btn xp-btn-primary text-xs px-2.5 py-1"
            >
              {previewBusy ? "Starting..." : "Start Preview"}
            </button>
          </div>
        </details>
      )}

      <div className="space-y-2.5 mb-4 pb-3 border-b border-white/10">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["seasons", "Leagues & Seasons"],
              ["themes", "Themes"],
              ["access", "Access Control"],
              ["moderation", "Moderation"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => handleSelectTab(key)}
              className={`xp-btn text-xs ${tab === key ? "xp-btn-primary" : ""}`}
            >
              {key === "seasons" && (
                <Trophy className="w-3.5 h-3.5 text-[#f0c020]" />
              )}
              {key === "themes" && (
                <Palette className="w-3.5 h-3.5 text-[#f0c020]" />
              )}
              {key === "access" && (
                <Lock className="w-3.5 h-3.5 text-[#f0c020]" />
              )}
              {key === "moderation" && (
                <Gavel className="w-3.5 h-3.5 text-[#f0c020]" />
              )}
              <span>{label}</span>
            </button>
          ))}
          <Link
            href="/admin/stats"
            className="xp-btn text-xs border-[#c89b3c]/70 text-[#f0c020]"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Stats Management</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          {isSiteAdmin && (
            <button
              type="button"
              onClick={() => handleSelectTab("site-admin")}
              className={`xp-btn text-xs ml-auto ${
                tab === "site-admin"
                  ? "xp-btn-primary"
                  : "border-[#c89b3c]/50 text-[#f0ede0]"
              }`}
              title="Site-wide admin controls (Kill Switch, Global Allowlist, Users & Published Content)"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-[#f0c020]" />
              <span>Site Admin</span>
            </button>
          )}
        </div>

        <div className="border-t border-white/10 pt-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e] shrink-0">
                Season Setup
              </div>
              {seasons.length > 0 && (
                <select
                  aria-label="Season to configure"
                  value={selectedSeasonId}
                  onChange={(e) => handleSelectSeason(e.target.value)}
                  className="xp-inset px-2 py-1 text-xs font-bold text-[#f0ede0] max-w-[260px] sm:max-w-[340px]"
                >
                  {seasons.map((s) => {
                    const league = leagues.find((l) => l.id === s.league_id);
                    const prefix =
                      league?.short_name ||
                      (league?.slug === "scdl" ? "SCDL" : league?.name);
                    return (
                      <option key={s.id} value={s.id}>
                        {prefix ? `${prefix}: ` : ""}
                        {s.name}{" "}
                        {s.is_archived
                          ? "(Archived)"
                          : !s.is_active
                          ? "(Inactive)"
                          : ""}
                      </option>
                    );
                  })}
                </select>
              )}
            </div>
            <button
              type="button"
              onClick={() => handleSelectTab("recovery")}
              className={`xp-btn text-[11px] py-1 px-2.5 ${
                tab === "recovery" ? "xp-btn-primary" : ""
              }`}
              title="Backup & restore Season Setup (scoped to selected season)"
            >
              <Archive className="w-3.5 h-3.5 text-[#f0c020]" />
              <span>Backup &amp; Restore</span>
            </button>
          </div>
          {(() => {
            const seasonTeamsCount = seasonAllTeams.length;
            const seasonMatchesCount = seasonMatches.filter(
              (m) => m.season_id === selectedSeasonId
            ).length;
            const openEditionsCount = filteredEditions.filter(
              (e) => e.is_open && !e.is_archived
            ).length;
            const selectedFeatures = resolveSeasonFeatures(selectedSeason);
            const providerLabel = formatSeasonModeSummary(selectedSeason);
            const scheduleDisabled =
              !selectedFeatures.schedules && !selectedFeatures.standings;
            const contentDisabled = !selectedFeatures.content;
            const setupSteps: {
              key: AdminTab;
              step: string;
              title: string;
              sub: string;
            }[] = [
              {
                key: "config",
                step: "1",
                title: "Format & Sources",
                sub: providerLabel,
              },
              {
                key: "players",
                step: "2",
                title: "Draft Pool",
                sub: isSelectedSeasonDraft
                  ? `${filteredSeasonPlayers.length} players`
                  : "Premade · Skip",
              },
              {
                key: "teams",
                step: "3",
                title: "Teams",
                sub: `${seasonTeamsCount} ${
                  seasonTeamsCount === 1 ? "team" : "teams"
                }`,
              },
              {
                key: "schedule",
                step: "4",
                title: "Schedule",
                sub: scheduleDisabled
                  ? "Disabled"
                  : `${seasonMatchesCount} ${
                      seasonMatchesCount === 1 ? "match" : "matches"
                    }`,
              },
              {
                key: "editions",
                step: "5",
                title: "Content Editions",
                sub: contentDisabled
                  ? "Disabled"
                  : `${filteredEditions.length} ${
                      filteredEditions.length === 1 ? "edition" : "editions"
                    }${openEditionsCount > 0 ? ` · ${openEditionsCount} open` : ""}`,
              },
              {
                key: "pickems",
                step: "6",
                title: "Pick'ems",
                sub: selectedFeatures.pickems ? "Enabled" : "Off",
              },
            ];

            return (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
                {setupSteps.map((s) => {
                  const active = tab === s.key;
                  return (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => handleSelectTab(s.key)}
                      className={`text-left px-2.5 py-2 rounded border transition-colors cursor-pointer ${
                        active
                          ? "bg-[#22c55e]/15 border-[#7cd438]/70 text-[#f0ede0] shadow-inner"
                          : "bg-black/30 border-white/10 text-[#c7c5b8] hover:border-white/25 hover:bg-black/45"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`text-[10px] font-extrabold px-1.5 py-0.2 rounded shrink-0 ${
                            active
                              ? "bg-[#7cd438] text-[#0d140e]"
                              : "bg-white/10 text-[#f0c020]"
                          }`}
                        >
                          {s.step}
                        </span>
                        <span className="text-xs font-bold truncate">
                          {s.title}
                        </span>
                      </div>
                      <div
                        className={`text-[10px] mt-0.5 truncate ${
                          active ? "text-[#b8f09c]" : "text-[#a6a89e]"
                        }`}
                      >
                        {s.sub}
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })()}
        </div>
      </div>

      {lastDeletedSnapshot && (
        <div className="xp-inset border border-[#f0c020]/50 bg-[#f0c020]/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs mb-3">
          <span className="text-[#f0ede0]">
            Deleted {lastDeletedSnapshot.entityType}{" "}
            <strong className="text-[#f0c020]">
              &ldquo;{lastDeletedSnapshot.entityName}&rdquo;
            </strong>
            . Backup saved.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleUndoLastDelete()}
              className="xp-btn xp-btn-primary text-[11px] px-2.5 py-1"
              title="Restore this deleted item from backup"
            >
              Undo Delete
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setLastDeletedSnapshot(null)}
              className="text-[#a6a89e] hover:text-white"
              aria-label="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {(() => {
        const selectedFeatures = resolveSeasonFeatures(selectedSeason);
        const showScheduleOffNotice =
          tab === "schedule" &&
          !selectedFeatures.schedules &&
          !selectedFeatures.standings;
        const showContentOffNotice =
          tab === "editions" && !selectedFeatures.content;
        const showDivisionPicker = tab === "teams" || tab === "schedule";
        const showAutoSavePill = tab === "players" || tab === "schedule";
        const showActionBar =
          showDivisionPicker ||
          Boolean(activeSaveLabel) ||
          tab === "players" ||
          showAutoSavePill;

        return (
          <>
            {(showScheduleOffNotice || showContentOffNotice) && (
              <div className="xp-inset border border-[#f0c020]/45 bg-[#f0c020]/10 px-3 py-2 mb-3 text-xs text-[#f5e7b2]">
                {showScheduleOffNotice
                  ? "Schedules & Standings are currently OFF in Step 1 — changes here won't appear publicly until enabled."
                  : "Content is currently OFF in Step 1 — editions won't appear on Create or Consensus until enabled."}
              </div>
            )}

            {showActionBar && (
              <div className="xp-panel p-3 mb-4 flex flex-wrap items-center gap-3">
                {showDivisionPicker && (
                  <div className="flex items-center gap-2">
                    <label className="text-[10px] font-bold uppercase text-[#a6a89e] shrink-0">
                      Scope
                    </label>
                    {seasonDivisions.length === 0 ? (
                      <span className="px-2 py-0.5 rounded bg-white/5 border border-white/15 text-[11px] font-bold text-[#c7c5b8]">
                        Divisionless (Season-wide)
                      </span>
                    ) : (
                      <select
                        value={selectedDivisionId}
                        onChange={(e) => handleSelectDivision(e.target.value)}
                        className="xp-inset px-2 py-1 text-xs font-bold"
                      >
                        {seasonDivisions.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                        {tab === "teams" && unassignedSeasonTeamsCount > 0 && (
                          <option value="__unassigned__">
                            Unassigned ({unassignedSeasonTeamsCount})
                          </option>
                        )}
                      </select>
                    )}
                  </div>
                )}

                {tab === "players" && (
                  <button
                    type="button"
                    disabled={
                      busy ||
                      !isSelectedSeasonDraft ||
                      filteredSeasonPlayers.length === 0
                    }
                    onClick={() => void handleStripPlayerTaglines()}
                    className="xp-btn xp-btn-danger text-xs"
                    title="Remove #tagline suffixes (e.g. #NA1) from all players in this season's draft pool"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Strip #Taglines</span>
                  </button>
                )}

                {(showAutoSavePill || activeSaveLabel) && (
                  <div className="sm:ml-auto flex flex-wrap items-center gap-3">
                    {showAutoSavePill && (
                      <div className="flex items-center gap-1.5 text-[11px] text-[#a6a89e] py-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#7cd438] shrink-0" />
                        <span>
                          {tab === "schedule"
                            ? "Match edits & scores save automatically"
                            : "Player pool edits save automatically"}
                        </span>
                      </div>
                    )}

                    {activeSaveLabel && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveActiveTab()}
                        className={`xp-btn text-xs ${
                          isActiveTabDirty ? "xp-btn-primary" : ""
                        }`}
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>
                          {busy
                            ? "Saving..."
                            : `${activeSaveLabel}${isActiveTabDirty ? "*" : ""}`}
                        </span>
                      </button>
                    )}
                  </div>
                )}
        </div>
            )}
          </>
        );
      })()}

      {saveReceipt && (
        <div
          className={`xp-inset px-3 py-2 mb-4 text-xs flex flex-wrap items-center justify-between gap-2 border ${
            saveReceipt.ok
              ? "bg-[#22c55e]/10 border-[#22c55e]/40 text-[#86efac]"
              : "bg-[#ff4d3d]/10 border-[#ff4d3d]/40 text-[#ffb3ad]"
          }`}
        >
          <span className="flex items-center gap-2">
            {saveReceipt.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{saveReceipt.message}</span>
          </span>
          <button
            type="button"
            onClick={() => setSaveReceipt(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* TAB 1: TEAMS */}
      {tab === "teams" && (
        <AdminTeamsTab
          busy={busy}
          hideSaveButtons
          selectedSeasonId={selectedSeasonId}
          selectedDivisionId={selectedDivisionId}
          seasonDivisions={seasonDivisions}
          filteredTeams={filteredTeams}
          setTeams={setTeams}
          teamCaptains={teamCaptains}
          profiles={profiles}
          newCaptainDiscordByTeam={newCaptainDiscordByTeam}
          setNewCaptainDiscordByTeam={setNewCaptainDiscordByTeam}
          newTeamName={newTeamName}
          setNewTeamName={setNewTeamName}
          onAddTeam={handleAddTeam}
          onSaveTeam={handleSaveTeam}
          onDeleteTeam={handleDeleteTeam}
          onLogoUpload={handleLogoUpload}
          onOpenAltModal={(payload) => {
            setAltInput("");
            setAltModal(payload);
          }}
          onAddTeamCaptain={handleAddTeamCaptain}
          onRemoveTeamCaptain={handleRemoveTeamCaptain}
          onRevalidate={() => revalidateStatsCache({ seasonId: selectedSeasonId })}
          onRefresh={refreshAll}
          onStatusMsg={(msg) => setStatusMsg(msg)}
        />
      )}

      {/* TAB: PICK'EMS */}
      {tab === "pickems" && selectedSeason && (
        <AdminPickemsTab
          ref={pickemsTabRef}
          season={selectedSeason}
          divisions={seasonDivisions}
          selectedDivId={selectedDivisionId}
          teams={seasonAllTeams}
          players={seasonPlayers}
          cachedData={pickemsCache[selectedSeason.id]}
          onCacheUpdate={(seasonId, entry) =>
            setPickemsCache((prev) => ({ ...prev, [seasonId]: entry }))
          }
          onDirtyChange={setPickemsDirty}
          onEnabledChange={(en) =>
            setSeasons((prev) =>
              prev.map((item) =>
                item.id === selectedSeason.id
                  ? {
                      ...item,
                      enabled_features: {
                        ...resolveSeasonFeatures(item),
                        pickems: en,
                      },
                    }
                  : item
              )
            )
          }
        />
      )}

      {/* TAB: SCHEDULE & PLAYOFFS */}
      {tab === "schedule" && selectedSeason && (
        <div className="space-y-4">
          <AdminSchedulePlayoffsTab
            ref={scheduleTabRef}
            season={selectedSeason}
            divisions={seasonDivisions}
            selectedDivId={selectedDivisionId}
            teams={teams}
            matches={seasonMatches}
            backups={seasonBackups}
            currentUserId={currentUserId}
            busy={busy}
            hideSaveButtons
            onDirtyChange={setScheduleDirty}
            onSavePlayoffBracket={handleSavePlayoffBracket}
            onRevalidate={() => revalidateStatsCache({ seasonId: selectedSeasonId })}
            onRefresh={refreshAll}
            onStatusMsg={(msg) => setStatusMsg(msg)}
            onWeekGroupsSaved={(groups) =>
              setSeasons((prev) =>
                prev.map((item) =>
                  item.id === selectedSeason.id
                    ? { ...item, stats_week_groups: groups }
                    : item
                )
              )
            }
          />
        </div>
      )}

      {/* TAB: DRAFT PLAYER POOL */}
      {tab === "players" && (
        <AdminPlayersTab
          busy={busy}
          selectedSeasonId={selectedSeasonId}
          isDraftLeague={isSelectedSeasonDraft}
          filteredSeasonPlayers={filteredSeasonPlayers}
          bulkPasteByRole={bulkPasteByRole}
          setBulkPasteByRole={setBulkPasteByRole}
          onClearRolePlayers={(role, roleLabel) =>
            void handleClearRolePlayers(role, roleLabel)
          }
          onDeleteSeasonPlayer={(pl) => void handleDeleteSeasonPlayer(pl)}
          onToggleSeasonPlayerCaptain={(pl) =>
            void handleToggleSeasonPlayerCaptain(pl)
          }
          onBulkAddRolePlayers={(role) => void handleBulkAddRolePlayers(role)}
        />
      )}

      {/* TAB: 1. FORMAT & SOURCES */}
      {tab === "config" && (
        <div className="space-y-4">
          <AdminSeasonConfigPanel
            season={selectedSeason}
            setSeasons={setSeasons}
          />
        </div>
      )}

      {/* TAB: SEASON RECOVERY & BACKUPS */}
      {tab === "recovery" && (
        <div className="space-y-4">
          <AdminRecoveryPanel
            isSiteAdmin={isSiteAdmin}
            selectedSeason={selectedSeason}
            refreshKey={recoveryRefreshKey}
            onRestored={refreshAll}
            onStatusMsg={(msg) => setStatusMsg(msg)}
          />
        </div>
      )}

      {/* TAB: LEAGUES, SEASONS & DIVISIONS */}
      {tab === "seasons" && (
        <AdminSeasonsTab
          busy={busy}
          isSiteAdmin={isSiteAdmin}
          leagues={leagues}
          setLeagues={setLeagues}
          seasons={seasons}
          setSeasons={setSeasons}
          divisions={divisions}
          setDivisions={setDivisions}
          themes={themes}
          newLeagueName={newLeagueName}
          setNewLeagueName={setNewLeagueName}
          newLeagueShortName={newLeagueShortName}
          setNewLeagueShortName={setNewLeagueShortName}
          newSeasonLeagueId={newSeasonLeagueId}
          setNewSeasonLeagueId={setNewSeasonLeagueId}
          newSeasonName={newSeasonName}
          setNewSeasonName={setNewSeasonName}
          onAddLeague={handleAddLeague}
          onSaveLeague={handleSaveLeague}
          onDeleteLeague={handleDeleteLeague}
          onLeagueLogoUpload={handleLeagueLogoUpload}
          onAddSeason={handleAddSeason}
          onSaveSeason={handleSaveSeason}
          onSetSeasonStatus={(s, nextStatus) =>
            void handleSetSeasonStatus(s, nextStatus)
          }
          onToggleSeasonStatsFreeze={(s, action) =>
            void handleToggleSeasonStatsFreeze(s, action)
          }
          onToggleRunback={(s) => void handleToggleSeasonRunback(s)}
          onPreviewRunbackLiveSite={(s) =>
            void handlePreviewRunbackLiveSite(s)
          }
          onDeleteSeason={handleDeleteSeason}
          onAddDivisionForSeason={handleAddDivisionForSeason}
          onSaveDivision={handleSaveDivision}
          onDeleteDivision={handleDeleteDivision}
          onDivisionLogoUpload={handleDivisionLogoUpload}
          onOpenThemesTab={() => handleSelectTab("themes")}
        />
      )}

      {/* TAB: THEMES STUDIO (LEAGUE-SCOPED) */}
      {tab === "themes" && (
        <AdminThemesTab
          busy={busy}
          isSiteAdmin={isSiteAdmin}
          leagues={leagues}
          seasons={seasons}
          divisions={divisions}
          themes={themes}
          dirtyThemeKeys={allDirtyThemeKeys}
          setThemes={setThemes}
          onCreateTheme={handleCreateTheme}
          onSaveTheme={handleSaveTheme}
          onDeleteTheme={handleDeleteTheme}
          onThemeLogoUpload={handleThemeLogoUpload}
        />
      )}

      {/* TAB: CONTENT EDITIONS */}
      {tab === "editions" && (
        <AdminDivisionsEditionsTab
          mode="editions"
          busy={busy}
          hideSaveButtons
          seasonDivisions={seasonDivisions}
          setDivisions={setDivisions}
          filteredEditions={filteredEditions}
          setEditions={setEditions}
          themes={visibleThemes}
          setThemes={setThemes}
          newDivName={newDivName}
          setNewDivName={setNewDivName}
          newDivTheme={newDivTheme}
          setNewDivTheme={setNewDivTheme}
          newEditionName={newEditionName}
          setNewEditionName={setNewEditionName}
          newEditionPlayersOnly={newEditionPlayersOnly}
          setNewEditionPlayersOnly={setNewEditionPlayersOnly}
          newEditionGraded={newEditionGraded}
          setNewEditionGraded={setNewEditionGraded}
          newThemeName={newThemeName}
          setNewThemeName={setNewThemeName}
          newThemePrimary={newThemePrimary}
          setNewThemePrimary={setNewThemePrimary}
          newThemeSecondary={newThemeSecondary}
          setNewThemeSecondary={setNewThemeSecondary}
          newThemeText={newThemeText}
          setNewThemeText={setNewThemeText}
          onAddDivision={(e) => {
            e.preventDefault();
          }}
          onSaveDivision={handleSaveDivision}
          onDeleteDivision={handleDeleteDivision}
          onDivisionLogoUpload={handleDivisionLogoUpload}
          onAddEdition={handleAddEdition}
          onSaveEdition={handleSaveEdition}
          onDeleteEdition={handleDeleteEdition}
          onMoveEdition={handleMoveEdition}
          onToggleEditionPlayersOnly={(ed) =>
            void handleToggleEditionPlayersOnly(ed)
          }
          onToggleEditionGraded={(ed) => void handleToggleEditionGraded(ed)}
          onToggleEditionOpen={handleToggleEditionOpen}
          onToggleEditionArchived={handleToggleEditionArchived}
          onSaveTheme={handleSaveTheme}
          onDeleteTheme={handleDeleteTheme}
          onThemeLogoUpload={(key, f) => void handleThemeLogoUpload(key, f)}
          onAddTheme={(e) => {
            e.preventDefault();
          }}
        />
      )}

      {/* TAB: ACCESS CONTROL (LEAGUE-SCOPED) */}
      {tab === "access" && (
        <AdminLeagueAccessPanel
          isSiteAdmin={isSiteAdmin}
          leagues={leagues}
          profiles={profiles}
          leagueOperators={leagueOperators}
          leagueAllowedUsers={leagueAllowedUsers}
          leagueCasters={leagueCasters}
          globalRequireAllowlist={appSettings.require_allowlist}
          globalAllowedUsers={allowedUsers}
          currentUserId={currentUserId}
          busy={busy}
          onRefresh={refreshAll}
          onStatusMsg={(msg) => setStatusMsg(msg)}
        />
      )}

      {/* TAB: MODERATION (RULES & ALERTS LOG) */}
      {tab === "moderation" && (
        <AdminModerationTab
          busy={busy}
          isSiteAdmin={isSiteAdmin}
          leagues={leagues}
          profiles={profiles}
          publishedBallots={publishedBallots}
          existingBlogIds={existingBlogIds}
          moderationRules={moderationRules}
          moderationRulesError={moderationRulesError}
          moderationEvents={moderationEvents}
          moderationLoading={moderationLoading}
          moderationError={moderationError}
          newRuleType={newRuleType}
          setNewRuleType={setNewRuleType}
          newRuleTerm={newRuleTerm}
          setNewRuleTerm={setNewRuleTerm}
          onAddModerationRule={handleAddModerationRule}
          onDeleteModerationRule={(id) => void handleDeleteModerationRule(id)}
          onLoadModerationEvents={() => void loadModerationEvents()}
          onToggleModerationResolved={(id, resolved) =>
            void handleToggleModerationResolved(id, resolved)
          }
          onDeleteModerationEvent={(id, label) =>
            void handleDeleteModerationEvent(id, label)
          }
          onModerateContent={(ev, action) =>
            void handleModerateAlertContent(ev, action)
          }
        />
      )}

      {/* TAB: SITE ADMIN (SITE-WIDE, ADMIN ONLY) */}
      {tab === "site-admin" && isSiteAdmin && (
        <AdminSiteAdminTab
          busy={busy}
          currentUserId={currentUserId}
          appSettings={appSettings}
          setAppSettings={setAppSettings}
          leagues={leagues}
          seasons={seasons}
          leagueOperators={leagueOperators}
          leagueAllowedUsers={leagueAllowedUsers}
          profiles={profiles}
          publishedBallots={publishedBallots}
          allowedUsers={allowedUsers}
          allowedIdSet={allowedIdSet}
          newAllowedDiscordId={newAllowedDiscordId}
          setNewAllowedDiscordId={setNewAllowedDiscordId}
          newAllowedLabel={newAllowedLabel}
          setNewAllowedLabel={setNewAllowedLabel}
          showAllowlist={showAllowlist}
          setShowAllowlist={setShowAllowlist}
          allowlistSearch={allowlistSearch}
          setAllowlistSearch={setAllowlistSearch}
          userSearch={userSearch}
          setUserSearch={setUserSearch}
          onToggleKillSwitch={handleToggleKillSwitch}
          onSaveMaintenanceMessage={handleSaveMaintenanceMessage}
          onToggleAllowlistMode={handleToggleAllowlistMode}
          onAddAllowedUser={handleAddAllowedUser}
          onRemoveAllowedUser={handleRemoveAllowedUser}
          onOpenMoveEditionModal={(b) => void openMoveEditionModal(b)}
          onDeleteBallot={(b) => void handleAdminDeleteBallot(b)}
          onToggleBanUser={handleToggleBanUser}
          onNavigateToAccess={() => handleSelectTab("access")}
        />
      )}

      {movingBallot && (
        <div
          role="presentation"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => !busy && setMovingBallot(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Move / Overwrite Edition"
            className="w-full max-w-md xp-window overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="xp-titlebar px-3 py-2 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <ArrowRightLeft className="w-3.5 h-3.5 text-[#f0c020]" />
                <span>Move / Overwrite Edition</span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setMovingBallot(null)}
                className="text-white/80 hover:text-white"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3.5 bg-[#1a1c23] text-xs text-[#d6d3c4]">
              <div className="xp-inset p-2.5 space-y-1">
                <div className="font-bold text-[#f0ede0] truncate">
                  {movingBallot.title || "Untitled Ranking"}
                </div>
                <div className="text-[11px] text-[#a6a89e]">
                  Current Edition:{" "}
                  <strong className="text-[#f0c020]">
                    {movingBallot.edition_name_snapshot || "Unknown"}
                  </strong>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#c7c5b8] mb-1">
                  Target Edition
                </label>
                <select
                  value={targetEditionId}
                  disabled={busy}
                  onChange={(e) => void handleTargetEditionChange(e.target.value)}
                  className="w-full xp-inset px-2.5 py-1.5 text-xs font-bold"
                >
                  {getEligibleTargetEditions(movingBallot).map((ed) => (
                    <option key={ed.id} value={ed.id}>
                      {ed.name}{" "}
                      {ed.is_archived
                        ? "(Archived)"
                        : !ed.is_open
                        ? "(Locked)"
                        : "(Open)"}
                      {ed.is_players_only ? " [Players-Only]" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#c7c5b8] mb-1">
                  Updated Title
                </label>
                <input
                  type="text"
                  value={moveTitle}
                  disabled={busy}
                  onChange={(e) => setMoveTitle(e.target.value)}
                  className="w-full xp-inset px-2.5 py-1.5 text-xs"
                />
              </div>

              {checkingConflict ? (
                <div className="xp-inset p-2.5 text-[11px] text-[#a6a89e]">
                  Checking target edition for existing rankings...
                </div>
              ) : conflictBallot ? (
                <div className="p-3 bg-[#451717] border border-[#ff857a] text-[#ffdeda] space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-[#ff857a]">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>
                      OVERWRITE WARNING — Existing{" "}
                      {conflictBallot.status.toUpperCase()} Ranking Found!
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    This user already has a{" "}
                    <strong>{conflictBallot.status}</strong> ranking in the
                    target edition:{" "}
                    <strong className="text-white">
                      {conflictBallot.title || "Untitled Ranking"}
                    </strong>{" "}
                    (updated{" "}
                    {new Date(
                      conflictBallot.published_at ?? conflictBallot.updated_at
                    ).toLocaleDateString()}
                    ). Moving this ranking will{" "}
                    <strong>permanently delete</strong> that existing version.
                  </p>
                  <label className="flex items-start gap-2 pt-1 cursor-pointer text-[11px] font-bold text-white">
                    <input
                      type="checkbox"
                      checked={confirmOverwriteChecked}
                      onChange={(e) =>
                        setConfirmOverwriteChecked(e.target.checked)
                      }
                      className="mt-0.5"
                    />
                    <span>
                      I understand this will permanently overwrite and delete
                      the existing {conflictBallot.status} ranking.
                    </span>
                  </label>
                </div>
              ) : (
                <div className="p-2.5 bg-[#3d3012] border border-[#8c6b16] text-[#f7d560] text-[11px]">
                  This will move the ranking to the selected edition (even if
                  that edition is locked or archived) and update its edition
                  snapshot.
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setMovingBallot(null)}
                  className="xp-btn text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    busy ||
                    checkingConflict ||
                    !targetEditionId ||
                    (Boolean(conflictBallot) && !confirmOverwriteChecked)
                  }
                  onClick={() => void handleConfirmMoveEdition()}
                  className={`xp-btn text-xs ${
                    conflictBallot ? "xp-btn-danger" : "xp-btn-primary"
                  } disabled:opacity-40`}
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  <span>
                    {busy
                      ? "Moving..."
                      : conflictBallot
                      ? "Force Overwrite Edition"
                      : "Move to Edition"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {altModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="xp-window xp-window-scdl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="xp-titlebar xp-titlebar-scdl flex items-center justify-between px-3 py-2">
              <div className="flex items-center gap-2">
                <User className="w-3.5 h-3.5 text-[#f0c020]" />
                <span>
                  Alt Accounts — {altModal.playerName} ({altModal.teamName})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAltModal(null)}
                className="text-[#c7c5b8] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs bg-[#171b19]">
              <p className="text-[11px] text-[#a6a89e]">
                Add any alt Riot IDs (e.g. <code>AltName#NA1</code>) this
                player used in official league matches. Only used to link match
                stats back to this rostered player.
              </p>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={altInput}
                  onChange={(e) => setAltInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const clean = altInput.trim();
                      if (!clean) return;
                      setAltModal((prev) =>
                        prev &&
                        !prev.alts.some(
                          (a) => a.toLowerCase() === clean.toLowerCase()
                        )
                          ? { ...prev, alts: [...prev.alts, clean] }
                          : prev
                      );
                      setAltInput("");
                    }
                  }}
                  placeholder="RiotID#TAG"
                  className="flex-1 xp-inset px-2.5 py-1.5 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = altInput.trim();
                    if (!clean) return;
                    setAltModal((prev) =>
                      prev &&
                      !prev.alts.some(
                        (a) => a.toLowerCase() === clean.toLowerCase()
                      )
                        ? { ...prev, alts: [...prev.alts, clean] }
                        : prev
                    );
                    setAltInput("");
                  }}
                  className="xp-btn text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>

              {altModal.alts.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {altModal.alts.map((alt) => (
                    <span
                      key={alt}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-[#2a2210] border border-[#c89b3c]/60 text-[11px] font-mono text-[#f0c020]"
                    >
                      <span>{alt}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setAltModal((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  alts: prev.alts.filter((a) => a !== alt),
                                }
                              : prev
                          )
                        }
                        className="text-[#ff857a] hover:text-white cursor-pointer"
                        title="Remove alt"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-[#a6a89e] italic">
                  No alt accounts linked yet.
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setAltModal(null)}
                  className="xp-btn text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const targetTeam = teams.find(
                      (t) => t.id === altModal.teamId
                    );
                    if (!targetTeam) {
                      setAltModal(null);
                      return;
                    }
                    const cleanPending = altInput.trim();
                    const finalAlts =
                      cleanPending &&
                      !altModal.alts.some(
                        (a) => a.toLowerCase() === cleanPending.toLowerCase()
                      )
                        ? [...altModal.alts, cleanPending]
                        : altModal.alts;
                    const nextRoster = normalizeRoster(
                      targetTeam.roster,
                      targetTeam.captain
                    ).map((r, idx) =>
                      idx === altModal.slotIdx
                        ? {
                            ...r,
                            ...(finalAlts.length > 0
                              ? { alt_accounts: finalAlts }
                              : { alt_accounts: undefined }),
                          }
                        : r
                    );
                    const updatedTeam = { ...targetTeam, roster: nextRoster };
                    setTeams((prev) =>
                      prev.map((t) =>
                        t.id === updatedTeam.id ? updatedTeam : t
                      )
                    );
                    setAltModal(null);
                    void handleSaveTeam(updatedTeam);
                  }}
                  className="xp-btn xp-btn-primary text-xs"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Alts</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <ConfirmDeleteModal
        config={pendingDelete}
        onClose={() => setPendingDelete(null)}
      />
      <RetroConfirmModal
        open={pendingNav !== null}
        title="Discard Unsaved Changes?"
        message="You have unsaved changes on this tab. Leave and discard your unsaved edits?"
        confirmLabel="Discard & Switch"
        danger
        onConfirm={() => {
          discardUnsavedEdits();
          if (pendingNav) commitNav(pendingNav);
          setPendingNav(null);
        }}
        onCancel={() => setPendingNav(null)}
      />
    </RetroWindow>
  );
}
