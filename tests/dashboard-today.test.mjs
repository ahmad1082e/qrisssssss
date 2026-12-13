/**
 * Regresi angka "hari ini" dashboard: harus berasal dari query baca
 * terpisah khusus hari ini (WIB), bukan dari daftar tagihan periode
 * terpilih — periode kustom di luar hari ini sebelumnya menampilkan 0.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

test("ringkasan hari ini memakai query terpisah WIB, bukan data periode", () => {
  const fns = read("src/lib/dashboard.functions.ts");
  const page = read("src/routes/_authenticated/dashboard.index.tsx");

  // Server: fungsi khusus hari ini dengan batas hari Asia/Jakarta.
  const start = fns.indexOf("export const getTodaySummary");
  const end = fns.indexOf("export type AdvancedAnalyticsData");
  assert.ok(start > -1 && end > start, "getTodaySummary harus ada sebelum analitik periode");
  const todayFn = fns.slice(start, end);
  assert.ok(todayFn.includes('timeZone: "Asia/Jakarta"'));
  assert.ok(todayFn.includes("T00:00:00+07:00"));
  // Pemasukan dari paid_at, jumlah transaksi dari created_at, akhir eksklusif.
  assert.ok(todayFn.includes('.eq("status", "PAID")'));
  assert.ok(todayFn.includes('.gte("paid_at", startIso)'));
  assert.ok(todayFn.includes('.lt("paid_at", endIso)'));
  assert.ok(todayFn.includes('.gte("created_at", startIso)'));
  assert.ok(todayFn.includes('.lt("created_at", endIso)'));
  // Sandbox tidak ikut terhitung, sama seperti analitik periode.
  assert.ok(todayFn.includes("[SANDBOX]"));
  assert.ok(todayFn.includes('startsWith("SANDBOX-")'));
  // Error query dilempar (bukan jadi 0) dan hasil diambil berhalaman.
  assert.ok(fns.includes("if (error) throw new Error(error.message)"));
  assert.ok(todayFn.includes("fetchAllInvoicePages"));

  // Klien: kartu hari ini membaca query terpisah, bukan invoices periode.
  assert.ok(page.includes('queryKey: ["today-summary"]'));
  assert.ok(page.includes("today.revenueToday"));
  assert.ok(page.includes("today.transactionCountToday"));
  assert.equal(page.includes("startOfToday.setHours"), false);
  assert.equal(page.includes("const todayRevenue"), false);
  // Keadaan error tidak menampilkan 0 palsu.
  assert.ok(page.includes("Angka hari ini gagal dimuat."));
  assert.ok(page.includes("Memuat angka hari ini…"));
  assert.ok(page.includes("Belum ada tagihan lunas hari ini (WIB)."));
});
