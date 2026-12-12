import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  ArrowUpDown,
  Ban,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Filter,
  QrCode,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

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
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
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
import { supabase } from "@/integrations/supabase/client";
import {
  cancelInvoiceManually,
  clearTestNotifications,
  type DashboardInvoice,
  listInvoices,
  listNotificationEvents,
  markInvoicePaidManually,
} from "@/lib/dashboard.functions";
import { formatDateTime, formatIDR, statusLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/transactions")({
  head: () => ({
    meta: [
      { title: "Manajemen Transaksi — FALYZX GATEWAY" },
      { name: "description", content: "Daftar tagihan invoice, pencarian, dan rekonsiliasi mutasi pembayaran." },
    ],
  }),
  component: TransactionsPage,
});

const STATUS_FILTERS = ["ALL", "PENDING", "PAID", "CANCELLED", "EXPIRED"] as const;
type DateFilter = "ALL" | "TODAY" | "7D" | "30D";

function getStatusBadge(status: string) {
  if (status === "PAID") {
    return {
      label: "Lunas",
      className: "border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 font-medium",
      icon: CheckCircle2,
    };
  }
  if (status === "PENDING") {
    return {
      label: "Menunggu",
      className: "border-amber-500/30 text-amber-600 dark:text-amber-400 bg-amber-500/10 font-medium",
      icon: Clock,
    };
  }
  if (status === "CANCELLED") {
    return {
      label: "Dibatalkan",
      className: "border-rose-500/30 text-rose-600 dark:text-rose-400 bg-rose-500/10 font-medium",
      icon: Ban,
    };
  }
  return {
    label: "Kedaluwarsa",
    className: "border-slate-300 dark:border-slate-700 text-slate-500 bg-slate-100 dark:bg-slate-800 font-medium",
    icon: XCircle,
  };
}

function TransactionsPage() {
  const queryClient = useQueryClient();
  const fetchInvoices = useServerFn(listInvoices);
  const fetchEvents = useServerFn(listNotificationEvents);
  const markPaid = useServerFn(markInvoicePaidManually);
  const cancelInvoiceFn = useServerFn(cancelInvoiceManually);
  const clearTestFn = useServerFn(clearTestNotifications);

  const [activeTab, setActiveTab] = useState<"invoices" | "notifications">("invoices");
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>("ALL");
  const [dateFilter, setDateFilter] = useState<DateFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedInvoice, setSelectedInvoice] = useState<DashboardInvoice | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Pagination state
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const invoices = useQuery({
    queryKey: ["invoices", statusFilter],
    queryFn: () => fetchInvoices({ data: { status: statusFilter } }),
    refetchInterval: 30_000,
  });

  const events = useQuery({
    queryKey: ["notification-events"],
    queryFn: () => fetchEvents({}),
    refetchInterval: 30_000,
  });

  // Supabase Realtime
  useEffect(() => {
    const channel = supabase
      .channel("transactions-live-channel")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "invoices" },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["invoices"] });
          void queryClient.invalidateQueries({ queryKey: ["workspace"] });
          void queryClient.invalidateQueries({ queryKey: ["advanced-analytics"] });
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notification_events" },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["notification-events"] });
          void queryClient.invalidateQueries({ queryKey: ["workspace"] });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);

  const markPaidMutation = useMutation({
    mutationFn: (invoiceId: string) => markPaid({ data: { invoiceId } }),
    onSuccess: () => {
      toast.success("Invoice berhasil ditandai Lunas");
      setSelectedInvoice(null);
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Gagal memproses."),
  });

  const cancelMutation = useMutation({
    mutationFn: (invoiceId: string) => cancelInvoiceFn({ data: { invoiceId } }),
    onSuccess: () => {
      toast.success("Invoice berhasil dibatalkan");
      setSelectedInvoice(null);
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Gagal membatalkan."),
  });

  const clearTestMutation = useMutation({
    mutationFn: () => clearTestFn({}),
    onSuccess: () => {
      toast.success("Notifikasi simulasi/tes dibersihkan");
      void queryClient.invalidateQueries({ queryKey: ["notification-events"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Gagal membersihkan."),
  });

  // Filter & Search computation
  const filteredInvoices = useMemo(() => {
    const list = invoices.data ?? [];
    const query = searchQuery.trim().toLowerCase();
    const now = Date.now();

    return list.filter((inv) => {
      // Date filter
      if (dateFilter === "TODAY") {
        const d = new Date(inv.createdAt);
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        if (d.getTime() < startOfDay.getTime()) return false;
      } else if (dateFilter === "7D") {
        const d = new Date(inv.createdAt);
        if (now - d.getTime() > 7 * 86_400_000) return false;
      } else if (dateFilter === "30D") {
        const d = new Date(inv.createdAt);
        if (now - d.getTime() > 30 * 86_400_000) return false;
      }

      // Search query
      if (query) {
        const matchRef = inv.invoiceRef.toLowerCase().includes(query);
        const matchCust = (inv.customerName ?? "").toLowerCase().includes(query);
        const matchDesc = (inv.description ?? "").toLowerCase().includes(query);
        const matchExt = (inv.externalId ?? "").toLowerCase().includes(query);
        const matchAmount = String(inv.amountFinal).includes(query);
        if (!matchRef && !matchCust && !matchDesc && !matchExt && !matchAmount) {
          return false;
        }
      }

      return true;
    });
  }, [invoices.data, searchQuery, dateFilter]);

  // Pagination calculation
  const totalItems = filteredInvoices.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedInvoices = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredInvoices.slice(start, start + pageSize);
  }, [filteredInvoices, currentPage, pageSize]);

  // Reset page when filter changes
  useEffect(() => {
    setPage(1);
  }, [searchQuery, dateFilter, statusFilter]);

  // CSV Export
  function sanitizeCsvCell(value: string | number | null | undefined): string {
    const str = String(value ?? "");
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  }

  function handleExportCsv() {
    if (filteredInvoices.length === 0) {
      toast.error("Tidak ada data transaksi untuk diekspor.");
      return;
    }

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

    const rows = filteredInvoices.map((inv) => [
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

    const csvContent = [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `falyzx-transaksi-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    toast.success(`${filteredInvoices.length} baris transaksi diekspor ke CSV`);
  }

  return (
    <div className="space-y-6">
      {/* Page Title & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Manajemen Transaksi
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Daftar seluruh tagihan, filter tanggal, rekonsiliasi mutasi, dan ekspor laporan.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={filteredInvoices.length === 0}
            className="text-xs h-9 gap-1.5 border-slate-200 dark:border-slate-800"
          >
            <Download className="size-3.5" />
            <span>Ekspor CSV</span>
          </Button>
        </div>
      </div>

      {/* Main Tabs: Invoices vs Notification Logs */}
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
        <div className="flex gap-4">
          <button
            type="button"
            onClick={() => setActiveTab("invoices")}
            className={cn(
              "pb-3 text-xs sm:text-sm font-medium transition-colors border-b-2 -mb-px flex items-center gap-1.5",
              activeTab === "invoices"
                ? "border-emerald-600 text-emerald-600 dark:border-emerald-400 dark:text-emerald-400 font-semibold"
                : "border-transparent text-slate-500 hover:text-slate-900",
            )}
          >
            <Receipt className="size-4" />
            <span>Tagihan Invoice ({invoices.data?.length ?? 0})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("notifications")}
            className={cn(
              "pb-3 text-xs sm:text-sm font-medium transition-colors border-b-2 -mb-px flex items-center gap-1.5",
              activeTab === "notifications"
                ? "border-emerald-600 text-emerald-600 dark:border-emerald-400 dark:text-emerald-400 font-semibold"
                : "border-transparent text-slate-500 hover:text-slate-900",
            )}
          >
            <Clock className="size-4" />
            <span>Log Notifikasi Bank/E-Wallet ({events.data?.length ?? 0})</span>
          </button>
        </div>
      </div>

      {activeTab === "invoices" ? (
        <div className="space-y-4">
          {/* Search & Filter Toolbar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200/90 dark:border-slate-800 shadow-xs">
            {/* Search Input */}
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-slate-400" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari Ref, Pelanggan, Keterangan, Nominal..."
                className="pl-9 h-8.5 text-xs bg-slate-50/60 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            {/* Filter Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Date Filter */}
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-lg">
                {(["ALL", "TODAY", "7D", "30D"] as const).map((df) => (
                  <button
                    key={df}
                    type="button"
                    onClick={() => setDateFilter(df)}
                    className={cn(
                      "px-2 py-1 text-[11px] font-medium rounded-md transition-colors",
                      dateFilter === df
                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-semibold"
                        : "text-slate-500 hover:text-slate-900 dark:hover:text-slate-200",
                    )}
                  >
                    {df === "ALL" ? "Semua Waktu" : df === "TODAY" ? "Hari Ini" : df === "7D" ? "7 Hari" : "30 Hari"}
                  </button>
                ))}
              </div>

              {/* Status Tabs */}
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-lg">
                {STATUS_FILTERS.map((sf) => (
                  <button
                    key={sf}
                    type="button"
                    onClick={() => setStatusFilter(sf)}
                    className={cn(
                      "px-2 py-1 text-[11px] font-medium rounded-md transition-colors",
                      statusFilter === sf
                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-semibold"
                        : "text-slate-500 hover:text-slate-900 dark:hover:text-slate-200",
                    )}
                  >
                    {sf === "ALL" ? "Semua Status" : statusLabel(sf)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Transactions Table Container */}
          <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
            <CardContent className="p-0">
              {invoices.isPending ? (
                <div className="p-6 space-y-3">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <Skeleton key={i} className="h-10 w-full rounded-lg" />
                  ))}
                </div>
              ) : filteredInvoices.length === 0 ? (
                <div className="p-12 text-center text-slate-500">
                  <Receipt className="size-8 stroke-[1.5] mx-auto mb-2 text-slate-400" />
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Tidak ada transaksi ditemukan
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {searchQuery
                      ? "Coba sesuaikan kata kunci pencarian atau filter yang Anda pilih."
                      : "Belum ada transaksi pada kriteria filter ini."}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-slate-50/75 dark:bg-slate-800/50">
                      <TableRow className="border-b border-slate-200/80 dark:border-slate-800">
                        <TableHead className="text-xs font-semibold text-slate-600 dark:text-slate-300">Invoice Ref</TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 dark:text-slate-300">Pelanggan / Keterangan</TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 dark:text-slate-300 text-right">Nominal Pokok</TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 dark:text-slate-300 text-right">Kode Unik</TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 dark:text-slate-300 text-right">Total Tagihan</TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 dark:text-slate-300">Status</TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 dark:text-slate-300">Waktu Dibuat</TableHead>
                        <TableHead className="text-xs font-semibold text-slate-600 dark:text-slate-300 text-right">Aksi</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                      {paginatedInvoices.map((inv) => {
                        const badge = getStatusBadge(inv.status);
                        const StatusIcon = badge.icon;
                        return (
                          <TableRow
                            key={inv.id}
                            className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
                          >
                            <TableCell className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {inv.invoiceRef}
                            </TableCell>

                            <TableCell className="text-xs text-slate-600 dark:text-slate-300 max-w-xs truncate">
                              <div>
                                <span className="font-medium text-slate-900 dark:text-slate-100">
                                  {inv.customerName || "—"}
                                </span>
                                {inv.description && (
                                  <p className="text-[11px] text-slate-400 truncate">{inv.description}</p>
                                )}
                              </div>
                            </TableCell>

                            <TableCell className="text-xs text-right font-mono text-slate-600 dark:text-slate-400">
                              {formatIDR(inv.amountBase)}
                            </TableCell>

                            <TableCell className="text-xs text-right font-mono text-slate-500">
                              +{inv.uniqueCode}
                            </TableCell>

                            <TableCell className="text-xs text-right font-mono font-bold text-slate-900 dark:text-white">
                              {formatIDR(inv.amountFinal)}
                            </TableCell>

                            <TableCell>
                              <Badge
                                variant="outline"
                                className={cn("inline-flex items-center gap-1 text-[10px] px-2 py-0.5", badge.className)}
                              >
                                <StatusIcon className="size-3" />
                                <span>{badge.label}</span>
                              </Badge>
                            </TableCell>

                            <TableCell className="text-[11px] text-slate-500 whitespace-nowrap">
                              {formatDateTime(inv.createdAt)}
                            </TableCell>

                            <TableCell className="text-right">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setSelectedInvoice(inv)}
                                className="h-7 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 gap-1 px-2"
                              >
                                <Eye className="size-3" />
                                <span>Detail</span>
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}

              {/* Pagination Controls */}
              {filteredInvoices.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500">
                  <div className="flex items-center gap-2">
                    <span>
                      Menampilkan {(currentPage - 1) * pageSize + 1}–
                      {Math.min(currentPage * pageSize, totalItems)} dari {totalItems} transaksi
                    </span>
                    <select
                      value={pageSize}
                      onChange={(e) => setPageSize(Number(e.target.value))}
                      className="bg-transparent border border-slate-200 dark:border-slate-800 rounded px-1.5 py-0.5 text-xs text-slate-700 dark:text-slate-300"
                    >
                      <option value={10}>10 / hal</option>
                      <option value={15}>15 / hal</option>
                      <option value={25}>25 / hal</option>
                      <option value={50}>50 / hal</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1 self-end sm:self-auto">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={currentPage <= 1}
                      className="h-7 px-2 text-xs"
                    >
                      <ChevronLeft className="size-3.5" />
                      <span className="sr-only">Sebelumnya</span>
                    </Button>
                    <span className="px-2 text-slate-600 dark:text-slate-400 font-medium">
                      Halaman {currentPage} dari {totalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={currentPage >= totalPages}
                      className="h-7 px-2 text-xs"
                    >
                      <ChevronRight className="size-3.5" />
                      <span className="sr-only">Berikutnya</span>
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        /* Log Notifikasi Bank / E-Wallet Tab */
        <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 dark:border-slate-800/80 p-4 sm:p-5">
            <div>
              <CardTitle className="text-sm font-semibold text-slate-900 dark:text-white">
                Log Mutasi Masuk dari Forwarder
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Pencatatan mentah sinyal notifikasi masuk dari aplikasi mobile dan perbankan.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => clearTestMutation.mutate()}
              disabled={clearTestMutation.isPending}
              className="text-xs h-8 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900/50 hover:bg-rose-50 gap-1.5"
            >
              <Trash2 className="size-3.5" />
              <span>Bersihkan Notifikasi Tes</span>
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {events.isPending ? (
              <div className="p-4 space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : (events.data ?? []).length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Belum ada mutasi notifikasi yang tercatat.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/60 max-h-[600px] overflow-y-auto">
                {(events.data ?? []).map((ev) => {
                  const isMatched = ev.matchResult === "MATCHED";
                  return (
                    <div
                      key={ev.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[10px] font-mono",
                              isMatched
                                ? "border-emerald-500/30 text-emerald-600 bg-emerald-500/10"
                                : "border-slate-300 dark:border-slate-700 text-slate-500",
                            )}
                          >
                            {ev.source || "Sistem"}
                          </Badge>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {ev.parsedAmount ? formatIDR(ev.parsedAmount) : "Nominal tidak terbaca"}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400 font-mono text-[11px] break-all">
                          {ev.rawText}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={cn(
                            "inline-block text-[10px] font-medium px-2 py-0.5 rounded",
                            isMatched
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-500",
                          )}
                        >
                          {ev.matchResult}
                        </span>
                        <p className="text-[10px] text-slate-400 mt-0.5">{formatDateTime(ev.createdAt)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Transaction Detail Dialog */}
      <Dialog open={Boolean(selectedInvoice)} onOpenChange={(open) => !open && setSelectedInvoice(null)}>
        {selectedInvoice && (
          <DialogContent className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sm:max-w-lg">
            <DialogHeader className="border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <DialogTitle className="text-base font-semibold text-slate-900 dark:text-white">
                    Detail Transaksi
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 font-mono mt-0.5">
                    {selectedInvoice.invoiceRef}
                  </DialogDescription>
                </div>
                {(() => {
                  const b = getStatusBadge(selectedInvoice.status);
                  const Icon = b.icon;
                  return (
                    <Badge variant="outline" className={cn("text-xs gap-1 px-2 py-0.5", b.className)}>
                      <Icon className="size-3" />
                      <span>{b.label}</span>
                    </Badge>
                  );
                })()}
              </div>
            </DialogHeader>

            <div className="space-y-4 py-2 text-xs">
              {/* Financial Breakdown Card */}
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-2">
                <div className="flex justify-between text-slate-500">
                  <span>Nominal Pokok</span>
                  <span className="font-mono text-slate-900 dark:text-slate-100">
                    {formatIDR(selectedInvoice.amountBase)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Kode Verifikasi Unik</span>
                  <span className="font-mono text-emerald-600 dark:text-emerald-400">
                    +{selectedInvoice.uniqueCode}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex justify-between font-semibold text-slate-900 dark:text-white text-sm">
                  <span>Total Tagihan Final</span>
                  <span className="font-mono text-emerald-600 dark:text-emerald-400">
                    {formatIDR(selectedInvoice.amountFinal)}
                  </span>
                </div>
              </div>

              {/* Customer & Order Metadata */}
              <div className="grid grid-cols-2 gap-3 p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                <div>
                  <span className="text-slate-400">Nama Pelanggan:</span>
                  <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                    {selectedInvoice.customerName || "—"}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">External ID:</span>
                  <p className="font-mono font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                    {selectedInvoice.externalId || "—"}
                  </p>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-400">Keterangan:</span>
                  <p className="text-slate-700 dark:text-slate-300 mt-0.5">
                    {selectedInvoice.description || "—"}
                  </p>
                </div>
              </div>

              {/* Timestamps & Payment Method */}
              <div className="space-y-1.5 p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                <div className="flex justify-between">
                  <span className="text-slate-400">Waktu Pembuatan:</span>
                  <span className="text-slate-700 dark:text-slate-300 font-mono">
                    {formatDateTime(selectedInvoice.createdAt)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Batas Kedaluwarsa:</span>
                  <span className="text-slate-700 dark:text-slate-300 font-mono">
                    {formatDateTime(selectedInvoice.expiresAt)}
                  </span>
                </div>
                {selectedInvoice.paidAt && (
                  <div className="flex justify-between pt-1 border-t border-slate-100 dark:border-slate-800 text-emerald-600 dark:text-emerald-400 font-medium">
                    <span>Waktu Lunas Terverifikasi:</span>
                    <span className="font-mono">{formatDateTime(selectedInvoice.paidAt)}</span>
                  </div>
                )}
                {selectedInvoice.paidVia && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Kanal Mutasi:</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {selectedInvoice.paidVia}
                    </span>
                  </div>
                )}
              </div>

              {/* Public Pay Link */}
              <div className="space-y-1.5">
                <span className="text-slate-500 font-medium">Tautan Pembayaran Pelanggan:</span>
                <div className="flex items-center gap-2">
                  <Input
                    readOnly
                    value={`${window.location.origin}/pay/${selectedInvoice.invoiceRef}`}
                    className="h-8 text-xs font-mono bg-slate-50 dark:bg-slate-950"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void navigator.clipboard.writeText(
                        `${window.location.origin}/pay/${selectedInvoice.invoiceRef}`,
                      );
                      setCopiedLink(true);
                      toast.success("Tautan disalin ke clipboard");
                      setTimeout(() => setCopiedLink(false), 2000);
                    }}
                    className="h-8 px-2.5 text-xs"
                  >
                    {copiedLink ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                  </Button>
                  <Button size="sm" asChild className="h-8 px-2.5 bg-slate-900 text-white hover:bg-slate-800">
                    <a
                      href={`/pay/${selectedInvoice.invoiceRef}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Buka halaman pembayaran"
                    >
                      <ExternalLink className="size-3" />
                    </a>
                  </Button>
                </div>
              </div>
            </div>

            <DialogFooter className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row gap-2">
              {selectedInvoice.status === "PENDING" && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => cancelMutation.mutate(selectedInvoice.id)}
                    disabled={cancelMutation.isPending}
                    className="text-xs text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900/40 hover:bg-rose-50"
                  >
                    <Ban className="size-3.5 mr-1" />
                    <span>Batalkan Tagihan</span>
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => markPaidMutation.mutate(selectedInvoice.id)}
                    disabled={markPaidMutation.isPending}
                    className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
                  >
                    <CheckCircle2 className="size-3.5 mr-1" />
                    <span>Tandai Lunas Manual</span>
                  </Button>
                </>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedInvoice(null)}
                className="text-xs"
              >
                Tutup
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
