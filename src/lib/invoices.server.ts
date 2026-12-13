import { randomBytes } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { buildDynamicQris } from "@/lib/qris";
import { formatIDR } from "@/lib/format";
import { deliverInvoiceWebhook, type WebhookInvoice } from "@/lib/webhooks.server";
import {
  sandboxTaggedFields,
  stripSandboxMarkers,
  type KeyEnvironment,
} from "@/lib/api-key-scope";
import { isMissingColumnError } from "@/lib/merchant.server";

export type MerchantRow = {
  id: string;
  store_name: string;
  qris_static: string | null;
  unique_code_enabled: boolean;
  qr_ttl_minutes: number;
};

export type InvoiceRow = WebhookInvoice & {
  merchant_id: string;
  unique_code: number;
  qr_payload: string;
  expires_at: string;
  created_at: string;
  environment?: string | null;
};

const INVOICE_SELECT =
  "id, merchant_id, invoice_ref, external_id, description, customer_name, amount_base, unique_code, amount_final, qr_payload, status, paid_at, paid_via, expires_at, created_at";

function makeRef(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = randomBytes(5).toString("hex").toUpperCase();
  return `INV${stamp}${rand}`;
}

export async function getMerchantById(merchantId: string): Promise<MerchantRow | null> {
  const { data } = await supabaseAdmin
    .from("merchants")
    .select("id, store_name, qris_static, unique_code_enabled, qr_ttl_minutes")
    .eq("id", merchantId)
    .maybeSingle();
  return data ?? null;
}

export async function createInvoice(
  merchant: MerchantRow,
  input: {
    amountBase: number;
    description?: string | null;
    customerName?: string | null;
    externalId?: string | null;
    /** Ditentukan server dari key/jalur pembuatan, bukan teks pengguna. */
    environment?: KeyEnvironment;
  },
): Promise<InvoiceRow> {
  if (!merchant.qris_static) {
    throw new Error("QRIS statis belum diatur. Simpan payload QRIS di dashboard terlebih dahulu.");
  }
  if (!Number.isInteger(input.amountBase) || input.amountBase < 100) {
    throw new Error("Nominal minimal Rp 100 dan harus bilangan bulat.");
  }

  const environment: KeyEnvironment = input.environment ?? "live";
  // Marker sandbox tidak pernah berasal dari input pengguna: live
  // dibersihkan, sandbox ditandai server di sini.
  const tagged =
    environment === "sandbox"
      ? sandboxTaggedFields({
          description: input.description,
          externalId: input.externalId,
          fallbackSuffix: String(Date.now()),
        })
      : null;
  const cleanLive =
    environment === "live"
      ? stripSandboxMarkers({ description: input.description, externalId: input.externalId })
      : null;
  const finalDescription = tagged ? tagged.description : (cleanLive?.description ?? null);
  const finalExternalId = tagged ? tagged.externalId : (cleanLive?.externalId ?? null);

  await supabaseAdmin
    .from("invoices")
    .update({ status: "EXPIRED" })
    .eq("merchant_id", merchant.id)
    .eq("status", "PENDING")
    .lt("expires_at", new Date().toISOString());

  const MAX_RETRIES = 5;
  for (let retry = 0; retry < MAX_RETRIES; retry += 1) {
    // Hanya nominal yang bisa bertabrakan (base..base+999), berhalaman
    // aman di bawah batas PostgREST; error tidak diabaikan supaya
    // nominal final tidak dobel saat database gangguan.
    const { data: pending, error: pendingError } = await supabaseAdmin
      .from("invoices")
      .select("amount_final")
      .eq("merchant_id", merchant.id)
      .eq("status", "PENDING")
      .gte("amount_final", input.amountBase)
      .lte("amount_final", input.amountBase + 999)
      .limit(1000);
    if (pendingError) {
      console.error("[createInvoice] gagal membaca invoice pending:", pendingError.message);
      throw new Error("Gagal membuat invoice. Coba lagi sebentar.");
    }

    const taken = new Set((pending ?? []).map((row) => row.amount_final));
    let uniqueCode = 0;

    if (merchant.unique_code_enabled) {
      let found = false;
      for (let attempt = 0; attempt < 999; attempt += 1) {
        const candidate = 1 + Math.floor(Math.random() * 999);
        if (!taken.has(input.amountBase + candidate)) {
          uniqueCode = candidate;
          found = true;
          break;
        }
      }
      if (!found) {
        throw new Error("Semua opsi biaya admin untuk nominal ini sedang terpakai. Coba lagi nanti.");
      }
    } else if (taken.has(input.amountBase)) {
      throw new Error(
        "Sudah ada invoice aktif dengan nominal yang sama. Aktifkan biaya admin agar tidak tertukar.",
      );
    }

    const amountFinal = input.amountBase + uniqueCode;
    const ttl = Math.min(Math.max(merchant.qr_ttl_minutes, 3), 720);
    const expiresAt = new Date(Date.now() + ttl * 60_000).toISOString();

    const insertRow = async (row: Record<string, unknown>) =>
      (supabaseAdmin.from("invoices") as unknown as {
        insert: (r: Record<string, unknown>) => {
          select: (c: string) => {
            single: () => PromiseLike<{
              data: InvoiceRow | null;
              error: { code?: string; message: string } | null;
            }>;
          };
        };
      })
        .insert(row)
        .select(INVOICE_SELECT)
        .single();
    const baseRow = {
      merchant_id: merchant.id,
      invoice_ref: makeRef(),
      external_id: finalExternalId,
      description: finalDescription,
      customer_name: input.customerName ?? null,
      amount_base: input.amountBase,
      unique_code: uniqueCode,
      amount_final: amountFinal,
      qr_payload: buildDynamicQris(merchant.qris_static, amountFinal),
      expires_at: expiresAt,
    };
    let { data, error } = await insertRow({ ...baseRow, environment });
    if (error && isMissingColumnError(error)) {
      ({ data, error } = await insertRow(baseRow));
    }

    if (!error && data) {
      return { ...(data as InvoiceRow), environment };
    }

    // Retry on Postgres unique_violation (23505) caused by concurrent invoice creation
    const isUniqueViolation = error?.code === "23505";
    if (isUniqueViolation && retry < MAX_RETRIES - 1) {
      continue;
    }
    console.error("[createInvoice] insert gagal:", error?.message);
    throw new Error("Gagal membuat invoice. Coba lagi sebentar.");
  }

  throw new Error("Gagal membuat invoice setelah beberapa percobaan. Silakan coba lagi.");
}

export async function getInvoiceByRef(ref: string): Promise<InvoiceRow | null> {
  const { data, error } = await supabaseAdmin
    .from("invoices")
    .select(INVOICE_SELECT)
    .eq("invoice_ref", ref)
    .maybeSingle();

  if (error) {
    // Gangguan database bukan "invoice tidak ditemukan".
    console.error("[getInvoiceByRef] query gagal:", error.message);
    throw new Error("Gagal memuat invoice. Coba lagi sebentar.");
  }
  if (!data) return null;

  if (data.paid_via === "CANCELLED") {
    return { ...data, status: "CANCELLED" } as InvoiceRow;
  }

  if (data.status === "PENDING") {
    // Cek apakah ada mutasi notifikasi yang sudah cocok dari Android forwarder
    const { data: matchedEvent } = await supabaseAdmin
      .from("notification_events")
      .select("id, source, match_result")
      .eq("matched_invoice_id", data.id)
      .in("match_result", ["MATCHED", "VERIFIED"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (matchedEvent) {
      // Pastikan invoice belum kedaluwarsa sebelum auto-settle
      const isStillValid = new Date(data.expires_at).getTime() >= Date.now();
      if (isStillValid) {
        const channel = matchedEvent.source || "QRIS Forwarder (Otomatis)";
        const paid = await markInvoicePaid(data.id, channel, false, data.merchant_id);
        if (paid) {
          await supabaseAdmin
            .from("notification_events")
            .update({ match_result: "VERIFIED" })
            .eq("id", matchedEvent.id);
          return paid;
        }
      }
    }
  }

  if (data.status === "PENDING" && new Date(data.expires_at).getTime() < Date.now()) {
    const { data: expired } = await supabaseAdmin
      .from("invoices")
      .update({ status: "EXPIRED" })
      .eq("id", data.id)
      .eq("status", "PENDING")
      .select(INVOICE_SELECT)
      .maybeSingle();
    return (expired ?? { ...data, status: "EXPIRED" }) as InvoiceRow;
  }

  return data as InvoiceRow;
}

/** Idempotent: only the first successful transition sends notifications and writes audit log. */
export async function markInvoicePaid(
  invoiceId: string,
  paidVia: string,
  allowExpired: boolean = false,
  merchantId?: string,
): Promise<InvoiceRow | null> {
  const allowedStatuses = allowExpired ? ["PENDING", "EXPIRED"] : ["PENDING"];
  let query = supabaseAdmin
    .from("invoices")
    .update({ status: "PAID", paid_at: new Date().toISOString(), paid_via: paidVia })
    .eq("id", invoiceId)
    .in("status", allowedStatuses);

  if (merchantId) {
    query = query.eq("merchant_id", merchantId);
  }

  const { data, error } = await query.select(INVOICE_SELECT).maybeSingle();

  if (error) {
    console.error("[INVOICE_SETTLEMENT] Error updating invoice status to PAID:", error.message);
    throw new Error("Gagal mencatat pelunasan invoice.");
  }
  if (!data) return null;

  const invoice = data as InvoiceRow;

  // Catat ke audit log rekonsiliasi secara permanen
  try {
    const { error: auditError } = await supabaseAdmin.from("notification_events").insert({
      merchant_id: invoice.merchant_id,
      source: "AUDIT_PAYMENT_SETTLED",
      raw_text: JSON.stringify({
        action: "MARK_INVOICE_PAID",
        invoiceRef: invoice.invoice_ref,
        amount: invoice.amount_final,
        paidVia: invoice.paid_via,
        paidAt: invoice.paid_at,
        actor: paidVia,
        timestamp: new Date().toISOString(),
      }),
      parsed_amount: invoice.amount_final,
      matched_invoice_id: invoice.id,
      match_result: "VERIFIED",
    });
    if (auditError) {
      console.error("[INVOICE_SETTLEMENT] Gagal mencatat audit log pelunasan invoice:", auditError.message);
    }
  } catch (auditErr) {
    console.error("[INVOICE_SETTLEMENT] Gagal mencatat audit log pelunasan invoice:", auditErr);
  }

  // Dispatch webhook in background asynchronously so response is instant (<100ms)
  void deliverInvoiceWebhook(invoice.merchant_id, invoice).catch((err) => {
    console.error("Webhook delivery background error:", err);
  });

  // Dispatch Telegram notification
  void (async () => {
    try {
      const { sendTelegramNotification, formatPaymentVerifiedMessage } =
        await import("@/lib/telegram.server");
      const merchant = await getMerchantById(invoice.merchant_id);
      const msg = formatPaymentVerifiedMessage(merchant?.store_name || "Toko", {
        invoiceRef: invoice.invoice_ref,
        amountFinal: invoice.amount_final,
        paidVia: invoice.paid_via,
        paidAt: invoice.paid_at,
        customerName: invoice.customer_name,
      });
      await sendTelegramNotification(invoice.merchant_id, "notify_payment_verified", msg, {
        dedupeKey: `paid_${invoice.id}`,
        matchedInvoiceId: invoice.id,
      });
    } catch {
      // Ignore background notification error
    }
  })();

  return invoice;
}

export async function cancelInvoice(
  refOrId: string,
  merchantId?: string,
): Promise<InvoiceRow | null> {
  const isRef = refOrId.startsWith("INV") || !refOrId.includes("-");
  let query = supabaseAdmin
    .from("invoices")
    .update({
      status: "EXPIRED",
      paid_via: "CANCELLED",
      expires_at: new Date().toISOString(),
    })
    .eq("status", "PENDING");

  if (isRef) {
    query = query.eq("invoice_ref", refOrId);
  } else {
    query = query.eq("id", refOrId);
  }

  if (merchantId) {
    query = query.eq("merchant_id", merchantId);
  }

  const { data, error } = await query.select(INVOICE_SELECT).maybeSingle();

  if (error) {
    console.error("[cancelInvoice] update gagal:", error.message);
    throw new Error("Gagal membatalkan invoice. Coba lagi sebentar.");
  }
  if (!data) return null;

  const invoice = { ...data, status: "CANCELLED" } as InvoiceRow;
  try {
    await deliverInvoiceWebhook(invoice.merchant_id, invoice);
  } catch {
    // Ignore webhook delivery error on cancellation
  }

  void (async () => {
    try {
      const { sendTelegramNotification, formatInvoiceExpiredMessage } =
        await import("@/lib/telegram.server");
      const merchant = await getMerchantById(invoice.merchant_id);
      const msg = formatInvoiceExpiredMessage(merchant?.store_name || "Toko", {
        invoiceRef: invoice.invoice_ref,
        amountFinal: invoice.amount_final,
      });
      await sendTelegramNotification(invoice.merchant_id, "notify_invoice_expired", msg, {
        dedupeKey: `expired_${invoice.id}`,
        matchedInvoiceId: invoice.id,
      });
    } catch {
      // Ignore background notification error
    }
  })();

  return invoice;
}

export async function notifyPendingInvoice(
  merchant: MerchantRow,
  invoice: InvoiceRow,
): Promise<void> {
  void (async () => {
    try {
      const { sendTelegramNotification, formatInvoiceCreatedMessage } =
        await import("@/lib/telegram.server");
      const msg = formatInvoiceCreatedMessage(merchant.store_name, {
        invoiceRef: invoice.invoice_ref,
        amountFinal: invoice.amount_final,
        amountBase: invoice.amount_base,
        uniqueCode: invoice.unique_code,
        customerName: invoice.customer_name,
        description: invoice.description,
        expiresAt: invoice.expires_at,
        payUrl: `/pay/${invoice.invoice_ref}`,
      });
      await sendTelegramNotification(merchant.id, "notify_invoice_created", msg, {
        dedupeKey: `created_${invoice.id}`,
        matchedInvoiceId: invoice.id,
      });
    } catch {
      // Ignore background notification error
    }
  })();
}

/** Baris minimal untuk cek environment sebelum status/batal via API key. */
export async function getInvoiceEnvironmentRow(
  ref: string,
  merchantId: string,
): Promise<{ id: string; environment?: string | null; description: string | null; external_id: string | null } | null> {
  const run = async (cols: string) =>
    (supabaseAdmin.from("invoices") as unknown as {
      select: (c: string) => {
        eq: (col: string, val: string) => {
          eq: (col: string, val: string) => {
            maybeSingle: () => PromiseLike<{
              data: { id: string; environment?: string | null; description: string | null; external_id: string | null } | null;
              error: { code?: string; message: string } | null;
            }>;
          };
        };
      };
    })
      .select(cols)
      .eq("invoice_ref", ref)
      .eq("merchant_id", merchantId)
      .maybeSingle();
  let { data, error } = await run("id, environment, description, external_id");
  if (error && isMissingColumnError(error)) {
    ({ data, error } = await run("id, description, external_id"));
  }
  if (error) {
    console.error("[getInvoiceEnvironmentRow] query gagal:", error.message);
    throw new Error("Gagal memuat invoice. Coba lagi sebentar.");
  }
  return data;
}
