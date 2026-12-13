/**
 * Error database untuk klien: detail Postgres hanya ke log server,
 * klien menerima pesan umum (audit L-01/S11).
 */
export function dbError(
  error: { message?: string; code?: string } | null | undefined,
  context = "db",
): Error {
  console.error(`[${context}] query gagal:`, error?.message ?? "unknown error");
  return new Error("Terjadi kesalahan di server. Coba lagi sebentar.");
}
