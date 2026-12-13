import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { MemberListItem } from "@/lib/team.server";
import type { EffectiveRole, MemberRole } from "@/lib/team-shared";

export type { MemberListItem };

/**
 * Server function halaman Tim. Merchant efektif dari sesi login
 * (pemilik atau anggota aktif); kelola tim hanya pemilik/admin,
 * ditegakkan server-side lewat requirePermission.
 */

function claimsEmail(claims: unknown): string | null {
  const email = (claims as { email?: unknown } | null)?.email;
  return typeof email === "string" ? email : null;
}

export type TeamOverview = {
  available: boolean;
  storeName: string;
  myRole: EffectiveRole;
  myEmail: string | null;
  members: MemberListItem[];
  pendingInvitesForMe: Array<{
    storeName: string;
    role: MemberRole;
    expiresAt: string | null;
  }>;
};

export const getTeamOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TeamOverview> => {
    const { resolveEffectiveMerchant, listMembers, listPendingInvitesForEmail } =
      await import("@/lib/team.server");
    const access = await resolveEffectiveMerchant(context.userId);
    const email = claimsEmail(context.claims);
    const [list, pending] = await Promise.all([
      listMembers(access.merchant.id, context.userId),
      listPendingInvitesForEmail(email),
    ]);
    const { can } = await import("@/lib/team-shared");
    const canManageTeam = can(access.role, "team.manage");
    const maskEmail = (value: string) => {
      const [name, domain] = value.split("@");
      if (!domain) return "***";
      return `${(name ?? "").slice(0, 2)}***@${domain}`;
    };
    return {
      available: list.available,
      storeName: access.merchant.store_name,
      myRole: access.role,
      myEmail: email,
      members: canManageTeam
        ? list.items
        : list.items.map((item) => ({
            ...item,
            email: item.email === email ? item.email : maskEmail(item.email),
          })),
      pendingInvitesForMe: pending,
    };
  });

const inviteSchema = z.object({
  email: z.string().trim().min(3).max(254),
  role: z.enum(["admin", "developer", "finance", "viewer"]),
});

export const inviteTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => inviteSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission, createInvite } =
      await import("@/lib/team.server");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "team.manage");
    return createInvite({
      merchantId: access.merchant.id,
      inviterUserId: context.userId,
      email: data.email,
      role: data.role,
    });
  });

const acceptSchema = z.object({ token: z.string().trim().min(10).max(200) });

export const acceptTeamInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => acceptSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { acceptInvite } = await import("@/lib/team.server");
    return acceptInvite({
      userId: context.userId,
      loginEmail: claimsEmail(context.claims),
      token: data.token,
    });
  });

const memberRoleSchema = z.object({
  memberId: z.string().uuid(),
  role: z.enum(["admin", "developer", "finance", "viewer"]),
});

export const changeTeamMemberRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => memberRoleSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission, changeMemberRole } =
      await import("@/lib/team.server");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "team.manage");
    return changeMemberRole({
      merchantId: access.merchant.id,
      actorUserId: context.userId,
      actorRole: access.role,
      memberId: data.memberId,
      role: data.role,
    });
  });

const memberIdSchema = z.object({ memberId: z.string().uuid() });

export const revokeTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => memberIdSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { resolveEffectiveMerchant, requirePermission, revokeMember } =
      await import("@/lib/team.server");
    const access = await resolveEffectiveMerchant(context.userId);
    requirePermission(access.role, "team.manage");
    return revokeMember({
      merchantId: access.merchant.id,
      actorUserId: context.userId,
      actorRole: access.role,
      memberId: data.memberId,
    });
  });
