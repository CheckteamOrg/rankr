export interface MatchHubTeamStatInfo {
  teamId: string;
  wins: number;
  losses: number;
  seed: number | null;
}

export interface MatchHubPlayerKeyMap {
  [nameLower: string]: string;
}

export interface MatchHubSeriesGame {
  gameId: string;
  gameNumber: number;
  winnerTeam: string;
  teamASide: "Blue" | "Red";
  teamAKills: number;
  teamBKills: number;
  durationSec: number;
  teamAChamps: string[];
  teamBChamps: string[];
}

export interface MatchHubPlayedSeries {
  seriesKey: string;
  matchLabel: string;
  roundLabel: string;
  roundOrder: number;
  teamA: string;
  teamB: string;
  teamAWins: number;
  teamBWins: number;
  isPlayoffs: boolean;
  gamesCount: number;
  avgDurationSec: number;
  teamAKills: number;
  teamBKills: number;
  teamAChamps: string[];
  teamBChamps: string[];
  teamASide: "Blue" | "Red" | null;
  games?: MatchHubSeriesGame[];
  isManualResult?: boolean;
}
