/**
 * In-memory sliding window rate limiter for server endpoints.
 * Helps prevent brute-force attacks and request spamming on public endpoints.
 */

type RateLimitRecord = {
  timestamps: number[];
};

const memoryStore = new Map<string, RateLimitRecord>();

// Clean up stale entries every 5 minutes
if (typeof globalThis !== "undefined") {
  const timerKey = Symbol.for("ratelimit_cleanup_timer");
  if (!(globalThis as unknown as Record<symbol, boolean>)[timerKey]) {
    (globalThis as unknown as Record<symbol, boolean>)[timerKey] = true;
    setInterval(() => {
      const now = Date.now();
      for (const [key, record] of memoryStore.entries()) {
        record.timestamps = record.timestamps.filter((ts) => now - ts < 15 * 60 * 1000);
        if (record.timestamps.length === 0) {
          memoryStore.delete(key);
        }
      }
    }, 5 * 60 * 1000);
  }
}

export function checkRateLimit(
  identifier: string,
  options: { max: number; windowMs: number } = { max: 20, windowMs: 60 * 1000 },
): { allowed: boolean; remaining: number; resetMs: number } {
  const now = Date.now();
  const windowStart = now - options.windowMs;

  let record = memoryStore.get(identifier);
  if (!record) {
    record = { timestamps: [] };
    memoryStore.set(identifier, record);
  }

  // Retain timestamps within current window
  record.timestamps = record.timestamps.filter((ts) => ts > windowStart);

  if (record.timestamps.length >= options.max) {
    const oldest = record.timestamps[0] ?? now;
    const resetMs = Math.max(0, oldest + options.windowMs - now);
    return { allowed: false, remaining: 0, resetMs };
  }

  record.timestamps.push(now);
  const remaining = Math.max(0, options.max - record.timestamps.length);
  return { allowed: true, remaining, resetMs: options.windowMs };
}
