/**
 * Logika murni Pusat Bantuan (Batch B): status/prioritas tiket dan
 * validasi lampiran. Dipakai server (penegakan), UI, dan tes.
 */

export const TICKET_STATUSES = [
  "open",
  "in_progress",
  "waiting_user",
  "resolved",
  "closed",
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Terbuka",
  in_progress: "Sedang ditangani",
  waiting_user: "Menunggu balasan kamu",
  resolved: "Selesai",
  closed: "Ditutup",
};

export const TICKET_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_PRIORITY_LABELS: Record<TicketPriority, string> = {
  low: "Rendah",
  normal: "Normal",
  high: "Tinggi",
  urgent: "Mendesak",
};

export const TICKET_CATEGORIES = ["pembayaran", "perangkat", "api", "akun", "lainnya"] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  pembayaran: "Pembayaran QRIS",
  perangkat: "Perangkat forwarder",
  api: "API dan webhook",
  akun: "Akun dan paket",
  lainnya: "Lainnya",
};

export function isTicketStatus(value: unknown): value is TicketStatus {
  return typeof value === "string" && (TICKET_STATUSES as readonly string[]).includes(value);
}
export function isTicketPriority(value: unknown): value is TicketPriority {
  return typeof value === "string" && (TICKET_PRIORITIES as readonly string[]).includes(value);
}
export function isTicketCategory(value: unknown): value is TicketCategory {
  return typeof value === "string" && (TICKET_CATEGORIES as readonly string[]).includes(value);
}

/** Tiket tertutup tidak bisa dibalas; buat tiket baru. */
export function canReplyToTicket(status: TicketStatus): boolean {
  return status !== "closed";
}

/**
 * Status sesudah balasan: balasan admin menunggu pengguna, balasan
 * pengguna membuka lagi tiket yang selesai/menunggu.
 */
export function statusAfterReply(current: TicketStatus, authorIsAdmin: boolean): TicketStatus {
  if (authorIsAdmin) {
    return current === "resolved" || current === "closed" ? current : "waiting_user";
  }
  return current === "waiting_user" || current === "resolved" ? "open" : current;
}

/* ---------- Lampiran ---------- */

/** Batas ukuran lampiran: 2 MB (dikirim base64 lewat server function). */
export const ATTACHMENT_MAX_BYTES = 2 * 1024 * 1024;

export const ATTACHMENT_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "text/plain": "txt",
};

export function validateAttachmentMeta(input: {
  contentType: string;
  sizeBytes: number;
}): { ok: true; extension: string } | { ok: false; reason: string } {
  const extension = ATTACHMENT_TYPES[input.contentType];
  if (!extension) {
    return {
      ok: false,
      reason: "Tipe lampiran tidak didukung. Pakai PNG, JPG, WebP, PDF, atau TXT.",
    };
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return { ok: false, reason: "Lampiran kosong." };
  }
  if (input.sizeBytes > ATTACHMENT_MAX_BYTES) {
    return { ok: false, reason: "Lampiran maksimal 2 MB." };
  }
  return { ok: true, extension };
}

/**
 * Periksa tanda tangan byte awal supaya berkas tidak bisa menyamar
 * sebagai gambar/PDF. TXT tidak punya tanda tangan; isinya diperiksa
 * tidak memuat byte NUL.
 */
export function attachmentSignatureMatches(contentType: string, bytes: Uint8Array): boolean {
  const startsWith = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
  switch (contentType) {
    case "image/png":
      return startsWith([0x89, 0x50, 0x4e, 0x47]);
    case "image/jpeg":
      return startsWith([0xff, 0xd8, 0xff]);
    case "image/webp":
      return (
        startsWith([0x52, 0x49, 0x46, 0x46]) &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
      );
    case "application/pdf":
      return startsWith([0x25, 0x50, 0x44, 0x46]); // %PDF
    case "text/plain":
      return !bytes.includes(0);
    default:
      return false;
  }
}

/** Nama berkas aman untuk ditampilkan (tanpa path, dibatasi panjang). */
export function safeAttachmentName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "lampiran";
  const clean = base
    .replace(/[^\w.\- ]+/g, "_")
    .trim()
    .slice(0, 80);
  return clean || "lampiran";
}
