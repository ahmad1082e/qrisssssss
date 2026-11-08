import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Plus,
  QrCode,
  Radio,
  Receipt,
  ShieldCheck,
  Smartphone,
  Store,
  Wallet,
  Webhook,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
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
  getWorkspace,
  listInvoices,
} from "@/lib/dashboard.functions";
import { formatDateTime, formatIDR, statusLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/")({
  head: () => ({
    meta: [
      { title: "Ringkasan Merchant — Factqris Gateway" },
      { name: "description", content: "Ringkasan transaksi dan status operasional QRIS gateway." },
    ],
  }),
  component: DashboardOverview,
});

type ChartTimeframe = "7D" | "30D" | "MONTH";

function DashboardOverview() {
  const queryClient = useQueryClient();
  const fetchWorkspace = useServerFn(getWorkspace);
  const fetchInvoices = useServerFn(listInvoices);
  const createInvoice = useServerFn(createInvoiceFromDashboard);

  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [timeframe, setTimeframe] = useState<ChartTimeframe>("7D");
  const [createdPayUrl, setCreatedPayUrl] = useState<string | null>(null);

  const workspace = useQuery({
    queryKey: ["workspace"],
    queryFn: () => fetchWorkspace({}),
    refetchInterval: 5_000,
  });

  const invoices = useQuery({
    queryKey: ["invoices", "ALL"],
    queryFn: () => fetchInvoices({ data: { status: "ALL" } }),
    refetchInterval: 5_000,
  });

  // Realtime subscription via Supabase
  useEffect(() => {
    const channel = supabase
      .channel("dashboard-realtime-invoices")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "invoices" },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["invoices"] });
          void queryClient.invalidateQueries({ queryKey: ["workspace"] });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);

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
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Gagal membuat invoice."),
  });

  // Aggregate real transaction chart data
  const chartData = useMemo(() => {
    const rows = invoices.data ?? [];
    const paidRows = rows.filter((r) => r.status === "PAID" && r.paidAt);

    const now = new Date();
    const daysCount = timeframe === "7D" ? 7 : timeframe === "30D" ? 30 : now.getDate();

    const points: Array<{ date: string; fullDate: string; volume: number; count: number }> = [];

    for (let i = daysCount - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const dateNum = String(d.getDate()).padStart(2, "0");
      const keyDate = `${year}-${month}-${dateNum}`;

      const dayTransactions = paidRows.filter((r) => r.paidAt?.startsWith(keyDate));
      const dayVolume = dayTransactions.reduce((acc, curr) => acc + curr.amountFinal, 0);

      const label = d.toLocaleDateString("id-ID", {
        day: "numeric",
        month: daysCount > 10 ? "numeric" : "short",
      });

      points.push({
        date: label,
        fullDate: d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }),
        volume: dayVolume,
        count: dayTransactions.length,
      });
    }

    return points;
  }, [invoices.data, timeframe]);

  if (workspace.isPending) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-72" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-80 w-full rounded-xl" />
      </div>
    );
  }

  if (workspace.isError || !workspace.data) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Gagal memuat Ringkasan</AlertTitle>
        <AlertDescription className="space-y-3">
          <p>{workspace.error instanceof Error ? workspace.error.message : "Terjadi kesalahan sistem."}</p>
          <Button size="sm" variant="outline" onClick={() => void workspace.refetch()}>
            Coba lagi
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const { merchant, apiKey, stats } = workspace.data;
  const recent = (invoices.data ?? []).slice(0, 7);
  const totalInvoicesCount = (invoices.data ?? []).length;
  const lastActiveAgo = apiKey?.lastUsedAt
    ? Math.round((Date.now() - new Date(apiKey.lastUsedAt).getTime()) / 60_000)
    : null;

  return (
    <div className="space-y-8">
      {/* Header & Quick Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Ringkasan Toko
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Pemantauan transaksi QRIS dinamis dan status koneksi gateway secara real-time.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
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
                  Tagihan akan dibuat dengan nominal terkunci dan siap dibayar pembeli.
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

      {/* Warning jika QRIS statis belum terpasang */}
      {!merchant.hasQris && (
        <Alert className="rounded-xl border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200">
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

      {/* 4 Financial Metrics Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Total Volume Berhasil"
          value={formatIDR(stats?.totalPaidAmount ?? 0)}
          hint={`Hari ini: ${formatIDR(stats?.amountToday ?? 0)}`}
          icon={Wallet}
        />
        <MetricCard
          label="Pembayaran Berhasil"
          value={String(stats?.paidToday ?? 0)}
          hint={`Dari total ${totalInvoicesCount} invoice`}
          icon={CheckCircle2}
          iconColor="text-emerald-600 dark:text-emerald-400"
        />
        <MetricCard
          label="Menunggu Pembayaran"
          value={String(stats?.pendingCount ?? 0)}
          hint="Tagihan aktif saat ini"
          icon={Clock}
          iconColor="text-amber-600 dark:text-amber-400"
        />
        <MetricCard
          label="Tingkat Keberhasilan"
          value={`${stats?.successRate ?? 0}%`}
          hint="Rasio lunas dari total invoice"
          icon={ArrowUpRight}
        />
      </div>

      {/* Analytics Chart & Gateway Health Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Real Transaction Volume Chart (2 Cols) */}
        <Card className="lg:col-span-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800/80">
            <div>
              <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white">
                Tren Volume Transaksi
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Data mutasi pembayaran lunas berdasarkan nominal riil.
              </CardDescription>
            </div>
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg self-start sm:self-auto">
              {(["7D", "30D", "MONTH"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTimeframe(t)}
                  className={cn(
                    "px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors",
                    timeframe === t
                      ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900",
                  )}
                >
                  {t === "7D" ? "7 Hari" : t === "30D" ? "30 Hari" : "Bulan Ini"}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="pt-4 px-2 sm:px-6">
            <div className="h-64 w-full">
              {chartData.every((d) => d.volume === 0) ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-400">
                  <Activity className="size-8 stroke-[1.5] mb-2 text-slate-300 dark:text-slate-600" />
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Belum ada transaksi pada periode ini</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Grafik otomatis terisi saat pembayaran QRIS pertama berhasil diverifikasi.
                  </p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorVolume" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.2} />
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
                            <p className="mt-1 font-bold text-slate-900 dark:text-white text-sm">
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
                      fill="url(#colorVolume)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Gateway & Forwarder Status Widget (1 Col) */}
        <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs flex flex-col justify-between">
          <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/80">
            <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white">
              Status Koneksi Gateway
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Kesiapan penerimaan dan verifikasi otomatis.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-3.5 text-xs">
            {/* Status Forwarder APK */}
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Smartphone className="size-4 text-slate-600 dark:text-slate-400" />
                <div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">Forwarder Notifikasi</p>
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

            {/* Status QRIS Payload */}
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <QrCode className="size-4 text-slate-600 dark:text-slate-400" />
                <div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">QRIS Dinamis Engine</p>
                  <p className="text-[11px] text-slate-500">
                    {merchant.hasQris ? merchant.qrisMerchantName || "Toko Siap" : "Belum diatur"}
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

            {/* Status Webhook Notification */}
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Webhook className="size-4 text-slate-600 dark:text-slate-400" />
                <div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">Webhook HTTP Callback</p>
                  <p className="text-[11px] text-slate-500 truncate max-w-[130px]">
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

          <div className="p-4 pt-0">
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

      {/* Recent Transactions Table */}
      <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
        <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 dark:border-slate-800/80 p-5">
          <div>
            <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white">
              Aktivitas Transaksi Terbaru
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Riwayat tagihan invoice dan status penyelesaian pembayaran.
            </CardDescription>
          </div>
          <Button asChild variant="ghost" size="sm" className="text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900">
            <Link to="/dashboard/transactions" className="flex items-center gap-1">
              <span>Buka Semua Transaksi</span>
              <ArrowRight className="size-3" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {recent.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada transaksi dibuat pada akun ini.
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

function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
  iconColor = "text-slate-600 dark:text-slate-400",
}: {
  label: string;
  value: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor?: string;
}) {
  return (
    <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs">
      <div className="flex items-start justify-between">
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
          <p className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white font-mono">
            {value}
          </p>
          {hint && <p className="text-[11px] text-slate-500">{hint}</p>}
        </div>
        <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
          <Icon className={cn("size-4.5", iconColor)} />
        </div>
      </div>
    </Card>
  );
}
