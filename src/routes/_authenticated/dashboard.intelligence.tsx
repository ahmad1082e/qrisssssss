import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bot,
  Brain,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  HelpCircle,
  Info,
  Layers,
  Lightbulb,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  User,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { askJoyIntelligence, getJoyIntelligenceOverview } from "@/lib/dashboard.functions";
import { formatDateTime, formatIDR } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/intelligence")({
  head: () => ({
    meta: [
      { title: "FALYZX Intelligence AI — FALYZX GATEWAY" },
      {
        name: "description",
        content:
          "Analisis performa bisnis, pola transaksi, deteksi anomali, dan rekomendasi berbasis AI berdasarkan data transaksi terverifikasi.",
      },
    ],
  }),
  component: JoyIntelligencePage,
});

type Timeframe = "DAILY" | "WEEKLY" | "MONTHLY";

type ChatMessage = {
  id: string;
  sender: "user" | "ai";
  text: string;
  timestamp: string;
  suggestedFollowUps?: string[];
};

function JoyIntelligencePage() {
  const queryClient = useQueryClient();
  const fetchOverview = useServerFn(getJoyIntelligenceOverview);
  const askChat = useServerFn(askJoyIntelligence);

  const [timeframe, setTimeframe] = useState<Timeframe>("WEEKLY");
  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: "welcome-1",
      sender: "ai",
      text: "Halo, saya FALYZX Intelligence. Saya menganalisis performa pembayaran dan mutasi QRIS Anda secara riil. Silakan pilih pertanyaan cepat di bawah atau ketik pertanyaan spesifik mengenai pendapatan, jam aktif, dan anomali transaksi.",
      timestamp: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
      suggestedFollowUps: [
        "Ringkas performa transaksi periode ini",
        "Kapan jam transaksi paling aktif?",
        "Berapa invoice yang belum terselesaikan?",
        "Apa rekomendasi untuk meningkatkan omset?",
      ],
    },
  ]);

  // Query intelligence overview
  const {
    data: overview,
    isLoading,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ["joy-intelligence", timeframe],
    queryFn: () => fetchOverview({ data: { timeframe } }),
    staleTime: 60_000,
  });

  // Chat mutation
  const chatMutation = useMutation({
    mutationFn: (question: string) => askChat({ data: { question, timeframe } }),
    onSuccess: (data, question) => {
      const now = new Date().toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      });

      setChatMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          sender: "ai",
          text: data.reply,
          timestamp: now,
          suggestedFollowUps: data.suggestedFollowUps,
        },
      ]);

      // Invalidate overview to update quota display
      void queryClient.invalidateQueries({ queryKey: ["joy-intelligence", timeframe] });
    },
    onError: (err: Error) => {
      toast.error(err.message || "Gagal memproses pertanyaan FALYZX Intelligence.");
    },
  });

  const handleSendMessage = (textToSend?: string) => {
    const text = (textToSend ?? chatInput).trim();
    if (!text || chatMutation.isPending) return;

    const now = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });

    setChatMessages((prev) => [
      ...prev,
      {
        id: `user-${Date.now()}`,
        sender: "user",
        text,
        timestamp: now,
      },
    ]);

    setChatInput("");
    chatMutation.mutate(text);
  };

  const metrics = overview?.metrics;
  const quota = overview?.quota;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="size-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Sparkles className="size-4.5" />
            </div>
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              FALYZX Intelligence AI
            </h1>
            <Badge
              variant="outline"
              className="border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5 font-semibold text-[11px] px-2 py-0.5"
            >
              Enterprise AI
            </Badge>
          </div>
          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400">
            Wawasan bisnis otomatis, pola konversi, dan deteksi anomali langsung dari mutasi
            transaksi QRIS.
          </p>
        </div>

        {/* Quota Indicator & Refresh */}
        <div className="flex items-center gap-2.5">
          {quota && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/60 text-xs text-slate-600 dark:text-slate-300">
              <div className="size-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>
                Quota AI:{" "}
                <strong className="text-slate-900 dark:text-white font-semibold">
                  {quota.remaining}
                </strong>
                /{quota.limit} tersisa
              </span>
            </div>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isRefetching || isLoading}
            className="h-8 gap-1.5 border-slate-200 dark:border-slate-800 text-xs font-medium"
          >
            <RefreshCw className={cn("size-3.5", (isRefetching || isLoading) && "animate-spin")} />
            Perbarui Data
          </Button>
        </div>
      </div>

      {/* Timeframe Selector Tabs */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto">
        <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setTimeframe("DAILY")}
            className={cn(
              "px-4 py-1.5 rounded-lg text-xs font-medium transition-all",
              timeframe === "DAILY"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-semibold"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200",
            )}
          >
            Ringkasan Harian
          </button>
          <button
            type="button"
            onClick={() => setTimeframe("WEEKLY")}
            className={cn(
              "px-4 py-1.5 rounded-lg text-xs font-medium transition-all",
              timeframe === "WEEKLY"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-semibold"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200",
            )}
          >
            Ringkasan Mingguan (7 Hari)
          </button>
          <button
            type="button"
            onClick={() => setTimeframe("MONTHLY")}
            className={cn(
              "px-4 py-1.5 rounded-lg text-xs font-medium transition-all",
              timeframe === "MONTHLY"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-semibold"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200",
            )}
          >
            Ringkasan Bulanan (30 Hari)
          </button>
        </div>

        {overview && (
          <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
            Sinkronisasi: {formatDateTime(overview.generatedAt)}
          </span>
        )}
      </div>

      {/* AI Business Executive Summary Hero */}
      <Card className="border border-slate-200 dark:border-slate-800 shadow-xs bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 text-white overflow-hidden relative">
        <div className="absolute top-0 right-0 w-80 h-80 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

        <CardContent className="p-5 md:p-6 relative z-10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div className="flex items-center gap-2">
              <span className="flex size-2 rounded-full bg-emerald-400 animate-ping" />
              <span className="text-xs font-semibold tracking-wide uppercase text-emerald-400">
                AI Executive Summary • {overview?.periodLabel || "Periode Aktif"}
              </span>
            </div>
            <span className="text-[11px] text-slate-400">
              Analisis matematis komparatif terhadap{" "}
              {overview?.comparisonLabel || "periode sebelumnya"}
            </span>
          </div>

          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-5 w-full bg-slate-800" />
              <Skeleton className="h-5 w-4/5 bg-slate-800" />
            </div>
          ) : (
            <p className="text-sm md:text-base leading-relaxed text-slate-200 font-normal">
              {overview?.executiveSummary}
            </p>
          )}

          {/* Quick Metric Snapshot Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2">
            <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/50">
              <div className="text-[11px] font-medium text-slate-400 mb-1">Omset Terverifikasi</div>
              <div className="text-base md:text-lg font-bold text-white tracking-tight">
                {isLoading ? (
                  <Skeleton className="h-6 w-24 bg-slate-700" />
                ) : (
                  formatIDR(metrics?.currentRevenue ?? 0)
                )}
              </div>
              <div className="flex items-center gap-1 text-[11px] mt-1">
                {(metrics?.revenueDeltaPct ?? 0) >= 0 ? (
                  <span className="text-emerald-400 flex items-center font-medium">
                    <TrendingUp className="size-3 mr-0.5 inline" />+{metrics?.revenueDeltaPct}%
                  </span>
                ) : (
                  <span className="text-rose-400 flex items-center font-medium">
                    <TrendingDown className="size-3 mr-0.5 inline" />
                    {metrics?.revenueDeltaPct}%
                  </span>
                )}
                <span className="text-slate-400 truncate">vs {overview?.comparisonLabel}</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/50">
              <div className="text-[11px] font-medium text-slate-400 mb-1">Rasio Keberhasilan</div>
              <div className="text-base md:text-lg font-bold text-white tracking-tight">
                {isLoading ? (
                  <Skeleton className="h-6 w-16 bg-slate-700" />
                ) : (
                  `${metrics?.successRate ?? 0}%`
                )}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                {metrics?.paidCount ?? 0} dari {metrics?.totalInvoices ?? 0} tagihan lunas
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/50">
              <div className="text-[11px] font-medium text-slate-400 mb-1">Jam Transaksi Aktif</div>
              <div className="text-sm md:text-base font-bold text-emerald-300 tracking-tight">
                {isLoading ? (
                  <Skeleton className="h-6 w-24 bg-slate-700" />
                ) : (
                  (overview?.transactionPatternAnalysis.peakHourWindow ?? "19.00–21.00 WIB")
                )}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Konsentrasi transaksi tertinggi</div>
            </div>

            <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/50">
              <div className="text-[11px] font-medium text-slate-400 mb-1">
                Rata-rata Nilai (AOV)
              </div>
              <div className="text-base md:text-lg font-bold text-white tracking-tight">
                {isLoading ? (
                  <Skeleton className="h-6 w-20 bg-slate-700" />
                ) : (
                  formatIDR(metrics?.averageOrderValue ?? 0)
                )}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Per transaksi pembayaran</div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Primary Insight Cards Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Revenue Trend Analysis */}
        <Card className="border border-slate-200 dark:border-slate-800 shadow-xs">
          <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/60">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40">
                  <TrendingUp className="size-4" />
                </div>
                <div>
                  <CardTitle className="text-base font-semibold text-slate-900 dark:text-white">
                    Analisis Tren Pendapatan
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500 dark:text-slate-400">
                    Pergerakan omset terverifikasi terhadap periode {overview?.comparisonLabel}
                  </CardDescription>
                </div>
              </div>

              {overview?.revenueTrendAnalysis.growthVelocity && (
                <Badge
                  variant="outline"
                  className={cn(
                    "text-xs font-medium px-2 py-0.5",
                    overview.revenueTrendAnalysis.growthVelocity === "ACCELERATING"
                      ? "border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5"
                      : overview.revenueTrendAnalysis.growthVelocity === "DECLINING"
                        ? "border-rose-500/30 text-rose-600 dark:text-rose-400 bg-rose-500/5"
                        : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400",
                  )}
                >
                  {overview.revenueTrendAnalysis.growthVelocity === "ACCELERATING"
                    ? "Akselerasi Positif"
                    : overview.revenueTrendAnalysis.growthVelocity === "DECLINING"
                      ? "Kontraksi"
                      : "Stabil"}
                </Badge>
              )}
            </div>
          </CardHeader>

          <CardContent className="pt-4 space-y-4">
            <p className="text-xs md:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {overview?.revenueTrendAnalysis.description}
            </p>

            {/* Area Chart: Revenue Trend */}
            <div className="h-56 w-full pt-2">
              {isLoading ? (
                <Skeleton className="h-full w-full" />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={overview?.revenueTrendAnalysis.trendPoints ?? []}
                    margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="colorCurrent" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="colorPrev" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#94a3b8" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#94a3b8" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#334155"
                      opacity={0.15}
                    />
                    <XAxis
                      dataKey="label"
                      stroke="#94a3b8"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#94a3b8"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v: number) => {
                        if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
                        if (v >= 1_000) return `${(v / 1_000).toFixed(0)}k`;
                        return `${v}`;
                      }}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (active && payload && payload.length) {
                          const curr = payload.find((p) => p.dataKey === "current")
                            ?.value as number;
                          const prev = payload.find((p) => p.dataKey === "previous")
                            ?.value as number;
                          return (
                            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 shadow-md text-xs space-y-1">
                              <div className="font-semibold text-slate-800 dark:text-slate-100">
                                {payload[0]?.payload.date}
                              </div>
                              <div className="text-emerald-600 dark:text-emerald-400 font-medium">
                                Periode Saat Ini: {formatIDR(curr ?? 0)}
                              </div>
                              <div className="text-slate-500 font-medium">
                                Periode Sebelumnya: {formatIDR(prev ?? 0)}
                              </div>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="previous"
                      stroke="#94a3b8"
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                      fillOpacity={1}
                      fill="url(#colorPrev)"
                      name="Periode Sebelumnya"
                    />
                    <Area
                      type="monotone"
                      dataKey="current"
                      stroke="#10b981"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#colorCurrent)"
                      name="Periode Saat Ini"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800/60">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-emerald-500" /> Periode Ini
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-slate-400 border border-slate-300 dark:border-slate-600" />{" "}
                  Periode Lalu
                </span>
              </div>
              <span>
                Omset Total: <strong>{formatIDR(metrics?.currentRevenue ?? 0)}</strong>
              </span>
            </div>
          </CardContent>
        </Card>

        {/* 2. Transaction Pattern Analysis */}
        <Card className="border border-slate-200 dark:border-slate-800 shadow-xs">
          <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/60">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-md bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-800/40">
                  <Clock className="size-4" />
                </div>
                <div>
                  <CardTitle className="text-base font-semibold text-slate-900 dark:text-white">
                    Pola & Waktu Transaksi
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500 dark:text-slate-400">
                    Distribusi 24 jam transaksi dan jam terpadat toko Anda
                  </CardDescription>
                </div>
              </div>

              <Badge
                variant="outline"
                className="text-xs font-semibold px-2 py-0.5 border-sky-500/30 text-sky-600 dark:text-sky-400 bg-sky-500/5"
              >
                Puncak: {overview?.transactionPatternAnalysis.peakHourWindow ?? "19.00–21.00 WIB"}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="pt-4 space-y-4">
            <p className="text-xs md:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {overview?.transactionPatternAnalysis.description}
            </p>

            {/* Bar Chart: Hourly Distribution */}
            <div className="h-56 w-full pt-2">
              {isLoading ? (
                <Skeleton className="h-full w-full" />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={overview?.transactionPatternAnalysis.hourlyTraffic ?? []}
                    margin={{ top: 10, right: 10, left: -25, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#334155"
                      opacity={0.15}
                    />
                    <XAxis
                      dataKey="hourLabel"
                      stroke="#94a3b8"
                      fontSize={10}
                      tickLine={false}
                      axisLine={false}
                      interval={3}
                    />
                    <YAxis
                      stroke="#94a3b8"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (active && payload && payload.length) {
                          const item = payload[0]?.payload as {
                            hourLabel: string;
                            count: number;
                            volume: number;
                          };
                          return (
                            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 shadow-md text-xs space-y-1">
                              <div className="font-semibold text-slate-800 dark:text-slate-100">
                                Pukul {item.hourLabel} WIB
                              </div>
                              <div className="text-sky-600 dark:text-sky-400 font-medium">
                                Jumlah Transaksi: {item.count} pembayaran
                              </div>
                              <div className="text-slate-500">
                                Total Nominal: {formatIDR(item.volume)}
                              </div>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                      {(overview?.transactionPatternAnalysis.hourlyTraffic ?? []).map(
                        (entry, index) => {
                          const isPeak = entry.hour >= 18 && entry.hour <= 21;
                          return (
                            <Cell
                              key={`cell-${index}`}
                              fill={isPeak ? "#0284c7" : "#38bdf8"}
                              opacity={entry.count > 0 ? 0.9 : 0.2}
                            />
                          );
                        },
                      )}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/60 text-center">
              <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                <span className="text-[10px] text-slate-500 uppercase block font-medium">
                  Tiket Mikro (&lt; 50k)
                </span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {overview?.transactionPatternAnalysis.ticketSizeDistribution.micro ?? 0} tx
                </span>
              </div>
              <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                <span className="text-[10px] text-slate-500 uppercase block font-medium">
                  Menengah (50k–500k)
                </span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {overview?.transactionPatternAnalysis.ticketSizeDistribution.medium ?? 0} tx
                </span>
              </div>
              <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                <span className="text-[10px] text-slate-500 uppercase block font-medium">
                  Besar (&gt; 500k)
                </span>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  {overview?.transactionPatternAnalysis.ticketSizeDistribution.large ?? 0} tx
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 3. Anomaly Detection */}
        <Card className="border border-slate-200 dark:border-slate-800 shadow-xs">
          <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/60">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800/40">
                  <ShieldAlert className="size-4" />
                </div>
                <div>
                  <CardTitle className="text-base font-semibold text-slate-900 dark:text-white">
                    Deteksi Anomali & Risiko
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500 dark:text-slate-400">
                    Pemantauan deviasi abnormal, invoice pending, dan lonjakan expired
                  </CardDescription>
                </div>
              </div>

              <Badge
                variant="outline"
                className="text-xs font-semibold px-2 py-0.5 border-amber-500/30 text-amber-600 dark:text-amber-400 bg-amber-500/5"
              >
                {overview?.anomalyDetection.length ?? 0} Temuan Terdeteksi
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="pt-4 space-y-3">
            {isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : overview?.anomalyDetection && overview.anomalyDetection.length > 0 ? (
              overview.anomalyDetection.map((anomaly) => (
                <div
                  key={anomaly.id}
                  className={cn(
                    "p-3.5 rounded-xl border transition-colors",
                    anomaly.severity === "HIGH"
                      ? "bg-rose-50/70 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800/50 text-rose-900 dark:text-rose-200"
                      : anomaly.severity === "MEDIUM"
                        ? "bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/50 text-amber-900 dark:text-amber-200"
                        : anomaly.severity === "INFO"
                          ? "bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/50 text-emerald-900 dark:text-emerald-200"
                          : "bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200",
                  )}
                >
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <div className="flex items-center gap-1.5 font-semibold text-xs md:text-sm">
                      {anomaly.severity === "HIGH" ? (
                        <AlertCircle className="size-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      ) : anomaly.severity === "MEDIUM" ? (
                        <AlertTriangle className="size-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      ) : (
                        <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      )}
                      <span>{anomaly.title}</span>
                    </div>

                    <Badge
                      variant="outline"
                      className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0 border-current"
                    >
                      {anomaly.severity}
                    </Badge>
                  </div>

                  <p className="text-xs leading-relaxed opacity-90 pl-5 mb-2">
                    {anomaly.description}
                  </p>

                  <div className="text-[11px] font-medium opacity-80 pl-5 flex items-center gap-1">
                    <Compass className="size-3 shrink-0" />
                    <span>Langkah: {anomaly.actionableTip}</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-6 text-xs text-slate-500">
                Tidak ada anomali terdeteksi pada periode ini.
              </div>
            )}
          </CardContent>
        </Card>

        {/* 4. Strategic Business Recommendations */}
        <Card className="border border-slate-200 dark:border-slate-800 shadow-xs">
          <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/60">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-md bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 border border-purple-200 dark:border-purple-800/40">
                  <Lightbulb className="size-4" />
                </div>
                <div>
                  <CardTitle className="text-base font-semibold text-slate-900 dark:text-white">
                    Rekomendasi Bisnis Terarah
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500 dark:text-slate-400">
                    Saran taktis actionable untuk meningkatkan rasio settlement dan volume
                  </CardDescription>
                </div>
              </div>

              <Badge
                variant="outline"
                className="text-xs font-semibold px-2 py-0.5 border-purple-500/30 text-purple-600 dark:text-purple-400 bg-purple-500/5"
              >
                Strategi Finansial
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="pt-4 space-y-3">
            {isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : overview?.businessRecommendations && overview.businessRecommendations.length > 0 ? (
              overview.businessRecommendations.map((rec) => (
                <div
                  key={rec.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-700 transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs md:text-sm font-semibold text-slate-900 dark:text-white">
                      {rec.title}
                    </span>
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px] font-semibold uppercase px-1.5 py-0",
                        rec.priority === "HIGH"
                          ? "border-rose-500/40 text-rose-600 dark:text-rose-400 bg-rose-500/5"
                          : "border-sky-500/40 text-sky-600 dark:text-sky-400 bg-sky-500/5",
                      )}
                    >
                      {rec.priority} Prioritas
                    </Badge>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {rec.description}
                  </p>

                  <div className="flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 pt-0.5">
                    <Target className="size-3" />
                    <span>Estimasi Dampak: {rec.expectedImpact}</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-6 text-xs text-slate-500">
                Belum ada rekomendasi baru.
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Interactive Joy AI Chat Assistant Interface */}
      <Card className="border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <CardHeader className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="size-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <Bot className="size-4" />
              </div>
              <div>
                <CardTitle className="text-sm md:text-base font-semibold text-slate-900 dark:text-white">
                  Tanya FALYZX Intelligence Assistant
                </CardTitle>
                <CardDescription className="text-xs text-slate-500 dark:text-slate-400">
                  Eksplorasi data transaksi spesifik melalui antarmuka tanya-jawab cerdas
                </CardDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
              >
                Konteks: {overview?.periodLabel || "Mingguan"}
              </Badge>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  setChatMessages([
                    {
                      id: `reset-${Date.now()}`,
                      sender: "ai",
                      text: "Riwayat percakapan dibersihkan. Silakan ajukan pertanyaan seputar analisis transaksi toko Anda.",
                      timestamp: new Date().toLocaleTimeString("id-ID", {
                        hour: "2-digit",
                        minute: "2-digit",
                      }),
                      suggestedFollowUps: [
                        "Ringkas performa transaksi periode ini",
                        "Kapan jam transaksi paling aktif?",
                        "Berapa invoice yang belum terselesaikan?",
                      ],
                    },
                  ])
                }
                className="h-7 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
              >
                Bersihkan Chat
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-4 space-y-4">
          {/* Chat Messages Container */}
          <div className="space-y-3.5 max-h-[420px] overflow-y-auto pr-1">
            {chatMessages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  "flex gap-2.5 items-start",
                  msg.sender === "user" ? "justify-end" : "justify-start",
                )}
              >
                {msg.sender === "ai" && (
                  <div className="size-7 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                    <Sparkles className="size-3.5" />
                  </div>
                )}

                <div
                  className={cn(
                    "max-w-[85%] rounded-2xl p-3.5 text-xs md:text-sm leading-relaxed shadow-xs",
                    msg.sender === "user"
                      ? "bg-emerald-600 text-white rounded-tr-xs"
                      : "bg-slate-100 dark:bg-slate-800/90 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700/60 rounded-tl-xs",
                  )}
                >
                  <div className="whitespace-pre-line font-normal">{msg.text}</div>
                  <div
                    className={cn(
                      "text-[10px] mt-1.5 text-right opacity-70",
                      msg.sender === "user" ? "text-emerald-100" : "text-slate-400",
                    )}
                  >
                    {msg.timestamp}
                  </div>

                  {/* Suggested Follow Up Chips for AI responses */}
                  {msg.suggestedFollowUps && msg.suggestedFollowUps.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-slate-200/60 dark:border-slate-700/60 flex flex-wrap gap-1.5">
                      <span className="text-[10px] text-slate-500 block w-full mb-0.5">
                        Saran Pertanyaan Lanjutan:
                      </span>
                      {msg.suggestedFollowUps.map((prompt, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={chatMutation.isPending}
                          onClick={() => handleSendMessage(prompt)}
                          className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors text-left"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {msg.sender === "user" && (
                  <div className="size-7 rounded-full bg-slate-900 dark:bg-slate-700 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                    <User className="size-3.5" />
                  </div>
                )}
              </div>
            ))}

            {chatMutation.isPending && (
              <div className="flex gap-2.5 items-start">
                <div className="size-7 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 animate-pulse">
                  <Sparkles className="size-3.5" />
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/60 text-xs text-slate-500 flex items-center gap-2">
                  <span className="size-1.5 rounded-full bg-emerald-500 animate-ping" />
                  FALYZX Intelligence sedang menganalisis mutasi transaksi Anda...
                </div>
              </div>
            )}
          </div>

          {/* Chat Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800"
          >
            <Input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Tanyakan performa bisnis, omset, jam aktif, atau anomali transaksi..."
              disabled={chatMutation.isPending}
              className="text-xs md:text-sm h-10 rounded-xl bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
            />
            <Button
              type="submit"
              disabled={!chatInput.trim() || chatMutation.isPending}
              className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold gap-1.5 shadow-xs shrink-0"
            >
              <Send className="size-3.5" />
              Kirim
            </Button>
          </form>

          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-1">
            <span>
              Analisis bersifat <em>read-only</em> dan menggunakan otorisasi data akun Anda sendiri.
            </span>
            <span>FALYZX Intelligence AI Model v2.1</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
