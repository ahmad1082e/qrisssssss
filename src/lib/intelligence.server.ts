import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { formatDateTime, formatIDR } from "@/lib/format";
import type {
  FindingNotification,
  TransactionFinding,
} from "@/lib/transaction-intelligence";

export type SalesReportTimeframe = "DAILY" | "WEEKLY" | "MONTHLY";

export type SalesReportMetricSummary = {
  currentRevenue: number;
  previousRevenue: number;
  revenueDeltaPct: number;
  revenueTrend: "UP" | "DOWN" | "NEUTRAL";
  totalInvoices: number;
  paidCount: number;
  pendingCount: number;
  expiredCount: number;
  cancelledCount: number;
  successRate: number;
  previousSuccessRate: number;
  averageOrderValue: number;
  pendingExposure: number;
};

export type HourlyTrafficPoint = {
  hour: number;
  hourLabel: string;
  count: number;
  volume: number;
};

export type DailyTrendPoint = {
  date: string;
  label: string;
  current: number;
  previous: number;
};

export type AnomalyItem = {
  id: string;
  severity: "HIGH" | "MEDIUM" | "LOW" | "INFO";
  title: string;
  description: string;
  metricAffected: string;
  actionableTip: string;
};

export type RecommendationItem = {
  id: string;
  priority: "HIGH" | "MEDIUM" | "LOW";
  category: "GROWTH" | "OPERATIONS" | "SECURITY" | "CONVERSION";
  title: string;
  description: string;
  expectedImpact: string;
};

export type SalesReportAiQuota = {
  used: number;
  limit: number;
  remaining: number;
  tier: "STANDARD" | "PRO";
  resetsAt: string;
};

export type SalesReportOverview = {
  timeframe: SalesReportTimeframe;
  periodLabel: string;
  comparisonLabel: string;
  generatedAt: string;
  executiveSummary: string;
  metrics: SalesReportMetricSummary;
  revenueTrendAnalysis: {
    title: string;
    description: string;
    growthVelocity: "ACCELERATING" | "STEADY" | "DECLINING";
    trendPoints: DailyTrendPoint[];
  };
  transactionPatternAnalysis: {
    title: string;
    description: string;
    peakHourWindow: string;
    peakHourSharePct: number;
    hourlyTraffic: HourlyTrafficPoint[];
    busiestDayName: string;
    ticketSizeDistribution: {
      micro: number; // < Rp 50.000
      medium: number; // Rp 50.000 - Rp 500.000
      large: number; // > Rp 500.000
    };
  };
  anomalyDetection: AnomalyItem[];
  findings: TransactionFinding[];
  autoSummary: string[];
  businessRecommendations: RecommendationItem[];
  quota: SalesReportAiQuota;
  /** Sumber angka + penanda pemotongan batas memori (jujur di UI). */
  dataQuality: import("@/lib/analytics-shared").AnalyticsDataQuality;
  statusDistribution: Array<{ status: string; count: number }>;
  /** Kanal pembayaran teraktif; revenue 0 pada jalur fallback. */
  topChannels: Array<{ channel: string; count: number; revenue: number }>;
  /** Sumber notifikasi teraktif; kosong bila RPC analitik belum jalan. */
  notificationSources: Array<{ source: string; count: number; matched: number }>;
  /**
   * Performa sistem dari riwayat probe berkala yang benar-benar tercatat.
   * Null bila belum ada riwayat; UI menampilkan keadaan kosong jujur.
   */
  systemPerformance: import("@/lib/monitoring.server").StatusHistorySummary | null;
};

export type SalesReportChatResponse = {
  reply: string;
  suggestedFollowUps: string[];
  quota: SalesReportAiQuota;
  referencedMetrics?: {
    revenue?: number;
    paidCount?: number;
    peakHours?: string;
    successRate?: number;
  };
};

// In-memory quota tracker per merchant per day
const dailyQuotaStore = new Map<string, { date: string; used: number }>();
const DAILY_QUOTA_LIMIT = 50;

function getWibDateString(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(d);
}

function toWibHour(d: Date): number {
  return parseInt(
    new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "numeric",
      hourCycle: "h23",
    }).format(d),
    10,
  );
}

export function getMerchantAiQuota(merchantId: string): SalesReportAiQuota {
  const todayStr = getWibDateString();
  const entry = dailyQuotaStore.get(merchantId);

  let used = 0;
  if (entry && entry.date === todayStr) {
    used = entry.used;
  }

  const remaining = Math.max(0, DAILY_QUOTA_LIMIT - used);
  const tomorrowMidnight = new Date(`${todayStr}T23:59:59.999+07:00`).toISOString();

  return {
    used,
    limit: DAILY_QUOTA_LIMIT,
    remaining,
    tier: "STANDARD",
    resetsAt: tomorrowMidnight,
  };
}

export function consumeMerchantAiQuota(merchantId: string): {
  allowed: boolean;
  quota: SalesReportAiQuota;
} {
  const todayStr = getWibDateString();
  let entry = dailyQuotaStore.get(merchantId);

  if (!entry || entry.date !== todayStr) {
    entry = { date: todayStr, used: 0 };
    dailyQuotaStore.set(merchantId, entry);
  }

  if (entry.used >= DAILY_QUOTA_LIMIT) {
    return {
      allowed: false,
      quota: getMerchantAiQuota(merchantId),
    };
  }

  entry.used += 1;
  dailyQuotaStore.set(merchantId, entry);

  return {
    allowed: true,
    quota: getMerchantAiQuota(merchantId),
  };
}

/**
 * Fetch and calculate factual Laporan Penjualan statistics for a merchant
 */
export async function computeSalesReport(
  merchantId: string,
  timeframe: SalesReportTimeframe = "WEEKLY",
): Promise<SalesReportOverview> {
  const now = new Date();
  const todayStr = getWibDateString(now);

  // Batas periode hari kalender WIB, pembanding sejajar panjangnya:
  // DAILY = hari ini vs kemarin, WEEKLY = 7 hari kalender termasuk hari
  // ini, MONTHLY = 30 hari kalender termasuk hari ini.
  const { resolveAnalyticsPeriod, analyticsDataQuality } = await import("@/lib/analytics-shared");
  const { fetchAnalyticsRpcSummary } = await import("@/lib/analytics.server");
  const period = resolveAnalyticsPeriod(
    timeframe === "DAILY" ? "TODAY" : timeframe === "MONTHLY" ? "30D" : "7D",
    undefined,
    undefined,
    now,
  );
  const currentStart = period.rangeStart;
  const currentEnd = period.rangeEnd;
  const prevStart = period.prevStart;
  const prevEnd = period.prevEnd;
  const periodLabel =
    timeframe === "DAILY"
      ? "Hari Ini"
      : timeframe === "MONTHLY"
        ? "30 Hari Terakhir"
        : "7 Hari Terakhir";
  const comparisonLabel =
    timeframe === "DAILY"
      ? "kemarin"
      : timeframe === "MONTHLY"
        ? "30 hari sebelumnya"
        : "7 hari sebelumnya";

  const rpc = await fetchAnalyticsRpcSummary(merchantId, period);
  const MEMORY_LIMIT = 3000;

  // Fetch notifications for finding detection (Batch A Task 1)
  let currentNotifications: FindingNotification[] = [];
  try {
    const { data: rawNotifs, error: notifError } = await supabaseAdmin
      .from("notification_events")
      .select("id, source, parsed_amount, match_result, matched_invoice_id, created_at")
      .eq("merchant_id", merchantId)
      .gte("created_at", currentStart.toISOString())
      .lt("created_at", currentEnd.toISOString())
      .order("created_at", { ascending: false })
      .limit(3001);

    if (notifError) throw notifError;
    currentNotifications = (rawNotifs ?? []).map((n) => ({
      id: n.id,
      source: n.source,
      parsedAmount: n.parsed_amount,
      matchResult: n.match_result,
      matchedInvoiceId: n.matched_invoice_id,
      createdAt: n.created_at,
    }));
  } catch (err) {
    console.error("Error querying notifications for SalesReport findings:", err);
  }

  // Baris untuk pola jam/hari/ukuran tiket. Pada jalur RPC angka ringkasan
  // penuh dari database; baris ini hanya untuk pola. Pada fallback angka
  // juga dari baris ini, jadi pemotongan dinyatakan lewat dataQuality.
  const { data: rawInvoices, error } = await supabaseAdmin
    .from("invoices")
    .select(
      "id, invoice_ref, customer_name, amount_base, unique_code, amount_final, status, paid_at, paid_via, created_at, expires_at, description, external_id",
    )
    .eq("merchant_id", merchantId)
    .or(`created_at.gte.${prevStart.toISOString()},paid_at.gte.${prevStart.toISOString()}`)
    .order("created_at", { ascending: false })
    .limit(MEMORY_LIMIT + 1);

  if (error) {
    console.error("Error querying invoices for Laporan Penjualan:", error);
  }

  const truncated = (rawInvoices ?? []).length > MEMORY_LIMIT;
  const invoices = (rawInvoices ?? [])
    .filter(
      (row) => !row.description?.includes("[SANDBOX]") && !row.external_id?.startsWith("SANDBOX-"),
    )
    .slice(0, MEMORY_LIMIT);
  const dataQuality = analyticsDataQuality({
    source: rpc ? "rpc" : "fallback",
    loadedCount: invoices.length,
    limit: MEMORY_LIMIT,
    truncated,
  });

  // Partition into current and previous period
  const currentInvoices = invoices.filter((inv) => {
    const t = new Date(inv.created_at).getTime();
    return t >= currentStart.getTime() && t < currentEnd.getTime();
  });

  const prevInvoices = invoices.filter((inv) => {
    const t = new Date(inv.created_at).getTime();
    return t >= prevStart.getTime() && t < prevEnd.getTime();
  });

  // Calculate primary metrics
  const isPaid = (inv: { status: string; paid_via?: string | null }) =>
    inv.status === "PAID" && inv.paid_via !== "CANCELLED";

  // Lunas dihitung dari paid_at (cadangan created_at), sama seperti
  // analitik dashboard dan RPC.
  const paidIn = (start: Date, end: Date) =>
    invoices.filter((inv) => {
      if (!isPaid(inv)) return false;
      const t = new Date(inv.paid_at || inv.created_at).getTime();
      return t >= start.getTime() && t < end.getTime();
    });
  const currentPaid = paidIn(currentStart, currentEnd);
  const prevPaid = paidIn(prevStart, prevEnd);

  const currentRevenue =
    rpc?.current.revenue ?? currentPaid.reduce((acc, curr) => acc + curr.amount_final, 0);
  const prevRevenue =
    rpc?.previous.revenue ?? prevPaid.reduce((acc, curr) => acc + curr.amount_final, 0);

  let revenueDeltaPct = 0;
  if (prevRevenue > 0) {
    revenueDeltaPct = Math.round(((currentRevenue - prevRevenue) / prevRevenue) * 1000) / 10;
  } else if (currentRevenue > 0) {
    revenueDeltaPct = 100;
  }

  const revenueTrend: "UP" | "DOWN" | "NEUTRAL" =
    revenueDeltaPct > 0 ? "UP" : revenueDeltaPct < 0 ? "DOWN" : "NEUTRAL";

  const totalInvoices = rpc?.current.totalTransactions ?? currentInvoices.length;
  const paidCount = rpc?.current.paidCount ?? currentPaid.length;
  const pendingCount =
    rpc?.current.pendingCount ?? currentInvoices.filter((i) => i.status === "PENDING").length;
  const expiredCount =
    rpc?.current.expiredCount ??
    currentInvoices.filter((i) => i.status === "EXPIRED" && i.paid_via !== "CANCELLED").length;
  const cancelledCount =
    rpc?.current.cancelledCount ??
    currentInvoices.filter((i) => i.status === "CANCELLED" || i.paid_via === "CANCELLED").length;
  const prevTotalInvoices = rpc?.previous.totalTransactions ?? prevInvoices.length;
  const prevPaidCount = rpc?.previous.paidCount ?? prevPaid.length;

  const successRate = totalInvoices > 0 ? Math.round((paidCount / totalInvoices) * 1000) / 10 : 0;
  const prevSuccessRate =
    prevTotalInvoices > 0 ? Math.round((prevPaidCount / prevTotalInvoices) * 1000) / 10 : 0;

  const averageOrderValue = paidCount > 0 ? Math.round(currentRevenue / paidCount) : 0;
  const pendingExposure =
    rpc?.current.pendingExposure ??
    currentInvoices
      .filter((i) => i.status === "PENDING")
      .reduce((acc, curr) => acc + curr.amount_final, 0);

  // Hourly Distribution Calculation
  const hourlyTrafficMap = new Map<number, { count: number; volume: number }>();
  for (let h = 0; h < 24; h++) {
    hourlyTrafficMap.set(h, { count: 0, volume: 0 });
  }

  currentPaid.forEach((inv) => {
    const timestamp = inv.paid_at ? new Date(inv.paid_at) : new Date(inv.created_at);
    const hour = toWibHour(timestamp);
    const existing = hourlyTrafficMap.get(hour) || { count: 0, volume: 0 };
    existing.count += 1;
    existing.volume += inv.amount_final;
    hourlyTrafficMap.set(hour, existing);
  });

  if (rpc) {
    for (const h of rpc.hourly) {
      hourlyTrafficMap.set(h.hour, { count: h.count, volume: h.volume });
    }
  }
  const hourlyTraffic: HourlyTrafficPoint[] = Array.from({ length: 24 }, (_, h) => {
    const stat = hourlyTrafficMap.get(h) || { count: 0, volume: 0 };
    return {
      hour: h,
      hourLabel: `${String(h).padStart(2, "0")}.00`,
      count: stat.count,
      volume: stat.volume,
    };
  });

  // Detect Peak 2-Hour Window
  let bestWindowStart = 19;
  let maxWindowTransactions = 0;
  for (let h = 0; h < 23; h++) {
    const windowCount = (hourlyTraffic[h]?.count ?? 0) + (hourlyTraffic[h + 1]?.count ?? 0);
    if (windowCount > maxWindowTransactions) {
      maxWindowTransactions = windowCount;
      bestWindowStart = h;
    }
  }

  const peakHourWindow =
    maxWindowTransactions > 0
      ? `${String(bestWindowStart).padStart(2, "0")}.00–${String(bestWindowStart + 2).padStart(2, "0")}.00 WIB`
      : "Belum ada data";
  const hourlySampleCount = hourlyTraffic.reduce((sum, h) => sum + h.count, 0);
  const peakHourSharePct =
    hourlySampleCount > 0 ? Math.round((maxWindowTransactions / hourlySampleCount) * 1000) / 10 : 0;

  // Day of week distribution
  const dayNames = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  const dayCounts = [0, 0, 0, 0, 0, 0, 0];
  currentPaid.forEach((inv) => {
    const dateStr = getWibDateString(new Date(inv.paid_at || inv.created_at));
    const d = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
    dayCounts[d] = (dayCounts[d] ?? 0) + 1;
  });
  let maxDayIdx = 0;
  let maxDayCount = 0;
  dayCounts.forEach((c, idx) => {
    if (c > maxDayCount) {
      maxDayCount = c;
      maxDayIdx = idx;
    }
  });
  const busiestDayName =
    maxDayCount > 0 ? dayNames[maxDayIdx] || "Belum ada data" : "Belum ada data";

  // Ticket Size Breakdown
  let microCount = 0;
  let mediumCount = 0;
  let largeCount = 0;
  if (rpc) {
    microCount = rpc.ticketSizes.micro;
    mediumCount = rpc.ticketSizes.medium;
    largeCount = rpc.ticketSizes.large;
  } else {
    currentPaid.forEach((inv) => {
      if (inv.amount_final < 50_000) microCount++;
      else if (inv.amount_final <= 500_000) mediumCount++;
      else largeCount++;
    });
  }

  // Daily Trend Points for Chart: hari kalender WIB periode ini vs
  // hari sejajar pada periode pembanding, dari paid_at.
  const trendPoints: DailyTrendPoint[] = [];
  const daysInPeriod = period.dayCount;
  const { shiftWibDate } = await import("@/lib/analytics-shared");
  const dailyMap = (rows: Array<{ date: string; volume: number }>) =>
    new Map(rows.map((r) => [r.date, r.volume]));
  const fallbackDaily = (paid: typeof currentPaid) => {
    const map = new Map<string, number>();
    for (const inv of paid) {
      const key = getWibDateString(new Date(inv.paid_at || inv.created_at));
      map.set(key, (map.get(key) ?? 0) + inv.amount_final);
    }
    return map;
  };
  const currentDaily = rpc ? dailyMap(rpc.daily) : fallbackDaily(currentPaid);
  const prevDaily = rpc ? dailyMap(rpc.dailyPrevious) : fallbackDaily(prevPaid);
  const prevStartDateStr = getWibDateString(prevStart);
  for (let i = 0; i < daysInPeriod; i++) {
    const dateStr = shiftWibDate(period.startDate, i);
    const pastDateStr = shiftWibDate(prevStartDateStr, i);
    const label = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      month: "short",
      day: "numeric",
    }).format(new Date(`${dateStr}T00:00:00+07:00`));
    trendPoints.push({
      date: dateStr,
      label,
      current: currentDaily.get(dateStr) ?? 0,
      previous: prevDaily.get(pastDateStr) ?? 0,
    });
  }

  // Formulate Growth Velocity
  let growthVelocity: "ACCELERATING" | "STEADY" | "DECLINING" = "STEADY";
  if (revenueDeltaPct >= 10) growthVelocity = "ACCELERATING";
  else if (revenueDeltaPct <= -10) growthVelocity = "DECLINING";

  // Batch A: Findings & Auto Summary logic (pure logic integration)
  const { detectTransactionFindings, buildAutoSummary } = await import("@/lib/transaction-intelligence");
  const findings = detectTransactionFindings({
    invoices: currentInvoices.map((inv) => ({
      id: inv.id,
      invoiceRef: inv.invoice_ref,
      externalId: inv.external_id,
      amountBase: inv.amount_base,
      uniqueCode: inv.unique_code,
      amountFinal: inv.amount_final,
      status: inv.status,
      paidVia: inv.paid_via,
      createdAt: inv.created_at,
      paidAt: inv.paid_at,
      expiresAt: inv.expires_at,
    })),
    notifications: currentNotifications,
    now,
    currentRevenue,
    previousRevenue: prevRevenue,
  });

  const autoSummary = buildAutoSummary({
    periodLabel,
    currentRevenue,
    previousRevenue: prevRevenue,
    paidCount,
    totalInvoices,
    pendingCount,
    expiredCount,
    successRate,
    averageOrderValue,
    peakHourWindow,
    busiestDayName,
    findings,
  });

  // Anomaly Detection Engine (Batch A: Replaced with findings derivative)
  const anomalies: AnomalyItem[] = findings.map((f) => ({
    id: f.id,
    severity: f.severity === "HIGH" ? "HIGH" : f.severity === "MEDIUM" ? "MEDIUM" : "LOW",
    title: f.title,
    description: f.reason,
    metricAffected: f.kind,
    actionableTip: f.tip,
  }));

  const expiredRate = totalInvoices > 0 ? (expiredCount / totalInvoices) * 100 : 0;

  // Business Recommendations Engine
  const recommendations: RecommendationItem[] = [];

  // Recommendation 1: Peak Hours Capitalization
  recommendations.push({
    id: "rec_peak_hours",
    priority: "HIGH",
    category: "GROWTH",
    title: `Maksimalkan Jam Aktif (${peakHourWindow})`,
    description: `Aktivitas transaksi paling terkonsentrasi pada pukul ${peakHourWindow}${peakHourSharePct > 0 ? ` (menyumbang ${peakHourSharePct}% transaksi)` : ""}. Siapkan stok barang dan optimalkan respon admin kasir menjelang jam tersebut.`,
    expectedImpact: "Stok dan admin siap pada jam transaksi teraktif toko kamu",
  });

  // Recommendation 2: Conversion / Settlement Efficiency
  if (expiredRate > 15) {
    recommendations.push({
      id: "rec_ttl_opt",
      priority: "HIGH",
      category: "CONVERSION",
      title: "Optimasi Durasi Masa Aktif QRIS (TTL)",
      description:
        "Tingginya tagihan kedaluwarsa sering disebabkan oleh pembeli yang membutuhkan waktu untuk membuka aplikasi mobile banking. Menambah TTL menjadi 30–45 menit akan memberi toleransi waktu yang cukup.",
      expectedImpact: "Pembeli punya waktu lebih longgar untuk menyelesaikan pembayaran",
    });
  } else {
    recommendations.push({
      id: "rec_retention",
      priority: "MEDIUM",
      category: "CONVERSION",
      title: "Retensi Pelanggan & Kecepatan Settlement",
      description:
        "Rasio keberhasilan saat ini dalam kategori sehat. Tingkatkan rata-rata nilai transaksi (AOV) melalui penawaran bundling atau program loyalitas pembayaran instan QRIS.",
      expectedImpact: "Menaikkan Average Order Value (AOV) secara bertahap",
    });
  }

  // Recommendation 3: Operational & Automation
  recommendations.push({
    id: "rec_automation",
    priority: "MEDIUM",
    category: "OPERATIONS",
    title: "Aktifkan Kode Unik & Webhook Notifikasi",
    description:
      "Gunakan kode unik 3-digit untuk membedakan transaksi bernominal kembar dan pastikan webhook callback merchant aktif untuk automasi mutasi tanpa intervensi manual.",
    expectedImpact: "Transaksi bernominal sama lebih mudah dibedakan",
  });

  // Executive AI Summary formulation
  let executiveSummary = "";
  if (currentRevenue > 0) {
    const trendText =
      revenueDeltaPct > 0
        ? `meningkat ${revenueDeltaPct}% dibandingkan periode sebelumnya`
        : revenueDeltaPct < 0
          ? `menurun ${Math.abs(revenueDeltaPct)}% dibandingkan periode sebelumnya`
          : "stabil dibandingkan periode sebelumnya";

    executiveSummary = `Pendapatan terverifikasi tercatat sebesar ${formatIDR(currentRevenue)}, ${trendText}. Jam transaksi paling aktif adalah pukul ${peakHourWindow} dengan rata-rata nilai transaksi ${formatIDR(averageOrderValue)}. Rasio keberhasilan pembayaran mencapai ${successRate}%.${pendingCount > 0 ? ` Perhatian: Beberapa invoice (${pendingCount} tagihan) masih menunggu penyelesaian.` : ""}`;
  } else {
    executiveSummary = `Belum ada pembayaran terverifikasi pada periode ${periodLabel.toLowerCase()}. Sistem FALYZX GATEWAY siap memproses tagihan baru melalui QRIS dinamis. Pastikan FALYZX Gateway Forwarder Android tetap dalam status terhubung.`;
  }

  const quota = getMerchantAiQuota(merchantId);
  const { readStatusHistorySummary } = await import("@/lib/monitoring.server");
  const systemPerformance = await readStatusHistorySummary();

  const statusDistribution =
    rpc?.statusDistribution ??
    Object.entries(
      currentInvoices.reduce<Record<string, number>>((acc, r) => {
        const key = r.paid_via === "CANCELLED" ? "CANCELLED" : r.status;
        acc[key] = (acc[key] ?? 0) + 1;
        return acc;
      }, {}),
    )
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count);
  const topChannels =
    rpc?.topChannels ??
    Object.entries(
      currentPaid.reduce<Record<string, number>>((acc, r) => {
        const key = r.paid_via?.trim() || "QRIS Dinamis";
        acc[key] = (acc[key] ?? 0) + 1;
        return acc;
      }, {}),
    )
      .map(([channel, count]) => ({ channel, count, revenue: 0 }))
      .sort((a, b) => b.count - a.count);

  return {
    timeframe,
    periodLabel,
    comparisonLabel,
    generatedAt: new Date().toISOString(),
    executiveSummary,
    metrics: {
      currentRevenue,
      previousRevenue: prevRevenue,
      revenueDeltaPct,
      revenueTrend,
      totalInvoices,
      paidCount,
      pendingCount,
      expiredCount,
      cancelledCount,
      successRate,
      previousSuccessRate: prevSuccessRate,
      averageOrderValue,
      pendingExposure,
    },
    revenueTrendAnalysis: {
      title: "Analisis Tren Pendapatan",
      description: `Performa omset periode ${periodLabel.toLowerCase()} ${revenueTrend === "UP" ? "tumbuh positif" : revenueTrend === "DOWN" ? "mengalami penurunan" : "dalam posisi stabil"} terhadap ${comparisonLabel}.`,
      growthVelocity,
      trendPoints,
    },
    transactionPatternAnalysis: {
      title: "Pola & Waktu Transaksi",
      description: `Jam transaksi paling aktif adalah pukul ${peakHourWindow}. Hari dengan volume tertinggi adalah ${busiestDayName}.`,
      peakHourWindow,
      peakHourSharePct,
      hourlyTraffic,
      busiestDayName,
      ticketSizeDistribution: {
        micro: microCount,
        medium: mediumCount,
        large: largeCount,
      },
    },
    anomalyDetection: anomalies,
    businessRecommendations: recommendations,
    findings,
    autoSummary,
    quota,
    dataQuality,
    statusDistribution,
    topChannels,
    notificationSources: rpc?.notificationSources ?? [],
    systemPerformance,
  };
}

/**
 * Interactive Conversational Laporan Penjualan Assistant
 * Answers merchant questions strictly grounded in their factual transaction data.
 */
export async function askSalesReportChat(
  merchantId: string,
  question: string,
  timeframe: SalesReportTimeframe = "WEEKLY",
): Promise<SalesReportChatResponse> {
  // Enforce authorized AI usage quota
  const quotaCheck = consumeMerchantAiQuota(merchantId);
  if (!quotaCheck.allowed) {
    return {
      reply:
        "Batas kuota harian analisis FALYZX Intelligence Anda untuk hari ini telah tercapai (50/50 request). Kuota akan otomatis di-reset pada pukul 00.00 WIB. Hubungi administrator untuk peningkatan tier kuota enterprise.",
      suggestedFollowUps: [],
      quota: quotaCheck.quota,
    };
  }

  // Compute live factual statistics
  const data = await computeSalesReport(merchantId, timeframe);
  const qLower = question.toLowerCase();

  // If Gemini API Key is configured in environment, invoke Gemini with verified factual context
  const geminiApiKey = process.env["GEMINI_API_KEY"];
  if (geminiApiKey) {
    try {
      const prompt = `Anda adalah FALYZX Intelligence, asisten AI analisis bisnis fintech untuk FALYZX GATEWAY.
Tugas Anda adalah menjawab pertanyaan merchant berdasarkan data faktual transaksi berikut.

DATA TRANSAKSI TEROTORISASI:
- Periode: ${data.periodLabel} (vs ${data.comparisonLabel})
- Omset Terverifikasi: ${formatIDR(data.metrics.currentRevenue)} (Omset Sebelumnya: ${formatIDR(data.metrics.previousRevenue)}, Delta: ${data.metrics.revenueDeltaPct}%)
- Total Tagihan: ${data.metrics.totalInvoices} (Lunas: ${data.metrics.paidCount}, Pending: ${data.metrics.pendingCount}, Expired: ${data.metrics.expiredCount})
- Tingkat Keberhasilan: ${data.metrics.successRate}%
- Nilai Rata-rata Transaksi (AOV): ${formatIDR(data.metrics.averageOrderValue)}
- Jam Paling Aktif: ${data.transactionPatternAnalysis.peakHourWindow} (${data.transactionPatternAnalysis.peakHourSharePct}% volume)
- Hari Paling Sibuk: ${data.transactionPatternAnalysis.busiestDayName}
- Outstanding Pending: ${data.metrics.pendingCount} invoice senilai ${formatIDR(data.metrics.pendingExposure)}
- Temuan transaksi: ${data.findings.length > 0 ? data.findings.map((f) => `${f.title} (${f.reason})`).join("; ") : "tidak ada temuan pada periode ini"}
- Rekomendasi Utama: ${data.businessRecommendations.map((r) => r.title).join("; ")}

INSTRUKSI KHUSUS:
1. Jawab secara ringkas, profesional, dan to the point.
2. Gunakan angka riil di atas. JANGAN MENGARANG ANGKA ATAU PERSENTASE.
3. JANGAN MENGGUNAKAN EMOJI SAMA SEKALI.
4. Format jawaban dalam Markdown yang rapi (gunakan bold untuk angka penting).
5. Berikan rekomendasi yang dapat ditindaklanjuti.

PERTANYAAN MERCHANT:
"${question}"`;

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiApiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 600,
            },
          }),
        },
      );

      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text && text.trim().length > 10) {
          return {
            reply: text.trim(),
            suggestedFollowUps: [
              "Kapan jam transaksi paling aktif?",
              "Apakah ada invoice yang berisiko expired?",
              "Apa rekomendasi untuk meningkatkan omset?",
            ],
            quota: quotaCheck.quota,
            referencedMetrics: {
              revenue: data.metrics.currentRevenue,
              paidCount: data.metrics.paidCount,
              peakHours: data.transactionPatternAnalysis.peakHourWindow,
              successRate: data.metrics.successRate,
            },
          };
        }
      }
    } catch {
      // Fallback seamlessly to local deterministic engine if external API fails
    }
  }

  // Built-in Deterministic Financial Intelligence Engine
  let reply = "";
  const followUps: string[] = [];

  if (
    qLower.includes("jam") ||
    qLower.includes("waktu") ||
    qLower.includes("kapan") ||
    qLower.includes("aktif") ||
    qLower.includes("sibuk")
  ) {
    reply = [
      `Berdasarkan data transaksi periode ${data.periodLabel.toLowerCase()}, **jam transaksi paling aktif adalah pukul ${data.transactionPatternAnalysis.peakHourWindow}**.`,
      `Pada rentang waktu tersebut, tercatat sekitar **${data.transactionPatternAnalysis.peakHourSharePct}%** dari seluruh pembayaran terverifikasi toko Anda. Hari tersibuk adalah **${data.transactionPatternAnalysis.busiestDayName}**.`,
      `Rekomendasi tindakan: Pastikan persediaan produk siap dan admin kasir aktif merespon pesanan pada pukul 18.00–21.00 WIB untuk mengonversi lebih banyak pelanggan.`,
    ].join("\n\n");

    followUps.push(
      "Bagaimana tren pendapatan minggu ini?",
      "Apakah ada invoice pending yang belum dibayar?",
      "Bagaimana rasio tagihan expired?",
    );
  } else if (
    qLower.includes("omset") ||
    qLower.includes("pendapatan") ||
    qLower.includes("revenue") ||
    qLower.includes("performa") ||
    qLower.includes("penjualan")
  ) {
    const trendWord =
      data.metrics.revenueDeltaPct > 0
        ? `meningkat **+${data.metrics.revenueDeltaPct}%**`
        : data.metrics.revenueDeltaPct < 0
          ? `menurun **${data.metrics.revenueDeltaPct}%**`
          : "stabil (0% perubahan)";

    reply = [
      `Ringkasan performa pendapatan untuk periode **${data.periodLabel}**:`,
      `- **Omset Terverifikasi**: **${formatIDR(data.metrics.currentRevenue)}** (${trendWord} dibanding ${data.comparisonLabel} sebesar ${formatIDR(data.metrics.previousRevenue)}).`,
      `- **Total Transaksi Berhasil**: **${data.metrics.paidCount} transaksi** dari total ${data.metrics.totalInvoices} invoice terbit.`,
      `- **Rata-rata Nilai Transaksi (AOV)**: **${formatIDR(data.metrics.averageOrderValue)}**.`,
      `- **Rasio Keberhasilan (Success Rate)**: **${data.metrics.successRate}%**.`,
      data.metrics.revenueDeltaPct >= 0
        ? "Tren pendapatan menunjukkan stabilitas positif. Rekomendasi: Pertahankan kanal promosi dan pantau percepatan checkout."
        : "Terjadi kontraksi omset dibanding periode sebelumnya. Rekomendasi: Tinjau jam tayang promo pada jam aktif transaksi Anda.",
    ].join("\n\n");

    followUps.push(
      "Kapan jam transaksi paling aktif?",
      "Berapa jumlah invoice yang belum terselesaikan?",
      "Apa rekomendasi bisnis untuk toko saya?",
    );
  } else if (
    qLower.includes("pending") ||
    qLower.includes("belum") ||
    qLower.includes("selesai") ||
    qLower.includes("anomali") ||
    qLower.includes("expired")
  ) {
    if (data.metrics.pendingCount > 0) {
      reply = [
        `**Beberapa invoice belum terselesaikan:**`,
        `Saat ini terdapat **${data.metrics.pendingCount} tagihan pending** dengan total nilai **${formatIDR(data.metrics.pendingExposure)}** yang masih menunggu transfer QRIS dari pelanggan.`,
        `- Tagihan kedaluwarsa (expired): **${data.metrics.expiredCount} tagihan**.`,
        `- Tagihan berhasil lunas: **${data.metrics.paidCount} tagihan**.`,
        `Langkah mitigasi: Periksa apakah ada pelanggan yang membutuhkan perpanjangan waktu bayar atau kirimkan instruksi konfirmasi sebelum batas waktu QRIS habis.`,
      ].join("\n\n");
    } else {
      reply = [
        `Tidak ada antrean invoice pending pada periode ini. Semua tagihan telah diselesaikan atau berstatus final.`,
        `- Tagihan berhasil: **${data.metrics.paidCount}**.`,
        `- Tagihan kedaluwarsa: **${data.metrics.expiredCount}**.`,
        `- Rasio pelunasan: **${data.metrics.successRate}%**.`,
      ].join("\n\n");
    }

    followUps.push(
      "Bagaimana tren pendapatan minggu ini?",
      "Kapan jam transaksi paling aktif?",
      "Apa rekomendasi untuk meningkatkan konversi?",
    );
  } else if (
    qLower.includes("rekomendasi") ||
    qLower.includes("saran") ||
    qLower.includes("tingkat") ||
    qLower.includes("tips") ||
    qLower.includes("strategi")
  ) {
    const recs = data.businessRecommendations
      .map((r, i) => `${i + 1}. **${r.title}** (${r.priority} Priority)\n   ${r.description}`)
      .join("\n\n");

    reply = [
      `Berdasarkan data performa aktual toko Anda pada periode ${data.periodLabel.toLowerCase()}, berikut rekomendasi strategis:`,
      recs,
      `Implementasikan rekomendasi prioritas tinggi terlebih dahulu untuk dampak pertumbuhan yang terukur.`,
    ].join("\n\n");

    followUps.push(
      "Jelaskan lebih detail tentang jam transaksi aktif",
      "Bagaimana performa omset dibandingkan periode lalu?",
      "Apakah ada invoice pending saat ini?",
    );
  } else {
    // Default executive summary response
    reply = [
      `Berikut ikhtisar analisis **FALYZX Intelligence** untuk periode **${data.periodLabel}**:`,
      `- **Pendapatan Terverifikasi**: ${formatIDR(data.metrics.currentRevenue)} (${data.metrics.revenueDeltaPct >= 0 ? "+" : ""}${data.metrics.revenueDeltaPct}% vs ${data.comparisonLabel}).`,
      `- **Rasio Keberhasilan Pembayaran**: ${data.metrics.successRate}%.`,
      `- **Jam Transaksi Paling Aktif**: ${data.transactionPatternAnalysis.peakHourWindow}.`,
      data.metrics.pendingCount > 0
        ? `- **Perhatian**: Beberapa invoice (${data.metrics.pendingCount} tagihan senilai ${formatIDR(data.metrics.pendingExposure)}) belum terselesaikan.`
        : `- **Status Invoice**: Tidak ada tunggakan invoice aktif.`,
      `Silakan tanyakan aspek spesifik seperti performa jam operasional, analisis anomali, atau saran optimasi conversion rate.`,
    ].join("\n\n");

    followUps.push(
      "Kapan jam transaksi paling aktif?",
      "Bagaimana tren pendapatan periode ini?",
      "Tampilkan rekomendasi bisnis",
    );
  }

  return {
    reply,
    suggestedFollowUps: followUps,
    quota: quotaCheck.quota,
    referencedMetrics: {
      revenue: data.metrics.currentRevenue,
      paidCount: data.metrics.paidCount,
      peakHours: data.transactionPatternAnalysis.peakHourWindow,
      successRate: data.metrics.successRate,
    },
  };
}
