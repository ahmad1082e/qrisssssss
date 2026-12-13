/**
 * Tahap 2 upgrade: developer portal + keamanan.
 * Logika murni developer-shared + regresi pola pada source/migration.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const {
  API_RATE_LIMITS,
  isSandboxInvoiceRow,
  webhookSuccessRatePercent,
  stripSecretsFromBodyText,
  auditActionLabel,
} = await import("../src/lib/developer-shared.ts");
const { sanitizeSearchTerm } = await import("../src/lib/transactions-query.ts");

const root = path.join(import.meta.dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("rate limit konstanta sama dengan yang diberlakukan endpoint", () => {
  assert.equal(API_RATE_LIMITS.livePerMinute, 60);
  assert.equal(API_RATE_LIMITS.sandboxPerMinute, 120);
  assert.equal(API_RATE_LIMITS.ipPostPerMinute, 90);
  assert.equal(API_RATE_LIMITS.ipGetPerMinute, 120);
  const invoices = read("src/routes/api/public/invoices.ts");
  assert.match(invoices, /checkRateLimitPersistent/);
  assert.match(invoices, /API_RATE_LIMITS\.livePerMinute/);
  assert.doesNotMatch(invoices, /checkRateLimit\(owner\.apiKeyId, limitMax, 60\)/);
});

test("deteksi tagihan sandbox dari penanda deskripsi/external_id", () => {
  assert.equal(isSandboxInvoiceRow({ description: "[SANDBOX] Uji" }), true);
  assert.equal(isSandboxInvoiceRow({ external_id: "SANDBOX-123" }), true);
  assert.equal(isSandboxInvoiceRow({ description: "Order biasa", external_id: "ORD-1" }), false);
  assert.equal(isSandboxInvoiceRow({}), false);
});

test("persentase webhook null bila belum ada pengiriman (bukan 100 palsu)", () => {
  assert.equal(webhookSuccessRatePercent(0, 0), null);
  assert.equal(webhookSuccessRatePercent(3, 4), 75);
  assert.equal(webhookSuccessRatePercent(0, 5), 0);
});

test("riwayat playground membuang field secret", () => {
  const cleaned = stripSecretsFromBodyText(
    JSON.stringify({ amount: 50000, api_key: "csk_live_x", webhook_secret: "abc" }),
  );
  assert.doesNotMatch(cleaned, /csk_live_x|webhook_secret/);
  assert.match(cleaned, /50000/);
  assert.equal(stripSecretsFromBodyText("bukan json token=abc"), undefined);
  assert.equal(stripSecretsFromBodyText(undefined), undefined);
});

test("label audit log bahasa Indonesia", () => {
  assert.equal(auditActionLabel("api_key_created"), "Membuat API key");
  assert.equal(auditActionLabel("invoice_marked_paid_manual"), "Menandai tagihan lunas manual");
});

test("pencarian ilike: wildcard % _ * dan pemisah PostgREST dibuang", () => {
  assert.equal(sanitizeSearchTerm("a%b_c*d(e),f\\g"), "abcdefg");
  assert.equal(sanitizeSearchTerm("  INV123  "), "INV123");
});

test("playground menolak mode live dan tidak memakai header rate limit palsu", () => {
  const dash = read("src/lib/dashboard.functions.ts");
  assert.match(dash, /Playground hanya berjalan di sandbox/);
  assert.doesNotMatch(dash, /"X-RateLimit-Remaining": isTest \? "119" : "59"/);
  assert.match(dash, /playgroundLimit\.remaining/);
  assert.match(dash, /Tagihan produksi tidak ditampilkan di playground sandbox/);
});

test("statistik tidak lagi mengklaim total panggilan API", () => {
  const dash = read("src/lib/dashboard.functions.ts");
  assert.doesNotMatch(dash, /totalCallsMonth/);
  assert.match(dash, /invoicesCreatedMonth/);
  assert.match(dash, /webhookSuccessRatePercent/);
  const ui = read("src/routes/_authenticated/dashboard.integrations.tsx");
  assert.doesNotMatch(ui, /Panggilan Hari Ini/);
  assert.match(ui, /Tagihan Dibuat Hari Ini/);
});

test("secret webhook tidak bisa ditampilkan ulang setelah dibuat", () => {
  const dash = read("src/lib/dashboard.functions.ts");
  assert.doesNotMatch(dash, /revealWebhookSecret/);
  const ui = read("src/routes/_authenticated/dashboard.integrations.tsx");
  assert.doesNotMatch(ui, /revealWhSecretFn/);
  assert.match(ui, /hanya tampil sekali/);
});

test("API key tersimpan sebagai hash + prefix, bukan plaintext", () => {
  const keys = read("src/lib/keys.server.ts");
  assert.match(keys, /createHash\("sha256"\)/);
  const merchant = read("src/lib/merchant.server.ts");
  assert.match(merchant, /key_hash: hash/);
  assert.match(merchant, /key_prefix: prefix/);
  assert.doesNotMatch(merchant, /key: key,/);
});

test("migration tahap 2: audit, rate limit persisten, RLS api_keys tertutup", () => {
  const mig = read("supabase/migrations/20261213030000_developer_security.sql");
  assert.match(mig, /CREATE TABLE IF NOT EXISTS public\.audit_logs/);
  assert.match(mig, /CREATE TABLE IF NOT EXISTS public\.rate_limit_buckets/);
  assert.match(mig, /falyzx_rate_limit_hit/);
  assert.match(mig, /REVOKE ALL ON public\.api_keys FROM authenticated/);
  assert.match(mig, /REVOKE ALL ON public\.notification_events FROM authenticated/);
  assert.match(mig, /GRANT SELECT \(id, user_id, store_name, created_at, updated_at\)/);
});

test("docs cocok endpoint nyata: range amount, response, error, rate limit", () => {
  const docs = read("src/routes/docs.tsx");
  assert.match(docs, /Rp 100 – Rp 500\.000\.000/);
  assert.doesNotMatch(docs, /Rp 1\.000 – Rp 2\.000\.000/);
  assert.match(docs, /"unique_code": 482/);
  assert.match(docs, /"environment": "live"/);
  assert.doesNotMatch(docs, /403 akun diblokir/);
  assert.doesNotMatch(docs, /\/api\/invoice\/status/);
  assert.match(docs, /120 request\/menit/);
});

test("audit log ditulis di tindakan sensitif dan degrade gracefully", () => {
  const dash = read("src/lib/dashboard.functions.ts");
  for (const action of [
    "api_key_created",
    "api_key_revoked",
    "api_key_rotated",
    "webhook_secret_rotated",
    "webhook_url_saved",
    "webhook_resent",
    "invoice_marked_paid_manual",
    "invoice_cancelled_manual",
  ]) {
    assert.match(dash, new RegExp(`action: "${action}"`), action);
  }
  const audit = read("src/lib/audit.server.ts");
  assert.match(audit, /migration audit_logs mungkin belum dijalankan/);
});

test("kirim ulang webhook idempoten: tolak sukses/antre", () => {
  const dash = read("src/lib/dashboard.functions.ts");
  assert.match(dash, /resendWebhookDelivery/);
  assert.match(dash, /sudah berhasil terkirim sesudahnya/);
  assert.match(dash, /masih antre dan akan dikirim ulang otomatis/);
  assert.match(dash, /listWebhookDeliveries[\s\S]*?status: z\.enum\(\["ALL", "SUCCEEDED", "FAILED"\]\)/);
});
