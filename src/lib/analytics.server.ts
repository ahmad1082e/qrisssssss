import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Pemanggil RPC agregasi analitik (migration
 * 20261213020000_analytics_aggregation.sql). Bila migration belum
 * dijalankan user, RPC tidak ada: fungsi di sini mengembalikan null dan
 * pemanggil memakai jalur lama dengan penanda jujur di UI. Error lain
 * juga menghasilkan null (angka fallback lebih baik daripada halaman
 * error), tetapi dicatat di log server tanpa data sensitif.
 */

export type AnalyticsRpcSummary = {
  current: {
    revenue: number;
    paidCount: number;
    totalTransactions: number;
    pendingCount: number;
    expiredCount: number;
    failedCount: number;
    cancelledCount: number;
    pendingExposure: number;
    highestTransaction: number;
    averageSettlementSeconds: number | null;
  };
  previous: { revenue: number; paidCount: number; totalTransactions: number };
  statusDistribution: Array<{ status: string; count: number }>;
  topChannels: Array<{ channel: string; count: number; revenue: number }>;
  hourly: Array<{ hour: number; count: number; volume: number }>;
  daily: Array<{ date: string; count: number; volume: number }>;
  dailyPrevious: Array<{ date: string; count: number; volume: number }>;
  monthly: Array<{ month: string; count: number; volume: number }>;
  weekly: Array<{ weekStart: string; count: number; volume: number }>;
  notificationSources: Array<{ source: string; count: number; matched: number }>;
  ticketSizes: { micro: number; medium: number; large: number };
};

type RpcCaller = (
  fn: string,
  args: Record<string, string>,
) => PromiseLike<{
  data: unknown;
  error: { code?: string; message: string } | null;
}>;

// RPC baru belum ada di types.ts hasil generate; panggil lewat cast sempit.
const callRpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as RpcCaller;

const num = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? value : Number(value ?? 0) || 0;

function parseSummary(raw: unknown): AnalyticsRpcSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const current = (r["current"] ?? {}) as Record<string, unknown>;
  const previous = (r["previous"] ?? {}) as Record<string, unknown>;
  const arr = (value: unknown): Array<Record<string, unknown>> =>
    Array.isArray(value) ? (value as Array<Record<string, unknown>>) : [];
  const ticket = (r["ticket_sizes"] ?? {}) as Record<string, unknown>;
  return {
    current: {
      revenue: num(current["revenue"]),
      paidCount: num(current["paid_count"]),
      totalTransactions: num(current["total_transactions"]),
      pendingCount: num(current["pending_count"]),
      expiredCount: num(current["expired_count"]),
      failedCount: num(current["failed_count"]),
      cancelledCount: num(current["cancelled_count"]),
      pendingExposure: num(current["pending_exposure"]),
      highestTransaction: num(current["highest_transaction"]),
      averageSettlementSeconds:
        current["average_settlement_seconds"] == null
          ? null
          : num(current["average_settlement_seconds"]),
    },
    previous: {
      revenue: num(previous["revenue"]),
      paidCount: num(previous["paid_count"]),
      totalTransactions: num(previous["total_transactions"]),
    },
    statusDistribution: arr(r["status_distribution"]).map((s) => ({
      status: String(s["status"] ?? ""),
      count: num(s["count"]),
    })),
    topChannels: arr(r["top_channels"]).map((c) => ({
      channel: String(c["channel"] ?? ""),
      count: num(c["count"]),
      revenue: num(c["revenue"]),
    })),
    hourly: arr(r["hourly"]).map((h) => ({
      hour: num(h["hour"]),
      count: num(h["count"]),
      volume: num(h["volume"]),
    })),
    daily: arr(r["daily"]).map((d) => ({
      date: String(d["date"] ?? ""),
      count: num(d["count"]),
      volume: num(d["volume"]),
    })),
    dailyPrevious: arr(r["daily_previous"]).map((d) => ({
      date: String(d["date"] ?? ""),
      count: num(d["count"]),
      volume: num(d["volume"]),
    })),
    monthly: arr(r["monthly"]).map((m) => ({
      month: String(m["month"] ?? ""),
      count: num(m["count"]),
      volume: num(m["volume"]),
    })),
    weekly: arr(r["weekly"]).map((w) => ({
      weekStart: String(w["week_start"] ?? ""),
      count: num(w["count"]),
      volume: num(w["volume"]),
    })),
    notificationSources: arr(r["notification_sources"]).map((n) => ({
      source: String(n["source"] ?? ""),
      count: num(n["count"]),
      matched: num(n["matched"]),
    })),
    ticketSizes: {
      micro: num(ticket["micro"]),
      medium: num(ticket["medium"]),
      large: num(ticket["large"]),
    },
  };
}

export async function fetchAnalyticsRpcSummary(
  merchantId: string,
  period: { rangeStart: Date; rangeEnd: Date; prevStart: Date; prevEnd: Date },
): Promise<AnalyticsRpcSummary | null> {
  try {
    const { data, error } = await callRpc("falyzx_analytics_summary", {
      p_merchant_id: merchantId,
      p_start: period.rangeStart.toISOString(),
      p_end: period.rangeEnd.toISOString(),
      p_prev_start: period.prevStart.toISOString(),
      p_prev_end: period.prevEnd.toISOString(),
    });
    if (error) {
      // PGRST202/42883 = fungsi belum ada (migration belum dijalankan).
      if (error.code !== "PGRST202" && error.code !== "42883") {
        console.error("RPC analitik gagal, memakai jalur fallback:", error.code ?? error.message);
      }
      return null;
    }
    return parseSummary(data);
  } catch {
    return null;
  }
}

export type WorkspaceStatsRpc = {
  paidToday: number;
  amountToday: number;
  pendingCount: number;
  totalInvoices: number;
  totalPaidCount: number;
  totalPaidAmount: number;
};

export async function fetchWorkspaceStatsRpc(
  merchantId: string,
  todayStart: Date,
  todayEnd: Date,
): Promise<WorkspaceStatsRpc | null> {
  try {
    const { data, error } = await callRpc("falyzx_workspace_stats", {
      p_merchant_id: merchantId,
      p_today_start: todayStart.toISOString(),
      p_today_end: todayEnd.toISOString(),
    });
    if (error || !data || typeof data !== "object") return null;
    const r = data as Record<string, unknown>;
    return {
      paidToday: num(r["paid_today"]),
      amountToday: num(r["amount_today"]),
      pendingCount: num(r["pending_count"]),
      totalInvoices: num(r["total_invoices"]),
      totalPaidCount: num(r["total_paid_count"]),
      totalPaidAmount: num(r["total_paid_amount"]),
    };
  } catch {
    return null;
  }
}
