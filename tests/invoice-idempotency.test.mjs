/**
 * Uji komprehensif modul dan integrasi Idempotency-Key pembuatan invoice API publik.
 * Mengikuti pola pengujian murni pada repo FALYZX Gateway.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const {
  validateInvoiceIdempotencyKey,
  buildInvoiceScopeKey,
  computeInvoiceBodyFingerprint,
  getCachedInvoiceResponse,
  storeInvoiceResponse,
  clearInvoiceIdempotencyStoreForTest,
  INVOICE_IDEMPOTENCY_TTL_MS,
  INVOICE_IDEMPOTENCY_MAX_ENTRIES,
} = await import("../src/lib/invoice-idempotency.ts");

const root = path.join(import.meta.dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("validasi idempotency key: panjang 8-128, karakter [A-Za-z0-9._:-]", () => {
  assert.equal(validateInvoiceIdempotencyKey("order-key-12345"), "order-key-12345");
  assert.equal(validateInvoiceIdempotencyKey("  ABC.123_test:key  "), "ABC.123_test:key");
  assert.equal(validateInvoiceIdempotencyKey("short"), null); // < 8 char
  assert.equal(validateInvoiceIdempotencyKey(""), null);
  assert.equal(validateInvoiceIdempotencyKey(null), null);
  assert.equal(validateInvoiceIdempotencyKey(undefined), null);
  assert.equal(validateInvoiceIdempotencyKey(12345678), null);
  assert.equal(validateInvoiceIdempotencyKey("invalid space key"), null);
  assert.equal(validateInvoiceIdempotencyKey("inv@key#123"), null);
});

test("scope key dan fingerprint menghindar dari tabrakan", () => {
  const scopeA = buildInvoiceScopeKey("merch_1", "live", "key-xyz");
  const scopeB = buildInvoiceScopeKey("merch_2", "live", "key-xyz");
  const scopeC = buildInvoiceScopeKey("merch_1", "sandbox", "key-xyz");

  assert.notEqual(scopeA, scopeB);
  assert.notEqual(scopeA, scopeC);

  const fp1 = computeInvoiceBodyFingerprint({
    amount: 50000,
    description: "Bayar",
    customer_name: "Budi",
    external_id: "EXT-1",
  });
  const fp2 = computeInvoiceBodyFingerprint({
    amount: 50000,
    description: "Bayar",
    customer_name: "Budi",
    external_id: "EXT-1",
  });
  const fp3 = computeInvoiceBodyFingerprint({
    amount: 60000,
    description: "Bayar",
    customer_name: "Budi",
    external_id: "EXT-1",
  });

  assert.equal(fp1, fp2);
  assert.notEqual(fp1, fp3);
});

test("simpan dan ambil cache idempotency", () => {
  clearInvoiceIdempotencyStoreForTest();
  const scope = buildInvoiceScopeKey("m1", "live", "idemp-test-999");
  const fp = computeInvoiceBodyFingerprint({ amount: 10000 });
  const payload = { invoice_ref: "INVABC123", amount: 10000, status: "PENDING" };

  assert.equal(getCachedInvoiceResponse(scope), null);

  storeInvoiceResponse(scope, fp, payload);
  const cached = getCachedInvoiceResponse(scope);
  assert.deepEqual(cached?.responsePayload, payload);
  assert.equal(cached?.fingerprint, fp);
});

test("integrasi handler invoices.ts membaca Idempotency-Key dan dokumen mendeskripsikannya", () => {
  const invoicesCode = read("src/routes/api/public/invoices.ts");
  // Periksa bahwa header Idempotency-Key atau x-idempotency-key dibaca
  assert.match(invoicesCode, /Idempotency-Key/i);
  assert.match(invoicesCode, /idempotent_replay/);
  assert.match(invoicesCode, /409/);
  assert.match(invoicesCode, /validateInvoiceIdempotencyKey/);

  const docsCode = read("src/routes/docs.tsx");
  assert.doesNotMatch(docsCode, /pembuatan[\s\S]*?tagihan belum memakai idempotency key/i);
  assert.match(docsCode, /Idempotency-Key/);
  assert.match(docsCode, /idempotent_replay/);
});
