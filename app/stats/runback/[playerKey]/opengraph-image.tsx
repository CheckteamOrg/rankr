import { ImageResponse } from "next/og";
import { NextResponse } from "next/server";
import {
  getOgChampionCenteredSplashJpg,
  loadOgFonts,
  OG_CACHE_HEADERS,
  resolveOgImageSrc,
  safeDecodeParam,
} from "@/utils/ogFonts";
import { loadSeasonRunback } from "@/utils/runbackServer";
import { resolveDivisionTheme } from "@/utils/themes";
import { getRoleMeta, type LeagueRole } from "@/utils/roles";

export const alt = "Rankr Runback — Player Recap Card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function PlayerRunbackOgImage({
  params,
}: {
  params: Promise<{ playerKey: string }>;
}) {
  const { playerKey } = await params;
  const decoded = safeDecodeParam(playerKey)?.toLowerCase();
  if (!decoded) {
    return NextResponse.json({ error: "Invalid playerKey" }, { status: 400 });
  }

  const [data, fonts] = await Promise.all([
    loadSeasonRunback(undefined, false),
    loadOgFonts(),
  ]);

  const card = data.isRunbackLive
    ? data.bundle.allPlayers.find(
        (p) =>
          p.playerKey === decoded || p.displayName.toLowerCase() === decoded
      ) ?? null
    : null;

  if (!data.isRunbackLive || !card) {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#111614",
            border: "12px solid #2d5a3f",
            color: "#f5f2e6",
            fontFamily: "WowHeading, serif",
            fontSize: "48px",
            fontWeight: 700,
          }}
        >
          Rankr Runback
        </div>
      ),
      {
        ...size,
        ...(fonts.length > 0 ? { fonts } : {}),
        headers: !data.isRunbackLive
          ? { "Cache-Control": "no-store" }
          : OG_CACHE_HEADERS,
      }
    );
  }

  const divTheme = resolveDivisionTheme(
    card.divisionThemeKey,
    data.divisionThemes
  );
  const roleMeta = getRoleMeta(card.role as LeagueRole);
  const borderColor =
    card.edition === "champion"
      ? "#f0c020"
      : card.edition === "runner_up"
      ? "#cbd5e1"
      : divTheme.primary_color;
  const accentColor =
    card.edition === "champion"
      ? "#f0c020"
      : card.edition === "runner_up"
      ? "#e2e8f0"
      : divTheme.accent_text_color;

  const [splashSrc, teamLogoSrc] = await Promise.all([
    resolveOgImageSrc(
      getOgChampionCenteredSplashJpg(card.signatureChampion.name)
    ),
    card.teamLogoUrl ? resolveOgImageSrc(card.teamLogoUrl) : Promise.resolve(null),
  ]);

  const displayRoleRating = card.bestRoleRating ?? card.roleRating;
  const displayRoleRank = card.bestRoleRank ?? card.roleRank;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          background: "#0e1311",
          border: `12px solid ${borderColor}`,
          color: "#f5f2e6",
          fontFamily: "SiteBody, sans-serif",
          overflow: "hidden",
        }}
      >
        {splashSrc && (
          <img
            src={splashSrc}
            alt=""
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              opacity: 0.35,
            }}
          />
        )}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(90deg, rgba(14,19,17,0.96) 0%, rgba(14,19,17,0.82) 55%, rgba(14,19,17,0.5) 100%)",
          }}
        />

        <div
          style={{
            position: "relative",
            zIndex: 10,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "44px 52px",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div
              style={{
                fontSize: "22px",
                fontWeight: 800,
                textTransform: "uppercase",
                letterSpacing: "2px",
                color: accentColor,
              }}
            >
              {card.leagueName} {card.seasonName} • {card.divisionName}
            </div>
            <div
              style={{
                padding: "8px 18px",
                borderRadius: "8px",
                border: `2px solid ${borderColor}`,
                background: "rgba(0,0,0,0.65)",
                color: accentColor,
                fontSize: "18px",
                fontWeight: 900,
                letterSpacing: "2px",
              }}
            >
              {card.editionLabel}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
              {teamLogoSrc && (
                <img
                  src={teamLogoSrc}
                  alt=""
                  style={{ width: "68px", height: "68px", objectFit: "contain" }}
                />
              )}
              <div style={{ display: "flex", flexDirection: "column" }}>
                <div
                  style={{
                    fontSize: "64px",
                    fontWeight: 900,
                    lineHeight: 1.02,
                    color: "#ffffff",
                  }}
                >
                  {card.displayName}
                </div>
                <div
                  style={{
                    fontSize: "24px",
                    fontWeight: 700,
                    color: "#c7c5b8",
                  }}
                >
                  {card.teamName} • {roleMeta.label} • {card.wins}W-
                  {card.losses}L ({card.games} games)
                </div>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                padding: "18px 24px",
                background: "rgba(18, 24, 22, 0.9)",
                borderLeft: `6px solid ${accentColor}`,
                borderRadius: "6px",
                maxWidth: "780px",
              }}
            >
              <div
                style={{
                  fontSize: "28px",
                  fontWeight: 900,
                  textTransform: "uppercase",
                  color: accentColor,
                }}
              >
                {card.superlative.title}
              </div>
              <div style={{ fontSize: "22px", color: "#e8e5d8", marginTop: "4px" }}>
                {card.superlative.proof}
              </div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderTop: "1px solid rgba(255,255,255,0.15)",
              paddingTop: "18px",
              fontSize: "20px",
              fontWeight: 800,
              color: "#a6a89e",
            }}
          >
            <div>
              {displayRoleRating.toFixed(1)} RATING (#{displayRoleRank}{" "}
              {roleMeta.label.toUpperCase()}) • {card.signatureChampion.name} (
              {card.signatureChampion.games} games)
            </div>
            <div style={{ color: "#f5f2e6" }}>RANKR RUNBACK</div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      ...(fonts.length > 0 ? { fonts } : {}),
      headers: OG_CACHE_HEADERS,
    }
  );
}
