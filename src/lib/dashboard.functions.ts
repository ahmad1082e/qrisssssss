import { dbError } from "@/lib/db-error";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type WorkspaceSummary = {
  /** Role efektif sesi ini di toko (pemilik atau anggota tim). */
  myRole: "owner" | "admin" | "developer" | "finance" | "viewer";
  /** Admin platform (user_roles), untuk menyembunyikan menu admin global. */
  isGlobalAdmin: boolean;
  merchant: {
    id: string;
    storeName: string;
    hasQris: boolean;
    qrisMerchantName: string | null;
    uniqueCodeEnabled: boolean;
    qrTtlMinutes: number;
  };
  apiKey: {
    id: string;
    label: string;
    prefix: string;
    webhookUrl: string | null;
    lastUsedAt: string | null;
  } | null;
  webhookSecretMasked: string | null;
  hasWebhookSecret: boolean;
  stats: {
    paidToday: number;
    amountToday: number;
    pendingCount: number;
    totalInvoices: number;
    totalPaidCount: number;
    totalPaidAmount: number;
  };
};

export const getWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<WorkspaceSummary> => {
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { maskSecretValue } = await import("@/lib/security.server");

    const access = await resolveEffectiveMerchant(
      context.userId,
      (context.claims as { email?: string } | null)?.email?.split("@")[0],
    );
    const merchant = access.merchant;

    const { data: allKeys } = await supabaseAdmin
      .from("api_keys")
      .select("id, label, key_prefix, webhook_url, webhook_secret, last_used_at, created_at")
      .eq("merchant_id", merchant.id)
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(100);

    // Cari timestamp last_used_at paling baru dari seluruh perangkat atau API key merchant
    const latestLastUsedAt = allKeys?.reduce<string | null>((latest, current) => {
      if (!current.last_used_at) return latest;
      if (!latest) return current.last_used_at;
      return new Date(current.last_used_at).getTime() > new Date(latest).getTime()
        ? current.last_used_at
        : latest;
    }, null);

    // Gunakan key yang paling aktif atau default
    const key =
      (latestLastUsedAt ? allKeys?.find((k) => k.last_used_at === latestLastUsedAt) : null) ??
      allKeys?.find((k) => k.label.toLowerCase() === "default") ??
      allKeys?.[0];

    // Statistik workspace: RPC agregasi bila migration analitik sudah
    // dijalankan; bila belum, query terarah (count + baris lunas hari ini
    // WIB + total lunas berhalaman) — tidak lagi memuat seluruh tagihan
    // tanpa batas, dan "hari ini" memakai Asia/Jakarta sama seperti
    // getTodaySummary.
    const { wibDateString, wibDayStart, shiftWibDate } = await import("@/lib/analytics-shared");
    const { fetchWorkspaceStatsRpc } = await import("@/lib/analytics.server");
    const todayStr = wibDateString(new Date());
    const todayStart = wibDayStart(todayStr);
    const todayEnd = wibDayStart(shiftWibDate(todayStr, 1));

    let stats = await fetchWorkspaceStatsRpc(merchant.id, todayStart, todayEnd);
    if (!stats) {
      const sandboxFree = <Q extends { or: (filters: string) => Q }>(query: Q): Q =>
        query
          .or("description.is.null,description.not.ilike.%[SANDBOX]%")
          .or("external_id.is.null,external_id.not.ilike.SANDBOX-%");
      const countWhere = async (
        query: PromiseLike<{ count: number | null; error: { message: string } | null }>,
      ) => {
        const { count, error } = await query;
        if (error) throw dbError(error);
        return count ?? 0;
      };
      const baseCount = () =>
        sandboxFree(
          supabaseAdmin
            .from("invoices")
            .select("id", { count: "exact", head: true })
            .eq("merchant_id", merchant.id),
        );
      const [totalInvoices, pendingCount, paidTodayRows, allPaidRows] = await Promise.all([
        countWhere(baseCount()),
        countWhere(baseCount().eq("status", "PENDING")),
        fetchAllInvoicePages((from, to) =>
          sandboxFree(
            supabaseAdmin
              .from("invoices")
              .select("id, amount_final")
              .eq("merchant_id", merchant.id)
              .eq("status", "PAID")
              .gte("paid_at", todayStart.toISOString())
              .lt("paid_at", todayEnd.toISOString()),
          )
            .order("paid_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        ),
        fetchAllInvoicePages((from, to) =>
          sandboxFree(
            supabaseAdmin
              .from("invoices")
              .select("id, amount_final")
              .eq("merchant_id", merchant.id)
              .eq("status", "PAID"),
          )
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        ),
      ]);
      stats = {
        paidToday: paidTodayRows.length,
        amountToday: paidTodayRows.reduce((sum, row) => sum + row.amount_final, 0),
        pendingCount,
        totalInvoices,
        totalPaidCount: allPaidRows.length,
        totalPaidAmount: allPaidRows.reduce((sum, row) => sum + row.amount_final, 0),
      };
    }

    const { can } = await import("@/lib/team-shared");
    const { isAdminUser } = await import("@/lib/security.server");
    const { decryptWebhookSecret } = await import("@/lib/webhook-secret.server");
    const canSeeIntegrations = can(access.role, "integrations.manage");
    // Masking dari plaintext hasil dekripsi; jangan tampilkan potongan
    // ciphertext. Terenkripsi tapi kunci hilang -> bullet penuh.
    const plainWebhookSecret = key?.webhook_secret
      ? decryptWebhookSecret(key.webhook_secret)
      : null;
    const webhookSecretMasked =
      canSeeIntegrations && key?.webhook_secret
        ? plainWebhookSecret
          ? maskSecretValue(plainWebhookSecret, 6)
          : "••••••••••••"
        : null;
    return {
      myRole: access.role,
      isGlobalAdmin: await isAdminUser(context.userId),
      merchant: {
        id: merchant.id,
        storeName: merchant.store_name,
        hasQris: Boolean(merchant.qris_static),
        qrisMerchantName: merchant.qris_merchant_name,
        uniqueCodeEnabled: merchant.unique_code_enabled,
        qrTtlMinutes: merchant.qr_ttl_minutes,
      },
      apiKey:
        canSeeIntegrations && key
          ? {
              id: key.id,
              label: key.label,
              prefix: key.key_prefix,
              webhookUrl: key.webhook_url,
              lastUsedAt: latestLastUsedAt ?? key.last_used_at,
            }
          : null,
      webhookSecretMasked,
      hasWebhookSecret: canSeeIntegrations && Boolean(key?.webhook_secret),
      stats,
    };
  });

export type MerchantSearchResult = {
  transactions: {
    invoiceRef: string;
    description: string | null;
    customerName: string | null;
    amountFinal: number;
    status: string;
    createdAt: string;
  }[];
  devices: {
    id: string;
    deviceName: string | null;
    apkVersion: string | null;
    lastSeenAt: string | null;
    revoked: boolean;
  }[];
  devicesAvailable: boolean;
};

/**
 * Pencarian global dashboard: hanya data merchant efektif sesi ini.
 * Transaksi dicari dari referensi/deskripsi/nama pembeli; perangkat dari
 * daftar perangkat merchant yang sama. Tidak ada data merchant lain.
 */
export const searchMerchant = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: { query: string }) =>
    z.object({ query: z.string().trim().min(2).max(80) }).parse(input),
  )
  .handler(async ({ data, context }): Promise<MerchantSearchResult> => {
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { listDevicesForMerchant } = await import("@/lib/devices.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;

    // Escape wildcard ilike agar kata kunci diperlakukan sebagai teks biasa.
    const term = data.query.replace(/[%_\\]/g, (ch) => `\\${ch}`);
    const pattern = `%${term}%`;
    const { data: rows, error } = await supabaseAdmin
      .from("invoices")
      .select("invoice_ref, description, customer_name, amount_final, status, created_at")
      .eq("merchant_id", merchant.id)
      .or(
        `invoice_ref.ilike.${pattern},description.ilike.${pattern},customer_name.ilike.${pattern},external_id.ilike.${pattern}`,
      )
      .order("created_at", { ascending: false })
      .limit(8);
    if (error) throw dbError(error, "searchMerchant");

    const deviceResult = await listDevicesForMerchant(merchant.id).catch(() => ({
      available: false,
      devices: [],
    }));
    const needle = data.query.toLowerCase();
    const devices = deviceResult.devices
      .filter(
        (device) =>
          (device.deviceName ?? "").toLowerCase().includes(needle) ||
          (device.apkVersion ?? "").toLowerCase().includes(needle),
      )
      .slice(0, 5)
      .map((device) => ({
        id: device.id,
        deviceName: device.deviceName,
        apkVersion: device.apkVersion,
        lastSeenAt: device.lastSeenAt,
        revoked: Boolean(device.revokedAt),
      }));

    return {
      transactions: (rows ?? []).map((row) => ({
        invoiceRef: row.invoice_ref,
        description: row.description,
        customerName: row.customer_name,
        amountFinal: row.amount_final,
        status: row.status,
        createdAt: row.created_at,
      })),
      devices,
      devicesAvailable: deviceResult.available,
    };
  });

export const saveQrisPayload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { payload: string }) =>
    z.object({ payload: z.string().min(30).max(1200) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { validateStaticQris, normalizeQrisInput } = await import("@/lib/qris");

    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "qris.manage");
    const payload = normalizeQrisInput(data.payload);
    const info = validateStaticQris(payload);

    const { error } = await supabaseAdmin
      .from("merchants")
      .update({ qris_static: payload, qris_merchant_name: info.merchantName })
      .eq("id", merchant.id);
    if (error) throw dbError(error, "saveQrisPayload");
    const { writeAuditLog } = await import("@/lib/audit.server");
    await writeAuditLog({
      merchantId: merchant.id,
      userId: context.userId,
      action: "qris_payload_changed",
      targetType: "merchant",
      metadata: { merchant_name: info.merchantName, city: info.merchantCity },
    });

    return { merchantName: info.merchantName, city: info.merchantCity, wasStatic: info.isStatic };
  });

export const updateMerchantSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { storeName: string; uniqueCodeEnabled: boolean; ttlMinutes: number }) =>
    z
      .object({
        storeName: z.string().min(2).max(80),
        uniqueCodeEnabled: z.boolean(),
        ttlMinutes: z.number().int().min(3).max(720),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "settings.manage");

    const { error } = await supabaseAdmin
      .from("merchants")
      .update({
        store_name: data.storeName.trim(),
        unique_code_enabled: data.uniqueCodeEnabled,
        qr_ttl_minutes: data.ttlMinutes,
      })
      .eq("id", merchant.id);
    if (error) throw dbError(error);
    return { ok: true };
  });

export const getMerchantBrandingAction = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { getBrandingForMerchant } = await import("@/lib/branding.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    const branding = await getBrandingForMerchant(merchant.id);
    return {
      storeName: merchant.store_name,
      branding,
    };
  });

export const saveMerchantBrandingAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: {
      storeName: string;
      logoUrl: string;
      brandColor: string;
      checkoutHeadline: string;
      paymentDescription: string;
      footerText: string;
      supportContact: string;
    }) =>
      z
        .object({
          storeName: z.string().min(2).max(80),
          logoUrl: z.string().max(1000),
          brandColor: z
            .string()
            .regex(
              /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/,
              "Warna harus berupa kode hex yang valid (#10B981)",
            ),
          checkoutHeadline: z.string().max(150),
          paymentDescription: z.string().max(300),
          footerText: z.string().max(250),
          supportContact: z.string().max(200),
        })
        .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { saveBrandingForMerchant } = await import("@/lib/branding.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "settings.manage");

    // Update store_name in Supabase database
    const { error: dbError } = await supabaseAdmin
      .from("merchants")
      .update({ store_name: data.storeName.trim() })
      .eq("id", merchant.id);

    if (dbError) throw new Error("Gagal menyimpan branding. Coba lagi sebentar.");

    // Save branding configuration into Supabase Storage bucket
    const saved = await saveBrandingForMerchant(merchant.id, {
      logoUrl: data.logoUrl,
      brandColor: data.brandColor,
      checkoutHeadline: data.checkoutHeadline,
      paymentDescription: data.paymentDescription,
      footerText: data.footerText,
      supportContact: data.supportContact,
    });

    return { ok: true, branding: saved, storeName: data.storeName.trim() };
  });

export const uploadLogoAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { base64Data: string; mimeType: string }) =>
    z
      .object({
        base64Data: z.string().min(10).max(2_900_000),
        mimeType: z.enum(["image/png", "image/jpeg", "image/svg+xml", "image/webp"]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { uploadLogoToStorage } = await import("@/lib/branding.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "settings.manage");

    const result = await uploadLogoToStorage(merchant.id, data.base64Data, data.mimeType);
    return result;
  });

export const rotateLicenseKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { checkRateLimit } = await import("@/lib/ratelimit.server");
    const limit = checkRateLimit(`rotate_key:${context.userId}`, { max: 10, windowMs: 60_000 });
    if (!limit.allowed) {
      throw new Error("Terlalu banyak permintaan rotasi API Key. Tunggu 1 menit.");
    }
    const { createApiKeyForMerchant } = await import("@/lib/merchant.server");
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "api_keys.manage");
    // Rotasi hanya key live non-forwarder; sandbox dan key Android
    // tidak ikut dicabut. Webhook URL + secret diteruskan ke key baru.
    const { data: previous } = await supabaseAdmin
      .from("api_keys")
      .select("id, webhook_url, webhook_secret")
      .eq("merchant_id", merchant.id)
      .eq("is_active", true)
      .like("key_prefix", "csk_live%")
      .not("label", "ilike", "Android:%")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { error: deactivateError } = await supabaseAdmin
      .from("api_keys")
      .update({ is_active: false })
      .eq("merchant_id", merchant.id)
      .like("key_prefix", "csk_live%")
      .not("label", "ilike", "Android:%");
    if (deactivateError) throw new Error("Gagal memutar API key. Coba lagi sebentar.");

    const created = await createApiKeyForMerchant(merchant.id, "Default");
    const { invalidateLicenseKeyCache } = await import("@/lib/merchant.server");
    invalidateLicenseKeyCache();

    if (previous?.webhook_url || previous?.webhook_secret) {
      await supabaseAdmin
        .from("api_keys")
        .update({
          webhook_url: previous.webhook_url,
          ...(previous.webhook_secret ? { webhook_secret: previous.webhook_secret } : {}),
        })
        .eq("merchant_id", merchant.id)
        .eq("key_prefix", created.prefix);
    }

    const { writeAuditLog } = await import("@/lib/audit.server");
    await writeAuditLog({
      merchantId: merchant.id,
      userId: context.userId,
      action: "api_key_rotated",
      targetType: "api_key",
      metadata: { prefix: created.prefix },
    });
    return { key: created.key };
  });

export type ApiKeyItem = {
  id: string;
  label: string;
  prefix: string;
  environment: "live" | "test";
  isActive: boolean;
  lastUsedAt: string | null;
  createdAt: string;
};

export const listApiKeys = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ApiKeyItem[]> => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "integrations.manage");

    const { data } = await supabaseAdmin
      .from("api_keys")
      .select("id, label, key_prefix, is_active, last_used_at, created_at")
      .eq("merchant_id", merchant.id)
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(100);

    return (data ?? []).map((row) => ({
      id: row.id,
      label: row.label,
      prefix: row.key_prefix,
      environment: (row.key_prefix.startsWith("csk_test_") ? "test" : "live") as "live" | "test",
      isActive: row.is_active,
      lastUsedAt: row.last_used_at,
      createdAt: row.created_at,
    }));
  });

export const createApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { label?: string; environment?: "live" | "test" } | undefined) =>
    z
      .object({
        label: z.string().max(60).optional(),
        environment: z.enum(["live", "test"]).optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { checkRateLimit } = await import("@/lib/ratelimit.server");
    const limit = checkRateLimit(`create_key:${context.userId}`, { max: 15, windowMs: 60_000 });
    if (!limit.allowed) {
      throw new Error("Terlalu banyak pembuatan API Key dalam 1 menit.");
    }
    const { createApiKeyForMerchant } = await import("@/lib/merchant.server");
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "api_keys.manage");
    const env = data.environment ?? "live";
    const defaultLabel = env === "test" ? "Sandbox Test Key" : "Kunci Produksi";
    const label = data.label?.trim() || defaultLabel;
    const created = await createApiKeyForMerchant(merchant.id, label, env);
    const { writeAuditLog } = await import("@/lib/audit.server");
    await writeAuditLog({
      merchantId: merchant.id,
      userId: context.userId,
      action: "api_key_created",
      targetType: "api_key",
      metadata: { prefix: created.prefix, label, environment: env },
    });
    return { key: created.key, prefix: created.prefix, label, environment: env };
  });

export const revokeApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { apiKeyId: string }) =>
    z.object({ apiKeyId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "api_keys.manage");

    const { data: existing } = await supabaseAdmin
      .from("api_keys")
      .select("key_prefix, label")
      .eq("id", data.apiKeyId)
      .eq("merchant_id", merchant.id)
      .maybeSingle();

    const { error } = await supabaseAdmin
      .from("api_keys")
      .update({ is_active: false })
      .eq("id", data.apiKeyId)
      .eq("merchant_id", merchant.id);

    if (error) throw new Error("Gagal mencabut API key. Coba lagi sebentar.");
    const { invalidateLicenseKeyCache } = await import("@/lib/merchant.server");
    invalidateLicenseKeyCache(data.apiKeyId);
    const { writeAuditLog } = await import("@/lib/audit.server");
    await writeAuditLog({
      merchantId: merchant.id,
      userId: context.userId,
      action: "api_key_revoked",
      targetType: "api_key",
      targetId: data.apiKeyId,
      metadata: { prefix: existing?.key_prefix ?? null, label: existing?.label ?? null },
    });
    return { ok: true };
  });

export type WebhookDeliveryItem = {
  id: string;
  invoiceId: string | null;
  targetUrl: string;
  attempt: number;
  responseStatus: number | null;
  responseBody: string | null;
  succeeded: boolean;
  createdAt: string;
};

export type WebhookDeliveryPage = {
  items: WebhookDeliveryItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export const listWebhookDeliveries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(
    (
      input:
        { page?: number; pageSize?: number; status?: "ALL" | "SUCCEEDED" | "FAILED" } | undefined,
    ) =>
      z
        .object({
          page: z.number().int().min(1).max(10000).optional(),
          pageSize: z.number().int().min(5).max(50).optional(),
          status: z.enum(["ALL", "SUCCEEDED", "FAILED"]).optional(),
        })
        .parse(input ?? {}),
  )
  .handler(async ({ data, context }): Promise<WebhookDeliveryPage> => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "integrations.manage");

    const page = data.page ?? 1;
    const pageSize = data.pageSize ?? 15;
    let query = supabaseAdmin
      .from("webhook_deliveries")
      .select(
        "id, invoice_id, target_url, attempt, response_status, response_body, succeeded, created_at",
        { count: "exact" },
      )
      .eq("merchant_id", merchant.id);
    if (data.status === "SUCCEEDED") query = query.eq("succeeded", true);
    if (data.status === "FAILED") query = query.eq("succeeded", false);

    const from = (page - 1) * pageSize;
    const {
      data: rows,
      count,
      error,
    } = await query.order("created_at", { ascending: false }).range(from, from + pageSize - 1);
    if (error) throw dbError(error);

    const total = count ?? 0;
    return {
      items: (rows ?? []).map((row) => ({
        id: row.id,
        invoiceId: row.invoice_id,
        targetUrl: row.target_url,
        attempt: row.attempt,
        responseStatus: row.response_status,
        responseBody: row.response_body,
        succeeded: row.succeeded,
        createdAt: row.created_at,
      })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  });

/**
 * Kirim ulang webhook untuk satu pengiriman yang gagal, lewat jalur
 * deliverInvoiceWebhook yang sama (3 percobaan langsung + outbox dedupe).
 * Idempoten: ditolak bila pengiriman yang sama sudah pernah berhasil
 * sesudahnya, atau event yang sama masih antre di outbox.
 */
export const resendWebhookDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { deliveryId: string }) =>
    z.object({ deliveryId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { checkRateLimit } = await import("@/lib/ratelimit.server");
    const limit = checkRateLimit(`wh_resend:${context.userId}`, { max: 10, windowMs: 60_000 });
    if (!limit.allowed) {
      throw new Error("Terlalu sering mengirim ulang webhook. Tunggu 1 menit.");
    }
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "integrations.manage");

    const { data: delivery } = await supabaseAdmin
      .from("webhook_deliveries")
      .select("id, invoice_id, succeeded, created_at")
      .eq("id", data.deliveryId)
      .eq("merchant_id", merchant.id)
      .maybeSingle();
    if (!delivery) throw new Error("Log pengiriman tidak ditemukan.");
    if (delivery.succeeded) {
      throw new Error("Pengiriman ini sudah berhasil, tidak perlu dikirim ulang.");
    }
    if (!delivery.invoice_id) {
      throw new Error("Pengiriman ini tidak terhubung ke tagihan, tidak bisa dikirim ulang.");
    }

    const { data: laterSuccess } = await supabaseAdmin
      .from("webhook_deliveries")
      .select("id")
      .eq("merchant_id", merchant.id)
      .eq("invoice_id", delivery.invoice_id)
      .eq("succeeded", true)
      .gt("created_at", delivery.created_at)
      .limit(1)
      .maybeSingle();
    if (laterSuccess) {
      throw new Error("Webhook tagihan ini sudah berhasil terkirim sesudahnya.");
    }

    // Bila outbox masih memegang event ini, worker akan mengirimnya;
    // kirim manual sekarang hanya akan dobel.
    const { data: queued } = await supabaseAdmin
      .from("webhook_outbox")
      .select("id, status")
      .eq("merchant_id", merchant.id)
      .eq("invoice_id", delivery.invoice_id)
      .in("status", ["PENDING", "PROCESSING", "FAILED"])
      .limit(1)
      .maybeSingle();
    if (queued) {
      throw new Error("Webhook ini masih antre dan akan dikirim ulang otomatis.");
    }

    const { data: invoice } = await supabaseAdmin
      .from("invoices")
      .select(
        "id, invoice_ref, external_id, amount_base, amount_final, status, paid_at, paid_via, description, customer_name",
      )
      .eq("id", delivery.invoice_id)
      .eq("merchant_id", merchant.id)
      .maybeSingle();
    if (!invoice) throw new Error("Tagihan tidak ditemukan.");

    const { deliverInvoiceWebhook } = await import("@/lib/webhooks.server");
    await deliverInvoiceWebhook(merchant.id, invoice);

    const { data: latest } = await supabaseAdmin
      .from("webhook_deliveries")
      .select("succeeded, response_status")
      .eq("merchant_id", merchant.id)
      .eq("invoice_id", delivery.invoice_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { writeAuditLog } = await import("@/lib/audit.server");
    await writeAuditLog({
      merchantId: merchant.id,
      userId: context.userId,
      action: "webhook_resent",
      targetType: "invoice",
      targetId: invoice.invoice_ref,
      metadata: { succeeded: Boolean(latest?.succeeded) },
    });
    return { ok: Boolean(latest?.succeeded), responseStatus: latest?.response_status ?? null };
  });

export type AuditLogItem = {
  id: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, string | number | boolean | null>;
  createdAt: string;
};

/**
 * Riwayat tindakan sensitif. Mengembalikan available=false bila tabel
 * audit_logs belum ada (migration belum dijalankan), bukan daftar kosong
 * palsu.
 */
export const listAuditLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ available: boolean; items: AuditLogItem[] }> => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "settings.manage");

    type SelectFn = (table: string) => {
      select: (cols: string) => {
        eq: (
          col: string,
          val: string,
        ) => {
          order: (
            col: string,
            opts: { ascending: boolean },
          ) => {
            limit: (n: number) => PromiseLike<{
              data: Array<Record<string, unknown>> | null;
              error: { message: string } | null;
            }>;
          };
        };
      };
    };
    const fromTable = supabaseAdmin.from.bind(supabaseAdmin) as unknown as SelectFn;
    const { data: rows, error } = await fromTable("audit_logs")
      .select("id, action, target_type, target_id, metadata, created_at")
      .eq("merchant_id", merchant.id)
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) {
      const { isTableMissing } = await import("@/lib/untyped-db.server");
      if (isTableMissing(error)) return { available: false, items: [] };
      console.error("[audit] gagal membaca audit log:", error.message);
      throw new Error("Gagal memuat audit log. Coba lagi sebentar.");
    }
    return {
      available: true,
      items: (rows ?? []).map((row) => ({
        id: String(row["id"]),
        action: String(row["action"]),
        targetType: (row["target_type"] as string | null) ?? null,
        targetId: (row["target_id"] as string | null) ?? null,
        metadata:
          (row["metadata"] as Record<string, string | number | boolean | null> | null) ?? {},
        createdAt: String(row["created_at"]),
      })),
    };
  });

export const saveWebhookUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { url: string }) => z.object({ url: z.string().max(500) }).parse(input))
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { validateWebhookUrl } = await import("@/lib/security.server");

    const trimmed = data.url.trim();
    if (trimmed) {
      const check = await validateWebhookUrl(trimmed);
      if (!check.safe) {
        throw new Error(check.reason || "URL webhook tidak memenuhi persyaratan keamanan.");
      }
    }

    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "integrations.manage");
    const { data: updatedRows, error } = await supabaseAdmin
      .from("api_keys")
      .update({ webhook_url: trimmed || null })
      .eq("merchant_id", merchant.id)
      .eq("is_active", true)
      .like("key_prefix", "csk_live%")
      .not("label", "ilike", "Android:%")
      .select("id");
    if (error) throw new Error("Gagal menyimpan URL webhook.");
    if (!updatedRows || updatedRows.length === 0) {
      throw new Error("Belum ada API key live aktif. Buat API key live dulu di halaman Developer.");
    }
    const { writeAuditLog } = await import("@/lib/audit.server");
    await writeAuditLog({
      merchantId: merchant.id,
      userId: context.userId,
      action: "webhook_url_saved",
      targetType: "webhook",
      metadata: { cleared: !trimmed },
    });
    return { ok: true };
  });

export const rotateWebhookSecret = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { randomBytes } = await import("node:crypto");
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { maskSecretValue } = await import("@/lib/security.server");
    const { encryptWebhookSecretForStorage } = await import("@/lib/webhook-secret.server");

    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "integrations.manage");
    const newSecret = randomBytes(24).toString("hex");
    const { data: updatedRows, error } = await supabaseAdmin
      .from("api_keys")
      .update({ webhook_secret: encryptWebhookSecretForStorage(newSecret) })
      .eq("merchant_id", merchant.id)
      .eq("is_active", true)
      .like("key_prefix", "csk_live%")
      .not("label", "ilike", "Android:%")
      .select("id");
    if (error) throw new Error("Gagal memutar secret webhook.");
    if (!updatedRows || updatedRows.length === 0) {
      throw new Error("Belum ada API key live aktif. Buat API key live dulu di halaman Developer.");
    }
    const { writeAuditLog } = await import("@/lib/audit.server");
    await writeAuditLog({
      merchantId: merchant.id,
      userId: context.userId,
      action: "webhook_secret_rotated",
      targetType: "webhook",
    });

    return {
      webhookSecret: newSecret,
      webhookSecretMasked: maskSecretValue(newSecret, 6),
    };
  });

export type DashboardInvoice = {
  id: string;
  invoiceRef: string;
  externalId: string | null;
  description: string | null;
  customerName: string | null;
  amountBase: number;
  uniqueCode: number;
  amountFinal: number;
  qrPayload: string | null;
  status: string;
  paidAt: string | null;
  paidVia: string | null;
  expiresAt: string;
  createdAt: string;
};

export const listInvoices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: { status?: string } | undefined) =>
    z.object({ status: z.string().optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }): Promise<DashboardInvoice[]> => {
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;

    let query = supabaseAdmin
      .from("invoices")
      .select(
        "id, invoice_ref, external_id, description, customer_name, amount_base, unique_code, amount_final, qr_payload, status, paid_at, paid_via, expires_at, created_at",
      )
      .eq("merchant_id", merchant.id)
      .order("created_at", { ascending: false })
      .limit(300);

    if (data.status && data.status !== "ALL") {
      if (data.status === "CANCELLED") {
        query = query.eq("status", "EXPIRED").eq("paid_via", "CANCELLED");
      } else if (data.status === "EXPIRED") {
        query = query.eq("status", "EXPIRED").or("paid_via.is.null,paid_via.neq.CANCELLED");
      } else {
        query = query.eq("status", data.status);
      }
    }

    const { data: rows, error } = await query;
    if (error) throw dbError(error);

    // Auto-resolve invoice berstatus PENDING yang sudah memiliki event notifikasi mutasi cocok
    const pendingInvoices = (rows ?? []).filter((r) => r.status === "PENDING");
    if (pendingInvoices.length > 0) {
      const pendingIds = pendingInvoices.map((r) => r.id);
      const { data: matchedEvents } = await supabaseAdmin
        .from("notification_events")
        .select("id, matched_invoice_id, source")
        .in("matched_invoice_id", pendingIds)
        .eq("match_result", "MATCHED");

      if (matchedEvents && matchedEvents.length > 0) {
        const { markInvoicePaid } = await import("@/lib/invoices.server");
        for (const ev of matchedEvents) {
          if (!ev.matched_invoice_id) continue;
          await markInvoicePaid(
            ev.matched_invoice_id,
            ev.source || "QRIS Forwarder (Otomatis)",
            false,
            merchant.id,
          );
          await supabaseAdmin
            .from("notification_events")
            .update({ match_result: "VERIFIED" })
            .eq("id", ev.id);
          const found = rows?.find((r) => r.id === ev.matched_invoice_id);
          if (found) {
            found.status = "PAID";
            found.paid_at = new Date().toISOString();
            found.paid_via = ev.source || "QRIS Forwarder (Otomatis)";
          }
        }
      }
    }

    return (rows ?? []).map((row) => ({
      id: row.id,
      invoiceRef: row.invoice_ref,
      externalId: row.external_id,
      description: row.description,
      customerName: row.customer_name,
      amountBase: row.amount_base,
      uniqueCode: row.unique_code ?? 0,
      amountFinal: row.amount_final,
      qrPayload: row.qr_payload,
      status: row.paid_via === "CANCELLED" ? "CANCELLED" : row.status,
      paidAt: row.paid_at,
      paidVia: row.paid_via,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
    }));
  });

// ---------------------------------------------------------------------------
// Transaksi server-side (fase dashboard+transaksi).
//
// Berbeda dari listInvoices lama (maks 300 baris, filter di klien, dan efek
// samping auto-resolve saat dibaca), fungsi di bawah ini murni membaca:
// pencarian, filter status/tanggal/sumber, sorting, dan pagination semua
// dikerjakan database, jadi hasil dan ekspor mencakup seluruh data merchant,
// bukan hanya yang termuat di browser. Logika pencocokan pembayaran tidak
// disentuh: status LUNAS hanya berasal dari status PAID yang sudah tercatat.
// ---------------------------------------------------------------------------

const transactionFilterSchema = z.object({
  search: z.string().max(120).optional(),
  status: z.enum(["ALL", "PENDING", "PAID", "CANCELLED", "EXPIRED", "FAILED"]).optional(),
  datePreset: z.enum(["ALL", "TODAY", "YESTERDAY", "7D", "30D", "CUSTOM"]).optional(),
  customStart: z.string().optional(),
  customEnd: z.string().optional(),
  source: z.string().max(120).optional(),
  amountMin: z.number().int().min(0).max(500_000_000).optional(),
  amountMax: z.number().int().min(0).max(500_000_000).optional(),
  sortBy: z.enum(["created_at", "amount_final", "paid_at"]).optional(),
  sortDir: z.enum(["asc", "desc"]).optional(),
});

export type TransactionListResult = {
  rows: DashboardInvoice[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  /** Nilai paid_via yang pernah tercatat untuk merchant ini (maks 1000 baris terakhir dipindai). */
  sources: string[];
};

type InvoiceRow = {
  id: string;
  invoice_ref: string;
  external_id: string | null;
  description: string | null;
  customer_name: string | null;
  amount_base: number;
  unique_code: number | null;
  amount_final: number;
  qr_payload: string | null;
  status: string;
  paid_at: string | null;
  paid_via: string | null;
  expires_at: string;
  created_at: string;
};

function mapInvoiceRow(row: InvoiceRow): DashboardInvoice {
  return {
    id: row.id,
    invoiceRef: row.invoice_ref,
    externalId: row.external_id,
    description: row.description,
    customerName: row.customer_name,
    amountBase: row.amount_base,
    uniqueCode: row.unique_code ?? 0,
    amountFinal: row.amount_final,
    qrPayload: row.qr_payload,
    status: row.paid_via === "CANCELLED" ? "CANCELLED" : row.status,
    paidAt: row.paid_at,
    paidVia: row.paid_via,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

const INVOICE_COLUMNS =
  "id, invoice_ref, external_id, description, customer_name, amount_base, unique_code, amount_final, qr_payload, status, paid_at, paid_via, expires_at, created_at";

export const listTransactions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    transactionFilterSchema
      .extend({
        page: z.number().int().min(1).max(100_000).optional(),
        pageSize: z.number().int().min(5).max(100).optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }): Promise<TransactionListResult> => {
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveDateRange, sanitizeSearchTerm } = await import("@/lib/transactions-query");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;

    const page = data.page ?? 1;
    const pageSize = data.pageSize ?? 15;
    const range = resolveDateRange(data.datePreset ?? "ALL", data.customStart, data.customEnd);

    let query = supabaseAdmin
      .from("invoices")
      .select(INVOICE_COLUMNS, { count: "exact" })
      .eq("merchant_id", merchant.id);

    if (data.status && data.status !== "ALL") {
      if (data.status === "CANCELLED") {
        query = query.eq("status", "EXPIRED").eq("paid_via", "CANCELLED");
      } else if (data.status === "EXPIRED") {
        query = query.eq("status", "EXPIRED").or("paid_via.is.null,paid_via.neq.CANCELLED");
      } else {
        query = query.eq("status", data.status);
      }
    }
    if (range.startIso) query = query.gte("created_at", range.startIso);
    if (range.endIso) query = query.lt("created_at", range.endIso);

    const source = data.source ? sanitizeSearchTerm(data.source) : "";
    if (source) query = query.ilike("paid_via", `%${source}%`);
    if (data.amountMin != null) query = query.gte("amount_final", data.amountMin);
    if (data.amountMax != null) query = query.lte("amount_final", data.amountMax);

    const term = data.search ? sanitizeSearchTerm(data.search) : "";
    if (term) {
      const parts = [
        `invoice_ref.ilike.%${term}%`,
        `external_id.ilike.%${term}%`,
        `customer_name.ilike.%${term}%`,
        `description.ilike.%${term}%`,
        `paid_via.ilike.%${term}%`,
      ];
      if (/^\d+$/.test(term)) parts.push(`amount_final.eq.${term}`);
      query = query.or(parts.join(","));
    }

    const sortBy = data.sortBy ?? "created_at";
    const ascending = (data.sortDir ?? "desc") === "asc";
    const from = (page - 1) * pageSize;
    const {
      data: rows,
      count,
      error,
    } = await query
      .order(sortBy, { ascending, nullsFirst: false })
      .order("id", { ascending })
      .range(from, from + pageSize - 1);
    if (error) throw dbError(error);

    const { data: sourceRows } = await supabaseAdmin
      .from("invoices")
      .select("paid_via")
      .eq("merchant_id", merchant.id)
      .not("paid_via", "is", null)
      .order("created_at", { ascending: false })
      .limit(1000);
    const sources = [
      ...new Set(
        (sourceRows ?? [])
          .map((r) => r.paid_via?.trim())
          .filter((v): v is string => Boolean(v) && v !== "CANCELLED"),
      ),
    ].sort((a, b) => a.localeCompare(b, "id-ID"));

    const total = count ?? 0;
    return {
      rows: (rows ?? []).map((row) => mapInvoiceRow(row as InvoiceRow)),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      sources,
    };
  });

export type TransactionExportResult = {
  rows: DashboardInvoice[];
  total: number;
  truncated: boolean;
};

/** Ekspor seluruh baris yang cocok dengan filter (bukan hanya halaman tampil). */
export const exportTransactions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => transactionFilterSchema.parse(input ?? {}))
  .handler(async ({ data, context }): Promise<TransactionExportResult> => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveDateRange, sanitizeSearchTerm } = await import("@/lib/transactions-query");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "reports.export");
    const range = resolveDateRange(data.datePreset ?? "ALL", data.customStart, data.customEnd);
    const MAX_EXPORT = 10_000;

    const buildQuery = () => {
      let query = supabaseAdmin
        .from("invoices")
        .select(INVOICE_COLUMNS, { count: "exact" })
        .eq("merchant_id", merchant.id);
      if (data.status && data.status !== "ALL") {
        if (data.status === "CANCELLED") {
          query = query.eq("status", "EXPIRED").eq("paid_via", "CANCELLED");
        } else if (data.status === "EXPIRED") {
          query = query.eq("status", "EXPIRED").or("paid_via.is.null,paid_via.neq.CANCELLED");
        } else {
          query = query.eq("status", data.status);
        }
      }
      if (range.startIso) query = query.gte("created_at", range.startIso);
      if (range.endIso) query = query.lt("created_at", range.endIso);
      const source = data.source ? sanitizeSearchTerm(data.source) : "";
      if (source) query = query.ilike("paid_via", `%${source}%`);
      if (data.amountMin != null) query = query.gte("amount_final", data.amountMin);
      if (data.amountMax != null) query = query.lte("amount_final", data.amountMax);
      const term = data.search ? sanitizeSearchTerm(data.search) : "";
      if (term) {
        const parts = [
          `invoice_ref.ilike.%${term}%`,
          `external_id.ilike.%${term}%`,
          `customer_name.ilike.%${term}%`,
          `description.ilike.%${term}%`,
          `paid_via.ilike.%${term}%`,
        ];
        if (/^\d+$/.test(term)) parts.push(`amount_final.eq.${term}`);
        query = query.or(parts.join(","));
      }
      return query;
    };

    const sortBy = data.sortBy ?? "created_at";
    const ascending = (data.sortDir ?? "desc") === "asc";
    const rows: DashboardInvoice[] = [];
    let total = 0;
    for (let from = 0; from < MAX_EXPORT;) {
      const {
        data: pageRows,
        count,
        error,
      } = await buildQuery()
        .order(sortBy, { ascending, nullsFirst: false })
        .order("id", { ascending })
        .range(from, Math.min(from + 999, MAX_EXPORT - 1));
      if (error) throw dbError(error);
      total = count ?? total;
      const page = pageRows ?? [];
      if (page.length === 0) break;
      rows.push(...page.map((row) => mapInvoiceRow(row as InvoiceRow)));
      from += page.length;
      if (rows.length >= total) break;
    }
    return { rows, total, truncated: total > rows.length };
  });

export type TransactionDetail = {
  invoice: DashboardInvoice;
  notifications: Array<{
    id: string;
    source: string | null;
    /** Ringkasan tersamar; isi notifikasi mentah tidak dikirim ke klien. */
    maskedText: string;
    parsedAmount: number | null;
    matchResult: string;
    createdAt: string;
  }>;
  webhookDeliveries: Array<{
    id: string;
    targetUrl: string;
    attempt: number;
    responseStatus: number | null;
    succeeded: boolean;
    createdAt: string;
  }>;
  history: Array<{ status: string; at: string; note: string }>;
  /** "recorded" bila dari tabel invoice_status_history, "derived" bila turunan timestamp. */
  historySource: "recorded" | "derived";
};

export const getTransactionDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: { invoiceId: string }) =>
    z.object({ invoiceId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }): Promise<TransactionDetail> => {
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { deriveStatusHistory } = await import("@/lib/transactions-query");
    const { maskNotificationText } = await import("@/lib/analytics-shared");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;

    const { data: row, error } = await supabaseAdmin
      .from("invoices")
      .select(INVOICE_COLUMNS)
      .eq("id", data.invoiceId)
      .eq("merchant_id", merchant.id)
      .maybeSingle();
    if (error) throw dbError(error);
    if (!row) throw new Error("Transaksi tidak ditemukan.");
    const invoice = mapInvoiceRow(row as InvoiceRow);

    const [{ data: events }, { data: deliveries }] = await Promise.all([
      supabaseAdmin
        .from("notification_events")
        .select("id, source, raw_text, parsed_amount, match_result, created_at")
        .eq("merchant_id", merchant.id)
        .eq("matched_invoice_id", invoice.id)
        .order("created_at", { ascending: true })
        .limit(50),
      supabaseAdmin
        .from("webhook_deliveries")
        .select("id, target_url, attempt, response_status, succeeded, created_at")
        .eq("merchant_id", merchant.id)
        .eq("invoice_id", invoice.id)
        .order("created_at", { ascending: true })
        .limit(50),
    ]);

    // Riwayat tercatat hanya ada setelah migration
    // 20261213010000_invoice_status_history dijalankan user. Tabel belum ada
    // atau belum ada baris untuk tagihan ini -> turunkan dari timestamp yang
    // memang tercatat, tanpa mengarang waktu perubahan.
    let history = deriveStatusHistory(invoice);
    let historySource: TransactionDetail["historySource"] = "derived";
    const { data: historyRows, error: historyError } = await supabaseAdmin
      .from("invoice_status_history")
      .select("from_status, to_status, note, created_at")
      .eq("merchant_id", merchant.id)
      .eq("invoice_id", invoice.id)
      .order("created_at", { ascending: true })
      .limit(100);
    if (!historyError && historyRows && historyRows.length > 0) {
      history = historyRows.map((h) => ({
        status: h.to_status,
        at: h.created_at,
        note: h.note ?? (h.from_status ? `${h.from_status} menjadi ${h.to_status}` : h.to_status),
      }));
      historySource = "recorded";
    }

    return {
      invoice,
      notifications: (events ?? []).map((ev) => ({
        id: ev.id,
        source: ev.source,
        maskedText: maskNotificationText(ev.raw_text),
        parsedAmount: ev.parsed_amount,
        matchResult: ev.match_result,
        createdAt: ev.created_at,
      })),
      webhookDeliveries: (deliveries ?? []).map((d) => ({
        id: d.id,
        targetUrl: d.target_url,
        attempt: d.attempt,
        responseStatus: d.response_status,
        succeeded: d.succeeded,
        createdAt: d.created_at,
      })),
      history,
      historySource,
    };
  });

export type OverviewSummary = {
  /** Bulan kalender berjalan menurut WIB, contoh "Desember 2026". */
  monthLabel: string;
  revenueThisMonth: number;
  paidCountThisMonth: number;
  /** Seluruh pemasukan lunas yang tercatat (tanpa sandbox). */
  totalRevenue: number;
  totalPaidCount: number;
  totalTransactions: number;
  pendingCount: number;
  expiredCount: number;
  failedCount: number;
  cancelledCount: number;
};

/**
 * Angka overview yang tidak tergantung filter periode: bulan ini (WIB) dan
 * total keseluruhan. Sandbox tidak ikut terhitung, sama seperti analitik.
 */
export const getOverviewSummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<OverviewSummary> => {
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { wibDateString } = await import("@/lib/transactions-query");
    const access = await resolveEffectiveMerchant(
      context.userId,
      (context.claims as { email?: string } | null)?.email?.split("@")[0],
    );
    const merchant = access.merchant;

    const todayWib = wibDateString(new Date());
    const [year, month] = todayWib.split("-").map(Number);
    const monthStart = new Date(`${year}-${String(month).padStart(2, "0")}-01T00:00:00+07:00`);
    const nextMonth =
      month === 12 ? { y: (year ?? 1970) + 1, m: 1 } : { y: year ?? 1970, m: (month ?? 1) + 1 };
    const monthEnd = new Date(
      `${nextMonth.y}-${String(nextMonth.m).padStart(2, "0")}-01T00:00:00+07:00`,
    );

    // Sandbox tidak ikut terhitung: pola yang sama seperti analitik periode.
    const baseCount = () =>
      supabaseAdmin
        .from("invoices")
        .select("id", { count: "exact", head: true })
        .eq("merchant_id", merchant.id)
        .or("description.is.null,description.not.ilike.%[SANDBOX]%")
        .or("external_id.is.null,external_id.not.ilike.SANDBOX-%");
    const countWhere = async (
      query: PromiseLike<{ count: number | null; error: { message: string } | null }>,
    ) => {
      const { count, error } = await query;
      if (error) throw dbError(error);
      return count ?? 0;
    };

    const [totalTransactions, pendingCount, expiredCount, failedCount, cancelledCount, paidRows] =
      await Promise.all([
        countWhere(baseCount()),
        countWhere(baseCount().eq("status", "PENDING")),
        countWhere(
          baseCount().eq("status", "EXPIRED").or("paid_via.is.null,paid_via.neq.CANCELLED"),
        ),
        countWhere(baseCount().eq("status", "FAILED")),
        countWhere(baseCount().eq("status", "EXPIRED").eq("paid_via", "CANCELLED")),
        fetchAllInvoicePages((from, to) =>
          supabaseAdmin
            .from("invoices")
            .select("id, amount_final, paid_at")
            .eq("merchant_id", merchant.id)
            .eq("status", "PAID")
            .or("description.is.null,description.not.ilike.%[SANDBOX]%")
            .or("external_id.is.null,external_id.not.ilike.SANDBOX-%")
            .order("paid_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        ),
      ]);

    let revenueThisMonth = 0;
    let paidCountThisMonth = 0;
    let totalRevenue = 0;
    for (const row of paidRows) {
      totalRevenue += row.amount_final;
      if (row.paid_at) {
        const t = new Date(row.paid_at).getTime();
        if (t >= monthStart.getTime() && t < monthEnd.getTime()) {
          revenueThisMonth += row.amount_final;
          paidCountThisMonth += 1;
        }
      }
    }

    return {
      monthLabel: monthStart.toLocaleDateString("id-ID", {
        month: "long",
        year: "numeric",
        timeZone: "Asia/Jakarta",
      }),
      revenueThisMonth,
      paidCountThisMonth,
      totalRevenue,
      totalPaidCount: paidRows.length,
      totalTransactions,
      pendingCount,
      expiredCount,
      failedCount,
      cancelledCount,
    };
  });

export const createInvoiceFromDashboard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { amount: number; description?: string; customerName?: string }) =>
    z
      .object({
        amount: z.number().int().min(100).max(500_000_000),
        description: z.string().max(160).optional(),
        customerName: z.string().max(80).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { createInvoice, notifyPendingInvoice } = await import("@/lib/invoices.server");

    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "transactions.write");
    const invoice = await createInvoice(merchant, {
      amountBase: data.amount,
      description: data.description ?? null,
      customerName: data.customerName ?? null,
    });
    await notifyPendingInvoice(merchant, invoice);

    // Field tambahan hanya untuk tampilan halaman Buat Tagihan
    // (QR, nominal unik, batas waktu). Kontrak API publik tidak berubah.
    return {
      invoiceId: invoice.id,
      invoiceRef: invoice.invoice_ref,
      amountBase: invoice.amount_base,
      uniqueCode: invoice.unique_code,
      amountFinal: invoice.amount_final,
      qrPayload: invoice.qr_payload,
      status: invoice.status,
      expiresAt: invoice.expires_at,
    };
  });

export const markInvoicePaidManually = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { invoiceId: string }) =>
    z.object({ invoiceId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { markInvoicePaid } = await import("@/lib/invoices.server");

    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "transactions.write");
    const { data: invoice } = await supabaseAdmin
      .from("invoices")
      .select("id, merchant_id")
      .eq("id", data.invoiceId)
      .maybeSingle();

    if (!invoice || invoice.merchant_id !== merchant.id) {
      throw new Error("Invoice tidak ditemukan.");
    }

    const paid = await markInvoicePaid(invoice.id, "Manual (dashboard)", true);
    if (paid) {
      const { writeAuditLog } = await import("@/lib/audit.server");
      await writeAuditLog({
        merchantId: merchant.id,
        userId: context.userId,
        action: "invoice_marked_paid_manual",
        targetType: "invoice",
        targetId: invoice.id,
      });
    }
    return { ok: Boolean(paid) };
  });

export const cancelInvoiceManually = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { invoiceId: string }) =>
    z.object({ invoiceId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { cancelInvoice } = await import("@/lib/invoices.server");

    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "transactions.write");
    const cancelled = await cancelInvoice(data.invoiceId, merchant.id);
    if (!cancelled) {
      throw new Error("Invoice tidak dapat dibatalkan atau sudah selesai/kadaluwarsa.");
    }
    const { writeAuditLog } = await import("@/lib/audit.server");
    await writeAuditLog({
      merchantId: merchant.id,
      userId: context.userId,
      action: "invoice_cancelled_manual",
      targetType: "invoice",
      targetId: cancelled.invoice_ref,
    });
    return { ok: true };
  });

export type NotificationEvent = {
  id: string;
  source: string | null;
  /** Ringkasan tersamar; isi notifikasi mentah tidak dikirim ke klien. */
  maskedText: string;
  parsedAmount: number | null;
  matchResult: string;
  createdAt: string;
};

export type NotificationEventPage = {
  items: NotificationEvent[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

/** Hasil pencocokan yang dikenal jalur ingest; filter lain ditolak. */
export const NOTIFICATION_MATCH_RESULTS = [
  "MATCHED",
  "VERIFIED",
  "UNMATCHED",
  "ALREADY_PAID",
  "NEEDS_REVIEW",
  "NEEDS_VERIFICATION",
  "NO_AMOUNT",
  "DUPLICATE_CANDIDATE",
  "SECURITY_IGNORED",
  "FAILED_TX_IGNORED",
  "OUTGOING_IGNORED",
  "PROMO_IGNORED",
  "NON_PAYMENT_IGNORED",
  "SANDBOX_PROTECTED_IGNORED",
] as const;

export const listNotificationEvents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(
    (
      input:
        | {
            page?: number;
            pageSize?: number;
            matchResult?: string;
            source?: string;
            search?: string;
          }
        | undefined,
    ) =>
      z
        .object({
          page: z.number().int().min(1).max(10_000).optional(),
          pageSize: z.number().int().min(5).max(100).optional(),
          matchResult: z.string().max(40).optional(),
          source: z.string().max(80).optional(),
          search: z.string().max(80).optional(),
        })
        .parse(input ?? {}),
  )
  .handler(async ({ data, context }): Promise<NotificationEventPage> => {
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { maskNotificationText, escapeIlikeTerm } = await import("@/lib/analytics-shared");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;

    const page = data.page ?? 1;
    const pageSize = data.pageSize ?? 20;
    const from = (page - 1) * pageSize;

    let query = supabaseAdmin
      .from("notification_events")
      .select("id, source, raw_text, parsed_amount, match_result, created_at", {
        count: "exact",
      })
      .eq("merchant_id", merchant.id)
      // Notifikasi tes tidak ditampilkan, sama seperti sebelumnya.
      .or("source.is.null,source.not.ilike.%TEST%")
      .not("raw_text", "ilike", "%TEST FALYZX%")
      .not("raw_text", "ilike", "%TEST FACTQRIS%")
      .not("raw_text", "ilike", "%TES FALYZX%")
      .not("raw_text", "ilike", "%TES FACTQRIS%");

    if (data.matchResult && data.matchResult !== "ALL") {
      if (!(NOTIFICATION_MATCH_RESULTS as readonly string[]).includes(data.matchResult)) {
        throw new Error("Filter hasil pencocokan tidak dikenal.");
      }
      query = query.eq("match_result", data.matchResult);
    }
    const sourceTerm = data.source ? escapeIlikeTerm(data.source) : "";
    if (sourceTerm) {
      query = query.ilike("source", `%${sourceTerm}%`);
    }
    const searchTerm = data.search ? escapeIlikeTerm(data.search) : "";
    if (searchTerm) {
      // Wildcard sudah di-escape; koma/kurung dibuang agar tidak bisa
      // menyisipkan filter PostgREST lain lewat or().
      query = query.or(
        `raw_text.ilike.%${searchTerm}%,source.ilike.%${searchTerm}%,match_result.ilike.%${searchTerm}%`,
      );
    }

    const {
      data: rows,
      count,
      error,
    } = await query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + pageSize - 1);
    if (error) throw dbError(error);

    const total = count ?? 0;
    return {
      items: (rows ?? []).map((row) => ({
        id: row.id,
        source: row.source,
        maskedText: maskNotificationText(row.raw_text),
        parsedAmount: row.parsed_amount,
        matchResult: row.match_result,
        createdAt: row.created_at,
      })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  });

export const clearTestNotifications = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "integrations.manage");

    const { error } = await supabaseAdmin
      .from("notification_events")
      .delete()
      .eq("merchant_id", merchant.id)
      .or("source.eq.TEST,raw_text.ilike.%TEST FALYZX%,raw_text.ilike.%TEST FACTQRIS%");

    if (error) throw dbError(error);

    return { ok: true };
  });

export const simulatePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { invoiceRef: string; channel?: string }) =>
    z.object({ invoiceRef: z.string().min(5), channel: z.string().optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { markInvoicePaid } = await import("@/lib/invoices.server");

    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "playground.use");
    const { data: invoice } = await supabaseAdmin
      .from("invoices")
      .select("id, merchant_id, invoice_ref, status, amount_final, description, external_id")
      .eq("merchant_id", merchant.id)
      .eq("invoice_ref", data.invoiceRef.trim().toUpperCase())
      .maybeSingle();

    if (!invoice) {
      throw new Error("Invoice tidak ditemukan atau bukan milik merchant kamu.");
    }
    if (invoice.status === "PAID") {
      throw new Error("Invoice ini sudah berstatus LUNAS.");
    }
    const { getInvoiceEnvironmentRow } = await import("@/lib/invoices.server");
    const { isSandboxInvoice } = await import("@/lib/api-key-scope");
    const envRow = await getInvoiceEnvironmentRow(invoice.invoice_ref, merchant.id).catch(
      () => null,
    );
    if (!envRow || !isSandboxInvoice(envRow)) {
      throw new Error(
        "Simulasi pembayaran dilarang untuk invoice LIVE produksi. Buat invoice Sandbox terlebih dahulu dengan API Key csk_test_.",
      );
    }

    const channelName = data.channel?.trim() || "Simulator Sandbox (QRIS BCA)";
    const paid = await markInvoicePaid(invoice.id, channelName);

    // Record notification event for dashboard audit
    await supabaseAdmin.from("notification_events").insert({
      merchant_id: merchant.id,
      source: "SIMULATOR",
      raw_text: `[SIMULASI] Transaksi ${invoice.invoice_ref} sebesar ${invoice.amount_final} disimulasikan Lunas via ${channelName}`,
      parsed_amount: invoice.amount_final,
      matched_invoice_id: invoice.id,
      match_result: paid ? "MATCHED" : "ALREADY_PAID",
    });

    return { ok: Boolean(paid), invoiceRef: invoice.invoice_ref, amount: invoice.amount_final };
  });

export const testWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: { eventType?: "invoice.paid" | "invoice.pending" | "invoice.expired" } | undefined) =>
      z
        .object({
          eventType: z.enum(["invoice.paid", "invoice.pending", "invoice.expired"]).optional(),
        })
        .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { deliverInvoiceWebhook } = await import("@/lib/webhooks.server");

    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "integrations.manage");
    const { data: key } = await supabaseAdmin
      .from("api_keys")
      .select("webhook_url, webhook_secret")
      .eq("merchant_id", merchant.id)
      .eq("is_active", true)
      .like("key_prefix", "csk_live%")
      .not("label", "ilike", "Android:%")
      .not("webhook_url", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!key?.webhook_url) {
      throw new Error("URL Webhook belum diatur. Masukkan URL webhook di atas terlebih dahulu.");
    }

    const event = data?.eventType || "invoice.paid";
    const status =
      event === "invoice.expired" ? "EXPIRED" : event === "invoice.pending" ? "PENDING" : "PAID";

    const mockInvoice = {
      id: "test-" + Date.now(),
      invoice_ref: "TEST" + Math.random().toString(36).slice(2, 8).toUpperCase(),
      external_id: "SANDBOX-EXT-001",
      description: `Tes Ping Webhook FALYZX (${event})`,
      customer_name: "Developer Sandbox",
      amount_base: 50000,
      amount_final: 50284,
      status,
      paid_at: status === "PAID" ? new Date().toISOString() : null,
      paid_via: "QRIS Sandbox Test",
    };

    const startTime = Date.now();
    try {
      await deliverInvoiceWebhook(merchant.id, mockInvoice);
      const latencyMs = Date.now() - startTime;
      return { ok: true, latencyMs, webhookUrl: key.webhook_url, eventType: event };
    } catch (error) {
      const latencyMs = Date.now() - startTime;
      return {
        ok: false,
        latencyMs,
        webhookUrl: key.webhook_url,
        eventType: event,
        error: error instanceof Error ? error.message : "Gagal memanggil webhook.",
      };
    }
  });

export type PlaygroundRequestInput = {
  endpoint: string;
  method: "GET" | "POST";
  environment: "live" | "test";
  queryParams?: Record<string, string> | undefined;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body?: Record<string, any> | undefined;
};

export type PlaygroundResponseOutput = {
  status: number;
  statusText: string;
  latencyMs: number;
  headers: Record<string, string>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
  requestDetails: {
    method: string;
    endpoint: string;
    environment: "live" | "test";
    headers: Record<string, string>;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    body?: any;
    timestamp: string;
  };
};

async function runPlaygroundRequest(
  data: PlaygroundRequestInput,
  userId: string,
): Promise<{ result: PlaygroundResponseOutput; merchantId: string }> {
  let merchantId = "";
  const run = async (): Promise<PlaygroundResponseOutput> => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const access = await resolveEffectiveMerchant(userId);
    const merchant = access.merchant;
    merchantId = merchant.id;
    requirePermission(access.role, "playground.use");

    const { data: keys } = await supabaseAdmin
      .from("api_keys")
      .select("id, key_prefix, key_hash, label")
      .eq("merchant_id", merchant.id)
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    // Playground hanya sandbox: mode live ditolak di server agar tidak
    // ada tagihan produksi yang tercipta dari halaman uji coba.
    const startTime = performance.now();
    if (data.environment !== "test") {
      return {
        status: 403,
        statusText: "Forbidden",
        latencyMs: Math.round(performance.now() - startTime),
        headers: { "Content-Type": "application/json", "X-Environment": "sandbox" },
        data: {
          error:
            "Playground hanya berjalan di sandbox. Gunakan API key live dari sistem kamu sendiri untuk produksi.",
        },
        requestDetails: {
          method: data.method,
          endpoint: data.endpoint,
          environment: data.environment,
          headers: { "Content-Type": "application/json" },
          body: data.body,
          timestamp: new Date().toISOString(),
        },
      };
    }
    const isTest = true;
    const { API_RATE_LIMITS } = await import("@/lib/developer-shared");
    const { checkRateLimit } = await import("@/lib/ratelimit.server");
    const playgroundLimit = checkRateLimit(`playground:${userId}`, {
      max: API_RATE_LIMITS.sandboxPerMinute,
      windowMs: API_RATE_LIMITS.windowSeconds * 1000,
    });
    if (!playgroundLimit.allowed) {
      return {
        status: 429,
        statusText: "Too Many Requests",
        latencyMs: Math.round(performance.now() - startTime),
        headers: {
          "Content-Type": "application/json",
          "X-Environment": "sandbox",
          "X-RateLimit-Limit": String(playgroundLimit.limit),
          "X-RateLimit-Remaining": "0",
          "X-RateLimit-Reset": String(playgroundLimit.resetSeconds),
          "Retry-After": String(playgroundLimit.resetSeconds),
        },
        data: { error: "Terlalu banyak permintaan playground. Coba lagi sebentar." },
        requestDetails: {
          method: data.method,
          endpoint: data.endpoint,
          environment: data.environment,
          headers: { "Content-Type": "application/json" },
          body: data.body,
          timestamp: new Date().toISOString(),
        },
      };
    }
    const matchingKey = keys?.find((k) => k.key_prefix.startsWith("csk_test_"));
    const maskedKey = matchingKey
      ? `${matchingKey.key_prefix}••••••••••••••••••••`
      : "csk_test_••••••••••••••••••••";

    // 1. Endpoint: POST /api/public/invoices
    if (data.endpoint === "/api/public/invoices" && data.method === "POST") {
      try {
        const { createInvoice, notifyPendingInvoice } = await import("@/lib/invoices.server");
        const body = data.body || {};
        const rawAmount = body["amount"];
        const amount =
          typeof rawAmount === "number" ? rawAmount : parseInt(String(rawAmount || "50000"), 10);

        if (!Number.isInteger(amount) || amount < 100 || amount > 500_000_000) {
          const latencyMs = Math.round(performance.now() - startTime);
          return {
            status: 400,
            statusText: "Bad Request",
            latencyMs,
            headers: { "Content-Type": "application/json", "X-Environment": data.environment },
            data: {
              error: "Field amount wajib bilangan bulat Rp 100 sampai Rp 500.000.000.",
            },
            requestDetails: {
              method: "POST",
              endpoint: data.endpoint,
              environment: data.environment,
              headers: { "Content-Type": "application/json", "X-License-Key": maskedKey },
              body: data.body,
              timestamp: new Date().toISOString(),
            },
          };
        }

        const rawDesc = typeof body["description"] === "string" ? body["description"] : undefined;
        const rawExtId = typeof body["external_id"] === "string" ? body["external_id"] : undefined;
        const rawCust =
          typeof body["customer_name"] === "string" ? body["customer_name"] : undefined;

        const inv = await createInvoice(merchant, {
          amountBase: amount,
          description: (rawDesc || "Simulasi Tagihan Playground").slice(0, 150),
          customerName: rawCust?.slice(0, 80) ?? "Sandbox Tester",
          externalId: rawExtId?.slice(0, 70) ?? null,
          environment: "sandbox",
        });
        await notifyPendingInvoice(merchant, inv);

        const latencyMs = Math.round(performance.now() - startTime);
        return {
          status: 201,
          statusText: "Created",
          latencyMs,
          headers: {
            "Content-Type": "application/json",
            "X-Environment": "sandbox",
            "X-RateLimit-Limit": String(playgroundLimit.limit),
            "X-RateLimit-Remaining": String(playgroundLimit.remaining),
            "X-RateLimit-Reset": String(playgroundLimit.resetSeconds),
          },
          data: {
            invoice_ref: inv.invoice_ref,
            amount: inv.amount_final,
            amount_base: inv.amount_base,
            unique_code: inv.unique_code,
            qr_payload: inv.qr_payload,
            status: inv.status,
            environment: data.environment,
            expires_at: inv.expires_at,
            pay_url: `/pay/${inv.invoice_ref}`,
          },
          requestDetails: {
            method: "POST",
            endpoint: data.endpoint,
            environment: data.environment,
            headers: { "Content-Type": "application/json", "X-License-Key": maskedKey },
            body: data.body,
            timestamp: new Date().toISOString(),
          },
        };
      } catch (err) {
        const latencyMs = Math.round(performance.now() - startTime);
        return {
          status: 400,
          statusText: "Bad Request",
          latencyMs,
          headers: { "Content-Type": "application/json", "X-Environment": data.environment },
          data: { error: err instanceof Error ? err.message : "Gagal membuat invoice." },
          requestDetails: {
            method: "POST",
            endpoint: data.endpoint,
            environment: data.environment,
            headers: { "Content-Type": "application/json", "X-License-Key": maskedKey },
            body: data.body,
            timestamp: new Date().toISOString(),
          },
        };
      }
    }

    // 2. Endpoint: GET /api/public/invoices (Check Status or Balance)
    if (data.endpoint.startsWith("/api/public/invoices") && data.method === "GET") {
      const q = data.queryParams || {};
      const action = q["action"];
      const ref = q["invoice_ref"] || q["invoice_id"];

      if (action === "balance") {
        const { isSandboxInvoice } = await import("@/lib/api-key-scope");
        const { isMissingColumnError } = await import("@/lib/merchant.server");
        type BalanceRow = {
          amount_final: number;
          environment?: string | null;
          description: string | null;
          external_id: string | null;
        };
        const fetchPage = async (cols: string, from: number) =>
          (supabaseAdmin.from("invoices") as unknown as {
            select: (c: string) => {
              eq: (col: string, val: string) => {
                eq: (col: string, val: string) => {
                  order: (col: string) => {
                    range: (a: number, b: number) => PromiseLike<{
                      data: BalanceRow[] | null;
                      error: { code?: string; message: string } | null;
                    }>;
                  };
                };
              };
            };
          })
            .select(cols)
            .eq("merchant_id", merchant.id)
            .eq("status", "PAID")
            .order("created_at")
            .range(from, from + 999);
        let cols = "amount_final, environment, description, external_id";
        let total = 0;
        for (let from = 0; ; from += 1000) {
          let { data: invRows, error: balError } = await fetchPage(cols, from);
          if (balError && isMissingColumnError(balError)) {
            cols = "amount_final, description, external_id";
            ({ data: invRows, error: balError } = await fetchPage(cols, from));
          }
          if (balError) throw new Error("Gagal memuat saldo sandbox. Coba lagi sebentar.");
          const rows = invRows ?? [];
          for (const row of rows) {
            if (isSandboxInvoice(row)) total += row.amount_final || 0;
          }
          if (rows.length < 1000) break;
        }
        const latencyMs = Math.round(performance.now() - startTime);
        return {
          status: 200,
          statusText: "OK",
          latencyMs,
          headers: { "Content-Type": "application/json", "X-Environment": data.environment },
          data: { balance: total, environment: data.environment },
          requestDetails: {
            method: "GET",
            endpoint: `${data.endpoint}?action=balance`,
            environment: data.environment,
            headers: { "X-License-Key": maskedKey },
            timestamp: new Date().toISOString(),
          },
        };
      }

      if (ref) {
        const { getInvoiceByRef } = await import("@/lib/invoices.server");
        const invoice = await getInvoiceByRef(ref.trim().toUpperCase());
        const latencyMs = Math.round(performance.now() - startTime);

        if (!invoice || invoice.merchant_id !== merchant.id) {
          return {
            status: 404,
            statusText: "Not Found",
            latencyMs,
            headers: { "Content-Type": "application/json", "X-Environment": data.environment },
            data: { error: "Invoice tidak ditemukan." },
            requestDetails: {
              method: "GET",
              endpoint: `${data.endpoint}?invoice_ref=${ref}`,
              environment: data.environment,
              headers: { "X-License-Key": maskedKey },
              timestamp: new Date().toISOString(),
            },
          };
        }

        const { getInvoiceEnvironmentRow } = await import("@/lib/invoices.server");
        const { isSandboxInvoice } = await import("@/lib/api-key-scope");
        const envRow = await getInvoiceEnvironmentRow(invoice.invoice_ref, merchant.id).catch(
          () => null,
        );
        if (!envRow || !isSandboxInvoice(envRow)) {
          return {
            status: 403,
            statusText: "Forbidden",
            latencyMs: Math.round(performance.now() - startTime),
            headers: { "Content-Type": "application/json", "X-Environment": "sandbox" },
            data: {
              error: "Tagihan produksi tidak ditampilkan di playground sandbox.",
            },
            requestDetails: {
              method: "GET",
              endpoint: `${data.endpoint}?invoice_ref=${ref}`,
              environment: data.environment,
              headers: { "X-License-Key": maskedKey },
              timestamp: new Date().toISOString(),
            },
          };
        }

        return {
          status: 200,
          statusText: "OK",
          latencyMs,
          headers: { "Content-Type": "application/json", "X-Environment": data.environment },
          data: {
            invoice_id: invoice.invoice_ref,
            invoice_ref: invoice.invoice_ref,
            external_id: invoice.external_id,
            amount: invoice.amount_base,
            fee: invoice.unique_code,
            total: invoice.amount_final,
            status: invoice.status.toLowerCase(),
            paid_at: invoice.paid_at,
            paid_via: invoice.paid_via,
            environment: "sandbox",
            pay_url: `/pay/${invoice.invoice_ref}`,
            expired_at: invoice.expires_at,
            created_at: invoice.created_at,
          },
          requestDetails: {
            method: "GET",
            endpoint: `${data.endpoint}?invoice_ref=${ref}`,
            environment: data.environment,
            headers: { "X-License-Key": maskedKey },
            timestamp: new Date().toISOString(),
          },
        };
      }

      const latencyMs = Math.round(performance.now() - startTime);
      return {
        status: 400,
        statusText: "Bad Request",
        latencyMs,
        headers: { "Content-Type": "application/json" },
        data: { error: "Parameter invoice_ref atau action wajib disertakan." },
        requestDetails: {
          method: "GET",
          endpoint: data.endpoint,
          environment: data.environment,
          headers: { "X-License-Key": maskedKey },
          timestamp: new Date().toISOString(),
        },
      };
    }

    // 3. Endpoint: POST /api/sandbox/simulate (Simulate Sandbox Payment)
    if (data.endpoint === "/api/sandbox/simulate" && data.method === "POST") {
      try {
        const body = data.body || {};
        const rawRef = typeof body["invoice_ref"] === "string" ? body["invoice_ref"] : "";
        const ref = rawRef.trim().toUpperCase();
        if (!ref) {
          const latencyMs = Math.round(performance.now() - startTime);
          return {
            status: 400,
            statusText: "Bad Request",
            latencyMs,
            headers: { "Content-Type": "application/json" },
            data: { error: "invoice_ref wajib disertakan." },
            requestDetails: {
              method: "POST",
              endpoint: data.endpoint,
              environment: "test",
              headers: { "Content-Type": "application/json", "X-License-Key": maskedKey },
              body: data.body,
              timestamp: new Date().toISOString(),
            },
          };
        }

        const { data: inv } = await supabaseAdmin
          .from("invoices")
          .select("id, merchant_id, invoice_ref, status, amount_final, description, external_id")
          .eq("merchant_id", merchant.id)
          .eq("invoice_ref", ref)
          .maybeSingle();

        if (!inv) {
          const latencyMs = Math.round(performance.now() - startTime);
          return {
            status: 404,
            statusText: "Not Found",
            latencyMs,
            headers: { "Content-Type": "application/json" },
            data: { error: "Invoice tidak ditemukan." },
            requestDetails: {
              method: "POST",
              endpoint: data.endpoint,
              environment: "test",
              headers: { "Content-Type": "application/json", "X-License-Key": maskedKey },
              body: data.body,
              timestamp: new Date().toISOString(),
            },
          };
        }

        const { getInvoiceEnvironmentRow } = await import("@/lib/invoices.server");
        const { isSandboxInvoice } = await import("@/lib/api-key-scope");
        const envRow = await getInvoiceEnvironmentRow(inv.invoice_ref, merchant.id).catch(
          () => null,
        );
        if (!envRow || !isSandboxInvoice(envRow)) {
          const latencyMs = Math.round(performance.now() - startTime);
          return {
            status: 403,
            statusText: "Forbidden",
            latencyMs,
            headers: { "Content-Type": "application/json", "X-Environment": "sandbox" },
            data: {
              error:
                "Simulasi pembayaran ditolak untuk invoice produksi LIVE. Gunakan invoice Sandbox (csk_test_ / mode Sandbox).",
            },
            requestDetails: {
              method: "POST",
              endpoint: data.endpoint,
              environment: "test",
              headers: { "Content-Type": "application/json", "X-License-Key": maskedKey },
              body: data.body,
              timestamp: new Date().toISOString(),
            },
          };
        }

        const rawChannel = typeof body["channel"] === "string" ? body["channel"] : "";
        const channel = rawChannel.trim() || "QRIS Sandbox Simulator";
        const { markInvoicePaid } = await import("@/lib/invoices.server");
        const paid = await markInvoicePaid(inv.id, channel);

        const latencyMs = Math.round(performance.now() - startTime);
        return {
          status: 200,
          statusText: "OK",
          latencyMs,
          headers: { "Content-Type": "application/json", "X-Environment": "sandbox" },
          data: {
            success: Boolean(paid),
            invoice_ref: inv.invoice_ref,
            amount: inv.amount_final,
            status: "paid",
            paid_via: channel,
            environment: "sandbox",
            message: "Pembayaran sandbox sukses disimulasikan dan webhook telah dikirimkan.",
          },
          requestDetails: {
            method: "POST",
            endpoint: data.endpoint,
            environment: "test",
            headers: { "Content-Type": "application/json", "X-License-Key": maskedKey },
            body: data.body,
            timestamp: new Date().toISOString(),
          },
        };
      } catch (err) {
        const latencyMs = Math.round(performance.now() - startTime);
        return {
          status: 400,
          statusText: "Bad Request",
          latencyMs,
          headers: { "Content-Type": "application/json" },
          data: { error: err instanceof Error ? err.message : "Gagal memproses simulasi sandbox." },
          requestDetails: {
            method: "POST",
            endpoint: data.endpoint,
            environment: "test",
            headers: { "Content-Type": "application/json", "X-License-Key": maskedKey },
            body: data.body,
            timestamp: new Date().toISOString(),
          },
        };
      }
    }

    const latencyMs = Math.round(performance.now() - startTime);
    return {
      status: 404,
      statusText: "Not Found",
      latencyMs,
      headers: { "Content-Type": "application/json" },
      data: { error: `Endpoint ${data.endpoint} tidak ditemukan.` },
      requestDetails: {
        method: data.method,
        endpoint: data.endpoint,
        environment: data.environment,
        headers: { "X-License-Key": maskedKey },
        timestamp: new Date().toISOString(),
      },
    };
  };
  const result = await run();
  return { result, merchantId };
}

export const executePlaygroundRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: PlaygroundRequestInput) =>
    z
      .object({
        endpoint: z.string(),
        method: z.enum(["GET", "POST"]),
        environment: z.enum(["live", "test"]),
        queryParams: z.record(z.string()).optional(),
        body: z.record(z.any()).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<PlaygroundResponseOutput> => {
    const { result, merchantId } = await runPlaygroundRequest(data, context.userId);
    // Riwayat persisten sandbox (degrade: tabel belum ada = tidak tercatat,
    // request tetap jalan). Body dibersihkan dari field secret di server.
    const { recordPlaygroundRequest } = await import("@/lib/ops.server");
    await recordPlaygroundRequest({
      merchantId,
      userId: context.userId,
      method: data.method,
      endpoint: data.endpoint,
      status: result.status,
      latencyMs: result.latencyMs,
      body: data.body,
    });
    return result;
  });

export type ApiUsageStatsData = {
  /** Tagihan yang dibuat (termasuk sandbox). Bukan jumlah panggilan API:
   *  panggilan yang gagal/cek status tidak tercatat di database. */
  invoicesCreatedToday: number;
  invoicesCreatedWeek: number;
  invoicesCreatedMonth: number;
  /** Pengiriman webhook tercatat (tiap percobaan satu baris). */
  webhookDeliveriesToday: number;
  webhookDeliveriesWeek: number;
  webhookDeliveriesMonth: number;
  /** Persen pengiriman webhook 30 hari yang berhasil; null bila belum ada. */
  webhookSuccessRatePercent: number | null;
  /** Belum diukur dari log nyata; null sampai ada pengukuran sungguhan. */
  averageLatencyMs: number | null;
  activeKeysCount: number;
  rateLimits: {
    liveLimit: number;
    sandboxLimit: number;
    windowSeconds: number;
  };
};

export const getApiUsageStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ApiUsageStatsData> => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { API_RATE_LIMITS, webhookSuccessRatePercent } = await import("@/lib/developer-shared");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "integrations.manage");

    const now = new Date();
    const startOfDay = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      0,
      0,
      0,
      0,
    ).toISOString();
    const startOfWeek = new Date(now.getTime() - 7 * 86_400_000).toISOString();
    const startOfMonth = new Date(now.getTime() - 30 * 86_400_000).toISOString();

    const countSince = async (
      table: "invoices" | "webhook_deliveries",
      since: string,
      succeeded?: boolean,
    ): Promise<number> => {
      let query = supabaseAdmin
        .from(table)
        .select("id", { count: "exact", head: true })
        .eq("merchant_id", merchant.id)
        .gte("created_at", since);
      if (table === "webhook_deliveries" && succeeded !== undefined) {
        query = (
          query as typeof query & {
            eq: (col: string, val: boolean) => typeof query;
          }
        ).eq("succeeded", succeeded);
      }
      const { count, error } = await query;
      if (error) throw dbError(error);
      return count ?? 0;
    };

    const [
      { count: activeKeysCount },
      invoicesToday,
      invoicesWeek,
      invoicesMonth,
      webhooksToday,
      webhooksWeek,
      webhooksMonth,
      webhooksSucceededMonth,
    ] = await Promise.all([
      supabaseAdmin
        .from("api_keys")
        .select("id", { count: "exact", head: true })
        .eq("merchant_id", merchant.id)
        .eq("is_active", true),
      countSince("invoices", startOfDay),
      countSince("invoices", startOfWeek),
      countSince("invoices", startOfMonth),
      countSince("webhook_deliveries", startOfDay),
      countSince("webhook_deliveries", startOfWeek),
      countSince("webhook_deliveries", startOfMonth),
      countSince("webhook_deliveries", startOfMonth, true),
    ]);

    return {
      invoicesCreatedToday: invoicesToday,
      invoicesCreatedWeek: invoicesWeek,
      invoicesCreatedMonth: invoicesMonth,
      webhookDeliveriesToday: webhooksToday,
      webhookDeliveriesWeek: webhooksWeek,
      webhookDeliveriesMonth: webhooksMonth,
      webhookSuccessRatePercent: webhookSuccessRatePercent(webhooksSucceededMonth, webhooksMonth),
      averageLatencyMs: null,
      activeKeysCount: activeKeysCount ?? 0,
      rateLimits: {
        liveLimit: API_RATE_LIMITS.livePerMinute,
        sandboxLimit: API_RATE_LIMITS.sandboxPerMinute,
        windowSeconds: API_RATE_LIMITS.windowSeconds,
      },
    };
  });

export type TodaySummary = {
  /** Tanggal hari ini menurut Asia/Jakarta (WIB), format YYYY-MM-DD. */
  date: string;
  timezone: "Asia/Jakarta";
  /** Pemasukan lunas hari ini: jumlah amount_final tagihan PAID dengan paid_at hari ini (WIB). */
  revenueToday: number;
  paidCountToday: number;
  /** Jumlah tagihan yang dibuat hari ini (WIB), semua status. */
  transactionCountToday: number;
  /** Dari tagihan yang dibuat hari ini: masih menunggu pembayaran. */
  pendingCountToday: number;
  /** Dari tagihan yang dibuat hari ini: gagal atau dibatalkan. */
  failedCountToday: number;
  /** Dari tagihan yang dibuat hari ini: kedaluwarsa (bukan dibatalkan). */
  expiredCountToday: number;
};

/**
 * Ambil semua baris hasil query baca secara berhalaman. PostgREST membatasi
 * satu respons (umumnya 1000 baris), jadi tanpa ini angka hari yang ramai
 * bisa terhitung kurang. Error dilempar agar pemanggil tidak menampilkan
 * angka 0 palsu.
 */
async function fetchAllInvoicePages<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const pageSize = 1000;
  const rows: T[] = [];
  // Maju sebanyak baris yang benar-benar diterima, bukan selalu pageSize:
  // bila batas baris server (max-rows) lebih kecil dari pageSize, halaman
  // pertama yang pendek bukan berarti data sudah habis.
  for (let from = 0; ;) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) throw dbError(error);
    const page = data ?? [];
    if (page.length === 0) return rows;
    rows.push(...page);
    from += page.length;
  }
}

/**
 * Ringkasan khusus hari ini untuk kartu teratas dashboard.
 *
 * Query baca terpisah dari analitik periode: hasilnya tidak tergantung
 * filter periode yang sedang dipilih (periode kustom yang tidak mencakup
 * hari ini sebelumnya membuat pemasukan hari ini tampil 0). Batas hari
 * memakai Asia/Jakarta (WIB), sama seperti rentang "Hari Ini" pada
 * getAdvancedAnalytics dan intelligence.server.ts — bukan zona waktu
 * browser pengguna atau zona waktu server.
 */
export const getTodaySummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TodaySummary> => {
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const access = await resolveEffectiveMerchant(
      context.userId,
      (context.claims as { email?: string } | null)?.email?.split("@")[0],
    );
    const merchant = access.merchant;

    const todayStr = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(
      new Date(),
    );
    const startOfToday = new Date(`${todayStr}T00:00:00+07:00`);
    // Akhir hari eksklusif (00:00 WIB besok) agar tidak ada celah milidetik
    // seperti pada batas 23:59:59.999.
    const startOfTomorrow = new Date(startOfToday.getTime() + 86_400_000);
    const startIso = startOfToday.toISOString();
    const endIso = startOfTomorrow.toISOString();

    const isLiveInvoice = (row: { description: string | null; external_id: string | null }) =>
      !row.description?.includes("[SANDBOX]") && !row.external_id?.startsWith("SANDBOX-");

    const [paidRows, createdRows] = await Promise.all([
      fetchAllInvoicePages((from, to) =>
        supabaseAdmin
          .from("invoices")
          .select("id, amount_final, description, external_id")
          .eq("merchant_id", merchant.id)
          .eq("status", "PAID")
          .gte("paid_at", startIso)
          .lt("paid_at", endIso)
          .order("paid_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      ),
      fetchAllInvoicePages((from, to) =>
        supabaseAdmin
          .from("invoices")
          .select("id, description, external_id, status, paid_via")
          .eq("merchant_id", merchant.id)
          .gte("created_at", startIso)
          .lt("created_at", endIso)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      ),
    ]);

    const paidToday = paidRows.filter(isLiveInvoice);
    const createdToday = createdRows.filter(isLiveInvoice);
    return {
      date: todayStr,
      timezone: "Asia/Jakarta",
      revenueToday: paidToday.reduce((sum, row) => sum + row.amount_final, 0),
      paidCountToday: paidToday.length,
      transactionCountToday: createdToday.length,
      pendingCountToday: createdToday.filter((row) => row.status === "PENDING").length,
      failedCountToday: createdToday.filter(
        (row) => row.status === "FAILED" || row.paid_via === "CANCELLED",
      ).length,
      expiredCountToday: createdToday.filter(
        (row) => row.status === "EXPIRED" && row.paid_via !== "CANCELLED",
      ).length,
    };
  });

export type AdvancedAnalyticsData = {
  merchant: {
    id: string;
    storeName: string;
    hasQris: boolean;
    qrisMerchantName: string | null;
    uniqueCodeEnabled: boolean;
    qrTtlMinutes: number;
  };
  apiKey: {
    id: string;
    label: string;
    prefix: string;
    webhookUrl: string | null;
    lastUsedAt: string | null;
  } | null;
  timeframe: "TODAY" | "YESTERDAY" | "7D" | "30D" | "MONTH" | "CUSTOM";
  periodLabel: string;
  startDate: string;
  endDate: string;
  stats: {
    totalVerifiedRevenue: number;
    previousPeriodRevenue: number;
    revenueDeltaPercent: number | null;
    totalTransactions: number;
    previousPeriodTransactions: number;
    transactionsDeltaPercent: number | null;
    paidCount: number;
    pendingCount: number;
    expiredCount: number;
    failedCount: number;
    successRate: number;
    previousSuccessRate: number;
    successRateDelta: number;
    averageOrderValue: number;
    previousAverageOrderValue: number;
    aovDeltaPercent: number | null;
    averageSettlementSeconds: number | null;
    highestTransaction: number;
    topPaymentChannel: string | null;
  };
  charts: {
    daily: Array<{ date: string; fullDate: string; volume: number; count: number }>;
    weekly: Array<{ date: string; fullDate: string; volume: number; count: number }>;
    monthly: Array<{ date: string; fullDate: string; volume: number; count: number }>;
    hourly: Array<{ hour: number; label: string; count: number; volume: number; isPeak: boolean }>;
    peakHour: { hour: number; label: string; count: number; volume: number } | null;
  };
  invoices: DashboardInvoice[];
  /** Sumber angka (agregasi SQL atau fallback memori) + penanda pemotongan. */
  dataQuality: import("@/lib/analytics-shared").AnalyticsDataQuality;
  statusDistribution: Array<{ status: string; count: number }>;
  topChannels: Array<{ channel: string; count: number; revenue: number }>;
  /** Sumber notifikasi teraktif pada periode; kosong bila RPC belum jalan. */
  notificationSources: Array<{ source: string; count: number; matched: number }>;
};

export const getAdvancedAnalytics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(
    (
      input:
        | {
            timeframe?: "TODAY" | "YESTERDAY" | "7D" | "30D" | "MONTH" | "CUSTOM";
            startDate?: string;
            endDate?: string;
          }
        | undefined,
    ) =>
      z
        .object({
          timeframe: z.enum(["TODAY", "YESTERDAY", "7D", "30D", "MONTH", "CUSTOM"]).optional(),
          startDate: z.string().optional(),
          endDate: z.string().optional(),
        })
        .parse(input ?? {}),
  )
  .handler(async ({ data, context }): Promise<AdvancedAnalyticsData> => {
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const access = await resolveEffectiveMerchant(
      context.userId,
      (context.claims as { email?: string } | null)?.email?.split("@")[0],
    );
    const merchant = access.merchant;

    const { data: allKeys } = await supabaseAdmin
      .from("api_keys")
      .select("id, label, key_prefix, webhook_url, webhook_secret, last_used_at, created_at")
      .eq("merchant_id", merchant.id)
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    const latestLastUsedAt = allKeys?.reduce<string | null>((latest, current) => {
      if (!current.last_used_at) return latest;
      if (!latest) return current.last_used_at;
      return new Date(current.last_used_at).getTime() > new Date(latest).getTime()
        ? current.last_used_at
        : latest;
    }, null);

    const activeKey =
      (latestLastUsedAt ? allKeys?.find((k) => k.last_used_at === latestLastUsedAt) : null) ??
      allKeys?.find((k) => k.label.toLowerCase() === "default") ??
      allKeys?.[0] ??
      null;

    const {
      resolveAnalyticsPeriod,
      analyticsDataQuality,
      wibDateString,
      shiftWibDate,
      wibDayStart,
    } = await import("@/lib/analytics-shared");
    const { fetchAnalyticsRpcSummary } = await import("@/lib/analytics.server");

    const timeframe = data.timeframe ?? "7D";
    // Semua batas periode hari kalender WIB; pembanding sejajar panjangnya.
    const period = resolveAnalyticsPeriod(timeframe, data.startDate, data.endDate);
    const { rangeStart, rangeEnd, prevStart, prevEnd, periodLabel } = period;

    const toWibHour = (d: Date) =>
      parseInt(
        new Intl.DateTimeFormat("id-ID", {
          timeZone: "Asia/Jakarta",
          hour: "numeric",
          hourCycle: "h23",
        }).format(d),
        10,
      );

    // Agregasi SQL bila migration analitik sudah dijalankan; bila belum,
    // jalur lama di memori dengan batas yang dinyatakan terang-terangan.
    const rpc = await fetchAnalyticsRpcSummary(merchant.id, period);
    const MEMORY_LIMIT = 1500;

    const invoiceColumns =
      "id, invoice_ref, external_id, description, customer_name, amount_base, unique_code, amount_final, status, paid_at, paid_via, expires_at, created_at";
    const isLive = (row: { description: string | null; external_id: string | null }) =>
      !row.description?.includes("[SANDBOX]") && !row.external_id?.startsWith("SANDBOX-");

    type InvoiceRowLite = {
      id: string;
      invoice_ref: string;
      external_id: string | null;
      description: string | null;
      customer_name: string | null;
      amount_base: number;
      unique_code: number | null;
      amount_final: number;
      status: string;
      paid_at: string | null;
      paid_via: string | null;
      expires_at: string;
      created_at: string;
    };

    let invoices: InvoiceRowLite[] = [];
    let truncated = false;
    if (rpc) {
      // Angka ringkasan penuh dari database; daftar baris periode tetap
      // dibatasi untuk tampilan/ekspor dan pemotongannya dinyatakan.
      const { data: periodRows } = await supabaseAdmin
        .from("invoices")
        .select(invoiceColumns)
        .eq("merchant_id", merchant.id)
        .gte("created_at", rangeStart.toISOString())
        .lt("created_at", rangeEnd.toISOString())
        .order("created_at", { ascending: false })
        .limit(MEMORY_LIMIT + 1);
      const liveRows = (periodRows ?? []).filter(isLive);
      truncated = (periodRows ?? []).length > MEMORY_LIMIT;
      invoices = liveRows.slice(0, MEMORY_LIMIT);
    } else {
      const { data: rawInvoices } = await supabaseAdmin
        .from("invoices")
        .select(invoiceColumns)
        .eq("merchant_id", merchant.id)
        .order("created_at", { ascending: false })
        .limit(MEMORY_LIMIT + 1);
      truncated = (rawInvoices ?? []).length > MEMORY_LIMIT;
      invoices = (rawInvoices ?? []).filter(isLive).slice(0, MEMORY_LIMIT);
    }
    const dataQuality = analyticsDataQuality({
      source: rpc ? "rpc" : "fallback",
      loadedCount: invoices.length,
      limit: MEMORY_LIMIT,
      truncated,
    });

    const inRange = (iso: string | null, start: Date, end: Date) => {
      if (!iso) return false;
      const t = new Date(iso).getTime();
      return t >= start.getTime() && t < end.getTime();
    };
    const currentPeriodInvoices = invoices.filter((inv) =>
      inRange(inv.created_at, rangeStart, rangeEnd),
    );
    const previousPeriodInvoices = invoices.filter((inv) =>
      inRange(inv.created_at, prevStart, prevEnd),
    );
    const currentPaidInvoices = invoices.filter(
      (inv) =>
        inv.status === "PAID" && inRange(inv.paid_at || inv.created_at, rangeStart, rangeEnd),
    );
    const previousPaidInvoices = invoices.filter(
      (inv) => inv.status === "PAID" && inRange(inv.paid_at || inv.created_at, prevStart, prevEnd),
    );

    const totalVerifiedRevenue =
      rpc?.current.revenue ?? currentPaidInvoices.reduce((sum, inv) => sum + inv.amount_final, 0);
    const previousPeriodRevenue =
      rpc?.previous.revenue ?? previousPaidInvoices.reduce((sum, inv) => sum + inv.amount_final, 0);
    const totalTransactions = rpc?.current.totalTransactions ?? currentPeriodInvoices.length;
    const previousPeriodTransactions =
      rpc?.previous.totalTransactions ?? previousPeriodInvoices.length;
    const paidCount = rpc?.current.paidCount ?? currentPaidInvoices.length;
    const previousPaidCount = rpc?.previous.paidCount ?? previousPaidInvoices.length;
    const pendingCount =
      rpc?.current.pendingCount ??
      currentPeriodInvoices.filter((r) => r.status === "PENDING").length;
    const expiredCount =
      rpc?.current.expiredCount ??
      currentPeriodInvoices.filter((r) => r.status === "EXPIRED" && r.paid_via !== "CANCELLED")
        .length;
    const failedCount =
      rpc?.current.failedCount ??
      currentPeriodInvoices.filter((r) => r.status === "FAILED" || r.paid_via === "CANCELLED")
        .length;

    const deltaPercent = (current: number, previous: number): number | null => {
      if (previous > 0) return Math.round(((current - previous) / previous) * 1000) / 10;
      return current > 0 ? 100 : null;
    };
    const revenueDeltaPercent = deltaPercent(totalVerifiedRevenue, previousPeriodRevenue);
    const transactionsDeltaPercent = deltaPercent(totalTransactions, previousPeriodTransactions);

    const successRate =
      totalTransactions > 0 ? Math.round((paidCount / totalTransactions) * 100) : 0;
    const previousSuccessRate =
      previousPeriodTransactions > 0
        ? Math.round((previousPaidCount / previousPeriodTransactions) * 100)
        : 0;
    const successRateDelta = successRate - previousSuccessRate;

    const averageOrderValue = paidCount > 0 ? Math.round(totalVerifiedRevenue / paidCount) : 0;
    const previousAverageOrderValue =
      previousPaidCount > 0 ? Math.round(previousPeriodRevenue / previousPaidCount) : 0;
    const aovDeltaPercent = deltaPercent(averageOrderValue, previousAverageOrderValue);

    let averageSettlementSeconds: number | null = rpc?.current.averageSettlementSeconds ?? null;
    if (!rpc) {
      let totalSettlementSec = 0;
      let settlementSamples = 0;
      for (const inv of currentPaidInvoices) {
        if (inv.paid_at && inv.created_at) {
          totalSettlementSec += Math.max(
            0,
            (new Date(inv.paid_at).getTime() - new Date(inv.created_at).getTime()) / 1000,
          );
          settlementSamples++;
        }
      }
      averageSettlementSeconds =
        settlementSamples > 0 ? Math.round(totalSettlementSec / settlementSamples) : null;
    }

    const highestTransaction =
      rpc?.current.highestTransaction ??
      currentPaidInvoices.reduce((max, r) => Math.max(max, r.amount_final), 0);

    const channelCounts: Record<string, number> = {};
    for (const inv of currentPaidInvoices) {
      const ch = inv.paid_via?.trim() || "QRIS Dinamis";
      channelCounts[ch] = (channelCounts[ch] ?? 0) + 1;
    }
    const fallbackChannels = Object.entries(channelCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([channel, count]) => ({ channel, count, revenue: 0 }));
    const topChannels = rpc?.topChannels ?? fallbackChannels;
    const topPaymentChannel = topChannels[0]?.channel ?? null;

    const statusDistribution =
      rpc?.statusDistribution ??
      Object.entries(
        currentPeriodInvoices.reduce<Record<string, number>>((acc, r) => {
          const key = r.paid_via === "CANCELLED" ? "CANCELLED" : r.status;
          acc[key] = (acc[key] ?? 0) + 1;
          return acc;
        }, {}),
      )
        .map(([status, count]) => ({ status, count }))
        .sort((a, b) => b.count - a.count);

    const notificationSources = rpc?.notificationSources ?? [];

    // Distribusi 24 jam (WIB).
    const hourly = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      label: `${String(hour).padStart(2, "0")}:00`,
      count: 0,
      volume: 0,
      isPeak: false,
    }));
    if (rpc) {
      for (const h of rpc.hourly) {
        const target = hourly[h.hour];
        if (target) {
          target.count = h.count;
          target.volume = h.volume;
        }
      }
    } else {
      for (const inv of currentPaidInvoices) {
        const ts = inv.paid_at || inv.created_at;
        if (!ts) continue;
        const target = hourly[toWibHour(new Date(ts))];
        if (target) {
          target.count += 1;
          target.volume += inv.amount_final;
        }
      }
    }
    let peakHourCandidate = hourly[0];
    for (const h of hourly) {
      if (
        peakHourCandidate &&
        (h.count > peakHourCandidate.count ||
          (h.count === peakHourCandidate.count && h.volume > peakHourCandidate.volume))
      ) {
        peakHourCandidate = h;
      }
    }
    let peakHour: { hour: number; label: string; count: number; volume: number } | null = null;
    if (peakHourCandidate && peakHourCandidate.count > 0) {
      peakHourCandidate.isPeak = true;
      peakHour = {
        hour: peakHourCandidate.hour,
        label: `${peakHourCandidate.label} - ${String((peakHourCandidate.hour + 1) % 24).padStart(2, "0")}:00 WIB`,
        count: peakHourCandidate.count,
        volume: peakHourCandidate.volume,
      };
    }

    const dayLabel = (dateStr: string, style: "short" | "full") =>
      wibDayStart(dateStr).toLocaleDateString(
        "id-ID",
        style === "full"
          ? { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }
          : { day: "numeric", month: "short", timeZone: "Asia/Jakarta" },
      );

    // Titik harian sepanjang periode (maks 366 hari kalender; periode
    // lebih panjang dinyatakan lewat dataQuality bila fallback, dan
    // grafik diringkas per minggu agar tetap terbaca).
    const dailyByDate = new Map<string, { count: number; volume: number }>();
    if (rpc) {
      for (const d of rpc.daily) dailyByDate.set(d.date, { count: d.count, volume: d.volume });
    } else {
      for (const inv of currentPaidInvoices) {
        const ts = inv.paid_at || inv.created_at;
        if (!ts) continue;
        const key = wibDateString(new Date(ts));
        const entry = dailyByDate.get(key) ?? { count: 0, volume: 0 };
        entry.count += 1;
        entry.volume += inv.amount_final;
        dailyByDate.set(key, entry);
      }
    }
    const dailyPoints: Array<{ date: string; fullDate: string; volume: number; count: number }> =
      [];
    const chartDays = Math.min(period.dayCount, 366);
    for (let i = 0; i < chartDays; i++) {
      const dateStr = shiftWibDate(period.startDate, i);
      const entry = dailyByDate.get(dateStr) ?? { count: 0, volume: 0 };
      dailyPoints.push({
        date: dayLabel(dateStr, "short"),
        fullDate: dayLabel(dateStr, "full"),
        volume: entry.volume,
        count: entry.count,
      });
    }

    // 8 minggu kalender WIB (Senin-Minggu) terakhir termasuk minggu ini.
    const todayStr = wibDateString(new Date());
    const todayDow = new Date(`${todayStr}T00:00:00Z`).getUTCDay(); // 0=Minggu
    const thisMonday = shiftWibDate(todayStr, -((todayDow + 6) % 7));
    const weeklyByStart = new Map<string, { count: number; volume: number }>();
    if (rpc) {
      for (const w of rpc.weekly)
        weeklyByStart.set(w.weekStart, { count: w.count, volume: w.volume });
    } else {
      for (const inv of invoices) {
        if (inv.status !== "PAID") continue;
        const ts = inv.paid_at || inv.created_at;
        if (!ts) continue;
        const dateStr = wibDateString(new Date(ts));
        const dow = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
        const monday = shiftWibDate(dateStr, -((dow + 6) % 7));
        const entry = weeklyByStart.get(monday) ?? { count: 0, volume: 0 };
        entry.count += 1;
        entry.volume += inv.amount_final;
        weeklyByStart.set(monday, entry);
      }
    }
    const weeklyPoints: Array<{ date: string; fullDate: string; volume: number; count: number }> =
      [];
    for (let w = 7; w >= 0; w--) {
      const monday = shiftWibDate(thisMonday, -w * 7);
      const sunday = shiftWibDate(monday, 6);
      const entry = weeklyByStart.get(monday) ?? { count: 0, volume: 0 };
      weeklyPoints.push({
        date: w === 0 ? "Mgg Ini" : `Mgg -${w}`,
        fullDate: `${dayLabel(monday, "short")} - ${dayLabel(sunday, "short")}`,
        volume: entry.volume,
        count: entry.count,
      });
    }

    // 6 bulan kalender WIB terakhir termasuk bulan ini.
    const [curYear = 1970, curMonth = 1] = todayStr.split("-").map(Number);
    const monthlyByKey = new Map<string, { count: number; volume: number }>();
    if (rpc) {
      for (const m of rpc.monthly) monthlyByKey.set(m.month, { count: m.count, volume: m.volume });
    } else {
      for (const inv of invoices) {
        if (inv.status !== "PAID") continue;
        const ts = inv.paid_at || inv.created_at;
        if (!ts) continue;
        const key = wibDateString(new Date(ts)).slice(0, 7);
        const entry = monthlyByKey.get(key) ?? { count: 0, volume: 0 };
        entry.count += 1;
        entry.volume += inv.amount_final;
        monthlyByKey.set(key, entry);
      }
    }
    const monthlyPoints: Array<{ date: string; fullDate: string; volume: number; count: number }> =
      [];
    for (let m = 5; m >= 0; m--) {
      const totalMonths = curYear * 12 + (curMonth - 1) - m;
      const year = Math.floor(totalMonths / 12);
      const month = (totalMonths % 12) + 1;
      const key = `${year}-${String(month).padStart(2, "0")}`;
      const first = `${key}-01`;
      const entry = monthlyByKey.get(key) ?? { count: 0, volume: 0 };
      monthlyPoints.push({
        date: wibDayStart(first).toLocaleDateString("id-ID", {
          month: "short",
          year: "2-digit",
          timeZone: "Asia/Jakarta",
        }),
        fullDate: wibDayStart(first).toLocaleDateString("id-ID", {
          month: "long",
          year: "numeric",
          timeZone: "Asia/Jakarta",
        }),
        volume: entry.volume,
        count: entry.count,
      });
    }

    const mappedInvoices: DashboardInvoice[] = currentPeriodInvoices.map((row) => ({
      id: row.id,
      invoiceRef: row.invoice_ref,
      externalId: row.external_id,
      description: row.description,
      customerName: row.customer_name,
      amountBase: row.amount_base,
      uniqueCode: row.unique_code ?? 0,
      amountFinal: row.amount_final,
      // qr_payload tidak dikirim ke klien pada daftar analitik.
      qrPayload: null,
      status: row.paid_via === "CANCELLED" ? "CANCELLED" : row.status,
      paidAt: row.paid_at,
      paidVia: row.paid_via,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
    }));

    return {
      merchant: {
        id: merchant.id,
        storeName: merchant.store_name,
        hasQris: Boolean(merchant.qris_static),
        qrisMerchantName: merchant.qris_merchant_name,
        uniqueCodeEnabled: merchant.unique_code_enabled,
        qrTtlMinutes: merchant.qr_ttl_minutes,
      },
      apiKey: activeKey
        ? {
            id: activeKey.id,
            label: activeKey.label,
            prefix: activeKey.key_prefix,
            webhookUrl: activeKey.webhook_url,
            lastUsedAt: latestLastUsedAt ?? activeKey.last_used_at,
          }
        : null,
      timeframe,
      periodLabel,
      startDate: period.startDate,
      endDate: period.endDate,
      stats: {
        totalVerifiedRevenue,
        previousPeriodRevenue,
        revenueDeltaPercent,
        totalTransactions,
        previousPeriodTransactions,
        transactionsDeltaPercent,
        paidCount,
        pendingCount,
        expiredCount,
        failedCount,
        successRate,
        previousSuccessRate,
        successRateDelta,
        averageOrderValue,
        previousAverageOrderValue,
        aovDeltaPercent,
        averageSettlementSeconds,
        highestTransaction,
        topPaymentChannel,
      },
      charts: {
        daily: dailyPoints,
        weekly: weeklyPoints,
        monthly: monthlyPoints,
        hourly,
        peakHour,
      },
      invoices: mappedInvoices,
      dataQuality,
      statusDistribution,
      topChannels,
      notificationSources,
    };
  });

export type TelegramSettingsSummary = {
  isConnected: boolean;
  chatId: string | null;
  /** Kosong untuk role tanpa settings.manage (viewer tidak dapat token). */
  linkToken: string;
  canManage: boolean;
  botUsername: string;
  preferences: {
    notify_invoice_created: boolean;
    notify_payment_verified: boolean;
    notify_invoice_expired: boolean;
    notify_webhook_failed: boolean;
    notify_device_offline: boolean;
    notify_api_error: boolean;
    notify_daily_summary: boolean;
  };
  hasCustomToken: boolean;
};

export const getTelegramSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TelegramSettingsSummary> => {
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { can } = await import("@/lib/team-shared");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadTelegramPreferences, hasCustomBotToken } =
      await import("@/lib/telegram.server");

    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    const canManage = can(access.role, "settings.manage");
    const { data } = await supabaseAdmin
      .from("merchants")
      .select("telegram_chat_id, telegram_link_token")
      .eq("id", merchant.id)
      .maybeSingle();

    const isConnected = Boolean(data?.telegram_chat_id);
    let linkToken = "";
    if (canManage) {
      linkToken = data?.telegram_link_token ?? "";
      // Token pairing wajib acak kuat; token lama pendek/kosong dirotasi.
      if (linkToken.length < 32) {
        const { randomBytes } = await import("node:crypto");
        linkToken = randomBytes(24).toString("hex");
        const { error } = await supabaseAdmin
          .from("merchants")
          .update({ telegram_link_token: linkToken })
          .eq("id", merchant.id);
        if (error) {
          console.error("[telegram] rotasi token pairing gagal:", error.message);
          linkToken = "";
        }
      }
    }
    const botUsername = (process.env["TELEGRAM_BOT_USERNAME"] || "lyxegatewaybot").replace(
      /^@/,
      "",
    );

    return {
      isConnected,
      chatId: canManage ? (data?.telegram_chat_id ?? null) : null,
      linkToken,
      canManage,
      botUsername,
      preferences: await loadTelegramPreferences(merchant.id),
      hasCustomToken: await hasCustomBotToken(merchant.id),
    };
  });

export const updateTelegramPreferences = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: {
      notify_invoice_created?: boolean;
      notify_payment_verified?: boolean;
      notify_invoice_expired?: boolean;
      notify_webhook_failed?: boolean;
      notify_device_offline?: boolean;
      notify_api_error?: boolean;
      notify_daily_summary?: boolean;
    }) =>
      z
        .object({
          notify_invoice_created: z.boolean().optional(),
          notify_payment_verified: z.boolean().optional(),
          notify_invoice_expired: z.boolean().optional(),
          notify_webhook_failed: z.boolean().optional(),
          notify_device_offline: z.boolean().optional(),
          notify_api_error: z.boolean().optional(),
          notify_daily_summary: z.boolean().optional(),
        })
        .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { savePreferences } = await import("@/lib/telegram.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "settings.manage");

    const { preferences, persisted } = await savePreferences(merchant.id, data);
    return { ok: true, preferences, persisted };
  });

export const requestTelegramVerificationCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { chatId: string; customBotToken?: string }) =>
    z
      .object({
        chatId: z.string().min(3).max(64),
        customBotToken: z.string().max(120).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { sendChatVerificationCode } = await import("@/lib/telegram.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "settings.manage");

    const result = await sendChatVerificationCode(
      merchant.id,
      merchant.store_name,
      data.chatId,
      data.customBotToken,
    );

    if (!result.success) {
      throw new Error(result.error || "Gagal mengirimkan kode verifikasi ke Telegram.");
    }

    return { ok: true, latencyMs: result.latencyMs };
  });

export const verifyTelegramCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { code: string }) => z.object({ code: z.string().length(6) }).parse(input))
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { verifyAndBindChat } = await import("@/lib/telegram.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "settings.manage");

    const result = await verifyAndBindChat(merchant.id, data.code);
    if (!result.success) {
      throw new Error(result.error || "Kode verifikasi salah atau kedaluwarsa.");
    }

    return { ok: true, chatId: result.chatId };
  });

export const connectTelegramDirect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { chatId: string; customBotToken?: string }) =>
    z
      .object({
        chatId: z.string().min(3).max(64),
        customBotToken: z.string().max(120).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { bindChatDirectly, sendTelegramNotification, formatTestNotificationMessage } =
      await import("@/lib/telegram.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "settings.manage");

    const bound = await bindChatDirectly(merchant.id, data.chatId, data.customBotToken);
    if (!bound.success) {
      throw new Error(bound.error || "Gagal menghubungkan chat Telegram.");
    }

    const msg = formatTestNotificationMessage(merchant.store_name);
    await sendTelegramNotification(merchant.id, "verification", msg, {
      overrideChatId: data.chatId,
      ...(data.customBotToken ? { overrideToken: data.customBotToken } : {}),
    });

    return { ok: true };
  });

export const disconnectTelegram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { disconnectTelegramChat } = await import("@/lib/telegram.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "settings.manage");

    const result = await disconnectTelegramChat(merchant.id);
    if (!result.success) {
      throw new Error(result.error || "Gagal memutuskan Telegram bot.");
    }

    return { ok: true };
  });

export const sendTelegramTestNotification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { sendTelegramNotification, formatTestNotificationMessage } =
      await import("@/lib/telegram.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "settings.manage");

    const message = formatTestNotificationMessage(merchant.store_name);
    const result = await sendTelegramNotification(merchant.id, "notify_payment_verified", message);

    if (!result.success) {
      throw new Error(result.error || "Gagal mengirimkan notifikasi uji coba ke Telegram.");
    }

    return { ok: true, latencyMs: result.latencyMs };
  });

export const listTelegramDeliveryLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { getTelegramDeliveryHistory } = await import("@/lib/telegram.server");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "settings.manage");
    const merchant = access.merchant;

    return getTelegramDeliveryHistory(merchant.id);
  });

export const sendDailySummaryNotification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendTelegramNotification, formatDailySummaryMessage } =
      await import("@/lib/telegram.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "settings.manage");

    const { wibDateString, wibDayStart, shiftWibDate } = await import("@/lib/analytics-shared");
    const todayStr = wibDateString(new Date());
    const startOfDay = wibDayStart(todayStr);
    const endOfDay = wibDayStart(shiftWibDate(todayStr, 1));

    type DailyRow = { status: string; amount_final: number };
    const invoices: DailyRow[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: rows, error: dailyError } = await supabaseAdmin
        .from("invoices")
        .select("status, amount_final")
        .eq("merchant_id", merchant.id)
        .gte("created_at", startOfDay.toISOString())
        .lt("created_at", endOfDay.toISOString())
        .order("created_at", { ascending: true })
        .range(from, from + 999);
      if (dailyError) throw new Error("Gagal memuat data ringkasan harian. Coba lagi sebentar.");
      invoices.push(...((rows ?? []) as DailyRow[]));
      if (!rows || rows.length < 1000) break;
    }
    const paid = invoices.filter((i) => i.status === "PAID");
    const pending = invoices.filter((i) => i.status === "PENDING");
    const totalRev = paid.reduce((s, i) => s + i.amount_final, 0);
    const successRate = invoices.length > 0 ? Math.round((paid.length / invoices.length) * 100) : 0;

    const todayDate = new Date().toLocaleDateString("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

    const msg = formatDailySummaryMessage(merchant.store_name, {
      date: todayDate,
      totalRevenue: totalRev,
      paidCount: paid.length,
      pendingCount: pending.length,
      successRate,
    });

    const result = await sendTelegramNotification(merchant.id, "notify_daily_summary", msg, {
      dedupeKey: `daily_${merchant.id}_${new Date().toISOString().slice(0, 10)}`,
    });

    if (!result.success) {
      throw new Error(result.error || "Gagal mengirim ringkasan harian.");
    }

    return { ok: true, latencyMs: result.latencyMs };
  });

export const getSalesReportOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: { timeframe?: "DAILY" | "WEEKLY" | "MONTHLY" } | undefined) =>
    z
      .object({
        timeframe: z.enum(["DAILY", "WEEKLY", "MONTHLY"]).optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { computeSalesReport } = await import("@/lib/intelligence.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;

    const overview = await computeSalesReport(merchant.id, data.timeframe ?? "WEEKLY");
    return overview;
  });

export const askSalesReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { question: string; timeframe?: "DAILY" | "WEEKLY" | "MONTHLY" }) =>
    z
      .object({
        question: z.string().min(2).max(500),
        timeframe: z.enum(["DAILY", "WEEKLY", "MONTHLY"]).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { askSalesReportChat } = await import("@/lib/intelligence.server");
    const { requirePermission } = await import("@/lib/team.server");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "transactions.write");
    const merchant = access.merchant;

    const answer = await askSalesReportChat(merchant.id, data.question, data.timeframe ?? "WEEKLY");
    return answer;
  });

export const getJoyStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { getJoyStatus: status } = await import("@/lib/joy.server");
    const access = await resolveEffectiveMerchant(context.userId);
    return status(access.merchant.id);
  });

export const askJoy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: {
      mode:
        | "TRANSACTION_ANALYSIS"
        | "ACTIVITY_SUMMARY"
        | "ERROR_ANALYSIS"
        | "OPTIMIZATION"
        | "STATISTICS"
        | "QUESTION";
      question?: string;
      timeframe?: "DAILY" | "WEEKLY" | "MONTHLY";
    }) =>
      z
        .object({
          mode: z.enum([
            "TRANSACTION_ANALYSIS",
            "ACTIVITY_SUMMARY",
            "ERROR_ANALYSIS",
            "OPTIMIZATION",
            "STATISTICS",
            "QUESTION",
          ]),
          question: z.string().min(2).max(500).optional(),
          timeframe: z.enum(["DAILY", "WEEKLY", "MONTHLY"]).optional(),
        })
        .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { askJoy: ask } = await import("@/lib/joy.server");
    const { checkRateLimitPersistent } = await import("@/lib/ratelimit.server");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "transactions.write");
    const limit = await checkRateLimitPersistent(`joy:${context.userId}`, 20, 3600);
    if (!limit.allowed) throw new Error("Terlalu banyak permintaan Joy. Coba lagi nanti.");
    return ask(access.merchant.id, data.mode, data.timeframe ?? "WEEKLY", data.question);
  });

export const getSmartReconciliationData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(
    (
      input:
        | {
            status?: string | undefined;
            search?: string | undefined;
            limit?: number | undefined;
          }
        | undefined,
    ) =>
      z
        .object({
          status: z.string().optional(),
          search: z.string().optional(),
          limit: z.number().int().min(1).max(300).optional(),
        })
        .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { can } = await import("@/lib/team-shared");
    const { getReconciliationSummary, listReconciliationItems } =
      await import("@/lib/reconciliation.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;

    const [summary, items] = await Promise.all([
      getReconciliationSummary(merchant.id),
      listReconciliationItems(merchant.id, {
        status: data.status,
        search: data.search,
        limit: data.limit,
        includeRaw: can(access.role, "transactions.write"),
      }),
    ]);

    return { summary, items };
  });

export const verifyReconciliationItemAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { eventId: string; invoiceId: string; note?: string | undefined }) =>
    z
      .object({
        eventId: z.string().uuid(),
        invoiceId: z.string().uuid(),
        note: z.string().max(250).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { verifyReconciliationPayment } = await import("@/lib/reconciliation.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "transactions.write");

    const result = await verifyReconciliationPayment(
      merchant.id,
      data.eventId,
      data.invoiceId,
      data.note,
      "Merchant Dashboard",
    );

    return result;
  });

export const batchVerifyMatchedCandidatesAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { batchVerifyMatchedCandidates } = await import("@/lib/reconciliation.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "transactions.write");

    const result = await batchVerifyMatchedCandidates(merchant.id, "Merchant Dashboard (Batch)");
    return result;
  });

export const linkInvoiceToEventAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { eventId: string; invoiceId: string }) =>
    z
      .object({
        eventId: z.string().uuid(),
        invoiceId: z.string().uuid(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { linkInvoiceToEvent } = await import("@/lib/reconciliation.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "transactions.write");

    const result = await linkInvoiceToEvent(merchant.id, data.eventId, data.invoiceId);
    return result;
  });

export const dismissReconciliationItemAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { eventId: string; reason: string }) =>
    z
      .object({
        eventId: z.string().uuid(),
        reason: z.string().min(2).max(250),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { dismissReconciliationItem } = await import("@/lib/reconciliation.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "transactions.write");

    const result = await dismissReconciliationItem(merchant.id, data.eventId, data.reason);
    return result;
  });

export const getReconciliationAuditLogsAction = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { listReconciliationAuditLogs } = await import("@/lib/reconciliation.server");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "transactions.write");
    const merchant = access.merchant;

    const logs = await listReconciliationAuditLogs(merchant.id);
    return logs;
  });

export const exportReconciliationReportCsvAction = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { generateReconciliationCsvReport } = await import("@/lib/reconciliation.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const merchant = access.merchant;
    requirePermission(access.role, "reports.export");

    const csv = await generateReconciliationCsvReport(merchant.id);
    return { csv };
  });

export const getPublicSystemStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { getPublicMonitoringData } = await import("@/lib/monitoring.server");
  return await getPublicMonitoringData();
});

export const checkAdminAccessAction = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { isAdminUser } = await import("@/lib/security.server");
    return { isAdmin: await isAdminUser(context.userId) };
  });

export const triggerLiveHealthProbeAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireAdminUser } = await import("@/lib/security.server");
    await requireAdminUser(context.userId);
    const { probeSystemHealth } = await import("@/lib/monitoring.server");
    return await probeSystemHealth();
  });

export const createIncidentAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: {
      title: string;
      serviceId: "website" | "api" | "database" | "webhook" | "telegram" | "forwarder" | "workers";
      severity: "MINOR" | "MAJOR" | "CRITICAL";
      status: "INVESTIGATING" | "IDENTIFIED" | "MONITORING" | "RESOLVED";
      initialMessage: string;
    }) =>
      z
        .object({
          title: z.string().min(3).max(120),
          serviceId: z.enum([
            "website",
            "api",
            "database",
            "webhook",
            "telegram",
            "forwarder",
            "workers",
          ]),
          severity: z.enum(["MINOR", "MAJOR", "CRITICAL"]),
          status: z.enum(["INVESTIGATING", "IDENTIFIED", "MONITORING", "RESOLVED"]),
          initialMessage: z.string().min(5).max(1000),
        })
        .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { requireAdminUser } = await import("@/lib/security.server");
    await requireAdminUser(context.userId);
    const { createIncident } = await import("@/lib/monitoring.server");
    return createIncident(data);
  });

export const updateIncidentAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: {
      incidentId: string;
      newStatus: "INVESTIGATING" | "IDENTIFIED" | "MONITORING" | "RESOLVED";
      message: string;
    }) =>
      z
        .object({
          incidentId: z.string().min(3),
          newStatus: z.enum(["INVESTIGATING", "IDENTIFIED", "MONITORING", "RESOLVED"]),
          message: z.string().min(5).max(1000),
        })
        .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { requireAdminUser } = await import("@/lib/security.server");
    await requireAdminUser(context.userId);
    const { updateIncident } = await import("@/lib/monitoring.server");
    return updateIncident(data);
  });

export const scheduleMaintenanceAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: {
      title: string;
      serviceId: "website" | "api" | "database" | "webhook" | "telegram" | "forwarder" | "workers";
      description: string;
      scheduledStart: string;
      scheduledEnd: string;
    }) =>
      z
        .object({
          title: z.string().min(3).max(120),
          serviceId: z.enum([
            "website",
            "api",
            "database",
            "webhook",
            "telegram",
            "forwarder",
            "workers",
          ]),
          description: z.string().min(5).max(1000),
          scheduledStart: z.string(),
          scheduledEnd: z.string(),
        })
        .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { requireAdminUser } = await import("@/lib/security.server");
    await requireAdminUser(context.userId);
    const { scheduleMaintenance } = await import("@/lib/monitoring.server");
    return scheduleMaintenance(data);
  });

/**
 * Aktivitas keamanan akun merchant ini dari audit_logs (tindakan
 * sensitif yang dicatat server). Ter-scope merchant pemilik sesi;
 * metadata tidak diteruskan ke klien. Bila tabel belum ada
 * (migration belum dijalankan), available=false, bukan daftar palsu.
 */
export const listSecurityActivity = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(
    async ({
      context,
    }): Promise<{
      available: boolean;
      items: Array<{ id: string; action: string; createdAt: string }>;
    }> => {
      const { resolveEffectiveMerchant } = await import("@/lib/team.server");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const access = await resolveEffectiveMerchant(context.userId);
      const { data, error } = await supabaseAdmin
        .from("audit_logs" as never)
        .select("id, action, created_at")
        .eq("merchant_id", access.merchant.id)
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) return { available: false, items: [] };
      const rows = (data ?? []) as Array<{ id: string; action: string; created_at: string }>;
      return {
        available: true,
        items: rows.map((row) => ({ id: row.id, action: row.action, createdAt: row.created_at })),
      };
    },
  );
