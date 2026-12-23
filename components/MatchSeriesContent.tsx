import Link from "next/link";
import { ArrowLeft, ExternalLink, Swords, Trophy } from "lucide-react";
import { RetroWindow } from "@/components/RetroWindow";
import { StatsDataCredits } from "@/components/stats/StatsDataCredits";
import { getChampionIconUrl } from "@/utils/riotApi";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";
import { formatMinutesSeconds } from "@/utils/riotStatsAggregation";
import type { LoadedStatsContext } from "@/utils/riotStatsServer";
import {
  fetchAllLeagueSeries,
  type LeagueGameDetail,
  type LeagueGamePlayerRow,
} from "@/utils/leagueStats";
import { resolveEffectiveTheme } from "@/utils/themes";
import { sanitizeExternalUrl } from "@/utils/sanitizeUrl";
import {
  formatChampionDisplayName,
  formatSigned,
} from "@/utils/formatters";
import {
  championStatsHref,
  matchupStatsHref,
  playerStatsHref,
  statsHref,
  teamStatsHref,
} from "@/utils/statsLinks";

export const dynamic = "force-dynamic";

const ROLE_ORDER: Record<string, number> = {
  top: 0,
  jungle: 1,
  mid: 2,
  bot: 3,
  support: 4,
};

function sortByRole(rows: LeagueGamePlayerRow[]): LeagueGamePlayerRow[] {
  return [...rows].sort(
    (a, b) => (ROLE_ORDER[a.role] ?? 99) - (ROLE_ORDER[b.role] ?? 99),
  );
}

function SideBoxScore({
  side,
  teamName,
  teamHref,
  isWinner,
  kills,
  rows,
  durationSec,
  ddVersion,
  basePath,
  seasonSlug,
  divisionSlug,
  playerKeyByName,
}: {
  side: "Blue" | "Red";
  teamName: string;
  teamHref?: string;
  isWinner: boolean;
  kills: number;
  rows: LeagueGamePlayerRow[];
  durationSec: number;
  ddVersion: string;
  basePath: string;
  seasonSlug?: string | null;
  divisionSlug?: string | null;
  playerKeyByName: Map<string, string>;
}) {
  const champHref = (name: string) =>
    championStatsHref(name, basePath, seasonSlug, divisionSlug);
  const mins = Math.max(durationSec / 60, 1);
  const sideColor =
    side === "Blue"
      ? "text-[#78b7ff] border-[#4f8ee8]/30 bg-[#4f8ee8]/10"
      : "text-[#ff8f85] border-[#e85f4f]/30 bg-[#e85f4f]/10";

  return (
    <div className="rounded border border-[#2a2d28] bg-[#141614]/80 overflow-hidden">
      <div
        className={`flex items-center justify-between px-3.5 py-2 border-b border-[#262824] ${sideColor}`}
      >
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-bold uppercase tracking-wider">
            {side} Side
          </span>
          {teamHref ? (
            <Link
              href={teamHref}
              className="text-sm sm:text-base font-extrabold text-[#eaeade] hover:text-[#f0c020] transition-colors"
            >
              {teamName}
            </Link>
          ) : (
            <span className="text-sm sm:text-base font-extrabold text-[#eaeade]">
              {teamName}
            </span>
          )}
          {isWinner && (
            <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-bold uppercase bg-[#4ade80]/15 text-[#4ade80] border border-[#4ade80]/30">
              <Trophy className="w-3 h-3" />
              Win
            </span>
          )}
        </div>
        <span className="text-xs sm:text-sm font-bold tabular-nums">
          {kills} Kills
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs sm:text-sm border-collapse">
          <thead>
            <tr className="border-b border-[#252824] text-[11px] uppercase tracking-wider text-[#8e9286] whitespace-nowrap">
              <th className="py-2 px-2.5 text-left">Player</th>
              <th
                className="py-2 px-2.5 text-center"
                title="Kills / Deaths / Assists"
              >
                K/D/A
              </th>
              <th className="py-2 px-2.5 text-right" title="Creep Score">
                CS
              </th>
              <th className="py-2 px-2.5 text-right" title="Total Gold Earned">
                Gold
              </th>
              <th
                className="py-2 px-2.5 text-right"
                title="Damage to Champions / Min"
              >
                DPM
              </th>
              <th className="py-2 px-2.5 text-right" title="Vision Score">
                VS
              </th>
              <th
                className="py-2 px-2.5 text-right"
                title="Total Gold Diff vs Lane Opponent"
              >
                GD
              </th>
              <th
                className="py-2 px-2.5 text-right"
                title="Gold Diff at 15 Minutes vs Lane Opponent"
              >
                GD@15
              </th>
              <th className="py-2 px-2.5 text-right" title="Solo Kills">
                SK
              </th>
            </tr>
          </thead>
          <tbody>
            {sortByRole(rows).map((p) => {
              const roleMeta = getRoleMeta(p.role as LeagueRole);
              const dpm = Math.round(p.damageDealt / mins);
              const matchedKey =
                playerKeyByName.get(p.displayName.toLowerCase()) ??
                playerKeyByName.get(p.playerName.toLowerCase());
              return (
                <tr
                  key={`${p.playerName}-${p.champion}`}
                  className="border-b border-[#1d201c] last:border-b-0 hover:bg-[#1e211d]"
                >
                  <td className="py-2 px-2.5">
                    <div className="flex items-center gap-2.5 min-w-[175px]">
                      {roleMeta?.icon && (
                        <img
                          src={roleMeta.icon}
                          alt={roleMeta.label}
                          className="w-4 h-4 shrink-0 opacity-85"
                        />
                      )}
                      <Link
                        href={champHref(p.champion)}
                        prefetch={false}
                        className="contents"
                      >
                        <img
                          src={getChampionIconUrl(p.champion, ddVersion)}
                          alt={formatChampionDisplayName(p.champion)}
                          className="w-8 h-8 rounded border border-[#3a3e37] shrink-0 object-cover"
                        />
                      </Link>
                      <div className="min-w-0">
                        {matchedKey ? (
                          <Link
                            href={playerStatsHref(matchedKey, basePath, seasonSlug)}
                            prefetch={false}
                            className="text-sm font-bold text-[#e6e8dd] hover:text-[#f0c020] transition-colors truncate block"
                          >
                            {p.displayName}
                          </Link>
                        ) : (
                          <div className="text-sm font-bold text-[#e6e8dd] truncate">
                            {p.displayName}
                          </div>
                        )}
                        <Link
                          href={champHref(p.champion)}
                          prefetch={false}
                          className="text-xs text-[#9aa092] hover:text-[#f0c020] transition-colors block truncate"
                        >
                          {formatChampionDisplayName(p.champion)}
                        </Link>
                      </div>
                    </div>
                  </td>
                  <td className="py-2 px-2.5 text-center font-semibold tabular-nums text-[#dfe2d5]">
                    {p.kills}/{p.deaths}/{p.assists}
                  </td>
                  <td className="py-2 px-2.5 text-right tabular-nums text-[#c4c7ba]">
                    {p.cs}
                  </td>
                  <td className="py-2 px-2.5 text-right font-semibold tabular-nums text-[#f0c020]">
                    {(p.gold / 1000).toFixed(1)}k
                  </td>
                  <td className="py-2 px-2.5 text-right font-semibold tabular-nums text-[#ff857a]">
                    {dpm}
                  </td>
                  <td className="py-2 px-2.5 text-right tabular-nums text-[#c4c7ba]">
                    {p.visionScore}
                  </td>
                  <td
                    className={`py-2 px-2.5 text-right font-semibold tabular-nums ${
                      (p.goldDiff ?? 0) >= 0
                        ? "text-[#4ade80]"
                        : "text-[#f87171]"
                    }`}
                  >
                    {formatSigned(p.goldDiff)}
                  </td>
                  <td
                    className={`py-2 px-2.5 text-right font-semibold tabular-nums ${
                      p.goldDiff15 == null
                        ? "text-[#a6a89e]"
                        : p.goldDiff15 >= 0
                        ? "text-[#4ade80]"
                        : "text-[#f87171]"
                    }`}
                  >
                    {p.goldDiff15 == null ? "—" : formatSigned(p.goldDiff15)}
                  </td>
                  <td className="py-2 px-2.5 text-right tabular-nums text-[#c4c7ba]">
                    {p.soloKills ?? "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DraftStrip({
  game,
  ddVersion,
  basePath = "/stats",
  seasonSlug,
  divisionSlug,
}: {
  game: LeagueGameDetail;
  ddVersion: string;
  basePath?: string;
  seasonSlug?: string | null;
  divisionSlug?: string | null;
}) {
  const draft = game.draft;
  if (!draft) return null;
  const champHref = (name: string) =>
    championStatsHref(name, basePath, seasonSlug, divisionSlug);

  const hasPicks = draft.bluePicks.length > 0 || draft.redPicks.length > 0;
  const hasBans = draft.blueBans.length > 0 || draft.redBans.length > 0;
  if (!hasPicks && !hasBans) return null;

  return (
    <div className="rounded border border-[#2a2d28] bg-[#141614]/70 p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-[#b7baae]">
          Draft Order & Bans
        </span>
        {sanitizeExternalUrl(draft.sourceUrl) && (
          <a
            href={sanitizeExternalUrl(draft.sourceUrl)!}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-[#78b7ff] hover:underline"
          >
            Drafter Link <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="space-y-2">
          <div className="text-xs font-bold text-[#78b7ff] uppercase">
            Blue — {game.blueTeam}
          </div>
          {draft.blueBans.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase text-[#a6a89e] w-10 shrink-0">
                Bans
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {draft.blueBans.map((champ, i) => (
                  <div
                    key={`bb-${champ}-${i}`}
                    className="relative w-8 h-8 rounded border border-[#3a2828] bg-[#201616] overflow-hidden shrink-0"
                    title={`Blue Ban ${i + 1}: ${champ}`}
                  >
                    <Link
                      href={champHref(champ)}
                      prefetch={false}
                      className="contents"
                    >
                      <img
                        src={getChampionIconUrl(champ, ddVersion)}
                        alt={champ}
                        className="w-full h-full grayscale opacity-80 object-cover"
                      />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}
          {draft.bluePicks.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase text-[#a6a89e] w-10 shrink-0">
                Picks
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {draft.bluePicks.map((champ, i) => (
                  <div
                    key={`bp-${champ}-${i}`}
                    className="relative w-8 h-8 rounded border border-[#2a4569] bg-[#142030] overflow-hidden shrink-0"
                    title={`B${i + 1}: ${champ}`}
                  >
                    <Link
                      href={champHref(champ)}
                      prefetch={false}
                      className="contents"
                    >
                      <img
                        src={getChampionIconUrl(champ, ddVersion)}
                        alt={champ}
                        className="w-full h-full object-cover"
                      />
                    </Link>
                    <span className="absolute top-0 left-0 px-1 text-[9px] font-bold leading-tight bg-black/80 text-[#78b7ff] rounded-br">
                      B{i + 1}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="text-xs font-bold text-[#ff8f85] uppercase">
            Red — {game.redTeam}
          </div>
          {draft.redBans.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase text-[#a6a89e] w-10 shrink-0">
                Bans
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {draft.redBans.map((champ, i) => (
                  <div
                    key={`rb-${champ}-${i}`}
                    className="relative w-8 h-8 rounded border border-[#3a2828] bg-[#201616] overflow-hidden shrink-0"
                    title={`Red Ban ${i + 1}: ${champ}`}
                  >
                    <Link
                      href={champHref(champ)}
                      prefetch={false}
                      className="contents"
                    >
                      <img
                        src={getChampionIconUrl(champ, ddVersion)}
                        alt={champ}
                        className="w-full h-full grayscale opacity-80 object-cover"
                      />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}
          {draft.redPicks.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase text-[#a6a89e] w-10 shrink-0">
                Picks
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {draft.redPicks.map((champ, i) => (
                  <div
                    key={`rp-${champ}-${i}`}
                    className="relative w-8 h-8 rounded border border-[#612d2a] bg-[#2a1717] overflow-hidden shrink-0"
                    title={`R${i + 1}: ${champ}`}
                  >
                    <Link
                      href={champHref(champ)}
                      prefetch={false}
                      className="contents"
                    >
                      <img
                        src={getChampionIconUrl(champ, ddVersion)}
                        alt={champ}
                        className="w-full h-full object-cover"
                      />
                    </Link>
                    <span className="absolute top-0 left-0 px-1 text-[9px] font-bold leading-tight bg-black/80 text-[#ff8f85] rounded-br">
                      R{i + 1}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export async function MatchSeriesContent({
  ctx,
  decodedKey,
  basePath = "/admin/stats",
}: {
  ctx: LoadedStatsContext;
  decodedKey: string;
  basePath?: string;
}) {
  const allSeries = await fetchAllLeagueSeries(ctx.sheetConfig).catch(() => []);
  const series = allSeries.find((s) => s.seriesKey === decodedKey);

  if (!series) {
    return (
      <RetroWindow title="Match Results" theme="scdl">
        <div className="p-6 text-center space-y-3">
          <p className="text-xs text-[#a6a89e]">
            Series not found ({decodedKey}).
          </p>
          <Link
            href={statsHref(basePath, ctx.seasonSlug)}
            prefetch={false}
            className="xp-btn text-xs"
          >
            ← Back to Stats Dashboard
          </Link>
        </div>
      </RetroWindow>
    );
  }

  const teamByName = new Map(
    ctx.teams.map((t) => [t.teamName.toLowerCase(), t])
  );
  const teamAData = teamByName.get(series.teamA.toLowerCase());
  const teamBData = teamByName.get(series.teamB.toLowerCase());
  const divId = teamAData?.divisionId || teamBData?.divisionId;
  const division = divId ? ctx.divisions.find((d) => d.id === divId) : undefined;
  const divTheme = resolveEffectiveTheme({
    divisionThemeKey: division?.theme_key,
    seasonThemeKey: ctx.seasonThemeKey,
    leagueThemeKey: ctx.leagueThemeKey,
    themes: ctx.divisionThemes,
  });
  const divThemeKey = divTheme.key;
  const windowTheme =
    divThemeKey === "dragon"
      ? "dragon"
      : divThemeKey === "baron"
      ? "baron"
      : "scdl";

  const playerKeyByName = new Map<string, string>();
  for (const pl of ctx.players) {
    playerKeyByName.set(pl.playerKey.toLowerCase(), pl.playerKey);
    playerKeyByName.set(pl.displayName.toLowerCase(), pl.playerKey);
    const riotBase = pl.riotId.split("#")[0]?.trim().toLowerCase();
    if (riotBase) playerKeyByName.set(riotBase, pl.playerKey);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={statsHref(basePath, ctx.seasonSlug, {
            division: divId ?? "all",
            tab: "division",
          })}
          prefetch={false}
          className="xp-btn inline-flex items-center gap-1.5 text-xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Stats Dashboard</span>
        </Link>
        {teamAData && teamBData && (() => {
          const firstGame = series.games[0];
          const blueTeamData = firstGame
            ? teamByName.get(firstGame.blueTeam.toLowerCase()) ?? teamAData
            : teamAData;
          const redTeamData = firstGame
            ? teamByName.get(firstGame.redTeam.toLowerCase()) ?? teamBData
            : teamBData;
          return (
            <Link
              href={matchupStatsHref(ctx.seasonSlug, {
                teamA: blueTeamData.teamId,
                teamB: redTeamData.teamId,
                beforeSeries: series.seriesKey,
              })}
              prefetch={false}
              className="xp-btn inline-flex items-center gap-1.5 text-xs"
            >
              <Swords className="w-3.5 h-3.5 text-white" />
              <span>Matchup Breakdown</span>
            </Link>
          );
        })()}
      </div>

      <RetroWindow title="Match Results" theme={windowTheme} customTheme={divTheme}>
        <div className="space-y-4">
          {/* Series Banner */}
          <div className="rounded border border-[#2f332d] bg-[#171917] px-4 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              {teamAData?.logoUrl && (
                <img
                  src={teamAData.logoUrl}
                  alt={series.teamA}
                  className="w-12 h-12 sm:w-14 sm:h-14 object-contain rounded"
                />
              )}
              {teamAData ? (
                <Link
                  href={teamStatsHref(teamAData.teamId, basePath, ctx.seasonSlug)}
                  prefetch={false}
                  className="text-xl sm:text-2xl font-extrabold text-[#eaeade] hover:text-[#f0c020] transition-colors"
                >
                  {series.teamA}
                </Link>
              ) : (
                <div className="text-xl sm:text-2xl font-extrabold text-[#eaeade]">
                  {series.teamA}
                </div>
              )}
            </div>

            <div className="text-center px-5 py-2 rounded border border-[#32362f] bg-[#111311] space-y-0.5 shrink-0">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#a6a89e] sm:whitespace-nowrap">
                {series.roundLabel}
                {division && (
                  <>
                    {" • "}
                    <span style={{ color: divTheme.accent_text_color }}>
                      {division.name}
                    </span>
                  </>
                )}
              </div>
              <div className="text-2xl sm:text-3xl font-black tracking-wider text-[#f0c020] tabular-nums">
                {series.teamAWins} - {series.teamBWins}
              </div>
              <div className="text-[11px] uppercase tracking-wider text-[#8e9286] whitespace-nowrap">
                {series.games.length === 1
                  ? "Bo1"
                  : `Best of ${series.games.length <= 3 ? 3 : 5}`}
                {ctx.fearlessDraft && series.games.length > 1 && (
                  <>
                    {" • "}
                    <span className="text-[#c89b3c] font-semibold">Fearless</span>
                  </>
                )}{" "}
                • {ctx.seasonName}
              </div>
            </div>

            <div className="flex items-center gap-3.5">
              {teamBData?.logoUrl && (
                <img
                  src={teamBData.logoUrl}
                  alt={series.teamB}
                  className="w-12 h-12 sm:w-14 sm:h-14 object-contain rounded sm:order-2"
                />
              )}
              {teamBData ? (
                <Link
                  href={teamStatsHref(teamBData.teamId, basePath, ctx.seasonSlug)}
                  prefetch={false}
                  className="text-xl sm:text-2xl font-extrabold text-[#eaeade] hover:text-[#f0c020] transition-colors sm:order-1"
                >
                  {series.teamB}
                </Link>
              ) : (
                <div className="text-xl sm:text-2xl font-extrabold text-[#eaeade] sm:order-1">
                  {series.teamB}
                </div>
              )}
            </div>
          </div>

          {/* Per-game breakdown */}
          {series.games.map((g, idx) => {
            const bluePlayers = g.players.filter((p) => p.side === "Blue");
            const redPlayers = g.players.filter((p) => p.side === "Red");
            const blueTeamData = teamByName.get(g.blueTeam.toLowerCase());
            const redTeamData = teamByName.get(g.redTeam.toLowerCase());

            return (
              <div
                key={g.gameId}
                className="rounded border border-[#2c302a] bg-[#1a1c19] p-3.5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#272a25] pb-2">
                  <div className="flex items-center gap-3">
                    <span className="text-sm sm:text-base font-extrabold uppercase tracking-wider text-[#f0c020]">
                      Game {idx + 1}
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-[#c7c5b8] tabular-nums">
                      {formatMinutesSeconds(g.gameDuration / 60)}
                    </span>
                  </div>
                </div>

                <DraftStrip
                  game={g}
                  ddVersion={ctx.ddVersion}
                  basePath={basePath}
                  seasonSlug={ctx.seasonSlug}
                  divisionSlug={division?.slug}
                />

                <div className="space-y-3">
                  <SideBoxScore
                    side="Blue"
                    teamName={g.blueTeam}
                    teamHref={
                      blueTeamData
                        ? teamStatsHref(blueTeamData.teamId, basePath, ctx.seasonSlug)
                        : undefined
                    }
                    isWinner={
                      g.winnerTeam.toLowerCase() === g.blueTeam.toLowerCase()
                    }
                    kills={g.blueKills}
                    rows={bluePlayers}
                    durationSec={g.gameDuration}
                    ddVersion={ctx.ddVersion}
                    basePath={basePath}
                    seasonSlug={ctx.seasonSlug}
                    divisionSlug={division?.slug}
                    playerKeyByName={playerKeyByName}
                  />
                  <SideBoxScore
                    side="Red"
                    teamName={g.redTeam}
                    teamHref={
                      redTeamData
                        ? teamStatsHref(redTeamData.teamId, basePath, ctx.seasonSlug)
                        : undefined
                    }
                    isWinner={
                      g.winnerTeam.toLowerCase() === g.redTeam.toLowerCase()
                    }
                    kills={g.redKills}
                    rows={redPlayers}
                    durationSec={g.gameDuration}
                    ddVersion={ctx.ddVersion}
                    basePath={basePath}
                    seasonSlug={ctx.seasonSlug}
                    divisionSlug={division?.slug}
                    playerKeyByName={playerKeyByName}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-4">
          <StatsDataCredits
            leagueName={ctx.leagueName}
            seasonName={ctx.seasonName}
            sheetConfig={ctx.sheetConfig}
            variant="compact"
          />
        </div>
      </RetroWindow>
    </div>
  );
}
