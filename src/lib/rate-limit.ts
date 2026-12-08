const buckets = new Map<string, { hits: number[]; touchedAt: number }>();

export function consumeRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number
) {
  const now = Date.now();
  const bucket = buckets.get(key) || { hits: [], touchedAt: now };

  bucket.hits = bucket.hits.filter(time => now - time < windowMs);
  bucket.touchedAt = now;

  const allowed = bucket.hits.length < maxAttempts;
  let retryAfterSeconds = 0;

  if (allowed) {
    bucket.hits.push(now);
  } else {
    retryAfterSeconds = Math.max(
      1,
      Math.ceil((bucket.hits[0] + windowMs - now) / 1000)
    );
  }

  buckets.set(key, bucket);

  if (buckets.size > 5000) {
    for (const [storedKey, storedBucket] of buckets) {
      if (now - storedBucket.touchedAt > 60 * 60 * 1000) {
        buckets.delete(storedKey);
      }
    }

    if (buckets.size > 5000) {
      const oldest = [...buckets.entries()]
        .sort((a, b) => a[1].touchedAt - b[1].touchedAt)
        .slice(0, buckets.size - 5000);

      for (const [storedKey] of oldest) {
        buckets.delete(storedKey);
      }
    }
  }

  return { allowed, retryAfterSeconds };
}

export function getRequestIp(req: Request) {
  const forwarded = req.headers.get("x-forwarded-for");
  const realIp = req.headers.get("x-real-ip");

  return (
    forwarded?.split(",")[0]?.trim().slice(0, 100) ||
    realIp?.trim().slice(0, 100) ||
    "unknown"
  );
}