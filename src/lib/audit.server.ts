import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Catat tindakan sensitif dashboard ke public.audit_logs.
 *
 * Degrade gracefully: bila migration 20261213030000 belum dijalankan user,
 * penulisan gagal diam-diam (hanya log server) dan tindakan utama tetap
 * berjalan. Metadata tidak boleh memuat secret/token/nilai kunci penuh —
 * cukup prefix, label, atau referensi tagihan.
 */
export async function writeAuditLog(input: {
  merchantId: string;
  userId: string;
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, string | number | boolean | null>;
}): Promise<void> {
  try {
    // Tabel baru belum ada di types.ts hasil generate; cast sempit.
    type InsertFn = (table: string) => {
      insert: (row: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }>;
    };
    const fromTable = supabaseAdmin.from.bind(supabaseAdmin) as unknown as InsertFn;
    const { error } = await fromTable("audit_logs").insert({
      merchant_id: input.merchantId,
      user_id: input.userId,
      action: input.action,
      target_type: input.targetType ?? null,
      target_id: input.targetId ?? null,
      metadata: input.metadata ?? {},
    });
    if (error) {
      console.warn(
        "[audit-log] Gagal mencatat (migration audit_logs mungkin belum dijalankan):",
        error.message,
      );
    }
  } catch (error) {
    console.warn(
      "[audit-log] Gagal mencatat:",
      error instanceof Error ? error.message : "unknown error",
    );
  }
}
