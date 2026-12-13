import { dbError } from "@/lib/db-error";
import { readFile } from "node:fs/promises";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { APP_VERSION, APP_VERSION_CODE, MIN_SUPPORTED_APK_VERSION } from "@/lib/appVersion";
import { writeAuditLog } from "@/lib/audit.server";
import { auditActionLabel } from "@/lib/developer-shared";
import { listDevicesForMerchant } from "@/lib/devices.server";
import type { FullMerchant } from "@/lib/merchant.server";
import { getPublicMonitoringData } from "@/lib/monitoring.server";
import {
  BACKUP_CONFIG,
  RELEASE_NOTES,
  deviceConnectivity,
  deviceUpdateState,
  maintenancePhase,
  mergeBackupRuns,
  parseBackupIndex,
  sanitizePlaygroundBody,
  type SanitizedBody,
  summarizeLatency,
  type BackupRun,
  type LatencySummary,
  type MaintenanceMode,
  type MaintenancePhase,
  type MaintenanceRecord,
} from "@/lib/ops-shared";
import { can, type EffectiveRole } from "@/lib/team-shared";
import { isTableMissing, untypedTable } from "@/lib/untyped-db.server";

/**
 * Batch C operasional. Semua query merchant terfilter merchant_id
 * merchant efektif. Tabel baru (migration 20261213090000) degrade
 * gracefully: belum ada = available:false dengan alasan jujur.
 */

/* ---------- 1. API Simulator: riwayat persisten ---------- */

type ApiLogRow = {
  id: string;
  merchant_id: string;
  user_id: string;
  method: string;
  endpoint: string;
  environment: string;
  status: number;
  latency_ms: number | null;
  request_body: SanitizedBody | null;
  created_at: string;
};

const apiLogs = () => untypedTable<ApiLogRow>("api_request_logs");

export type PlaygroundHistoryItem = {
  id: string;
  method: string;
  endpoint: string;
  status: number;
  latencyMs: number | null;
  body: SanitizedBody | null;
  createdAt: string;
};

/** Catat satu request playground sandbox. Gagal diam-diam bila tabel belum ada. */
export async function recordPlaygroundRequest(input: {
  merchantId: string;
  userId: string;
  method: string;
  endpoint: string;
  status: number;
  latencyMs: number;
  body: unknown;
}): Promise<void> {
  try {
    const { error } = await apiLogs().insert({
      merchant_id: input.merchantId,
      user_id: input.userId,
      method: input.method,
      endpoint: input.endpoint.slice(0, 120),
      environment: "sandbox",
      status: input.status,
      latency_ms: Math.max(0, Math.round(input.latencyMs)),
      request_body: sanitizePlaygroundBody(input.body),
    });
    if (error && !isTableMissing(error)) {
      console.warn("[ops] Gagal mencatat riwayat playground:", error.message);
    }
  } catch {
    // Riwayat tidak boleh menggagalkan request playground itu sendiri.
  }
}

export async function listPlaygroundHistory(
  merchantId: string,
): Promise<{ available: boolean; items: PlaygroundHistoryItem[] }> {
  const { data, error } = await apiLogs()
    .select("id, method, endpoint, status, latency_ms, request_body, created_at")
    .eq("merchant_id", merchantId)
    .eq("environment", "sandbox")
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) {
    if (isTableMissing(error)) return { available: false, items: [] };
    throw dbError(error);
  }
  return {
    available: true,
    items: (data ?? []).map((row) => ({
      id: row.id,
      method: row.method,
      endpoint: row.endpoint,
      status: row.status,
      latencyMs: row.latency_ms,
      body: row.request_body,
      createdAt: row.created_at,
    })),
  };
}

/* ---------- 2. Backup & Recovery ---------- */

type BackupRunRow = {
  exported_at: string;
  file_name: string | null;
  size_bytes: number | null;
  table_counts: Record<string, number> | null;
  skipped_tables: string[] | null;
  verified: boolean | null;
};

export type BackupOverview = {
  /** Ada sumber riwayat yang terbaca (tabel dan/atau indeks file). */
  available: boolean;
  note: string | null;
  runs: BackupRun[];
  config: typeof BACKUP_CONFIG;
  restoreSteps: string[];
};

async function readBackupRunsTable(): Promise<BackupRun[] | null> {
  const { data, error } = await untypedTable<BackupRunRow>("backup_runs")
    .select("exported_at, file_name, size_bytes, table_counts, skipped_tables, verified")
    .order("exported_at", { ascending: false })
    .limit(30);
  if (error) {
    if (isTableMissing(error)) return null;
    throw dbError(error);
  }
  return (data ?? []).map((row) => ({
    exportedAt: row.exported_at,
    fileName: row.file_name,
    sizeBytes: row.size_bytes,
    tableCounts: row.table_counts ?? {},
    skippedTables: row.skipped_tables ?? [],
    verified: row.verified,
    source: "database" as const,
  }));
}

async function readBackupIndexFile(): Promise<BackupRun[] | null> {
  const indexFile =
    process.env["FALYZX_BACKUP_INDEX_FILE"]?.trim() || "/var/backups/falyzx/backup-index.jsonl";
  try {
    const text = await readFile(indexFile, "utf8");
    const tail = text.length > 1_000_000 ? text.slice(-1_000_000) : text;
    return parseBackupIndex(tail).slice(0, 30);
  } catch {
    return null;
  }
}

export async function getBackupOverview(): Promise<BackupOverview> {
  const [fromTable, fromIndex] = await Promise.all([readBackupRunsTable(), readBackupIndexFile()]);
  const runs = mergeBackupRuns(fromTable ?? [], fromIndex ?? []).slice(0, 30);
  const available = fromTable !== null || fromIndex !== null;
  return {
    available,
    note: available
      ? runs.length === 0
        ? "Sumber riwayat terbaca, tetapi belum ada backup tercatat. Backup pertama tercatat setelah cron harian berikutnya jalan."
        : null
      : "Riwayat backup belum bisa dibaca dari web. Indeks backup di server belum ada/terbaca dan tabel backup_runs belum tersedia (migration 20261213090000 belum dijalankan). Backup harian di server tetap jalan sesuai jadwal; halaman ini tidak menampilkan riwayat karangan.",
    runs,
    config: BACKUP_CONFIG,
    restoreSteps: [
      "Restore dilakukan admin di server, bukan dari halaman ini. Isi backup tidak pernah ditampilkan atau diunduh lewat web.",
      "Pastikan migration database sudah dijalankan dan akun pengguna (auth) sudah ada, karena backup logis tidak memuat skema dan akun login.",
      "Verifikasi file dulu di server: node scripts/falyzx-backup.mjs --verify <file-backup> — periksa jumlah baris per tabel masuk akal.",
      "Masukkan kembali baris per tabel lewat service role, mulai dari merchants dan profiles, lalu api_keys, invoices, notification_events, webhook_deliveries, user_roles, dan webhook_outbox bila ada.",
      "Setelah restore, periksa dashboard, buat satu tagihan sandbox, dan pastikan webhook terkirim sebelum membuka layanan lagi.",
    ],
  };
}

/* ---------- 3. Update Center ---------- */

export type UpdateCenterData = {
  latestVersion: string;
  latestVersionCode: number;
  minSupportedVersion: string;
  /** Endpoint publik yang dicek APK untuk tahu versi terbaru. */
  versionEndpoint: string;
  releaseNotes: typeof RELEASE_NOTES;
  devicesAvailable: boolean;
  devices: Array<{
    id: string;
    name: string | null;
    installedVersion: string | null;
    state: "current" | "outdated" | "unknown";
    lastSeenAt: string | null;
    revoked: boolean;
  }>;
  outdatedCount: number;
};

export async function getUpdateCenter(merchantId: string): Promise<UpdateCenterData> {
  const { available, devices } = await listDevicesForMerchant(merchantId);
  const items = devices.map((d) => ({
    id: d.id,
    name: d.deviceName,
    installedVersion: d.apkVersion,
    state: deviceUpdateState(d.apkVersion, APP_VERSION),
    lastSeenAt: d.lastSeenAt,
    revoked: Boolean(d.revokedAt),
  }));
  return {
    latestVersion: APP_VERSION,
    latestVersionCode: APP_VERSION_CODE,
    minSupportedVersion: MIN_SUPPORTED_APK_VERSION,
    versionEndpoint: "/api/public/app-version",
    releaseNotes: RELEASE_NOTES,
    devicesAvailable: available,
    devices: items,
    outdatedCount: items.filter((d) => d.state === "outdated" && !d.revoked).length,
  };
}

/* ---------- 4. Observability (per merchant + probe global) ---------- */

export type ObservabilityData = {
  windowDays: number;
  api: { available: boolean; summary: LatencySummary };
  webhook: {
    deliveries: number;
    succeeded: number;
    failed: number;
    successRatePercent: number | null;
    lastDeliveryAt: string | null;
  };
  queue:
    | {
        available: true;
        pending: number;
        processing: number;
        failed: number;
        dead: number;
        oldestPendingAt: string | null;
      }
    | { available: false; note: string };
  devices: {
    available: boolean;
    total: number;
    online: number;
    offline: number;
    revoked: number;
    unknown: number;
    pendingQueueTotal: number | null;
    outdatedCount: number;
  };
  sync: {
    lastNotificationAt: string | null;
    lastDeviceSeenAt: string | null;
  };
  probe: {
    averageLatencyMs: number | null;
    services: Array<{
      id: string;
      name: string;
      status: string;
      latencyMs: number | null;
      checkNote: string;
    }>;
    historyChecks: number | null;
    historyRespondingPercent: number | null;
  };
};

type OutboxRow = { status: string; created_at: string };

export async function getObservability(merchantId: string): Promise<ObservabilityData> {
  const windowDays = 7;
  const since = new Date(Date.now() - windowDays * 86_400_000).toISOString();
  const now = new Date();

  const [apiRows, deliveries, lastDelivery, outbox, deviceList, lastNotification, monitoring] =
    await Promise.all([
      apiLogs()
        .select("status, latency_ms")
        .eq("merchant_id", merchantId)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(1000),
      supabaseAdmin
        .from("webhook_deliveries")
        .select("succeeded")
        .eq("merchant_id", merchantId)
        .gte("created_at", since)
        .limit(1000),
      supabaseAdmin
        .from("webhook_deliveries")
        .select("created_at")
        .eq("merchant_id", merchantId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      untypedTable<OutboxRow>("webhook_outbox")
        .select("status, created_at")
        .eq("merchant_id", merchantId)
        .order("created_at", { ascending: true })
        .limit(1000),
      listDevicesForMerchant(merchantId),
      supabaseAdmin
        .from("notification_events")
        .select("created_at")
        .eq("merchant_id", merchantId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      getPublicMonitoringData(),
    ]);

  const apiAvailable = !apiRows.error;
  if (apiRows.error && !isTableMissing(apiRows.error)) throw new Error(apiRows.error.message);
  if (deliveries.error) throw new Error(deliveries.error.message);

  const deliveryRows = deliveries.data ?? [];
  const succeeded = deliveryRows.filter((d) => d.succeeded).length;

  let queue: ObservabilityData["queue"];
  if (outbox.error) {
    queue = {
      available: false,
      note: "Antrean webhook toko kamu belum bisa dibaca. Bila migration antrean webhook belum dijalankan, bagian ini belum terukur.",
    };
  } else {
    const rows = outbox.data ?? [];
    const count = (status: string) => rows.filter((r) => r.status === status).length;
    queue = {
      available: true,
      pending: count("PENDING"),
      processing: count("PROCESSING"),
      failed: count("FAILED"),
      dead: count("DEAD"),
      oldestPendingAt: rows.find((r) => r.status === "PENDING")?.created_at ?? null,
    };
  }

  const connectivity = deviceList.devices.map((d) =>
    deviceConnectivity(d.lastSeenAt, d.revokedAt, now),
  );
  const pendingValues = deviceList.devices
    .map((d) => d.pendingQueueCount)
    .filter((v): v is number => typeof v === "number");

  return {
    windowDays,
    api: {
      available: apiAvailable,
      summary: summarizeLatency(
        (apiRows.data ?? []).map((r) => ({ latencyMs: r.latency_ms, status: r.status })),
      ),
    },
    webhook: {
      deliveries: deliveryRows.length,
      succeeded,
      failed: deliveryRows.length - succeeded,
      successRatePercent:
        deliveryRows.length > 0 ? Math.round((succeeded / deliveryRows.length) * 1000) / 10 : null,
      lastDeliveryAt: lastDelivery.data?.created_at ?? null,
    },
    queue,
    devices: {
      available: deviceList.available,
      total: deviceList.devices.length,
      online: connectivity.filter((c) => c === "online").length,
      offline: connectivity.filter((c) => c === "offline").length,
      revoked: connectivity.filter((c) => c === "revoked").length,
      unknown: connectivity.filter((c) => c === "unknown").length,
      pendingQueueTotal: pendingValues.length > 0 ? pendingValues.reduce((a, b) => a + b, 0) : null,
      outdatedCount: deviceList.devices.filter(
        (d) => !d.revokedAt && deviceUpdateState(d.apkVersion, APP_VERSION) === "outdated",
      ).length,
    },
    sync: {
      lastNotificationAt: lastNotification.data?.created_at ?? null,
      lastDeviceSeenAt:
        deviceList.devices
          .map((d) => d.lastSeenAt)
          .filter((v): v is string => Boolean(v))
          .sort()
          .pop() ?? null,
    },
    probe: {
      averageLatencyMs: monitoring.systemMetrics.averageLatencyMs,
      services: monitoring.services.map((s) => ({
        id: s.id,
        name: s.name,
        status: s.status,
        latencyMs: s.responseLatencyMs,
        checkNote: s.checkNote,
      })),
      historyChecks: monitoring.history?.checks ?? null,
      historyRespondingPercent: monitoring.history?.respondingPercent ?? null,
    },
  };
}

/* ---------- 5. Maintenance Control ---------- */

type MaintenanceRow = {
  id: string;
  mode: MaintenanceMode;
  title: string;
  message: string;
  services: string;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
  updated_at: string;
};

const MAINTENANCE_COLUMNS =
  "id, mode, title, message, services, starts_at, ends_at, is_active, updated_at";
const maintenanceTable = () => untypedTable<MaintenanceRow>("system_maintenance");

function toMaintenanceRecord(row: MaintenanceRow): MaintenanceRecord {
  return {
    id: row.id,
    mode: row.mode,
    title: row.title,
    message: row.message,
    services: row.services,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    isActive: row.is_active,
    updatedAt: row.updated_at,
  };
}

export type MaintenanceState = {
  available: boolean;
  phase: MaintenancePhase;
  record: MaintenanceRecord | null;
};

/** Keadaan untuk banner publik/dashboard. Tabel belum ada = tidak ada banner. */
export async function getMaintenanceState(now = new Date()): Promise<MaintenanceState> {
  const { data, error } = await maintenanceTable()
    .select(MAINTENANCE_COLUMNS)
    .eq("is_active", true)
    .order("updated_at", { ascending: false })
    .limit(1);
  if (error) {
    if (isTableMissing(error)) return { available: false, phase: "inactive", record: null };
    console.warn("[ops] Gagal membaca maintenance:", error.message);
    return { available: false, phase: "inactive", record: null };
  }
  const record = data?.[0] ? toMaintenanceRecord(data[0]) : null;
  const phase = maintenancePhase(record, now);
  return {
    available: true,
    phase,
    // Banner hanya untuk yang terjadwal/aktif; yang selesai tidak ditampilkan.
    record: phase === "scheduled" || phase === "active" ? record : null,
  };
}

/** Untuk admin: baris terakhir apa pun keadaannya. */
export async function getMaintenanceForAdmin(): Promise<MaintenanceState> {
  const { data, error } = await maintenanceTable()
    .select(MAINTENANCE_COLUMNS)
    .order("updated_at", { ascending: false })
    .limit(1);
  if (error) {
    if (isTableMissing(error)) return { available: false, phase: "inactive", record: null };
    throw dbError(error);
  }
  const record = data?.[0] ? toMaintenanceRecord(data[0]) : null;
  return { available: true, phase: maintenancePhase(record, new Date()), record };
}

export async function saveMaintenance(input: {
  adminUserId: string;
  adminMerchantId: string;
  mode: MaintenanceMode;
  title: string;
  message: string;
  services: string;
  startsAt: string | null;
  endsAt: string | null;
}): Promise<MaintenanceRecord> {
  // Satu pengumuman hidup: nonaktifkan yang lama, simpan baris baru
  // supaya riwayat perubahan tetap ada di tabel + audit log.
  const { error: deactivateError } = await maintenanceTable()
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("is_active", true);
  if (deactivateError) {
    if (isTableMissing(deactivateError)) {
      throw new Error(
        "Tabel system_maintenance belum ada. Jalankan migration 20261213090000_ops_batch_c.sql di Supabase dulu.",
      );
    }
    throw new Error(deactivateError.message);
  }
  const { data, error } = await maintenanceTable()
    .insert({
      mode: input.mode,
      title: input.title,
      message: input.message,
      services: input.services,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      is_active: true,
      updated_by: input.adminUserId,
      updated_at: new Date().toISOString(),
    })
    .select(MAINTENANCE_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message ?? "Gagal menyimpan pengumuman.");
  await writeAuditLog({
    merchantId: input.adminMerchantId,
    userId: input.adminUserId,
    action: "maintenance_saved",
    targetType: "system_maintenance",
    targetId: data.id,
    metadata: { mode: input.mode, scope: "global" },
  });
  return toMaintenanceRecord(data);
}

export async function clearMaintenance(input: {
  adminUserId: string;
  adminMerchantId: string;
}): Promise<void> {
  const { error } = await maintenanceTable()
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("is_active", true);
  if (error) {
    if (isTableMissing(error)) {
      throw new Error(
        "Tabel system_maintenance belum ada. Jalankan migration 20261213090000_ops_batch_c.sql di Supabase dulu.",
      );
    }
    throw dbError(error);
  }
  await writeAuditLog({
    merchantId: input.adminMerchantId,
    userId: input.adminUserId,
    action: "maintenance_cleared",
    targetType: "system_maintenance",
    metadata: { scope: "global" },
  });
}

/* ---------- 6. Merchant Management (ringkasan Pengaturan) ---------- */

export type MerchantOverview = {
  profile: {
    merchantId: string;
    storeName: string;
    qrisMerchantName: string | null;
    hasQris: boolean;
    uniqueCodeEnabled: boolean;
    qrTtlMinutes: number;
    telegramLinked: boolean;
    createdAt: string | null;
    myRole: EffectiveRole;
  };
  /** Ringkasan API tanpa secret penuh; null bila role tidak boleh melihatnya. */
  api: {
    activeKeys: number;
    sandboxKeys: number;
    keys: Array<{ label: string; prefix: string; lastUsedAt: string | null }>;
    webhookConfigured: boolean;
    webhookHost: string | null;
    hasWebhookSecret: boolean;
  } | null;
  stats: {
    windowDays: number;
    invoicesCreated: number;
    paidCount: number;
    paidAmount: number;
    pendingCount: number;
    devicesTotal: number;
    devicesOnline: number;
  };
  activity: {
    available: boolean;
    /** Hanya pemilik/admin yang melihat riwayat aktivitas. */
    visible: boolean;
    items: Array<{ id: string; action: string; label: string; createdAt: string }>;
  };
};

type AuditRow = { id: string; action: string; created_at: string };

export async function getMerchantOverview(
  merchant: FullMerchant,
  role: EffectiveRole,
): Promise<MerchantOverview> {
  const windowDays = 30;
  const since = new Date(Date.now() - windowDays * 86_400_000).toISOString();
  const sandboxFree = <Q extends { or: (filters: string) => Q }>(query: Q): Q =>
    query
      .or("description.is.null,description.not.ilike.%[SANDBOX]%")
      .or("external_id.is.null,external_id.not.ilike.SANDBOX-%");

  const canSeeApi = can(role, "integrations.manage");
  const canSeeActivity = role === "owner" || role === "admin";

  const [keys, created, paidRows, pending, deviceList, audit] = await Promise.all([
    supabaseAdmin
      .from("api_keys")
      .select("label, key_prefix, webhook_url, webhook_secret, last_used_at, is_active")
      .eq("merchant_id", merchant.id)
      .order("created_at", { ascending: true }),
    sandboxFree(
      supabaseAdmin
        .from("invoices")
        .select("id", { count: "exact", head: true })
        .eq("merchant_id", merchant.id)
        .gte("created_at", since),
    ),
    sandboxFree(
      supabaseAdmin
        .from("invoices")
        .select("amount_final")
        .eq("merchant_id", merchant.id)
        .eq("status", "PAID")
        .gte("paid_at", since)
        .limit(1000),
    ),
    sandboxFree(
      supabaseAdmin
        .from("invoices")
        .select("id", { count: "exact", head: true })
        .eq("merchant_id", merchant.id)
        .eq("status", "PENDING"),
    ),
    listDevicesForMerchant(merchant.id),
    canSeeActivity
      ? untypedTable<AuditRow>("audit_logs")
          .select("id, action, created_at")
          .eq("merchant_id", merchant.id)
          .order("created_at", { ascending: false })
          .limit(20)
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (keys.error) throw new Error(keys.error.message);
  if (created.error) throw new Error(created.error.message);
  if (paidRows.error) throw new Error(paidRows.error.message);
  if (pending.error) throw new Error(pending.error.message);

  const activeKeys = (keys.data ?? []).filter((k) => k.is_active);
  const webhookKey = activeKeys.find((k) => k.webhook_url);
  let webhookHost: string | null = null;
  if (webhookKey?.webhook_url) {
    try {
      webhookHost = new URL(webhookKey.webhook_url).host;
    } catch {
      webhookHost = null;
    }
  }

  const now = new Date();
  const auditAvailable = !audit.error;
  if (audit.error && !isTableMissing(audit.error)) throw new Error(audit.error.message);

  return {
    profile: {
      merchantId: merchant.id,
      storeName: merchant.store_name,
      qrisMerchantName: merchant.qris_merchant_name,
      hasQris: Boolean(merchant.qris_static),
      uniqueCodeEnabled: merchant.unique_code_enabled,
      qrTtlMinutes: merchant.qr_ttl_minutes,
      telegramLinked: Boolean(merchant.telegram_chat_id),
      createdAt: merchant.created_at ?? null,
      myRole: role,
    },
    api: canSeeApi
      ? {
          activeKeys: activeKeys.length,
          sandboxKeys: activeKeys.filter((k) => k.key_prefix.startsWith("csk_test_")).length,
          keys: activeKeys.map((k) => ({
            label: k.label,
            prefix: k.key_prefix,
            lastUsedAt: k.last_used_at,
          })),
          webhookConfigured: Boolean(webhookKey),
          webhookHost,
          hasWebhookSecret: activeKeys.some((k) => Boolean(k.webhook_secret)),
        }
      : null,
    stats: {
      windowDays,
      invoicesCreated: created.count ?? 0,
      paidCount: (paidRows.data ?? []).length,
      paidAmount: (paidRows.data ?? []).reduce((sum, r) => sum + (r.amount_final || 0), 0),
      pendingCount: pending.count ?? 0,
      devicesTotal: deviceList.devices.length,
      devicesOnline: deviceList.devices.filter(
        (d) => deviceConnectivity(d.lastSeenAt, d.revokedAt, now) === "online",
      ).length,
    },
    activity: {
      available: auditAvailable,
      visible: canSeeActivity,
      items: (audit.data ?? []).map((row) => ({
        id: row.id,
        action: row.action,
        label: auditActionLabel(row.action),
        createdAt: row.created_at,
      })),
    },
  };
}
