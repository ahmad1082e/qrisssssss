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
import { RealtimeStatus } from "@/components/RealtimeStatus";
import { AccountHealth } from "@/components/AccountHealth";
import { GettingStarted } from "@/components/GettingStarted";
import { useMerchantInvoiceRealtime } from "@/hooks/use-merchant-realtime";
import {
  createInvoiceFromDashboard,
  getAdvancedAnalytics,
  getOverviewSummary,
  getPublicSystemStatus,
  getTodaySummary,
} from "@/lib/dashboard.functions";
import { formatDateTime, formatIDR, statusLabel } from "@/lib/format";
import { guidedErrorText } from "@/lib/user-error";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/")({
  head: () => ({
    meta: [
      { title: "Dashboard — FALYZX GATEWAY" },
      {
        name: "description",
        content:
          "Pemantauan pendapatan terverifikasi, rekonsiliasi transaksi real-time, dan status operasional QRIS gateway.",
      },
    ],
  }),
  component: DashboardOverview,
});

type TimeframeFilter = "TODAY" | "YESTERDAY" | "7D" | "30D" | "MONTH" | "CUSTOM";
type ChartGranularity = "DAILY" | "WEEKLY" | "MONTHLY";

function DashboardOverview() {
  const queryClient = useQueryClient();
  const fetchAnalytics = useServerFn(getAdvancedAnalytics);
  const fetchTodaySummary = useServerFn(getTodaySummary);
  const fetchOverviewSummary = useServerFn(getOverviewSummary);
  const fetchSystemStatus = useServerFn(getPublicSystemStatus);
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

  // Ringkasan hari ini: query terpisah, tidak tergantung filter periode di
  // atas. Batas harinya dihitung server menurut WIB (Asia/Jakarta), jadi
  // periode kustom yang tidak mencakup hari ini tidak lagi membuat angka
  // hari ini tampil 0.
  const todayQuery = useQuery({
    queryKey: ["today-summary"],
    queryFn: () => fetchTodaySummary(),
    refetchInterval: 30_000,
  });

  // Bulan ini + total keseluruhan: tidak tergantung filter periode.
  const overviewQuery = useQuery({
    queryKey: ["overview-summary"],
    queryFn: () => fetchOverviewSummary(),
    refetchInterval: 30_000,
  });

  // Status sistem dari probe yang sama dengan halaman /status.
  const systemQuery = useQuery({
    queryKey: ["public-system-status"],
    queryFn: () => fetchSystemStatus(),
    refetchInterval: 60_000,
  });

  // Realtime tagihan terfilter merchant ini, dengan dedupe event
  // dan reconnect backoff. Polling 30 detik di query di atas tetap
  // jalan sebagai penopang bila realtime putus.
  const realtimeStatus = useMerchantInvoiceRealtime(analyticsQuery.data?.merchant.id, () => {
    void queryClient.invalidateQueries({ queryKey: ["advanced-analytics"] });
    void queryClient.invalidateQueries({ queryKey: ["today-summary"] });
    void queryClient.invalidateQueries({ queryKey: ["overview-summary"] });
    void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    void queryClient.invalidateQueries({ queryKey: ["invoices"] });
    void queryClient.invalidateQueries({ queryKey: ["transactions"] });
  });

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
      void queryClient.invalidateQueries({ queryKey: ["today-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (error) =>
      toast.error(guidedErrorText(error, "Tagihan gagal dibuat")),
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
      `# Berhasil: ${stats.paidCount} | Menunggu pembayaran: ${stats.pendingCount} | Kedaluwarsa: ${stats.expiredCount} | Gagal: ${stats.failedCount}`,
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
      sanitizeCsvCell(statusLabel(inv.status)),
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
          <p>
            {analyticsQuery.error instanceof Error
              ? analyticsQuery.error.message
              : "Terjadi kesalahan sistem."}
          </p>
          <Button size="sm" variant="outline" onClick={() => void analyticsQuery.refetch()}>
            Coba lagi
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const {
    merchant,
    apiKey,
    stats,
    charts,
    invoices,
    periodLabel,
    dataQuality,
    statusDistribution,
    topChannels,
    notificationSources,
  } = analyticsQuery.data;
  const recent = invoices.slice(0, 8);
  // Angka hari ini berasal dari query terpisah (todayQuery), bukan dari
  // daftar tagihan periode terpilih di atas.
  const today = todayQuery.data;
  const lastActiveAgo = apiKey?.lastUsedAt
    ? Math.round((Date.now() - new Date(apiKey.lastUsedAt).getTime()) / 60_000)
    : null;

  return (
    <div className="space-y-6">
      {/* Printable Report Header (Visible only when printing to PDF / paper) */}
      <div className="hidden print:block p-6 mb-4 border-b border-border">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">FALYZX GATEWAY</h1>
            <p className="text-xs text-muted-foreground font-medium">
              LAPORAN TRANSAKSI & REKONSILIASI PEMBAYARAN RESMI
            </p>
          </div>
          <div className="text-right text-xs text-foreground">
            <p className="font-semibold text-foreground">{merchant.storeName}</p>
            <p>Periode: {periodLabel}</p>
            <p>Dicetak: {formatDateTime(new Date().toISOString())}</p>
          </div>
        </div>
        <div className="grid grid-cols-4 gap-4 mt-4 pt-4 border-t border-border text-xs">
          <div>
            <span className="text-muted-foreground">Pendapatan Terverifikasi:</span>
            <p className="font-bold text-sm">{formatIDR(stats.totalVerifiedRevenue)}</p>
          </div>
          <div>
            <span className="text-muted-foreground">Transaksi Lunas:</span>
            <p className="font-bold text-sm">{stats.paidCount} tagihan</p>
          </div>
          <div>
            <span className="text-muted-foreground">Invoice Menunggu:</span>
            <p className="font-bold text-sm">{stats.pendingCount} tagihan</p>
          </div>
          <div>
            <span className="text-muted-foreground">Total Transaksi:</span>
            <p className="font-bold text-sm">{stats.totalTransactions} tagihan</p>
          </div>
        </div>
      </div>

      {/* Screen Header & Top Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground ">
              Dashboard
            </h1>
          </div>
          <p className="mt-0.5 text-xs sm:text-sm text-muted-foreground ">
            Pemasukan, transaksi terbaru, dan status HP forwarder toko kamu.
          </p>
          <div className="mt-1.5">
            <RealtimeStatus status={realtimeStatus} />
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          {/* Export CSV Button */}
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            className="text-xs h-9 px-3 gap-1.5 border-border  text-foreground  hover:text-foreground "
          >
            <Download className="size-3.5" />
            <span>Ekspor CSV</span>
          </Button>

          {/* Export PDF / Print Button */}
          <Button
            variant="outline"
            size="sm"
            onClick={handlePrintPdf}
            className="text-xs h-9 px-3 gap-1.5 border-border  text-foreground  hover:text-foreground "
          >
            <Printer className="size-3.5" />
            <span>Cetak PDF</span>
          </Button>
        </div>
      </div>

      {/* Panduan awal: status dari data asli, bisa dibuka lagi kapan saja */}
      <GettingStarted
        hasQris={merchant.hasQris}
        totalTransactions={overviewQuery.data?.totalTransactions ?? null}
        totalPaidCount={overviewQuery.data?.totalPaidCount ?? null}
      />

      {/* Paling atas: pemasukan hari ini, jumlah transaksi, status HP forwarder */}
      <section aria-label="Ringkasan hari ini" className="print:hidden">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="col-span-2 rounded-lg border border-border bg-card p-4 sm:col-span-1">
            <p className="text-xs font-medium text-muted-foreground">Pemasukan hari ini</p>
            {today ? (
              <>
                <p className="mt-1 text-2xl font-bold tracking-tight nums">
                  {formatIDR(today.revenueToday)}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {today.paidCountToday > 0 ? (
                    <>
                      <span className="nums">{today.paidCountToday}</span> tagihan lunas hari ini
                      (WIB)
                    </>
                  ) : (
                    "Belum ada tagihan lunas hari ini (WIB)."
                  )}
                </p>
              </>
            ) : todayQuery.isError ? (
              <>
                <p className="mt-1 text-2xl font-bold tracking-tight nums">—</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Angka hari ini gagal dimuat.{" "}
                  <button
                    type="button"
                    onClick={() => void todayQuery.refetch()}
                    className="font-semibold text-foreground underline"
                  >
                    Coba lagi
                  </button>
                </p>
              </>
            ) : (
              <>
                <Skeleton className="mt-1 h-8 w-32" />
                <p className="mt-1 text-[11px] text-muted-foreground">Memuat angka hari ini…</p>
              </>
            )}
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Transaksi hari ini</p>
            {today ? (
              <>
                <p className="mt-1 text-2xl font-bold tracking-tight nums">
                  {today.transactionCountToday}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {today.transactionCountToday > 0 ? (
                    <>
                      <span className="nums">{stats.pendingCount}</span> menunggu pembayaran (
                      {periodLabel})
                    </>
                  ) : (
                    "Belum ada transaksi dibuat hari ini (WIB)."
                  )}
                </p>
              </>
            ) : todayQuery.isError ? (
              <>
                <p className="mt-1 text-2xl font-bold tracking-tight nums">—</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Angka hari ini gagal dimuat.
                </p>
              </>
            ) : (
              <>
                <Skeleton className="mt-1 h-8 w-16" />
                <p className="mt-1 text-[11px] text-muted-foreground">Memuat angka hari ini…</p>
              </>
            )}
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">HP forwarder</p>
            <p className="mt-1 flex items-center gap-2 text-base font-semibold">
              <span
                aria-hidden="true"
                className={cn(
                  "size-2 rounded-full",
                  lastActiveAgo !== null && lastActiveAgo <= 15 ? "bg-success" : "bg-warning",
                )}
              />
              {lastActiveAgo !== null && lastActiveAgo <= 15
                ? "Terhubung"
                : lastActiveAgo !== null
                  ? "Belum aktif lagi"
                  : "Belum pernah terhubung"}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {lastActiveAgo !== null
                ? `Terakhir aktif ${lastActiveAgo} menit lalu.`
                : "Pasang aplikasi forwarder di HP toko kamu, lalu hubungkan."}
            </p>
            <Link
              to="/dashboard/devices"
              className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-primary-strong hover:underline"
            >
              Lihat perangkat
              <ArrowRight className="size-3" />
            </Link>
          </div>
        </div>
        <div className="mt-3">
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
                className="w-full sm:w-auto bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm h-11 px-5 gap-1.5"
              >
                <Plus className="size-4" />
                <span>Buat tagihan</span>
              </Button>
            </DialogTrigger>
            <DialogContent className="rounded-xl border border-border  bg-card  sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="text-base font-semibold">
                  Buat Invoice Pembayaran
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Tagihan akan dibuat dengan nominal terkunci dan kode unik verifikasi otomatis.
                </DialogDescription>
              </DialogHeader>

              {createdPayUrl ? (
                <div className="space-y-4 py-3">
                  <div className="p-3.5 rounded-lg bg-success/10  border border-success/30  space-y-2">
                    <div className="flex items-center gap-2 text-success  font-medium text-xs">
                      <CheckCircle2 className="size-4" />
                      <span>Invoice berhasil dibuat</span>
                    </div>
                    <p className="text-xs text-muted-foreground ">
                      Bagikan tautan pembayaran berikut kepada pembeli:
                    </p>
                    <div className="flex items-center gap-2">
                      <Input
                        readOnly
                        value={createdPayUrl}
                        className="h-8 text-xs font-mono bg-card "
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
                      className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs gap-1"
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
                    <Label htmlFor="amount" className="text-xs font-medium text-foreground ">
                      Nominal Pokok (Rp)
                    </Label>
                    <Input
                      id="amount"
                      inputMode="numeric"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))}
                      placeholder="Contoh: 50000"
                      className="h-9 nums text-sm"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Sistem akan menambahkan kode verifikasi otomatis jika fitur kode unik aktif.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="desc" className="text-xs font-medium text-foreground ">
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
                    <Label htmlFor="cust" className="text-xs font-medium text-foreground ">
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
                      className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs h-9"
                    >
                      {mutation.isPending ? "Membuat Tagihan..." : "Buat Tagihan QRIS"}
                    </Button>
                  </DialogFooter>
                </div>
              )}
            </DialogContent>
          </Dialog>
        </div>
        {!merchant.hasQris && (
          <p className="mt-2 text-xs text-warning">
            QRIS toko belum kamu simpan, jadi tagihan belum bisa dibuat.{" "}
            <Link to="/dashboard/qris" className="font-semibold underline">
              Simpan QRIS toko
            </Link>
          </p>
        )}
      </section>

      {/* Bulan ini, total keseluruhan, dan status sistem: angka asli yang
          tidak berubah saat filter periode di bawah diganti. */}
      <section aria-label="Bulan ini dan total" className="print:hidden">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">
              Pemasukan bulan ini{overviewQuery.data ? ` (${overviewQuery.data.monthLabel})` : ""}
            </p>
            {overviewQuery.data ? (
              <>
                <p className="mt-1 text-xl font-bold tracking-tight nums">
                  {formatIDR(overviewQuery.data.revenueThisMonth)}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  <span className="nums">{overviewQuery.data.paidCountThisMonth}</span> tagihan
                  lunas bulan ini (WIB)
                </p>
              </>
            ) : overviewQuery.isError ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Angka bulan ini gagal dimuat.{" "}
                <button
                  type="button"
                  onClick={() => void overviewQuery.refetch()}
                  className="font-semibold text-foreground underline"
                >
                  Coba lagi
                </button>
              </p>
            ) : (
              <Skeleton className="mt-1 h-7 w-28" />
            )}
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Total pemasukan lunas</p>
            {overviewQuery.data ? (
              <>
                <p className="mt-1 text-xl font-bold tracking-tight nums">
                  {formatIDR(overviewQuery.data.totalRevenue)}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  <span className="nums">{overviewQuery.data.totalPaidCount}</span> dari{" "}
                  <span className="nums">{overviewQuery.data.totalTransactions}</span> tagihan
                  tercatat
                </p>
              </>
            ) : overviewQuery.isError ? (
              <p className="mt-1 text-xs text-muted-foreground">Total gagal dimuat.</p>
            ) : (
              <Skeleton className="mt-1 h-7 w-28" />
            )}
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Status tagihan tercatat</p>
            {overviewQuery.data ? (
              <dl className="mt-2 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <dt className="text-success">Berhasil</dt>
                  <dd className="font-semibold nums">{overviewQuery.data.totalPaidCount}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-warning">Menunggu pembayaran</dt>
                  <dd className="font-semibold nums">{overviewQuery.data.pendingCount}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-destructive">Gagal / dibatalkan</dt>
                  <dd className="font-semibold nums">
                    {overviewQuery.data.failedCount + overviewQuery.data.cancelledCount}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-muted-foreground">Kedaluwarsa</dt>
                  <dd className="font-semibold nums">{overviewQuery.data.expiredCount}</dd>
                </div>
              </dl>
            ) : overviewQuery.isError ? (
              <p className="mt-1 text-xs text-muted-foreground">Status tagihan gagal dimuat.</p>
            ) : (
              <Skeleton className="mt-2 h-16 w-full" />
            )}
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Status sistem</p>
            {systemQuery.data ? (
              <>
                <p className="mt-1 flex items-center gap-2 text-base font-semibold">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-2 rounded-full",
                      systemQuery.data.overallStatus === "OPERATIONAL"
                        ? "bg-success"
                        : systemQuery.data.overallStatus === "DEGRADED" ||
                            systemQuery.data.overallStatus === "MAINTENANCE"
                          ? "bg-warning"
                          : "bg-destructive",
                    )}
                  />
                  {systemQuery.data.overallStatus === "OPERATIONAL"
                    ? "Berjalan"
                    : systemQuery.data.overallStatus === "MAINTENANCE"
                      ? "Pemeliharaan"
                      : "Ada gangguan"}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {systemQuery.data.statusHeadline}.{" "}
                  <Link to="/status" className="font-semibold text-foreground underline">
                    Lihat status
                  </Link>
                </p>
              </>
            ) : systemQuery.isError ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Status sistem gagal dimuat.{" "}
                <button
                  type="button"
                  onClick={() => void systemQuery.refetch()}
                  className="font-semibold text-foreground underline"
                >
                  Coba lagi
                </button>
              </p>
            ) : (
              <Skeleton className="mt-1 h-7 w-24" />
            )}
          </div>
        </div>
      </section>

      {/* Kesehatan akun: ringkas, dari pemeriksaan nyata */}
      <AccountHealth
        hasQris={merchant.hasQris}
        webhookConfigured={Boolean(apiKey?.webhookUrl)}
        apiKeyLastUsedAt={apiKey?.lastUsedAt ?? null}
        systemStatus={systemQuery.data?.overallStatus ?? null}
        systemStatusError={systemQuery.isError}
      />

      {/* Aktivitas terbaru */}
      {/* Filtered Transactions Activity Table */}
      <Card className="border-border  bg-card  shadow-xs">
        <CardHeader className="flex flex-row items-center justify-between border-b border-border  p-5">
          <div>
            <CardTitle className="text-sm font-semibold text-foreground ">
              Transaksi terbaru
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Tagihan terakhir yang masuk ke toko kamu.
            </CardDescription>
          </div>
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="text-xs text-muted-foreground  hover:text-foreground print:hidden"
          >
            <Link to="/dashboard/transactions" className="flex items-center gap-1">
              <span>Lihat semua</span>
              <ArrowRight className="size-3" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {recent.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              Belum ada transaksi. Buat tagihan pertama kamu lewat tombol di atas.
            </div>
          ) : (
            <div className="divide-y divide-border ">
              {recent.map((invoice) => {
                const isPaid = invoice.status === "PAID";
                const isPending = invoice.status === "PENDING";
                return (
                  <div
                    key={invoice.id}
                    className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-muted/70  transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={cn(
                          "grid size-8 place-items-center rounded-lg text-xs font-semibold shrink-0",
                          isPaid
                            ? "bg-success/10 text-success "
                            : isPending
                              ? "bg-warning/10 text-warning "
                              : "bg-muted  text-muted-foreground",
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
                          <span className="font-mono font-medium text-xs text-foreground ">
                            {invoice.invoiceRef}
                          </span>
                          {invoice.customerName && (
                            <span className="text-muted-foreground text-xs hidden sm:inline">
                              · {invoice.customerName}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground truncate max-w-sm">
                          {invoice.description || "Tanpa keterangan"} ·{" "}
                          {formatDateTime(invoice.createdAt)}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-xs sm:text-sm font-semibold text-foreground  nums">
                        {formatIDR(invoice.amountFinal)}
                      </p>
                      <span
                        className={cn(
                          "inline-block text-[10px] font-medium px-1.5 py-0.2 rounded mt-0.5",
                          isPaid
                            ? "text-success  bg-success/10"
                            : isPending
                              ? "text-warning  bg-warning/10"
                              : "text-muted-foreground bg-muted ",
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

      {/* Analisis lanjutan: grafik dan angka per periode, dilipat supaya
          dashboard utama tetap ringkas untuk merchant pemula. */}
      <details className="group print:hidden">
        <summary className="cursor-pointer rounded-lg border border-border bg-card px-4 py-3 text-sm font-medium">
          Analisis lanjutan
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            Grafik, angka per periode, dan distribusi transaksi
          </span>
        </summary>
        <div className="space-y-6 pt-4">
      {/* Date Range Filter Bar */}
      <Card className="border-border  bg-card  shadow-xs p-3 sm:p-4 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0 scrollbar-none">
            <span className="text-xs font-medium text-muted-foreground flex items-center gap-1 shrink-0">
              <Calendar className="size-3.5 text-muted-foreground" />
              <span>Periode:</span>
            </span>

            <div className="flex items-center gap-1 bg-muted  p-0.5 rounded-lg shrink-0">
              {(
                [
                  { key: "TODAY", label: "Hari Ini" },
                  { key: "YESTERDAY", label: "Kemarin" },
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
                      ? "bg-card  text-foreground  shadow-xs font-semibold"
                      : "text-muted-foreground  hover:text-foreground ",
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <Badge
              variant="outline"
              className="hidden sm:inline-flex text-[11px] text-muted-foreground "
            >
              {periodLabel}
            </Badge>
          </div>

          {/* Inline Custom Date Picker when CUSTOM is selected */}
          {timeframe === "CUSTOM" && (
            <div className="flex items-center gap-2 pt-2 lg:pt-0 border-t lg:border-t-0 border-border ">
              <div className="flex items-center gap-1.5">
                <Input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="h-8 text-xs nums w-36"
                />
                <span className="text-xs text-muted-foreground">s/d</span>
                <Input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="h-8 text-xs nums w-36"
                />
              </div>
              <Button
                size="sm"
                variant="default"
                onClick={() => setAppliedCustom({ start: customStart, end: customEnd })}
                className="h-8 px-2.5 text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-medium"
              >
                Terapkan
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* Angka per periode terpilih */}
      <section aria-label="Angka per periode" className="rounded-lg border border-border bg-card">
        <dl className="grid grid-cols-2 divide-border lg:grid-cols-4 lg:divide-x">
          <div className="p-4">
            <dt className="text-xs font-medium text-muted-foreground">Pemasukan lunas</dt>
            <dd className="mt-1 text-xl font-bold tracking-tight nums">
              {formatIDR(stats.totalVerifiedRevenue)}
            </dd>
            <dd className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <DeltaBadge delta={stats.revenueDeltaPercent} /> vs periode lalu
            </dd>
          </div>
          <div className="p-4">
            <dt className="text-xs font-medium text-muted-foreground">Transaksi lunas</dt>
            <dd className="mt-1 text-xl font-bold tracking-tight nums">{stats.paidCount}</dd>
            <dd className="mt-1 text-[11px] text-muted-foreground">
              Rata-rata <span className="nums">{formatIDR(stats.averageOrderValue)}</span>
            </dd>
          </div>
          <div className="p-4">
            <dt className="text-xs font-medium text-muted-foreground">Menunggu pembayaran</dt>
            <dd className="mt-1 text-xl font-bold tracking-tight nums">{stats.pendingCount}</dd>
            <dd className="mt-1 text-[11px] text-muted-foreground">
              <span className="nums">{stats.expiredCount}</span> kedaluwarsa ·{" "}
              <span className="nums">{stats.failedCount}</span> gagal
            </dd>
          </div>
          <div className="p-4">
            <dt className="text-xs font-medium text-muted-foreground">Total transaksi</dt>
            <dd className="mt-1 text-xl font-bold tracking-tight nums">
              {stats.totalTransactions}
            </dd>
            <dd className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <DeltaBadge delta={stats.transactionsDeltaPercent} /> vs periode lalu
            </dd>
          </div>
        </dl>
      </section>

      {dataQuality.notice && (
        <p
          role="note"
          className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-xs leading-relaxed text-foreground"
        >
          {dataQuality.notice}
        </p>
      )}

      {/* Main Analytics Charts: Revenue Trend & Peak Hours */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Chart 1: Verified Revenue Trend (2 Cols) */}
        <Card className="lg:col-span-2 border-border  bg-card  shadow-xs">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-border ">
            <div>
              <CardTitle className="text-sm font-semibold text-foreground  flex items-center gap-2">
                <BarChart3 className="size-4 text-success " />
                <span>Tren Pendapatan Terverifikasi</span>
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Data mutasi pembayaran sah lunas berdasarkan nominal riil.
              </CardDescription>
            </div>
            <div className="flex items-center gap-1 bg-muted  p-0.5 rounded-lg self-start sm:self-auto print:hidden">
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
                      ? "bg-card  text-foreground  shadow-xs font-semibold"
                      : "text-muted-foreground  hover:text-foreground",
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
                <div className="h-full flex flex-col items-center justify-center text-center p-6 text-muted-foreground">
                  <Activity className="size-8 stroke-[1.5] mb-2 text-muted-foreground " />
                  <p className="text-xs font-medium text-muted-foreground ">
                    Belum ada pembayaran lunas pada rentang ini
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Grafik otomatis terisi saat transaksi QRIS berhasil diverifikasi.
                  </p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={activeChartData}
                    margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="var(--border)"
                      opacity={0.6}
                    />
                    <XAxis
                      dataKey="date"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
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
                        const data = item.payload as {
                          fullDate: string;
                          volume: number;
                          count: number;
                        };
                        return (
                          <div className="rounded-lg border border-border  bg-card  p-2.5 shadow-md text-xs">
                            <p className="font-medium text-muted-foreground ">{data.fullDate}</p>
                            <p className="mt-1 font-bold text-foreground  text-sm nums">
                              {formatIDR(data.volume)}
                            </p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                              {data.count} transaksi lunas
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="volume"
                      stroke="#007BFF"
                      strokeWidth={2}
                      fill="#007BFF"
                      fillOpacity={0.12}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Chart 2: Peak Transaction Hours (1 Col) */}
        <Card className="border-border  bg-card  shadow-xs flex flex-col justify-between">
          <CardHeader className="pb-3 border-b border-border ">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-semibold text-foreground  flex items-center gap-2">
                  <Clock className="size-4 text-success " />
                  <span>Jam Transaksi Tersibuk</span>
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground">
                  Distribusi 24 jam transaksi pembayaran lunas.
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-4 px-2 sm:px-4">
            <div className="h-56 sm:h-60 w-full">
              {charts.hourly.every((h) => h.count === 0) ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-4 text-muted-foreground">
                  <Clock className="size-8 stroke-[1.5] mb-2 text-muted-foreground " />
                  <p className="text-xs font-medium text-muted-foreground ">
                    Belum ada pola jam transaksi
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Histogram otomatis terbentuk saat pembayaran masuk.
                  </p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={charts.hourly}
                    margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="var(--border)"
                      opacity={0.6}
                    />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                      interval={2}
                    />
                    <YAxis
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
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
                          <div className="rounded-lg border border-border  bg-card  p-2.5 shadow-md text-xs">
                            <p className="font-semibold text-foreground  flex items-center gap-1.5">
                              <span>Pukul {data.label} WIB</span>
                              {data.isPeak && (
                                <span className="text-[10px] bg-success/10 text-success   px-1 rounded font-normal">
                                  Peak
                                </span>
                              )}
                            </p>
                            <p className="mt-1 font-bold text-success  nums text-xs">
                              {formatIDR(data.volume)}
                            </p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                              {data.count} transaksi lunas
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="count" radius={[3, 3, 0, 0]}>
                      {charts.hourly.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={entry.isPeak ? "#0056B3" : "#007BFF"}
                          fillOpacity={entry.isPeak ? 1 : entry.count > 0 ? 0.75 : 0.25}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Peak Hour Banner */}
            <div className="mt-3 p-2.5 rounded-lg bg-muted  border border-border  flex items-center justify-between text-xs">
              <span className="text-muted-foreground text-[11px]">Puncak Aktivitas:</span>
              <span className="font-semibold text-foreground  text-[11px]">
                {charts.peakHour
                  ? `${charts.peakHour.label} (${charts.peakHour.count}x)`
                  : "Menunggu transaksi"}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Distribusi status, kanal, dan sumber notifikasi periode ini */}
      <section className="grid gap-6 lg:grid-cols-3">
        <Card className="border-border bg-card shadow-xs">
          <CardHeader className="pb-3 border-b border-border">
            <CardTitle className="text-sm font-semibold">Distribusi status</CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Tagihan yang dibuat pada periode {periodLabel.toLowerCase()}.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 text-xs">
            {statusDistribution.length === 0 ? (
              <p className="text-muted-foreground">Belum ada tagihan pada periode ini.</p>
            ) : (
              <ul className="space-y-2">
                {statusDistribution.map((row) => (
                  <li key={row.status} className="flex items-center justify-between gap-3">
                    <span>{statusLabel(row.status)}</span>
                    <span className="nums font-semibold">{row.count.toLocaleString("id-ID")}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-[11px] text-muted-foreground">
              Keberhasilan pembayaran:{" "}
              <span className="nums font-medium text-foreground">{stats.successRate}%</span> (
              {stats.paidCount.toLocaleString("id-ID")} lunas dari{" "}
              {stats.totalTransactions.toLocaleString("id-ID")} tagihan).
            </p>
          </CardContent>
        </Card>
        <Card className="border-border bg-card shadow-xs">
          <CardHeader className="pb-3 border-b border-border">
            <CardTitle className="text-sm font-semibold">Kanal pembayaran teraktif</CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Dari pembayaran lunas pada periode ini.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 text-xs">
            {topChannels.length === 0 ? (
              <p className="text-muted-foreground">Belum ada pembayaran lunas pada periode ini.</p>
            ) : (
              <ul className="space-y-2">
                {topChannels.slice(0, 5).map((row) => (
                  <li key={row.channel} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate">{row.channel}</span>
                    <span className="nums shrink-0 font-semibold">
                      {row.count.toLocaleString("id-ID")}x
                      {row.revenue > 0 ? ` · ${formatIDR(row.revenue)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card className="border-border bg-card shadow-xs">
          <CardHeader className="pb-3 border-b border-border">
            <CardTitle className="text-sm font-semibold">Sumber notifikasi teraktif</CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Aplikasi asal notifikasi yang masuk pada periode ini.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 text-xs">
            {notificationSources.length === 0 ? (
              <p className="text-muted-foreground">
                {dataQuality.source === "rpc"
                  ? "Belum ada notifikasi masuk pada periode ini."
                  : "Belum terukur. Jalankan migration analitik terbaru di Supabase supaya sumber notifikasi dihitung di database."}
              </p>
            ) : (
              <ul className="space-y-2">
                {notificationSources.slice(0, 5).map((row) => (
                  <li key={row.source} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate">{row.source}</span>
                    <span className="nums shrink-0 font-semibold">
                      {row.count.toLocaleString("id-ID")} masuk ·{" "}
                      {row.matched.toLocaleString("id-ID")} cocok
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Top Performing Merchant & Gateway Connectivity */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Top Performing Merchant Profile */}
        <Card className="border-border  bg-card  shadow-xs">
          <CardHeader className="pb-3 border-b border-border ">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-semibold text-foreground  flex items-center gap-2">
                  <Store className="size-4 text-success " />
                  <span>Profil & Performa Merchant</span>
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground">
                  Ringkasan identitas toko dan tolok ukur operasional.
                </CardDescription>
              </div>
              <Badge
                variant="outline"
                className="border-success/30 text-success  bg-success/5 text-[10px]"
              >
                Terverifikasi
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-2.5 rounded-lg bg-muted  border border-border ">
                <p className="text-[11px] text-muted-foreground">Nama Toko</p>
                <p className="font-semibold text-foreground  truncate mt-0.5">
                  {merchant.storeName}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-muted  border border-border ">
                <p className="text-[11px] text-muted-foreground">Rekening QRIS Terdaftar</p>
                <p className="font-semibold text-foreground  truncate mt-0.5">
                  {merchant.qrisMerchantName || "QRIS Standar"}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-2.5 rounded-lg bg-muted  border border-border ">
                <p className="text-[11px] text-muted-foreground">Kecepatan Verifikasi</p>
                <p className="font-semibold text-foreground  mt-0.5">
                  {stats.averageSettlementSeconds !== null
                    ? `${stats.averageSettlementSeconds} detik`
                    : "Belum ada data"}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-muted  border border-border ">
                <p className="text-[11px] text-muted-foreground">Transaksi Terbesar</p>
                <p className="font-semibold text-foreground  mt-0.5 nums">
                  {formatIDR(stats.highestTransaction)}
                </p>
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-muted  border border-border  flex items-center justify-between">
              <div>
                <p className="text-[11px] text-muted-foreground">Kanal Pembayaran Utama</p>
                <p className="font-semibold text-foreground  mt-0.5">
                  {stats.topPaymentChannel || "Belum ada pembayaran lunas pada periode ini"}
                </p>
              </div>
              <Badge variant="outline" className="text-[10px] text-muted-foreground ">
                Prioritas
              </Badge>
            </div>
          </CardContent>
        </Card>

        {/* Gateway Health & Connectivity Status */}
        <Card className="border-border  bg-card  shadow-xs flex flex-col justify-between">
          <CardHeader className="pb-3 border-b border-border ">
            <CardTitle className="text-sm font-semibold text-foreground  flex items-center gap-2">
              <Zap className="size-4 text-success " />
              <span>Status Koneksi Gateway</span>
            </CardTitle>
            <CardDescription className="text-xs text-muted-foreground">
              Kesiapan penerimaan forwarder dan webhook callback.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-3 text-xs">
            {/* Forwarder Status */}
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-muted  border border-border ">
              <div className="flex items-center gap-2.5">
                <Smartphone className="size-4 text-muted-foreground " />
                <div>
                  <p className="font-medium text-foreground ">Forwarder Notifikasi APK</p>
                  <p className="text-[11px] text-muted-foreground">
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
                    ? "border-success/30 text-success  bg-success/5"
                    : "border-border  text-muted-foreground ",
                )}
              >
                {lastActiveAgo !== null && lastActiveAgo <= 15 ? "Terhubung" : "Standby"}
              </Badge>
            </div>

            {/* QRIS Dynamic Engine */}
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-muted  border border-border ">
              <div className="flex items-center gap-2.5">
                <QrCode className="size-4 text-muted-foreground " />
                <div>
                  <p className="font-medium text-foreground ">QRIS Dinamis Engine</p>
                  <p className="text-[11px] text-muted-foreground">
                    {merchant.hasQris
                      ? merchant.qrisMerchantName || "Siap Generate"
                      : "Belum diatur"}
                  </p>
                </div>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  "text-[10px] font-medium",
                  merchant.hasQris
                    ? "border-success/30 text-success  bg-success/5"
                    : "border-warning/30 text-warning  bg-warning/5",
                )}
              >
                {merchant.hasQris ? "Siap" : "Perlu Setup"}
              </Badge>
            </div>

            {/* Webhook Callback */}
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-muted  border border-border ">
              <div className="flex items-center gap-2.5">
                <Webhook className="size-4 text-muted-foreground " />
                <div>
                  <p className="font-medium text-foreground ">Webhook HTTP Callback</p>
                  <p className="text-[11px] text-muted-foreground truncate max-w-[140px]">
                    {apiKey?.webhookUrl
                      ? apiKey.webhookUrl.replace(/^https?:\/\//, "")
                      : "Belum diatur"}
                  </p>
                </div>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  "text-[10px] font-medium",
                  apiKey?.webhookUrl
                    ? "border-success/30 text-success  bg-success/5"
                    : "border-border  text-muted-foreground",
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
              className="w-full text-xs h-8 text-muted-foreground  hover:text-foreground justify-between"
            >
              <Link to="/android">
                <span>Panduan APK & Pairing HP</span>
                <ArrowRight className="size-3" />
              </Link>
            </Button>
          </div>
        </Card>
      </div>
        </div>
      </details>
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
      <span className="inline-flex items-center text-[10px] text-muted-foreground font-medium">
        Periode awal
      </span>
    );
  }

  const isPositive = delta > 0;
  const isZero = delta === 0;
  const isGood = invert ? !isPositive : isPositive;

  if (isZero) {
    return (
      <span className="inline-flex items-center text-[10px] font-medium text-muted-foreground bg-muted  px-1.5 py-0.5 rounded">
        0.0{unit}
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded",
        isGood
          ? "bg-success/10 text-success border border-success/30"
          : "bg-destructive/10  text-destructive  border border-destructive/30 ",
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
