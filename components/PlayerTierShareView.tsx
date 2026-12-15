"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { exportElementToPng } from "@/utils/exportImage";
import {
  fitTierLabelPx,
  hyphenateOversizedWords,
  tierLabelLines,
} from "@/utils/tierLabelFit";
import { UserAvatar } from "@/components/UserAvatar";
import {
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Trash2,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { cleanupRankingOverlays } from "@/utils/blogMedia";
import { useOverlayEditor } from "@/hooks/useOverlayEditor";
import {
  OverlayCanvasLayer,
  OverlayEditorBanner,
  OverlayTriggerButton,
} from "@/components/RankingOverlayControls";
import type {
  Ranking,
  DivisionTheme,
  PlayerTierListPayload,
} from "@/types/database";
import { RetroWindow } from "@/components/RetroWindow";
import { RetroConfirmModal } from "@/components/RetroConfirmModal";
import {
  PrivateDraftBanner,
  UnpublishButton,
} from "@/components/DraftActionButtons";
import { ScaledGraphicFrame } from "@/components/ScaledGraphicFrame";
import {
  CAPTAIN_ICON,
  getRoleMeta,
  LEAGUE_ROLES,
  type LeagueRole,
} from "@/utils/roles";
import { getThemeGradients, resolveDivisionTheme } from "@/utils/themes";
import { getRoleSectionTitle } from "@/utils/tierPresets";

interface PlayerTierShareViewProps {
  ballot: Ranking;
  themes?: DivisionTheme[];
  isOwner: boolean;
  isAdmin?: boolean;
  isDraftPreview?: boolean;
  canModifyPublished?: boolean;
}

const BASE_TIER_COMMENT_HEIGHT_PX = 145;

function AutoFitTierComment({ text }: { text: string | null | undefined }) {
  const ref = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const fit = () => {
      let size = 14;
      const minSize = 11;
      el.style.fontSize = `${size}px`;
      el.style.lineHeight = "1.45";

      const rowHeight = el.parentElement?.parentElement?.clientHeight ?? 0;
      const maxHeight = Math.max(
        BASE_TIER_COMMENT_HEIGHT_PX,
        rowHeight > 0 ? rowHeight - 24 : 0
      );

      while (el.scrollHeight > maxHeight && size > minSize) {
        size = Math.max(minSize, size - 0.5);
        el.style.fontSize = `${size}px`;
        el.style.lineHeight = size <= 12 ? "1.28" : size <= 13 ? "1.35" : "1.4";
      }
    };

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    if (el.parentElement?.parentElement) {
      observer.observe(el.parentElement.parentElement);
    }
    return () => observer.disconnect();
  }, [text]);

  if (!text?.trim()) {
    return (
      <div className="text-sm text-[#f0ede0] text-center min-w-0">
        <span className="italic text-white/40">—</span>
      </div>
    );
  }

  return (
    <div
      ref={ref}
      className="w-full text-sm leading-relaxed text-[#f0ede0] text-center whitespace-pre-wrap break-words [overflow-wrap:anywhere] min-w-0"
    >
      {text}
    </div>
  );
}

const SCDL_GREEN_THEME: DivisionTheme = {
  key: "scdl",
  name: "SCDL Green",
  primary_color: "#1b5e36",
  secondary_color: "#0f2e1f",
  accent_text_color: "#f0c020",
  default_logo_url: null,
};

import { getTierContrastText } from "@/utils/formatters";

type PillSize = "lg" | "md" | "sm";

const PILL_STYLES: Record<
  PillSize,
  { container: string; logo: string; captain: string }
> = {
  lg: {
    container: "px-3.5 py-2 text-base gap-2",
    logo: "w-6 h-6",
    captain: "w-4 h-4",
  },
  md: {
    container: "px-2.5 py-1.5 text-sm gap-1.5",
    logo: "w-5 h-5",
    captain: "w-4 h-4",
  },
  sm: {
    container: "px-2.5 py-1 text-[13px] gap-1.5",
    logo: "w-4 h-4",
    captain: "w-3.5 h-3.5",
  },
};

function getTierPillSize(
  players: { name: string; role?: string }[],
  splitByRole: boolean,
  hasCommentary: boolean,
  isCompactLayout: boolean
): PillSize {
  if (isCompactLayout || players.length === 0) return "sm";

  const nameChars = (list: { name: string }[]) =>
    list.reduce(
      (sum, p) => sum + (p.name.split("#")[0].trim() || p.name).length,
      0
    );

  if (!splitByRole) {
    const roleCounts = new Map<string, { name: string }[]>();
    for (const p of players) {
      const key = p.role ?? "other";
      const arr = roleCounts.get(key) ?? [];
      arr.push(p);
      roleCounts.set(key, arr);
    }
    const activeRoles = roleCounts.size;
    if (activeRoles >= 3) return "sm";
    const maxInRole = Math.max(
      ...[...roleCounts.values()].map((arr) => arr.length)
    );
    const maxCharsInRole = Math.max(
      ...[...roleCounts.values()].map((arr) => nameChars(arr))
    );
    if (activeRoles === 2) {
      const fitsOneLine = hasCommentary
        ? maxInRole <= 3 && maxCharsInRole <= 36
        : maxInRole <= 5 && maxCharsInRole <= 64;
      return fitsOneLine ? "md" : "sm";
    }
    // activeRoles === 1: fall through to single-line sizing
    const chars = nameChars(players);
    if (hasCommentary) {
      if (players.length <= 2 && chars <= 24) return "lg";
      if (players.length <= 3 && chars <= 38) return "md";
      return "sm";
    }
    if (players.length <= 4 && chars <= 52) return "lg";
    if (players.length <= 6 && chars <= 76) return "md";
    return "sm";
  }

  const chars = nameChars(players);
  if (hasCommentary) {
    if (players.length <= 2 && chars <= 24) return "lg";
    if (players.length <= 3 && chars <= 38) return "md";
    return "sm";
  }
  if (players.length <= 4 && chars <= 52) return "lg";
  if (players.length <= 6 && chars <= 76) return "md";
  return "sm";
}

function handleSnapshotImgError(e: React.SyntheticEvent<HTMLImageElement>) {
  const img = e.currentTarget;
  const rawSrc = img.getAttribute("src") ?? "";
  if (/\.jpg$/i.test(rawSrc) && !img.dataset.triedPng) {
    img.dataset.triedPng = "1";
    img.src = rawSrc.replace(/\.jpg$/i, ".png");
    return;
  }
  img.style.display = "none";
}

function renderPlayerPill(
  pl: {
    id: string;
    name: string;
    team_logo_url?: string | null;
    team_name?: string | null;
    is_captain?: boolean;
  },
  size: PillSize,
  linkToStats = false,
  seasonSlug?: string | null
) {
  const styles = PILL_STYLES[size];
  const displayName = pl.name.split("#")[0].trim() || pl.name;
  const content = (
    <>
      <span className="font-bold leading-none whitespace-nowrap">
        {displayName}
      </span>
      {pl.team_logo_url && (
        <img
          src={pl.team_logo_url}
          alt={pl.team_name ?? "Team"}
          title={pl.team_name ?? undefined}
          crossOrigin="anonymous"
          onError={handleSnapshotImgError}
          className={`${styles.logo} object-contain shrink-0`}
        />
      )}
      {pl.is_captain && (
        <img
          src={CAPTAIN_ICON}
          alt="Captain"
          crossOrigin="anonymous"
          className={`${styles.captain} object-contain shrink-0`}
        />
      )}
    </>
  );

  if (linkToStats && displayName) {
    return (
      <Link
        key={pl.id}
        href={`/stats/player/${encodeURIComponent(
          pl.name.trim().toLowerCase()
        )}${seasonSlug ? `?season=${encodeURIComponent(seasonSlug)}` : ""}`}
        title={`View ${displayName} stats`}
        className={`inline-flex items-center rounded border border-[#3a4350] bg-[#1f252e] text-[#f5f3ea] hover:border-[#f0c020]/70 hover:text-[#f0c020] transition-colors ${styles.container}`}
      >
        {content}
      </Link>
    );
  }

  return (
    <div
      key={pl.id}
      className={`inline-flex items-center rounded border border-[#3a4350] bg-[#1f252e] text-[#f5f3ea] ${styles.container}`}
    >
      {content}
    </div>
  );
}

export function PlayerTierShareView({
  ballot,
  themes,
  isOwner,
  isAdmin = false,
  isDraftPreview = false,
  canModifyPublished = false,
}: PlayerTierShareViewProps) {
  const router = useRouter();
  const cardRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const initialRoleParam = searchParams.get("role");
  const validRoleKeys = new Set<string>(LEAGUE_ROLES.map((r) => r.key));
  const [roleFilter, setRoleFilter] = useState<LeagueRole | "all">(
    initialRoleParam && validRoleKeys.has(initialRoleParam)
      ? (initialRoleParam as LeagueRole)
      : "all"
  );

  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    if (roleFilter === "all") {
      params.delete("role");
    } else {
      params.set("role", roleFilter);
    }
    const qs = params.toString();
    const nextUrl = qs ? `${pathname}?${qs}` : pathname;
    const currentUrl = `${pathname}${window.location.search}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }, [roleFilter, pathname, searchParams]);

  const profile = Array.isArray(ballot.profiles)
    ? ballot.profiles[0]
    : ballot.profiles;
  const season = Array.isArray(ballot.seasons)
    ? ballot.seasons[0]
    : ballot.seasons;
  const division = Array.isArray(ballot.divisions)
    ? ballot.divisions[0]
    : ballot.divisions;
  const edition = Array.isArray(ballot.editions)
    ? ballot.editions[0]
    : ballot.editions;

  const isEditionEditable = Boolean(edition?.is_open && !edition?.is_archived);
  const canEditOverlays = (isOwner && isEditionEditable) || isAdmin;

  const {
    overlays,
    editingOverlays,
    uploadingOverlay,
    savingOverlays,
    overlayError,
    setOverlayError,
    openOverlayEditor,
    cancelEditingOverlays,
    removeOverlay,
    clearOverlays,
    handleUploadOverlay,
    handleSaveOverlays,
    startDragOverlay,
    startResizeOverlay,
  } = useOverlayEditor({
    rankingId: ballot.id,
    userId: ballot.user_id,
    canEditOverlays,
    initialOverlays: ballot.overlays,
    cardRef,
  });

  const seasonLeague = (
    season as {
      leagues?:
        | { name?: string; logo_url?: string | null }
        | { name?: string; logo_url?: string | null }[];
    } | null
  )?.leagues;
  const league = Array.isArray(seasonLeague) ? seasonLeague[0] : seasonLeague;

  const leagueName =
    league?.name ?? ballot.league_name_snapshot ?? "Player Tier List";
  const leagueLogo = league?.logo_url ?? null;
  const seasonName =
    season?.name ?? ballot.season_name_snapshot ?? "Season";
  const divisionName =
    division?.name ?? ballot.division_name_snapshot ?? null;
  const editionName =
    edition?.name ?? ballot.edition_name_snapshot ?? "Edition";

  const isDivisionless = !ballot.division_id && !divisionName;
  const divisionThemeKey = isDivisionless
    ? "scdl"
    : division?.theme_key ?? ballot.division_theme_snapshot ?? "baron";

  const resolvedTheme = isDivisionless
    ? SCDL_GREEN_THEME
    : resolveDivisionTheme(divisionThemeKey, themes);

  const divisionLogo = isDivisionless
    ? null
    : division?.logo_url ??
      ballot.division_logo_snapshot ??
      resolvedTheme.default_logo_url ??
      null;

  const tierData: PlayerTierListPayload = useMemo(() => {
    const raw = ballot.tier_data;
    if (raw && Array.isArray(raw.sections)) {
      return raw;
    }
    return { preset: "standard", splitByRole: false, sections: [] };
  }, [ballot.tier_data]);

  const activeSections = useMemo(() => {
    if (!tierData.splitByRole) return tierData.sections;
    const nonEmpty = tierData.sections.filter((sec) =>
      sec.tiers.some((t) => t.players.length > 0)
    );
    return nonEmpty.length > 0 ? nonEmpty : tierData.sections;
  }, [tierData]);

  const visibleSections = useMemo(() => {
    if (!tierData.splitByRole || roleFilter === "all") {
      return activeSections;
    }
    const filtered = activeSections.filter((sec) => sec.role === roleFilter);
    return filtered.length > 0 ? filtered : activeSections;
  }, [tierData.splitByRole, activeSections, roleFilter]);

  const rawHasAnyCommentary = useMemo(
    () =>
      visibleSections.some((sec) =>
        sec.tiers.some((t) => Boolean(t.commentary?.trim()))
      ),
    [visibleSections]
  );
  const [hideComments, setHideComments] = useState(false);
  const [hideEmptyTiers, setHideEmptyTiers] = useState(true);
  const hasAnyCommentary = rawHasAnyCommentary && !hideComments;
  const hasAnyEmptyTier = useMemo(
    () =>
      visibleSections.some((sec) =>
        sec.tiers.some((t) => t.players.length === 0 && !t.commentary?.trim())
      ),
    [visibleSections]
  );
  const maxTierLabelLen = useMemo(() => {
    let max = 1;
    for (const sec of visibleSections) {
      const nonEmpty = sec.tiers.filter(
        (t) => t.players.length > 0 || Boolean(t.commentary?.trim())
      );
      const list = hideEmptyTiers && nonEmpty.length > 0 ? nonEmpty : sec.tiers;
      for (const t of list) {
        max = Math.max(max, t.label.trim().length);
      }
    }
    return max;
  }, [visibleSections, hideEmptyTiers]);
  const tierColPx =
    maxTierLabelLen <= 2
      ? 64
      : maxTierLabelLen <= 6
      ? 96
      : maxTierLabelLen <= 14
      ? 136
      : 156;
  const tierGridStyle = hasAnyCommentary
    ? { gridTemplateColumns: `${tierColPx}px 1fr 390px` }
    : { gridTemplateColumns: `${tierColPx}px 1fr` };
  const cardWidth = hasAnyCommentary ? 960 : 780;

  const isMultiRoleCompact =
    tierData.splitByRole && roleFilter === "all" && visibleSections.length > 1;

  async function handleCopyLink() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleExportPng() {
    if (!cardRef.current) return;
    setExporting(true);
    try {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
      const exportHeight = Math.ceil(cardRef.current.offsetHeight);
      const exportOpts = {
        pixelRatio: 2,
        width: cardWidth,
        height: exportHeight,
        style: { margin: "0" },
        filter: (node: HTMLElement) => {
          if (node instanceof HTMLImageElement) {
            const src = node.getAttribute("src");
            if (!src || src.trim() === "") return false;
            if (!node.complete || node.naturalWidth === 0) return false;
          }
          return true;
        },
      };
      let dataUrl: string;
      try {
        dataUrl = await exportElementToPng(cardRef.current, {
          ...exportOpts,
          cacheBust: true,
        });
      } catch {
        dataUrl = await exportElementToPng(cardRef.current, {
          ...exportOpts,
          cacheBust: false,
          skipFonts: true,
          imagePlaceholder:
            "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
        });
      }
      const link = document.createElement("a");
      const safeName = `${season?.slug ?? "rankr"}-${
        division?.slug ?? "all-divisions"
      }-${edition?.slug ?? "ed"}-players-${
        roleFilter !== "all" ? `${roleFilter}-` : ""
      }${profile?.username ?? "tierlist"}`
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-");
      link.download = `${safeName}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      console.warn(
        "PNG export failed:",
        err instanceof Event
          ? {
              type: err.type,
              tag: (err.target as HTMLElement | null)?.tagName,
              src: (err.target as HTMLImageElement | null)?.src,
            }
          : err
      );
      setOverlayError("PNG export failed. One of the images may have blocked cross-origin loading.");
    } finally {
      setExporting(false);
    }
  }

  function handleAdminDelete() {
    setDeleteError(null);
    setDeleteConfirmOpen(true);
  }

  async function confirmAdminDelete() {
    setDeleting(true);
    setDeleteError(null);
    const supabase = createClient();
    await cleanupRankingOverlays(supabase, ballot.overlays);
    const res = await fetch("/api/publish", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "ranking", id: ballot.id }),
    }).catch(() => null);
    if (!res?.ok) {
      const json = (await res?.json().catch(() => null)) as {
        error?: string;
      } | null;
      setDeleteError(
        `Failed to delete tier list: ${json?.error ?? "Request failed"}`
      );
      setDeleting(false);
      return;
    }
    setDeleteConfirmOpen(false);
    router.push("/browse");
    router.refresh();
  }

  const editParams = new URLSearchParams();
  editParams.set("type", "player");
  if (season?.slug) editParams.set("season", season.slug);
  editParams.set("division", division?.slug ?? "all");
  if (edition?.slug) editParams.set("edition", edition.slug);

  return (
    <div className="space-y-4">
      <RetroWindow
        title={isDraftPreview ? "Private Draft — Player Tier List" : "Published Player Tier List"}
        theme="scdl"
      >
        {isDraftPreview && <PrivateDraftBanner />}
        {/* Top Action Bar */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-end justify-between gap-2 mb-4 pb-3 border-b border-white/10">
          <div className="text-xs text-[#a6a89e]">
            {ballot.status === "published" && ballot.published_at ? (
              <>
                Published{" "}
                {new Date(ballot.published_at).toLocaleDateString("en-US", {
                  timeZone: "America/New_York",
                })}
                {ballot.updated_at &&
                  Date.parse(ballot.updated_at) -
                    Date.parse(ballot.published_at) >
                    5 * 60 * 1000 && (
                    <span className="ml-1.5 text-[#8e9286]">
                      • Edited{" "}
                      {new Date(ballot.updated_at).toLocaleDateString("en-US", {
                        timeZone: "America/New_York",
                      })}
                    </span>
                  )}
              </>
            ) : (
              "Draft Preview"
            )}
          </div>
          <div className="w-full sm:w-auto ml-auto flex flex-col items-end gap-2">
            <div className="flex flex-wrap items-center justify-end gap-2">
              {rawHasAnyCommentary && (
                <button
                  type="button"
                  onClick={() => setHideComments((v) => !v)}
                  aria-pressed={!hideComments}
                  className={`xp-btn text-xs ${!hideComments ? "xp-btn-primary" : ""}`}
                  title={
                    hideComments
                      ? "Show comments in view and PNG export"
                      : "Hide comments in view and PNG export"
                  }
                >
                  {hideComments ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                  <span>Comments</span>
                </button>
              )}
              {hasAnyEmptyTier && (
                <button
                  type="button"
                  onClick={() => setHideEmptyTiers((v) => !v)}
                  aria-pressed={!hideEmptyTiers}
                  className={`xp-btn text-xs ${!hideEmptyTiers ? "xp-btn-primary" : ""}`}
                  title="Toggle empty tier rows in view and PNG export"
                >
                  {hideEmptyTiers ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                  <span>Empty Tiers</span>
                </button>
              )}
              {canEditOverlays && !editingOverlays && (
                <OverlayTriggerButton
                  overlayCount={overlays.length}
                  uploadingOverlay={uploadingOverlay}
                  onOpenEditor={openOverlayEditor}
                  onUploadFile={handleUploadOverlay}
                />
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {isOwner && isEditionEditable && !isDraftPreview && (
                <Link
                  href={`/create?${editParams.toString()}`}
                  prefetch={false}
                  title="Edit Tier List"
                  aria-label="Edit Tier List"
                  className="xp-btn text-xs min-w-[32px]"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Edit</span>
                </Link>
              )}
              {!isDraftPreview &&
                ballot.status === "published" &&
                (isAdmin || (isOwner && canModifyPublished)) && (
                  <UnpublishButton
                    kind="ranking"
                    id={ballot.id}
                    redirectToEdit={isOwner}
                  />
                )}
              <button
                type="button"
                onClick={handleCopyLink}
                title="Copy shareable link"
                aria-label="Copy shareable link"
                className="xp-btn text-xs min-w-[32px]"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-[#7cd438]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">
                  {copied ? "Copied" : "Copy Link"}
                </span>
              </button>
              <button
                type="button"
                onClick={handleExportPng}
                disabled={exporting}
                title="Export tier list graphic as PNG"
                aria-label="Export tier list graphic as PNG"
                className="xp-btn xp-btn-gold text-xs min-w-[32px]"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {exporting ? "Exporting..." : "PNG"}
                </span>
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={handleAdminDelete}
                  disabled={deleting}
                  className="xp-btn xp-btn-danger text-xs min-w-[32px]"
                  title="Admin: Delete this published player tier list"
                  aria-label="Admin Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {deleting ? "Deleting..." : "Delete"}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Role View Filter Tabs (when Split by 5 Roles) */}
        {tierData.splitByRole && activeSections.length > 1 && (
          <div className="mb-4 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 xp-panel px-3 py-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#a6a89e] shrink-0">
              View Role Filter
            </div>
            <div
              className="xp-seg grid w-full sm:inline-flex sm:w-auto"
              style={{
                gridTemplateColumns: `repeat(${activeSections.filter((s) => s.role !== "all").length + 1}, minmax(0, 1fr))`,
              }}
              role="tablist"
              aria-label="Filter tier list by role"
            >
              <button
                type="button"
                role="tab"
                aria-selected={roleFilter === "all"}
                aria-label={`All Roles (${activeSections.length})`}
                title={`All Roles (${activeSections.length})`}
                onClick={() => setRoleFilter("all")}
                className={`xp-seg-item ${
                  roleFilter === "all" ? "xp-seg-active" : ""
                }`}
              >
                <span className="sm:hidden">All</span>
                <span className="hidden sm:inline">
                  All ({activeSections.length})
                </span>
              </button>
              {activeSections.map((sec) => {
                if (sec.role === "all") return null;
                const roleMeta = getRoleMeta(sec.role);
                const roleTitle = getRoleSectionTitle(sec.role);
                return (
                  <button
                    key={sec.role}
                    type="button"
                    role="tab"
                    aria-selected={roleFilter === sec.role}
                    aria-label={roleTitle}
                    title={roleTitle}
                    onClick={() => setRoleFilter(sec.role as LeagueRole)}
                    className={`xp-seg-item ${
                      roleFilter === sec.role ? "xp-seg-active" : ""
                    }`}
                  >
                    <img
                      src={roleMeta.icon}
                      alt=""
                      aria-hidden="true"
                      className="w-3.5 h-3.5 object-contain shrink-0"
                    />
                    <span className="hidden sm:inline">{roleTitle}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <OverlayEditorBanner
          editingOverlays={editingOverlays}
          overlayCount={overlays.length}
          uploadingOverlay={uploadingOverlay}
          savingOverlays={savingOverlays}
          overlayError={overlayError}
          onUploadFile={handleUploadOverlay}
          onClearAll={clearOverlays}
          onCancel={cancelEditingOverlays}
          onSave={handleSaveOverlays}
        />

        <ScaledGraphicFrame designWidth={cardWidth}>
          <div
            ref={cardRef}
            style={{ width: `${cardWidth}px` }}
            className="mx-auto p-2.5"
          >
            <div
              style={{
                borderRadius: "44px",
                borderColor: isDivisionless
                  ? "#5c6662"
                  : resolvedTheme.primary_color,
                ...(exporting ? { boxShadow: "none" } : {}),
              }}
              className={`relative w-full bg-[#141918] border-[6px] overflow-hidden ${
                exporting ? "" : "shadow-lg"
              }`}
            >
            {/* Header Banner */}
            <div
              style={{
                background: getThemeGradients(resolvedTheme).bannerGradient,
              }}
              className="border-b-2 border-[#4d5652] text-white flex flex-row items-center justify-between gap-4 px-7 py-4"
            >
              <div className="flex items-center gap-3.5 text-left min-w-0">
                {leagueLogo && (
                  <img
                    src={leagueLogo}
                    alt={leagueName}
                    crossOrigin="anonymous"
                    className="w-16 h-12 object-contain drop-shadow shrink-0"
                  />
                )}
                {divisionLogo && (
                  <img
                    src={divisionLogo}
                    alt={divisionName ?? "Division"}
                    crossOrigin="anonymous"
                    className="w-14 h-14 object-contain drop-shadow shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <div className="text-xs uppercase tracking-wider font-bold text-[#e8e6b8]/85">
                    {leagueName} &middot; {seasonName}
                  </div>
                  <h1 className="wow-heading text-2xl sm:text-3xl font-extrabold text-white leading-tight">
                    Player Tier List
                  </h1>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm font-bold text-white/90 leading-snug">
                    {divisionName && <span>{divisionName}</span>}
                    {season?.slug && division?.slug && edition?.slug ? (
                      <Link
                        href={`/consensus?season=${encodeURIComponent(
                          season.slug
                        )}&division=${encodeURIComponent(
                          division.slug
                        )}&edition=${encodeURIComponent(edition.slug)}`}
                        prefetch={false}
                        className="inline-flex items-center px-2 py-0.5 rounded bg-[#f0c020]/15 border border-[#f0c020]/60 text-[11px] font-extrabold uppercase tracking-wider text-[#f7d560] leading-tight hover:bg-[#f0c020]/25 hover:border-[#f0c020] transition-colors"
                        title="View consensus rankings for this edition"
                      >
                        {editionName}
                      </Link>
                    ) : season?.slug ? (
                      <Link
                        href={`/browse?season=${encodeURIComponent(
                          season.slug
                        )}&type=player`}
                        prefetch={false}
                        className="inline-flex items-center px-2 py-0.5 rounded bg-[#f0c020]/15 border border-[#f0c020]/60 text-[11px] font-extrabold uppercase tracking-wider text-[#f7d560] leading-tight hover:bg-[#f0c020]/25 hover:border-[#f0c020] transition-colors"
                        title="Browse player tier lists for this season"
                      >
                        {editionName}
                      </Link>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#f0c020]/15 border border-[#f0c020]/60 text-[11px] font-extrabold uppercase tracking-wider text-[#f7d560] leading-tight">
                        {editionName}
                      </span>
                    )}
                  </div>
                  {ballot.author_notes && (
                    <p className="mt-1 text-sm text-[#e8e6b8]/95 leading-snug max-w-2xl line-clamp-1">
                      {ballot.author_notes}
                    </p>
                  )}
                </div>
              </div>

              {profile?.username ? (
                <Link
                  href={`/browse?author=${encodeURIComponent(profile.username)}`}
                  prefetch={false}
                  title={`View all published rankings by ${profile.username}`}
                  className="flex items-center gap-2.5 bg-black/45 hover:bg-black/65 px-3.5 py-2 rounded-lg border border-white/20 hover:border-[#f0c020]/70 transition-colors shrink-0"
                >
                  <UserAvatar
                    src={profile.avatar_url}
                    backupSrc={profile.backup_avatar_url}
                    alt={profile.username}
                    sizeClass="w-9 h-9"
                    borderClass="border border-white/50"
                    iconClass="w-5 h-5"
                    crossOrigin="anonymous"
                  />
                  <div className="text-base font-extrabold text-white tracking-wide">
                    {profile.username}
                  </div>
                </Link>
              ) : (
                <div className="flex items-center gap-2.5 bg-black/45 px-3.5 py-2 rounded-lg border border-white/20 shrink-0">
                  <div className="text-base font-extrabold text-white tracking-wide">
                    Voter
                  </div>
                </div>
              )}
            </div>

            {/* Tier List Body */}
            <div
              style={tierGridStyle}
              className="grid gap-x-3 bg-[#121615] border-b border-[#39443f] text-[11px] font-bold uppercase text-[#c89b3c] px-5 py-2"
            >
              <div className="text-center">Tier</div>
              <div className={isMultiRoleCompact ? "px-2" : "px-2.5"}>
                Players
              </div>
              {hasAnyCommentary && <div className="text-center">Comments</div>}
            </div>

            <div className="divide-y divide-[#39443f] pb-2">
              {visibleSections.map((section, secIdx) => {
                const roleMeta =
                  section.role !== "all" ? getRoleMeta(section.role) : null;
                const nonEmptyTiers = section.tiers.filter(
                  (t) => t.players.length > 0 || Boolean(t.commentary?.trim())
                );
                const renderedTiers =
                  hideEmptyTiers && nonEmptyTiers.length > 0
                    ? nonEmptyTiers
                    : section.tiers;

                return (
                  <div key={`${section.role}-${secIdx}`}>
                    {/* Role Header Strip when split by roles */}
                    {roleMeta && (
                      <div
                        style={tierGridStyle}
                        className={`bg-[#101514] border-b border-white/10 grid gap-x-3 items-center px-5 ${
                          isMultiRoleCompact ? "py-1" : "py-1.5"
                        }`}
                      >
                        <div />
                        <div
                          className={`flex items-center gap-2.5 min-w-0 ${
                            isMultiRoleCompact ? "px-2" : "px-2.5 py-0.5"
                          }`}
                        >
                          <img
                            src={roleMeta.icon}
                            alt={roleMeta.label}
                            crossOrigin="anonymous"
                            className="w-5 h-5 object-contain shrink-0"
                          />
                          <span
                            className={`font-extrabold uppercase tracking-wider text-[#f0c020] ${
                              isMultiRoleCompact ? "text-sm" : "text-base"
                            }`}
                          >
                            {getRoleSectionTitle(section.role)}
                          </span>
                        </div>
                        {hasAnyCommentary && <div />}
                      </div>
                    )}

                    {/* Rows */}
                    <div className="divide-y divide-white/10">
                      {renderedTiers.map((tier) => {
                        const contrastText = getTierContrastText(tier.color);
                        const tLen = tier.label.trim().length;
                        const innerWidth = Math.max(44, tierColPx - 26);
                        const labelFontPx = fitTierLabelPx(tier.label, {
                          maxPx: isMultiRoleCompact
                            ? tLen <= 3
                              ? 18
                              : 14
                            : tLen <= 3
                            ? 22
                            : 16,
                          width: innerWidth,
                          maxLines: isMultiRoleCompact
                            ? 2
                            : tierLabelLines(tier.label),
                        });
                        const renderedLabel = hyphenateOversizedWords(
                          tier.label,
                          labelFontPx,
                          innerWidth
                        );
                        return (
                          <div
                            key={tier.id}
                            style={{
                              ...tierGridStyle,
                              background: `linear-gradient(90deg, ${tier.color}42 0%, ${tier.color}24 100%)`,
                            }}
                            className={`grid gap-x-3 items-center px-5 ${
                              isMultiRoleCompact
                                ? "min-h-[48px] py-1.5"
                                : "min-h-[68px] py-2"
                            }`}
                          >
                            {/* Tier Label Cell */}
                            <div className="flex items-center justify-center min-w-0">
                              <span
                                lang="en"
                                style={{
                                  backgroundColor: `${tier.color}cc`,
                                  borderColor: tier.color,
                                  color: contrastText,
                                  fontSize: labelFontPx,
                                }}
                                className={`w-fit max-w-full rounded-xl border font-black text-center flex items-center justify-center shadow-sm leading-tight whitespace-pre-wrap break-words hyphens-auto ${
                                  isMultiRoleCompact
                                    ? "min-w-[46px] px-2.5 py-1 min-h-[36px]"
                                    : "min-w-[50px] px-3 py-1.5 min-h-[44px]"
                                }`}
                              >
                                {renderedLabel}
                              </span>
                            </div>

                            {/* Players Cell */}
                            {(() => {
                              const pillSize = getTierPillSize(
                                tier.players,
                                Boolean(tierData.splitByRole),
                                hasAnyCommentary,
                                isMultiRoleCompact
                              );
                              return (
                            <div
                              className={`min-w-0 flex items-center ${
                                isMultiRoleCompact ? "px-2 py-0.5" : "px-2.5 py-1"
                              }`}
                            >
                              {tier.players.length === 0 ? (
                                <span className="text-[11px] italic text-white/25">
                                  —
                                </span>
                              ) : !tierData.splitByRole ? (
                                <div className="space-y-1.5 w-full">
                                  {LEAGUE_ROLES.map((r) => {
                                    const rolePlayers = tier.players.filter(
                                      (pl) => pl.role === r.key
                                    );
                                    if (rolePlayers.length === 0) return null;
                                    return (
                                      <div
                                        key={r.key}
                                        className="flex items-center gap-2"
                                      >
                                        <img
                                          src={r.icon}
                                          alt={r.label}
                                          title={r.label}
                                          crossOrigin="anonymous"
                                          className="w-5 h-5 object-contain shrink-0"
                                        />
                                        <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
                                          {rolePlayers.map((pl) =>
                                            renderPlayerPill(
                                              pl,
                                              pillSize,
                                              Boolean(
                                                ballot.season_id &&
                                                  ballot.division_id
                                              ),
                                              ballot.seasons?.slug
                                            )
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : (
                                <div className="flex flex-wrap items-center content-center gap-2">
                                  {tier.players.map((pl) =>
                                    renderPlayerPill(
                                      pl,
                                      pillSize,
                                      Boolean(
                                        ballot.season_id && ballot.division_id
                                      ),
                                      ballot.seasons?.slug
                                    )
                                  )}
                                </div>
                              )}
                            </div>
                              );
                            })()}

                            {/* Comments Cell */}
                            {hasAnyCommentary && (
                              <div className="flex items-center justify-center px-2 py-1 min-w-0">
                                <AutoFitTierComment text={tier.commentary} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <OverlayCanvasLayer
              overlays={overlays}
              editingOverlays={editingOverlays}
              onStartDrag={startDragOverlay}
              onStartResize={startResizeOverlay}
              onRemove={removeOverlay}
            />
          </div>
          </div>
        </ScaledGraphicFrame>
      </RetroWindow>

      <RetroConfirmModal
        open={deleteConfirmOpen}
        title="Delete Published Tier List"
        message="Are you sure you want to permanently delete this published player tier list?"
        confirmLabel="Delete Tier List"
        danger
        loading={deleting}
        error={deleteError}
        onConfirm={confirmAdminDelete}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
    </div>
  );
}
