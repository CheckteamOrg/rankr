# Rankr Rating V1 — Archive Snapshot

Archived on **2026-12-09** before upgrading to **Rankr Rating V2 (V3.2)** (phase-aware `GD@15` + `Post-15 GD/min`, playstyle flex paths, sample-weighted baselines, missing-metric omission, and light cross-division/season anchoring).

---

## Original V1 Algorithm (`utils/riotStatsAggregation.ts`, lines 411–511)

```ts
/**
 * Computes a role-normalized 0–100 composite rating ("Strand"-style Z-score)
 * where each player is compared strictly against peers in the same role.
 * This prevents Support/Vision score inflation and rewards role-appropriate impact.
 */
export function computeRoleNormalizedRatings(
  players: AggregatedPlayerStats[]
): AggregatedPlayerStats[] {
  type MetricExtractor = (p: AggregatedPlayerStats) => number;

  const ROLE_METRICS: Record<string, MetricExtractor[]> = {
    top: [
      (p) => p.kda,
      (p) => p.kpPct,
      (p) => p.dpm,
      (p) => p.csPerMin,
      (p) => p.avgGoldDiff ?? 0,
      (p) => (p.games > 0 ? p.soloKills / p.games : 0),
      (p) => p.turretDpm,
      (p) => p.mitigatedPerMin,
    ],
    mid: [
      (p) => p.kda,
      (p) => p.kpPct,
      (p) => p.dpm,
      (p) => p.csPerMin,
      (p) => p.gpm,
      (p) => p.damageSharePct,
      (p) => (p.games > 0 ? p.soloKills / p.games : 0),
    ],
    bot: [
      (p) => p.kda,
      (p) => p.kpPct,
      (p) => p.avgGoldDiff ?? 0,
      (p) => p.csPerMin,
      (p) => p.gpm,
      (p) => p.damageSharePct,
      (p) => (p.gpm > 0 ? p.dpm / p.gpm : 0),
    ],
    jungle: [
      (p) => p.kda,
      (p) => p.kpPct,
      (p) => p.csPerMin,
      (p) => p.visionPerMin,
      (p) => p.assistsPerGame,
      (p) => p.objectiveDpm,
      (p) => p.firstBloodPct ?? 0,
    ],
    support: [
      (p) => p.kda,
      (p) => p.kpPct,
      (p) => p.assistsPerGame,
      (p) => p.visionPerMin,
      (p) => p.firstBloodPct ?? 0,
    ],
  };

  const activeByRole = new Map<string, AggregatedPlayerStats[]>();
  for (const p of players) {
    if (p.games <= 0) continue;
    const roleKey = (p.role || "").trim().toLowerCase();
    const list = activeByRole.get(roleKey) ?? [];
    list.push(p);
    activeByRole.set(roleKey, list);
  }

  const ratingByKey = new Map<string, number>();

  for (const [roleKey, group] of activeByRole.entries()) {
    const metrics = ROLE_METRICS[roleKey] ?? ROLE_METRICS.mid;
    const stats = metrics.map((fn) => {
      const vals = group.map(fn);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const variance =
        vals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / vals.length;
      const stdDev = Math.sqrt(variance);
      return { fn, mean, stdDev };
    });

    for (const p of group) {
      let sumZ = 0;
      for (const { fn, mean, stdDev } of stats) {
        const z =
          stdDev > 0 ? Math.max(-2.5, Math.min(2.5, (fn(p) - mean) / stdDev)) : 0;
        sumZ += z;
      }
      const avgZ = sumZ / stats.length;
      const confidence = Math.min(1, Math.sqrt(p.games / 3));
      const rating =
        Math.round(
          Math.max(10, Math.min(99, 50 + 15 * avgZ * confidence)) * 10
        ) / 10;
      ratingByKey.set(p.playerKey, rating);
    }
  }

  return players.map((p) => ({
    ...p,
    leagueRating: p.games > 0 ? ratingByKey.get(p.playerKey) ?? 50 : 0,
  }));
}
```

---

## Original V1 Copyable Summary Blurb (`components/StatsDashboard.tsx`, lines 1531–1540)

```text
Rankr Rating (0–100) is a role-normalized composite score.
Each player is compared strictly against peers in the same role within the current division using Z-scores across role-specific stats:
• Top: KDA, KP%, Damage/min, CS/min, Gold Diff/game, Solo Kills/game, Turret Dmg/min, Mitigated/min
• Jungle: KDA, KP%, CS/min, Vision/min, Assists/game, Objective Dmg/min, First Blood %
• Mid: KDA, KP%, Damage/min, CS/min, Gold/min, Team Damage %, Solo Kills/game
• Bot (ADC): KDA, KP%, Gold Diff/game, CS/min, Gold/min, Team Damage %, Damage/Gold
• Support: KDA, KP%, Assists/game, Vision/min, First Blood %
Each metric Z-score is clamped to [-2.5, 2.5], averaged, smoothed for <3-game sample sizes, and scaled around 50 (50 + 15 × avgZ × confidence, bounded 10–99) so every role and playstyle is judged on equal footing.
```
