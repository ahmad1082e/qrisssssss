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
  // Batas ukuran store: identifier palsu tidak boleh menguras memori.
  if (store.size > 50_000) {
    for (const [key, rec] of store.entries()) {
      if (now - rec.lastRefill > windowMs) store.delete(key);
      if (store.size <= 40_000) break;
    }
    if (store.size > 50_000 && !store.has(identifier)) {
      return { allowed: false, limit, remaining: 0, resetSeconds: Math.ceil(windowMs / 1000) };
    }
  }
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

/**
 * Rate limit persisten lewat RPC public.falyzx_rate_limit_hit
 * (migration 20261213030000), supaya batas tetap berlaku setelah server
 * restart dan bila nanti ada lebih dari satu proses. Identifier di-hash
 * sebelum dikirim agar IP/id kunci tidak tersimpan mentah.
 *
 * Bila tabel/RPC belum ada (migration belum dijalankan user) atau RPC
 * gagal, jatuh ke limiter in-memory di atas — permintaan tidak diblokir
 * hanya karena migration belum jalan.
 */
export async function checkRateLimitPersistent(
  identifier: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  try {
    const { createHash } = await import("node:crypto");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const hashed = createHash("sha256").update(identifier).digest("hex");
    // RPC baru belum ada di types.ts hasil generate; panggil lewat cast sempit.
    type RpcCaller = (
      fn: string,
      args: Record<string, string | number>,
    ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
    const callRpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as RpcCaller;
    const { data, error } = await callRpc("falyzx_rate_limit_hit", {
      p_identifier: hashed,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (error) throw new Error(error.message);
    const row = (Array.isArray(data) ? data[0] : data) as
      | { allowed?: unknown; remaining?: unknown; reset_seconds?: unknown }
      | undefined;
    if (!row || typeof row.allowed !== "boolean") {
      throw new Error("Respons rate limit tidak dikenal.");
    }
    return {
      allowed: row.allowed,
      limit,
      remaining: Math.max(0, Number(row.remaining ?? 0)),
      resetSeconds: Math.max(1, Number(row.reset_seconds ?? windowSeconds)),
    };
  } catch {
    return checkRateLimit(identifier, limit, windowSeconds);
  }
}
