import { createClient } from "@supabase/supabase-js";

import { ensureMerchant, createApiKeyForMerchant } from "@/lib/merchant.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Login email + password untuk aplikasi Android (Factqris Forwarder).
 * Setelah kredensial valid, server menerbitkan license key khusus device
 * sehingga user tidak perlu menyalin key secara manual.
 */
export async function loginForwarderDevice(input: {
  email: string;
  password: string;
  device: string;
}): Promise<
  | { ok: true; licenseKey: string; storeName: string; email: string }
  | { ok: false; status: number; error: string }
> {
  const url =
    process.env["VITE_SUPABASE_URL"] ??
    process.env["SUPABASE_URL"] ??
    "https://pnfrxqmvubpjcvleiibm.supabase.co";

  const anonKey =
    process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ??
    process.env["VITE_SUPABASE_ANON_KEY"] ??
    process.env["SUPABASE_PUBLISHABLE_KEY"] ??
    process.env["SUPABASE_ANON_KEY"] ??
    "sb_publishable_exC2FsYomJcylZaPUIgq1A_8BjkpSjp";

  const auth = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await auth.auth.signInWithPassword({
    email: input.email,
    password: input.password,
  });

  if (error || !data.user) {
    const message = /confirm/i.test(error?.message ?? "")
      ? "Email belum dikonfirmasi. Buka link konfirmasi di email kamu dulu."
      : "Email atau password salah.";
    return { ok: false, status: 401, error: message };
  }

  const merchant = await ensureMerchant(data.user.id);
  const label = `Android: ${input.device.slice(0, 40) || "HP"}`;

  // Satu device = satu key aktif. Login ulang mencabut key lama device yang sama.
  await supabaseAdmin
    .from("api_keys")
    .update({ is_active: false })
    .eq("merchant_id", merchant.id)
    .eq("label", label);

  const created = await createApiKeyForMerchant(merchant.id, label);

  await supabaseAdmin
    .from("api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("merchant_id", merchant.id)
    .eq("key_prefix", created.prefix);

  await auth.auth.signOut();

  return {
    ok: true,
    licenseKey: created.key,
    storeName: merchant.store_name ?? "Toko Saya",
    email: data.user.email ?? input.email,
  };
}
