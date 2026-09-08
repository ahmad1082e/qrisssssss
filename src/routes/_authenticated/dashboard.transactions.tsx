import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, ExternalLink } from "lucide-react";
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
  listInvoices,
  listNotificationEvents,
  markInvoicePaidManually,
} from "@/lib/dashboard.functions";

export const Route = createFileRoute("/_authenticated/dashboard/transactions")({
  component: TransactionsPage,
});

const FILTERS = ["ALL", "PENDING", "PAID", "EXPIRED", "FAILED"] as const;

function statusClass(status: string) {
  if (status === "PAID") return "bg-success text-success-foreground";
  if (status === "PENDING") return "bg-warning text-warning-foreground";
  return "bg-secondary text-secondary-foreground";
}

function TransactionsPage() {
  const queryClient = useQueryClient();
  const fetchInvoices = useServerFn(listInvoices);
  const fetchEvents = useServerFn(listNotificationEvents);
  const markPaid = useServerFn(markInvoicePaidManually);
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Transaksi</h1>
        <p className="text-sm text-muted-foreground">
          Semua invoice beserta status pencocokan pembayaran.
        </p>
      </div>

      <Tabs value={filter} onValueChange={(value) => setFilter(value as typeof filter)}>
        <TabsList>
          {FILTERS.map((item) => (
            <TabsTrigger key={item} value={item}>
              {item === "ALL" ? "Semua" : statusLabel(item)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <Card className="border-border/70">
        <CardContent className="p-0">
          {invoices.isPending ? (
            <Skeleton className="m-4 h-48" />
          ) : (invoices.data ?? []).length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Belum ada data.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice</TableHead>
                    <TableHead>Nominal</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Dibuat</TableHead>
                    <TableHead className="text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(invoices.data ?? []).map((invoice) => (
                    <TableRow key={invoice.id}>
                      <TableCell>
                        <p className="font-mono text-xs">{invoice.invoiceRef}</p>
                        <p className="text-xs text-muted-foreground">
                          {invoice.description || invoice.customerName || "-"}
                        </p>
                      </TableCell>
                      <TableCell className="font-medium">
                        {formatIDR(invoice.amountFinal)}
                      </TableCell>
                      <TableCell>
                        <Badge className={statusClass(invoice.status)}>
                          {statusLabel(invoice.status)}
                        </Badge>
                        {invoice.paidVia && (
                          <p className="mt-1 text-xs text-muted-foreground">{invoice.paidVia}</p>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDateTime(invoice.createdAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Salin link pembayaran"
                            onClick={() => {
                              void navigator.clipboard.writeText(
                                `${window.location.origin}/pay/${invoice.invoiceRef}`,
                              );
                              toast.success("Link pembayaran disalin");
                            }}
                          >
                            <Copy className="size-4" />
                          </Button>
                          <Button size="icon" variant="ghost" asChild title="Buka halaman bayar">
                            <a
                              href={`/pay/${invoice.invoiceRef}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <ExternalLink className="size-4" />
                            </a>
                          </Button>
                          {invoice.status === "PENDING" && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={mutation.isPending}
                              onClick={() => mutation.mutate(invoice.id)}
                            >
                              <Check className="size-4" /> Lunas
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

      <Card className="border-border/70">
        <CardHeader>
          <CardTitle className="font-display text-lg">Notifikasi masuk</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {(events.data ?? []).length === 0 && (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Belum ada notifikasi mutasi yang diterima.
            </p>
          )}
          {(events.data ?? []).map((event) => (
            <div key={event.id} className="rounded-xl border border-border/70 p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{event.source ?? "Tidak diketahui"}</span>
                <Badge variant="secondary">{event.matchResult}</Badge>
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{event.rawText}</p>
              <p className="mt-1 text-xs text-muted-foreground">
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
