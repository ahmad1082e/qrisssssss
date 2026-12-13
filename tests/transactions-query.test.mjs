/**
 * Logika murni fase dashboard+transaksi: rentang tanggal WIB, sanitasi
 * pencarian, ekspor CSV/Excel (.xls), dan riwayat status turunan.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const { resolveDateRange, sanitizeSearchTerm, buildCsv, buildExcelXls, deriveStatusHistory } =
  await import("../src/lib/transactions-query.ts");

// 13 Des 2026 19:30 WIB = 12:30 UTC.
const NOW = new Date("2026-12-13T12:30:00.000Z");

test("rentang hari ini dan kemarin memakai hari kalender WIB", () => {
  const today = resolveDateRange("TODAY", undefined, undefined, NOW);
  assert.equal(today.startIso, "2026-12-12T17:00:00.000Z"); // 13 Des 00:00 WIB
  assert.equal(today.endIso, "2026-12-13T17:00:00.000Z"); // 14 Des 00:00 WIB
  const yesterday = resolveDateRange("YESTERDAY", undefined, undefined, NOW);
  assert.equal(yesterday.startIso, "2026-12-11T17:00:00.000Z");
  assert.equal(yesterday.endIso, "2026-12-12T17:00:00.000Z");
});

test("7 dan 30 hari adalah hari kalender WIB termasuk hari ini", () => {
  const week = resolveDateRange("7D", undefined, undefined, NOW);
  assert.equal(week.startIso, "2026-12-06T17:00:00.000Z"); // 7 Des 00:00 WIB
  assert.equal(week.endIso, "2026-12-13T17:00:00.000Z");
  const month = resolveDateRange("30D", undefined, undefined, NOW);
  assert.equal(month.startIso, "2026-11-13T17:00:00.000Z"); // 14 Nov 00:00 WIB
  assert.equal(month.endIso, "2026-12-13T17:00:00.000Z");
});

test("kustom valid dan tidak valid", () => {
  const custom = resolveDateRange("CUSTOM", "2026-12-01", "2026-12-03", NOW);
  assert.equal(custom.startIso, "2026-11-30T17:00:00.000Z");
  assert.equal(custom.endIso, "2026-12-03T17:00:00.000Z");
  assert.throws(() => resolveDateRange("CUSTOM", "2026-12-03", "2026-12-01", NOW));
  assert.throws(() => resolveDateRange("CUSTOM", "2026-02-30", "2026-03-01", NOW));
  assert.throws(() => resolveDateRange("CUSTOM", undefined, undefined, NOW));
  const all = resolveDateRange("ALL", undefined, undefined, NOW);
  assert.equal(all.startIso, null);
  assert.equal(all.endIso, null);
});

test("sanitasi pencarian membuang karakter filter PostgREST", () => {
  assert.equal(sanitizeSearchTerm("  a,b(c)%d*e\\f  "), "abcdef");
  assert.equal(sanitizeSearchTerm("x".repeat(200)).length, 80);
});

test("CSV mengutip sel dan menetralkan formula", () => {
  const csv = buildCsv(
    ["Ref", "Keterangan", "Nominal"],
    [{ ref: "INV-1", desc: '=HYPERLINK("x")', amount: 50000 }],
    ["ref", "desc", "amount"],
  );
  const lines = csv.split("\n");
  assert.equal(lines[0], '"Ref","Keterangan","Nominal"');
  assert.ok(lines[1].includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(lines[1].endsWith(",50000"));
});

test("Excel .xls adalah tabel HTML dengan escape", () => {
  const xls = buildExcelXls(["Ref"], [{ ref: "<b>INV&1</b>" }], ["ref"], "Transaksi <uji>");
  assert.ok(xls.includes("<table"));
  assert.ok(xls.includes("&lt;b&gt;INV&amp;1&lt;/b&gt;"));
  assert.ok(!xls.includes("<b>INV"));
});

test("riwayat turunan tidak mengarang waktu", () => {
  const paid = deriveStatusHistory({
    status: "PAID",
    createdAt: "2026-12-13T01:00:00.000Z",
    paidAt: "2026-12-13T01:05:00.000Z",
    expiresAt: "2026-12-13T02:00:00.000Z",
    paidVia: "DANA",
  });
  assert.equal(paid.length, 2);
  assert.equal(paid[1].status, "PAID");
  assert.equal(paid[1].at, "2026-12-13T01:05:00.000Z");

  const cancelled = deriveStatusHistory({
    status: "EXPIRED",
    createdAt: "2026-12-13T01:00:00.000Z",
    paidAt: null,
    expiresAt: "2026-12-13T02:00:00.000Z",
    paidVia: "CANCELLED",
  });
  assert.equal(cancelled[1].status, "CANCELLED");
  assert.equal(cancelled[1].at, "");

  const pending = deriveStatusHistory({
    status: "PENDING",
    createdAt: "2026-12-13T01:00:00.000Z",
    paidAt: null,
    expiresAt: "2026-12-13T02:00:00.000Z",
    paidVia: null,
  });
  assert.equal(pending.length, 1);
});

test("transaksi server-side dan tidak ada latensi palsu", () => {
  const root = process.cwd();
  const fns = fs.readFileSync(path.join(root, "src/lib/dashboard.functions.ts"), "utf8");
  const page = fs.readFileSync(
    path.join(root, "src/routes/_authenticated/dashboard.transactions.tsx"),
    "utf8",
  );
  assert.ok(fns.includes("export const listTransactions"));
  assert.ok(fns.includes('count: "exact"'));
  assert.ok(fns.includes("export const getTransactionDetail"));
  assert.ok(fns.includes("export const exportTransactions"));
  assert.ok(fns.includes("export const getOverviewSummary"));
  assert.equal(fns.includes("averageLatencyMs: 42"), false);
  assert.ok(page.includes("listTransactions"));
  assert.ok(page.includes("Ekspor Excel (.xls)"));
  assert.equal(page.includes("filteredInvoices"), false);
});
