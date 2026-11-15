import { randomInt } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { formatDateTime, formatIDR } from "@/lib/format";

export type TelegramPreferences = {
  notify_invoice_created: boolean;
  notify_payment_verified: boolean;
  notify_invoice_expired: boolean;
  notify_webhook_failed: boolean;
  notify_device_offline: boolean;
  notify_api_error: boolean;
  notify_daily_summary: boolean;
};

export type TelegramPreferencesInput = {
  notify_invoice_created?: boolean | undefined;
  notify_payment_verified?: boolean | undefined;
  notify_invoice_expired?: boolean | undefined;
  notify_webhook_failed?: boolean | undefined;
  notify_device_offline?: boolean | undefined;
  notify_api_error?: boolean | undefined;
  notify_daily_summary?: boolean | undefined;
};

export const DEFAULT_PREFERENCES: TelegramPreferences = {
  notify_invoice_created: true,
  notify_payment_verified: true,
  notify_invoice_expired: true,
  notify_webhook_failed: true,
  notify_device_offline: true,
  notify_api_error: true,
  notify_daily_summary: true,
};

// In-memory stores for preferences and custom bot tokens
const preferencesStore = new Map<string, TelegramPreferences>();
const customTokenStore = new Map<string, string>();
const verificationCodeStore = new Map<
  string,
  { code: string; chatId: string; expiresAt: number; attempts: number; customToken?: string }
>();
const dedupeStore = new Map<string, number>();

// Clean up stale dedupe keys periodically
if (typeof setInterval !== "undefined") {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, ts] of dedupeStore.entries()) {
      if (now - ts > 1_800_000) dedupeStore.delete(key);
    }
    for (const [merchantId, item] of verificationCodeStore.entries()) {
      if (now > item.expiresAt) verificationCodeStore.delete(merchantId);
    }
  }, 60_000);
  if (timer && typeof timer.unref === "function") timer.unref();
}

export function getBotToken(merchantId?: string): string {
  if (merchantId && customTokenStore.has(merchantId)) {
    return customTokenStore.get(merchantId)!;
  }
  return (
    process.env["TELEGRAM_BOT_TOKEN"] ||
    "9181678895:AAEIWcc-pROfAVGHxgJ_hg7BUOiQtVmC83g"
  );
}

export function setCustomBotToken(merchantId: string, token: string): void {
  if (token.trim()) {
    customTokenStore.set(merchantId, token.trim());
  } else {
    customTokenStore.delete(merchantId);
  }
}

export function getPreferences(merchantId: string): TelegramPreferences {
  return preferencesStore.get(merchantId) || { ...DEFAULT_PREFERENCES };
}

export function savePreferences(
  merchantId: string,
  prefs: TelegramPreferencesInput,
): TelegramPreferences {
  const current = getPreferences(merchantId);
  const updated: TelegramPreferences = {
    notify_invoice_created: prefs.notify_invoice_created ?? current.notify_invoice_created,
    notify_payment_verified: prefs.notify_payment_verified ?? current.notify_payment_verified,
    notify_invoice_expired: prefs.notify_invoice_expired ?? current.notify_invoice_expired,
    notify_webhook_failed: prefs.notify_webhook_failed ?? current.notify_webhook_failed,
    notify_device_offline: prefs.notify_device_offline ?? current.notify_device_offline,
    notify_api_error: prefs.notify_api_error ?? current.notify_api_error,
    notify_daily_summary: prefs.notify_daily_summary ?? current.notify_daily_summary,
  };
  preferencesStore.set(merchantId, updated);
  return updated;
}

/**
 * HTML notification templates (Strictly fintech standard, zero emojis)
 */
export function formatInvoiceCreatedMessage(
  storeName: string,
  invoice: {
    invoiceRef: string;
    amountFinal: number;
    amountBase: number;
    uniqueCode: number;
    customerName?: string | null;
    description?: string | null;
    expiresAt: string;
    payUrl: string;
  },
): string {
  return [
    `<b>FACTQRIS GATEWAY — TAGIHAN BARU TERBIT</b>`,
    `Toko: <b>${escapeHtml(storeName)}</b>`,
    `Invoice ID: <code>${escapeHtml(invoice.invoiceRef)}</code>`,
    `Nominal Tagihan: <b>${formatIDR(invoice.amountFinal)}</b>`,
    invoice.uniqueCode > 0 ? `Kode Unik: Rp ${invoice.uniqueCode}` : null,
    invoice.customerName ? `Pelanggan: ${escapeHtml(invoice.customerName)}` : null,
    invoice.description ? `Keterangan: ${escapeHtml(invoice.description)}` : null,
    `Batas Pembayaran: ${formatDateTime(invoice.expiresAt)}`,
    `Status: <i>Menunggu Pembayaran</i>`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function formatPaymentVerifiedMessage(
  storeName: string,
  invoice: {
    invoiceRef: string;
    amountFinal: number;
    paidVia?: string | null;
    paidAt?: string | null;
    customerName?: string | null;
  },
): string {
  return [
    `<b>FACTQRIS GATEWAY — PEMBAYARAN LUNAS TERVERIFIKASI</b>`,
    `Toko: <b>${escapeHtml(storeName)}</b>`,
    `Invoice ID: <code>${escapeHtml(invoice.invoiceRef)}</code>`,
    `Total Dana Masuk: <b>${formatIDR(invoice.amountFinal)}</b>`,
    `Kanal Pembayaran: <b>${escapeHtml(invoice.paidVia || "QRIS Dinamis")}</b>`,
    `Waktu Lunas: ${formatDateTime(invoice.paidAt || new Date().toISOString())}`,
    invoice.customerName ? `Pelanggan: ${escapeHtml(invoice.customerName)}` : null,
    `Status: <b>LUNAS (MUTASI DIVERIFIKASI)</b>`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function formatInvoiceExpiredMessage(
  storeName: string,
  invoice: { invoiceRef: string; amountFinal: number },
): string {
  return [
    `<b>FACTQRIS GATEWAY — TAGIHAN KEDALUWARSA</b>`,
    `Toko: <b>${escapeHtml(storeName)}</b>`,
    `Invoice ID: <code>${escapeHtml(invoice.invoiceRef)}</code>`,
    `Nominal: ${formatIDR(invoice.amountFinal)}`,
    `Keterangan: Waktu pembayaran telah habis dan invoice otomatis dibatalkan.`,
    `Status: <b>KEDALUWARSA</b>`,
  ].join("\n");
}

export function formatWebhookFailedMessage(
  storeName: string,
  details: { invoiceRef: string; targetUrl: string; attempt: number; error: string },
): string {
  return [
    `<b>FACTQRIS GATEWAY — PERINGATAN KEGAGALAN WEBHOOK</b>`,
    `Toko: <b>${escapeHtml(storeName)}</b>`,
    `Invoice Ref: <code>${escapeHtml(details.invoiceRef)}</code>`,
    `Target URL: <code>${escapeHtml(details.targetUrl)}</code>`,
    `Percobaan: Ke-${details.attempt} dari 3`,
    `Respon Error: <code>${escapeHtml(details.error.slice(0, 150))}</code>`,
    `Tindakan: Silakan periksa log server target dan endpoint webhook Anda.`,
  ].join("\n");
}

export function formatDeviceOfflineMessage(
  storeName: string,
  details: { deviceName: string; lastSeenMinutes: number },
): string {
  return [
    `<b>FACTQRIS GATEWAY — FORWARDER ANDROID OFFLINE</b>`,
    `Toko: <b>${escapeHtml(storeName)}</b>`,
    `Perangkat: <b>${escapeHtml(details.deviceName)}</b>`,
    `Status: Tidak ada sinyal detak jantung selama ${details.lastSeenMinutes} menit.`,
    `Peringatan: Verifikasi mutasi QRIS otomatis terhambat jika perangkat forwarder mati atau tidak terhubung ke internet.`,
  ].join("\n");
}

export function formatApiErrorMessage(
  storeName: string,
  details: { endpoint: string; errorMessage: string },
): string {
  return [
    `<b>FACTQRIS GATEWAY — PERINGATAN ERROR API</b>`,
    `Toko: <b>${escapeHtml(storeName)}</b>`,
    `Endpoint: <code>${escapeHtml(details.endpoint)}</code>`,
    `Pesan Kesalahan: <code>${escapeHtml(details.errorMessage.slice(0, 200))}</code>`,
    `Waktu: ${formatDateTime(new Date().toISOString())}`,
  ].join("\n");
}

export function formatDailySummaryMessage(
  storeName: string,
  summary: {
    date: string;
    totalRevenue: number;
    paidCount: number;
    pendingCount: number;
    successRate: number;
  },
): string {
  return [
    `<b>FACTQRIS GATEWAY — REKAPITULASI TRANSAKSI HARIAN</b>`,
    `Toko: <b>${escapeHtml(storeName)}</b>`,
    `Periode: <b>${escapeHtml(summary.date)}</b>`,
    `Omset Terverifikasi: <b>${formatIDR(summary.totalRevenue)}</b>`,
    `Total Transaksi Lunas: <b>${summary.paidCount}</b>`,
    `Tagihan Menunggu: ${summary.pendingCount}`,
    `Tingkat Keberhasilan: <b>${summary.successRate}%</b>`,
  ].join("\n");
}

export function formatVerificationCodeMessage(storeName: string, code: string): string {
  return [
    `<b>FACTQRIS GATEWAY — VERIFIKASI CHAT TELEGRAM</b>`,
    `Toko: <b>${escapeHtml(storeName)}</b>`,
    `Kode Verifikasi Anda: <code>${code}</code>`,
    `Masa Berlaku: 10 menit`,
    `Masukkan kode ini pada Dashboard Factqris untuk memverifikasi kepemilikan chat dan mengaktifkan notifikasi transaksi.`,
  ].join("\n");
}

export function formatTestNotificationMessage(storeName: string): string {
  return [
    `<b>FACTQRIS GATEWAY — UJI COBA NOTIFIKASI BERHASIL</b>`,
    `Toko: <b>${escapeHtml(storeName)}</b>`,
    `Waktu Pengiriman: ${formatDateTime(new Date().toISOString())}`,
    `Status Saluran: <b>Terhubung dan Siap Menerima Notifikasi</b>`,
    `Sistem bot siap mengirimkan pembaruan invoice, verifikasi pembayaran lunas, dan rekapitulasi harian secara instan.`,
  ].join("\n");
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Dispatch Telegram notification with queue, deduplication, and retry mechanism
 */
export async function sendTelegramNotification(
  merchantId: string,
  eventType: keyof TelegramPreferences | string,
  messageHtml: string,
  options?: {
    dedupeKey?: string;
    matchedInvoiceId?: string;
    overrideChatId?: string;
    overrideToken?: string;
  },
): Promise<{ success: boolean; latencyMs: number; error?: string }> {
  // Check deduplication
  if (options?.dedupeKey) {
    const existing = dedupeStore.get(options.dedupeKey);
    if (existing && Date.now() - existing < 1_800_000) {
      return { success: true, latencyMs: 0 };
    }
    dedupeStore.set(options.dedupeKey, Date.now());
  }

  // Check preferences
  if (eventType in DEFAULT_PREFERENCES) {
    const prefs = getPreferences(merchantId);
    const prefKey = eventType as keyof TelegramPreferences;
    if (prefs[prefKey] === false) {
      return { success: false, latencyMs: 0, error: "Notifikasi dinonaktifkan di preferensi" };
    }
  }

  // Get merchant chat ID
  let chatId = options?.overrideChatId;
  if (!chatId) {
    const { data: merchant } = await supabaseAdmin
      .from("merchants")
      .select("telegram_chat_id")
      .eq("id", merchantId)
      .maybeSingle();
    chatId = merchant?.telegram_chat_id ?? undefined;
  }

  if (!chatId) {
    return { success: false, latencyMs: 0, error: "Telegram chat belum terhubung" };
  }

  const token = options?.overrideToken || getBotToken(merchantId);

  // If no bot token is configured yet, simulate successful delivery in sandbox
  if (!token) {
    const start = Date.now();
    await supabaseAdmin.from("notification_events").insert({
      merchant_id: merchantId,
      source: "TELEGRAM_SIMULATED",
      raw_text: messageHtml.slice(0, 1900),
      matched_invoice_id: options?.matchedInvoiceId ?? null,
      match_result: "DELIVERED_SIMULATED",
    });
    return {
      success: true,
      latencyMs: Date.now() - start,
      error: "Mode Simulasi (TELEGRAM_BOT_TOKEN belum diisi di server)",
    };
  }

  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  const startTime = Date.now();

  // Retry up to 3 times with exponential backoff
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          chat_id: chatId,
          text: messageHtml,
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
      });

      const latencyMs = Date.now() - startTime;
      const resJson = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        description?: string;
      };

      if (res.ok && resJson.ok) {
        // Record successful delivery
        await supabaseAdmin.from("notification_events").insert({
          merchant_id: merchantId,
          source: "TELEGRAM",
          raw_text: messageHtml.slice(0, 1900),
          matched_invoice_id: options?.matchedInvoiceId ?? null,
          match_result: "DELIVERED",
        });
        return { success: true, latencyMs };
      }

      if (attempt === 3) {
        const errorText = resJson.description || `HTTP ${res.status}`;
        await supabaseAdmin.from("notification_events").insert({
          merchant_id: merchantId,
          source: "TELEGRAM_FAILED",
          raw_text: `[ERROR: ${errorText}] ${messageHtml.slice(0, 1800)}`,
          matched_invoice_id: options?.matchedInvoiceId ?? null,
          match_result: "FAILED",
        });
        return { success: false, latencyMs, error: errorText };
      }
    } catch (err) {
      if (attempt === 3) {
        const latencyMs = Date.now() - startTime;
        const errMsg = err instanceof Error ? err.message : "Network error";
        await supabaseAdmin.from("notification_events").insert({
          merchant_id: merchantId,
          source: "TELEGRAM_FAILED",
          raw_text: `[NETWORK ERROR: ${errMsg}] ${messageHtml.slice(0, 1800)}`,
          matched_invoice_id: options?.matchedInvoiceId ?? null,
          match_result: "NETWORK_TIMEOUT",
        });
        return { success: false, latencyMs, error: errMsg };
      }
    }

    // Exponential backoff wait
    await new Promise((r) => setTimeout(r, attempt * 600));
  }

  return { success: false, latencyMs: Date.now() - startTime, error: "Gagal setelah 3 percobaan" };
}

/**
 * Generate 6-digit verification code and dispatch to Telegram chat
 */
export async function sendChatVerificationCode(
  merchantId: string,
  storeName: string,
  chatId: string,
  customToken?: string,
): Promise<{ success: boolean; latencyMs: number; error?: string }> {
  const code = String(randomInt(100000, 1000000));
  const expiresAt = Date.now() + 600_000; // 10 minutes

  verificationCodeStore.set(merchantId, {
    code,
    chatId: chatId.trim(),
    expiresAt,
    attempts: 0,
    ...(customToken ? { customToken: customToken.trim() } : {}),
  });

  const message = formatVerificationCodeMessage(storeName, code);
  return sendTelegramNotification(merchantId, "verification", message, {
    overrideChatId: chatId.trim(),
    ...(customToken ? { overrideToken: customToken.trim() } : {}),
  });
}

/**
 * Verify 6-digit code and bind chat_id to merchant
 */
export async function verifyAndBindChat(
  merchantId: string,
  inputCode: string,
): Promise<{ success: boolean; chatId?: string; error?: string }> {
  const item = verificationCodeStore.get(merchantId);
  if (!item) {
    return {
      success: false,
      error: "Kode verifikasi tidak ditemukan atau sudah kedaluwarsa. Silakan kirim ulang.",
    };
  }

  if (Date.now() > item.expiresAt) {
    verificationCodeStore.delete(merchantId);
    return { success: false, error: "Kode verifikasi telah kedaluwarsa." };
  }

  if (item.code !== inputCode.trim()) {
    item.attempts += 1;
    if (item.attempts >= 5) {
      verificationCodeStore.delete(merchantId);
      return {
        success: false,
        error: "Terlalu banyak percobaan kode verifikasi. Silakan minta kode baru.",
      };
    }
    return { success: false, error: "Kode verifikasi salah. Periksa kembali chat Telegram Anda." };
  }

  if (item.customToken) {
    setCustomBotToken(merchantId, item.customToken);
  }

  const { error } = await supabaseAdmin
    .from("merchants")
    .update({ telegram_chat_id: item.chatId })
    .eq("id", merchantId);

  if (error) {
    return { success: false, error: error.message };
  }

  verificationCodeStore.delete(merchantId);
  return { success: true, chatId: item.chatId };
}

/**
 * Direct pairing via deep link token
 */
export async function bindChatDirectly(
  merchantId: string,
  chatId: string,
  customToken?: string,
): Promise<{ success: boolean; error?: string }> {
  if (customToken) {
    setCustomBotToken(merchantId, customToken);
  }

  const { error } = await supabaseAdmin
    .from("merchants")
    .update({ telegram_chat_id: chatId.trim() })
    .eq("id", merchantId);

  if (error) return { success: false, error: error.message };
  return { success: true };
}

/**
 * Disconnect bot and clear chat_id
 */
export async function disconnectTelegramChat(
  merchantId: string,
): Promise<{ success: boolean; error?: string }> {
  const { error } = await supabaseAdmin
    .from("merchants")
    .update({ telegram_chat_id: null })
    .eq("id", merchantId);

  if (error) return { success: false, error: error.message };
  customTokenStore.delete(merchantId);
  verificationCodeStore.delete(merchantId);
  return { success: true };
}

/**
 * Retrieve delivery history from notification_events
 */
export async function getTelegramDeliveryHistory(merchantId: string) {
  const { data } = await supabaseAdmin
    .from("notification_events")
    .select("id, source, raw_text, match_result, created_at")
    .eq("merchant_id", merchantId)
    .ilike("source", "TELEGRAM%")
    .order("created_at", { ascending: false })
    .limit(30);

  return (data ?? []).map((row) => ({
    id: row.id,
    source: row.source,
    message: row.raw_text,
    status: row.match_result === "DELIVERED" ? "DELIVERED" : "FAILED",
    createdAt: row.created_at,
  }));
}
