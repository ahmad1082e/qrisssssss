/**
 * Batch C Advanced Enterprise: simulator, backup, update,
 * observability, maintenance, merchant. Logika murni + pemeriksaan
 * statis isolasi merchant / tanpa secret pada query baru.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const {
  RELEASE_NOTES,
  compareVersions,
  deviceConnectivity,
  deviceUpdateState,
  isPlaygroundEndpoint,
  maintenancePhase,
  mergeBackupRuns,
  parseBackupIndex,
  sanitizePlaygroundBody,
  summarizeLatency,
  validateMaintenanceWindow,
} = await import("../src/lib/ops-shared.ts");
const { can } = await import("../src/lib/team-shared.ts");

const NOW = new Date("2026-12-13T12:00:00Z");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("versi: banding semver dan status update perangkat", () => {
  assert.equal(compareVersions("2.3.6", "2.3.6"), 0);
  assert.equal(compareVersions("2.3.5", "2.3.6"), -1);
  assert.equal(compareVersions("2.3.10", "2.3.6"), 1);
  assert.equal(compareVersions("v2.4.0", "2.3.9"), 1);
  assert.equal(compareVersions("bukan-versi", "2.3.6"), null);
  assert.equal(deviceUpdateState("2.3.5", "2.3.6"), "outdated");
  assert.equal(deviceUpdateState("2.3.6", "2.3.6"), "current");
  assert.equal(deviceUpdateState(null, "2.3.6"), "unknown");
  assert.equal(deviceUpdateState("aneh", "2.3.6"), "unknown");
});

test("catatan rilis: v2.3.8 terbaru, urut menurun, tanpa versi karangan", () => {
  assert.equal(RELEASE_NOTES[0].version, "2.3.8");
  const versions = RELEASE_NOTES.map((r) => r.version);
  assert.deepEqual(versions, ["2.3.8", "2.3.7", "2.3.6", "2.3.5", "2.3.4", "2.3.3", "2.3.2"]);
  for (const release of RELEASE_NOTES) assert.ok(release.notes.length > 0);
});

test("maintenance: fase terjadwal/aktif/selesai/nonaktif", () => {
  const base = {
    id: "1",
    mode: "maintenance",
    title: "Pemeliharaan",
    message: "Sebentar saja",
    services: "Dashboard",
    startsAt: null,
    endsAt: null,
    isActive: true,
    updatedAt: NOW.toISOString(),
  };
  assert.equal(maintenancePhase(null, NOW), "inactive");
  assert.equal(maintenancePhase({ ...base, isActive: false }, NOW), "inactive");
  assert.equal(maintenancePhase(base, NOW), "active");
  assert.equal(
    maintenancePhase({ ...base, startsAt: "2026-12-13T13:00:00Z" }, NOW),
    "scheduled",
  );
  assert.equal(
    maintenancePhase(
      { ...base, startsAt: "2026-12-13T11:00:00Z", endsAt: "2026-12-13T13:00:00Z" },
      NOW,
    ),
    "active",
  );
  assert.equal(maintenancePhase({ ...base, endsAt: "2026-12-13T11:00:00Z" }, NOW), "ended");
  assert.equal(validateMaintenanceWindow(null, null), null);
  assert.ok(validateMaintenanceWindow("2026-12-13T13:00:00Z", "2026-12-13T12:00:00Z"));
  assert.ok(validateMaintenanceWindow("bukan-tanggal", null));
});

test("observability: latensi/error dari sampel, kosong = null (Belum diukur)", () => {
  assert.deepEqual(summarizeLatency([]), {
    samples: 0,
    averageMs: null,
    p95Ms: null,
    errorRatePercent: null,
  });
  const summary = summarizeLatency([
    { latencyMs: 100, status: 201 },
    { latencyMs: 200, status: 200 },
    { latencyMs: 300, status: 404 },
    { latencyMs: null, status: 500 },
  ]);
  assert.equal(summary.samples, 4);
  assert.equal(summary.averageMs, 200);
  assert.equal(summary.p95Ms, 300);
  assert.equal(summary.errorRatePercent, 50);
});

test("konektivitas perangkat: jendela heartbeat 15 menit", () => {
  assert.equal(deviceConnectivity("2026-12-13T11:50:00Z", null, NOW), "online");
  assert.equal(deviceConnectivity("2026-12-13T11:00:00Z", null, NOW), "offline");
  assert.equal(deviceConnectivity(null, null, NOW), "unknown");
  assert.equal(
    deviceConnectivity("2026-12-13T11:59:00Z", "2026-12-13T11:00:00Z", NOW),
    "revoked",
  );
});

test("indeks backup: parse aman, path dibuang, baris rusak dilewati", () => {
  const text = [
    JSON.stringify({
      exported_at: "2026-12-13T02:17:00Z",
      file: "/var/backups/falyzx/falyzx-backup-20261213.json.gz",
      size_bytes: 12345,
      counts: { invoices: 10, merchants: 2, jahat: "bukan angka" },
      skipped_tables: ["webhook_outbox"],
      verified: true,
    }),
    "baris rusak {",
    JSON.stringify({ exported_at: "bukan tanggal" }),
  ].join("\n");
  const runs = parseBackupIndex(text);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].fileName, "falyzx-backup-20261213.json.gz");
  assert.equal(runs[0].verified, true);
  assert.deepEqual(runs[0].tableCounts, { invoices: 10, merchants: 2 });
  assert.ok(!JSON.stringify(runs).includes("/var/backups"));
});

test("gabung riwayat backup: dedupe per file, verifikasi menang", () => {
  const a = parseBackupIndex(
    JSON.stringify({
      exported_at: "2026-12-13T02:17:00Z",
      file: "falyzx-backup-a.json.gz",
      counts: {},
      verified: null,
    }),
  );
  const b = [{ ...a[0], verified: true, source: "database" }];
  const merged = mergeBackupRuns(a, b);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].verified, true);
});

test("simulator: body dibersihkan dari secret, endpoint sandbox saja", () => {
  const clean = sanitizePlaygroundBody({
    amount: 50000,
    description: "Uji",
    api_key: "csk_live_rahasia",
    webhook_secret: "rahasia",
    nested: { token: "x" },
  });
  assert.deepEqual(clean, { amount: 50000, description: "Uji" });
  assert.equal(sanitizePlaygroundBody(null), null);
  assert.equal(sanitizePlaygroundBody([1, 2]), null);
  assert.equal(isPlaygroundEndpoint("/api/public/invoices"), true);
  assert.equal(isPlaygroundEndpoint("/api/sandbox/simulate"), true);
  assert.equal(isPlaygroundEndpoint("/api/public/app/login"), false);
});

test("permission backup: metadata global khusus admin global, bukan merchant", () => {
  assert.equal(can("owner", "backup.view"), true);
  assert.equal(can("admin", "backup.view"), false);
  assert.equal(can("developer", "backup.view"), false);
  assert.equal(can("finance", "backup.view"), false);
  assert.equal(can("viewer", "backup.view"), false);
  // Viewer tetap baca saja di semua permission tulis.
  for (const permission of [
    "transactions.write",
    "reports.export",
    "integrations.manage",
    "playground.use",
    "api_keys.manage",
    "settings.manage",
    "team.manage",
    "subscription.manage",
    "devices.manage",
    "support.write",
  ]) {
    assert.equal(can("viewer", permission), false, permission);
  }
});

test("isolasi merchant: query ops.server terfilter merchant_id, tanpa kolom secret", () => {
  const source = fs.readFileSync(path.join(root, "src/lib/ops.server.ts"), "utf8");
  // Setiap akses tabel merchant-scoped harus membawa filter merchant.
  for (const table of [
    "api_request_logs",
    "webhook_deliveries",
    "webhook_outbox",
    "notification_events",
    "invoices",
    "api_keys",
    "audit_logs",
  ]) {
    assert.ok(source.includes(table), `tabel ${table} dipakai`);
  }
  const merchantFilters = source.match(/\.eq\("merchant_id", merchant/g) ?? [];
  assert.ok(
    merchantFilters.length >= 8,
    `filter merchant_id ditemukan ${merchantFilters.length}, harus >= 8`,
  );
  // Tidak pernah memilih hash key / token telegram / isi backup.
  for (const forbidden of ["key_hash", "telegram_link_token", "qris_static\""]) {
    assert.ok(!source.includes(`select("${forbidden}`), forbidden);
  }
  assert.ok(!/\.select\("[^"]*key_hash/.test(source));
  // Ringkasan API hanya prefix, bukan key penuh.
  assert.ok(source.includes("key_prefix"));
});

test("migration Batch C: server-only dan degrade dicatat", () => {
  const sql = fs.readFileSync(
    path.join(root, "supabase/migrations/20261213090000_ops_batch_c.sql"),
    "utf8",
  );
  for (const table of ["api_request_logs", "backup_runs", "system_maintenance"]) {
    assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS public.${table}`), table);
    assert.ok(sql.includes(`REVOKE ALL ON public.${table} FROM anon`), table);
    assert.ok(sql.includes(`REVOKE ALL ON public.${table} FROM authenticated`), table);
    assert.ok(sql.includes(`GRANT ALL ON public.${table} TO service_role`), table);
  }
  assert.ok(sql.includes("environment = 'sandbox'"));
});

test("script backup: indeks metadata saja, tanpa isi backup", () => {
  const script = fs.readFileSync(path.join(root, "scripts/falyzx-backup.mjs"), "utf8");
  assert.ok(script.includes("backup-index.jsonl"));
  assert.ok(script.includes("verifyBackup(finalPath)"));
  const indexBlock = script.slice(script.indexOf("const indexEntry"));
  assert.ok(!indexBlock.slice(0, 600).includes("tables,"));
});
