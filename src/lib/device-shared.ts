/**
 * Logika murni perangkat + realtime (tahap 3 upgrade).
 *
 * Dipakai bersama server (validasi heartbeat, keputusan akses),
 * klien web (ambang online, masking device id, dedupe event
 * realtime, backoff reconnect), dan tes. Tanpa impor server/browser
 * supaya bisa diuji langsung dari Node.
 */

/**
 * APK mengirim heartbeat berkala ±15 menit (batas minimum
 * WorkManager). Perangkat dianggap online bila heartbeat terakhir
 * diterima server paling lama 20 menit lalu — ada kelonggaran
 * 5 menit untuk keterlambatan jaringan/jadwal Android.
 */
export const DEVICE_ONLINE_THRESHOLD_MINUTES = 20;
export const DEVICE_HEARTBEAT_INTERVAL_MINUTES = 15;

export type DevicePresence = "online" | "offline" | "revoked" | "unknown";

export function devicePresence(
  input: { lastSeenAt: string | null; revokedAt: string | null },
  now: Date = new Date(),
): DevicePresence {
  if (input.revokedAt) return "revoked";
  if (!input.lastSeenAt) return "unknown";
  const lastSeenMs = new Date(input.lastSeenAt).getTime();
  if (!Number.isFinite(lastSeenMs)) return "unknown";
  const ageMs = now.getTime() - lastSeenMs;
  // Jam klien sedikit di belakang server tidak membuat perangkat
  // yang baru heartbeat terlihat offline.
  if (ageMs <= DEVICE_ONLINE_THRESHOLD_MINUTES * 60_000) return "online";
  return "offline";
}

export function isDeviceOnline(
  input: { lastSeenAt: string | null; revokedAt: string | null },
  now: Date = new Date(),
): boolean {
  return devicePresence(input, now) === "online";
}

/** Tampilkan device id termasking sebagian: awal + akhir saja. */
export function maskDeviceId(deviceId: string): string {
  const id = deviceId.trim();
  if (id.length <= 10) return id ? `${id.slice(0, 2)}…` : "-";
  return `${id.slice(0, 8)}…${id.slice(-4)}`;
}

export type HeartbeatPayload = {
  deviceId: string;
  deviceName: string | null;
  apkVersion: string | null;
  notificationPermission: boolean | null;
  monitoredAppCount: number | null;
  pendingQueueCount: number | null;
};

export type HeartbeatValidation =
  | { ok: true; value: HeartbeatPayload }
  | { ok: false; error: string };

const DEVICE_ID_PATTERN = /^[A-Za-z0-9._-]{4,100}$/;
const APK_VERSION_PATTERN = /^[A-Za-z0-9._+-]{1,20}$/;

function optionalCount(
  value: unknown,
  max: number,
  label: string,
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > max) {
    return { ok: false, error: `${label} harus bilangan bulat antara 0 dan ${max}.` };
  }
  return { ok: true, value };
}

/**
 * Validasi payload heartbeat dari APK. Hanya telemetri perangkat
 * yang diterima; tidak ada identifier sensitif (IMEI dan sejenisnya
 * tidak pernah diminta/dikirim). Field yang tidak dikirim APK versi
 * lama menjadi null (ditampilkan "belum dilaporkan" di web), bukan
 * angka karangan.
 */
export function validateHeartbeatPayload(input: {
  device_id?: unknown;
  device_name?: unknown;
  apk_version?: unknown;
  notification_permission?: unknown;
  monitored_app_count?: unknown;
  pending_queue_count?: unknown;
}): HeartbeatValidation {
  const deviceId = typeof input.device_id === "string" ? input.device_id.trim() : "";
  if (!DEVICE_ID_PATTERN.test(deviceId)) {
    return {
      ok: false,
      error: "device_id wajib diisi (4-100 karakter huruf, angka, titik, garis bawah, atau strip).",
    };
  }

  let deviceName: string | null = null;
  if (input.device_name !== undefined && input.device_name !== null) {
    if (typeof input.device_name !== "string") {
      return { ok: false, error: "device_name harus berupa teks." };
    }
    deviceName = input.device_name.trim().slice(0, 80) || null;
  }

  let apkVersion: string | null = null;
  if (input.apk_version !== undefined && input.apk_version !== null) {
    if (typeof input.apk_version !== "string") {
      return { ok: false, error: "apk_version harus berupa teks." };
    }
    const cleaned = input.apk_version.trim().replace(/^v/i, "");
    if (cleaned && !APK_VERSION_PATTERN.test(cleaned)) {
      return { ok: false, error: "apk_version tidak valid." };
    }
    apkVersion = cleaned || null;
  }

  let notificationPermission: boolean | null = null;
  if (input.notification_permission !== undefined && input.notification_permission !== null) {
    if (typeof input.notification_permission !== "boolean") {
      return { ok: false, error: "notification_permission harus true atau false." };
    }
    notificationPermission = input.notification_permission;
  }

  const monitored = optionalCount(input.monitored_app_count, 500, "monitored_app_count");
  if (!monitored.ok) return monitored;
  const pending = optionalCount(input.pending_queue_count, 100_000, "pending_queue_count");
  if (!pending.ok) return pending;

  return {
    ok: true,
    value: {
      deviceId,
      deviceName,
      apkVersion,
      notificationPermission,
      monitoredAppCount: monitored.value,
      pendingQueueCount: pending.value,
    },
  };
}

/**
 * Keputusan akses perangkat untuk heartbeat/ingest.
 * Hanya baris yang ada DAN revoked_at terisi yang menolak. Baris
 * belum ada (merchant lama, perangkat belum heartbeat, atau tabel
 * belum dibuat karena migration belum dijalankan) tetap diizinkan
 * supaya jalur lama tidak putus.
 */
export function decideDeviceAccess(
  row: { revoked_at: string | null } | null | undefined,
): "allow" | "revoked" {
  return row?.revoked_at ? "revoked" : "allow";
}

/**
 * Baris upsert heartbeat. last_seen_at/last_activity_at selalu jam
 * server, bukan jam HP. revoked_at sengaja tidak ikut: upsert tidak
 * boleh menghidupkan lagi perangkat yang sudah diputuskan dari
 * dashboard (hanya tombol sambungkan lagi di web yang bisa).
 */
export function buildHeartbeatRow(
  merchantId: string,
  payload: HeartbeatPayload,
  serverNow: Date = new Date(),
): Record<string, unknown> {
  const nowIso = serverNow.toISOString();
  return {
    merchant_id: merchantId,
    device_id: payload.deviceId,
    device_name: payload.deviceName,
    apk_version: payload.apkVersion,
    notification_permission: payload.notificationPermission,
    monitored_app_count: payload.monitoredAppCount,
    pending_queue_count: payload.pendingQueueCount,
    last_seen_at: nowIso,
    last_activity_at: nowIso,
    updated_at: nowIso,
  };
}

// ---------- Realtime: dedupe + backoff ----------

export type RealtimeEventIdentity = {
  table: string;
  eventType: string;
  id?: string | null;
  updatedAt?: string | null;
  commitTimestamp?: string | null;
};

/**
 * Penolak event realtime dobel. Kunci dari tabel + id baris +
 * updated_at (atau commit timestamp bila updated_at tidak ada):
 * event yang sama persis yang terkirim ulang (mis. setelah
 * reconnect) diabaikan, perubahan berikutnya pada baris yang sama
 * tetap diproses karena updated_at-nya beda.
 */
export function createRealtimeDedupe(maxEntries = 500) {
  const seen = new Set<string>();
  return {
    shouldProcess(event: RealtimeEventIdentity): boolean {
      if (!event.id) return true;
      const stamp = event.updatedAt ?? event.commitTimestamp ?? "";
      const key = `${event.table}:${event.eventType}:${event.id}:${stamp}`;
      if (seen.has(key)) return false;
      seen.add(key);
      if (seen.size > maxEntries) {
        // Buang yang paling lama (urutan sisip Set terjaga).
        const oldest = seen.values().next().value;
        if (oldest) seen.delete(oldest);
      }
      return true;
    },
    get size() {
      return seen.size;
    },
  };
}

/** Jeda reconnect realtime: 1s, 2s, 4s, … dibatasi 30 detik. */
export function realtimeBackoffDelayMs(attempt: number): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  return Math.min(30_000, 1000 * 2 ** safeAttempt);
}
