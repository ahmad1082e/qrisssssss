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
import { askJoy, getJoyStatus, getSalesReportOverview } from "@/lib/dashboard.functions";
import { JOY_MODE_LABELS, type JoyMode } from "@/lib/joy-ai";
import { formatDateTime, formatIDR, statusLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/intelligence")({
  head: () => ({
    meta: [
      { title: "Joy Intelligence AI — FALYZX GATEWAY" },
      {
        name: "description",
        content:
          "Analisis transaksi, ringkasan aktivitas, dan rekomendasi dari data agregat toko kamu.",
      },
    ],
  }),
  component: SalesReportPage,
});

type Timeframe = "DAILY" | "WEEKLY" | "MONTHLY";

type ChatMessage = {
  id: string;
  sender: "user" | "ai";
  text: string;
  timestamp: string;
  suggestedFollowUps?: string[];
};


const JOY_MODES: JoyMode[] = [
  "TRANSACTION_ANALYSIS",
  "ACTIVITY_SUMMARY",
  "ERROR_ANALYSIS",
  "OPTIMIZATION",
  "STATISTICS",
];

function JoyPanel({
  timeframe,
  fetchStatus,
  ask,
}: {
  timeframe: Timeframe;
  fetchStatus: ReturnType<typeof useServerFn<typeof getJoyStatus>>;
  ask: ReturnType<typeof useServerFn<typeof askJoy>>;
}) {
  const status = useQuery({ queryKey: ["joy-status"], queryFn: () => fetchStatus() });
  const [mode, setMode] = useState<JoyMode>("TRANSACTION_ANALYSIS");
  const mutation = useMutation({
    mutationFn: (m: JoyMode) => ask({ data: { mode: m, timeframe } }),
    onError: (err: Error) => toast.error(err.message || "Joy gagal menjawab."),
  });
  const result = mutation.data;
  return (
    <Card className="border border-border shadow-xs">
      <CardHeader className="pb-3 border-b border-border">
        <CardTitle className="text-base font-semibold">Joy Intelligence AI</CardTitle>
        <CardDescription className="text-xs text-muted-foreground">
          Analisis dari data agregat anonim toko kamu. Nama, nomor, dan isi notifikasi pembeli
          tidak dikirim ke AI.
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-4 space-y-4">
        {status.isLoading ? (
          <Skeleton className="h-5 w-64" />
        ) : status.data && !status.data.active ? (
          <p role="note" className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-xs leading-relaxed">
            Joy AI belum aktif di server ini. Tombol di bawah menampilkan ringkasan otomatis dari
            aturan tetap, bukan jawaban AI.
          </p>
        ) : status.data ? (
          <p className="text-xs text-muted-foreground">
            Joy aktif. Sisa analisis AI hari ini:{" "}
            <strong className="text-foreground nums">{status.data.remainingToday}</strong> dari{" "}
            {status.data.dailyLimitPerMerchant}. Hasil yang sama disimpan sementara supaya hemat
            kuota.
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {JOY_MODES.map((m) => (
            <Button
              key={m}
              size="sm"
              variant={mode === m ? "default" : "outline"}
              disabled={mutation.isPending}
              onClick={() => {
                setMode(m);
                mutation.mutate(m);
              }}
            >
              {JOY_MODE_LABELS[m]}
            </Button>
          ))}
        </div>
        {mutation.isPending ? (
          <div className="space-y-2" aria-label="Joy sedang menganalisis">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-3/5" />
          </div>
        ) : result ? (
          <div className="space-y-2">
            <p className="text-[11px] font-medium text-muted-foreground">
              {result.source === "ai"
                ? `Jawaban AI · ${result.model} · ${formatDateTime(result.generatedAt)}${result.cached ? " · dari simpanan sementara" : ""}`
                : `Ringkasan otomatis · ${formatDateTime(result.generatedAt)}`}
            </p>
            {result.notice && <p className="text-xs text-muted-foreground">{result.notice}</p>}
            <div className="whitespace-pre-line text-sm leading-relaxed">{result.text}</div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Pilih jenis analisis di atas. Belum ada hasil untuk periode ini.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function SalesReportPage() {
  const queryClient = useQueryClient();
  const fetchOverview = useServerFn(getSalesReportOverview);
  const askChat = useServerFn(askJoy);
  const fetchJoyStatus = useServerFn(getJoyStatus);

  const [timeframe, setTimeframe] = useState<Timeframe>("WEEKLY");
  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: "welcome-1",
      sender: "ai",
      text: "Halo, saya Joy. Tanya soal pemasukan, jam teraktif, atau tagihan yang belum selesai. Jawaban AI diberi label modelnya; bila Joy belum aktif, yang tampil ringkasan otomatis.",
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
    isError,
    error,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ["sales-report", timeframe],
    queryFn: () => fetchOverview({ data: { timeframe } }),
    staleTime: 60_000,
  });

  // Chat mutation
  const chatMutation = useMutation({
    mutationFn: (question: string) => askChat({ data: { mode: "QUESTION", question, timeframe } }),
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
          text: data.notice ? `${data.notice}\n\n${data.text}` : data.text,
          timestamp: now,
          suggestedFollowUps: [],
        },
      ]);

      // Invalidate overview to update quota display
      void queryClient.invalidateQueries({ queryKey: ["sales-report", timeframe] });
    },
    onError: (err: Error) => {
      toast.error(err.message || "Joy gagal menjawab. Coba lagi sebentar lagi.");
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
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border  pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="size-8 rounded-lg bg-primary/10 border border-primary/30 flex items-center justify-center text-primary-strong ">
              <Sparkles className="size-4.5" />
            </div>
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-foreground ">
              Joy Intelligence AI
            </h1>
            <Badge
              variant="outline"
              className="border-success/30 text-success  bg-success/5 font-semibold text-[11px] px-2 py-0.5"
            ></Badge>
          </div>
          <p className="text-xs md:text-sm text-muted-foreground ">
            Analisis toko kamu dari data agregat transaksi QRIS. Joy hanya membaca dan menyarankan, tidak mengubah status atau nominal.
          </p>
        </div>

        {/* Quota Indicator & Refresh */}
        <div className="flex items-center gap-2.5">
          {quota && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-muted  border border-border  text-xs text-muted-foreground ">
              <div className="size-2 rounded-full bg-success animate-pulse" />
              <span>
                Kuota tanya:{" "}
                <strong className="text-foreground  font-semibold">{quota.remaining}</strong>/
                {quota.limit} tersisa
              </span>
            </div>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isRefetching || isLoading}
            className="h-8 gap-1.5 border-border  text-xs font-medium"
          >
            <RefreshCw className={cn("size-3.5", (isRefetching || isLoading) && "animate-spin")} />
            Perbarui Data
          </Button>
        </div>
      </div>

      {isError && !overview && (
        <div
          className="rounded-lg border border-destructive/30 bg-destructive/10 p-6 text-center"
          role="alert"
        >
          <p className="text-sm font-semibold">Joy Intelligence AI gagal dimuat</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {error instanceof Error ? error.message : "Coba lagi sebentar lagi."}
          </p>
          <Button size="sm" variant="outline" className="mt-3" onClick={() => void refetch()}>
            Coba lagi
          </Button>
        </div>
      )}

      {/* Timeframe Selector Tabs */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto">
        <div className="inline-flex items-center p-1 rounded-xl bg-muted  border border-border ">
          <button
            type="button"
            onClick={() => setTimeframe("DAILY")}
            className={cn(
              "px-4 py-1.5 rounded-lg text-xs font-medium transition-all",
              timeframe === "DAILY"
                ? "bg-card  text-foreground  shadow-xs font-semibold"
                : "text-muted-foreground  hover:text-foreground ",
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
                ? "bg-card  text-foreground  shadow-xs font-semibold"
                : "text-muted-foreground  hover:text-foreground ",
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
                ? "bg-card  text-foreground  shadow-xs font-semibold"
                : "text-muted-foreground  hover:text-foreground ",
            )}
          >
            Ringkasan Bulanan (30 Hari)
          </button>
        </div>

        {overview && (
          <span className="text-xs text-muted-foreground  hidden sm:inline">
            Sinkronisasi: {formatDateTime(overview.generatedAt)}
          </span>
        )}
      </div>

      {/* AI Business Executive Summary Hero */}
      <Card className="border border-border  shadow-xs bg-card text-foreground overflow-hidden relative">
        <CardContent className="p-5 md:p-6 relative z-10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div className="flex items-center gap-2">
              <span className="flex size-2 rounded-full bg-primary " />
              <span className="text-xs font-semibold tracking-wide uppercase text-primary-strong">
                Ringkasan otomatis • {overview?.periodLabel || "Periode Aktif"}
              </span>
            </div>
            <span className="text-[11px] text-muted-foreground">
              Dihitung dari data transaksi kamu dengan aturan tetap, dibandingkan{" "}
              {overview?.comparisonLabel || "periode sebelumnya"}
            </span>
          </div>

          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-5 w-full bg-muted" />
              <Skeleton className="h-5 w-4/5 bg-muted" />
            </div>
          ) : (
            <div className="space-y-1.5 text-sm md:text-base leading-relaxed text-muted-foreground font-normal">
              {(overview?.autoSummary?.length
                ? overview.autoSummary
                : [overview?.executiveSummary ?? ""]
              )
                .filter(Boolean)
                .map((lineText, i) => (
                  <p key={i}>{lineText}</p>
                ))}
            </div>
          )}

          {/* Quick Metric Snapshot Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2">
            <div className="p-3 rounded-lg bg-muted border border-border">
              <div className="text-[11px] font-medium text-muted-foreground mb-1">
                Omset Terverifikasi
              </div>
              <div className="text-base md:text-lg font-bold text-foreground tracking-tight nums">
                {isLoading ? (
                  <Skeleton className="h-6 w-24 bg-muted" />
                ) : (
                  formatIDR(metrics?.currentRevenue ?? 0)
                )}
              </div>
              <div className="flex items-center gap-1 text-[11px] mt-1">
                {(metrics?.revenueDeltaPct ?? 0) >= 0 ? (
                  <span className="text-success flex items-center font-medium">
                    <TrendingUp className="size-3 mr-0.5 inline" />+{metrics?.revenueDeltaPct}%
                  </span>
                ) : (
                  <span className="text-destructive flex items-center font-medium">
                    <TrendingDown className="size-3 mr-0.5 inline" />
                    {metrics?.revenueDeltaPct}%
                  </span>
                )}
                <span className="text-muted-foreground truncate">
                  vs {overview?.comparisonLabel}
                </span>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-muted border border-border">
              <div className="text-[11px] font-medium text-muted-foreground mb-1">
                Rasio Keberhasilan
              </div>
              <div className="text-base md:text-lg font-bold text-foreground tracking-tight nums">
                {isLoading ? (
                  <Skeleton className="h-6 w-16 bg-muted" />
                ) : (
                  `${metrics?.successRate ?? 0}%`
                )}
              </div>
              <div className="text-[11px] text-muted-foreground mt-1">
                {metrics?.paidCount ?? 0} dari {metrics?.totalInvoices ?? 0} tagihan lunas
              </div>
            </div>

            <div className="p-3 rounded-lg bg-muted border border-border">
              <div className="text-[11px] font-medium text-muted-foreground mb-1">
                Jam Transaksi Aktif
              </div>
              <div className="text-sm md:text-base font-bold text-foreground tracking-tight nums">
                {isLoading ? (
                  <Skeleton className="h-6 w-24 bg-muted" />
                ) : (
                  (overview?.transactionPatternAnalysis.peakHourWindow ?? "19.00–21.00 WIB")
                )}
              </div>
              <div className="text-[11px] text-muted-foreground mt-1">
                Konsentrasi transaksi tertinggi
              </div>
            </div>

            <div className="p-3 rounded-lg bg-muted border border-border">
              <div className="text-[11px] font-medium text-muted-foreground mb-1">
                Rata-rata Nilai (AOV)
              </div>
              <div className="text-base md:text-lg font-bold text-foreground tracking-tight nums">
                {isLoading ? (
                  <Skeleton className="h-6 w-20 bg-muted" />
                ) : (
                  formatIDR(metrics?.averageOrderValue ?? 0)
                )}
              </div>
              <div className="text-[11px] text-muted-foreground mt-1">Per transaksi pembayaran</div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Primary Insight Cards Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Revenue Trend Analysis */}
        <Card className="border border-border  shadow-xs">
          <CardHeader className="pb-3 border-b border-border ">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-md bg-primary/10 text-primary-strong border border-primary/30 ">
                  <TrendingUp className="size-4" />
                </div>
                <div>
                  <CardTitle className="text-base font-semibold text-foreground ">
                    Analisis Tren Pendapatan
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground ">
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
                      ? "border-success/30 text-success  bg-success/5"
                      : overview.revenueTrendAnalysis.growthVelocity === "DECLINING"
                        ? "border-destructive/30 text-destructive  bg-destructive/5"
                        : "border-border  text-muted-foreground ",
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
            <p className="text-xs md:text-sm text-muted-foreground  leading-relaxed">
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
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="var(--muted-foreground)"
                      opacity={0.15}
                    />
                    <XAxis
                      dataKey="label"
                      stroke="var(--muted-foreground)"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="var(--muted-foreground)"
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
                            <div className="rounded-lg border border-border  bg-card  p-2.5 shadow-md text-xs space-y-1">
                              <div className="font-semibold text-foreground ">
                                {payload[0]?.payload.date}
                              </div>
                              <div className="text-success  font-medium">
                                Periode Saat Ini: {formatIDR(curr ?? 0)}
                              </div>
                              <div className="text-muted-foreground font-medium">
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
                      stroke="var(--muted-foreground)"
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                      fillOpacity={0.08}
                      fill="var(--muted-foreground)"
                      name="Periode Sebelumnya"
                    />
                    <Area
                      type="monotone"
                      dataKey="current"
                      stroke="#007BFF"
                      strokeWidth={2}
                      fillOpacity={0.12}
                      fill="#007BFF"
                      name="Periode Saat Ini"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>

            <div className="flex items-center justify-between text-xs text-muted-foreground pt-2 border-t border-border ">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-success" /> Periode Ini
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-muted border border-border " /> Periode
                  Lalu
                </span>
              </div>
              <span>
                Omset Total: <strong>{formatIDR(metrics?.currentRevenue ?? 0)}</strong>
              </span>
            </div>
          </CardContent>
        </Card>

        {/* 2. Transaction Pattern Analysis */}
        <Card className="border border-border  shadow-xs">
          <CardHeader className="pb-3 border-b border-border ">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-md bg-primary/10  text-primary-strong  border border-primary/30 ">
                  <Clock className="size-4" />
                </div>
                <div>
                  <CardTitle className="text-base font-semibold text-foreground ">
                    Pola & Waktu Transaksi
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground ">
                    Distribusi 24 jam transaksi dan jam terpadat toko kamu
                  </CardDescription>
                </div>
              </div>

              <Badge
                variant="outline"
                className="text-xs font-semibold px-2 py-0.5 border-primary/30 text-primary-strong  bg-primary/5"
              >
                Puncak: {overview?.transactionPatternAnalysis.peakHourWindow ?? "19.00–21.00 WIB"}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="pt-4 space-y-4">
            <p className="text-xs md:text-sm text-muted-foreground  leading-relaxed">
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
                      stroke="var(--muted-foreground)"
                      opacity={0.15}
                    />
                    <XAxis
                      dataKey="hourLabel"
                      stroke="var(--muted-foreground)"
                      fontSize={10}
                      tickLine={false}
                      axisLine={false}
                      interval={3}
                    />
                    <YAxis
                      stroke="var(--muted-foreground)"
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
                            <div className="rounded-lg border border-border  bg-card  p-2.5 shadow-md text-xs space-y-1">
                              <div className="font-semibold text-foreground ">
                                Pukul {item.hourLabel} WIB
                              </div>
                              <div className="text-primary-strong  font-medium">
                                Jumlah Transaksi: {item.count} pembayaran
                              </div>
                              <div className="text-muted-foreground">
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
                              fill={isPeak ? "#007BFF" : "#66B2FF"}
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

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border  text-center">
              <div className="p-2 rounded-lg bg-muted ">
                <span className="text-[10px] text-muted-foreground uppercase block font-medium">
                  Tiket Mikro (&lt; 50k)
                </span>
                <span className="text-xs font-bold text-foreground ">
                  {overview?.transactionPatternAnalysis.ticketSizeDistribution.micro ?? 0} tx
                </span>
              </div>
              <div className="p-2 rounded-lg bg-muted ">
                <span className="text-[10px] text-muted-foreground uppercase block font-medium">
                  Menengah (50k–500k)
                </span>
                <span className="text-xs font-bold text-foreground ">
                  {overview?.transactionPatternAnalysis.ticketSizeDistribution.medium ?? 0} tx
                </span>
              </div>
              <div className="p-2 rounded-lg bg-muted ">
                <span className="text-[10px] text-muted-foreground uppercase block font-medium">
                  Besar (&gt; 500k)
                </span>
                <span className="text-xs font-bold text-foreground ">
                  {overview?.transactionPatternAnalysis.ticketSizeDistribution.large ?? 0} tx
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {overview?.dataQuality.notice && (
          <p
            role="note"
            className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-xs leading-relaxed text-foreground"
          >
            {overview.dataQuality.notice}
          </p>
        )}

        {/* Distribusi status, sumber, dan performa sistem dari probe asli */}
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="border border-border shadow-xs">
            <CardHeader className="pb-3 border-b border-border">
              <CardTitle className="text-base font-semibold">Distribusi status</CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Tagihan yang dibuat pada periode ini.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4 text-xs">
              {(overview?.statusDistribution.length ?? 0) === 0 ? (
                <p className="text-muted-foreground">Belum ada tagihan pada periode ini.</p>
              ) : (
                <ul className="space-y-2">
                  {overview?.statusDistribution.map((row) => (
                    <li key={row.status} className="flex items-center justify-between gap-3">
                      <span>{statusLabel(row.status)}</span>
                      <span className="nums font-semibold">
                        {row.count.toLocaleString("id-ID")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-[11px] text-muted-foreground">
                Keberhasilan pembayaran:{" "}
                <span className="nums font-medium text-foreground">
                  {metrics?.successRate ?? 0}%
                </span>{" "}
                pada periode ini, {metrics?.previousSuccessRate ?? 0}% pada periode sebelumnya.
              </p>
            </CardContent>
          </Card>
          <Card className="border border-border shadow-xs">
            <CardHeader className="pb-3 border-b border-border">
              <CardTitle className="text-base font-semibold">Sumber teraktif</CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Kanal pembayaran lunas dan aplikasi asal notifikasi.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4 text-xs">
              {(overview?.topChannels.length ?? 0) === 0 &&
              (overview?.notificationSources.length ?? 0) === 0 ? (
                <p className="text-muted-foreground">
                  {overview?.dataQuality.source === "rpc"
                    ? "Belum ada pembayaran lunas atau notifikasi masuk pada periode ini."
                    : "Sumber notifikasi belum terukur. Jalankan migration analitik terbaru di Supabase supaya dihitung di database."}
                </p>
              ) : (
                <ul className="space-y-2">
                  {overview?.topChannels.slice(0, 3).map((row) => (
                    <li
                      key={`ch-${row.channel}`}
                      className="flex items-center justify-between gap-3"
                    >
                      <span className="min-w-0 truncate">{row.channel}</span>
                      <span className="nums shrink-0 font-semibold">
                        {row.count.toLocaleString("id-ID")}x lunas
                      </span>
                    </li>
                  ))}
                  {overview?.notificationSources.slice(0, 3).map((row) => (
                    <li
                      key={`src-${row.source}`}
                      className="flex items-center justify-between gap-3"
                    >
                      <span className="min-w-0 truncate">{row.source}</span>
                      <span className="nums shrink-0 font-semibold">
                        {row.count.toLocaleString("id-ID")} notifikasi ·{" "}
                        {row.matched.toLocaleString("id-ID")} cocok
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card className="border border-border shadow-xs">
            <CardHeader className="pb-3 border-b border-border">
              <CardTitle className="text-base font-semibold">Performa sistem</CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Dari pengecekan berkala yang tercatat di server.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4 text-xs">
              {overview?.systemPerformance ? (
                <div className="space-y-2">
                  <p>
                    <span className="nums font-semibold">
                      {overview.systemPerformance.respondingPercent.toLocaleString("id-ID")}%
                    </span>{" "}
                    dari {overview.systemPerformance.checks.toLocaleString("id-ID")} pengecekan,
                    semua komponen yang diukur merespons.
                  </p>
                  <p className="text-muted-foreground">
                    Tercatat sejak {formatDateTime(overview.systemPerformance.since)}, terakhir{" "}
                    {formatDateTime(overview.systemPerformance.until)}.
                  </p>
                  {overview.systemPerformance.recentProblems.length > 0 && (
                    <p className="text-muted-foreground">
                      Pengecekan bermasalah terakhir:{" "}
                      {formatDateTime(overview.systemPerformance.recentProblems[0]!.ts)}.
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-muted-foreground">
                  Belum ada data riwayat pengecekan, jadi performa sistem belum diukur di sini.
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* 3. Anomaly Detection */}
        <Card className="border border-border  shadow-xs">
          <CardHeader className="pb-3 border-b border-border ">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-md bg-warning/10  text-warning  border border-warning/30 ">
                  <ShieldAlert className="size-4" />
                </div>
                <div>
                  <CardTitle className="text-base font-semibold text-foreground ">
                    Temuan transaksi
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground ">
                    Duplikat, nominal tidak konsisten, notifikasi belum tersinkronisasi, dan aktivitas tidak biasa dari data toko kamu.
                  </CardDescription>
                </div>
              </div>

              <Badge
                variant="outline"
                className="text-xs font-semibold px-2 py-0.5 border-warning/30 text-warning  bg-warning/5"
              >
                {overview?.findings.length ?? 0} temuan
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="pt-4 space-y-3">
            {isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : overview?.findings && overview.findings.length > 0 ? (
              overview.findings.map((finding) => (
                <div
                  key={finding.id}
                  className={cn(
                    "p-3.5 rounded-lg border",
                    finding.severity === "HIGH"
                      ? "bg-destructive/10 border-destructive/30"
                      : finding.severity === "MEDIUM"
                        ? "bg-warning/10 border-warning/30"
                        : "bg-muted border-border",
                  )}
                >
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <div className="flex items-center gap-1.5 font-semibold text-xs md:text-sm">
                      {finding.severity === "HIGH" ? (
                        <AlertCircle className="size-4 text-destructive shrink-0" />
                      ) : finding.severity === "MEDIUM" ? (
                        <AlertTriangle className="size-4 text-warning shrink-0" />
                      ) : (
                        <Info className="size-4 text-muted-foreground shrink-0" />
                      )}
                      <span>{finding.title}</span>
                    </div>
                    <Badge
                      variant="outline"
                      className="text-[10px] font-semibold px-1.5 py-0 rounded-md"
                    >
                      {finding.severity === "HIGH"
                        ? "Tingkat tinggi"
                        : finding.severity === "MEDIUM"
                          ? "Tingkat sedang"
                          : "Tingkat rendah"}
                    </Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground pl-5 mb-2">
                    {finding.reason}
                  </p>
                  {finding.evidence.length > 0 && (
                    <ul className="pl-5 mb-2 space-y-1 text-[11px] text-muted-foreground">
                      {finding.evidence.map((ev, i) => (
                        <li key={i} className="flex flex-wrap gap-x-2">
                          <span>{ev.label}</span>
                          {ev.invoiceRef && (
                            <span className="font-medium text-foreground">{ev.invoiceRef}</span>
                          )}
                          {ev.at && <span className="nums">{formatDateTime(ev.at)}</span>}
                          {ev.amount !== undefined && (
                            <span className="nums font-medium text-foreground">
                              {formatIDR(ev.amount)}
                            </span>
                          )}
                        </li>
                      ))}
                      {finding.evidenceTotal > finding.evidence.length && (
                        <li>
                          +{(finding.evidenceTotal - finding.evidence.length).toLocaleString("id-ID")}{" "}
                          bukti lain
                        </li>
                      )}
                    </ul>
                  )}
                  {finding.evidence.length === 0 && finding.evidenceTotal > 0 && (
                    <p className="pl-5 mb-2 text-[11px] text-muted-foreground nums">
                      {finding.evidenceTotal.toLocaleString("id-ID")} data terkait pada periode ini.
                    </p>
                  )}
                  <div className="text-[11px] font-medium text-muted-foreground pl-5 flex items-center gap-1">
                    <Compass className="size-3 shrink-0" />
                    <span>Langkah: {finding.tip}</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-6 text-xs text-muted-foreground">
                Tidak ditemukan duplikat, nominal tidak konsisten, notifikasi belum
                tersinkronisasi, atau aktivitas tidak biasa pada periode ini.
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">
              Temuan hanya untuk kamu periksa. Status dan nominal transaksi tidak diubah dari
              halaman ini.
            </p>
          </CardContent>
        </Card>

        {/* 4. Strategic Business Recommendations */}
        <Card className="border border-border  shadow-xs">
          <CardHeader className="pb-3 border-b border-border ">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-md bg-primary/10  text-primary-strong  border border-primary/30 ">
                  <Lightbulb className="size-4" />
                </div>
                <div>
                  <CardTitle className="text-base font-semibold text-foreground ">
                    Rekomendasi Bisnis Terarah
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground ">
                    Saran taktis actionable untuk meningkatkan rasio settlement dan volume
                  </CardDescription>
                </div>
              </div>

              <Badge
                variant="outline"
                className="text-xs font-semibold px-2 py-0.5 border-primary/30 text-primary-strong  bg-primary/5"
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
                  className="p-3.5 rounded-xl border border-border  bg-card  hover:border-border  transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs md:text-sm font-semibold text-foreground ">
                      {rec.title}
                    </span>
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px] font-semibold uppercase px-1.5 py-0",
                        rec.priority === "HIGH"
                          ? "border-destructive/30 text-destructive  bg-destructive/5"
                          : "border-primary/30 text-primary-strong  bg-primary/5",
                      )}
                    >
                      {rec.priority} Prioritas
                    </Badge>
                  </div>

                  <p className="text-xs text-muted-foreground  leading-relaxed">
                    {rec.description}
                  </p>

                  <div className="flex items-center gap-1 text-[11px] font-medium text-success  pt-0.5">
                    <Target className="size-3" />
                    <span>Estimasi Dampak: {rec.expectedImpact}</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-6 text-xs text-muted-foreground">
                Belum ada rekomendasi baru.
              </div>
            )}
          </CardContent>
        </Card>
      </div>


      <JoyPanel timeframe={timeframe} fetchStatus={fetchJoyStatus} ask={askChat} />

      {/* Interactive Sales Report AI Chat Assistant Interface */}
      <Card className="border border-border  shadow-sm overflow-hidden">
        <CardHeader className="bg-muted  border-b border-border  pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="size-7 rounded-lg bg-primary/10 border border-primary/30 flex items-center justify-center text-primary-strong ">
                <Bot className="size-4" />
              </div>
              <div>
                <CardTitle className="text-sm md:text-base font-semibold text-foreground ">
                  Tanya Joy
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground ">
                  Eksplorasi data transaksi spesifik melalui antarmuka tanya-jawab
                </CardDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className="text-[11px] text-muted-foreground  bg-muted  border-border "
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
                      text: "Riwayat percakapan dibersihkan. Silakan ajukan pertanyaan seputar analisis transaksi toko kamu.",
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
                className="h-7 text-xs text-muted-foreground hover:text-foreground "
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
                  <div className="size-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                    <Sparkles className="size-3.5" />
                  </div>
                )}

                <div
                  className={cn(
                    "max-w-[85%] rounded-2xl p-3.5 text-xs md:text-sm leading-relaxed shadow-xs",
                    msg.sender === "user"
                      ? "bg-primary text-primary-foreground rounded-tr-xs"
                      : "bg-muted  text-foreground  border border-border  rounded-tl-xs",
                  )}
                >
                  <div className="whitespace-pre-line font-normal">{msg.text}</div>
                  <div
                    className={cn(
                      "text-[10px] mt-1.5 text-right opacity-70",
                      msg.sender === "user" ? "text-success" : "text-muted-foreground",
                    )}
                  >
                    {msg.timestamp}
                  </div>

                  {/* Suggested Follow Up Chips for AI responses */}
                  {msg.suggestedFollowUps && msg.suggestedFollowUps.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-border  flex flex-wrap gap-1.5">
                      <span className="text-[10px] text-muted-foreground block w-full mb-0.5">
                        Saran Pertanyaan Lanjutan:
                      </span>
                      {msg.suggestedFollowUps.map((prompt, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={chatMutation.isPending}
                          onClick={() => handleSendMessage(prompt)}
                          className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-card border border-border hover:border-primary/40 hover:text-primary-strong  transition-colors text-left"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {msg.sender === "user" && (
                  <div className="size-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                    <User className="size-3.5" />
                  </div>
                )}
              </div>
            ))}

            {chatMutation.isPending && (
              <div className="flex gap-2.5 items-start">
                <div className="size-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 animate-pulse">
                  <Sparkles className="size-3.5" />
                </div>
                <div className="p-3.5 rounded-2xl bg-muted  border border-border  text-xs text-muted-foreground flex items-center gap-2">
                  <span className="size-1.5 rounded-full bg-success " />
                  Joy sedang membaca data agregat toko kamu...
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
            className="flex items-center gap-2 pt-2 border-t border-border "
          >
            <Input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Tanyakan performa bisnis, omset, jam aktif, atau anomali transaksi..."
              disabled={chatMutation.isPending}
              className="text-xs md:text-sm h-10 rounded-xl bg-card  border-border "
            />
            <Button
              type="submit"
              disabled={!chatInput.trim() || chatMutation.isPending}
              className="h-10 px-4 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold gap-1.5 shadow-xs shrink-0"
            >
              <Send className="size-3.5" />
              Kirim
            </Button>
          </form>

          <div className="flex items-center justify-between text-[11px] text-muted-foreground  px-1">
            <span>
              Analisis bersifat <em>read-only</em> dan menggunakan otorisasi data akun kamu sendiri.
            </span>
            <span>Joy Intelligence AI</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
