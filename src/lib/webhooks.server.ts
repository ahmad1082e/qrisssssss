import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { signPayload } from "@/lib/keys.server";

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
    .limit(1)
    .maybeSingle();

  if (!key?.webhook_url) return;

  const body = JSON.stringify({
    event: invoice.status === "PAID" ? "invoice.paid" : "invoice.updated",
    invoice_ref: invoice.invoice_ref,
    external_id: invoice.external_id,
    amount: invoice.amount_final,
    amount_base: invoice.amount_base,
    status: invoice.status,
    paid_at: invoice.paid_at,
    paid_via: invoice.paid_via,
    description: invoice.description,
    customer_name: invoice.customer_name,
    timestamp: new Date().toISOString(),
  });

  const signature = signPayload(key.webhook_secret, body);

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    let status: number | null = null;
    let responseBody = "";
    try {
      const response = await fetch(key.webhook_url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-factqris-signature": signature,
          "x-factqris-event": invoice.status === "PAID" ? "invoice.paid" : "invoice.updated",
          "x-casaku-signature": signature,
          "x-casaku-event": invoice.status === "PAID" ? "invoice.paid" : "invoice.updated",
        },
        body,
      });
      status = response.status;
      responseBody = (await response.text()).slice(0, 500);
    } catch (error) {
      responseBody = error instanceof Error ? error.message : "network error";
    }

    const succeeded = status !== null && status >= 200 && status < 300;

    await supabaseAdmin.from("webhook_deliveries").insert({
      merchant_id: merchantId,
      invoice_id: invoice.id,
      target_url: key.webhook_url,
      attempt,
      response_status: status,
      response_body: responseBody,
      succeeded,
    });

    if (succeeded) return;
    await new Promise((resolve) => setTimeout(resolve, attempt * 700));
  }
}
