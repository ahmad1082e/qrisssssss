import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  QrCode,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDateTime, formatIDR, statusLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  cancelInvoiceManually,
  clearTestNotifications,
  listInvoices,
  listNotificationEvents,
  markInvoicePaidManually,
} from "@/lib/dashboard.functions";

export const Route = createFileRoute("/_authenticated/dashboard/transactions")({
  component: TransactionsPage,
});

const FILTERS = ["ALL", "PENDING", "PAID", "CANCELLED", "EXPIRED", "FAILED"] as const;

function getStatusBadge(status: string) {
  if (status === "PAID") {
    return {
      label: "Pembayaran berhasil",
      className:
        "bg-emerald-400 text-slate-950 font-black border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000]",
      icon: CheckCircle2,
      iconClass:
        "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30",
    };
  }
  if (status === "PENDING") {
    return {
      label: "Menunggu pembayaran",
      className:
        "bg-amber-300 text-slate-950 font-black border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000]",
      icon: Clock,
      iconClass:
        "bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30",
    };
  }
  if (status === "CANCELLED") {
    return {
      label: "Dibatalkan",
      className:
        "bg-rose-400 text-slate-950 font-black border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000]",
      icon: Ban,
      iconClass:
        "bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30",
    };
  }
  return {
    label: status === "EXPIRED" ? "Kedaluwarsa" : "Pembayaran gagal",
    className:
      "bg-slate-200 text-slate-950 dark:bg-slate-800 dark:text-slate-200 font-bold border-2 border-slate-950 dark:border-slate-700 shadow-[2px_2px_0px_0px_#000]",
    icon: XCircle,
    iconClass:
      "bg-slate-500/15 text-slate-600 dark:text-slate-400 border border-slate-500/30",
  };
}

function TransactionsPage() {
  const queryClient = useQueryClient();
  const fetchInvoices = useServerFn(listInvoices);
  const fetchEvents = useServerFn(listNotificationEvents);
  const markPaid = useServerFn(markInvoicePaidManually);
  const cancelInvoiceFn = useServerFn(cancelInvoiceManually);
  const clearTestFn = useServerFn(clearTestNotifications);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("ALL");

  const invoices = useQuery({
    queryKey: ["invoices", filter],
    queryFn: () => fetchInvoices({ data: { status: filter } }),
    refetchInterval: 10000,
  });

  const events = useQuery({
    queryKey: ["notification-events"],
    queryFn: () => fetchEvents({}),
    refetchInterval: 15000,
  });

  const mutation = useMutation({
    mutationFn: (invoiceId: string) => markPaid({ data: { invoiceId } }),
    onSuccess: () => {
      toast.success("Invoice ditandai lunas");
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Gagal."),
  });

  const cancelMutation = useMutation({
    mutationFn: (invoiceId: string) => cancelInvoiceFn({ data: { invoiceId } }),
    onSuccess: () => {
      toast.success("Invoice berhasil dibatalkan");
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Gagal membatalkan invoice."),
  });

  const clearTestMutation = useMutation({
    mutationFn: () => clearTestFn({}),
    onSuccess: () => {
      toast.success("Notifikasi tes berhasil dihapus");
      void queryClient.invalidateQueries({ queryKey: ["notification-events"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Gagal menghapus."),
  });

  const invoiceList = invoices.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-black text-slate-950 dark:text-white tracking-tight">
          Transaksi
        </h1>
        <p className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-400 mt-1">
          Semua invoice beserta status pencocokan pembayaran.
        </p>
      </div>

      {/* Filter Tabs with horizontal smooth touch scroll on mobile */}
      <div className="overflow-x-auto scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
        <Tabs value={filter} onValueChange={(value) => setFilter(value as typeof filter)}>
          <TabsList className="inline-flex h-auto border-3 border-slate-950 bg-card p-1 shadow-[4px_4px_0px_0px_#000] gap-1">
            {FILTERS.map((item) => (
              <TabsTrigger
                key={item}
                value={item}
                className="font-black text-[11px] sm:text-xs uppercase whitespace-nowrap px-3 py-1.5 rounded-lg data-[state=active]:bg-emerald-400 data-[state=active]:text-slate-950 data-[state=active]:border-2 data-[state=active]:border-slate-950 shadow-none transition-all"
              >
                {item === "ALL" ? "Semua" : statusLabel(item)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {/* Main Transactions Container */}
      <Card className="neo-card border-3 border-slate-950 dark:border-emerald-500 shadow-[6px_6px_0px_0px_#000000] dark:shadow-[6px_6px_0px_0px_#10b981] bg-card overflow-hidden">
        <CardContent className="p-0">
          {invoices.isPending ? (
            <div className="p-4 space-y-3">
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
            </div>
          ) : invoiceList.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <QrCode className="size-10 text-muted-foreground/40 mx-auto mb-3" />
              <p className="text-sm font-bold text-muted-foreground">Belum ada data transaksi.</p>
              <p className="text-xs text-muted-foreground/80 mt-1">
                Transaksi baru akan otomatis muncul di sini begitu invoice dibuat.
              </p>
            </div>
          ) : (
            <>
              {/* ── MOBILE CARD FEED VIEW (Visible on screens < md) ── */}
              <div className="divide-y-2 divide-slate-950/10 dark:divide-slate-800 md:hidden">
                {invoiceList.map((invoice) => {
                  const badge = getStatusBadge(invoice.status);
                  const StatusIcon = badge.icon;

                  return (
                    <div
                      key={invoice.id}
                      className="p-3.5 space-y-2.5 transition-colors hover:bg-slate-50 dark:hover:bg-slate-900/40"
                    >
                      {/* Row 1: Status Icon + Ref + Amount */}
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={cn(
                              "size-9 shrink-0 rounded-xl flex items-center justify-center",
                              badge.iconClass,
                            )}
                          >
                            <StatusIcon className="size-4.5 stroke-[2.5]" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-xs text-slate-950 dark:text-white truncate">
                                {invoice.invoiceRef}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard.writeText(invoice.invoiceRef);
                                  toast.success("No. invoice disalin");
                                }}
                                className="p-0.5 text-slate-400 hover:text-slate-900 dark:hover:text-white transition"
                                title="Salin nomor invoice"
                              >
                                <Copy className="size-3" />
                              </button>
                            </div>
                            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                              {formatDateTime(invoice.createdAt)}
                            </p>
                          </div>
                        </div>

                        {/* Amount */}
                        <div className="text-right shrink-0">
                          <span className="font-display font-black text-sm text-emerald-600 dark:text-emerald-400 block">
                            {formatIDR(invoice.amountFinal)}
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono">
                            {invoice.amountFinal - invoice.amountBase > 0
                              ? `Kode: +${invoice.amountFinal - invoice.amountBase}`
                              : "Pas"}
                          </span>
                        </div>
                      </div>

                      {/* Row 2: Status Badge + Description / Channel */}
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                        <div className="min-w-0 text-xs">
                          {invoice.paidVia ? (
                            <span className="inline-flex items-center gap-1 font-bold text-slate-800 dark:text-slate-200">
                              <span className="size-1.5 rounded-full bg-emerald-500" />
                              {invoice.paidVia}
                            </span>
                          ) : invoice.description || invoice.customerName ? (
                            <span className="text-slate-600 dark:text-slate-400 truncate block max-w-[170px]">
                              {invoice.description || invoice.customerName}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px] italic">QRIS Dinamis</span>
                          )}
                        </div>

                        <Badge className={badge.className}>{statusLabel(invoice.status)}</Badge>
                      </div>

                      {/* Row 3: Quick Action Buttons */}
                      <div className="flex items-center justify-between pt-1 gap-2">
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="neo-btn h-7 text-[11px] px-2.5 font-bold"
                            onClick={() => {
                              void navigator.clipboard.writeText(
                                `${window.location.origin}/pay/${invoice.invoiceRef}`,
                              );
                              toast.success("Link pembayaran disalin");
                            }}
                          >
                            <Copy className="size-3 mr-1 stroke-[2.5]" /> Link
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="neo-btn h-7 text-[11px] px-2.5 font-bold"
                            asChild
                          >
                            <a
                              href={`/pay/${invoice.invoiceRef}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <ExternalLink className="size-3 mr-1 stroke-[2.5]" /> Bayar
                            </a>
                          </Button>
                        </div>

                        {invoice.status === "PENDING" && (
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              className="neo-btn text-rose-600 hover:text-rose-700 hover:bg-rose-50 h-7 text-[11px] px-2 font-bold"
                              disabled={cancelMutation.isPending || mutation.isPending}
                              onClick={() => {
                                if (window.confirm(`Batalkan invoice ${invoice.invoiceRef}?`)) {
                                  cancelMutation.mutate(invoice.id);
                                }
                              }}
                            >
                              <Ban className="size-3 mr-1" /> Batal
                            </Button>
                            <Button
                              size="sm"
                              className="neo-btn-emerald h-7 text-[11px] px-2.5 font-black"
                              disabled={mutation.isPending || cancelMutation.isPending}
                              onClick={() => mutation.mutate(invoice.id)}
                            >
                              <Check className="size-3 mr-1 stroke-[3]" /> Lunas
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* ── DESKTOP TABLE VIEW (Visible on screens >= md) ── */}
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHeader className="border-b-3 border-slate-950 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
                    <TableRow className="border-b-2 border-slate-950 dark:border-slate-800">
                      <TableHead className="font-black uppercase text-xs text-slate-950 dark:text-white">
                        Invoice
                      </TableHead>
                      <TableHead className="font-black uppercase text-xs text-slate-950 dark:text-white">
                        Nominal
                      </TableHead>
                      <TableHead className="font-black uppercase text-xs text-slate-950 dark:text-white">
                        Status
                      </TableHead>
                      <TableHead className="font-black uppercase text-xs text-slate-950 dark:text-white">
                        Dibuat
                      </TableHead>
                      <TableHead className="text-right font-black uppercase text-xs text-slate-950 dark:text-white">
                        Aksi
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {invoiceList.map((invoice) => {
                      const badge = getStatusBadge(invoice.status);
                      return (
                        <TableRow
                          key={invoice.id}
                          className="border-b-2 border-slate-950/20 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900/50"
                        >
                          <TableCell>
                            <p className="font-mono font-bold text-xs text-slate-950 dark:text-slate-100">
                              {invoice.invoiceRef}
                            </p>
                            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                              {invoice.description || invoice.customerName || "-"}
                            </p>
                          </TableCell>
                          <TableCell className="font-display font-black text-emerald-500 dark:text-emerald-400 text-sm">
                            {formatIDR(invoice.amountFinal)}
                          </TableCell>
                          <TableCell>
                            <Badge className={badge.className}>
                              {statusLabel(invoice.status)}
                            </Badge>
                            {invoice.paidVia && (
                              <p className="mt-1 text-xs font-bold text-slate-600 dark:text-slate-400">
                                {invoice.paidVia}
                              </p>
                            )}
                          </TableCell>
                          <TableCell className="text-xs font-bold text-slate-600 dark:text-slate-400">
                            {formatDateTime(invoice.createdAt)}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1.5">
                              <Button
                                size="icon"
                                variant="outline"
                                className="neo-btn size-8"
                                title="Salin link pembayaran"
                                onClick={() => {
                                  void navigator.clipboard.writeText(
                                    `${window.location.origin}/pay/${invoice.invoiceRef}`,
                                  );
                                  toast.success("Link pembayaran disalin");
                                }}
                              >
                                <Copy className="size-3.5 stroke-[2.5]" />
                              </Button>
                              <Button
                                size="icon"
                                variant="outline"
                                className="neo-btn size-8"
                                asChild
                                title="Buka halaman bayar"
                              >
                                <a
                                  href={`/pay/${invoice.invoiceRef}`}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  <ExternalLink className="size-3.5 stroke-[2.5]" />
                                </a>
                              </Button>
                              {invoice.status === "PENDING" && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="neo-btn text-rose-600 hover:text-rose-700 hover:bg-rose-50 h-8 text-xs px-2.5 font-bold"
                                    title="Batalkan invoice"
                                    disabled={cancelMutation.isPending || mutation.isPending}
                                    onClick={() => {
                                      if (window.confirm(`Batalkan invoice ${invoice.invoiceRef}?`)) {
                                        cancelMutation.mutate(invoice.id);
                                      }
                                    }}
                                  >
                                    <Ban className="size-3.5 mr-1 stroke-[2.5]" /> Batal
                                  </Button>
                                  <Button
                                    size="sm"
                                    className="neo-btn-emerald h-8 text-xs px-2.5"
                                    disabled={mutation.isPending || cancelMutation.isPending}
                                    onClick={() => mutation.mutate(invoice.id)}
                                  >
                                    <Check className="size-3.5 stroke-[3]" /> Lunas
                                  </Button>
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Notifications Ingest Feed */}
      <Card className="neo-card border-3 border-slate-950 dark:border-emerald-500 shadow-[6px_6px_0px_0px_#000000] dark:shadow-[6px_6px_0px_0px_#10b981] bg-card">
        <CardHeader className="flex flex-row items-center justify-between border-b-3 border-slate-950 dark:border-slate-800 pb-4">
          <CardTitle className="font-display text-lg sm:text-xl font-black text-slate-950 dark:text-white">
            Notifikasi Masuk
          </CardTitle>
          <Button
            size="sm"
            className="neo-btn bg-rose-400 text-slate-950 hover:bg-rose-500 text-xs font-black"
            onClick={() => clearTestMutation.mutate()}
            disabled={clearTestMutation.isPending}
          >
            <Trash2 className="size-3.5 stroke-[2.5] mr-1" />
            {clearTestMutation.isPending ? "Hapus…" : "Hapus Notifikasi Tes"}
          </Button>
        </CardHeader>
        <CardContent className="space-y-3 pt-5">
          {(events.data ?? []).filter((event) => {
            const src = (event.source ?? "").toUpperCase();
            const text = (event.rawText ?? "").toUpperCase();
            return (
              src !== "TEST" &&
              !src.includes("TEST") &&
              !text.startsWith("TES ") &&
              !text.includes("TES FACTQRIS")
            );
          }).length === 0 && (
            <p className="py-4 text-center text-sm font-bold text-slate-500 dark:text-slate-400">
              Belum ada notifikasi mutasi yang diterima.
            </p>
          )}
          {(events.data ?? [])
            .filter((event) => {
              const src = (event.source ?? "").toUpperCase();
              const text = (event.rawText ?? "").toUpperCase();
              return (
                src !== "TEST" &&
                !src.includes("TEST") &&
                !text.startsWith("TES ") &&
                !text.includes("TES FACTQRIS")
              );
            })
            .map((event) => (
              <div
                key={event.id}
                className="rounded-xl border-3 border-slate-950 dark:border-slate-800 bg-background p-3.5 sm:p-4 shadow-[3px_3px_0px_0px_#000]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-slate-950 dark:text-white text-sm">
                    {event.source ?? "Tidak diketahui"}
                  </span>
                  <Badge className="bg-cyan-300 text-slate-950 font-black border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000]">
                    {event.matchResult}
                  </Badge>
                </div>
                <p className="mt-2 text-xs font-mono font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-900 p-2 rounded-lg border border-slate-300 dark:border-slate-800 break-words">
                  {event.rawText}
                </p>
                <p className="mt-2 text-xs font-bold text-slate-600 dark:text-slate-400">
                  {event.parsedAmount ? formatIDR(event.parsedAmount) : "Nominal tidak terbaca"} ·{" "}
                  {formatDateTime(event.createdAt)}
                </p>
              </div>
            ))}
        </CardContent>
      </Card>
    </div>
  );
}
