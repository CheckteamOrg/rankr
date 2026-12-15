import type { ScdlSeriesDetail } from "@/utils/leagueStats";
import {
  formatChampionDisplayName,
  normalizeChampionKey,
} from "@/utils/formatters";
import {
  formatMinutesSeconds,
  isMatchPlayoff,
  isPlayoffMatchLabel,
  type AggregatedPlayerStats,
  type AggregatedTeamStats,
} from "@/utils/riotStatsAggregation";

export const MIN_RECORD_GAME_SECONDS = 600;

export interface RecordHolderEntry {
  entityType: "player" | "team" | "match";
  playerKey?: string;
  teamId?: string | null;
  name: string;
  teamName?: string;
  teamLogoUrl?: string | null;
  opponentTeamName?: string;
  opponentTeamLogoUrl?: string | null;
  championName?: string;
  opponentChampionName?: string;
  roundLabel?: string;
  seriesKey?: string;
  detail?: string;
  featuredPlayerName?: string;
  featuredPlayerKey?: string;
}

export interface SeasonRecordCard {
  id: string;
  title: string;
  valueDisplay: string;
  numericValue: number;
  unitLabel?: string;
  holders: RecordHolderEntry[];
}

export interface PentakillEvent {
  playerKey: string;
  playerName: string;
  teamId: string | null;
  teamName: string;
  teamLogoUrl: string | null;
  championName: string;
  opponentTeamName?: string;
  roundLabel?: string;
  seriesKey?: string;
  kills: number;
  deaths: number;
  assists: number;
}

export interface SeasonRecordsScopeResult {
  pentakills: PentakillEvent[];
  quadraCount: number;
  singleGameDpm: SeasonRecordCard | null;
  fastestWin: SeasonRecordCard | null;
  mostTargetBanned: SeasonRecordCard | null;
  singleGameSoloKills: SeasonRecordCard | null;
  singleGameKills: SeasonRecordCard | null;
  singleGameAssists: SeasonRecordCard | null;
  singleGameCspm: SeasonRecordCard | null;
  singleGameVspm: SeasonRecordCard | null;
  singleGameGd15: SeasonRecordCard | null;
  longestGame: SeasonRecordCard | null;
  cleanestWin: SeasonRecordCard | null;
  bloodiestGame: SeasonRecordCard | null;
  objectiveSteals: SeasonRecordCard | null;
  questionPings: SeasonRecordCard | null;
}

export interface RecordHolderBadge {
  recordId: string;
  scope: "league" | "division" | "season";
  divisionName?: string;
  label: string;
  valueDisplay: string;
  tooltip: string;
  seriesKey?: string;
  divisionSlug?: string | null;
}

const PLACEHOLDER_BAN_RE = /^(nothing|none|no\s*ban|-|\u2014|n\/a)$/i;

function norm(v: string | null | undefined): string {
  return (v ?? "").trim().toLowerCase();
}

function formatRoundFromLabel(matchLabel?: string | null): string {
  const raw = (matchLabel ?? "").split("_")[0] ?? "";
  return raw ? raw.replace(/([a-zA-Z]+)(\d+)/, "$1 $2") : "";
}

function shortDivisionName(name: string): string {
  return name.replace(/\s+division$/i, "").trim() || name;
}

function updateMaxRecord(
  current: SeasonRecordCard | null,
  val: number,
  holder: RecordHolderEntry,
  meta: { id: string; title: string; valueDisplay: string; unitLabel?: string },
  dedupeKey?: string
): SeasonRecordCard {
  if (!current || val > current.numericValue) {
    return {
      id: meta.id,
      title: meta.title,
      valueDisplay: meta.valueDisplay,
      numericValue: val,
      unitLabel: meta.unitLabel,
      holders: [holder],
    };
  }
  if (val === current.numericValue) {
    const key = dedupeKey ?? `${holder.entityType}:${holder.playerKey ?? holder.teamId ?? holder.name}:${holder.seriesKey ?? ""}`;
    const already = current.holders.some(
      (h) =>
        `${h.entityType}:${h.playerKey ?? h.teamId ?? h.name}:${h.seriesKey ?? ""}` ===
        key
    );
    if (!already) {
      return { ...current, holders: [...current.holders, holder] };
    }
  }
  return current;
}

function updateMinRecord(
  current: SeasonRecordCard | null,
  val: number,
  holder: RecordHolderEntry,
  meta: { id: string; title: string; valueDisplay: string; unitLabel?: string }
): SeasonRecordCard {
  if (!current || val < current.numericValue) {
    return {
      id: meta.id,
      title: meta.title,
      valueDisplay: meta.valueDisplay,
      numericValue: val,
      unitLabel: meta.unitLabel,
      holders: [holder],
    };
  }
  if (val === current.numericValue) {
    const already = current.holders.some(
      (h) =>
        h.name === holder.name &&
        h.seriesKey === holder.seriesKey &&
        h.opponentTeamName === holder.opponentTeamName
    );
    if (!already) {
      return { ...current, holders: [...current.holders, holder] };
    }
  }
  return current;
}

export function computeSeasonRecords(params: {
  players: AggregatedPlayerStats[];
  teams: AggregatedTeamStats[];
  allSeries: ScdlSeriesDetail[];
  divisionId?: string;
  stage?: "all" | "regular" | "playoffs";
}): SeasonRecordsScopeResult {
  const { players, teams, allSeries, divisionId = "all", stage = "all" } = params;
  const scopedPlayers =
    divisionId === "all"
      ? players
      : players.filter((p) => p.divisionId === divisionId);

  const teamByLower = new Map<
    string,
    { teamId: string; teamName: string; logoUrl: string | null; divisionId: string }
  >();
  for (const t of teams) {
    teamByLower.set(norm(t.teamName), {
      teamId: t.teamId,
      teamName: t.teamName,
      logoUrl: t.logoUrl ?? null,
      divisionId: t.divisionId,
    });
  }

  const seriesByGameId = new Map<
    string,
    { seriesKey: string; roundLabel: string; game: ScdlSeriesDetail["games"][number] }
  >();
  for (const s of allSeries) {
    for (const g of s.games) {
      seriesByGameId.set(g.gameId, {
        seriesKey: s.seriesKey,
        roundLabel: g.roundLabel || s.roundLabel,
        game: g,
      });
    }
  }

  const matchesStage = (isPlayoff: boolean) =>
    stage === "all" ? true : stage === "playoffs" ? isPlayoff : !isPlayoff;

  const pentakills: PentakillEvent[] = [];
  let quadraCount = 0;
  let singleGameDpm: SeasonRecordCard | null = null;
  let singleGameSoloKills: SeasonRecordCard | null = null;
  let singleGameKills: SeasonRecordCard | null = null;
  let singleGameAssists: SeasonRecordCard | null = null;
  let singleGameCspm: SeasonRecordCard | null = null;
  let singleGameVspm: SeasonRecordCard | null = null;
  let singleGameGd15: SeasonRecordCard | null = null;
  let objectiveSteals: SeasonRecordCard | null = null;
  let questionPings: SeasonRecordCard | null = null;

  const seenPlayerGames = new Set<string>();

  for (const p of scopedPlayers) {
    let playerSteals = 0;
    let playerStealSeriesKey: string | undefined;
    let playerPings = 0;
    let playerStageGames = 0;

    for (const m of p.matches) {
      if (!matchesStage(isMatchPlayoff(m))) continue;
      const pgKey = `${p.playerKey}::${m.matchId}`;
      if (seenPlayerGames.has(pgKey)) continue;
      seenPlayerGames.add(pgKey);
      playerStageGames += 1;

      const sInfo = seriesByGameId.get(m.matchId);
      const seriesKey = sInfo?.seriesKey ?? m.matchLabel ?? undefined;
      const roundLabel = sInfo?.roundLabel || formatRoundFromLabel(m.matchLabel);
      const opponentTeamName = sInfo
        ? norm(sInfo.game.blueTeam) === norm(p.teamName)
          ? sInfo.game.redTeam
          : sInfo.game.blueTeam
        : undefined;
      const champ = formatChampionDisplayName(m.championName);
      const oppChamp = m.opponentChampion
        ? formatChampionDisplayName(m.opponentChampion)
        : undefined;
      const kdaStr = `${m.kills}/${m.deaths}/${m.assists}`;

      if ((m.quadraKills ?? 0) > 0) {
        quadraCount += m.quadraKills ?? 0;
      }
      if ((m.pentaKills ?? 0) > 0) {
        pentakills.push({
          playerKey: p.playerKey,
          playerName: p.displayName,
          teamId: p.teamId,
          teamName: p.teamName,
          teamLogoUrl: p.teamLogoUrl,
          championName: champ,
          opponentTeamName,
          roundLabel,
          seriesKey,
          kills: m.kills,
          deaths: m.deaths,
          assists: m.assists,
        });
      }

      if (m.gameDuration >= MIN_RECORD_GAME_SECONDS) {
        const mins = m.gameDuration / 60;
        const dpm = Math.round(m.totalDamageDealtToChampions / mins);
        if (dpm > 0) {
          singleGameDpm = updateMaxRecord(
            singleGameDpm,
            dpm,
            {
              entityType: "player",
              playerKey: p.playerKey,
              teamId: p.teamId,
              name: p.displayName,
              teamName: p.teamName,
              teamLogoUrl: p.teamLogoUrl,
              opponentTeamName,
              championName: champ,
              roundLabel,
              seriesKey,
              detail: `${(m.totalDamageDealtToChampions / 1000).toFixed(1)}k dmg • ${kdaStr}`,
            },
            {
              id: "single_game_dpm",
              title: "Highest Single-Game DPM",
              valueDisplay: `${dpm.toLocaleString()} DPM`,
            }
          );
        }

        const cspm = Math.round((m.cs / mins) * 10) / 10;
        if (cspm > 0) {
          singleGameCspm = updateMaxRecord(
            singleGameCspm,
            cspm,
            {
              entityType: "player",
              playerKey: p.playerKey,
              teamId: p.teamId,
              name: p.displayName,
              teamName: p.teamName,
              teamLogoUrl: p.teamLogoUrl,
              opponentTeamName,
              championName: champ,
              roundLabel,
              seriesKey,
              detail: `${m.cs} CS`,
            },
            {
              id: "single_game_cspm",
              title: "Highest CS/min (1 Game)",
              valueDisplay: `${cspm.toFixed(1)} CS/m`,
            }
          );
        }

        const vspm = Math.round((m.visionScore / mins) * 100) / 100;
        if (vspm > 0) {
          singleGameVspm = updateMaxRecord(
            singleGameVspm,
            vspm,
            {
              entityType: "player",
              playerKey: p.playerKey,
              teamId: p.teamId,
              name: p.displayName,
              teamName: p.teamName,
              teamLogoUrl: p.teamLogoUrl,
              opponentTeamName,
              championName: champ,
              roundLabel,
              seriesKey,
              detail: `${m.visionScore} vision`,
            },
            {
              id: "single_game_vspm",
              title: "Highest Vision/min (1 Game)",
              valueDisplay: `${vspm.toFixed(2)} VS/m`,
            }
          );
        }
      }

      if (m.kills > 0) {
        singleGameKills = updateMaxRecord(
          singleGameKills,
          m.kills,
          {
            entityType: "player",
            playerKey: p.playerKey,
            teamId: p.teamId,
            name: p.displayName,
            teamName: p.teamName,
            teamLogoUrl: p.teamLogoUrl,
            opponentTeamName,
            championName: champ,
            roundLabel,
            seriesKey,
            detail: kdaStr,
          },
          {
            id: "single_game_kills",
            title: "Most Kills (1 Game)",
            valueDisplay: `${m.kills} ${m.kills === 1 ? "Kill" : "Kills"}`,
          }
        );
      }

      if (m.assists > 0) {
        singleGameAssists = updateMaxRecord(
          singleGameAssists,
          m.assists,
          {
            entityType: "player",
            playerKey: p.playerKey,
            teamId: p.teamId,
            name: p.displayName,
            teamName: p.teamName,
            teamLogoUrl: p.teamLogoUrl,
            opponentTeamName,
            championName: champ,
            roundLabel,
            seriesKey,
            detail: kdaStr,
          },
          {
            id: "single_game_assists",
            title: "Most Assists (1 Game)",
            valueDisplay: `${m.assists} ${m.assists === 1 ? "Assist" : "Assists"}`,
          }
        );
      }

      if (typeof m.soloKills === "number" && m.soloKills > 0) {
        singleGameSoloKills = updateMaxRecord(
          singleGameSoloKills,
          m.soloKills,
          {
            entityType: "player",
            playerKey: p.playerKey,
            teamId: p.teamId,
            name: p.displayName,
            teamName: p.teamName,
            teamLogoUrl: p.teamLogoUrl,
            opponentTeamName,
            championName: champ,
            opponentChampionName: oppChamp,
            roundLabel,
            seriesKey,
            detail: oppChamp ? `vs ${oppChamp}` : kdaStr,
          },
          {
            id: "single_game_solo_kills",
            title: "Most Solo Kills (1 Game)",
            valueDisplay: `${m.soloKills} Solo ${m.soloKills === 1 ? "Kill" : "Kills"}`,
          }
        );
      }

      if (typeof m.goldDiff15 === "number" && Number.isFinite(m.goldDiff15) && m.goldDiff15 > 0) {
        const gd15 = Math.round(m.goldDiff15);
        singleGameGd15 = updateMaxRecord(
          singleGameGd15,
          gd15,
          {
            entityType: "player",
            playerKey: p.playerKey,
            teamId: p.teamId,
            name: p.displayName,
            teamName: p.teamName,
            teamLogoUrl: p.teamLogoUrl,
            opponentTeamName,
            championName: champ,
            opponentChampionName: oppChamp,
            roundLabel,
            seriesKey,
            detail: oppChamp ? `vs ${oppChamp}` : undefined,
          },
          {
            id: "single_game_gd15",
            title: "Biggest @15 Gold Lead",
            valueDisplay: `+${gd15.toLocaleString()}g`,
          }
        );
      }

      if ((m.objectivesStolen ?? 0) > 0) {
        playerSteals += m.objectivesStolen ?? 0;
        if (!playerStealSeriesKey) playerStealSeriesKey = seriesKey;
      }
      if ((m.questionPings ?? 0) > 0) {
        playerPings += m.questionPings ?? 0;
      }
    }

    if (playerSteals > 0) {
      objectiveSteals = updateMaxRecord(
        objectiveSteals,
        playerSteals,
        {
          entityType: "player",
          playerKey: p.playerKey,
          teamId: p.teamId,
          name: p.displayName,
          teamName: p.teamName,
          teamLogoUrl: p.teamLogoUrl,
          seriesKey: playerStealSeriesKey,
        },
        {
          id: "objective_steals",
          title: "Most Objective Steals",
          valueDisplay: `${playerSteals} ${playerSteals === 1 ? "Steal" : "Steals"}`,
        },
        `player:${p.playerKey}`
      );
    }

    if (playerPings > 0 && playerStageGames > 0) {
      const perGame = Math.round((playerPings / playerStageGames) * 10) / 10;
      questionPings = updateMaxRecord(
        questionPings,
        perGame,
        {
          entityType: "player",
          playerKey: p.playerKey,
          teamId: p.teamId,
          name: p.displayName,
          teamName: p.teamName,
          teamLogoUrl: p.teamLogoUrl,
          detail: `${playerPings} total`,
        },
        {
          id: "question_pings",
          title: "Question Mark Pings",
          valueDisplay: `${perGame.toFixed(1)}/game`,
        },
        `player:${p.playerKey}`
      );
    }
  }

  // Team & Match records from allSeries
  let fastestWin: SeasonRecordCard | null = null;
  let longestGame: SeasonRecordCard | null = null;
  let cleanestWin: SeasonRecordCard | null = null;
  let bloodiestGame: SeasonRecordCard | null = null;
  let mostTargetBanned: SeasonRecordCard | null = null;

  const teamBanCounts = new Map<
    string,
    {
      teamId: string | null;
      teamName: string;
      teamLogoUrl: string | null;
      draftedGames: number;
      bans: Map<string, { displayName: string; count: number }>;
    }
  >();

  const seenGameIds = new Set<string>();
  for (const s of allSeries) {
    for (const g of s.games) {
      if (seenGameIds.has(g.gameId)) continue;
      seenGameIds.add(g.gameId);

      const isPo = isPlayoffMatchLabel(g.roundLabel || s.roundLabel);
      if (!matchesStage(isPo)) continue;

      const blueMeta = teamByLower.get(norm(g.blueTeam));
      const redMeta = teamByLower.get(norm(g.redTeam));
      if (divisionId !== "all") {
        const matchesDiv =
          blueMeta?.divisionId === divisionId ||
          redMeta?.divisionId === divisionId;
        if (!matchesDiv) continue;
      }

      const winnerIsBlue = norm(g.winnerTeam) === norm(g.blueTeam);
      const winnerName = winnerIsBlue ? g.blueTeam : g.redTeam;
      const loserName = winnerIsBlue ? g.redTeam : g.blueTeam;
      const winnerMeta = winnerIsBlue ? blueMeta : redMeta;
      const loserMeta = winnerIsBlue ? redMeta : blueMeta;
      const roundLabel = g.roundLabel || s.roundLabel;

      if (g.gameDuration >= MIN_RECORD_GAME_SECONDS) {
        fastestWin = updateMinRecord(
          fastestWin,
          g.gameDuration,
          {
            entityType: "team",
            teamId: winnerMeta?.teamId ?? null,
            name: winnerName,
            teamName: winnerName,
            teamLogoUrl: winnerMeta?.logoUrl ?? null,
            opponentTeamName: loserName,
            opponentTeamLogoUrl: loserMeta?.logoUrl ?? null,
            roundLabel,
            seriesKey: s.seriesKey,
            detail: `def. ${loserName}`,
          },
          {
            id: "fastest_win",
            title: "Fastest Victory",
            valueDisplay: formatMinutesSeconds(g.gameDuration / 60),
          }
        );

        const winnerDeaths = winnerIsBlue ? g.blueDeaths : g.redDeaths;
        cleanestWin = updateMinRecord(
          cleanestWin,
          winnerDeaths,
          {
            entityType: "team",
            teamId: winnerMeta?.teamId ?? null,
            name: winnerName,
            teamName: winnerName,
            teamLogoUrl: winnerMeta?.logoUrl ?? null,
            opponentTeamName: loserName,
            opponentTeamLogoUrl: loserMeta?.logoUrl ?? null,
            roundLabel,
            seriesKey: s.seriesKey,
            detail: `def. ${loserName}`,
          },
          {
            id: "cleanest_win",
            title: "Cleanest Victory",
            valueDisplay: `${winnerDeaths} ${winnerDeaths === 1 ? "Death" : "Deaths"}`,
          }
        );
      }

      if (g.gameDuration > 0) {
        longestGame = updateMaxRecord(
          longestGame,
          g.gameDuration,
          {
            entityType: "match",
            teamId: winnerMeta?.teamId ?? null,
            name: winnerName,
            teamName: winnerName,
            teamLogoUrl: winnerMeta?.logoUrl ?? null,
            opponentTeamName: loserName,
            opponentTeamLogoUrl: loserMeta?.logoUrl ?? null,
            roundLabel,
            seriesKey: s.seriesKey,
            detail: `def. ${loserName}`,
          },
          {
            id: "longest_game",
            title: "Longest Game",
            valueDisplay: formatMinutesSeconds(g.gameDuration / 60),
          }
        );
      }

      const totalKills = g.blueKills + g.redKills;
      if (totalKills > 0) {
        bloodiestGame = updateMaxRecord(
          bloodiestGame,
          totalKills,
          {
            entityType: "match",
            teamId: winnerMeta?.teamId ?? null,
            name: `${g.blueTeam} vs ${g.redTeam}`,
            teamName: g.blueTeam,
            teamLogoUrl: blueMeta?.logoUrl ?? null,
            opponentTeamName: g.redTeam,
            opponentTeamLogoUrl: redMeta?.logoUrl ?? null,
            roundLabel,
            seriesKey: s.seriesKey,
            detail: `${g.blueKills}–${g.redKills}`,
          },
          {
            id: "bloodiest_game",
            title: "Bloodiest Game",
            valueDisplay: `${totalKills} Kills`,
          }
        );
      }

      if (g.draft) {
        const sides: {
          teamName: string;
          meta: typeof blueMeta;
          oppBans: string[];
        }[] = [
          { teamName: g.blueTeam, meta: blueMeta, oppBans: g.draft.redBans ?? [] },
          { teamName: g.redTeam, meta: redMeta, oppBans: g.draft.blueBans ?? [] },
        ];
        for (const side of sides) {
          if (divisionId !== "all" && side.meta?.divisionId !== divisionId) {
            continue;
          }
          const tKey = side.meta?.teamId ?? norm(side.teamName);
          const entry = teamBanCounts.get(tKey) ?? {
            teamId: side.meta?.teamId ?? null,
            teamName: side.meta?.teamName ?? side.teamName,
            teamLogoUrl: side.meta?.logoUrl ?? null,
            draftedGames: 0,
            bans: new Map<string, { displayName: string; count: number }>(),
          };
          entry.draftedGames += 1;
          const seenInGame = new Set<string>();
          for (const rawBan of side.oppBans) {
            const trimmed = rawBan?.trim();
            if (!trimmed || PLACEHOLDER_BAN_RE.test(trimmed)) continue;
            const cKey = normalizeChampionKey(trimmed);
            if (!cKey || seenInGame.has(cKey)) continue;
            seenInGame.add(cKey);
            const cur = entry.bans.get(cKey) ?? {
              displayName: formatChampionDisplayName(trimmed),
              count: 0,
            };
            cur.count += 1;
            entry.bans.set(cKey, cur);
          }
          teamBanCounts.set(tKey, entry);
        }
      }
    }
  }

  for (const tEntry of teamBanCounts.values()) {
    for (const [cKey, banInfo] of tEntry.bans.entries()) {
      if (banInfo.count < 2) continue;
      const pct =
        tEntry.draftedGames > 0
          ? Math.round((banInfo.count / tEntry.draftedGames) * 100)
          : 0;
      const teamRosterPlayers = scopedPlayers.filter(
        (p) =>
          (tEntry.teamId && p.teamId === tEntry.teamId) ||
          norm(p.teamName) === norm(tEntry.teamName)
      );
      const owners = teamRosterPlayers.filter((p) =>
        p.topChampions.some((c) => normalizeChampionKey(c.name) === cKey)
      );
      const uniqueOwner = owners.length === 1 ? owners[0] : null;
      mostTargetBanned = updateMaxRecord(
        mostTargetBanned,
        banInfo.count,
        {
          entityType: "team",
          teamId: tEntry.teamId,
          name: tEntry.teamName,
          teamName: tEntry.teamName,
          teamLogoUrl: tEntry.teamLogoUrl,
          championName: banInfo.displayName,
          detail: `${pct}% of ${tEntry.draftedGames} games`,
          featuredPlayerName: uniqueOwner?.displayName,
          featuredPlayerKey: uniqueOwner?.playerKey,
        },
        {
          id: "most_target_banned",
          title: "Most Target-Banned",
          valueDisplay: `${banInfo.count} Bans`,
        },
        `team:${tEntry.teamId ?? tEntry.teamName}:${cKey}`
      );
    }
  }

  return {
    pentakills,
    quadraCount,
    singleGameDpm,
    fastestWin,
    mostTargetBanned,
    singleGameSoloKills,
    singleGameKills,
    singleGameAssists,
    singleGameCspm,
    singleGameVspm,
    singleGameGd15,
    longestGame,
    cleanestWin,
    bloodiestGame,
    objectiveSteals,
    questionPings,
  };
}

export function computeSeasonRecordBadges(params: {
  players: AggregatedPlayerStats[];
  teams: AggregatedTeamStats[];
  allSeries: ScdlSeriesDetail[];
  divisions: { id: string; name: string; slug: string }[];
}): {
  playerBadgesByKey: Record<string, RecordHolderBadge[]>;
  teamBadgesById: Record<string, RecordHolderBadge[]>;
} {
  const { players, teams, allSeries, divisions } = params;
  const playerBadgesByKey: Record<string, RecordHolderBadge[]> = {};
  const teamBadgesById: Record<string, RecordHolderBadge[]> = {};
  const seenPlayerRecord = new Set<string>();
  const seenTeamRecord = new Set<string>();

  const isSingleDiv = divisions.length <= 1;

  const pushPlayerBadge = (playerKey: string, badge: RecordHolderBadge) => {
    const dedupe = `${playerKey}::${badge.recordId}`;
    if (seenPlayerRecord.has(dedupe)) return;
    seenPlayerRecord.add(dedupe);
    const list = playerBadgesByKey[playerKey] ?? [];
    list.push(badge);
    playerBadgesByKey[playerKey] = list;
  };

  const pushTeamBadge = (teamId: string, badge: RecordHolderBadge) => {
    const dedupe = `${teamId}::${badge.recordId}`;
    if (seenTeamRecord.has(dedupe)) return;
    seenTeamRecord.add(dedupe);
    const list = teamBadgesById[teamId] ?? [];
    list.push(badge);
    teamBadgesById[teamId] = list;
  };

  const applyScope = (
    rec: SeasonRecordsScopeResult,
    scope: "league" | "division" | "season",
    prefix: string,
    divisionName?: string,
    divisionSlug?: string | null
  ) => {
    for (const pk of rec.pentakills) {
      pushPlayerBadge(pk.playerKey, {
        recordId: "pentakills",
        scope,
        divisionName,
        label: `${prefix} · Pentakill`,
        valueDisplay: pk.championName,
        tooltip: `${prefix}: Pentakill on ${pk.championName}${
          pk.opponentTeamName ? ` vs ${pk.opponentTeamName}` : ""
        }${pk.roundLabel ? ` (${pk.roundLabel})` : ""}`,
        seriesKey: pk.seriesKey,
        divisionSlug,
      });
    }

    const playerCards: (SeasonRecordCard | null)[] = [
      rec.singleGameDpm,
      rec.singleGameKills,
      rec.singleGameSoloKills,
      rec.singleGameAssists,
      rec.singleGameCspm,
      rec.singleGameVspm,
      rec.singleGameGd15,
      rec.objectiveSteals,
    ];

    for (const card of playerCards) {
      if (!card) continue;
      for (const h of card.holders) {
        if (!h.playerKey) continue;
        pushPlayerBadge(h.playerKey, {
          recordId: card.id,
          scope,
          divisionName,
          label: `${prefix} · ${card.valueDisplay}`,
          valueDisplay: card.valueDisplay,
          tooltip: `${prefix}: ${card.title} (${card.valueDisplay})${
            h.championName ? ` on ${h.championName}` : ""
          }${h.roundLabel ? ` • ${h.roundLabel}` : ""}`,
          seriesKey: h.seriesKey,
          divisionSlug,
        });
      }
    }

    const teamCards: (SeasonRecordCard | null)[] = [
      rec.fastestWin,
      rec.cleanestWin,
      rec.mostTargetBanned,
    ];

    for (const card of teamCards) {
      if (!card) continue;
      for (const h of card.holders) {
        if (!h.teamId) continue;
        const shortVal =
          card.id === "most_target_banned" && h.championName
            ? `${h.championName} (${card.valueDisplay})`
            : card.id === "fastest_win"
            ? `Fastest Win ${card.valueDisplay}`
            : `Cleanest Win (${card.valueDisplay})`;
        pushTeamBadge(h.teamId, {
          recordId: card.id,
          scope,
          divisionName,
          label: `${prefix} · ${shortVal}`,
          valueDisplay: card.valueDisplay,
          tooltip: `${prefix}: ${card.title} — ${shortVal}${
            h.detail ? ` (${h.detail})` : ""
          }${h.roundLabel ? ` • ${h.roundLabel}` : ""}`,
          seriesKey: h.seriesKey,
          divisionSlug,
        });
      }
    }
  };

  const leagueRecords = computeSeasonRecords({
    players,
    teams,
    allSeries,
    divisionId: "all",
    stage: "all",
  });

  if (isSingleDiv) {
    applyScope(
      leagueRecords,
      "season",
      "Season Record",
      divisions[0]?.name,
      divisions[0]?.slug ?? null
    );
  } else {
    applyScope(leagueRecords, "league", "League Record", undefined, "all");
    for (const div of divisions) {
      const divRecords = computeSeasonRecords({
        players,
        teams,
        allSeries,
        divisionId: div.id,
        stage: "all",
      });
      applyScope(
        divRecords,
        "division",
        `${shortDivisionName(div.name)} Record`,
        div.name,
        div.slug
      );
    }
  }

  return { playerBadgesByKey, teamBadgesById };
}
