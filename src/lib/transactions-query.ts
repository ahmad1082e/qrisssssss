/**
 * Logika utilitas untuk query dan manajemen transaksi di dashboard FALYZX.
 * Berisi fungsi murni tanpa dependensi server-side atau rahasia.
 */

export type DatePreset = "ALL" | "TODAY" | "YESTERDAY" | "7D" | "30D" | "CUSTOM";

/**
 * Mengonversi objek Date ke string YYYY-MM-DD dalam zona waktu Asia/Jakarta (WIB).
 */
export function wibDateString(d: Date): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/**
 * Menghitung rentang waktu ISO berdasarkan preset atau kustom untuk query database.
 * Menggunakan batas hari WIB (00:00+07:00).
 */
export function resolveDateRange(
  preset: DatePreset,
  customStart?: string,
  customEnd?: string,
  now: Date = new Date(),
): { startIso: string | null; endIso: string | null; label: string } {
  const todayWibStr = wibDateString(now);

  // Helper untuk menambah/mengurangi hari pada string tanggal YYYY-MM-DD
  const shiftWib = (dateStr: string, days: number): string => {
    const [y = 1970, m = 1, d = 1] = dateStr.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };

  const toIsoStart = (ds: string) => new Date(`${ds}T00:00:00+07:00`).toISOString();
  const toIsoEnd = toIsoStart;

  switch (preset) {
    case "ALL":
      return { startIso: null, endIso: null, label: "Semua waktu" };
    case "TODAY":
      return {
        startIso: toIsoStart(todayWibStr),
        endIso: toIsoEnd(shiftWib(todayWibStr, 1)),
        label: "Hari ini",
      };
    case "YESTERDAY": {
      const yesterdayStr = shiftWib(todayWibStr, -1);
      return {
        startIso: toIsoStart(yesterdayStr),
        endIso: toIsoEnd(todayWibStr),
        label: "Kemarin",
      };
    }
    case "7D":
      return {
        startIso: toIsoStart(shiftWib(todayWibStr, -6)),
        endIso: toIsoEnd(shiftWib(todayWibStr, 1)),
        label: "7 hari terakhir",
      };
    case "30D":
      return {
        startIso: toIsoStart(shiftWib(todayWibStr, -29)),
        endIso: toIsoEnd(shiftWib(todayWibStr, 1)),
        label: "30 hari terakhir",
      };
    case "CUSTOM": {
      if (!customStart || !customEnd) {
        throw new Error("Tanggal mulai dan selesai harus diisi untuk filter kustom.");
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(customStart) || !/^\d{4}-\d{2}-\d{2}$/.test(customEnd)) {
        throw new Error("Format tanggal tidak valid. Gunakan YYYY-MM-DD.");
      }

      const isValidDate = (ds: string) => {
        const [y = 0, m = 0, d = 0] = ds.split("-").map(Number);
        const dt = new Date(y, m - 1, d);
        return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
      };

      if (!isValidDate(customStart) || !isValidDate(customEnd)) {
        throw new Error("Tanggal yang dimasukkan tidak nyata.");
      }
      if (customStart > customEnd) {
        throw new Error("Tanggal mulai tidak boleh melebihi tanggal selesai.");
      }

      return {
        startIso: toIsoStart(customStart),
        endIso: toIsoEnd(shiftWib(customEnd, 1)),
        label: `${customStart} s/d ${customEnd}`,
      };
    }
    default:
      throw new Error("Preset tanggal tidak dikenal.");
  }
}

/**
 * Membersihkan kata kunci pencarian dari karakter berbahaya untuk PostgREST or/ilike filter.
 */
export function sanitizeSearchTerm(raw: string): string {
  return raw
    .trim()
    .replace(/[,\(\)%_\\]/g, "")
    .replace(/\*/g, "")
    .substring(0, 80);
}

export type ExportRow = Record<string, string | number | null | undefined>;

/**
 * Membangun konten string CSV dengan pengamanan anti-formula injection.
 */
export function buildCsv(headers: string[], rows: ExportRow[], keys: string[]): string {
  const escapeCsv = (val: string | number | null | undefined): string => {
    if (val === null || val === undefined) return "";
    if (typeof val === "number") return val.toString();

    let str = val.toString().replace(/"/g, '""');
    // Anti-formula injection: awali dengan apostrof jika dimulai karakter sensitif
    if (/^[=+\-@\t\r]/.test(str)) {
      str = "'" + str;
    }
    return `"${str}"`;
  };

  const headerLine = headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(",");
  const lines = rows.map((row) => {
    return keys.map((key) => escapeCsv(row[key])).join(",");
  });

  return [headerLine, ...lines].join("\n");
}

/**
 * Membangun dokumen HTML tabel sederhana agar bisa dibuka Excel sebagai file .xls.
 */
export function buildExcelXls(
  headers: string[],
  rows: ExportRow[],
  keys: string[],
  title: string,
): string {
  const escapeHtml = (val: string | number | null | undefined): string => {
    if (val === null || val === undefined) return "";
    return val
      .toString()
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  };

  let html = `<!DOCTYPE html><html><head><meta charset="utf-8">`;
  html += `<style>table { border-collapse: collapse; } th, td { border: 1px solid #ccc; padding: 5px; }</style></head><body>`;
  html += `<h2>${escapeHtml(title)}</h2>`;
  html += `<table><thead><tr>`;
  headers.forEach((h) => {
    html += `<th>${escapeHtml(h)}</th>`;
  });
  html += `</tr></thead><tbody>`;
  rows.forEach((row) => {
    html += `<tr>`;
    keys.forEach((key) => {
      html += `<td>${escapeHtml(row[key])}</td>`;
    });
    html += `</tr>`;
  });
  html += `</tbody></table></body></html>`;
  return html;
}

export type StatusHistoryItem = { status: string; at: string; note: string };

/**
 * Menyusun riwayat status transaksi berdasarkan data invoice.
 */
export function deriveStatusHistory(inv: {
  status: string;
  createdAt: string;
  paidAt: string | null;
  expiresAt: string;
  paidVia: string | null;
}): StatusHistoryItem[] {
  const history: StatusHistoryItem[] = [];

  // PENDING selalu ada sebagai titik awal pembuatan invoice
  history.push({
    status: "PENDING",
    at: inv.createdAt,
    note: "Invoice dibuat, menunggu pembayaran.",
  });

  // PAID jika ada data waktu pembayaran
  if (inv.paidAt) {
    history.push({
      status: "PAID",
      at: inv.paidAt,
      note: inv.paidVia
        ? `Pembayaran diterima melalui ${inv.paidVia}.`
        : "Pembayaran telah diterima.",
    });
  }

  // CANCELLED jika status atau paidVia menandakan pembatalan (didahulukan
  // dari EXPIRED karena pembatalan disimpan sebagai EXPIRED + CANCELLED).
  if (inv.status === "CANCELLED" || inv.paidVia === "CANCELLED") {
    history.push({
      status: "CANCELLED",
      at: "",
      note: "Waktu perubahan tidak tercatat.",
    });
  } else if (inv.status === "EXPIRED") {
    history.push({
      status: "EXPIRED",
      at: inv.expiresAt,
      note: "Waktu pembayaran telah habis.",
    });
  }

  // FAILED jika status transaksi gagal
  if (inv.status === "FAILED") {
    history.push({
      status: "FAILED",
      at: "",
      note: "Waktu perubahan tidak tercatat.",
    });
  }

  return history;
}
