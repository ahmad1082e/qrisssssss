import { useEffect, useState } from "react";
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
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/dashboard/transactions")({
  component: TransactionsPage,
});

const FILTERS = ["ALL", "PENDING", "PAID", "CANCELLED", "EXPIRED", "FAILED"] as const;

function getStatusBadge(status: string) {
  if (status === "PAID") {
    return {
      label: "Pembayaran berhasil",
      className:
        "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 font-medium",
      icon: CheckCircle2,
      iconClass:
        "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20",
    };
  }
  if (status === "PENDING") {
    return {
      label: "Menunggu pembayaran",
      className:
        "bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20 font-medium",
      icon: Clock,
      iconClass:
        "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20",
    };
  }
  if (status === "CANCELLED") {
    return {
      label: "Dibatalkan",
      className:
        "bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20 font-medium",
      icon: Ban,
      iconClass:
        "bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20",
    };
  }
  return {
    label: status === "EXPIRED" ? "Kedaluwarsa" : "Pembayaran gagal",
    className:
      "bg-muted text-muted-foreground border border-border font-medium",
    icon: XCircle,
    iconClass:
      "bg-muted text-muted-foreground border border-border",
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
    refetchInterval: 2500,
  });

  const events = useQuery({
    queryKey: ["notification-events"],
    queryFn: () => fetchEvents({}),
    refetchInterval: 3000,
  });

  // Realtime subscription via Supabase untuk update instan tanpa menunggu polling
  useEffect(() => {
    const channel = supabase
      .channel("transactions-live-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "invoices" },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["invoices"] });
          void queryClient.invalidateQueries({ queryKey: ["workspace"] });
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notification_events" },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["notification-events"] });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);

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
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
          Riwayat Transaksi
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1">
          Semua tagihan invoice dan status pencocokan mutasi QRIS.
        </p>
      </div>

      {/* Filter Tabs with horizontal smooth touch scroll on mobile */}
      <div className="overflow-x-auto scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
        <Tabs value={filter} onValueChange={(value) => setFilter(value as typeof filter)}>
          <TabsList className="inline-flex h-10 border border-border bg-muted/50 p-1 rounded-xl gap-1">
            {FILTERS.map((item) => (
              <TabsTrigger
                key={item}
                value={item}
                className="text-xs font-medium whitespace-nowrap px-3.5 py-1.5 rounded-lg data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all"
              >
                {item === "ALL" ? "Semua" : statusLabel(item)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {/* Main Transactions Container */}
      <Card className="rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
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
              <div className="divide-y divide-border/60 md:hidden">
                {invoiceList.map((invoice) => {
                  const badge = getStatusBadge(invoice.status);
                  const StatusIcon = badge.icon;

                  return (
                    <div
                      key={invoice.id}
                      className="p-3.5 space-y-2.5 transition-colors hover:bg-muted/30"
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
                            <StatusIcon className="size-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-semibold text-xs text-foreground truncate">
                                {invoice.invoiceRef}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard.writeText(invoice.invoiceRef);
                                  toast.success("No. invoice disalin");
                                }}
                                className="p-0.5 text-muted-foreground hover:text-foreground transition"
                                title="Salin nomor invoice"
                              >
                                <Copy className="size-3" />
                              </button>
                            </div>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                              {formatDateTime(invoice.createdAt)}
                            </p>
                          </div>
                        </div>

                        {/* Amount */}
                        <div className="text-right shrink-0">
                          <span className="font-bold text-sm text-emerald-600 dark:text-emerald-400 block">
                            {formatIDR(invoice.amountFinal)}
                          </span>
                          <span className="text-[10px] text-muted-foreground font-mono">
                            {invoice.amountFinal - invoice.amountBase > 0
                              ? `Kode: +${invoice.amountFinal - invoice.amountBase}`
                              : "Pas"}
                          </span>
                        </div>
                      </div>

                      {/* Row 2: Status Badge + Description / Channel */}
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40">
                        <div className="min-w-0 text-xs">
                          {invoice.paidVia ? (
                            <span className="inline-flex items-center gap-1 font-medium text-foreground">
                              <span className="size-1.5 rounded-full bg-emerald-500" />
                              {invoice.paidVia}
                            </span>
                          ) : invoice.description || invoice.customerName ? (
                            <span className="text-muted-foreground truncate block max-w-[170px]">
                              {invoice.description || invoice.customerName}
                            </span>
                          ) : (
                            <span className="text-muted-foreground text-[11px] italic">QRIS Dinamis</span>
                          )}
                        </div>

                        <Badge variant="outline" className={badge.className}>{statusLabel(invoice.status)}</Badge>
                      </div>

                      {/* Row 3: Quick Action Buttons */}
                      <div className="flex items-center justify-between pt-1 gap-2">
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="rounded-lg h-7 text-[11px] px-2.5 font-medium"
                            onClick={() => {
                              void navigator.clipboard.writeText(
                                `${window.location.origin}/pay/${invoice.invoiceRef}`,
                              );
                              toast.success("Link pembayaran disalin");
                            }}
                          >
                            <Copy className="size-3 mr-1" /> Link
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="rounded-lg h-7 text-[11px] px-2.5 font-medium"
                            asChild
                          >
                            <a
                              href={`/pay/${invoice.invoiceRef}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <ExternalLink className="size-3 mr-1" /> Bayar
                            </a>
                          </Button>
                        </div>

                        {invoice.status === "PENDING" && (
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              className="rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 border-rose-500/30 h-7 text-[11px] px-2 font-medium"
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
                              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white h-7 text-[11px] px-2.5 font-medium transition-colors shadow-xs"
                              disabled={mutation.isPending || cancelMutation.isPending}
                              onClick={() => mutation.mutate(invoice.id)}
                            >
                              <Check className="size-3 mr-1" /> Lunas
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
                  <TableHeader className="border-b border-border/80 bg-muted/40">
                    <TableRow className="border-b border-border/80">
                      <TableHead className="font-semibold text-xs text-muted-foreground">
                        Invoice
                      </TableHead>
                      <TableHead className="font-semibold text-xs text-muted-foreground">
                        Nominal
                      </TableHead>
                      <TableHead className="font-semibold text-xs text-muted-foreground">
                        Status
                      </TableHead>
                      <TableHead className="font-semibold text-xs text-muted-foreground">
                        Dibuat
                      </TableHead>
                      <TableHead className="text-right font-semibold text-xs text-muted-foreground">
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
                          className="border-b border-border/50 hover:bg-muted/30 transition-colors"
                        >
                          <TableCell>
                            <p className="font-mono font-semibold text-xs text-foreground">
                              {invoice.invoiceRef}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {invoice.description || invoice.customerName || "-"}
                            </p>
                          </TableCell>
                          <TableCell className="font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                            {formatIDR(invoice.amountFinal)}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={badge.className}>
                              {statusLabel(invoice.status)}
                            </Badge>
                            {invoice.paidVia && (
                              <p className="mt-1 text-xs text-muted-foreground font-medium">
                                {invoice.paidVia}
                              </p>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatDateTime(invoice.createdAt)}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1.5">
                              <Button
                                size="icon"
                                variant="outline"
                                className="rounded-lg size-8"
                                title="Salin link pembayaran"
                                onClick={() => {
                                  void navigator.clipboard.writeText(
                                    `${window.location.origin}/pay/${invoice.invoiceRef}`,
                                  );
                                  toast.success("Link pembayaran disalin");
                                }}
                              >
                                <Copy className="size-3.5" />
                              </Button>
                              <Button
                                size="icon"
                                variant="outline"
                                className="rounded-lg size-8"
                                asChild
                                title="Buka halaman bayar"
                              >
                                <a
                                  href={`/pay/${invoice.invoiceRef}`}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  <ExternalLink className="size-3.5" />
                                </a>
                              </Button>
                              {invoice.status === "PENDING" && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 border-rose-500/30 h-8 text-xs px-2.5 font-medium"
                                    title="Batalkan invoice"
                                    disabled={cancelMutation.isPending || mutation.isPending}
                                    onClick={() => {
                                      if (window.confirm(`Batalkan invoice ${invoice.invoiceRef}?`)) {
                                        cancelMutation.mutate(invoice.id);
                                      }
                                    }}
                                  >
                                    <Ban className="size-3.5 mr-1" /> Batal
                                  </Button>
                                  <Button
                                    size="sm"
                                    className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white h-8 text-xs px-2.5 font-medium transition-colors shadow-xs"
                                    disabled={mutation.isPending || cancelMutation.isPending}
                                    onClick={() => mutation.mutate(invoice.id)}
                                  >
                                    <Check className="size-3.5 mr-1" /> Lunas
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
      <Card className="rounded-2xl border border-border bg-card shadow-xs">
        <CardHeader className="flex flex-row items-center justify-between border-b border-border/60 pb-5 p-5 sm:p-6">
          <CardTitle className="text-base sm:text-lg font-bold text-foreground">
            Notifikasi Masuk
          </CardTitle>
          <Button
            size="sm"
            variant="outline"
            className="rounded-xl border border-border text-xs font-medium h-9 hover:bg-muted"
            onClick={() => clearTestMutation.mutate()}
            disabled={clearTestMutation.isPending}
          >
            <Trash2 className="size-3.5 mr-1" />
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
            <p className="py-6 text-center text-xs sm:text-sm text-muted-foreground">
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
                className="rounded-xl border border-border bg-background/50 p-4 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground text-sm">
                    {event.source ?? "Tidak diketahui"}
                  </span>
                  <Badge variant="outline" className="rounded-full font-mono text-[11px]">
                    {event.matchResult}
                  </Badge>
                </div>
                <p className="mt-2 text-xs font-mono text-muted-foreground bg-muted/40 p-2.5 rounded-lg border border-border break-words">
                  {event.rawText}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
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
