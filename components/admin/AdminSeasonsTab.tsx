"use client";

import React, { useState } from "react";
import {
  Archive,
  ChevronDown,
  ChevronRight,
  Eye,
  Flame,
  Plus,
  Save,
  Snowflake,
  Trash2,
  Upload,
} from "lucide-react";
import type { Division, DivisionTheme, League, Season } from "@/types/database";
import { DEFAULT_RANKR_THEME, resolveDivisionTheme } from "@/utils/themes";

function ThemeDots({ theme }: { theme: DivisionTheme }) {
  return (
    <span className="inline-flex items-center gap-1 shrink-0">
      <span
        className="w-2.5 h-2.5 rounded-full border border-white/25"
        style={{ backgroundColor: theme.primary_color }}
        title={`Primary ${theme.primary_color}`}
      />
      <span
        className="w-2.5 h-2.5 rounded-full border border-white/25"
        style={{ backgroundColor: theme.secondary_color }}
        title={`Secondary ${theme.secondary_color}`}
      />
      <span
        className="w-2.5 h-2.5 rounded-full border border-white/25"
        style={{ backgroundColor: theme.accent_text_color }}
        title={`Text ${theme.accent_text_color}`}
      />
    </span>
  );
}

export type SeasonLifecycleStatus = "inactive" | "active" | "archived";

interface AdminSeasonsTabProps {
  busy: boolean;
  isSiteAdmin: boolean;
  leagues: League[];
  setLeagues: React.Dispatch<React.SetStateAction<League[]>>;
  seasons: Season[];
  setSeasons: React.Dispatch<React.SetStateAction<Season[]>>;
  divisions: Division[];
  setDivisions: React.Dispatch<React.SetStateAction<Division[]>>;
  themes: DivisionTheme[];
  newLeagueName: string;
  setNewLeagueName: (v: string) => void;
  newLeagueShortName: string;
  setNewLeagueShortName: (v: string) => void;
  newSeasonLeagueId: string;
  setNewSeasonLeagueId: (v: string) => void;
  newSeasonName: string;
  setNewSeasonName: (v: string) => void;
  onAddLeague: (e: React.FormEvent) => void;
  onSaveLeague: (league: League) => void;
  onDeleteLeague: (league: League) => void;
  onLeagueLogoUpload: (leagueId: string, file: File) => void;
  onAddSeason: (e: React.FormEvent, targetLeagueId?: string) => void;
  onSaveSeason: (season: Season) => void;
  onSetSeasonStatus: (season: Season, nextStatus: SeasonLifecycleStatus) => void;
  onToggleSeasonStatsFreeze: (
    season: Season,
    action: "freeze" | "unfreeze"
  ) => void;
  onToggleRunback?: (season: Season) => void;
  onPreviewRunbackLiveSite?: (season: Season) => void;
  onDeleteSeason: (season: Season) => void;
  onAddDivisionForSeason: (
    seasonId: string,
    name: string,
    themeKey: string | null
  ) => Promise<void>;
  onSaveDivision: (division: Division) => void;
  onDeleteDivision: (division: Division) => void;
  onDivisionLogoUpload: (divisionId: string, file: File) => void;
  onOpenThemesTab: () => void;
}

export function AdminSeasonsTab({
  busy,
  isSiteAdmin,
  leagues,
  setLeagues,
  seasons,
  setSeasons,
  divisions,
  setDivisions,
  themes,
  newLeagueName,
  setNewLeagueName,
  newLeagueShortName,
  setNewLeagueShortName,
  newSeasonLeagueId,
  setNewSeasonLeagueId,
  newSeasonName,
  setNewSeasonName,
  onAddLeague,
  onSaveLeague,
  onDeleteLeague,
  onLeagueLogoUpload,
  onAddSeason,
  onSaveSeason,
  onSetSeasonStatus,
  onToggleSeasonStatsFreeze,
  onToggleRunback,
  onPreviewRunbackLiveSite,
  onDeleteSeason,
  onAddDivisionForSeason,
  onSaveDivision,
  onDeleteDivision,
  onDivisionLogoUpload,
}: AdminSeasonsTabProps) {
  const [addSeasonLeagueId, setAddSeasonLeagueId] = useState<string>(
    leagues[0]?.id ?? ""
  );
  const [expandedSeasonIds, setExpandedSeasonIds] = useState<
    Record<string, boolean>
  >({});
  const [newDivDraftBySeason, setNewDivDraftBySeason] = useState<
    Record<string, { name: string; themeKey: string }>
  >({});

  const effectiveAddLeagueId =
    newSeasonLeagueId ||
    (leagues.some((l) => l.id === addSeasonLeagueId)
      ? addSeasonLeagueId
      : leagues[0]?.id ?? "");
  const leagueSeasons = newSeasonLeagueId
    ? seasons.filter((s) => s.league_id === newSeasonLeagueId)
    : seasons;
  const nonArchivedSeasons = leagueSeasons.filter((s) => !s.is_archived);
  const archivedSeasons = leagueSeasons.filter((s) => Boolean(s.is_archived));
  const [archivedOpen, setArchivedOpen] = useState(false);

  function getEffectiveTheme(
    ...keys: Array<string | null | undefined>
  ): DivisionTheme {
    for (const k of keys) {
      if (k) {
        const found = themes.find((t) => t.key === k);
        if (found) return found;
        return resolveDivisionTheme(k, themes);
      }
    }
    return DEFAULT_RANKR_THEME;
  }

  function getThemesForLeague(
    leagueId: string,
    scope: "league" | "season" | "division"
  ): DivisionTheme[] {
    return themes.filter(
      (t) =>
        (t.league_id === leagueId || (!t.league_id && isSiteAdmin)) &&
        (t.scope ?? "division") === scope
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Leagues */}
      <div className="lg:col-span-5 xp-panel p-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold text-xs uppercase text-[#f0c020]">Leagues</h2>
        </div>
        <div className="space-y-2">
          {leagues.map((l) => {
            const leagueThemeOptions = getThemesForLeague(l.id, "league");
            return (
              <div key={l.id} className="xp-inset p-2.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-8 h-8 shrink-0 bg-black/30 border border-white/10 p-0.5 flex items-center justify-center">
                    {l.logo_url ? (
                      <img
                        src={l.logo_url}
                        alt={l.name}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <span className="text-[9px] text-[#7e8781]">LOGO</span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={l.name}
                    onChange={(e) =>
                      setLeagues((prev) =>
                        prev.map((item) =>
                          item.id === l.id
                            ? { ...item, name: e.target.value }
                            : item
                        )
                      )
                    }
                    placeholder="League Name"
                    className="flex-1 min-w-[120px] bg-transparent border border-white/10 px-2 py-1 text-xs font-bold focus:outline-none focus:border-[#c89b3c]"
                  />
                  <input
                    type="text"
                    maxLength={6}
                    value={l.short_name ?? ""}
                    onChange={(e) =>
                      setLeagues((prev) =>
                        prev.map((item) =>
                          item.id === l.id
                            ? { ...item, short_name: e.target.value }
                            : item
                        )
                      )
                    }
                    placeholder="LBLCS"
                    className="w-16 shrink-0 bg-transparent border border-white/10 px-2 py-1 text-xs font-bold uppercase focus:outline-none focus:border-[#c89b3c]"
                    title="League shorthand (max 6 chars, e.g. LBLCS)"
                  />
                  <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                    <button
                      type="button"
                      disabled={
                        busy || !l.name.trim() || !(l.short_name ?? "").trim()
                      }
                      onClick={() => onSaveLeague(l)}
                      className="xp-btn text-[11px] px-2 py-1"
                      title="Save League"
                    >
                      <Save className="w-3 h-3" />
                    </button>
                    {isSiteAdmin && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onDeleteLeague(l)}
                        className="xp-btn xp-btn-danger text-[11px] px-2 py-1"
                        title="Delete League"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <label className="text-[10px] font-bold uppercase text-[#a6a89e] shrink-0">
                      Theme
                    </label>
                    <select
                      value={l.theme_key ?? ""}
                      onChange={(e) =>
                        setLeagues((prev) =>
                          prev.map((item) =>
                            item.id === l.id
                              ? { ...item, theme_key: e.target.value || null }
                              : item
                          )
                        )
                      }
                      className="w-40 max-w-[170px] xp-inset px-2 py-1 text-[11px]"
                      aria-label={`Theme for ${l.name}`}
                    >
                      <option value="">Default</option>
                      {l.theme_key &&
                        !leagueThemeOptions.some(
                          (th) => th.key === l.theme_key
                        ) && (
                          <option value={l.theme_key}>
                            {themes.find((t) => t.key === l.theme_key)?.name ??
                              l.theme_key.toUpperCase()}
                          </option>
                        )}
                      {leagueThemeOptions.map((th) => (
                        <option key={th.key} value={th.key}>
                          {th.name}
                        </option>
                      ))}
                    </select>
                    <ThemeDots theme={getEffectiveTheme(l.theme_key)} />
                  </div>
                  <label className="xp-btn text-[11px] px-2 py-1 cursor-pointer shrink-0">
                    <Upload className="w-3 h-3" />
                    <span>Upload Logo</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onLeagueLogoUpload(l.id, f);
                      }}
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
        {isSiteAdmin && (
          <form
            onSubmit={onAddLeague}
            className="flex flex-wrap items-end gap-2 pt-2 border-t border-white/10"
          >
            <div className="flex-1 min-w-[140px]">
              <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                League Name
              </label>
              <input
                type="text"
                value={newLeagueName}
                onChange={(e) => setNewLeagueName(e.target.value)}
                placeholder="e.g. Low Budget LCS"
                className="w-full xp-inset px-2 py-1 text-xs"
              />
            </div>
            <div className="w-24 shrink-0">
              <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                Shorthand
              </label>
              <input
                type="text"
                required
                maxLength={6}
                value={newLeagueShortName}
                onChange={(e) => setNewLeagueShortName(e.target.value)}
                placeholder="e.g. LBLCS"
                className="w-full xp-inset px-2 py-1 text-xs uppercase"
              />
            </div>
            <button
              type="submit"
              disabled={
                busy || !newLeagueName.trim() || !newLeagueShortName.trim()
              }
              className="xp-btn text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add League</span>
            </button>
          </form>
        )}
      </div>

      {/* Seasons & Optional Divisions */}
      <div className="lg:col-span-7 xp-panel p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-xs uppercase text-[#f0c020]">
            Seasons &amp; Divisions
          </h2>
          <select
            value={newSeasonLeagueId}
            onChange={(e) => setNewSeasonLeagueId(e.target.value)}
            className="xp-inset px-2 py-1 text-xs font-bold"
            aria-label="Filter seasons by league"
          >
            <option value="">All Leagues</option>
            {leagues.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2.5">
          {nonArchivedSeasons.length === 0 ? (
            <div className="xp-inset p-3 text-xs text-[#a6a89e]">
              {archivedSeasons.length > 0
                ? "No active or inactive seasons."
                : "No seasons found."}
            </div>
          ) : (
            nonArchivedSeasons.map((s) => {
              const league = leagues.find((l) => l.id === s.league_id);
              const seasonDivs = divisions
                .filter((d) => d.season_id === s.id)
                .sort((a, b) => a.name.localeCompare(b.name));
              const seasonThemeOptions = getThemesForLeague(s.league_id, "season");
              const divThemeOptions = getThemesForLeague(s.league_id, "division");
              const isExpanded = Boolean(expandedSeasonIds[s.id]);
              const divDraft = newDivDraftBySeason[s.id] ?? {
                name: "",
                themeKey: "",
              };

              const status: SeasonLifecycleStatus = s.is_archived
                ? "archived"
                : s.is_active
                ? "active"
                : "inactive";

              return (
                <div key={s.id} className="xp-inset p-2.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[10px] uppercase text-[#a6a89e] min-w-0">
                      {league?.logo_url && (
                        <img
                          src={league.logo_url}
                          alt=""
                          className="w-4 h-4 object-contain shrink-0"
                        />
                      )}
                      <span className="truncate">{league?.name ?? "League"}</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-bold uppercase rounded-xs border ${
                          seasonDivs.length === 0
                            ? "bg-white/5 text-[#c7c5b8] border-white/15"
                            : "bg-[#1a2433] text-[#93c5fd] border-[#3b82f6]/40"
                        }`}
                      >
                        {seasonDivs.length === 0
                          ? "Divisionless"
                          : `${seasonDivs.length} ${
                              seasonDivs.length === 1 ? "Division" : "Divisions"
                            }`}
                      </span>
                      {s.stats_frozen_at && (
                        <span
                          title={`Stats & Rankr Ratings frozen on ${new Date(
                            s.stats_frozen_at
                          ).toLocaleDateString()}`}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold uppercase rounded-xs border bg-[#102736] text-[#7dd3fc] border-[#38bdf8]/50"
                        >
                          <Snowflake className="w-2.5 h-2.5" />
                          <span>
                            Frozen
                            {s.stats_rating_version
                              ? ` · ${s.stats_rating_version}`
                              : ""}
                          </span>
                        </span>
                      )}
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-bold uppercase rounded-xs border ${
                          status === "active"
                            ? "bg-[#173b24] text-[#7cd438] border-[#3a804d]"
                            : status === "archived"
                            ? "bg-[#2a2210] text-[#f0c020] border-[#c89b3c]/60"
                            : "bg-[#451717] text-[#ff857a] border-[#9e3535]"
                        }`}
                      >
                        {status}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={s.name}
                      onChange={(e) =>
                        setSeasons((prev) =>
                          prev.map((item) =>
                            item.id === s.id
                              ? { ...item, name: e.target.value }
                              : item
                          )
                        )
                      }
                      className="flex-1 min-w-[160px] bg-transparent border border-white/10 px-2 py-1 text-xs font-bold focus:outline-none focus:border-[#c89b3c]"
                    />
                    <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                      <button
                        type="button"
                        disabled={busy || status === "archived"}
                        onClick={() =>
                          onSetSeasonStatus(
                            s,
                            status === "active" ? "inactive" : "active"
                          )
                        }
                        className={`xp-btn text-[11px] !px-2 !py-1 justify-center ${
                          status === "active"
                            ? "xp-btn-danger"
                            : "xp-btn-primary"
                        } disabled:opacity-40`}
                        title={
                          status === "archived"
                            ? "Unarchive first to activate"
                            : status === "active"
                            ? "Set season inactive"
                            : "Activate season"
                        }
                      >
                        {status === "active" ? "Deactivate" : "Activate"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          onSetSeasonStatus(
                            s,
                            status === "archived" ? "inactive" : "archived"
                          )
                        }
                        className={`xp-btn text-[11px] !px-2 !py-1 justify-center ${
                          status === "archived" ? "xp-btn-primary" : ""
                        }`}
                        title={
                          status === "archived"
                            ? "Unarchive season"
                            : "Archive past season"
                        }
                      >
                        <Archive className="w-3 h-3 shrink-0" />
                        <span>
                          {status === "archived" ? "Unarchive" : "Archive"}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onSaveSeason(s)}
                        className="xp-btn text-[11px] px-2 py-1"
                        title="Save Season"
                      >
                        <Save className="w-3 h-3" />
                      </button>
                      {s.stats_frozen_at ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            onToggleSeasonStatsFreeze(s, "unfreeze")
                          }
                          className="xp-btn text-[11px] px-2 py-1 text-[#7dd3fc]"
                          title="Explicitly unfreeze stats to resume live recalculation"
                        >
                          <Flame className="w-3 h-3" />
                          <span>Unfreeze</span>
                        </button>
                      ) : status === "archived" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onToggleSeasonStatsFreeze(s, "freeze")}
                          className="xp-btn text-[11px] px-2 py-1 text-[#7dd3fc]"
                          title="Freeze current stats & Rankr Ratings snapshot"
                        >
                          <Snowflake className="w-3 h-3" />
                          <span>Freeze</span>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onDeleteSeason(s)}
                        className="xp-btn xp-btn-danger text-[11px] px-2 py-1"
                        title="Delete Season"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Season Theme Selector */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <label className="text-[10px] font-bold uppercase text-[#a6a89e] shrink-0">
                        Theme
                      </label>
                      <select
                        value={s.theme_key ?? ""}
                        onChange={(e) =>
                          setSeasons((prev) =>
                            prev.map((item) =>
                              item.id === s.id
                                ? { ...item, theme_key: e.target.value || null }
                                : item
                            )
                          )
                        }
                        className="w-44 max-w-[190px] xp-inset px-2 py-1 text-[11px]"
                        aria-label={`Theme for ${s.name}`}
                      >
                        <option value="">
                          Inherit (
                          {league?.theme_key
                            ? themes.find((t) => t.key === league.theme_key)
                                ?.name ?? league.theme_key.toUpperCase()
                            : "Default"}
                          )
                        </option>
                        {s.theme_key &&
                          !seasonThemeOptions.some((th) => th.key === s.theme_key) && (
                            <option value={s.theme_key}>
                              {themes.find((t) => t.key === s.theme_key)?.name ??
                                s.theme_key.toUpperCase()}
                            </option>
                          )}
                        {seasonThemeOptions.map((th) => (
                          <option key={th.key} value={th.key}>
                            {th.name}
                          </option>
                        ))}
                      </select>
                      <ThemeDots
                        theme={getEffectiveTheme(s.theme_key, league?.theme_key)}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSeasonIds((prev) => ({
                          ...prev,
                          [s.id]: !prev[s.id],
                        }))
                      }
                      className="xp-btn text-[11px] px-2 py-1 shrink-0"
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-3 h-3" />
                      ) : (
                        <ChevronRight className="w-3 h-3" />
                      )}
                      <span>
                        Divisions ({seasonDivs.length})
                      </span>
                    </button>
                  </div>

                  {/* Inline Divisions Drawer */}
                  {isExpanded && (
                    <div className="mt-2 pt-2 border-t border-white/10 space-y-2 bg-black/20 rounded p-2">
                      {seasonDivs.length > 0 && (
                        <div className="space-y-1.5">
                          {seasonDivs.map((div) => (
                            <div
                              key={div.id}
                              className="p-2 rounded bg-black/30 border border-white/10 space-y-1.5"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <div className="w-7 h-7 shrink-0 bg-black/40 border border-white/10 p-0.5 flex items-center justify-center">
                                  {div.logo_url ? (
                                    <img
                                      src={div.logo_url}
                                      alt={div.name}
                                      className="w-full h-full object-contain"
                                    />
                                  ) : (
                                    <span className="text-[8px] text-[#7e8781]">
                                      LOGO
                                    </span>
                                  )}
                                </div>
                                <input
                                  type="text"
                                  value={div.name}
                                  onChange={(e) =>
                                    setDivisions((prev) =>
                                      prev.map((d) =>
                                        d.id === div.id
                                          ? { ...d, name: e.target.value }
                                          : d
                                      )
                                    )
                                  }
                                  className="flex-1 min-w-[120px] bg-transparent border border-white/10 px-2 py-0.5 text-xs font-bold focus:outline-none focus:border-[#c89b3c]"
                                />
                                <select
                                  value={div.theme_key ?? ""}
                                  onChange={(e) =>
                                    setDivisions((prev) =>
                                      prev.map((d) =>
                                        d.id === div.id
                                          ? {
                                              ...d,
                                              theme_key:
                                                e.target.value || null,
                                            }
                                          : d
                                      )
                                    )
                                  }
                                  className="xp-inset px-2 py-0.5 text-[11px] w-36 max-w-[160px]"
                                  aria-label={`Theme for ${div.name}`}
                                >
                                  <option value="">Inherit</option>
                                  {div.theme_key &&
                                    !divThemeOptions.some(
                                      (t) => t.key === div.theme_key
                                    ) && (
                                      <option value={div.theme_key}>
                                        {themes.find(
                                          (t) => t.key === div.theme_key
                                        )?.name ?? div.theme_key.toUpperCase()}
                                      </option>
                                    )}
                                  {divThemeOptions.map((th) => (
                                    <option key={th.key} value={th.key}>
                                      {th.name}
                                    </option>
                                  ))}
                                </select>
                                <ThemeDots
                                  theme={getEffectiveTheme(
                                    div.theme_key,
                                    s.theme_key,
                                    league?.theme_key
                                  )}
                                />
                                <div className="flex items-center gap-1 shrink-0 ml-auto">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => onSaveDivision(div)}
                                    className="xp-btn text-[10px] px-1.5 py-1"
                                    title="Save Division"
                                  >
                                    <Save className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => onDeleteDivision(div)}
                                    className="xp-btn xp-btn-danger text-[10px] px-1.5 py-1"
                                    title="Delete Division"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <label className="xp-btn text-[10px] px-1.5 py-0.5 cursor-pointer shrink-0">
                                  <Upload className="w-2.5 h-2.5" />
                                  <span>Upload Logo</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) onDivisionLogoUpload(div.id, f);
                                    }}
                                  />
                                </label>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const trimmed = divDraft.name.trim();
                          if (!trimmed) return;
                          void onAddDivisionForSeason(
                            s.id,
                            trimmed,
                            divDraft.themeKey || null
                          ).then(() => {
                            setNewDivDraftBySeason((prev) => ({
                              ...prev,
                              [s.id]: { name: "", themeKey: "" },
                            }));
                          });
                        }}
                        className="flex flex-wrap items-end gap-1.5 pt-1"
                      >
                        <div className="flex-1 min-w-[140px]">
                          <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                            Division Name
                          </label>
                          <input
                            type="text"
                            value={divDraft.name}
                            onChange={(e) =>
                              setNewDivDraftBySeason((prev) => ({
                                ...prev,
                                [s.id]: { ...divDraft, name: e.target.value },
                              }))
                            }
                            placeholder="e.g. Baron Division"
                            className="w-full xp-inset px-2 py-1 text-[11px]"
                          />
                        </div>
                        <div className="shrink-0">
                          <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                            Theme
                          </label>
                          <div className="flex items-center gap-1.5">
                            <select
                              value={divDraft.themeKey}
                              onChange={(e) =>
                                setNewDivDraftBySeason((prev) => ({
                                  ...prev,
                                  [s.id]: {
                                    ...divDraft,
                                    themeKey: e.target.value,
                                  },
                                }))
                              }
                              className="xp-inset px-2 py-1 text-[11px] w-36 max-w-[160px]"
                            >
                              <option value="">Inherit</option>
                              {divThemeOptions.map((th) => (
                                <option key={th.key} value={th.key}>
                                  {th.name}
                                </option>
                              ))}
                            </select>
                            <ThemeDots
                              theme={getEffectiveTheme(
                                divDraft.themeKey,
                                s.theme_key,
                                league?.theme_key
                              )}
                            />
                          </div>
                        </div>
                        <button
                          type="submit"
                          disabled={busy || !divDraft.name.trim()}
                          className="xp-btn text-[11px] px-2 py-1"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add Division</span>
                        </button>
                      </form>
                    </div>
                  )}

                  {(status === "active" || status === "archived") && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/5">
                      {status === "active" && onToggleRunback && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onToggleRunback(s)}
                          className={`xp-btn text-[10px] px-2 py-0.5 font-bold ${
                            s.runback_enabled ? "" : "xp-btn-gold"
                          }`}
                        >
                          <img
                            src="/images/brand/rankr-icon.png"
                            alt=""
                            className="w-3.5 h-3.5 object-contain shrink-0"
                          />
                          <span>
                            {s.runback_enabled
                              ? "Disable Runback"
                              : "Enable Runback"}
                          </span>
                        </button>
                      )}
                      {status === "active" &&
                        !s.runback_enabled &&
                        onPreviewRunbackLiveSite && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onPreviewRunbackLiveSite(s)}
                            className="xp-btn text-[10px] px-2 py-0.5 font-bold"
                            title="Preview live Runback banners & links across Home, Stats, and Player/Team pages (visible only to you)"
                          >
                            <Eye className="w-3 h-3 text-[#f0c020]" />
                            <span>Preview Runback</span>
                          </button>
                        )}
                      {status === "archived" && (
                        <span className="text-[10px] font-bold text-[#7cd438]">
                          Runback Live (Archived)
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
        {archivedSeasons.length > 0 && (
          <div className="pt-2 border-t border-white/10 space-y-1.5">
            <button
              type="button"
              onClick={() => setArchivedOpen((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-black/25 hover:bg-black/40 border border-white/10 text-xs font-bold text-[#c7c5b8] transition"
            >
              <span className="inline-flex items-center gap-1.5">
                {archivedOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 text-[#f0c020]" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-[#f0c020]" />
                )}
                <Archive className="w-3.5 h-3.5 text-[#a6a89e]" />
                <span>Archived Seasons ({archivedSeasons.length})</span>
              </span>
            </button>
            {archivedOpen && (
              <div className="space-y-1">
                {archivedSeasons.map((s) => {
                  const league = leagues.find((l) => l.id === s.league_id);
                  const prefix = league?.short_name || league?.name || "";
                  return (
                    <div
                      key={s.id}
                      className="xp-inset px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        {league?.logo_url && (
                          <img
                            src={league.logo_url}
                            alt=""
                            className="w-4 h-4 object-contain shrink-0"
                          />
                        )}
                        <span className="font-bold text-[#e8e5d8] truncate">
                          {prefix ? `${prefix}: ` : ""}
                          {s.name}
                        </span>
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onSetSeasonStatus(s, "inactive")}
                        className="xp-btn xp-btn-primary text-[11px] !px-2 !py-0.5 shrink-0"
                        title="Unarchive season"
                      >
                        <Archive className="w-3 h-3 shrink-0" />
                        <span>Unarchive</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
        <form
          onSubmit={(e) => onAddSeason(e, effectiveAddLeagueId)}
          className="flex flex-wrap items-end gap-2 pt-2 border-t border-white/10"
        >
          {!newSeasonLeagueId && leagues.length > 1 && (
            <div className="shrink-0">
              <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                League
              </label>
              <select
                aria-label="League for new season"
                value={effectiveAddLeagueId}
                onChange={(e) => setAddSeasonLeagueId(e.target.value)}
                className="xp-inset px-2 py-1 text-xs font-bold max-w-[160px]"
              >
                {leagues.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.short_name || l.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex-1 min-w-[140px]">
            <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              Season Name
            </label>
            <input
              type="text"
              value={newSeasonName}
              onChange={(e) => setNewSeasonName(e.target.value)}
              placeholder="e.g. Season 5"
              className="w-full xp-inset px-2 py-1 text-xs"
            />
          </div>
          <button type="submit" disabled={busy} className="xp-btn text-xs">
            <Plus className="w-3.5 h-3.5" />
            <span>Add Season</span>
          </button>
        </form>
      </div>
    </div>
  );
}
