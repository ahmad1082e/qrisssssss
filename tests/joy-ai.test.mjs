/**
 * Joy Intelligence AI: penyaringan data pribadi, agregat anonim,
 * rotasi model gratis, dan parsing respons. Data contoh buatan.
 */
import test from "node:test";
import assert from "node:assert/strict";

const { JOY_MODELS, sanitizeJoyText, buildJoyAggregate, buildJoyPrompt, shouldRotateJoyModel, parseGeminiText } =
  await import("../src/lib/joy-ai.ts");

test("model hanya gratis, urutan rotasi sesuai aturan", () => {
  assert.deepEqual([...JOY_MODELS], [
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-3.6-flash",
    "gemini-3-flash-preview",
    "gemini-3.5-flash-lite",
  ]);
  assert.ok(!JOY_MODELS.some((m) => /pro|carbon|neon/.test(m)));
});

test("rotasi saat limit/high-demand/model hilang, berhenti di error lain", () => {
  for (const s of [404, 429, 500, 502, 503]) assert.equal(shouldRotateJoyModel(s), true);
  for (const s of [400, 401, 403]) assert.equal(shouldRotateJoyModel(s), false);
});

test("penyaringan membuang email, HP, rekening, OTP, tautan, kode panjang", () => {
  const dirty =
    "Hubungi budi.santoso@gmail.com atau 0812-3456-7890, rekening 1234567890123, OTP 482913, lihat https://contoh.id/x?ref=ABC, ref INV-20261213-XYZ99AB";
  const clean = sanitizeJoyText(dirty);
  assert.ok(!clean.includes("@"));
  assert.ok(!clean.includes("0812"));
  assert.ok(!clean.includes("1234567890123"));
  assert.ok(!clean.includes("482913"));
  assert.ok(!clean.includes("contoh.id"));
  assert.ok(!clean.includes("XYZ99AB"));
});

test("agregat tidak memuat nama, reference, atau bukti temuan", () => {
  const aggregate = buildJoyAggregate({
    periodLabel: "7 Hari Terakhir",
    comparisonLabel: "7 hari sebelumnya",
    metrics: {
      currentRevenue: 100000, previousRevenue: 80000, revenueDeltaPct: 25,
      totalInvoices: 10, paidCount: 8, pendingCount: 1, expiredCount: 1,
      cancelledCount: 0, successRate: 80, previousSuccessRate: 70,
      averageOrderValue: 12500, pendingExposure: 20000,
    },
    trendPoints: [{ label: "13 Des", current: 100000, previous: 80000 }],
    peakHourWindow: "19.00–21.00 WIB", peakHourSharePct: 40, busiestDayName: "Sabtu",
    ticketSizes: { micro: 5, medium: 3, large: 0 },
    statusDistribution: [{ status: "PAID", count: 8 }],
    topChannels: [{ channel: "DANA", count: 5 }],
    notificationSources: [{ source: "DANA", count: 6, matched: 5 }],
    findings: [
      { kind: "DUPLICATE_AMOUNT", severity: "HIGH" },
      { kind: "DUPLICATE_AMOUNT", severity: "HIGH" },
    ],
    systemPerformance: { respondingPercent: 99, checks: 100 },
  });
  const json = JSON.stringify(aggregate);
  assert.ok(!/invoiceRef|customer|email|raw/i.test(json));
  assert.deepEqual(aggregate.temuanPerJenis, [
    { jenis: "DUPLICATE_AMOUNT", tingkat: "HIGH", jumlah: 2 },
  ]);
  assert.equal(aggregate.pemasukanRupiah, 100000);
});

test("prompt pertanyaan bebas ikut tersaring dan melarang ubah status", () => {
  const aggregate = buildJoyAggregate({
    periodLabel: "Hari Ini", comparisonLabel: "kemarin",
    metrics: {
      currentRevenue: 0, previousRevenue: 0, revenueDeltaPct: 0, totalInvoices: 0,
      paidCount: 0, pendingCount: 0, expiredCount: 0, cancelledCount: 0,
      successRate: 0, previousSuccessRate: 0, averageOrderValue: 0, pendingExposure: 0,
    },
    trendPoints: [], peakHourWindow: "Belum ada data", peakHourSharePct: 0,
    busiestDayName: "Belum ada data", ticketSizes: { micro: 0, medium: 0, large: 0 },
    statusDistribution: [], topChannels: [], notificationSources: [], findings: [],
    systemPerformance: null,
  });
  const prompt = buildJoyPrompt("QUESTION", aggregate, "Kenapa pembeli 081234567890 belum lunas?");
  assert.ok(!prompt.includes("081234567890"));
  assert.ok(prompt.includes("Jangan menyarankan mengubah status"));
});

test("parsing teks Gemini, kosong jadi null", () => {
  assert.equal(
    parseGeminiText({ candidates: [{ content: { parts: [{ text: "Jawaban yang cukup panjang." }] } }] }),
    "Jawaban yang cukup panjang.",
  );
  assert.equal(parseGeminiText({ candidates: [] }), null);
  assert.equal(parseGeminiText(null), null);
});
