"use client";

import React from "react";
import { Check, Database, Sliders } from "lucide-react";
import type {
  Season,
  SeasonRosterType,
  SeasonStructure,
} from "@/types/database";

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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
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
              Season Structure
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
              <option value="regular_playoffs">
                Regular Season + Playoffs
              </option>
              <option value="regular_only">Regular Season Only</option>
              <option value="bracket_only">Bracket / Playoffs Only</option>
            </select>
          </div>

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
              <option value={1}>Best of 1</option>
              <option value={3}>Best of 3</option>
              <option value={5}>Best of 5</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              Series / Round Term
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
              placeholder="e.g., Round, Week, Match"
              className={`w-full xp-inset px-2 py-1 text-xs ${
                hasRoundLabel ? "!border-[#7cd438]/60" : ""
              }`}
            />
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
            <p className="text-[11px] text-[#a6a89e]">
              Controls where Stats Dashboard sources its data, how to parse
              Regular Season vs. Playoffs, and how data sources are credited.
            </p>
          </div>
        </div>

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
              <option value="none">None (Solo/Duo only)</option>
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
            <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              Google Sheet ID
              {isGoogleSheet && hasSheetId && (
                <Check className="w-3 h-3 text-[#7cd438] inline ml-1" />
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
            <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              Sheet Tab GIDs (comma-separated)
              {isGoogleSheet && hasSheetGids && (
                <Check className="w-3 h-3 text-[#7cd438] inline ml-1" />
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
            <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              Playoff Tab GIDs (Optional)
              {isGoogleSheet && hasPlayoffGids && (
                <Check className="w-3 h-3 text-[#7cd438] inline ml-1" />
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
            <label className="block text-[10px] font-bold text-[#c7c5b8] mb-0.5">
              Schedule / Draft Links Tab GID
              {isGoogleSheet && hasScheduleGid && (
                <Check className="w-3 h-3 text-[#7cd438] inline ml-1" />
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
      </div>
    </div>
  );
}
