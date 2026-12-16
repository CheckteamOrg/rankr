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
  // Extended scouting records (awarded on player/team scouting pages)
  longestKillingSpree?: SeasonRecordCard | null;
  mostTurretDamage?: SeasonRecordCard | null;
  mostDamageMitigated?: SeasonRecordCard | null;
  mostCcScore?: SeasonRecordCard | null;
  mostObjectiveDamage?: SeasonRecordCard | null;
  mostWardsCleared?: SeasonRecordCard | null;
  highestTeamKills?: SeasonRecordCard | null;
  mostTeamDragons?: SeasonRecordCard | null;
  mostTeamBarons?: SeasonRecordCard | null;
  longestWinStreak?: SeasonRecordCard | null;
  // Season-wide player & team superlative records
  seasonChampPool?: SeasonRecordCard | null;
  seasonKda?: SeasonRecordCard | null;
  seasonKp?: SeasonRecordCard | null;
  seasonDmgShare?: SeasonRecordCard | null;
  seasonFbPct?: SeasonRecordCard | null;
  seasonSoloKills?: SeasonRecordCard | null;
  teamSeasonKda?: SeasonRecordCard | null;
  teamSeasonDpm?: SeasonRecordCard | null;
  teamFastestAvg?: SeasonRecordCard | null;
  teamChampPool?: SeasonRecordCard | null;
  teamBlueWr?: SeasonRecordCard | null;
  teamRedWr?: SeasonRecordCard | null;
}

export interface RecordHolderBadge {
  recordId: string;
  scope: "league" | "division" | "season";
  scopeLabel: string;
  timeframe: "single_game" | "season";
  divisionName?: string;
  title: string;
  label: string;
  valueDisplay: string;
  contextLine?: string;
  championName?: string;
  tooltip: string;
  tiedCount?: number;
  tiedNames?: string[];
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
  let longestKillingSpree: SeasonRecordCard | null = null;
  let mostTurretDamage: SeasonRecordCard | null = null;
  let mostDamageMitigated: SeasonRecordCard | null = null;
  let mostCcScore: SeasonRecordCard | null = null;
  let mostObjectiveDamage: SeasonRecordCard | null = null;
  let mostWardsCleared: SeasonRecordCard | null = null;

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
            },
            {
              id: "single_game_dpm",
              title: "Peak DPM",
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
            },
            {
              id: "single_game_cspm",
              title: "Peak CS/min",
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
            },
            {
              id: "single_game_vspm",
              title: "Peak Vision/min",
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
          },
          {
            id: "single_game_kills",
            title: "Most Kills",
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
          },
          {
            id: "single_game_assists",
            title: "Most Assists",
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
          },
          {
            id: "single_game_solo_kills",
            title: "Most Solo Kills",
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

      if (typeof m.largestKillingSpree === "number" && m.largestKillingSpree >= 3) {
        longestKillingSpree = updateMaxRecord(
          longestKillingSpree,
          m.largestKillingSpree,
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
          },
          {
            id: "longest_killing_spree",
            title: "Longest Killing Spree",
            valueDisplay: `${m.largestKillingSpree} Spree`,
          }
        );
      }

      if (typeof m.damageDealtToTurrets === "number" && m.damageDealtToTurrets >= 5000) {
        const val = Math.round(m.damageDealtToTurrets);
        mostTurretDamage = updateMaxRecord(
          mostTurretDamage,
          val,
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
          },
          {
            id: "most_turret_damage",
            title: "Most Turret Damage",
            valueDisplay: `${(val / 1000).toFixed(1)}k Dmg`,
          }
        );
      }

      if (typeof m.damageSelfMitigated === "number" && m.damageSelfMitigated >= 20000) {
        const val = Math.round(m.damageSelfMitigated);
        mostDamageMitigated = updateMaxRecord(
          mostDamageMitigated,
          val,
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
          },
          {
            id: "most_damage_mitigated",
            title: "Most Damage Mitigated",
            valueDisplay: `${(val / 1000).toFixed(1)}k Mitigated`,
          }
        );
      }

      if (typeof m.timeCCingOthers === "number" && m.timeCCingOthers >= 30) {
        const val = Math.round(m.timeCCingOthers);
        mostCcScore = updateMaxRecord(
          mostCcScore,
          val,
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
          },
          {
            id: "most_cc_score",
            title: "Most CC Score",
            valueDisplay: `${val} CC`,
          }
        );
      }

      if (typeof m.damageDealtToObjectives === "number" && m.damageDealtToObjectives >= 15000) {
        const val = Math.round(m.damageDealtToObjectives);
        mostObjectiveDamage = updateMaxRecord(
          mostObjectiveDamage,
          val,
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
          },
          {
            id: "most_objective_damage",
            title: "Most Objective Damage",
            valueDisplay: `${(val / 1000).toFixed(1)}k Obj Dmg`,
          }
        );
      }

      if (typeof m.wardsKilled === "number" && m.wardsKilled >= 10) {
        mostWardsCleared = updateMaxRecord(
          mostWardsCleared,
          m.wardsKilled,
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
          },
          {
            id: "most_wards_cleared",
            title: "Most Wards Cleared",
            valueDisplay: `${m.wardsKilled} Wards`,
          }
        );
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
  let highestTeamKills: SeasonRecordCard | null = null;
  let mostTeamDragons: SeasonRecordCard | null = null;
  let mostTeamBarons: SeasonRecordCard | null = null;
  let longestWinStreak: SeasonRecordCard | null = null;
  let seasonChampPool: SeasonRecordCard | null = null;
  let seasonKda: SeasonRecordCard | null = null;
  let seasonKp: SeasonRecordCard | null = null;
  let seasonDmgShare: SeasonRecordCard | null = null;
  let seasonFbPct: SeasonRecordCard | null = null;
  let seasonSoloKills: SeasonRecordCard | null = null;
  let teamSeasonKda: SeasonRecordCard | null = null;
  let teamSeasonDpm: SeasonRecordCard | null = null;
  let teamFastestAvg: SeasonRecordCard | null = null;
  let teamChampPool: SeasonRecordCard | null = null;
  let teamBlueWr: SeasonRecordCard | null = null;
  let teamRedWr: SeasonRecordCard | null = null;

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

      const teamSides = [
        {
          meta: blueMeta,
          name: g.blueTeam,
          oppName: g.redTeam,
          kills: g.blueKills,
          dragons: g.blueDragons,
          barons: g.blueBarons,
        },
        {
          meta: redMeta,
          name: g.redTeam,
          oppName: g.blueTeam,
          kills: g.redKills,
          dragons: g.redDragons,
          barons: g.redBarons,
        },
      ];
      for (const ts of teamSides) {
        if (divisionId !== "all" && ts.meta?.divisionId !== divisionId) continue;
        if (ts.kills > 0) {
          highestTeamKills = updateMaxRecord(
            highestTeamKills,
            ts.kills,
            {
              entityType: "team",
              teamId: ts.meta?.teamId ?? null,
              name: ts.name,
              teamName: ts.name,
              teamLogoUrl: ts.meta?.logoUrl ?? null,
              opponentTeamName: ts.oppName,
              roundLabel,
              seriesKey: s.seriesKey,
              detail: `vs ${ts.oppName}`,
            },
            {
              id: "highest_team_kills",
              title: "Most Team Kills",
              valueDisplay: `${ts.kills} Kills`,
            }
          );
        }
        if (ts.dragons >= 4) {
          mostTeamDragons = updateMaxRecord(
            mostTeamDragons,
            ts.dragons,
            {
              entityType: "team",
              teamId: ts.meta?.teamId ?? null,
              name: ts.name,
              teamName: ts.name,
              teamLogoUrl: ts.meta?.logoUrl ?? null,
              opponentTeamName: ts.oppName,
              roundLabel,
              seriesKey: s.seriesKey,
              detail: `vs ${ts.oppName}`,
            },
            {
              id: "most_team_dragons",
              title: "Most Dragons",
              valueDisplay: `${ts.dragons} Dragons`,
            }
          );
        }
        if (ts.barons >= 2) {
          mostTeamBarons = updateMaxRecord(
            mostTeamBarons,
            ts.barons,
            {
              entityType: "team",
              teamId: ts.meta?.teamId ?? null,
              name: ts.name,
              teamName: ts.name,
              teamLogoUrl: ts.meta?.logoUrl ?? null,
              opponentTeamName: ts.oppName,
              roundLabel,
              seriesKey: s.seriesKey,
              detail: `vs ${ts.oppName}`,
            },
            {
              id: "most_team_barons",
              title: "Most Barons",
              valueDisplay: `${ts.barons} Barons`,
            }
          );
        }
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

  const scopedTeams =
    divisionId === "all"
      ? teams
      : teams.filter((t) => t.divisionId === divisionId);

  // Season-wide player superlatives (stage === "all" or scoped stats)
  for (const p of scopedPlayers) {
    const uniqueChamps = p.topChampions.length;
    if (uniqueChamps >= 4) {
      seasonChampPool = updateMaxRecord(
        seasonChampPool,
        uniqueChamps,
        {
          entityType: "player",
          playerKey: p.playerKey,
          teamId: p.teamId,
          name: p.displayName,
          teamName: p.teamName,
          teamLogoUrl: p.teamLogoUrl,
        },
        {
          id: "season_champ_pool",
          title: "Widest Champion Pool",
          valueDisplay: `${uniqueChamps} Champions`,
        },
        `player:${p.playerKey}`
      );
    }
    if (p.hasSoloKillsData && p.soloKills >= 3) {
      seasonSoloKills = updateMaxRecord(
        seasonSoloKills,
        p.soloKills,
        {
          entityType: "player",
          playerKey: p.playerKey,
          teamId: p.teamId,
          name: p.displayName,
          teamName: p.teamName,
          teamLogoUrl: p.teamLogoUrl,
        },
        {
          id: "season_solo_kills",
          title: "Most Solo Kills",
          valueDisplay: `${p.soloKills} Solo Kills`,
        },
        `player:${p.playerKey}`
      );
    }
    if (p.games >= 3) {
      const kdaVal = Math.round(p.kda * 100) / 100;
      if (kdaVal > 0) {
        seasonKda = updateMaxRecord(
          seasonKda,
          kdaVal,
          {
            entityType: "player",
            playerKey: p.playerKey,
            teamId: p.teamId,
            name: p.displayName,
            teamName: p.teamName,
            teamLogoUrl: p.teamLogoUrl,
          },
          {
            id: "season_kda",
            title: "Highest KDA",
            valueDisplay: `${kdaVal.toFixed(2)} KDA`,
          },
          `player:${p.playerKey}`
        );
      }
      const kpVal = Math.round(p.kpPct);
      if (kpVal > 0) {
        seasonKp = updateMaxRecord(
          seasonKp,
          kpVal,
          {
            entityType: "player",
            playerKey: p.playerKey,
            teamId: p.teamId,
            name: p.displayName,
            teamName: p.teamName,
            teamLogoUrl: p.teamLogoUrl,
          },
          {
            id: "season_kp",
            title: "Highest Kill Participation",
            valueDisplay: `${kpVal}% KP`,
          },
          `player:${p.playerKey}`
        );
      }
      const dmgVal = Math.round(p.damageSharePct);
      if (dmgVal > 0) {
        seasonDmgShare = updateMaxRecord(
          seasonDmgShare,
          dmgVal,
          {
            entityType: "player",
            playerKey: p.playerKey,
            teamId: p.teamId,
            name: p.displayName,
            teamName: p.teamName,
            teamLogoUrl: p.teamLogoUrl,
          },
          {
            id: "season_dmg_share",
            title: "Highest Damage Share",
            valueDisplay: `${dmgVal}% DMG`,
          },
          `player:${p.playerKey}`
        );
      }
      if (typeof p.firstBloodPct === "number" && p.firstBloodPct > 0) {
        const fbVal = Math.round(p.firstBloodPct);
        seasonFbPct = updateMaxRecord(
          seasonFbPct,
          fbVal,
          {
            entityType: "player",
            playerKey: p.playerKey,
            teamId: p.teamId,
            name: p.displayName,
            teamName: p.teamName,
            teamLogoUrl: p.teamLogoUrl,
          },
          {
            id: "season_fb_pct",
            title: "Highest First Blood Rate",
            valueDisplay: `${fbVal}% FB`,
          },
          `player:${p.playerKey}`
        );
      }
    }
  }

  for (const t of scopedTeams) {
    if (typeof t.seriesStreak === "number" && t.seriesStreak >= 2) {
      longestWinStreak = updateMaxRecord(
        longestWinStreak,
        t.seriesStreak,
        {
          entityType: "team",
          teamId: t.teamId,
          name: t.teamName,
          teamName: t.teamName,
          teamLogoUrl: t.logoUrl ?? null,
        },
        {
          id: "longest_win_streak",
          title: "Longest Win Streak",
          valueDisplay: `${t.seriesStreak}-Series Streak`,
        },
        `team:${t.teamId}`
      );
    }
    if (t.topChampions.length >= 10) {
      teamChampPool = updateMaxRecord(
        teamChampPool,
        t.topChampions.length,
        {
          entityType: "team",
          teamId: t.teamId,
          name: t.teamName,
          teamName: t.teamName,
          teamLogoUrl: t.logoUrl ?? null,
        },
        {
          id: "team_champ_pool",
          title: "Widest Champion Pool",
          valueDisplay: `${t.topChampions.length} Champions`,
        },
        `team:${t.teamId}`
      );
    }
    if (t.games >= 3) {
      const kdaVal = Math.round(t.avgKda * 100) / 100;
      if (kdaVal > 0) {
        teamSeasonKda = updateMaxRecord(
          teamSeasonKda,
          kdaVal,
          {
            entityType: "team",
            teamId: t.teamId,
            name: t.teamName,
            teamName: t.teamName,
            teamLogoUrl: t.logoUrl ?? null,
          },
          {
            id: "team_season_kda",
            title: "Highest Team KDA",
            valueDisplay: `${kdaVal.toFixed(2)} KDA`,
          },
          `team:${t.teamId}`
        );
      }
      const dpmVal = Math.round(t.avgDpm);
      if (dpmVal > 0) {
        teamSeasonDpm = updateMaxRecord(
          teamSeasonDpm,
          dpmVal,
          {
            entityType: "team",
            teamId: t.teamId,
            name: t.teamName,
            teamName: t.teamName,
            teamLogoUrl: t.logoUrl ?? null,
          },
          {
            id: "team_season_dpm",
            title: "Highest Team DPM",
            valueDisplay: `${dpmVal.toLocaleString()} DPM`,
          },
          `team:${t.teamId}`
        );
      }
      if (t.winRate >= 50 && t.avgGameMinutes > 0) {
        const secs = Math.round(t.avgGameMinutes * 60);
        teamFastestAvg = updateMinRecord(
          teamFastestAvg,
          secs,
          {
            entityType: "team",
            teamId: t.teamId,
            name: t.teamName,
            teamName: t.teamName,
            teamLogoUrl: t.logoUrl ?? null,
            detail: "Avg game length",
          },
          {
            id: "team_fastest_avg",
            title: "Fastest Pace",
            valueDisplay: formatMinutesSeconds(t.avgGameMinutes),
          }
        );
      }
    }
    if (t.blueGames >= 3) {
      const blueWr = Math.round((t.blueWins / t.blueGames) * 100);
      if (blueWr > 50) {
        teamBlueWr = updateMaxRecord(
          teamBlueWr,
          blueWr,
          {
            entityType: "team",
            teamId: t.teamId,
            name: t.teamName,
            teamName: t.teamName,
            teamLogoUrl: t.logoUrl ?? null,
            detail: `${t.blueWins}-${t.blueGames - t.blueWins} on Blue Side`,
          },
          {
            id: "team_blue_wr",
            title: "Best Blue Side",
            valueDisplay: `${blueWr}% WR`,
          },
          `team:${t.teamId}`
        );
      }
    }
    if (t.redGames >= 3) {
      const redWr = Math.round((t.redWins / t.redGames) * 100);
      if (redWr > 50) {
        teamRedWr = updateMaxRecord(
          teamRedWr,
          redWr,
          {
            entityType: "team",
            teamId: t.teamId,
            name: t.teamName,
            teamName: t.teamName,
            teamLogoUrl: t.logoUrl ?? null,
            detail: `${t.redWins}-${t.redGames - t.redWins} on Red Side`,
          },
          {
            id: "team_red_wr",
            title: "Best Red Side",
            valueDisplay: `${redWr}% WR`,
          },
          `team:${t.teamId}`
        );
      }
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
    longestKillingSpree,
    mostTurretDamage,
    mostDamageMitigated,
    mostCcScore,
    mostObjectiveDamage,
    mostWardsCleared,
    highestTeamKills,
    mostTeamDragons,
    mostTeamBarons,
    longestWinStreak,
    seasonChampPool,
    seasonKda,
    seasonKp,
    seasonDmgShare,
    seasonFbPct,
    seasonSoloKills,
    teamSeasonKda,
    teamSeasonDpm,
    teamFastestAvg,
    teamChampPool,
    teamBlueWr,
    teamRedWr,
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
      const ctx = [
        pk.championName,
        pk.opponentTeamName ? `vs ${pk.opponentTeamName}` : null,
        pk.roundLabel,
      ]
        .filter(Boolean)
        .join(" • ");
      pushPlayerBadge(pk.playerKey, {
        recordId: "pentakills",
        scope,
        scopeLabel: prefix,
        timeframe: "single_game",
        divisionName,
        title: "Pentakill",
        label: `${prefix} · Pentakill`,
        valueDisplay: pk.championName,
        contextLine: [
          `${pk.kills}/${pk.deaths}/${pk.assists}`,
          pk.opponentTeamName ? `vs ${pk.opponentTeamName}` : null,
          pk.roundLabel,
        ]
          .filter(Boolean)
          .join(" • "),
        championName: pk.championName,
        tooltip: `${prefix}: Pentakill (${ctx})`,
        seriesKey: pk.seriesKey,
        divisionSlug,
      });
    }

    const playerCards: {
      card: SeasonRecordCard | null | undefined;
      timeframe: "single_game" | "season";
    }[] = [
      { card: rec.singleGameDpm, timeframe: "single_game" },
      { card: rec.singleGameKills, timeframe: "single_game" },
      { card: rec.singleGameSoloKills, timeframe: "single_game" },
      { card: rec.longestKillingSpree, timeframe: "single_game" },
      { card: rec.singleGameAssists, timeframe: "single_game" },
      { card: rec.singleGameCspm, timeframe: "single_game" },
      { card: rec.singleGameVspm, timeframe: "single_game" },
      { card: rec.singleGameGd15, timeframe: "single_game" },
      { card: rec.mostTurretDamage, timeframe: "single_game" },
      { card: rec.mostDamageMitigated, timeframe: "single_game" },
      { card: rec.mostCcScore, timeframe: "single_game" },
      { card: rec.mostObjectiveDamage, timeframe: "single_game" },
      { card: rec.mostWardsCleared, timeframe: "single_game" },
      { card: rec.objectiveSteals, timeframe: "season" },
      { card: rec.seasonChampPool, timeframe: "season" },
      { card: rec.seasonKda, timeframe: "season" },
      { card: rec.seasonKp, timeframe: "season" },
      { card: rec.seasonDmgShare, timeframe: "season" },
      { card: rec.seasonFbPct, timeframe: "season" },
      { card: rec.seasonSoloKills, timeframe: "season" },
    ];

    for (const { card, timeframe } of playerCards) {
      if (!card) continue;
      const tiedNames = [...new Set(card.holders.map((x) => x.name))];
      for (const h of card.holders) {
        if (!h.playerKey) continue;
        const contextLine =
          timeframe === "season"
            ? h.detail
            : [
                h.championName,
                h.opponentTeamName ? `vs ${h.opponentTeamName}` : null,
                h.roundLabel,
              ]
                .filter(Boolean)
                .join(" • ");
        pushPlayerBadge(h.playerKey, {
          recordId: card.id,
          scope,
          scopeLabel: prefix,
          timeframe,
          divisionName,
          title: card.title,
          label: `${prefix} · ${card.valueDisplay}`,
          valueDisplay: card.valueDisplay,
          contextLine: contextLine || undefined,
          championName: h.championName,
          tiedCount: tiedNames.length,
          tiedNames: tiedNames.length > 1 ? tiedNames : undefined,
          tooltip: `${prefix}: ${card.title} (${
            timeframe === "single_game" ? "Single Game" : "Season"
          } • ${card.valueDisplay})${contextLine ? ` • ${contextLine}` : ""}${
            tiedNames.length > 1 ? ` • Tied with: ${tiedNames.join(", ")}` : ""
          }`,
          seriesKey: h.seriesKey,
          divisionSlug,
        });
      }
    }

    const teamCards: {
      card: SeasonRecordCard | null | undefined;
      timeframe: "single_game" | "season";
    }[] = [
      { card: rec.fastestWin, timeframe: "single_game" },
      { card: rec.cleanestWin, timeframe: "single_game" },
      { card: rec.longestGame, timeframe: "single_game" },
      { card: rec.highestTeamKills, timeframe: "single_game" },
      { card: rec.mostTeamDragons, timeframe: "single_game" },
      { card: rec.mostTeamBarons, timeframe: "single_game" },
      { card: rec.mostTargetBanned, timeframe: "season" },
      { card: rec.longestWinStreak, timeframe: "season" },
      { card: rec.teamChampPool, timeframe: "season" },
      { card: rec.teamSeasonKda, timeframe: "season" },
      { card: rec.teamSeasonDpm, timeframe: "season" },
      { card: rec.teamFastestAvg, timeframe: "season" },
      { card: rec.teamBlueWr, timeframe: "season" },
      { card: rec.teamRedWr, timeframe: "season" },
    ];

    for (const { card, timeframe } of teamCards) {
      if (!card) continue;
      const tiedNames = [...new Set(card.holders.map((x) => x.name))];
      for (const h of card.holders) {
        if (!h.teamId) continue;
        const displayTitle =
          card.id === "longest_game" ? "Longest Victory" : card.title;
        const contextLine =
          card.id === "most_target_banned"
            ? [h.championName, h.detail].filter(Boolean).join(" • ")
            : [h.detail, h.roundLabel].filter(Boolean).join(" • ");
        pushTeamBadge(h.teamId, {
          recordId: card.id,
          scope,
          scopeLabel: prefix,
          timeframe,
          divisionName,
          title: displayTitle,
          label: `${prefix} · ${displayTitle}`,
          valueDisplay: card.valueDisplay,
          contextLine: contextLine || undefined,
          championName: h.championName,
          tiedCount: tiedNames.length,
          tiedNames: tiedNames.length > 1 ? tiedNames : undefined,
          tooltip: `${prefix}: ${displayTitle} (${
            timeframe === "single_game" ? "Single Game" : "Season"
          } • ${card.valueDisplay})${contextLine ? ` • ${contextLine}` : ""}${
            tiedNames.length > 1 ? ` • Tied with: ${tiedNames.join(", ")}` : ""
          }`,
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
