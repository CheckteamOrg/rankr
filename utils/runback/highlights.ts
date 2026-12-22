import type { CompactRiotMatch } from "@/utils/riotApi";
import type { AggregatedPlayerStats } from "@/utils/riotStatsAggregation";
import { formatChampionDisplayName } from "@/utils/formatters";
import { formatClock } from "@/utils/runback/helpers";
import type {
  RunbackBestGame,
  RunbackHighlightKind,
  RunbackRecordCalloutDetail,
  TeamRunbackSignatureGame,
} from "@/utils/runback/types";

export interface TeamWinCandidateInput {
  seriesKey: string;
  roundLabel: string;
  gameNumber?: number;
  seriesGameCount?: number;
  opponentTeam: string;
  opponentTeamLogoUrl?: string | null;
  champions?: string[];
  myKills: number;
  oppKills: number;
  durationSec: number;
  goldDiff15: number | null;
  isChampionTeam: boolean;
  isRunnerUpTeam: boolean;
  isFinals: boolean;
  isSemis: boolean;
  isClincherGame: boolean;
  isDivisionBloodiest: boolean;
  isDivisionFastest: boolean;
  isDivisionLongest: boolean;
  mySeed: number | null;
  oppSeed: number | null;
  oppIsFinalist: boolean;
}

export interface ScoredTeamWinCandidate {
  score: number;
  sig: TeamRunbackSignatureGame;
  otherHighlight: {
    priority: number;
    detail: RunbackRecordCalloutDetail;
  } | null;
}

export function scoreTeamWinCandidate(
  input: TeamWinCandidateInput
): ScoredTeamWinCandidate {
  const {
    seriesKey,
    roundLabel,
    gameNumber,
    seriesGameCount,
    opponentTeam,
    opponentTeamLogoUrl,
    champions,
    myKills: myK,
    oppKills: oppK,
    durationSec: dur,
    goldDiff15,
    isChampionTeam,
    isRunnerUpTeam,
    isFinals,
    isSemis,
    isClincherGame,
    isDivisionBloodiest,
    isDivisionFastest,
    isDivisionLongest,
    mySeed,
    oppSeed,
    oppIsFinalist,
  } = input;

  const durText = formatClock(dur);
  const killDiff = myK - oppK;
  const clampedDiff = Math.min(20, Math.max(-5, killDiff));
  const isSeriesDecider = Boolean(
    seriesGameCount &&
      seriesGameCount >= 3 &&
      gameNumber === seriesGameCount &&
      isClincherGame
  );
  const isMassiveComeback = goldDiff15 !== null && goldDiff15 <= -4500;
  const isComeback = goldDiff15 !== null && goldDiff15 <= -2500;
  const isUpset = Boolean(
    (mySeed !== null && oppSeed !== null && mySeed - oppSeed >= 3) ||
      (!isChampionTeam && !isRunnerUpTeam && oppIsFinalist)
  );
  const isFlawless = oppK === 0 && myK >= 10;
  const isClinical = !isFlawless && oppK <= 5 && myK >= 15;
  const isExcitingClincher =
    Math.abs(killDiff) <= 8 ||
    dur >= 32 * 60 ||
    (goldDiff15 !== null && goldDiff15 <= -1500) ||
    (isFinals
      ? Boolean(
          seriesGameCount &&
            seriesGameCount >= 5 &&
            gameNumber === seriesGameCount
        )
      : isSeriesDecider);

  let winScore = clampedDiff;
  let tag = "Decisive Win";

  const gd15Text =
    goldDiff15 !== null ? `-${(Math.abs(goldDiff15) / 1000).toFixed(1)}k @15` : "";
  const upsetSeedProof =
    mySeed !== null && oppSeed !== null
      ? ` (#${mySeed} vs. #${oppSeed} Seed)`
      : oppSeed !== null
      ? ` (vs. #${oppSeed} Seed)`
      : "";

  if (isChampionTeam && isFinals && isClincherGame) {
    winScore += isExcitingClincher ? 80 : 65;
    tag = "Championship Clincher";
  } else if (isRunnerUpTeam && isSemis && isClincherGame) {
    winScore += isExcitingClincher ? 70 : 55;
    tag = "Finals Clincher";
  } else if (isDivisionBloodiest) {
    winScore += 75;
    tag = "Bloodiest Brawl";
  } else if (isMassiveComeback) {
    winScore += 70;
    tag = `Massive Comeback (${gd15Text})`;
  } else if (isDivisionFastest) {
    winScore += 65;
    tag = "Speedrun Victory";
  } else if (isDivisionLongest) {
    winScore += 62;
    tag = "Thrilling Victory";
  } else if (isComeback) {
    winScore += 55;
    tag = `Comeback Victory (${gd15Text})`;
  } else if (isSeriesDecider) {
    winScore += 50;
    tag = "Clutch Series Decider";
  } else if (isUpset) {
    winScore += 45;
    tag = `Statement Upset${upsetSeedProof}`;
  } else if (isFlawless) {
    winScore += 42;
    tag = "Flawless Victory";
  } else if (isClinical) {
    winScore += 36;
    tag = "Clinical Victory";
  } else if (dur <= 24 * 60) {
    winScore += 28;
    tag = "Sub-24 Speedrun";
  } else if (dur >= 38 * 60) {
    winScore += 24;
    tag = "Late-Game Marathon";
  }

  let otherHighlight: ScoredTeamWinCandidate["otherHighlight"] = null;
  const baseDetail = {
    opponentTeam,
    opponentTeamLogoUrl,
    seriesKey,
    roundLabel,
    gameNumber,
    seriesGameCount,
    champions,
  };

  if (isChampionTeam && isFinals && isClincherGame) {
    otherHighlight = {
      priority: 1,
      detail: {
        ...baseDetail,
        title: "Championship Clincher",
        metricText: `${myK}-${oppK} win (${durText})`,
        kind: "clincher",
      },
    };
  } else if (isRunnerUpTeam && isSemis && isClincherGame) {
    otherHighlight = {
      priority: 1,
      detail: {
        ...baseDetail,
        title: "Finals Clincher",
        metricText: `${myK}-${oppK} win (${durText})`,
        kind: "clincher",
      },
    };
  } else if (isComeback && goldDiff15 !== null) {
    otherHighlight = {
      priority: 2,
      detail: {
        ...baseDetail,
        title: isMassiveComeback ? "Massive Comeback" : "Comeback Victory",
        metricText: `Overcame -${(Math.abs(goldDiff15) / 1000).toFixed(1)}k @ 15m`,
        kind: "comeback",
      },
    };
  } else if (isSeriesDecider) {
    otherHighlight = {
      priority: 3,
      detail: {
        ...baseDetail,
        title: "Clutch Series Decider",
        metricText: `${myK}-${oppK} win (${durText})`,
        kind: "decider",
      },
    };
  } else if (isUpset) {
    otherHighlight = {
      priority: 4,
      detail: {
        ...baseDetail,
        title: "Statement Upset",
        metricText:
          mySeed !== null && oppSeed !== null
            ? `${myK}-${oppK} win (#${mySeed} vs. #${oppSeed} Seed)`
            : oppSeed !== null
            ? `${myK}-${oppK} win (vs. #${oppSeed} Seed)`
            : `${myK}-${oppK} win`,
        kind: "upset",
      },
    };
  } else if (isFlawless) {
    otherHighlight = {
      priority: 5,
      detail: {
        ...baseDetail,
        title: "Flawless Victory",
        metricText: `${myK}-0 shutout`,
        kind: "clinical",
      },
    };
  } else if (isClinical) {
    otherHighlight = {
      priority: 5,
      detail: {
        ...baseDetail,
        title: "Clinical Victory",
        metricText: `${myK}-${oppK} win (${durText})`,
        kind: "clinical",
      },
    };
  } else if (dur <= 24 * 60) {
    otherHighlight = {
      priority: 6,
      detail: {
        ...baseDetail,
        title: "Sub-24 Speedrun",
        metricText: `${durText} win`,
        kind: "quick",
      },
    };
  } else if (dur >= 38 * 60) {
    otherHighlight = {
      priority: 7,
      detail: {
        ...baseDetail,
        title: "Late-Game Marathon",
        metricText: `${durText} thriller`,
        kind: "marathon",
      },
    };
  }

  return {
    score: winScore,
    sig: {
      seriesKey,
      roundLabel,
      gameNumber,
      seriesGameCount,
      opponentTeam,
      opponentTeamLogoUrl,
      champions,
      scoreline: `${myK}-${oppK} Kills`,
      durationText: durText,
      tag,
    },
    otherHighlight,
  };
}

export function mergeTeamOtherHighlights(
  signatureGame: TeamRunbackSignatureGame | null,
  divisionRecords: RunbackRecordCalloutDetail[],
  candidates: ScoredTeamWinCandidate[]
): RunbackRecordCalloutDetail[] {
  const gameKey = (seriesKey: string, gameNumber?: number) =>
    `${seriesKey}::${gameNumber ?? 0}`;
  const sigKey = signatureGame
    ? gameKey(signatureGame.seriesKey, signatureGame.gameNumber)
    : null;
  const seenKeys = new Set<string>();
  const result: RunbackRecordCalloutDetail[] = [];

  for (const rec of divisionRecords) {
    const k = gameKey(rec.seriesKey, rec.gameNumber);
    if (sigKey && k === sigKey) continue;
    if (seenKeys.has(k)) continue;
    seenKeys.add(k);
    result.push(rec);
  }

  const maxTotal = Math.max(2, result.length);
  const teamExtras = candidates
    .filter((c) => c.otherHighlight !== null)
    .sort(
      (a, b) =>
        a.otherHighlight!.priority - b.otherHighlight!.priority ||
        b.score - a.score
    );

  for (const cand of teamExtras) {
    if (result.length >= maxTotal) break;
    const detail = cand.otherHighlight!.detail;
    const k = gameKey(detail.seriesKey, detail.gameNumber);
    if (sigKey && k === sigKey) continue;
    if (seenKeys.has(k)) continue;
    seenKeys.add(k);
    result.push(detail);
  }

  return result;
}

export function pickPlayerHighlights(
  p: AggregatedPlayerStats,
  seriesMetaByGameId: Map<
    string,
    {
      seriesKey: string;
      roundLabel: string;
      blueTeam: string;
      redTeam: string;
      gameNumber?: number;
      seriesGameCount?: number;
    }
  >,
  teamLogoByName: Map<string, string | null>
): {
  bestGame: RunbackBestGame | null;
  otherHighlights: RunbackRecordCalloutDetail[];
} {
  if (p.matches.length === 0) return { bestGame: null, otherHighlights: [] };
  const isSupport = p.role === "support";
  const isJungle = p.role === "jungle";

  const scored: { match: CompactRiotMatch; score: number }[] = [];
  for (const m of p.matches) {
    const mins = Math.max(1, m.gameDuration / 60);
    const kp = m.teamKills > 0 ? ((m.kills + m.assists) / m.teamKills) * 100 : 0;
    const dmgShare =
      m.teamDamage > 0 ? (m.totalDamageDealtToChampions / m.teamDamage) * 100 : 0;
    const visPerMin = m.visionScore / mins;
    const gd15 = typeof m.goldDiff15 === "number" ? m.goldDiff15 : 0;

    let score = m.win ? 18 : 0;
    score += isSupport
      ? m.kills * 2.2 + m.assists * 2.4 - m.deaths * 2.0 + visPerMin * 4.5 + kp * 0.2
      : m.kills * 3.1 +
        m.assists * 1.6 -
        m.deaths * 2.2 +
        dmgShare * 0.45 +
        kp * 0.15 +
        (isJungle ? visPerMin * 2.0 : 0);
    if (gd15 > 0) score += Math.min(12, gd15 / 350);
    if (typeof m.soloKills === "number") score += m.soloKills * 3.5;
    if (typeof m.objectivesStolen === "number" && m.win)
      score += m.objectivesStolen * 8;
    if (typeof m.pentaKills === "number") score += m.pentaKills * 28;
    if (typeof m.quadraKills === "number") score += m.quadraKills * 14;
    if (typeof m.tripleKills === "number") score += m.tripleKills * 6;

    scored.push({ match: m, score });
  }

  scored.sort((a, b) => b.score - a.score);

  const evaluateMatch = (m: CompactRiotMatch) => {
    const rawGameId = m.matchId.replace(/^(?:SCDL|LEAGUE)_/i, "");
    const sMeta = seriesMetaByGameId.get(rawGameId);
    const myTeamLower = (m.teamName ?? p.teamName).toLowerCase();
    const opponentTeam = sMeta
      ? sMeta.blueTeam.toLowerCase() === myTeamLower
        ? sMeta.redTeam
        : sMeta.blueTeam
      : "Opponent";
    const roundLabel =
      sMeta?.roundLabel ||
      (m.matchLabel?.split("_")[0].replace(/([a-zA-Z])(\d)/g, "$1 $2").trim() ??
        "Season");
    const seriesKey = sMeta?.seriesKey || m.matchLabel || rawGameId;
    const oppLogo = teamLogoByName.get(opponentTeam.trim().toLowerCase()) ?? null;
    const champ = formatChampionDisplayName(m.championName);

    const kp =
      m.teamKills > 0 ? Math.round(((m.kills + m.assists) / m.teamKills) * 100) : 0;
    const dmgShare =
      m.teamDamage > 0
        ? Math.round((m.totalDamageDealtToChampions / m.teamDamage) * 100)
        : 0;
    const gd15 = typeof m.goldDiff15 === "number" ? m.goldDiff15 : 0;
    const kda =
      m.deaths > 0 ? (m.kills + m.assists) / m.deaths : m.kills + m.assists;
    const takedowns = m.kills + m.assists;
    const kdaLine = `${m.kills}/${m.deaths}/${m.assists} (${m.win ? "W" : "L"}) on ${champ}`;

    let highlightLabel = "High Impact";
    let otherTitle = "High Impact";
    let otherMetric = `${kdaLine} \u2022 ${kda.toFixed(1)} KDA`;
    let otherKind: RunbackHighlightKind = "standout";

    if ((m.pentaKills ?? 0) > 0) {
      highlightLabel = "Pentakill Pop-Off";
      otherTitle = "Pentakill Pop-Off";
      otherMetric = kdaLine;
      otherKind = "pentakill";
    } else if ((m.quadraKills ?? 0) > 0) {
      const q = m.quadraKills ?? 1;
      const qLabel = `${q} ${q === 1 ? "Quadra" : "Quadras"}`;
      highlightLabel = `Multi-Kill Masterclass (${qLabel})`;
      otherTitle = "Multi-Kill Masterclass";
      otherMetric = `${qLabel} \u2022 ${kdaLine}`;
      otherKind = "multikill";
    } else if ((m.tripleKills ?? 0) >= 1 && kda >= 2.5) {
      const t = m.tripleKills ?? 1;
      const tLabel = `${t} ${t === 1 ? "Triple" : "Triples"}`;
      highlightLabel = `Multi-Kill Masterclass (${tLabel})`;
      otherTitle = "Multi-Kill Masterclass";
      otherMetric = `${tLabel} \u2022 ${kdaLine}`;
      otherKind = "multikill";
    } else if (m.deaths === 0) {
      highlightLabel = "Deathless Run";
      otherTitle = "Deathless Run";
      otherMetric = kdaLine;
      otherKind = "deathless";
    } else if ((m.soloKills ?? 0) >= 3) {
      highlightLabel = `1v1 Clinic (${m.soloKills} Solos)`;
      otherTitle = "1v1 Clinic";
      otherMetric = `${m.soloKills} Solos \u2022 ${kdaLine}`;
      otherKind = "solokills";
    } else if ((m.objectivesStolen ?? 0) >= 1 && m.win) {
      highlightLabel = "Clutch Steal";
      otherTitle = "Clutch Steal";
      otherMetric = kdaLine;
      otherKind = "steal";
    } else if (isSupport && m.assists >= 15 && m.deaths <= 3) {
      highlightLabel = `Superhero Sidekick (${m.assists} Ast)`;
      otherTitle = "Superhero Sidekick";
      otherMetric = `${m.assists} Assists \u2022 ${kdaLine}`;
      otherKind = "playmaking";
    } else if (!isSupport && dmgShare >= 35) {
      highlightLabel = `Damage Carry (${dmgShare}% Dmg)`;
      otherTitle = "Damage Carry";
      otherMetric = `${dmgShare}% Team Dmg \u2022 ${kdaLine}`;
      otherKind = "damage";
    } else if (kp >= 85 && takedowns >= 12 && m.deaths <= 3) {
      highlightLabel = `Everywhere on the Map (${kp}% KP)`;
      otherTitle = "Everywhere on the Map";
      otherMetric = `${kp}% KP \u2022 ${kdaLine}`;
      otherKind = "kp";
    } else if (gd15 >= 2200 && m.win) {
      highlightLabel = `Lane Kingdom (+${(gd15 / 1000).toFixed(1)}k @15)`;
      otherTitle = "Lane Kingdom";
      otherMetric = `+${(gd15 / 1000).toFixed(1)}k @ 15m \u2022 ${kdaLine}`;
      otherKind = "laning";
    }

    const hasMultikillOrLandmark =
      (m.pentaKills ?? 0) > 0 ||
      (m.quadraKills ?? 0) > 0 ||
      (m.soloKills ?? 0) >= 3 ||
      ((m.tripleKills ?? 0) >= 1 && kda >= 2.5) ||
      ((m.objectivesStolen ?? 0) >= 1 && m.win && kda >= 2.0);

    const isPopOffWorthy =
      (hasMultikillOrLandmark && kda >= 1.5) ||
      (m.win &&
        m.deaths <= 5 &&
        ((m.deaths === 0 && takedowns >= 8) ||
          (takedowns >= 10 && kda >= 4.5) ||
          (!isSupport && m.kills >= 8 && kda >= 3.5) ||
          (isSupport && m.assists >= 15 && m.deaths <= 3 && kda >= 4.0) ||
          (gd15 >= 2500 && m.deaths <= 4 && kda >= 3.0))) ||
      (!m.win &&
        m.deaths <= 4 &&
        kda >= 5.0 &&
        takedowns >= 12 &&
        (m.kills >= 8 || kp >= 85));

    const bestGame: RunbackBestGame = {
      matchId: m.matchId,
      seriesKey,
      champion: champ,
      kills: m.kills,
      deaths: m.deaths,
      assists: m.assists,
      win: m.win,
      roundLabel,
      gameNumber: sMeta?.gameNumber,
      seriesGameCount: sMeta?.seriesGameCount,
      opponentTeam,
      opponentTeamLogoUrl: oppLogo,
      highlightLabel,
      isPopOffWorthy,
    };

    const otherDetail: RunbackRecordCalloutDetail = {
      title: otherTitle,
      metricText: otherMetric,
      opponentTeam,
      opponentTeamLogoUrl: oppLogo,
      seriesKey,
      roundLabel,
      gameNumber: sMeta?.gameNumber,
      seriesGameCount: sMeta?.seriesGameCount,
      champions: [champ],
      kind: otherKind,
    };

    return { bestGame, otherDetail, isPopOffWorthy };
  };

  const primaryEval = evaluateMatch(scored[0].match);
  const otherHighlights: RunbackRecordCalloutDetail[] = [];
  const seenMatchIds = new Set<string>([scored[0].match.matchId]);

  for (let i = 1; i < scored.length && otherHighlights.length < 2; i++) {
    const m = scored[i].match;
    if (seenMatchIds.has(m.matchId)) continue;
    const ev = evaluateMatch(m);
    if (!ev.isPopOffWorthy) continue;
    seenMatchIds.add(m.matchId);
    otherHighlights.push(ev.otherDetail);
  }

  return { bestGame: primaryEval.bestGame, otherHighlights };
}

export function doesSubQualifyForRunback(params: {
  regGames: number;
  poGames: number;
  maxPlayoffSeriesGames: number;
  divisionMedianRegGames: number;
}): boolean {
  const totalGames = params.regGames + params.poGames;
  if (totalGames <= 0) return false;
  const isShortSeason =
    params.divisionMedianRegGames > 0 && params.divisionMedianRegGames < 5;
  const regFloor = isShortSeason
    ? Math.max(2, Math.ceil(params.divisionMedianRegGames * 0.5))
    : Math.max(4, Math.ceil(params.divisionMedianRegGames * 0.5));
  const combinedFloor = isShortSeason
    ? Math.max(3, Math.ceil(params.divisionMedianRegGames * 0.5))
    : Math.max(5, Math.ceil(params.divisionMedianRegGames * 0.5));
  return (
    params.regGames >= regFloor ||
    params.maxPlayoffSeriesGames >= 3 ||
    params.poGames >= 4 ||
    totalGames >= combinedFloor
  );
}

function slugifyRunbackToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function buildSubRunbackUrlKey(params: {
  displayName: string;
  divisionSlug?: string | null;
  role: string;
  includeDivision: boolean;
  usedKeys: Set<string>;
  riotId?: string;
}): string {
  const nameSlug = slugifyRunbackToken(params.displayName) || "player";
  const divPart =
    params.includeDivision && params.divisionSlug
      ? slugifyRunbackToken(params.divisionSlug).replace(/-division$/, "")
      : "";
  const roleSlug = slugifyRunbackToken(params.role) || "fill";
  const base = divPart
    ? `sub-${nameSlug}-${divPart}-${roleSlug}`
    : `sub-${nameSlug}-${roleSlug}`;
  if (!params.usedKeys.has(base)) {
    params.usedKeys.add(base);
    return base;
  }
  const tagPart = params.riotId?.includes("#")
    ? slugifyRunbackToken(params.riotId.split("#")[1] ?? "")
    : "";
  if (tagPart) {
    const withTag = `${base}-${tagPart}`;
    if (!params.usedKeys.has(withTag)) {
      params.usedKeys.add(withTag);
      return withTag;
    }
  }
  let n = 2;
  while (params.usedKeys.has(`${base}-${n}`)) n += 1;
  const unique = `${base}-${n}`;
  params.usedKeys.add(unique);
  return unique;
}
