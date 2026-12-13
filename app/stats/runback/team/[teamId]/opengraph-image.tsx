import { ImageResponse } from "next/og";
import { NextResponse } from "next/server";
import {
  loadOgFonts,
  OG_CACHE_HEADERS,
  resolveOgImageSrc,
  safeDecodeParam,
} from "@/utils/ogFonts";
import { loadSeasonRunback } from "@/utils/runbackServer";
import { resolveDivisionTheme } from "@/utils/themes";

export const alt = "Rankr Runback — Team Recap Card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function TeamRunbackOgImage({
  params,
}: {
  params: Promise<{ teamId: string }>;
}) {
  const { teamId } = await params;
  const decoded = safeDecodeParam(teamId);
  if (!decoded) {
    return NextResponse.json({ error: "Invalid teamId" }, { status: 400 });
  }

  const [data, fonts] = await Promise.all([
    loadSeasonRunback(undefined, false),
    loadOgFonts(),
  ]);

  const card = data.isRunbackLive
    ? data.bundle.allTeams.find((t) => t.teamId === decoded) ?? null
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

  const logoSrc = card.logoUrl ? await resolveOgImageSrc(card.logoUrl) : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "44px 52px",
          background: `radial-gradient(circle at 80% 45%, ${divTheme.primary_color}44 0%, #0e1311 70%)`,
          border: `12px solid ${borderColor}`,
          color: "#f5f2e6",
          fontFamily: "SiteBody, sans-serif",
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

        <div style={{ display: "flex", alignItems: "center", gap: "32px" }}>
          {logoSrc && (
            <img
              src={logoSrc}
              alt=""
              style={{ width: "148px", height: "148px", objectFit: "contain" }}
            />
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div
              style={{
                fontSize: "62px",
                fontWeight: 900,
                lineHeight: 1.02,
                color: "#ffffff",
              }}
            >
              {card.teamName}
            </div>
            <div style={{ fontSize: "24px", fontWeight: 700, color: "#c7c5b8" }}>
              {card.finalPlacementLabel} • {card.wins}W-{card.losses}L (
              {card.games} games)
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                padding: "14px 20px",
                background: "rgba(18, 24, 22, 0.9)",
                borderLeft: `6px solid ${accentColor}`,
                borderRadius: "6px",
              }}
            >
              <div
                style={{
                  fontSize: "26px",
                  fontWeight: 900,
                  textTransform: "uppercase",
                  color: accentColor,
                }}
              >
                {card.superlative.title}
              </div>
              <div style={{ fontSize: "20px", color: "#e8e5d8", marginTop: "4px" }}>
                {card.superlative.proof}
              </div>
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
            {Math.round(card.winRate)}% Win Rate • {card.teamKda.toFixed(1)} Team
            KDA
          </div>
          <div style={{ color: "#f5f2e6" }}>RANKR RUNBACK</div>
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
