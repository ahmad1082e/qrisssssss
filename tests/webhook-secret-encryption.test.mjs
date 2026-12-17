/**
 * Tes enkripsi secret webhook di DB: roundtrip, legacy plaintext,
 * kunci hilang/salah, kompatibilitas TS <-> script cron, dan migrasi
 * baris plaintext. Tanpa jaringan dan tanpa secret asli.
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

function loadTsModule(relPath) {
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
  const fn = vm.runInThisContext(
    `(function(exports, require, module, __filename, __dirname) { ${outputText}\n})`,
  );
  fn(mod.exports, require, mod, fullPath, path.dirname(fullPath));
  return mod.exports;
}

const KEY_A = "kunci-tes-a-minimal-16-karakter";
const KEY_B = "kunci-tes-b-minimal-16-karakter";

function setKey(value) {
  delete process.env.SESSION_SECRET;
  delete process.env.CHECKOUT_TOKEN_SECRET;
  if (value === null) delete process.env.WEBHOOK_SECRET_ENCRYPTION_KEY;
  else process.env.WEBHOOK_SECRET_ENCRYPTION_KEY = value;
}

setKey(KEY_A);
const tsMod = loadTsModule("src/lib/webhook-secret.server.ts");
const mjsMod = await import("../scripts/_webhook-secret.mjs");
const migration = await import("../scripts/falyzx-encrypt-webhook-secrets.mjs");

test("roundtrip TS: terenkripsi, tidak memuat plaintext, iv acak, idempoten", () => {
  setKey(KEY_A);
  const plain = "0123456789abcdef0123456789abcdef0123456789abcdef";
  const enc1 = tsMod.encryptWebhookSecretForStorage(plain);
  const enc2 = tsMod.encryptWebhookSecretForStorage(plain);
  assert.ok(enc1.startsWith("enc:v1:"));
  assert.ok(!enc1.includes(plain));
  assert.notEqual(enc1, enc2);
  assert.equal(tsMod.decryptWebhookSecret(enc1), plain);
  assert.equal(tsMod.decryptWebhookSecret(enc2), plain);
  assert.equal(tsMod.encryptWebhookSecretForStorage(enc1), enc1);
  assert.equal(tsMod.isEncryptedWebhookSecret(enc1), true);
  assert.equal(tsMod.webhookSecretEncryptionConfigured(), true);
});

test("legacy plaintext tetap terbaca; kosong tetap kosong", () => {
  setKey(KEY_A);
  assert.equal(tsMod.decryptWebhookSecret("secret-lama-plaintext"), "secret-lama-plaintext");
  assert.equal(tsMod.decryptWebhookSecret(""), "");
  assert.equal(tsMod.decryptWebhookSecret(null), "");
  assert.equal(tsMod.decryptWebhookSecret(undefined), "");
  assert.equal(tsMod.encryptWebhookSecretForStorage(""), "");
});

test("tanpa kunci: perilaku lama plaintext; nilai enc tidak bisa dibuka (null)", () => {
  setKey(KEY_A);
  const enc = tsMod.encryptWebhookSecretForStorage("secret-rahasia-merchant");
  setKey(null);
  assert.equal(tsMod.webhookSecretEncryptionConfigured(), false);
  assert.equal(tsMod.encryptWebhookSecretForStorage("secret-baru"), "secret-baru");
  assert.equal(tsMod.decryptWebhookSecret(enc), null);
  // Plaintext lama tetap jalan tanpa kunci.
  assert.equal(tsMod.decryptWebhookSecret("secret-lama"), "secret-lama");
});

test("kunci salah: dekripsi gagal jadi null, bukan ciphertext", () => {
  setKey(KEY_A);
  const enc = tsMod.encryptWebhookSecretForStorage("secret-rahasia-merchant");
  setKey(KEY_B);
  assert.equal(tsMod.decryptWebhookSecret(enc), null);
  setKey(KEY_A);
  assert.equal(tsMod.decryptWebhookSecret(enc), "secret-rahasia-merchant");
});

test("fallback SESSION_SECRET dipakai bila kunci khusus kosong", () => {
  setKey(null);
  process.env.SESSION_SECRET = KEY_A;
  const enc = tsMod.encryptWebhookSecretForStorage("secret-fallback");
  assert.ok(enc.startsWith("enc:v1:"));
  setKey(KEY_A);
  assert.equal(tsMod.decryptWebhookSecret(enc), "secret-fallback");
});

test("kompatibilitas silang TS <-> script cron (.mjs)", () => {
  setKey(KEY_A);
  const fromTs = tsMod.encryptWebhookSecretForStorage("secret-silang-satu");
  assert.equal(mjsMod.decryptWebhookSecret(fromTs), "secret-silang-satu");
  const fromMjs = mjsMod.encryptWebhookSecretForStorage("secret-silang-dua");
  assert.equal(tsMod.decryptWebhookSecret(fromMjs), "secret-silang-dua");
  assert.equal(mjsMod.decryptWebhookSecret("plaintext-lama"), "plaintext-lama");
  assert.equal(mjsMod.decryptWebhookSecret(""), "");
});

test("migrasi dry-run: hitungan benar, tidak menulis", async () => {
  setKey(KEY_A);
  const already = mjsMod.encryptWebhookSecretForStorage("sudah-terenkripsi");
  const calls = [];
  const rest = async (pathname, init = {}) => {
    calls.push({ pathname, init });
    return {
      ok: true,
      status: 200,
      json: async () => [
        { id: "aaa", webhook_secret: "plaintext-satu" },
        { id: "bbb", webhook_secret: already },
        { id: "ccc", webhook_secret: "plaintext-dua" },
      ],
      text: async () => "",
    };
  };
  const result = await migration.runEncryptWebhookSecrets({ dryRun: true, rest });
  assert.deepEqual(result, { total: 3, alreadyEncrypted: 1, plaintext: 2, encrypted: 0 });
  assert.equal(calls.filter((c) => c.init.method === "PATCH").length, 0);
});

test("migrasi --apply: hanya plaintext yang di-PATCH dan bisa dibuka lagi", async () => {
  setKey(KEY_A);
  const already = mjsMod.encryptWebhookSecretForStorage("sudah-terenkripsi");
  const patches = [];
  const rest = async (pathname, init = {}) => {
    if (init.method === "PATCH") {
      patches.push({ pathname, body: JSON.parse(init.body) });
      return { ok: true, status: 204, json: async () => null, text: async () => "" };
    }
    return {
      ok: true,
      status: 200,
      json: async () => [
        { id: "aaa", webhook_secret: "plaintext-satu" },
        { id: "bbb", webhook_secret: already },
      ],
      text: async () => "",
    };
  };
  const result = await migration.runEncryptWebhookSecrets({ dryRun: false, rest });
  assert.deepEqual(result, { total: 2, alreadyEncrypted: 1, plaintext: 1, encrypted: 1 });
  assert.equal(patches.length, 1);
  assert.ok(patches[0].pathname.includes("id=eq.aaa"));
  assert.ok(patches[0].body.webhook_secret.startsWith("enc:v1:"));
  assert.equal(mjsMod.decryptWebhookSecret(patches[0].body.webhook_secret), "plaintext-satu");
});

test("migrasi tanpa kunci: throw dan tidak membaca/menulis", async () => {
  setKey(null);
  let called = false;
  const rest = async () => {
    called = true;
    throw new Error("tidak boleh dipanggil");
  };
  await assert.rejects(
    () => migration.runEncryptWebhookSecrets({ dryRun: false, rest }),
    /Kunci enkripsi server belum terkonfigurasi/,
  );
  assert.equal(called, false);
  setKey(KEY_A);
});

test("pemanggil memakai dekripsi dan tidak menandatangani ciphertext", () => {
  const webhooks = fs.readFileSync(path.join(ROOT, "src/lib/webhooks.server.ts"), "utf8");
  assert.ok(webhooks.includes("decryptWebhookSecret(key.webhook_secret)"));
  assert.ok(webhooks.includes("secret === null"));

  const dashboard = fs.readFileSync(path.join(ROOT, "src/lib/dashboard.functions.ts"), "utf8");
  assert.ok(dashboard.includes("encryptWebhookSecretForStorage(newSecret)"));
  assert.ok(dashboard.includes("decryptWebhookSecret(key.webhook_secret)"));
  assert.ok(!dashboard.includes("maskSecretValue(key.webhook_secret"));

  const worker = fs.readFileSync(path.join(ROOT, "scripts/falyzx-webhook-worker.mjs"), "utf8");
  assert.ok(worker.includes('from "./_webhook-secret.mjs"'));
  assert.ok(worker.includes("decryptWebhookSecret("));
  assert.ok(worker.includes("secret === null"));
});
