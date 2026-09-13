import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, ExternalLink, Trash2 } from "lucide-react";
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
import {
  clearTestNotifications,
  listInvoices,
  listNotificationEvents,
  markInvoicePaidManually,
} from "@/lib/dashboard.functions";

export const Route = createFileRoute("/_authenticated/dashboard/transactions")({
  component: TransactionsPage,
});

const FILTERS = ["ALL", "PENDING", "PAID", "EXPIRED", "FAILED"] as const;

function statusClass(status: string) {
  if (status === "PAID") return "bg-emerald-400 text-slate-950 font-black border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000]";
  if (status === "PENDING") return "bg-amber-300 text-slate-950 font-black border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000]";
  return "bg-slate-200 text-slate-950 dark:bg-slate-800 dark:text-slate-200 font-bold border-2 border-slate-950 dark:border-slate-700 shadow-[2px_2px_0px_0px_#000]";
}

function TransactionsPage() {
  const queryClient = useQueryClient();
  const fetchInvoices = useServerFn(listInvoices);
  const fetchEvents = useServerFn(listNotificationEvents);
  const markPaid = useServerFn(markInvoicePaidManually);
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

  const clearTestMutation = useMutation({
    mutationFn: () => clearTestFn({}),
    onSuccess: () => {
      toast.success("Notifikasi tes berhasil dihapus");
      void queryClient.invalidateQueries({ queryKey: ["notification-events"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Gagal menghapus."),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-black text-slate-950 dark:text-white tracking-tight">Transaksi</h1>
        <p className="text-sm font-bold text-slate-600 dark:text-slate-400">
          Semua invoice beserta status pencocokan pembayaran.
        </p>
      </div>

      <Tabs value={filter} onValueChange={(value) => setFilter(value as typeof filter)}>
        <TabsList className="border-3 border-slate-950 bg-card p-1 shadow-[4px_4px_0px_0px_#000]">
          {FILTERS.map((item) => (
            <TabsTrigger key={item} value={item} className="font-black text-xs uppercase data-[state=active]:bg-emerald-400 data-[state=active]:text-slate-950 data-[state=active]:border-2 data-[state=active]:border-slate-950 shadow-none">
              {item === "ALL" ? "Semua" : statusLabel(item)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <Card className="neo-card border-3 border-slate-950 dark:border-emerald-500 shadow-[6px_6px_0px_0px_#000000] dark:shadow-[6px_6px_0px_0px_#10b981] bg-card overflow-hidden">
        <CardContent className="p-0">
          {invoices.isPending ? (
            <Skeleton className="m-4 h-48 rounded-xl" />
          ) : (invoices.data ?? []).length === 0 ? (
            <p className="py-10 text-center text-sm font-bold text-slate-500">Belum ada data.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="border-b-3 border-slate-950 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
                  <TableRow className="border-b-2 border-slate-950 dark:border-slate-800">
                    <TableHead className="font-black uppercase text-xs text-slate-950 dark:text-white">Invoice</TableHead>
                    <TableHead className="font-black uppercase text-xs text-slate-950 dark:text-white">Nominal</TableHead>
                    <TableHead className="font-black uppercase text-xs text-slate-950 dark:text-white">Status</TableHead>
                    <TableHead className="font-black uppercase text-xs text-slate-950 dark:text-white">Dibuat</TableHead>
                    <TableHead className="text-right font-black uppercase text-xs text-slate-950 dark:text-white">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(invoices.data ?? []).map((invoice) => (
                    <TableRow key={invoice.id} className="border-b-2 border-slate-950/20 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900/50">
                      <TableCell>
                        <p className="font-mono font-bold text-xs text-slate-950 dark:text-slate-100">{invoice.invoiceRef}</p>
                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                          {invoice.description || invoice.customerName || "-"}
                        </p>
                      </TableCell>
                      <TableCell className="font-display font-black text-emerald-500 dark:text-emerald-400 text-sm">
                        {formatIDR(invoice.amountFinal)}
                      </TableCell>
                      <TableCell>
                        <Badge className={statusClass(invoice.status)}>
                          {statusLabel(invoice.status)}
                        </Badge>
                        {invoice.paidVia && (
                          <p className="mt-1 text-xs font-bold text-slate-600 dark:text-slate-400">{invoice.paidVia}</p>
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
                          <Button size="icon" variant="outline" className="neo-btn size-8" asChild title="Buka halaman bayar">
                            <a
                              href={`/pay/${invoice.invoiceRef}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <ExternalLink className="size-3.5 stroke-[2.5]" />
                            </a>
                          </Button>
                          {invoice.status === "PENDING" && (
                            <Button
                              size="sm"
                              className="neo-btn-emerald h-8 text-xs px-2.5"
                              disabled={mutation.isPending}
                              onClick={() => mutation.mutate(invoice.id)}
                            >
                              <Check className="size-3.5 stroke-[3]" /> Lunas
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="neo-card border-3 border-slate-950 dark:border-emerald-500 shadow-[6px_6px_0px_0px_#000000] dark:shadow-[6px_6px_0px_0px_#10b981] bg-card">
        <CardHeader className="flex flex-row items-center justify-between border-b-3 border-slate-950 dark:border-slate-800 pb-4">
          <CardTitle className="font-display text-xl font-black text-slate-950 dark:text-white">Notifikasi masuk</CardTitle>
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
          {((events.data ?? []).filter((event) => {
            const src = (event.source ?? "").toUpperCase();
            const text = (event.rawText ?? "").toUpperCase();
            return src !== "TEST" && !src.includes("TEST") && !text.startsWith("TES ") && !text.includes("TES FACTQRIS");
          })).length === 0 && (
            <p className="py-4 text-center text-sm font-bold text-slate-500 dark:text-slate-400">
              Belum ada notifikasi mutasi yang diterima.
            </p>
          )}
          {(events.data ?? [])
            .filter((event) => {
              const src = (event.source ?? "").toUpperCase();
              const text = (event.rawText ?? "").toUpperCase();
              return src !== "TEST" && !src.includes("TEST") && !text.startsWith("TES ") && !text.includes("TES FACTQRIS");
            })
            .map((event) => (
              <div key={event.id} className="rounded-xl border-3 border-slate-950 dark:border-slate-800 bg-background p-4 shadow-[3px_3px_0px_0px_#000]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-slate-950 dark:text-white text-sm">{event.source ?? "Tidak diketahui"}</span>
                  <Badge className="bg-cyan-300 text-slate-950 font-black border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000]">{event.matchResult}</Badge>
                </div>
                <p className="mt-2 line-clamp-2 text-xs font-mono font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-900 p-2 rounded-lg border border-slate-300 dark:border-slate-800">{event.rawText}</p>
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
