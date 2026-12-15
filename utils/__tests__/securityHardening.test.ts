import { describe, expect, it } from "vitest";
import { checkRateLimit } from "../rateLimit";
import { sanitizeDraftPathSegment } from "../draftImporter";

describe("checkRateLimit", () => {
  it("allows up to maxRequests and blocks excess until window expires", () => {
    const key = `test-rl-${Date.now()}`;
    const t0 = 1_700_000_000_000;
    expect(checkRateLimit(key, 2, 10_000, t0)).toEqual({
      ok: true,
      remaining: 1,
      retryAfterSeconds: 0,
    });
    expect(checkRateLimit(key, 2, 10_000, t0 + 1000)).toEqual({
      ok: true,
      remaining: 0,
      retryAfterSeconds: 0,
    });
    const blocked = checkRateLimit(key, 2, 10_000, t0 + 2000);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(8);

    // Distinct key is unaffected
    expect(checkRateLimit(`${key}-other`, 2, 10_000, t0 + 2000).ok).toBe(true);

    // Allowed again after window expires
    expect(checkRateLimit(key, 2, 10_000, t0 + 10_001).ok).toBe(true);
  });
});

describe("sanitizeDraftPathSegment", () => {
  it("accepts valid alphanumeric/dash/underscore draft IDs", () => {
    expect(sanitizeDraftPathSegment("elFaeuJNHD")).toBe("elFaeuJNHD");
    expect(sanitizeDraftPathSegment("abc_123-XYZ")).toBe("abc_123-XYZ");
  });

  it("rejects path traversal, query injection, empty, and overlong strings", () => {
    expect(sanitizeDraftPathSegment("../admin")).toBeNull();
    expect(sanitizeDraftPathSegment("a/b")).toBeNull();
    expect(sanitizeDraftPathSegment("id?foo=bar")).toBeNull();
    expect(sanitizeDraftPathSegment("")).toBeNull();
    expect(sanitizeDraftPathSegment("a".repeat(81))).toBeNull();
  });
});
