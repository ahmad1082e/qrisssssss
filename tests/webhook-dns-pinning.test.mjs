/**
 * Unit tests for DNS Pinning (anti DNS-rebinding TOCTOU) in both
 * server helpers and background worker.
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

const sec = loadTsModule("src/lib/security-helpers.server.ts");

test("1. Server: validateWebhookUrl with literal IP and skipDnsLookup", async () => {
  const res = await sec.validateWebhookUrl("https://1.1.1.1/webhook", { skipDnsLookup: true });
  assert.equal(res.safe, true);
  assert.deepEqual(res.addresses, [{ address: "1.1.1.1", family: 4 }]);
});

test("2. Server: createPinnedLookup returns pinned addresses regardless of hostname", async () => {
  const addresses = [{ address: "1.1.1.1", family: 4 }, { address: "1.0.0.1", family: 4 }];
  const lookup = sec.createPinnedLookup(addresses);
  
  // Test single result mode
  let callCount = 0;
  lookup("anything.com", {}, (err, address, family) => {
    assert.equal(err, null);
    assert.equal(address, "1.1.1.1");
    assert.equal(family, 4);
    callCount++;
  });
  assert.equal(callCount, 1);

  // Test all results mode
  callCount = 0;
  lookup("anything.com", { all: true }, (err, results) => {
    assert.equal(err, null);
    assert.deepEqual(results, addresses);
    callCount++;
  });
  assert.equal(callCount, 1);

  // Error case: empty addresses
  const emptyLookup = sec.createPinnedLookup([]);
  emptyLookup("test.com", {}, (err) => {
    assert.ok(err instanceof Error);
    assert.equal(err.message, "Alamat IP terpaku kosong.");
  });
});

test("3. Server: pinnedHttpsPost enforces security boundaries", async () => {
  // Empty addresses
  await assert.rejects(
    sec.pinnedHttpsPost("https://example.com", [], { headers: {}, body: "" }),
    /Daftar alamat IP terpaku tidak boleh kosong/
  );

  // Private address
  await assert.rejects(
    sec.pinnedHttpsPost("https://example.com", [{ address: "127.0.0.1", family: 4 }], { headers: {}, body: "" }),
    /rentang privat\/lokal/
  );

  // Mixed public and private
  await assert.rejects(
    sec.pinnedHttpsPost("https://example.com", [
      { address: "1.1.1.1", family: 4 },
      { address: "169.254.169.254", family: 4 }
    ], { headers: {}, body: "" }),
    /rentang privat\/lokal/
  );

  // Non-HTTPS
  await assert.rejects(
    sec.pinnedHttpsPost("http://1.1.1.1/hook", [{ address: "1.1.1.1", family: 4 }], { headers: {}, body: "" }),
    /protokol https/
  );
});

test("4. Worker: isPrivateOrReservedIp covers extended ranges", async () => {
  const worker = await import("../scripts/falyzx-webhook-worker.mjs");
  
  // IPv4 reserved/private
  assert.equal(worker.isPrivateOrReservedIp("192.0.2.1"), true);
  assert.equal(worker.isPrivateOrReservedIp("198.51.100.1"), true);
  assert.equal(worker.isPrivateOrReservedIp("198.18.0.1"), true);
  assert.equal(worker.isPrivateOrReservedIp("100.64.0.1"), true);
  
  // IPv6 variations
  assert.equal(worker.isPrivateOrReservedIp("::ffff:7f00:1"), true); // 127.0.0.1
  assert.equal(worker.isPrivateOrReservedIp("fe90::1"), true);
  assert.equal(worker.isPrivateOrReservedIp("fd00::1"), true);
  
  // Public
  assert.equal(worker.isPrivateOrReservedIp("8.8.8.8"), false);
});

test("5. Worker: validateTargetUrl and pinnedHttpsPost security", async () => {
  const worker = await import("../scripts/falyzx-webhook-worker.mjs");

  // validateTargetUrl returns addresses for literal IP
  const res = await worker.validateTargetUrl("https://1.1.1.1/hook");
  assert.equal(res.safe, true);
  assert.deepEqual(res.addresses, [{ address: "1.1.1.1", family: 4 }]);

  // pinnedHttpsPost rejects private addresses
  await assert.rejects(
    worker.pinnedHttpsPost("https://example.com", [{ address: "10.0.0.1", family: 4 }], { headers: {}, body: "" }),
    /rentang privat\/lokal/
  );
});

test("6. Code Content Integrity: pinnedHttpsPost adoption", () => {
  const serverCode = fs.readFileSync(path.join(ROOT, "src/lib/webhooks.server.ts"), "utf8");
  assert.ok(serverCode.includes("pinnedHttpsPost"), "webhooks.server.ts must use pinnedHttpsPost");
  assert.ok(!serverCode.includes("fetch(key.webhook_url"), "webhooks.server.ts must NOT use native fetch on target_url");
  assert.ok(serverCode.includes("export async function deliverInvoiceWebhook"), "deliverInvoiceWebhook function must be restored");

  const workerCode = fs.readFileSync(path.join(ROOT, "scripts/falyzx-webhook-worker.mjs"), "utf8");
  assert.ok(workerCode.includes("pinnedHttpsPost"), "worker must use pinnedHttpsPost");
  assert.ok(!workerCode.includes("fetch(row.target_url"), "worker must NOT use native fetch on target_url");
});
