import { dbError } from "@/lib/db-error";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { formatDateTime, formatIDR } from "@/lib/format";
import { markInvoicePaid } from "@/lib/invoices.server";
import { maskNotificationText } from "@/lib/analytics-shared";

export type ReconciliationStatus =
  "MATCHED" | "NEEDS_REVIEW" | "UNMATCHED" | "DUPLICATE_CANDIDATE" | "VERIFIED";

export type ReconciliationItem = {
  id: string;
  source: string;
  rawText: string;
  parsedAmount: number | null;
  status: ReconciliationStatus;
  createdAt: string;
  matchedInvoiceId: string | null;
  matchedInvoice: {
    id: string;
    invoiceRef: string;
    customerName: string | null;
    amountFinal: number;
    amountBase: number;
    uniqueCode: number;
    status: string;
    paidAt: string | null;
    expiresAt: string;
    createdAt: string;
  } | null;
  amountDifference: number; // parsedAmount - invoice.amountFinal
  reviewNotes?: string | null;
};

export type ReconciliationSummary = {
  totalCount: number;
  matchedCount: number;
  matchedVolume: number;
  needsReviewCount: number;
  needsReviewVolume: number;
  unmatchedCount: number;
  unmatchedVolume: number;
  duplicateCount: number;
  duplicateVolume: number;
  verifiedCount: number;
  verifiedVolume: number;
};

export type ReconciliationAuditLog = {
  id: string;
  action: string;
  invoiceRef: string;
  amount: number;
  source: string;
  operator: string;
  notes: string;
  createdAt: string;
};

/**
 * Normalisasi status dari field match_result yang ada di database
 */
export function normalizeReconciliationStatus(matchResult: string): ReconciliationStatus {
  const upper = matchResult.toUpperCase();
  if (upper === "VERIFIED" || upper === "PAID" || upper === "ALREADY_PAID") {
    return "VERIFIED";
  }
  if (upper === "MATCHED") {
    return "MATCHED";
  }
  if (upper === "DUPLICATE_CANDIDATE" || upper === "DUPLICATE" || upper.includes("DUPLICATE")) {
    return "DUPLICATE_CANDIDATE";
  }
  if (
    upper === "NEEDS_REVIEW" ||
    upper === "EXPIRED_MISMATCH" ||
    upper === "AMOUNT_MISMATCH" ||
    upper.includes("REVIEW")
  ) {
    return "NEEDS_REVIEW";
  }
  return "UNMATCHED";
}

/**
 * Fetch reconciliation summary counts and volumes
 */
export async function getReconciliationSummary(merchantId: string): Promise<ReconciliationSummary> {
  type EventRow = { match_result: string; parsed_amount: number | null; source: string | null };
  const rawEvents: EventRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin
      .from("notification_events")
      .select("match_result, parsed_amount, source")
      .eq("merchant_id", merchantId)
      .order("created_at", { ascending: true })
      .range(from, from + 999);
    if (error) {
      console.error("[reconciliation] ringkasan gagal:", error.message);
      throw new Error("Gagal memuat ringkasan rekonsiliasi. Coba lagi sebentar.");
    }
    rawEvents.push(...((data ?? []) as EventRow[]));
    if (!data || data.length < 1000) break;
  }

  const events = rawEvents.filter((e) => {
    const src = (e.source ?? "").toUpperCase();
    return src !== "TEST" && !src.includes("TELEGRAM");
  });

  const summary: ReconciliationSummary = {
    totalCount: events.length,
    matchedCount: 0,
    matchedVolume: 0,
    needsReviewCount: 0,
    needsReviewVolume: 0,
    unmatchedCount: 0,
    unmatchedVolume: 0,
    duplicateCount: 0,
    duplicateVolume: 0,
    verifiedCount: 0,
    verifiedVolume: 0,
  };

  for (const event of events) {
    const status = normalizeReconciliationStatus(event.match_result);
    const amt = event.parsed_amount ?? 0;

    switch (status) {
      case "MATCHED":
        summary.matchedCount += 1;
        summary.matchedVolume += amt;
        break;
      case "NEEDS_REVIEW":
        summary.needsReviewCount += 1;
        summary.needsReviewVolume += amt;
        break;
      case "DUPLICATE_CANDIDATE":
        summary.duplicateCount += 1;
        summary.duplicateVolume += amt;
        break;
      case "VERIFIED":
        summary.verifiedCount += 1;
        summary.verifiedVolume += amt;
        break;
      case "UNMATCHED":
      default:
        summary.unmatchedCount += 1;
        summary.unmatchedVolume += amt;
        break;
    }
  }

  return summary;
}

/**
 * Fetch list of reconciliation items with matched invoice details
 */
export async function listReconciliationItems(
  merchantId: string,
  options?: {
    status?: string | undefined;
    search?: string | undefined;
    limit?: number | undefined;
    /** Teks notifikasi mentah hanya untuk role transaksi; selain itu tersamar. */
    includeRaw?: boolean | undefined;
  },
): Promise<ReconciliationItem[]> {
  const limit = Math.min(options?.limit ?? 150, 300);

  const { data: events, error } = await supabaseAdmin
    .from("notification_events")
    .select(
      `
      id,
      source,
      raw_text,
      parsed_amount,
      match_result,
      created_at,
      matched_invoice_id,
      invoices:matched_invoice_id (
        id,
        invoice_ref,
        amount_final,
        amount_base,
        unique_code,
        customer_name,
        status,
        paid_at,
        expires_at,
        created_at
      )
    `,
    )
    .eq("merchant_id", merchantId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("Error querying reconciliation events:", error);
    return [];
  }

  const items: ReconciliationItem[] = [];

  for (const row of events ?? []) {
    const src = (row.source ?? "").toUpperCase();
    if (src === "TEST" || src.includes("TELEGRAM")) continue;

    const status = normalizeReconciliationStatus(row.match_result);

    // Apply status filter if specified
    if (options?.status && options.status !== "ALL" && status !== options.status) {
      continue;
    }

    const matchedInvoice = row.invoices
      ? {
          id: row.invoices.id,
          invoiceRef: row.invoices.invoice_ref,
          customerName: row.invoices.customer_name,
          amountFinal: row.invoices.amount_final,
          amountBase: row.invoices.amount_base,
          uniqueCode: row.invoices.unique_code ?? 0,
          status: row.invoices.status,
          paidAt: row.invoices.paid_at,
          expiresAt: row.invoices.expires_at,
          createdAt: row.invoices.created_at,
        }
      : null;

    const parsedAmount = row.parsed_amount;
    const amountDifference =
      parsedAmount !== null && matchedInvoice ? parsedAmount - matchedInvoice.amountFinal : 0;

    // Apply search filter if specified
    if (options?.search?.trim()) {
      const q = options.search.trim().toLowerCase();
      const matchText = (row.raw_text ?? "").toLowerCase().includes(q);
      const matchRef = (matchedInvoice?.invoiceRef ?? "").toLowerCase().includes(q);
      const matchCustomer = (matchedInvoice?.customerName ?? "").toLowerCase().includes(q);
      const matchSource = (row.source ?? "").toLowerCase().includes(q);
      const matchAmt = parsedAmount ? parsedAmount.toString().includes(q) : false;

      if (!matchText && !matchRef && !matchCustomer && !matchSource && !matchAmt) {
        continue;
      }
    }

    items.push({
      id: row.id,
      source: row.source || "Notifikasi",
      rawText: options?.includeRaw ? row.raw_text : maskNotificationText(row.raw_text),
      parsedAmount,
      status,
      createdAt: row.created_at,
      matchedInvoiceId: row.matched_invoice_id,
      matchedInvoice,
      amountDifference,
      reviewNotes: null,
    });
  }

  return items;
}

/**
 * Official Payment Verification
 * Legitimate verification that marks an invoice as PAID, logs audit record,
 * and updates reconciliation status to VERIFIED.
 */
export async function verifyReconciliationPayment(
  merchantId: string,
  eventId: string,
  invoiceId: string,
  operatorNote?: string,
  actor = "Merchant Dashboard",
): Promise<{ ok: boolean; invoiceRef: string; auditLogId: string }> {
  // 1. Verify invoice belongs to merchant
  const { data: invoice, error: invErr } = await supabaseAdmin
    .from("invoices")
    .select("id, merchant_id, invoice_ref, amount_final, status")
    .eq("id", invoiceId)
    .eq("merchant_id", merchantId)
    .maybeSingle();

  if (invErr || !invoice) {
    throw new Error("Invoice tidak ditemukan atau bukan milik merchant.");
  }

  // 2. Verify event belongs to merchant and has NOT already settled any order
  const { data: event, error: evtErr } = await supabaseAdmin
    .from("notification_events")
    .select("id, merchant_id, source, raw_text, parsed_amount, match_result, matched_invoice_id")
    .eq("id", eventId)
    .eq("merchant_id", merchantId)
    .maybeSingle();

  if (evtErr || !event) {
    throw new Error("Mutasi transaksi tidak ditemukan.");
  }

  const eventSourceUpper = (event.source ?? "").toUpperCase();
  const blockedResults = new Set([
    "VERIFIED",
    "PAID",
    "ALREADY_PAID",
    "SECURITY_IGNORED",
    "FAILED_TX_IGNORED",
    "OUTGOING_IGNORED",
    "PROMO_IGNORED",
    "DUPLICATE_CANDIDATE",
    "DISMISSED",
  ]);
  if (
    eventSourceUpper.startsWith("AUDIT_") ||
    eventSourceUpper.includes("TELEGRAM") ||
    blockedResults.has((event.match_result ?? "").toUpperCase())
  ) {
    throw new Error("Mutasi ini sudah diverifikasi sebelumnya atau bukan mutasi pembayaran masuk yang sah.");
  }

  if (event.parsed_amount === null || event.parsed_amount <= 0) {
    throw new Error("Mutasi tidak memiliki nominal dana masuk yang tervalidasi.");
  }

  if (event.matched_invoice_id && event.matched_invoice_id !== invoice.id) {
    const { data: linkedInv } = await supabaseAdmin
      .from("invoices")
      .select("status")
      .eq("id", event.matched_invoice_id)
      .maybeSingle();
    if (linkedInv?.status === "PAID") {
      throw new Error("Satu transaksi mutasi hanya boleh digunakan untuk satu pesanan.");
    }
  }

  // 3. Mark invoice as PAID legitimately
  const channel = event.source || "Rekonsiliasi Sah";
  const paidInvoice = await markInvoicePaid(invoice.id, channel, true, merchantId);
  if (!paidInvoice) {
    throw new Error("Gagal menandai invoice lunas atau invoice sudah selesai sebelumnya.");
  }

  // 4. Atomically claim event as VERIFIED and link invoice
  await supabaseAdmin
    .from("notification_events")
    .update({
      matched_invoice_id: invoice.id,
      match_result: "VERIFIED",
    })
    .eq("id", event.id)
    .eq("merchant_id", merchantId)
    .neq("match_result", "VERIFIED");

  // 5. Insert immutable audit log in notification_events
  const auditDetails = JSON.stringify({
    action: "VERIFY_PAYMENT",
    eventId: event.id,
    invoiceRef: invoice.invoice_ref,
    amount: invoice.amount_final,
    operatorNote: operatorNote?.trim() || "Verifikasi mutasi settlement QRIS sah oleh merchant",
    actor,
    timestamp: new Date().toISOString(),
  });

  const { data: auditLog, error: auditErr } = await supabaseAdmin
    .from("notification_events")
    .insert({
      merchant_id: merchantId,
      source: "AUDIT_RECONCILIATION",
      raw_text: auditDetails,
      parsed_amount: invoice.amount_final,
      matched_invoice_id: invoice.id,
      match_result: "VERIFIED",
    })
    .select("id")
    .single();

  if (auditErr) {
    console.error("Error writing reconciliation audit log:", auditErr);
  }

  return {
    ok: true,
    invoiceRef: invoice.invoice_ref,
    auditLogId: auditLog?.id || event.id,
  };
}

/**
 * Batch Verify all MATCHED candidates in 1-click
 */
export async function batchVerifyMatchedCandidates(
  merchantId: string,
  actor = "Merchant Dashboard (Batch)",
): Promise<{ verifiedCount: number; totalAmount: number }> {
  // Query all MATCHED events with valid pending invoice linked
  const { data: matchedEvents } = await supabaseAdmin
    .from("notification_events")
    .select(
      `
      id,
      source,
      parsed_amount,
      matched_invoice_id,
      invoices:matched_invoice_id (
        id,
        invoice_ref,
        amount_final,
        status
      )
    `,
    )
    .eq("merchant_id", merchantId)
    .eq("match_result", "MATCHED");

  let verifiedCount = 0;
  let totalAmount = 0;

  for (const evt of matchedEvents ?? []) {
    if (!evt.matched_invoice_id || !evt.invoices) continue;
    if (evt.invoices.status === "PAID") {
      // Already paid, just update event status
      await supabaseAdmin
        .from("notification_events")
        .update({ match_result: "VERIFIED" })
        .eq("id", evt.id);
      continue;
    }

    try {
      await verifyReconciliationPayment(
        merchantId,
        evt.id,
        evt.matched_invoice_id,
        "Verifikasi batch kandidat cocok otomatis",
        actor,
      );
      verifiedCount += 1;
      totalAmount += evt.invoices.amount_final;
    } catch (err) {
      console.error(`Error batch verifying event ${evt.id}:`, err);
    }
  }

  return { verifiedCount, totalAmount };
}

/**
 * Manually link an invoice to a reconciliation item
 */
export async function linkInvoiceToEvent(
  merchantId: string,
  eventId: string,
  invoiceId: string,
): Promise<{ ok: boolean }> {
  const { data: invoice } = await supabaseAdmin
    .from("invoices")
    .select("id, amount_final")
    .eq("id", invoiceId)
    .eq("merchant_id", merchantId)
    .maybeSingle();

  if (!invoice) throw new Error("Invoice tidak ditemukan.");

  const { data: event } = await supabaseAdmin
    .from("notification_events")
    .select("id, parsed_amount, source, match_result")
    .eq("id", eventId)
    .eq("merchant_id", merchantId)
    .maybeSingle();

  if (!event) throw new Error("Mutasi transaksi tidak ditemukan.");
  if (
    (event.source ?? "").toUpperCase().startsWith("AUDIT_") ||
    event.match_result === "VERIFIED" ||
    event.match_result === "SECURITY_IGNORED" ||
    event.match_result === "FAILED_TX_IGNORED" ||
    event.match_result === "OUTGOING_IGNORED"
  ) {
    throw new Error("Event ini tidak dapat ditautkan ke invoice.");
  }

  // Check if amount matches exactly
  const isExact = event.parsed_amount === invoice.amount_final;
  const newStatus = isExact ? "MATCHED" : "NEEDS_REVIEW";

  const { error } = await supabaseAdmin
    .from("notification_events")
    .update({
      matched_invoice_id: invoice.id,
      match_result: newStatus,
    })
    .eq("id", eventId);

  if (error) throw dbError(error);
  return { ok: true };
}

/**
 * Dismiss or reject an invalid notification
 */
export async function dismissReconciliationItem(
  merchantId: string,
  eventId: string,
  reason: string,
): Promise<{ ok: boolean }> {
  const { error } = await supabaseAdmin
    .from("notification_events")
    .update({
      match_result: "DISMISSED",
    })
    .eq("id", eventId)
    .eq("merchant_id", merchantId);

  if (error) throw dbError(error);

  // Write audit log entry
  await supabaseAdmin.from("notification_events").insert({
    merchant_id: merchantId,
    source: "AUDIT_RECONCILIATION",
    raw_text: JSON.stringify({
      action: "DISMISS_EVENT",
      eventId,
      reason,
      timestamp: new Date().toISOString(),
    }),
    match_result: "DISMISSED",
  });

  return { ok: true };
}

/**
 * Fetch reconciliation audit trail history
 */
export async function listReconciliationAuditLogs(
  merchantId: string,
): Promise<ReconciliationAuditLog[]> {
  const { data } = await supabaseAdmin
    .from("notification_events")
    .select("id, source, raw_text, parsed_amount, created_at, matched_invoice_id, match_result")
    .eq("merchant_id", merchantId)
    .eq("source", "AUDIT_RECONCILIATION")
    .order("created_at", { ascending: false })
    .limit(100);

  const logs: ReconciliationAuditLog[] = [];

  for (const row of data ?? []) {
    try {
      const parsed = JSON.parse(row.raw_text) as {
        action?: string;
        invoiceRef?: string;
        amount?: number;
        operatorNote?: string;
        actor?: string;
        reason?: string;
      };

      logs.push({
        id: row.id,
        action: parsed.action || "AUDIT",
        invoiceRef: parsed.invoiceRef || "-",
        amount: parsed.amount || row.parsed_amount || 0,
        source: row.source || "Sistem",
        operator: parsed.actor || "Merchant",
        notes: parsed.operatorNote || parsed.reason || "-",
        createdAt: row.created_at,
      });
    } catch {
      logs.push({
        id: row.id,
        action: "AUDIT_EVENT",
        invoiceRef: "-",
        amount: row.parsed_amount || 0,
        source: row.source || "Sistem",
        operator: "Sistem",
        notes: row.raw_text.slice(0, 100),
        createdAt: row.created_at,
      });
    }
  }

  return logs;
}

/**
 * Generate CSV Report string
 */
export async function generateReconciliationCsvReport(merchantId: string): Promise<string> {
  const items = await listReconciliationItems(merchantId, { limit: 500, includeRaw: true });

  const headers = [
    "ID Mutasi",
    "Tanggal (WIB)",
    "Sumber Mutasi",
    "Nominal Mutasi",
    "Status Rekonsiliasi",
    "Ref Invoice",
    "Nominal Tagihan",
    "Selisih",
    "Nama Pelanggan",
    "Teks Notifikasi",
  ];

  const escapeCsv = (val: string | number | null | undefined) => {
    if (val === null || val === undefined) return '""';
    let s = String(val).replace(/"/g, '""');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s}"`;
  };

  const rows = items.map((item) => [
    escapeCsv(item.id),
    escapeCsv(formatDateTime(item.createdAt)),
    escapeCsv(item.source),
    escapeCsv(item.parsedAmount ?? 0),
    escapeCsv(item.status),
    escapeCsv(item.matchedInvoice?.invoiceRef || "-"),
    escapeCsv(item.matchedInvoice?.amountFinal || 0),
    escapeCsv(item.amountDifference),
    escapeCsv(item.matchedInvoice?.customerName || "-"),
    escapeCsv(item.rawText.replace(/\r?\n/g, " ")),
  ]);

  return [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
}
