import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { generateLicenseKey } from "@/lib/keys.server";
import type { MerchantRow } from "@/lib/invoices.server";

const MERCHANT_SELECT =
  "id, user_id, store_name, qris_static, qris_merchant_name, unique_code_enabled, qr_ttl_minutes, created_at";

export type FullMerchant = MerchantRow & {
  user_id: string;
  qris_merchant_name: string | null;
  created_at: string;
};

export async function ensureMerchant(userId: string, fallbackName?: string): Promise<FullMerchant> {
  const { data: existing } = await supabaseAdmin
    .from("merchants")
    .select(MERCHANT_SELECT)
    .eq("user_id", userId)
    .maybeSingle();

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
    throw new Error(error.message);
  }

  await createApiKeyForMerchant(created.id, "Default");
  return created as FullMerchant;
}


export async function createApiKeyForMerchant(
  merchantId: string,
  label: string,
): Promise<{ key: string; prefix: string }> {
  const { key, prefix, hash } = generateLicenseKey();
  const { error } = await supabaseAdmin.from("api_keys").insert({
    merchant_id: merchantId,
    label: label.trim() || "Default",
    key_prefix: prefix,
    key_hash: hash,
  });
  if (error) throw new Error(error.message);
  return { key, prefix };
}

export async function resolveMerchantByLicenseKey(
  keyHash: string,
): Promise<{ merchantId: string; apiKeyId: string } | null> {
  const { data } = await supabaseAdmin
    .from("api_keys")
    .select("id, merchant_id, is_active")
    .eq("key_hash", keyHash)
    .maybeSingle();

  if (!data || !data.is_active) return null;

  await supabaseAdmin
    .from("api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", data.id);

  return { merchantId: data.merchant_id, apiKeyId: data.id };
}
