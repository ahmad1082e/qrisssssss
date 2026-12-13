/**
 * Joy Intelligence AI — logika murni (tanpa jaringan, tanpa secret).
 *
 * Privasi: yang boleh dikirim ke Gemini hanya agregat anonim di bawah ini.
 * Nama, email, nomor HP, rekening, reference mentah, dan isi notifikasi
 * tidak pernah masuk agregat; teks bebas (pertanyaan pengguna) disaring
 * dulu dengan sanitizeJoyText sebelum ikut terkirim.
 */

/** Model gratis saja, urutan rotasi saat limit/high-demand. */
export const JOY_MODELS = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3-flash-preview",
  "gemini-3.5-flash-lite",
] as const;

export type JoyMode =
  | "TRANSACTION_ANALYSIS"
  | "ACTIVITY_SUMMARY"
  | "ERROR_ANALYSIS"
  | "OPTIMIZATION"
  | "STATISTICS"
  | "QUESTION";

export const JOY_MODE_LABELS: Record<JoyMode, string> = {
  TRANSACTION_ANALYSIS: "Analisis transaksi",
  ACTIVITY_SUMMARY: "Ringkasan aktivitas",
  ERROR_ANALYSIS: "Analisis error",
  OPTIMIZATION: "Rekomendasi optimasi",
  STATISTICS: "Penjelasan statistik",
  QUESTION: "Pertanyaan bebas",
};

/** Status HTTP yang berarti coba model berikutnya, bukan berhenti. */
export function shouldRotateJoyModel(status: number): boolean {
  return status === 404 || status === 429 || status === 500 || status === 502 || status === 503;
}

/**
 * Saring teks bebas dari data pribadi sebelum dikirim keluar:
 * email, URL, nomor HP Indonesia, deretan digit panjang (rekening/OTP/
 * kartu), dan token mirip reference/ID panjang.
 */
export function sanitizeJoyText(input: string): string {
  return input
    .replace(/https?:\/\/\S+/gi, "[tautan]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/(?:\+?62|0)8\d[\d\s-]{7,14}\d/g, "[nomor HP]")
    .replace(/\b(?=[A-Z0-9_-]*\d)[A-Z0-9_-]{12,}\b/gi, "[kode]")
    .replace(/\b\d[\d\s-]{8,}\d\b/g, "[nomor]")
    .replace(/\b\d{4,8}\b/g, "[kode]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
}

export type JoyAggregateInput = {
  periodLabel: string;
  comparisonLabel: string;
  metrics: {
    currentRevenue: number;
    previousRevenue: number;
    revenueDeltaPct: number;
    totalInvoices: number;
    paidCount: number;
    pendingCount: number;
    expiredCount: number;
    cancelledCount: number;
    successRate: number;
    previousSuccessRate: number;
    averageOrderValue: number;
    pendingExposure: number;
  };
  trendPoints: Array<{ label: string; current: number; previous: number }>;
  peakHourWindow: string;
  peakHourSharePct: number;
  busiestDayName: string;
  ticketSizes: { micro: number; medium: number; large: number };
  statusDistribution: Array<{ status: string; count: number }>;
  topChannels: Array<{ channel: string; count: number }>;
  notificationSources: Array<{ source: string; count: number; matched: number }>;
  findings: Array<{ kind: string; severity: string }>;
  systemPerformance: { respondingPercent: number; checks: number } | null;
};

/**
 * Bangun agregat anonim dari ringkasan penjualan. Hanya angka, hitungan,
 * dan label umum (kanal/aplikasi sumber). Temuan diringkas per jenis dan
 * tingkat saja — alasan dan bukti yang memuat reference tidak ikut.
 */
export function buildJoyAggregate(input: JoyAggregateInput) {
  const findingCounts = new Map<string, number>();
  for (const f of input.findings) {
    const key = `${f.kind}:${f.severity}`;
    findingCounts.set(key, (findingCounts.get(key) ?? 0) + 1);
  }
  return {
    periode: input.periodLabel,
    pembanding: input.comparisonLabel,
    pemasukanRupiah: input.metrics.currentRevenue,
    pemasukanPembandingRupiah: input.metrics.previousRevenue,
    perubahanPemasukanPersen: input.metrics.revenueDeltaPct,
    totalTagihan: input.metrics.totalInvoices,
    lunas: input.metrics.paidCount,
    menunggu: input.metrics.pendingCount,
    kedaluwarsa: input.metrics.expiredCount,
    dibatalkan: input.metrics.cancelledCount,
    rasioKeberhasilanPersen: input.metrics.successRate,
    rasioKeberhasilanPembandingPersen: input.metrics.previousSuccessRate,
    rataRataNilaiRupiah: input.metrics.averageOrderValue,
    nilaiMenungguRupiah: input.metrics.pendingExposure,
    trenHarian: input.trendPoints.map((p) => ({
      hari: p.label,
      pemasukanRupiah: p.current,
      pembandingRupiah: p.previous,
    })),
    jamTeraktif: input.peakHourWindow,
    porsiJamTeraktifPersen: input.peakHourSharePct,
    hariTeraktif: input.busiestDayName,
    ukuranTransaksi: input.ticketSizes,
    distribusiStatus: input.statusDistribution,
    kanalTeraktif: input.topChannels.slice(0, 5),
    sumberNotifikasi: input.notificationSources.slice(0, 5),
    temuanPerJenis: [...findingCounts.entries()].map(([kunci, jumlah]) => {
      const [jenis, tingkat] = kunci.split(":");
      return { jenis, tingkat, jumlah };
    }),
    performaSistem: input.systemPerformance
      ? {
          persenMerespons: input.systemPerformance.respondingPercent,
          jumlahPengecekan: input.systemPerformance.checks,
        }
      : null,
  };
}

const MODE_INSTRUCTIONS: Record<JoyMode, string> = {
  TRANSACTION_ANALYSIS:
    "Analisis pola transaksi periode ini: tren, jam/hari teraktif, ukuran transaksi, dan temuan yang perlu diperiksa.",
  ACTIVITY_SUMMARY:
    "Ringkas aktivitas toko periode ini dalam bahasa sederhana: pemasukan, jumlah transaksi, dan perubahan dari periode pembanding.",
  ERROR_ANALYSIS:
    "Analisis kemungkinan sumber error dari data agregat: tagihan kedaluwarsa, menunggu, temuan, dan performa sistem. Bedakan fakta dari dugaan.",
  OPTIMIZATION:
    "Beri rekomendasi optimasi yang bisa dilakukan pemilik toko, urut dari yang paling berdampak, berdasarkan angka agregat ini saja.",
  STATISTICS:
    "Jelaskan arti statistik periode ini untuk pemilik toko: rasio keberhasilan, rata-rata nilai, dan perubahan pemasukan.",
  QUESTION: "Jawab pertanyaan pemilik toko berdasarkan data agregat ini saja.",
};

export function buildJoyPrompt(
  mode: JoyMode,
  aggregate: ReturnType<typeof buildJoyAggregate>,
  question?: string,
): string {
  const lines = [
    "Kamu adalah Joy Intelligence AI di FALYZX GATEWAY, membantu pemilik toko membaca data transaksinya sendiri.",
    "Aturan: hanya pakai angka agregat di bawah, jangan mengarang angka atau kejadian. Jangan menyarankan mengubah status atau nominal transaksi. Kamu hanya membaca dan menyarankan; keputusan tetap di pemilik toko.",
    "Tulis bahasa Indonesia sederhana, sapa pembaca dengan kamu. Tanpa emoji. Hindari kata: solusi, seamless, cerdas, lengkap, mudah. Maksimal 220 kata, pakai daftar pendek bila perlu.",
    `Tugas: ${MODE_INSTRUCTIONS[mode]}`,
  ];
  if (mode === "QUESTION" && question) {
    lines.push(`Pertanyaan pemilik toko: "${sanitizeJoyText(question)}"`);
  }
  lines.push(`Data agregat anonim (JSON): ${JSON.stringify(aggregate)}`);
  return lines.join("\n");
}

/** Ambil teks jawaban dari respons generateContent Gemini. */
export function parseGeminiText(json: unknown): string | null {
  const candidates = (json as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })
    ?.candidates;
  const text = candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
  return text && text.length > 10 ? text : null;
}
