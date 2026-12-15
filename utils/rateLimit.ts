const buckets = new Map<string, number[]>();
const MAX_BUCKETS = 2000;

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  now = Date.now()
): { ok: boolean; remaining: number; retryAfterSeconds: number } {
  const cutoff = now - windowMs;
  if (buckets.size > MAX_BUCKETS) {
    for (const [k, stamps] of buckets) {
      if (stamps.length === 0 || stamps[stamps.length - 1] <= cutoff) {
        buckets.delete(k);
      }
    }
  }

  const recent = (buckets.get(key) ?? []).filter((t) => t > cutoff);
  if (recent.length >= maxRequests) {
    buckets.set(key, recent);
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { ok: false, remaining: 0, retryAfterSeconds };
  }

  recent.push(now);
  buckets.set(key, recent);
  return {
    ok: true,
    remaining: Math.max(0, maxRequests - recent.length),
    retryAfterSeconds: 0,
  };
}
