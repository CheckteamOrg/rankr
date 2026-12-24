import type { LeagueRole, RosterSlot } from "@/utils/roles";

export interface Profile {
  id: string;
  discord_id: string | null;
  username: string;
  avatar_url: string | null;
  backup_avatar_url?: string | null;
  is_admin: boolean;
  is_banned?: boolean;
  ban_reason?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AppSettings {
  id: number;
  maintenance_mode: boolean;
  maintenance_message: string;
  require_allowlist: boolean;
  stats_notice?: string | null;
  updated_at: string;
}

export interface AllowedDiscordUser {
  discord_id: string;
  label: string | null;
  added_by: string | null;
  created_at: string;
}

export interface League {
  id: string;
  name: string;
  short_name: string | null;
  slug: string;
  logo_url: string | null;
  theme_key: string | null;
  require_allowlist?: boolean;
  created_at: string;
}

export interface LeagueOperator {
  id: string;
  league_id: string;
  discord_id: string;
  label: string | null;
  added_by: string | null;
  created_at: string;
}

export interface LeagueAllowedUser {
  id: string;
  league_id: string;
  discord_id: string;
  label: string | null;
  added_by: string | null;
  created_at: string;
}

export interface TeamCaptain {
  id: string;
  team_id: string;
  discord_id: string;
  label: string | null;
  added_by: string | null;
  created_at: string;
}

export interface SeasonMatch {
  id: string;
  season_id: string;
  division_id: string | null;
  stage: "regular" | "playoffs";
  round_number: number;
  round_label: string;
  best_of: number;
  team_a_id: string | null;
  team_b_id: string | null;
  game1_blue_team_id?: string | null;
  scheduled_at: string | null;
  status: "scheduled" | "live" | "completed";
  bracket_slot_id: string | null;
  team_a_score?: number | null;
  team_b_score?: number | null;
  winner_team_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TournamentCode {
  id: string;
  match_id: string;
  game_number: number;
  code: string;
  provider: "placeholder" | "riot_tournament_v5";
  riot_tournament_id: string | null;
  status: "generated" | "used" | "completed" | "superseded";
  riot_game_id: string | null;
  superseded_at?: string | null;
  ingested_at?: string | null;
  ingest_error?: string | null;
  created_by: string | null;
  created_at: string;
}

export interface SeasonConfigBackup {
  id: string;
  season_id: string;
  division_id: string | null;
  backup_type: "schedule" | "playoff_bracket";
  label: string | null;
  payload: unknown;
  created_by: string | null;
  created_at: string;
}

export type SeasonRosterType = "draft" | "premade";
export type SeasonStructure =
  | "regular_playoffs"
  | "regular_only"
  | "bracket_only";
export type RegularSeasonFormat = "round_robin" | "swiss";
export type SwissTiebreaker = "buchholz" | "game_diff" | "h2h";
export interface SwissConfig {
  winsToQualify?: number | null;
  lossesToEliminate?: number | null;
  totalRounds?: number | null;
  tiebreaker?: SwissTiebreaker;
  elimPromoBestOf?: number | null;
}
export interface SeasonEnabledFeatures {
  content: boolean;
  schedules: boolean;
  standings: boolean;
  scouting: boolean;
  playerStats: boolean;
  pickems?: boolean;
}
export type PlayoffBracketFormat =
  | "4-team"
  | "6-team"
  | "8-team"
  | "4-team-double"
  | "6-team-double"
  | "8-team-double";

export interface PlayoffBracketSeedSlot {
  seed: number;
  teamId: string;
  teamName: string;
  logoUrl?: string | null;
}

export interface PlayoffBracketMatchSlot {
  id: string;
  label: string;
  roundLabel: string;
  roundOrder: number;
  bracketSide?: "upper" | "lower" | "grand_finals";
  teamASeed?: number | null;
  teamAId?: string | null;
  teamBSeed?: number | null;
  teamBId?: string | null;
  sourceMatchA?: string | null;
  sourceMatchB?: string | null;
  loserSourceMatchA?: string | null;
  loserSourceMatchB?: string | null;
}

export interface DivisionPlayoffBracket {
  format: PlayoffBracketFormat;
  seeds: PlayoffBracketSeedSlot[];
  matches: PlayoffBracketMatchSlot[];
  updatedAt?: string;
}

export type SeasonPlayoffBrackets = Record<string, DivisionPlayoffBracket>;

export interface StatsWeekGroup {
  label: string;
  stage: "regular" | "playoffs";
  rounds: number[];
  divisionId?: string | null;
}

export interface Season {
  id: string;
  league_id: string;
  name: string;
  slug: string;
  theme_key?: string | null;
  is_active: boolean;
  is_archived?: boolean;
  runback_enabled?: boolean;
  stats_frozen_at?: string | null;
  stats_rating_version?: string | null;
  roster_type?: SeasonRosterType | null;
  season_structure?: SeasonStructure | null;
  regular_season_format?: RegularSeasonFormat | null;
  swiss_config?: SwissConfig | null;
  fearless_draft?: boolean | null;
  default_best_of?: number | null;
  stats_provider?: "google_sheet" | "supabase_native" | "none" | null;
  riot_tournament_id?: string | null;
  stats_sheet_id?: string | null;
  stats_sheet_gids?: string[] | null;
  stats_playoff_gids?: string[] | null;
  stats_schedule_gid?: string | null;
  regular_season_rounds?: number | null;
  stats_round_label?: string | null;
  stats_week_groups?: StatsWeekGroup[] | null;
  stats_notice?: string | null;
  stats_credits_label?: string | null;
  stats_credits_url?: string | null;
  stats_credits_attribution?: string | null;
  playoff_brackets?: SeasonPlayoffBrackets | null;
  enabled_features?: Partial<SeasonEnabledFeatures> | null;
  created_at: string;
  leagues?: Pick<
    League,
    "id" | "name" | "short_name" | "slug" | "logo_url" | "theme_key"
  >;
}

export interface MatchDraftRow {
  game_id: string;
  season_id: string | null;
  blue_team: string;
  red_team: string;
  blue_bans: string[];
  red_bans: string[];
  blue_picks: string[];
  red_picks: string[];
  source_url: string | null;
  updated_at?: string;
}

export type ThemeScope = "league" | "season" | "division";

export interface DivisionTheme {
  key: string;
  league_id?: string | null;
  scope?: ThemeScope;
  name: string;
  primary_color: string;
  secondary_color: string;
  accent_text_color: string;
  default_logo_url: string | null;
  created_at?: string;
}

export interface Division {
  id: string;
  season_id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  theme_key: string | null;
  created_at: string;
}

export interface Edition {
  id: string;
  season_id: string;
  name: string;
  slug: string;
  sort_order: number;
  is_open: boolean;
  is_archived?: boolean;
  is_players_only?: boolean;
  is_graded?: boolean;
  created_at: string;
}

export type RankingType = "team" | "player" | "champion_pool";

export type CreateContentType = RankingType | "blog";

export type BlogStatus = "draft" | "published";

export type TierPresetKey = "standard" | "draft_day" | "custom";

export type TierVariant =
  | "standard_overall"
  | "standard_split"
  | "draft_day_overall"
  | "draft_day_split";

export interface SeasonPlayer {
  id: string;
  season_id: string;
  division_id: string | null;
  team_id: string | null;
  role: LeagueRole;
  name: string;
  is_captain: boolean;
  is_active: boolean;
  created_at: string;
}

export interface PlayerTierItem {
  id: string;
  name: string;
  role: LeagueRole;
  division_id?: string | null;
  team_name?: string | null;
  team_logo_url?: string | null;
  is_captain?: boolean;
}

export interface TierRowData {
  id: string;
  label: string;
  color: string;
  commentary: string;
  players: PlayerTierItem[];
}

export interface TierSectionData {
  role: LeagueRole | "all";
  tiers: TierRowData[];
}

export interface PlayerTierListPayload {
  preset: TierPresetKey;
  splitByRole: boolean;
  sections: TierSectionData[];
}

export interface Team {
  id: string;
  season_id: string;
  division_id: string | null;
  name: string;
  captain: string | null;
  logo_url: string | null;
  roster: (string | RosterSlot)[];
  default_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface RankingOverlay {
  id: string;
  url: string;
  x: number;
  y: number;
  width: number;
}

export interface Ranking {
  id: string;
  user_id: string;
  season_id: string | null;
  division_id: string | null;
  edition_id: string | null;
  ranking_type?: RankingType;
  tier_variant?: TierVariant | null;
  tier_data?: PlayerTierListPayload | null;
  title: string | null;
  author_notes: string;
  overlays?: RankingOverlay[];
  status: "draft" | "published";
  preview_token?: string | null;
  published_at: string | null;
  league_name_snapshot?: string | null;
  season_name_snapshot?: string | null;
  division_name_snapshot?: string | null;
  division_logo_snapshot?: string | null;
  division_theme_snapshot?: string | null;
  edition_name_snapshot?: string | null;
  created_at: string;
  updated_at: string;
  profiles?: Pick<Profile, "id" | "username" | "avatar_url" | "backup_avatar_url">;
  seasons?: Pick<Season, "id" | "name" | "slug"> | null;
  divisions?: Pick<Division, "id" | "name" | "slug" | "logo_url" | "theme_key"> | null;
  editions?: Pick<Edition, "id" | "name" | "slug" | "sort_order" | "is_open" | "is_archived" | "is_players_only" | "is_graded"> | null;
}

export interface RankingEntry {
  id: string;
  ranking_id: string;
  team_id: string | null;
  rank: number;
  previous_rank: number | null;
  rank_change: number | null;
  commentary: string;
  team_name_snapshot: string;
  team_logo_snapshot: string | null;
  roster_snapshot: (string | RosterSlot)[];
  created_at: string;
}

export interface Blog {
  id: string;
  user_id: string;
  author_name: string | null;
  title: string;
  subtitle: string | null;
  banner_url: string | null;
  content: string;
  season_id: string | null;
  season_name_snapshot: string | null;
  league_name_snapshot: string | null;
  status: BlogStatus;
  preview_token?: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  profiles?: Pick<Profile, "id" | "username" | "avatar_url" | "backup_avatar_url"> | null;
  seasons?: Pick<Season, "id" | "name" | "slug" | "leagues"> | null;
}

export interface ChampionPoolTierItem {
  championId: string;
  name: string;
  isBlindable?: boolean;
}

export interface ChampionTierRowData {
  id: string;
  label: string;
  color: string;
  commentary: string;
  champions: ChampionPoolTierItem[];
}

export interface ChampionRoleSection {
  role: LeagueRole;
  preset: TierPresetKey;
  tiers: ChampionTierRowData[];
}

export interface ChampionPoolPayload {
  version: 1;
  title: string;
  generalNotes?: string;
  roles: Partial<Record<LeagueRole, ChampionRoleSection>>;
}

export interface EncryptedChampionPoolRecord {
  id: string;
  user_id: string;
  encrypted_payload: string;
  encryption_salt: string;
  encryption_iv: string;
  encryption_version: number;
  created_at: string;
  updated_at: string;
}

export interface LeagueCaster {
  id: string;
  league_id: string;
  discord_id: string;
  label: string | null;
  added_by: string | null;
  created_at: string;
}

export type BroadcastScene =
  | "hidden"
  | "overview"
  | "lanes"
  | "draft"
  | "standings";

export interface BroadcastSceneConfig {
  laneFocus?: "all" | "top" | "jungle" | "mid" | "bot" | "support";
  standingsView?: "table" | "bracket";
  statsStage?: "regular" | "playoffs";
  backdrop?: "transparent" | "rankr";
  subbedOut?: string[];
}

export interface BroadcastGuestPass {
  id: string;
  league_id: string | null;
  label: string;
  token_prefix: string;
  created_by: string | null;
  expires_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
  access_path?: string | null;
}

export interface BroadcastChannel {
  id: string;
  slug: string;
  title: string;
  owner_id: string | null;
  guest_pass_id?: string | null;
  league_id: string | null;
  season_id: string | null;
  division_id: string | null;
  team_a_id: string | null;
  team_b_id: string | null;
  best_of: number;
  round_label: string | null;
  active_scene: BroadcastScene;
  scene_config: BroadcastSceneConfig | null;
  is_shared?: boolean;
  is_match_locked?: boolean;
  created_at: string;
  updated_at: string;
}

export type PickemLockMode = "per_match" | "per_round" | "preseason";

export interface PickemScoringRules {
  matchWinner: number;
  exactSeriesScore: number;
  bracketRoundPoints: number[];
}

export interface PickemConfig {
  season_id: string;
  match_pickems_enabled: boolean;
  bracket_enabled: boolean;
  crystal_ball_enabled: boolean;
  lock_mode: PickemLockMode;
  preseason_lock_at: string | null;
  bracket_lock_at: string | null;
  scoring_rules: PickemScoringRules;
  manual_locked_rounds: number[];
  manual_locked_match_ids: string[];
  require_allowlist: boolean;
  show_prelock_split: boolean;
  min_entries_for_split: number;
  crystal_ball_finalized_at: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PickemMatchPick {
  id: string;
  season_id: string;
  division_id: string | null;
  match_id: string;
  user_id: string;
  picked_team_id: string;
  picked_score_a: number | null;
  picked_score_b: number | null;
  created_at: string;
  updated_at: string;
}

export interface PickemBracketSlotPick {
  winnerTeamId: string;
  loserTeamId?: string | null;
  seriesScore?: string | null;
}

export interface PickemBracketPick {
  id: string;
  season_id: string;
  division_scope: string;
  user_id: string;
  picks: Record<string, PickemBracketSlotPick>;
  champion_team_id: string | null;
  created_at: string;
  updated_at: string;
}

export type CrystalBallCategory =
  | "standings"
  | "team"
  | "player_stat"
  | "champion_meta"
  | "award";

export type CrystalBallAnswerType =
  | "team"
  | "player"
  | "champion"
  | "standings_rank";

export type CrystalBallMetricKey =
  | "final_rank_1"
  | "final_rank_2"
  | "final_rank_3"
  | "final_rank_4"
  | "final_rank_5"
  | "final_rank_6"
  | "final_rank_7"
  | "final_rank_8"
  | "champion"
  | "team_fastest_avg_game"
  | "team_longest_avg_game"
  | "team_most_kills_pg"
  | "team_fewest_deaths_pg"
  | "team_highest_fb_pct"
  | "team_most_unique_champs"
  | "team_highest_dpm"
  | "team_highest_kda"
  | "team_highest_avg_rating"
  | "highest_rankr_rating"
  | "highest_kda"
  | "highest_dpm"
  | "highest_cspm"
  | "highest_vspm"
  | "highest_gpm"
  | "highest_kp_pct"
  | "highest_turret_dpm"
  | "highest_objective_dpm"
  | "highest_cc_pm"
  | "highest_gd15"
  | "most_solo_kills_pg"
  | "most_kills_pg"
  | "most_assists_pg"
  | "most_unique_champs"
  | "highest_fb_pct"
  | "gets_pentakill"
  | "most_picked_champ"
  | "most_banned_champ"
  | "highest_presence_champ"
  | "highest_wr_champ";

export interface CrystalBallPointsConfig {
  exact?: number;
  podium?: [number, number, number];
  anyMatch?: number;
}

export interface CrystalBallManualAnswer {
  /** Single winner value or array of tied winner values */
  winners?: string[];
  /** Optional 1st / 2nd / 3rd tiers (each tier may have tied values) */
  podium?: [string[], string[], string[]];
  /** Optional display label override */
  displayLabel?: string;
}

export interface CrystalBallQuestion {
  id: string;
  season_id: string;
  division_id: string | null;
  sort_order: number;
  category: CrystalBallCategory;
  prompt: string;
  answer_type: CrystalBallAnswerType;
  stat_metric: CrystalBallMetricKey | null;
  role_filter: "Top" | "Jungle" | "Mid" | "Bot" | "Support" | null;
  points_config: CrystalBallPointsConfig;
  manual_answer: CrystalBallManualAnswer | null;
  is_locked: boolean;
  created_at: string;
  updated_at: string;
}

export interface CrystalBallPick {
  id: string;
  season_id: string;
  question_id: string;
  user_id: string;
  picked_value: string;
  picked_label_snapshot: string;
  created_at: string;
  updated_at: string;
}
