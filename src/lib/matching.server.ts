import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { markInvoicePaid } from "@/lib/invoices.server";
import { isSandboxInvoice } from "@/lib/api-key-scope";
import { isMissingColumnError } from "@/lib/merchant.server";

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
  /panggilan dari/i,
  /segera bayar/i,
  /keranjangmu/i,
];

/** Pola transaksi gagal, batal, tertunda, atau refund yang TIDAK BOLEH melunaskan tagihan */
const FAILED_OR_PENDING_PATTERNS = [
  /transaksi\s+gagal/i,
  /pembayaran\s+gagal/i,
  /gagal\s+(?:bayar|transfer|memproses|menerima|dikirim)/i,
  /\bgagal\b/i,
  /\bfailed\b/i,
  /dibatalkan/i,
  /\bcancelled\b/i,
  /\bditolak\b/i,
  /\brejected\b/i,
  /kadaluarsa/i,
  /kedaluwarsa/i,
  /\bexpired\b/i,
  /saldo\s+(?:tidak\s+cukup|kurang|habis)/i,
  /menunggu\s+pembayaran/i,
  /belum\s+(?:dibayar|terbayar)/i,
  /pending\s+payment/i,
  /\brefund\b/i,
  /pengembalian\s+dana/i,
];

/** Pola OTP, PIN, atau peringatan keamanan yang wajib ditolak tanpa dicocokkan */
const OTP_OR_SECURITY_PATTERNS = [
  /\bkode\s+otp\b/i,
  /\botp\b/i,
  /kode\s+verifikasi/i,
  /verification\s+code/i,
  /one[- ]time\s+password/i,
  /kode\s+keamanan/i,
  /jangan\s+(?:berikan|bagikan)\s+kode/i,
  /\bmpin\b/i,
  /pin\s+anda/i,
  /\bcvv\b/i,
  /\bcvc\b/i,
  /login\s+dari\s+perangkat/i,
  /percobaan\s+masuk/i,
  /device\s+baru\s+terdeteksi/i,
];

/** Pola transaksi keluar / debit (pengeluaran toko atau bayar tagihan lain) */
const OUTGOING_PATTERNS = [
  /berhasil transfer ke/i,
  /pembayaran ke\b/i,
  /kamu telah membayar/i,
  /anda telah (?:membayar|mengirim|transfer|mentransfer)/i,
  /telah (?:mengirim|mentransfer|membayar)/i,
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
  /berhasil\b/i,
  /transaksi berhasil/i,
  /pembayaran berhasil/i,
  /telah terbayar/i,
  /terbayar/i,
  /bayar qris/i,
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

export function isFailedOrPendingNotification(text: string): boolean {
  return FAILED_OR_PENDING_PATTERNS.some((pattern) => pattern.test(text));
}

export function isOtpOrSecurityNotification(text: string): boolean {
  return OTP_OR_SECURITY_PATTERNS.some((pattern) => pattern.test(text));
}

export function isOutgoingNotification(text: string): boolean {
  return OUTGOING_PATTERNS.some((pattern) => pattern.test(text));
}

export function hasIncomingPaymentIntent(text: string): boolean {
  if (isFailedOrPendingNotification(text) || isOtpOrSecurityNotification(text)) {
    return false;
  }
  return INCOMING_INTENT_PATTERNS.some((pattern) => pattern.test(text));
}

export function detectSource(text: string): string {
  return SOURCE_HINTS.find((hint) => hint.pattern.test(text))?.label ?? "Notifikasi";
}

export function extractTransactionReference(rawText: string, explicitRef?: string | null): string | null {
  const cleanExplicit = explicitRef?.trim();
  if (cleanExplicit && cleanExplicit.length >= 4) {
    return cleanExplicit.slice(0, 80);
  }
  const invMatch = rawText.match(/\b(INV[A-Z0-9-]{4,32})\b/i);
  if (invMatch?.[1]) return invMatch[1].toUpperCase();

  const refMatch = rawText.match(/(?:ref|reff|rrn|id\s*transaksi|order\s*id)\s*[:#-]?\s*([A-Z0-9_-]{5,32})/i);
  if (refMatch?.[1]) return refMatch[1];

  return null;
}

/**
 * Ekstraksi nominal dana dari teks mutasi notifikasi bank atau e-wallet.
 * Memprioritaskan nominal di dekat kata kerja dana masuk sebelum fallback "Rp/IDR" umum
 * agar tidak tertukar dengan info sisa saldo di kalimat awal.
 */
export function parseNotificationAmount(rawText: string): number | null {
  const text = rawText.replace(/\u00a0/g, " ");
  const contextualCandidates: number[] = [];
  const generalCandidates: number[] = [];

  const contextualPatterns = [
    /(?:sebesar|sejumlah|masuk|nominal|terima|diterima|menerima|berhasil(?:\s+\w+){0,2}|dibayar)\s*(?:rp|idr)?\s*\.?\s*([0-9][0-9.,]*)/gi,
  ];
  for (const pattern of contextualPatterns) {
    for (const match of text.matchAll(pattern)) {
      const parsed = normalizeAmount(match[1]);
      if (parsed !== null) contextualCandidates.push(parsed);
    }
  }
  if (contextualCandidates.length > 0 && contextualCandidates[0]) {
    return contextualCandidates[0];
  }

  for (const match of text.matchAll(/(?:rp|idr)\s*\.?\s*([0-9][0-9.,]*)/gi)) {
    const parsed = normalizeAmount(match[1]);
    if (parsed !== null) generalCandidates.push(parsed);
  }

  if (generalCandidates.length === 0) {
    for (const match of text.matchAll(/\b([0-9]{1,3}(?:[.,][0-9]{3})+)\b/g)) {
      const parsed = normalizeAmount(match[1]);
      if (parsed !== null) generalCandidates.push(parsed);
    }
  }

  return generalCandidates[0] ?? null;
}

export function normalizeAmount(raw: string | undefined): number | null {
  if (!raw) return null;
  let value = raw.trim();
  // Tangani format desimal dengan 2 digit nol di ujung ",00" atau ".00"
  value = value.replace(/[.,](?:0{2})$/, "");
  // Hapus semua pemisah ribuan titik dan koma
  value = value.replace(/[.,]/g, "");
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

export type IngestOptions = {
  correlationId?: string | undefined;
  deviceId?: string | undefined;
  idempotencyKey?: string | undefined;
  declaredAmount?: number | undefined;
  reference?: string | undefined;
};

type CachedIdempotencyEntry = {
  expiresAt: number;
  result: IngestResult;
};

const idempotencyCache = new Map<string, CachedIdempotencyEntry>();
const IDEMPOTENCY_TTL_MS = 15 * 60_000;

function getIdempotencyCached(key: string): IngestResult | null {
  const entry = idempotencyCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    idempotencyCache.delete(key);
    return null;
  }
  return entry.result;
}

function storeIdempotencyResult(key: string, result: IngestResult) {
  if (!result.saved) return;
  if (idempotencyCache.size >= 1000) {
    const firstKey = idempotencyCache.keys().next().value;
    if (firstKey) idempotencyCache.delete(firstKey);
  }
  idempotencyCache.set(key, {
    expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
    result,
  });
}

export type IngestResult = {
  ok: boolean;
  saved: boolean;
  status: "MATCHED" | "NEEDS_VERIFICATION" | "UNMATCHED" | "EVENT_RECEIVED" | "DELIVERY_FAILED";
  matched: boolean;
  invoiceRef: string | null;
  amount: number | null;
  eventId: string | null;
  correlationId: string;
  reason: string;
};

/** Helper aman untuk insert notification_events dengan error handling */
async function recordNotificationEvent(
  merchantId: string,
  source: string,
  rawText: string,
  parsedAmount: number | null,
  matchResult: string,
  matchedInvoiceId: string | null = null,
): Promise<{ id: string | null; error: string | null }> {
  try {
    const { data, error } = await supabaseAdmin
      .from("notification_events")
      .insert({
        merchant_id: merchantId,
        source,
        raw_text: rawText.slice(0, 2000),
        parsed_amount: parsedAmount,
        matched_invoice_id: matchedInvoiceId,
        match_result: matchResult,
      })
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("[MATCHING_ENGINE] Gagal menyimpan notification_event ke database:", error);
      return { id: null, error: error.message };
    }
    return { id: data?.id ?? null, error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Database connection exception";
    console.error("[MATCHING_ENGINE] Exception saat menyimpan event:", err);
    return { id: null, error: msg };
  }
}

export async function ingestNotification(
  merchantId: string,
  rawText: string,
  sourceOverride?: string | null,
  options?: IngestOptions,
): Promise<IngestResult> {
  const correlationId =
    options?.correlationId ||
    `corr_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

  const source = sourceOverride?.trim() || detectSource(rawText);
  const isDirectGatewaySource =
    sourceOverride?.toUpperCase() === "QRIS" ||
    sourceOverride?.toUpperCase() === "GATEWAY" ||
    sourceOverride?.toUpperCase() === "ORDERKUOTA" ||
    sourceOverride?.toUpperCase() === "OKECONNECT";

  console.log(
    `[INGEST][${correlationId}] Menerima notifikasi dari sumber '${source}'. Device ID: ${options?.deviceId || "N/A"}`,
  );

  // 0. Idempotency replay guard: jika request yang sama sudah berhasil diproses, kembalikan hasil tersimpan tanpa double-process
  const cleanIdemp = options?.idempotencyKey?.trim();
  const idempCacheKey = cleanIdemp ? `${merchantId}:${cleanIdemp}` : null;
  if (idempCacheKey) {
    const cached = getIdempotencyCached(idempCacheKey);
    if (cached) {
      console.log(`[INGEST][${correlationId}] Replay idempotent ditangani (${cleanIdemp}) -> status: ${cached.status}`);
      return { ...cached, correlationId };
    }
  }

  const finalize = (res: IngestResult): IngestResult => {
    if (idempCacheKey && res.saved) {
      storeIdempotencyResult(idempCacheKey, res);
    }
    return res;
  };

  // 1a. Tolak OTP / PIN / Security Alerts agar tidak pernah dicocokkan dengan transaksi
  if (!isDirectGatewaySource && isOtpOrSecurityNotification(rawText)) {
    const { id: eventId, error } = await recordNotificationEvent(
      merchantId,
      source,
      "[REDACTED_SECURITY_NOTIFICATION]",
      null,
      "SECURITY_IGNORED",
    );
    return finalize({
      ok: error === null,
      saved: error === null,
      status: error ? "DELIVERY_FAILED" : "UNMATCHED",
      matched: false,
      invoiceRef: null,
      amount: null,
      eventId,
      correlationId,
      reason: error ? `Gagal menyimpan mutasi ke server.` : "Notifikasi OTP/keamanan ditolak dan tidak disimpan mentah.",
    });
  }

  // 1b. Tolak transaksi gagal, dibatalkan, tertunda, atau kedaluwarsa sebelum pencocokan
  if (!isDirectGatewaySource && isFailedOrPendingNotification(rawText)) {
    const { id: eventId, error } = await recordNotificationEvent(
      merchantId,
      source,
      rawText,
      null,
      "FAILED_TX_IGNORED",
    );
    console.log(`[INGEST][${correlationId}] Event diabaikan karena berstatus gagal/batal/pending.`);
    return finalize({
      ok: error === null,
      saved: error === null,
      status: error ? "DELIVERY_FAILED" : "UNMATCHED",
      matched: false,
      invoiceRef: null,
      amount: null,
      eventId,
      correlationId,
      reason: error ? `Gagal menyimpan mutasi ke server.` : "Notifikasi transaksi gagal/batal tidak dapat melunaskan invoice.",
    });
  }

  // 1c. Cek notifikasi promosi / noise non-pembayaran
  if (!isDirectGatewaySource && isPromotionalNotification(rawText)) {
    const { id: eventId, error } = await recordNotificationEvent(
      merchantId,
      source,
      rawText,
      null,
      "PROMO_IGNORED",
    );
    console.log(`[INGEST][${correlationId}] Event diabaikan karena mengandung pola promosi/iklan.`);
    return {
      ok: error === null,
      saved: error === null,
      status: error ? "DELIVERY_FAILED" : "UNMATCHED",
      matched: false,
      invoiceRef: null,
      amount: null,
      eventId,
      correlationId,
      reason: error ? `Gagal menyimpan mutasi ke server.` : "Notifikasi promosi/marketing diabaikan.",
    };
  }

  // 2. Cek notifikasi transaksi keluar (debit)
  if (!isDirectGatewaySource && isOutgoingNotification(rawText)) {
    const { id: eventId, error } = await recordNotificationEvent(
      merchantId,
      source,
      rawText,
      null,
      "OUTGOING_IGNORED",
    );
    console.log(`[INGEST][${correlationId}] Event diabaikan karena terdeteksi transaksi uang keluar/debit.`);
    return {
      ok: error === null,
      saved: error === null,
      status: error ? "DELIVERY_FAILED" : "UNMATCHED",
      matched: false,
      invoiceRef: null,
      amount: null,
      eventId,
      correlationId,
      reason: error ? `Gagal menyimpan mutasi ke server.` : "Transaksi uang keluar terdeteksi, bukan pembayaran masuk.",
    };
  }

  // 3. Ekstraksi nominal uang masuk
  const amount = parseNotificationAmount(rawText);
  if (amount === null) {
    const { id: eventId, error } = await recordNotificationEvent(
      merchantId,
      source,
      rawText,
      null,
      "NO_AMOUNT",
    );
    console.warn(`[INGEST][${correlationId}] Nominal tidak terbaca dari teks notifikasi.`);
    return {
      ok: error === null,
      saved: error === null,
      status: error ? "DELIVERY_FAILED" : "UNMATCHED",
      matched: false,
      invoiceRef: null,
      amount: null,
      eventId,
      correlationId,
      reason: error ? `Gagal menyimpan mutasi ke server.` : "Nominal mutasi tidak terbaca dari notifikasi.",
    };
  }

  console.log(`[INGEST][${correlationId}] Nominal berhasil diekstraksi: Rp ${amount.toLocaleString("id-ID")}`);

  // 3b. Validasi silang nominal terstruktur bila klien menyertakan amount eksplisit
  if (options?.declaredAmount && options.declaredAmount > 0 && options.declaredAmount !== amount) {
    const { id: eventId, error } = await recordNotificationEvent(
      merchantId,
      source,
      rawText,
      amount,
      "NEEDS_REVIEW",
    );
    console.warn(
      `[INGEST][${correlationId}] Ketidakcocokan nominal klien (${options.declaredAmount}) vs parser (${amount}).`,
    );
    return finalize({
      ok: error === null,
      saved: error === null,
      status: error ? "DELIVERY_FAILED" : "NEEDS_VERIFICATION",
      matched: false,
      invoiceRef: null,
      amount,
      eventId,
      correlationId,
      reason: error
        ? `Gagal menyimpan ke database: ${error}`
        : "Nominal terstruktur tidak cocok dengan teks notifikasi. Membutuhkan verifikasi manual.",
    });
  }

  const trxRef = extractTransactionReference(rawText, options?.reference);

  // 4. Verifikasi maksud pembayaran masuk jika sumber dari teks notifikasi biasa
  if (!isDirectGatewaySource && !hasIncomingPaymentIntent(rawText)) {
    const { id: eventId, error } = await recordNotificationEvent(
      merchantId,
      source,
      rawText,
      amount,
      "NON_PAYMENT_IGNORED",
    );
    console.log(`[INGEST][${correlationId}] Teks notifikasi tidak mengindikasikan maksud mutasi dana masuk.`);
    return {
      ok: error === null,
      saved: error === null,
      status: error ? "DELIVERY_FAILED" : "UNMATCHED",
      matched: false,
      invoiceRef: null,
      amount,
      eventId,
      correlationId,
      reason: error ? `Gagal menyimpan mutasi ke server.` : "Teks tidak mengindikasikan mutasi uang masuk yang sah.",
    };
  }

  // 5. Cek duplikasi (Idempotency): Apakah notifikasi dengan teks & nominal sama baru saja diterima?
  const tenMinutesAgo = new Date(Date.now() - 10 * 60_000).toISOString();
  const { data: existingDuplicate, error: dupCheckErr } = await supabaseAdmin
    .from("notification_events")
    .select("id, matched_invoice_id")
    .eq("merchant_id", merchantId)
    .eq("parsed_amount", amount)
    .eq("raw_text", rawText.slice(0, 2000))
    .gte("created_at", tenMinutesAgo)
    .limit(1)
    .maybeSingle();

  if (dupCheckErr) {
    console.error(`[INGEST][${correlationId}] Database error saat cek duplikasi:`, dupCheckErr);
  }

  // Cegah replay attack memakai referensi bank / RRN yang sudah pernah melunaskan pesanan (24 jam terakhir)
  let priorRefUsed: { id: string; matched_invoice_id: string | null } | null = null;
  if (!existingDuplicate && trxRef && trxRef.length >= 6) {
    const oneDayAgoRef = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { data: refRows } = await supabaseAdmin
      .from("notification_events")
      .select("id, matched_invoice_id, source")
      .eq("merchant_id", merchantId)
      .eq("parsed_amount", amount)
      .eq("match_result", "VERIFIED")
      .ilike("raw_text", `%${trxRef.replace(/[%_]/g, "")}%`)
      .gte("created_at", oneDayAgoRef)
      .limit(5);

    const nonAuditRef = (refRows ?? []).find(
      (r) => !(r.source ?? "").toUpperCase().startsWith("AUDIT_"),
    );
    if (nonAuditRef) {
      priorRefUsed = nonAuditRef;
    }
  }

  if (existingDuplicate || priorRefUsed) {
    const dupSource = existingDuplicate || priorRefUsed!;
    const { id: eventId, error } = await recordNotificationEvent(
      merchantId,
      source,
      rawText,
      amount,
      "DUPLICATE_CANDIDATE",
      dupSource.matched_invoice_id,
    );
    console.log(`[INGEST][${correlationId}] Duplikasi/replay notifikasi terdeteksi (sebelumnya ID: ${dupSource.id}).`);
    return finalize({
      ok: error === null,
      saved: error === null,
      status: error ? "DELIVERY_FAILED" : "UNMATCHED",
      matched: false,
      invoiceRef: null,
      amount,
      eventId,
      correlationId,
      reason: error ? "Gagal menyimpan mutasi di server." : "Terdeteksi duplikasi/replay mutasi yang sudah diproses sebelumnya.",
    });
  }

  // 6. Cari kandidat invoice PENDING yang masih berlaku (nominal & merchant_id cocok)
  const nowIso = new Date().toISOString();
  type CandidateRow = {
    id: string;
    invoice_ref: string;
    amount_final: number;
    status: string;
    expires_at: string;
    description: string | null;
    external_id: string | null;
    created_at: string;
    environment?: string | null;
  };
  const fetchCandidates = async (cols: string) =>
    (supabaseAdmin.from("invoices") as unknown as {
      select: (c: string) => {
        eq: (col: string, val: string) => {
          eq: (col: string, val: number) => {
            eq: (col: string, val: string) => {
              gt: (col: string, val: string) => PromiseLike<{
                data: CandidateRow[] | null;
                error: { code?: string; message: string } | null;
              }>;
            };
          };
        };
      };
    })
      .select(cols)
      .eq("merchant_id", merchantId)
      .eq("amount_final", amount)
      .eq("status", "PENDING")
      .gt("expires_at", nowIso);
  let { data: matchingInvoices, error: invQueryError } = await fetchCandidates(
    "id, invoice_ref, amount_final, status, expires_at, description, external_id, created_at, environment",
  );
  if (invQueryError && isMissingColumnError(invQueryError)) {
    ({ data: matchingInvoices, error: invQueryError } = await fetchCandidates(
      "id, invoice_ref, amount_final, status, expires_at, description, external_id, created_at",
    ));
  }

  if (invQueryError) {
    console.error(`[INGEST][${correlationId}] Database error saat query invoices:`, invQueryError);
    return {
      ok: false,
      saved: false,
      status: "DELIVERY_FAILED",
      matched: false,
      invoiceRef: null,
      amount,
      eventId: null,
      correlationId,
      reason: "Terjadi gangguan sementara pada server saat memverifikasi tagihan.",
    };
  }

  // Kandidat sandbox tidak ikut pencocokan live dan tidak membuat
  // invoice live ambigu; environment dari kolom server bila ada.
  const allCandidates = matchingInvoices ?? [];
  const sandboxCandidates = allCandidates.filter((inv) => isSandboxInvoice(inv));
  let resolvedMatching = allCandidates.filter((inv) => !isSandboxInvoice(inv));
  if (resolvedMatching.length === 0 && sandboxCandidates.length > 0) {
    const invoice = sandboxCandidates[0]!;
    const { id: eventId, error } = await recordNotificationEvent(
      merchantId,
      source,
      rawText,
      amount,
      "SANDBOX_PROTECTED_IGNORED",
      invoice.id,
    );
    return {
      ok: error === null,
      saved: error === null,
      status: error ? "DELIVERY_FAILED" : "NEEDS_VERIFICATION",
      matched: false,
      invoiceRef: invoice.invoice_ref,
      amount,
      eventId,
      correlationId,
      reason: error
        ? "Gagal menyimpan mutasi ke server."
        : "Invoice sandbox dilindungi dari mutasi bank riil. Gunakan simulator sandbox untuk menguji.",
    };
  }

  // ── AMBIGUITY CHECK + DISAMBIGUATION VIA REFERENSI ──
  if (resolvedMatching.length > 1 && trxRef) {
    const refUpper = trxRef.toUpperCase();
    const byRef = resolvedMatching.filter(
      (inv) =>
        inv.invoice_ref?.toUpperCase() === refUpper ||
        inv.external_id?.toUpperCase() === refUpper,
    );
    if (byRef.length === 1) {
      resolvedMatching = byRef;
      console.log(`[INGEST][${correlationId}] Disambiguasi referensi cocok: ${byRef[0]?.invoice_ref}`);
    }
  }

  // Jika tetap terdapat LEBIH DARI SATU invoice aktif dengan nominal yang sama:
  // Jangan otomatis memilih yang paling lama! Tandai NEEDS_REVIEW dan JANGAN ubah menjadi PAID.
  if (resolvedMatching.length > 1) {
    console.warn(
      `[INGEST][${correlationId}] AMBIGUITY: Ditemukan ${resolvedMatching.length} invoice aktif dengan nominal sama Rp ${amount}. Ditandai NEEDS_REVIEW.`,
    );
    const { id: eventId, error } = await recordNotificationEvent(
      merchantId,
      source,
      rawText,
      amount,
      "NEEDS_REVIEW",
    );
    return finalize({
      ok: error === null,
      saved: error === null,
      status: error ? "DELIVERY_FAILED" : "NEEDS_VERIFICATION",
      matched: false,
      invoiceRef: null,
      amount,
      eventId,
      correlationId,
      reason: error
        ? `Gagal menyimpan ke database: ${error}`
        : `Terdeteksi ${resolvedMatching.length} invoice aktif dengan nominal yang sama (Rp ${amount.toLocaleString("id-ID")}). Pencocokan ambigu memerlukan verifikasi manual di dashboard.`,
    });
  }

  // ── EXACT SINGLE MATCH FOUND ──
  if (resolvedMatching.length === 1 && resolvedMatching[0]) {
    const invoice = resolvedMatching[0];

    // Cek apakah invoice ini sudah pernah diverifikasi lunas sebelumnya (mencegah double-credit)
    const { data: priorVerified, error: pvErr } = await supabaseAdmin
      .from("notification_events")
      .select("id, match_result")
      .eq("matched_invoice_id", invoice.id)
      .eq("match_result", "VERIFIED")
      .limit(1)
      .maybeSingle();

    if (pvErr) {
      console.error(`[INGEST][${correlationId}] Error cek verifikasi sebelumnya:`, pvErr);
    }

    if (priorVerified) {
      const { id: eventId, error } = await recordNotificationEvent(
        merchantId,
        source,
        rawText,
        amount,
        "DUPLICATE_CANDIDATE",
        invoice.id,
      );
      console.log(`[INGEST][${correlationId}] Invoice ${invoice.invoice_ref} sudah terverifikasi lunas sebelumnya.`);
      return finalize({
        ok: error === null,
        saved: error === null,
        status: error ? "DELIVERY_FAILED" : "UNMATCHED",
        matched: false,
        invoiceRef: invoice.invoice_ref,
        amount,
        eventId,
        correlationId,
        reason: error ? `Gagal menyimpan mutasi ke server.` : "Kandidat duplikat: invoice sudah terverifikasi lunas sebelumnya.",
      });
    }

    // Eksekusi Pelunasan Otomatis Secara Atomik (Atomic Settlement)
    const channel = source || "QRIS Forwarder (Otomatis)";
    const paidInvoice = await markInvoicePaid(invoice.id, channel, false, merchantId);

    const matchStatus = paidInvoice ? "VERIFIED" : "NEEDS_REVIEW";
    const { id: eventId, error: saveErr } = await recordNotificationEvent(
      merchantId,
      source,
      rawText,
      amount,
      matchStatus,
      invoice.id,
    );

    if (saveErr) {
      return {
        ok: false,
        saved: false,
        status: "DELIVERY_FAILED",
        matched: false,
        invoiceRef: invoice.invoice_ref,
        amount,
        eventId: null,
        correlationId,
        reason: `Gagal menyimpan log verifikasi mutasi di server.`,
      };
    }

    if (paidInvoice) {
      console.log(`[INGEST][${correlationId}] SUKSES: Invoice ${invoice.invoice_ref} berhasil terverifikasi LUNAS.`);
    } else {
      console.warn(`[INGEST][${correlationId}] Gagal mengubah invoice ${invoice.invoice_ref} menjadi PAID (kemungkinan race condition status).`);
    }

    return finalize({
      ok: true,
      saved: true,
      status: paidInvoice ? "MATCHED" : "NEEDS_VERIFICATION",
      matched: Boolean(paidInvoice),
      invoiceRef: invoice.invoice_ref,
      amount: invoice.amount_final,
      eventId,
      correlationId,
      reason: paidInvoice
        ? "Pembayaran QRIS berhasil dicocokkan dan terverifikasi lunas secara otomatis."
        : "Kandidat invoice ditemukan tetapi gagal diubah menjadi lunas otomatis.",
    });
  }

  // 7. Jika tidak ada yang cocok tepat: Deteksi Amount Mismatch atau Invoice Expired (NEEDS_REVIEW)
  const oneDayAgo = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { data: recentInvoices, error: recInvErr } = await supabaseAdmin
    .from("invoices")
    .select("id, invoice_ref, external_id, amount_final, status, expires_at")
    .eq("merchant_id", merchantId)
    .gte("created_at", oneDayAgo)
    .order("created_at", { ascending: false })
    .limit(15);

  if (recInvErr) {
    console.error(`[INGEST][${correlationId}] Database error query recent invoices:`, recInvErr);
  }

  const candidate = (recentInvoices ?? []).find(
    (cand) =>
      (trxRef &&
        (cand.invoice_ref?.toUpperCase() === trxRef.toUpperCase() ||
          cand.external_id?.toUpperCase() === trxRef.toUpperCase())) ||
      (cand.status === "PENDING" && Math.abs(cand.amount_final - amount) <= 1500) ||
      (cand.status === "EXPIRED" && cand.amount_final === amount),
  );

  if (candidate) {
    const { id: eventId, error } = await recordNotificationEvent(
      merchantId,
      source,
      rawText,
      amount,
      "NEEDS_REVIEW",
      candidate.id,
    );
    console.log(
      `[INGEST][${correlationId}] Potensi selisih nominal atau invoice expired untuk ${candidate.invoice_ref}. Ditandai NEEDS_REVIEW.`,
    );
    return finalize({
      ok: error === null,
      saved: error === null,
      status: error ? "DELIVERY_FAILED" : "NEEDS_VERIFICATION",
      matched: false,
      invoiceRef: candidate.invoice_ref,
      amount,
      eventId,
      correlationId,
      reason: error ? `Gagal menyimpan mutasi ke server.` : "Terdeteksi potensi selisih nominal atau tagihan kedaluwarsa. Memerlukan review manual di dashboard.",
    });
  }

  // 8. UNMATCHED (Tidak ada kandidat sama sekali)
  const { id: eventId, error } = await recordNotificationEvent(
    merchantId,
    source,
    rawText,
    amount,
    "UNMATCHED",
  );
  console.log(`[INGEST][${correlationId}] Mutasi Rp ${amount.toLocaleString("id-ID")} disimpan dengan status UNMATCHED (tidak ada invoice cocok).`);

  return finalize({
    ok: error === null,
    saved: error === null,
    status: error ? "DELIVERY_FAILED" : "UNMATCHED",
    matched: false,
    invoiceRef: null,
    amount,
    eventId,
    correlationId,
    reason: error ? `Gagal menyimpan mutasi ke server.` : "Tidak ditemukan invoice yang cocok dengan nominal mutasi ini.",
  });
}
