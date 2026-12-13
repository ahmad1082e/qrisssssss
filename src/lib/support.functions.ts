import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { TicketDetail, TicketListItem } from "@/lib/support.server";
import type { EffectiveRole } from "@/lib/team-shared";

export type { TicketDetail, TicketListItem };

/**
 * Server function Pusat Bantuan. Tiket terfilter merchant efektif;
 * admin global (user_roles) melihat semua tiket dan balasannya
 * ditandai admin. Membaca/membuat/membalas tiket butuh permission
 * support.write (viewer tidak melihat isi tiket), ditegakkan server-side.
 */

function claimsEmail(claims: unknown): string | null {
  const email = (claims as { email?: unknown } | null)?.email;
  return typeof email === "string" ? email : null;
}

async function resolveSupportContext(userId: string) {
  const { resolveEffectiveMerchant, requirePermission } = await import("@/lib/team.server");
  const { isAdminUser } = await import("@/lib/security.server");
  const [access, isGlobalAdmin] = await Promise.all([
    resolveEffectiveMerchant(userId),
    isAdminUser(userId),
  ]);
  return { access, isGlobalAdmin, requirePermission };
}

export type SupportPageData = {
  available: boolean;
  isGlobalAdmin: boolean;
  myRole: EffectiveRole;
  canWrite: boolean;
  tickets: TicketListItem[];
};

const listSchema = z.object({
  status: z.enum(["open", "in_progress", "waiting_user", "resolved", "closed"]).optional(),
});

export const listSupportTickets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => listSchema.parse(input ?? {}))
  .handler(async ({ data, context }): Promise<SupportPageData> => {
    const { access, isGlobalAdmin, requirePermission } = await resolveSupportContext(
      context.userId,
    );
    if (!isGlobalAdmin) requirePermission(access.role, "support.write");
    const { listTickets } = await import("@/lib/support.server");
    const { can } = await import("@/lib/team-shared");
    const result = await listTickets({
      merchantId: access.merchant.id,
      isGlobalAdmin,
      ...(data.status ? { status: data.status } : {}),
    });
    return {
      available: result.available,
      isGlobalAdmin,
      myRole: access.role,
      canWrite: isGlobalAdmin || can(access.role, "support.write"),
      tickets: result.items,
    };
  });

const attachmentSchema = z.object({
  name: z.string().trim().min(1).max(160),
  contentType: z.string().trim().min(3).max(80),
  // 2 MB berkas = sekitar 2,8 juta karakter base64.
  base64: z.string().min(1).max(2_900_000),
});

const createSchema = z.object({
  subject: z.string().trim().min(3).max(160),
  category: z.enum(["pembayaran", "perangkat", "api", "akun", "lainnya"]),
  priority: z.enum(["low", "normal", "high", "urgent"]),
  body: z.string().trim().min(1).max(5000),
  attachment: attachmentSchema.optional(),
});

export const createSupportTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => createSchema.parse(input))
  .handler(async ({ data, context }): Promise<TicketDetail> => {
    const { access, isGlobalAdmin, requirePermission } = await resolveSupportContext(
      context.userId,
    );
    if (!isGlobalAdmin) requirePermission(access.role, "support.write");
    const { createTicket } = await import("@/lib/support.server");
    return createTicket({
      merchantId: access.merchant.id,
      authorUserId: context.userId,
      authorEmail: claimsEmail(context.claims),
      subject: data.subject,
      category: data.category,
      priority: data.priority,
      body: data.body,
      attachment: data.attachment,
    });
  });

const ticketIdSchema = z.object({ ticketId: z.string().uuid() });

export const getSupportTicket = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => ticketIdSchema.parse(input))
  .handler(async ({ data, context }): Promise<TicketDetail> => {
    const { access, isGlobalAdmin, requirePermission } = await resolveSupportContext(
      context.userId,
    );
    if (!isGlobalAdmin) requirePermission(access.role, "support.write");
    const { getTicketDetail } = await import("@/lib/support.server");
    return getTicketDetail({
      ticketId: data.ticketId,
      merchantId: access.merchant.id,
      isGlobalAdmin,
      selfUserId: context.userId,
    });
  });

const replySchema = z.object({
  ticketId: z.string().uuid(),
  body: z.string().trim().min(1).max(5000),
  attachment: attachmentSchema.optional(),
});

export const replySupportTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => replySchema.parse(input))
  .handler(async ({ data, context }): Promise<TicketDetail> => {
    const { access, isGlobalAdmin, requirePermission } = await resolveSupportContext(
      context.userId,
    );
    if (!isGlobalAdmin) requirePermission(access.role, "support.write");
    const { replyToTicket } = await import("@/lib/support.server");
    return replyToTicket({
      ticketId: data.ticketId,
      merchantId: access.merchant.id,
      authorUserId: context.userId,
      authorEmail: claimsEmail(context.claims),
      isGlobalAdmin,
      body: data.body,
      attachment: data.attachment,
    });
  });

const stateSchema = z.object({
  ticketId: z.string().uuid(),
  status: z.enum(["open", "in_progress", "waiting_user", "resolved", "closed"]).optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
});

export const updateSupportTicketState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => stateSchema.parse(input))
  .handler(async ({ data, context }): Promise<TicketDetail> => {
    const { access, isGlobalAdmin, requirePermission } = await resolveSupportContext(
      context.userId,
    );
    if (!isGlobalAdmin) requirePermission(access.role, "support.write");
    const { updateTicketState } = await import("@/lib/support.server");
    return updateTicketState({
      ticketId: data.ticketId,
      merchantId: access.merchant.id,
      actorUserId: context.userId,
      isGlobalAdmin,
      ...(data.status ? { status: data.status } : {}),
      ...(data.priority ? { priority: data.priority } : {}),
    });
  });

const attachmentUrlSchema = z.object({
  ticketId: z.string().uuid(),
  messageId: z.string().uuid(),
});

export const getSupportAttachmentUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => attachmentUrlSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { access, isGlobalAdmin, requirePermission } = await resolveSupportContext(
      context.userId,
    );
    if (!isGlobalAdmin) requirePermission(access.role, "support.write");
    const { getAttachmentDownloadUrl } = await import("@/lib/support.server");
    return getAttachmentDownloadUrl({
      ticketId: data.ticketId,
      messageId: data.messageId,
      merchantId: access.merchant.id,
      isGlobalAdmin,
    });
  });
