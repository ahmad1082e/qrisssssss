/**
 * Logika murni paket langganan (Batch B): batas perangkat dan kuota API
 * per paket, masa aktif, dan keputusan penegakan. Dipakai server, UI,
 * dan tes supaya angka yang tampil sama dengan yang ditegakkan.
 *
 * Aturan tidak memutus merchant lama:
 * - Perangkat yang sudah terdaftar tidak pernah dimatikan karena paket.
 *   Batas hanya menolak penambahan perangkat BARU di atas batas.
 * - Kuota API hanya ditegakkan bila baris subscription sudah ditetapkan
 *   (pemilik/admin memilih paket). Tanpa baris, paket tampil Free dan
 *   pemakaian tetap dihitung, tetapi API yang sudah jalan tidak diputus.
 */

export const PLAN_IDS = ["free", "pro", "business"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export type PlanLimits = {
  id: PlanId;
  label: string;
  /** Perangkat forwarder aktif maksimal. */
  maxDevices: number;
  /** Tagihan dibuat lewat API publik per bulan kalender (WIB). */
  apiQuotaPerMonth: number;
  description: string;
};

export const PLANS: Record<PlanId, PlanLimits> = {
  free: {
    id: "free",
    label: "Free",
    maxDevices: 2,
    apiQuotaPerMonth: 1_000,
    description: "Untuk satu toko yang baru mulai menerima QRIS.",
  },
  pro: {
    id: "pro",
    label: "Pro",
    maxDevices: 5,
    apiQuotaPerMonth: 10_000,
    description: "Untuk toko dengan beberapa kasir dan pemakaian API rutin.",
  },
  business: {
    id: "business",
    label: "Business",
    maxDevices: 20,
    apiQuotaPerMonth: 100_000,
    description: "Untuk pemakaian besar dengan banyak perangkat.",
  },
};

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && (PLAN_IDS as readonly string[]).includes(value);
}

export type SubscriptionRowLike = {
  plan: PlanId;
  status: "active" | "cancelled";
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
};

export type EffectivePlan = {
  plan: PlanId;
  limits: PlanLimits;
  /** true bila baris subscription ada (paket pernah ditetapkan). */
  explicit: boolean;
  /** true bila paket berbayar sudah lewat masa aktifnya. */
  expired: boolean;
  periodEnd: string | null;
};

/**
 * Paket efektif dari baris subscription (atau ketiadaannya).
 * Tanpa baris = Free bawaan, belum ditegakkan kuotanya.
 * Paket berbayar yang kedaluwarsa/dibatalkan turun ke Free.
 */
export function effectivePlan(row: SubscriptionRowLike | null, now: Date): EffectivePlan {
  if (!row) {
    return { plan: "free", limits: PLANS.free, explicit: false, expired: false, periodEnd: null };
  }
  const endMs = row.currentPeriodEnd ? Date.parse(row.currentPeriodEnd) : NaN;
  const expired =
    row.plan !== "free" &&
    (row.status === "cancelled" || (!Number.isNaN(endMs) && endMs <= now.getTime()));
  if (expired) {
    return {
      plan: "free",
      limits: PLANS.free,
      explicit: true,
      expired: true,
      periodEnd: row.currentPeriodEnd,
    };
  }
  return {
    plan: row.plan,
    limits: PLANS[row.plan],
    explicit: true,
    expired: false,
    periodEnd: row.currentPeriodEnd,
  };
}

/**
 * Boleh tambah perangkat baru? Perangkat lama tidak dihitung ulang untuk
 * dimatikan; hanya penambahan yang melewati batas yang ditolak.
 */
export function decideDeviceAddition(input: {
  activeDeviceCount: number;
  limits: PlanLimits;
}): { allowed: true } | { allowed: false; reason: string } {
  if (input.activeDeviceCount < input.limits.maxDevices) return { allowed: true };
  return {
    allowed: false,
    reason: `Batas perangkat paket ${input.limits.label} adalah ${input.limits.maxDevices}. Putuskan perangkat lama atau naikkan paket untuk menambah perangkat baru. Perangkat yang sudah terdaftar tetap jalan.`,
  };
}

/**
 * Kuota API bulan berjalan. Hanya ditegakkan untuk paket yang sudah
 * ditetapkan (explicit). Tanpa baris subscription, selalu diizinkan
 * supaya API merchant lama tidak terputus tiba-tiba.
 */
export function decideApiQuota(input: {
  effective: EffectivePlan;
  usageThisMonth: number;
}): { allowed: true } | { allowed: false; reason: string } {
  if (!input.effective.explicit) return { allowed: true };
  if (input.usageThisMonth < input.effective.limits.apiQuotaPerMonth) {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason: `Kuota API paket ${input.effective.limits.label} bulan ini sudah habis (${input.effective.limits.apiQuotaPerMonth} tagihan). Kuota terisi lagi bulan depan, atau naikkan paket di dashboard.`,
  };
}

/** Akhir masa aktif dari durasi bulan yang dipilih saat ubah paket manual. */
export function periodEndForMonths(start: Date, months: number): Date {
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + months);
  return end;
}

export const PLAN_MONTH_OPTIONS = [1, 3, 6, 12] as const;

/** Persen pemakaian untuk tampilan; null bila batas tidak diketahui. */
export function usagePercent(used: number, limit: number): number | null {
  if (limit <= 0) return null;
  return Math.min(100, Math.round((used / limit) * 100));
}
