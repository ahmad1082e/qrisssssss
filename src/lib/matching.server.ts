import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { markInvoicePaid } from "@/lib/invoices.server";

const SOURCE_HINTS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /gopay|gojek/i, label: "GoPay" },
  { pattern: /dana/i, label: "DANA" },
  { pattern: /ovo/i, label: "OVO" },
  { pattern: /shopee/i, label: "ShopeePay" },
  { pattern: /linkaja/i, label: "LinkAja" },
  { pattern: /bca|myBCA/i, label: "BCA" },
  { pattern: /livin|mandiri/i, label: "Mandiri" },
  { pattern: /brimo|\bbri\b/i, label: "BRI" },
  { pattern: /\bbni\b/i, label: "BNI" },
  { pattern: /seabank|blu|jago|permata|bsi|byond/i, label: "Bank" },
  { pattern: /qris|orderkuota|okeconnect/i, label: "QRIS" },
];

export function detectSource(text: string): string {
  return SOURCE_HINTS.find((hint) => hint.pattern.test(text))?.label ?? "Notifikasi";
}

/**
 * Pull the incoming amount out of a bank / e-wallet notification.
 * Handles "Rp150.317", "Rp 150.317,00", "IDR 150317" and bare "150.317".
 */
export function parseNotificationAmount(rawText: string): number | null {
  const text = rawText.replace(/\u00a0/g, " ");
  const candidates: number[] = [];

  const patterns = [
    /(?:rp|idr)\s*\.?\s*([0-9][0-9.,]*)/gi,
    /(?:sebesar|sejumlah|masuk|nominal)\s*(?:rp|idr)?\s*\.?\s*([0-9][0-9.,]*)/gi,
  ];

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const parsed = normalizeAmount(match[1]);
      if (parsed !== null) candidates.push(parsed);
    }
  }

  if (candidates.length === 0) {
    for (const match of text.matchAll(/\b([0-9]{1,3}(?:[.,][0-9]{3})+)\b/g)) {
      const parsed = normalizeAmount(match[1]);
      if (parsed !== null) candidates.push(parsed);
    }
  }

  if (candidates.length === 0) return null;
  return candidates[0] ?? null;
}

function normalizeAmount(raw: string | undefined): number | null {
  if (!raw) return null;
  let value = raw.trim().replace(/[.,](?:0{2})$/, "");
  value = value.replace(/[.,]/g, "");
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

export type IngestResult = {
  matched: boolean;
  invoiceRef: string | null;
  amount: number | null;
  reason: string;
};

export async function ingestNotification(
  merchantId: string,
  rawText: string,
  sourceOverride?: string | null,
): Promise<IngestResult> {
  const amount = parseNotificationAmount(rawText);
  const source = sourceOverride?.trim() || detectSource(rawText);

  if (amount === null) {
    await supabaseAdmin.from("notification_events").insert({
      merchant_id: merchantId,
      source,
      raw_text: rawText.slice(0, 2000),
      parsed_amount: null,
      match_result: "NO_AMOUNT",
    });
    return { matched: false, invoiceRef: null, amount: null, reason: "Nominal tidak terbaca." };
  }

  const { data: invoice } = await supabaseAdmin
    .from("invoices")
    .select("id, invoice_ref, status")
    .eq("merchant_id", merchantId)
    .eq("amount_final", amount)
    .eq("status", "PENDING")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!invoice) {
    await supabaseAdmin.from("notification_events").insert({
      merchant_id: merchantId,
      source,
      raw_text: rawText.slice(0, 2000),
      parsed_amount: amount,
      match_result: "UNMATCHED",
    });
    return {
      matched: false,
      invoiceRef: null,
      amount,
      reason: "Tidak ada invoice aktif dengan nominal itu.",
    };
  }

  const paid = await markInvoicePaid(invoice.id, source);

  await supabaseAdmin.from("notification_events").insert({
    merchant_id: merchantId,
    source,
    raw_text: rawText.slice(0, 2000),
    parsed_amount: amount,
    matched_invoice_id: invoice.id,
    match_result: paid ? "MATCHED" : "ALREADY_PAID",
  });

  return {
    matched: Boolean(paid),
    invoiceRef: invoice.invoice_ref,
    amount,
    reason: paid ? "Invoice ditandai lunas." : "Invoice sudah lunas sebelumnya.",
  };
}
