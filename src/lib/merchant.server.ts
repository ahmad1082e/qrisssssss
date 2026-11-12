import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { generateLicenseKey } from "@/lib/keys.server";
import type { MerchantRow } from "@/lib/invoices.server";

const MERCHANT_SELECT =
  "id, user_id, store_name, qris_static, qris_merchant_name, unique_code_enabled, qr_ttl_minutes, telegram_chat_id, telegram_link_token, created_at";

export class SupabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SupabaseConfigError";
  }
}

export function isSupabaseAdminAuthError(error: unknown): boolean {
  if (error instanceof SupabaseConfigError) return true;
  const msg = error instanceof Error ? error.message : String((error as { message?: unknown })?.message ?? error ?? "");
  return /unregistered api key|invalid api key|SUPABASE_SERVICE_ROLE_KEY|permission denied|jwt/i.test(msg);
}

function toMerchantDbError(error: { message?: string; code?: string }): Error {
  const msg = error.message ?? "Database error";
  if (isSupabaseAdminAuthError(msg)) {
    return new SupabaseConfigError(
      `Konfigurasi SUPABASE_SERVICE_ROLE_KEY server bermasalah (${msg}). Perbarui key di Environment Variables lalu redeploy.`,
    );
  }
  return new Error(msg);
}

export type FullMerchant = MerchantRow & {
  user_id: string;
  qris_merchant_name: string | null;
  telegram_chat_id: string | null;
  telegram_link_token: string | null;
  created_at: string;
};

export async function ensureMerchant(userId: string, fallbackName?: string): Promise<FullMerchant> {
  const { data: existing, error: selectError } = await supabaseAdmin
    .from("merchants")
    .select(MERCHANT_SELECT)
    .eq("user_id", userId)
    .maybeSingle();

  if (selectError && selectError.code !== "PGRST116") {
    throw toMerchantDbError(selectError);
  }

  if (existing) return existing as FullMerchant;

  const { data: created, error } = await supabaseAdmin
    .from("merchants")
    .insert({ user_id: userId, store_name: fallbackName?.trim() || "Toko Saya" })
    .select(MERCHANT_SELECT)
    .single();

  if (error) {
    // Concurrent requests can race on the unique user_id constraint.
    const { data: raced } = await supabaseAdmin
      .from("merchants")
      .select(MERCHANT_SELECT)
      .eq("user_id", userId)
      .maybeSingle();
    if (raced) return raced as FullMerchant;
    throw toMerchantDbError(error);
  }

  await createApiKeyForMerchant(created.id, "Default");
  return created as FullMerchant;
}

export async function createApiKeyForMerchant(
  merchantId: string,
  label: string,
  environment: "live" | "test" = "live",
): Promise<{ key: string; prefix: string }> {
  const { key, prefix, hash } = generateLicenseKey(environment);
  const { error } = await supabaseAdmin.from("api_keys").insert({
    merchant_id: merchantId,
    label: label.trim() || (environment === "test" ? "Sandbox Key" : "Default"),
    key_prefix: prefix,
    key_hash: hash,
    last_used_at: new Date().toISOString(),
  });
  if (error) throw toMerchantDbError(error);
  return { key, prefix };
}

type KeyCacheItem = {
  merchantId: string;
  apiKeyId: string;
  cachedAt: number;
  lastUsedUpdated: number;
};

const keyCache = new Map<string, KeyCacheItem>();
const CACHE_TTL_MS = 60_000; // 60 seconds TTL
const LAST_USED_THROTTLE_MS = 60_000; // write to DB at most once per minute

export async function resolveMerchantByLicenseKey(
  keyHash: string,
): Promise<{ merchantId: string; apiKeyId: string } | null> {
  const now = Date.now();
  const cached = keyCache.get(keyHash);

  if (cached && now - cached.cachedAt < CACHE_TTL_MS) {
    if (now - cached.lastUsedUpdated > LAST_USED_THROTTLE_MS) {
      cached.lastUsedUpdated = now;
      void supabaseAdmin
        .from("api_keys")
        .update({ last_used_at: new Date().toISOString() })
        .eq("id", cached.apiKeyId);
    }
    return { merchantId: cached.merchantId, apiKeyId: cached.apiKeyId };
  }

  const { data, error } = await supabaseAdmin
    .from("api_keys")
    .select("id, merchant_id, is_active")
    .eq("key_hash", keyHash)
    .maybeSingle();

  if (error && error.code !== "PGRST116") {
    throw toMerchantDbError(error);
  }

  if (!data || !data.is_active) {
    keyCache.delete(keyHash);
    return null;
  }

  keyCache.set(keyHash, {
    merchantId: data.merchant_id,
    apiKeyId: data.id,
    cachedAt: now,
    lastUsedUpdated: now,
  });

  // Non-blocking fire-and-forget update to eliminate delay
  void supabaseAdmin
    .from("api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", data.id);

  return { merchantId: data.merchant_id, apiKeyId: data.id };
}
