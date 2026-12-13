import { createClient } from "@supabase/supabase-js";

import {
  createApiKeyForMerchant,
  invalidateLicenseKeyCache,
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
    // Merchant efektif: anggota tim masuk ke toko tim (bukan toko
    // sendiri), dan hanya role yang boleh mengelola perangkat.
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { can } = await import("@/lib/team-shared");
    const access = await resolveEffectiveMerchant(data.user.id);
    if (!can(access.role, "devices.manage")) {
      await auth.auth.signOut({ scope: "local" }).catch(() => undefined);
      return {
        ok: false,
        status: 403,
        error: "Role kamu di toko ini tidak boleh menyambungkan perangkat forwarder.",
      };
    }
    const merchant = access.merchant;
    const label = `Android: ${input.device.slice(0, 40) || "HP"}`;

    // Cap key forwarder aktif: batas perangkat paket bila diketahui,
    // selain itu 5. Login ulang label sama tidak menambah (key lama
    // label itu dicabut di bawah).
    const { data: activeKeys, error: countError } = await supabaseAdmin
      .from("api_keys")
      .select("id, label")
      .eq("merchant_id", merchant.id)
      .eq("is_active", true)
      .like("label", "Android:%")
      .limit(100);
    if (countError) throw new Error(countError.message);
    const otherDeviceKeys = (activeKeys ?? []).filter((k) => k.label !== label).length;
    let maxDeviceKeys = 5;
    try {
      const { getSubscriptionState } = await import("@/lib/subscription.server");
      const { PLANS } = await import("@/lib/subscription-shared");
      const state = await getSubscriptionState(merchant.id);
      if (state.available && state.row) {
        maxDeviceKeys = PLANS[state.effective.plan].maxDevices;
      }
    } catch {
      // Paket tidak terbaca: cap bawaan tetap berlaku.
    }
    if (otherDeviceKeys >= maxDeviceKeys) {
      await auth.auth.signOut({ scope: "local" }).catch(() => undefined);
      return {
        ok: false,
        status: 403,
        error: `Batas perangkat forwarder (${maxDeviceKeys}) sudah tercapai. Putuskan perangkat lama di dashboard dulu.`,
      };
    }

    // Satu device = satu key aktif. Login ulang mencabut key lama device yang sama.
    const { error: revokeError } = await supabaseAdmin
      .from("api_keys")
      .update({ is_active: false })
      .eq("merchant_id", merchant.id)
      .eq("label", label);
    if (revokeError) {
      throw new Error(revokeError.message);
    }

    invalidateLicenseKeyCache();
    const created = await createApiKeyForMerchant(merchant.id, label, "live", {
      scopes: ["ingest:write", "device:heartbeat"],
      expiresAt: new Date(Date.now() + 180 * 86_400_000).toISOString(),
    });
    try {
      const { writeAuditLog } = await import("@/lib/audit.server");
      await writeAuditLog({
        merchantId: merchant.id,
        userId: data.user.id,
        action: "app_login_key_issued",
        targetType: "api_key",
        metadata: { label, prefix: created.prefix, expires_days: 180 },
      });
    } catch {
      // Audit best-effort; login tetap jalan.
    }

    await supabaseAdmin
      .from("api_keys")
      .update({ last_used_at: new Date().toISOString() })
      .eq("merchant_id", merchant.id)
      .eq("key_prefix", created.prefix);

    await auth.auth.signOut({ scope: "local" }).catch(() => undefined);

    return {
      ok: true,
      licenseKey: created.key,
      storeName: merchant.store_name ?? "Toko Saya",
      email: data.user.email ?? input.email,
    };
  } catch (err) {
    await auth.auth.signOut({ scope: "local" }).catch(() => undefined);
    const rawMsg = err instanceof Error ? err.message : String(err ?? "");
    console.error("[appLogin] database error:", redactSensitiveLogText(rawMsg));

    if (isSupabaseAdminAuthError(err)) {
      return {
        ok: false,
        status: 500,
        error: "Konfigurasi server bermasalah. Hubungi dukungan.",
      };
    }

    return {
      ok: false,
      status: 500,
      error: "Gagal menerbitkan license key perangkat di database server.",
    };
  }
}
