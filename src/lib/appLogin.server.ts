import { createClient } from "@supabase/supabase-js";

import {
  ensureMerchant,
  createApiKeyForMerchant,
  isSupabaseAdminAuthError,
} from "@/lib/merchant.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { redactSensitiveLogText } from "@/lib/security.server";

/**
 * Login email + password untuk aplikasi Android (FALYZX Gateway).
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
  const url = (
    process.env["VITE_SUPABASE_URL"] ||
    process.env["SUPABASE_URL"]
  )?.trim();

  const anonKey = (
    process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ||
    process.env["VITE_SUPABASE_ANON_KEY"] ||
    process.env["SUPABASE_PUBLISHABLE_KEY"] ||
    process.env["SUPABASE_ANON_KEY"]
  )?.trim();

  if (!url) {
    throw new Error(
      "CRITICAL CONFIGURATION ERROR: VITE_SUPABASE_URL or SUPABASE_URL is missing from environment variables.",
    );
  }
  if (!anonKey) {
    throw new Error(
      "CRITICAL CONFIGURATION ERROR: VITE_SUPABASE_PUBLISHABLE_KEY or SUPABASE_PUBLISHABLE_KEY is missing from environment variables.",
    );
  }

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

  try {
    const merchant = await ensureMerchant(data.user.id);
    const label = `Android: ${input.device.slice(0, 40) || "HP"}`;

    // Satu device = satu key aktif. Login ulang mencabut key lama device yang sama.
    const { error: revokeError } = await supabaseAdmin
      .from("api_keys")
      .update({ is_active: false })
      .eq("merchant_id", merchant.id)
      .eq("label", label);
    if (revokeError) {
      throw new Error(revokeError.message);
    }

    const created = await createApiKeyForMerchant(merchant.id, label);

    await supabaseAdmin
      .from("api_keys")
      .update({ last_used_at: new Date().toISOString() })
      .eq("merchant_id", merchant.id)
      .eq("key_prefix", created.prefix);

    await auth.auth.signOut().catch(() => undefined);

    return {
      ok: true,
      licenseKey: created.key,
      storeName: merchant.store_name ?? "Toko Saya",
      email: data.user.email ?? input.email,
    };
  } catch (err) {
    await auth.auth.signOut().catch(() => undefined);
    const rawMsg = err instanceof Error ? err.message : String(err ?? "");
    console.error("[appLogin] database error:", redactSensitiveLogText(rawMsg));

    if (isSupabaseAdminAuthError(err)) {
      return {
        ok: false,
        status: 500,
        error:
          "Konfigurasi SUPABASE_SERVICE_ROLE_KEY server tidak valid atau kedaluwarsa. Perbarui di Vercel Environment Variables lalu redeploy.",
      };
    }

    return {
      ok: false,
      status: 500,
      error: "Gagal menerbitkan license key perangkat di database server.",
    };
  }
}
