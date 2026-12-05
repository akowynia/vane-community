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
  if (buckets.size <= MAX_BUCKETS) return;
  for (const [key, bucket] of buckets.entries()) {
    if (
      bucket.timestamps.length === 0 ||
      now - bucket.timestamps[bucket.timestamps.length - 1] > 120_000
    ) {
      buckets.delete(key);
    }
    if (buckets.size <= MAX_BUCKETS) break;
  }
};

export const checkDiscoverRateLimit = (
  actorKey: string,
  action: DiscoverRateAction,
): { allowed: boolean; retryAfterSeconds?: number } => {
  const now = Date.now();
  const config = ACTION_LIMITS[action];
  const fullKey = `${actorKey}:${action}`;

  pruneBuckets(now);

  const existing = buckets.get(fullKey) || { timestamps: [] };
  const validTimestamps = existing.timestamps.filter(
    (ts) => now - ts < config.windowMs,
  );

  if (validTimestamps.length >= config.maxRequests) {
    const oldest = validTimestamps[0];
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((config.windowMs - (now - oldest)) / 1000),
    );
    buckets.set(fullKey, { timestamps: validTimestamps });
    return { allowed: false, retryAfterSeconds };
  }

  validTimestamps.push(now);
  buckets.set(fullKey, { timestamps: validTimestamps });
  return { allowed: true };
};
