import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SubscriptionOverview } from "@/lib/subscription.server";
import type { EffectiveRole } from "@/lib/team-shared";

export type { SubscriptionOverview };

/**
 * Server function halaman Paket. Semua anggota bisa melihat paket dan
 * pemakaian; mengubah paket hanya pemilik/admin (permission
 * subscription.manage, ditegakkan server-side). Pembayaran manual:
 * catatan pembayaran diisi pemilik/admin, tidak ada pembayaran palsu.
 */

export type SubscriptionPageData = SubscriptionOverview & {
  storeName: string;
  myRole: EffectiveRole;
  canManage: boolean;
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
    const { resolveEffectiveMerchant, requirePermission } = await import(
      "@/lib/team.server"
    );
    const { changePlan } = await import("@/lib/subscription.server");
    const { can } = await import("@/lib/team-shared");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "subscription.manage");
    const email = (context.claims as { email?: unknown } | null)?.email;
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
