/**
 * Modul murni untuk manajemen Idempotency Key pembuatan invoice API publik.
 * Mengikuti pola in-memory Map dengan TTL dan evict entri tertua (seperti matching.server.ts).
 * Tanpa import server-only sehingga aman diuji dengan `node --test`.
 */

export const INVOICE_IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000; // 24 jam
export const INVOICE_IDEMPOTENCY_MAX_ENTRIES = 1000;

export type InvoiceIdempotencyEntry = {
  expiresAt: number;
  fingerprint: string;
  responsePayload: Record<string, unknown>;
};

const idempotencyStore = new Map<string, InvoiceIdempotencyEntry>();

/**
 * Normalisasi dan validasi idempotency key.
 * Syarat: trim, panjang 8-128 karakter, hanya karakter [A-Za-z0-9._:-].
 * Mengembalikan string bersih atau null jika tidak valid.
 */
export function validateInvoiceIdempotencyKey(rawKey: unknown): string | null {
  if (typeof rawKey !== "string") return null;
  const trimmed = rawKey.trim();
  if (trimmed.length < 8 || trimmed.length > 128) return null;
  // Hanya huruf, angka, titik, underscore, titik dua, dash
  if (!/^[A-Za-z0-9._:-]+$/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Membuat scope key unik yang menggabungkan merchantId + environment + idempotency key
 * supaya key yang sama dari merchant atau environment berbeda tidak saling bertabrakan.
 */
export function buildInvoiceScopeKey(
  merchantId: string,
  environment: string,
  idempotencyKey: string,
): string {
  return `${merchantId}:${environment}:${idempotencyKey}`;
}

/**
 * Membuat fingerprint dari body pembuatan invoice untuk mendeteksi pemakaian ulang
 * key dengan body yang berbeda (amount, description, customer_name, external_id).
 */
export function computeInvoiceBodyFingerprint(body: {
  amount: number;
  description?: string | null;
  customer_name?: string | null;
  external_id?: string | null;
}): string {
  const norm = {
    amount: Number(body.amount) || 0,
    description: (body.description ?? "").trim(),
    customer_name: (body.customer_name ?? "").trim(),
    external_id: (body.external_id ?? "").trim(),
  };
  return JSON.stringify(norm);
}

/**
 * Ambil payload cache jika ada dan belum kedaluwarsa.
 * Menghapus entri yang sudah kedaluwarsa secara otomatis.
 */
export function getCachedInvoiceResponse(scopeKey: string): {
  responsePayload: Record<string, unknown>;
  fingerprint: string;
} | null {
  const entry = idempotencyStore.get(scopeKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    idempotencyStore.delete(scopeKey);
    return null;
  }
  return {
    responsePayload: entry.responsePayload,
    fingerprint: entry.fingerprint,
  };
}

/**
 * Simpan hasil respons invoice sukses ke cache.
 * Jika ukuran melebihi batas 1000, hapus entri tertua (pertama dalam Map).
 */
export function storeInvoiceResponse(
  scopeKey: string,
  fingerprint: string,
  responsePayload: Record<string, unknown>,
): void {
  if (idempotencyStore.size >= INVOICE_IDEMPOTENCY_MAX_ENTRIES) {
    const firstKey = idempotencyStore.keys().next().value;
    if (firstKey) idempotencyStore.delete(firstKey);
  }
  idempotencyStore.set(scopeKey, {
    expiresAt: Date.now() + INVOICE_IDEMPOTENCY_TTL_MS,
    fingerprint,
    responsePayload,
  });
}

/** Fungsi bantuan untuk pengujian (clear cache). */
export function clearInvoiceIdempotencyStoreForTest(): void {
  idempotencyStore.clear();
}
