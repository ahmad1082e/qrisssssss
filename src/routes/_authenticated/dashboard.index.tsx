import { useState } from "react";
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

  const workspace = useQuery({ queryKey: ["workspace"], queryFn: () => fetchWorkspace({}) });
  const invoices = useQuery({
    queryKey: ["invoices", "ALL"],
    queryFn: () => fetchInvoices({ data: { status: "ALL" } }),
  });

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
          <h1 className="font-display text-2xl font-bold">
            Halo, {workspace.data?.merchant.storeName}
          </h1>
          <p className="text-sm text-muted-foreground">
            Ringkasan pembayaran QRIS dinamis kamu.
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button disabled={!workspace.data?.merchant.hasQris}>
              <Plus className="size-4" /> Buat invoice
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="font-display">Invoice baru</DialogTitle>
              <DialogDescription>
                Nominal akan ditambah biaya admin acak agar bisa dicocokkan otomatis.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="amount">Nominal (Rp)</Label>
                <Input
                  id="amount"
                  inputMode="numeric"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value.replace(/[^\d]/g, ""))}
                  placeholder="150000"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="desc">Keterangan</Label>
                <Input
                  id="desc"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Order #1024"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cust">Nama pembeli</Label>
                <Input
                  id="cust"
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  placeholder="Opsional"
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                disabled={mutation.isPending || Number(amount) < 100}
                onClick={() =>
                  mutation.mutate({ amount: Number(amount), description, customerName })
                }
              >
                {mutation.isPending ? "Membuat…" : "Buat invoice"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {!workspace.data?.merchant.hasQris && (
        <Alert>
          <AlertTriangle className="size-4" />
          <AlertTitle>QRIS statis belum diatur</AlertTitle>
          <AlertDescription>
            Tempel payload QRIS statis kamu dulu supaya sistem bisa membuat QR dinamis.{" "}
            <Link to="/dashboard/qris" className="font-medium underline">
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

      <Card className="border-border/70">
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle className="font-display text-lg">Invoice terbaru</CardTitle>
          <Button asChild variant="ghost" size="sm">
            <Link to="/dashboard/transactions">Lihat semua</Link>
          </Button>
        </CardHeader>
        <CardContent className="space-y-2">
          {recent.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">Belum ada invoice.</p>
          )}
          {recent.map((invoice) => (
            <div
              key={invoice.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-border/70 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">
                  {invoice.description || invoice.invoiceRef}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(invoice.createdAt)} · {statusLabel(invoice.status)}
                </p>
              </div>
              <span className="font-display font-semibold">{formatIDR(invoice.amountFinal)}</span>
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
    <Card className="border-border/70">
      <CardContent className="space-y-2 p-5">
        <span className="grid size-9 place-items-center rounded-lg bg-primary/15 text-primary">
          <Icon className="size-4" />
        </span>
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="font-display text-2xl font-bold">{value}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}
