import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SubscriptionOverview } from "@/lib/subscription.server";
import type { EffectiveRole } from "@/lib/team-shared";

export type { SubscriptionOverview };

/**
 * Server function halaman Paket. Semua anggota bisa melihat paket dan
 * pemakaian. Pemilik bisa turun ke free dan mengajukan naik paket;
 * aktivasi paket berbayar hanya admin global setelah pembayaran
 * terverifikasi. Merchant tidak bisa menaikkan paket sendiri.
 */

export type SubscriptionPageData = SubscriptionOverview & {
  storeName: string;
  myRole: EffectiveRole;
  canManage: boolean;
  /** Terisi bila tindakan barusan berupa pengajuan, bukan aktivasi. */
  requestMessage?: string;
};

export const getSubscriptionPage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SubscriptionPageData> => {
    const { resolveEffectiveMerchant } = await import("@/lib/team.server");
    const { getSubscriptionOverview } = await import("@/lib/subscription.server");
    const { can } = await import("@/lib/team-shared");
    const access = await resolveEffectiveMerchant(context.userId);
    const overview = await getSubscriptionOverview(access.merchant.id);
    return {
      ...overview,
      storeName: access.merchant.store_name,
      myRole: access.role,
      canManage: can(access.role, "subscription.manage"),
    };
  });

const changePlanSchema = z.object({
  plan: z.enum(["free", "pro", "business"]),
  months: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]).optional(),
  note: z.string().trim().max(300).optional(),
});

export const changeSubscriptionPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => changePlanSchema.parse(input))
  .handler(async ({ data, context }): Promise<SubscriptionPageData> => {
    const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
    const { changePlan, requestPlanUpgrade, getSubscriptionOverview } =
      await import("@/lib/subscription.server");
    const { can } = await import("@/lib/team-shared");
    const { isAdminUser } = await import("@/lib/security.server");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "subscription.manage");
    const email = (context.claims as { email?: unknown } | null)?.email;
    const isGlobalAdmin = await isAdminUser(context.userId);
    if (data.plan !== "free" && !isGlobalAdmin) {
      const { recorded } = await requestPlanUpgrade({
        merchantId: access.merchant.id,
        actorUserId: context.userId,
        plan: data.plan,
        months: data.months ?? 1,
        note: data.note ?? null,
      });
      const overview = await getSubscriptionOverview(access.merchant.id);
      return {
        ...overview,
        storeName: access.merchant.store_name,
        myRole: access.role,
        canManage: can(access.role, "subscription.manage"),
        requestMessage: recorded
          ? "Pengajuan naik paket tercatat. Paket aktif setelah pembayaran terverifikasi oleh admin."
          : "Pengajuan dicatat di audit log. Hubungi dukungan untuk verifikasi pembayaran; paket belum berubah.",
      };
    }
    const overview = await changePlan({
      merchantId: access.merchant.id,
      actorUserId: context.userId,
      actorEmail: typeof email === "string" ? email : null,
      plan: data.plan,
      months: data.months ?? null,
      note: data.note ?? null,
    });
    return {
      ...overview,
      storeName: access.merchant.store_name,
      myRole: access.role,
      canManage: can(access.role, "subscription.manage"),
    };
  });
