/**
 * Logika murni tahap 1 upgrade: batas periode WIB sejajar, penyamaran
 * notifikasi, escape pencarian ilike, penanda fallback, indikator sehat.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const {
  resolveAnalyticsPeriod,
  maskNotificationText,
  escapeIlikeTerm,
  analyticsDataQuality,
  deriveHealthIndicator,
} = await import("../src/lib/analytics-shared.ts");

// 13 Des 2026 19:30 WIB.
const NOW = new Date("2026-12-13T12:30:00.000Z");

test("7D/30D hari kalender WIB dengan pembanding sejajar", () => {
  const week = resolveAnalyticsPeriod("7D", undefined, undefined, NOW);
  assert.equal(week.startDate, "2026-12-07");
  assert.equal(week.endDate, "2026-12-13");
  assert.equal(week.rangeStart.toISOString(), "2026-12-06T17:00:00.000Z");
  assert.equal(week.rangeEnd.toISOString(), "2026-12-13T17:00:00.000Z");
  assert.equal(week.prevStart.toISOString(), "2026-11-29T17:00:00.000Z");
  assert.equal(week.prevEnd.getTime(), week.rangeStart.getTime());
  assert.equal(week.dayCount, 7);

  const month30 = resolveAnalyticsPeriod("30D", undefined, undefined, NOW);
  assert.equal(month30.startDate, "2026-11-14");
  assert.equal(month30.dayCount, 30);
  assert.equal(
    month30.prevEnd.getTime() - month30.prevStart.getTime(),
    month30.rangeEnd.getTime() - month30.rangeStart.getTime(),
  );
});

test("MONTH bulan kalender WIB, pembanding sejajar hari berjalan", () => {
  const month = resolveAnalyticsPeriod("MONTH", undefined, undefined, NOW);
  assert.equal(month.startDate, "2026-12-01");
  assert.equal(month.endDate, "2026-12-31");
  assert.equal(month.rangeStart.toISOString(), "2026-11-30T17:00:00.000Z");
  // Pembanding: 1 Nov s/d 13 Nov (13 hari berjalan), bukan sebulan penuh.
  assert.equal(month.prevStart.toISOString(), "2026-10-31T17:00:00.000Z");
  assert.equal(month.prevEnd.toISOString(), "2026-11-13T17:00:00.000Z");
});

test("CUSTOM delta sejajar dan tanggal tidak nyata ditolak", () => {
  const custom = resolveAnalyticsPeriod("CUSTOM", "2026-12-01", "2026-12-03", NOW);
  assert.equal(custom.dayCount, 3);
  assert.equal(custom.prevStart.toISOString(), "2026-11-27T17:00:00.000Z");
  assert.equal(custom.prevEnd.getTime(), custom.rangeStart.getTime());
  assert.throws(() => resolveAnalyticsPeriod("CUSTOM", "2026-02-30", "2026-03-01", NOW));
  assert.throws(() => resolveAnalyticsPeriod("CUSTOM", "2026-12-03", "2026-12-01", NOW));
});

test("penyamaran notifikasi: rekening, HP, OTP, email", () => {
  const masked = maskNotificationText(
    "DANA: Rp50.000 masuk dari 0812-3456-7890 ke rekening 1234 5678 9012. Kode OTP kamu 483920, jangan bagikan. Email budi.santoso@gmail.com",
  );
  assert.ok(!masked.includes("0812"));
  assert.ok(!masked.includes("1234"));
  assert.ok(!masked.includes("483920"));
  assert.ok(!masked.includes("budi.santoso"));
  assert.ok(masked.includes("Rp50.000"), "nominal kecil tetap terbaca");
  assert.ok(masked.includes("••••"));
});

test("penyamaran memotong teks panjang dan aman untuk kosong", () => {
  assert.equal(maskNotificationText(null), "");
  assert.equal(maskNotificationText(""), "");
  const long = maskNotificationText("x".repeat(500));
  assert.ok(long.length <= 160);
});

test("escape ilike menyaring wildcard dan pemisah filter", () => {
  assert.equal(escapeIlikeTerm("  a%b_c\\d,e(f)*  "), "a\\%b\\_c\\\\def");
  assert.equal(escapeIlikeTerm("DANA"), "DANA");
});

test("penanda fallback jujur hanya bila terpotong", () => {
  const truncated = analyticsDataQuality({
    source: "fallback",
    loadedCount: 1500,
    limit: 1500,
    truncated: true,
  });
  assert.ok(truncated.notice.includes("1.500 transaksi terakhir"));
  assert.ok(truncated.notice.includes("migration"));

  const full = analyticsDataQuality({
    source: "fallback",
    loadedCount: 12,
    limit: 1500,
    truncated: false,
  });
  assert.equal(full.notice, null);

  const rpcList = analyticsDataQuality({
    source: "rpc",
    loadedCount: 1500,
    limit: 1500,
    truncated: true,
  });
  assert.ok(rpcList.notice.includes("dihitung penuh di database"));
});

test("indikator kesehatan hanya dari pemeriksaan nyata", () => {
  assert.equal(deriveHealthIndicator({ responding: null }), "UNKNOWN");
  assert.equal(deriveHealthIndicator({ responding: true }), "OPERATIONAL");
  assert.equal(deriveHealthIndicator({ responding: true, degradedSignal: true }), "DEGRADED");
  assert.equal(deriveHealthIndicator({ responding: false }), "OFFLINE");
  assert.equal(deriveHealthIndicator({ responding: null, probeError: true }), "ERROR");
});

test("migration analitik: security definer, validasi pemilik, tanpa grant anon", () => {
  const sql = fs.readFileSync(
    path.join(process.cwd(), "supabase/migrations/20261213020000_analytics_aggregation.sql"),
    "utf8",
  );
  assert.ok(sql.includes("SECURITY DEFINER"));
  assert.ok(sql.includes("SET search_path = public"));
  assert.ok(sql.includes("auth.uid()"));
  assert.ok(sql.includes("falyzx_analytics_summary"));
  assert.ok(sql.includes("falyzx_workspace_stats"));
  assert.ok(!/GRANT EXECUTE[^;]*TO anon/.test(sql));
  assert.ok(sql.includes("REVOKE ALL ON FUNCTION public.falyzx_analytics_summary"));
});

test("tidak ada latensi palsu 42 dan raw_text tidak dikirim ke klien dashboard", () => {
  const dashboard = fs.readFileSync(
    path.join(process.cwd(), "src/lib/dashboard.functions.ts"),
    "utf8",
  );
  assert.ok(!dashboard.includes("averageLatencyMs: 42"));
  assert.ok(!dashboard.includes("rawText: row.raw_text"));
  assert.ok(!dashboard.includes("rawText: ev.raw_text"));
  assert.ok(dashboard.includes("maskedText: maskNotificationText"));
});
