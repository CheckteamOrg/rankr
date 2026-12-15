import { describe, expect, it } from "vitest";
import {
  deriveLeaguePrefix,
  formatGameKda,
  formatSigned,
} from "../formatters";
import { sanitizeExternalUrl } from "../sanitizeUrl";
import { ROLE_EXPORT_COLUMNS } from "../roleStatColumns";

describe("formatters", () => {
  it("formats single-game KDA as Perfect when deaths === 0", () => {
    expect(formatGameKda(5, 0, 7)).toBe("Perfect");
    expect(formatGameKda(0, 0, 0)).toBe("Perfect");
  });

  it("formats single-game KDA numerically when deaths > 0", () => {
    expect(formatGameKda(6, 2, 4)).toBe("5.00");
    expect(formatGameKda(2, 1, 3)).toBe("5.00");
  });

  it("formats signed numbers consistently", () => {
    expect(formatSigned(350)).toBe("+350");
    expect(formatSigned(-120)).toBe("-120");
    expect(formatSigned(0)).toBe("0");
    expect(formatSigned(null)).toBe("—");
  });

  it("derives league prefix acronyms", () => {
    expect(deriveLeaguePrefix("Scuttle Crab Draft League")).toBe("SCDL");
    expect(deriveLeaguePrefix("SCDL")).toBe("SCDL");
  });
});

describe("sanitizeExternalUrl", () => {
  it("allows http and https URLs", () => {
    expect(sanitizeExternalUrl("https://rankr.gg/stats")).toBe(
      "https://rankr.gg/stats"
    );
    expect(sanitizeExternalUrl("http://example.com")).toBe(
      "http://example.com/"
    );
  });

  it("rejects javascript:, data:, and protocol-relative URLs", () => {
    expect(sanitizeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeExternalUrl("data:text/html,<script>")).toBeNull();
    expect(sanitizeExternalUrl("//evil.com/phish")).toBeNull();
  });

  it("handles allowRelative safely", () => {
    expect(
      sanitizeExternalUrl("/stats/player/foo", { allowRelative: true })
    ).toBe("/stats/player/foo");
    expect(
      sanitizeExternalUrl("//evil.com", { allowRelative: true })
    ).toBeNull();
    expect(
      sanitizeExternalUrl("/\\evil.com", { allowRelative: true })
    ).toBeNull();
  });
});

describe("ROLE_EXPORT_COLUMNS", () => {
  it("defines 4 role-tailored stat columns for all 5 roles", () => {
    for (const role of ["top", "jungle", "mid", "bot", "support"] as const) {
      expect(ROLE_EXPORT_COLUMNS[role]).toHaveLength(4);
    }
  });
});
