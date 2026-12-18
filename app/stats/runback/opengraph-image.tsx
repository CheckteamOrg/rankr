import { ImageResponse } from "next/og";
import {
  loadOgFonts,
  OG_CACHE_HEADERS,
  resolveOgImageSrc,
} from "@/utils/ogFonts";

export const alt = "Rankr Runback — Season Runback Cards";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function RunbackHubOpenGraphImage() {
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
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "56px 68px",
          gap: "48px",
          background:
            "linear-gradient(135deg, #0b140f 0%, #142a1d 55%, #1d3527 100%)",
          border: "14px solid #c89b3c",
          color: "#f4f2e8",
          fontFamily: "SiteBody, sans-serif",
        }}
      >
        {/* Left column: Rankr Logo + Wordmark + RUNBACK + Subtitle */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            gap: "24px",
            flex: 1,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "26px",
            }}
          >
            {logoUrl && (
              <img
                src={logoUrl}
                alt="Rankr"
                width={124}
                height={124}
                style={{ objectFit: "contain" }}
              />
            )}
            <span
              style={{
                fontFamily: "WowHeading, serif",
                fontSize: "104px",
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
              fontSize: "52px",
              fontWeight: 700,
              letterSpacing: "14px",
              color: "#ffffff",
              lineHeight: 1.1,
              textTransform: "uppercase",
            }}
          >
            RUNBACK
          </div>

          <div
            style={{
              fontSize: "26px",
              fontWeight: 700,
              color: "#c7d6cb",
              lineHeight: 1.3,
            }}
          >
            {"Watch your season's flashback and claim your recap cards."}
          </div>
        </div>

        {/* Right column: Ornate TCG Card Silhouette Emblem */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            width: "290px",
            height: "410px",
            borderRadius: "22px",
            background:
              "linear-gradient(168deg, #1f472f 0%, #11291b 55%, #08150e 100%)",
            border: "4px solid #f0c020",
            boxShadow: "0 18px 42px rgba(0, 0, 0, 0.65)",
            flexShrink: 0,
            position: "relative",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              width: "252px",
              height: "372px",
              borderRadius: "14px",
              border: "2px solid rgba(240, 192, 32, 0.45)",
              gap: "18px",
            }}
          >
            <svg
              width="168"
              height="144"
              viewBox="0 0 28 24"
              fill="none"
              stroke="#f0c020"
              strokeWidth="1.45"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="5.5" y="3" width="17" height="18" rx="1.4" />
              <line x1="5.5" y1="6.6" x2="22.5" y2="6.6" />
              <line x1="5.5" y1="10.2" x2="22.5" y2="10.2" />
              <line x1="5.5" y1="13.8" x2="22.5" y2="13.8" />
              <line x1="5.5" y1="17.4" x2="22.5" y2="17.4" />
              <polygon
                points="5,5.6 1.4,10.5 3.3,10.5 3.3,18 6.7,18 6.7,10.5 8.6,10.5"
                fill="#11291b"
                stroke="#11291b"
                strokeWidth="1.5"
              />
              <polygon
                points="21.3,6 24.7,6 24.7,13.5 26.6,13.5 23,18.4 19.4,13.5 21.3,13.5"
                fill="#11291b"
                stroke="#11291b"
                strokeWidth="1.5"
              />
              <polygon points="5,6 1.8,10.2 3.7,10.2 3.7,17.5 6.3,17.5 6.3,10.2 8.2,10.2" />
              <polygon points="21.7,6.5 24.3,6.5 24.3,13.8 26.2,13.8 23,18 19.8,13.8 21.7,13.8" />
            </svg>
            <div
              style={{
                fontFamily: "WowHeading, serif",
                fontSize: "24px",
                fontWeight: 700,
                letterSpacing: "6px",
                color: "#f5f2e6",
              }}
            >
              RUNBACK
            </div>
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
