import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { signPayload } from "@/lib/keys.server";
import { validateWebhookUrl } from "@/lib/security.server";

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

export async function deliverInvoiceWebhook(
  merchantId: string,
  invoice: WebhookInvoice,
): Promise<void> {
  const { data: key } = await supabaseAdmin
    .from("api_keys")
    .select("webhook_url, webhook_secret")
    .eq("merchant_id", merchantId)
    .eq("is_active", true)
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
  if (!urlCheck.safe) {
    await supabaseAdmin.from("webhook_deliveries").insert({
      merchant_id: merchantId,
      invoice_id: safeInvoiceId,
      target_url: key.webhook_url,
      attempt: 1,
      response_status: null,
      response_body: `Diblokir pemeriksaan keamanan: ${urlCheck.reason || "URL tidak diizinkan"}`,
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

  const secret = key.webhook_secret || "";
  const signature = secret ? signPayload(secret, body) : "";

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    let status: number | null = null;
    let responseBody = "";
    try {
      const response = await fetch(key.webhook_url, {
        method: "POST",
        redirect: "error",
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
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      status = response.status;
      responseBody = (await response.text()).slice(0, 500);
    } catch (error) {
      responseBody = error instanceof Error ? error.message : "network error";
    }

    const succeeded = status !== null && status >= 200 && status < 300;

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

  // All 3 attempts failed: alert merchant via Telegram
  void (async () => {
    try {
      const { sendTelegramNotification, formatWebhookFailedMessage } =
        await import("@/lib/telegram.server");
      const msg = formatWebhookFailedMessage("Toko", {
        invoiceRef: invoice.invoice_ref,
        targetUrl: key.webhook_url,
        attempt: 3,
        error: "Gagal terkirim setelah 3 kali percobaan (HTTP status tidak 2xx)",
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
