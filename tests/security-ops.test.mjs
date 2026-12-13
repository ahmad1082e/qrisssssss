/**
 * Tes operasional keamanan: backup logis, riwayat status sungguhan, dan
 * antrean webhook keluar (outbox). Hanya logika murni + file sementara,
 * tanpa jaringan dan tanpa secret asli.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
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

test("1. Riwayat status: kosong = null, ringkasan dihitung dari data tercatat saja", () => {
  const history = loadTsModule("src/lib/status-history.ts");
  assert.equal(history.summarizeStatusHistory([]), null);
  assert.deepEqual(history.parseStatusHistory("bukan json\n\n{\"ts\":\"x\"}"), []);

  const text = [
    JSON.stringify({
      ts: "2026-12-13T00:00:00.000Z",
      overall: "OPERATIONAL",
      services: { website: { status: "OPERATIONAL", latencyMs: 40 } },
    }),
    JSON.stringify({
      ts: "2026-12-13T00:05:00.000Z",
      overall: "MAJOR_OUTAGE",
      services: { website: { status: "MAJOR_OUTAGE", latencyMs: 9000 } },
    }),
    "baris rusak {",
    JSON.stringify({
      ts: "2026-12-13T00:10:00.000Z",
      overall: "DEGRADED",
      services: { website: { status: "DEGRADED", latencyMs: 800 } },
    }),
  ].join("\n");

  const summary = history.summarizeStatusHistory(history.parseStatusHistory(text));
  assert.equal(summary.checks, 3);
  assert.equal(summary.since, "2026-12-13T00:00:00.000Z");
  assert.equal(summary.until, "2026-12-13T00:10:00.000Z");
  // 2 dari 3 pengecekan merespons (OPERATIONAL + DEGRADED).
  assert.equal(summary.respondingPercent, 66.7);
  assert.deepEqual(summary.perService, [
    { id: "website", checks: 3, respondingPercent: 66.7 },
  ]);
  assert.equal(summary.recentProblems.length, 2);
  assert.equal(summary.recentProblems[0].overall, "DEGRADED");
});

test("2. Probe status: overall adalah status terburuk yang terukur", async () => {
  const probe = await import("../scripts/falyzx-status-probe.mjs");
  assert.equal(probe.worstStatus(["OPERATIONAL", "OPERATIONAL"]), "OPERATIONAL");
  assert.equal(probe.worstStatus(["OPERATIONAL", "DEGRADED"]), "DEGRADED");
  assert.equal(probe.worstStatus(["DEGRADED", "MAJOR_OUTAGE"]), "MAJOR_OUTAGE");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "falyzx-history-"));
  const file = path.join(dir, "status-history.jsonl");
  probe.appendHistoryEntry(file, {
    ts: new Date().toISOString(),
    overall: "OPERATIONAL",
    services: { website: { status: "OPERATIONAL", latencyMs: 12 } },
  });
  const lines = fs.readFileSync(file, "utf8").trim().split("\n");
  assert.equal(lines.length, 1);
  assert.equal(JSON.parse(lines[0]).overall, "OPERATIONAL");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("3. Backup: file terkompresi bisa di-parse ulang dan baris terhitung", async () => {
  const backup = await import("../scripts/falyzx-backup.mjs");
  assert.ok(backup.BACKUP_TABLES.includes("invoices"));
  assert.ok(backup.BACKUP_TABLES.includes("merchants"));
  assert.equal(backup.RETENTION_DAYS, 14);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "falyzx-backup-"));
  const zlib = await import("node:zlib");
  const file = path.join(dir, "falyzx-backup-test.json.gz");
  fs.writeFileSync(
    file,
    zlib.gzipSync(
      JSON.stringify({
        format: "falyzx-logical-backup-v1",
        exported_at: "2026-12-13T02:17:00.000Z",
        skipped_tables: ["webhook_outbox"],
        tables: { merchants: [{ id: "a" }], invoices: [{ id: "1" }, { id: "2" }] },
      }),
    ),
    { mode: 0o600 },
  );
  const result = backup.verifyBackup(file);
  assert.deepEqual(result.counts, { merchants: 1, invoices: 2 });
  assert.deepEqual(result.skipped, ["webhook_outbox"]);
  assert.throws(() => backup.verifyBackup(path.join(dir, "tidak-ada.json.gz")));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("4. Outbox webhook: backoff worker sama dengan jadwal di webhooks.server.ts", async () => {
  const worker = await import("../scripts/falyzx-webhook-worker.mjs");
  assert.deepEqual(worker.BACKOFF_MINUTES, [1, 5, 15, 60, 240, 720, 1440]);
  assert.equal(worker.MAX_ATTEMPTS, 8);
  assert.equal(worker.nextAttemptDelayMinutes(1), 1);
  assert.equal(worker.nextAttemptDelayMinutes(4), 60);
  assert.equal(worker.nextAttemptDelayMinutes(99), 1440);

  const webhooks = fs.readFileSync(path.join(ROOT, "src/lib/webhooks.server.ts"), "utf8");
  assert.ok(webhooks.includes("[1, 5, 15, 60, 240, 720, 1440]"));
  assert.ok(webhooks.includes('from("webhook_outbox")'));
  // Payload/header lama tidak berubah.
  assert.ok(webhooks.includes('"x-factqris-signature": signature'));
  assert.ok(webhooks.includes('"x-factqris-event": event'));
  assert.ok(webhooks.includes('redirect: "error"'));

  // SSRF check worker menolak target internal sebelum kirim ulang.
  assert.equal(worker.isPrivateOrReservedIp("127.0.0.1"), true);
  assert.equal(worker.isPrivateOrReservedIp("10.0.0.5"), true);
  assert.equal(worker.isPrivateOrReservedIp("8.8.8.8"), false);
  assert.equal((await worker.validateTargetUrl("http://example.com/hook")).safe, false);
  assert.equal((await worker.validateTargetUrl("https://localhost/hook")).safe, false);
  assert.equal((await worker.validateTargetUrl("https://127.0.0.1/hook")).safe, false);
});

test("5. Migration outbox: service_role saja, dedupe unik, kolom retry lengkap", () => {
  const migration = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261213000000_webhook_outbox.sql"),
    "utf8",
  );
  assert.ok(migration.includes("CREATE TABLE IF NOT EXISTS public.webhook_outbox"));
  assert.ok(migration.includes("dedupe_key text NOT NULL UNIQUE"));
  assert.ok(migration.includes("attempts integer"));
  assert.ok(migration.includes("next_attempt_at timestamptz"));
  assert.ok(migration.includes("last_error text"));
  assert.ok(migration.includes("REVOKE ALL ON public.webhook_outbox FROM anon"));
  assert.ok(migration.includes("REVOKE ALL ON public.webhook_outbox FROM authenticated"));
  assert.ok(migration.includes("GRANT ALL ON public.webhook_outbox TO service_role"));
  assert.ok(migration.includes("ENABLE ROW LEVEL SECURITY"));
});
