import type { RegularSeasonFormat, SwissConfig } from "@/types/database";
import type {
  AggregatedPlayerStats,
  AggregatedTeamStats,
  FrozenRatingsMatrix,
} from "@/utils/riotStatsAggregation";
import type { WeeklySpotlightBucket } from "@/utils/weeklySpotlight";

export interface DraftRecord {
  blueTeam: string;
  redTeam: string;
  blueBans: string[];
  redBans: string[];
  bluePicks: string[];
  redPicks: string[];
  bans: string[];
  sourceUrl: string;
}

export interface UnrosteredSheetPlayer {
  riotId: string;
  teamName: string;
  teams?: { teamName: string; games: number }[];
  role: string;
  roles?: string[];
  games: number;
}

export interface IncompleteDataGame {
  gameId: string;
  matchLabel: string;
  issues: string[];
}

export interface DraftIntegrityIssue {
  gameId: string;
  matchLabel: string;
  issue: string;
}

export interface PlayoffSeriesMatchup {
  seriesKey: string;
  matchLabel: string;
  roundLabel: string;
  roundOrder: number;
  divisionId: string;
  teamADivisionId?: string | null;
  teamBDivisionId?: string | null;
  isCrossDivision?: boolean;
  teamAId: string | null;
  teamAName: string;
  teamALogoUrl: string | null;
  teamASeed: number | null;
  teamAWins: number;
  teamBId: string | null;
  teamBName: string;
  teamBLogoUrl: string | null;
  teamBSeed: number | null;
  teamBWins: number;
  winnerTeamName: string | null;
  gamesCount: number;
  isManualResult?: boolean;
}

export interface SheetSyncSummary {
  players: AggregatedPlayerStats[];
  subPlayers: AggregatedPlayerStats[];
  teams: AggregatedTeamStats[];
  unrosteredPlayers: UnrosteredSheetPlayer[];
  missingDraftGames: { gameId: string; matchLabel: string }[];
  incompleteDataGames: IncompleteDataGame[];
  draftIntegrityIssues: DraftIntegrityIssue[];
  activeOverrideGameIds?: string[];
  bouncedBackGameIds?: string[];
  frozenAt?: string | null;
  frozenRatingVersion?: string | null;
  frozenRatings?: FrozenRatingsMatrix;
  frozenWeeklySpotlightsByDiv?: Record<string, WeeklySpotlightBucket[]>;
  playoffSeries: PlayoffSeriesMatchup[];
  fetchedAt: string;
  rowCount: number;
  matchCount: number;
}

export interface SheetSourceConfig {
  seasonId?: string | null;
  seasonSlug?: string | null;
  provider?: "google_sheet" | "supabase_native" | "none" | null;
  sheetId?: string | null;
  gids?: string[] | null;
  playoffGids?: string[] | null;
  scheduleGid?: string | null;
  regularSeasonRounds?: number | null;
  regularSeasonFormat?: RegularSeasonFormat | null;
  swissConfig?: SwissConfig | null;
  fearlessDraft?: boolean;
  creditsLabel?: string | null;
  creditsUrl?: string | null;
  creditsAttribution?: string | null;
  bypassCache?: boolean;
  /** When true, bypasses any frozen snapshot to compute live stats (used when freezing). */
  skipFrozen?: boolean;
}

export interface LeagueGamePlayerRow {
  playerName: string;
  displayName: string;
  teamName: string;
  role: string;
  champion: string;
  side: "Blue" | "Red";
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  gold: number;
  damageDealt: number;
  visionScore: number;
  goldDiff: number | null;
  goldDiff15?: number;
  soloKills?: number;
  firstBlood?: boolean;
  turretPlates?: number;
}

export interface LeagueGameDetail {
  gameId: string;
  seriesKey: string;
  matchLabel: string;
  roundLabel: string;
  gameDuration: number;
  blueTeam: string;
  redTeam: string;
  winnerTeam: string;
  blueKills: number;
  blueDeaths: number;
  blueAssists: number;
  blueDragons: number;
  blueBarons: number;
  redKills: number;
  redDeaths: number;
  redAssists: number;
  redDragons: number;
  redBarons: number;
  draft: DraftRecord | null;
  players: LeagueGamePlayerRow[];
}

export interface LeagueSeriesDetail {
  seriesKey: string;
  matchLabel: string;
  roundLabel: string;
  teamA: string;
  teamB: string;
  teamAWins: number;
  teamBWins: number;
  games: LeagueGameDetail[];
  isManualResult?: boolean;
}

/** @deprecated Use LeagueGamePlayerRow */
export type ScdlGamePlayerRow = LeagueGamePlayerRow;
/** @deprecated Use LeagueGameDetail */
export type ScdlGameDetail = LeagueGameDetail;
/** @deprecated Use LeagueSeriesDetail */
export type ScdlSeriesDetail = LeagueSeriesDetail;
