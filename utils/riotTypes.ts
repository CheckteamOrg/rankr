export interface CompactRiotMatch {
  matchId: string;
  gameCreation: number;
  gameDuration: number; // seconds
  gameVersion?: string;
  queueId: number;
  win: boolean;
  championName: string;
  teamId: number; // 100 = Blue, 200 = Red
  teamPosition?: string;
  champLevel?: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  totalDamageDealtToChampions: number;
  totalDamageTaken?: number;
  damageSelfMitigated?: number;
  totalHealsOnTeammates?: number;
  totalDamageShieldedOnTeammates?: number;
  damageDealtToObjectives?: number;
  damageDealtToTurrets?: number;
  timeCCingOthers?: number;
  goldEarned: number;
  visionScore: number;
  wardsPlaced?: number;
  wardsKilled?: number;
  controlWardsBought?: number;
  teamKills: number;
  teamDamage: number;
  teamGold: number;
  opponentChampion?: string;
  goldDiff?: number;
  csDiff?: number;
  dmgDiff?: number;
  xpDiff?: number;
  soloKills?: number;
  firstBlood?: boolean;
  firstTower?: boolean;
  doubleKills?: number;
  tripleKills?: number;
  quadraKills?: number;
  pentaKills?: number;
  largestKillingSpree?: number;
  turretKills?: number;
  dragonKills?: number;
  baronKills?: number;
  teamDragons?: number;
  teamBarons?: number;
  teamHeralds?: number;
  teamVoidgrubs?: number;
  teamTowers?: number;
  bans?: string[];
  flashKey?: "D" | "F";
  goldDiff15?: number;
  teammatesPostLaneGdPerMin?: number;
  questionPings?: number;
  turretPlates?: number;
  objectivesStolen?: number;
  matchLabel?: string;
  isPlayoff?: boolean;
  teamName?: string;
}

export interface SyncedPlayerInput {
  playerKey: string;
  riotId: string;
  seasonId: string | null;
  divisionId: string | null;
  teamId: string | null;
  role: string | null;
}

export interface ChampionMasteryEntry {
  championName: string;
  championLevel: number;
  championPoints: number;
}

export interface SoloChampSummary {
  name: string;
  games: number;
  wins: number;
  winRate: number;
}

export type SoloChampsByRole = Record<string, SoloChampSummary[]>;
export type SoloRoleCounts = Record<string, number>;

export interface SyncedPlayerResult {
  player_key: string;
  riot_id: string;
  puuid: string | null;
  season_id: string | null;
  division_id: string | null;
  team_id: string | null;
  role: string | null;
  solo_tier: string | null;
  solo_rank: string | null;
  solo_lp: number | null;
  solo_wins: number | null;
  solo_losses: number | null;
  matches: CompactRiotMatch[];
  mastery_top4?: ChampionMasteryEntry[];
  solo_top_prio_by_role?: Record<string, string | null>;
  solo_champs_by_role?: SoloChampsByRole;
  solo_role_counts?: SoloRoleCounts;
  deep_synced_at?: string | null;
  sync_error: string | null;
  synced_at: string;
}
