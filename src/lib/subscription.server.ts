import { dbError } from "@/lib/db-error";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { wibDateString, wibDayStart } from "@/lib/analytics-shared";
import { writeAuditLog } from "@/lib/audit.server";
import {
  decideApiQuota,
  effectivePlan,
  periodEndForMonths,
  type EffectivePlan,
  type PlanId,
} from "@/lib/subscription-shared";
import { isTableMissing, untypedTable } from "@/lib/untyped-db.server";

/**
 * Paket langganan merchant (Batch B).
 *
 * Degrade gracefully: migration 20261213070000 belum dijalankan atau
 * baris subscription belum ada = Free bawaan. Kuota API hanya
 * ditegakkan untuk paket yang sudah ditetapkan pemilik/admin, supaya
 * API merchant lama tidak terputus. Batas perangkat menolak perangkat
 * BARU di atas batas; perangkat lama tidak pernah dimatikan.
 *
 * Pemakaian API dihitung dari usage yang sudah tercatat: jumlah
 * tagihan yang dibuat bulan kalender berjalan (WIB), sama seperti
 * angka pemakaian di halaman Developer & API.
 */

export type SubscriptionRow = {
  id: string;
  merchant_id: string;
  plan: PlanId;
  status: "active" | "cancelled";
  current_period_start: string | null;
  current_period_end: string | null;
  payment_note: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type SubscriptionHistoryRow = {
  id: string;
  merchant_id: string;
  from_plan: PlanId | null;
  to_plan: PlanId;
  months: number | null;
  period_start: string | null;
  period_end: string | null;
  note: string | null;
  changed_by: string | null;
  changed_by_email: string | null;
  created_at: string;
};

const SUB_COLUMNS =
  "id, merchant_id, plan, status, current_period_start, current_period_end, payment_note, updated_by, created_at, updated_at";
const HISTORY_COLUMNS =
  "id, merchant_id, from_plan, to_plan, months, period_start, period_end, note, changed_by, changed_by_email, created_at";

const subscriptions = () => untypedTable<SubscriptionRow>("merchant_subscriptions");
const history = () => untypedTable<SubscriptionHistoryRow>("subscription_history");

export type SubscriptionState = {
  /** false bila migration belum dijalankan. */
  available: boolean;
  row: SubscriptionRow | null;
  effective: EffectivePlan;
};

export async function getSubscriptionState(merchantId: string): Promise<SubscriptionState> {
  const { data, error } = await subscriptions()
    .select(SUB_COLUMNS)
    .eq("merchant_id", merchantId)
    .maybeSingle();
  if (error) {
    if (isTableMissing(error)) {
      return { available: false, row: null, effective: effectivePlan(null, new Date()) };
    }
    throw dbError(error);
  }
  const row = data ?? null;
  return {
    available: true,
    row,
    effective: effectivePlan(
      row
        ? {
            plan: row.plan,
            status: row.status,
            currentPeriodStart: row.current_period_start,
            currentPeriodEnd: row.current_period_end,
          }
        : null,
      new Date(),
    ),
  };
}

/** Awal bulan kalender berjalan menurut WIB, sebagai instant UTC. */
export function wibMonthStart(now: Date): Date {
  const today = wibDateString(now); // YYYY-MM-DD di WIB
  return wibDayStart(`${today.slice(0, 7)}-01`);
}

export async function countApiUsageThisMonth(merchantId: string): Promise<number> {
  const startIso = wibMonthStart(new Date()).toISOString();
  const { count, error } = await supabaseAdmin
    .from("invoices")
    .select("id", { count: "exact", head: true })
    .eq("merchant_id", merchantId)
    .gte("created_at", startIso)
    .or("description.is.null,description.not.ilike.%[SANDBOX]%")
    .or("external_id.is.null,external_id.not.ilike.SANDBOX-%");
  if (error) throw dbError(error);
  return count ?? 0;
}

/** Perangkat aktif (belum diputuskan). Null bila tabel perangkat belum ada. */
export async function countActiveDevices(merchantId: string): Promise<number | null> {
  const devices = untypedTable<{ id: string }>("devices");
  const { count, error } = await devices
    .select("id", { count: "exact", head: true })
    .eq("merchant_id", merchantId)
    .is("revoked_at", null);
  if (error) {
    if (isTableMissing(error)) return null;
    console.warn("[subscription] Gagal menghitung perangkat:", error.message);
    return null;
  }
  return count ?? 0;
}

export type SubscriptionOverview = {
  available: boolean;
  plan: PlanId;
  planLabel: string;
  explicit: boolean;
  expired: boolean;
  periodStart: string | null;
  periodEnd: string | null;
  paymentNote: string | null;
  limits: { maxDevices: number; apiQuotaPerMonth: number };
  usage: {
    /** Null bila tabel perangkat belum aktif. */
    activeDevices: number | null;
    apiUsageThisMonth: number;
  };
  historyAvailable: boolean;
  history: Array<{
    id: string;
    fromPlan: PlanId | null;
    toPlan: PlanId;
    months: number | null;
    periodStart: string | null;
    periodEnd: string | null;
    note: string | null;
    changedByEmail: string | null;
    createdAt: string;
  }>;
};

export async function getSubscriptionOverview(merchantId: string): Promise<SubscriptionOverview> {
  const state = await getSubscriptionState(merchantId);
  const [activeDevices, apiUsageThisMonth, historyResult] = await Promise.all([
    countActiveDevices(merchantId),
    countApiUsageThisMonth(merchantId),
    history()
      .select(HISTORY_COLUMNS)
      .eq("merchant_id", merchantId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  const historyAvailable = !historyResult.error;
  return {
    available: state.available,
    plan: state.effective.plan,
    planLabel: state.effective.limits.label,
    explicit: state.effective.explicit,
    expired: state.effective.expired,
    periodStart: state.row?.current_period_start ?? null,
    periodEnd: state.effective.periodEnd,
    paymentNote: state.row?.payment_note ?? null,
    limits: {
      maxDevices: state.effective.limits.maxDevices,
      apiQuotaPerMonth: state.effective.limits.apiQuotaPerMonth,
    },
    usage: { activeDevices, apiUsageThisMonth },
    historyAvailable,
    history: historyAvailable
      ? (historyResult.data ?? []).map((row) => ({
          id: row.id,
          fromPlan: row.from_plan,
          toPlan: row.to_plan,
          months: row.months,
          periodStart: row.period_start,
          periodEnd: row.period_end,
          note: row.note,
          changedByEmail: row.changed_by_email,
          createdAt: row.created_at,
        }))
      : [],
  };
}

/**
 * Pengajuan naik paket oleh pemilik toko. Paket berbayar TIDAK aktif
 * dari sini: aktivasi hanya admin global (changePlan) setelah
 * pembayaran terverifikasi manual. Bila tabel pengajuan belum ada,
 * pengajuan dicatat di audit log dan pesan jujur dikembalikan.
 */
export async function requestPlanUpgrade(input: {
  merchantId: string;
  actorUserId: string;
  plan: PlanId;
  months: number | null;
  note: string | null;
}): Promise<{ recorded: boolean }> {
  const { untypedTable, isTableMissing } = await import("@/lib/untyped-db.server");
  const requests = untypedTable<{ id: string }>("subscription_requests");
  const { error } = await requests.insert({
    merchant_id: input.merchantId,
    requested_plan: input.plan,
    months: input.months ?? 1,
    note: input.note?.trim().slice(0, 300) || null,
    status: "pending",
    requested_by: input.actorUserId,
  });
  await writeAuditLog({
    merchantId: input.merchantId,
    userId: input.actorUserId,
    action: "subscription_upgrade_requested",
    targetType: "merchant_subscription",
    metadata: { requested_plan: input.plan, months: input.months ?? 1 },
  });
  if (error && !isTableMissing(error)) {
    console.warn("[subscription] Pengajuan paket gagal dicatat:", error.message);
    return { recorded: false };
  }
  return { recorded: !error };
}

/**
 * Tetapkan paket oleh admin global setelah pembayaran terverifikasi,
 * atau turun ke free oleh pemilik. Bukan jalur merchant menaikkan
 * paket sendiri (lihat requestPlanUpgrade).
 */
export async function changePlan(input: {
  merchantId: string;
  actorUserId: string;
  actorEmail: string | null;
  plan: PlanId;
  months: number | null;
  note: string | null;
}): Promise<SubscriptionOverview> {
  const state = await getSubscriptionState(input.merchantId);
  if (!state.available) {
    throw new Error(
      "Fitur paket belum aktif. Jalankan migration 20261213070000_merchant_subscriptions.sql di Supabase dulu.",
    );
  }
  const now = new Date();
  const isFree = input.plan === "free";
  const months = isFree ? null : (input.months ?? 1);
  const periodStart = isFree ? null : now;
  const periodEnd = isFree || months === null ? null : periodEndForMonths(now, months);
  const note = input.note?.trim().slice(0, 300) || null;

  const { error } = await subscriptions()
    .upsert(
      {
        merchant_id: input.merchantId,
        plan: input.plan,
        status: "active",
        current_period_start: periodStart?.toISOString() ?? null,
        current_period_end: periodEnd?.toISOString() ?? null,
        payment_note: note,
        updated_by: input.actorUserId,
        updated_at: now.toISOString(),
      },
      { onConflict: "merchant_id" },
    )
    .select(SUB_COLUMNS)
    .single();
  if (error) {
    console.error("[subscription] changePlan gagal:", error.message);
    throw new Error("Gagal mengubah paket. Coba lagi sebentar.");
  }

  const { error: historyError } = await history().insert({
    merchant_id: input.merchantId,
    from_plan: state.effective.plan,
    to_plan: input.plan,
    months,
    period_start: periodStart?.toISOString() ?? null,
    period_end: periodEnd?.toISOString() ?? null,
    note,
    changed_by: input.actorUserId,
    changed_by_email: input.actorEmail,
  });
  if (historyError) {
    console.warn("[subscription] Riwayat paket gagal dicatat:", historyError.message);
  }

  await writeAuditLog({
    merchantId: input.merchantId,
    userId: input.actorUserId,
    action: "subscription_plan_changed",
    targetType: "merchant_subscription",
    metadata: {
      from_plan: state.effective.plan,
      to_plan: input.plan,
      months,
    },
  });

  return getSubscriptionOverview(input.merchantId);
}

/* ---------- Penegakan di jalur API publik ---------- */

const quotaCache = new Map<
  string,
  { checkedAt: number; allowed: boolean; reason?: string | undefined }
>();
const QUOTA_CACHE_MS = 15_000;

/**
 * Periksa kuota API sebelum membuat tagihan lewat API publik.
 * Fail-open pada error/migration belum jalan: jalur pembayaran tidak
 * boleh mati karena fitur paket. Hasil di-cache 15 detik per merchant
 * supaya tidak menambah query berat di setiap permintaan; kuota bisa
 * terlampaui sedikit dalam jendela itu.
 */
export async function checkApiQuotaForMerchant(
  merchantId: string,
): Promise<{ allowed: true } | { allowed: false; reason: string }> {
  const cached = quotaCache.get(merchantId);
  if (cached && Date.now() - cached.checkedAt < QUOTA_CACHE_MS) {
    return cached.allowed
      ? { allowed: true }
      : { allowed: false, reason: cached.reason ?? "Kuota API bulan ini sudah habis." };
  }
  try {
    const state = await getSubscriptionState(merchantId);
    if (!state.effective.explicit) {
      quotaCache.set(merchantId, { checkedAt: Date.now(), allowed: true });
      return { allowed: true };
    }
    const usage = await countApiUsageThisMonth(merchantId);
    const decision = decideApiQuota({ effective: state.effective, usageThisMonth: usage });
    quotaCache.set(merchantId, {
      checkedAt: Date.now(),
      allowed: decision.allowed,
      reason: decision.allowed ? undefined : decision.reason,
    });
    return decision;
  } catch (error) {
    console.warn(
      "[subscription] Pemeriksaan kuota gagal, permintaan diteruskan:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { allowed: true };
  }
}
