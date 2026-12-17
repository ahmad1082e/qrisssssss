import { createHash } from "node:crypto";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { signPayload } from "@/lib/keys.server";
import { pinnedHttpsPost, validateWebhookUrl } from "@/lib/security.server";
import { decryptWebhookSecret } from "@/lib/webhook-secret.server";

export type WebhookInvoice = {
  id: string;
  invoice_ref: string;
  external_id: string | null;
  amount_base: number;
  amount_final: number;
  status: string;
  paid_at: string | null;
  paid_via: string | null;
  description: string | null;
  customer_name: string | null;
};

/**
 * Jadwal retry antrean webhook keluar (outbox), dalam menit, untuk percobaan
 * worker ke-1, ke-2, dst. Setelah percobaan worker terakhir gagal, baris
 * ditandai DEAD. Nilai yang sama dipakai scripts/falyzx-webhook-worker.mjs.
 */
export const WEBHOOK_OUTBOX_BACKOFF_MINUTES = [1, 5, 15, 60, 240, 720, 1440];
export const WEBHOOK_OUTBOX_MAX_ATTEMPTS = WEBHOOK_OUTBOX_BACKOFF_MINUTES.length + 1;

function outboxDedupeKey(merchantId: string, invoice: WebhookInvoice, event: string): string {
  // Identitas event, bukan timestamp kirim: event yang sama untuk invoice
  // yang sama tidak boleh masuk antrean dua kali.
  return createHash("sha256")
    .update(
      [
        merchantId,
        invoice.id,
        event,
        invoice.status,
        String(invoice.amount_final),
        invoice.paid_at ?? "",
      ].join("|"),
    )
    .digest("hex");
}

/**
 * Simpan webhook yang gagal ke antrean persisten (public.webhook_outbox)
 * supaya worker cron mengirim ulang dengan backoff. Payload disimpan persis
 * seperti body pertama; secret tidak disimpan (worker membaca api_keys).
 *
 * Aman bila tabel belum ada (migration 20261213000000 belum dijalankan):
 * mengembalikan false dan jalur lama (alert Telegram) tetap berjalan.
 */
async function enqueueWebhookOutbox(input: {
  merchantId: string;
  invoice: WebhookInvoice;
  safeInvoiceId: string | null;
  event: string;
  targetUrl: string;
  body: string;
  timestamp: string;
  lastError: string;
  lastResponseStatus: number | null;
}): Promise<boolean> {
  const dedupeKey = outboxDedupeKey(input.merchantId, input.invoice, input.event);
  const nextAttemptAt = new Date(
    Date.now() + (WEBHOOK_OUTBOX_BACKOFF_MINUTES[0] ?? 1) * 60_000,
  ).toISOString();
  try {
    const { error } = await supabaseAdmin.from("webhook_outbox").insert({
      merchant_id: input.merchantId,
      invoice_id: input.safeInvoiceId,
      dedupe_key: dedupeKey,
      event: input.event,
      target_url: input.targetUrl,
      payload: input.body,
      signature_timestamp: input.timestamp,
      status: "PENDING",
      attempts: 0,
      next_attempt_at: nextAttemptAt,
      last_error: input.lastError.slice(0, 500),
      last_response_status: input.lastResponseStatus,
    });
    if (!error) return true;

    if (error.code === "23505") {
      // Event yang sama sudah pernah masuk antrean.
      const { data: existing } = await supabaseAdmin
        .from("webhook_outbox")
        .select("id, status")
        .eq("dedupe_key", dedupeKey)
        .maybeSingle();
      if (!existing) return false;
      if (existing.status === "PENDING" || existing.status === "PROCESSING" || existing.status === "FAILED") {
        // Sudah antre dan akan dikirim worker; jangan dobel.
        return true;
      }
      // DELIVERED/DEAD tapi event ini gagal lagi sekarang: antrekan ulang.
      const { error: resetError } = await supabaseAdmin
        .from("webhook_outbox")
        .update({
          target_url: input.targetUrl,
          payload: input.body,
          signature_timestamp: input.timestamp,
          status: "PENDING",
          attempts: 0,
          next_attempt_at: nextAttemptAt,
          last_error: input.lastError.slice(0, 500),
          last_response_status: input.lastResponseStatus,
          locked_at: null,
          delivered_at: null,
        })
        .eq("id", existing.id);
      return !resetError;
    }

    console.warn(
      "[webhook-outbox] Gagal menyimpan antrean (migration webhook_outbox mungkin belum dijalankan):",
      error.message,
    );
    return false;
  } catch (error) {
    console.warn(
      "[webhook-outbox] Gagal menyimpan antrean:",
      error instanceof Error ? error.message : "unknown error",
    );
    return false;
  }
}

export async function deliverInvoiceWebhook(
  merchantId: string,
  invoice: WebhookInvoice,
): Promise<void> {
  const { data: key } = await supabaseAdmin
    .from("api_keys")
    .select("webhook_url, webhook_secret")
    .eq("merchant_id", merchantId)
    .eq("is_active", true)
    .like("key_prefix", "csk_live%")
    .not("label", "ilike", "Android:%")
    .not("webhook_url", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!key?.webhook_url) return;

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    invoice.id,
  );
  const safeInvoiceId = isUuid ? invoice.id : null;

  const urlCheck = await validateWebhookUrl(key.webhook_url);
  if (!urlCheck.safe || !urlCheck.addresses || urlCheck.addresses.length === 0) {
    await supabaseAdmin.from("webhook_deliveries").insert({
      merchant_id: merchantId,
      invoice_id: safeInvoiceId,
      target_url: key.webhook_url,
      attempt: 1,
      response_status: null,
      response_body: `Diblokir pemeriksaan keamanan: ${urlCheck.reason || "URL atau alamat IP tidak diizinkan"}`,
      succeeded: false,
    });
    return;
  }

  const timestamp = new Date().toISOString();
  const event = invoice.status === "PAID" ? "invoice.paid" : "invoice.updated";

  const body = JSON.stringify({
    event,
    invoice_ref: invoice.invoice_ref,
    external_id: invoice.external_id,
    amount: invoice.amount_final,
    amount_base: invoice.amount_base,
    status: invoice.status,
    paid_at: invoice.paid_at,
    paid_via: invoice.paid_via,
    description: invoice.description,
    customer_name: invoice.customer_name,
    timestamp,
  });

  const secret = decryptWebhookSecret(key.webhook_secret);
  if (secret === null) {
    // Terenkripsi tapi kunci server hilang/berubah: jangan tanda tangani
    // dengan ciphertext, penerima pasti menolak dan penyebabnya kabur.
    await supabaseAdmin.from("webhook_deliveries").insert({
      merchant_id: merchantId,
      invoice_id: safeInvoiceId,
      target_url: key.webhook_url,
      attempt: 1,
      response_status: null,
      response_body:
        "Webhook tidak dikirim: secret webhook terenkripsi tidak bisa dibuka. Periksa kunci enkripsi server (WEBHOOK_SECRET_ENCRYPTION_KEY/SESSION_SECRET) atau putar secret webhook di dashboard.",
      succeeded: false,
    });
    return;
  }
  if (!secret) {
    await supabaseAdmin.from("webhook_deliveries").insert({
      merchant_id: merchantId,
      invoice_id: safeInvoiceId,
      target_url: key.webhook_url,
      attempt: 1,
      response_status: null,
      response_body: "Webhook tidak dikirim: secret webhook kosong. Putar secret webhook di dashboard.",
      succeeded: false,
    });
    return;
  }
  const signature = signPayload(secret, body);
  // Signature v2 mengikat timestamp (anti-replay); header lama tetap
  // dikirim untuk kompatibilitas penerima yang sudah jalan.
  const signatureV2 = signPayload(secret, `${timestamp}.${body}`);

  let lastStatus: number | null = null;
  let lastError = "Gagal terkirim setelah 3 kali percobaan (HTTP status tidak 2xx)";

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    let status: number | null = null;
    let responseBody = "";
    try {
      const result = await pinnedHttpsPost(key.webhook_url, urlCheck.addresses, {
        // pinnedHttpsPost menolak redirect (perilaku lama redirect: "error")
        headers: {
          "content-type": "application/json",
          "user-agent": "QRIS-Gateway-Webhook/2.0",
          "x-signature": `sha256=${signature}`,
          "x-signature-timestamp": timestamp,
          "x-event": event,
          "x-falyzx-signature": signature,
          "x-falyzx-event": event,
          "x-factqris-signature": signature,
          "x-factqris-event": event,
          "x-casaku-signature": signature,
          "x-casaku-event": event,
          "x-falyzx-signature-v2": `sha256=${signatureV2}`,
        },
        body,
        timeoutMs: 10000,
      });
      status = result.status;
      responseBody = result.bodyText.slice(0, 500);
    } catch (error) {
      responseBody = error instanceof Error ? error.message : "network error";
    }

    const succeeded = status !== null && status >= 200 && status < 300;
    lastStatus = status;
    lastError = succeeded
      ? ""
      : status !== null
        ? `HTTP ${status}: ${responseBody}`.slice(0, 500)
        : responseBody.slice(0, 500);

    await supabaseAdmin.from("webhook_deliveries").insert({
      merchant_id: merchantId,
      invoice_id: safeInvoiceId,
      target_url: key.webhook_url,
      attempt,
      response_status: status,
      response_body: responseBody,
      succeeded,
    });

    if (succeeded) return;
    if (attempt < 3) {
      await new Promise((resolve) => setTimeout(resolve, attempt * 700));
    }
  }

  // All 3 immediate attempts failed: persist to the outbox for worker retry
  // with backoff instead of losing the webhook. If the outbox table does not
  // exist yet this returns false and only the Telegram alert below remains.
  const queued = await enqueueWebhookOutbox({
    merchantId,
    invoice,
    safeInvoiceId,
    event,
    targetUrl: key.webhook_url,
    body,
    timestamp,
    lastError,
    lastResponseStatus: lastStatus,
  });

  // Alert merchant via Telegram
  void (async () => {
    try {
      const { sendTelegramNotification, formatWebhookFailedMessage } =
        await import("@/lib/telegram.server");
      const msg = formatWebhookFailedMessage("Toko", {
        invoiceRef: invoice.invoice_ref,
        targetUrl: key.webhook_url,
        attempt: 3,
        error: queued
          ? "Gagal terkirim setelah 3 kali percobaan. Webhook masuk antrean dan akan dikirim ulang otomatis dengan jeda bertahap."
          : "Gagal terkirim setelah 3 kali percobaan (HTTP status tidak 2xx)",
      });
      await sendTelegramNotification(merchantId, "notify_webhook_failed", msg, {
        dedupeKey: `webhook_fail_${invoice.id}`,
        ...(safeInvoiceId ? { matchedInvoiceId: safeInvoiceId } : {}),
      });
    } catch {
      // Ignore background error
    }
  })();
}
