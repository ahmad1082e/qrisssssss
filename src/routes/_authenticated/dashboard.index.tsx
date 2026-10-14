import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ArrowUpRight, CheckCircle2, Clock, Plus, Wallet } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { formatDateTime, formatIDR, statusLabel } from "@/lib/format";
import {
  createInvoiceFromDashboard,
  getWorkspace,
  listInvoices,
} from "@/lib/dashboard.functions";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/dashboard/")({
  component: DashboardOverview,
});

function DashboardOverview() {
  const queryClient = useQueryClient();
  const fetchWorkspace = useServerFn(getWorkspace);
  const fetchInvoices = useServerFn(listInvoices);
  const createInvoice = useServerFn(createInvoiceFromDashboard);

  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [customerName, setCustomerName] = useState("");

  const workspace = useQuery({
    queryKey: ["workspace"],
    queryFn: () => fetchWorkspace({}),
    refetchInterval: 3000,
  });
  const invoices = useQuery({
    queryKey: ["invoices", "ALL"],
    queryFn: () => fetchInvoices({ data: { status: "ALL" } }),
    refetchInterval: 3000,
  });

  // Realtime subscription via Supabase untuk deteksi instan pembayaran lunas
  useEffect(() => {
    const channel = supabase
      .channel("dashboard-realtime-invoices")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "invoices",
        },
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
      toast.success(`Invoice ${result.invoiceRef} dibuat — ${formatIDR(result.amountFinal)}`);
      setOpen(false);
      setAmount("");
      setDescription("");
      setCustomerName("");
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Gagal membuat invoice."),
  });

  if (workspace.isPending) {
    return <Skeleton className="h-64 w-full rounded-2xl" />;
  }

  if (workspace.isError || !workspace.data) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Gagal memuat Ringkasan</AlertTitle>
        <AlertDescription className="space-y-3">
          <p>{workspace.error instanceof Error ? workspace.error.message : "Terjadi kesalahan saat memuat data."}</p>
          <Button size="sm" variant="outline" onClick={() => void workspace.refetch()}>
            Coba lagi
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const stats = workspace.data?.stats;
  const recent = (invoices.data ?? []).slice(0, 8);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
            Halo, {workspace.data?.merchant.storeName}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Ringkasan pembayaran QRIS dinamis dan transaksi kamu.
          </p>
          <div className="flex items-center gap-2 mt-2.5">
            <span className="relative flex h-2.5 w-2.5">
              {workspace.data?.apiKey?.lastUsedAt && Date.now() - new Date(workspace.data.apiKey.lastUsedAt).getTime() < 10 * 60 * 1000 ? (
                <>
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                </>
              ) : (
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-muted-foreground/40" />
              )}
            </span>
            <span className="text-xs font-medium text-foreground">
              {workspace.data?.apiKey?.lastUsedAt && Date.now() - new Date(workspace.data.apiKey.lastUsedAt).getTime() < 10 * 60 * 1000
                ? `Forwarder HP: Terhubung & Siaga (${Math.max(1, Math.round((Date.now() - new Date(workspace.data.apiKey.lastUsedAt).getTime()) / 60000))} mnt lalu)`
                : "Forwarder HP: Menunggu Koneksi APK"}
            </span>
            <Link to="/dashboard/integrations" className="text-[11px] text-emerald-600 hover:underline dark:text-emerald-400 font-medium ml-1">
              (Detail Perangkat →)
            </Link>
          </div>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button disabled={!workspace.data?.merchant.hasQris} className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-xs">
              <Plus className="size-4" /> Buat invoice
            </Button>
          </DialogTrigger>
          <DialogContent className="rounded-2xl border border-border bg-card shadow-lg max-w-md">
            <DialogHeader>
              <DialogTitle className="text-lg font-bold text-foreground">Invoice baru</DialogTitle>
              <DialogDescription className="text-xs sm:text-sm text-muted-foreground">
                Nominal akan ditambahkan kode unik acak agar transaksi dapat dicocokkan otomatis.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="amount" className="text-xs font-medium text-foreground">Nominal (Rp)</Label>
                <Input
                  id="amount"
                  inputMode="numeric"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value.replace(/[^\d]/g, ""))}
                  placeholder="150000"
                  className="h-10 rounded-xl font-mono text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="desc" className="text-xs font-medium text-foreground">Keterangan</Label>
                <Input
                  id="desc"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Contoh: Order #1024"
                  className="h-10 rounded-xl text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cust" className="text-xs font-medium text-foreground">Nama pembeli</Label>
                <Input
                  id="cust"
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  placeholder="Opsional"
                  className="h-10 rounded-xl text-sm"
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                disabled={mutation.isPending || Number(amount) < 100}
                onClick={() =>
                  mutation.mutate({ amount: Number(amount), description, customerName })
                }
                className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm transition-colors shadow-xs"
              >
                {mutation.isPending ? "Membuat…" : "Buat invoice"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {!workspace.data?.merchant.hasQris && (
        <Alert className="rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200">
          <AlertTriangle className="size-4" />
          <AlertTitle className="font-semibold text-sm">QRIS statis belum diatur</AlertTitle>
          <AlertDescription className="text-xs font-normal mt-1">
            Tempel payload QRIS statis kamu agar sistem bisa membuat kode QR dinamis.{" "}
            <Link to="/dashboard/qris" className="font-semibold underline text-amber-900 dark:text-amber-100">
              Atur sekarang
            </Link>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={CheckCircle2}
          label="Lunas hari ini"
          value={String(stats?.paidToday ?? 0)}
          hint={formatIDR(stats?.amountToday ?? 0)}
        />
        <StatCard icon={Clock} label="Menunggu bayar" value={String(stats?.pendingCount ?? 0)} />
        <StatCard icon={ArrowUpRight} label="Tingkat sukses" value={`${stats?.successRate ?? 0}%`} />
        <StatCard
          icon={Wallet}
          label="Total diterima"
          value={formatIDR(stats?.totalPaidAmount ?? 0)}
        />
      </div>

      <Card className="rounded-2xl border border-border bg-card shadow-xs">
        <CardHeader className="flex-row items-center justify-between border-b border-border/60 p-5">
          <CardTitle className="text-base font-semibold text-foreground">Invoice terbaru</CardTitle>
          <Button asChild variant="ghost" size="sm" className="text-xs font-medium text-muted-foreground hover:text-foreground">
            <Link to="/dashboard/transactions">Lihat semua →</Link>
          </Button>
        </CardHeader>
        <CardContent className="space-y-2 p-5">
          {recent.length === 0 && (
            <p className="py-6 text-center text-xs sm:text-sm text-muted-foreground">Belum ada invoice dibuat.</p>
          )}
          {recent.map((invoice) => (
            <div
              key={invoice.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/50 hover:bg-muted/40 transition-colors px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate font-semibold text-foreground text-sm">
                  {invoice.description || invoice.invoiceRef}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {formatDateTime(invoice.createdAt)} · {statusLabel(invoice.status)}
                </p>
              </div>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400 text-sm">{formatIDR(invoice.amountFinal)}</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <Card className="rounded-2xl border border-border bg-card p-5 shadow-xs hover:border-emerald-500/30 transition-all duration-200">
      <CardContent className="space-y-2 p-0">
        <span className="grid size-10 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
          <Icon className="size-5" />
        </span>
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="text-2xl font-bold tracking-tight text-foreground">{value}</p>
        {hint && <p className="text-xs font-mono font-medium text-emerald-600 dark:text-emerald-400">{hint}</p>}
      </CardContent>
    </Card>
  );
}
