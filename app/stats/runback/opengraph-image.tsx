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
            Claim your season Runback cards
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
              width="112"
              height="112"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#f0c020"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
              <path d="M20 3v4" />
              <path d="M22 5h-4" />
              <path d="M4 17v2" />
              <path d="M5 18H3" />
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
