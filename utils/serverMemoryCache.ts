import { cache } from "react";
import { unstable_cache } from "next/cache";

export type CacheTag =
  | "public-stats"
  | "home-stats"
  | "app-settings"
  | "browse-content"
  | "consensus-data"
  | "pickems-data"
  | "match-drafts";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  epochKey: string;
}

interface NamespaceStore {
  entries: Map<string, CacheEntry<unknown>>;
  inFlight: Map<string, Promise<unknown>>;
  maxEntries: number;
}

interface GlobalMemoryCacheRegistry {
  namespaces: Map<string, NamespaceStore>;
}

const REGISTRY_SYMBOL = Symbol.for("rankr.serverMemoryCache.v1");

function getRegistry(): GlobalMemoryCacheRegistry {
  const g = globalThis as unknown as Record<
    symbol,
    GlobalMemoryCacheRegistry | undefined
  >;
  if (!g[REGISTRY_SYMBOL]) {
    g[REGISTRY_SYMBOL] = { namespaces: new Map() };
  }
  return g[REGISTRY_SYMBOL]!;
}

function getNamespaceStore(namespace: string, maxEntries: number): NamespaceStore {
  const reg = getRegistry();
  let store = reg.namespaces.get(namespace);
  if (!store) {
    store = {
      entries: new Map(),
      inFlight: new Map(),
      maxEntries,
    };
    reg.namespaces.set(namespace, store);
  } else if (maxEntries > store.maxEntries) {
    store.maxEntries = maxEntries;
  }
  return store;
}

const TAG_EPOCH_TTL_SECONDS = 86400; // 24h fallback; invalidated immediately via revalidateTag()

const EPOCH_LOADERS: Record<CacheTag, () => Promise<string>> = {
  "public-stats": unstable_cache(
    async () => String(Date.now()),
    ["tag-epoch-v1-public-stats"],
    { revalidate: TAG_EPOCH_TTL_SECONDS, tags: ["public-stats"] }
  ),
  "home-stats": unstable_cache(
    async () => String(Date.now()),
    ["tag-epoch-v1-home-stats"],
    { revalidate: TAG_EPOCH_TTL_SECONDS, tags: ["home-stats"] }
  ),
  "app-settings": unstable_cache(
    async () => String(Date.now()),
    ["tag-epoch-v1-app-settings"],
    { revalidate: TAG_EPOCH_TTL_SECONDS, tags: ["app-settings"] }
  ),
  "browse-content": unstable_cache(
    async () => String(Date.now()),
    ["tag-epoch-v1-browse-content"],
    { revalidate: TAG_EPOCH_TTL_SECONDS, tags: ["browse-content"] }
  ),
  "consensus-data": unstable_cache(
    async () => String(Date.now()),
    ["tag-epoch-v1-consensus-data"],
    { revalidate: TAG_EPOCH_TTL_SECONDS, tags: ["consensus-data"] }
  ),
  "pickems-data": unstable_cache(
    async () => String(Date.now()),
    ["tag-epoch-v1-pickems-data"],
    { revalidate: TAG_EPOCH_TTL_SECONDS, tags: ["pickems-data"] }
  ),
  "match-drafts": unstable_cache(
    async () => String(Date.now()),
    ["tag-epoch-v1-match-drafts"],
    { revalidate: TAG_EPOCH_TTL_SECONDS, tags: ["match-drafts"] }
  ),
};

let customEpochResolver: ((tag: CacheTag) => Promise<string>) | null = null;

/**
 * Per-request deduplicated reader for a 1-unit (~30-byte) Runtime Cache tag epoch.
 * Falls back cleanly outside Next.js App Router (e.g. unit tests / CLI scripts).
 */
const readTagEpochPerRequest = cache(async (tag: CacheTag): Promise<string> => {
  const loader = EPOCH_LOADERS[tag];
  if (!loader) return "0";
  try {
    return await loader();
  } catch {
    // Outside App Router request context (Vitest, scripts, static builds without incrementalCache)
    return "local";
  }
});

async function resolveTagEpoch(tag: CacheTag): Promise<string> {
  if (customEpochResolver) {
    return customEpochResolver(tag);
  }
  return readTagEpochPerRequest(tag);
}

async function resolveCombinedEpochKey(tags?: readonly CacheTag[]): Promise<string> {
  if (!tags || tags.length === 0) return "static";
  if (tags.length === 1) {
    return resolveTagEpoch(tags[0]);
  }
  const uniqueTags = [...new Set(tags)].sort();
  const epochs = await Promise.all(uniqueTags.map((t) => resolveTagEpoch(t)));
  return epochs.join(":");
}

export interface MemoryCacheOptions {
  /** Logical namespace with its own bounded LRU capacity (e.g. "sheet-rows", "player-riot"). */
  namespace: string;
  /** Time-to-live in milliseconds within the warm Node.js process. */
  ttlMs: number;
  /** Maximum distinct keys retained in this namespace before LRU eviction. */
  maxEntries?: number;
  /**
   * Next.js cache tags whose `revalidateTag(tag)` calls should immediately invalidate
   * entries across all Fluid Compute instances via 1-unit (~30-byte) epoch markers.
   */
  tags?: readonly CacheTag[];
}

/**
 * Bounded in-process LRU + TTL + single-flight cache backed by 1-unit Runtime Cache tag epochs.
 *
 * Avoids storing multi-hundred-KB JSON payloads in Vercel Runtime Cache while preserving
 * global cross-instance invalidation whenever `revalidateTag(tag)` is called.
 */
export async function getOrComputeMemory<T>(
  key: string,
  options: MemoryCacheOptions,
  compute: () => Promise<T>
): Promise<T> {
  const { namespace, ttlMs, maxEntries = 32, tags } = options;
  const store = getNamespaceStore(namespace, maxEntries);
  const epochKey = await resolveCombinedEpochKey(tags);
  const now = Date.now();

  const existing = store.entries.get(key);
  if (existing && existing.epochKey === epochKey && existing.expiresAt > now) {
    // Refresh LRU recency order
    store.entries.delete(key);
    store.entries.set(key, existing);
    return existing.value as T;
  }

  const flightKey = `${key}::${epochKey}`;
  const existingFlight = store.inFlight.get(flightKey);
  if (existingFlight) {
    return existingFlight as Promise<T>;
  }

  const promise = (async () => {
    const value = await compute();
    const entry: CacheEntry<T> = {
      value,
      expiresAt: Date.now() + ttlMs,
      epochKey,
    };
    store.entries.delete(key);
    store.entries.set(key, entry);
    while (store.entries.size > store.maxEntries) {
      const oldestKey = store.entries.keys().next().value;
      if (oldestKey === undefined) break;
      store.entries.delete(oldestKey);
    }
    return value;
  })();

  store.inFlight.set(flightKey, promise);
  try {
    return await promise;
  } finally {
    if (store.inFlight.get(flightKey) === promise) {
      store.inFlight.delete(flightKey);
    }
  }
}

/** Test-only helpers to reset state or simulate tag revalidation in Vitest. */
export function __resetServerMemoryCacheForTests(): void {
  const reg = getRegistry();
  reg.namespaces.clear();
  customEpochResolver = null;
}

export function __setTagEpochResolverForTests(
  resolver: ((tag: CacheTag) => Promise<string>) | null
): void {
  customEpochResolver = resolver;
}
