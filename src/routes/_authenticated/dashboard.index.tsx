import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Layers,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Store,
  TrendingDown,
  TrendingUp,
  Wallet,
  Webhook,
  XCircle,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import {
  createInvoiceFromDashboard,
  getAdvancedAnalytics,
  type AdvancedAnalyticsData,
} from "@/lib/dashboard.functions";
import { formatDateTime, formatIDR, statusLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/")({
  head: () => ({
    meta: [
      { title: "Dashboard — FALYZX GATEWAY" },
      { name: "description", content: "Pemantauan pendapatan terverifikasi, rekonsiliasi transaksi real-time, dan status operasional QRIS gateway." },
    ],
  }),
  component: DashboardOverview,
});

type TimeframeFilter = "TODAY" | "7D" | "30D" | "MONTH" | "CUSTOM";
type ChartGranularity = "DAILY" | "WEEKLY" | "MONTHLY";

function DashboardOverview() {
  const queryClient = useQueryClient();
  const fetchAnalytics = useServerFn(getAdvancedAnalytics);
  const createInvoice = useServerFn(createInvoiceFromDashboard);

  // Timeframe & Filter State
  const [timeframe, setTimeframe] = useState<TimeframeFilter>("7D");
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date(Date.now() - 7 * 86_400_000);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(() => {
    return new Date().toISOString().slice(0, 10);
  });
  const [appliedCustom, setAppliedCustom] = useState<{ start: string; end: string } | null>(null);

  // Chart view granularity state
  const [chartGranularity, setChartGranularity] = useState<ChartGranularity>("DAILY");

  // Create Invoice Modal State
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [createdPayUrl, setCreatedPayUrl] = useState<string | null>(null);

  // Advanced Analytics Query
  const analyticsQuery = useQuery({
    queryKey: [
      "advanced-analytics",
      timeframe,
      timeframe === "CUSTOM" ? appliedCustom?.start : null,
      timeframe === "CUSTOM" ? appliedCustom?.end : null,
    ],
    queryFn: () =>
      fetchAnalytics({
        data: {
          timeframe,
          ...(timeframe === "CUSTOM" && appliedCustom
            ? { startDate: appliedCustom.start, endDate: appliedCustom.end }
            : {}),
        },
      }),
    refetchInterval: 30_000,
  });

  // Realtime Supabase Subscription
  useEffect(() => {
    const channel = supabase
      .channel("dashboard-realtime-invoices")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "invoices" },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["advanced-analytics"] });
          void queryClient.invalidateQueries({ queryKey: ["workspace"] });
          void queryClient.invalidateQueries({ queryKey: ["invoices"] });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);

  // Invoice creation mutation
  const mutation = useMutation({
    mutationFn: (input: { amount: number; description: string; customerName: string }) =>
      createInvoice({
        data: {
          amount: input.amount,
          ...(input.description ? { description: input.description } : {}),
          ...(input.customerName ? { customerName: input.customerName } : {}),
        },
      }),
    onSuccess: (result) => {
      const payUrl = `${window.location.origin}/pay/${result.invoiceRef}`;
      setCreatedPayUrl(payUrl);
      toast.success(`Invoice ${result.invoiceRef} dibuat (${formatIDR(result.amountFinal)})`);
      setAmount("");
      setDescription("");
      setCustomerName("");
      void queryClient.invalidateQueries({ queryKey: ["advanced-analytics"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Gagal membuat invoice."),
  });

  // CSV Report Generator
  function sanitizeCsvCell(value: string | number | null | undefined): string {
    const str = String(value ?? "");
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  }

  function handleExportCsv() {
    if (!analyticsQuery.data) return;
    const { merchant, stats, periodLabel, invoices } = analyticsQuery.data;

    const metadata = [
      `# FALYZX GATEWAY - LAPORAN TRANSAKSI & ANALITIK`,
      `# Toko: ${merchant.storeName}`,
      `# Periode Laporan: ${periodLabel}`,
      `# Waktu Cetak: ${new Date().toISOString()}`,
      `# Pendapatan Terverifikasi: ${stats.totalVerifiedRevenue}`,
      `# Transaksi Lunas: ${stats.paidCount}`,
      `# Total Transaksi: ${stats.totalTransactions}`,
      `# Berhasil: ${stats.paidCount} | Pending: ${stats.pendingCount} | Kedaluwarsa: ${stats.expiredCount} | Gagal: ${stats.failedCount}`,
      `# Rata-rata Transaksi (AOV): ${stats.averageOrderValue}`,
      `# Transaksi Tertinggi: ${stats.highestTransaction}`,
      ``,
    ];

    const headers = [
      "Invoice Ref",
      "External ID",
      "Pelanggan",
      "Keterangan",
      "Nominal Pokok (IDR)",
      "Kode Unik (IDR)",
      "Total Tagihan (IDR)",
      "Status",
      "Kanal Pembayaran",
      "Waktu Dibuat",
      "Waktu Lunas",
      "Batas Kedaluwarsa",
    ];

    const rows = invoices.map((inv) => [
      sanitizeCsvCell(inv.invoiceRef),
      sanitizeCsvCell(inv.externalId ?? ""),
      sanitizeCsvCell(inv.customerName ?? ""),
      sanitizeCsvCell(inv.description ?? ""),
      inv.amountBase,
      inv.uniqueCode,
      inv.amountFinal,
      sanitizeCsvCell(inv.status),
      sanitizeCsvCell(inv.paidVia ?? ""),
      sanitizeCsvCell(inv.createdAt),
      sanitizeCsvCell(inv.paidAt ?? ""),
      sanitizeCsvCell(inv.expiresAt),
    ]);

    const csvContent = [...metadata, headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute(
      "download",
      `falyzx-gateway-laporan-${merchant.storeName.toLowerCase().replace(/[^a-z0-9]/g, "-")}-${timeframe.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("Laporan analitik CSV berhasil diunduh.");
  }

  // Print to PDF trigger
  function handlePrintPdf() {
    window.print();
  }

  // Switch between Daily, Weekly, and Monthly charts
  const activeChartData = useMemo(() => {
    if (!analyticsQuery.data) return [];
    if (chartGranularity === "WEEKLY") return analyticsQuery.data.charts.weekly;
    if (chartGranularity === "MONTHLY") return analyticsQuery.data.charts.monthly;
    return analyticsQuery.data.charts.daily;
  }, [analyticsQuery.data, chartGranularity]);

  if (analyticsQuery.isPending) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-80" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-80 lg:col-span-2 rounded-xl" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
      </div>
    );
  }

  if (analyticsQuery.isError || !analyticsQuery.data) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Gagal memuat Analitik</AlertTitle>
        <AlertDescription className="space-y-3">
          <p>{analyticsQuery.error instanceof Error ? analyticsQuery.error.message : "Terjadi kesalahan sistem."}</p>
          <Button size="sm" variant="outline" onClick={() => void analyticsQuery.refetch()}>
            Coba lagi
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const { merchant, apiKey, stats, charts, invoices, periodLabel } = analyticsQuery.data;
  const recent = invoices.slice(0, 8);
  const lastActiveAgo = apiKey?.lastUsedAt
    ? Math.round((Date.now() - new Date(apiKey.lastUsedAt).getTime()) / 60_000)
    : null;

  return (
    <div className="space-y-8">
      {/* Printable Report Header (Visible only when printing to PDF / paper) */}
      <div className="hidden print:block p-6 mb-4 border-b border-slate-300">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">FALYZX GATEWAY</h1>
            <p className="text-xs text-slate-500 font-medium">
              LAPORAN TRANSAKSI & REKONSILIASI PEMBAYARAN RESMI
            </p>
          </div>
          <div className="text-right text-xs text-slate-700">
            <p className="font-semibold text-slate-900">{merchant.storeName}</p>
            <p>Periode: {periodLabel}</p>
            <p>Dicetak: {formatDateTime(new Date().toISOString())}</p>
          </div>
        </div>
        <div className="grid grid-cols-4 gap-4 mt-4 pt-4 border-t border-slate-200 text-xs">
          <div>
            <span className="text-slate-500">Pendapatan Terverifikasi:</span>
            <p className="font-bold text-sm">{formatIDR(stats.totalVerifiedRevenue)}</p>
          </div>
          <div>
            <span className="text-slate-500">Transaksi Lunas:</span>
            <p className="font-bold text-sm">{stats.paidCount} tagihan</p>
          </div>
          <div>
            <span className="text-slate-500">Invoice Menunggu:</span>
            <p className="font-bold text-sm">{stats.pendingCount} tagihan</p>
          </div>
          <div>
            <span className="text-slate-500">Total Transaksi:</span>
            <p className="font-bold text-sm">{stats.totalTransactions} tagihan</p>
          </div>
        </div>
      </div>

      {/* Screen Header & Top Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Ringkasan Transaksi
            </h1>
            <Badge
              variant="outline"
              className="px-2 py-0.5 text-[10px] font-semibold border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5"
            >
              Real-time
            </Badge>
          </div>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Pemantauan pendapatan terverifikasi, rekonsiliasi mutasi, dan performa transaksi merchant.
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          {/* Export CSV Button */}
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            className="text-xs h-9 px-3 gap-1.5 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            <Download className="size-3.5" />
            <span>Ekspor CSV</span>
          </Button>

          {/* Export PDF / Print Button */}
          <Button
            variant="outline"
            size="sm"
            onClick={handlePrintPdf}
            className="text-xs h-9 px-3 gap-1.5 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            <Printer className="size-3.5" />
            <span>Cetak PDF</span>
          </Button>

          {/* Create Invoice Dialog */}
          <Dialog
            open={open}
            onOpenChange={(v) => {
              setOpen(v);
              if (!v) setCreatedPayUrl(null);
            }}
          >
            <DialogTrigger asChild>
              <Button
                disabled={!merchant.hasQris}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs sm:text-sm h-9 px-3.5 gap-1.5 shadow-xs"
              >
                <Plus className="size-4" />
                <span>Buat Invoice Baru</span>
              </Button>
            </DialogTrigger>
            <DialogContent className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="text-base font-semibold">Buat Invoice Pembayaran</DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  Tagihan akan dibuat dengan nominal terkunci dan kode unik verifikasi otomatis.
                </DialogDescription>
              </DialogHeader>

              {createdPayUrl ? (
                <div className="space-y-4 py-3">
                  <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 space-y-2">
                    <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-medium text-xs">
                      <CheckCircle2 className="size-4" />
                      <span>Invoice berhasil dibuat</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Bagikan tautan pembayaran berikut kepada pembeli:
                    </p>
                    <div className="flex items-center gap-2">
                      <Input
                        readOnly
                        value={createdPayUrl}
                        className="h-8 text-xs font-mono bg-white dark:bg-slate-950"
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          void navigator.clipboard.writeText(createdPayUrl);
                          toast.success("Tautan disalin ke clipboard");
                        }}
                        className="h-8 px-2.5"
                      >
                        <Copy className="size-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCreatedPayUrl(null)}
                      className="text-xs"
                    >
                      Buat Lagi
                    </Button>
                    <Button
                      size="sm"
                      asChild
                      className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1"
                    >
                      <a href={createdPayUrl} target="_blank" rel="noopener noreferrer">
                        <span>Buka Halaman Bayar</span>
                        <ExternalLink className="size-3" />
                      </a>
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 py-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="amount" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Nominal Pokok (Rp)
                    </Label>
                    <Input
                      id="amount"
                      inputMode="numeric"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))}
                      placeholder="Contoh: 50000"
                      className="h-9 font-mono text-sm"
                    />
                    <p className="text-[11px] text-slate-500">
                      Sistem akan menambahkan kode verifikasi otomatis jika fitur kode unik aktif.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="desc" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Deskripsi / Pesanan (Opsional)
                    </Label>
                    <Input
                      id="desc"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Contoh: Paket Membership 1 Bulan"
                      className="h-9 text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="cust" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Nama Pembeli (Opsional)
                    </Label>
                    <Input
                      id="cust"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Contoh: Budi Santoso"
                      className="h-9 text-sm"
                    />
                  </div>

                  <DialogFooter className="pt-2">
                    <Button
                      disabled={mutation.isPending || Number(amount) < 100}
                      onClick={() =>
                        mutation.mutate({
                          amount: Number(amount),
                          description,
                          customerName,
                        })
                      }
                      className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs h-9"
                    >
                      {mutation.isPending ? "Membuat Tagihan..." : "Buat Tagihan QRIS"}
                    </Button>
                  </DialogFooter>
                </div>
              )}
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Date Range Filter Bar */}
      <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs p-3 sm:p-4 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0 scrollbar-none">
            <span className="text-xs font-medium text-slate-500 flex items-center gap-1 shrink-0">
              <Calendar className="size-3.5 text-slate-400" />
              <span>Periode:</span>
            </span>

            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg shrink-0">
              {(
                [
                  { key: "TODAY", label: "Hari Ini" },
                  { key: "7D", label: "7 Hari" },
                  { key: "30D", label: "30 Hari" },
                  { key: "MONTH", label: "Bulan Ini" },
                  { key: "CUSTOM", label: "Kustom" },
                ] as const
              ).map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => {
                    setTimeframe(t.key);
                    if (t.key === "CUSTOM" && !appliedCustom) {
                      setAppliedCustom({ start: customStart, end: customEnd });
                    }
                  }}
                  className={cn(
                    "px-2.5 py-1 text-xs font-medium rounded-md transition-colors",
                    timeframe === t.key
                      ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-semibold"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white",
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <Badge variant="outline" className="hidden sm:inline-flex text-[11px] text-slate-600 dark:text-slate-300">
              {periodLabel}
            </Badge>
          </div>

          {/* Inline Custom Date Picker when CUSTOM is selected */}
          {timeframe === "CUSTOM" && (
            <div className="flex items-center gap-2 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5">
                <Input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="h-8 text-xs font-mono w-36"
                />
                <span className="text-xs text-slate-400">s/d</span>
                <Input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="h-8 text-xs font-mono w-36"
                />
              </div>
              <Button
                size="sm"
                variant="default"
                onClick={() => setAppliedCustom({ start: customStart, end: customEnd })}
                className="h-8 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
              >
                Terapkan
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* Warning jika QRIS statis belum terpasang */}
      {!merchant.hasQris && (
        <Alert className="rounded-xl border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200 print:hidden">
          <AlertCircle className="size-4 text-amber-600 dark:text-amber-400" />
          <AlertTitle className="text-xs sm:text-sm font-semibold">QRIS Toko Belum Dikonfigurasi</AlertTitle>
          <AlertDescription className="text-xs text-amber-700 dark:text-amber-300/90 mt-1">
            Anda belum menyimpan payload QRIS toko. Sistem membutuhkan QRIS statis untuk menghasilkan QRIS dinamis otomatis.{" "}
            <Link to="/dashboard/qris" className="font-semibold underline hover:text-amber-950 dark:hover:text-amber-100">
              Konfigurasi QRIS Sekarang
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {/* 4 Fintech Metrics Cards with Delta Comparisons */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Card 1: Total Verified Revenue */}
        <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Pendapatan Terverifikasi</p>
              <p className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white font-mono">
                {formatIDR(stats.totalVerifiedRevenue)}
              </p>
              <div className="pt-1 flex items-center gap-1.5 flex-wrap">
                <DeltaBadge delta={stats.revenueDeltaPercent} />
                <span className="text-[11px] text-slate-400">vs periode lalu</span>
              </div>
            </div>
            <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-800/40">
              <Wallet className="size-4.5 text-emerald-600 dark:text-emerald-400" />
            </div>
          </div>
          <p className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 dark:border-slate-800/60 pt-2 truncate">
            Periode lalu: {formatIDR(stats.previousPeriodRevenue)}
          </p>
        </Card>

        {/* Card 2: Transaksi Lunas */}
        <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Transaksi Lunas</p>
              <p className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white font-mono">
                {stats.paidCount}
              </p>
              <div className="pt-1 flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40">
                  <CheckCircle2 className="size-3 shrink-0" />
                  <span>Terverifikasi</span>
                </span>
                <span className="text-[11px] text-slate-400">mutasi cocok</span>
              </div>
            </div>
            <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-800/40">
              <CheckCircle2 className="size-4.5 text-emerald-600 dark:text-emerald-400" />
            </div>
          </div>
          <p className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 dark:border-slate-800/60 pt-2 truncate">
            Rata-rata: {formatIDR(stats.averageOrderValue)} / transaksi
          </p>
        </Card>

        {/* Card 3: Invoice Pending */}
        <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Invoice Pending</p>
              <p className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white font-mono">
                {stats.pendingCount}
              </p>
              <div className="pt-1 flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800/40">
                  <Clock className="size-3 shrink-0" />
                  <span>Menunggu</span>
                </span>
                <span className="text-[11px] text-slate-400">pembayaran QRIS</span>
              </div>
            </div>
            <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-100 dark:border-amber-800/40">
              <Clock className="size-4.5 text-amber-600 dark:text-amber-400" />
            </div>
          </div>
          <p className="mt-3 text-[11px] text-slate-500 border-t border-slate-100 dark:border-slate-800/60 pt-2 truncate">
            {stats.expiredCount} kedaluwarsa · {stats.failedCount} gagal
          </p>
        </Card>

        {/* Card 4: Total Transaksi */}
        <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Transaksi</p>
              <p className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white font-mono">
                {stats.totalTransactions}
              </p>
              <div className="pt-1 flex items-center gap-1.5 flex-wrap">
                <DeltaBadge delta={stats.transactionsDeltaPercent} />
                <span className="text-[11px] text-slate-400">vs periode lalu</span>
              </div>
            </div>
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <Receipt className="size-4.5 text-slate-600 dark:text-slate-400" />
            </div>
          </div>
          <div className="mt-3 border-t border-slate-100 dark:border-slate-800/60 pt-2 flex items-center justify-between text-[11px] truncate">
            <span className="text-emerald-600 dark:text-emerald-400 font-medium">{stats.paidCount} Lunas</span>
            <span className="text-amber-600 dark:text-amber-400 font-medium">{stats.pendingCount} Pending</span>
            <span className="text-slate-500">{stats.expiredCount} Exp</span>
          </div>
        </Card>
      </div>

      {/* Main Analytics Charts: Revenue Trend & Peak Hours */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Chart 1: Verified Revenue Trend (2 Cols) */}
        <Card className="lg:col-span-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800/80">
            <div>
              <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="size-4 text-emerald-600 dark:text-emerald-400" />
                <span>Tren Pendapatan Terverifikasi</span>
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Data mutasi pembayaran sah lunas berdasarkan nominal riil.
              </CardDescription>
            </div>
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg self-start sm:self-auto print:hidden">
              {(
                [
                  { key: "DAILY", label: "Harian" },
                  { key: "WEEKLY", label: "Mingguan" },
                  { key: "MONTHLY", label: "Bulanan" },
                ] as const
              ).map((g) => (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => setChartGranularity(g.key)}
                  className={cn(
                    "px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors",
                    chartGranularity === g.key
                      ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-semibold"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900",
                  )}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="pt-4 px-2 sm:px-6">
            <div className="h-64 sm:h-72 w-full">
              {activeChartData.every((d) => d.volume === 0) ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-400">
                  <Activity className="size-8 stroke-[1.5] mb-2 text-slate-300 dark:text-slate-600" />
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Belum ada pembayaran lunas pada rentang ini
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Grafik otomatis terisi saat transaksi QRIS berhasil diverifikasi.
                  </p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={activeChartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" opacity={0.6} />
                    <XAxis
                      dataKey="date"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11, fill: "#64748b" }}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11, fill: "#64748b" }}
                      tickFormatter={(val: number) =>
                        val >= 1_000_000
                          ? `${(val / 1_000_000).toFixed(1)}M`
                          : val >= 1_000
                          ? `${Math.round(val / 1_000)}k`
                          : String(val)
                      }
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const item = payload[0];
                        if (!item) return null;
                        const data = item.payload as { fullDate: string; volume: number; count: number };
                        return (
                          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 shadow-md text-xs">
                            <p className="font-medium text-slate-500 dark:text-slate-400">{data.fullDate}</p>
                            <p className="mt-1 font-bold text-slate-900 dark:text-white text-sm font-mono">
                              {formatIDR(data.volume)}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {data.count} transaksi lunas
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="volume"
                      stroke="#10b981"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#colorRevenue)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Chart 2: Peak Transaction Hours (1 Col) */}
        <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs flex flex-col justify-between">
          <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Clock className="size-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Jam Transaksi Tersibuk</span>
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Distribusi 24 jam transaksi pembayaran lunas.
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-4 px-2 sm:px-4">
            <div className="h-56 sm:h-60 w-full">
              {charts.hourly.every((h) => h.count === 0) ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-4 text-slate-400">
                  <Clock className="size-8 stroke-[1.5] mb-2 text-slate-300 dark:text-slate-600" />
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Belum ada pola jam transaksi
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Histogram otomatis terbentuk saat pembayaran masuk.
                  </p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={charts.hourly} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" opacity={0.6} />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 10, fill: "#64748b" }}
                      interval={2}
                    />
                    <YAxis
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 10, fill: "#64748b" }}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const item = payload[0];
                        if (!item) return null;
                        const data = item.payload as {
                          label: string;
                          count: number;
                          volume: number;
                          isPeak: boolean;
                        };
                        return (
                          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 shadow-md text-xs">
                            <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <span>Pukul {data.label} WIB</span>
                              {data.isPeak && (
                                <span className="text-[10px] bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400 px-1 rounded font-normal">
                                  Peak
                                </span>
                              )}
                            </p>
                            <p className="mt-1 font-bold text-emerald-600 dark:text-emerald-400 font-mono text-xs">
                              {formatIDR(data.volume)}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">{data.count} transaksi lunas</p>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="count" radius={[3, 3, 0, 0]}>
                      {charts.hourly.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={entry.isPeak ? "#059669" : "#10b981"}
                          fillOpacity={entry.isPeak ? 1 : entry.count > 0 ? 0.75 : 0.25}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Peak Hour Banner */}
            <div className="mt-3 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-500 text-[11px]">Puncak Aktivitas:</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 text-[11px]">
                {charts.peakHour
                  ? `${charts.peakHour.label} (${charts.peakHour.count}x)`
                  : "Menunggu transaksi"}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Top Performing Merchant & Gateway Connectivity */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Top Performing Merchant Profile */}
        <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Store className="size-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Profil & Performa Merchant</span>
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Ringkasan identitas toko dan tolok ukur operasional.
                </CardDescription>
              </div>
              <Badge
                variant="outline"
                className="border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5 text-[10px]"
              >
                Terverifikasi
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                <p className="text-[11px] text-slate-500">Nama Toko</p>
                <p className="font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                  {merchant.storeName}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                <p className="text-[11px] text-slate-500">Rekening QRIS Terdaftar</p>
                <p className="font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                  {merchant.qrisMerchantName || "QRIS Standar"}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                <p className="text-[11px] text-slate-500">Kecepatan Verifikasi</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {stats.averageSettlementSeconds !== null
                    ? `${stats.averageSettlementSeconds} detik`
                    : "Instan (< 1 mnt)"}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                <p className="text-[11px] text-slate-500">Transaksi Terbesar</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5 font-mono">
                  {formatIDR(stats.highestTransaction)}
                </p>
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <p className="text-[11px] text-slate-500">Kanal Pembayaran Utama</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {stats.topPaymentChannel || "QRIS Dinamis Nasional (BCA/Mandiri/E-Wallet)"}
                </p>
              </div>
              <Badge variant="outline" className="text-[10px] text-slate-600 dark:text-slate-400">
                Prioritas
              </Badge>
            </div>
          </CardContent>
        </Card>

        {/* Gateway Health & Connectivity Status */}
        <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs flex flex-col justify-between">
          <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/80">
            <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Zap className="size-4 text-emerald-600 dark:text-emerald-400" />
              <span>Status Koneksi Gateway</span>
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Kesiapan penerimaan forwarder dan webhook callback.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-3 text-xs">
            {/* Forwarder Status */}
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Smartphone className="size-4 text-slate-600 dark:text-slate-400" />
                <div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">Forwarder Notifikasi APK</p>
                  <p className="text-[11px] text-slate-500">
                    {lastActiveAgo !== null && lastActiveAgo <= 15
                      ? `Aktif ${lastActiveAgo} menit lalu`
                      : lastActiveAgo !== null
                      ? `Terakhir aktif ${lastActiveAgo}m lalu`
                      : "Siap menerima ping"}
                  </p>
                </div>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  "text-[10px] font-medium",
                  lastActiveAgo !== null && lastActiveAgo <= 15
                    ? "border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5"
                    : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400",
                )}
              >
                {lastActiveAgo !== null && lastActiveAgo <= 15 ? "Terhubung" : "Standby"}
              </Badge>
            </div>

            {/* QRIS Dynamic Engine */}
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <QrCode className="size-4 text-slate-600 dark:text-slate-400" />
                <div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">QRIS Dinamis Engine</p>
                  <p className="text-[11px] text-slate-500">
                    {merchant.hasQris ? merchant.qrisMerchantName || "Siap Generate" : "Belum diatur"}
                  </p>
                </div>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  "text-[10px] font-medium",
                  merchant.hasQris
                    ? "border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5"
                    : "border-amber-500/30 text-amber-600 dark:text-amber-400 bg-amber-500/5",
                )}
              >
                {merchant.hasQris ? "Siap" : "Perlu Setup"}
              </Badge>
            </div>

            {/* Webhook Callback */}
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Webhook className="size-4 text-slate-600 dark:text-slate-400" />
                <div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">Webhook HTTP Callback</p>
                  <p className="text-[11px] text-slate-500 truncate max-w-[140px]">
                    {apiKey?.webhookUrl ? apiKey.webhookUrl.replace(/^https?:\/\//, "") : "Belum diatur"}
                  </p>
                </div>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  "text-[10px] font-medium",
                  apiKey?.webhookUrl
                    ? "border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5"
                    : "border-slate-300 dark:border-slate-700 text-slate-500",
                )}
              >
                {apiKey?.webhookUrl ? "Aktif" : "Opsional"}
              </Badge>
            </div>
          </CardContent>

          <div className="p-4 pt-0 print:hidden">
            <Button
              variant="outline"
              size="sm"
              asChild
              className="w-full text-xs h-8 text-slate-600 dark:text-slate-300 hover:text-slate-900 justify-between"
            >
              <Link to="/android">
                <span>Panduan APK & Pairing HP</span>
                <ArrowRight className="size-3" />
              </Link>
            </Button>
          </div>
        </Card>
      </div>

      {/* Filtered Transactions Activity Table */}
      <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
        <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 dark:border-slate-800/80 p-5">
          <div>
            <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white">
              Aktivitas Transaksi ({periodLabel})
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Riwayat tagihan invoice pada periode yang difilter.
            </CardDescription>
          </div>
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 print:hidden"
          >
            <Link to="/dashboard/transactions" className="flex items-center gap-1">
              <span>Buka Semua Transaksi</span>
              <ArrowRight className="size-3" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {recent.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada transaksi pada periode yang dipilih.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {recent.map((invoice) => {
                const isPaid = invoice.status === "PAID";
                const isPending = invoice.status === "PENDING";
                return (
                  <div
                    key={invoice.id}
                    className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={cn(
                          "grid size-8 place-items-center rounded-lg text-xs font-semibold shrink-0",
                          isPaid
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : isPending
                            ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-500",
                        )}
                      >
                        {isPaid ? (
                          <CheckCircle2 className="size-4" />
                        ) : isPending ? (
                          <Clock className="size-4" />
                        ) : (
                          <Receipt className="size-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-medium text-xs text-slate-900 dark:text-slate-100">
                            {invoice.invoiceRef}
                          </span>
                          {invoice.customerName && (
                            <span className="text-slate-400 text-xs hidden sm:inline">
                              · {invoice.customerName}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate max-w-sm">
                          {invoice.description || "Tanpa keterangan"} · {formatDateTime(invoice.createdAt)}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white font-mono">
                        {formatIDR(invoice.amountFinal)}
                      </p>
                      <span
                        className={cn(
                          "inline-block text-[10px] font-medium px-1.5 py-0.2 rounded mt-0.5",
                          isPaid
                            ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
                            : isPending
                            ? "text-amber-600 dark:text-amber-400 bg-amber-500/10"
                            : "text-slate-500 bg-slate-100 dark:bg-slate-800",
                        )}
                      >
                        {statusLabel(invoice.status)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function DeltaBadge({
  delta,
  unit = "%",
  invert = false,
}: {
  delta: number | null;
  unit?: string;
  invert?: boolean;
}) {
  if (delta === null) {
    return (
      <span className="inline-flex items-center text-[10px] text-slate-400 font-medium">
        Periode awal
      </span>
    );
  }

  const isPositive = delta > 0;
  const isZero = delta === 0;
  const isGood = invert ? !isPositive : isPositive;

  if (isZero) {
    return (
      <span className="inline-flex items-center text-[10px] font-medium text-slate-500 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
        0.0{unit}
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded",
        isGood
          ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40"
          : "bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/40",
      )}
    >
      {isPositive ? (
        <TrendingUp className="size-3 shrink-0" />
      ) : (
        <TrendingDown className="size-3 shrink-0" />
      )}
      <span>
        {isPositive ? "+" : ""}
        {delta}
        {unit}
      </span>
    </span>
  );
}
