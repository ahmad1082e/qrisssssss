/**
 * Logika murni Tim (Batch B): role anggota merchant dan permission.
 * Dipakai server (penegakan), UI (sembunyikan aksi yang pasti ditolak),
 * dan tes. Server tetap sumber keputusan; UI hanya petunjuk.
 */

export const MEMBER_ROLES = ["admin", "developer", "finance", "viewer"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

/** Role efektif di satu merchant: pemilik toko atau role anggota. */
export type EffectiveRole = "owner" | MemberRole;

export const MEMBER_ROLE_LABELS: Record<EffectiveRole, string> = {
  owner: "Pemilik",
  admin: "Admin",
  developer: "Developer",
  finance: "Finance",
  viewer: "Viewer",
};

export const MEMBER_ROLE_DESCRIPTIONS: Record<MemberRole, string> = {
  admin: "Kelola transaksi, perangkat, dan pengaturan toko. QRIS, API key, tim, paket, dan backup khusus pemilik.",
  developer: "Integrasi, webhook, dan playground API.",
  finance: "Transaksi, laporan, dan export data penjualan.",
  viewer: "Baca saja, tanpa mengubah apa pun.",
};

export const PERMISSIONS = [
  "read",
  "transactions.write",
  "reports.export",
  "integrations.manage",
  "playground.use",
  "api_keys.manage",
  "settings.manage",
  "qris.manage",
  "team.manage",
  "subscription.manage",
  "devices.manage",
  "support.write",
  "backup.view",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<EffectiveRole, readonly Permission[]> = {
  owner: PERMISSIONS,
  // Admin merchant BUKAN owner: QRIS tujuan, API key, tim, paket, dan
  // backup global khusus pemilik (audit H-05).
  admin: [
    "read",
    "transactions.write",
    "reports.export",
    "integrations.manage",
    "playground.use",
    "settings.manage",
    "devices.manage",
    "support.write",
  ],
  developer: ["read", "integrations.manage", "playground.use", "support.write"],
  finance: ["read", "transactions.write", "reports.export", "support.write"],
  viewer: ["read"],
};

export function can(role: EffectiveRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function permissionsForRole(role: EffectiveRole): Permission[] {
  return [...ROLE_PERMISSIONS[role]];
}

export function isMemberRole(value: unknown): value is MemberRole {
  return typeof value === "string" && (MEMBER_ROLES as readonly string[]).includes(value);
}

export type MemberStatus = "invited" | "active" | "revoked";

export const MEMBER_STATUS_LABELS: Record<MemberStatus, string> = {
  invited: "Menunggu diterima",
  active: "Aktif",
  revoked: "Dicabut",
};

/** Undangan berlaku 7 hari sejak dibuat. */
export const INVITE_TTL_DAYS = 7;

export function inviteExpiresAt(now: Date): Date {
  return new Date(now.getTime() + INVITE_TTL_DAYS * 86_400_000);
}

export function isInviteExpired(expiresAtIso: string | null, now: Date): boolean {
  if (!expiresAtIso) return true;
  const t = Date.parse(expiresAtIso);
  return Number.isNaN(t) || t <= now.getTime();
}

/** Email dinormalkan huruf kecil + tanpa spasi tepi untuk pencocokan undangan. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const e = normalizeEmail(email);
  return e.length >= 3 && e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

/**
 * Keputusan terima undangan (murni, dites): hanya status invited, belum
 * kedaluwarsa, dan email login sama dengan email undangan.
 */
export function decideInviteAcceptance(input: {
  status: MemberStatus;
  inviteEmail: string;
  loginEmail: string | null | undefined;
  expiresAtIso: string | null;
  now: Date;
}): { ok: true } | { ok: false; reason: string } {
  if (input.status === "active") return { ok: false, reason: "Undangan ini sudah diterima." };
  if (input.status === "revoked") return { ok: false, reason: "Undangan ini sudah dicabut." };
  if (isInviteExpired(input.expiresAtIso, input.now)) {
    return { ok: false, reason: "Undangan ini sudah kedaluwarsa. Minta undangan baru." };
  }
  if (!input.loginEmail || normalizeEmail(input.loginEmail) !== normalizeEmail(input.inviteEmail)) {
    return {
      ok: false,
      reason: "Email akun kamu tidak sama dengan email undangan. Masuk dengan email yang diundang.",
    };
  }
  return { ok: true };
}

/**
 * Merchant efektif (murni, dites): keanggotaan aktif dipakai bila toko
 * sendiri belum punya QRIS (akun baru hasil undangan). Pemilik toko yang
 * sudah jalan tetap melihat tokonya sendiri walau diundang ke toko lain.
 * Satu merchant efektif per akun pada tahap ini.
 */
export function decideEffectiveMerchant(input: {
  ownMerchant: { id: string; hasQris: boolean } | null;
  membership: { merchantId: string } | null;
}): { kind: "owner" } | { kind: "member"; merchantId: string } {
  if (input.membership && (!input.ownMerchant || !input.ownMerchant.hasQris)) {
    if (!input.ownMerchant || input.membership.merchantId !== input.ownMerchant.id) {
      return { kind: "member", merchantId: input.membership.merchantId };
    }
  }
  return { kind: "owner" };
}
