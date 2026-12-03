import { ImageResponse } from "next/og";
import { loadOgFonts, resolveOgImageSrc } from "@/utils/ogFonts";

export const alt = "Rankr — Team Power Rankings & Player Tier Lists";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage() {
  const [logoUrl, fonts] = await Promise.all([
    resolveOgImageSrc("/images/brand/rankr-icon.png"),
    loadOgFonts(),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: "56px 80px",
          gap: "36px",
          background:
            "linear-gradient(135deg, #0b110f 0%, #14221d 55%, #1d2b24 100%)",
          border: "14px solid #c89b3c",
          color: "#f4f2e8",
          fontFamily: "SiteBody, sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "30px",
          }}
        >
          {logoUrl && (
            <img
              src={logoUrl}
              alt="Rankr"
              width={140}
              height={140}
              style={{ objectFit: "contain" }}
            />
          )}
          <span
            style={{
              fontFamily: "WowHeading, serif",
              fontSize: "120px",
              fontWeight: 700,
              letterSpacing: "1px",
              color: "#f0c020",
              lineHeight: 1.0,
              textShadow: "0 4px 10px rgba(0, 0, 0, 0.75)",
            }}
          >
            Rankr
          </span>
        </div>

        <div
          style={{
            fontFamily: "WowHeading, serif",
            fontSize: "42px",
            fontWeight: 700,
            color: "#ffffff",
            lineHeight: 1.28,
            maxWidth: "900px",
          }}
        >
          Content publishing, season management, stats, scouting and more.
        </div>
      </div>
    ),
    {
      ...size,
      ...(fonts.length > 0 ? { fonts } : {}),
    }
  );
}
