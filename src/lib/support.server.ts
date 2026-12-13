import { randomUUID } from "node:crypto";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { writeAuditLog } from "@/lib/audit.server";
import {
  attachmentSignatureMatches,
  canReplyToTicket,
  safeAttachmentName,
  statusAfterReply,
  validateAttachmentMeta,
  type TicketCategory,
  type TicketPriority,
  type TicketStatus,
} from "@/lib/support-shared";
import { isTableMissing, untypedTable } from "@/lib/untyped-db.server";

/**
 * Pusat Bantuan (Batch B). Tabel support_tickets/support_messages
 * server-only. Tiket terfilter merchant; balasan admin hanya dari
 * role global admin (diperiksa pemanggil lewat isAdminUser dan
 * diteruskan sebagai flag yang tidak bisa dipalsukan klien).
 *
 * Lampiran: bucket privat support-attachments, validasi tipe/ukuran/
 * tanda tangan byte di server, unduhan lewat signed URL 5 menit
 * setelah hak akses tiket diperiksa. Degrade gracefully bila
 * migration/bucket belum ada: available=false, tanpa tiket palsu.
 */

export const SUPPORT_BUCKET = "support-attachments";
const SIGNED_URL_SECONDS = 300;

export type TicketRow = {
  id: string;
  merchant_id: string;
  created_by: string;
  created_by_email: string | null;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  last_message_at: string;
  created_at: string;
  updated_at: string;
};

export type MessageRow = {
  id: string;
  ticket_id: string;
  author_user_id: string;
  author_email: string | null;
  is_admin: boolean;
  body: string;
  attachment_path: string | null;
  attachment_name: string | null;
  attachment_type: string | null;
  attachment_size: number | null;
  created_at: string;
};

const TICKET_COLUMNS =
  "id, merchant_id, created_by, created_by_email, subject, category, priority, status, last_message_at, created_at, updated_at";
const MESSAGE_COLUMNS =
  "id, ticket_id, author_user_id, author_email, is_admin, body, attachment_path, attachment_name, attachment_type, attachment_size, created_at";

const tickets = () => untypedTable<TicketRow>("support_tickets");
const messages = () => untypedTable<MessageRow>("support_messages");

export type TicketListItem = {
  id: string;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  createdByEmail: string | null;
  storeName: string | null;
  lastMessageAt: string;
  createdAt: string;
};

export type TicketMessageItem = {
  id: string;
  authorEmail: string | null;
  isAdmin: boolean;
  isSelf: boolean;
  body: string;
  attachment: { name: string; type: string | null; size: number | null } | null;
  createdAt: string;
};

export type TicketDetail = {
  ticket: TicketListItem;
  messages: TicketMessageItem[];
};

function toListItem(row: TicketRow, storeName: string | null = null): TicketListItem {
  return {
    id: row.id,
    subject: row.subject,
    category: row.category,
    priority: row.priority,
    status: row.status,
    createdByEmail: row.created_by_email,
    storeName,
    lastMessageAt: row.last_message_at,
    createdAt: row.created_at,
  };
}

const MIGRATION_HINT =
  "Pusat Bantuan belum aktif. Jalankan migration 20261213080000_support_center.sql di Supabase dulu.";

export async function listTickets(input: {
  merchantId: string;
  /** Admin global melihat semua tiket; selain itu hanya merchant sendiri. */
  isGlobalAdmin: boolean;
  status?: TicketStatus;
}): Promise<{ available: boolean; items: TicketListItem[] }> {
  let query = tickets()
    .select(TICKET_COLUMNS)
    .order("last_message_at", { ascending: false })
    .limit(100);
  if (!input.isGlobalAdmin) query = query.eq("merchant_id", input.merchantId);
  if (input.status) query = query.eq("status", input.status);
  const { data, error } = await query;
  if (error) {
    if (isTableMissing(error)) return { available: false, items: [] };
    throw new Error(error.message);
  }
  const rows = data ?? [];
  // Nama toko untuk daftar admin (satu query untuk semua merchant terkait).
  const storeNames = new Map<string, string>();
  if (input.isGlobalAdmin && rows.length > 0) {
    const ids = [...new Set(rows.map((r) => r.merchant_id))];
    const { data: merchants } = await supabaseAdmin
      .from("merchants")
      .select("id, store_name")
      .in("id", ids);
    for (const m of merchants ?? []) storeNames.set(m.id, m.store_name);
  }
  return {
    available: true,
    items: rows.map((row) => toListItem(row, storeNames.get(row.merchant_id) ?? null)),
  };
}

async function getTicketRow(ticketId: string): Promise<TicketRow> {
  const { data, error } = await tickets()
    .select(TICKET_COLUMNS)
    .eq("id", ticketId)
    .maybeSingle();
  if (error) {
    if (isTableMissing(error)) throw new Error(MIGRATION_HINT);
    throw new Error(error.message);
  }
  if (!data) throw new Error("Tiket tidak ditemukan.");
  return data;
}

/** Hak akses tiket: merchant pemilik tiket atau admin global. */
function assertTicketAccess(
  ticket: TicketRow,
  merchantId: string,
  isGlobalAdmin: boolean,
): void {
  if (!isGlobalAdmin && ticket.merchant_id !== merchantId) {
    throw new Error("Tiket tidak ditemukan.");
  }
}

export type AttachmentInput = {
  name: string;
  contentType: string;
  /** Isi berkas base64 (tanpa prefix data:). */
  base64: string;
};

async function uploadAttachment(
  merchantId: string,
  ticketId: string,
  attachment: AttachmentInput,
): Promise<{
  path: string;
  name: string;
  type: string;
  size: number;
}> {
  const bytes = Buffer.from(attachment.base64, "base64");
  const meta = validateAttachmentMeta({
    contentType: attachment.contentType,
    sizeBytes: bytes.byteLength,
  });
  if (!meta.ok) throw new Error(meta.reason);
  if (!attachmentSignatureMatches(attachment.contentType, bytes)) {
    throw new Error("Isi lampiran tidak cocok dengan tipe berkasnya.");
  }
  const path = `${merchantId}/${ticketId}/${randomUUID()}.${meta.extension}`;
  const { error } = await supabaseAdmin.storage
    .from(SUPPORT_BUCKET)
    .upload(path, bytes, { contentType: attachment.contentType, upsert: false });
  if (error) {
    throw new Error(
      `Lampiran gagal diunggah (${error.message}). Bucket ${SUPPORT_BUCKET} mungkin belum dibuat; jalankan migration Pusat Bantuan.`,
    );
  }
  return {
    path,
    name: safeAttachmentName(attachment.name),
    type: attachment.contentType,
    size: bytes.byteLength,
  };
}

async function insertMessage(input: {
  ticket: TicketRow;
  authorUserId: string;
  authorEmail: string | null;
  isAdmin: boolean;
  body: string;
  attachment?: AttachmentInput | undefined;
}): Promise<MessageRow> {
  const body = input.body.trim();
  if (body.length < 1 || body.length > 5000) {
    throw new Error("Isi pesan harus 1 sampai 5000 karakter.");
  }
  const uploaded = input.attachment
    ? await uploadAttachment(input.ticket.merchant_id, input.ticket.id, input.attachment)
    : null;
  const { data, error } = await messages()
    .insert({
      ticket_id: input.ticket.id,
      author_user_id: input.authorUserId,
      author_email: input.authorEmail,
      is_admin: input.isAdmin,
      body,
      attachment_path: uploaded?.path ?? null,
      attachment_name: uploaded?.name ?? null,
      attachment_type: uploaded?.type ?? null,
      attachment_size: uploaded?.size ?? null,
    })
    .select(MESSAGE_COLUMNS)
    .single();
  if (error || !data) {
    if (uploaded) {
      void supabaseAdmin.storage.from(SUPPORT_BUCKET).remove([uploaded.path]);
    }
    throw new Error(error?.message ?? "Gagal menyimpan pesan.");
  }
  const nowIso = new Date().toISOString();
  await tickets()
    .update({
      status: statusAfterReply(input.ticket.status, input.isAdmin),
      last_message_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", input.ticket.id);
  return data;
}

export async function createTicket(input: {
  merchantId: string;
  authorUserId: string;
  authorEmail: string | null;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  body: string;
  attachment?: AttachmentInput | undefined;
}): Promise<TicketDetail> {
  const subject = input.subject.trim();
  if (subject.length < 3 || subject.length > 160) {
    throw new Error("Judul tiket harus 3 sampai 160 karakter.");
  }
  const { data: ticket, error } = await tickets()
    .insert({
      merchant_id: input.merchantId,
      created_by: input.authorUserId,
      created_by_email: input.authorEmail,
      subject,
      category: input.category,
      priority: input.priority,
      status: "open",
    })
    .select(TICKET_COLUMNS)
    .single();
  if (error || !ticket) {
    if (isTableMissing(error)) throw new Error(MIGRATION_HINT);
    throw new Error(error?.message ?? "Gagal membuat tiket.");
  }
  try {
    await insertMessage({
      ticket,
      authorUserId: input.authorUserId,
      authorEmail: input.authorEmail,
      isAdmin: false,
      body: input.body,
      attachment: input.attachment,
    });
  } catch (error) {
    // Jangan tinggalkan tiket kosong bila pesan pertama gagal.
    await tickets().delete().eq("id", ticket.id);
    throw error;
  }
  await writeAuditLog({
    merchantId: input.merchantId,
    userId: input.authorUserId,
    action: "support_ticket_created",
    targetType: "support_ticket",
    targetId: ticket.id,
    metadata: { category: input.category, priority: input.priority },
  });
  return getTicketDetail({
    ticketId: ticket.id,
    merchantId: input.merchantId,
    isGlobalAdmin: false,
    selfUserId: input.authorUserId,
  });
}

export async function getTicketDetail(input: {
  ticketId: string;
  merchantId: string;
  isGlobalAdmin: boolean;
  selfUserId: string;
}): Promise<TicketDetail> {
  const ticket = await getTicketRow(input.ticketId);
  assertTicketAccess(ticket, input.merchantId, input.isGlobalAdmin);
  const { data, error } = await messages()
    .select(MESSAGE_COLUMNS)
    .eq("ticket_id", ticket.id)
    .order("created_at", { ascending: true })
    .limit(500);
  if (error) throw new Error(error.message);
  let storeName: string | null = null;
  if (input.isGlobalAdmin) {
    const { data: merchant } = await supabaseAdmin
      .from("merchants")
      .select("store_name")
      .eq("id", ticket.merchant_id)
      .maybeSingle();
    storeName = merchant?.store_name ?? null;
  }
  return {
    ticket: toListItem(ticket, storeName),
    messages: (data ?? []).map((row) => ({
      id: row.id,
      authorEmail: row.author_email,
      isAdmin: row.is_admin,
      isSelf: row.author_user_id === input.selfUserId,
      body: row.body,
      attachment: row.attachment_path
        ? {
            name: row.attachment_name ?? "lampiran",
            type: row.attachment_type,
            size: row.attachment_size,
          }
        : null,
      createdAt: row.created_at,
    })),
  };
}

export async function replyToTicket(input: {
  ticketId: string;
  merchantId: string;
  authorUserId: string;
  authorEmail: string | null;
  isGlobalAdmin: boolean;
  body: string;
  attachment?: AttachmentInput | undefined;
}): Promise<TicketDetail> {
  const ticket = await getTicketRow(input.ticketId);
  assertTicketAccess(ticket, input.merchantId, input.isGlobalAdmin);
  if (!canReplyToTicket(ticket.status)) {
    throw new Error("Tiket ini sudah ditutup. Buat tiket baru bila masih perlu bantuan.");
  }
  await insertMessage({
    ticket,
    authorUserId: input.authorUserId,
    authorEmail: input.authorEmail,
    isAdmin: input.isGlobalAdmin,
    body: input.body,
    attachment: input.attachment,
  });
  await writeAuditLog({
    merchantId: ticket.merchant_id,
    userId: input.authorUserId,
    action: input.isGlobalAdmin ? "support_admin_replied" : "support_ticket_replied",
    targetType: "support_ticket",
    targetId: ticket.id,
  });
  return getTicketDetail({
    ticketId: ticket.id,
    merchantId: input.merchantId,
    isGlobalAdmin: input.isGlobalAdmin,
    selfUserId: input.authorUserId,
  });
}

/** Ubah status/prioritas: admin global, atau pemilik tiket menutup/membuka lagi. */
export async function updateTicketState(input: {
  ticketId: string;
  merchantId: string;
  actorUserId: string;
  isGlobalAdmin: boolean;
  status?: TicketStatus;
  priority?: TicketPriority;
}): Promise<TicketDetail> {
  const ticket = await getTicketRow(input.ticketId);
  assertTicketAccess(ticket, input.merchantId, input.isGlobalAdmin);
  if (!input.isGlobalAdmin) {
    // Pengguna hanya boleh menutup tiketnya atau membukanya lagi.
    if (input.priority) {
      throw new Error("Prioritas hanya bisa diubah admin FALYZX.");
    }
    if (input.status && input.status !== "closed" && input.status !== "open") {
      throw new Error("Status itu hanya bisa diatur admin FALYZX.");
    }
  }
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.status) patch["status"] = input.status;
  if (input.priority) patch["priority"] = input.priority;
  const { error } = await tickets().update(patch).eq("id", ticket.id);
  if (error) throw new Error(error.message);
  await writeAuditLog({
    merchantId: ticket.merchant_id,
    userId: input.actorUserId,
    action: "support_ticket_state_changed",
    targetType: "support_ticket",
    targetId: ticket.id,
    metadata: {
      status: input.status ?? ticket.status,
      priority: input.priority ?? ticket.priority,
    },
  });
  return getTicketDetail({
    ticketId: ticket.id,
    merchantId: input.merchantId,
    isGlobalAdmin: input.isGlobalAdmin,
    selfUserId: input.actorUserId,
  });
}

/** Signed URL pendek untuk lampiran, setelah hak akses tiket diperiksa. */
export async function getAttachmentDownloadUrl(input: {
  ticketId: string;
  messageId: string;
  merchantId: string;
  isGlobalAdmin: boolean;
}): Promise<{ url: string; name: string; expiresInSeconds: number }> {
  const ticket = await getTicketRow(input.ticketId);
  assertTicketAccess(ticket, input.merchantId, input.isGlobalAdmin);
  const { data: message, error } = await messages()
    .select(MESSAGE_COLUMNS)
    .eq("id", input.messageId)
    .eq("ticket_id", ticket.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!message?.attachment_path) throw new Error("Lampiran tidak ditemukan.");
  const { data, error: signError } = await supabaseAdmin.storage
    .from(SUPPORT_BUCKET)
    .createSignedUrl(message.attachment_path, SIGNED_URL_SECONDS);
  if (signError || !data?.signedUrl) {
    throw new Error("Tautan lampiran gagal dibuat. Coba lagi.");
  }
  return {
    url: data.signedUrl,
    name: message.attachment_name ?? "lampiran",
    expiresInSeconds: SIGNED_URL_SECONDS,
  };
}
