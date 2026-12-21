export type RunbackEdition = "champion" | "runner_up" | "standard";

export interface RunbackSuperlative {
  id: string;
  title: string;
  proof: string;
  iconKey: string;
  category: string;
}

export interface RunbackStatTile {
  label: string;
  value: string;
  subtext?: string;
}

export interface RunbackMoneyballStat {
  label: string;
  value: string;
  deltaText: string;
}

export interface RunbackBestGame {
  matchId: string;
  seriesKey: string;
  champion: string;
  kills: number;
  deaths: number;
  assists: number;
  win: boolean;
  roundLabel: string;
  gameNumber?: number;
  seriesGameCount?: number;
  opponentTeam: string;
  opponentTeamLogoUrl?: string | null;
  highlightLabel: string;
  isPopOffWorthy?: boolean;
}

export type RunbackHighlightKind =
  | "bloodiest"
  | "fastest"
  | "longest"
  | "clincher"
  | "comeback"
  | "decider"
  | "upset"
  | "clinical"
  | "quick"
  | "marathon"
  | "pentakill"
  | "multikill"
  | "deathless"
  | "solokills"
  | "steal"
  | "playmaking"
  | "damage"
  | "kp"
  | "laning"
  | "standout";

export interface RunbackRecordCalloutDetail {
  title: string;
  metricText: string;
  opponentTeam: string;
  opponentTeamLogoUrl?: string | null;
  seriesKey: string;
  roundLabel?: string;
  gameNumber?: number;
  seriesGameCount?: number;
  champions?: string[];
  kind: RunbackHighlightKind;
}

export interface RunbackSpotlightGame {
  seriesKey: string;
  roundLabel: string;
  gameNumber?: number;
  seriesGameCount?: number;
  opponentTeam: string;
  opponentTeamLogoUrl?: string | null;
  champions?: string[];
  scoreline: string;
  durationText?: string;
  tag: string;
}

export interface RunbackChampionPoolSummary {
  champions: { name: string; games: number; wins: number; winRate: number }[];
  bannedChamps?: { name: string; count: number; pct: number }[];
  comfortCallout?: string | null;
}

export interface RunbackFlashbackMeta {
  recordCallout?: string | null;
  recordCalloutDetail?: RunbackRecordCalloutDetail | null;
  recordCalloutDetails?: RunbackRecordCalloutDetail[];
  otherPlayerHighlights?: RunbackRecordCalloutDetail[];
  bestSeriesSummary?: string | null;
  extraSpotlightGames?: RunbackSpotlightGame[];
  championPoolSummary?: RunbackChampionPoolSummary | null;
  keyStatPills?: RunbackStatTile[];
}

export interface PlayerRunbackCardData {
  playerKey: string;
  urlKey?: string;
  isSub?: boolean;
  subTeamCount?: number;
  displayName: string;
  riotId: string;
  role: string;
  teamId: string | null;
  teamName: string;
  teamLogoUrl: string | null;
  teamPlacementLine?: string | null;
  divisionId: string;
  divisionName: string;
  divisionLogoUrl?: string | null;
  divisionThemeKey: string;
  leagueName: string;
  leagueLogoUrl?: string | null;
  seasonName: string;
  seasonSlug: string | null;
  cardNumber: number;
  divisionCardTotal: number;
  edition: RunbackEdition;
  editionLabel: string;
  isAllPro: "regular" | "playoffs" | "both" | null;
  scope: "regular_only" | "regular_and_playoffs";
  scopeLabel: string;
  playedRounds: number;
  totalApplicableRounds: number;
  qualified: boolean;
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  roleRating: number;
  roleRank: number;
  roleTotal: number;
  bestRoleRank?: number;
  bestRoleTotal?: number;
  bestRoleRating?: number;
  bestRoleStage?: "regular" | "playoffs" | "both" | "combined";
  signatureChampion: {
    name: string;
    games: number;
    wins: number;
    winRate: number;
  };
  secondarySignatureChampion?: {
    name: string;
    games: number;
    wins: number;
    winRate: number;
  } | null;
  superlative: RunbackSuperlative;
  secondarySuperlatives?: RunbackSuperlative[];
  coreStats: RunbackStatTile[];
  moneyballStat: RunbackMoneyballStat;
  bestGame: RunbackBestGame | null;
  flashback?: RunbackFlashbackMeta;
}

export interface TeamRunbackStarter {
  playerKey: string;
  displayName: string;
  role: string;
  qualified: boolean;
  signatureChampionName?: string | null;
}

export interface TeamRunbackSignatureGame {
  seriesKey: string;
  roundLabel: string;
  gameNumber?: number;
  seriesGameCount?: number;
  opponentTeam: string;
  opponentTeamLogoUrl?: string | null;
  champions?: string[];
  scoreline: string;
  durationText: string;
  tag: string;
}

export interface TeamRunbackCardData {
  teamId: string;
  teamName: string;
  logoUrl: string | null;
  divisionId: string;
  divisionName: string;
  divisionLogoUrl?: string | null;
  divisionThemeKey: string;
  leagueName: string;
  leagueLogoUrl?: string | null;
  seasonName: string;
  seasonSlug: string | null;
  seed: number | null;
  divisionTeamCount?: number;
  finalPlacementLabel: string;
  placementLine?: string;
  edition: RunbackEdition;
  editionLabel: string;
  scope: "regular_only" | "regular_and_playoffs";
  scopeLabel: string;
  seriesWins: number;
  seriesLosses: number;
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  avgGameMinutes: number;
  teamKda: number;
  starters: TeamRunbackStarter[];
  topChampions: { name: string; games: number; wins: number }[];
  superlative: RunbackSuperlative;
  secondarySuperlatives?: RunbackSuperlative[];
  coreStats: RunbackStatTile[];
  moneyballStat: RunbackMoneyballStat;
  signatureGame: TeamRunbackSignatureGame | null;
  flashback?: RunbackFlashbackMeta;
}

export interface DivisionSeasonRecords {
  longestGame: {
    durationSec: number;
    durationText: string;
    teamA: string;
    teamB: string;
    winner?: string | null;
    roundLabel: string;
    seriesKey: string;
    gameNumber?: number;
    seriesGameCount?: number;
    dragons: number;
    barons: number;
  } | null;
  fastestWin: {
    durationSec: number;
    durationText: string;
    winner: string;
    loser: string;
    roundLabel: string;
    seriesKey: string;
    gameNumber?: number;
    seriesGameCount?: number;
  } | null;
  bloodiestBrawl: {
    totalKills: number;
    teamA: string;
    teamB: string;
    scoreline: string;
    roundLabel: string;
    seriesKey: string;
    gameNumber?: number;
    seriesGameCount?: number;
  } | null;
  seasonTotals: {
    totalGames: number;
    totalDragons: number;
    totalBarons: number;
    totalPentakills: number;
    totalSteals: number;
    dFlashWinRate: number | null;
    fFlashWinRate: number | null;
    flashSampleGames: number;
  };
}

export interface DivisionRunbackBundle {
  divisionId: string;
  divisionName: string;
  divisionSlug: string;
  divisionThemeKey: string;
  records: DivisionSeasonRecords;
  players: PlayerRunbackCardData[];
  ineligiblePlayers: PlayerRunbackCardData[];
  teams: TeamRunbackCardData[];
}

export interface SeasonRunbackBundle {
  divisions: DivisionRunbackBundle[];
  allPlayers: PlayerRunbackCardData[];
  allIneligiblePlayers: PlayerRunbackCardData[];
  allTeams: TeamRunbackCardData[];
  isSeasonLikelyComplete: boolean;
  completionReason: string | null;
}
