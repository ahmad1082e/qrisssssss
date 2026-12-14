/**
 * Tahap 3 upgrade: perangkat + heartbeat + realtime.
 * Logika murni device-shared + regresi pola pada source/migration/APK.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const {
  DEVICE_ONLINE_THRESHOLD_MINUTES,
  devicePresence,
  isDeviceOnline,
  maskDeviceId,
  validateHeartbeatPayload,
  decideDeviceAccess,
  buildHeartbeatRow,
  createRealtimeDedupe,
  realtimeBackoffDelayMs,
} = await import("../src/lib/device-shared.ts");

const root = path.join(import.meta.dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const NOW = new Date("2026-12-13T13:00:00.000Z");
const minutesAgo = (m) => new Date(NOW.getTime() - m * 60_000).toISOString();

test("ambang online: heartbeat 15 menit berkala, online sampai 20 menit", () => {
  assert.equal(DEVICE_ONLINE_THRESHOLD_MINUTES, 20);
  assert.equal(devicePresence({ lastSeenAt: minutesAgo(0), revokedAt: null }, NOW), "online");
  assert.equal(devicePresence({ lastSeenAt: minutesAgo(15), revokedAt: null }, NOW), "online");
  assert.equal(devicePresence({ lastSeenAt: minutesAgo(20), revokedAt: null }, NOW), "online");
  assert.equal(devicePresence({ lastSeenAt: minutesAgo(21), revokedAt: null }, NOW), "offline");
  assert.equal(devicePresence({ lastSeenAt: null, revokedAt: null }, NOW), "unknown");
  assert.equal(
    devicePresence({ lastSeenAt: minutesAgo(1), revokedAt: minutesAgo(0) }, NOW),
    "revoked",
  );
  assert.equal(isDeviceOnline({ lastSeenAt: minutesAgo(5), revokedAt: null }, NOW), true);
  assert.equal(isDeviceOnline({ lastSeenAt: minutesAgo(5), revokedAt: minutesAgo(1) }, NOW), false);
});

test("masking device id hanya awal dan akhir", () => {
  assert.equal(maskDeviceId("dev_0123456789abcdef01234567"), "dev_0123…4567");
  assert.equal(maskDeviceId(""), "-");
  assert.doesNotMatch(maskDeviceId("dev_0123456789abcdef01234567"), /89abcdef/);
});

test("validasi heartbeat: payload APK lengkap diterima dan dinormalisasi", () => {
  const result = validateHeartbeatPayload({
    device_id: "dev_0123456789abcdef01234567",
    device_name: "  Samsung SM-A145F  ",
    apk_version: "v2.3.6",
    notification_permission: true,
    monitored_app_count: 3,
    pending_queue_count: 0,
  });
  assert.equal(result.ok, true);
  assert.equal(result.value.deviceName, "Samsung SM-A145F");
  assert.equal(result.value.apkVersion, "2.3.6");
  assert.equal(result.value.monitoredAppCount, 3);
  assert.equal(result.value.pendingQueueCount, 0);
});

test("validasi heartbeat: field hilang jadi null, bukan angka karangan", () => {
  const result = validateHeartbeatPayload({ device_id: "dev_abc123" });
  assert.equal(result.ok, true);
  assert.equal(result.value.deviceName, null);
  assert.equal(result.value.notificationPermission, null);
  assert.equal(result.value.monitoredAppCount, null);
  assert.equal(result.value.pendingQueueCount, null);
});

test("validasi heartbeat: device_id dan hitungan tidak valid ditolak", () => {
  assert.equal(validateHeartbeatPayload({}).ok, false);
  assert.equal(validateHeartbeatPayload({ device_id: "ab" }).ok, false);
  assert.equal(validateHeartbeatPayload({ device_id: "dev id dengan spasi!" }).ok, false);
  assert.equal(
    validateHeartbeatPayload({ device_id: "dev_abc123", monitored_app_count: -1 }).ok,
    false,
  );
  assert.equal(
    validateHeartbeatPayload({ device_id: "dev_abc123", pending_queue_count: 1.5 }).ok,
    false,
  );
  assert.equal(
    validateHeartbeatPayload({ device_id: "dev_abc123", notification_permission: "ya" }).ok,
    false,
  );
  assert.equal(
    validateHeartbeatPayload({ device_id: "dev_abc123", apk_version: "2.3.6; DROP" }).ok,
    false,
  );
});

test("akses perangkat: hanya baris revoked yang menolak, tanpa baris tetap jalan", () => {
  assert.equal(decideDeviceAccess(null), "allow");
  assert.equal(decideDeviceAccess(undefined), "allow");
  assert.equal(decideDeviceAccess({ revoked_at: null }), "allow");
  assert.equal(decideDeviceAccess({ revoked_at: "2026-12-13T12:00:00.000Z" }), "revoked");
});

test("baris heartbeat memakai jam server dan tidak menghidupkan revoked", () => {
  const row = buildHeartbeatRow(
    "merchant-1",
    {
      deviceId: "dev_abc123",
      deviceName: "HP Kasir",
      apkVersion: "2.3.6",
      notificationPermission: true,
      monitoredAppCount: 2,
      pendingQueueCount: 1,
    },
    NOW,
  );
  assert.equal(row.merchant_id, "merchant-1");
  assert.equal(row.last_seen_at, NOW.toISOString());
  assert.equal(row.last_activity_at, NOW.toISOString());
  assert.equal("revoked_at" in row, false);
});

test("dedupe realtime: event sama diabaikan, perubahan berikutnya diproses", () => {
  const dedupe = createRealtimeDedupe();
  const event = {
    table: "invoices",
    eventType: "UPDATE",
    id: "inv-1",
    updatedAt: "2026-12-13T13:00:00.000Z",
  };
  assert.equal(dedupe.shouldProcess(event), true);
  assert.equal(dedupe.shouldProcess(event), false);
  assert.equal(
    dedupe.shouldProcess({ ...event, updatedAt: "2026-12-13T13:01:00.000Z" }),
    true,
  );
  assert.equal(dedupe.shouldProcess({ ...event, id: "inv-2" }), true);
  assert.equal(dedupe.shouldProcess({ table: "invoices", eventType: "UPDATE" }), true);
});

test("backoff reconnect realtime berlipat dan dibatasi 30 detik", () => {
  assert.equal(realtimeBackoffDelayMs(0), 1000);
  assert.equal(realtimeBackoffDelayMs(1), 2000);
  assert.equal(realtimeBackoffDelayMs(2), 4000);
  assert.equal(realtimeBackoffDelayMs(10), 30_000);
  assert.equal(realtimeBackoffDelayMs(-3), 1000);
});

test("migration perangkat: unik per merchant, RLS server-only", () => {
  const sql = read("supabase/migrations/20261213040000_devices.sql");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.devices/);
  assert.match(sql, /UNIQUE \(merchant_id, device_id\)/);
  assert.match(sql, /revoked_at timestamptz/);
  assert.match(sql, /REVOKE ALL ON public\.devices FROM authenticated/);
  assert.match(sql, /GRANT ALL ON public\.devices TO service_role/);
  assert.doesNotMatch(sql, /GRANT SELECT ON public\.devices TO authenticated/);
});

test("ingest: heartbeat tercatat, revoked ditolak, tanpa baris tetap jalan", () => {
  const ingest = read("src/routes/api/public/ingest/notification.ts");
  assert.match(ingest, /handleDeviceSignal/);
  assert.match(ingest, /recordDeviceHeartbeat/);
  assert.match(ingest, /checkDeviceAccess/);
  assert.match(ingest, /DEVICE_REVOKED/);
  assert.match(ingest, /not_recorded_migration_pending/);
  const server = read("src/lib/devices.server.ts");
  assert.match(server, /onConflict: "merchant_id,device_id"/);
  assert.match(server, /decideDeviceAccess\(data\) === "revoked"/);
  assert.match(server, /isDevicesTableMissing/);
});

test("halaman perangkat: keadaan jujur, konfirmasi, audit, menu HP tetap 5", () => {
  const page = read("src/routes/_authenticated/dashboard.devices.tsx");
  assert.match(page, /Fitur perangkat belum aktif/);
  assert.match(page, /20261213040000_devices\.sql/);
  assert.match(page, /Belum ada perangkat tercatat/);
  assert.match(page, /Putuskan akses/);
  assert.match(page, /deviceIdMasked/);
  assert.doesNotMatch(page, /device\.deviceId[^M]/);
  const fns = read("src/lib/devices.functions.ts");
  assert.match(fns, /action: "device_disconnected"/);
  assert.match(fns, /action: "device_restored"/);
  const layout = read("src/routes/_authenticated/dashboard.tsx");
  assert.match(layout, /\/dashboard\/devices/);
  // Spesifikasi final: nav utama Mode Sederhana + menu bawah HP tepat 5
  // (Beranda, Transaksi, Buat Tagihan, Aplikasi Android, Integrasi).
  const primaryNav = layout.match(/const PRIMARY_NAV = \[([\s\S]*?)\] as const;/)[1];
  assert.equal((primaryNav.match(/to:/g) ?? []).length, 5);
  for (const route of [
    "/dashboard/transactions",
    "/dashboard/create-invoice",
    "/dashboard/devices",
    "/dashboard/integrations",
  ]) {
    assert.ok(primaryNav.includes(route), `nav utama harus memuat ${route}`);
  }
});

test("realtime terfilter merchant, dedupe, backoff, indikator; tanpa langganan log", () => {
  const hook = read("src/hooks/use-merchant-realtime.ts");
  assert.match(hook, /filter: `merchant_id=eq\.\$\{merchantId\}`/);
  assert.match(hook, /createRealtimeDedupe/);
  assert.match(hook, /realtimeBackoffDelayMs/);
  for (const page of [
    "src/routes/_authenticated/dashboard.index.tsx",
    "src/routes/_authenticated/dashboard.transactions.tsx",
  ]) {
    const source = read(page);
    assert.match(source, /useMerchantInvoiceRealtime/);
    assert.match(source, /<RealtimeStatus/);
    assert.doesNotMatch(source, /postgres_changes/);
    // Polling penopang tetap ada.
    assert.match(source, /refetchInterval: 30_000/);
  }
});

test("APK v2.3.8: heartbeat lengkap, sinkronisasi jujur, pilihan manual utuh", () => {
  const gradle = read("android-app/app/build.gradle.kts");
  assert.match(gradle, /versionCode = 22/);
  assert.match(gradle, /versionName = "2\.3\.8"/);
  assert.match(gradle, /applicationId = "id\.qrisku\.forwarder"/);
  const appVersion = read("src/lib/appVersion.ts");
  assert.match(appVersion, /APP_VERSION = "2\.3\.8"/);
  assert.match(appVersion, /APP_VERSION_CODE = 22/);

  const deviceManager = read(
    "android-app/app/src/main/java/id/qrisku/forwarder/DeviceManager.kt",
  );
  for (const field of [
    "device_name",
    "apk_version",
    "notification_permission",
    "monitored_app_count",
    "pending_queue_count",
  ]) {
    assert.match(deviceManager, new RegExp(`"${field}"`));
  }
  assert.match(deviceManager, /applyDeviceStatus/);
  assert.doesNotMatch(deviceManager, /getImei|TelephonyManager|getDeviceId\(\)\s*as/);

  const delivery = read(
    "android-app/app/src/main/java/id/qrisku/forwarder/NotificationDeliveryManager.kt",
  );
  assert.match(delivery, /putDeviceTelemetry/);
  assert.match(delivery, /deviceStatus == "revoked"/);

  const main = read("android-app/app/src/main/java/id/qrisku/forwarder/MainActivity.kt");
  assert.match(main, /reportDeviceHeartbeat\(force = true\)/);
  assert.match(main, /device_sync_migration_pending/);
  const strings = read("android-app/app/src/main/res/values/strings.xml");
  assert.match(strings, /device_sync_recorded/);
  assert.match(strings, /device_sync_revoked/);

  // Pemilihan aplikasi manual v2.3.5 tidak diubah tahap ini:
  // heartbeat hanya membaca jumlah pilihan yang sudah ada.
  assert.match(deviceManager, /Prefs\.getPackages\(context\)\.size/);
});
