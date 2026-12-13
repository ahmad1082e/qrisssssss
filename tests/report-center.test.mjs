/**
 * Pusat Laporan Batch A: rentang WIB, ringkasan bucket, dan export
 * CSV/SpreadsheetML/PDF. Data contoh buatan, bukan data asli.
 */
import test from "node:test";
import assert from "node:assert/strict";

const {
  resolveReportRange,
  summarizeReport,
  buildReportCsv,
  buildReportSpreadsheetMl,
  buildReportPdf,
  REPORT_EXPORT_LIMIT,
} = await import("../src/lib/report-center.ts");

const NOW = new Date("2026-12-13T12:30:00Z"); // 19.30 WIB
const row = (over = {}) => ({
  invoiceRef: "INV-1",
  externalId: null,
  customerName: null,
  description: null,
  amountBase: 10000,
  uniqueCode: 0,
  amountFinal: 10000,
  status: "PAID",
  paidVia: "QRIS",
  sourceApp: "DANA",
  createdAt: "2026-12-13T02:00:00Z",
  paidAt: "2026-12-13T02:05:00Z",
  expiresAt: "2026-12-13T03:00:00Z",
  ...over,
});

test("rentang harian/mingguan/bulanan batas hari kalender WIB", () => {
  const d = resolveReportRange("DAILY", undefined, undefined, NOW);
  assert.equal(d.startDate, "2026-12-13");
  assert.equal(d.startIso, "2026-12-12T17:00:00.000Z");
  assert.equal(d.endIso, "2026-12-13T17:00:00.000Z");
  const w = resolveReportRange("WEEKLY", undefined, undefined, NOW);
  assert.equal(w.startDate, "2026-12-07");
  assert.equal(w.dayCount, 7);
  const m = resolveReportRange("MONTHLY", undefined, undefined, NOW);
  assert.equal(m.startDate, "2026-11-14");
  assert.equal(m.dayCount, 30);
});

test("rentang kustom valid dan yang tidak valid ditolak", () => {
  const c = resolveReportRange("CUSTOM", "2026-12-11", "2026-12-13", NOW);
  assert.equal(c.dayCount, 3);
  assert.throws(() => resolveReportRange("CUSTOM", "2026-02-30", "2026-03-01", NOW), /tidak nyata/);
  assert.throws(() => resolveReportRange("CUSTOM", "2026-12-13", "2026-12-12", NOW), /tidak boleh/);
  assert.throws(() => resolveReportRange("CUSTOM", "2026-01-01", "2026-05-01", NOW), /92 hari/);
  assert.throws(() => resolveReportRange("CUSTOM", undefined, undefined, NOW), /harus diisi/);
});

test("ringkasan: bucket hari kosong, cancelled dari paidVia, per sumber", () => {
  const range = resolveReportRange("CUSTOM", "2026-12-11", "2026-12-13", NOW);
  const summary = summarizeReport(
    [
      row(),
      row({ invoiceRef: "INV-2", sourceApp: null, status: "PENDING", paidVia: null, paidAt: null }),
      row({
        invoiceRef: "INV-3",
        status: "EXPIRED",
        paidVia: "CANCELLED",
        paidAt: null,
        amountFinal: 20000,
      }),
    ],
    range,
    "CUSTOM",
  );
  assert.equal(summary.total, 3);
  assert.equal(summary.paidRevenue, 10000);
  assert.equal(summary.pendingAmount, 10000);
  assert.equal(summary.cancelledCount, 1);
  assert.equal(summary.expiredCount, 0);
  assert.equal(summary.buckets.length, 3);
  assert.equal(summary.buckets[0].created, 0);
  assert.equal(summary.buckets[2].paidRevenue, 10000);
  assert.ok(summary.bySource.find((s) => s.source === "Tidak tercatat"));
  assert.ok(summary.byStatus.find((s) => s.status === "CANCELLED"));
});

test("bucket harian per jam WIB", () => {
  const range = resolveReportRange("DAILY", undefined, undefined, NOW);
  const summary = summarizeReport([row()], range, "DAILY");
  assert.equal(summary.buckets.length, 24);
  assert.equal(summary.buckets.find((b) => b.key === "09").paidCount, 1);
});

test("CSV anti-formula dan label status Indonesia", () => {
  const csv = buildReportCsv([row({ customerName: "=SUM(A1:A2)", description: 'a"b' })]);
  assert.ok(csv.includes("'=SUM(A1:A2)"));
  assert.ok(csv.includes("Pembayaran berhasil"));
  assert.ok(csv.split("\n")[0].includes("Referensi"));
});

test("SpreadsheetML escape XML dan tipe Number", () => {
  const xml = buildReportSpreadsheetMl(
    [row({ customerName: "<b>&\"x\"", description: "=cmd" })],
    "Laporan <uji>",
  );
  assert.ok(xml.includes("urn:schemas-microsoft-com:office:spreadsheet"));
  assert.ok(xml.includes("&lt;b&gt;&amp;&quot;x&quot;"));
  assert.ok(xml.includes("'=cmd"));
  assert.ok(xml.includes('ss:Type="Number">10000<'));
});

test("PDF valid multi halaman, xref menunjuk objek yang benar", () => {
  const rows = Array.from({ length: 80 }, (_, i) => row({ invoiceRef: `INV-${i}` }));
  const pdf = buildReportPdf({
    title: "Laporan (uji)",
    subtitleLines: ["Periode uji"],
    summaryLines: ["Total 80"],
    rows,
    truncatedNote: "Catatan terpotong",
  });
  const text = new TextDecoder("latin1").decode(pdf);
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.ok(text.trimEnd().endsWith("%%EOF"));
  assert.equal((text.match(/\/Type \/Page[^s]/g) || []).length, 3);
  const lines = text.slice(text.indexOf("xref\n")).split("\n");
  const count = Number(lines[1].split(" ")[1]);
  for (let n = 1; n < count; n++) {
    const off = Number(lines[2 + n].slice(0, 10));
    assert.ok(text.slice(off).startsWith(`${n} 0 obj`), `offset objek ${n}`);
  }
  assert.ok(text.includes("Halaman 3 dari 3"));
  assert.equal(REPORT_EXPORT_LIMIT, 5000);
});
