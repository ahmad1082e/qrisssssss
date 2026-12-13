import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { generateLicenseKey } from "@/lib/keys.server";
import type { MerchantRow } from "@/lib/invoices.server";
import {
  defaultScopesFor,
  isKeyExpired,
  resolveKeyAccess,
  type ApiKeyScope,
  type ResolvedKeyAccess,
} from "@/lib/api-key-scope";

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

export type CreateApiKeyOptions = {
  scopes?: ApiKeyScope[];
  expiresAt?: string | null;
  deviceId?: string | null;
};

/** Kolom scope/environment belum ada (migration 20261214000000 belum jalan). */
export function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    /column .* does not exist|could not find the .* column/i.test(error.message ?? "")
  );
}

export async function createApiKeyForMerchant(
  merchantId: string,
  label: string,
  environment: "live" | "test" = "live",
  options: CreateApiKeyOptions = {},
): Promise<{ key: string; prefix: string }> {
  const { key, prefix, hash } = generateLicenseKey(environment);
  const cleanLabel = label.trim() || (environment === "test" ? "Sandbox Key" : "Default");
  const baseRow = {
    merchant_id: merchantId,
    label: cleanLabel,
    key_prefix: prefix,
    key_hash: hash,
    last_used_at: new Date().toISOString(),
  };
  const envName = environment === "test" ? "sandbox" : "live";
  const extendedRow = {
    ...baseRow,
    environment: envName,
    scopes: options.scopes ?? defaultScopesFor(envName, cleanLabel),
    expires_at: options.expiresAt ?? null,
    device_id: options.deviceId ?? null,
  };
  // Cast sempit: kolom baru belum ada di types.ts hasil generate.
  const insertRow = async (row: Record<string, unknown>) =>
    (supabaseAdmin.from("api_keys") as unknown as {
      insert: (r: Record<string, unknown>) => PromiseLike<{
        error: { code?: string; message: string } | null;
      }>;
    }).insert(row);
  let { error } = await insertRow(extendedRow);
  if (error && isMissingColumnError(error)) {
    // Degrade: scope tetap ditegakkan dari prefix/label server (api-key-scope).
    ({ error } = await insertRow(baseRow));
  }
  if (error) throw toMerchantDbError(error);
  return { key, prefix };
}

export type ResolvedLicenseKey = {
  merchantId: string;
  apiKeyId: string;
  access: ResolvedKeyAccess;
};

type KeyCacheItem = ResolvedLicenseKey & {
  cachedAt: number;
  lastUsedUpdated: number;
};

const keyCache = new Map<string, KeyCacheItem>();
const CACHE_TTL_MS = 15_000; // pendek supaya revoke/rotasi cepat berlaku
const LAST_USED_THROTTLE_MS = 60_000; // write to DB at most once per minute

/** Buang cache resolusi key (dipanggil saat revoke/rotasi/disconnect). */
export function invalidateLicenseKeyCache(apiKeyId?: string): void {
  if (!apiKeyId) {
    keyCache.clear();
    return;
  }
  for (const [hash, item] of keyCache.entries()) {
    if (item.apiKeyId === apiKeyId) keyCache.delete(hash);
  }
}

function touchLastUsed(apiKeyId: string): void {
  // PostgrestBuilder lazy: wajib .then() agar request benar-benar jalan.
  void supabaseAdmin
    .from("api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", apiKeyId)
    .then(
      () => undefined,
      () => undefined,
    );
}

type ApiKeySelectRow = {
  id: string;
  merchant_id: string;
  is_active: boolean;
  key_prefix: string;
  label: string;
  environment?: string | null;
  scopes?: unknown;
  expires_at?: string | null;
  device_id?: string | null;
};

async function selectApiKeyByHash(keyHash: string): Promise<ApiKeySelectRow | null> {
  const run = async (cols: string) =>
    (supabaseAdmin.from("api_keys") as unknown as {
      select: (c: string) => {
        eq: (col: string, val: string) => {
          maybeSingle: () => PromiseLike<{
            data: ApiKeySelectRow | null;
            error: { code?: string; message: string } | null;
          }>;
        };
      };
    })
      .select(cols)
      .eq("key_hash", keyHash)
      .maybeSingle();
  let { data, error } = await run(
    "id, merchant_id, is_active, key_prefix, label, environment, scopes, expires_at, device_id",
  );
  if (error && isMissingColumnError(error)) {
    ({ data, error } = await run("id, merchant_id, is_active, key_prefix, label"));
  }
  if (error && error.code !== "PGRST116") throw toMerchantDbError(error);
  return data;
}

export async function resolveMerchantByLicenseKey(
  keyHash: string,
): Promise<ResolvedLicenseKey | null> {
  const now = Date.now();
  const cached = keyCache.get(keyHash);

  if (cached && now - cached.cachedAt < CACHE_TTL_MS) {
    if (isKeyExpired(cached.access, new Date(now))) {
      keyCache.delete(keyHash);
      return null;
    }
    if (now - cached.lastUsedUpdated > LAST_USED_THROTTLE_MS) {
      cached.lastUsedUpdated = now;
      touchLastUsed(cached.apiKeyId);
    }
    return { merchantId: cached.merchantId, apiKeyId: cached.apiKeyId, access: cached.access };
  }

  const data = await selectApiKeyByHash(keyHash);
  if (!data || !data.is_active) {
    keyCache.delete(keyHash);
    return null;
  }
  const access = resolveKeyAccess(data);
  if (isKeyExpired(access, new Date(now))) {
    keyCache.delete(keyHash);
    return null;
  }

  keyCache.set(keyHash, {
    merchantId: data.merchant_id,
    apiKeyId: data.id,
    access,
    cachedAt: now,
    lastUsedUpdated: now,
  });
  touchLastUsed(data.id);
  return { merchantId: data.merchant_id, apiKeyId: data.id, access };
}
