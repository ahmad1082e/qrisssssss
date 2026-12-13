/**
 * Logika murni analitik, penyamaran notifikasi, dan indikator kesehatan.
 * Tanpa dependensi server/secret supaya bisa dites langsung dan dipakai
 * server maupun klien. Semua batas periode memakai hari kalender
 * Asia/Jakarta (WIB), sama seperti getTodaySummary.
 */

export type AnalyticsTimeframe = "TODAY" | "YESTERDAY" | "7D" | "30D" | "MONTH" | "CUSTOM";

export type AnalyticsPeriod = {
  timeframe: AnalyticsTimeframe;
  periodLabel: string;
  /** Awal periode inklusif (00:00 WIB hari pertama). */
  rangeStart: Date;
  /** Akhir periode eksklusif (00:00 WIB hari setelah hari terakhir). */
  rangeEnd: Date;
  /** Periode pembanding yang sejajar panjangnya, tepat sebelum rangeStart. */
  prevStart: Date;
  prevEnd: Date;
  /** Tanggal WIB hari pertama/terakhir periode, YYYY-MM-DD. */
  startDate: string;
  endDate: string;
  /** Jumlah hari kalender dalam periode. */
  dayCount: number;
};

const DAY_MS = 86_400_000;

export function wibDateString(d: Date): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function shiftWibDate(dateStr: string, days: number): string {
  const [y = 1970, m = 1, d = 1] = dateStr.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** 00:00 WIB pada tanggal YYYY-MM-DD sebagai Date. */
export function wibDayStart(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00+07:00`);
}

function isRealDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y = 0, m = 0, d = 0] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Rentang analitik berbasis hari kalender WIB.
 * - TODAY/YESTERDAY: satu hari, pembanding hari sebelumnya.
 * - 7D/30D: 7/30 hari kalender termasuk hari ini, pembanding rentang
 *   sama panjang tepat sebelumnya.
 * - MONTH: bulan kalender berjalan (tanggal 1 s/d akhir bulan);
 *   pembanding sejajar = tanggal 1 bulan lalu s/d tanggal yang sama
 *   bulan lalu (bukan sebulan penuh), supaya delta adil.
 * - CUSTOM: tanggal mulai s/d selesai inklusif; pembanding rentang
 *   sama panjang tepat sebelumnya.
 */
export function resolveAnalyticsPeriod(
  timeframe: AnalyticsTimeframe,
  customStart?: string,
  customEnd?: string,
  now: Date = new Date(),
): AnalyticsPeriod {
  const todayStr = wibDateString(now);

  const build = (
    startDate: string,
    endDateInclusive: string,
    periodLabel: string,
    prevStartDate?: string,
  ): AnalyticsPeriod => {
    const rangeStart = wibDayStart(startDate);
    const rangeEnd = wibDayStart(shiftWibDate(endDateInclusive, 1));
    const dayCount = Math.round((rangeEnd.getTime() - rangeStart.getTime()) / DAY_MS);
    const prevStart = prevStartDate
      ? wibDayStart(prevStartDate)
      : new Date(rangeStart.getTime() - dayCount * DAY_MS);
    return {
      timeframe,
      periodLabel,
      rangeStart,
      rangeEnd,
      prevStart,
      prevEnd: rangeStart,
      startDate,
      endDate: endDateInclusive,
      dayCount,
    };
  };

  switch (timeframe) {
    case "TODAY":
      return build(todayStr, todayStr, "Hari Ini");
    case "YESTERDAY": {
      const yesterday = shiftWibDate(todayStr, -1);
      return build(yesterday, yesterday, "Kemarin");
    }
    case "7D":
    case "30D": {
      const days = timeframe === "7D" ? 7 : 30;
      return build(shiftWibDate(todayStr, -(days - 1)), todayStr, `${days} Hari Terakhir`);
    }
    case "MONTH": {
      const [year = 1970, month = 1, day = 1] = todayStr.split("-").map(Number);
      const first = `${year}-${String(month).padStart(2, "0")}-01`;
      const nextFirst =
        month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
      const lastDay = shiftWibDate(nextFirst, -1);
      const prevFirst =
        month === 1 ? `${year - 1}-12-01` : `${year}-${String(month - 1).padStart(2, "0")}-01`;
      // Pembanding sejajar: mulai tanggal 1 bulan lalu, panjang sama
      // dengan hari yang sudah berjalan bulan ini (termasuk hari ini).
      void day;
      const label = wibDayStart(first).toLocaleDateString("id-ID", {
        month: "long",
        year: "numeric",
        timeZone: "Asia/Jakarta",
      });
      const period = build(first, lastDay, label, prevFirst);
      // prevEnd build() = rangeStart; untuk MONTH pembanding hanya
      // sepanjang hari berjalan, jadi geser prevEnd mundur.
      const elapsedDays = Math.round(
        (wibDayStart(shiftWibDate(todayStr, 1)).getTime() - period.rangeStart.getTime()) / DAY_MS,
      );
      period.prevEnd = new Date(period.prevStart.getTime() + elapsedDays * DAY_MS);
      return period;
    }
    case "CUSTOM": {
      if (!customStart || !customEnd || !isRealDate(customStart) || !isRealDate(customEnd)) {
        throw new Error("Tanggal kustom tidak valid. Gunakan format YYYY-MM-DD.");
      }
      if (customStart > customEnd) {
        throw new Error("Tanggal mulai tidak boleh melebihi tanggal selesai.");
      }
      return build(customStart, customEnd, `${customStart} s/d ${customEnd}`);
    }
    default:
      throw new Error("Periode analitik tidak dikenal.");
  }
}

/**
 * Samarkan isi notifikasi sebelum dikirim ke klien. Teks mentah bank/
 * e-wallet bisa berisi nomor rekening, nomor HP, OTP, dan nama pengirim;
 * UI hanya perlu ringkasan. Aturan:
 * - kode OTP/verifikasi (4-8 digit setelah kata kunci) -> ••••
 * - email -> huruf pertama + •••@domain
 * - rangkaian digit panjang (>=6 digit, termasuk pemisah . , - spasi
 *   antar kelompok) -> tampilkan 2 digit terakhir saja, sisanya •
 *   (nominal kecil seperti 50.000 tetap terbaca; nominal terbaca juga
 *   ditampilkan terpisah dari parsed_amount)
 * - hasil dipotong 160 karakter.
 */
export function maskNotificationText(raw: string | null | undefined): string {
  if (!raw) return "";
  let text = raw.replace(/\s+/g, " ").trim();

  text = text.replace(
    /\b(otp|kode verifikasi|kode otp|verification code|pin)\b([^0-9]{0,24})(\d{4,8})\b/gi,
    (_m, kw: string, sep: string) => `${kw}${sep}••••`,
  );
  text = text.replace(
    /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g,
    "$1•••@$2",
  );
  // Kelompok angka dengan pemisah ribuan/rekening: 1234 5678 9012,
  // 0812-3456-7890, 1.234.567.890. Nominal 50.000 / 1.500.000 (<=7 digit)
  // dibiarkan; yang disamarkan total digit >= 8 atau rangkaian polos >=6.
  text = text.replace(/\d(?:[.,\- ]?\d)*/g, (match) => {
    const digits = match.replace(/\D/g, "");
    const hasSeparator = /[.,\- ]/.test(match);
    if (hasSeparator ? digits.length < 8 : digits.length < 6) return match;
    return `•••${digits.slice(-2)}`;
  });

  if (text.length > 160) text = `${text.slice(0, 157)}…`;
  return text;
}

/**
 * Saring kata pencarian untuk pola ilike PostgREST: buang karakter
 * pemisah filter (,()*), escape wildcard % _ dan backslash supaya
 * pencarian pengguna tidak berubah jadi pola.
 */
export function escapeIlikeTerm(raw: string): string {
  return raw
    .trim()
    .replace(/[,()*]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_")
    .substring(0, 80);
}

export type AnalyticsDataQuality = {
  /** "rpc" = agregasi SQL penuh; "fallback" = hitung di memori dari baris terbatas. */
  source: "rpc" | "fallback";
  /** True bila baris yang dimuat terpotong batas memori. */
  truncated: boolean;
  loadedCount: number;
  limit: number;
  /** Penanda jujur untuk UI, null bila angka penuh. */
  notice: string | null;
};

export function analyticsDataQuality(input: {
  source: "rpc" | "fallback";
  loadedCount: number;
  limit: number;
  truncated: boolean;
}): AnalyticsDataQuality {
  const { source, loadedCount, limit, truncated } = input;
  let notice: string | null = null;
  if (source === "fallback" && truncated) {
    notice = `Angka dihitung dari ${loadedCount.toLocaleString("id-ID")} transaksi terakhir dan bisa belum mencakup data yang lebih lama. Jalankan migration analitik terbaru di Supabase supaya angka dihitung penuh di database.`;
  } else if (source === "rpc" && truncated) {
    notice = `Angka ringkasan dihitung penuh di database. Daftar transaksi di bawah hanya menampilkan ${loadedCount.toLocaleString("id-ID")} baris terakhir pada periode ini.`;
  }
  return { source, truncated, loadedCount, limit, notice };
}

export type HealthIndicator = "OPERATIONAL" | "DEGRADED" | "OFFLINE" | "ERROR" | "UNKNOWN";

/**
 * Turunkan indikator kesehatan hanya dari hasil pemeriksaan nyata.
 * Komponen yang belum/tidak bisa dicek = UNKNOWN, bukan OPERATIONAL.
 * Probe yang gagal dijalankan (error) = ERROR, layanan mati = OFFLINE.
 */
export function deriveHealthIndicator(input: {
  /** Hasil probe: true merespons, false tidak merespons, null belum dicek. */
  responding: boolean | null;
  /** Probe sendiri gagal (mis. query error), bukan layanan mati. */
  probeError?: boolean;
  /** Sinyal penurunan nyata, mis. antrean gagal menumpuk. */
  degradedSignal?: boolean;
}): HealthIndicator {
  if (input.probeError) return "ERROR";
  if (input.responding === null) return "UNKNOWN";
  if (!input.responding) return "OFFLINE";
  if (input.degradedSignal) return "DEGRADED";
  return "OPERATIONAL";
}

export function healthIndicatorLabel(indicator: HealthIndicator): string {
  switch (indicator) {
    case "OPERATIONAL":
      return "Beroperasi";
    case "DEGRADED":
      return "Menurun";
    case "OFFLINE":
      return "Tidak merespons";
    case "ERROR":
      return "Pengecekan gagal";
    case "UNKNOWN":
      return "Belum dicek";
  }
}
