"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ExternalLink,
  Eye,
  Flame,
  Plus,
  Save,
  Snowflake,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type { League, Season } from "@/types/database";
import { runbackHref } from "@/utils/statsLinks";

export type SeasonLifecycleStatus = "inactive" | "active" | "archived";

interface AdminSeasonsTabProps {
  busy: boolean;
  isSiteAdmin: boolean;
  leagues: League[];
  setLeagues: React.Dispatch<React.SetStateAction<League[]>>;
  seasons: Season[];
  setSeasons: React.Dispatch<React.SetStateAction<Season[]>>;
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
}

export function AdminSeasonsTab({
  busy,
  isSiteAdmin,
  leagues,
  setLeagues,
  seasons,
  setSeasons,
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
}: AdminSeasonsTabProps) {
  const [addSeasonLeagueId, setAddSeasonLeagueId] = useState<string>(
    leagues[0]?.id ?? ""
  );
  const effectiveAddLeagueId =
    newSeasonLeagueId ||
    (leagues.some((l) => l.id === addSeasonLeagueId)
      ? addSeasonLeagueId
      : leagues[0]?.id ?? "");
  const leagueSeasons = newSeasonLeagueId
    ? seasons.filter((s) => s.league_id === newSeasonLeagueId)
    : seasons;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* Leagues */}
      <div className="xp-panel p-3 space-y-3">
        <h2 className="font-bold text-xs uppercase text-[#f0c020]">Leagues</h2>
        <div className="space-y-2">
          {leagues.map((l) => (
            <div key={l.id} className="xp-inset p-2 space-y-2 text-xs">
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
                  placeholder="Abbr."
                  className="w-16 shrink-0 bg-transparent border border-white/10 px-2 py-1 text-xs font-bold uppercase focus:outline-none focus:border-[#c89b3c]"
                  title="Short abbreviation (e.g. SCDL)"
                />
                <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                  <button
                    type="button"
                    disabled={busy}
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
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={l.logo_url ?? ""}
                  onChange={(e) =>
                    setLeagues((prev) =>
                      prev.map((item) =>
                        item.id === l.id
                          ? { ...item, logo_url: e.target.value }
                          : item
                      )
                    )
                  }
                  placeholder="Logo URL"
                  className="flex-1 min-w-0 bg-transparent border border-white/10 px-2 py-1 text-[11px] text-[#c7c5b8] focus:outline-none focus:border-[#c89b3c]"
                />
                <label className="xp-btn text-[11px] px-2 py-1 cursor-pointer shrink-0">
                  <Upload className="w-3 h-3" />
                  <span>Upload</span>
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
          ))}
        </div>
        {isSiteAdmin && (
          <form onSubmit={onAddLeague} className="flex flex-wrap gap-2 pt-2">
            <input
              type="text"
              value={newLeagueName}
              onChange={(e) => setNewLeagueName(e.target.value)}
              placeholder="e.g. LCS Amateur"
              className="flex-1 min-w-[140px] xp-inset px-2 py-1 text-xs"
            />
            <input
              type="text"
              value={newLeagueShortName}
              onChange={(e) => setNewLeagueShortName(e.target.value)}
              placeholder="Abbr. (e.g. LCSA)"
              className="w-28 xp-inset px-2 py-1 text-xs uppercase"
            />
            <button type="submit" disabled={busy} className="xp-btn text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>Add League</span>
            </button>
          </form>
        )}
      </div>

      {/* Seasons */}
      <div className="xp-panel p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-xs uppercase text-[#f0c020]">
            Seasons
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
        <div className="space-y-2">
          {leagueSeasons.length === 0 ? (
            <div className="xp-inset p-3 text-xs text-[#a6a89e]">
              No seasons found.
            </div>
          ) : (
            leagueSeasons.map((s) => {
              const league = leagues.find((l) => l.id === s.league_id);
              const status: SeasonLifecycleStatus = s.is_archived
                ? "archived"
                : s.is_active
                ? "active"
                : "inactive";

              return (
                <div key={s.id} className="xp-inset p-2 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase text-[#a6a89e]">
                      {league?.name ?? "League"}
                    </span>
                    <div className="flex items-center gap-1.5">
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
                    <div className="flex items-center gap-2 flex-1 min-w-[200px]">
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
                        className="min-w-0 flex-1 bg-transparent border border-white/10 px-2 py-1 text-xs font-bold focus:outline-none focus:border-[#c89b3c]"
                      />
                      <select
                        value={status}
                        disabled={busy}
                        onChange={(e) =>
                          onSetSeasonStatus(
                            s,
                            e.target.value as SeasonLifecycleStatus
                          )
                        }
                        className="xp-inset px-2 py-1 text-[11px] font-bold shrink-0"
                        aria-label={`Status for ${s.name}`}
                      >
                        <option value="inactive">Inactive</option>
                        <option value="active">Active</option>
                        <option value="archived">Archived</option>
                      </select>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onSaveSeason(s)}
                        className="xp-btn text-[11px] px-2 py-1"
                        title="Save Season Name"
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
                  {(status === "active" || status === "archived") && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/5">
                      <div className="flex items-center gap-1.5">
                        {status === "active" && onToggleRunback && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onToggleRunback(s)}
                            className={`xp-btn text-[10px] px-2 py-0.5 font-bold ${
                              s.runback_enabled ? "xp-btn-gold" : ""
                            }`}
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>
                              {s.runback_enabled
                                ? "Runback Live"
                                : "Publish Runback"}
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
                      {(status === "archived" || s.runback_enabled) && (
                        <Link
                          href={runbackHref(s.slug)}
                          target="_blank"
                          prefetch={false}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-[#a6a89e] hover:text-[#f0c020] transition"
                        >
                          <span>Open Runback</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
        <form
          onSubmit={(e) => onAddSeason(e, effectiveAddLeagueId)}
          className="flex flex-wrap gap-2 pt-2"
        >
          {!newSeasonLeagueId && leagues.length > 1 && (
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
          )}
          <input
            type="text"
            value={newSeasonName}
            onChange={(e) => setNewSeasonName(e.target.value)}
            placeholder="e.g. Season 5"
            className="flex-1 min-w-[140px] xp-inset px-2 py-1 text-xs"
          />
          <button type="submit" disabled={busy} className="xp-btn text-xs">
            <Plus className="w-3.5 h-3.5" />
            <span>Add Season</span>
          </button>
        </form>
      </div>
    </div>
  );
}
