import { ImageResponse } from "next/og";
import { loadPublicStatsContext } from "@/utils/riotStatsServer";
import { fetchAllLeagueSeries, fetchLeagueSheetStats } from "@/utils/leagueStats";
import { createPublicClient } from "@/utils/supabase/server";
import {
  buildMatchupBreakdown,
  type MatchupSideMode,
} from "@/utils/matchupAnalysis";
import { deriveLeaguePrefix } from "@/utils/formatters";
import {
  getThemeGradients,
  resolveEffectiveTheme,
} from "@/utils/themes";
import { loadOgFonts, resolveOgImageSrc } from "@/utils/ogFonts";

export const MATCHUP_OG_SIZE = { width: 1200, height: 630 };

export interface MatchupOgParams {
  seasonSlug?: string;
  division?: string;
  teamA?: string;
  teamB?: string;
  matchId?: string;
  beforeSeries?: string;
  swap?: boolean;
}

function FlameSvg() {
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="rgba(251, 146, 60, 0.28)"
      stroke="#fb923c"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
    </svg>
  );
}

export async function renderMatchupOpenGraphImage(params: MatchupOgParams) {
  let requestedSeason = params.seasonSlug?.trim() || undefined;
  let matchRow: {
    season_id: string | null;
    division_id: string | null;
    team_a_id: string | null;
    team_b_id: string | null;
    game1_blue_team_id: string | null;
    round_label: string | null;
    best_of: number | null;
  } | null = null;

  if (params.matchId?.trim()) {
    const pub = createPublicClient();
    const { data } = await pub
      .from("season_matches")
      .select(
        "season_id, division_id, team_a_id, team_b_id, game1_blue_team_id, round_label, best_of"
      )
      .eq("id", params.matchId.trim())
      .maybeSingle();
    if (data) {
      matchRow = data;
      if (!requestedSeason && data.season_id) {
        const { data: seasonRow } = await pub
          .from("seasons")
          .select("slug")
          .eq("id", data.season_id)
          .maybeSingle();
        if (seasonRow?.slug) requestedSeason = String(seasonRow.slug);
      }
    }
  }

  const [ctx, fonts] = await Promise.all([
    loadPublicStatsContext(requestedSeason, {
      isExplicitSeason: Boolean(requestedSeason),
      includeRiotStats: false,
    }),
    loadOgFonts(),
  ]);

  const fontOpts = fonts.length > 0 ? { fonts } : {};

  if (!ctx.seasonId || ctx.teams.length < 2) {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#121715",
            border: "14px solid #c89b3c",
            color: "#f0c020",
            fontFamily: "WowHeading, serif",
            fontSize: "48px",
            fontWeight: 700,
          }}
        >
          Rankr — Matchup Breakdown
        </div>
      ),
      { ...MATCHUP_OG_SIZE, ...fontOpts }
    );
  }

  let teamAId = params.teamA?.trim() || "";
  let teamBId = params.teamB?.trim() || "";
  let roundLabel: string | null = null;
  let bestOf: number | null = null;
  let sideMode: MatchupSideMode = "bo1";

  if (matchRow) {
    const mA = matchRow.team_a_id ? String(matchRow.team_a_id) : "";
    const mB = matchRow.team_b_id ? String(matchRow.team_b_id) : "";
    const g1Blue = matchRow.game1_blue_team_id
      ? String(matchRow.game1_blue_team_id)
      : null;
    if (!teamAId && !teamBId && g1Blue && (g1Blue === mA || g1Blue === mB)) {
      teamAId = g1Blue;
      teamBId = g1Blue === mA ? mB : mA;
    } else {
      if (!teamAId && mA) teamAId = mA;
      if (!teamBId && mB) teamBId = mB;
    }
    if (params.swap && teamAId && teamBId) {
      [teamAId, teamBId] = [teamBId, teamAId];
    }
    roundLabel = matchRow.round_label ? String(matchRow.round_label) : null;
    bestOf = typeof matchRow.best_of === "number" ? matchRow.best_of : null;
    const samePair =
      (teamAId === mA && teamBId === mB) || (teamAId === mB && teamBId === mA);
    if (samePair) {
      if (!g1Blue) {
        sideMode = "neutral";
      } else if ((bestOf ?? 1) > 1) {
        sideMode = "game1";
      } else {
        sideMode = "bo1";
      }
    }
  }

  const requestedDiv = params.division?.trim().toLowerCase() || "";
  const explicitDiv = requestedDiv
    ? ctx.divisions.find(
        (d) =>
          d.id.toLowerCase() === requestedDiv ||
          d.slug.toLowerCase() === requestedDiv
      ) ?? null
    : null;

  const matchedTeamA = ctx.teams.find((t) => t.teamId === teamAId) ?? null;
  const activeDiv =
    explicitDiv ??
    (matchedTeamA
      ? ctx.divisions.find((d) => d.id === matchedTeamA.divisionId) ?? null
      : null) ??
    ctx.divisions[0] ??
    null;

  const divTeams = activeDiv
    ? ctx.teams.filter((t) => t.divisionId === activeDiv.id)
    : ctx.teams;

  if (!teamAId || !divTeams.some((t) => t.teamId === teamAId)) {
    teamAId = divTeams[0]?.teamId ?? "";
  }
  if (
    !teamBId ||
    teamBId === teamAId ||
    !divTeams.some((t) => t.teamId === teamBId)
  ) {
    teamBId = divTeams.find((t) => t.teamId !== teamAId)?.teamId ?? "";
  }

  const teamA = ctx.teams.find((t) => t.teamId === teamAId) ?? null;
  const teamB = ctx.teams.find((t) => t.teamId === teamBId) ?? null;

  if (!teamA || !teamB) {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#121715",
            border: "14px solid #c89b3c",
            color: "#f0c020",
            fontFamily: "WowHeading, serif",
            fontSize: "48px",
            fontWeight: 700,
          }}
        >
          Rankr — Matchup Breakdown
        </div>
      ),
      { ...MATCHUP_OG_SIZE, ...fontOpts }
    );
  }

  const [sheetSummary, allSeries] = await Promise.all([
    fetchLeagueSheetStats(ctx.players, ctx.teams, ctx.sheetConfig).catch(
      () => null
    ),
    fetchAllLeagueSeries(ctx.sheetConfig).catch(() => []),
  ]);

  const breakdown = buildMatchupBreakdown({
    teamA,
    teamB,
    leagueTeams: sheetSummary?.teams ?? [],
    leaguePlayers: sheetSummary?.players ?? [],
    allSoloPlayers: ctx.players,
    allSeries,
    beforeSeriesKey: params.beforeSeries?.trim() || null,
    roundLabel,
    bestOf,
    sideMode,
  });

  const theme = resolveEffectiveTheme({
    divisionThemeKey: activeDiv?.theme_key,
    seasonThemeKey: ctx.seasonThemeKey,
    leagueThemeKey: ctx.leagueThemeKey,
    themes: ctx.divisionThemes,
  });
  const { bannerGradient } = getThemeGradients(theme);
  const leaguePrefix = deriveLeaguePrefix(ctx.leagueName);

  const [leagueLogoSrc, divLogoSrc, teamALogoSrc, teamBLogoSrc] =
    await Promise.all([
      resolveOgImageSrc(ctx.leagueLogoUrl),
      resolveOgImageSrc(activeDiv?.logo_url),
      resolveOgImageSrc(breakdown.teamA.logoUrl),
      resolveOgImageSrc(breakdown.teamB.logoUrl),
    ]);

  const tA = breakdown.teamA;
  const tB = breakdown.teamB;

  const subtitleText = breakdown.isPreMatchSnapshot
    ? breakdown.snapshotLabel?.replace("Pre-Match Snapshot ", "Pre-Match ") ||
      "Pre-Match Snapshot"
    : roundLabel
    ? [roundLabel, bestOf ? `Bo${bestOf}` : null].filter(Boolean).join(" • ")
    : [`${leaguePrefix} ${ctx.seasonName}`.trim(), activeDiv?.name || null]
        .filter(Boolean)
        .join(" • ");

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: "#141917",
          border: `14px solid ${theme.primary_color}`,
          color: "#ffffff",
          fontFamily: "SiteBody, sans-serif",
        }}
      >
        {/* Header Banner */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-start",
            padding: "22px 40px",
            gap: "20px",
            background: bannerGradient,
            borderBottom: "3px solid #39443f",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "18px",
              flex: 1,
              minWidth: 0,
            }}
          >
            {leagueLogoSrc && (
              <img
                src={leagueLogoSrc}
                alt={ctx.leagueName}
                width={78}
                height={64}
                style={{ objectFit: "contain", flexShrink: 0 }}
              />
            )}
            {divLogoSrc && (
              <img
                src={divLogoSrc}
                alt={activeDiv?.name ?? "Division"}
                width={68}
                height={68}
                style={{ objectFit: "contain", flexShrink: 0 }}
              />
            )}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "4px",
                minWidth: 0,
              }}
            >
              <span
                style={{
                  fontFamily: "WowHeading, serif",
                  fontSize: "48px",
                  fontWeight: 700,
                  color: "#ffffff",
                  lineHeight: 1.05,
                  letterSpacing: "0.02em",
                }}
              >
                Matchup Breakdown
              </span>
              {subtitleText && (
                <span
                  style={{
                    fontSize: "24px",
                    fontWeight: 700,
                    color: "#f0c020",
                  }}
                >
                  {subtitleText}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Center Side-by-Side Team A vs Team B */}
        <div
          style={{
            display: "flex",
            flex: 1,
            alignItems: "center",
            justifyContent: "space-between",
            padding: "24px 36px",
            gap: "20px",
          }}
        >
          {/* Team A */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              flex: 1,
              gap: "16px",
              minWidth: 0,
            }}
          >
            {teamALogoSrc && (
              <img
                src={teamALogoSrc}
                alt={tA.teamName}
                width={215}
                height={215}
                style={{ objectFit: "contain" }}
              />
            )}
            <span
              style={{
                fontFamily: "WowHeading, serif",
                fontSize: "52px",
                fontWeight: 700,
                color: "#ffffff",
                textAlign: "center",
                lineHeight: 1.08,
              }}
            >
              {tA.teamName}
            </span>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "16px",
                fontSize: "29px",
                fontWeight: 800,
                color: "#e8e5d8",
              }}
            >
              {tA.seed != null && (
                <span style={{ color: "#f0c020" }}>#{tA.seed} Seed</span>
              )}
              <span>
                {tA.seriesWins}–{tA.seriesLosses} Record
              </span>
              {tA.seriesStreak >= 2 && (
                <span
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "5px",
                    color: "#fb923c",
                  }}
                >
                  <FlameSvg />
                  <span>{tA.seriesStreak}</span>
                </span>
              )}
            </div>
          </div>

          {/* Center VS */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "10px",
              flexShrink: 0,
              padding: "0 10px",
            }}
          >
            <span
              style={{
                fontFamily: "WowHeading, serif",
                fontSize: "84px",
                fontWeight: 900,
                color: "#f0c020",
                letterSpacing: "0.06em",
                lineHeight: 1,
              }}
            >
              VS
            </span>
            {breakdown.h2h.series.length > 0 && (() => {
              const aWins = breakdown.h2h.teamAWins;
              const bWins = breakdown.h2h.teamBWins;
              const leaderLogoSrc =
                aWins > bWins
                  ? teamALogoSrc
                  : bWins > aWins
                  ? teamBLogoSrc
                  : null;
              const scoreStr =
                aWins !== bWins
                  ? `${Math.max(aWins, bWins)}–${Math.min(aWins, bWins)}`
                  : `${aWins}–${bWins}`;
              return (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    marginTop: "24px",
                    padding: "10px 28px",
                    borderRadius: "9999px",
                    background: "rgba(0,0,0,0.6)",
                    border: "2px solid rgba(240,192,32,0.65)",
                    color: "#f0c020",
                    fontSize: "28px",
                    fontWeight: 800,
                  }}
                >
                  <span>H2H:</span>
                  {leaderLogoSrc && (
                    <img
                      src={leaderLogoSrc}
                      alt=""
                      width={30}
                      height={30}
                      style={{ objectFit: "contain" }}
                    />
                  )}
                  <span>{scoreStr}</span>
                </div>
              );
            })()}
            {breakdown.isPreMatchSnapshot && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  marginTop: breakdown.h2h.series.length > 0 ? "8px" : "24px",
                  padding: "6px 16px",
                  borderRadius: "6px",
                  background: "#2a2210",
                  border: "2px solid rgba(240,192,32,0.5)",
                  color: "#f0c020",
                  fontSize: "16px",
                  fontWeight: 800,
                  letterSpacing: "0.06em",
                }}
              >
                PRE-MATCH SNAPSHOT
              </div>
            )}
          </div>

          {/* Team B */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              flex: 1,
              gap: "16px",
              minWidth: 0,
            }}
          >
            {teamBLogoSrc && (
              <img
                src={teamBLogoSrc}
                alt={tB.teamName}
                width={215}
                height={215}
                style={{ objectFit: "contain" }}
              />
            )}
            <span
              style={{
                fontFamily: "WowHeading, serif",
                fontSize: "52px",
                fontWeight: 700,
                color: "#ffffff",
                textAlign: "center",
                lineHeight: 1.08,
              }}
            >
              {tB.teamName}
            </span>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "16px",
                fontSize: "29px",
                fontWeight: 800,
                color: "#e8e5d8",
              }}
            >
              {tB.seed != null && (
                <span style={{ color: "#f0c020" }}>#{tB.seed} Seed</span>
              )}
              <span>
                {tB.seriesWins}–{tB.seriesLosses} Record
              </span>
              {tB.seriesStreak >= 2 && (
                <span
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "5px",
                    color: "#fb923c",
                  }}
                >
                  <FlameSvg />
                  <span>{tB.seriesStreak}</span>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    ),
    { ...MATCHUP_OG_SIZE, ...fontOpts }
  );
}
