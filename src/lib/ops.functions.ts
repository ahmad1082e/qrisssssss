import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type {
  BackupOverview,
  MaintenanceState,
  MerchantOverview,
  ObservabilityData,
  PlaygroundHistoryItem,
  UpdateCenterData,
} from "@/lib/ops.server";

export type {
  BackupOverview,
  MaintenanceState,
  MerchantOverview,
  ObservabilityData,
  PlaygroundHistoryItem,
  UpdateCenterData,
};

/**
 * Server function Batch C. Permission ditegakkan server-side lewat
 * matriks team-shared: viewer baca saja, backup hanya pemilik/admin,
 * maintenance hanya admin global (user_roles).
 */

export const getPlaygroundHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ available: boolean; items: PlaygroundHistoryItem[] }> => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { listPlaygroundHistory } = await import("@/lib/ops.server");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "read");
    return listPlaygroundHistory(access.merchant.id);
  });

export const getBackupOverviewAction = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<BackupOverview> => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { getBackupOverview } = await import("@/lib/ops.server");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "backup.view");
    return getBackupOverview();
  });

export const getUpdateCenterAction = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<UpdateCenterData> => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { getUpdateCenter } = await import("@/lib/ops.server");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "read");
    return getUpdateCenter(access.merchant.id);
  });

export const getObservabilityAction = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ObservabilityData> => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { getObservability } = await import("@/lib/ops.server");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "read");
    return getObservability(access.merchant.id);
  });

export const getMerchantOverviewAction = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MerchantOverview> => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { getMerchantOverview } = await import("@/lib/ops.server");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "read");
    return getMerchantOverview(access.merchant, access.role);
  });

/** Banner publik: tanpa login, hanya pengumuman terjadwal/aktif. */
export const getMaintenanceBanner = createServerFn({ method: "GET" }).handler(
  async (): Promise<MaintenanceState> => {
    const { getMaintenanceState } = await import("@/lib/ops.server");
    return getMaintenanceState();
  },
);

export const getMaintenanceAdminAction = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ isAdmin: boolean; state: MaintenanceState | null }> => {
    const { isAdminUser } = await import("@/lib/security.server");
    const isAdmin = await isAdminUser(context.userId);
    if (!isAdmin) return { isAdmin: false, state: null };
    const { getMaintenanceForAdmin } = await import("@/lib/ops.server");
    return { isAdmin: true, state: await getMaintenanceForAdmin() };
  });

const maintenanceSchema = z.object({
  mode: z.enum(["announcement", "maintenance"]),
  title: z.string().trim().min(3).max(160),
  message: z.string().trim().min(3).max(1000),
  services: z.string().trim().max(300),
  startsAt: z.string().datetime({ offset: true }).nullable(),
  endsAt: z.string().datetime({ offset: true }).nullable(),
});

export const saveMaintenanceAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: z.infer<typeof maintenanceSchema>) => maintenanceSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { requireAdminUser } = await import("@/lib/security.server");
    await requireAdminUser(context.userId);
    const { validateMaintenanceWindow } = await import("@/lib/ops-shared");
    const windowError = validateMaintenanceWindow(data.startsAt, data.endsAt);
    if (windowError) throw new Error(windowError);
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { saveMaintenance } = await import("@/lib/ops.server");
    const access = await resolveEffectiveMerchant(context.userId);
    return saveMaintenance({
      adminUserId: context.userId,
      adminMerchantId: access.merchant.id,
      ...data,
    });
  });

export const clearMaintenanceAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireAdminUser } = await import("@/lib/security.server");
    await requireAdminUser(context.userId);
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { clearMaintenance } = await import("@/lib/ops.server");
    const access = await resolveEffectiveMerchant(context.userId);
    await clearMaintenance({
      adminUserId: context.userId,
      adminMerchantId: access.merchant.id,
    });
    return { ok: true };
  });
