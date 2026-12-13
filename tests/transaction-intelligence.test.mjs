/**
 * Temuan transaksi Batch A: tiap kind, negatif penting, bukti, urutan,
 * dan ringkasan otomatis deterministik. Data contoh buatan, bukan data asli.
 */
import test from "node:test";
import assert from "node:assert/strict";

const { detectTransactionFindings, buildAutoSummary } = await import(
  "../src/lib/transaction-intelligence.ts"
);

const NOW = new Date("2026-12-13T10:00:00Z");
const inv = (over) => ({
  id: over.id ?? "x",
  invoiceRef: over.invoiceRef ?? "INV-X",
  externalId: null,
  amountBase: 50000,
  uniqueCode: 0,
  amountFinal: 50000,
  status: "PAID",
  paidVia: "QRIS",
  createdAt: "2026-12-13T02:00:00Z",
  paidAt: "2026-12-13T02:05:00Z",
  expiresAt: "2026-12-13T03:00:00Z",
  ...over,
});
const kinds = (findings) => findings.map((f) => f.kind);

test("ID eksternal ganda lunas dua-duanya tingkat tinggi", () => {
  const findings = detectTransactionFindings({
    invoices: [
      inv({ id: "1", invoiceRef: "A", externalId: "EXT-1" }),
      inv({ id: "2", invoiceRef: "B", externalId: "EXT-1", paidAt: "2026-12-13T04:05:00Z" }),
    ],
    notifications: [],
    now: NOW,
  });
  const f = findings.find((x) => x.kind === "DUPLICATE_EXTERNAL_ID");
  assert.ok(f);
  assert.equal(f.severity, "HIGH");
  assert.equal(f.evidenceTotal, 2);
  assert.equal(f.evidence[0].invoiceRef, "A");
});

test("nominal sama lunas berdekatan terdeteksi, berjauhan tidak", () => {
  const near = detectTransactionFindings({
    invoices: [
      inv({ id: "1", invoiceRef: "A" }),
      inv({ id: "2", invoiceRef: "B", paidAt: "2026-12-13T02:12:00Z" }),
    ],
    notifications: [],
    now: NOW,
  });
  assert.ok(kinds(near).includes("DUPLICATE_PAID_AMOUNT"));
  const far = detectTransactionFindings({
    invoices: [
      inv({ id: "1", invoiceRef: "A" }),
      inv({ id: "2", invoiceRef: "B", paidAt: "2026-12-13T05:05:00Z" }),
    ],
    notifications: [],
    now: NOW,
  });
  assert.ok(!kinds(far).includes("DUPLICATE_PAID_AMOUNT"));
});

test("nominal tidak konsisten dan mismatch notifikasi terbukti", () => {
  const findings = detectTransactionFindings({
    invoices: [inv({ id: "1", invoiceRef: "A", amountBase: 50000, uniqueCode: 123 })],
    notifications: [
      {
        id: "n1",
        source: "DANA",
        parsedAmount: 49999,
        matchResult: "MATCHED",
        matchedInvoiceId: "1",
        createdAt: "2026-12-13T02:06:00Z",
      },
    ],
    now: NOW,
  });
  assert.ok(kinds(findings).includes("AMOUNT_INCONSISTENT"));
  const m = findings.find((x) => x.kind === "NOTIFICATION_AMOUNT_MISMATCH");
  assert.ok(m);
  assert.equal(m.evidence[0].invoiceRef, "A");
  assert.equal(m.evidence[0].at, "2026-12-13T02:06:00Z");
});

test("notifikasi belum tersinkronisasi hanya bila ada tagihan menunggu senominal", () => {
  const pending = inv({
    id: "1",
    invoiceRef: "P1",
    status: "PENDING",
    paidVia: null,
    paidAt: null,
    expiresAt: "2026-12-13T12:00:00Z",
  });
  const notif = (amount) => ({
    id: "n1",
    source: "OVO",
    parsedAmount: amount,
    matchResult: "UNMATCHED",
    matchedInvoiceId: null,
    createdAt: "2026-12-13T09:00:00Z",
  });
  const hit = detectTransactionFindings({
    invoices: [pending],
    notifications: [notif(50000)],
    now: NOW,
  });
  const f = hit.find((x) => x.kind === "UNSYNCED_NOTIFICATION");
  assert.ok(f);
  assert.match(f.reason + f.tip, /tidak berubah|periksa manual/i);
  const miss = detectTransactionFindings({
    invoices: [pending],
    notifications: [notif(77777)],
    now: NOW,
  });
  assert.ok(!kinds(miss).includes("UNSYNCED_NOTIFICATION"));
});

test("stale pending vs backlog terpisah, evidence dibatasi 5", () => {
  const stale = Array.from({ length: 8 }, (_, i) =>
    inv({
      id: String(i),
      invoiceRef: `S${i}`,
      status: "PENDING",
      paidVia: null,
      paidAt: null,
      expiresAt: "2026-12-13T09:00:00Z",
    }),
  );
  const findings = detectTransactionFindings({ invoices: stale, notifications: [], now: NOW });
  const f = findings.find((x) => x.kind === "STALE_PENDING");
  assert.ok(f);
  assert.equal(f.evidence.length, 5);
  assert.equal(f.evidenceTotal, 8);
  assert.ok(!kinds(findings).includes("PENDING_BACKLOG"));

  const active = [1, 2, 3].map((i) =>
    inv({
      id: String(i),
      invoiceRef: `P${i}`,
      status: "PENDING",
      paidVia: null,
      paidAt: null,
      expiresAt: "2026-12-13T12:00:00Z",
    }),
  );
  const f2 = detectTransactionFindings({ invoices: active, notifications: [], now: NOW });
  assert.ok(kinds(f2).includes("PENDING_BACKLOG"));
  assert.ok(!kinds(f2).includes("STALE_PENDING"));
});

test("rasio kedaluwarsa, penurunan pendapatan, burst, nominal tidak biasa", () => {
  const expired = Array.from({ length: 4 }, (_, i) =>
    inv({ id: `e${i}`, invoiceRef: `E${i}`, status: "EXPIRED", paidVia: null, paidAt: null }),
  );
  const paid = Array.from({ length: 4 }, (_, i) =>
    inv({
      id: `p${i}`,
      invoiceRef: `P${i}`,
      amountBase: 10000 + i,
      amountFinal: 10000 + i,
      paidAt: `2026-12-13T0${i}:05:00Z`,
      createdAt: `2026-12-13T0${i}:00:00Z`,
    }),
  );
  const findings = detectTransactionFindings({
    invoices: [...expired, ...paid],
    notifications: [],
    now: NOW,
    currentRevenue: 40000,
    previousRevenue: 100000,
  });
  assert.ok(kinds(findings).includes("EXPIRED_RATE_HIGH"));
  assert.ok(kinds(findings).includes("REVENUE_DROP"));

  const rows = [];
  for (let h = 0; h < 4; h++)
    rows.push(
      inv({
        id: `h${h}`,
        invoiceRef: `H${h}`,
        createdAt: `2026-12-13T0${h}:00:00Z`,
        paidAt: `2026-12-13T0${h}:05:00Z`,
        amountBase: 10000,
        amountFinal: 10000,
      }),
    );
  for (let i = 0; i < 9; i++)
    rows.push(
      inv({
        id: `b${i}`,
        invoiceRef: `B${i}`,
        createdAt: "2026-12-13T12:00:00Z",
        paidAt: `2026-12-13T12:0${i}:00Z`,
        amountBase: 10000 + i,
        amountFinal: 10000 + i,
      }),
    );
  rows.push(
    inv({
      id: "big",
      invoiceRef: "BIG",
      createdAt: "2026-12-13T06:00:00Z",
      paidAt: "2026-12-13T06:05:00Z",
      amountBase: 900000,
      amountFinal: 900000,
    }),
  );
  const f2 = detectTransactionFindings({ invoices: rows, notifications: [], now: NOW });
  assert.ok(kinds(f2).includes("UNUSUAL_BURST"));
  const big = f2.find((x) => x.kind === "UNUSUAL_AMOUNT");
  assert.ok(big);
  assert.equal(big.evidence[0].invoiceRef, "BIG");
});

test("data bersih tidak menghasilkan temuan palsu; urutan severity", () => {
  assert.deepEqual(
    detectTransactionFindings({
      invoices: [inv({ id: "1" })],
      notifications: [],
      now: NOW,
      currentRevenue: 50000,
      previousRevenue: 50000,
    }),
    [],
  );
  const mixed = detectTransactionFindings({
    invoices: [
      inv({ id: "d1", invoiceRef: "D1", externalId: "EXT-D" }),
      inv({ id: "d2", invoiceRef: "D2", externalId: "EXT-D", paidAt: "2026-12-13T04:05:00Z" }),
      inv({
        id: "s1",
        invoiceRef: "S1",
        status: "PENDING",
        paidVia: null,
        paidAt: null,
        expiresAt: "2026-12-13T09:00:00Z",
      }),
    ],
    notifications: [],
    now: NOW,
  });
  assert.equal(mixed[0].severity, "HIGH");
});

test("ringkasan otomatis deterministik dan jujur saat kosong", () => {
  const empty = buildAutoSummary({
    periodLabel: "7 Hari Terakhir",
    currentRevenue: 0,
    previousRevenue: 0,
    paidCount: 0,
    totalInvoices: 0,
    pendingCount: 0,
    expiredCount: 0,
    successRate: 0,
    averageOrderValue: 0,
    peakHourWindow: "Belum ada data",
    busiestDayName: "Belum ada data",
    findings: [],
  });
  assert.equal(empty.length, 1);
  assert.match(empty[0], /Belum ada tagihan/);

  const lines = buildAutoSummary({
    periodLabel: "7 Hari Terakhir",
    currentRevenue: 150000,
    previousRevenue: 100000,
    paidCount: 3,
    totalInvoices: 4,
    pendingCount: 1,
    expiredCount: 0,
    successRate: 75,
    averageOrderValue: 50000,
    peakHourWindow: "19.00–21.00 WIB",
    busiestDayName: "Sabtu",
    findings: [],
  });
  assert.ok(lines.length >= 3 && lines.length <= 5);
  assert.ok(lines.join(" ").includes("150"));
  assert.ok(!/AI|Joy/.test(lines.join(" ")));
});
