"use client";

import React from "react";
import {
  BarChart3,
  Calendar,
  Check,
  Database,
  FileText,
  Search,
  Sliders,
  Trophy,
} from "lucide-react";
import { InfoTooltip } from "@/components/InfoTooltip";
import type {
  RegularSeasonFormat,
  Season,
  SeasonRosterType,
  SeasonStructure,
  SwissTiebreaker,
} from "@/types/database";
import {
  detectSeasonPreset,
  resolveSeasonFeatures,
  SEASON_FEATURE_PRESETS,
  toggleSeasonFeature,
  type SeasonFeatures,
} from "@/utils/seasonFeatures";

interface AdminSeasonConfigPanelProps {
  season: Season | null;
  setSeasons: React.Dispatch<React.SetStateAction<Season[]>>;
}

export function AdminSeasonConfigPanel({
  season,
  setSeasons,
}: AdminSeasonConfigPanelProps) {
  if (!season) {
    return (
      <div className="xp-panel p-4 text-xs text-[#a6a89e]">
        Select a season above to configure its competition format and data
        sources.
      </div>
    );
  }

  const s = season;
  const features = resolveSeasonFeatures(s);
  const activePreset = detectSeasonPreset(features);
  const showDataSources = features.standings || features.playerStats;
  const provider = s.stats_provider ?? "google_sheet";
  const isGoogleSheet = provider === "google_sheet";
  const hasSheetId = Boolean(s.stats_sheet_id?.trim());
  const hasSheetGids = (s.stats_sheet_gids ?? []).length > 0;
  const hasPlayoffGids = (s.stats_playoff_gids ?? []).length > 0;
  const hasScheduleGid = Boolean(s.stats_schedule_gid?.trim());
  const hasRegRounds =
    s.regular_season_rounds != null && s.regular_season_rounds > 0;
  const hasRoundLabel = Boolean(s.stats_round_label?.trim());
  const hasCreditsLabel = Boolean(s.stats_credits_label?.trim());
  const hasCreditsUrl = Boolean(s.stats_credits_url?.trim());
  const hasCreditsAttr = Boolean(s.stats_credits_attribution?.trim());

  return (
    <div className="space-y-4">
      {/* CARD 1: SEASON FORMAT */}
      <div className="xp-panel p-3 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Sliders className="w-4 h-4 text-[#f0c020] shrink-0" />
            <h3 className="font-bold text-xs uppercase text-[#f0c020]">
              Season Format
            </h3>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          <div>
            <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              Roster Type
            </label>
            <select
              value={s.roster_type ?? "draft"}
              onChange={(e) =>
                setSeasons((prev) =>
                  prev.map((item) =>
                    item.id === s.id
                      ? {
                          ...item,
                          roster_type: e.target.value as SeasonRosterType,
                        }
                      : item
                  )
                )
              }
              className="w-full xp-inset px-2 py-1 text-xs"
            >
              <option value="draft">Draft League</option>
              <option value="premade">Premade Teams</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              Structure
            </label>
            <select
              value={s.season_structure ?? "regular_playoffs"}
              onChange={(e) =>
                setSeasons((prev) =>
                  prev.map((item) =>
                    item.id === s.id
                      ? {
                          ...item,
                          season_structure: e.target.value as SeasonStructure,
                        }
                      : item
                  )
                )
              }
              className="w-full xp-inset px-2 py-1 text-xs"
            >
              <option value="regular_playoffs">Regular + Playoffs</option>
              <option value="regular_only">Regular Only</option>
              <option value="bracket_only">Playoffs Only</option>
            </select>
          </div>

          {(s.season_structure ?? "regular_playoffs") !== "bracket_only" && (
            <div>
              <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                Regular Format
              </label>
              <select
                value={s.regular_season_format ?? "round_robin"}
                onChange={(e) => {
                  const fmt = e.target.value as RegularSeasonFormat;
                  setSeasons((prev) =>
                    prev.map((item) =>
                      item.id === s.id
                        ? {
                            ...item,
                            regular_season_format: fmt,
                            swiss_config:
                              fmt === "swiss"
                                ? item.swiss_config ?? {
                                    winsToQualify: 3,
                                    lossesToEliminate: 3,
                                    tiebreaker: "buchholz",
                                    elimPromoBestOf: 3,
                                  }
                                : item.swiss_config ?? null,
                          }
                        : item
                    )
                  );
                }}
                className="w-full xp-inset px-2 py-1 text-xs"
              >
                <option value="round_robin">Round Robin</option>
                <option value="swiss">Swiss</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              Default Series
            </label>
            <select
              value={s.default_best_of ?? 1}
              onChange={(e) =>
                setSeasons((prev) =>
                  prev.map((item) =>
                    item.id === s.id
                      ? { ...item, default_best_of: Number(e.target.value) }
                      : item
                  )
                )
              }
              className="w-full xp-inset px-2 py-1 text-xs"
            >
              <option value={1}>Bo1</option>
              <option value={3}>Bo3</option>
              <option value={5}>Bo5</option>
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1 text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              <span>Fearless Draft</span>
              <InfoTooltip
                text="Shows locked champions from earlier games in Bo3/Bo5 series and highlights champion pool depth in scouting."
                label="Fearless Draft info"
              />
            </label>
            <select
              value={s.fearless_draft ? "on" : "off"}
              onChange={(e) =>
                setSeasons((prev) =>
                  prev.map((item) =>
                    item.id === s.id
                      ? { ...item, fearless_draft: e.target.value === "on" }
                      : item
                  )
                )
              }
              className="w-full xp-inset px-2 py-1 text-xs"
            >
              <option value="off">Off</option>
              <option value="on">On</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              Round Term
              {hasRoundLabel && (
                <Check className="w-3 h-3 text-[#7cd438] inline ml-1" />
              )}
            </label>
            <input
              type="text"
              value={s.stats_round_label ?? ""}
              onChange={(e) =>
                setSeasons((prev) =>
                  prev.map((item) =>
                    item.id === s.id
                      ? { ...item, stats_round_label: e.target.value }
                      : item
                  )
                )
              }
              placeholder="e.g., Round, Week"
              className={`w-full xp-inset px-2 py-1 text-xs ${
                hasRoundLabel ? "!border-[#7cd438]/60" : ""
              }`}
            />
          </div>
        </div>

        {/* Swiss Rules Strip (only when Swiss format is active) */}
        {(s.season_structure ?? "regular_playoffs") !== "bracket_only" &&
          s.regular_season_format === "swiss" && (
            <div className="flex flex-wrap items-end gap-2.5 pt-1 text-xs">
              <div className="flex-1 min-w-[260px] grid grid-cols-2 sm:grid-cols-4 gap-2 xp-inset p-2">
                <div>
                  <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                    Wins to Qualify
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={s.swiss_config?.winsToQualify ?? ""}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const val = raw ? Math.max(1, Number(raw)) : null;
                      setSeasons((prev) =>
                        prev.map((item) =>
                          item.id === s.id
                            ? {
                                ...item,
                                swiss_config: {
                                  ...(item.swiss_config ?? {}),
                                  winsToQualify: val,
                                },
                              }
                            : item
                        )
                      );
                    }}
                    placeholder="Blank = Fixed"
                    className="w-full xp-inset px-1.5 py-0.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                    Losses to Elim
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={s.swiss_config?.lossesToEliminate ?? ""}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const val = raw ? Math.max(1, Number(raw)) : null;
                      setSeasons((prev) =>
                        prev.map((item) =>
                          item.id === s.id
                            ? {
                                ...item,
                                swiss_config: {
                                  ...(item.swiss_config ?? {}),
                                  lossesToEliminate: val,
                                },
                              }
                            : item
                        )
                      );
                    }}
                    placeholder="Blank = Fixed"
                    className="w-full xp-inset px-1.5 py-0.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                    Elim/Qual Series
                  </label>
                  <select
                    value={s.swiss_config?.elimPromoBestOf ?? 3}
                    onChange={(e) =>
                      setSeasons((prev) =>
                        prev.map((item) =>
                          item.id === s.id
                            ? {
                                ...item,
                                swiss_config: {
                                  ...(item.swiss_config ?? {}),
                                  elimPromoBestOf: Number(e.target.value),
                                },
                              }
                            : item
                        )
                      )
                    }
                    className="w-full xp-inset px-1.5 py-0.5 text-xs"
                  >
                    <option value={1}>Bo1</option>
                    <option value={3}>Bo3</option>
                    <option value={5}>Bo5</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                    Tiebreaker
                  </label>
                  <select
                    value={s.swiss_config?.tiebreaker ?? "buchholz"}
                    onChange={(e) =>
                      setSeasons((prev) =>
                        prev.map((item) =>
                          item.id === s.id
                            ? {
                                ...item,
                                swiss_config: {
                                  ...(item.swiss_config ?? {}),
                                  tiebreaker: e.target.value as SwissTiebreaker,
                                },
                              }
                            : item
                        )
                      )
                    }
                    className="w-full xp-inset px-1.5 py-0.5 text-xs"
                  >
                    <option value="buchholz">Buchholz</option>
                    <option value="game_diff">Game Diff</option>
                    <option value="h2h">Head-to-Head</option>
                  </select>
                </div>
              </div>
            </div>
          )}

        {/* Modular Visibility Strip */}
        <div className="border-t border-white/10 pt-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#c7c5b8]">
              Modules
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#a6a89e]">
                Presets:
              </span>
              {SEASON_FEATURE_PRESETS.map((preset) => {
                const isActive = activePreset === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() =>
                      setSeasons((prev) =>
                        prev.map((item) =>
                          item.id === s.id
                            ? {
                                ...item,
                                enabled_features: { ...preset.features },
                                stats_provider:
                                  preset.key === "full"
                                    ? item.stats_provider === "none"
                                      ? preset.defaultProvider
                                      : item.stats_provider ?? preset.defaultProvider
                                    : preset.defaultProvider,
                              }
                            : item
                        )
                      )
                    }
                    className={`px-2 py-0.5 rounded border text-[10px] font-bold transition cursor-pointer ${
                      isActive
                        ? "border-[#f0c020]/70 bg-[#f0c020]/15 text-[#f0c020]"
                        : "border-white/15 bg-black/30 text-[#a6a89e] hover:text-[#f0ede0]"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-xs">
            {(
              [
                {
                  key: "content" as keyof SeasonFeatures,
                  label: "Content",
                  sub: "Create Power Rankings, Tier Lists and Blog Posts",
                  icon: FileText,
                },
                {
                  key: "schedules" as keyof SeasonFeatures,
                  label: "Schedules",
                  sub: "Set match time & dates, generate team schedule pages",
                  icon: Calendar,
                },
                {
                  key: "standings" as keyof SeasonFeatures,
                  label: "Standings",
                  sub: "Record match results for tables and brackets",
                  icon: Trophy,
                },
                {
                  key: "scouting" as keyof SeasonFeatures,
                  label: "Scouting",
                  sub: "Get player solo queue and mastery data",
                  icon: Search,
                },
                {
                  key: "playerStats" as keyof SeasonFeatures,
                  label: "Season Stats",
                  sub: "Required for leaderboards, records, Runbacks, etc.",
                  icon: BarChart3,
                },
              ] as const
            ).map(({ key, label, sub, icon: Icon }) => {
              const on = features[key];
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    const next = toggleSeasonFeature(features, key);
                    setSeasons((prev) =>
                      prev.map((item) =>
                        item.id === s.id
                          ? { ...item, enabled_features: next }
                          : item
                      )
                    );
                  }}
                  className={`text-left px-2.5 py-2 rounded border transition cursor-pointer flex items-start gap-2 ${
                    on
                      ? "border-[#7cd438]/60 bg-[#7cd438]/10 text-[#f0ede0]"
                      : "border-white/10 bg-black/25 text-[#8a8f84] hover:border-white/25"
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                      on ? "text-[#7cd438]" : "text-[#6b7067]"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold truncate">
                        {label}
                      </span>
                      <span
                        className={`text-[9px] font-extrabold uppercase shrink-0 ${
                          on ? "text-[#7cd438]" : "text-[#6b7067]"
                        }`}
                      >
                        {on ? "ON" : "OFF"}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#a6a89e] leading-snug mt-0.5">
                      {sub}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* CARD 2: DATA SOURCES */}
      <div className="xp-panel p-3 sm:p-4 space-y-3">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-2.5">
          <div className="space-y-0.5 min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[#f0c020] shrink-0" />
              <h3 className="font-bold text-xs uppercase text-[#f0c020]">
                Data Sources
              </h3>
            </div>
            {!showDataSources && (
              <p className="text-[11px] text-[#a6a89e]">
                Enable Standings or Season Stats above to configure data sources.
              </p>
            )}
          </div>
        </div>

        {showDataSources && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          <div>
            <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              Stats Provider
            </label>
            <select
              value={provider}
              onChange={(e) =>
                setSeasons((prev) =>
                  prev.map((item) =>
                    item.id === s.id
                      ? {
                          ...item,
                          stats_provider: e.target
                            .value as Season["stats_provider"],
                        }
                      : item
                  )
                )
              }
              className="w-full xp-inset px-2 py-1 text-xs"
            >
              <option value="google_sheet">Google Sheet CSV</option>
              <option value="supabase_native">
                Riot Tournament-V5 &amp; Native DB (Automated + Manual)
              </option>
              <option value="none">None / Manual Results</option>
            </select>
          </div>

          {provider === "supabase_native" && (
            <div>
              <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
                Riot Tournament ID (Auto-populated on first code)
              </label>
              <input
                type="text"
                value={s.riot_tournament_id ?? ""}
                onChange={(e) =>
                  setSeasons((prev) =>
                    prev.map((item) =>
                      item.id === s.id
                        ? { ...item, riot_tournament_id: e.target.value }
                        : item
                    )
                  )
                }
                placeholder="e.g. 1234567"
                className="w-full xp-inset px-2 py-1 text-xs font-mono"
              />
            </div>
          )}

          <div>
            <label className="flex items-center gap-1 text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              <span>Google Sheet ID</span>
              <InfoTooltip
                text="Found in your Google Sheet URL between /d/ and /edit (e.g., docs.google.com/spreadsheets/d/<SHEET_ID>/edit). Sheet must be viewable by anyone with the link."
                label="Google Sheet ID help"
              />
              {isGoogleSheet && hasSheetId && (
                <Check className="w-3 h-3 text-[#7cd438] inline" />
              )}
            </label>
            <input
              type="text"
              disabled={!isGoogleSheet}
              value={s.stats_sheet_id ?? ""}
              onChange={(e) =>
                setSeasons((prev) =>
                  prev.map((item) =>
                    item.id === s.id
                      ? { ...item, stats_sheet_id: e.target.value }
                      : item
                  )
                )
              }
              placeholder="1tdi8ftaQ50sYS92H39YybU29..."
              className={`w-full xp-inset px-2 py-1 text-xs ${
                !isGoogleSheet
                  ? "opacity-45 cursor-not-allowed"
                  : hasSheetId
                  ? "!border-[#7cd438]/60"
                  : ""
              }`}
            />
          </div>

          <div>
            <label className="flex items-center gap-1 text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              <span>Sheet Tab GIDs (comma-separated)</span>
              <InfoTooltip
                text="Open each regular-season stats tab in Google Sheets and copy the number after #gid= in the URL (e.g., #gid=1733612942). Separate multiple division tabs with commas."
                label="Sheet Tab GIDs help"
              />
              {isGoogleSheet && hasSheetGids && (
                <Check className="w-3 h-3 text-[#7cd438] inline" />
              )}
            </label>
            <input
              type="text"
              disabled={!isGoogleSheet}
              value={(s.stats_sheet_gids ?? []).join(", ")}
              onChange={(e) =>
                setSeasons((prev) =>
                  prev.map((item) =>
                    item.id === s.id
                      ? {
                          ...item,
                          stats_sheet_gids: e.target.value
                            .split(",")
                            .map((g) => g.trim())
                            .filter(Boolean),
                        }
                      : item
                  )
                )
              }
              placeholder="1733612942, 1849724071"
              className={`w-full xp-inset px-2 py-1 text-xs ${
                !isGoogleSheet
                  ? "opacity-45 cursor-not-allowed"
                  : hasSheetGids
                  ? "!border-[#7cd438]/60"
                  : ""
              }`}
            />
          </div>

          <div>
            <label className="flex items-center gap-1 text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              <span>Playoff Tab GIDs (Optional)</span>
              <InfoTooltip
                text="If playoffs live on separate sheet tabs, paste their #gid= numbers here so playoff stats and brackets parse separately from regular season."
                label="Playoff Tab GIDs help"
              />
              {isGoogleSheet && hasPlayoffGids && (
                <Check className="w-3 h-3 text-[#7cd438] inline" />
              )}
            </label>
            <input
              type="text"
              disabled={!isGoogleSheet}
              value={(s.stats_playoff_gids ?? []).join(", ")}
              onChange={(e) =>
                setSeasons((prev) =>
                  prev.map((item) =>
                    item.id === s.id
                      ? {
                          ...item,
                          stats_playoff_gids: e.target.value
                            .split(",")
                            .map((g) => g.trim())
                            .filter(Boolean),
                        }
                      : item
                  )
                )
              }
              placeholder="e.g., 987654321"
              className={`w-full xp-inset px-2 py-1 text-xs ${
                !isGoogleSheet
                  ? "opacity-45 cursor-not-allowed"
                  : hasPlayoffGids
                  ? "!border-[#7cd438]/60"
                  : ""
              }`}
            />
          </div>

          <div>
            <label className="flex items-center gap-1 text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              <span>Schedule / Draft Links Tab GID</span>
              <InfoTooltip
                text="Optional #gid= of the tab containing draft tool URLs (draft.lowbudgetlcs.com / draftify.lol) used by the Draft Importer."
                label="Schedule / Draft Links Tab GID help"
              />
              {isGoogleSheet && hasScheduleGid && (
                <Check className="w-3 h-3 text-[#7cd438] inline" />
              )}
            </label>
            <input
              type="text"
              disabled={!isGoogleSheet}
              value={s.stats_schedule_gid ?? ""}
              onChange={(e) =>
                setSeasons((prev) =>
                  prev.map((item) =>
                    item.id === s.id
                      ? { ...item, stats_schedule_gid: e.target.value }
                      : item
                  )
                )
              }
              placeholder="e.g., 728267243"
              className={`w-full xp-inset px-2 py-1 text-xs ${
                !isGoogleSheet
                  ? "opacity-45 cursor-not-allowed"
                  : hasScheduleGid
                  ? "!border-[#7cd438]/60"
                  : ""
              }`}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              Regular Season Rounds Cutoff
              {provider !== "none" && hasRegRounds && (
                <Check className="w-3 h-3 text-[#7cd438] inline ml-1" />
              )}
            </label>
            <input
              type="number"
              min={1}
              disabled={provider === "none"}
              value={s.regular_season_rounds ?? ""}
              onChange={(e) => {
                const val = e.target.value.trim();
                const num = val ? Number(val) : null;
                setSeasons((prev) =>
                  prev.map((item) =>
                    item.id === s.id
                      ? {
                          ...item,
                          regular_season_rounds:
                            num && Number.isFinite(num) ? num : null,
                        }
                      : item
                  )
                );
              }}
              placeholder="e.g., 7 (Round 8+ = Playoffs)"
              className={`w-full xp-inset px-2 py-1 text-xs ${
                provider === "none"
                  ? "opacity-45 cursor-not-allowed"
                  : hasRegRounds
                  ? "!border-[#7cd438]/60"
                  : ""
              }`}
            />
            <p className="text-[10px] text-[#a6a89e] mt-0.5">
              Stats parser boundary: rounds above this count as Playoffs.
            </p>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              Credits Link Label
              {hasCreditsLabel && (
                <Check className="w-3 h-3 text-[#7cd438] inline ml-1" />
              )}
            </label>
            <input
              type="text"
              value={s.stats_credits_label ?? ""}
              onChange={(e) =>
                setSeasons((prev) =>
                  prev.map((item) =>
                    item.id === s.id
                      ? { ...item, stats_credits_label: e.target.value }
                      : item
                  )
                )
              }
              placeholder="e.g. SCDL 4.5 Master Google Sheet"
              className={`w-full xp-inset px-2 py-1 text-xs ${
                hasCreditsLabel ? "!border-[#7cd438]/60" : ""
              }`}
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              Credits URL (optional override)
              {hasCreditsUrl && (
                <Check className="w-3 h-3 text-[#7cd438] inline ml-1" />
              )}
            </label>
            <input
              type="url"
              value={s.stats_credits_url ?? ""}
              onChange={(e) =>
                setSeasons((prev) =>
                  prev.map((item) =>
                    item.id === s.id
                      ? { ...item, stats_credits_url: e.target.value }
                      : item
                  )
                )
              }
              placeholder="https://docs.google.com/..."
              className={`w-full xp-inset px-2 py-1 text-xs ${
                hasCreditsUrl ? "!border-[#7cd438]/60" : ""
              }`}
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              Credits Attribution
              {hasCreditsAttr && (
                <Check className="w-3 h-3 text-[#7cd438] inline ml-1" />
              )}
            </label>
            <input
              type="text"
              value={s.stats_credits_attribution ?? ""}
              onChange={(e) =>
                setSeasons((prev) =>
                  prev.map((item) =>
                    item.id === s.id
                      ? { ...item, stats_credits_attribution: e.target.value }
                      : item
                  )
                )
              }
              placeholder="e.g. the SCDL Admin Team"
              className={`w-full xp-inset px-2 py-1 text-xs ${
                hasCreditsAttr ? "!border-[#7cd438]/60" : ""
              }`}
            />
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
