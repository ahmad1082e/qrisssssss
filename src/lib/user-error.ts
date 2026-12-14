/*
 * Pesan error untuk merchant: jelaskan masalah, dampak, dan tindakan
 * berikutnya. Detail teknis mentah (stack, kode database, secret) tidak
 * pernah diteruskan ke tampilan; pesan server yang sudah ramah pengguna
 * dan pendek tetap dipakai apa adanya.
 */

export type GuidedError = {
  title: string;
  detail: string;
};

const TECHNICAL_PATTERN =
  /(supabase|postgres|pgrst|jwt|unauthorized|service[_ ]role|api[_ ]key.*invalid|stack|fetch failed|failed to fetch|networkerror|econn|timeout|timed out)/i;

export function guidedError(error: unknown, fallbackTitle: string): GuidedError {
  const message = error instanceof Error ? error.message.trim() : "";

  if (/failed to fetch|fetch failed|networkerror|econn|timeout|timed out/i.test(message)) {
    return {
      title: "Koneksi ke server terputus",
      detail:
        "Perubahanmu belum tentu tersimpan. Periksa koneksi internet kamu, lalu coba lagi. Bila ini soal pembayaran, status transaksi tidak berubah hanya karena koneksi putus.",
    };
  }
  if (/unauthorized|jwt|session|invalid token/i.test(message)) {
    return {
      title: "Sesi masuk kamu berakhir",
      detail:
        "Demi keamanan, kamu perlu masuk lagi. Data toko dan transaksi kamu tidak hilang; masuk kembali untuk melanjutkan.",
    };
  }
  if (/rate limit|too many|429/i.test(message)) {
    return {
      title: "Terlalu banyak permintaan",
      detail:
        "Sistem membatasi permintaan dalam waktu singkat. Tunggu sekitar satu menit, lalu coba lagi. Tidak ada data yang berubah.",
    };
  }
  if (/permission|forbidden|403|tidak punya izin|akses ditolak/i.test(message)) {
    return {
      title: "Akun kamu tidak punya izin untuk ini",
      detail:
        "Tindakan ini dibatasi untuk peran tertentu di toko. Minta pemilik toko mengubah peranmu, atau masuk dengan akun pemilik.",
    };
  }
  if (message && message.length <= 160 && !TECHNICAL_PATTERN.test(message)) {
    return {
      title: fallbackTitle,
      detail: `${message} Periksa isian kamu, lalu coba lagi. Bila masih gagal, buat tiket bantuan dan sebutkan langkah yang kamu lakukan.`,
    };
  }
  return {
    title: fallbackTitle,
    detail:
      "Terjadi kesalahan di server dan tindakanmu belum selesai. Coba lagi sebentar lagi; bila berulang, buat tiket bantuan agar bisa diperiksa.",
  };
}

export function guidedErrorText(error: unknown, fallbackTitle: string): string {
  const guided = guidedError(error, fallbackTitle);
  return `${guided.title}. ${guided.detail}`;
}
