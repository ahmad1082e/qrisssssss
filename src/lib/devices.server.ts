import { dbError } from "@/lib/db-error";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  buildHeartbeatRow,
  decideDeviceAccess,
  maskDeviceId,
  type HeartbeatPayload,
} from "@/lib/device-shared";

/**
 * Perangkat forwarder (tahap 3): heartbeat, keputusan akses, daftar
 * perangkat untuk dashboard.
 *
 * Tabel public.devices belum ada di types.ts hasil generate dan
 * mungkin belum ada di database (migration 20261213040000 belum
 * dijalankan user), jadi akses memakai cast sempit seperti
 * audit.server.ts dan semua jalur degrade gracefully:
 * - heartbeat tetap diterima, hanya tidak tercatat;
 * - ingest notifikasi tetap jalan (perangkat tanpa baris diizinkan);
 * - daftar perangkat mengembalikan available=false supaya UI jujur.
 * Satu-satunya penolakan adalah baris yang ada dengan revoked_at
 * terisi (diputuskan dari dashboard).
 */

export type DeviceRow = {
  id: string;
  merchant_id: string;
  device_id: string;
  device_name: string | null;
  apk_version: string | null;
  notification_permission: boolean | null;
  monitored_app_count: number | null;
  pending_queue_count: number | null;
  last_seen_at: string | null;
  last_activity_at: string | null;
  revoked_at: string | null;
  created_at: string;
  updated_at: string;
};

type DbError = { message: string; code?: string } | null;

type DevicesTable = {
  select: (cols: string) => {
    eq: (
      col: string,
      val: string,
    ) => {
      eq: (
        col: string,
        val: string,
      ) => {
        maybeSingle: () => PromiseLike<{ data: DeviceRow | null; error: DbError }>;
      };
      order: (
        col: string,
        opts: { ascending: boolean; nullsFirst?: boolean },
      ) => PromiseLike<{ data: DeviceRow[] | null; error: DbError }>;
    };
  };
  upsert: (
    row: Record<string, unknown>,
    opts: { onConflict: string },
  ) => {
    select: (cols: string) => {
      single: () => PromiseLike<{ data: DeviceRow | null; error: DbError }>;
    };
  };
  update: (row: Record<string, unknown>) => {
    eq: (
      col: string,
      val: string,
    ) => {
      eq: (
        col: string,
        val: string,
      ) => {
        is: (col: string, val: null) => PromiseLike<{ error: DbError }>;
        select: (cols: string) => {
          maybeSingle: () => PromiseLike<{ data: DeviceRow | null; error: DbError }>;
        };
      };
    };
  };
  delete: () => {
    eq: (
      col: string,
      val: string,
    ) => {
      eq: (col: string, val: string) => PromiseLike<{ error: DbError }>;
    };
  };
};

function devicesTable(): DevicesTable {
  const fromTable = supabaseAdmin.from.bind(supabaseAdmin) as unknown as (
    table: string,
  ) => DevicesTable;
  return fromTable("devices");
}

const DEVICE_COLUMNS =
  "id, merchant_id, device_id, device_name, apk_version, notification_permission, monitored_app_count, pending_queue_count, last_seen_at, last_activity_at, revoked_at, created_at, updated_at";

/** Tabel/kolom belum ada karena migration belum dijalankan. */
export function isDevicesTableMissing(error: DbError): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /relation .*devices.* does not exist|could not find the table/i.test(error.message)
  );
}

export type HeartbeatResult =
  | { status: "recorded"; device: DeviceRow }
  | { status: "revoked" }
  | { status: "limit_reached"; reason: string }
  | { status: "not_recorded"; reason: "migration_pending" | "error" };

/**
 * Catat heartbeat (upsert unik merchant_id+device_id, jadi heartbeat
 * berulang tidak membuat baris dobel). Perangkat yang sudah
 * diputuskan dari dashboard ditolak dan barisnya tidak dihidupkan
 * lagi oleh upsert (revoked_at tidak ikut ditulis, lalu hasil
 * upsert diperiksa ulang untuk menutup celah balapan dengan
 * tindakan putuskan akses).
 */
export async function recordDeviceHeartbeat(
  merchantId: string,
  payload: HeartbeatPayload,
): Promise<HeartbeatResult> {
  try {
    const { data: existing, error: selectError } = await devicesTable()
      .select(DEVICE_COLUMNS)
      .eq("merchant_id", merchantId)
      .eq("device_id", payload.deviceId)
      .maybeSingle();
    if (selectError) {
      return {
        status: "not_recorded",
        reason: isDevicesTableMissing(selectError) ? "migration_pending" : "error",
      };
    }
    if (decideDeviceAccess(existing) === "revoked") return { status: "revoked" };

    // Perangkat BARU: tegakkan batas paket. Perangkat lama tidak pernah
    // dimatikan karena paket; hanya penambahan di atas batas ditolak.
    // Fail-open bila pemeriksaan paket gagal, supaya forwarder yang
    // sudah jalan tidak terputus karena fitur paket.
    if (!existing) {
      try {
        const { getSubscriptionState, countActiveDevices } =
          await import("@/lib/subscription.server");
        const { decideDeviceAddition } = await import("@/lib/subscription-shared");
        const [state, activeCount] = await Promise.all([
          getSubscriptionState(merchantId),
          countActiveDevices(merchantId),
        ]);
        if (activeCount !== null) {
          const decision = decideDeviceAddition({
            activeDeviceCount: activeCount,
            limits: state.effective.limits,
          });
          if (!decision.allowed) {
            return { status: "limit_reached", reason: decision.reason };
          }
        }
      } catch (error) {
        console.warn(
          "[devices] Pemeriksaan batas paket gagal, heartbeat diteruskan:",
          error instanceof Error ? error.message : "unknown error",
        );
      }
    }

    // Pertahankan nilai lama bila APK versi lama tidak melaporkan
    // field tertentu (null dari payload tidak menimpa data nyata).
    const merged: HeartbeatPayload = {
      deviceId: payload.deviceId,
      deviceName: payload.deviceName ?? existing?.device_name ?? null,
      apkVersion: payload.apkVersion ?? existing?.apk_version ?? null,
      notificationPermission:
        payload.notificationPermission ?? existing?.notification_permission ?? null,
      monitoredAppCount: payload.monitoredAppCount ?? existing?.monitored_app_count ?? null,
      pendingQueueCount: payload.pendingQueueCount ?? existing?.pending_queue_count ?? null,
    };

    const { data, error } = await devicesTable()
      .upsert(buildHeartbeatRow(merchantId, merged), { onConflict: "merchant_id,device_id" })
      .select(DEVICE_COLUMNS)
      .single();
    if (error || !data) {
      return {
        status: "not_recorded",
        reason: isDevicesTableMissing(error) ? "migration_pending" : "error",
      };
    }
    if (decideDeviceAccess(data) === "revoked") return { status: "revoked" };
    return { status: "recorded", device: data };
  } catch (error) {
    console.warn(
      "[devices] Heartbeat tidak tercatat:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { status: "not_recorded", reason: "error" };
  }
}

/**
 * Bolehkan perangkat ini mengirim notifikasi? Hanya ditolak bila
 * barisnya ada dan revoked_at terisi. Tanpa device_id, tanpa baris,
 * atau tabel belum ada: diizinkan (jalur lama/MacroDroid tetap jalan).
 */
export async function checkDeviceAccess(
  merchantId: string,
  deviceId: string | undefined | null,
  key?: { access: { deviceId: string | null; isForwarder: boolean } },
): Promise<"allow" | "revoked"> {
  const id = deviceId?.trim();
  // Key yang terikat perangkat tidak bisa melewati disconnect dengan
  // menghilangkan/mengganti device_id.
  if (key?.access.deviceId) {
    if (!id || id !== key.access.deviceId) return "revoked";
  }
  if (!id) return "allow";
  try {
    const { data, error } = await devicesTable()
      .select(DEVICE_COLUMNS)
      .eq("merchant_id", merchantId)
      .eq("device_id", id)
      .maybeSingle();
    if (error) return "allow";
    return decideDeviceAccess(data);
  } catch {
    return "allow";
  }
}

/** Tandai aktivitas terakhir setelah ingest diterima (fire-and-forget). */
export function touchDeviceActivity(merchantId: string, deviceId: string | undefined | null): void {
  const id = deviceId?.trim();
  if (!id) return;
  const nowIso = new Date().toISOString();
  void devicesTable()
    .update({ last_seen_at: nowIso, last_activity_at: nowIso, updated_at: nowIso })
    .eq("merchant_id", merchantId)
    .eq("device_id", id)
    .is("revoked_at", null)
    .then(
      () => undefined,
      () => undefined,
    );
}

/**
 * Perangkat mencabut dirinya sendiri (keluar akun di APK): baris
 * dihapus supaya masuk lagi di HP yang sama mendaftar bersih.
 * Ini beda dari putuskan akses di dashboard yang mengisi revoked_at
 * dan memblokir heartbeat/ingest berikutnya.
 */
export async function deregisterDevice(merchantId: string, deviceId: string): Promise<void> {
  try {
    await devicesTable().delete().eq("merchant_id", merchantId).eq("device_id", deviceId);
  } catch {
    // Degrade: tabel belum ada / jaringan — keluar akun lokal tetap jalan.
  }
}

export type DeviceListItem = {
  id: string;
  deviceIdMasked: string;
  deviceName: string | null;
  apkVersion: string | null;
  notificationPermission: boolean | null;
  monitoredAppCount: number | null;
  pendingQueueCount: number | null;
  lastSeenAt: string | null;
  lastActivityAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

export async function listDevicesForMerchant(
  merchantId: string,
): Promise<{ available: boolean; devices: DeviceListItem[] }> {
  const { data, error } = await devicesTable()
    .select(DEVICE_COLUMNS)
    .eq("merchant_id", merchantId)
    .order("last_seen_at", { ascending: false, nullsFirst: false });
  if (error) {
    if (isDevicesTableMissing(error)) return { available: false, devices: [] };
    throw dbError(error);
  }
  return {
    available: true,
    devices: (data ?? []).map((row) => ({
      id: row.id,
      deviceIdMasked: maskDeviceId(row.device_id),
      deviceName: row.device_name,
      apkVersion: row.apk_version,
      notificationPermission: row.notification_permission,
      monitoredAppCount: row.monitored_app_count,
      pendingQueueCount: row.pending_queue_count,
      lastSeenAt: row.last_seen_at,
      lastActivityAt: row.last_activity_at,
      revokedAt: row.revoked_at,
      createdAt: row.created_at,
    })),
  };
}

/**
 * Putuskan (revoked=true) atau sambungkan lagi (revoked=false)
 * perangkat milik merchant. Kepemilikan divalidasi di query
 * (id + merchant_id), jadi perangkat merchant lain tidak tersentuh.
 * Mengembalikan baris hasil, atau null bila tidak ditemukan/tabel
 * belum ada.
 */
export async function setDeviceRevoked(
  merchantId: string,
  deviceRowId: string,
  revoked: boolean,
): Promise<DeviceRow | null> {
  const nowIso = new Date().toISOString();
  const { data, error } = await devicesTable()
    .update({ revoked_at: revoked ? nowIso : null, updated_at: nowIso })
    .eq("id", deviceRowId)
    .eq("merchant_id", merchantId)
    .select(DEVICE_COLUMNS)
    .maybeSingle();
  if (error) {
    if (isDevicesTableMissing(error)) return null;
    throw dbError(error);
  }
  if (data && revoked) {
    await revokeDeviceApiKeys(merchantId, data);
  }
  return data;
}

/**
 * Disconnect = cabut akses: nonaktifkan key forwarder perangkat ini
 * (terikat device_id bila kolom ada, atau label "Android: <nama>"
 * untuk key lama) dan buang cache resolusi. Menyambungkan lagi tidak
 * menghidupkan key lama; HP login ulang untuk key baru.
 */
export async function revokeDeviceApiKeys(
  merchantId: string,
  device: DeviceRow,
): Promise<number> {
  const { invalidateLicenseKeyCache, isMissingColumnError } =
    await import("@/lib/merchant.server");
  let revokedCount = 0;
  const run = async (col: string, val: string) =>
    (supabaseAdmin.from("api_keys") as unknown as {
      update: (r: Record<string, unknown>) => {
        eq: (c: string, v: string) => {
          eq: (c: string, v: string) => {
            eq: (c: string, v: boolean) => {
              select: (c: string) => PromiseLike<{
                data: { id: string }[] | null;
                error: { code?: string; message: string } | null;
              }>;
            };
          };
        };
      };
    })
      .update({ is_active: false })
      .eq("merchant_id", merchantId)
      .eq(col, val)
      .eq("is_active", true)
      .select("id");
  const byDevice = await run("device_id", device.device_id);
  if (byDevice.error && !isMissingColumnError(byDevice.error)) {
    console.warn("[devices] cabut key per device_id gagal:", byDevice.error.message);
  } else {
    revokedCount += byDevice.data?.length ?? 0;
  }
  if (device.device_name) {
    const byLabel = await run("label", `Android: ${device.device_name.slice(0, 40)}`);
    if (byLabel.error) {
      console.warn("[devices] cabut key per label gagal:", byLabel.error.message);
    } else {
      revokedCount += byLabel.data?.length ?? 0;
    }
  }
  invalidateLicenseKeyCache();
  return revokedCount;
}
