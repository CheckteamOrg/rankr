"use client";

import React, { useState } from "react";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import { RANKR_RATING_VERSION } from "@/utils/riotStatsAggregation";

type GuideTab = "overview" | "changelog";

interface WeightRow {
  label: string;
  pct: number;
  note?: string;
}

interface RoleBreakdown {
  role: LeagueRole;
  title: string;
  weights: WeightRow[];
  flexNote?: {
    pathAName: string;
    pathAStats: string;
    pathBName: string;
    pathBStats: string;
  };
}

const ROLE_BREAKDOWNS: RoleBreakdown[] = [
  {
    role: "top",
    title: "Top",
    weights: [
      { label: "Playstyle Flex", pct: 32, note: "Carry/Split or Frontline/Weakside" },
      { label: "KDA", pct: 24, note: "Dampened so 0-death games don't skew peers" },
      { label: "Kill Participation (KP%)", pct: 16 },
      { label: "Post-15 Gold Diff/min", pct: 16, note: "Mid/late scaling, side-laning & teamfights" },
      { label: "Gold Diff @15", pct: 12, note: "Lighter on Top due to R5 counter-picks & weakside" },
    ],
    flexNote: {
      pathAName: "Carry / Split",
      pathAStats: "Damage/Gold, Turret Dmg/min, CS/min, Solo Kills/game",
      pathBName: "Frontline / Weakside",
      pathBStats: "Damage Mitigated per Death, Vision/min",
    },
  },
  {
    role: "jungle",
    title: "Jungle",
    weights: [
      { label: "KDA", pct: 20 },
      { label: "Playstyle Flex", pct: 20, note: "Carry/Farm or Engage/Facilitator" },
      { label: "Kill Participation (KP%)", pct: 17 },
      { label: "Objective Damage/min", pct: 15, note: "Dragons, Heralds, Grubs & Barons" },
      { label: "Post-15 Gold Diff/min", pct: 10 },
      { label: "Vision/min", pct: 10 },
      { label: "Gold Diff @15", pct: 8 },
    ],
    flexNote: {
      pathAName: "Carry / Farm",
      pathAStats: "CS/min, Damage/min",
      pathBName: "Engage / Facilitator",
      pathBStats: "Assists/min, Damage Mitigated per Death, First Blood %",
    },
  },
  {
    role: "mid",
    title: "Mid",
    weights: [
      { label: "Playstyle Flex", pct: 32, note: "Scaling Carry or Roam/Playmaker" },
      { label: "KDA", pct: 24 },
      { label: "Kill Participation (KP%)", pct: 16 },
      { label: "Gold Diff @15", pct: 14 },
      { label: "Post-15 Gold Diff/min", pct: 14 },
    ],
    flexNote: {
      pathAName: "Scaling Carry",
      pathAStats: "Damage/Gold, CS/min",
      pathBName: "Roam / Playmaker",
      pathBStats: "Assists/min, Solo Kills/game, Vision/min",
    },
  },
  {
    role: "bot",
    title: "Bot (ADC)",
    weights: [
      { label: "KDA", pct: 23 },
      { label: "Damage (DPM + Damage/Gold)", pct: 23, note: "50/50 split between raw output and gold efficiency" },
      { label: "Kill Participation (KP%)", pct: 16 },
      { label: "Gold Diff @15", pct: 13 },
      { label: "Post-15 Gold Diff/min", pct: 13 },
      { label: "CS/min", pct: 12 },
    ],
  },
  {
    role: "support",
    title: "Support",
    weights: [
      { label: "KDA", pct: 23 },
      { label: "Kill Participation (KP%)", pct: 23 },
      { label: "Vision/min", pct: 20 },
      { label: "Playstyle Flex", pct: 16, note: "Peel/Enchanter or Engage/Poke" },
      { label: "Assists/min", pct: 14 },
      { label: "First Blood %", pct: 4, note: "Light tiebreaker only" },
    ],
    flexNote: {
      pathAName: "Peel / Enchanter",
      pathAStats: "Low Deaths/min",
      pathBName: "Engage / Poke",
      pathBStats: "Damage Mitigated per Death, Damage/Gold",
    },
  },
];

export function RankrRatingGuideClient() {
  const [tab, setTab] = useState<GuideTab>("overview");

  return (
    <div className="space-y-4 text-xs sm:text-sm text-[#e3e0d3] leading-relaxed max-w-3xl">
      {/* Header bar + tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab("overview")}
            className={`xp-btn text-xs ${tab === "overview" ? "xp-btn-primary" : ""}`}
          >
            Overview &amp; Weights
          </button>
          <button
            type="button"
            onClick={() => setTab("changelog")}
            className={`xp-btn text-xs ${tab === "changelog" ? "xp-btn-primary" : ""}`}
          >
            Changelog
          </button>
        </div>
        <span className="text-[11px] text-[#a6a89e]">
          Current version:{" "}
          <strong className="text-[#f0c020]">{RANKR_RATING_VERSION}</strong>
        </span>
      </div>

      {tab === "overview" ? (
        <div className="space-y-5">
          {/* Executive Summary */}
          <section className="space-y-2">
            <h2 className="font-bold text-[#f0c020] text-sm uppercase tracking-wide">
              How Rankr Rating Works
            </h2>
            <p className="text-[#e3e0d3]">
              Rankr Rating is a <strong>0–100</strong> score (bounded 10–99)
              that measures how well a player performs compared to other players
              in the <strong>same role</strong>.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <div className="xp-inset p-2.5 space-y-0.5">
                <div className="text-[11px] font-bold uppercase text-[#f0c020]">
                  50 = Role Average
                </div>
                <p className="text-xs text-[#c7c5b8]">
                  Strong splits usually land in the <strong>60–75+</strong>{" "}
                  range; tough splits sit around <strong>30–40</strong>.
                </p>
              </div>
              <div className="xp-inset p-2.5 space-y-0.5">
                <div className="text-[11px] font-bold uppercase text-[#f0c020]">
                  Early Lane + Late Game
                </div>
                <p className="text-xs text-[#c7c5b8]">
                  Players earn separate credit for winning lane (
                  <strong>GD@15</strong>) and for scaling, side-laning, and
                  teamfighting after 15 minutes (<strong>Post-15 GD/min</strong>
                  ).
                </p>
              </div>
              <div className="xp-inset p-2.5 space-y-0.5">
                <div className="text-[11px] font-bold uppercase text-[#f0c020]">
                  Playstyle Fairness
                </div>
                <p className="text-xs text-[#c7c5b8]">
                  Top, Jungle, Mid, and Support have flexible scoring paths so
                  tanks, bruisers, roamers, enchanters, and carries are judged
                  fairly on their actual job.
                </p>
              </div>
              <div className="xp-inset p-2.5 space-y-0.5">
                <div className="text-[11px] font-bold uppercase text-[#f0c020]">
                  Smart Guardrails
                </div>
                <p className="text-xs text-[#c7c5b8]">
                  Players under 3 games are smoothed toward 50, Playoffs &amp;
                  Weekly awards anchor to the full season, and archived seasons
                  stay frozen permanently.
                </p>
              </div>
            </div>
          </section>

          {/* Role Weights */}
          <section className="space-y-3">
            <div className="space-y-1">
              <h2 className="font-bold text-[#f0c020] text-sm uppercase tracking-wide">
                Role Weights ({RANKR_RATING_VERSION})
              </h2>
              <p className="text-xs text-[#a6a89e]">
                Every stat is scored relative to peers in the same role. For{" "}
                <strong className="text-[#f0ede0]">Playstyle Flex</strong>, your
                stronger path counts for 70% and your secondary path counts for
                30% — so excelling at your style pays off, and players who do
                both get rewarded even more.
              </p>
            </div>

            <div className="space-y-3">
              {ROLE_BREAKDOWNS.map((rb) => {
                const meta = getRoleMeta(rb.role);
                return (
                  <div
                    key={rb.role}
                    className="xp-panel p-3 space-y-2.5 border border-white/10"
                  >
                    <div className="flex items-center gap-2">
                      <img
                        src={meta.icon}
                        alt={rb.title}
                        className="w-4 h-4 object-contain shrink-0"
                      />
                      <h3 className="font-bold text-xs sm:text-sm uppercase text-[#f0c020]">
                        {rb.title}
                      </h3>
                    </div>

                    <div className="space-y-1.5">
                      {rb.weights.map((w) => (
                        <div key={w.label} className="space-y-0.5">
                          <div className="flex items-baseline justify-between gap-2 text-xs">
                            <span className="font-semibold text-[#f0ede0]">
                              {w.label}
                              {w.note && (
                                <span className="font-normal text-[11px] text-[#a6a89e] ml-1.5">
                                  — {w.note}
                                </span>
                              )}
                            </span>
                            <span className="tabular-nums font-bold text-[#7cd438] shrink-0">
                              {w.pct}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded bg-black/40 overflow-hidden">
                            <div
                              className="h-full rounded bg-[#c89b3c]"
                              style={{ width: `${Math.min(100, w.pct * 2.6)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    {rb.flexNote && (
                      <div className="xp-inset px-2.5 py-1.5 text-[11px] text-[#c7c5b8] space-y-0.5">
                        <div>
                          <strong className="text-[#f0ede0]">
                            {rb.flexNote.pathAName}:
                          </strong>{" "}
                          {rb.flexNote.pathAStats}
                        </div>
                        <div>
                          <strong className="text-[#f0ede0]">
                            {rb.flexNote.pathBName}:
                          </strong>{" "}
                          {rb.flexNote.pathBStats}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        /* Changelog Tab */
        <div className="space-y-4">
          <div className="xp-panel p-3.5 space-y-3 border border-[#c89b3c]/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-sm uppercase text-[#f0c020]">
                Rankr Rating v2
              </h2>
              <span className="px-2 py-0.5 rounded bg-[#173b24] border border-[#3a804d] text-[10px] font-bold uppercase text-[#7cd438]">
                Current · Dec 2026
              </span>
            </div>

            <div className="space-y-2 text-xs text-[#e3e0d3]">
              <p>
                <strong className="text-[#f0c020]">Early vs. Late:</strong>{" "}
                Players now earn credit both for winning lane (e.g. GD@15) and
                for scaling, side-laning, and teamfighting after 15 minutes
                (Post-15 GD/min).
              </p>
              <p>
                <strong className="text-[#f0c020]">Playstyle Fairness:</strong>{" "}
                Top, Jungle, Mid, and Support now have flexible scoring paths to
                more fairly value differences in playstyle and role — like tank
                vs. bruiser, engage vs. peel, carry vs. utility — without
                rewarding empty stats that don&apos;t contribute to winning the
                game.
              </p>
              <p>
                <strong className="text-[#f0c020]">
                  Less Noise, Smarter Baselines:
                </strong>{" "}
                Coinflip stats like First Blood Participation on
                Supports/Junglers are weighted less, overlapping stat
                double-counts were removed, 1-game subs no longer skew starters,
                and Playoff &amp; Weekly ratings now anchor to the full-season
                baseline so half of each role&apos;s players are never
                arbitrarily forced below 50.
              </p>
            </div>

            <div className="xp-inset p-2.5 space-y-1.5 text-xs text-[#c7c5b8]">
              <div className="text-[11px] font-bold uppercase text-[#f0ede0]">
                What Changed in Practice
              </div>
              <p>
                <strong className="text-[#f0ede0]">
                  Individual impact over team W–L:
                </strong>{" "}
                Standout players on losing teams still earn top ratings, while
                passengers on winning teams aren&apos;t boosted by team wins
                alone. Being on a dominant team will still naturally lift
                individual stats, and it&apos;s impossible to fully separate
                that, but the signal is much cleaner.
              </p>
              <p>
                <strong className="text-[#f0ede0]">Pool strength:</strong>{" "}
                Stronger, deeper role pools can now earn 3+ Top 10 spots instead
                of forcing an artificial 2-per-role split.
              </p>
              <p>
                <strong className="text-[#f0ede0]">
                  Frozen archived seasons:
                </strong>{" "}
                Archived seasons now lock their stats and Rankr Ratings at
                archival time so future rating updates never rewrite past
                seasons.
              </p>
            </div>
          </div>

          <div className="xp-panel p-3.5 space-y-2 border border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-sm uppercase text-[#c7c5b8]">
                Rankr Rating v1
              </h2>
              <span className="px-2 py-0.5 rounded bg-white/5 border border-white/15 text-[10px] font-bold uppercase text-[#a6a89e]">
                Legacy
              </span>
            </div>
            <p className="text-xs text-[#c7c5b8]">
              Initial release: equal-weighted (1/N) Z-scores across fixed
              per-role stat lists, unanchored Playoff and Weekly pools, and
              &lt;3-game sample smoothing scaled around 50.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
