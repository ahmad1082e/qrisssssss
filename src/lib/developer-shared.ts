/**
 * Konstanta dan logika murni developer portal. Dipakai server, UI, dan tes
 * supaya angka yang ditampilkan sama dengan yang diberlakukan server.
 */

/** Batas permintaan endpoint tagihan publik, per menit. */
export const API_RATE_LIMITS = {
  /** Per API key live. */
  livePerMinute: 60,
  /** Per API key sandbox (csk_test_). */
  sandboxPerMinute: 120,
  windowSeconds: 60,
  /** Per IP untuk POST /api/public/invoices. */
  ipPostPerMinute: 90,
  /** Per IP untuk GET /api/public/invoices. */
  ipGetPerMinute: 120,
} as const;

/**
 * Tagihan sandbox ditentukan kolom server `environment` bila ada;
 * marker teks hanya fallback baris lama sebelum migration
 * 20261214000000. Input live dibersihkan dari marker itu di server,
 * jadi marker tidak lagi bisa dipalsukan pengguna.
 */
export function isSandboxInvoiceRow(row: {
  environment?: string | null;
  description?: string | null;
  external_id?: string | null;
}): boolean {
  const col = (row.environment ?? "").trim().toLowerCase();
  if (col === "sandbox" || col === "test") return true;
  if (col === "live") return false;
  return (
    Boolean(row.description?.includes("[SANDBOX]")) ||
    Boolean(row.external_id?.startsWith("SANDBOX-")) ||
    Boolean(row.external_id?.startsWith("SANDBOX"))
  );
}

/**
 * Persentase pengiriman webhook yang berhasil. Null bila belum ada
 * pengiriman, supaya UI tidak menampilkan 100% palsu.
 */
export function webhookSuccessRatePercent(succeeded: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((succeeded / total) * 100);
}

const SECRET_FIELD_PATTERN = /(api[_-]?key|secret|token|password|authorization)/i;

/**
 * Buang field yang tampak seperti secret dari teks body playground sebelum
 * disimpan ke riwayat lokal. Body yang bukan JSON dikembalikan apa adanya
 * hanya bila tidak memuat pola secret; selain itu dikosongkan.
 */
export function stripSecretsFromBodyText(bodyText: string | undefined): string | undefined {
  if (!bodyText) return bodyText;
  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const clean: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (!SECRET_FIELD_PATTERN.test(key)) clean[key] = value;
      }
      return JSON.stringify(clean, null, 2);
    }
    return bodyText;
  } catch {
    return SECRET_FIELD_PATTERN.test(bodyText) ? undefined : bodyText;
  }
}

/** Tindakan sensitif dashboard yang dicatat di audit log. */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  api_key_created: "Membuat API key",
  api_key_revoked: "Mencabut API key",
  api_key_rotated: "Memutar API key utama",
  webhook_secret_rotated: "Memutar webhook secret",
  webhook_url_saved: "Mengubah URL webhook",
  webhook_resent: "Mengirim ulang webhook",
  invoice_marked_paid_manual: "Menandai tagihan lunas manual",
  invoice_cancelled_manual: "Membatalkan tagihan manual",
  device_disconnected: "Memutuskan perangkat",
  device_restored: "Menyambungkan lagi perangkat",
  team_invite_created: "Mengundang anggota tim",
  team_invite_resent: "Mengirim ulang undangan tim",
  team_invite_accepted: "Menerima undangan tim",
  team_invite_revoked: "Mencabut undangan tim",
  team_member_role_changed: "Mengubah role anggota tim",
  team_member_revoked: "Mencabut anggota tim",
  subscription_plan_changed: "Mengubah paket langganan",
  support_ticket_created: "Membuat tiket bantuan",
  support_ticket_replied: "Membalas tiket bantuan",
  support_admin_replied: "Admin membalas tiket bantuan",
  support_ticket_state_changed: "Mengubah status tiket bantuan",
  maintenance_saved: "Mengubah pengumuman/pemeliharaan sistem",
  maintenance_cleared: "Menonaktifkan pengumuman/pemeliharaan sistem",
};

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action;
}
