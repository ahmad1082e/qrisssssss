/**
 * Security Audit Verification Suite for QRIS Gateway Joy
 * Tests real production security helpers (transpiled directly from src/lib/security-helpers.server.ts)
 * and verifies critical security controls across Website, API, Database/RLS, and Android APK.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
const ROOT = process.cwd();

// Cancel-token signing now requires a configured secret (no ephemeral fallback).
process.env.CHECKOUT_TOKEN_SECRET =
  process.env.CHECKOUT_TOKEN_SECRET || "test-only-checkout-token-secret-0123456789";

function loadTsServerModule(relPath) {
  const fullPath = path.join(ROOT, relPath);
  const source = fs.readFileSync(fullPath, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  const fn = vm.runInThisContext(`(function(exports, require, module, __filename, __dirname) { ${outputText}\n})`);
  fn(mod.exports, require, mod, fullPath, path.dirname(fullPath));
  return mod.exports;
}

const sec = loadTsServerModule("src/lib/security-helpers.server.ts");

test("1. SSRF Prevention: blocks private, loopback, metadata, non-HTTPS, and credentialed URLs", async () => {
  // IP range checks
  assert.equal(sec.isPrivateOrReservedIp("127.0.0.1"), true);
  assert.equal(sec.isPrivateOrReservedIp("10.12.0.5"), true);
  assert.equal(sec.isPrivateOrReservedIp("172.16.0.1"), true);
  assert.equal(sec.isPrivateOrReservedIp("172.31.255.254"), true);
  assert.equal(sec.isPrivateOrReservedIp("192.168.1.10"), true);
  assert.equal(sec.isPrivateOrReservedIp("169.254.169.254"), true);
  assert.equal(sec.isPrivateOrReservedIp("::1"), true);
  assert.equal(sec.isPrivateOrReservedIp("::ffff:127.0.0.1"), true);
  assert.equal(sec.isPrivateOrReservedIp("fe80::1"), true);
  assert.equal(sec.isPrivateOrReservedIp("8.8.8.8"), false);
  assert.equal(sec.isPrivateOrReservedIp("1.1.1.1"), false);

  // Full webhook URL validation
  const badUrls = [
    "http://webhook.example.com/hook", // cleartext http
    "https://localhost/hook",
    "https://127.0.0.1:8443/internal",
    "https://169.254.169.254/latest/meta-data",
    "https://metadata.google.internal/computeMetadata/v1/",
    "https://10.0.0.2/hook",
    "https://192.168.0.10/hook",
    "https://service.internal/webhook",
    "https://user:pass@webhook.example.com/hook",
    "javascript:alert(1)",
  ];
  for (const url of badUrls) {
    const res = await sec.validateWebhookUrl(url, { skipDnsLookup: true });
    assert.equal(res.safe, false, `Expected unsafe URL to be blocked: ${url}`);
  }

  const goodRes = await sec.validateWebhookUrl("https://1.1.1.1/webhook", { skipDnsLookup: true });
  assert.equal(goodRes.safe, true);
});

test("2. IDOR Prevention: HMAC checkout cancel token validates strict invoice binding", () => {
  const created = "2026-11-10T10:00:00.000Z";
  const token = sec.createPublicInvoiceCancelToken("inv-uuid-1", "INV123456", created);
  assert.equal(token.length, 32);

  // Exact invoice succeeds
  assert.equal(
    sec.verifyPublicInvoiceCancelToken(token, "inv-uuid-1", "inv123456", created),
    true,
  );

  // Wrong invoice ref or wrong ID or forged token MUST fail
  assert.equal(sec.verifyPublicInvoiceCancelToken(token, "inv-uuid-2", "INV123456", created), false);
  assert.equal(sec.verifyPublicInvoiceCancelToken(token, "inv-uuid-1", "INV999999", created), false);
  assert.equal(sec.verifyPublicInvoiceCancelToken("0".repeat(32), "inv-uuid-1", "INV123456", created), false);
  assert.equal(sec.verifyPublicInvoiceCancelToken(undefined, "inv-uuid-1", "INV123456", created), false);
});

test("3. XSS & File Upload Prevention: rejects unsafe logo schemes, forged PNG bytes, and active SVG payloads", () => {
  assert.equal(sec.validateSafeHttpsUrl("javascript:alert(1)"), "");
  assert.equal(sec.validateSafeHttpsUrl("data:text/html,<script>alert(1)</script>"), "");
  assert.equal(sec.validateSafeHttpsUrl("http://cdn.example.com/logo.png"), "");
  assert.equal(sec.validateSafeHttpsUrl("https://cdn.example.com/logo.png"), "https://cdn.example.com/logo.png");

  // Fake PNG header
  const fakePng = sec.validateAndSanitizeLogoPayload(Buffer.from("<script>alert(1)</script>"), "image/png");
  assert.equal(fakePng.ok, false);

  // Valid PNG magic header
  const validPng = sec.validateAndSanitizeLogoPayload(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    "image/png",
  );
  assert.equal(validPng.ok, true);

  // Malicious SVG XSS
  const evilSvg = sec.validateAndSanitizeLogoPayload(
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>fetch("x")</script></svg>'),
    "image/svg+xml",
  );
  assert.equal(evilSvg.ok, false);

  // Clean vector SVG
  const cleanSvg = sec.validateAndSanitizeLogoPayload(
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>'),
    "image/svg+xml",
  );
  assert.equal(cleanSvg.ok, true);
});

test("4. Secret & Log Hygiene: masks webhook secrets and redacts credentials in logs", () => {
  const masked = sec.maskSecretValue("a1b2c3d4e5f6a7b8c9d0e1f2a3b4", 6);
  assert.ok(masked.startsWith("a1b2c3"));
  assert.ok(masked.endsWith("a3b4"));
  assert.equal(masked.includes("d4e5f6a7b8c9"), false);

  const redacted = sec.redactSensitiveLogText(
    "Authorization: Bearer csk_live_0123456789abcdef and sb_secret_supersecret_token",
  );
  assert.equal(redacted.includes("0123456789abcdef"), false);
  assert.equal(redacted.includes("sb_secret_supersecret_token"), false);
});

test("5. Repository & Hardening Regression Checks across Config, Database/RLS, API, and Android APK", () => {
  // No hardcoded Supabase service role secret in ecosystem.config.cjs
  const eco = fs.readFileSync(path.join(ROOT, "ecosystem.config.cjs"), "utf8");
  assert.equal(/sb_secret_/.test(eco), false, "ecosystem.config.cjs must not contain hardcoded sb_secret_");

  // No DANGEROUSLY_DEPLOY_VULNERABLE_TANSTACK_START_XSS in vercel.json + headers configured
  const vercel = fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8");
  assert.equal(vercel.includes("DANGEROUSLY_DEPLOY_VULNERABLE_TANSTACK_START_XSS"), false);
  assert.equal(vercel.includes("Strict-Transport-Security"), true);

  // Server entry applies CSP & security headers
  const serverTs = fs.readFileSync(path.join(ROOT, "src/server.ts"), "utf8");
  assert.equal(serverTs.includes("X-Content-Type-Options"), true);
  assert.equal(serverTs.includes("Content-Security-Policy"), true);

  // Database RLS hardening present in schema.sql & migration
  const schema = fs.readFileSync(path.join(ROOT, "schema.sql"), "utf8");
  assert.equal(/CREATE POLICY "invoices anon read by ref"[\s\S]*USING \(true\)/.test(schema), false);
  assert.equal(/CREATE POLICY "invoices update own"/.test(schema), false);
  const mig = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261110000000_security_hardening.sql"),
    "utf8",
  );
  assert.equal(mig.includes("REVOKE SELECT ON public.invoices FROM anon"), true);
  assert.equal(mig.includes("REVOKE UPDATE ON public.invoices FROM authenticated"), true);

  // Admin RBAC enforced on monitoring & sandbox isolation enforced on simulate
  const dashFns = fs.readFileSync(path.join(ROOT, "src/lib/dashboard.functions.ts"), "utf8");
  assert.equal(dashFns.includes("requireAdminUser(context.userId)"), true);
  assert.equal(dashFns.includes("isSandboxInvoice"), true);
  assert.equal(dashFns.includes("webhookSecretMasked"), true);

  // Reconciliation enforces one-transaction-per-order claim guard
  const recon = fs.readFileSync(path.join(ROOT, "src/lib/reconciliation.server.ts"), "utf8");
  assert.equal(recon.includes('.neq("match_result", "VERIFIED")'), true);
  assert.equal(recon.includes("Satu transaksi mutasi hanya boleh digunakan untuk satu pesanan"), true);

  // Webhook delivery validates SSRF and blocks redirects
  const wh = fs.readFileSync(path.join(ROOT, "src/lib/webhooks.server.ts"), "utf8");
  assert.equal(wh.includes('redirect: "error"'), true);
  assert.equal(wh.includes("validateWebhookUrl"), true);

  // Android Manifest & Network Security & OfflineQueue encryption
  const manifest = fs.readFileSync(path.join(ROOT, "android-app/app/src/main/AndroidManifest.xml"), "utf8");
  assert.equal(manifest.includes('android:allowBackup="false"'), true);
  assert.equal(manifest.includes('android:usesCleartextTraffic="false"'), true);
  assert.equal(manifest.includes("network_security_config"), true);

  const netSec = fs.readFileSync(
    path.join(ROOT, "android-app/app/src/main/res/xml/network_security_config.xml"),
    "utf8",
  );
  assert.equal(netSec.includes('cleartextTrafficPermitted="false"'), true);

  const queueKt = fs.readFileSync(
    path.join(ROOT, "android-app/app/src/main/java/id/qrisku/forwarder/OfflineQueue.kt"),
    "utf8",
  );
  assert.equal(queueKt.includes('put("license", "")'), true);
  assert.equal(queueKt.includes("KeystoreManager.encrypt(payload)"), true);
});

test("6. API Error Responses: never emit HTML error pages on /api/* endpoints", async () => {
  const errPage = loadTsServerModule("src/lib/error-page.ts");

  const apiRes = errPage.renderErrorResponse(
    new Request("https://example.com/api/public/app/login", { method: "POST" }),
  );
  assert.equal(apiRes.status, 500);
  assert.ok(apiRes.headers.get("content-type")?.includes("application/json"));
  const apiJson = await apiRes.json();
  assert.equal(apiJson.ok, false);
  assert.equal(typeof apiJson.error, "string");
  assert.equal(apiJson.error.includes("<html"), false);

  const webRes = errPage.renderErrorResponse(new Request("https://example.com/dashboard"));
  assert.equal(webRes.status, 500);
  assert.ok(webRes.headers.get("content-type")?.includes("text/html"));
  const html = await webRes.text();
  assert.ok(html.includes("<title>This page didn't load</title>"));
});
