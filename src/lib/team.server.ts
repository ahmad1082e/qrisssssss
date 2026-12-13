import { createHash, randomBytes } from "node:crypto";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { writeAuditLog } from "@/lib/audit.server";
import { ensureMerchant, type FullMerchant } from "@/lib/merchant.server";
import {
  can,
  decideEffectiveMerchant,
  decideInviteAcceptance,
  inviteExpiresAt,
  isValidEmail,
  normalizeEmail,
  type EffectiveRole,
  type MemberRole,
  type MemberStatus,
  type Permission,
} from "@/lib/team-shared";
import { isTableMissing, untypedTable, type DbError } from "@/lib/untyped-db.server";

/**
 * Tim merchant (Batch B). Tabel merchant_members server-only; token
 * undangan disimpan sebagai hash SHA-256 saja dan ditampilkan sekali.
 *
 * Degrade gracefully: bila migration 20261213060000 belum dijalankan,
 * resolusi merchant efektif jatuh ke pemilik saja (perilaku lama) dan
 * halaman Tim menampilkan available=false.
 */

export type MemberRow = {
  id: string;
  merchant_id: string;
  user_id: string | null;
  invite_email: string;
  role: MemberRole;
  status: MemberStatus;
  invite_token_hash: string | null;
  invite_expires_at: string | null;
  invited_by: string | null;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
  updated_at: string;
};

const MEMBER_COLUMNS =
  "id, merchant_id, user_id, invite_email, role, status, invite_token_hash, invite_expires_at, invited_by, accepted_at, revoked_at, created_at, updated_at";

const members = () => untypedTable<MemberRow>("merchant_members");

export type MerchantAccess = {
  merchant: FullMerchant;
  role: EffectiveRole;
  /** Baris keanggotaan aktif bila akses lewat tim, null untuk pemilik. */
  memberId: string | null;
};

export function requirePermission(role: EffectiveRole, permission: Permission): void {
  if (!can(role, permission)) {
    throw new Error("Akses ditolak: role kamu di toko ini tidak boleh melakukan tindakan itu.");
  }
}

async function findOwnMerchant(userId: string): Promise<FullMerchant | null> {
  const { data, error } = await supabaseAdmin
    .from("merchants")
    .select(
      "id, user_id, store_name, qris_static, qris_merchant_name, unique_code_enabled, qr_ttl_minutes, telegram_chat_id, telegram_link_token, created_at",
    )
    .eq("user_id", userId)
    .maybeSingle();
  if (error && error.code !== "PGRST116") throw new Error(error.message);
  return (data as FullMerchant | null) ?? null;
}

async function findMerchantById(merchantId: string): Promise<FullMerchant | null> {
  const { data, error } = await supabaseAdmin
    .from("merchants")
    .select(
      "id, user_id, store_name, qris_static, qris_merchant_name, unique_code_enabled, qr_ttl_minutes, telegram_chat_id, telegram_link_token, created_at",
    )
    .eq("id", merchantId)
    .maybeSingle();
  if (error && error.code !== "PGRST116") throw new Error(error.message);
  return (data as FullMerchant | null) ?? null;
}

let membersTableMissingUntil = 0;

/** Keanggotaan aktif tertua pengguna; null bila tidak ada / tabel belum ada. */
async function findActiveMembership(userId: string): Promise<MemberRow | null> {
  // Selama migration tim belum jalan, jangan query gagal di setiap
  // server function: ingat 5 menit.
  if (Date.now() < membersTableMissingUntil) return null;
  try {
    const { data, error } = await members()
      .select(MEMBER_COLUMNS)
      .eq("user_id", userId)
      .eq("status", "active")
      .order("created_at", { ascending: true })
      .limit(1);
    if (error) {
      if (isTableMissing(error)) {
        membersTableMissingUntil = Date.now() + 5 * 60_000;
      } else {
        console.warn("[team] Gagal membaca keanggotaan:", error.message);
      }
      return null;
    }
    return data?.[0] ?? null;
  } catch (error) {
    console.warn(
      "[team] Gagal membaca keanggotaan:",
      error instanceof Error ? error.message : "unknown error",
    );
    return null;
  }
}

/**
 * Merchant efektif untuk sesi login: pemilik toko, atau anggota aktif
 * tim toko lain (bila toko sendiri belum punya QRIS). Alur pemilik yang
 * sudah jalan tidak berubah: tanpa tabel tim / tanpa keanggotaan,
 * hasilnya persis ensureMerchant seperti sebelumnya.
 */
export async function resolveEffectiveMerchant(
  userId: string,
  fallbackName?: string,
): Promise<MerchantAccess> {
  const [own, membership] = await Promise.all([
    findOwnMerchant(userId),
    findActiveMembership(userId),
  ]);

  const decision = decideEffectiveMerchant({
    ownMerchant: own ? { id: own.id, hasQris: Boolean(own.qris_static) } : null,
    membership: membership ? { merchantId: membership.merchant_id } : null,
  });

  if (decision.kind === "member" && membership) {
    const merchant = await findMerchantById(decision.merchantId);
    if (merchant) {
      return { merchant, role: membership.role, memberId: membership.id };
    }
    // Merchant tim hilang (dihapus): jatuh ke toko sendiri.
  }

  const merchant = own ?? (await ensureMerchant(userId, fallbackName));
  return { merchant, role: "owner", memberId: null };
}

/* ---------- Daftar & kelola anggota ---------- */

export type MemberListItem = {
  id: string;
  email: string;
  role: MemberRole;
  status: MemberStatus;
  inviteExpiresAt: string | null;
  acceptedAt: string | null;
  createdAt: string;
  isSelf: boolean;
};

function toListItem(row: MemberRow, selfUserId: string): MemberListItem {
  return {
    id: row.id,
    email: row.invite_email,
    role: row.role,
    status: row.status,
    inviteExpiresAt: row.invite_expires_at,
    acceptedAt: row.accepted_at,
    createdAt: row.created_at,
    isSelf: row.user_id === selfUserId,
  };
}

export async function listMembers(
  merchantId: string,
  selfUserId: string,
): Promise<{ available: boolean; items: MemberListItem[] }> {
  const { data, error } = await members()
    .select(MEMBER_COLUMNS)
    .eq("merchant_id", merchantId)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) {
    if (isTableMissing(error)) return { available: false, items: [] };
    throw new Error(error.message);
  }
  return { available: true, items: (data ?? []).map((row) => toListItem(row, selfUserId)) };
}

function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type InviteResult = {
  member: MemberListItem;
  /** Token asli, ditampilkan sekali ke pengundang. Tidak tersimpan. */
  inviteToken: string;
  invitePath: string;
};

export async function createInvite(input: {
  merchantId: string;
  inviterUserId: string;
  email: string;
  role: MemberRole;
}): Promise<InviteResult> {
  const email = normalizeEmail(input.email);
  if (!isValidEmail(email)) throw new Error("Email undangan tidak valid.");

  // Tolak undangan untuk pemilik toko sendiri dan duplikat yang masih hidup.
  const merchant = await findMerchantById(input.merchantId);
  if (!merchant) throw new Error("Toko tidak ditemukan.");

  const { data: existing, error: existingError } = await members()
    .select(MEMBER_COLUMNS)
    .eq("merchant_id", input.merchantId)
    .eq("invite_email", email)
    .in("status", ["invited", "active"])
    .maybeSingle();
  if (existingError) {
    if (isTableMissing(existingError)) {
      throw new Error(
        "Fitur tim belum aktif. Jalankan migration 20261213060000_merchant_members.sql di Supabase dulu.",
      );
    }
    throw new Error(existingError.message);
  }
  if (existing?.status === "active") {
    throw new Error("Email itu sudah menjadi anggota aktif toko ini.");
  }

  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const row = {
    merchant_id: input.merchantId,
    user_id: null,
    invite_email: email,
    role: input.role,
    status: "invited",
    invite_token_hash: hashInviteToken(token),
    invite_expires_at: inviteExpiresAt(now).toISOString(),
    invited_by: input.inviterUserId,
    accepted_at: null,
    revoked_at: null,
    updated_at: now.toISOString(),
  };

  // Undangan lama yang belum diterima diganti tokennya (kirim ulang).
  const result = existing
    ? await members().update(row).eq("id", existing.id).select(MEMBER_COLUMNS).single()
    : await members().insert(row).select(MEMBER_COLUMNS).single();
  if (result.error || !result.data) {
    throw new Error(result.error?.message ?? "Gagal membuat undangan.");
  }

  await writeAuditLog({
    merchantId: input.merchantId,
    userId: input.inviterUserId,
    action: existing ? "team_invite_resent" : "team_invite_created",
    targetType: "merchant_member",
    targetId: result.data.id,
    metadata: { email, role: input.role },
  });

  return {
    member: toListItem(result.data, input.inviterUserId),
    inviteToken: token,
    invitePath: `/dashboard/team?invite=${encodeURIComponent(token)}`,
  };
}

export async function acceptInvite(input: {
  userId: string;
  loginEmail: string | null | undefined;
  token: string;
}): Promise<{ merchantId: string; storeName: string; role: MemberRole }> {
  const tokenHash = hashInviteToken(input.token.trim());
  const { data: row, error } = await members()
    .select(MEMBER_COLUMNS)
    .eq("invite_token_hash", tokenHash)
    .maybeSingle();
  if (error) {
    if (isTableMissing(error)) {
      throw new Error("Fitur tim belum aktif di server. Hubungi pemilik toko.");
    }
    throw new Error(error.message);
  }
  if (!row) throw new Error("Tautan undangan tidak ditemukan atau sudah diganti.");

  const decision = decideInviteAcceptance({
    status: row.status,
    inviteEmail: row.invite_email,
    loginEmail: input.loginEmail,
    expiresAtIso: row.invite_expires_at,
    now: new Date(),
  });
  if (!decision.ok) throw new Error(decision.reason);

  const merchant = await findMerchantById(row.merchant_id);
  if (!merchant) throw new Error("Toko pengundang tidak ditemukan.");
  if (merchant.user_id === input.userId) {
    throw new Error("Kamu pemilik toko ini, undangan tidak perlu diterima.");
  }

  const nowIso = new Date().toISOString();
  const { data: updated, error: updateError } = await members()
    .update({
      user_id: input.userId,
      status: "active",
      invite_token_hash: null,
      invite_expires_at: null,
      accepted_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", row.id)
    .eq("status", "invited")
    .select(MEMBER_COLUMNS)
    .maybeSingle();
  if (updateError) throw new Error(updateError.message);
  if (!updated) throw new Error("Undangan sudah diproses. Muat ulang halaman.");

  await writeAuditLog({
    merchantId: row.merchant_id,
    userId: input.userId,
    action: "team_invite_accepted",
    targetType: "merchant_member",
    targetId: row.id,
    metadata: { email: row.invite_email, role: row.role },
  });

  return { merchantId: row.merchant_id, storeName: merchant.store_name, role: row.role };
}

async function getMemberInMerchant(merchantId: string, memberId: string): Promise<MemberRow> {
  const { data, error } = await members()
    .select(MEMBER_COLUMNS)
    .eq("id", memberId)
    .eq("merchant_id", merchantId)
    .maybeSingle();
  if (error) {
    if (isTableMissing(error)) {
      throw new Error(
        "Fitur tim belum aktif. Jalankan migration 20261213060000_merchant_members.sql di Supabase dulu.",
      );
    }
    throw new Error(error.message);
  }
  if (!data) throw new Error("Anggota tidak ditemukan di toko ini.");
  return data;
}

export async function changeMemberRole(input: {
  merchantId: string;
  actorUserId: string;
  actorRole: EffectiveRole;
  memberId: string;
  role: MemberRole;
}): Promise<MemberListItem> {
  const target = await getMemberInMerchant(input.merchantId, input.memberId);
  if (target.status === "revoked") {
    throw new Error("Anggota yang sudah dicabut tidak bisa diubah rolenya.");
  }
  // Admin tidak bisa mengubah role dirinya sendiri (cegah kunci keluar);
  // pemilik tetap bisa mengubah semua anggota.
  if (input.actorRole !== "owner" && target.user_id === input.actorUserId) {
    throw new Error("Kamu tidak bisa mengubah role kamu sendiri. Minta pemilik toko.");
  }
  const { data, error } = await members()
    .update({ role: input.role, updated_at: new Date().toISOString() })
    .eq("id", target.id)
    .eq("merchant_id", input.merchantId)
    .select(MEMBER_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message ?? "Gagal mengubah role.");

  await writeAuditLog({
    merchantId: input.merchantId,
    userId: input.actorUserId,
    action: "team_member_role_changed",
    targetType: "merchant_member",
    targetId: target.id,
    metadata: { email: target.invite_email, from_role: target.role, to_role: input.role },
  });
  return toListItem(data, input.actorUserId);
}

export async function revokeMember(input: {
  merchantId: string;
  actorUserId: string;
  actorRole: EffectiveRole;
  memberId: string;
}): Promise<MemberListItem> {
  const target = await getMemberInMerchant(input.merchantId, input.memberId);
  if (target.status === "revoked") return toListItem(target, input.actorUserId);
  if (input.actorRole !== "owner" && target.user_id === input.actorUserId) {
    throw new Error("Kamu tidak bisa mencabut akses kamu sendiri dari halaman ini.");
  }
  const nowIso = new Date().toISOString();
  const { data, error } = await members()
    .update({
      status: "revoked",
      invite_token_hash: null,
      invite_expires_at: null,
      revoked_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", target.id)
    .eq("merchant_id", input.merchantId)
    .select(MEMBER_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message ?? "Gagal mencabut anggota.");

  await writeAuditLog({
    merchantId: input.merchantId,
    userId: input.actorUserId,
    action: target.status === "invited" ? "team_invite_revoked" : "team_member_revoked",
    targetType: "merchant_member",
    targetId: target.id,
    metadata: { email: target.invite_email, role: target.role },
  });
  return toListItem(data, input.actorUserId);
}

/** Undangan menunggu untuk email login ini (tanpa token). */
export async function listPendingInvitesForEmail(
  email: string | null | undefined,
): Promise<Array<{ storeName: string; role: MemberRole; expiresAt: string | null }>> {
  if (!email || !isValidEmail(email)) return [];
  const { data, error } = await members()
    .select(MEMBER_COLUMNS)
    .eq("invite_email", normalizeEmail(email))
    .eq("status", "invited")
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) return [];
  const out: Array<{ storeName: string; role: MemberRole; expiresAt: string | null }> = [];
  for (const row of data ?? []) {
    const merchant = await findMerchantById(row.merchant_id);
    out.push({
      storeName: merchant?.store_name ?? "Toko",
      role: row.role,
      expiresAt: row.invite_expires_at,
    });
  }
  return out;
}

export type { DbError };
