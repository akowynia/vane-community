interface RateBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateBucket>();
const MAX_BUCKETS = 2000;

export type DiscoverRateAction =
  | 'discover_refresh'
  | 'discover_search'
  | 'discover_source_mutate';

const ACTION_LIMITS: Record<
  DiscoverRateAction,
  { maxRequests: number; windowMs: number }
> = {
  discover_refresh: { maxRequests: 15, windowMs: 60_000 },
  discover_search: { maxRequests: 12, windowMs: 60_000 },
  discover_source_mutate: { maxRequests: 20, windowMs: 60_000 },
};

const pruneBuckets = (now: number) => {
  if (buckets.size < MAX_BUCKETS) return;

  // First evict stale entries older than 120 seconds
  for (const [key, bucket] of buckets.entries()) {
    if (
      bucket.timestamps.length === 0 ||
      now - bucket.timestamps[bucket.timestamps.length - 1] > 120_000
    ) {
      buckets.delete(key);
    }
  }

  // Hard cap: evict oldest entries (Map preserves insertion/LRU order)
  while (buckets.size >= MAX_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) break;
    buckets.delete(oldestKey);
  }
};

export const checkDiscoverRateLimit = (
  actorKey: string,
  action: DiscoverRateAction,
): { allowed: boolean; retryAfterSeconds?: number } => {
  const now = Date.now();
  const config = ACTION_LIMITS[action];
  const fullKey = `${actorKey}:${action}`;

  const existing = buckets.get(fullKey) || { timestamps: [] };
  const validTimestamps = existing.timestamps.filter(
    (ts) => now - ts < config.windowMs,
  );

  if (!buckets.has(fullKey)) {
    pruneBuckets(now);
  }

  if (validTimestamps.length >= config.maxRequests) {
    const oldest = validTimestamps[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((config.windowMs - (now - oldest)) / 1000),
    );
    buckets.delete(fullKey);
    buckets.set(fullKey, { timestamps: validTimestamps });
    return { allowed: false, retryAfterSeconds };
  }

  validTimestamps.push(now);
  buckets.delete(fullKey);
  buckets.set(fullKey, { timestamps: validTimestamps });
  return { allowed: true };
};
