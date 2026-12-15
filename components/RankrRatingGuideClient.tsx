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

interface FlexPathSpec {
  name: string;
  stats: string;
}

interface RoleBreakdown {
  role: LeagueRole;
  title: string;
  weights: WeightRow[];
  flexPaths?: FlexPathSpec[];
  flexFooterNote?: string;
  noFlexNote?: string;
}

const ROLE_BREAKDOWNS: RoleBreakdown[] = [
  {
    role: "top",
    title: "Top",
    weights: [
      { label: "KDA", pct: 28, note: "Dampened so 0-death games don't skew peers" },
      { label: "Playstyle Flex", pct: 23, note: "Split, Carry, or Frontline" },
      { label: "Post-15 Gold Diff/min", pct: 18, note: "Team-adjusted mid/late scaling & side-laning" },
      { label: "Kill Participation (KP%)", pct: 16 },
      { label: "Gold Diff @15", pct: 15, note: "Lighter on Top due to R5 counter-picks & weakside" },
    ],
    flexPaths: [
      { name: "Split Push", stats: "Turret Dmg/min, CS/min" },
      { name: "Carry / Skirmish", stats: "Damage/Gold, Solo Kills/game" },
      { name: "Frontline / Tank", stats: "Log Damage Mitigated per Death" },
    ],
  },
  {
    role: "jungle",
    title: "Jungle",
    weights: [
      { label: "KDA", pct: 21 },
      { label: "Kill Participation (KP%)", pct: 17 },
      { label: "Playstyle Flex", pct: 17, note: "Carry/Farm, Tank/Frontline, or Playmaker" },
      { label: "Objective Damage/min", pct: 15, note: "Dragons, Heralds, Grubs & Barons" },
      { label: "Post-15 Gold Diff/min", pct: 11, note: "Team-adjusted" },
      { label: "Vision/min", pct: 11 },
      { label: "Gold Diff @15", pct: 8 },
    ],
    flexPaths: [
      { name: "Carry / Farm", stats: "CS/min, Damage/min" },
      { name: "Tank / Frontline", stats: "Log Damage Mitigated per Death, CC Score/min" },
      { name: "Playmaker", stats: "Assists/min" },
    ],
  },
  {
    role: "mid",
    title: "Mid",
    weights: [
      { label: "KDA", pct: 27 },
      { label: "Playstyle Flex", pct: 23, note: "Control/Scaling, Assassin/Skirmish, or Roam/Utility" },
      { label: "Kill Participation (KP%)", pct: 18 },
      { label: "Gold Diff @15", pct: 16 },
      { label: "Post-15 Gold Diff/min", pct: 16, note: "Team-adjusted" },
    ],
    flexPaths: [
      { name: "Control / Scaling", stats: "Damage/Gold, CS/min" },
      { name: "Assassin / Skirmish", stats: "Solo Kills/game, Kills/min" },
      { name: "Roam / Utility", stats: "Assists/min, CC Score/min" },
    ],
  },
  {
    role: "bot",
    title: "Bot (ADC)",
    weights: [
      { label: "KDA", pct: 23 },
      { label: "Damage (DPM + Damage/Gold)", pct: 23, note: "50/50 split between raw output and gold efficiency" },
      { label: "Kill Participation (KP%)", pct: 16 },
      { label: "Gold Diff @15", pct: 13 },
      { label: "Post-15 Gold Diff/min", pct: 13, note: "Team-adjusted" },
      { label: "CS/min", pct: 12 },
    ],
    noFlexNote:
      "Why no Playstyle Flex? Unlike Top, Jungle, Mid, or Support, Bot (ADC) has a narrower core job — farm efficiently, stay alive, and convert gold into consistent champion damage. Lane-bully vs. hyper-scaler styles are already balanced directly in the core weights via GD@15 vs. Post-15 GD/min and the 50/50 split of raw DPM and Damage/Gold.",
  },
  {
    role: "support",
    title: "Support",
    weights: [
      { label: "KDA", pct: 23 },
      { label: "Kill Participation (KP%)", pct: 23 },
      { label: "Vision/min", pct: 20 },
      { label: "Playstyle Flex", pct: 16, note: "Tank, Playmaker, Peel, or Damage" },
      { label: "Assists/min", pct: 14 },
      { label: "First Blood %", pct: 4, note: "Light tiebreaker only" },
    ],
    flexPaths: [
      { name: "Tank / Frontline", stats: "Log Damage Mitigated per Death" },
      { name: "Playmaker / CC", stats: "CC Score/min" },
      { name: "Peel / Enchanter", stats: "Low Deaths/min" },
      { name: "Damage / Pick", stats: "Damage/Gold, Kills/min" },
    ],
    flexFooterNote:
      "Evaluated per game: 50% champion class archetype weights + 50% observed top-3 path blend (60% / 25% / 15%, dropping the 4th), then averaged across games so flexing between engage, enchanter, and mage supports is credited fairly every game.",
  },
];

const RAW_WEIGHT_ROWS = [
  {
    role: "Top",
    total: "5.45",
    core: "logKDA (1.50), Post15GD/m (1.00), KP% (0.90), GD@15 (0.80)",
    flex: "1.25 (3-way)",
  },
  {
    role: "Jungle",
    total: "7.15",
    core: "logKDA (1.50), KP% (1.25), ObjDPM (1.10), Post15GD/m (0.75), Vis/m (0.75), GD@15 (0.60)",
    flex: "1.20 (3-way)",
  },
  {
    role: "Mid",
    total: "5.45",
    core: "logKDA (1.50), KP% (1.00), GD@15 (0.85), Post15GD/m (0.85)",
    flex: "1.25 (3-way)",
  },
  {
    role: "Bot (ADC)",
    total: "6.45",
    core: "logKDA (1.50), KP% (1.00), DPM (0.75), DMG/G (0.75), GD@15 (0.85), Post15GD/m (0.85), CS/m (0.75)",
    flex: "— (Unified)",
  },
  {
    role: "Support",
    total: "6.40",
    core: "logKDA (1.50), KP% (1.50), Vis/m (1.25), Ast/m (0.90), FB% (0.25)",
    flex: "1.00 (4-way, top 3)",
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
                  teamfighting after 15 minutes (team-adjusted{" "}
                  <strong>Post-15 GD/min</strong> so passive global tower and
                  Baron gold alone doesn&apos;t inflate passengers).
                </p>
              </div>
              <div className="xp-inset p-2.5 space-y-0.5">
                <div className="text-[11px] font-bold uppercase text-[#f0c020]">
                  Playstyle Fairness
                </div>
                <p className="text-xs text-[#c7c5b8]">
                  Top, Jungle, Mid, and Support use multi-path flex scoring so
                  tanks, split-pushers, assassins, roamers, enchanters, and
                  playmakers are judged fairly on their actual job.
                </p>
              </div>
              <div className="xp-inset p-2.5 space-y-0.5">
                <div className="text-[11px] font-bold uppercase text-[#f0c020]">
                  Smart Guardrails
                </div>
                <p className="text-xs text-[#c7c5b8]">
                  High ratings on low game counts are gently smoothed toward 50
                  relative to the bucket&apos;s average starter games (capped at
                  3 games for Playoffs &amp; Weekly brackets), Playoffs &amp;
                  Weekly awards anchor to the full season, and each role&apos;s
                  natural stat spread is softly calibrated.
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
                <strong className="text-[#f0ede0]">Playstyle Flex</strong>, each
                individual game is evaluated as a{" "}
                <strong className="text-[#f0ede0]">50/50 hybrid</strong> of your
                champion&apos;s role-archetype path weights (Data Dragon class
                tags) and your observed best-executed path (
                <strong className="text-[#f0ede0]">60% / 25% / 15%</strong>),
                then averaged across your games — so flexing across archetypes
                game to game pays off without single-game cherry-picking noise.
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

                    {rb.flexPaths && rb.flexPaths.length > 0 && (
                      <div className="xp-inset px-2.5 py-1.5 text-[11px] text-[#c7c5b8] space-y-0.5">
                        {rb.flexPaths.map((fp) => (
                          <div key={fp.name}>
                            <strong className="text-[#f0ede0]">
                              {fp.name}:
                            </strong>{" "}
                            {fp.stats}
                          </div>
                        ))}
                        {rb.flexFooterNote && (
                          <div className="pt-1 text-[10.5px] text-[#a6a89e]">
                            {rb.flexFooterNote}
                          </div>
                        )}
                      </div>
                    )}

                    {rb.noFlexNote && (
                      <div className="xp-inset px-2.5 py-1.5 text-[11px] text-[#c7c5b8]">
                        {rb.noFlexNote}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Detailed Math / Mini Whitepaper */}
          <section className="space-y-3 pt-2 border-t border-white/10">
            <div className="space-y-1">
              <h2 className="font-bold text-[#f0c020] text-sm uppercase tracking-wide">
                Algorithm Specification — Detailed Math
              </h2>
              <p className="text-xs text-[#a6a89e]">
                Full mathematical reference for{" "}
                <strong className="text-[#f0ede0]">
                  Rankr Rating {RANKR_RATING_VERSION}
                </strong>
                . Every player in a given role is scored through the exact same
                7-stage pipeline below.
              </p>
            </div>

            <div className="xp-panel p-3.5 space-y-4 border border-white/10 text-xs text-[#c7c5b8]">
              {/* 1. Per-Game Metric Definitions */}
              <div className="space-y-1.5">
                <h3 className="font-bold text-[#f0ede0] uppercase text-[11px] tracking-wide">
                  1. Per-Game &amp; Aggregated Metric Definitions
                </h3>
                <p>
                  Raw game stats are aggregated across a player&apos;s stage
                  bucket (Regular Season, Playoffs, or Weekly). Key derived
                  metrics:
                </p>
                <div className="xp-inset p-2.5 font-mono text-[11px] text-[#e3e0d3] space-y-1 overflow-x-auto">
                  <div>logKDA = ln(1 + max(0, KDA))</div>
                  <div>DMG/G = DPM / GPM</div>
                  <div>
                    logMit/D = ln(1 + DamageMitigated / (Deaths + 1.5)) &nbsp;
                    <span className="text-[#a6a89e]">(per-game tank mitigation)</span>
                  </div>
                  <div>
                    RawPost15 = (GoldDiff − GD@15) / (Minutes − 15) &nbsp;
                    <span className="text-[#a6a89e]">(for games &gt; 16 min)</span>
                  </div>
                  <div>
                    TeamAdjPost15 = RawPost15 − 0.5 × mean(other 4 teammates&apos; RawPost15)
                  </div>
                </div>
                <p className="text-[11px] text-[#a6a89e]">
                  Subtracting 50% (<code className="text-[#f0ede0]">α = 0.5</code>)
                  of teammates&apos; post-15 gold swing strips out passive
                  global tower and Baron gold without penalizing selfless
                  weakside players whose plays create leads for their team.
                </p>
              </div>

              {/* 2. Sample-Weighted Role Baselines */}
              <div className="space-y-1.5">
                <h3 className="font-bold text-[#f0ede0] uppercase text-[11px] tracking-wide">
                  2. Sample-Weighted Role Baselines
                </h3>
                <p>
                  Within each role, every player&apos;s contribution to the
                  role&apos;s baseline mean (μ) and standard deviation (σ) is
                  weighted by sample size so 1-game subs never skew starters:
                </p>
                <div className="xp-inset p-2.5 font-mono text-[11px] text-[#e3e0d3] space-y-1 overflow-x-auto">
                  <div>w_i = min(games_i, 3) / 3</div>
                  <div>μ = (Σ w_i · x_i) / (Σ w_i)</div>
                  <div>σ = sqrt( (Σ w_i · (x_i − μ)²) / (Σ w_i) )</div>
                </div>
              </div>

              {/* 3. Anchor Blending & Clamped Z-Scores */}
              <div className="space-y-1.5">
                <h3 className="font-bold text-[#f0ede0] uppercase text-[11px] tracking-wide">
                  3. Anchor Blending &amp; Clamped Z-Scores
                </h3>
                <p>
                  Local role baselines (μ_loc, σ_loc) are blended with a broader
                  anchor pool (μ_anc, σ_anc):{" "}
                  <strong className="text-[#f0ede0]">Regular Season</strong>{" "}
                  uses 25% mean / 35% variance anchored to all-division Regular
                  Season;{" "}
                  <strong className="text-[#f0ede0]">
                    Playoffs &amp; Weekly
                  </strong>{" "}
                  use 60% mean / 60% variance anchored to that division&apos;s
                  Regular Season.
                </p>
                <div className="xp-inset p-2.5 font-mono text-[11px] text-[#e3e0d3] space-y-1 overflow-x-auto">
                  <div>μ_eff = (1 − w_m) · μ_loc + w_m · μ_anc</div>
                  <div>σ_eff = sqrt( (1 − w_s) · σ_loc² + w_s · σ_anc² )</div>
                  <div>z(x) = clamp(−2.5, 2.5, (x − μ_eff) / σ_eff)</div>
                </div>
                <p className="text-[11px] text-[#a6a89e]">
                  Any metric that is missing for a player or has zero variance
                  in the pool is omitted cleanly and its weight is redistributed
                  across the player&apos;s available metrics.
                </p>
              </div>

              {/* 4. Per-Game Hybrid Playstyle Flex */}
              <div className="space-y-1.5">
                <h3 className="font-bold text-[#f0ede0] uppercase text-[11px] tracking-wide">
                  4. Per-Game Hybrid Playstyle Flex
                </h3>
                <p>
                  Instead of aggregating flex stats across the entire split,
                  each individual game is scored against the role&apos;s
                  game-level distribution. Within each game, path scores are
                  blended 50/50 between the champion&apos;s role-scoped
                  archetype weights (from Data Dragon class tags) and the
                  game&apos;s observed top-ranked paths (60% / 25% / 15%), then
                  averaged across the player&apos;s games and centered against
                  the reference pool with an SD floor of 0.50:
                </p>
                <div className="xp-inset p-2.5 font-mono text-[11px] text-[#e3e0d3] space-y-1 overflow-x-auto">
                  <div>
                    statFlex(g) = 0.60·p_1(g) + 0.25·p_2(g) + 0.15·p_3(g) &nbsp;
                    <span className="text-[#a6a89e]">(3+ paths; 65/35 if 2)</span>
                  </div>
                  <div>
                    archFlex(g) = Σ w_archetype(role, champ, k) · p_k(g)
                  </div>
                  <div>
                    gameFlex(g) = 0.50 · archFlex(g) + 0.50 · statFlex(g)
                  </div>
                  <div>
                    rawFlex = mean_g( gameFlex(g) )
                  </div>
                  <div>
                    z_flex = clamp(−2.5, 2.5, (rawFlex − μ_flex) / max(0.50, σ_flex))
                  </div>
                </div>
              </div>

              {/* 5. Weighted Composite & Raw Weights */}
              <div className="space-y-1.5">
                <h3 className="font-bold text-[#f0ede0] uppercase text-[11px] tracking-wide">
                  5. Weighted Composite &amp; Raw Role Weights
                </h3>
                <div className="xp-inset p-2.5 font-mono text-[11px] text-[#e3e0d3] overflow-x-auto">
                  avgZ = (Σ weight_k · z_k) / (Σ weight_k)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px] border-collapse">
                    <thead>
                      <tr className="border-b border-white/10 text-left text-[#f0c020]">
                        <th className="py-1 pr-2">Role</th>
                        <th className="py-1 pr-2">Total</th>
                        <th className="py-1 pr-2">Core Weights</th>
                        <th className="py-1">Flex</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {RAW_WEIGHT_ROWS.map((row) => (
                        <tr key={row.role}>
                          <td className="py-1.5 pr-2 font-semibold text-[#f0ede0] whitespace-nowrap">
                            {row.role}
                          </td>
                          <td className="py-1.5 pr-2 font-mono text-[#7cd438] whitespace-nowrap">
                            {row.total}
                          </td>
                          <td className="py-1.5 pr-2 text-[#c7c5b8]">
                            {row.core}
                          </td>
                          <td className="py-1.5 text-[#c7c5b8] whitespace-nowrap">
                            {row.flex}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 6. Square-Root Damped Composite-SD Calibration */}
              <div className="space-y-1.5">
                <h3 className="font-bold text-[#f0ede0] uppercase text-[11px] tracking-wide">
                  6. Square-Root Damped Role Spread Calibration
                </h3>
                <p>
                  Because stats in some roles move tightly together (e.g., Bot
                  stats average r ≈ 0.51 while Support stats average r ≈ 0.05),
                  raw <code className="text-[#f0ede0]">avgZ</code> naturally has
                  a wider spread on Bot than Support. We measure each
                  role&apos;s structural composite SD (σ_comp) on the reference
                  pool using unit-variance metrics with Bayesian shrinkage
                  toward 0.66 (prior weight 4), then apply half-strength
                  square-root damping:
                </p>
                <div className="xp-inset p-2.5 font-mono text-[11px] text-[#e3e0d3] space-y-1 overflow-x-auto">
                  <div>
                    σ_comp = max(0.45, sqrt( (W · Var_ref(avgZ) + 4 · 0.66²) / (W + 4) ))
                  </div>
                  <div>effDiv = 0.66 × sqrt(σ_comp / 0.66)</div>
                  <div>scaledZ = avgZ / effDiv</div>
                </div>
              </div>

              {/* 7. Final Rating & Sample Confidence */}
              <div className="space-y-1.5">
                <h3 className="font-bold text-[#f0ede0] uppercase text-[11px] tracking-wide">
                  7. Final Rating &amp; Sample Confidence
                </h3>
                <p>
                  Above-average ratings (
                  <code className="text-[#f0ede0]">scaledZ &gt; 0</code>) on low
                  game counts are gently smoothed toward 50 relative to the
                  bucket&apos;s mean rostered games (
                  <code className="text-[#f0ede0]">
                    g_ref = max(3, 0.75 × meanRosterGames)
                  </code>
                  , capped at 3 games for Playoffs &amp; Weekly elimination
                  buckets so early-round exits aren&apos;t unfairly punished).
                  Below-average ratings retain the 3-game square-root curve:
                </p>
                <div className="xp-inset p-2.5 font-mono text-[11px] text-[#e3e0d3] space-y-1 overflow-x-auto">
                  <div>
                    g_ref = isEliminationOrShort ? 3 : max(3, 0.75 × meanRosterGames)
                  </div>
                  <div>
                    conf = scaledZ &gt; 0 ? min(1, (games / g_ref)^0.35) : min(1, sqrt(games / 3))
                  </div>
                  <div>
                    Rating = round_1dp( clamp(10, 99, 50 + 12.5 × scaledZ × conf) )
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      ) : (
        /* Changelog Tab */
        <div className="space-y-4">
          {/* v2.3 */}
          <div className="xp-panel p-3.5 space-y-3 border border-[#c89b3c]/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-sm uppercase text-[#f0c020]">
                Rankr Rating v2.3
              </h2>
              <span className="px-2 py-0.5 rounded bg-[#173b24] border border-[#3a804d] text-[10px] font-bold uppercase text-[#7cd438]">
                Current · Dec 2026
              </span>
            </div>

            <div className="space-y-2 text-xs text-[#e3e0d3]">
              <p>
                <strong className="text-[#f0c020]">
                  Bucket-Relative Low-Game Smoothing:
                </strong>{" "}
                Above-average ratings now scale smoothly toward 50 when a
                player&apos;s game count falls below 75% of the bucket&apos;s
                average rostered games (
                <code className="text-[#f0ede0]">
                  (games / g_ref)^0.35
                </code>
                ), preventing short 2–4 game hot streaks in long regular seasons
                from topping the leaderboard over full-split starters without
                over-penalizing players who miss a week or two.
              </p>
              <p>
                <strong className="text-[#f0c020]">
                  Elimination-Fair Playoffs &amp; Weekly Cap:
                </strong>{" "}
                Playoffs, Weekly spotlights, and bracket-only buckets cap{" "}
                <code className="text-[#f0ede0]">g_ref</code> at 3 games so
                standout players on teams knocked out in earlier playoff rounds
                aren&apos;t harshly penalized for playing fewer series than
                finalists.
              </p>
            </div>
          </div>

          {/* v2.2 */}
          <div className="xp-panel p-3.5 space-y-3 border border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-sm uppercase text-[#c7c5b8]">
                Rankr Rating v2.2
              </h2>
              <span className="px-2 py-0.5 rounded bg-white/5 border border-white/15 text-[10px] font-bold uppercase text-[#a6a89e]">
                Dec 2026
              </span>
            </div>

            <div className="space-y-2 text-xs text-[#e3e0d3]">
              <p>
                <strong className="text-[#f0c020]">
                  Per-Game Hybrid Playstyle Flex:
                </strong>{" "}
                Flex paths are now evaluated per individual game rather than
                aggregated across the whole split — blending 50% role-scoped
                champion archetype weights (from Data Dragon class tags) with
                50% observed game execution (60% / 25% / 15%), then averaging
                across games. Versatile players who switch between tanks,
                carries, enchanters, or split-pushers (especially in Fearless
                Draft) are no longer diluted by off-archetype games, boosting
                flex-term split-half reliability by +77%.
              </p>
              <p>
                <strong className="text-[#f0c020]">
                  Skew-Resistant Tank Mitigation:
                </strong>{" "}
                Per-game tank mitigation now uses{" "}
                <code className="text-[#f0ede0]">
                  ln(1 + Mitigated / (Deaths + 1.5))
                </code>{" "}
                so rare 0–1 death tank games no longer distort the role&apos;s
                baseline standard deviation.
              </p>
              <p>
                <strong className="text-[#f0c020]">
                  Cleaner Jungle Playmaker Path:
                </strong>{" "}
                Removed binary single-game First Blood coinflips from
                Jungle&apos;s per-game Playmaker flex path, scoring it cleanly
                on Assists/min.
              </p>
            </div>
          </div>

          {/* v2.1 */}
          <div className="xp-panel p-3.5 space-y-3 border border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-sm uppercase text-[#c7c5b8]">
                Rankr Rating v2.1
              </h2>
              <span className="px-2 py-0.5 rounded bg-white/5 border border-white/15 text-[10px] font-bold uppercase text-[#a6a89e]">
                Dec 2026
              </span>
            </div>

            <div className="space-y-2 text-xs text-[#e3e0d3]">
              <p>
                <strong className="text-[#f0c020]">
                  Cleaner 3- &amp; 4-Way Playstyle Paths:
                </strong>{" "}
                Split overlapping v2 flex paths into distinct, accurate
                archetypes — Top (Split / Carry / Frontline), Jungle (Carry /
                Tank / Playmaker), Mid (Control / Assassin / Roam), and Support
                (Tank / Playmaker / Peel / Damage) — adding CC Score/min and
                Kills/min where appropriate. Paths now blend 60% / 25% / 15%
                with tighter flex weights (16–23%) so single-stat spikes
                can&apos;t overpower core fundamentals.
              </p>
              <p>
                <strong className="text-[#f0c020]">
                  Team-Adjusted Post-15 Gold:
                </strong>{" "}
                Post-15 Gold Diff/min now subtracts 50% of your teammates&apos;
                average post-15 gold swing, stripping out passive global tower
                and Baron gold so winning-team passengers aren&apos;t inflated
                and standout players on losing teams get proper late-game
                credit.
              </p>
              <p>
                <strong className="text-[#f0c020]">
                  Role Spread Calibration:
                </strong>{" "}
                Added square-root damped composite-SD calibration against each
                role&apos;s baseline so roles whose stats move in lockstep (like
                Bot) don&apos;t get an artificial ceiling advantage over roles
                with more independent stats (like Support, Mid, and Jungle).
              </p>
            </div>
          </div>

          {/* v2 */}
          <div className="xp-panel p-3.5 space-y-3 border border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-sm uppercase text-[#c7c5b8]">
                Rankr Rating v2
              </h2>
              <span className="px-2 py-0.5 rounded bg-white/5 border border-white/15 text-[10px] font-bold uppercase text-[#a6a89e]">
                Dec 2026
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
            </div>
          </div>

          {/* v1 */}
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
