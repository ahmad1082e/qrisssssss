// In-memory sliding window rate limiter for FALYZX GATEWAY API
type RateLimitRecord = {
  tokens: number;
  lastRefill: number;
};

const store = new Map<string, RateLimitRecord>();

export type RateLimitOptions = {
  max?: number;
  windowMs?: number;
};

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
};

/**
 * Check rate limit for a specific identifier (API key hash or IP address).
 * Supports both options object: { max, windowMs } and parameters: (limit, windowSeconds).
 */
export function checkRateLimit(
  identifier: string,
  optionsOrLimit?: RateLimitOptions | number,
  legacyWindowSeconds?: number,
): RateLimitResult {
  let limit = 60;
  let windowMs = 60_000;

  if (typeof optionsOrLimit === "number") {
    limit = optionsOrLimit;
    if (typeof legacyWindowSeconds === "number") {
      windowMs = legacyWindowSeconds * 1000;
    }
  } else if (optionsOrLimit && typeof optionsOrLimit === "object") {
    if (typeof optionsOrLimit.max === "number") limit = optionsOrLimit.max;
    if (typeof optionsOrLimit.windowMs === "number") windowMs = optionsOrLimit.windowMs;
  }

  const now = Date.now();
  let record = store.get(identifier);

  if (!record) {
    record = { tokens: limit - 1, lastRefill: now };
    store.set(identifier, record);
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - 1),
      resetSeconds: Math.ceil(windowMs / 1000),
    };
  }

  // Refill tokens if the window has elapsed
  const elapsed = now - record.lastRefill;
  if (elapsed >= windowMs) {
    record.tokens = limit - 1;
    record.lastRefill = now;
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - 1),
      resetSeconds: Math.ceil(windowMs / 1000),
    };
  }

  // Deduct token if available
  if (record.tokens > 0) {
    record.tokens -= 1;
    const remainingTime = Math.ceil((windowMs - elapsed) / 1000);
    return {
      allowed: true,
      limit,
      remaining: record.tokens,
      resetSeconds: Math.max(1, remainingTime),
    };
  }

  // Rate limit exceeded
  const remainingTime = Math.ceil((windowMs - elapsed) / 1000);
  return {
    allowed: false,
    limit,
    remaining: 0,
    resetSeconds: Math.max(1, remainingTime),
  };
}

/**
 * Periodically purge stale records to prevent memory leak
 */
if (typeof setInterval !== "undefined") {
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, record] of store.entries()) {
      if (now - record.lastRefill > 180_000) {
        store.delete(key);
      }
    }
  }, 60_000);

  if (cleanupTimer && typeof cleanupTimer.unref === "function") {
    cleanupTimer.unref();
  }
}
