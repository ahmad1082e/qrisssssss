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

/** Kata kunci notifikasi promosi / pemasaran yang wajib diabaikan */
const PROMO_PATTERNS = [
  /cashback/i,
  /diskon\b/i,
  /promo\b/i,
  /voucher/i,
  /koin\b/i,
  /kupon/i,
  /klaim\b/i,
  /skin\b/i,
  /drama\b/i,
  /game\b/i,
  /jajan\b/i,
  /hangus\b/i,
  /hadiah\b/i,
  /komisi\b/i,
  /penawaran\b/i,
  /ekstra voucher/i,
  /terpilih bisa daftar/i,
  // Hapus /pesan masuk dari/ — beberapa notifikasi transfer masuk DANA / BCA mengandung frasa ini
  /panggilan dari/i,
  /segera bayar/i,
  /keranjangmu/i,
];

/** Pola transaksi keluar / debit (pengeluaran toko atau bayar tagihan lain) */
const OUTGOING_PATTERNS = [
  /berhasil transfer ke/i,
  /pembayaran ke\b/i,
  /kamu telah membayar/i,
  /anda telah (?:membayar|mengirim|transfer|mentransfer)/i,
  /telah (?:mengirim|mentransfer|membayar)/i,
  // "pembelian berhasil" dihapus — notifikasi merchant QRIS dari GoPay/DANA/ShopeePay
  // sering berisi "Pembayaran berhasil Rp X.XXX" dari sisi pembeli yang diteruskan ke merchant,
  // pola ini salah memfilter pembayaran masuk yang sah.
  /transfer keluar/i,
  /pengeluaran/i,
  /debit\b/i,
  /debet\b/i,
  /\bdb\b/i,
  /kirim uang ke/i,
  /telah terkirim ke/i,
];

/** Pola indikasi transfer dana masuk yang sah */
const INCOMING_INTENT_PATTERNS = [
  /masuk/i,
  /diterima/i,
  /berhasil terima/i,
  /menerima/i,
  /pembayaran qris/i,
  /kredit\b/i,
  /\bcr\b/i,
  /transfer masuk/i,
  /top up berhasil/i,
  /m-transfer/i,
  /terima dana/i,
  /dana masuk/i,
  /uang masuk/i,
  /pembayaran masuk/i,
  /telah diterima dari/i,
  /terima pembayaran/i,
  // Pola tambahan untuk notifikasi QRIS merchant dari e-wallet Indonesia
  /berhasil\b/i,                          // GoPay: "Transaksi berhasil Rp X"
  /transaksi berhasil/i,                   // ShopeePay / OVO merchant receipt
  /pembayaran berhasil/i,                  // DANA merchant: "Pembayaran berhasil Rp X dari ..."
  /telah terbayar/i,                       // BCA: "Tagihan telah terbayar"
  /terbayar/i,
  /bayar qris/i,                           // Notifikasi QRIS generic
  /qris berhasil/i,
  /notif pembayaran/i,
  /payment success/i,
  /paid/i,
  /income/i,
  /uang diterima/i,
  /telah masuk/i,
  /trx masuk/i,
  /kamu menerima/i,
  /anda menerima/i,
  /kamu mendapatkan/i,
  /merchant received/i,
  /penerimaan/i,
];

export function isPromotionalNotification(text: string): boolean {
  return PROMO_PATTERNS.some((pattern) => pattern.test(text));
}

export function isOutgoingNotification(text: string): boolean {
  return OUTGOING_PATTERNS.some((pattern) => pattern.test(text));
}

export function hasIncomingPaymentIntent(text: string): boolean {
  return INCOMING_INTENT_PATTERNS.some((pattern) => pattern.test(text));
}

export function detectSource(text: string): string {
  return SOURCE_HINTS.find((hint) => hint.pattern.test(text))?.label ?? "Notifikasi";
}

/**
 * Ekstraksi nominal dana dari teks mutasi notifikasi bank atau e-wallet.
 * Menangani "Rp150.317", "Rp 150.317,00", "IDR 150317" dan angka pecahan.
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
  const source = sourceOverride?.trim() || detectSource(rawText);
  const isDirectGatewaySource =
    sourceOverride?.toUpperCase() === "QRIS" ||
    sourceOverride?.toUpperCase() === "GATEWAY" ||
    sourceOverride?.toUpperCase() === "ORDERKUOTA" ||
    sourceOverride?.toUpperCase() === "OKECONNECT";

  // 1. Cek notifikasi promosi / noise non-pembayaran
  if (!isDirectGatewaySource && isPromotionalNotification(rawText)) {
    await supabaseAdmin.from("notification_events").insert({
      merchant_id: merchantId,
      source,
      raw_text: rawText.slice(0, 2000),
      parsed_amount: null,
      match_result: "PROMO_IGNORED",
    });
    return {
      matched: false,
      invoiceRef: null,
      amount: null,
      reason: "Notifikasi promosi/marketing diabaikan.",
    };
  }

  // 2. Cek notifikasi transaksi keluar (debit)
  if (!isDirectGatewaySource && isOutgoingNotification(rawText)) {
    await supabaseAdmin.from("notification_events").insert({
      merchant_id: merchantId,
      source,
      raw_text: rawText.slice(0, 2000),
      parsed_amount: null,
      match_result: "OUTGOING_IGNORED",
    });
    return {
      matched: false,
      invoiceRef: null,
      amount: null,
      reason: "Transaksi uang keluar terdeteksi, bukan pembayaran masuk.",
    };
  }

  // 3. Ekstraksi nominal uang masuk
  const amount = parseNotificationAmount(rawText);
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

  // 4. Verifikasi maksud pembayaran masuk jika sumber dari teks notifikasi biasa
  if (!isDirectGatewaySource && !hasIncomingPaymentIntent(rawText)) {
    await supabaseAdmin.from("notification_events").insert({
      merchant_id: merchantId,
      source,
      raw_text: rawText.slice(0, 2000),
      parsed_amount: amount,
      match_result: "NON_PAYMENT_IGNORED",
    });
    return {
      matched: false,
      invoiceRef: null,
      amount,
      reason: "Teks tidak mengindikasikan mutasi uang masuk yang sah.",
    };
  }

  // 5. Cek duplikasi: Apakah notifikasi dengan teks & nominal sama baru saja diterima?
  const tenMinutesAgo = new Date(Date.now() - 10 * 60_000).toISOString();
  const { data: existingDuplicate } = await supabaseAdmin
    .from("notification_events")
    .select("id, matched_invoice_id")
    .eq("merchant_id", merchantId)
    .eq("parsed_amount", amount)
    .eq("raw_text", rawText.slice(0, 2000))
    .gte("created_at", tenMinutesAgo)
    .limit(1)
    .maybeSingle();

  if (existingDuplicate) {
    await supabaseAdmin.from("notification_events").insert({
      merchant_id: merchantId,
      source,
      raw_text: rawText.slice(0, 2000),
      parsed_amount: amount,
      matched_invoice_id: existingDuplicate.matched_invoice_id,
      match_result: "DUPLICATE_CANDIDATE",
    });
    return {
      matched: false,
      invoiceRef: null,
      amount,
      reason: "Terdeteksi kandidat duplikasi notifikasi dalam jendela waktu 10 menit.",
    };
  }

  // 6. Cari kandidat invoice PENDING yang masih berlaku (nominal & waktu cocok)
  const nowIso = new Date().toISOString();
  const { data: invoice } = await supabaseAdmin
    .from("invoices")
    .select("id, invoice_ref, amount_final, status, expires_at, description, external_id")
    .eq("merchant_id", merchantId)
    .eq("amount_final", amount)
    .eq("status", "PENDING")
    .gt("expires_at", nowIso)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  // Isolasi Sandbox: Notifikasi mutasi riil perbankan tidak boleh menyelesaikan invoice sandbox
  if (
    invoice &&
    (invoice.description?.includes("[SANDBOX]") || invoice.external_id?.startsWith("SANDBOX"))
  ) {
    await supabaseAdmin.from("notification_events").insert({
      merchant_id: merchantId,
      source,
      raw_text: rawText.slice(0, 2000),
      parsed_amount: amount,
      matched_invoice_id: invoice.id,
      match_result: "SANDBOX_PROTECTED_IGNORED",
    });
    return {
      matched: false,
      invoiceRef: invoice.invoice_ref,
      amount,
      reason:
        "Invoice sandbox dilindungi dari mutasi bank riil. Gunakan simulator sandbox untuk menguji.",
    };
  }

  if (invoice) {
    // Cek apakah invoice ini sudah pernah diverifikasi lunas sebelumnya
    const { data: priorVerified } = await supabaseAdmin
      .from("notification_events")
      .select("id, match_result")
      .eq("matched_invoice_id", invoice.id)
      .eq("match_result", "VERIFIED")
      .limit(1)
      .maybeSingle();

    if (priorVerified) {
      await supabaseAdmin.from("notification_events").insert({
        merchant_id: merchantId,
        source,
        raw_text: rawText.slice(0, 2000),
        parsed_amount: amount,
        matched_invoice_id: invoice.id,
        match_result: "DUPLICATE_CANDIDATE",
      });

      return {
        matched: false,
        invoiceRef: invoice.invoice_ref,
        amount,
        reason: "Kandidat duplikat: invoice sudah terverifikasi lunas sebelumnya.",
      };
    }

    // OTOMATIS: Tandai invoice langsung menjadi PAID secara real-time!
    const channel = source || "QRIS Forwarder (Otomatis)";
    const paidInvoice = await markInvoicePaid(invoice.id, channel, false);

    // Simpan event mutasi dengan status VERIFIED
    const { data: eventRecord } = await supabaseAdmin
      .from("notification_events")
      .insert({
        merchant_id: merchantId,
        source,
        raw_text: rawText.slice(0, 2000),
        parsed_amount: amount,
        matched_invoice_id: invoice.id,
        match_result: paidInvoice ? "VERIFIED" : "MATCHED",
      })
      .select("id")
      .single();

    // Catat log rekonsiliasi audit trail resmi
    if (paidInvoice) {
      const auditDetails = JSON.stringify({
        action: "AUTO_VERIFY_PAYMENT",
        eventId: eventRecord?.id,
        invoiceRef: invoice.invoice_ref,
        amount: invoice.amount_final,
        operatorNote: `Verifikasi otomatis instan mutasi QRIS oleh Android Forwarder (${channel})`,
        actor: "Android Forwarder (Otomatis)",
        timestamp: new Date().toISOString(),
      });

      await supabaseAdmin.from("notification_events").insert({
        merchant_id: merchantId,
        source: "AUDIT_RECONCILIATION",
        raw_text: auditDetails,
        parsed_amount: invoice.amount_final,
        matched_invoice_id: invoice.id,
        match_result: "VERIFIED",
      });
    }

    return {
      matched: true,
      invoiceRef: invoice.invoice_ref,
      amount,
      reason: paidInvoice
        ? "Pembayaran QRIS berhasil diverifikasi dan ditandai LUNAS secara otomatis."
        : "Kandidat pencocokan teridentifikasi.",
    };
  }

  // 7. Jika tidak ada yang cocok tepat: Deteksi Amount Mismatch atau Invoice Expired (NEEDS_REVIEW)
  const oneDayAgo = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { data: recentInvoices } = await supabaseAdmin
    .from("invoices")
    .select("id, invoice_ref, amount_final, status, expires_at")
    .eq("merchant_id", merchantId)
    .gte("created_at", oneDayAgo)
    .order("created_at", { ascending: false })
    .limit(15);

  const candidate = (recentInvoices ?? []).find(
    (cand) => Math.abs(cand.amount_final - amount) <= 1500 || cand.status === "EXPIRED",
  );

  if (candidate) {
    await supabaseAdmin.from("notification_events").insert({
      merchant_id: merchantId,
      source,
      raw_text: rawText.slice(0, 2000),
      parsed_amount: amount,
      matched_invoice_id: candidate.id,
      match_result: "NEEDS_REVIEW",
    });

    return {
      matched: false,
      invoiceRef: candidate.invoice_ref,
      amount,
      reason:
        "Terdeteksi potensi selisih nominal atau tagihan kedaluwarsa. Memerlukan review manual.",
    };
  }

  // 8. UNMATCHED (Tidak ada kandidat)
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
    reason: "Tidak ditemukan invoice yang cocok dengan nominal mutasi ini.",
  };
}
