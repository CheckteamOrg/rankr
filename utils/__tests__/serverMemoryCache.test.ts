import { afterEach, describe, expect, it, vi } from "vitest";
import {
  __resetServerMemoryCacheForTests,
  __setTagEpochResolverForTests,
  getOrComputeMemory,
  type CacheTag,
} from "@/utils/serverMemoryCache";

afterEach(() => {
  __resetServerMemoryCacheForTests();
  vi.useRealTimers();
});

describe("serverMemoryCache", () => {
  it("returns cached values within TTL and recomputes after expiry", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-23T00:00:00.000Z"));

    let calls = 0;
    const compute = async () => ({ count: ++calls });

    const first = await getOrComputeMemory(
      "k1",
      { namespace: "ttl-test", ttlMs: 1000, maxEntries: 4 },
      compute
    );
    const second = await getOrComputeMemory(
      "k1",
      { namespace: "ttl-test", ttlMs: 1000, maxEntries: 4 },
      compute
    );

    expect(first).toEqual({ count: 1 });
    expect(second).toBe(first);
    expect(calls).toBe(1);

    vi.advanceTimersByTime(1001);
    const third = await getOrComputeMemory(
      "k1",
      { namespace: "ttl-test", ttlMs: 1000, maxEntries: 4 },
      compute
    );
    expect(third).toEqual({ count: 2 });
    expect(calls).toBe(2);
  });

  it("evicts least-recently-used entries when exceeding maxEntries", async () => {
    const calls: string[] = [];
    const load = (k: string) =>
      getOrComputeMemory(
        k,
        { namespace: "lru-test", ttlMs: 60_000, maxEntries: 2 },
        async () => {
          calls.push(k);
          return k;
        }
      );

    await load("a");
    await load("b");
    // Touch "a" so "b" becomes LRU
    await load("a");
    await load("c"); // Should evict "b", keeping "a" and "c"

    expect(calls).toEqual(["a", "b", "c"]);

    await load("a"); // Still cached
    await load("c"); // Still cached
    expect(calls).toEqual(["a", "b", "c"]);

    await load("b"); // Was evicted -> recomputed
    expect(calls).toEqual(["a", "b", "c", "b"]);
  });

  it("deduplicates concurrent in-flight computations (single-flight)", async () => {
    let calls = 0;
    let resolveFn!: (v: string) => void;
    const compute = () =>
      new Promise<string>((resolve) => {
        calls++;
        resolveFn = resolve;
      });

    const p1 = getOrComputeMemory(
      "burst",
      { namespace: "flight-test", ttlMs: 60_000, maxEntries: 4 },
      compute
    );
    const p2 = getOrComputeMemory(
      "burst",
      { namespace: "flight-test", ttlMs: 60_000, maxEntries: 4 },
      compute
    );

    // Allow epoch microtask to resolve before resolving compute
    await Promise.resolve();
    await Promise.resolve();
    resolveFn("shared-result");

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe("shared-result");
    expect(r2).toBe("shared-result");
    expect(calls).toBe(1);
  });

  it("invalidates immediately when a watched tag epoch changes", async () => {
    const epochs: Record<CacheTag, string> = {
      "public-stats": "100",
      "home-stats": "100",
      "app-settings": "100",
      "browse-content": "100",
      "consensus-data": "100",
      "pickems-data": "100",
      "match-drafts": "100",
    };
    __setTagEpochResolverForTests(async (tag) => epochs[tag]);

    let calls = 0;
    const load = () =>
      getOrComputeMemory(
        "season-4-5",
        {
          namespace: "epoch-test",
          ttlMs: 3_600_000,
          maxEntries: 4,
          tags: ["public-stats", "match-drafts"],
        },
        async () => ++calls
      );

    expect(await load()).toBe(1);
    expect(await load()).toBe(1);

    // Simulate revalidateTag("match-drafts")
    epochs["match-drafts"] = "200";
    expect(await load()).toBe(2);
    expect(await load()).toBe(2);
  });

  it("does not cache rejected promises", async () => {
    let attempt = 0;
    const load = () =>
      getOrComputeMemory(
        "flaky",
        { namespace: "err-test", ttlMs: 60_000, maxEntries: 4 },
        async () => {
          attempt++;
          if (attempt === 1) throw new Error("transient DB error");
          return "recovered";
        }
      );

    await expect(load()).rejects.toThrow("transient DB error");
    expect(await load()).toBe("recovered");
    expect(attempt).toBe(2);
  });
});
