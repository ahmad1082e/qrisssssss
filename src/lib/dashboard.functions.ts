import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type WorkspaceSummary = {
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
  webhookSecret: string | null;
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
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const merchant = await ensureMerchant(
      context.userId,
      (context.claims as { email?: string } | null)?.email?.split("@")[0],
    );

    const { data: allKeys } = await supabaseAdmin
      .from("api_keys")
      .select("id, label, key_prefix, webhook_url, webhook_secret, last_used_at, created_at")
      .eq("merchant_id", merchant.id)
      .eq("is_active", true)
      .order("created_at", { ascending: false });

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

    const { data: invoices } = await supabaseAdmin
      .from("invoices")
      .select("status, amount_final, paid_at")
      .eq("merchant_id", merchant.id);

    const rows = invoices ?? [];
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const paid = rows.filter((row) => row.status === "PAID");
    const paidToday = paid.filter(
      (row) => row.paid_at && new Date(row.paid_at).getTime() >= startOfDay.getTime(),
    );

    return {
      merchant: {
        id: merchant.id,
        storeName: merchant.store_name,
        hasQris: Boolean(merchant.qris_static),
        qrisMerchantName: merchant.qris_merchant_name,
        uniqueCodeEnabled: merchant.unique_code_enabled,
        qrTtlMinutes: merchant.qr_ttl_minutes,
      },
      apiKey: key
        ? {
            id: key.id,
            label: key.label,
            prefix: key.key_prefix,
            webhookUrl: key.webhook_url,
            lastUsedAt: latestLastUsedAt ?? key.last_used_at,
          }
        : null,
      webhookSecret: key?.webhook_secret ?? null,
      stats: {
        paidToday: paidToday.length,
        amountToday: paidToday.reduce((sum, row) => sum + row.amount_final, 0),
        pendingCount: rows.filter((row) => row.status === "PENDING").length,
        totalInvoices: rows.length,
        totalPaidCount: paid.length,
        totalPaidAmount: paid.reduce((sum, row) => sum + row.amount_final, 0),
      },
    };
  });

export const saveQrisPayload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { payload: string }) =>
    z.object({ payload: z.string().min(30).max(1200) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { validateStaticQris, normalizeQrisInput } = await import("@/lib/qris");

    const merchant = await ensureMerchant(context.userId);
    const payload = normalizeQrisInput(data.payload);
    const info = validateStaticQris(payload);

    const { error } = await supabaseAdmin
      .from("merchants")
      .update({ qris_static: payload, qris_merchant_name: info.merchantName })
      .eq("id", merchant.id);
    if (error) throw new Error(error.message);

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
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const merchant = await ensureMerchant(context.userId);

    const { error } = await supabaseAdmin
      .from("merchants")
      .update({
        store_name: data.storeName.trim(),
        unique_code_enabled: data.uniqueCodeEnabled,
        qr_ttl_minutes: data.ttlMinutes,
      })
      .eq("id", merchant.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const rotateLicenseKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { ensureMerchant, createApiKeyForMerchant } = await import("@/lib/merchant.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const merchant = await ensureMerchant(context.userId);
    const { data: previous } = await supabaseAdmin
      .from("api_keys")
      .select("id, webhook_url")
      .eq("merchant_id", merchant.id)
      .eq("is_active", true)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    await supabaseAdmin
      .from("api_keys")
      .update({ is_active: false })
      .eq("merchant_id", merchant.id);

    const created = await createApiKeyForMerchant(merchant.id, "Default");

    if (previous?.webhook_url) {
      await supabaseAdmin
        .from("api_keys")
        .update({ webhook_url: previous.webhook_url })
        .eq("merchant_id", merchant.id)
        .eq("is_active", true);
    }

    return { key: created.key };
  });

export type ApiKeyItem = {
  id: string;
  label: string;
  prefix: string;
  isActive: boolean;
  lastUsedAt: string | null;
  createdAt: string;
};

export const listApiKeys = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ApiKeyItem[]> => {
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const merchant = await ensureMerchant(context.userId);

    const { data } = await supabaseAdmin
      .from("api_keys")
      .select("id, label, key_prefix, is_active, last_used_at, created_at")
      .eq("merchant_id", merchant.id)
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    return (data ?? []).map((row) => ({
      id: row.id,
      label: row.label,
      prefix: row.key_prefix,
      isActive: row.is_active,
      lastUsedAt: row.last_used_at,
      createdAt: row.created_at,
    }));
  });

export const createApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { label?: string } | undefined) =>
    z.object({ label: z.string().max(60).optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { ensureMerchant, createApiKeyForMerchant } = await import("@/lib/merchant.server");
    const merchant = await ensureMerchant(context.userId);
    const created = await createApiKeyForMerchant(merchant.id, data.label || "Kunci Produksi");
    return { key: created.key, prefix: created.prefix, label: data.label || "Kunci Produksi" };
  });

export const revokeApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { apiKeyId: string }) =>
    z.object({ apiKeyId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const merchant = await ensureMerchant(context.userId);

    const { error } = await supabaseAdmin
      .from("api_keys")
      .update({ is_active: false })
      .eq("id", data.apiKeyId)
      .eq("merchant_id", merchant.id);

    if (error) throw new Error(error.message);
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

export const listWebhookDeliveries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<WebhookDeliveryItem[]> => {
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const merchant = await ensureMerchant(context.userId);

    const { data } = await supabaseAdmin
      .from("webhook_deliveries")
      .select("id, invoice_id, target_url, attempt, response_status, response_body, succeeded, created_at")
      .eq("merchant_id", merchant.id)
      .order("created_at", { ascending: false })
      .limit(25);

    return (data ?? []).map((row) => ({
      id: row.id,
      invoiceId: row.invoice_id,
      targetUrl: row.target_url,
      attempt: row.attempt,
      responseStatus: row.response_status,
      responseBody: row.response_body,
      succeeded: row.succeeded,
      createdAt: row.created_at,
    }));
  });

export const saveWebhookUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { url: string }) =>
    z.object({ url: z.string().max(500) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const trimmed = data.url.trim();
    if (trimmed && !/^https:\/\/.+/i.test(trimmed)) {
      throw new Error("URL webhook harus memakai https://");
    }

    const merchant = await ensureMerchant(context.userId);
    const { error } = await supabaseAdmin
      .from("api_keys")
      .update({ webhook_url: trimmed || null })
      .eq("merchant_id", merchant.id)
      .eq("is_active", true);
    if (error) throw new Error(error.message);
    return { ok: true };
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
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const merchant = await ensureMerchant(context.userId);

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
    if (error) throw new Error(error.message);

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
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { createInvoice, notifyPendingInvoice } = await import("@/lib/invoices.server");

    const merchant = await ensureMerchant(context.userId);
    const invoice = await createInvoice(merchant, {
      amountBase: data.amount,
      description: data.description ?? null,
      customerName: data.customerName ?? null,
    });
    await notifyPendingInvoice(merchant, invoice);

    return { invoiceRef: invoice.invoice_ref, amountFinal: invoice.amount_final };
  });

export const markInvoicePaidManually = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { invoiceId: string }) =>
    z.object({ invoiceId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { markInvoicePaid } = await import("@/lib/invoices.server");

    const merchant = await ensureMerchant(context.userId);
    const { data: invoice } = await supabaseAdmin
      .from("invoices")
      .select("id, merchant_id")
      .eq("id", data.invoiceId)
      .maybeSingle();

    if (!invoice || invoice.merchant_id !== merchant.id) {
      throw new Error("Invoice tidak ditemukan.");
    }

    const paid = await markInvoicePaid(invoice.id, "Manual (dashboard)", true);
    return { ok: Boolean(paid) };
  });

export const cancelInvoiceManually = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { invoiceId: string }) =>
    z.object({ invoiceId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { cancelInvoice } = await import("@/lib/invoices.server");

    const merchant = await ensureMerchant(context.userId);
    const cancelled = await cancelInvoice(data.invoiceId, merchant.id);
    if (!cancelled) {
      throw new Error("Invoice tidak dapat dibatalkan atau sudah selesai/kadaluwarsa.");
    }
    return { ok: true };
  });

export type NotificationEvent = {
  id: string;
  source: string | null;
  rawText: string;
  parsedAmount: number | null;
  matchResult: string;
  createdAt: string;
};

export const listNotificationEvents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<NotificationEvent[]> => {
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const merchant = await ensureMerchant(context.userId);

    const { data } = await supabaseAdmin
      .from("notification_events")
      .select("id, source, raw_text, parsed_amount, match_result, created_at")
      .eq("merchant_id", merchant.id)
      .order("created_at", { ascending: false })
      .limit(100);

    const filtered = (data ?? []).filter((row) => {
      const src = (row.source ?? "").toUpperCase();
      const text = (row.raw_text ?? "").toUpperCase();
      if (src === "TEST" || src.includes("TEST")) return false;
      if (text.startsWith("TES ") || text.includes("TES FACTQRIS") || text.includes("TEST FACTQRIS")) return false;
      return true;
    });

    return filtered.slice(0, 50).map((row) => ({
      id: row.id,
      source: row.source,
      rawText: row.raw_text,
      parsedAmount: row.parsed_amount,
      matchResult: row.match_result,
      createdAt: row.created_at,
    }));
  });

export const clearTestNotifications = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const merchant = await ensureMerchant(context.userId);

    const { error: err1 } = await supabaseAdmin
      .from("notification_events")
      .delete()
      .eq("merchant_id", merchant.id)
      .eq("source", "TEST");

    const { error: err2 } = await supabaseAdmin
      .from("notification_events")
      .delete()
      .eq("merchant_id", merchant.id)
      .ilike("raw_text", "%TES%");

    if (err1) throw new Error(err1.message);
    if (err2) throw new Error(err2.message);

    return { ok: true };
  });

export const simulatePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { invoiceRef: string; channel?: string }) =>
    z.object({ invoiceRef: z.string().min(5), channel: z.string().optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { markInvoicePaid } = await import("@/lib/invoices.server");

    const merchant = await ensureMerchant(context.userId);
    const { data: invoice } = await supabaseAdmin
      .from("invoices")
      .select("id, merchant_id, invoice_ref, status, amount_final")
      .eq("merchant_id", merchant.id)
      .eq("invoice_ref", data.invoiceRef.trim().toUpperCase())
      .maybeSingle();

    if (!invoice) {
      throw new Error("Invoice tidak ditemukan atau bukan milik merchant kamu.");
    }
    if (invoice.status === "PAID") {
      throw new Error("Invoice ini sudah berstatus LUNAS.");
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
  .handler(async ({ context }) => {
    const { ensureMerchant } = await import("@/lib/merchant.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { deliverInvoiceWebhook } = await import("@/lib/webhooks.server");

    const merchant = await ensureMerchant(context.userId);
    const { data: key } = await supabaseAdmin
      .from("api_keys")
      .select("webhook_url, webhook_secret")
      .eq("merchant_id", merchant.id)
      .eq("is_active", true)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!key?.webhook_url) {
      throw new Error("URL Webhook belum diatur. Masukkan URL webhook di atas terlebih dahulu.");
    }

    const mockInvoice = {
      id: "test-" + Date.now(),
      invoice_ref: "TEST" + Math.random().toString(36).slice(2, 8).toUpperCase(),
      external_id: "SANDBOX-EXT-001",
      description: "Tes Ping Webhook Factqris",
      customer_name: "Developer Sandbox",
      amount_base: 50000,
      amount_final: 50284,
      status: "PAID",
      paid_at: new Date().toISOString(),
      paid_via: "QRIS Sandbox Test",
    };

    const startTime = Date.now();
    try {
      await deliverInvoiceWebhook(merchant.id, mockInvoice);
      const latencyMs = Date.now() - startTime;
      return { ok: true, latencyMs, webhookUrl: key.webhook_url };
    } catch (error) {
      const latencyMs = Date.now() - startTime;
      return {
        ok: false,
        latencyMs,
        webhookUrl: key.webhook_url,
        error: error instanceof Error ? error.message : "Gagal memanggil webhook.",
      };
    }
  });
