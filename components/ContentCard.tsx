import Link from "next/link";
import { Award, User } from "lucide-react";
import { TeamGroupIcon } from "@/components/TeamGroupIcon";
import { UserAvatar } from "@/components/UserAvatar";
import { resolveEffectiveTheme } from "@/utils/themes";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import { getLeaguePrefix, unwrap, type MaybeArray } from "@/utils/formatters";
import type {
  PlayerTierListPayload,
  RankingType,
  TierVariant,
} from "@/types/database";

export { getLeaguePrefix };

export interface ContentCardData {
  id: string;
  title: string | null;
  ranking_type?: RankingType;
  tier_variant?: TierVariant | string | null;
  tier_data?: PlayerTierListPayload | unknown;
  division_id?: string | null;
  published_at: string | null;
  league_name_snapshot?: string | null;
  season_name_snapshot?: string | null;
  division_name_snapshot?: string | null;
  division_logo_snapshot?: string | null;
  division_theme_snapshot?: string | null;
  edition_name_snapshot?: string | null;
  profiles?: MaybeArray<{
    username: string;
    avatar_url: string | null;
    backup_avatar_url?: string | null;
  }>;
  seasons?: MaybeArray<{
    name: string;
    slug?: string;
    theme_key?: string | null;
    leagues?: MaybeArray<{
      name?: string;
      short_name?: string | null;
      slug?: string;
      logo_url?: string | null;
      theme_key?: string | null;
    }>;
  }>;
  divisions?: MaybeArray<{
    name: string;
    slug?: string;
    logo_url: string | null;
    theme_key?: string | null;
  }>;
  editions?: MaybeArray<{ name: string }>;
  ranking_entries?: MaybeArray<{
    rank: number;
    team_name_snapshot: string | null;
    teams?: MaybeArray<{ name: string; logo_url: string | null }>;
  }>;
}

export type ContentCardLayout = "grid" | "list";

const NEW_WINDOW_MS = 48 * 60 * 60 * 1000;

export function ContentCard({
  ballot,
  layout = "grid",
}: {
  ballot: ContentCardData;
  layout?: ContentCardLayout;
}) {
  const profile = unwrap(ballot.profiles);
  const season = unwrap(ballot.seasons);
  const league = unwrap(season?.leagues);
  const division = unwrap(ballot.divisions);
  const edition = unwrap(ballot.editions);

  const isPlayer = ballot.ranking_type === "player";
  const hasDivision = Boolean(
    ballot.division_id || division?.name || ballot.division_name_snapshot
  );
  const divLogo = division?.logo_url ?? ballot.division_logo_snapshot;
  const displayLogo = hasDivision ? divLogo : league?.logo_url ?? null;
  const divName = division?.name ?? ballot.division_name_snapshot ?? "Division";
  const edName = edition?.name ?? ballot.edition_name_snapshot ?? "Edition";
  const sName = season?.name ?? ballot.season_name_snapshot ?? "";
  const leaguePrefix = getLeaguePrefix(league, ballot.league_name_snapshot);
  const leagueSeasonLabel = `${leaguePrefix ? `${leaguePrefix}: ` : ""}${sName}`;
  const isNew =
    !!ballot.published_at &&
    Date.now() - new Date(ballot.published_at).getTime() < NEW_WINDOW_MS;
  const newBadge = isNew ? (
    <span aria-label="New" className="retro-new-badge">
      {["N", "E", "W", "!"].map((ch, i) => (
        <span
          key={i}
          style={{ animationDelay: `${i * 0.12}s` }}
          className="retro-new-letter"
        >
          {ch}
        </span>
      ))}
    </span>
  ) : null;

  const publishedDate = ballot.published_at
    ? new Date(ballot.published_at).toLocaleDateString("en-US", {
        timeZone: "America/New_York",
      })
    : null;

  const resolvedTheme = resolveEffectiveTheme({
    divisionThemeKey: hasDivision
      ? division?.theme_key ?? ballot.division_theme_snapshot
      : ballot.division_theme_snapshot,
    seasonThemeKey: season?.theme_key,
    leagueThemeKey: league?.theme_key,
  });

  const cardStyle: React.CSSProperties = {
    borderLeftWidth: "3px",
    borderLeftColor: resolvedTheme.primary_color,
    backgroundImage: `linear-gradient(110deg, ${resolvedTheme.primary_color}5c 0%, ${resolvedTheme.primary_color}26 46%, rgba(18, 22, 21, 0.92) 100%)`,
  };

  if (layout === "list") {
    const top3Teams = !isPlayer
      ? [...(Array.isArray(ballot.ranking_entries) ? ballot.ranking_entries : [])]
          .sort((a, b) => a.rank - b.rank)
          .slice(0, 3)
          .map((e) => {
            const t = unwrap(e.teams);
            return {
              rank: e.rank,
              name: t?.name ?? e.team_name_snapshot ?? "Team",
              logoUrl: t?.logo_url ?? null,
            };
          })
      : [];

    const playerConfigPreview = isPlayer
      ? (() => {
          const td = ballot.tier_data as PlayerTierListPayload | null | undefined;
          const presetLabel =
            td?.preset === "draft_day" ||
            ballot.tier_variant === "draft_day_overall" ||
            ballot.tier_variant === "draft_day_split"
              ? "Draft Day"
              : "Standard";
          const isSplit =
            typeof td?.splitByRole === "boolean"
              ? td.splitByRole
              : ballot.tier_variant === "standard_split" ||
                ballot.tier_variant === "draft_day_split";
          const populatedRoles =
            isSplit && Array.isArray(td?.sections)
              ? td.sections
                  .filter(
                    (sec) =>
                      sec.role !== "all" &&
                      sec.tiers.some((t) => t.players.length > 0)
                  )
                  .map((sec) => getRoleMeta(sec.role as LeagueRole))
              : [];
          return {
            presetLabel,
            splitLabel: isSplit ? "Split Roles" : "Overall",
            populatedRoles,
          };
        })()
      : null;

    const hasPreview = top3Teams.length > 0 || Boolean(playerConfigPreview);

    return (
      <Link
        href={
          ballot.ranking_type === "player"
            ? `/tierlist/${ballot.id}`
            : `/rankings/${ballot.id}`
        }
        prefetch={false}
        style={cardStyle}
        className="xp-panel relative overflow-hidden px-3 py-2.5 hover:brightness-110 transition flex flex-col gap-2.5 lg:grid lg:grid-cols-[148px_145px_auto_minmax(0,1fr)_auto] lg:items-center lg:gap-3"
      >
        {newBadge}
        {/* Mobile/Tablet top row / Desktop Col 1 + Col 2 */}
        <div className="flex items-center gap-3 min-w-0 lg:contents">
          <div className="w-36 sm:w-40 lg:w-full shrink-0 flex items-center gap-2 px-2 py-1.5 rounded bg-black/25 border border-white/10 min-w-0">
            <UserAvatar
              src={profile?.avatar_url}
              backupSrc={profile?.backup_avatar_url}
              alt={profile?.username ?? "Author"}
              sizeClass="w-8 h-8"
              iconClass="w-4 h-4"
              width={32}
              height={32}
              loading="lazy"
            />
            <span className="text-sm sm:text-[15px] font-bold text-[#f0c020] truncate">
              {profile?.username ?? "Unknown"}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="flex items-center gap-1.5 min-w-0">
                <span className="wow-heading text-base font-bold text-[#f0ede0] leading-tight truncate">
                  {isPlayer ? "Player Tier List" : "Power Ranking"}
                </span>
              </span>
              {hasPreview && (
                <div className="hidden md:flex lg:hidden items-center gap-1.5 shrink-0">
                  {top3Teams[0] && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-1 rounded bg-black/30 border border-white/10 text-[11px] font-bold text-[#f0ede0]">
                      <span className="text-[#f0c020]">#1</span>
                      {top3Teams[0].logoUrl && (
                        <img
                          src={top3Teams[0].logoUrl}
                          alt={top3Teams[0].name}
                          width={16}
                          height={16}
                          className="w-4 h-4 object-contain shrink-0"
                        />
                      )}
                      <span className="whitespace-nowrap">
                        {top3Teams[0].name}
                      </span>
                    </span>
                  )}
                  {playerConfigPreview && (
                    <span className="inline-flex items-center px-2 py-1 rounded bg-black/30 border border-white/10 text-[11px] font-bold text-[#f0c020] whitespace-nowrap">
                      {playerConfigPreview.presetLabel} Tiers
                    </span>
                  )}
                </div>
              )}
              <div className="flex items-center gap-1.5 shrink-0 lg:hidden">
                {displayLogo ? (
                  <img
                    src={displayLogo}
                    alt={hasDivision ? divName : league?.name ?? sName}
                    width={20}
                    height={20}
                    className="w-5 h-5 object-contain shrink-0"
                  />
                ) : (
                  <Award className="w-4 h-4 text-[#7cd438] shrink-0" />
                )}
                <span
                  title={isPlayer ? "Player Tier List" : "Team Power Ranking"}
                  className="w-5 h-5 rounded bg-[#2a2210] border border-[#c89b3c]/70 inline-flex items-center justify-center shrink-0"
                >
                  {isPlayer ? (
                    <User className="w-3 h-3 text-[#f0c020]" />
                  ) : (
                    <TeamGroupIcon className="w-3 h-3 text-[#f0c020]" />
                  )}
                </span>
              </div>
            </div>
            {(hasDivision || isPlayer) && (
              <div
                style={{ color: resolvedTheme.accent_text_color }}
                className="text-xs font-bold truncate"
              >
                {hasDivision ? divName : "All Divisions"}
              </div>
            )}
            <div className="lg:hidden text-[11px] text-[#c7c5b8] truncate">
              {edName} •{" "}
              <span className="text-[#a6a89e]">{leagueSeasonLabel}</span>
            </div>
          </div>
        </div>

        {/* Desktop Col 3: Logo + Type + Season (auto width, never truncates) */}
        <div className="hidden lg:flex items-center gap-2 shrink-0">
          {displayLogo ? (
            <img
              src={displayLogo}
              alt={hasDivision ? divName : league?.name ?? sName}
              width={24}
              height={24}
              className="w-6 h-6 object-contain shrink-0"
            />
          ) : (
            <Award className="w-5 h-5 text-[#7cd438] shrink-0" />
          )}
          <span
            title={isPlayer ? "Player Tier List" : "Team Power Ranking"}
            className="w-6 h-6 rounded bg-[#2a2210] border border-[#c89b3c]/70 inline-flex items-center justify-center shrink-0"
          >
            {isPlayer ? (
              <User className="w-3.5 h-3.5 text-[#f0c020]" />
            ) : (
              <TeamGroupIcon className="w-3.5 h-3.5 text-[#f0c020]" />
            )}
          </span>
          <div className="whitespace-nowrap">
            <div className="text-xs font-semibold text-[#c7c5b8]">
              {edName}
            </div>
            <div className="text-[11px] text-[#a6a89e]">
              {leagueSeasonLabel}
            </div>
          </div>
        </div>

        {/* Desktop Col 4: Top 3 / Tier List Config Preview (centered; collapses to #1 / compact at lg) */}
        <div className="hidden lg:flex items-center justify-center gap-1.5 min-w-0">
          {hasPreview && (
            <>
              {top3Teams.map((t, idx) => (
                <span
                  key={t.rank}
                  className={`${
                    idx === 0 ? "inline-flex" : "hidden xl:inline-flex"
                  } items-center gap-1 px-1.5 py-1 rounded bg-black/30 border border-white/10 text-[11px] font-bold text-[#f0ede0]`}
                >
                  <span className="text-[#f0c020]">#{t.rank}</span>
                  {t.logoUrl && (
                    <img
                      src={t.logoUrl}
                      alt={t.name}
                      width={16}
                      height={16}
                      loading="lazy"
                      decoding="async"
                      className="w-4 h-4 object-contain shrink-0"
                    />
                  )}
                  <span className="whitespace-nowrap">{t.name}</span>
                </span>
              ))}
              {playerConfigPreview && (
                <>
                  <span className="inline-flex items-center px-2 py-1 rounded bg-black/30 border border-white/10 text-[11px] font-bold text-[#f0c020] whitespace-nowrap">
                    {playerConfigPreview.presetLabel} Tiers
                  </span>
                  <span className="inline-flex items-center gap-2 px-2 py-1 rounded bg-black/30 border border-white/10 text-[11px] font-semibold text-[#c7c5b8] whitespace-nowrap">
                    {playerConfigPreview.splitLabel === "Overall" ? (
                      <span>All Roles Combined</span>
                    ) : playerConfigPreview.populatedRoles.length === 5 ? (
                      <span>All Roles Split</span>
                    ) : playerConfigPreview.populatedRoles.length > 0 ? (
                      playerConfigPreview.populatedRoles.map((r) => (
                        <span
                          key={r.key}
                          className="inline-flex items-center gap-1"
                        >
                          <img
                            src={r.icon}
                            alt={r.label}
                            width={14}
                            height={14}
                            loading="lazy"
                            decoding="async"
                            className="w-3.5 h-3.5 object-contain shrink-0"
                          />
                          <span>{r.label}</span>
                        </span>
                      ))
                    ) : (
                      <span>Split Roles</span>
                    )}
                  </span>
                </>
              )}
            </>
          )}
        </div>

        {/* Footer / Right Column */}
        <div className="flex items-center justify-end pt-2 lg:pt-0 border-t lg:border-t-0 border-white/10 text-[11px] shrink-0">
          <span className="text-[#a6a89e] whitespace-nowrap">
            {publishedDate ? `Published ${publishedDate}` : ""}
          </span>
        </div>
      </Link>
    );
  }

  return (
    <Link
      href={
        ballot.ranking_type === "player"
          ? `/tierlist/${ballot.id}`
          : `/rankings/${ballot.id}`
      }
      prefetch={false}
      style={cardStyle}
      className="xp-panel relative overflow-hidden p-3.5 hover:brightness-110 transition flex flex-col justify-between gap-2.5"
    >
      {newBadge}
      <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5">
        {displayLogo ? (
          <img
            src={displayLogo}
            alt={hasDivision ? divName : league?.name ?? sName}
            width={24}
            height={24}
            className="w-6 h-6 object-contain shrink-0"
          />
        ) : (
          <Award className="w-5 h-5 text-[#7cd438] shrink-0" />
        )}
        <span
          title={isPlayer ? "Player Tier List" : "Team Power Ranking"}
          className="w-6 h-6 rounded bg-[#2a2210] border border-[#c89b3c]/70 flex items-center justify-center shrink-0"
        >
          {isPlayer ? (
            <User className="w-3.5 h-3.5 text-[#f0c020]" />
          ) : (
            <TeamGroupIcon className="w-3.5 h-3.5 text-[#f0c020]" />
          )}
        </span>
      </div>

      <div className="flex items-stretch gap-3 min-w-0">
        <div className="w-20 sm:w-24 shrink-0 flex flex-col items-center justify-center text-center gap-1.5 p-2 rounded bg-black/25 border border-white/10">
          <UserAvatar
            src={profile?.avatar_url}
            backupSrc={profile?.backup_avatar_url}
            alt={profile?.username ?? "Author"}
            sizeClass="w-12 h-12"
            iconClass="w-6 h-6"
            width={48}
            height={48}
            loading="lazy"
          />
          <span className="w-full text-xs font-bold text-[#f0c020] truncate">
            {profile?.username ?? "Unknown"}
          </span>
        </div>

        <div className="min-w-0 flex-1 flex flex-col justify-center py-0.5">
          <div className="flex items-center gap-1.5 min-w-0 pr-12">
            <span className="wow-heading text-[15px] sm:text-base font-bold text-[#f0ede0] leading-tight truncate">
              {isPlayer ? "Player Tier List" : "Power Ranking"}
            </span>
          </div>
          {(hasDivision || isPlayer) && (
            <div
              style={{ color: resolvedTheme.accent_text_color }}
              className="text-xs font-bold truncate"
            >
              {hasDivision ? divName : "All Divisions"}
            </div>
          )}
          <div className="text-xs font-semibold text-[#c7c5b8] truncate">
            {edName}
          </div>
          <div className="text-[11px] text-[#a6a89e] truncate">
            {leagueSeasonLabel}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end pt-2 border-t border-white/10 text-[11px]">
        <span className="text-[#a6a89e]">
          {publishedDate ? `Published ${publishedDate}` : ""}
        </span>
      </div>
    </Link>
  );
}
