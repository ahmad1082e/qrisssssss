/**
 * Batch B Advanced Enterprise: permission tim, paket langganan, dan
 * Pusat Bantuan. Hanya logika murni dengan data contoh buatan.
 */
import test from "node:test";
import assert from "node:assert/strict";

const {
  can,
  decideEffectiveMerchant,
  decideInviteAcceptance,
  inviteExpiresAt,
  isValidEmail,
  normalizeEmail,
  PERMISSIONS,
} = await import("../src/lib/team-shared.ts");
const {
  PLANS,
  decideApiQuota,
  decideDeviceAddition,
  effectivePlan,
  periodEndForMonths,
  usagePercent,
} = await import("../src/lib/subscription-shared.ts");
const {
  ATTACHMENT_MAX_BYTES,
  attachmentSignatureMatches,
  canReplyToTicket,
  safeAttachmentName,
  statusAfterReply,
  validateAttachmentMeta,
} = await import("../src/lib/support-shared.ts");

const NOW = new Date("2026-12-13T12:00:00Z");

test("permission: pemilik boleh semua; admin bukan owner untuk aksi sensitif", () => {
  for (const permission of PERMISSIONS) {
    assert.equal(can("owner", permission), true, permission);
  }
  for (const permission of ["qris.manage", "api_keys.manage", "team.manage", "subscription.manage", "backup.view"]) {
    assert.equal(can("admin", permission), false, permission);
  }
  assert.equal(can("admin", "settings.manage"), true);
  assert.equal(can("admin", "devices.manage"), true);
});

test("permission: developer integrasi dan playground, bukan tim/API key/pengaturan", () => {
  assert.equal(can("developer", "integrations.manage"), true);
  assert.equal(can("developer", "playground.use"), true);
  assert.equal(can("developer", "support.write"), true);
  assert.equal(can("developer", "team.manage"), false);
  assert.equal(can("developer", "api_keys.manage"), false);
  assert.equal(can("developer", "settings.manage"), false);
  assert.equal(can("developer", "reports.export"), false);
  assert.equal(can("developer", "transactions.write"), false);
  assert.equal(can("developer", "subscription.manage"), false);
});

test("permission: finance transaksi dan laporan, bukan integrasi/pengaturan", () => {
  assert.equal(can("finance", "transactions.write"), true);
  assert.equal(can("finance", "reports.export"), true);
  assert.equal(can("finance", "support.write"), true);
  assert.equal(can("finance", "integrations.manage"), false);
  assert.equal(can("finance", "api_keys.manage"), false);
  assert.equal(can("finance", "team.manage"), false);
  assert.equal(can("finance", "settings.manage"), false);
});

test("permission: viewer baca saja", () => {
  assert.equal(can("viewer", "read"), true);
  for (const permission of PERMISSIONS.filter((p) => p !== "read")) {
    assert.equal(can("viewer", permission), false, permission);
  }
});

test("merchant efektif: anggota tanpa toko ber-QRIS masuk toko tim", () => {
  assert.deepEqual(
    decideEffectiveMerchant({ ownMerchant: null, membership: { merchantId: "m1" } }),
    { kind: "member", merchantId: "m1" },
  );
  assert.deepEqual(
    decideEffectiveMerchant({
      ownMerchant: { id: "m2", hasQris: false },
      membership: { merchantId: "m1" },
    }),
    { kind: "member", merchantId: "m1" },
  );
});

test("merchant efektif: pemilik toko ber-QRIS tetap di tokonya sendiri", () => {
  assert.deepEqual(
    decideEffectiveMerchant({
      ownMerchant: { id: "m2", hasQris: true },
      membership: { merchantId: "m1" },
    }),
    { kind: "owner" },
  );
  assert.deepEqual(
    decideEffectiveMerchant({ ownMerchant: { id: "m2", hasQris: true }, membership: null }),
    { kind: "owner" },
  );
  assert.deepEqual(decideEffectiveMerchant({ ownMerchant: null, membership: null }), {
    kind: "owner",
  });
});

test("undangan: diterima hanya email cocok, status invited, belum kedaluwarsa", () => {
  const base = {
    status: "invited",
    inviteEmail: "Kasir@Toko.id",
    loginEmail: "kasir@toko.id",
    expiresAtIso: inviteExpiresAt(NOW).toISOString(),
    now: NOW,
  };
  assert.deepEqual(decideInviteAcceptance(base), { ok: true });
  assert.equal(decideInviteAcceptance({ ...base, loginEmail: "lain@toko.id" }).ok, false);
  assert.equal(decideInviteAcceptance({ ...base, loginEmail: null }).ok, false);
  assert.equal(decideInviteAcceptance({ ...base, status: "active" }).ok, false);
  assert.equal(decideInviteAcceptance({ ...base, status: "revoked" }).ok, false);
  assert.equal(
    decideInviteAcceptance({ ...base, expiresAtIso: "2026-12-01T00:00:00Z" }).ok,
    false,
  );
  assert.equal(decideInviteAcceptance({ ...base, expiresAtIso: null }).ok, false);
});

test("email dinormalkan dan divalidasi", () => {
  assert.equal(normalizeEmail("  A@B.id "), "a@b.id");
  assert.equal(isValidEmail("a@b.id"), true);
  assert.equal(isValidEmail("bukan-email"), false);
  assert.equal(isValidEmail("a@b"), false);
});

test("paket: tanpa baris = Free bawaan belum eksplisit", () => {
  const eff = effectivePlan(null, NOW);
  assert.equal(eff.plan, "free");
  assert.equal(eff.explicit, false);
  assert.equal(eff.limits.maxDevices, PLANS.free.maxDevices);
});

test("paket: berbayar aktif, kedaluwarsa dan dibatalkan turun ke Free", () => {
  const active = effectivePlan(
    {
      plan: "pro",
      status: "active",
      currentPeriodStart: "2026-12-01T00:00:00Z",
      currentPeriodEnd: "2027-01-01T00:00:00Z",
    },
    NOW,
  );
  assert.equal(active.plan, "pro");
  assert.equal(active.explicit, true);
  assert.equal(active.expired, false);

  const expired = effectivePlan(
    {
      plan: "pro",
      status: "active",
      currentPeriodStart: "2026-11-01T00:00:00Z",
      currentPeriodEnd: "2026-12-01T00:00:00Z",
    },
    NOW,
  );
  assert.equal(expired.plan, "free");
  assert.equal(expired.expired, true);
  assert.equal(expired.explicit, true);

  const cancelled = effectivePlan(
    {
      plan: "business",
      status: "cancelled",
      currentPeriodStart: "2026-12-01T00:00:00Z",
      currentPeriodEnd: "2027-12-01T00:00:00Z",
    },
    NOW,
  );
  assert.equal(cancelled.plan, "free");
  assert.equal(cancelled.expired, true);
});

test("batas perangkat: penambahan di atas batas ditolak, di bawah diizinkan", () => {
  assert.equal(
    decideDeviceAddition({ activeDeviceCount: 1, limits: PLANS.free }).allowed,
    true,
  );
  const denied = decideDeviceAddition({ activeDeviceCount: 2, limits: PLANS.free });
  assert.equal(denied.allowed, false);
  assert.match(denied.reason, /tetap jalan/);
  // Merchant lama di atas batas: penambahan tetap ditolak, yang lama jalan.
  assert.equal(
    decideDeviceAddition({ activeDeviceCount: 9, limits: PLANS.free }).allowed,
    false,
  );
  assert.equal(
    decideDeviceAddition({ activeDeviceCount: 4, limits: PLANS.pro }).allowed,
    true,
  );
});

test("kuota API: tanpa paket eksplisit tidak ditegakkan (merchant lama aman)", () => {
  const eff = effectivePlan(null, NOW);
  assert.equal(decideApiQuota({ effective: eff, usageThisMonth: 999_999 }).allowed, true);
});

test("kuota API: paket eksplisit ditegakkan di batas bulan berjalan", () => {
  const eff = effectivePlan(
    {
      plan: "free",
      status: "active",
      currentPeriodStart: null,
      currentPeriodEnd: null,
    },
    NOW,
  );
  assert.equal(
    decideApiQuota({ effective: eff, usageThisMonth: PLANS.free.apiQuotaPerMonth - 1 })
      .allowed,
    true,
  );
  const denied = decideApiQuota({
    effective: eff,
    usageThisMonth: PLANS.free.apiQuotaPerMonth,
  });
  assert.equal(denied.allowed, false);
  assert.match(denied.reason, /Kuota API/);
});

test("masa aktif paket dari durasi bulan dan persen pemakaian", () => {
  assert.equal(
    periodEndForMonths(new Date("2026-12-13T00:00:00Z"), 3).toISOString(),
    "2027-03-13T00:00:00.000Z",
  );
  assert.equal(usagePercent(50, 200), 25);
  assert.equal(usagePercent(300, 200), 100);
  assert.equal(usagePercent(1, 0), null);
});

test("tiket: status sesudah balasan admin dan pengguna", () => {
  assert.equal(statusAfterReply("open", true), "waiting_user");
  assert.equal(statusAfterReply("resolved", true), "resolved");
  assert.equal(statusAfterReply("waiting_user", false), "open");
  assert.equal(statusAfterReply("resolved", false), "open");
  assert.equal(statusAfterReply("in_progress", false), "in_progress");
  assert.equal(canReplyToTicket("open"), true);
  assert.equal(canReplyToTicket("closed"), false);
});

test("lampiran: tipe dan ukuran divalidasi", () => {
  assert.deepEqual(validateAttachmentMeta({ contentType: "image/png", sizeBytes: 100 }), {
    ok: true,
    extension: "png",
  });
  assert.equal(
    validateAttachmentMeta({ contentType: "application/x-msdownload", sizeBytes: 100 }).ok,
    false,
  );
  assert.equal(
    validateAttachmentMeta({
      contentType: "image/png",
      sizeBytes: ATTACHMENT_MAX_BYTES + 1,
    }).ok,
    false,
  );
  assert.equal(validateAttachmentMeta({ contentType: "image/png", sizeBytes: 0 }).ok, false);
});

test("lampiran: tanda tangan byte harus cocok dengan tipe", () => {
  assert.equal(
    attachmentSignatureMatches("image/png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1])),
    true,
  );
  assert.equal(
    attachmentSignatureMatches("image/png", new Uint8Array([0x4d, 0x5a, 0x90, 0x00])),
    false,
  );
  assert.equal(
    attachmentSignatureMatches("application/pdf", new TextEncoder().encode("%PDF-1.7")),
    true,
  );
  assert.equal(
    attachmentSignatureMatches("text/plain", new TextEncoder().encode("halo")),
    true,
  );
  assert.equal(attachmentSignatureMatches("text/plain", new Uint8Array([65, 0, 66])), false);
});

test("nama lampiran dibersihkan dari path", () => {
  assert.equal(safeAttachmentName("../../etc/passwd"), "passwd");
  assert.equal(safeAttachmentName("bukti bayar (1).png"), "bukti bayar _1_.png");
  assert.equal(safeAttachmentName(""), "lampiran");
});
