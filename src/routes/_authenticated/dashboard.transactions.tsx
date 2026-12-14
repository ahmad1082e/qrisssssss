import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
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
  PlusCircle,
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
import { RealtimeStatus } from "@/components/RealtimeStatus";
import { useMerchantInvoiceRealtime } from "@/hooks/use-merchant-realtime";
import {
  cancelInvoiceManually,
  clearTestNotifications,
  type DashboardInvoice,
  exportTransactions,
  getTransactionDetail,
  getWorkspace,
  listNotificationEvents,
  listTransactions,
  markInvoicePaidManually,
} from "@/lib/dashboard.functions";
import { buildCsv, buildExcelXls, type DatePreset } from "@/lib/transactions-query";
import { formatDateTime, formatIDR, statusLabel } from "@/lib/format";
import { guidedError } from "@/lib/user-error";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/transactions")({
  head: () => ({
    meta: [
      { title: "Transaksi — FALYZX GATEWAY" },
      {
        name: "description",
        content: "Daftar tagihan invoice, pencarian, dan rekonsiliasi mutasi pembayaran.",
      },
    ],
  }),
  component: TransactionsPage,
});

const STATUS_FILTERS = ["ALL", "PENDING", "PAID", "CANCELLED", "EXPIRED", "FAILED"] as const;
type SortBy = "created_at" | "amount_final" | "paid_at";

function getStatusBadge(status: string) {
  const label = statusLabel(status);
  if (status === "PAID") {
    return {
      label,
      className: "border-success/30 text-success  bg-success/10 font-medium",
      icon: CheckCircle2,
    };
  }
  if (status === "PENDING") {
    return {
      label,
      className: "border-warning/30 text-warning  bg-warning/10 font-medium",
      icon: Clock,
    };
  }
  if (status === "FAILED" || status === "CANCELLED") {
    return {
      label,
      className: "border-destructive/30 text-destructive  bg-destructive/10 font-medium",
      icon: Ban,
    };
  }
  return {
    label,
    className: "border-border  text-muted-foreground bg-muted  font-medium",
    icon: XCircle,
  };
}

function TransactionsPage() {
  const queryClient = useQueryClient();
  const fetchTransactions = useServerFn(listTransactions);
  const fetchExport = useServerFn(exportTransactions);
  const fetchDetail = useServerFn(getTransactionDetail);
  const fetchEvents = useServerFn(listNotificationEvents);
  const markPaid = useServerFn(markInvoicePaidManually);
  const cancelInvoiceFn = useServerFn(cancelInvoiceManually);
  const clearTestFn = useServerFn(clearTestNotifications);
  const fetchWorkspace = useServerFn(getWorkspace);

  const [activeTab, setActiveTab] = useState<"invoices" | "notifications">("invoices");
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>("ALL");
  const [dateFilter, setDateFilter] = useState<DatePreset>("ALL");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [appliedCustom, setAppliedCustom] = useState<{ start: string; end: string } | null>(null);
  const [sourceFilter, setSourceFilter] = useState("");
  const [amountMin, setAmountMin] = useState("");
  const [amountMax, setAmountMax] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [selectedInvoice, setSelectedInvoice] = useState<DashboardInvoice | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [exporting, setExporting] = useState<"csv" | "xls" | null>(null);
  // Log notifikasi: pagination + filter di server.
  const [eventPage, setEventPage] = useState(1);
  const [eventMatchResult, setEventMatchResult] = useState("ALL");
  const [eventSource, setEventSource] = useState("");
  const [eventSearch, setEventSearch] = useState("");
  const [debouncedEventSearch, setDebouncedEventSearch] = useState("");
  const [debouncedEventSource, setDebouncedEventSource] = useState("");

  // Pagination server-side: halaman dan ukuran dikirim ke server.
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedEventSearch(eventSearch.trim());
      setDebouncedEventSource(eventSource.trim());
      setEventPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [eventSearch, eventSource]);

  const filterInput = {
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
    status: statusFilter,
    datePreset: dateFilter,
    ...(dateFilter === "CUSTOM" && appliedCustom
      ? { customStart: appliedCustom.start, customEnd: appliedCustom.end }
      : {}),
    ...(sourceFilter ? { source: sourceFilter } : {}),
    ...(amountMin ? { amountMin: Number(amountMin) } : {}),
    ...(amountMax ? { amountMax: Number(amountMax) } : {}),
    sortBy,
    sortDir,
  };

  const invoices = useQuery({
    queryKey: ["transactions", filterInput, page, pageSize],
    queryFn: () => fetchTransactions({ data: { ...filterInput, page, pageSize } }),
    refetchInterval: 30_000,
    placeholderData: (prev) => prev,
  });

  const detailQuery = useQuery({
    queryKey: ["transaction-detail", selectedInvoice?.id],
    queryFn: () => fetchDetail({ data: { invoiceId: selectedInvoice?.id ?? "" } }),
    enabled: Boolean(selectedInvoice),
  });

  const eventFilterInput = {
    page: eventPage,
    pageSize: 20,
    ...(eventMatchResult !== "ALL" ? { matchResult: eventMatchResult } : {}),
    ...(debouncedEventSource ? { source: debouncedEventSource } : {}),
    ...(debouncedEventSearch ? { search: debouncedEventSearch } : {}),
  };
  const events = useQuery({
    queryKey: ["notification-events", eventFilterInput],
    queryFn: () => fetchEvents({ data: eventFilterInput }),
    refetchInterval: 30_000,
    placeholderData: (prev) => prev,
  });

  // Merchant untuk filter realtime (query workspace yang sama
  // dengan kerangka dashboard, jadi tidak ada permintaan tambahan
  // yang berarti).
  const workspace = useQuery({
    queryKey: ["workspace"],
    queryFn: () => fetchWorkspace({}),
    refetchInterval: 30_000,
  });

  // Realtime tagihan terfilter merchant ini, dedupe event, dan
  // reconnect backoff. Log notifikasi server-only sejak tahap 2
  // (raw_text tidak dibuka ke klien), jadi tab log memakai polling
  // 30 detik di query events di atas.
  const realtimeStatus = useMerchantInvoiceRealtime(workspace.data?.merchant.id, () => {
    void queryClient.invalidateQueries({ queryKey: ["transactions"] });
    void queryClient.invalidateQueries({ queryKey: ["transaction-detail"] });
    void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    void queryClient.invalidateQueries({ queryKey: ["advanced-analytics"] });
    void queryClient.invalidateQueries({ queryKey: ["notification-events"] });
  });

  const markPaidMutation = useMutation({
    mutationFn: (invoiceId: string) => markPaid({ data: { invoiceId } }),
    onSuccess: () => {
      toast.success("Invoice berhasil ditandai Lunas");
      setSelectedInvoice(null);
      void queryClient.invalidateQueries({ queryKey: ["transactions"] });
      void queryClient.invalidateQueries({ queryKey: ["transaction-detail"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Gagal memproses."),
  });

  const cancelMutation = useMutation({
    mutationFn: (invoiceId: string) => cancelInvoiceFn({ data: { invoiceId } }),
    onSuccess: () => {
      toast.success("Invoice berhasil dibatalkan");
      setSelectedInvoice(null);
      void queryClient.invalidateQueries({ queryKey: ["transactions"] });
      void queryClient.invalidateQueries({ queryKey: ["transaction-detail"] });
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

  // Hasil server: baris halaman ini + total seluruh yang cocok dengan filter.
  const paginatedInvoices = invoices.data?.rows ?? [];
  const totalItems = invoices.data?.total ?? 0;
  const totalPages = invoices.data?.totalPages ?? 1;
  const currentPage = Math.min(page, totalPages);
  const sources = invoices.data?.sources ?? [];

  // Balik ke halaman pertama setiap filter berubah.
  useEffect(() => {
    setPage(1);
  }, [
    debouncedSearch,
    dateFilter,
    appliedCustom,
    statusFilter,
    sourceFilter,
    amountMin,
    amountMax,
    sortBy,
    sortDir,
    pageSize,
  ]);

  function toggleSort(column: SortBy) {
    if (sortBy === column) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(column);
      setSortDir("desc");
    }
  }

  const EXPORT_HEADERS = [
    "Referensi",
    "External ID",
    "Pelanggan",
    "Keterangan",
    "Nominal Pokok (IDR)",
    "Kode Unik (IDR)",
    "Total (IDR)",
    "Status",
    "Sumber / Kanal Pembayaran",
    "Waktu",
    "Waktu Lunas",
    "Batas Kedaluwarsa",
  ];
  const EXPORT_KEYS = [
    "invoiceRef",
    "externalId",
    "customerName",
    "description",
    "amountBase",
    "uniqueCode",
    "amountFinal",
    "status",
    "paidVia",
    "createdAt",
    "paidAt",
    "expiresAt",
  ];

  async function handleExport(kind: "csv" | "xls") {
    setExporting(kind);
    try {
      const result = await fetchExport({ data: filterInput });
      if (result.rows.length === 0) {
        toast.error("Tidak ada data transaksi untuk diekspor.");
        return;
      }
      const rows = result.rows.map((inv) => ({ ...inv, status: statusLabel(inv.status) }));
      const content =
        kind === "csv"
          ? buildCsv(EXPORT_HEADERS, rows, EXPORT_KEYS)
          : buildExcelXls(EXPORT_HEADERS, rows, EXPORT_KEYS, "Transaksi FALYZX Gateway");
      const blob = new Blob([content], {
        type:
          kind === "csv" ? "text/csv;charset=utf-8;" : "application/vnd.ms-excel;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute(
        "download",
        `falyzx-transaksi-${new Date().toISOString().slice(0, 10)}.${kind}`,
      );
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success(
        result.truncated
          ? `${result.rows.length} dari ${result.total} baris diekspor (batas ekspor tercapai). Persempit filter untuk sisanya.`
          : `${result.rows.length} baris transaksi diekspor ke ${kind === "csv" ? "CSV" : "Excel (.xls)"}`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Ekspor gagal. Coba lagi.");
    } finally {
      setExporting(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Title & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground ">
            Transaksi
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-muted-foreground ">
            Semua tagihan toko kamu. Ketuk satu baris untuk lihat detailnya.
          </p>
          <div className="mt-1.5">
            <RealtimeStatus status={realtimeStatus} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" className="h-9 gap-1.5 px-3 text-xs font-semibold">
            <Link to="/dashboard/create-invoice">
              <PlusCircle className="size-3.5" aria-hidden="true" />
              Buat Tagihan
            </Link>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleExport("csv")}
            disabled={exporting !== null || totalItems === 0}
            className="text-xs h-9 gap-1.5 border-border "
          >
            <Download className="size-3.5" />
            <span>{exporting === "csv" ? "Menyiapkan…" : "Ekspor CSV"}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleExport("xls")}
            disabled={exporting !== null || totalItems === 0}
            className="text-xs h-9 gap-1.5 border-border "
          >
            <Download className="size-3.5" />
            <span>{exporting === "xls" ? "Menyiapkan…" : "Ekspor Excel (.xls)"}</span>
          </Button>
        </div>
      </div>

      {/* Main Tabs: Invoices vs Notification Logs */}
      <div className="flex items-center justify-between border-b border-border ">
        <div className="flex gap-4">
          <button
            type="button"
            onClick={() => setActiveTab("invoices")}
            className={cn(
              "pb-3 text-xs sm:text-sm font-medium transition-colors border-b-2 -mb-px flex items-center gap-1.5",
              activeTab === "invoices"
                ? "border-primary text-primary-strong font-semibold"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <Receipt className="size-4" />
            <span>Tagihan ({totalItems})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("notifications")}
            className={cn(
              "pb-3 text-xs sm:text-sm font-medium transition-colors border-b-2 -mb-px flex items-center gap-1.5",
              activeTab === "notifications"
                ? "border-primary text-primary-strong font-semibold"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <Clock className="size-4" />
            <span>Log notifikasi ({events.data?.total ?? 0})</span>
          </button>
        </div>
      </div>

      {activeTab === "invoices" ? (
        <div className="space-y-4">
          {/* Search & Filter Toolbar */}
          <div className="flex flex-col gap-3 bg-card p-3 rounded-xl border border-border shadow-xs">
            {/* Search Input */}
            <div className="relative w-full max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari referensi, pembeli, keterangan, atau nominal…"
                aria-label="Cari transaksi"
                className="pl-9 h-8.5 text-xs bg-muted/60  border-border "
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-muted-foreground"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            {/* Filter Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Date Filter */}
              <div className="flex max-w-full items-center gap-1 overflow-x-auto scrollbar-none bg-muted p-0.5 rounded-lg">
                {(["ALL", "TODAY", "YESTERDAY", "7D", "30D", "CUSTOM"] as const).map((df) => (
                  <button
                    key={df}
                    type="button"
                    onClick={() => setDateFilter(df)}
                    className={cn(
                      "whitespace-nowrap px-2 py-1 text-[11px] font-medium rounded-md transition-colors",
                      dateFilter === df
                        ? "bg-card  text-foreground  shadow-xs font-semibold"
                        : "text-muted-foreground hover:text-foreground ",
                    )}
                  >
                    {df === "ALL"
                      ? "Semua Waktu"
                      : df === "TODAY"
                        ? "Hari Ini"
                        : df === "YESTERDAY"
                          ? "Kemarin"
                          : df === "7D"
                            ? "7 Hari"
                            : df === "30D"
                              ? "30 Hari"
                              : "Kustom"}
                  </button>
                ))}
              </div>

              {/* Status Tabs */}
              <div className="flex max-w-full items-center gap-1 overflow-x-auto scrollbar-none bg-muted p-0.5 rounded-lg">
                {STATUS_FILTERS.map((sf) => (
                  <button
                    key={sf}
                    type="button"
                    onClick={() => setStatusFilter(sf)}
                    className={cn(
                      "whitespace-nowrap px-2 py-1 text-[11px] font-medium rounded-md transition-colors",
                      statusFilter === sf
                        ? "bg-card  text-foreground  shadow-xs font-semibold"
                        : "text-muted-foreground hover:text-foreground ",
                    )}
                  >
                    {sf === "ALL" ? "Semua Status" : statusLabel(sf)}
                  </button>
                ))}
              </div>
            </div>

            {/* Filter lanjutan: tanggal kustom, sumber aplikasi, urutan */}
            <div className="flex w-full flex-wrap items-center gap-2">
              {dateFilter === "CUSTOM" && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Input
                    type="date"
                    aria-label="Tanggal mulai"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="h-8 w-36 text-xs nums"
                  />
                  <span className="text-xs text-muted-foreground">s/d</span>
                  <Input
                    type="date"
                    aria-label="Tanggal akhir"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="h-8 w-36 text-xs nums"
                  />
                  <Button
                    size="sm"
                    disabled={!customStart || !customEnd || customStart > customEnd}
                    onClick={() => setAppliedCustom({ start: customStart, end: customEnd })}
                    className="h-8 px-2.5 text-xs"
                  >
                    Terapkan
                  </Button>
                  {customStart && customEnd && customStart > customEnd && (
                    <span className="text-[11px] text-destructive">
                      Tanggal mulai harus sebelum tanggal akhir.
                    </span>
                  )}
                </div>
              )}
              <details className="group">
                <summary className="flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-md border border-border px-2.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
                  <Filter className="size-3" aria-hidden="true" />
                  Filter lain
                  {sourceFilter || amountMin || amountMax ? (
                    <span className="text-primary-strong">· aktif</span>
                  ) : null}
                </summary>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    Nominal min
                    <Input
                      inputMode="numeric"
                      aria-label="Nominal minimum"
                      value={amountMin ? Number(amountMin).toLocaleString("id-ID") : ""}
                      onChange={(e) =>
                        setAmountMin(e.target.value.replace(/[^\d]/g, "").slice(0, 9))
                      }
                      placeholder="0"
                      className="h-8 w-24 text-xs nums"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    Nominal maks
                    <Input
                      inputMode="numeric"
                      aria-label="Nominal maksimum"
                      value={amountMax ? Number(amountMax).toLocaleString("id-ID") : ""}
                      onChange={(e) =>
                        setAmountMax(e.target.value.replace(/[^\d]/g, "").slice(0, 9))
                      }
                      placeholder="Tanpa batas"
                      className="h-8 w-24 text-xs nums"
                    />
                  </label>
                  {amountMin && amountMax && Number(amountMin) > Number(amountMax) ? (
                    <span className="text-[11px] text-destructive">
                      Nominal minimum lebih besar dari maksimum, hasil akan kosong.
                    </span>
                  ) : null}
                  <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    Sumber
                    <select
                      value={sourceFilter}
                      onChange={(e) => setSourceFilter(e.target.value)}
                      className="h-8 max-w-44 rounded-md border border-border bg-transparent px-1.5 text-xs text-foreground"
                    >
                      <option value="">Semua sumber</option>
                      {sources.map((src) => (
                        <option key={src} value={src}>
                          {src}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    Urutkan
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortBy)}
                      className="h-8 rounded-md border border-border bg-transparent px-1.5 text-xs text-foreground"
                    >
                      <option value="created_at">Waktu dibuat</option>
                      <option value="amount_final">Total tagihan</option>
                      <option value="paid_at">Waktu lunas</option>
                    </select>
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
                    className="h-8 gap-1 px-2 text-[11px]"
                    aria-label="Balik arah urutan"
                  >
                    <ArrowUpDown className="size-3" />
                    {sortDir === "desc" ? "Terbaru / terbesar" : "Terlama / terkecil"}
                  </Button>
                </div>
              </details>
              {(searchQuery ||
                statusFilter !== "ALL" ||
                dateFilter !== "ALL" ||
                sourceFilter ||
                amountMin ||
                amountMax) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2 text-[11px] font-medium text-primary-strong"
                  onClick={() => {
                    setSearchQuery("");
                    setStatusFilter("ALL");
                    setDateFilter("ALL");
                    setSourceFilter("");
                    setAmountMin("");
                    setAmountMax("");
                    setAppliedCustom(null);
                  }}
                >
                  Atur ulang filter
                </Button>
              )}
              {invoices.isFetching && !invoices.isPending && (
                <span className="text-[11px] text-muted-foreground" role="status">
                  Memuat…
                </span>
              )}
            </div>
          </div>

          {/* Transactions Table Container */}
          <Card className="border-border  bg-card  shadow-xs overflow-hidden">
            <CardContent className="p-0">
              {invoices.isPending ? (
                <div className="p-6 space-y-3" role="status" aria-label="Memuat transaksi">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <Skeleton key={i} className="h-10 w-full rounded-lg" />
                  ))}
                </div>
              ) : invoices.isError ? (
                <div className="p-8 text-center" role="alert">
                  <p className="text-sm font-semibold">Transaksi gagal dimuat</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {guidedError(invoices.error, "Transaksi gagal dimuat").detail} Data transaksimu
                    tidak hilang.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-3"
                    onClick={() => void invoices.refetch()}
                  >
                    Coba lagi
                  </Button>
                </div>
              ) : paginatedInvoices.length === 0 ? (
                <div className="p-12 text-center text-muted-foreground">
                  <Receipt className="size-8 stroke-[1.5] mx-auto mb-2 text-muted-foreground" />
                  <p className="text-xs font-semibold text-foreground ">
                    Tidak ada transaksi ditemukan
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {searchQuery ||
                    statusFilter !== "ALL" ||
                    dateFilter !== "ALL" ||
                    sourceFilter ||
                    amountMin ||
                    amountMax
                      ? "Coba ubah kata kunci atau filter yang kamu pilih."
                      : "Belum ada tagihan. Buat tagihan pertama kamu untuk mulai menerima pembayaran."}
                  </p>
                  {!searchQuery &&
                  statusFilter === "ALL" &&
                  dateFilter === "ALL" &&
                  !sourceFilter &&
                  !amountMin &&
                  !amountMax ? (
                    <Button asChild size="sm" className="mt-3 gap-1.5 text-xs font-semibold">
                      <Link to="/dashboard/create-invoice">
                        <PlusCircle className="size-3.5" aria-hidden="true" />
                        Buat Tagihan
                      </Link>
                    </Button>
                  ) : null}
                </div>
              ) : (
                <>
                  <ul className="divide-y divide-border md:hidden">
                    {paginatedInvoices.map((inv) => {
                      const badge = getStatusBadge(inv.status);
                      return (
                        <li key={inv.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedInvoice(inv)}
                            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted"
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium">
                                {inv.customerName || inv.description || inv.invoiceRef}
                              </span>
                              <span className="mt-0.5 block text-[11px] text-muted-foreground">
                                <span className="font-mono">{inv.invoiceRef}</span> ·{" "}
                                {formatDateTime(inv.createdAt)}
                              </span>
                            </span>
                            <span className="shrink-0 text-right">
                              <span className="block text-sm font-semibold nums">
                                {formatIDR(inv.amountFinal)}
                              </span>
                              <span
                                className={cn(
                                  "mt-0.5 inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-medium",
                                  badge.className,
                                )}
                              >
                                {badge.label}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="hidden overflow-x-auto md:block">
                    <Table>
                      <TableHeader className="bg-muted/75 ">
                        <TableRow className="border-b border-border ">
                          <TableHead className="text-xs font-semibold text-muted-foreground ">
                            Referensi
                          </TableHead>
                          <TableHead className="text-xs font-semibold text-muted-foreground ">
                            Pembeli / Keterangan
                          </TableHead>
                          <TableHead className="text-xs font-semibold text-muted-foreground  text-right">
                            Total
                          </TableHead>
                          <TableHead className="text-xs font-semibold text-muted-foreground ">
                            Status
                          </TableHead>
                          <TableHead className="text-xs font-semibold text-muted-foreground ">
                            Waktu
                          </TableHead>
                          <TableHead className="text-xs font-semibold text-muted-foreground  text-right">
                            Aksi
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="divide-y divide-border ">
                        {paginatedInvoices.map((inv) => {
                          const badge = getStatusBadge(inv.status);
                          const StatusIcon = badge.icon;
                          return (
                            <TableRow key={inv.id} className="hover:bg-muted/60  transition-colors">
                              <TableCell className="font-mono text-xs font-semibold text-foreground ">
                                {inv.invoiceRef}
                              </TableCell>

                              <TableCell className="text-xs text-muted-foreground  max-w-xs truncate">
                                <div>
                                  <span className="font-medium text-foreground ">
                                    {inv.customerName || "—"}
                                  </span>
                                  {inv.description && (
                                    <p className="text-[11px] text-muted-foreground truncate">
                                      {inv.description}
                                    </p>
                                  )}
                                </div>
                              </TableCell>

                              <TableCell className="text-xs text-right nums font-bold text-foreground ">
                                {formatIDR(inv.amountFinal)}
                              </TableCell>

                              <TableCell>
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "inline-flex items-center gap-1 text-[10px] px-2 py-0.5",
                                    badge.className,
                                  )}
                                >
                                  <StatusIcon className="size-3" />
                                  <span>{badge.label}</span>
                                </Badge>
                              </TableCell>

                              <TableCell className="text-[11px] text-muted-foreground whitespace-nowrap">
                                {formatDateTime(inv.createdAt)}
                              </TableCell>

                              <TableCell className="text-right">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setSelectedInvoice(inv)}
                                  className="h-7 text-xs font-medium text-muted-foreground  hover:text-foreground gap-1 px-2"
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
                </>
              )}

              {/* Pagination Controls */}
              {totalItems > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-t border-border  text-xs text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <span>
                      Menampilkan {(currentPage - 1) * pageSize + 1}–
                      {Math.min(currentPage * pageSize, totalItems)} dari {totalItems} transaksi
                    </span>
                    <select
                      value={pageSize}
                      onChange={(e) => setPageSize(Number(e.target.value))}
                      className="bg-transparent border border-border  rounded px-1.5 py-0.5 text-xs text-foreground "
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
                    <span className="px-2 text-muted-foreground  font-medium">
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
        <Card className="border-border  bg-card  shadow-xs">
          <CardHeader className="flex flex-row items-center justify-between border-b border-border  p-4 sm:p-5">
            <div>
              <CardTitle className="text-sm font-semibold text-foreground ">
                Log Mutasi Masuk dari Forwarder
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Sinyal notifikasi masuk dari aplikasi mobile dan perbankan. Isi notifikasi
                disamarkan: nomor panjang dan kode OTP tidak ditampilkan utuh.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => clearTestMutation.mutate()}
              disabled={clearTestMutation.isPending}
              className="text-xs h-8 text-destructive  border-destructive/30  hover:bg-destructive/10 gap-1.5"
            >
              <Trash2 className="size-3.5" />
              <span>Bersihkan Notifikasi Tes</span>
            </Button>
          </CardHeader>
          <div className="flex flex-col gap-2 border-b border-border p-4 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="relative w-full max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
              <Input
                value={eventSearch}
                onChange={(e) => setEventSearch(e.target.value)}
                placeholder="Cari isi, sumber, atau hasil..."
                aria-label="Cari log notifikasi"
                className="pl-9 h-8.5 text-xs bg-muted/60 border-border"
              />
            </div>
            <Input
              value={eventSource}
              onChange={(e) => setEventSource(e.target.value)}
              placeholder="Sumber aplikasi, mis. DANA"
              aria-label="Filter sumber notifikasi"
              className="h-8.5 w-full max-w-52 text-xs bg-muted/60 border-border"
            />
            <select
              value={eventMatchResult}
              onChange={(e) => {
                setEventMatchResult(e.target.value);
                setEventPage(1);
              }}
              aria-label="Filter hasil pencocokan"
              className="h-8.5 rounded-md border border-border bg-muted/60 px-2 text-xs text-foreground"
            >
              <option value="ALL">Semua hasil</option>
              <option value="VERIFIED">Terverifikasi (VERIFIED)</option>
              <option value="MATCHED">Cocok (MATCHED)</option>
              <option value="UNMATCHED">Tidak cocok (UNMATCHED)</option>
              <option value="NEEDS_REVIEW">Perlu ditinjau (NEEDS_REVIEW)</option>
              <option value="NEEDS_VERIFICATION">Perlu verifikasi (NEEDS_VERIFICATION)</option>
              <option value="NO_AMOUNT">Nominal tidak terbaca (NO_AMOUNT)</option>
              <option value="ALREADY_PAID">Sudah lunas (ALREADY_PAID)</option>
              <option value="DUPLICATE_CANDIDATE">Kandidat dobel (DUPLICATE_CANDIDATE)</option>
              <option value="SECURITY_IGNORED">Diabaikan keamanan (SECURITY_IGNORED)</option>
              <option value="FAILED_TX_IGNORED">Transaksi gagal diabaikan</option>
              <option value="OUTGOING_IGNORED">Keluar diabaikan</option>
              <option value="PROMO_IGNORED">Promo diabaikan</option>
              <option value="NON_PAYMENT_IGNORED">Bukan pembayaran diabaikan</option>
            </select>
            <span className="text-xs text-muted-foreground">
              {events.data ? `${events.data.total.toLocaleString("id-ID")} catatan` : ""}
            </span>
          </div>
          <CardContent className="p-0">
            {events.isPending ? (
              <div className="p-4 space-y-2" role="status" aria-label="Memuat log notifikasi">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : events.isError ? (
              <div className="p-8 text-center" role="alert">
                <p className="text-sm font-semibold">Log notifikasi gagal dimuat</p>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3"
                  onClick={() => void events.refetch()}
                >
                  Coba lagi
                </Button>
              </div>
            ) : (events.data?.items ?? []).length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                {eventSearch || eventSource || eventMatchResult !== "ALL"
                  ? "Tidak ada catatan yang cocok dengan filter kamu."
                  : "Belum ada notifikasi masuk. Notifikasi dari HP forwarder akan muncul di sini."}
              </div>
            ) : (
              <div className="divide-y divide-border">
                {(events.data?.items ?? []).map((ev) => {
                  const isMatched = ev.matchResult === "MATCHED" || ev.matchResult === "VERIFIED";
                  return (
                    <div
                      key={ev.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-muted/50  text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[10px] font-mono",
                              isMatched
                                ? "border-success/30 text-success bg-success/10"
                                : "border-border  text-muted-foreground",
                            )}
                          >
                            {ev.source || "Sistem"}
                          </Badge>
                          <span className="font-semibold text-foreground ">
                            {ev.parsedAmount ? formatIDR(ev.parsedAmount) : "Nominal tidak terbaca"}
                          </span>
                        </div>
                        <p className="text-muted-foreground  font-mono text-[11px] break-all">
                          {ev.maskedText}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <span
                          className={cn(
                            "inline-block text-[10px] font-medium px-2 py-0.5 rounded",
                            isMatched
                              ? "bg-success/10 text-success "
                              : "bg-muted  text-muted-foreground",
                          )}
                        >
                          {ev.matchResult}
                        </span>
                        <p className="text-[10px] text-muted-foreground mt-0.5">
                          {formatDateTime(ev.createdAt)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {events.data && events.data.totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border p-4 text-xs">
                <span className="text-muted-foreground">
                  Halaman {events.data.page} dari {events.data.totalPages} ·{" "}
                  {events.data.total.toLocaleString("id-ID")} catatan
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    disabled={eventPage <= 1}
                    onClick={() => setEventPage((prev) => Math.max(1, prev - 1))}
                  >
                    <ChevronLeft className="size-3.5" /> Sebelumnya
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    disabled={eventPage >= events.data.totalPages}
                    onClick={() => setEventPage((prev) => prev + 1)}
                  >
                    Berikutnya <ChevronRight className="size-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Transaction Detail Dialog */}
      <Dialog
        open={Boolean(selectedInvoice)}
        onOpenChange={(open) => !open && setSelectedInvoice(null)}
      >
        {selectedInvoice && (
          <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl border border-border bg-card sm:max-w-lg">
            <DialogHeader className="border-b border-border  pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <DialogTitle className="text-base font-semibold text-foreground ">
                    Detail Transaksi
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground font-mono mt-0.5">
                    {selectedInvoice.invoiceRef}
                  </DialogDescription>
                </div>
                {(() => {
                  const b = getStatusBadge(selectedInvoice.status);
                  const Icon = b.icon;
                  return (
                    <Badge
                      variant="outline"
                      className={cn("text-xs gap-1 px-2 py-0.5", b.className)}
                    >
                      <Icon className="size-3" />
                      <span>{b.label}</span>
                    </Badge>
                  );
                })()}
              </div>
            </DialogHeader>

            <div className="space-y-4 py-2 text-xs">
              {/* Financial Breakdown Card */}
              <div className="p-3.5 rounded-lg bg-muted  border border-border  space-y-2">
                <div className="flex justify-between text-muted-foreground">
                  <span>Nominal Pokok</span>
                  <span className="nums text-foreground ">
                    {formatIDR(selectedInvoice.amountBase)}
                  </span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Kode Verifikasi Unik</span>
                  <span className="nums text-success ">+{selectedInvoice.uniqueCode}</span>
                </div>
                <div className="pt-2 border-t border-border  flex justify-between font-semibold text-foreground  text-sm">
                  <span>Total Final</span>
                  <span className="nums text-success ">
                    {formatIDR(selectedInvoice.amountFinal)}
                  </span>
                </div>
              </div>

              {/* Customer & Order Metadata */}
              <div className="grid grid-cols-2 gap-3 p-3 rounded-lg border border-border ">
                <div>
                  <span className="text-muted-foreground">Nama Pelanggan:</span>
                  <p className="font-medium text-foreground  mt-0.5">
                    {selectedInvoice.customerName || "—"}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">External ID:</span>
                  <p className="font-mono font-medium text-foreground  mt-0.5">
                    {selectedInvoice.externalId || "—"}
                  </p>
                </div>
                <div className="col-span-2">
                  <span className="text-muted-foreground">Keterangan:</span>
                  <p className="text-foreground  mt-0.5">{selectedInvoice.description || "—"}</p>
                </div>
              </div>

              {/* Timestamps & Payment Method */}
              <div className="space-y-1.5 p-3 rounded-lg border border-border ">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Waktu Pembuatan:</span>
                  <span className="text-foreground  nums">
                    {formatDateTime(selectedInvoice.createdAt)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Batas Kedaluwarsa:</span>
                  <span className="text-foreground  nums">
                    {formatDateTime(selectedInvoice.expiresAt)}
                  </span>
                </div>
                {selectedInvoice.paidAt && (
                  <div className="flex justify-between pt-1 border-t border-border  text-success  font-medium">
                    <span>Waktu Lunas Terverifikasi:</span>
                    <span className="nums">{formatDateTime(selectedInvoice.paidAt)}</span>
                  </div>
                )}
                {selectedInvoice.paidVia && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Kanal Mutasi:</span>
                    <span className="font-medium text-foreground ">{selectedInvoice.paidVia}</span>
                  </div>
                )}
              </div>

              {/* ID internal + sumber notifikasi + riwayat */}
              <div className="space-y-3 rounded-lg border border-border p-3">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="text-muted-foreground">ID transaksi:</span>
                  <span className="break-all font-mono text-[11px] text-foreground">
                    {selectedInvoice.id}
                  </span>
                </div>
                {detailQuery.isPending ? (
                  <div className="space-y-2" role="status" aria-label="Memuat detail tambahan">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-2/3" />
                  </div>
                ) : detailQuery.isError ? (
                  <p className="text-muted-foreground">
                    Riwayat dan sumber notifikasi gagal dimuat.{" "}
                    <button
                      type="button"
                      onClick={() => void detailQuery.refetch()}
                      className="font-semibold text-foreground underline"
                    >
                      Coba lagi
                    </button>
                  </p>
                ) : detailQuery.data ? (
                  <>
                    <div className="rounded-md bg-muted p-2.5">
                      <p className="font-medium text-foreground">Status sinkronisasi</p>
                      <ul className="mt-1 space-y-0.5 text-muted-foreground">
                        <li>
                          Tagihan di server: {statusLabel(detailQuery.data.invoice.status)}
                          {detailQuery.data.invoice.paidAt
                            ? ` · lunas ${formatDateTime(detailQuery.data.invoice.paidAt)}`
                            : ""}
                        </li>
                        <li>
                          Notifikasi terhubung: {detailQuery.data.notifications.length}
                          {detailQuery.data.notifications.length === 0
                            ? " (belum ada notifikasi pembayaran yang cocok)"
                            : ""}
                        </li>
                        <li>
                          Webhook:{" "}
                          {detailQuery.data.webhookDeliveries.length === 0
                            ? "belum ada pengiriman tercatat"
                            : detailQuery.data.webhookDeliveries.some((d) => d.succeeded)
                              ? "sudah terkirim ke server kamu"
                              : "pengiriman terakhir belum berhasil, lihat riwayat di bawah"}
                        </li>
                      </ul>
                    </div>
                    <div>
                      <p className="font-medium text-foreground">Riwayat status</p>
                      <ol className="mt-1.5 space-y-1.5">
                        {detailQuery.data.history.map((h, i) => (
                          <li key={i} className="flex flex-wrap justify-between gap-2">
                            <span>
                              <span className="font-medium">{statusLabel(h.status)}</span>
                              <span className="text-muted-foreground"> — {h.note}</span>
                            </span>
                            <span className="nums text-muted-foreground">
                              {h.at ? formatDateTime(h.at) : "Waktu tidak tercatat"}
                            </span>
                          </li>
                        ))}
                      </ol>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {detailQuery.data.historySource === "recorded"
                          ? "Dicatat sistem setiap status berubah."
                          : "Disusun dari waktu yang tercatat pada tagihan ini."}
                      </p>
                    </div>
                    <div>
                      <p className="font-medium text-foreground">Sumber notifikasi</p>
                      {detailQuery.data.notifications.length === 0 ? (
                        <p className="mt-1 text-muted-foreground">
                          Belum ada notifikasi yang terhubung ke tagihan ini.
                          {selectedInvoice.status === "PENDING"
                            ? " Status tetap menunggu sampai pembayaran terverifikasi."
                            : ""}
                        </p>
                      ) : (
                        <ul className="mt-1.5 space-y-2">
                          {detailQuery.data.notifications.map((n) => (
                            <li key={n.id} className="rounded-md bg-muted p-2">
                              <p className="flex flex-wrap justify-between gap-2">
                                <span className="font-medium">
                                  {n.source || "Sumber tidak tercatat"}
                                </span>
                                <span className="nums text-muted-foreground">
                                  {formatDateTime(n.createdAt)}
                                </span>
                              </p>
                              <p className="mt-0.5 text-muted-foreground">
                                {n.parsedAmount != null
                                  ? `Nominal terbaca ${formatIDR(n.parsedAmount)}`
                                  : "Nominal tidak terbaca"}{" "}
                                · hasil pencocokan: {n.matchResult}
                              </p>
                              <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                                {n.maskedText}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <p className="font-medium text-foreground">Pengiriman webhook</p>
                      {detailQuery.data.webhookDeliveries.length === 0 ? (
                        <p className="mt-1 text-muted-foreground">
                          Belum ada pengiriman webhook untuk tagihan ini.
                        </p>
                      ) : (
                        <ul className="mt-1.5 space-y-1">
                          {detailQuery.data.webhookDeliveries.map((d) => (
                            <li key={d.id} className="flex flex-wrap justify-between gap-2">
                              <span className={d.succeeded ? "text-success" : "text-destructive"}>
                                {d.succeeded ? "Terkirim" : "Gagal"} · percobaan {d.attempt}
                                {d.responseStatus != null ? ` · HTTP ${d.responseStatus}` : ""}
                              </span>
                              <span className="nums text-muted-foreground">
                                {formatDateTime(d.createdAt)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </>
                ) : null}
              </div>

              {/* Public Pay Link */}
              <div className="space-y-1.5">
                <span className="text-muted-foreground font-medium">
                  Tautan Pembayaran Pelanggan:
                </span>
                <div className="flex items-center gap-2">
                  <Input
                    readOnly
                    value={`${window.location.origin}/pay/${selectedInvoice.invoiceRef}`}
                    className="h-8 text-xs font-mono bg-muted "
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
                    {copiedLink ? (
                      <Check className="size-3 text-success" />
                    ) : (
                      <Copy className="size-3" />
                    )}
                  </Button>
                  <Button
                    size="sm"
                    asChild
                    className="h-8 px-2.5 bg-primary text-primary-foreground hover:bg-primary/90"
                  >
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

            <DialogFooter className="pt-2 border-t border-border  flex flex-col sm:flex-row gap-2">
              {selectedInvoice.status === "PENDING" && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => cancelMutation.mutate(selectedInvoice.id)}
                    disabled={cancelMutation.isPending}
                    className="text-xs text-destructive  border-destructive/30  hover:bg-destructive/10"
                  >
                    <Ban className="size-3.5 mr-1" />
                    <span>Batalkan Tagihan</span>
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => markPaidMutation.mutate(selectedInvoice.id)}
                    disabled={markPaidMutation.isPending}
                    className="text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-medium"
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
