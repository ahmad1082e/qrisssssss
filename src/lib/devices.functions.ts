import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { DeviceListItem } from "@/lib/devices.server";

export type { DeviceListItem };

/**
 * Server function halaman Perangkat. Tabel devices server-only,
 * jadi daftar dibaca di sini dengan service role setelah merchant
 * pemilik sesi dipastikan; device_id hanya keluar termasking.
 * Bila migration 20261213040000 belum dijalankan, available=false
 * dan UI menampilkan status belum aktif (bukan daftar kosong palsu).
 */
export const listDevices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ available: boolean; devices: DeviceListItem[] }> => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { listDevicesForMerchant } = await import("@/lib/devices.server");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "devices.manage");
    const { merchant } = access;
    return listDevicesForMerchant(merchant.id);
  });

const deviceActionInput = (input: { deviceId: string }) =>
  z.object({ deviceId: z.string().uuid() }).parse(input);

export const disconnectDevice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(deviceActionInput)
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { setDeviceRevoked } = await import("@/lib/devices.server");
    const { maskDeviceId } = await import("@/lib/device-shared");
    const { writeAuditLog } = await import("@/lib/audit.server");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "devices.manage");
    const merchant = access.merchant;
    const row = await setDeviceRevoked(merchant.id, data.deviceId, true);
    if (!row) {
      throw new Error(
        "Perangkat tidak ditemukan, atau fitur perangkat belum aktif. Jalankan migration perangkat di Supabase dulu.",
      );
    }
    await writeAuditLog({
      merchantId: merchant.id,
      userId: context.userId,
      action: "device_disconnected",
      targetType: "device",
      targetId: row.id,
      metadata: {
        device_name: row.device_name,
        device_id_masked: maskDeviceId(row.device_id),
      },
    });
    return { ok: true as const };
  });

export const restoreDevice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(deviceActionInput)
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { setDeviceRevoked } = await import("@/lib/devices.server");
    const { maskDeviceId } = await import("@/lib/device-shared");
    const { writeAuditLog } = await import("@/lib/audit.server");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "devices.manage");
    const merchant = access.merchant;
    // Menyambungkan lagi perangkat yang diputuskan = penambahan kembali,
    // jadi batas paket berlaku. Perangkat aktif lain tidak dimatikan.
    const { getSubscriptionState, countActiveDevices } = await import("@/lib/subscription.server");
    const { decideDeviceAddition } = await import("@/lib/subscription-shared");
    const [subState, activeCount] = await Promise.all([
      getSubscriptionState(merchant.id),
      countActiveDevices(merchant.id),
    ]);
    if (activeCount !== null) {
      const decision = decideDeviceAddition({
        activeDeviceCount: activeCount,
        limits: subState.effective.limits,
      });
      if (!decision.allowed) throw new Error(decision.reason);
    }
    const row = await setDeviceRevoked(merchant.id, data.deviceId, false);
    if (!row) {
      throw new Error(
        "Perangkat tidak ditemukan, atau fitur perangkat belum aktif. Jalankan migration perangkat di Supabase dulu.",
      );
    }
    await writeAuditLog({
      merchantId: merchant.id,
      userId: context.userId,
      action: "device_restored",
      targetType: "device",
      targetId: row.id,
      metadata: {
        device_name: row.device_name,
        device_id_masked: maskDeviceId(row.device_id),
      },
    });
    return { ok: true as const };
  });
