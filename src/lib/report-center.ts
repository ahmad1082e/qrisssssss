/**
 * Logika Pusat Laporan FALYZX: rentang periode WIB, ringkasan dari baris
 * transaksi asli, dan export CSV / Excel SpreadsheetML / PDF tanpa
 * dependensi berat. Murni (tanpa server/env/alias) agar bisa dites Node.
 */

import { buildCsv } from "./transactions-query.ts";

export type ReportPeriodKind = "DAILY" | "WEEKLY" | "MONTHLY" | "CUSTOM";

export type ReportRow = {
  invoiceRef: string;
  externalId: string | null;
  customerName: string | null;
  description: string | null;
  amountBase: number;
  uniqueCode: number | null;
  amountFinal: number;
  status: string;
  paidVia: string | null;
  sourceApp: string | null;
  createdAt: string;
  paidAt: string | null;
  expiresAt: string;
};

export type ReportBucket = {
  key: string;
  label: string;
  created: number;
  paidCount: number;
  paidRevenue: number;
  pendingCount: number;
  expiredCount: number;
};

export type ReportSummary = {
  total: number;
  paidCount: number;
  paidRevenue: number;
  pendingCount: number;
  pendingAmount: number;
  expiredCount: number;
  cancelledCount: number;
  successRate: number;
  averageOrderValue: number;
  buckets: ReportBucket[];
  byStatus: Array<{ status: string; count: number; amount: number }>;
  bySource: Array<{ source: string; count: number; paidRevenue: number }>;
};

export const REPORT_EXPORT_LIMIT = 5000;

function wibDateString(d: Date): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function shiftDate(dateStr: string, days: number): string {
  const [y = 1970, m = 1, d = 1] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function labelDate(dateStr: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${dateStr}T12:00:00+07:00`));
}

/**
 * Rentang laporan batas hari kalender WIB: DAILY hari ini, WEEKLY 7 hari
 * kalender termasuk hari ini, MONTHLY 30 hari kalender termasuk hari ini,
 * CUSTOM tanggal mulai..selesai inklusif (maks 92 hari).
 */
export function resolveReportRange(
  kind: ReportPeriodKind,
  customStart?: string,
  customEnd?: string,
  now: Date = new Date(),
): {
  startIso: string;
  endIso: string;
  startDate: string;
  endDate: string;
  label: string;
  dayCount: number;
} {
  const today = wibDateString(now);
  let startDate = today;
  let endDate = today;
  let dayCount = 1;
  let label = "";

  if (kind === "DAILY") {
    label = `Hari ini (${labelDate(today)})`;
  } else if (kind === "WEEKLY" || kind === "MONTHLY") {
    dayCount = kind === "WEEKLY" ? 7 : 30;
    startDate = shiftDate(today, -(dayCount - 1));
    label = `${dayCount} hari terakhir (${labelDate(startDate)} - ${labelDate(endDate)})`;
  } else {
    if (!customStart || !customEnd) {
      throw new Error("Tanggal mulai dan selesai harus diisi untuk rentang kustom.");
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(customStart) || !/^\d{4}-\d{2}-\d{2}$/.test(customEnd)) {
      throw new Error("Format tanggal tidak valid. Gunakan YYYY-MM-DD.");
    }
    const parseReal = (ds: string) => {
      const [y = 0, m = 0, d = 0] = ds.split("-").map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
        ? dt
        : null;
    };
    const s = parseReal(customStart);
    const e = parseReal(customEnd);
    if (!s || !e) throw new Error("Tanggal yang dimasukkan tidak nyata.");
    if (customStart > customEnd) {
      throw new Error("Tanggal mulai tidak boleh melebihi tanggal selesai.");
    }
    dayCount = Math.round((e.getTime() - s.getTime()) / 86_400_000) + 1;
    if (dayCount > 92) throw new Error("Rentang laporan maksimal 92 hari.");
    startDate = customStart;
    endDate = customEnd;
    label = `${labelDate(startDate)} - ${labelDate(endDate)}`;
  }

  return {
    startIso: new Date(`${startDate}T00:00:00+07:00`).toISOString(),
    endIso: new Date(`${shiftDate(endDate, 1)}T00:00:00+07:00`).toISOString(),
    startDate,
    endDate,
    label,
    dayCount,
  };
}

const isPaidRow = (r: ReportRow) => r.status === "PAID" && r.paidVia !== "CANCELLED";
const isCancelledRow = (r: ReportRow) => r.status === "CANCELLED" || r.paidVia === "CANCELLED";
const isExpiredRow = (r: ReportRow) => r.status === "EXPIRED" && r.paidVia !== "CANCELLED";

/**
 * Ringkasan dari baris terambil. Bucket memakai createdAt (satu sumbu):
 * DAILY per jam WIB, selain itu per hari kalender WIB termasuk hari kosong.
 */
export function summarizeReport(
  rows: ReportRow[],
  range: { startDate: string; endDate: string; dayCount: number },
  kind: ReportPeriodKind,
): ReportSummary {
  const buckets: ReportBucket[] = [];
  if (kind === "DAILY") {
    for (let h = 0; h < 24; h++) {
      const key = String(h).padStart(2, "0");
      buckets.push({
        key,
        label: `${key}.00`,
        created: 0,
        paidCount: 0,
        paidRevenue: 0,
        pendingCount: 0,
        expiredCount: 0,
      });
    }
  } else {
    for (let i = 0; i < range.dayCount; i++) {
      const key = shiftDate(range.startDate, i);
      const [, m = "", d = ""] = key.split("-");
      buckets.push({
        key,
        label: `${d}/${m}`,
        created: 0,
        paidCount: 0,
        paidRevenue: 0,
        pendingCount: 0,
        expiredCount: 0,
      });
    }
  }
  const bucketByKey = new Map(buckets.map((b) => [b.key, b]));

  const summary: ReportSummary = {
    total: rows.length,
    paidCount: 0,
    paidRevenue: 0,
    pendingCount: 0,
    pendingAmount: 0,
    expiredCount: 0,
    cancelledCount: 0,
    successRate: 0,
    averageOrderValue: 0,
    buckets,
    byStatus: [],
    bySource: [],
  };
  const statusMap = new Map<string, { count: number; amount: number }>();
  const sourceMap = new Map<string, { count: number; paidRevenue: number }>();

  for (const row of rows) {
    const paid = isPaidRow(row);
    if (paid) {
      summary.paidCount++;
      summary.paidRevenue += row.amountFinal;
    } else if (isCancelledRow(row)) {
      summary.cancelledCount++;
    } else if (isExpiredRow(row)) {
      summary.expiredCount++;
    } else if (row.status === "PENDING") {
      summary.pendingCount++;
      summary.pendingAmount += row.amountFinal;
    }

    const normStatus = isCancelledRow(row) ? "CANCELLED" : row.status;
    const st = statusMap.get(normStatus) ?? { count: 0, amount: 0 };
    st.count++;
    st.amount += row.amountFinal;
    statusMap.set(normStatus, st);

    const source = row.sourceApp?.trim() || "Tidak tercatat";
    const src = sourceMap.get(source) ?? { count: 0, paidRevenue: 0 };
    src.count++;
    if (paid) src.paidRevenue += row.amountFinal;
    sourceMap.set(source, src);

    const wib = new Date(new Date(row.createdAt).getTime() + 7 * 3_600_000);
    const key =
      kind === "DAILY"
        ? String(wib.getUTCHours()).padStart(2, "0")
        : wib.toISOString().slice(0, 10);
    const bucket = bucketByKey.get(key);
    if (bucket) {
      bucket.created++;
      if (paid) {
        bucket.paidCount++;
        bucket.paidRevenue += row.amountFinal;
      } else if (isExpiredRow(row)) {
        bucket.expiredCount++;
      } else if (row.status === "PENDING") {
        bucket.pendingCount++;
      }
    }
  }

  summary.successRate =
    summary.total > 0 ? Math.round((summary.paidCount / summary.total) * 1000) / 10 : 0;
  summary.averageOrderValue =
    summary.paidCount > 0 ? Math.round(summary.paidRevenue / summary.paidCount) : 0;
  summary.byStatus = [...statusMap.entries()]
    .map(([status, v]) => ({ status, ...v }))
    .sort((a, b) => b.count - a.count);
  summary.bySource = [...sourceMap.entries()]
    .map(([source, v]) => ({ source, ...v }))
    .sort((a, b) => b.count - a.count);
  return summary;
}

export const REPORT_HEADERS = [
  "Referensi",
  "ID Eksternal",
  "Pelanggan",
  "Keterangan",
  "Nominal Dasar",
  "Kode Unik",
  "Nominal Akhir",
  "Status",
  "Kanal Bayar",
  "Sumber Aplikasi",
  "Dibuat (WIB)",
  "Dibayar (WIB)",
  "Kedaluwarsa (WIB)",
];
export const REPORT_KEYS = [
  "invoiceRef",
  "externalId",
  "customerName",
  "description",
  "amountBase",
  "uniqueCode",
  "amountFinal",
  "statusLabel",
  "paidVia",
  "sourceApp",
  "createdAtWib",
  "paidAtWib",
  "expiresAtWib",
];

function statusText(row: ReportRow): string {
  if (isCancelledRow(row)) return "Dibatalkan";
  if (row.status === "PAID") return "Berhasil";
  if (row.status === "EXPIRED") return "Kedaluwarsa";
  if (row.status === "PENDING") return "Menunggu pembayaran";
  if (row.status === "FAILED") return "Gagal";
  return row.status;
}

function fmtWib(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
  const time = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(d);
  return `${date} ${time} WIB`;
}

export function reportRowsToExportRows(
  rows: ReportRow[],
): Array<Record<string, string | number | null>> {
  return rows.map((r) => ({
    invoiceRef: r.invoiceRef,
    externalId: r.externalId,
    customerName: r.customerName,
    description: r.description,
    amountBase: r.amountBase,
    uniqueCode: r.uniqueCode,
    amountFinal: r.amountFinal,
    statusLabel: statusText(r),
    paidVia: r.paidVia,
    sourceApp: r.sourceApp,
    createdAtWib: fmtWib(r.createdAt),
    paidAtWib: fmtWib(r.paidAt),
    expiresAtWib: fmtWib(r.expiresAt),
  }));
}

export function buildReportCsv(rows: ReportRow[]): string {
  return buildCsv(REPORT_HEADERS, reportRowsToExportRows(rows), REPORT_KEYS);
}

/** Excel SpreadsheetML (.xls) yang dibuka Microsoft Excel. */
export function buildReportSpreadsheetMl(rows: ReportRow[], title: string): string {
  const escape = (v: string | number | null | undefined): string => {
    if (v === null || v === undefined) return "";
    let s = String(v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return s;
  };
  const cell = (v: string | number | null | undefined) =>
    `<Cell><Data ss:Type="${typeof v === "number" ? "Number" : "String"}">${escape(v)}</Data></Cell>`;

  let xml =
    `<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n` +
    `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" ` +
    `xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">` +
    `<Worksheet ss:Name="Laporan"><Table>`;
  xml += `<Row>${cell(title)}</Row>`;
  xml += `<Row>${REPORT_HEADERS.map((h) => cell(h)).join("")}</Row>`;
  for (const row of reportRowsToExportRows(rows)) {
    xml += `<Row>${REPORT_KEYS.map((k) => cell(row[k])).join("")}</Row>`;
  }
  xml += `</Table></Worksheet></Workbook>`;
  return xml;
}

/**
 * PDF 1.4 teks terstruktur tanpa dependensi: Helvetica bawaan, kepala tabel
 * berulang, nomor halaman, xref dengan offset byte yang benar.
 */
export function buildReportPdf(input: {
  title: string;
  subtitleLines: string[];
  summaryLines: string[];
  rows: ReportRow[];
  truncatedNote?: string;
}): Uint8Array {
  const escapePdf = (s: string) =>
    s.replace(/[\\()]/g, "\\$&").replace(/[^\x20-\x7E]/g, "?");
  const rp = (n: number) => "Rp" + new Intl.NumberFormat("id-ID").format(n);
  const shortStatus = (r: ReportRow) =>
    isCancelledRow(r)
      ? "Dibatalkan"
      : r.status === "PAID"
        ? "Berhasil"
        : r.status === "EXPIRED"
          ? "Kedaluwarsa"
          : r.status === "PENDING"
            ? "Menunggu"
            : r.status === "FAILED"
              ? "Gagal"
              : r.status;
  const createdText = (iso: string) => {
    const d = new Date(iso);
    const date = wibDateString(d);
    const time = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(d);
    return `${date} ${time}`;
  };
  const cut = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1) + "~" : s);
  const line = (x: number, y: number, size: number, text: string) =>
    `BT /F1 ${size} Tf ${x} ${y} Td (${escapePdf(text)}) Tj ET\n`;

  const rowsPerPage = 34;
  const pageCount = Math.max(1, Math.ceil(input.rows.length / rowsPerPage));
  const pageContents: string[] = [];
  for (let p = 0; p < pageCount; p++) {
    let content = "";
    let y = 792;
    content += line(50, y, 14, cut(input.title, 70));
    y -= 18;
    if (p === 0) {
      for (const sub of input.subtitleLines) {
        content += line(50, y, 10, cut(sub, 95));
        y -= 13;
      }
      y -= 6;
      for (const sum of input.summaryLines) {
        content += line(50, y, 10, cut(sum, 95));
        y -= 13;
      }
      y -= 10;
    }
    content += line(50, y, 9, "Referensi");
    content += line(210, y, 9, "Status");
    content += line(285, y, 9, "Nominal akhir");
    content += line(385, y, 9, "Dibuat (WIB)");
    content += line(480, y, 9, "Sumber aplikasi");
    y -= 6;
    content += line(50, y, 9, "-".repeat(98));
    y -= 14;
    const pageRows = input.rows.slice(p * rowsPerPage, (p + 1) * rowsPerPage);
    if (pageRows.length === 0) {
      content += line(50, y, 10, "Belum ada tagihan pada periode ini.");
      y -= 14;
    }
    for (const r of pageRows) {
      content += line(50, y, 9, cut(r.invoiceRef, 28));
      content += line(210, y, 9, shortStatus(r));
      content += line(285, y, 9, rp(r.amountFinal));
      content += line(385, y, 9, createdText(r.createdAt));
      content += line(480, y, 9, cut(r.sourceApp || "-", 18));
      y -= 14;
    }
    if (p === pageCount - 1 && input.truncatedNote) {
      y -= 8;
      content += line(50, y, 8, cut(input.truncatedNote, 110));
    }
    content += line(50, 36, 8, `Halaman ${p + 1} dari ${pageCount}`);
    pageContents.push(content);
  }

  const objects: string[] = [];
  const pageObjNums = pageContents.map((_, i) => 3 + i * 2);
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] =
    `<< /Type /Pages /Kids [ ${pageObjNums.map((n) => `${n} 0 R`).join(" ")} ] ` +
    `/Count ${pageCount} >>`;
  pageContents.forEach((content, i) => {
    const pageNum = 3 + i * 2;
    const contentNum = pageNum + 1;
    objects[pageNum] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ` +
      `/Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> ` +
      `/Contents ${contentNum} 0 R >>`;
    objects[contentNum] = `<< /Length ${content.length} >>\nstream\n${content}endstream`;
  });

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let n = 1; n < objects.length; n++) {
    offsets[n] = pdf.length;
    pdf += `${n} 0 obj\n${objects[n]}\nendobj\n`;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let n = 1; n < objects.length; n++) {
    pdf += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return bytes;
}
