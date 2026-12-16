/**
 * Tes retensi teks mentah notifikasi: logika murni + rest palsu,
 * tanpa jaringan dan tanpa secret asli.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const retention = await import("../scripts/falyzx-notification-retention.mjs");

test("retensi 90 hari: cutoff tepat 90 hari sebelum sekarang", () => {
  assert.equal(retention.RETENTION_DAYS, 90);
  const now = new Date("2026-12-16T08:30:00.000Z");
  assert.equal(retention.retentionCutoffIso(now), "2026-09-17T08:30:00.000Z");
});

test("baris audit AUDIT_* dipertahankan, sumber lain boleh di-redact", () => {
  assert.equal(retention.isRedactableSource("AUDIT_RECONCILIATION"), false);
  assert.equal(retention.isRedactableSource("AUDIT_PAYMENT_SETTLED"), false);
  assert.equal(retention.isRedactableSource("com.dana"), true);
  assert.equal(retention.isRedactableSource("TELEGRAM"), true);
  assert.equal(retention.isRedactableSource(""), true);
});

test("query kandidat: hanya yang tua, belum di-redact, bukan audit", () => {
  const query = retention.buildCandidateQuery("2026-09-17T08:30:00.000Z");
  const params = new URLSearchParams(query.split("?")[1]);
  assert.equal(params.get("select"), "id");
  assert.equal(params.get("created_at"), "lt.2026-09-17T08:30:00.000Z");
  assert.equal(params.get("raw_text"), `neq.${retention.REDACTED_TEXT}`);
  assert.equal(params.get("source"), "not.like.AUDIT_*");
  assert.equal(params.get("limit"), "500");
});

test("runRetention me-redact per batch lalu berhenti saat kandidat habis", async () => {
  const calls = [];
  let gets = 0;
  const rest = async (pathname, init = {}) => {
    calls.push({ pathname, init });
    if (!init.method) {
      gets += 1;
      const rows = gets === 1 ? [{ id: "aaa" }, { id: "bbb" }] : [];
      return { ok: true, status: 200, json: async () => rows, text: async () => "" };
    }
    return { ok: true, status: 204, json: async () => null, text: async () => "" };
  };

  const result = await retention.runRetention({
    now: new Date("2026-12-16T08:30:00.000Z"),
    rest,
  });
  assert.equal(result.redacted, 2);
  assert.equal(result.batches, 1);
  assert.equal(result.candidates, 2);
  assert.equal(result.cutoff, "2026-09-17T08:30:00.000Z");

  const patch = calls.find((c) => c.init.method === "PATCH");
  assert.ok(patch.pathname.includes("id=in.(aaa,bbb)"));
  assert.deepEqual(JSON.parse(patch.init.body), { raw_text: retention.REDACTED_TEXT });
});

test("dry-run hanya menghitung, tidak ada PATCH", async () => {
  const methods = [];
  const rest = async (_pathname, init = {}) => {
    methods.push(init.method || "GET");
    return {
      ok: true,
      status: 200,
      json: async () => [{ id: "aaa" }, { id: "bbb" }, { id: "ccc" }],
      text: async () => "",
    };
  };
  const result = await retention.runRetention({ dryRun: true, rest });
  assert.equal(result.dryRun, true);
  assert.equal(result.candidates, 3);
  assert.equal(result.redacted, 0);
  assert.deepEqual(methods, ["GET"]);
});

test("runRetention melempar error bila Supabase menolak", async () => {
  const rest = async () => ({
    ok: false,
    status: 500,
    json: async () => null,
    text: async () => "gagal",
  });
  await assert.rejects(() => retention.runRetention({ rest }), /HTTP 500/);
});

test("install ops memasang cron retensi harian dan dry-run verifikasi", () => {
  const install = fs.readFileSync(path.join(ROOT, "scripts/falyzx-install-ops.sh"), "utf8");
  assert.ok(install.includes("47 2 * * *"));
  assert.ok(install.includes("falyzx-notification-retention.mjs"));
  assert.ok(install.includes("falyzx-notification-retention.mjs --dry-run"));
  assert.ok(install.includes("/var/log/falyzx-notification-retention.log"));
});
